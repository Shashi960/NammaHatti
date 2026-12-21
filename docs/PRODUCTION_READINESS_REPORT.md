# WayBasket — Production & Pilot Readiness Report (Phase 6 Status)

**Report Date:** 2026-12-21  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase5` -> Phase 6)  
**Pilot Gate Status:** **TIER 1 + PHASES 5–6 COMPLETE** — Core security, multi-role isolation, multi-store shop onboarding, manual shop & delivery partner verification, indexed `$geoNear` customer discovery, corridor route matching, destination-wise pooling, navigation deep links, and consent-based pickup GPS tracking are verified under `rs0`; **staging/live launch remains gated on the mandatory blockers below (`MED-06` OTP migration, legal counsel review, cloud S3/R2 storage, `rs0` DB, and Maps keys)**.

---

## 1. Implementation Status Matrix

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Phase 0: Audit & Restructuring Plan** | **Implemented** | `docs/SECURITY_AUDIT.md`, `docs/FEATURE_RESTRUCTURING_PLAN.md` |
| **Phase 1: Security & ACID Integrity** | **Implemented** | Public `ADMIN` blocked, server-authoritative checkout pricing & integer paise, ACID stock transactions (`rs0`), single-use cancellation restoration, strict DTO allowlists, `toAdminOrderDTO` OTP stripped, `mongoose` + `semver` patched (`0` vulnerabilities) |
| **Phase 2: Multi-Role Auth & 4 Shells** | **Implemented** | `roles[]` & `activeRole`, `POST /api/auth/switch-role`, idempotent `001-multi-role-backfill.ts`, `CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell`, server-side `requirePageRole`, legacy redirects + open-redirect protection |
| **Phase 3: Multi-Store Ownership & Shop Onboarding** | **Implemented** | Authoritative `Shop.ownerId`, operational `User.shopId`/`JWT.shopId` removed, `authorizeBusinessStoreAccess()` spoofing checks, Store Switcher, My Stores, Add New Store, Edit Store, Store-scoped Products & Inventory, locality-masked `toShopOrderDTO`, `/api/uploads`, `/api/auth/apply-role`, idempotent `002-multi-store-ownership.ts` |
| **Phase 4 Stage A: Shop Verification & Trust** | **Implemented** | 7-status shop lifecycle (`DRAFT`..`SUSPENDED`), required checklist + `ConsentRecord` submission, central `PUBLIC_VERIFIED_SHOP_FILTER`, `pendingChanges` staged re-review, manual contact verify, non-conclusive risk indicators, optimistic `reviewVersion` CAS (`409`), append-only `AdminAction`, suspension active-order flagging, private evidence ACL (`UploadAsset`), S3/R2 SigV4 adapter, `Report This Shop`, `003-verification-lifecycle.ts` |
| **Phase 4 Stage B: Delivery Partner Onboarding (Manual Pilot Policy)** | **Implemented** | 6-status partner lifecycle (`PENDING_VERIFICATION`, `UNDER_REVIEW`, `ADDITIONAL_INFORMATION_REQUIRED`, `VERIFIED`, `REJECTED`, `SUSPENDED`), `PartnerProfile` + `/partner-agreement` `DRAFT` consent, strict privacy exclusions (no Aadhaar/PAN/DL#/RC#/DOB/emergency contact/ID scan uploads), centralized `authorizeOperationalDeliveryPartner()` across all 12 operational partner/delivery endpoints, Admin manual checks (`IN_PERSON`/`VIDEO_CHECK`, `PHONE_CALL`/`IN_PERSON_VISIT`, 18+ boolean, optional vehicle/licence flags), staged `PartnerLocality` change requests + non-conclusive `partnerRiskIndicators`, suspension + active delivery resolution queue, endpoint rate limits (`429`), `004-partner-verification-lifecycle.ts` (quarantines dev mock KYC) |
| **Phase 5: Product-First Customer Marketplace** | **Implemented** | Indexed MongoDB `$geoNear` + DB `$facet` pre-pagination discovery (`MED-02` resolved), Nearby (`5–100 km`) vs All Products toggle, ReDoS-safe search & attribute filters (`category`, `brand`, price, stock, offers), neutral `LocationContext` + manual/saved `LocationPicker` (browseable without GPS), honest `deliveryEligibility` & straight-line estimate labels, genuine `ReviewModel` store reviews & same-category verified alternatives, store-grouped Cart without fabricated discounts, Migration `005` |
| **Phase 6: Destination-Wise Pooling, Navigation & Live Tracking** | **Implemented** | Corridor geometry route matching (`HIGH-07` resolved), composite destination & shop grouping, pre-assignment street/phone masking (`toTravellerOrderSummaryDTO`), single/multi-shop/full-group selection, atomic all-or-nothing acceptance (`uniq_active_pool_order`), pre-pickup cancel capacity release, Google Maps coordinate navigation links, consent-based pickup live GPS tracking (`/api/partner/location` & `/api/business/partner-tracking`) with post-pickup revocation & stale alerts, Admin route monitoring (`/api/admin/monitoring`), Migration `006` |
| **Tier 2–3 (Phases 7–9)** | **Not Yet Started** | Order codes (`WB-XXXXX`), Pickup PIN + package custody ledger (Phase 7), FinancialLedger & risk alerts (Phase 8), recurring commutes, live Google Maps / Razorpay / automated KYC / Email-SMS-Push adapters (Phase 9) |

---

## 2. Database Migrations

1. **Migration 001 (`scripts/migrations/001-multi-role-backfill.ts`):** Multi-role `roles[]` & `activeRole` backfill (verified dry-run & idempotent `--apply`).
2. **Migration 002 (`scripts/migrations/002-multi-store-ownership.ts`):** Multi-store `'SHOP'` role backfill + `{ ownerId: 1, createdAt: -1 }` and `{ ownerId: 1, verificationStatus: 1 }` indexes, orphan/conflict reporting.
3. **Migration 003 (`scripts/migrations/003-verification-lifecycle.ts`):** Normalizes legacy `PENDING` shops -> `PENDING_VERIFICATION` without auto-approval, backfills `reviewVersion: 0`, `submissionAttempts: 0`, `contactVerified: false`, `pendingChanges: null`, `verificationHistory: []`.
4. **Migration 004 (`scripts/migrations/004-partner-verification-lifecycle.ts`):** Ensures `PartnerProfile` records exist for `TRAVELLER` accounts without auto-promoting unverified applicants, sets `reviewVersion: 0`, normalizes legacy `KYCVerification.status = 'PENDING'` -> `'PENDING_VERIFICATION'`, and quarantines legacy `MockKYCProvider` records (`requiresManualLegacyReview: true`, `isDevelopmentMockVerification: true`) into `PENDING_VERIFICATION` while preserving historical orders/earnings.
5. **Migration 005 (`scripts/migrations/005-geospatial-discovery-indexes.ts`):** Synchronizes `shops` `2dsphere` + `{ verificationStatus: 1, category: 1 }` and `products` compound discovery indexes (`categoryId`/`brand`/`availability`/`stock`), backfilling valid `[lng, lat]` GeoJSON points and reporting missing shop coordinates safely.
6. **Migration 006 (`scripts/migrations/006-phase6-pooling-and-tracking.ts`):** Backfills missing `maxDetourKm`/`routeIsEstimate` on trips, adds `uniq_active_pool_order` partial unique index on active `RoutePool`s, order matching index, and `PartnerLiveLocation` TTL + `2dsphere` indexes while reporting conflicting legacy pool assignments without deletion.

---

## 3. Mandatory Blockers & Prerequisites Before First Staging / Pilot Deployment

1. **Mandatory Staging Prerequisite — Legacy Plaintext `deliveryOtp` Fallback Removal (`MED-06`):** `lib/dto.ts` and `app/api/orders/[id]/verify-otp/route.ts` retain legacy plaintext `deliveryOtp` read fallback until an approved OTP data migration backfills/expires old orders. Removal is a **mandatory prerequisite before the first staging deployment**.
2. **Legal Counsel Review Required:** `/terms`, `/privacy`, `/shop-agreement`, and `/partner-agreement` contain `DRAFT` placeholder legal copy and must be replaced with counsel-reviewed legal text prior to public pilot launch.
3. **Cloudflare R2 / AWS S3 Credentials in Production (`STORAGE_DRIVER=s3`):** `lib/uploads.ts` implements pure-Node AWS SigV4 `PUT`/`GET` against S3/R2 buckets and fails closed (`501`) in unconfigured production unless `STORAGE_S3_*` credentials are provisioned (never rely on local filesystem uploads in production).
4. **Production Infrastructure:** MongoDB replica set (`rs0`) with `REQUIRE_DB_TRANSACTIONS=true`; Google Maps Platform API keys configured in `.env`.
5. **Remaining Tier 2–3 Open Items:** `HIGH-03` (Pickup PIN & custody — Phase 7), `MED-04` (dev static `JWT_SECRET` fallback outside prod), multi-instance Redis/shared rate-limit store (replacing per-process in-memory `Map`), recurring commute schedules, financial ledger, and post-pilot authorized third-party KYC/SMS OTP integration.
