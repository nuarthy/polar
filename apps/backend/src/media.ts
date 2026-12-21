import { Effect } from 'effect'
import { PHOTO_MEDIA_PATH } from '@polar/rpc'
import { PhotoStorage } from './contexts/photos/PhotoStorage.ts'
import { PhotoStore } from './contexts/photos/PhotoStore.ts'

const notFound = (): Response =>
  new Response('Not found.', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })

const unavailable = (): Response =>
  new Response('Photo is unavailable.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const PHOTO_ID = /^[A-Za-z0-9_-]+$/

/**
 * Serves a photo's WebP derivative from R2. Only ids derived from source keys
 * reach this handler, and the bucket stays private behind the API Worker.
 */
export const mediaResponse = Effect.fn('Photos.media')(function* (request: Request) {
  const url = new URL(request.url)
  const prefix = `${PHOTO_MEDIA_PATH}/`
  if (!url.pathname.startsWith(prefix)) return notFound()
  const id = url.pathname.slice(prefix.length)
  if (id.length === 0 || !PHOTO_ID.test(id)) return notFound()
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed.', {
      status: 405,
      headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }

  const store = yield* PhotoStore
  const storage = yield* PhotoStorage

  const photo = yield* store.findById(id).pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.orElseSucceed(() => ({ ok: false as const })),
  )
  if (!photo.ok) return unavailable()
  if (photo.value === null) return notFound()

  const stored = yield* storage.get(photo.value.mediaKey).pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.orElseSucceed(() => ({ ok: false as const })),
  )
  if (!stored.ok) return unavailable()
  if (stored.value === null) return notFound()

  const headers: Record<string, string> = {
    'Content-Type': 'image/webp',
    'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    ETag: stored.value.etag,
  }
  const ifNoneMatch = request.headers.get('If-None-Match')
  if (ifNoneMatch !== null && ifNoneMatch === stored.value.etag) {
    return new Response(null, { status: 304, headers })
  }
  if (request.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: { ...headers, 'Content-Length': String(stored.value.size) },
    })
  }
  const body = new ArrayBuffer(stored.value.bytes.byteLength)
  new Uint8Array(body).set(stored.value.bytes)
  return new Response(body, {
    status: 200,
    headers: { ...headers, 'Content-Length': String(body.byteLength) },
  })
})
