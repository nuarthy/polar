# Architecture

## Runtime boundaries

`apps/web` is the Effect UI app and the public website Worker. It serves static
assets and forwards `/api/*` requests to the API Worker through an
Alchemy-managed service binding. The Chronology gallery reads every page of
`photosList` through an Effect UI Query and loads each photo from the media
path in its `url`. The API Worker has no `workers.dev` URL, so the website
origin is its only public surface.

`apps/backend` contains two Cloudflare Workers built from one codebase:

- **API Worker** (`src/worker.ts`): serves the Effect RPC contract at `/api/rpc`
  and WebP photo bytes at `/api/media/<id>` from R2.
- **Ingest Worker** (`src/ingest/worker.ts`): consumes the `PhotoEvents` Queue,
  converts uploaded images to WebP, classifies them, removes the originals,
  and maintains the D1 index.

```text
Browser
  │ same-origin /api/*
  ▼
Website Worker ── service binding ──► API Worker (RPC + /api/media/<id>)
                                         │              │
                                         ▼              ▼
                                      D1 index       R2 bucket
                                                        ▲
Nuarthy uploads to R2 ── event notification ──► Queue ──┘
                                              │
                                              ▼
                                        Ingest Worker
                                          ├─ IMAGES binding → WebP at webp/<id>.webp
                                          ├─ AI binding → categories (fallback other)
                                          ├─ D1 upsert / delete
                                          └─ removes the original after the WebP is indexed
```

The service bindings and bucket notification are declared in the root
`alchemy.run.ts`. The roots of both backend Workers are plain runtime entries
that do not import Alchemy.

## Photo pipeline

`packages/rpc` owns the public contract: `photosList` (timeline with cursor,
limit, and optional category), `categoriesList`, and the `/api/media` path.

`apps/backend/src/contexts/photos` contains the bounded context and its ports:

- `PhotoStore` — timeline queries, category counts, lookup, upsert, remove.
- `PhotoStorage` — read/write/delete R2 objects.
- `ImageConverter` — turn uploaded bytes into a WebP photo with dimensions.
- `ImageClassifier` — assign 1–3 categories from a fixed taxonomy.
- `ingestPhotoEvent` — pure orchestration over those ports for R2 event
  payloads. It turns source uploads into WebP photos, indexes them, and removes
  the original. It ignores derived writes, cleanup deletes for removed
  originals, non-image objects, missing sources, and unsupported formats, and
  treats transient failures as retryable. Delete events for photos or legacy
  originals remove the matching storage objects and index record.

`apps/backend/src/platform` implements the ports with D1 (`d1PhotoStore`), R2
(`r2PhotoStorage`), the Cloudflare Images binding (`cloudflareImageConverter`),
and Workers AI (`workersAiClassifier`). Platform adapters accept minimal
structural binding shapes, so unit tests pass fakes without starting workerd.

The context never imports Cloudflare, Alchemy, or Sentry. `handler.ts`
composes the RPC surface; `worker.ts` wires the API bindings; the Ingest Worker
wires the queue consumer bindings.

## Durable state

The R2 bucket holds generated `webp/<photo-id>.webp` photos; originals exist
only until ingest converts and indexes them. D1 holds the queryable index:

- `photos` — id, source key, media key, source-removed flag (marks ingest’s
  original cleanup so its DeleteObject event is ignored), dimensions,
  taken/uploaded times, categories JSON, and EXIF details (camera, focal
  length, ISO, shutter speed, aperture).
- `photo_categories` — one row per photo/category for filters and counts.

Migrations live in `apps/backend/migrations` and are applied by Alchemy on
deploy. The bucket and D1 database are retained when the `prod` stage is
destroyed.

## Request routing

`packages/rpc/src/paths.ts` owns `API_PREFIX`, `RPC_PATH`, and
`PHOTO_MEDIA_PATH`. `alchemy.run.ts` derives the website's `runWorkerFirst`
rule from `API_PREFIX`. The website Worker rate-limits RPC requests per IP but
passes `/api/media/*` through so a timeline page can load many images.

## Auto categorisation

The Ingest Worker asks the Workers AI vision model
`@cf/mistralai/mistral-small-3.1-24b-instruct` for categories from the taxonomy in
`contexts/photos/categories.ts`. Responses are matched against the known
category words rather than parsed as strict JSON. If the AI binding is absent
(local dev) or the call fails, ingestion still succeeds with the `other`
category.

## Shared Worker settings

`workers.ts` holds the compatibility date and observability settings read by
the root stack. Sentry stays optional at the edge; `ApiError` is a declared
answer and stays out of the issue stream.

## Deployment

Only the `prod` stage attaches `polar.nuarthy.my.id`. R2 bucket event
notifications are configured on live deploys; local workerd has no bucket
event simulator, so runtime tests feed the local queue producer directly.
