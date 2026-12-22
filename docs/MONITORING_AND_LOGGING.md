# WayBasket — Structured Logging, Redaction & Monitoring

---

## 1. Structured Redacting Logger (`lib/logger.ts`)

WayBasket emits single-line structured JSON logs (when `STRUCTURED_LOGS=true` or `NODE_ENV=production`) with recursive redaction before stdout/stderr output:

### Monitored Event Categories (`MonitoringCategory`)
- `API_ERROR` — Unhandled route exceptions
- `DB_CONNECTIVITY` — Connection/readiness failures
- `TX_FAILURE` — Multi-document transaction/checkout aborts
- `CHECKOUT` — Validation rejects & idempotency collisions
- `ASSIGNMENT_CONFLICT` — Concurrent partner pool claim races
- `PIN_VERIFICATION` — Invalid Pickup/Delivery PIN or lockout events
- `FINANCIAL_RECONCILIATION` — Settlement/COD discrepancy exceptions
- `STORAGE` — S3 upload/delete errors & quota limits
- `ROUTING` — Maps API quota limits & straight-line fallback triggers
- `RATE_LIMIT` — Shared limiter throttling / backend unavailability
- `SECURITY` — Auth/CSRF/role violations

### Guaranteed Sensitive-Data Redaction
`lib/logger.ts` strips and masks:
- `password`, `passhash`, `pin`, `pickupPin`, `deliveryPin`, `otp`, `deliveryOtp`
- `token`, `jwt` (including raw `eyJ...` JWT strings anywhere in text)
- `secret`, `authorization`, `cookie`, `apiKey` (including URL `?key=...` query secrets)
- `aadhaar`, `pan`, `licence`, `vehicle`, `bank`, `ifsc`, `upi` (plus 12-digit Aadhaar patterns in messages)
- `formattedAddress`, `residentialAddress`, `streetAddress`, `customerPhone`, `latitude`, `longitude`

---

## 2. Health & Readiness Endpoints

| Endpoint | Purpose | Response Details |
| :--- | :--- | :--- |
| `GET /api/health/live` | Liveness probe | HTTP `200`, `{ status: "ok", service: "waybasket", timestamp }` — no DB calls, zero infra/secret disclosure |
| `GET /api/health/ready` | Readiness probe | Checks env config (`validateProductionEnvironment`), MongoDB connectivity, replica-set transactions (`REQUIRE_DB_TRANSACTIONS`), storage driver readiness, and Redis `PING` (`RATE_LIMIT_DRIVER=redis`). Returns `200` (`ready`) or `503` (`not_ready`) with booleans only |
| `GET /api/health` | Compatibility check | Basic DB connectivity & transaction support booleans |

---

## 3. Recommended Production Alerts

1. `/api/health/ready` returns `503` for `> 1` minute -> page infrastructure maintainer immediately.
2. High rate of `TX_FAILURE`, `ASSIGNMENT_CONFLICT`, or `PIN_VERIFICATION` failures -> review operational risk alerts (`/admin/risk-alerts`) and application error logs.
3. `STORAGE` quota near `MAX_TOTAL_STORAGE_MB` -> run `npx tsx scripts/cleanup-uploads.ts` (dry-run then `--apply`) and verify orphan accumulation.
4. `MAPS_DAILY_QUOTA_EXCEEDED` -> review `MAPS_DAILY_REQUEST_LIMIT` or fallback estimate usage without unexpected GCP billing spikes.
