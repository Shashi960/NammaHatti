# WayBasket — Phase 0 Security & Architecture Audit

**Audit Date:** 2026-12-21  
**Active Branch & Checkpoint:** `feat/waybasket-tier1` · checkpoint tag `checkpoint-phase0-baseline` (`df0b9cb`, branched from `main` at `f5ba23e` / `checkpoint-pre-waybasket-hardening`)  
**Next.js Version Reviewed:** `next@^16.5.0` (with React `18.3.1`, TypeScript `^5.7.2`, Tailwind CSS `^3.4.17`)

---

## 1. Baseline Verification Snapshot (Phase 0)

| Check | Command | Outcome | Notes |
| :--- | :--- | :--- | :--- |
| TypeScript | `npx tsc --noEmit` | **PASS** (0 errors) | Next 16 emits deprecation warning for React 18 (removed in Next 17). |
| ESLint | `npm run lint` | **PASS** (0 errors, 158 warnings) | Non-blocking unused-import/variable warnings across pages & scripts. |
| Unit Tests | `npm test` (`tsx scripts/test-runner.ts`) | **PASS** (37 passed, 0 failed) | Auth guards, MapService fallback, integer paise pricing, state machine, KYC/locality, matching, OTP. |
| HTTP Security Suite | `npm run test:api` (`tsx scripts/test-api-security.ts`) | **PASS** (32 passed, 0 failed) | Registration RBAC, CSRF, suspension, shop edit ownership, price tampering, concurrency, OTP replay. |
| Production Build | `npm run build` | **PASS** (39 routes built) | `Compiled successfully`, 39 App Router routes built. |
| Dependency Advisories | `npm audit --json` | **3 Vulnerabilities** | **2 CRITICAL** (`mongoose@8.24.12` + transitive `mongodb`), **1 MODERATE** (`semver` `6.0.0-6.3.1`). `next@16.5.0` and `zod@4.6.7` show 0 advisories. |
| Database Runtime | `GET /api/health` / `lib/mongodb.ts` | Standalone (`transactionsSupported: false`) | MongoDB running standalone locally; multi-doc ACID transactions skipped unless replica set `rs0` is configured (`REQUIRE_DB_TRANSACTIONS=true`). |

---

## 2. Phase 0 Specific Checklist Verification Matrix

Each item required by Phase 0 was verified directly against the current source files on disk:

