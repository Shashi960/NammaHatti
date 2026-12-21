# WayBasket — Repository Security & Data-Integrity Audit

**Audit Date:** 2026-12-06  
**Baseline Git Checkpoint:** `checkpoint-pre-waybasket-hardening` (branch `backup-pre-waybasket-hardening`, commit `f5ba23e`)  
**Baseline Checks:**
- `npx tsc --noEmit`: Passed (0 errors)
- `npm test` (`tsx scripts/test-runner.ts`): Passed (34 passed, 0 failed — service/model-level checks only; no HTTP API integration tests)
- `npm run lint`: Blocked on interactive ESLint setup prompt (`.eslintrc.json` missing)
- `npm audit --omit=dev`: 4 vulnerabilities (1 Critical, 3 High) — `next@14.2.23`, `mongoose@8.9.2`, `zod@3.24.1`, `postcss`
- Database Runtime: MongoDB `8.3.2` running as standalone (`setName: null`) — multi-document ACID transactions unavailable until configured as a replica set (`rs0`)

---

## Summary by Severity

| Severity | Count | Key Themes |
| :--- | :---: | :--- |
| **CRITICAL** | 5 | Public `ADMIN` self-registration, client-trusted checkout pricing/weights, non-atomic/non-transactional inventory, hardcoded JWT secret fallback, Next.js/Mongoose CVEs |
| **HIGH** | 12 | Unrevoked suspended JWTs, missing CSRF & auth rate limiting, traveller self-overwrite of locality, cross-role data leaks on trips/pools/shops/notifications/reviews, OTP status/leak gaps, stored XSS in map popups, route-pool race conditions |
| **MEDIUM** | 8 | Plain-HTTP cookie failure on LAN in `next start`, stale `shopId` in JWT after onboarding, demo credential buttons exposed in production UI, in-memory geo pagination mismatch, missing ESLint config, standalone MongoDB without replica set |
| **LOW** | 3 | Missing `/api/health` readiness endpoint, missing `public/icon-192.png` & `public/icon-512.png`, test runner leaving synthetic KYC/locality docs behind |

---

## Detailed Verified Findings

### CRITICAL

#### [CRIT-01] Public Self-Registration Allows Creating `ADMIN` Accounts
- **Files:** `schemas/auth.ts` (line 8), `app/api/auth/register/route.ts` (lines 30-32)
- **Verified Issue:** `registerSchema` includes `'ADMIN'` in `role: z.enum(['CUSTOMER', 'SHOP', 'TRAVELLER', 'ADMIN'])`, and `POST /api/auth/register` stores `parsed.data.role` directly and issues an admin session cookie.
- **Impact:** Any unauthenticated user can escalate to full platform `ADMIN` privilege by sending `{"role": "ADMIN"}` to `/api/auth/register`.

#### [CRIT-02] Checkout Trusts Client-Submitted Prices, Discounts, Weights & Shop Verification
- **Files:** `app/api/checkout/route.ts` (lines 58-107, 121-135), `schemas/index.ts` (lines 62-74)
- **Verified Issue:** `POST /api/checkout` computes `subtotal` directly from client-supplied `it.price * it.quantity` and records `it.weightKg` from the request body without comparing against `ProductModel` in MongoDB. It also never checks `shop.verificationStatus === 'VERIFIED'` or `prod.availability !== 'UNAVAILABLE'`.
- **Impact:** Attackers can purchase products for arbitrary manipulated prices (e.g., `0.01`), spoof item weights to bypass traveller capacity limits, or order from unverified/suspended shops.

#### [CRIT-03] Non-Transactional & Non-Atomic Inventory Decrement in Multi-Shop Checkout
- **Files:** `app/api/checkout/route.ts` (lines 74-87, 113-185), `app/api/orders/[id]/status/route.ts` (lines 50-90)
- **Verified Issue:** Stock is checked and decremented via read-modify-save (`prod.stock -= it.quantity; await prod.save()`) inside a `for` loop across shops without a MongoDB transaction or atomic `$inc` guard (`{ _id, stock: { $gte: qty } }`). If a second shop fails validation or payment fails, the first shop's stock remains decremented. Cancelling an order does not restore stock. There is no idempotency key to prevent duplicate checkout submissions.
- **Impact:** Concurrent buyers can oversell inventory into negative stock; partial checkout failures corrupt inventory; cancellations leak stock permanently.

#### [CRIT-04] Hardcoded JWT Signing Secret Fallback
- **Files:** `lib/session.ts` (line 5)
- **Verified Issue:** `const SECRET_KEY = process.env.JWT_SECRET || 'localmesh-dev-secret-super-secure-key-at-least-32-chars-long!';` silently signs and verifies production JWTs with a publicly committed string if `JWT_SECRET` is omitted.
- **Impact:** Anyone who reads the repository can forge valid `ADMIN`, `SHOP`, `TRAVELLER`, or `CUSTOMER` session cookies if `JWT_SECRET` is misconfigured.

