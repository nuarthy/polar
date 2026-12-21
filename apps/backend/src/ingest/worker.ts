import * as Sentry from '@sentry/cloudflare'
import { Effect } from 'effect'
import { ImageConverter } from '../contexts/photos/ImageConverter.ts'
import { ImageClassifier } from '../contexts/photos/ImageClassifier.ts'
import { ingestPhotoEvent } from '../contexts/photos/ingest.ts'
import { PhotoStorage } from '../contexts/photos/PhotoStorage.ts'
import { PhotoStore } from '../contexts/photos/PhotoStore.ts'
import type {
  AiLike,
  D1DatabaseLike,
  ImagesBindingLike,
  R2BucketLike,
} from '../platform/bindings.ts'
import { cloudflareImageConverter } from '../platform/cloudflare-images.ts'
import { d1PhotoStore } from '../platform/d1-photos.ts'
import { r2PhotoStorage } from '../platform/r2-photo-storage.ts'
import { workersAiClassifier } from '../platform/workers-ai-classifier.ts'

export type Env = Readonly<{
  /** R2 bucket that holds originals and derived WebP photos. */
  PHOTOS: R2BucketLike
  /** D1 database that holds the timeline index and categories. */
  DB: D1DatabaseLike
  /** Images binding used to convert uploads to WebP. */
  IMAGES: ImagesBindingLike
  /** Optional Workers AI binding used to categorise photos. */
  AI?: AiLike
  SENTRY_DSN?: string
  SENTRY_RELEASE?: string
}>

type IngestRuntime = Readonly<{
  store: PhotoStore['Service']
  storage: PhotoStorage['Service']
  converter: ImageConverter['Service']
  classifier: ImageClassifier['Service']
}>

const build = (env: Env): IngestRuntime => ({
  store: d1PhotoStore(env.DB),
  storage: r2PhotoStorage(env.PHOTOS),
  converter: cloudflareImageConverter(env.IMAGES),
  classifier: workersAiClassifier(env.AI),
})

let cached:
  | Readonly<{
      db: Env['DB']
      photos: Env['PHOTOS']
      images: Env['IMAGES']
      ai: Env['AI']
      runtime: IngestRuntime
    }>
  | undefined

const runtimeFor = (env: Env): IngestRuntime => {
  if (
    cached?.db !== env.DB ||
    cached.photos !== env.PHOTOS ||
    cached.images !== env.IMAGES ||
    cached.ai !== env.AI
  ) {
    cached = {
      db: env.DB,
      photos: env.PHOTOS,
      images: env.IMAGES,
      ai: env.AI,
      runtime: build(env),
    }
  }
  return cached.runtime
}

type Decision = Readonly<{ retry: boolean; reason?: string }>

const decide = (error: {
  readonly _tag: string
  readonly message: string
  readonly unsupported?: boolean
}): Decision => {
  if (error._tag === 'ImageConversionError' && error.unsupported === true) {
    return { retry: false, reason: 'unsupported image format' }
  }
  return { retry: true, reason: error.message }
}

const processMessage = (body: unknown, runtime: IngestRuntime): Promise<Decision> =>
  Effect.runPromise(
    ingestPhotoEvent(body).pipe(
      Effect.provideService(PhotoStore, runtime.store),
      Effect.provideService(PhotoStorage, runtime.storage),
      Effect.provideService(ImageConverter, runtime.converter),
      Effect.provideService(ImageClassifier, runtime.classifier),
      Effect.as({ retry: false } as const),
      Effect.catch((error) => Effect.succeed(decide(error))),
    ),
  )

const worker = {
  async queue(batch: MessageBatch, env: Env): Promise<void> {
    const runtime = runtimeFor(env)
    for (const message of batch.messages) {
      const outcome = await processMessage(message.body, runtime)
      if (outcome.retry) {
        message.retry()
      } else {
        message.ack()
      }
    }
  },
}

export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN,
    release: env.SENTRY_RELEASE,
    tracesSampler: ({ parentSampled }) => parentSampled ?? 0.1,
    initialScope: { tags: { service: 'ingest-worker' } },
  }),
  worker,
)
