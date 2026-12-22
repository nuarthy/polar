import { Clock, DateTime, Effect, Option, Schema } from 'effect'
import { cleanCategories, FALLBACK_CATEGORIES } from './categories.ts'
import { readExif } from './exif.ts'
import { ImageConverter } from './ImageConverter.ts'
import { ImageClassifier } from './ImageClassifier.ts'
import type { PhotoRecord } from './Photo.ts'
import { PhotoStorage } from './PhotoStorage.ts'
import { PhotoStore } from './PhotoStore.ts'

const DERIVED_PREFIX = 'webp/'
const DERIVED_SUFFIX = '.webp'
const PHOTO_ID = /^[A-Za-z0-9_-]+$/

const CREATE_ACTIONS = new Set(['PutObject', 'CopyObject', 'CompleteMultipartUpload'])
const DELETE_ACTIONS = new Set(['DeleteObject', 'LifecycleDeletion'])

const IMAGE_EXTENSIONS = new Set([
  'avif',
  'bmp',
  'gif',
  'heic',
  'heif',
  'jpeg',
  'jpg',
  'png',
  'tif',
  'tiff',
  'webp',
])

const PhotoEvent = Schema.Struct({
  action: Schema.String,
  object: Schema.Struct({
    key: Schema.String,
  }),
  eventTime: Schema.optional(Schema.String),
})

export type IngestOutcome =
  | Readonly<{ kind: 'ignored'; reason: string }>
  | Readonly<{ kind: 'upserted'; photo: PhotoRecord }>
  | Readonly<{ kind: 'deleted'; photoId: string }>

/** URL-safe base64 of a UTF-8 key, so ids stay stable and safe in URLs. */
export const photoIdFromKey = (key: string): string => {
  const bytes = new TextEncoder().encode(key)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export const mediaKeyForId = (id: string): string => `${DERIVED_PREFIX}${id}${DERIVED_SUFFIX}`

export const isDerivedKey = (key: string): boolean => key.startsWith(DERIVED_PREFIX)

const photoIdFromMediaKey = (key: string): string | null => {
  if (!isDerivedKey(key) || !key.endsWith(DERIVED_SUFFIX)) return null
  const id = key.slice(DERIVED_PREFIX.length, -DERIVED_SUFFIX.length)
  return PHOTO_ID.test(id) ? id : null
}

const extensionOf = (key: string): string => {
  const name = key.slice(key.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase()
}

const looksLikeImageKey = (key: string): boolean => IMAGE_EXTENSIONS.has(extensionOf(key))

const eventTime = Effect.fnUntraced(function* (value: string | undefined) {
  if (value !== undefined) {
    const parsed = DateTime.make(value)
    if (Option.isSome(parsed)) return DateTime.formatIso(parsed.value)
  }
  const millis = yield* Clock.currentTimeMillis
  return DateTime.formatIso(DateTime.makeUnsafe(millis))
})

/**
 * Handles one R2 bucket notification. Create and copy events turn the
 * uploaded image into a WebP photo under `webp/`, record its metadata, and
 * classify it, then remove the original upload. Delete events remove the
 * WebP and the record. The DeleteObject event from removing an original
 * during ingest is ignored so it cannot delete the new WebP.
 */
export const ingestPhotoEvent = Effect.fn('Photos.ingest')(function* (input: unknown) {
  const decoded = Schema.decodeUnknownOption(PhotoEvent)(input)
  if (Option.isNone(decoded)) {
    return { kind: 'ignored', reason: 'not an R2 photo event' } as const
  }
  const event = decoded.value
  const key = event.object.key
  if (key.length === 0) {
    return { kind: 'ignored', reason: 'empty object key' } as const
  }

  const isDelete = DELETE_ACTIONS.has(event.action)
  const isCreate = CREATE_ACTIONS.has(event.action)
  if (!isDelete && !isCreate) {
    return { kind: 'ignored', reason: `unsupported action ${event.action}` } as const
  }

  const store = yield* PhotoStore
  const storage = yield* PhotoStorage

  if (isDelete) {
    if (isDerivedKey(key)) {
      const derivedId = photoIdFromMediaKey(key)
      if (derivedId === null) {
        return { kind: 'ignored', reason: 'not a photo media key' } as const
      }
      const existing = yield* store.findById(derivedId)
      if (existing === null) {
        return { kind: 'ignored', reason: 'photo is not indexed' } as const
      }
      if (existing.mediaKey !== key) {
        return { kind: 'ignored', reason: 'media key does not match the photo' } as const
      }
      yield* storage.delete(existing.sourceKey)
      yield* store.remove(derivedId)
      return { kind: 'deleted', photoId: derivedId } as const
    }

    const id = photoIdFromKey(key)
    const existing = yield* store.findById(id)
    if (existing === null) {
      return { kind: 'ignored', reason: 'photo is not indexed' } as const
    }
    if (existing.sourceRemoved) {
      return { kind: 'ignored', reason: 'original was removed after ingest' } as const
    }
    yield* storage.delete(existing.mediaKey)
    yield* store.remove(id)
    return { kind: 'deleted', photoId: id } as const
  }

  if (isDerivedKey(key)) {
    return { kind: 'ignored', reason: 'not a source photo key' } as const
  }

  const id = photoIdFromKey(key)
  const mediaKey = mediaKeyForId(id)
  const source = yield* storage.get(key)
  if (source === null) {
    return { kind: 'ignored', reason: 'source object is missing' } as const
  }
  const declaredType = source.contentType?.toLowerCase() ?? ''
  if (!declaredType.startsWith('image/') && !looksLikeImageKey(key)) {
    return { kind: 'ignored', reason: 'object is not an image' } as const
  }

  const converter = yield* ImageConverter
  const converted = yield* converter
    .convert(source.bytes)
    .pipe(
      Effect.catchTag('ImageConversionError', (error) =>
        error.unsupported ? Effect.succeed(null) : Effect.fail(error),
      ),
    )
  if (converted === null) {
    return { kind: 'ignored', reason: 'image format is not supported' } as const
  }

  const classifier = yield* ImageClassifier
  const classified = yield* classifier
    .classify(converted.bytes, converted.contentType)
    .pipe(Effect.orElseSucceed(() => FALLBACK_CATEGORIES))

  const uploadedAt = yield* eventTime(event.eventTime)
  const exif = readExif(source.bytes)
  const takenAt = exif.takenAt ?? uploadedAt
  const photo: PhotoRecord = {
    id,
    sourceKey: key,
    mediaKey,
    sourceRemoved: true,
    width: converted.width,
    height: converted.height,
    takenAt,
    uploadedAt,
    categories: cleanCategories(classified),
    exif: {
      camera: exif.camera,
      focalLengthMm: exif.focalLengthMm,
      iso: exif.iso,
      shutterSpeedSeconds: exif.shutterSpeedSeconds,
      aperture: exif.aperture,
    },
  }

  yield* storage.put(mediaKey, converted.bytes, converted.contentType)
  yield* store.upsert(photo)
  yield* storage.delete(key)
  return { kind: 'upserted', photo } as const
})