#### [CRIT-05] Vulnerable Dependency Versions (`next`, `mongoose`, `zod`) & Permissive Image Optimizer
- **Files:** `package.json` (lines 18-24), `next.config.mjs` (lines 4-11)
- **Verified Issue:** `npm audit --omit=dev` reports:
  - `next@14.2.23`: Critical & High advisories (middleware authorization bypass, SSRF, RSC DoS, Windows RCE, Image Optimization DoS/RCE). Furthermore, `next.config.mjs` sets `images.remotePatterns` to `hostname: '**'`.
  - `mongoose@8.9.2`: High advisories (`sanitizeFilter`, prototype hydration, projection bypass).
  - `zod@3.24.1`: High memory exhaustion advisory (`GHSA-mrhx-c7xc-m3w5`).

---

### HIGH

#### [HIGH-01] Suspended Users Retain Access Until 7-Day JWT Expiration & No Session Revocation
- **Files:** `lib/auth.ts` (lines 21-31), `lib/session.ts` (lines 9-33), `app/api/auth/logout/route.ts` (lines 4-11)
- **Verified Issue:** API routes authenticate via `getCurrentSession()`, which only verifies the JWT signature and trusts `session.status` embedded in the token. Suspending a user in `PUT /api/admin/users` updates MongoDB, not existing JWTs. Logout only clears the cookie without server-side token version/revocation checks.
- **Impact:** Suspended or compromised accounts can continue calling protected endpoints for up to 7 days.

#### [HIGH-02] No Rate Limiting on Authentication, Checkout, or Geocode Endpoints
- **Files:** `app/api/auth/login/route.ts`, `app/api/auth/register/route.ts`, `app/api/checkout/route.ts`, `app/api/locations/geocode/route.ts`, `app/api/locations/distance/route.ts`
- **Verified Issue:** Zero brute-force or abuse throttling exists on login/register or unauthenticated `/api/locations/*` Google Maps proxy endpoints.
- **Impact:** Credential stuffing, account enumeration, and Google Maps API quota exhaustion.

#### [HIGH-03] Missing CSRF Origin/Header Verification on Cookie-Authenticated Mutations
- **Files:** All `POST`/`PUT`/`DELETE` routes under `app/api/**`
- **Verified Issue:** Auth relies on `lm_session` cookie (`sameSite: 'lax'`) with no explicit `Origin`/`Referer` verification or CSRF defense for state-changing requests.

#### [HIGH-04] Travellers Can Self-Overwrite Verified Locality Without Admin Approval
- **Files:** `app/api/traveller/locality/route.ts` (lines 23-60), `app/api/traveller/kyc/route.ts` (lines 65-82), `services/KYCService.ts` (lines 94-167)
- **Verified Issue:** Any authenticated `TRAVELLER` can `POST /api/traveller/locality` with arbitrary coordinates and immediately update their active `PartnerLocality` (`verifiedBy: session.name`), bypassing admin re-verification and keeping no approval gate.

#### [HIGH-05] Route-Pooling Race Conditions & Missing Trip Capacity Updates
- **Files:** `services/RouteMatchingService.ts` (lines 191-310), `app/api/traveller/route-pools/route.ts` (lines 54-97), `app/api/traveller/route-pools/[id]/accept/route.ts`
- **Verified Issue:**
  - `createRoutePoolForTrip` does not verify trip ownership, order readiness/unassigned state, or whether orders are already in another active `RoutePool`.
  - `acceptRoutePool` checks `if (pool.status !== 'OPEN')` then calls `pool.save()` and `OrderModel.updateMany` without a transaction or conditional lock on `OrderModel` (`travellerId: null`). Two travellers can accept overlapping pools containing the same order.
  - `TravellerTrip.currentPackageCount` and `currentWeightKg` are never incremented on acceptance.

#### [HIGH-06] Cross-Role Data & PII Exposure on Trips, Route Pools, Shops, and Orders
- **Files:**
  - `app/api/traveller/trips/route.ts` (lines 17-22): Non-travellers (`CUSTOMER`, `SHOP`) receive ALL trips in the database including `travellerPhone`.
  - `app/api/traveller/route-pools/route.ts` (lines 21-45): Non-travellers receive ALL route pools including customer names & delivery addresses; travellers see full `customerName` before assignment.
  - `app/api/shops/route.ts` (lines 20-70): `?all=true` is unauthenticated and returns unverified/rejected/suspended shops plus private owner `phone`, `email`, and `ownerId`.
  - `app/api/shops/[id]/route.ts` (lines 10-24) and `app/api/products/[id]/route.ts` (lines 15-24): Publicly return full `shop` documents containing owner contact details.

#### [HIGH-07] Missing Ownership Checks on Notifications, Reviews, and Problem Reports
- **Files:**
  - `app/api/notifications/[id]/read/route.ts` (line 14): Calls `markAsRead(params.id)` without scoping `{ _id, userId: session.userId }`.
  - `app/api/reviews/route.ts` (lines 43-65): Any logged-in user can submit arbitrary reviews for any `orderId`/`targetId` without verifying participation or order completion.
  - `app/api/reports/route.ts` (lines 24-39): Does not verify the reporter is associated with `orderId` when `orderId` is supplied.

