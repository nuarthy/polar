# Polar

Polar is the photo gallery for `nuarthy.my.id`, served at
`polar.nuarthy.my.id`. It takes images uploaded directly to Cloudflare R2,
converts them to WebP, records them on a timeline with automatic categories,
and serves them through a same-origin API. The website renders the Chronology
gallery: a year timeline of Polaroid rows, an EXIF details lightbox, keyboard
and arrow navigation on desktop, and swipe navigation on mobile.

## How it works

```text
Nuarthy uploads an image to R2
        │
        ▼
R2 bucket event notification (PutObject / CompleteMultipartUpload / CopyObject / DeleteObject)
        │
        ▼
Cloudflare Queue (PhotoEvents)
        │
        ▼
Ingest Worker ── Images binding ──► WebP stored at webp/<photo-id>.webp
        │        ── Workers AI vision model ──► categories (fallback: other)
        │        ── D1 upsert ──► removes the original upload from R2
        ▼
D1 photo index (photos, photo_categories)
        │
        ▼
API Worker ◄── Website Worker service binding ◄── Browser
  ├─ RPC: photosList({ cursor?, limit?, category? }), categoriesList()
  └─ GET /api/media/<photo-id> (serves the WebP from R2)
```

- Upload original images anywhere in the R2 bucket except keys under `webp/`.
  The `webp/` prefix holds generated photos; its create events are ignored, so
  conversions never loop.
- Once the WebP is stored and indexed, the original upload is removed from R2,
  leaving only `webp/<photo-id>.webp`. The photo id is URL-safe base64 of the
  source key, so re-uploading a key updates the same photo.
- Deletes clean up both storage and the index: deleting the WebP removes the
  record and any lingering original, and deleting a legacy original removes its
  WebP and record. The DeleteObject event from ingest removing an original is
  ignored so it cannot remove the new WebP.
- JPEG EXIF capture dates and exposure details (camera, focal length, ISO,
  shutter speed, aperture) are indexed with each photo; when no capture date is
  present, the R2 event time is used.
- Images are sorted newest first with cursor pagination. `categoriesList`
  returns counts, and `photosList` can filter by category.
- The Website Worker keeps the per-IP rate limit for RPC calls but forwards
  `/api/media/*` without it, because a gallery view loads many images.

## Apps and packages

- `apps/web` — Effect UI app and website Worker, proxying `/api/*` to the API.
- `apps/backend` — API Worker (`src/worker.ts`), Ingest Worker
  (`src/ingest/worker.ts`), photo context, platform adapters, D1 migration.
- `packages/rpc` — shared wire contract (`Api`, photo schemas, paths).

## Get started

Requirements: Node.js 26 or newer and pnpm 12.

```shell
pnpm install
pnpm dev
```

Local dev runs D1, R2, Images (Sharp), and Queues in local workerd. The live
R2 event-notification configuration is skipped in local dev because the
provider is cloud-only; the ingest runtime test feeds the local queue directly.

## Upload photos

Upload original images anywhere in the `polar-photos-prod` R2 bucket except
under `webp/`. That prefix is reserved for generated WebP photos. An R2 event
queues the Ingest Worker, which converts the image to WebP, classifies it,
writes the D1 row, and removes the original upload. Refresh
`polar.nuarthy.my.id` after a few seconds and the photo appears on the
timeline. No deploy or rebuild is needed.

- **Cloudflare dashboard:** open **R2 object storage**, select
  `polar-photos-prod`, select **Upload**, drag in the images, and confirm.
- **Wrangler (one file):**

  ```shell
  npx wrangler r2 object put polar-photos-prod/<key> --file=<path> --content-type=<mime> --remote
  ```

  For example: `npx wrangler r2 object put polar-photos-prod/2026/harbour.jpg --file=./harbour.jpg --content-type=image/jpeg --remote`.

- **Folders:** prefixes such as `2026/trip/` are fine. The photo id is derived
  from the object key, so re-uploading the same key updates the same photo
  (useful to refresh its EXIF); after ingest only `webp/<photo-id>.webp`
  remains. Deleting that WebP removes the photo from the timeline and index
  (and any lingering original).
- **Formats:** JPEG, PNG, WebP, AVIF, HEIC/HEIF, GIF, TIFF, and BMP uploads are
  converted. JPEG EXIF capture dates and exposure details are read on upload;
  photos without a capture date use the upload event time.

## Environment

Copy `.env.example` to `.env`:

- `PHOTO_BUCKET_NAME` — optional. Name of an existing R2 bucket to bind; leave
  empty and the stack creates and retains `polar-photos-prod` on the `prod`
  stage.
- `VITE_SENTRY_DSN`, `VITE_SENTRY_RELEASE`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`,
  `SENTRY_PROJECT` — optional Sentry settings; the SDK stays off without a DSN.

Deploying needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. See
[Deploy](docs/deploy.md) for the token permissions this stack needs (Workers
Scripts, R2 Storage, D1, Queues, and DNS/custom domains for `nuarthy.my.id`).
The `prod` stage attaches `polar.nuarthy.my.id`.

## Verify a change

```shell
pnpm check
pnpm guard
pnpm typecheck
pnpm test
pnpm build
pnpm test:stack
```

`pnpm test` includes a workerd runtime test that uploads a PNG to R2, sends an
R2 event through the queue, checks the Ingest Worker converts it to WebP and
removes the original, records the timeline entry and categories, serves it
through the API, ignores the cleanup delete event, and removes it on delete.

## Deploy

```shell
pnpm plan
pnpm deploy
```

`pnpm deploy` changes Cloudflare infrastructure. Do not run it without
approval. The prod R2 bucket and D1 database use `RemovalPolicy.retain` so a
stack destroy does not delete photo data.

## Design notes

- Read [Architecture](docs/architecture.md) for the runtime boundaries and
  photo pipeline.
- Read [Deploy](docs/deploy.md) for credentials, permissions, and the custom
  domain.
- Read [Guardrails](docs/guardrails.md) for the semguard and typecheck rules.
- Read [Adding a feature](docs/extending.md) for the contract-to-handler path.
- Read [Production](docs/production.md) for launch checks.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
