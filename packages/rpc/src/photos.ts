import { Schema } from 'effect'
import { Rpc, RpcGroup } from 'effect/rpc'
import { ApiError } from './errors.ts'

export const PhotoExif = Schema.Struct({
  camera: Schema.NullOr(Schema.String),
  focalLengthMm: Schema.NullOr(Schema.Finite),
  iso: Schema.NullOr(Schema.Int),
  shutterSpeedSeconds: Schema.NullOr(Schema.Finite),
  aperture: Schema.NullOr(Schema.Finite),
})
export type PhotoExif = typeof PhotoExif.Type

export const Photo = Schema.Struct({
  id: Schema.String,
  url: Schema.String,
  width: Schema.Int,
  height: Schema.Int,
  takenAt: Schema.String,
  uploadedAt: Schema.String,
  categories: Schema.Array(Schema.String),
  exif: PhotoExif,
})
export type Photo = typeof Photo.Type

export const PhotoList = Schema.Struct({
  photos: Schema.Array(Photo),
  nextCursor: Schema.NullOr(Schema.String),
})
export type PhotoList = typeof PhotoList.Type

export const CategoryCount = Schema.Struct({
  name: Schema.String,
  count: Schema.Int,
})
export type CategoryCount = typeof CategoryCount.Type

export const CategoryList = Schema.Struct({
  categories: Schema.Array(CategoryCount),
})
export type CategoryList = typeof CategoryList.Type

export class PhotosRpc extends RpcGroup.make(
  Rpc.make('photosList', {
    payload: {
      cursor: Schema.optional(Schema.String),
      limit: Schema.optional(Schema.Int),
      category: Schema.optional(Schema.String),
    },
    success: PhotoList,
    error: ApiError,
  }),
  Rpc.make('categoriesList', {
    success: CategoryList,
    error: ApiError,
  }),
) {}
