import { assert, it } from '@effect/vitest'
import { Effect } from 'effect'
import { DatabaseSync } from 'node:sqlite'
import type { PhotoExif, PhotoRecord } from '../contexts/photos/Photo.ts'
import { d1PhotoStore } from './d1-photos.ts'
import type { D1DatabaseLike, D1StatementLike, SqlValue } from './bindings.ts'

const MIGRATION = `
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL UNIQUE,
  media_key TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  taken_at TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  categories TEXT NOT NULL,
  source_removed INTEGER NOT NULL DEFAULT 0,
  camera TEXT,
  focal_length_mm REAL,
  iso INTEGER,
  shutter_speed_seconds REAL,
  aperture REAL
);
CREATE INDEX photos_timeline ON photos (taken_at DESC, id DESC);
CREATE TABLE photo_categories (
  photo_id TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY (photo_id, category)
);
CREATE INDEX photo_categories_category ON photo_categories (category, photo_id);
`

const testDatabase = (): D1DatabaseLike => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(MIGRATION)
  const runners = new WeakMap<D1StatementLike, () => void>()

  const makeStatement = (
    query: string,
    parameters: ReadonlyArray<SqlValue> = [],
  ): D1StatementLike => {
    const statement: D1StatementLike = {
      bind: (...values: SqlValue[]) => makeStatement(query, values),
      all: async () => ({ results: sqlite.prepare(query).all(...parameters) }),
      first: async () => sqlite.prepare(query).get(...parameters) ?? null,
      run: async () => {
        sqlite.prepare(query).run(...parameters)
        return {}
      },
    }
    runners.set(statement, () => {
      sqlite.prepare(query).run(...parameters)
    })
    return statement
  }

  return {
    prepare: (query: string) => makeStatement(query),
    batch: async (statements: D1StatementLike[]) => {
      sqlite.exec('BEGIN')
      try {
        for (const statement of statements) runners.get(statement)?.()
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
      return []
    },
  }
}

const NO_EXIF: PhotoExif = {
  camera: null,
  focalLengthMm: null,
  iso: null,
  shutterSpeedSeconds: null,
  aperture: null,
}

const photo = (
  id: string,
  takenAt: string,
  categories: ReadonlyArray<string>,
  exif: PhotoExif = NO_EXIF,
): PhotoRecord => ({
  id,
  sourceKey: `${id}.jpg`,
  mediaKey: `webp/${id}.webp`,
  sourceRemoved: false,
  width: 1200,
  height: 800,
  takenAt,
  uploadedAt: takenAt,
  categories,
  exif,
})

it.effect('the D1 store orders the timeline newest first and pages with a cursor', () =>
  Effect.gen(function* () {
    const store = d1PhotoStore(testDatabase())
    yield* store.upsert(photo('b', '2026-07-02T10:00:00.000Z', ['nature']))
    yield* store.upsert(photo('c', '2026-07-03T10:00:00.000Z', ['travel']))
    yield* store.upsert(photo('a', '2026-07-02T10:00:00.000Z', ['nature']))

    const first = yield* store.list({ limit: 2 })
    assert.deepStrictEqual(
      first.items.map((entry) => entry.id),
      ['c', 'b'],
    )
    assert.isTrue(first.hasMore)

    const last = first.items.at(-1)
    assert.isDefined(last)
    if (last === undefined) return
    const second = yield* store.list({ limit: 2, after: { takenAt: last.takenAt, id: last.id } })
    assert.deepStrictEqual(
      second.items.map((entry) => entry.id),
      ['a'],
    )
    assert.isFalse(second.hasMore)
  }),
)

it.effect('the D1 store filters by category and reports category counts', () =>
  Effect.gen(function* () {
    const store = d1PhotoStore(testDatabase())
    yield* store.upsert(photo('a', '2026-07-01T10:00:00.000Z', ['nature', 'travel']))
    yield* store.upsert(photo('b', '2026-07-02T10:00:00.000Z', ['nature']))
    yield* store.upsert(photo('c', '2026-07-03T10:00:00.000Z', ['food']))

    const filtered = yield* store.list({ limit: 10, category: 'nature' })
    assert.deepStrictEqual(
      filtered.items.map((entry) => entry.id),
      ['b', 'a'],
    )

    const counts = yield* store.categories
    assert.deepStrictEqual(counts, [
      { name: 'nature', count: 2 },
      { name: 'food', count: 1 },
      { name: 'travel', count: 1 },
    ])
  }),
)

it.effect('the D1 store round-trips EXIF details and clears them on update', () =>
  Effect.gen(function* () {
    const store = d1PhotoStore(testDatabase())
    const exif: PhotoExif = {
      camera: 'Fujifilm X-T5',
      focalLengthMm: 35,
      iso: 400,
      shutterSpeedSeconds: 0.004,
      aperture: 2.8,
    }
    yield* store.upsert(photo('a', '2026-07-01T10:00:00.000Z', ['nature'], exif))

    const found = yield* store.findById('a')
    assert.deepStrictEqual(found?.exif, exif)
    const listed = yield* store.list({ limit: 10 })
    assert.deepStrictEqual(listed.items[0]?.exif, exif)

    yield* store.upsert(photo('a', '2026-07-01T10:00:00.000Z', ['nature'], NO_EXIF))
    const cleared = yield* store.findById('a')
    assert.deepStrictEqual(cleared?.exif, NO_EXIF)
  }),
)

it.effect('the D1 store records whether the original was removed after ingest', () =>
  Effect.gen(function* () {
    const store = d1PhotoStore(testDatabase())
    const record = photo('a', '2026-07-01T10:00:00.000Z', ['nature'])
    yield* store.upsert({ ...record, sourceRemoved: true })

    const removed = yield* store.findById('a')
    assert.isTrue(removed?.sourceRemoved)

    yield* store.upsert({ ...record, sourceRemoved: false })
    const restored = yield* store.findById('a')
    assert.isFalse(restored?.sourceRemoved)
  }),
)

it.effect('upsert replaces stale categories and remove deletes the record', () =>
  Effect.gen(function* () {
    const store = d1PhotoStore(testDatabase())
    yield* store.upsert(photo('a', '2026-07-01T10:00:00.000Z', ['nature', 'travel']))
    yield* store.upsert(photo('a', '2026-07-01T10:00:00.000Z', ['city']))

    assert.deepStrictEqual(yield* store.categories, [{ name: 'city', count: 1 }])
    const found = yield* store.findById('a')
    assert.deepStrictEqual(found?.categories, ['city'])

    yield* store.remove('a')
    assert.strictEqual(yield* store.findById('a'), null)
    assert.deepStrictEqual(yield* store.categories, [])
  }),
)
