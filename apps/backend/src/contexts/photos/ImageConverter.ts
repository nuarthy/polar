import { Context, type Effect, Schema } from 'effect'

export class ImageConversionError extends Schema.TaggedError<
  ImageConversionError,
  { readonly brand: unique symbol }
>()('ImageConversionError', {
  message: Schema.String,
  unsupported: Schema.Boolean,
}) {}

export type ConvertedImage = Readonly<{
  bytes: Uint8Array
  width: number
  height: number
  contentType: string
}>

export class ImageConverter extends Context.Service<
  ImageConverter,
  Readonly<{
    convert: (bytes: Uint8Array) => Effect.Effect<ConvertedImage, ImageConversionError>
  }>
>()('polar/backend/ImageConverter') {}
