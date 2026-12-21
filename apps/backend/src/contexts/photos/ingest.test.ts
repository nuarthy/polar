import { assert, it } from '@effect/vitest'
import { Effect, Ref } from 'effect'
import { ImageClassificationError, ImageClassifier } from './ImageClassifier.ts'
import { ImageConversionError, ImageConverter } from './ImageConverter.ts'
import { ingestPhotoEvent, mediaKeyForId, photoIdFromKey } from './ingest.ts'
import type { PhotoRecord } from './Photo.ts'
import { PhotoStorage, type StoredPhotoObject } from './PhotoStorage.ts'
import { PhotoStore } from './PhotoStore.ts'

const SOURCE_KEY = 'trips/2026/beach.jpg'
const PHOTO_ID = photoIdFromKey(SOURCE_KEY)
const EVENT_TIME = '2026-07-02T09:00:00.000Z'

type HarnessOptions = Readonly<{
  objects?: ReadonlyArray<readonly [string, StoredPhotoObject]>
  conversionError?: ImageConversionError
  classificationError?: ImageClassificationError
  categories?: ReadonlyArray<string>
}>

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

const makeHarness = Effect.fnUntraced(function* (options: HarnessOptions = {}) {
  const photoMap = yield* Ref.make(new Map<string, PhotoRecord>())
  const objectMap = yield* Ref.make(new Map<string, StoredPhotoObject>(options.objects ?? []))
  const storedType = new Map<string, string>()

  const store = PhotoStore.of({
    list: Effect.fnUntraced(function* () {
      const items = [...(yield* Ref.get(photoMap)).values()]
      return { items, hasMore: false }
    }),
    categories: Effect.succeed([]),
    findById: Effect.fnUntraced(function* (id: string) {
      return (yield* Ref.get(photoMap)).get(id) ?? null
    }),
    upsert: Effect.fnUntraced(function* (photo: PhotoRecord) {
      yield* Ref.update(photoMap, (current) => new Map(current).set(photo.id, photo))
    }),
    remove: Effect.fnUntraced(function* (id: string) {
      yield* Ref.update(photoMap, (current) => {
        const next = new Map(current)
        next.delete(id)
        return next
      })
    }),
  })

  const storage = PhotoStorage.of({
    get: Effect.fnUntraced(function* (key: string) {
      return (yield* Ref.get(objectMap)).get(key) ?? null
    }),
    put: Effect.fnUntraced(function* (key: string, value: Uint8Array, contentType: string) {
      storedType.set(key, contentType)
      yield* Ref.update(objectMap, (current) =>
        new Map(current).set(key, {
          bytes: value,
          contentType,
          etag: `"etag-${key}"`,
          size: value.byteLength,
        }),
      )
    }),
    delete: Effect.fnUntraced(function* (key: string) {
      yield* Ref.update(objectMap, (current) => {
        const next = new Map(current)
        next.delete(key)
        return next
      })
    }),
  })

  const converter = ImageConverter.of({
    convert: Effect.fnUntraced(function* () {
      if (options.conversionError !== undefined) return yield* options.conversionError
      return {
        bytes: bytes('webp-bytes'),
        width: 800,
        height: 600,
        contentType: 'image/webp',
      }
    }),
  })

  const classifier = ImageClassifier.of({
    classify: Effect.fnUntraced(function* () {
      if (options.classificationError !== undefined) return yield* options.classificationError
      return options.categories ?? ['nature', 'travel']
    }),
  })

  return {
    store,
    storage,
    converter,
    classifier,
    photos: () => Ref.get(photoMap),
    objects: () => Ref.get(objectMap),
    storedType,
  }
})
const provide = <A, E>(
  harness: Readonly<{
    store: PhotoStore['Service']
    storage: PhotoStorage['Service']
    converter: ImageConverter['Service']
    classifier: ImageClassifier['Service']
  }>,
  effect: Effect.Effect<A, E, PhotoStore | PhotoStorage | ImageConverter | ImageClassifier>,
) =>
  effect.pipe(
    Effect.provideService(PhotoStore, harness.store),
    Effect.provideService(PhotoStorage, harness.storage),
    Effect.provideService(ImageConverter, harness.converter),
    Effect.provideService(ImageClassifier, harness.classifier),
  )

