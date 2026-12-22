# WayBasket — Production & Staging Deployment Guide

**Tagline:** Local Shops. Smarter Routes.  
**Scope:** Reproducible deployment and rollback guide for controlled staging/pilot hosting (do **not** deploy publicly or enable paid third-party services without explicit sign-off).

---

## 1. Architecture & Target Topology

1. **Application Tier (`Dockerfile`):** Multi-stage Node.js 20 Alpine image running `next build` and non-root `next start` (`nextjs:1001`) on port `3000`.
2. **Database Tier (MongoDB Replica Set):** MongoDB 7+ replica set (`rs0` or managed multi-node replica set) with `REQUIRE_DB_TRANSACTIONS=true` and `2dsphere` geospatial indexes.
3. **Shared Rate-Limit Tier (Redis / Valkey):** Multi-instance rate-limiting uses `lib/rateLimit.ts` (`RedisRespRateLimitAdapter`) over TCP or TLS (`redis://` / `rediss://`).
4. **Object Storage Tier (S3-Compatible / Cloudflare R2):** Required in strict production (`STORAGE_DRIVER=s3`) with separated `STORAGE_S3_BUCKET_PUBLIC` (shopfront/product assets) and `STORAGE_S3_BUCKET_PRIVATE` (owner/admin-scoped evidence), disabling local disk fallback.
5. **TLS / Reverse Proxy:** Terminate HTTPS at a reverse proxy (Caddy, Nginx, Cloudflare, or managed load balancer) forwarding `X-Forwarded-Proto: https` and preserving the `Origin` / `Host` headers required for CSRF checks.

---

## 2. Pre-Deployment Verification Gates (Mandatory)

1. Run CI & local verification cleanly against `rs0`:
   ```powershell
   $env:MONGODB_URI="mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0"
   $env:REQUIRE_DB_TRANSACTIONS="true"
   npm run lint
   npx tsc --noEmit
   npm run build
   npm test
   npm run test:api
   npm run test:tier1
   npm run test:phase9a
   npm audit --audit-level=high
   ```
2. Ensure all legal draft agreements (`/terms`, `/privacy`, `/shop-agreement`, `/partner-agreement`) are reviewed and approved by legal counsel prior to opening public registration.
3. Ensure tax/GST policy is reviewed before enabling tax collection or automated payout workflows.

---

## 3. Container Build & Run

```bash
docker build -t waybasket-app:release .
docker run -d \
  --name waybasket-app \
  --env-file .env.production \
  -p 3000:3000 \
  --restart unless-stopped \
  waybasket-app:release
```

### Health Checks
- **Liveness:** `GET /api/health/live` -> HTTP `200` (`{ "status": "ok" }`, zero DB/secret exposure).
- **Readiness:** `GET /api/health/ready` -> HTTP `200` when environment validation, MongoDB connectivity, replica-set transactions (`REQUIRE_DB_TRANSACTIONS=true`), storage adapter config, and Redis rate-limiter `PING` succeed; returns HTTP `503` otherwise.

---

## 4. Safe Migration Execution Procedure

1. Take an verified backup first (`npx tsx scripts/db-backup.ts --out <backup-dir>`).
2. Run each idempotent migration script in **dry-run mode first** (all migrations default to dry-run):
   ```powershell
   npx tsx scripts/migrations/<migration-file>.ts
   ```
3. Inspect `ACTUAL_WRITES=0` and proposed document counts before running `--apply`:
   ```powershell
   npx tsx scripts/migrations/<migration-file>.ts --apply
   ```
4. Re-run once more with `--apply` to verify `ACTUAL_WRITES=0` idempotency.

---

## 5. HTTPS & Domain Configuration Checklist

- Configure DNS A/AAAA records cleanly pointing to the reverse proxy / load balancer with TLS 1.2+ / 1.3 certificates.
- Set `APP_BASE_URL` and `NEXT_PUBLIC_APP_URL` to the canonical HTTPS origin (e.g., `https://app.yourdomain.example`).
- Ensure `ALLOW_HTTP_LOCAL` is **unset** or `false` in production so `__Host`/Secure cookies and `Strict-Transport-Security` (`max-age=31536000; includeSubDomains`) are enforced automatically.
- Configure browser API key HTTP referrer restrictions on `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and IP/server restrictions on `GOOGLE_MAPS_API_KEY`.

---

## 6. Deployment Rollback Procedure

1. Stop routing traffic to the new container image / release revision.
2. Restore the previous verified Docker image / Git release tag (`checkpoint-phase*`).
3. Only if schema-compatible additive migrations were run, keep additive indexes/collections intact or restore the pre-release backup cleanly via `scripts/db-restore.ts --from=<backup-dir> --target-db=<isolated-verify-db> --apply` and verify data before cutting back.
