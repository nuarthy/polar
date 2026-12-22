# Polar

Polar is the photo gallery backend for `nuarthy.my.id`, served at
`polar.nuarthy.my.id`. It takes images uploaded directly to Cloudflare R2,
converts them to WebP, records them on a timeline with automatic categories,
and serves them through a same-origin API. The website UI is still the starter
placeholder; the backend runs end to end.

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
Ingest Worker ── Images binding ──► WebP derivative stored at webp/<photo-id>.webp
        │        ── Workers AI vision model ──► categories (fallback: other)
        ▼
D1 photo index (photos, photo_categories)
        │
        ▼
API Worker ◄── Website Worker service binding ◄── Browser
  ├─ RPC: photosList({ cursor?, limit?, category? }), categoriesList()
  └─ GET /api/media/<photo-id> (serves the WebP from R2)
```

- Upload original images anywhere in the R2 bucket except keys under `webp/`.
  The `webp/` prefix holds generated derivatives; its events are ignored, so
  conversions never loop.
- The original upload stays in R2. The WebP derivative is stored at
  `webp/<photo-id>.webp` and served by the API; the photo id is URL-safe
  base64 of the source key, so overwriting a key updates the same photo.
- Deletes remove both the derivative and the index record.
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
R2 event through the queue, checks the Ingest Worker converts it to WebP,
records the timeline entry and categories, serves it through the API, and
removes it on delete.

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