it.effect('a new R2 upload becomes a WebP derivative and a timeline record', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: bytes('jpeg-bytes'),
            contentType: 'image/jpeg',
            etag: '"source"',
            size: 10,
          },
        ],
      ],
    })

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        account: 'account',
        action: 'PutObject',
        bucket: 'polar-photos-prod',
        object: { key: SOURCE_KEY, size: 10, eTag: 'source' },
        eventTime: EVENT_TIME,
      }),
    )

    assert.strictEqual(outcome.kind, 'upserted')
    if (outcome.kind !== 'upserted') return
    assert.deepStrictEqual(outcome.photo, {
      id: PHOTO_ID,
      sourceKey: SOURCE_KEY,
      mediaKey: mediaKeyForId(PHOTO_ID),
      width: 800,
      height: 600,
      takenAt: EVENT_TIME,
      uploadedAt: EVENT_TIME,
      categories: ['nature', 'travel'],
    })

    const objects = yield* harness.objects()
    const derived = objects.get(mediaKeyForId(PHOTO_ID))
    assert.isDefined(derived)
    assert.strictEqual(derived?.contentType, 'image/webp')
    assert.strictEqual(new TextDecoder().decode(derived?.bytes), 'webp-bytes')
    assert.strictEqual(harness.storedType.get(mediaKeyForId(PHOTO_ID)), 'image/webp')
    assert.strictEqual((yield* harness.photos()).size, 1)
  }),
)

it.effect('derived WebP writes and non-image objects do not trigger ingestion', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness()

    const derived = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: `webp/${PHOTO_ID}.webp` },
        eventTime: EVENT_TIME,
      }),
    )
    const text = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: 'notes/readme.txt' },
        eventTime: EVENT_TIME,
      }),
    )
    const missing = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: 'trips/missing.jpg' },
        eventTime: EVENT_TIME,
      }),
    )

    assert.strictEqual(derived.kind, 'ignored')
    assert.strictEqual(text.kind, 'ignored')
    assert.strictEqual(missing.kind, 'ignored')
    assert.strictEqual((yield* harness.photos()).size, 0)
    assert.strictEqual((yield* harness.objects()).size, 0)
  }),
)

it.effect('a multipart upload creates the same photo record', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: bytes('jpeg-bytes'),
            contentType: null,
            etag: '"source"',
            size: 10,
          },
        ],
      ],
    })

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'CompleteMultipartUpload',
        object: { key: SOURCE_KEY },
        eventTime: EVENT_TIME,
      }),
    )

    assert.strictEqual(outcome.kind, 'upserted')
  }),
)

it.effect('DeleteObject removes the indexed photo and its WebP derivative', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: bytes('jpeg-bytes'),
            contentType: 'image/jpeg',
            etag: '"source"',
            size: 10,
          },
        ],
      ],
    })
    yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: SOURCE_KEY },
        eventTime: EVENT_TIME,
      }),
    )

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'DeleteObject',
        object: { key: SOURCE_KEY },
      }),
    )
    const again = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'DeleteObject',
        object: { key: SOURCE_KEY },
      }),
    )

    assert.deepStrictEqual(outcome, { kind: 'deleted', photoId: PHOTO_ID })
    assert.strictEqual(again.kind, 'ignored')
    assert.strictEqual((yield* harness.photos()).size, 0)
    assert.isUndefined((yield* harness.objects()).get(mediaKeyForId(PHOTO_ID)))
  }),
)

it.effect('unsupported images are ignored rather than retried', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: bytes('not-an-image'),
            contentType: 'image/jpeg',
            etag: '"source"',
            size: 10,
          },
        ],
      ],
      conversionError: new ImageConversionError({ message: 'bad input', unsupported: true }),
    })

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: SOURCE_KEY },
        eventTime: EVENT_TIME,
      }),
    )

    assert.strictEqual(outcome.kind, 'ignored')
    assert.strictEqual((yield* harness.photos()).size, 0)
  }),
)

it.effect('a transient conversion failure is returned so the queue retries it', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: bytes('jpeg-bytes'),
            contentType: 'image/jpeg',
            etag: '"source"',
            size: 10,
          },
        ],
      ],
      conversionError: new ImageConversionError({ message: 'service down', unsupported: false }),
    })

    const failure = yield* Effect.flip(
      provide(
        harness,
        ingestPhotoEvent({
          action: 'PutObject',
          object: { key: SOURCE_KEY },
          eventTime: EVENT_TIME,
        }),
      ),
    )

    assert.strictEqual(failure._tag, 'ImageConversionError')
  }),
)

it.effect('classifier failure falls back to other and still publishes the photo', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: bytes('jpeg-bytes'),
            contentType: 'image/jpeg',
            etag: '"source"',
            size: 10,
          },
        ],
      ],
      classificationError: new ImageClassificationError({ message: 'model unavailable' }),
    })

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: SOURCE_KEY },
        eventTime: EVENT_TIME,
      }),
    )

    assert.strictEqual(outcome.kind, 'upserted')
    if (outcome.kind !== 'upserted') return
    assert.deepStrictEqual(outcome.photo.categories, ['other'])
  }),
)
