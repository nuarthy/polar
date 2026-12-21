import { Effect } from 'effect'
import { ImageConversionError, ImageConverter } from '../contexts/photos/ImageConverter.ts'
import type { ImagesBindingLike } from './bindings.ts'

const WEBP_QUALITY = 82
const INVALID_IMAGE_INPUT = 9412

const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })

const errorCode = (cause: unknown): number | undefined => {
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    return typeof cause.code === 'number' ? cause.code : undefined
  }
  return undefined
}

const conversionFailure = (cause: unknown): ImageConversionError => {
  const code = errorCode(cause)
  return new ImageConversionError({
    message: 'Could not convert the image to WebP.',
    unsupported: code === INVALID_IMAGE_INPUT,
  })
}

/** Converts uploaded images to WebP through the Cloudflare Images binding. */
export const cloudflareImageConverter = (images: ImagesBindingLike): ImageConverter['Service'] =>
  ImageConverter.of({
    convert: Effect.fnUntraced(function* (bytes: Uint8Array) {
      const info = yield* Effect.tryPromise({
        try: () => images.info(streamOf(bytes)),
        catch: conversionFailure,
      })
      if (info.width === undefined || info.height === undefined) {
        return yield* new ImageConversionError({
          message: 'The image has no raster dimensions.',
          unsupported: true,
        })
      }
      const result = yield* Effect.tryPromise({
        try: () =>
          images.input(streamOf(bytes)).output({ format: 'image/webp', quality: WEBP_QUALITY }),
        catch: conversionFailure,
      })
      const buffer = yield* Effect.tryPromise({
        try: () => result.response().arrayBuffer(),
        catch: conversionFailure,
      })
      return {
        bytes: new Uint8Array(buffer),
        width: info.width,
        height: info.height,
        contentType: 'image/webp',
      }
    }),
  })
