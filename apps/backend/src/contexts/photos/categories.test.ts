import { expect, test } from 'vitest'
import { categoriesFromText, cleanCategories } from './categories.ts'

test('categoriesFromText extracts known categories from a model reply', () => {
  expect(categoriesFromText('["nature", "travel"]')).toEqual(['nature', 'travel'])
  expect(categoriesFromText('This photo shows city architecture and people.')).toEqual([
    'architecture',
    'city',
    'people',
  ])
  expect(categoriesFromText('I cannot classify this image.')).toEqual(['other'])
})

test('cleanCategories normalises values and drops other when a specific category exists', () => {
  expect(cleanCategories([' Nature ', 'travel', 'nature'])).toEqual(['nature', 'travel'])
  expect(cleanCategories(['other', 'food'])).toEqual(['food'])
  expect(cleanCategories(['bad category!', ''])).toEqual(['other'])
})