| # | Phase 0 Audit Item | Current Verification Result | Evidence in Code |
| :---: | :--- | :--- | :--- |
| 1 | Public registration allows `ADMIN` role | **ALREADY MITIGATED (FIXED)** prior to this audit | `schemas/auth.ts` defines `PUBLIC_REGISTER_ROLES = ['CUSTOMER', 'SHOP', 'TRAVELLER']`; `app/api/auth/register/route.ts` lines 27–36 reject non-public roles with `403`. |
| 2 | Checkout trusts client prices, weights, and shop status | **ALREADY MITIGATED (FIXED)** prior to this audit | `app/api/checkout/route.ts` lines 170–233 reload prices, discounts, weights, and verify `shop.verificationStatus === 'VERIFIED'`, rejecting tampered inputs (`400`). |
| 3 | Stock decremented via read-modify-save; cancel does not restore stock | **PARTIALLY MITIGATED / DB RUNTIME GAP** | `app/api/checkout/route.ts` lines 246–254 use atomic `$inc` with `stock >= qty`; `app/api/orders/[id]/status/route.ts` lines 92–114 restore stock once via `stockRestored: { $ne: true }`. **Remaining gap:** local MongoDB is standalone (`transactionsSupported: false`), so multi-shop rollback uses compensating logic rather than ACID transactions. |
| 4 | Route pools can reference the same order twice; pool acceptance not atomic | **PARTIALLY CONFIRMED (GAPS REMAIN)** | `acceptRoutePool()` (`services/RouteMatchingService.ts` lines 292–350) uses atomic `findOneAndUpdate`. **Confirmed gaps:** (a) `createRoutePoolForTrip()` (lines 183–264) deduplicates `orderIds` per request but does not block creating overlapping `OPEN` pools containing orders already in another `OPEN` pool; (b) `findCompatibleOrdersForTrip()` (lines 76–139) uses dual origin/destination endpoint radius matching instead of route corridor geometry and includes non-ready (`SHOP_CONFIRMED`, `PREPARING`) orders without shop-hour/deadline checks. |
| 5 | Travellers can change locality without admin approval | **ALREADY MITIGATED (FIXED)** prior to this audit | `app/api/traveller/locality/route.ts` lines 27–66 submit changes via `kycService.requestLocalityChange()` into `PENDING_VERIFICATION` while preserving active approved locality until `ADMIN` approval. |
| 6 | Hard-coded fallback `JWT_SECRET` exists; session status read from JWT instead of DB | **PARTIALLY MITIGATED / RESIDUAL DEV FALLBACK** | `lib/config.ts` lines 22–28 throw fatal error in production runtime if `JWT_SECRET` is missing/weak/placeholder; `lib/auth.ts` lines 48–98 load `role`, `status`, `tokenVersion`, `shopId`, `isKycVerified` from MongoDB per request. **Remaining gap:** Outside production runtime (`lib/config.ts` lines 31–38), a static dev fallback string still exists if `.env.local` omits `JWT_SECRET`; `tokenVersion` still allows up to 7-day JWT lifetime without refresh rotation. |
| 7 | Session cookie `secure` flag breaks plain-HTTP LAN testing | **ALREADY MITIGATED WITH EXPLICIT OPT-IN** | `lib/config.ts` lines 48–59 set `secure: true` in production by default and allow opt-out only when `ALLOW_HTTP_LOCAL=true` for local LAN testing. |
| 8 | New shop owners keep a stale `shopId` in their JWT | **PARTIALLY CONFIRMED (ARCHITECTURAL GAP REMAINS)** | `app/api/shops/route.ts` lines 160–175 re-issue the JWT cookie on shop creation and `lib/auth.ts` resolves `shopId` from DB. **Confirmed B3 gap:** Storing a single `shopId` on `UserModel` (`models/User.ts`) and `UserSession` (`types/auth.ts`) blocks multiple stores per owner (`POST /api/shops` line 122 returns `409` on 2nd shop). |
| 9 | `GET /api/shops?all=true` is public & exposes unverified shops + owner PII | **PARTIALLY CONFIRMED (SHOP FIXED, PRODUCT ENDPOINTS STILL EXPOSE UNVERIFIED SHOPS!)** | `app/api/shops/route.ts` lines 28–33 block `?all=true` with `403` for non-admins and strip PII via `toPublicShopDTO()`. **Confirmed HIGH gaps:** (a) `?all=true` still lives on public `/api/shops` instead of an admin route; (b) `GET /api/products?shopId=<id>` (`app/api/products/route.ts` lines 28–30) skips the `VERIFIED` shop check when `shopId` is passed; (c) `GET /api/products/[id]` (`app/api/products/[id]/route.ts` lines 17–37) exposes products of `PENDING`/`REJECTED`/`SUSPENDED` shops to public callers. |
| 10 | OTP verification endpoint ignores order state & returns OTP | **PARTIALLY CONFIRMED (DELIVERY OTP HARDENED, ADMIN LEAK + PICKUP PIN MISSING)** | `app/api/orders/[id]/verify-otp/route.ts` enforces `DELIVERABLE_STATUSES` (`PICKED_UP`, `OUT_FOR_DELIVERY`), max 5 attempts, expiry, HMAC hash check, atomic lock, and uses `toTravellerOrderDTO()`. **Confirmed gaps:** (a) **`toAdminOrderDTO()` (`lib/dto.ts` line 91) exposes decrypted `deliveryOtp` to Admins**, violating Part A/B6 privacy ("Admins never see ... pickup PINs, delivery PINs"); (b) legacy plaintext `deliveryOtp` fallback remains in `lib/dto.ts` line 63 & `verify-otp` line 111; (c) **no Pickup PIN** (shop-to-commuter 6-digit keyed hash PIN) exists yet. |
| 11 | Any user can mark any notification read; reviews not tied to delivered orders | **ALREADY MITIGATED / RESIDUAL DTO GAP** | `app/api/notifications/[id]/read/route.ts` scopes read updates by `auth.session.userId`; `app/api/reviews/route.ts` requires `DELIVERED`/`COMPLETED` order + matching author/target. **Remaining gap:** `GET /api/reviews` and `POST /api/reports` return raw DB objects (`review.toObject()`, `report.toObject()`) rather than strict DTO allowlists. |

