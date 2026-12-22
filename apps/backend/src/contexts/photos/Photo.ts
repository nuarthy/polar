export type PhotoExif = Readonly<{
  camera: string | null
  focalLengthMm: number | null
  iso: number | null
  shutterSpeedSeconds: number | null
  aperture: number | null
}>

export type PhotoRecord = Readonly<{
  id: string
  sourceKey: string
  mediaKey: string
  sourceRemoved: boolean
  width: number
  height: number
  takenAt: string
  uploadedAt: string
  categories: ReadonlyArray<string>
  exif: PhotoExif
}>

export type PhotoCursor = Readonly<{
  takenAt: string
  id: string
}>

export type PhotoListQuery = Readonly<{
  limit: number
  after?: PhotoCursor
  category?: string
}>

export type PhotoListResult = Readonly<{
  items: ReadonlyArray<PhotoRecord>
  hasMore: boolean
}>

export type CategoryCount = Readonly<{
  name: string
  count: number
}>
