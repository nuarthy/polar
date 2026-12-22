import { assert, it } from '@effect/vitest'
import { Effect, Layer, Schema } from 'effect'
import { FetchHttpClient } from 'effect/http'
import * as HttpRouter from 'effect/http/HttpRouter'
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from 'effect/rpc'
import { Api, ApiError, RPC_PATH, SystemRpc } from '@polar/rpc'
import type { PhotoRecord } from './contexts/photos/Photo.ts'
import { PhotoStore, PhotoStoreError } from './contexts/photos/PhotoStore.ts'
import { handlerFor } from './handler.ts'

const photo: PhotoRecord = {
  id: 'photo-1',
  sourceKey: 'trip/beach.jpg',
  mediaKey: 'webp/photo-1.webp',
  sourceRemoved: true,
  width: 1600,
  height: 1200,
  takenAt: '2026-07-01T10:00:00.000Z',
  uploadedAt: '2026-07-02T09:00:00.000Z',
  categories: ['nature', 'travel'],
  exif: {
    camera: 'Fujifilm X-T5',
    focalLengthMm: 35,
    iso: 400,
    shutterSpeedSeconds: 0.004,
    aperture: 2.8,
  },
}

const storeWith = (overrides: Partial<PhotoStore['Service']> = {}) =>
  Layer.succeed(
    PhotoStore,
    PhotoStore.of({
      list: Effect.fnUntraced(function* () {
        yield* Effect.void
        return { items: [], hasMore: false }
      }),
      categories: Effect.succeed([]),
      findById: Effect.fnUntraced(function* () {
        yield* Effect.void
        return null
      }),
      upsert: Effect.fnUntraced(function* () {}),
      remove: Effect.fnUntraced(function* () {}),
      ...overrides,
    }),
  )

const handler = handlerFor({ photos: storeWith() })

type WebHandler = Readonly<{
  handler: (request: Request) => Promise<Response>
}>

/**
 * An RPC client protocol whose HTTP requests go straight to a composed handler,
 * so the test covers request encoding, routing, the handler, and error mapping.
 */
const protocolThrough = (webHandler: WebHandler, path: string) =>
  RpcClient.layerProtocolHttp({ url: `http://api.test${path}` }).pipe(
    Layer.provide(RpcSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(
      Layer.succeed(FetchHttpClient.Fetch, async (input, init) =>
        webHandler.handler(new Request(input, init)),
      ),
    ),
  )

it.effect('the API Worker serves the shared RPC contract over HTTP', () =>
  Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    const response = yield* client.systemStatusGet()

    assert.deepStrictEqual(response, { message: 'The API Worker is connected.' })
  }).pipe(Effect.provide(protocolThrough(handler, RPC_PATH))),
)

it.effect('the composition root replaces one context with a fake handler layer', () => {
  const fakeSystem = SystemRpc.toLayer(
    Effect.succeed(
      SystemRpc.of({
        systemStatusGet: () => Effect.succeed({ message: 'From the fake layer.' }),
      }),
    ),
  )

  return Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    const response = yield* client.systemStatusGet()

    assert.deepStrictEqual(response, { message: 'From the fake layer.' })
  }).pipe(
    Effect.provide(
      protocolThrough(handlerFor({ system: fakeSystem, photos: storeWith() }), RPC_PATH),
    ),
  )
})

it.effect('the API Worker rejects unknown paths', () =>
  Effect.gen(function* () {
    const response = yield* Effect.promise(() =>
      handler.handler(new Request('http://api.test/unknown', { method: 'POST' })),
    )

    assert.strictEqual(response.status, 404)
  }),
)

