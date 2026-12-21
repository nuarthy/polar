/**
 * The fixed category set the classifier may choose from. Keeping the
 * vocabulary small makes category filters and counts useful in a personal
 * gallery while still letting the model describe what is in the photo.
 */
export const CATEGORY_TAXONOMY = [
  'animals',
  'architecture',
  'art',
  'city',
  'food',
  'nature',
  'other',
  'people',
  'travel',
] as const

export const FALLBACK_CATEGORIES: ReadonlyArray<string> = ['other']

export const MAX_CATEGORIES = 3

/**
 * Turns a classifier reply into known categories. The model is asked for
 * category names only, but matching whole words keeps the result usable even
 * when it adds punctuation or a short sentence around them.
 */
export const categoriesFromText = (text: string): ReadonlyArray<string> => {
  const lower = text.toLowerCase()
  const found = CATEGORY_TAXONOMY.filter(
    (category) => category !== 'other' && new RegExp(`\\b${category}\\b`).test(lower),
  ).slice(0, MAX_CATEGORIES)
  return found.length > 0 ? found : FALLBACK_CATEGORIES
}

export const cleanCategories = (categories: ReadonlyArray<string>): ReadonlyArray<string> => {
  const valid = [...new Set(categories.map((category) => category.trim().toLowerCase()))].filter(
    (category) => category.length > 0 && category.length <= 32 && /^[a-z0-9-]+$/.test(category),
  )
  const specific = valid.filter((category) => category !== 'other')
  const cleaned = (specific.length > 0 ? specific : valid).slice(0, MAX_CATEGORIES)
  return cleaned.length > 0 ? cleaned : FALLBACK_CATEGORIES
}
