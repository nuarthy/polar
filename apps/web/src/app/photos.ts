import type { Photo } from '@polar/rpc'

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

export const photoDate = (photo: Photo): string => photo.takenAt.slice(0, 10)

export const photoYear = (photo: Photo): string => photoDate(photo).slice(0, 4)

export const monthKey = (photo: Photo): string => photoDate(photo).slice(0, 7)

export const monthLabel = (key: string): string => {
  const month = Number(key.slice(5, 7))
  return SHORT_MONTHS[month - 1] ?? ''
}

export const formatDate = (date: string): string => {
  const [year, month, day] = date.split('-')
  if (year === undefined || month === undefined || day === undefined) return date
  const name = SHORT_MONTHS[Number(month) - 1]
  if (name === undefined) return date
  return `${Number(day)} ${name} ${year}`
}

export const formatPhotoDate = (photo: Photo): string => formatDate(photoDate(photo))

export const sortedPhotos = (photos: ReadonlyArray<Photo>): ReadonlyArray<Photo> =>
  [...photos].sort((left, right) => {
    const byTakenAt = right.takenAt.localeCompare(left.takenAt)
    return byTakenAt !== 0 ? byTakenAt : right.id.localeCompare(left.id)
  })

export const yearsOf = (photos: ReadonlyArray<Photo>): ReadonlyArray<string> =>
  [...new Set(photos.map(photoYear))].sort((left, right) => right.localeCompare(left))

export const activeYearOf = (
  selected: string | null,
  photos: ReadonlyArray<Photo>,
): string | null => {
  const years = yearsOf(photos)
  if (years.length === 0) return null
  return selected !== null && years.includes(selected) ? selected : (years[0] ?? null)
}

export const photosInYear = (photos: ReadonlyArray<Photo>, year: string): ReadonlyArray<Photo> =>
  photos.filter((photo) => photoYear(photo) === year)

export type MonthGroup = Readonly<{
  key: string
  label: string
  year: string
  photos: ReadonlyArray<Photo>
}>

export const monthsOf = (photos: ReadonlyArray<Photo>): ReadonlyArray<MonthGroup> => {
  const months = new Map<string, Array<Photo>>()
  for (const photo of photos) {
    const key = monthKey(photo)
    const bucket = months.get(key)
    if (bucket === undefined) months.set(key, [photo])
    else bucket.push(photo)
  }
  return [...months.entries()].map(([key, entries]) => ({
    key,
    label: monthLabel(key),
    year: key.slice(0, 4),
    photos: entries,
  }))
}

export const nextLightboxIndex = (
  photos: ReadonlyArray<Photo>,
  selectedYear: string | null,
  current: number | null,
  delta: number,
): number | null => {
  if (current === null) return null
  const year = activeYearOf(selectedYear, photos)
  if (year === null) return null
  const visible = photosInYear(photos, year)
  if (visible.length < 2) return null
  return (current + delta + visible.length) % visible.length
}

export const rounded = (value: number | null): number | null =>
  value !== null && Number.isFinite(value) ? Number(value.toFixed(1)) : null

export const formatCamera = (value: string | null): string => {
  if (value === null) return '—'
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : '—'
}

export const formatFocalLength = (value: number | null): string => {
  const focalLength = rounded(value)
  return focalLength === null ? '—' : `${focalLength} mm`
}

export const formatIso = (value: number | null): string =>
  value !== null && Number.isFinite(value) ? String(value) : '—'

export const formatShutterSpeed = (seconds: number | null): string => {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return '—'
  if (seconds >= 1) return `${Number(seconds.toFixed(1))} s`
  return `1/${Math.round(1 / seconds)} s`
}

export const formatAperture = (value: number | null): string => {
  const aperture = rounded(value)
  return aperture === null ? '—' : `f/${aperture}`
}
