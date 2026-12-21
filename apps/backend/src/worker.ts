import * as Sentry from '@sentry/cloudflare'
import { Effect, Layer } from 'effect'
import { PHOTO_MEDIA_PATH } from '@polar/rpc'
import { PhotoStorage } from './contexts/photos/PhotoStorage.ts'
import { PhotoStore } from './contexts/photos/PhotoStore.ts'
import { handlerFor } from './handler.ts'
import { mediaResponse } from './media.ts'
import type { D1DatabaseLike, R2BucketLike } from './platform/bindings.ts'
import { d1PhotoStore } from './platform/d1-photos.ts'
import { r2PhotoStorage } from './platform/r2-photo-storage.ts'

export type Env = Readonly<{
  /** R2 bucket that holds originals and derived WebP photos. */
  PHOTOS: R2BucketLike
  /** D1 database that holds the timeline index and categories. */
  DB: D1DatabaseLike
  SENTRY_DSN?: string
  SENTRY_RELEASE?: string
}>

type Built = Readonly<{
  handler: ReturnType<typeof handlerFor>['handler']
  store: PhotoStore['Service']
  storage: PhotoStorage['Service']
}>

const build = (env: Env): Built => {
  const store = d1PhotoStore(env.DB)
  const storage = r2PhotoStorage(env.PHOTOS)
  return {
    store,
    storage,
    handler: handlerFor({ photos: Layer.succeed(PhotoStore, store) }).handler,
  }
}

let cached: Readonly<{ db: Env['DB']; photos: Env['PHOTOS']; built: Built }> | undefined

const builtFor = (env: Env): Built => {
  if (cached?.db !== env.DB || cached.photos !== env.PHOTOS) {
    cached = { db: env.DB, photos: env.PHOTOS, built: build(env) }
  }
  return cached.built
}

const isMediaPath = (pathname: string): boolean =>
  pathname === PHOTO_MEDIA_PATH || pathname.startsWith(`${PHOTO_MEDIA_PATH}/`)

export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN,
    release: env.SENTRY_RELEASE,
    tracesSampler: ({ parentSampled }) => parentSampled ?? 0.1,
    initialScope: { tags: { service: 'api-worker' } },
  }),
  {
    async fetch(request: Request, env: Env): Promise<Response> {
      const built = builtFor(env)
      if (isMediaPath(new URL(request.url).pathname)) {
        return Effect.runPromise(
          mediaResponse(request).pipe(
            Effect.provideService(PhotoStore, built.store),
            Effect.provideService(PhotoStorage, built.storage),
          ),
        )
      }
      return built.handler(request)
    },
  },
)
