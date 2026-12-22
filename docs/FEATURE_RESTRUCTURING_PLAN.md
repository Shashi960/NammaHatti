# WayBasket — Feature Restructuring & Migration Plan

**Created:** 2026-12-21 (Phase 0 Baseline)  
**Target Branch:** `feat/waybasket-tier1`  
**Jan 15 Launch Gate:** Tier 1 (**Phases 0 to 4**) must be implemented, tested, and verified before enabling real shop registration.

---

## 1. Current Repository Architecture Inventory

| Layer | Existing Assets | Notes / Restructuring Needed |
| :--- | :--- | :--- |
| **Pages (`app/`)** | Mixed routes: `/`, `/shops`, `/shops/[id]`, `/search`, `/products/[id]`, `/cart`, `/orders`, `/orders/[id]`, `/customer/dashboard`, `/shop/setup`, `/shop/dashboard`, `/shop/products`, `/shop/settings`, `/traveller`, `/traveller/dashboard`, `/traveller/verification`, `/traveller/trips/new`, `/traveller/trips/[id]/matches`, `/traveller/route-pools/[id]`, `/admin/dashboard`, `/help`, `/notifications`, `/login`, `/register` | Must be organized into 4 strict role shells (`/customer/*`, `/business/*`, `/partner/*`, `/admin/*`) with dedicated layouts, role-specific navigation, SSR/layout session guards, and Next.js permanent/307 redirects preserving all old URLs. |
| **Navigation & Chrome (`components/`)** | `Navbar.tsx`, `MobileBottomNav.tsx`, `Footer.tsx` | Shared navbar/bottom-nav currently mixes Customer search/location/cart with Traveller (`Earn on Commute`) and Admin links. Split into role-isolated navigation (`CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell`) + a multi-role switcher header component. |
| **Reusable Components (Keep)** | `components/maps/` (`GoogleMap`, `OsmLeafletMap`, `LocationPicker`, `LocationPromptBanner`, `PlaceAutocomplete`, `ShopMap`, `RouteMap`, `DeliveryMap`), `components/shop/ShopProfileForm.tsx`, `components/ui/Badge.tsx` | Already cleanly abstracted; extend `Badge` for new `DRAFT` / `UNDER_REVIEW` / `ADDITIONAL_INFORMATION_REQUIRED` / delivery availability labels and refactor `ShopProfileForm` for `/business/stores/*`. |
| **Auth & Contexts (`context/`, `lib/`)** | `AuthContext.tsx`, `CartContext.tsx`, `LocationContext.tsx`, `lib/auth.ts`, `lib/session.ts`, `lib/config.ts`, `lib/security.ts`, `lib/crypto.ts`, `lib/dto.ts`, `lib/money.ts`, `lib/orderStateMachine.ts`, `lib/mongodb.ts` | Support `roles: UserRole[]` and `activeRole: UserRole` on `User` & session (server-verified switching); remove single `shopId` from `User` and JWT; remove `deliveryOtp` from `toAdminOrderDTO`. |
| **Models (`models/`)** | `User`, `Shop`, `Product`, `Category`, `Order`, `CheckoutSession`, `InventoryReservation`, `TravellerTrip`, `RoutePool`, `PartnerLocality`, `KYCVerification`, `Notification`, `Review`, `ProblemReport`, `BusinessRules`, `AdminAction`, `LocationSchema` | Extend per Phase 3–8 schema updates (multi-store `Shop` statuses & pending edits, `ShopVerificationLog`/red flags, `Package` / `CustodyEvent`, `FinancialLedger`, `ProductRequest`). |
| **Services (`services/`)** | `MapService`, `PricingService`, `RouteMatchingService`, `KYCService`, `NotificationService`, `PaymentService` | Interfaces already in place (`IMapService`, etc.). Upgrade `RouteMatchingService` (Phase 6), add `PickupPin` / `CustodyService` (Phase 7), ledger hooks (Phase 8), and real adapters (Phase 9). |

---

## 2. Shared Interfaces That Must Be Split by Role (Phase 2)

