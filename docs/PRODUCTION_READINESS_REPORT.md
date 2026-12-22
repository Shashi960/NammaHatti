# WayBasket — Production & Pilot Readiness Report (Phase 9 Stage A Status)

**Report Date:** 2026-12-22  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase8` -> Phase 9 Stage A)  
**Pilot Gate Status:** **PHASE 9 STAGE A INFRASTRUCTURE & PRODUCTION HARDENING COMPLETE** — Fail-closed production environment validation (`instrumentation.ts` + `lib/config.ts`), separated `.env.{example,staging.example,production.example}` templates, MongoDB `rs0` pool tuning + EJSON/SHA-256 backup & isolated restore utilities, zero-dep multi-instance RESP2 Redis shared rate limiter (`lib/rateLimit.ts`), storage quota & orphan cleanup (`lib/uploadCleanup.ts`), Google Maps daily request budget controls & honest fallback labeling, structured redacting monitoring logs (`lib/logger.ts`), secret-free `/api/health/live` & `/api/health/ready` probes, hardened CSP/HSTS headers, multi-stage `Dockerfile` + GitHub Actions CI workflow, and pilot limits (`/admin/settings`) are verified under MongoDB `rs0`; **public/live rollout remains gated on the blockers tracked in `docs/PILOT_LAUNCH_CHECKLIST.md` (counsel legal review of `DRAFT` pages, tax/GST approval, cloud S3/R2 bucket provisioning, HTTPS proxy + Redis provisioning, and Phase 9 Stage B/C approvals)**.

---

## 1. Implementation Status Matrix

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Phase 0: Audit & Restructuring Plan** | **Implemented** | `docs/SECURITY_AUDIT.md`, `docs/FEATURE_RESTRUCTURING_PLAN.md` |
| **Phase 1: Security & ACID Integrity** | **Implemented** | Public `ADMIN` blocked, server-authoritative checkout pricing & integer paise, ACID stock transactions (`rs0`), single-use cancellation restoration, strict DTO allowlists, `toAdminOrderDTO` OTP stripped, `mongoose` + `semver` patched (`0` vulnerabilities) |
| **Phase 2: Multi-Role Auth & 4 Shells** | **Implemented** | `roles[]` & `activeRole`, `POST /api/auth/switch-role`, idempotent `001-multi-role-backfill.ts`, `CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell`, server-side `requirePageRole`, legacy redirects + open-redirect protection |
| **Phase 3: Multi-Store Ownership & Shop Onboarding** | **Implemented** | Authoritative `Shop.ownerId`, operational `User.shopId`/`JWT.shopId` removed, `authorizeBusinessStoreAccess()` spoofing checks, Store Switcher, My Stores, Add New Store, Edit Store, Store-scoped Products & Inventory, locality-masked `toShopOrderDTO`, `/api/uploads`, `/api/auth/apply-role`, idempotent `002-multi-store-ownership.ts` |
| **Phase 4 Stage A: Shop Verification & Trust** | **Implemented** | 7-status shop lifecycle (`DRAFT`..`SUSPENDED`), required checklist + `ConsentRecord` submission, central `PUBLIC_VERIFIED_SHOP_FILTER`, `pendingChanges` staged re-review, manual contact verify, non-conclusive risk indicators, optimistic `reviewVersion` CAS (`409`), append-only `AdminAction`, suspension active-order flagging, private evidence ACL (`UploadAsset`), S3/R2 SigV4 adapter, `Report This Shop`, `003-verification-lifecycle.ts` |
| **Phase 4 Stage B: Delivery Partner Onboarding (Manual Pilot Policy)** | **Implemented** | 6-status partner lifecycle (`PENDING_VERIFICATION`..`SUSPENDED`), `PartnerProfile` + `/partner-agreement` `DRAFT` consent, strict privacy exclusions (no Aadhaar/PAN/DL#/RC#/DOB/emergency contact/ID scans), centralized `authorizeOperationalDeliveryPartner()`, Admin manual checks, staged `PartnerLocality` changes, suspension parcel resolution, rate limits (`429`), `004-partner-verification-lifecycle.ts` |
| **Phase 5: Product-First Customer Marketplace** | **Implemented** | Indexed MongoDB `$geoNear` + DB `$facet` pre-pagination discovery (`MED-02` resolved), Nearby (`5–100 km`) vs All Products toggle, ReDoS-safe search & attribute filters, neutral `LocationContext` + manual/saved `LocationPicker`, honest `deliveryEligibility` & straight-line estimate labels, genuine `ReviewModel` store reviews & alternatives, Migration `005` |
| **Phase 6: Destination-Wise Pooling, Navigation & Live Tracking** | **Implemented** | Corridor geometry route matching (`HIGH-07` resolved), composite destination & shop grouping, `lateralDeviationKm` vs `estimatedRoadDetourKm` separation, pre-assignment masking, atomic all-or-nothing acceptance (`uniq_active_pool_order`), cancel capacity release, coordinate Maps links, consent live GPS tracking with pickup/cancel/suspension/consent revocation, Migration `006` |
| **Phase 7: Order IDs, Dual PINs & Package Custody** | **Implemented** | Public `WB-XXXXX` & `WB-XXXXX-01` refs, `Package` model (`1..20` per order), offline ISO QR SVG labels (opaque ID only), authenticated `/api/packages/lookup`, dedicated `PIN_SECRET` + `PIN_SECRET_PREVIOUS` rotation, shop-verified Pickup PIN handover (`403` on direct status/pickup-stop bypass), hardened Delivery PIN + multi-package rollup, immutable `CustodyEvent` ledger, controlled Admin exception overrides, Migration `007` & legacy plaintext OTP fallback removed (`HIGH-03`, `MED-06` resolved) |
| **Phase 8: Financial Ledger, Configurable Pricing/Promos/Urgent/Tips, COD, Settlements & Risk Alerts** | **Implemented** | Balanced double-entry append-only `FinancialLedger` (`FinancialLedgerService`), versioned `BusinessRules`, server quote (`POST /api/pricing/quote`), `URGENT` dedicated isolation + partner residential coverage verification, `FIRST_ORDER_FREE_DELIVERY` lock & `FREE_DELIVERY_ABOVE_THRESHOLD` (`strict >`), pre- & post-delivery tips (`POST /api/orders/[id]/tip`), separated COD collection & remittance reconciliation (`/api/partner/cod`, `/api/admin/cod`), concurrent-safe manual settlements (`/api/admin/settlements`), CSV ledger export (`/api/admin/finances/export`), informational `RiskMonitoringService` alerts, Migration `008` |
| **Phase 9 Stage A: Production Readiness & Infrastructure** | **Implemented** | Tagged `checkpoint-phase9a` (`4fdbbe6`). Fail-closed prod config (`instrumentation.ts`, `lib/config.ts`), Redis fail-closed outage safety, cross-instance Maps quota, AES-256-GCM encrypted backups (`db-backup.ts`/`db-restore.ts`), dynamic `serviceableZones` enforcement (`lib/serviceability.ts`), storage quotas & orphan cleanup, structured redacting logger, `/api/health/{live,ready}`, CSP/HSTS headers, `Dockerfile`, `.github/workflows/ci.yml`, `npm run test:phase9a` |
| **Phase 9 Stage B: Final Product Improvements** | **Implemented** | Recurring commute schedules (`models/RecurringCommute.ts`, explicit activation, duplicate/overlap guards, `/partner/schedules`), Customer Product Requests (`models/ProductRequest.ts`, privacy masking, verified offers -> cart handoff, `/customer/requests`, `/business/requests`), Unified Notification Centre (unread counts, dedupe, preferences, PIN redaction, `/notifications`), Installable PWA (`public/sw.js` strict allowlist, `public/offline.html`, `PwaClient`), English & Kannada localization (`lib/i18n/dictionary.ts`, `LanguageSwitcher`), Migration `009`, `npm run test:phase9b` |
| **Phase 9 Stage C: Live External Gateways** | **Not Yet Started** | Live Razorpay/PSP, real KYC, paid SMS/email providers (requires explicit approval & legal sign-off) |

---

## 2. Database Migrations (001–008) & Operational Utilities

1. `001-multi-role-backfill.ts` — Multi-role `roles[]` & `activeRole`.
2. `002-multi-store-ownership.ts` — Multi-store `'SHOP'` role + ownerId indexes.
3. `003-verification-lifecycle.ts` — Shop 7-status verification backfill.
4. `004-partner-verification-lifecycle.ts` — Partner lifecycle & legacy mock KYC quarantine.
5. `005-geospatial-discovery-indexes.ts` — `$geoNear` `2dsphere` & product discovery indexes.
6. `006-phase6-pooling-and-tracking.ts` — Pooling `uniq_active_pool_order`, trip defaults, live GPS TTL index.
7. `007-legacy-otp-and-custody-backfill.ts` — Plaintext `deliveryOtp` scrub (zero raw OTP logging), `checkoutCode` / `shopOrderCode` backfill, `Package` / `CustodyEvent` backfill, Phase 7 unique indexes.
8. `008-phase8-finance-and-promotions.ts` — `BusinessRules` defaults backfill, pre-Phase-8 `requiresFinancialReconciliation` markers (no fabricated earnings), Phase 8 ledger/promo/COD/settlement/risk unique indexes.
9. Operational Scripts — `scripts/db-backup.ts`, `scripts/db-restore.ts`, `scripts/cleanup-uploads.ts`.

---

## 3. Remaining Prerequisites Before Public Staging / Pilot Launch

1. **Legal Counsel & Tax Policy Review Required:** `/terms`, `/privacy`, `/shop-agreement`, and `/partner-agreement` retain `DRAFT` legal copy, and no taxes/GST are collected without an approved tax policy (`docs/PILOT_LAUNCH_CHECKLIST.md`).
2. **Cloud S3 / R2 Object Storage (`STORAGE_DRIVER=s3`):** Provision private + public buckets and configure `STORAGE_S3_*` credentials before enabling uploads in production.
3. **Production Replica Set (`rs0`) + Redis + TLS Proxy:** Provision multi-node replica set (`REQUIRE_DB_TRANSACTIONS=true`), shared Redis (`RATE_LIMIT_DRIVER=redis`, `RATE_LIMIT_FAIL_CLOSED=true`), HTTPS reverse proxy (no `ALLOW_HTTP_LOCAL`), and restricted Maps keys within budget caps.
4. **Live Payments / KYC Deferred:** Pilot operations use Cash-on-Delivery (`COD`), manual offline settlements, and manual checklist verification until Phase 9 Stage B/C is approved.
