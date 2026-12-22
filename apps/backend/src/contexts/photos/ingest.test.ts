import { assert, it } from '@effect/vitest'
import { Effect, Ref } from 'effect'
import { ImageClassificationError, ImageClassifier } from './ImageClassifier.ts'
import { ImageConversionError, ImageConverter } from './ImageConverter.ts'
import { ingestPhotoEvent, mediaKeyForId, photoIdFromKey } from './ingest.ts'
import type { PhotoExif, PhotoRecord } from './Photo.ts'
import { PhotoStorage, type StoredPhotoObject } from './PhotoStorage.ts'
import { PhotoStore } from './PhotoStore.ts'

const NO_EXIF: PhotoExif = {
  camera: null,
  focalLengthMm: null,
  iso: null,
  shutterSpeedSeconds: null,
  aperture: null,
}

const exifJpeg = (): Uint8Array => {
  const ascii = (text: string): Array<number> =>
    Array.from(text, (character) => character.charCodeAt(0))
  const u16 = (value: number): Array<number> => [value & 0xff, (value >> 8) & 0xff]
  const u32 = (value: number): Array<number> => [
    value & 0xff,
    (value >> 8) & 0xff,
    (value >> 16) & 0xff,
    (value >> 24) & 0xff,
  ]
  type Spec = Readonly<{ tag: number; type: number; count: number; bytes: ReadonlyArray<number> }>
  const text = (tag: number, value: string): Spec => ({
    tag,
    type: 2,
    count: value.length + 1,
    bytes: [...ascii(value), 0],
  })
  const rational = (tag: number, numerator: number, denominator: number): Spec => ({
    tag,
    type: 5,
    count: 1,
    bytes: [...u32(numerator), ...u32(denominator)],
  })
  const ifd0Size = 2 + 3 * 12 + 4
  const ifd0: Array<Spec> = [
    text(0x010f, 'FUJIFILM'),
    text(0x0110, 'X-T5'),
    { tag: 0x8769, type: 4, count: 1, bytes: u32(8 + ifd0Size) },
  ]
  const exif: Array<Spec> = [
    rational(0x829a, 1, 250),
    rational(0x829d, 28, 10),
    { tag: 0x8827, type: 3, count: 1, bytes: u16(400) },
    text(0x9003, '2026:07:04 15:20:30'),
    rational(0x920a, 35, 1),
  ]
  ifd0.sort((a, b) => a.tag - b.tag)
  exif.sort((a, b) => a.tag - b.tag)

  const exifSize = 2 + exif.length * 12 + 4
  let cursor = 8 + ifd0Size + exifSize
  const data: Array<number> = []
  const serialize = (specs: ReadonlyArray<Spec>): Array<number> => {
    const out = [...u16(specs.length)]
    for (const spec of specs) {
      out.push(...u16(spec.tag), ...u16(spec.type), ...u32(spec.count))
      if (spec.bytes.length <= 4) {
        out.push(...spec.bytes)
        for (let pad = spec.bytes.length; pad < 4; pad += 1) out.push(0)
      } else {
        out.push(...u32(cursor))
        data.push(...spec.bytes)
        cursor += spec.bytes.length
      }
    }
    out.push(...u32(0))
    return out
  }
  const tiff = [
    ...ascii('II'),
    ...u16(42),
    ...u32(8),
    ...serialize(ifd0),
    ...serialize(exif),
    ...data,
  ]
  const payload = [...ascii('Exif\0\0'), ...tiff]
  const length = payload.length + 2
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe1,
    (length >> 8) & 0xff,
    length & 0xff,
    ...payload,
    0xff,
    0xd9,
  ])
}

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
      sourceRemoved: true,
      width: 800,
      height: 600,
      takenAt: EVENT_TIME,
      uploadedAt: EVENT_TIME,
      categories: ['nature', 'travel'],
      exif: NO_EXIF,
    })

    const objects = yield* harness.objects()
    const derived = objects.get(mediaKeyForId(PHOTO_ID))
    assert.isDefined(derived)
    assert.strictEqual(derived?.contentType, 'image/webp')
    assert.strictEqual(new TextDecoder().decode(derived?.bytes), 'webp-bytes')
    assert.strictEqual(harness.storedType.get(mediaKeyForId(PHOTO_ID)), 'image/webp')
    assert.isUndefined(objects.get(SOURCE_KEY))
    assert.strictEqual(objects.size, 1)
    assert.strictEqual((yield* harness.photos()).size, 1)
  }),
)