1. **`Navbar.tsx` & `MobileBottomNav.tsx` -> 4 Isolated Shells**
   - `/customer/*` (`WayBasket`): Delivery location picker, Product/Shop search, Cart badge, Categories, Shops, My Orders, Profile, Support — zero merchant or commuter tools.
   - `/business/*` (`WayBasket Business`): Store switcher, Dashboard, Orders, Products, Inventory, My Stores, Product Requests (Tier 3 placeholder/link), Sales, Settlements, Notifications, Settings — zero shopping cart or location delivery picker.
   - `/partner/*` (`WayBasket Partner`): Home, Available Routes, My Trips, Active Deliveries, History, Earnings, Verification, Profile, Support — mobile-first bottom nav without shopping cart.
   - `/admin/*` (`WayBasket Admin`): Desktop-first sidebar (`Dashboard`, `Shop Verification`, `Commuter Verification`, `Locality Approvals`, `Stores`, `Orders`, `Route Pools`, `Disputes`, `Risk Alerts`, `Audit Logs`, `Settings`).
2. **Legacy URL Redirect Map (must keep working):**
   - `/shop/dashboard` -> `/business/dashboard`
   - `/shop/setup` -> `/business/stores/new` (or `/business/stores` if existing)
   - `/shop/settings` -> `/business/settings`
   - `/shop/products` -> `/business/products`
   - `/traveller`, `/traveller/dashboard` -> `/partner/home` / `/partner/dashboard`
   - `/traveller/verification` -> `/partner/verification`
   - `/traveller/trips/new` -> `/partner/trips/new`
   - `/traveller/trips/[id]/matches` -> `/partner/trips/[id]/matches`
   - `/traveller/route-pools/[id]` -> `/partner/route-pools/[id]`
   - `/shops`, `/search`, `/cart`, `/orders`, `/orders/[id]` -> keep accessible under `/customer/*` cleanly (or alias/redirect without breaking links or bookmarks).

---

## 3. Tiered Phase Implementation Roadmap

### Tier 1 — Required for Jan 15 Shop Registration Launch

- **Phase 1: Core Security & Data Integrity — COMPLETED**
  - Fixed `HIGH-01`, `HIGH-02`, `HIGH-08`, `MED-01`, `CRIT-01`/`MED-05`, real `null` initial shop rating, ACID replica-set (`rs0`) verification (`40 PASSED, 0 FAILED`).

- **Phase 2: Role-Based Shells, Guards & Multi-Role Switching — COMPLETED**
  - Implemented `roles[]`, `activeRole`, server-validated `/api/auth/switch-role`, Migration `001`, 4 isolated workspace shells (`/customer/*`, `/business/*`, `/partner/*`, `/admin/*`), SSR `requirePageRole` guards, legacy URL redirects with open-redirect protection.

- **Phase 3: Multi-Store Ownership & Shop Onboarding — COMPLETED**
  - Replaced operational `User.shopId` / `JWT.shopId` reliance with authoritative `Shop.ownerId` and `authorizeBusinessStoreAccess()` spoofing guards across body, query, and headers.
  - Added **My Stores**, **Add New Store**, **Store Switcher**, **Store Details**, **Edit Store** (with verified-store sensitive field locks & support guidance), **Products** (weight/dimensions, historical-order safe archive), **Inventory** (reserved stock aggregation), store-scoped **Orders** (locality-only DTOs), magic-byte-verified **Image Uploads** (`/api/uploads`), Customer **Role Applications** (`/api/auth/apply-role`), and idempotent Migration `002`.

