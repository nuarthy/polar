import * as Cloudflare from '@alchemy.run/cloudflare'
import { sentryRollupPlugin } from '@sentry/rollup-plugin'
import * as Alchemy from 'alchemy'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Redacted from 'effect/Redacted'
import { API_PREFIX } from '@polar/rpc'
import { compatibility, observability } from './workers.ts'

/**
 * Sentry settings, read through Effect `Config` from the shell or `.env`. Every
 * one is optional, and an empty value counts as unset, so a stage without a DSN
 * ships with Sentry off. A DSN that is not a URL fails the deploy.
 *
 * The browser inlines `VITE_SENTRY_DSN` at build time; the Workers get it as a
 * plain-text binding. `VITE_SENTRY_RELEASE` (the commit) is the release all three
 * report. The upload credentials only upload source maps from the build; they
 * are not Worker bindings.
 */
const SentryConfig = Config.all({
  dsn: Config.option(Config.URL('VITE_SENTRY_DSN')),
  release: Config.option(Config.NonEmptyString('VITE_SENTRY_RELEASE')),
  upload: Config.option(
    Config.all({
      authToken: Config.Redacted('SENTRY_AUTH_TOKEN'),
      org: Config.NonEmptyString('SENTRY_ORG'),
      project: Config.NonEmptyString('SENTRY_PROJECT'),
    }),
  ),
})

/**
 * Optional name of an existing R2 bucket that already receives uploads. When
 * unset, the stack creates and owns a bucket for the stage. Dev always uses a
 * local emulated bucket.
 */
const PhotoBucketName = Config.option(Config.NonEmptyString('PHOTO_BUCKET_NAME'))

/**
 * Per-IP limits at the website Worker, before a request reaches the API. A
 * single app rarely makes more than a handful of API calls a minute. Change the
 * namespace IDs to values that are unique in your Cloudflare account.
 */
const rateLimits = {
  RATE_LIMIT_API: Cloudflare.RateLimit('RateLimitApi', {
    namespaceId: 7401,
    simple: { limit: 60, period: 60 },
  }),
}

const state = Layer.unwrap(
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)
    return dev ? Alchemy.localState() : Cloudflare.state()
  }),
)

export default Alchemy.Stack(
  'polar',
  { providers: Cloudflare.providers(), state },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)
    const sentry = yield* SentryConfig
    const configuredBucket = yield* PhotoBucketName
    const sentryEnv = {
      ...Option.match(sentry.dsn, {
        onNone: () => ({}),
        onSome: (dsn) => ({ SENTRY_DSN: dsn.href }),
      }),
      ...Option.match(sentry.release, {
        onNone: () => ({}),
        onSome: (release) => ({ SENTRY_RELEASE: release }),
      }),
    }
    // Source maps for the API and Ingest Workers. The website build uploads its
    // own through the Sentry plugin in `apps/web/vite.config.ts`.
    const apiPlugins = Option.match(sentry.upload, {
      onNone: () => [],
      onSome: (upload) => [
        sentryRollupPlugin({
          authToken: Redacted.value(upload.authToken),
          org: upload.org,
          project: upload.project,
          ...Option.match(sentry.release, {
            onNone: () => ({}),
            onSome: (name) => ({ release: { name } }),
          }),
        }),
      ],
    })

    // Photos live in R2 and D1. The prod bucket is kept when the stack is
    // destroyed; other stages can be thrown away.
    const Photos =
      !dev && Option.isSome(configuredBucket)
        ? Cloudflare.R2.Bucket.lookup({ name: configuredBucket.value })
        : yield* Cloudflare.R2.Bucket('Photos', dev ? {} : { name: `polar-photos-${stage}` }).pipe(
            Alchemy.RemovalPolicy.retain(stage === 'prod'),
          )

    // Timeline index and category counts live in D1, with migrations applied on deploy.
    const Database = yield* Cloudflare.D1.Database('Database', {
      migrations: './apps/backend/migrations',
    }).pipe(Alchemy.RemovalPolicy.retain(stage === 'prod'))

    // R2 object notifications feed this queue; the Ingest Worker converts each
    // uploaded image to WebP, removes the original, classifies it, and updates
    // the index.
    const PhotoEvents = yield* Cloudflare.Queues.Queue('PhotoEvents')

    const IngestWorker = yield* Cloudflare.Worker('Ingest', {
      main: './apps/backend/src/ingest/worker.ts',
      env: {
        PHOTOS: Photos,
        DB: Database,
        IMAGES: Cloudflare.Images.Images('IMAGES'),
        // Workers AI is not emulated locally; local dev falls back to `other`.
        ...(dev ? {} : { AI: Cloudflare.Workers.AI('AI') }),
        ...sentryEnv,
      },
      build: { input: { plugins: apiPlugins } },
      compatibility,
      observability,
      workersDev: false,
    })

    yield* Cloudflare.Queues.Consumer('PhotoIngestConsumer', {
      queueId: PhotoEvents.queueId,
      scriptName: IngestWorker.workerName,
      settings: {
        batchSize: 4,
        maxConcurrency: 2,
        maxRetries: 3,
        retryDelay: 30,
      },
    })

    // The event notification configuration is a cloud API resource. Local
    // emulation has no bucket event simulation, so tests exercise the queue path
    // through a producer binding instead.
    if (!dev) {
      yield* Cloudflare.R2.BucketEventNotification('PhotoEventsNotification', {
        bucketName: Photos.bucketName,
        queueId: PhotoEvents.queueId,
        rules: [
          {
            actions: [
              'PutObject',
              'CompleteMultipartUpload',
              'CopyObject',
              'DeleteObject',
              'LifecycleDeletion',
            ],
            description: 'Photo uploads and deletions feed the ingest queue',
          },
        ],
      })
    }

    const ApiWorker = yield* Cloudflare.Worker('Api', {
      main: './apps/backend/src/worker.ts',
      // A stable local URL for the service binding. The website takes 5173.
      dev: { port: 1337 },
      env: { PHOTOS: Photos, DB: Database, ...sentryEnv },
      build: { input: { plugins: apiPlugins } },
      compatibility,
      observability,
      // The website reaches the API through its service binding only. Remove
      // this when the API needs its own public URL or custom domain.
      workersDev: false,
    })

    const Website = Cloudflare.Website.Vite('Website', {
      rootDir: 'apps/web',
      main: 'src/worker.ts',
      dev: { port: 5173 },
      env: { API: ApiWorker, ...sentryEnv, ...rateLimits },
      assets: {
        notFoundHandling: 'single-page-application',
        runWorkerFirst: [`${API_PREFIX}/*`, '/assets/*'],
      },
      ...(stage === 'prod' ? { domain: { name: 'polar.nuarthy.my.id' } } : {}),
      compatibility,
      observability,
    })

    const website = yield* Website
    return { url: website.url, bucket: Photos.bucketName }
  }),
)
