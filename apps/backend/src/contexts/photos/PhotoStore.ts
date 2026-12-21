import { Context, type Effect, Schema } from 'effect'
import type { CategoryCount, PhotoListQuery, PhotoListResult, PhotoRecord } from './Photo.ts'

export class PhotoStoreError extends Schema.TaggedError<
  PhotoStoreError,
  { readonly brand: unique symbol }
>()('PhotoStoreError', {
  message: Schema.String,
}) {}

export class PhotoStore extends Context.Service<
  PhotoStore,
  Readonly<{
    list: (query: PhotoListQuery) => Effect.Effect<PhotoListResult, PhotoStoreError>
    categories: Effect.Effect<ReadonlyArray<CategoryCount>, PhotoStoreError>
    findById: (id: string) => Effect.Effect<PhotoRecord | null, PhotoStoreError>
    upsert: (photo: PhotoRecord) => Effect.Effect<void, PhotoStoreError>
    remove: (id: string) => Effect.Effect<void, PhotoStoreError>
  }>
>()('polar/backend/PhotoStore') {}
