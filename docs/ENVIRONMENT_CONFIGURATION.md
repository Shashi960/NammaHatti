# WayBasket — Environment Configuration Reference

Separate template files exist in the repository root (no real secrets committed):
- `.env.example` — Local development & `rs0` testing defaults
- `.env.staging.example` — Controlled staging configuration
- `.env.production.example` — Strict production baseline

Startup validation (`validateProductionEnvironment` in `lib/config.ts`) **fails closed** in strict production (`NODE_ENV=production` without `ALLOW_HTTP_LOCAL=true`) when mandatory rules are violated.

---

## Mandatory Production Environment Variables

| Variable | Requirement in Strict Production | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | Must equal `production` | Enables Next.js production mode and strict startup checks |
| `APP_ENV` | `production` or `staging` | Operational environment identifier |
| `APP_BASE_URL` | Valid `https://` origin | Canonical server base URL (HTTP localhost rejected without `ALLOW_HTTP_LOCAL=true`) |
| `NEXT_PUBLIC_APP_URL` | Valid `https://` origin | Public client link origin |
| `MONGODB_URI` | Valid replica-set URI (`replicaSet=...` or `mongodb+srv://`) | Primary database connection |
| `REQUIRE_DB_TRANSACTIONS` | **Must equal `true`** | Forces multi-document ACID transactions across checkout, pooling, custody & ledger |
| `DB_MAX_POOL_SIZE` / `DB_MIN_POOL_SIZE` | Numeric (`10–100` / `2–20`) | Connection pooling bounds passed to Mongoose |
| `JWT_SECRET` | `>= 32` chars, non-placeholder | Signs & verifies authenticated session JWTs |
| `PIN_SECRET` | `>= 32` chars, **strictly distinct from `JWT_SECRET`** | Dedicated keyed HMAC & AES-256-GCM encryption secret for Pickup & Delivery PINs |
| `PIN_SECRET_PREVIOUS` | Optional during rotation | Dual-read grace key while rotating `PIN_SECRET` cleanly |
| `ALLOW_MOCK_INTEGRATIONS` | **Must be `false` (or unset)** | Prevents MockKYC / simulated adapters in production |
| `NEXT_PUBLIC_ENABLE_DEMO_LOGIN` | **Must be `false` (or unset)** | Disables public demo credentials / one-click demo login UI |
| `RATE_LIMIT_DRIVER` | `redis` for multi-instance prod | Uses shared `RedisRespRateLimitAdapter` (`lib/rateLimit.ts`) |
| `REDIS_URL` | Required when `RATE_LIMIT_DRIVER=redis` | `redis://` or `rediss://` shared rate-limit store |
| `RATE_LIMIT_FAIL_CLOSED` | `true` in production | Fails closed (`429`) instead of open if Redis is unreachable |
| `STORAGE_DRIVER` | **Must equal `s3`** (`ALLOW_LOCAL_UPLOADS` unset/`false`) | Disables local disk writes in favor of S3/R2 buckets |
| `STORAGE_S3_ENDPOINT` | Required with `s3` | S3-compatible or Cloudflare R2 endpoint URL |
| `STORAGE_S3_REGION` | Required with `s3` (`auto` for R2) | SigV4 signing region |
| `STORAGE_S3_BUCKET_PUBLIC` | Required with `s3` | Bucket for public shop/product images |
| `STORAGE_S3_BUCKET_PRIVATE` | Required with `s3` | Separate bucket for owner/admin-restricted evidence |
| `STORAGE_S3_ACCESS_KEY_ID` / `STORAGE_S3_SECRET_ACCESS_KEY` | Required with `s3` | Private server-side storage credentials (never exposed in client bundle) |
| `MAX_UPLOAD_FILE_BYTES` | Default `2097152` (2 MB) | Configurable per-image size ceiling |
| `MAX_TOTAL_STORAGE_MB` | Default `2048` (2 GB) | Aggregate upload storage quota enforced before save |
| `MAPS_PROVIDER` | `google` or `osm_fallback` | Map integration selection |
| `MAPS_ROUTING_ENABLED` | `true` or `false` | Master toggle to stop external routing requests cleanly |
| `MAPS_DAILY_REQUEST_LIMIT` | Default `1000` | Server-side daily quota cap before automatic Haversine/estimate fallback |
| `GOOGLE_MAPS_API_KEY` | Server-only (optional) | IP-restricted backend Distance Matrix / Directions / Geocoding key |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Browser-only (optional) | HTTP-referrer-restricted frontend Map picker key |
| `LOG_LEVEL` | `info` / `warn` / `error` / `debug` | Structured log verbosity (`lib/logger.ts`) |
| `STRUCTURED_LOGS` | `true` | Emits JSON single-line logs with automatic secret/PII redaction |

> **Never commit `.env`, `.env.local`, `.env.staging`, or `.env.production` to Git.** Only secret-free `*.example` templates belong in version control.