it.effect('a JPEG upload keeps its capture date and EXIF exposure details', () =>
  Effect.gen(function* () {
    const harness = yield* makeHarness({
      objects: [
        [
          SOURCE_KEY,
          {
            bytes: exifJpeg(),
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
        action: 'PutObject',
        object: { key: SOURCE_KEY, size: 10, eTag: 'source' },
        eventTime: EVENT_TIME,
      }),
    )

    assert.strictEqual(outcome.kind, 'upserted')
    if (outcome.kind !== 'upserted') return
    assert.strictEqual(outcome.photo.takenAt, '2026-07-04T15:20:30.000Z')
    assert.deepStrictEqual(outcome.photo.exif, {
      camera: 'FUJIFILM X-T5',
      focalLengthMm: 35,
      iso: 400,
      shutterSpeedSeconds: 0.004,
      aperture: 2.8,
    })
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

it.effect('the cleanup DeleteObject event for an original keeps the WebP photo', () =>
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
    const uploaded = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'PutObject',
        object: { key: SOURCE_KEY },
        eventTime: EVENT_TIME,
      }),
    )
    assert.strictEqual(uploaded.kind, 'upserted')

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'DeleteObject',
        object: { key: SOURCE_KEY },
      }),
    )

    assert.strictEqual(outcome.kind, 'ignored')
    assert.strictEqual((yield* harness.photos()).size, 1)
    assert.isDefined((yield* harness.objects()).get(mediaKeyForId(PHOTO_ID)))
  }),
)

it.effect('DeleteObject on the WebP removes the indexed photo', () =>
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

    const mediaKey = mediaKeyForId(PHOTO_ID)
    yield* harness.storage.delete(mediaKey)

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'DeleteObject',
        object: { key: mediaKey },
      }),
    )
    const again = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'DeleteObject',
        object: { key: mediaKey },
      }),
    )

    assert.deepStrictEqual(outcome, { kind: 'deleted', photoId: PHOTO_ID })
    assert.strictEqual(again.kind, 'ignored')
    assert.strictEqual((yield* harness.photos()).size, 0)
    assert.strictEqual((yield* harness.objects()).size, 0)
  }),
)

it.effect('DeleteObject on a legacy original removes its derivative and index record', () =>
  Effect.gen(function* () {
    const mediaKey = mediaKeyForId(PHOTO_ID)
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
        [
          mediaKey,
          {
            bytes: bytes('webp-bytes'),
            contentType: 'image/webp',
            etag: '"media"',
            size: 10,
          },
        ],
      ],
    })
    yield* harness.store.upsert({
      id: PHOTO_ID,
      sourceKey: SOURCE_KEY,
      mediaKey,
      sourceRemoved: false,
      width: 800,
      height: 600,
      takenAt: EVENT_TIME,
      uploadedAt: EVENT_TIME,
      categories: ['nature', 'travel'],
      exif: NO_EXIF,
    })

    yield* harness.storage.delete(SOURCE_KEY)

    const outcome = yield* provide(
      harness,
      ingestPhotoEvent({
        action: 'DeleteObject',
        object: { key: SOURCE_KEY },
      }),
    )

    assert.deepStrictEqual(outcome, { kind: 'deleted', photoId: PHOTO_ID })
    assert.strictEqual((yield* harness.photos()).size, 0)
    assert.strictEqual((yield* harness.objects()).size, 0)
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
