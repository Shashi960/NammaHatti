# WayBasket — Production & Pilot Readiness Report (Phase 7 Status)

**Report Date:** 2026-12-22  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase6` -> Phase 7)  
**Pilot Gate Status:** **TIER 1 + PHASES 5–7 COMPLETE** — Multi-role isolation, multi-store onboarding, manual verification, `$geoNear` discovery, corridor route pooling, live tracking, public `WB-XXXXX` checkout codes, multi-package QR labels, dual scoped Pickup/Delivery PIN verification, immutable package custody ledger, and legacy plaintext OTP purge (`MED-06` & `HIGH-03` resolved) are verified under MongoDB `rs0`; **staging/live launch remains gated only on counsel legal review, cloud S3/R2 storage, `rs0` + Maps env configuration, distributed rate-limiting, and optional Phase 8 finance ledger**.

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
| **Tier 3 (Phases 8–9)** | **Not Yet Started** | Append-only `FinancialLedger` & unit-economics risk alerts (Phase 8), recurring commutes & live Maps/Razorpay/KYC/SMS adapters (Phase 9) |

---

## 2. Database Migrations (001–007)

1. `001-multi-role-backfill.ts` — Multi-role `roles[]` & `activeRole`.
2. `002-multi-store-ownership.ts` — Multi-store `'SHOP'` role + ownerId indexes.
3. `003-verification-lifecycle.ts` — Shop 7-status verification backfill.
4. `004-partner-verification-lifecycle.ts` — Partner lifecycle & legacy mock KYC quarantine.
5. `005-geospatial-discovery-indexes.ts` — `$geoNear` `2dsphere` & product discovery indexes.
6. `006-phase6-pooling-and-tracking.ts` — Pooling `uniq_active_pool_order`, trip defaults, live GPS TTL index.
7. `007-legacy-otp-and-custody-backfill.ts` — Plaintext `deliveryOtp` scrub (zero raw OTP logging), `checkoutCode` / `shopOrderCode` backfill, `Package` / `CustodyEvent` backfill, Phase 7 unique indexes.

---

## 3. Remaining Prerequisites Before Public Staging / Pilot Launch

1. **Legal Counsel Review Required:** `/terms`, `/privacy`, `/shop-agreement`, and `/partner-agreement` retain `DRAFT` placeholder legal copy requiring counsel replacement prior to public rollout.
2. **Cloud S3 / R2 Object Storage (`STORAGE_DRIVER=s3`):** Provision S3/R2 buckets and configure `STORAGE_S3_*` env credentials before enabling uploads outside local dev.
3. **Production Environment Configuration:** Deploy MongoDB replica set (`rs0`) with `REQUIRE_DB_TRANSACTIONS=true`, configure strong distinct `JWT_SECRET` and `PIN_SECRET` (`>= 32` chars), and provision Google Maps Platform API keys.
4. **Multi-Instance Rate Limiting & Financial Ledger (Phase 8):** Replace process-local `Map` rate-limit store with shared Redis/external backing if scaling horizontally beyond 1 instance, and implement Phase 8 `FinancialLedger` / risk alerts prior to live online payouts.