---

## 3. Verified Vulnerability & Issue Catalog (Current Codebase)

### CRITICAL

- **[CRIT-01] Critical Advisories in `mongoose` (`8.24.12`) & Transitive `mongodb` Driver** — **VERIFIED**
  - **Where:** `package.json` line 23 (`"mongoose": "^8.24.12"`), `npm audit --json`.
  - **Details:** `npm audit` reports 2 Critical advisories (`mongoose` `0.0.3 - 0.0.6 || 5.7.6 - 9.11.4` and `mongodb` `3.3.3 - 7.9.0-dev`), remediable via `mongoose@9.13.6` (major semver upgrade requiring compatibility testing).

### HIGH

- **[HIGH-01] Public Product Endpoints Expose Unverified, Rejected & Suspended Shops** — **VERIFIED**
  - **Where:** `app/api/products/route.ts` lines 28–36; `app/api/products/[id]/route.ts` lines 17–37.
  - **Details:** When `shopId` is supplied on `GET /api/products?shopId=...`, or when a product ID is requested on `GET /api/products/[id]`, neither handler verifies `shop.verificationStatus === 'VERIFIED'` for unauthenticated/customer requests. Unapproved or suspended stores' items remain publicly readable.
- **[HIGH-02] `toAdminOrderDTO()` Exposes Customer Delivery PIN to Admins** — **VERIFIED**
  - **Where:** `lib/dto.ts` lines 87–93 (`deliveryOtp: resolveOrderOtpForAuthorizedRole(order)`).
  - **Details:** Violates AGENTS.md & B6 ("Admins never see ... pickup PINs, delivery PINs" and "Delivery PIN: Own order only (Customer)").
- **[HIGH-03] Missing Pickup PIN & Chain-of-Custody Verification at Shop Handover** — **VERIFIED**
  - **Where:** `app/api/traveller/route-pools/[id]/pickup-stop/route.ts`, `models/Order.ts`.
  - **Details:** Anyone assigned can mark pickup stops complete without a shopkeeper-verified 6-digit keyed-hash Pickup PIN or `packageId` custody log. Orders also lack `checkoutCode` (`WB-XXXXX`), `shopOrderCode`, and unique `packageId` constraints.
- **[HIGH-04] Multi-Store Ownership Blocked by `User.shopId` & JWT Caching** — **RESOLVED IN PHASE 3**
  - **Where:** `lib/storeAuth.ts`, `lib/auth.ts`, `app/api/auth/{login,switch-role,apply-role}/route.ts`, `app/api/business/*`, `app/api/shops/*`, `app/api/products*`, `app/api/orders*`, `app/api/uploads*`.
  - **Resolution:** Replaced operational reliance on `User.shopId` and `JWT.shopId` with `Shop.ownerId` checks via `authorizeBusinessStoreAccess()`, validating `storeId` across body, query, and headers, indexing `{ ownerId: 1, createdAt: -1 }`, ignoring legacy `JWT.shopId`, and providing idempotent Migration `002`.
