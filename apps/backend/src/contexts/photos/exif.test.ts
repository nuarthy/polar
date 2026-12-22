import { expect, test } from 'vitest'
import { readExif } from './exif.ts'

const ascii = (text: string): Array<number> =>
  Array.from(text, (character) => character.charCodeAt(0))

type Rational = Readonly<[numerator: number, denominator: number]>

type ExifFixture = Readonly<{
  bigEndian?: boolean
  make?: string
  model?: string
  dateTime?: string
  dateTimeOriginal?: string
  exposureTime?: Rational
  fNumber?: Rational
  iso?: number
  focalLength?: Rational
}>

type TagSpec = Readonly<{
  tag: number
  type: number
  count: number
  bytes: ReadonlyArray<number>
}>

const tiffWithExif = (fixture: ExifFixture): Array<number> => {
  const big = fixture.bigEndian === true
  const u16 = (value: number): Array<number> =>
    big ? [(value >> 8) & 0xff, value & 0xff] : [value & 0xff, (value >> 8) & 0xff]
  const u32 = (value: number): Array<number> =>
    big
      ? [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]
      : [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]
  const textTag = (tag: number, value: string): TagSpec => ({
    tag,
    type: 2,
    count: value.length + 1,
    bytes: [...ascii(value), 0],
  })
  const rationalTag = (tag: number, [numerator, denominator]: Rational): TagSpec => ({
    tag,
    type: 5,
    count: 1,
    bytes: [...u32(numerator), ...u32(denominator)],
  })

  const ifd0: Array<TagSpec> = []
  if (fixture.make !== undefined) ifd0.push(textTag(0x010f, fixture.make))
  if (fixture.model !== undefined) ifd0.push(textTag(0x0110, fixture.model))
  if (fixture.dateTime !== undefined) ifd0.push(textTag(0x0132, fixture.dateTime))

  const exif: Array<TagSpec> = []
  if (fixture.exposureTime !== undefined) exif.push(rationalTag(0x829a, fixture.exposureTime))
  if (fixture.fNumber !== undefined) exif.push(rationalTag(0x829d, fixture.fNumber))
  if (fixture.iso !== undefined) {
    exif.push({ tag: 0x8827, type: 3, count: 1, bytes: u16(fixture.iso) })
  }
  if (fixture.dateTimeOriginal !== undefined) {
    exif.push(textTag(0x9003, fixture.dateTimeOriginal))
  }
  if (fixture.focalLength !== undefined) {
    exif.push(rationalTag(0x920a, fixture.focalLength))
  }

  if (exif.length > 0) {
    const ifd0Size = 2 + (ifd0.length + 1) * 12 + 4
    ifd0.push({
      tag: 0x8769,
      type: 4,
      count: 1,
      bytes: u32(8 + ifd0Size),
    })
  }
  ifd0.sort((a, b) => a.tag - b.tag)
  exif.sort((a, b) => a.tag - b.tag)

  const ifd0Size = 2 + ifd0.length * 12 + 4
  const exifSize = exif.length > 0 ? 2 + exif.length * 12 + 4 : 0
  let cursor = 8 + ifd0Size + exifSize
  const data: Array<number> = []
  const serializeIfd = (specs: ReadonlyArray<TagSpec>): Array<number> => {
    const out = [...u16(specs.length)]
    for (const spec of specs) {
      out.push(...u16(spec.tag), ...u16(spec.type), ...u32(spec.count))
      if (spec.bytes.length <= 4) {
        out.push(...spec.bytes)
        for (let pad = spec.bytes.length; pad < 4; pad += 1) out.push(0)
      } else {
        out.push(...u32(cursor))
        data.push(...spec.bytes)
        cursor += spec.bytes.length
      }
    }
    out.push(...u32(0))
    return out
  }
  const header = [...(big ? ascii('MM') : ascii('II')), ...u16(42), ...u32(8)]
  return [...header, ...serializeIfd(ifd0), ...serializeIfd(exif), ...data]
}

const jpegWithExif = (tiff: ReadonlyArray<number>): Uint8Array => {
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

const NO_EXIF = {
  takenAt: null,
  camera: null,
  focalLengthMm: null,
  iso: null,
  shutterSpeedSeconds: null,
  aperture: null,
}

test('reads capture date, camera, and exposure details from a little-endian JPEG', () => {
  const jpeg = jpegWithExif(
    tiffWithExif({
      make: 'FUJIFILM',
      model: 'X-T5',
      dateTimeOriginal: '2026:07:04 15:20:30',
      exposureTime: [1, 250],
      fNumber: [28, 10],
      iso: 400,
      focalLength: [35, 1],
    }),
  )

  expect(readExif(jpeg)).toEqual({
    takenAt: '2026-07-04T15:20:30.000Z',
    camera: 'FUJIFILM X-T5',
    focalLengthMm: 35,
    iso: 400,
    shutterSpeedSeconds: 0.004,
    aperture: 2.8,
  })
})

test('honours big-endian fields and avoids repeating the brand in the camera name', () => {
  const jpeg = jpegWithExif(
    tiffWithExif({
      bigEndian: true,
      make: 'NIKON CORPORATION',
      model: 'NIKON D850',
      dateTime: '2025:12:31 23:59:59',
      exposureTime: [2, 1],
      fNumber: [56, 10],
      iso: 800,
      focalLength: [24, 1],
    }),
  )

  expect(readExif(jpeg)).toEqual({
    takenAt: '2025-12-31T23:59:59.000Z',
    camera: 'NIKON D850',
    focalLengthMm: 24,
    iso: 800,
    shutterSpeedSeconds: 2,
    aperture: 5.6,
  })
})

test('rejects missing EXIF, malformed dates, and non-JPEG bytes', () => {
  const malformed = jpegWithExif(
    tiffWithExif({
      make: 'FUJIFILM',
      model: 'X-T5',
      dateTimeOriginal: '2026:13:40 25:61:99',
      fNumber: [28, 0],
      iso: 0,
    }),
  )

  expect(readExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toEqual(NO_EXIF)
  expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toEqual(NO_EXIF)
  expect(readExif(malformed)).toEqual({
    ...NO_EXIF,
    camera: 'FUJIFILM X-T5',
  })
})
