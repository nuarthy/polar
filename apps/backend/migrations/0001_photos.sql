CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL UNIQUE,
  media_key TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  taken_at TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  categories TEXT NOT NULL
);

CREATE INDEX photos_timeline ON photos (taken_at DESC, id DESC);

CREATE TABLE photo_categories (
  photo_id TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY (photo_id, category)
);

CREATE INDEX photo_categories_category ON photo_categories (category, photo_id);
