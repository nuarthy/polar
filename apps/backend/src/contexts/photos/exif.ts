const bytesEqualAscii = (bytes: Uint8Array, offset: number, end: number, text: string): boolean => {
  if (offset + text.length > end) return false
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false
  }
  return true
}

type ByteOrder = 'little' | 'big'

const readUint16 = (bytes: Uint8Array, offset: number, order: ByteOrder): number =>
  order === 'little'
    ? (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8)
    : ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)

const readUint32 = (bytes: Uint8Array, offset: number, order: ByteOrder): number =>
  order === 'little'
    ? ((bytes[offset] ?? 0) |
        ((bytes[offset + 1] ?? 0) << 8) |
        ((bytes[offset + 2] ?? 0) << 16) |
        ((bytes[offset + 3] ?? 0) << 24)) >>>
      0
    : (((bytes[offset] ?? 0) << 24) |
        ((bytes[offset + 1] ?? 0) << 16) |
        ((bytes[offset + 2] ?? 0) << 8) |
        (bytes[offset + 3] ?? 0)) >>>
      0

const asciiAt = (
  bytes: Uint8Array,
  offset: number,
  count: number,
  order: ByteOrder,
  tiffStart: number,
  end: number,
): string | null => {
  if (count < 1 || count > 64) return null
  const pointer = count <= 4 ? offset : tiffStart + readUint32(bytes, offset, order)
  if (pointer < tiffStart || pointer + count > end) return null
  let value = ''
  for (let index = 0; index < count; index += 1) {
    const byte = bytes[pointer + index]
    if (byte === undefined || byte === 0) break
    if (byte < 0x20 || byte > 0x7e) return null
    value += String.fromCharCode(byte)
  }
  return value.length > 0 ? value : null
}

type TagValue = Readonly<{ type: number; count: number; valueOffset: number }>

const findTag = (
  bytes: Uint8Array,
  ifdOffset: number,
  end: number,
  order: ByteOrder,
  wanted: number,
): TagValue | null => {
  if (ifdOffset < 0 || ifdOffset + 2 > end) return null
  const count = readUint16(bytes, ifdOffset, order)
  for (let index = 0; index < count; index += 1) {
    const entry = ifdOffset + 2 + index * 12
    if (entry + 12 > end) return null
    const tag = readUint16(bytes, entry, order)
    if (tag !== wanted) continue
    return {
      type: readUint16(bytes, entry + 2, order),
      count: readUint32(bytes, entry + 4, order),
      valueOffset: entry + 8,
    }
  }
  return null
}

const parseExifDate = (value: string): string | null => {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value)
  if (match === null) return null
  const [, year, month, day, hour, minute, second] = match
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    return null
  }
  const monthNumber = Number(month)
  const dayNumber = Number(day)
  const hourNumber = Number(hour)
  const minuteNumber = Number(minute)
  const secondNumber = Number(second)
  if (
    monthNumber < 1 ||
    monthNumber > 12 ||
    dayNumber < 1 ||
    dayNumber > 31 ||
    hourNumber > 23 ||
    minuteNumber > 59 ||
    secondNumber > 59
  ) {
    return null
  }
  return `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`
}

const readTiffDate = (bytes: Uint8Array, start: number, end: number): string | null => {
  if (start + 8 > end) return null
  const order: ByteOrder | null =
    bytes[start] === 0x49 && bytes[start + 1] === 0x49
      ? 'little'
      : bytes[start] === 0x4d && bytes[start + 1] === 0x4d
        ? 'big'
        : null
  if (order === null) return null
  if (readUint16(bytes, start + 2, order) !== 42) return null
  const ifd0 = start + readUint32(bytes, start + 4, order)
  if (ifd0 < start || ifd0 + 2 > end) return null

  const readDateTag = (ifd: number, tag: number): string | null => {
    const found = findTag(bytes, ifd, end, order, tag)
    if (found === null || found.type !== 2) return null
    const text = asciiAt(bytes, found.valueOffset, found.count, order, start, end)
    return text === null ? null : parseExifDate(text)
  }

  const exifPointer = findTag(bytes, ifd0, end, order, 0x8769)
  if (exifPointer !== null && exifPointer.type === 4 && exifPointer.count === 1) {
    const exifIfd = start + readUint32(bytes, exifPointer.valueOffset, order)
    const original = readDateTag(exifIfd, 0x9003) ?? readDateTag(exifIfd, 0x9004)
    if (original !== null) return original
  }
  return readDateTag(ifd0, 0x0132)
}

/**
 * Reads a JPEG's EXIF capture date (`DateTimeOriginal`, then
 * `DateTimeDigitized`, then `DateTime`). Non-JPEG input and malformed EXIF
 * return null so callers can fall back to the upload time.
 */
export const readExifTakenAt = (bytes: Uint8Array): string | null => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null
    let marker = bytes[offset + 1] ?? 0
    while (marker === 0xff && offset + 2 < bytes.length) {
      offset += 1
      marker = bytes[offset + 1] ?? 0
    }
    if (marker === 0xd9 || marker === 0xda) return null
    if (offset + 4 > bytes.length) return null
    const length = readUint16(bytes, offset + 2, 'big')
    if (length < 2) return null
    const segmentStart = offset + 4
    const segmentEnd = offset + 2 + length
    if (segmentEnd > bytes.length) return null
    if (marker === 0xe1 && bytesEqualAscii(bytes, segmentStart, segmentEnd, 'Exif\0\0')) {
      return readTiffDate(bytes, segmentStart + 6, segmentEnd)
    }
    offset = segmentEnd
  }
  return null
}