- **Phase 4: Admin Verification Workflow, Red Flags & Basic Monitoring — COMPLETE (STAGES A & B)**
  - **Stage A (Shop Verification):** Shop 7-state verification lifecycle (`DRAFT`..`SUSPENDED`), checklist + `ConsentRecord` submission (`/terms`, `/privacy`, `/shop-agreement`), `pendingChanges` staged re-review, manual contact verification, non-conclusive risk signals, optimistic `reviewVersion` CAS (`409`), append-only `AdminAction`, shop suspension active-order flagging, private evidence ACL + S3/R2 SigV4 adapter, customer **Report This Shop**, and Migration `003`.
  - **Stage B (Delivery Partner Onboarding & Pilot Verification):** Stage B `PartnerProfile` 7-state lifecycle, pilot overrides (manual `IN_PERSON`/`VIDEO_CHECK` identity, `PHONE_CALL`/`IN_PERSON_VISIT` contact, age `18+` declaration & confirmation without DOB, zero emergency contacts, hard block on Aadhaar/PAN/DL#/RC# & ID document scans), central `authorizeOperationalDeliveryPartner()` protecting all 11 operational endpoints, pending isolation `<PartnerPendingGate />`, Admin Partner Verification Workspace, staged locality changes, active suspension parcel resolution (`/resolve-active`), `/partner-agreement` consent, rate limits (`429`), and Migration `004`.
  - **Exit Gate:** Phase 4 Stages A & B are verified under `rs0`; await explicit user approval before Phase 5 (Tier 2).

### Tier 2 — Immediately Post-Launch

- **Phase 5: Product-First Customer Marketplace — COMPLETED**
  - Replaced in-memory Haversine slicing with indexed MongoDB `2dsphere` `$geoNear` + DB `$facet` pagination before slicing/counting (`MED-02` resolved).
  - Upgraded customer home (`/` & `/customer/home`), product search (`/search` & `/customer/search`) with Nearby (`5–100 km`) vs All Products toggle, product detail (`/products/[id]`) with reviews, honest delivery eligibility, and same-category verified alternatives, neutral/manual `LocationPicker`, and store-grouped multi-shop cart (`/cart`) free of fabricated discounts/ratings.
  - Added optional `Product.brand` support, compound discovery indexes via idempotent Migration `005`, `npm run test:phase5` (`6 PASSED, 0 FAILED`), and Playwright desktop/mobile E2E checks (`30 PASSED, 0 FAILED`).
- **Phase 6: Destination-Wise Delivery Pooling, Navigation & Live Tracking — COMPLETED**
  - Resolved `HIGH-07`: upgraded `RouteMatchingService` (`lib/routeCorridor.ts`, `services/MapService.ts`) with corridor geometry compatibility, lateral detour (`maxDetourKm`), direction alignment, pickup-before-delivery feasibility, shop operating hours, delivery deadlines, strict positive `weightKg` enforcement, and preserved 5–7 km residential locality rule.
  - Added composite destination locality grouping, shop pickup groups, flexible single/multi-shop/full-group selection, atomic all-or-nothing transactional acceptance (`/api/partner/assignments/accept`) backed by `uniq_active_pool_order`, cancellation capacity release, pre- vs post-assignment DTO masking (`toTravellerOrderSummaryDTO`), coordinate Google Maps deep links (`lib/navigation.ts`), consent-based live partner GPS telemetry for assigned unpicked shops (`/api/partner/location` + `/api/business/partner-tracking`), Admin monitoring (`/api/admin/monitoring`), and Migration `006`.
- **Phase 7: Order Identification, Dual PINs & Package Custody — COMPLETED**
  - Resolved `HIGH-03` & `MED-06`: public checkout codes (`WB-XXXXX`), shop order sub-codes (`WB-XXXXX-01`), multi-package `Package` records (`PK-...`), offline opaque QR SVG labels + authenticated `/api/packages/lookup`, domain-separated `PIN_SECRET` (with `PIN_SECRET_PREVIOUS` rotation), scoped 6-digit Pickup PIN verified by Shop Owner (blocking direct pickup status bypasses), hardened multi-package Delivery PIN completion, immutable append-only `CustodyEvent` ledger, controlled Admin custody overrides (`/api/admin/packages/[packageId]/resolve`), and idempotent Migration `007` removing runtime plaintext `deliveryOtp` fallback.

### Tier 3 — Post-Pilot Scale & Compliance

- **Phase 8: Financial Ledger, Configurable Pricing/Promotions/Urgent/Tips, COD, Settlements & Operational Risk — COMPLETED**
  - Implemented balanced append-only `FinancialLedger` (`FinancialLedgerService`) in integer paise, versioned `BusinessRules` (`ruleVersion`, Urgent `[urgentMinFee, urgentMaxFee]`, distance/weight fees, optional `FIRST_ORDER_FREE_DELIVERY` single-use race lock & `FREE_DELIVERY_ABOVE_THRESHOLD` strict `>`, budget/window caps, tip allocation + post-delivery `/api/orders/[id]/tip`), server quote (`POST /api/pricing/quote`), Urgent non-pooled isolation + verified-partner coverage validation, separate COD collection (`POST /api/partner/cod`) & admin remittance (`POST /api/admin/cod`), manual settlement workflow (`PENDING_SETTLEMENT -> UNDER_REVIEW -> APPROVED -> PAID / FAILED / REVERSED`) with `rs0` snapshot-isolation concurrency lock and manual external voucher requirement, store-scoped `/business/finances`, partner `/partner/earnings`, admin `/admin/finances` + CSV export (`/api/admin/finances/export`), deduplicated informational `RiskMonitoringService` alerts (`/admin/risk-alerts`), and idempotent Migration `008` (`npm run test:phase8`).
- **Phase 9:** Extras & Real Integrations (product availability requests & quotations, recurring commutes, live adapters for Google Maps / Razorpay / KYC / S3 or R2 / Email-SMS-Push behind strict `DEMO`/`SANDBOX`/`LIVE` separation, PWA service worker without sensitive API caching, English + Kannada localization scaffolding, structured logging).

---

## 4. Required Database Migrations (Documented & Idempotent Plan)

All migrations will live under `scripts/migrations/` as idempotent CLI scripts (`--dry-run` default + `--apply` flag) backed up before running:

1. **Migration 001 — Multi-Role & Multi-Store User Decoupling (Phases 2–3)**
   - Add `roles: UserRole[]` (backfilled from `[user.role]`) and `activeRole: UserRole` (backfilled from `user.role`) on `users` collection. Keep `role` temporarily as read fallback during transition, then deprecate.
   - Remove `shopId` dependency from `users` documents and ensure `shops.ownerId` is indexed (`{ ownerId: 1, verificationStatus: 1 }`).
2. **Migration 002 — Verification Lifecycle Status Backfill (Phase 4)**
   - Backfill existing `shops.verificationStatus === 'PENDING'` -> `'PENDING_VERIFICATION'` (or normalize enum cleanly) while preserving `'VERIFIED'`, `'REJECTED'`, `'SUSPENDED'`.
   - Initialize `shops.reviewVersion: 0` (optimistic locking between concurrent admins) and `shops.pendingChanges: null`.
   - Backfill `kycverifications.status` (`PENDING` -> `PENDING_VERIFICATION` if standardized) and ensure `partnerlocalities` preserves `approvedLocality` + `pendingChange`.
3. **Migration 005 (`scripts/migrations/005-geospatial-discovery-indexes.ts`) — Geospatial & Search Compound Indexes (Phase 5 — COMPLETED)**
   - Synced `2dsphere` index on `shops.location.geoJSON`, `{ verificationStatus: 1, category: 1 }` on `shops`, and compound discovery indexes `{ shopId: 1, availability: 1, createdAt: -1 }`, `{ isArchived: 1, availability: 1, categoryId: 1, stock: 1 }`, `{ isArchived: 1, availability: 1, brand: 1 }` on `products`, plus reporting missing shop coordinates safely without fabricating coordinates.
4. **Migration 006 (`scripts/migrations/006-phase6-pooling-and-tracking.ts`) — Destination Pooling, Route Corridor Fields & Active Uniqueness (Phase 6 — COMPLETED)**
   - Backfills missing `maxDetourKm`, `routeIsEstimate`, and `vehicleType` on `travellertrips`; adds `{ orderStatus: 1, travellerId: 1, deliveryDeadlineAt: 1 }` on `orders`, TTL + `2dsphere` indexes on `partnerlivelocations`, and partial unique index `uniq_active_pool_order` ensuring an order cannot belong to more than one active (`ACCEPTED`/`IN_PROGRESS`) `RoutePool`; detects and reports historical conflicts safely without modifying/deleting records.
5. **Migration 007 — Order/Package Identifiers & Dual-PIN Custody (Phase 7)**
   - Add `checkoutCode` (`WB-XXXXX`), `shopOrderCode` (`WB-XXXXX-01`), and `packages[]` (`packageId`) unique indexes on `orders` & `packages` (using `sparse: true` until backfilled, then strict unique).
   - Add `pickupPinHash`, `pickupPinEncryptedForTraveller`, `pickupPinAttempts`, `pickupPinExpiresAt` fields; strip legacy plaintext `deliveryOtp` field from stored documents once migrated to `deliveryOtpHash` + `deliveryOtpEncrypted`.
   - Add unique partial/lookup constraints ensuring an order cannot belong to more than one active (`OPEN`, `ACCEPTED`, `IN_PROGRESS`) `RoutePool`.
5. **Migration 005 — Append-Only Financial Ledger & Custody Events (Phases 7–8)**
   - Create `custodyevents` (indexed `{ packageId: 1, createdAt: 1 }`) and `ledgerentries` (unique compound index `{ idempotencyKey: 1, entryType: 1 }` in integer paise).
6. **Infrastructure Requirement — MongoDB Replica Set (`rs0`)**
   - Multi-document ACID transactions (`checkout`, `order cancellation`, `acceptRoutePool`, `verify-otp`, and `settlement` ledger writes) require MongoDB running as a replica set (`--replSet rs0` + `rs.initiate()`) with `REQUIRE_DB_TRANSACTIONS=true` before production/staging launch.
