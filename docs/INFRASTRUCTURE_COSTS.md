# WayBasket — Pilot & Staging Infrastructure Cost Estimate

> **Important Note:** Figures below are planning estimates for controlled low-volume pilot sizing based on common managed cloud pricing tiers as of late 2026. No paid services have been provisioned or billed. Always obtain explicit owner sign-off and configure hard billing alerts before enabling paid tiers.

---

## 1. Controlled Pilot Footprint (Low-Cost Startup Mode)

| Component | Recommended Option | Approx. Monthly Estimate | Notes |
| :--- | :--- | :--- | :--- |
| **Compute (Next.js App Container)** | Small VPS (2 vCPU / 2–4 GB RAM) or Managed Container | \$6 – \$20 / month (₹500 – ₹1,700) | Single container behind TLS proxy (Caddy/Nginx); horizontal scaling uses Redis rate limits |
| **MongoDB Replica Set (`rs0`)** | MongoDB Atlas M10 (for ACID tx) or self-hosted `rs0` on VPS | \$0 self-hosted on VPS / ~\$57+ managed M10 | Replica set required for `REQUIRE_DB_TRANSACTIONS=true`; M0 free sandbox lacks strict SLA |
| **Shared Rate Limiter (Redis)** | Self-hosted Redis container on VPS or Upstash/Redis Cloud free/starter | \$0 – \$10 / month | Zero npm deps (`RedisRespRateLimitAdapter`); low RAM footprint |
| **Object Storage (S3 / Cloudflare R2)** | Cloudflare R2 (10 GB free egress/storage) or AWS S3 | \$0 – \$5 / month | Private & public buckets; `MAX_TOTAL_STORAGE_MB` cap protects against runaway uploads |
| **Domain & TLS Certificate** | Custom domain registrar + Let's Encrypt / Cloudflare SSL | ~\$10 – \$15 / **year** | HTTPS mandatory before production cookies/HSTS |
| **Google Maps Platform** | \$200/month recurring credit / free tier caps + `MAPS_DAILY_REQUEST_LIMIT` | \$0 within guarded pilot cap | Application falls back automatically to OpenStreetMap Nominatim + Haversine estimates (`isEstimate: true`) if disabled or cap reached |

---

## 2. Hard Cost-Control Protections Built Into WayBasket

1. **Google Maps Daily Request Cap (`MAPS_DAILY_REQUEST_LIMIT` & `MAPS_ROUTING_ENABLED=false`):** Stops server-side Directions/Distance Matrix/Geocoding API calls immediately once the configured daily counter limit is reached, reverting cleanly to labeled straight-line/OSM fallbacks.
2. **Per-Upload & Aggregate Storage Caps (`MAX_UPLOAD_FILE_BYTES`, `MAX_TOTAL_STORAGE_MB`):** Enforced server-side prior to S3/disk writes, paired with `scripts/cleanup-uploads.ts` orphan pruning.
3. **No SMS / External KYC Spend During Pilot:** Delivery & Pickup PINs operate offline inside authenticated Customer/Partner portals, and verification uses manual admin checklists + live unrecorded calls (zero paid SMS OTP or third-party KYC per-check fees).
