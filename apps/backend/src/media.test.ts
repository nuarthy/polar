import { assert, it } from '@effect/vitest'
import { Effect } from 'effect'
import type { PhotoRecord } from './contexts/photos/Photo.ts'
import { PhotoStorage, PhotoStorageError } from './contexts/photos/PhotoStorage.ts'
import { PhotoStore, PhotoStoreError } from './contexts/photos/PhotoStore.ts'
import { mediaResponse } from './media.ts'

const photo: PhotoRecord = {
  id: 'photo-1',
  sourceKey: 'trip/beach.jpg',
  mediaKey: 'webp/photo-1.webp',
  sourceRemoved: true,
  width: 800,
  height: 600,
  takenAt: '2026-07-01T10:00:00.000Z',
  uploadedAt: '2026-07-01T10:00:00.000Z',
  categories: ['nature'],
  exif: {
    camera: 'Fujifilm X-T5',
    focalLengthMm: 35,
    iso: 400,
    shutterSpeedSeconds: 0.004,
    aperture: 2.8,
  },
}

const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x57, 0x45, 0x42, 0x50])

const setup = (options?: Readonly<{ storeFails?: boolean; storageFails?: boolean }>) => {
  const store = PhotoStore.of({
    list: Effect.fnUntraced(function* () {
      yield* Effect.void
      return { items: [], hasMore: false }
    }),
    categories: Effect.succeed([]),
    findById: Effect.fnUntraced(function* (id: string) {
      if (options?.storeFails === true) {
        return yield* new PhotoStoreError({ message: 'down' })
      }
      return id === photo.id ? photo : null
    }),
    upsert: Effect.fnUntraced(function* () {}),
    remove: Effect.fnUntraced(function* () {}),
  })
  const storage = PhotoStorage.of({
    get: Effect.fnUntraced(function* (key: string) {
      if (options?.storageFails === true) {
        return yield* new PhotoStorageError({ message: 'down' })
      }
      if (key !== photo.mediaKey) return null
      return {
        bytes: webpBytes,
        contentType: 'image/webp',
        etag: '"etag-1"',
        size: webpBytes.length,
      }
    }),
    put: Effect.fnUntraced(function* () {}),
    delete: Effect.fnUntraced(function* () {}),
  })
  return { store, storage }
}

const requestFor = (path: string, init?: RequestInit) =>
  new Request(`https://polar.test${path}`, init)

const runMedia = (request: Request, services: ReturnType<typeof setup>): Effect.Effect<Response> =>
  mediaResponse(request).pipe(
    Effect.provideService(PhotoStore, services.store),
    Effect.provideService(PhotoStorage, services.storage),
  )

it.effect('serves a stored WebP with caching and ETag headers', () =>
  Effect.gen(function* () {
    const request = requestFor(`/api/media/${photo.id}`)
    const response = yield* runMedia(request, setup())

    assert.strictEqual(response.status, 200)
    assert.strictEqual(response.headers.get('Content-Type'), 'image/webp')
    assert.strictEqual(response.headers.get('ETag'), '"etag-1"')
    assert.include(response.headers.get('Cache-Control') ?? '', 'public')
    assert.strictEqual(response.headers.get('Content-Length'), String(webpBytes.length))
    assert.deepStrictEqual(
      new Uint8Array(yield* Effect.promise(() => response.arrayBuffer())),
      webpBytes,
    )
  }),
)

it.effect('supports HEAD and conditional requests', () =>
  Effect.gen(function* () {
    const services = setup()
    const head = yield* runMedia(requestFor(`/api/media/${photo.id}`, { method: 'HEAD' }), services)
    const conditional = yield* runMedia(
      requestFor(`/api/media/${photo.id}`, { headers: { 'If-None-Match': '"etag-1"' } }),
      services,
    )

    assert.strictEqual(head.status, 200)
    assert.isNull(head.body)
    assert.strictEqual(head.headers.get('Content-Length'), String(webpBytes.length))
    assert.strictEqual(conditional.status, 304)
  }),
)

it.effect('returns 404 for unknown ids and 405 for unsupported methods', () =>
  Effect.gen(function* () {
    const services = setup()
    const unknown = yield* runMedia(requestFor('/api/media/missing'), services)
    const badId = yield* runMedia(requestFor('/api/media/not!valid'), services)
    const post = yield* runMedia(requestFor(`/api/media/${photo.id}`, { method: 'POST' }), services)

    assert.strictEqual(unknown.status, 404)
    assert.strictEqual(badId.status, 404)
    assert.strictEqual(post.status, 405)
  }),
)

it.effect('returns 503 when the store or bucket fails', () =>
  Effect.gen(function* () {
    const storeDown = yield* runMedia(
      requestFor(`/api/media/${photo.id}`),
      setup({ storeFails: true }),
    )
    const storageDown = yield* runMedia(
      requestFor(`/api/media/${photo.id}`),
      setup({ storageFails: true }),
    )

    assert.strictEqual(storeDown.status, 503)
    assert.strictEqual(storageDown.status, 503)
  }),
)
