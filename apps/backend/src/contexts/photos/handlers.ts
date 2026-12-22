import { Effect } from 'effect'
import { ApiError, PhotosRpc, photoMediaPath, type Photo } from '@polar/rpc'
import type { PhotoCursor, PhotoListQuery, PhotoRecord } from './Photo.ts'
import { PhotoStore } from './PhotoStore.ts'

const DEFAULT_LIMIT = 30
const MAX_LIMIT = 100

const encodeCursor = (cursor: PhotoCursor): string => `${cursor.takenAt}|${cursor.id}`

const decodeCursor = (cursor: string): PhotoCursor | null => {
  const separator = cursor.indexOf('|')
  if (separator <= 0 || separator === cursor.length - 1) return null
  const takenAt = cursor.slice(0, separator)
  const id = cursor.slice(separator + 1)
  if (takenAt.length === 0 || id.length === 0 || id.includes('|')) return null
  return { takenAt, id }
}

const toWirePhoto = (photo: PhotoRecord): Photo => ({
  id: photo.id,
  url: photoMediaPath(photo.id),
  width: photo.width,
  height: photo.height,
  takenAt: photo.takenAt,
  uploadedAt: photo.uploadedAt,
  categories: [...photo.categories],
  exif: { ...photo.exif },
})

const unavailable = Effect.fail(new ApiError({ message: 'Photos are unavailable. Try again.' }))

export const PhotosHandlers = PhotosRpc.toLayer(
  Effect.gen(function* () {
    const store = yield* PhotoStore
    return PhotosRpc.of({
      photosList: Effect.fn('Photos.list')(function* ({ cursor, limit, category }) {
        const pageSize = limit ?? DEFAULT_LIMIT
        if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_LIMIT) {
          return yield* new ApiError({ message: `Limit must be from 1 to ${MAX_LIMIT}.` })
        }
        const trimmedCategory = category?.trim()
        if (trimmedCategory === '') {
          return yield* new ApiError({ message: 'Category must not be empty.' })
        }
        const after = cursor === undefined ? undefined : decodeCursor(cursor)
        if (cursor !== undefined && after === null) {
          return yield* new ApiError({ message: 'Invalid cursor.' })
        }
        const query: PhotoListQuery = {
          limit: pageSize,
          ...(after === undefined || after === null ? {} : { after }),
          ...(trimmedCategory === undefined ? {} : { category: trimmedCategory }),
        }
        const result = yield* store.list(query).pipe(Effect.catch(() => unavailable))
        const last = result.items.at(-1)
        return {
          photos: result.items.map(toWirePhoto),
          nextCursor: result.hasMore && last !== undefined ? encodeCursor(last) : null,
        }
      }),
      categoriesList: Effect.fn('Photos.categories')(function* () {
        const categories = yield* store.categories.pipe(Effect.catch(() => unavailable))
        return { categories: categories.map((entry) => ({ ...entry })) }
      }),
    })
  }),
)
