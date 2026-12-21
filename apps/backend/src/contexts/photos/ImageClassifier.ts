import { Context, type Effect, Schema } from 'effect'

export class ImageClassificationError extends Schema.TaggedError<
  ImageClassificationError,
  { readonly brand: unique symbol }
>()('ImageClassificationError', {
  message: Schema.String,
}) {}

export class ImageClassifier extends Context.Service<
  ImageClassifier,
  Readonly<{
    classify: (
      bytes: Uint8Array,
      contentType: string,
    ) => Effect.Effect<ReadonlyArray<string>, ImageClassificationError>
  }>
>()('polar/backend/ImageClassifier') {}
