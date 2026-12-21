import { Effect } from 'effect'
import {
  PhotoStorage,
  PhotoStorageError,
  type StoredPhotoObject,
} from '../contexts/photos/PhotoStorage.ts'
import type { R2BucketLike } from './bindings.ts'

const failure = (cause: unknown): PhotoStorageError =>
  new PhotoStorageError({
    message: typeof cause === 'string' ? cause : 'The photo storage request failed.',
  })

/** R2-backed photo storage. */
export const r2PhotoStorage = (bucket: R2BucketLike): PhotoStorage['Service'] => ({
  get: (key: string) =>
    Effect.tryPromise({
      try: async (): Promise<StoredPhotoObject | null> => {
        const object = await bucket.get(key)
        if (object === null) return null
        const buffer = await object.arrayBuffer()
        return {
          bytes: new Uint8Array(buffer),
          contentType: object.httpMetadata?.contentType ?? null,
          etag: object.httpEtag,
          size: object.size,
        }
      },
      catch: failure,
    }),
  put: (key: string, bytes: Uint8Array, contentType: string) =>
    Effect.tryPromise({
      try: async () => {
        await bucket.put(key, bytes, {
          httpMetadata: {
            contentType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        })
      },
      catch: failure,
    }),
  delete: (key: string) =>
    Effect.tryPromise({
      try: async () => {
        await bucket.delete(key)
      },
      catch: failure,
    }),
})
