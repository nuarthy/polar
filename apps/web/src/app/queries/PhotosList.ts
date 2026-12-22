import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { Photo, type PhotoList as PhotoListValue } from '@polar/rpc'
import { ApiRpc } from '../../platform/rpc.ts'

const PAGE_LIMIT = 100

const newestFirst = (photos: ReadonlyArray<Photo>): ReadonlyArray<Photo> =>
  [...photos].sort((left, right) => {
    const byTakenAt = right.takenAt.localeCompare(left.takenAt)
    return byTakenAt !== 0 ? byTakenAt : right.id.localeCompare(left.id)
  })

/**
 * Reads every page of the live photo timeline. The gallery groups photos by
 * year, so one request is not enough once the archive grows past one page.
 */
export class PhotosList extends Query.Service<PhotosList>()('polar/PhotosList', {
  args: { attempt: Schema.Int },
  success: Schema.Array(Photo),
  error: Schema.String,
  staleTime: '30 seconds',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const rpc = yield* ApiRpc
      return Effect.fn('PhotosList.fetch')(
        function* () {
          const photos: Array<Photo> = []
          let cursor: string | null = null
          let more = true
          while (more) {
            const page: PhotoListValue = yield* rpc.photosList(
              cursor === null ? { limit: PAGE_LIMIT } : { limit: PAGE_LIMIT, cursor },
            )
            photos.push(...page.photos)
            cursor = page.nextCursor
            more = cursor !== null
          }
          return newestFirst(photos)
        },
        Effect.mapError((error) => error.message),
      )
    }),
  )
}
