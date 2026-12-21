import { expect, test } from 'vitest'
import { readExifTakenAt } from './exif.ts'

const ascii = (text: string): Array<number> =>
  Array.from(text, (character) => character.charCodeAt(0))

const u16le = (value: number): Array<number> => [value & 0xff, (value >> 8) & 0xff]
const u32le = (value: number): Array<number> => [
  value & 0xff,
  (value >> 8) & 0xff,
  (value >> 16) & 0xff,
  (value >> 24) & 0xff,
]

const jpegWithExif = (tiff: Array<number>): Uint8Array => {
  const payload = [...ascii('Exif\0\0'), ...tiff]
  const length = payload.length + 2
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe1,
    (length >> 8) & 0xff,
    length & 0xff,
    ...payload,
    0xff,
    0xd9,
  ])
}

const tiffWithDate = (
  tag: number,
  date: string,
  options?: Readonly<{ bigEndian?: boolean }>,
): Array<number> => {
  const big = options?.bigEndian === true
  const u16 = (value: number) => (big ? [value >> 8, value & 0xff] : u16le(value))
  const u32 = (value: number) =>
    big
      ? [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
      : u32le(value)
  const dateBytes = [...ascii(date), 0]
  const ifd0Offset = 8
  const ifd0Size = 2 + 12 + 4
  const exifIfdOffset = ifd0Offset + ifd0Size
  const exifIfdSize = 2 + 12 + 4
  const isExifPointer = tag === 0x8769
  const stringOffset = isExifPointer ? exifIfdOffset + exifIfdSize : ifd0Offset + ifd0Size
  const entries = isExifPointer
    ? [
        ...u16(1),
        ...u16(0x8769),
        ...u16(4),
        ...u32(1),
        ...u32(exifIfdOffset),
        ...u32(0),
        ...u16(1),
        ...u16(0x9003),
        ...u16(2),
        ...u32(dateBytes.length),
        ...u32(stringOffset),
        ...u32(0),
      ]
    : [...u16(1), ...u16(tag), ...u16(2), ...u32(dateBytes.length), ...u32(stringOffset), ...u32(0)]
  // The byte order marker is literal "II" or "MM", not a numeric value.
  const header = [...(big ? ascii('MM') : ascii('II')), ...u16(42), ...u32(ifd0Offset)]
  return [...header, ...entries, ...dateBytes]
}

test('reads DateTimeOriginal from a little-endian JPEG EXIF segment', () => {
  const jpeg = jpegWithExif(tiffWithDate(0x8769, '2026:07:04 15:20:30'))

  expect(readExifTakenAt(jpeg)).toBe('2026-07-04T15:20:30.000Z')
})

test('reads DateTime from IFD0 and honours big-endian TIFF fields', () => {
  const jpeg = jpegWithExif(tiffWithDate(0x0132, '2025:12:31 23:59:59', { bigEndian: true }))

  expect(readExifTakenAt(jpeg)).toBe('2025-12-31T23:59:59.000Z')
})

test('rejects missing EXIF, malformed dates, and non-JPEG bytes', () => {
  expect(readExifTakenAt(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull()
  expect(readExifTakenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull()
  expect(readExifTakenAt(jpegWithExif(tiffWithDate(0x8769, '2026:13:40 25:61:99')))).toBeNull()
})