#### [HIGH-08] Delivery OTP Verification Gaps (Missing Order-State Guard, Non-Atomic Counter, OTP Returned in Response)
- **Files:** `app/api/orders/[id]/verify-otp/route.ts` (lines 40-135), `app/api/checkout/route.ts` (line 110)
- **Verified Issue:**
  - Uses `Math.random()` instead of `crypto.randomInt()` to generate 6-digit OTPs.
  - Does not verify `order.orderStatus` is `PICKED_UP` or `OUT_FOR_DELIVERY` (or `TRAVELLER_ASSIGNED`), allowing `CANCELLED`, `PENDING`, or already `COMPLETED` orders to be re-verified/completed and re-trigger earnings notifications.
  - Returns `order.toObject()` in the `POST /api/orders/[id]/verify-otp` JSON payload, echoing `deliveryOtp` back to the traveller, and stores plaintext OTP with no expiration timestamp.

#### [HIGH-09] Stored XSS via Unescaped Shop/Marker HTML in Map Info Windows
- **Files:** `components/maps/ShopMap.tsx` (lines 46-53), `components/maps/GoogleMap.tsx` (lines 133, 430)
- **Verified Issue:** `ShopMap` builds raw HTML template strings interpolating `s.businessName`, `s.category`, and `s.address`, which `GoogleMap.tsx` renders via `dangerouslySetInnerHTML` and Google Maps `InfoWindow`.

#### [HIGH-10] Shop Product Update/Create Validation & Unverified Shop Fulfillment Gaps
- **Files:** `app/api/products/[id]/route.ts` (lines 50-70), `app/api/shops/[id]/route.ts` (lines 49-70)
- **Verified Issue:** `PUT /api/products/[id]` and `PUT /api/shops/[id]` bypass Zod validation and directly assign fields from `req.json()` (e.g., negative prices/stock or overriding `availability`).

#### [HIGH-11] Route Matching Ignores Corridor Geometry, Shop Hours, Time Windows, and Map Distance
- **Files:** `services/RouteMatchingService.ts` (lines 77-186)
- **Verified Issue:** Matches straight-line Haversine radius around `origin` and `destination` only; includes orders in `SHOP_CONFIRMED`/`PREPARING` without verifying readiness/hours/deadlines or road-route detour.

#### [HIGH-12] Duplicate Order Creation & Stock Loss on Multi-Shop Checkout Failure
- **Files:** `app/api/checkout/route.ts` (lines 101-185)
- **Verified Issue:** Orders and payments are created sequentially per shop before `CheckoutSessionModel.create`; no rollback occurs on failure and no idempotency key prevents double-clicks.

---

### MEDIUM

- **[MED-01] Cookie `secure` Flag Breaks Plain-HTTP LAN Testing in `next start`:** `app/api/auth/login/route.ts` (line 70) and `register/route.ts` (line 52) use `secure: process.env.NODE_ENV === 'production'`, which blocks session cookies on non-HTTPS local LAN (`http://192.168.0.7:3000`) when running `next start`. Needs an explicit opt-in env flag (defaulting strictly to `secure: true` in production) plus startup validation.
- **[MED-02] Stale `shopId` in JWT Cookie After Shop Onboarding:** `app/api/shops/route.ts` (line 143) updates `UserModel.shopId`, but does not re-issue the JWT cookie; `app/api/orders/route.ts` (line 25) queries `session.shopId`, returning empty orders until re-login.
- **[MED-03] Demo Credential Quick-Fill Exposed Unconditionally in Login UI:** `app/login/page.tsx` (lines 89-132) displays demo emails including `admin@demo.local` and fills `demo1234` regardless of environment.
- **[MED-04] In-Memory Geo Filtering Breaks Pagination:** `app/api/shops/route.ts` (lines 40-77) and `app/api/products/route.ts` (lines 54-105) fetch pages from MongoDB before filtering by Haversine distance in JS, returning inaccurate `total` counts and incomplete pages.
- **[MED-05] Missing ESLint Configuration:** `.eslintrc.json` is absent, causing `npm run lint` to block interactively.
- **[MED-06] Standalone MongoDB Service:** Local MongoDB `8.3.2` runs without `--replSet`, preventing multi-document transactions until configured.
- **[MED-07] Incomplete `logout` Cookie Attributes:** `app/api/auth/logout/route.ts` does not match `httpOnly`/`sameSite`/`secure` attributes consistently and does not revoke tokens server-side.
- **[MED-08] Monetary Calculations Use Floating-Point Rupees:** `PricingService.ts`, `Order.ts`, and `checkout/route.ts` use float rupees rather than integer paise.

---

### LOW

- **[LOW-01] Missing `/api/health` Endpoint:** No DB/readiness health endpoint exists for deployment probes.
- **[LOW-02] Missing PWA Icon PNGs:** `public/manifest.json` references `/icon-192.png` and `/icon-512.png`, which do not exist in `public/`.
- **[LOW-03] `scripts/test-runner.ts` Residual Records:** Test runner cleans up test `Order` and `RoutePool` documents, but leaves synthetic `KYCVerification` and `PartnerLocality` records behind.