- **[HIGH-05] Incomplete Verification Lifecycle & Approved Shop Edits** — **PARTIALLY MITIGATED IN PHASE 3 (REMAINING IN PHASE 4)**
  - **Where:** `models/Shop.ts`, `lib/shopMutation.ts`, `components/shop/ShopProfileForm.tsx`.
  - **Details:** Phase 3 added server-side sensitive-field locks (`businessName`, `contactName`, `category`, `address`, `location`, `businessRegistrationNumber`, `ownerId`) on `VERIFIED` stores (`403`) until Phase 4 introduces `DRAFT` / `UNDER_REVIEW` / `ADDITIONAL_INFORMATION_REQUIRED` statuses, `pendingChanges` re-review staging, red-flag scoring, and optimistic concurrency.
- **[HIGH-06] Mixed-Role UI Shells & Client-Side-Only Page Guards** — **RESOLVED IN PHASE 2**
  - **Where:** `components/shells/{CustomerShell,BusinessShell,PartnerShell,AdminShell,RoleSwitcher,RoleAccessDenied,PublicStorefrontChrome}.tsx`, `lib/serverPageAuth.ts`, `lib/redirects.ts`, `app/{customer,business,partner,admin}/layout.tsx`, `app/api/auth/switch-role/route.ts`.
  - **Resolution:** Separated all four workspaces onto independent layouts with server-side `requirePageRole()` guards, database-authoritative `roles[]` and `activeRole` session checks, isolated `ADMIN` authentication, server-validated role switching, open-redirect sanitization (`sanitizeRelativeRedirect`), and guarded legacy URL redirects.
- **[HIGH-07] Route-Pool Creation Allows Duplicate Order References Across Open Pools & Lacks Corridor Matching** — **RESOLVED IN PHASE 6** (`lib/routeCorridor.ts`, `services/RouteMatchingService.ts`, `models/RoutePool.ts`, `scripts/migrations/006-phase6-pooling-and-tracking.ts`, `lib/dto.ts`). Upgraded to corridor geometry, direction, pickup-before-delivery progression, operating hours, deadlines, and strict weight validation; enforced pre-assignment customer street/phone masking (`toTravellerOrderSummaryDTO`), atomic all-or-nothing transactional assignment claiming (`/api/partner/assignments/accept`), `uniq_active_pool_order` unique partial index across `ACCEPTED`/`IN_PROGRESS` pools, competing `OPEN` pool cancellation, cancellation capacity release, and shop-scoped TTL live location telemetry.
- **[HIGH-08] Raw Database Documents Returned Instead of Explicit DTO Allowlists** — **VERIFIED**
  - **Where:** `app/api/products/route.ts`, `app/api/products/[id]/route.ts`, `app/api/reviews/route.ts`, `app/api/reports/route.ts`, `app/api/notifications/route.ts`, `app/api/traveller/trips/route.ts`, `app/api/traveller/route-pools/route.ts`, `app/api/admin/travellers/route.ts`, `app/api/admin/business-rules/route.ts`.
  - **Details:** Multiple routes serialize raw `.lean()` or `.toObject()` Mongoose documents directly instead of mapping through allowlisted DTO functions.

### MEDIUM

