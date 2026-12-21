import { assert, it } from '@effect/vitest'
import { Effect } from 'effect'
import type { AiLike } from './bindings.ts'
import { workersAiClassifier } from './workers-ai-classifier.ts'

it.effect('reads categories from a chat-completion response', () => {
  const ai: AiLike = {
    run: () =>
      Promise.resolve({
        choices: [{ message: { role: 'assistant', content: '["animals", "nature"]' } }],
      }),
  }

  return Effect.gen(function* () {
    const categories = yield* workersAiClassifier(ai).classify(
      new Uint8Array([1, 2, 3]),
      'image/webp',
    )

    assert.deepStrictEqual(categories, ['animals', 'nature'])
  })
})
