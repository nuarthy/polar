import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Test from '@alchemy.run/test/Vitest'
import { assert } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientRequest } from 'effect/http'
import { RpcClient, RpcSerialization } from 'effect/rpc'
import { Api, RPC_PATH, type PhotoList } from '@polar/rpc'
import { compatibility, observability } from '../../../../workers.ts'

const { test } = Test.make({
  providers: Cloudflare.providers(),
  dev: true,
})

/** A 16x16 PNG gradient, base64-encoded, used to exercise real WebP conversion. */
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAABlElEQVR42g3L0QBAIQxA0RRSSCGFFKYwhV2EFFJIYQpTmMIUeu/8n9ZonTZok7ZoQlOa0Tbt0C7NaUFLWtEerTV6pw/6pC+60JVu9E0/9Et3etCTXvRH/8PojMGYjMUQhjKMsRmHcRnOCEYyivEYf5idOZiTuZjCVKYxN/MwL9OZwUxmMR/zD6uzBmuyFktYyjLWZh3WZTkrWMkq1mP9QToykIksRBBFDNnIQS7iSCCJFPKQP2hHBzrRhQqqqKEbPehFHQ000UIf+gfr2MAmtjDBFDNsYwe7mGOBJVbYw/6wO3uwJ3uxha1sY2/2YV+2s4Od7GI/9h9O5wzO5CyOcJRjnM05nMtxTnCSU5zH+cPt3MGd3MUVrnKNu7mHe7nODW5yi/u4f/COD3ziCxdcccM3fvCLOx544oU//A/RiUFMYhFCKGHEJg5xCSeCSKKIR/whOznISS5SSCWN3OQhL+lkkEkW+cg/VKcGNalFCaWUUZs61KWcCiqpoh71h9d5gzd5iyc85Rlv8w7v8pwXvOQV7/E+91x3EGkhLxsAAAAASUVORK5CYII='