- **[MED-01] `GET /api/shops?all=true` Remains on Public Route Pattern** — **VERIFIED** (`app/api/shops/route.ts` lines 23–33). Although guarded for `ADMIN`, Phase 1 requires removing `?all=true` and serving all/pending stores via dedicated `/api/admin/*` endpoints.
- **[MED-02] In-Memory Geo Filtering Breaks Pagination Totals (`$geoNear` / `$geoWithin` Needed)** — **RESOLVED IN PHASE 5** (`lib/geospatial.ts`, `app/api/products/route.ts`, `app/api/shops/route.ts`, `scripts/migrations/005-geospatial-discovery-indexes.ts`). Replaced with `2dsphere` `$geoNear` store selection and pre-pagination `$facet` product filtering, strict `[lng, lat]` GeoJSON order, coordinate/page-limit validation (`400`), ReDoS-safe regex escaping (`escapeRegex`), and verified straight-line distance estimate labels.
- **[MED-03] Standalone MongoDB Without Replica Set (`transactionsSupported: false`)** — **VERIFIED** (`GET /api/health`). Multi-shop checkout, cancellation, route-pool acceptance, and delivery OTP completion rely on compensating rollbacks locally until MongoDB runs as a replica set (`rs0`) with `REQUIRE_DB_TRANSACTIONS=true`.
- **[MED-04] Static Dev JWT Secret Fallback Outside Production** — **CONFIRMED NON-BLOCKING IN PHASE 2 (HARDENED FOR PROD)** (`lib/config.ts` lines 31–38). Production runtime throws a fatal error if `JWT_SECRET` is missing, placeholder, or weak; outside `NODE_ENV === 'production'`, a static fallback remains only if `.env.local` omits `JWT_SECRET`. Tracked as an optional dev-hygiene hardening item and does not affect production or Phase 2 isolation.
- **[MED-05] Moderate Dependency Advisory in `semver` (`6.0.0-6.3.1`)** — **RESOLVED IN PHASE 1** (`npm audit` reports `0 vulnerabilities`).
- **[MED-06] Legacy Plaintext `deliveryOtp` Read Fallback** — **RESOLVED IN PHASE 7** (`scripts/migrations/007-legacy-otp-and-custody-backfill.ts`, `lib/dto.ts`, `app/api/orders/[id]/verify-otp/route.ts`). Migration `007` scrubs plaintext `deliveryOtp` fields and converts active legacy orders to keyed HMAC hashes + AES-256-GCM; runtime plaintext read/verify fallbacks have been completely removed.

---

## 5. Remediation Status Summary (Through Phase 7)

