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

- **Phase 1: Remaining Security & Data Integrity Closing**
  - Close verified gaps from `docs/SECURITY_AUDIT.md`:
    - Enforce `VERIFIED` parent shop check on `GET /api/products?shopId=...` and `GET /api/products/[id]` for non-owner/non-admin callers (`[HIGH-01]`).
    - Remove `deliveryOtp` from `toAdminOrderDTO()` (`[HIGH-02]`).
    - Remove `?all=true` from public `GET /api/shops` and add dedicated `GET /api/admin/shops` (`[MED-01]`).
    - Add strict allowlist DTOs for `Product`, `Review`, `ProblemReport`, `Notification`, `TravellerTrip`, and `RoutePool` (`[HIGH-08]`).
    - Require explicit `.env` or non-static secret handling and evaluate `mongoose@9.x` + `semver` upgrade (`[CRIT-01]`, `[MED-04]`, `[MED-05]`).
    - Document & provide `rs0` replica-set configuration (using existing `docker-compose.yml` or local Windows `mongod --replSet rs0`) so `REQUIRE_DB_TRANSACTIONS=true` works for real ACID transactions.
    - Add failing-first HTTP security tests for every remaining gap in `scripts/test-api-security.ts`.

- **Phase 2: Role-Based Shells, Guards & Multi-Role Switching**
  - Implement multi-role user support (`roles: UserRole[]`, `activeRole: UserRole`, plus server-validated `/api/auth/switch-role`).
  - Build Next.js App Router route groups & layouts for `/customer/*`, `/business/*`, `/partner/*`, `/admin/*`, each with server-side `getAuthenticatedSession()` layout guards and API checks on `activeRole`.
  - Add post-login redirect logic based on `activeRole`, role switcher in header, and backwards-compatible redirects for legacy URLs (`/shop/*`, `/traveller/*`).
  - Verify automated authorization tests confirming `CUSTOMER` cannot reach `/api/business/*`, `/api/partner/*`, `/api/traveller/*`, or `/api/admin/*`.

- **Phase 3: Multi-Store Ownership & Shop Onboarding**
  - Remove single `shopId` reliance from `UserModel`, `UserSession` JWT, and business APIs; enforce `Shop.ownerId === session.userId` across `/business/*` and store-scoped endpoints (`storeId` parameter/header).
  - Add **My Stores**, **Add New Store**, **Store Switcher**, **Edit Store Details & Location**, **Product Add/Edit/Archive** with image upload abstraction, inventory state management, and shop order queue (`NEW ORDER` -> `COMPLETED`).
  - Ensure newly registered stores start in `DRAFT` or `PENDING_VERIFICATION` and are excluded from public discovery and checkout until independently verified by Admin.
  - Strip customer phone numbers and exact addresses from all shop-facing DTOs (showing destination locality only).

- **Phase 4: Admin Verification Workflow, Red Flags & Basic Monitoring**
  - Implement full lifecycle statuses (`DRAFT`, `PENDING_VERIFICATION`, `UNDER_REVIEW`, `ADDITIONAL_INFORMATION_REQUIRED`, `VERIFIED`, `REJECTED`, `SUSPENDED`) for Shops and Travellers (without `DRAFT`).
  - Hold edits to approved shops' name, category, address, or coordinates in a `pendingChanges` subdocument for admin re-review while keeping live verified details active.
  - Add Admin review workspace displaying shop registration details, shopfront photos, map location, computed non-conclusive **red-flag indicators** (duplicate phone/email/name/coords, address-map mismatch distance, young account, repeated attempts, suspicious pricing, high cancellation/complaint rates), decision reason requirement, optimistic concurrency (`version` / `updatedAt` check), append-only `AdminAction` audit logs, applicant notifications, shop/commuter suspension handling, and the customer **"Report this shop"** flow.
  - **Exit Gate:** Once Tiers 1–4 pass all tests and user approval is given, staging deployment and controlled real shop registration can begin.

### Tier 2 — Immediately Post-Launch

- **Phase 5:** Customer Marketplace (`$geoNear` queries with pre-pagination filters, nearby + farther-away product discovery toggle, delivery availability labels rechecked at checkout, Standard vs Express rules).
- **Phase 6:** Partner Delivery Opportunities (destination & shop-wise grouping, selective individual/multi-stop order picking, corridor geometry route matching, shop hours & deadline feasibility, capacity atomic checks, duplicate-pool prevention).
- **Phase 7:** Order Codes, Dual PINs & Custody (`WB-XXXXX` checkout codes, per-shop order IDs, unique `packageId` + QR labels, keyed-hash 6-digit **Pickup PIN** shop-to-commuter verification, hardened Delivery PIN reissue/expiry, append-only `CustodyEvent` log, per-package customer tracking DTOs, role-scoped de-duplicated notifications).

### Tier 3 — Post-Pilot Scale & Compliance

- **Phase 8:** Operations, Finance & Risk Ledger (append-only `FinancialLedger` with idempotency keys, COD reconciliation, admin unit-economics calculator, route-pool anomaly/risk alerts, dispute resolution workflow, least-privilege admin permissions).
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
3. **Migration 003 — Geospatial & Search Compound Indexes (Phase 5)**
   - Ensure `2dsphere` index on `shops.location.geoJSON` and compound indexes `{ verificationStatus: 1, category: 1 }` on `shops` and `{ shopId: 1, availability: 1, createdAt: -1 }` on `products` so `$geoNear` + filters run before pagination counts.
4. **Migration 004 — Order/Package Identifiers & Active-Pool Uniqueness (Phases 6–7)**
   - Add `checkoutCode` (`WB-XXXXX`), `shopOrderCode` (`WB-XXXXX-01`), and `packages[]` (`packageId`) unique indexes on `orders` & `packages` (using `sparse: true` until backfilled, then strict unique).
   - Add `pickupPinHash`, `pickupPinEncryptedForTraveller`, `pickupPinAttempts`, `pickupPinExpiresAt` fields; strip legacy plaintext `deliveryOtp` field from stored documents once migrated to `deliveryOtpHash` + `deliveryOtpEncrypted`.
   - Add unique partial/lookup constraints ensuring an order cannot belong to more than one active (`OPEN`, `ACCEPTED`, `IN_PROGRESS`) `RoutePool`.
5. **Migration 005 — Append-Only Financial Ledger & Custody Events (Phases 7–8)**
   - Create `custodyevents` (indexed `{ packageId: 1, createdAt: 1 }`) and `ledgerentries` (unique compound index `{ idempotencyKey: 1, entryType: 1 }` in integer paise).
6. **Infrastructure Requirement — MongoDB Replica Set (`rs0`)**
   - Multi-document ACID transactions (`checkout`, `order cancellation`, `acceptRoutePool`, `verify-otp`, and `settlement` ledger writes) require MongoDB running as a replica set (`--replSet rs0` + `rs.initiate()`) with `REQUIRE_DB_TRANSACTIONS=true` before production/staging launch.
