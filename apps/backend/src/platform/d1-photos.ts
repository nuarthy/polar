import { Effect, Option, Schema } from 'effect'
import { FALLBACK_CATEGORIES } from '../contexts/photos/categories.ts'
import type {
  CategoryCount,
  PhotoListQuery,
  PhotoListResult,
  PhotoRecord,
} from '../contexts/photos/Photo.ts'
import { PhotoStore, PhotoStoreError } from '../contexts/photos/PhotoStore.ts'
import type { D1DatabaseLike, D1StatementLike, SqlValue } from './bindings.ts'

const CategoriesJson = Schema.fromJsonString(Schema.Array(Schema.String))

const PhotoRow = Schema.Struct({
  id: Schema.String,
  source_key: Schema.String,
  media_key: Schema.String,
  source_removed: Schema.Int,
  width: Schema.Int,
  height: Schema.Int,
  taken_at: Schema.String,
  uploaded_at: Schema.String,
  categories: Schema.String,
  camera: Schema.NullOr(Schema.String),
  focal_length_mm: Schema.NullOr(Schema.Finite),
  iso: Schema.NullOr(Schema.Int),
  shutter_speed_seconds: Schema.NullOr(Schema.Finite),
  aperture: Schema.NullOr(Schema.Finite),
})

type PhotoRow = typeof PhotoRow.Type

const CategoryRow = Schema.Struct({
  name: Schema.String,
  count: Schema.Int,
})

type CategoryRow = typeof CategoryRow.Type

const SELECT_PHOTO =
  'SELECT id, source_key, media_key, source_removed, width, height, taken_at, uploaded_at, categories, camera, focal_length_mm, iso, shutter_speed_seconds, aperture FROM photos'

const failure = (cause: unknown): PhotoStoreError =>
  new PhotoStoreError({
    message: typeof cause === 'string' ? cause : 'The photo index request failed.',
  })

const parseCategories = (value: string): ReadonlyArray<string> => {
  const decoded = Schema.decodeOption(CategoriesJson)(value)
  return Option.isSome(decoded) ? decoded.value : FALLBACK_CATEGORIES
}

const toRecord = (row: PhotoRow): PhotoRecord => ({
  id: row.id,
  sourceKey: row.source_key,
  mediaKey: row.media_key,
  sourceRemoved: row.source_removed === 1,
  width: row.width,
  height: row.height,
  takenAt: row.taken_at,
  uploadedAt: row.uploaded_at,
  categories: parseCategories(row.categories),
  exif: {
    camera: row.camera,
    focalLengthMm: row.focal_length_mm,
    iso: row.iso,
    shutterSpeedSeconds: row.shutter_speed_seconds,
    aperture: row.aperture,
  },
})

/** D1-backed photo index. The context only sees `PhotoStore`. */
export const d1PhotoStore = (db: D1DatabaseLike): PhotoStore['Service'] => {
  const tryDb = <A>(operation: () => Promise<A>) =>
    Effect.tryPromise({ try: operation, catch: failure })

  return PhotoStore.of({
    list: Effect.fnUntraced(function* (query: PhotoListQuery) {
      const conditions: Array<string> = []
      const values: Array<SqlValue> = []
      if (query.category !== undefined) {
        conditions.push(
          'EXISTS (SELECT 1 FROM photo_categories c WHERE c.photo_id = photos.id AND c.category = ?)',
        )
        values.push(query.category)
      }
      if (query.after !== undefined) {
        conditions.push('(taken_at < ? OR (taken_at = ? AND id < ?))')
        values.push(query.after.takenAt, query.after.takenAt, query.after.id)
      }
      const where = conditions.length === 0 ? '' : ` WHERE ${conditions.join(' AND ')}`
      const statement = db
        .prepare(`${SELECT_PHOTO}${where} ORDER BY taken_at DESC, id DESC LIMIT ?`)
        .bind(...values, query.limit + 1)
      const result = yield* tryDb(() => statement.all())
      const rows = result.results
      const hasMore = rows.length > query.limit
      const page: Array<PhotoRecord> = []
      for (const row of rows.slice(0, query.limit)) {
        const decoded = Schema.decodeUnknownOption(PhotoRow)(row)
        if (Option.isNone(decoded)) {
          return yield* new PhotoStoreError({ message: 'The photo index returned an invalid row.' })
        }
        page.push(toRecord(decoded.value))
      }
      const response: PhotoListResult = { items: page, hasMore }
      return response
    }),
    categories: Effect.gen(function* () {
      const statement = db.prepare(
        `SELECT category AS name, COUNT(*) AS count
         FROM photo_categories
         GROUP BY category
         ORDER BY count DESC, category ASC`,
      )
      const result = yield* tryDb(() => statement.all())
      const categories: Array<CategoryCount> = []
      for (const row of result.results) {
        const decoded = Schema.decodeUnknownOption(CategoryRow)(row)
        if (Option.isNone(decoded)) {
          return yield* new PhotoStoreError({
            message: 'The photo index returned an invalid category row.',
          })
        }
        categories.push({ name: decoded.value.name, count: decoded.value.count })
      }
      return categories
    }),
    findById: Effect.fnUntraced(function* (id: string) {
      const row = yield* tryDb(() => db.prepare(`${SELECT_PHOTO} WHERE id = ?`).bind(id).first())
      if (row === null) return null
      const decoded = Schema.decodeUnknownOption(PhotoRow)(row)
      if (Option.isNone(decoded)) {
        return yield* new PhotoStoreError({ message: 'The photo index returned an invalid row.' })
      }
      return toRecord(decoded.value)
    }),
    upsert: Effect.fnUntraced(function* (photo: PhotoRecord) {
      const statements: Array<D1StatementLike> = [
        db
          .prepare(
            `INSERT INTO photos (id, source_key, media_key, source_removed, width, height, taken_at, uploaded_at, categories, camera, focal_length_mm, iso, shutter_speed_seconds, aperture)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 source_key = excluded.source_key,
                 media_key = excluded.media_key,
                 source_removed = excluded.source_removed,
                 width = excluded.width,
                 height = excluded.height,
                 taken_at = excluded.taken_at,
                 uploaded_at = excluded.uploaded_at,
                 categories = excluded.categories,
                 camera = excluded.camera,
                 focal_length_mm = excluded.focal_length_mm,
                 iso = excluded.iso,
                 shutter_speed_seconds = excluded.shutter_speed_seconds,
                 aperture = excluded.aperture`,
          )
          .bind(
            photo.id,
            photo.sourceKey,
            photo.mediaKey,
            photo.sourceRemoved ? 1 : 0,
            photo.width,
            photo.height,
            photo.takenAt,
            photo.uploadedAt,
            JSON.stringify(photo.categories),
            photo.exif.camera,
            photo.exif.focalLengthMm,
            photo.exif.iso,
            photo.exif.shutterSpeedSeconds,
            photo.exif.aperture,
          ),
        db.prepare('DELETE FROM photo_categories WHERE photo_id = ?').bind(photo.id),
        ...photo.categories.map((category) =>
          db
            .prepare('INSERT OR IGNORE INTO photo_categories (photo_id, category) VALUES (?, ?)')
            .bind(photo.id, category),
        ),
      ]
      yield* tryDb(() => db.batch(statements))
    }),
    remove: Effect.fnUntraced(function* (id: string) {
      yield* tryDb(() =>
        db.batch([
          db.prepare('DELETE FROM photo_categories WHERE photo_id = ?').bind(id),
          db.prepare('DELETE FROM photos WHERE id = ?').bind(id),
        ]),
      )
    }),
  })
}