const samplePng = (): Uint8Array => {
  const binary = atob(SAMPLE_PNG_BASE64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

const HELPER_SCRIPT = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/upload') {
      const key = url.searchParams.get('key')
      const eventTime = url.searchParams.get('eventTime')
      const bytes = await request.arrayBuffer()
      const contentType = request.headers.get('content-type') || 'application/octet-stream'
      const stored = await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType } })
      await env.PHOTO_EVENTS.send({
        account: 'local-account',
        action: 'PutObject',
        bucket: 'local-bucket',
        object: { key, size: bytes.byteLength, eTag: stored.etag },
        eventTime,
      }, { contentType: 'json' })
      return Response.json({ ok: true })
    }
    if (url.pathname === '/delete') {
      const key = url.searchParams.get('key')
      await env.PHOTOS.delete(key)
      await env.PHOTO_EVENTS.send({
        account: 'local-account',
        action: 'DeleteObject',
        bucket: 'local-bucket',
        object: { key },
      }, { contentType: 'json' })
      return Response.json({ ok: true })
    }
    if (url.pathname === '/object') {
      const key = url.searchParams.get('key')
      const object = await env.PHOTOS.get(key)
      if (object === null) return Response.json({ exists: false })
      return Response.json({
        exists: true,
        contentType: object.httpMetadata?.contentType ?? null,
        size: object.size,
      })
    }
    return new Response('helper')
  },
}
`

const rpcClientLayer = (url: string) =>
  RpcClient.layerProtocolHttp({ url: new URL(RPC_PATH, url).href }).pipe(
    Layer.provide(RpcSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
  )

const sleep = (millis: number) => Effect.sleep(`${millis} millis`)

const waitForPhotoCount = (url: string, expected: number) =>
  Effect.gen(function* () {
    const client = yield* RpcClient.make(Api)
    let last: PhotoList = { photos: [], nextCursor: null }
    for (let attempt = 0; attempt < 150; attempt += 1) {
      last = yield* client.photosList({})
      if (last.photos.length === expected) return last
      yield* sleep(100)
    }
    return last
  }).pipe(Effect.provide(rpcClientLayer(url)))

const EVENT_TIME = '2026-07-02T09:00:00.000Z'

test.provider(
  'an R2 upload becomes a WebP photo on the timeline and deletion removes it',
  (stack) =>
    Effect.gen(function* () {
      // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- ScratchStack erases provider errors; orDie closes them at this test boundary.
      const deployed = yield* stack
        .deploy(
          Effect.gen(function* () {
            const Photos = yield* Cloudflare.R2.Bucket('Photos', { forceDestroy: true })
            const Database = yield* Cloudflare.D1.Database('Database', {
              migrations: './migrations',
            })
            const PhotoEvents = yield* Cloudflare.Queues.Queue('PhotoEvents')
            const Ingest = yield* Cloudflare.Worker('Ingest', {
              main: './src/ingest/worker.ts',
              env: {
                PHOTOS: Photos,
                DB: Database,
                IMAGES: Cloudflare.Images.Images('IMAGES'),
              },
              compatibility,
              observability,
              workersDev: false,
            })
            yield* Cloudflare.Queues.Consumer('Consumer', {
              queueId: PhotoEvents.queueId,
              scriptName: Ingest.workerName,
              settings: { maxWaitTimeMs: 1000 },
            })
            const ApiWorker = yield* Cloudflare.Worker('Api', {
              main: './src/worker.ts',
              env: { PHOTOS: Photos, DB: Database },
              compatibility,
              observability,
            })
            const Helper = yield* Cloudflare.Worker('Helper', {
              script: HELPER_SCRIPT,
              env: { PHOTOS: Photos, PHOTO_EVENTS: PhotoEvents },
              compatibility,
              observability,
            })
            return {
              apiUrl: ApiWorker.url,
              helperUrl: Helper.url,
            }
          }),
        )
        .pipe(Effect.orDie)

      const apiUrl = yield* Effect.fromNullishOr(deployed.apiUrl).pipe(Effect.orDie)
      const helperUrl = yield* Effect.fromNullishOr(deployed.helperUrl).pipe(Effect.orDie)
      const uploadUrl = new URL('/upload', helperUrl)
      uploadUrl.searchParams.set('key', 'albums/sample.png')
      uploadUrl.searchParams.set('eventTime', EVENT_TIME)

      const uploadResponse = yield* HttpClient.execute(
        HttpClientRequest.post(uploadUrl).pipe(
          HttpClientRequest.bodyUint8Array(samplePng(), 'image/png'),
        ),
      ).pipe(Effect.provide(FetchHttpClient.layer))
      assert.strictEqual(uploadResponse.status, 200)

      const page = yield* waitForPhotoCount(apiUrl, 1)
      assert.strictEqual(page.photos.length, 1)
      const photo = page.photos[0]
      if (photo === undefined) {
        assert.fail('The uploaded photo did not reach the timeline.')
      }
      assert.strictEqual(photo.width, 16)
      assert.strictEqual(photo.height, 16)
      assert.strictEqual(photo.takenAt, EVENT_TIME)
      assert.strictEqual(photo.uploadedAt, EVENT_TIME)
      assert.deepStrictEqual(photo.categories, ['other'])
      assert.deepStrictEqual(photo.exif, {
        camera: null,
        focalLengthMm: null,
        iso: null,
        shutterSpeedSeconds: null,
        aperture: null,
      })
      assert.strictEqual(photo.url, `/api/media/${photo.id}`)

      const categories = yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Api)
        return yield* client.categoriesList()
      }).pipe(Effect.provide(rpcClientLayer(apiUrl)))
      assert.deepStrictEqual(categories, { categories: [{ name: 'other', count: 1 }] })

      const media = yield* HttpClient.get(new URL(photo.url, apiUrl).href).pipe(
        Effect.provide(FetchHttpClient.layer),
      )
      assert.strictEqual(media.status, 200)
      assert.strictEqual(media.headers['content-type'], 'image/webp')
      const mediaBytes = new Uint8Array(yield* media.arrayBuffer)
      assert.isAbove(mediaBytes.length, 12)
      assert.strictEqual(new TextDecoder().decode(mediaBytes.subarray(0, 4)), 'RIFF')
      assert.strictEqual(new TextDecoder().decode(mediaBytes.subarray(8, 12)), 'WEBP')

      const derivedKey = `webp/${photo.id}.webp`
      const storedObject = yield* HttpClient.get(
        new URL(`/object?key=${encodeURIComponent(derivedKey)}`, helperUrl).href,
      ).pipe(Effect.provide(FetchHttpClient.layer))
      assert.include(JSON.stringify(yield* storedObject.json), '"contentType":"image/webp"')

      const originalObject = yield* HttpClient.get(
        new URL(`/object?key=${encodeURIComponent('albums/sample.png')}`, helperUrl).href,
      ).pipe(Effect.provide(FetchHttpClient.layer))
      assert.include(JSON.stringify(yield* originalObject.json), '"exists":false')

      const cleanupUrl = new URL('/delete', helperUrl)
      cleanupUrl.searchParams.set('key', 'albums/sample.png')
      const cleanupResponse = yield* HttpClient.execute(HttpClientRequest.post(cleanupUrl)).pipe(
        Effect.provide(FetchHttpClient.layer),
      )
      assert.strictEqual(cleanupResponse.status, 200)
      yield* sleep(2000)

      const afterCleanup = yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Api)
        return yield* client.photosList({})
      }).pipe(Effect.provide(rpcClientLayer(apiUrl)))
      assert.strictEqual(afterCleanup.photos.length, 1)

      const stillServed = yield* HttpClient.get(new URL(photo.url, apiUrl).href).pipe(
        Effect.provide(FetchHttpClient.layer),
      )
      assert.strictEqual(stillServed.status, 200)

      const deleteUrl = new URL('/delete', helperUrl)
      deleteUrl.searchParams.set('key', derivedKey)
      const deleteResponse = yield* HttpClient.execute(HttpClientRequest.post(deleteUrl)).pipe(
        Effect.provide(FetchHttpClient.layer),
      )
      assert.strictEqual(deleteResponse.status, 200)

      const empty = yield* waitForPhotoCount(apiUrl, 0)
      assert.strictEqual(empty.photos.length, 0)

      const gone = yield* HttpClient.get(new URL(photo.url, apiUrl).href).pipe(
        Effect.provide(FetchHttpClient.layer),
      )
      assert.strictEqual(gone.status, 404)

      const deletedObject = yield* HttpClient.get(
        new URL(`/object?key=${encodeURIComponent(derivedKey)}`, helperUrl).href,
      ).pipe(Effect.provide(FetchHttpClient.layer))
      assert.include(JSON.stringify(yield* deletedObject.json), '"exists":false')
    }).pipe(Effect.scoped, Effect.provide(FetchHttpClient.layer)),
  { timeout: 60_000 },
)
