import { Effect } from 'effect'
import {
  CATEGORY_TAXONOMY,
  categoriesFromText,
  FALLBACK_CATEGORIES,
} from '../contexts/photos/categories.ts'
import { ImageClassificationError, ImageClassifier } from '../contexts/photos/ImageClassifier.ts'
import type { AiLike } from './bindings.ts'

const VISION_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct'

const PROMPT = `Categorise this photo for a personal gallery. Choose 1 to 3 categories from this list only: ${CATEGORY_TAXONOMY.join(', ')}. Reply with only a JSON array of category names, for example ["nature","travel"].`

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}

const responseText = (result: unknown): string => {
  if (typeof result === 'string') return result
  if (typeof result !== 'object' || result === null) return ''
  if ('response' in result && typeof result.response === 'string') {
    return result.response
  }
  if ('choices' in result && Array.isArray(result.choices)) {
    const first: unknown = result.choices[0]
    if (first !== null && typeof first === 'object' && 'message' in first) {
      const message: unknown = first.message
      if (
        message !== null &&
        typeof message === 'object' &&
        'content' in message &&
        typeof message.content === 'string'
      ) {
        return message.content
      }
    }
  }
  return ''
}

/**
 * Workers AI vision classifier. Without an AI binding (or when the model
 * fails) it answers `other`, so ingestion still succeeds and the photo
 * reaches the timeline.
 */
export const workersAiClassifier = (ai: AiLike | undefined): ImageClassifier['Service'] =>
  ImageClassifier.of({
    classify: Effect.fnUntraced(function* (bytes: Uint8Array, contentType: string) {
      if (ai === undefined) return FALLBACK_CATEGORIES
      const inputs: Record<string, unknown> = {
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:${contentType};base64,${bytesToBase64(bytes)}` },
              },
              { type: 'text', text: PROMPT },
            ],
          },
        ],
        max_tokens: 64,
        temperature: 0,
      }
      const result = yield* Effect.tryPromise({
        try: () => ai.run(VISION_MODEL, inputs),
        catch: (cause) =>
          new ImageClassificationError({
            message: typeof cause === 'string' ? cause : 'The image classifier failed.',
          }),
      }).pipe(
        Effect.tapError((error) =>
          Effect.logWarning(`Photo classification failed: ${error.message}`),
        ),
      )
      const text = responseText(result)
      const categories = categoriesFromText(text)
      if (categories.length === 1 && categories[0] === 'other') {
        yield* Effect.logWarning(
          `Photo classifier returned no known categories: ${text.slice(0, 300)}`,
        )
      }
      return categories
    }),
  })
