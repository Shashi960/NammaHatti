# WayBasket — Production & Pilot Readiness Report (Phase 8 Status)

**Report Date:** 2026-12-22  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase7` -> Phase 8)  
**Pilot Gate Status:** **TIER 1 + PHASES 5–8 COMPLETE** — Multi-role isolation, multi-store onboarding, manual verification, `$geoNear` discovery, corridor route pooling, live tracking, public `WB-XXXXX` checkout codes, multi-package QR labels, dual scoped Pickup/Delivery PIN verification, immutable package custody ledger, legacy plaintext OTP purge (`MED-06` & `HIGH-03` resolved), append-only balanced `FinancialLedger` (`INR` paise), configurable versioned pricing/promotions/Urgent delivery/tips, separate COD reconciliation, manual settlements with concurrent snapshot locking, and informational risk alerts are verified under MongoDB `rs0`; **staging/live launch remains gated on counsel legal review, cloud S3/R2 storage, `rs0` + Maps env configuration, approved tax/GST policy before collecting taxes, live PSP/payout integration (Phase 9) where desired, and distributed rate-limiting**.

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
| **Phase 9: Real Integrations & Extras** | **Not Yet Started** | Recurring commutes, product availability requests, live Razorpay/KYC/SMS adapters under strict `DEMO`/`SANDBOX`/`LIVE` gating |

---

## 2. Database Migrations (001–008)

1. `001-multi-role-backfill.ts` — Multi-role `roles[]` & `activeRole`.
2. `002-multi-store-ownership.ts` — Multi-store `'SHOP'` role + ownerId indexes.
3. `003-verification-lifecycle.ts` — Shop 7-status verification backfill.
4. `004-partner-verification-lifecycle.ts` — Partner lifecycle & legacy mock KYC quarantine.
5. `005-geospatial-discovery-indexes.ts` — `$geoNear` `2dsphere` & product discovery indexes.
6. `006-phase6-pooling-and-tracking.ts` — Pooling `uniq_active_pool_order`, trip defaults, live GPS TTL index.
7. `007-legacy-otp-and-custody-backfill.ts` — Plaintext `deliveryOtp` scrub (zero raw OTP logging), `checkoutCode` / `shopOrderCode` backfill, `Package` / `CustodyEvent` backfill, Phase 7 unique indexes.
8. `008-phase8-finance-and-promotions.ts` — `BusinessRules` defaults backfill, pre-Phase-8 `requiresFinancialReconciliation` markers (no fabricated earnings), Phase 8 ledger/promo/COD/settlement/risk unique indexes.

---

## 3. Remaining Prerequisites Before Public Staging / Pilot Launch

1. **Legal Counsel & Tax Policy Review Required:** `/terms`, `/privacy`, `/shop-agreement`, and `/partner-agreement` retain `DRAFT` legal copy, and no taxes/GST are collected without an approved tax policy.
2. **Cloud S3 / R2 Object Storage (`STORAGE_DRIVER=s3`):** Provision S3/R2 buckets and configure `STORAGE_S3_*` env credentials before enabling uploads outside local dev.
3. **Production Environment Configuration:** Deploy MongoDB replica set (`rs0`) with `REQUIRE_DB_TRANSACTIONS=true`, configure strong distinct `JWT_SECRET` and `PIN_SECRET` (`>= 32` chars), and provision Google Maps Platform API keys.
4. **Multi-Instance Rate Limiting & Phase 9 Live Gateways:** Replace process-local `Map` rate-limit store with shared Redis backing before multi-instance scaling; pilot settlements remain manual offline payment records until Phase 9 PSP integration is explicitly approved.
