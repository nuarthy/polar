import { expect, test } from 'vitest'
import { photoMediaPath, type Photo } from '@polar/rpc'
import {
  activeYearOf,
  formatAperture,
  formatCamera,
  formatDate,
  formatFocalLength,
  formatIso,
  formatShutterSpeed,
  monthLabel,
  monthsOf,
  nextLightboxIndex,
  photosInYear,
  sortedPhotos,
  yearsOf,
} from './photos.ts'

const exif = {
  camera: null,
  focalLengthMm: null,
  iso: null,
  shutterSpeedSeconds: null,
  aperture: null,
} as const

const photo = (id: string, takenAt: string): Photo => ({
  id,
  url: photoMediaPath(id),
  width: 1200,
  height: 900,
  takenAt,
  uploadedAt: takenAt,
  categories: ['other'],
  exif: { ...exif },
})

const photos = [
  photo('oldest', '2024-10-18T10:00:00.000Z'),
  photo('newest', '2026-12-14T10:00:00.000Z'),
  photo('older', '2025-08-18T10:00:00.000Z'),
  photo('same-day', '2026-12-14T09:00:00.000Z'),
]

test('dates and month labels use the photo takenAt day in UTC', () => {
  expect(formatDate('2026-12-14')).toBe('14 Dec 2026')
  expect(formatDate('2026-12-09')).toBe('9 Dec 2026')
  expect(monthLabel('2026-12')).toBe('Dec')
  expect(monthLabel('2026-01')).toBe('Jan')
  expect(monthLabel('not-a-month')).toBe('')
})

test('the archive groups newest photos by year and month', () => {
  const ordered = sortedPhotos(photos)
  expect(ordered.map((entry) => entry.id)).toEqual(['newest', 'same-day', 'older', 'oldest'])
  expect(yearsOf(ordered)).toEqual(['2026', '2025', '2024'])
  expect(activeYearOf(null, ordered)).toBe('2026')
  expect(activeYearOf('2024', ordered)).toBe('2024')
  expect(activeYearOf('1999', ordered)).toBe('2026')
  expect(activeYearOf(null, [])).toBeNull()
  expect(photosInYear(ordered, '2026').map((entry) => entry.id)).toEqual(['newest', 'same-day'])

  const months = monthsOf(photosInYear(ordered, '2026'))
  expect(months.map((month) => month.key)).toEqual(['2026-12'])
  expect(months[0]?.label).toBe('Dec')
  expect(months[0]?.photos.map((entry) => entry.id)).toEqual(['newest', 'same-day'])
})

test('lightbox stepping wraps inside the active year only', () => {
  const ordered = sortedPhotos(photos)
  expect(nextLightboxIndex(ordered, null, 0, -1)).toBe(1)
  expect(nextLightboxIndex(ordered, '2026', 1, 1)).toBe(0)
  expect(nextLightboxIndex(ordered, '2025', 0, 1)).toBeNull()
  expect(nextLightboxIndex(ordered, '2026', null, 1)).toBeNull()
})

test('EXIF values format for the lightbox and keep missing fields as a dash', () => {
  expect(formatCamera('  Fujifilm X-T5  ')).toBe('Fujifilm X-T5')
  expect(formatCamera('   ')).toBe('—')
  expect(formatCamera(null)).toBe('—')

  expect(formatFocalLength(35)).toBe('35 mm')
  expect(formatFocalLength(33.46)).toBe('33.5 mm')
  expect(formatFocalLength(null)).toBe('—')

  expect(formatIso(400)).toBe('400')
  expect(formatIso(null)).toBe('—')

  expect(formatShutterSpeed(1 / 250)).toBe('1/250 s')
  expect(formatShutterSpeed(8)).toBe('8 s')
  expect(formatShutterSpeed(1.5)).toBe('1.5 s')
  expect(formatShutterSpeed(0)).toBe('—')
  expect(formatShutterSpeed(null)).toBe('—')

  expect(formatAperture(2.8)).toBe('f/2.8')
  expect(formatAperture(2)).toBe('f/2')
  expect(formatAperture(null)).toBe('—')
})