| ID | Status | Phase Resolved / Notes |
| :--- | :--- | :--- |
| `CRIT-01`, `MED-05` | **Resolved** | Phase 1: Upgraded `mongoose@^9.x` and `semver`, `npm audit` -> `0 vulnerabilities`. |
| `HIGH-01`, `HIGH-02`, `HIGH-08`, `MED-01` | **Resolved** | Phase 1: Verified-shop product enforcement, removed `deliveryOtp` from `toAdminOrderDTO`, DTO allowlists across APIs, removed `?all=true` from public `/api/shops`. |
| `HIGH-06` | **Resolved** | Phase 2: 4 role shells (`/customer/*`, `/business/*`, `/partner/*`, `/admin/*`), SSR `requirePageRole`, `roles[]`/`activeRole`, `POST /api/auth/switch-role`, legacy redirects + open-redirect protection. |
| `HIGH-04` | **Resolved** | Phase 3: `Shop.ownerId` multi-store model, removed `User/JWT.shopId` operational reliance, spoofing defense across body/query/headers, safe image upload validation, `toShopOrderDTO` address masking. |
| `HIGH-05` | **Resolved (Phase 4 Stages A & B)** | **Stage A:** 7-status Shop Verification Lifecycle, checklist + consent, `PUBLIC_VERIFIED_SHOP_FILTER`, `pendingChanges` staged re-review, shop risk signals, `reviewVersion` CAS (`409`), manual contact verify, suspension order flagging, private ACL + S3/R2 storage adapter, `Report This Shop`, Migration `003`. **Stage B:** Delivery Partner verification lifecycle + pilot privacy overrides (manual identity/contact/age 18+, no Aadhaar/PAN/DL#/RC#/DOB/emergency contact/ID scans), centralized `authorizeOperationalDeliveryPartner()` across all operational traveller/order endpoints, pending partner isolation gate, staged locality change CAS (`409`), suspension parcel resolution, rate limits (`429`), Migration `004` mock KYC quarantine. |
| `HIGH-07` | **Resolved** | Phase 6: Corridor geometry matching, direction & detour validation, destination/shop grouping, `toTravellerOrderSummaryDTO` pre-assignment masking, atomic all-or-nothing assignment acceptance, `uniq_active_pool_order` partial unique index, cancellation capacity release, and consent-based live GPS telemetry with automatic post-pickup revocation (`npm run test:phase6`). |
| `MED-02` | **Resolved** | Phase 5: Replaced in-memory Haversine filtering with indexed MongoDB `2dsphere` `$geoNear` + DB `$facet` pre-pagination counting, coordinate/limit validation (`400`, `limit <= 50`), ReDoS `escapeRegex`, and verified straight-line estimate labels (`npm run test:phase5`). |
| `HIGH-03` | **Resolved** | Phase 7: Public checkout references (`WB-XXXXX`), child shop order refs (`WB-XXXXX-01`), unique `Package` IDs, offline opaque QR labels, separated `PIN_SECRET` domain keys, scoped 6-digit Pickup PIN verified by Shop Owner (blocking `/status` & `/pickup-stop` bypasses), multi-package Delivery PIN completion rollup, append-only immutable `CustodyEvent` ledger, and controlled Admin exception/PIN-rotation overrides (`npm run test:phase7`). |
| `MED-06` | **Resolved** | Phase 7: Idempotent Migration `007` purges plaintext `deliveryOtp` without logging raw values; runtime legacy plaintext OTP read/verify fallbacks removed from `lib/dto.ts` and `verify-otp/route.ts`. |
| `MED-04` | **Confirmed (Dev-only)** | Verified in Phase 2/7/8: Production fails closed for both `JWT_SECRET` and `PIN_SECRET`; dev fallbacks apply only outside production runtime when unset locally. |
| **Phase 8 Financial Controls** | **Resolved & Verified** | Integer-paise balanced append-only `FinancialLedger` (`pre('validate')` + update/delete hooks), versioned `BusinessRules`, atomic first-order promo lock (`uniq_first_order_promo_per_customer`), Urgent delivery partner locality coverage & non-pooling lock, Delivery PIN decoupled from COD cash receipt, `CodRecord` uniqueness & discrepancy alerting, concurrent manual settlement snapshot locking on parent `Shop`/`User`, store-scoped `authorizeBusinessStoreAccess`, and CSV formula-injection neutralization (`npm run test:phase8`). |
| **Phase 9 Stage A Infrastructure Hardening** | **Resolved & Verified** | Fail-closed prod startup checks (`instrumentation.ts`, `lib/config.ts`), Redis fail-closed outage behavior, cross-instance Maps daily quota, AES-256-GCM encrypted EJSON DB backup/isolated restore, dynamic `serviceableZones` checkout enforcement (`lib/serviceability.ts`), storage quota + orphan cleanup, structured sensitive-data redacting logger, secret-free `/api/health/{live,ready}`, and CSP/HSTS headers (`npm run test:phase9a`, tagged `checkpoint-phase9a`). |
| **Phase 9 Stage B Product Features Hardening** | **Resolved & Verified** | Recurring commute operational auth + duplicate/overlap locks (`uniq_schedule_trip_per_day`), product request customer PII masking & verified-shop offer gating (no auto-payment), notification PIN/address/JWT redaction + `uniq_notification_dedupe`, strict PWA `sw.js` public-asset allowlist (never caches `/api/*`, authenticated routes, or offline financial/PIN writes), and `en`/`kn` localization persistence (`npm run test:phase9b`). |

### LOW

- **[LOW-01] Residual Legacy `localmesh` Identifiers & `Shop.rating` Default `4.8`** — **VERIFIED** (`package.json` `"name": "localmesh"`, `.env.example` `mongodb://localhost:27017/localmesh`, `app/api/shops/route.ts` sets `rating: 4.8, reviewCount: 0` on newly created shops with zero reviews).
- **[LOW-02] Next.js 16 + React 18 Deprecation Warning & ESLint Warnings** — **VERIFIED** (`158` ESLint unused-import/variable warnings across UI & scripts; Next 16 warns React 18 support will be removed in Next 17).
- **[LOW-03] Seeded / Test Artifacts Naming** — `test-runner.ts` prints `LOCALMESH` header; existing `docs/api.md` etc. still reference some older endpoints/names.

---

## 4. Recommended Remediation Priority

- **Phase 1 (Immediate before Tier 1 UI work):** Fix `[HIGH-01]`, `[HIGH-02]`, `[HIGH-08]`, `[MED-01]`, `[CRIT-01]` (`mongoose` upgrade evaluation + compatibility check), `semver`, strict `DTO` allowlists on products/reviews/reports/notifications/trips, and add failing HTTP tests for each.
- **Phases 2–4 (Jan 15 Shop Registration Target):** Execute `[HIGH-04]`, `[HIGH-05]`, `[HIGH-06]` (4 role shells, multi-role switching, multi-store `ownerId` migration, `DRAFT`/`PENDING_VERIFICATION`/`UNDER_REVIEW`/`ADDITIONAL_INFORMATION_REQUIRED` verification workflow, re-review staging for edited approved shops, admin dashboard & red-flag indicators).
- **Tier 2–3 (Phases 5–9):** Execute `[MED-02]` (`$geoNear` pagination), `[HIGH-07]` (corridor route matching + duplicate pool locks), `[HIGH-03]` (Pickup PIN + package custody), replica set deployment (`[MED-03]`), financial ledger, and adapters.


---

## Stage 13A — Phase 13 Security & Completeness Audit (Branch `feat/nammapete-pilot-readiness`)

### Findings Classification
- **CRITICAL:** `0` open findings.
  - Public admin registration blocked (`403`). Production startup (`instrumentation.ts` -> `validateProductionEnvironment()`) fails hard if `JWT_SECRET` or `PIN_SECRET` are missing, `<32` chars, identical, or match placeholders, or if `ALLOW_MOCK_INTEGRATIONS=true` or `REQUIRE_DB_TRANSACTIONS !== 'true'`.
  - Pickup & Delivery PINs use HMAC-SHA256 + AES-256-GCM with domain separation (`PIN_SECRET`), omitted from unauthorized DTOs and logs.
- **HIGH:** `0` open findings.
  - Cross-shop isolation enforced via `authorizeBusinessStoreAccess` (`Shop.ownerId === session.userId`, never `JWT.shopId`).
  - Dynamic category attributes (`lib/catalog/attributeEngine.ts`) reject `$` operator injection, invalid types, out-of-range values, and enforce `uniq_shop_master_product` & `uniq_master_identity`.
  - Concurrent order acceptance (`OnDemandDeliveryService` + `RouteMatchingService`) and checkout inventory decrement run inside MongoDB `rs0` ACID transactions.
- **MEDIUM:** `2` operational readiness items (addressed in Stage 13B–13F):
  - **MED-13A (Background Worker Process):** `reconcileExpiredReservations`, `reconcileOfferSchedules`, and `cleanupExpiredPromotionalNotifications` run on request-time hooks; a dedicated standalone `scripts/pilot-worker.ts` daemon is added in Stage 13B so expired reservations/offers/notifications reconcile even during zero-traffic periods.
  - **MED-13B (Catalog Verification Queue):** `895` of `1,000` candidate catalog entries are `PENDING_REVIEW` (`105` `VERIFIED`) and `1,000 / 1,000` use placeholder images; public selection of unverified items remains blocked until Admin review.
- **LOW:** `0` new findings (`87` pre-existing ESLint warnings, `0` errors; `0` `npm audit` vulnerabilities).
