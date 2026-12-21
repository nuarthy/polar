import { Context, type Effect, Schema } from 'effect'

export class PhotoStorageError extends Schema.TaggedError<
  PhotoStorageError,
  { readonly brand: unique symbol }
>()('PhotoStorageError', {
  message: Schema.String,
}) {}

export type StoredPhotoObject = Readonly<{
  bytes: Uint8Array
  contentType: string | null
  etag: string
  size: number
}>

export class PhotoStorage extends Context.Service<
  PhotoStorage,
  Readonly<{
    get: (key: string) => Effect.Effect<StoredPhotoObject | null, PhotoStorageError>
    put: (
      key: string,
      bytes: Uint8Array,
      contentType: string,
    ) => Effect.Effect<void, PhotoStorageError>
    delete: (key: string) => Effect.Effect<void, PhotoStorageError>
  }>
>()('polar/backend/PhotoStorage') {}
