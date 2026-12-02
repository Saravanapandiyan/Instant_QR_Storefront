# AI dish photos

Background generation of dish photos with several providers and automatic fallback.
Code: `apps/api/src/ai/images/`.

## How a request flows

1. Owner queues dishes (`POST /ai/image-jobs`, Quick Setup, menu import or the dish popup).
2. Limits are checked and credits reserved. One `AiImageJob` and one `AiImageTask` per dish are stored; the request returns immediately.
3. The worker (every 3 s) asks the router for a provider and starts the call or builds a provider batch. Batches are polled every 2 minutes.
4. The image is validated, resized to 480×320 WebP and written to `uploads/ai-staging/`.
5. The dish is updated, the task completed and the credit settled in one transaction.

| File | Responsibility |
|---|---|
| `providers/provider.types.ts` | The only contract the core uses |
| `providers/cloudflare.provider.ts`, `providers/gemini.provider.ts` | Request formats, error codes, prices |
| `providers/registry.ts` | List of providers (add new ones here) |
| `router.service.ts` | Priority, limits, circuit breaker |
| `worker.service.ts` | Dispatch, batches, retries, recovery, saving |
| `ai-image-job.service.ts` | Access checks, queueing, progress, retry, cancel |
| `image-credits.service.ts` | Reserve, settle, refund |
| `ai-image-config.service.ts` | Settings and encrypted credentials |
| `admin.service.ts` | Connection test, samples, usage |

## Adding a provider

Implement `ImageProvider` (and `BatchImageProvider` if it has a batch API), throw `ProviderError` with the right `kind`, and add it to the registry. Settings, limits, the admin card and statistics follow from the adapter's fields.

## Errors and fallback

| Kind | Behaviour |
|---|---|
| `auth`, `config` | Provider paused until its credentials change or an admin tests or resets it; tasks move on |
| `quota` | Provider paused and re-checked after the configured interval (no reset time assumed) |
| `rate_limit`, `temporary`, `timeout` | Retried with exponential backoff and jitter up to the provider's maximum, then fallback |
| `invalid_image`, `rejected` | One retry, then fallback |

Only unfinished tasks move to another provider. When none can ever serve a task it fails and is refunded. When all are only temporarily blocked it waits until the maximum processing time.

## Credits

`creditsPerImage` is reserved per generated image at queue time. Success settles it; failure, cancel or skip refunds it once (unique ledger keys). Fallback never changes the charge. Dishes with the same name and category in one request share one image and one charge.

## Recovery

All state is in the database. Several workers are safe (database lock for admission, lease tokens for writes). A staged image is reused instead of generating again. An unclear batch submit is looked up by its reference before anything is resent.

**Not possible with Cloudflare:** it documents no request lookup or idempotency key, so a timed-out or interrupted call is recorded as `UNKNOWN` (possibly billed) and a retry may be paid twice. The owner is charged once.

## Setup

1. `pnpm install` and `pnpm db:push` (new tables; unique constraints on new, empty columns may ask for `--accept-data-loss`).
2. Admin panel → AI Dish Photos: save credentials, **Test connection**, enable the provider, then turn generation on.
3. Keys saved in the admin panel are encrypted with `SETTINGS_SECRET` (or `JWT_SECRET`). Changing that secret makes them unreadable. Server variables `GEMINI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are used only when nothing is saved.

Cloudflare needs an API token with Workers AI permission. Gemini image generation needs billing; its connection test does not prove billing.

## Admin API (super admin)

| Method and path (`/api/v1/admin/settings/ai-images…`) | Purpose |
|---|---|
| `GET`, `PATCH` | Settings, health, usage, recent requests |
| `GET /usage` | This month per provider |
| `POST /providers/:id/test` | Validate credentials |
| `POST /providers/:id/reset` | Resume a paused provider |
| `POST /providers/:id/samples` | Five sample dishes (billed) |

Owner: `GET /ai/image-options`, `GET|POST /ai/image-jobs` (optional `idempotencyKey`), `POST /ai/image-jobs/retry`, `POST /ai/image-jobs/:id/cancel`, `POST /ai/image-jobs/seen`.

## Limits of the figures and features

- Costs are **estimates** from the editable rates in the settings; neither provider returns a cost per image here. The Cloudflare default assumes 1024px output (about 57.6 neurons); check the dashboard and adjust.
- No remaining-quota figure is available from either integration.
- Request limits count provider requests, including tests and samples.
- FLUX.2 klein is not offered: its request fields are not documented.
- Cancelling does not cancel a batch already at the provider; its results are discarded.
- Several API servers need shared upload storage.
- Check the model licence and the provider terms before commercial use.

## Tests

`pnpm test` in `apps/api`. `ai-image.db.spec.ts` creates and drops its own `ai_image_test` schema in the database from `.env`, and uses fake providers.