it.effect('photosList returns timeline entries with media paths and a next cursor', () => {
  const fake = storeWith({
    list: Effect.fnUntraced(function* () {
      yield* Effect.void
      return { items: [photo], hasMore: true }
    }),
  })
  const composition = handlerFor({ photos: fake })

  return Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    const page = yield* client.photosList({ limit: 1 })

    assert.strictEqual(page.photos.length, 1)
    assert.deepStrictEqual(page.photos[0], {
      id: photo.id,
      url: `/api/media/${photo.id}`,
      width: 1600,
      height: 1200,
      takenAt: photo.takenAt,
      uploadedAt: photo.uploadedAt,
      categories: ['nature', 'travel'],
      exif: {
        camera: 'Fujifilm X-T5',
        focalLengthMm: 35,
        iso: 400,
        shutterSpeedSeconds: 0.004,
        aperture: 2.8,
      },
    })
    assert.strictEqual(page.nextCursor, `${photo.takenAt}|${photo.id}`)
  }).pipe(Effect.provide(protocolThrough(composition, RPC_PATH)))
})

it.effect('photosList rejects an invalid cursor or limit with a declared ApiError', () => {
  const composition = handlerFor({ photos: storeWith() })

  return Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    const badCursor = yield* Effect.flip(client.photosList({ cursor: 'nope' }))
    const badLimit = yield* Effect.flip(client.photosList({ limit: 0 }))
    const badCategory = yield* Effect.flip(client.photosList({ category: '  ' }))

    assert.strictEqual(badCursor._tag, 'ApiError')
    assert.strictEqual(badCursor.message, 'Invalid cursor.')
    assert.strictEqual(badLimit.message, 'Limit must be from 1 to 100.')
    assert.strictEqual(badCategory.message, 'Category must not be empty.')
  }).pipe(Effect.provide(protocolThrough(composition, RPC_PATH)))
})

it.effect('categoriesList returns category counts', () => {
  const fake = storeWith({
    categories: Effect.succeed([
      { name: 'nature', count: 4 },
      { name: 'travel', count: 2 },
    ]),
  })
  const composition = handlerFor({ photos: fake })

  return Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    const response = yield* client.categoriesList()

    assert.deepStrictEqual(response, {
      categories: [
        { name: 'nature', count: 4 },
        { name: 'travel', count: 2 },
      ],
    })
  }).pipe(Effect.provide(protocolThrough(composition, RPC_PATH)))
})

it.effect('a store outage becomes a declared ApiError', () => {
  const failing = storeWith({
    list: Effect.fnUntraced(function* (): Effect.fn.Return<never, PhotoStoreError> {
      return yield* new PhotoStoreError({ message: 'database down' })
    }),
  })
  const composition = handlerFor({ photos: failing })

  return Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    const failure = yield* Effect.flip(client.photosList({}))

    assert.strictEqual(failure._tag, 'ApiError')
    assert.strictEqual(failure.message, 'Photos are unavailable. Try again.')
  }).pipe(Effect.provide(protocolThrough(composition, RPC_PATH)))
})

const failurePath = '/api/failure'

const FailureRpc = RpcGroup.make(
  Rpc.make('failure', {
    success: Schema.Void,
    error: ApiError,
  }),
)

const failureHandler = HttpRouter.toWebHandler(
  RpcServer.layerHttp({
    group: FailureRpc,
    path: failurePath,
    protocol: 'http',
  }).pipe(
    Layer.provide(
      FailureRpc.toLayer(
        Effect.succeed(
          FailureRpc.of({
            failure: () => Effect.fail(new ApiError({ message: 'Declared failure' })),
          }),
        ),
      ),
    ),
    Layer.provideMerge(RpcSerialization.layerJson),
  ),
)

it.effect('a declared ApiError crosses the RPC transport', () =>
  Effect.gen(function* () {
    const client = yield* RpcClient.make(FailureRpc)
    const failure = yield* Effect.flip(client.failure())

    assert.instanceOf(failure, ApiError)
    assert.strictEqual(failure.message, 'Declared failure')
  }).pipe(Effect.provide(protocolThrough(failureHandler, failurePath))),
)
