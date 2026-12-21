# WayBasket — Automated Verification & Test Report (Through Phase 3)

**Last Updated:** 2026-12-21  
**Branch:** `feat/waybasket-tier1`  
**Database Test Mode:** MongoDB Replica Set `rs0` (`REQUIRE_DB_TRANSACTIONS=true`, `transactionsSupported: true`)

---

## 1. Failing-First Evidence

### Phase 2 Failing-First Baseline
- **Failing-Before:** `npx tsx scripts/test-phase2-roles.ts` exited `1` (`2 PASSED, 14 FAILED`).
- **Passing-After:** `npm run test:phase2` exits `0` (`16 PASSED, 0 FAILED`).

### Phase 3 Failing-First Baseline
- **Failing-Before:** `npm run test:phase3` exited `1` before Phase 3 implementation (`1 PASSED, 21 FAILED`, failing on 2nd-store `409`, missing `/api/business/stores`, `storeId` spoofing, verified sensitive locks, historical order archiving, `/api/uploads`, `/api/auth/apply-role`, and missing `002-multi-store-ownership.ts`).
- **Passing-After:** `npm run test:phase3` exits `0` (`24 PASSED, 0 FAILED`).

---

## 2. Full Verification Suite Summary (`rs0`)

| Check / Suite | Command | Expected Gate | Coverage Summary |
| :--- | :--- | :---: | :--- |
| TypeScript Check | `npx tsc --noEmit` | Exit `0` | Zero compiler errors across App Router, services, schemas, models, tests |
| ESLint | `npm run lint` | Exit `0` | Zero lint errors |
| Unit & Domain Suite | `npm test` | `37 PASSED, 0 FAILED` | Auth, MapService fallback, integer paise pricing, state machine, KYC/locality cap, route matching, OTP |
| HTTP Security & Concurrency (`rs0`) | `npm run test:api` | `40 PASSED, 0 FAILED` | RBAC, CSRF, immediate suspension, multi-shop ACID transactions & concurrency, OTP privacy, review DTOs |
| Multi-Role, Redirect & Migration 001 | `npm run test:phase2` | `16 PASSED, 0 FAILED` | Migration 001 dry-run/apply/idempotency, switch-role guards, admin isolation, legacy redirects |
| Multi-Store, Spoofing, Upload, Apply & Migration 002 | `npm run test:phase3` | `24 PASSED, 0 FAILED` | Multi-store registration, independent verification, body/query/header `storeId` spoofing, old `JWT.shopId` session compatibility, verified locks, historical order archiving, magic-byte image uploads, role applications (`SHOP_OWNER` & `DELIVERY_PARTNER`), Migration 002 orphan/conflict reporting & idempotency |
| Playwright Browser Suite | `npm run test:browser` | `14 PASSED, 0 FAILED` | Role shell isolation, 0-store onboarding, Add 2nd store, independent verification badges, Store Switcher, Verified locked edit notice, Add/Edit Product, Inventory columns, mobile viewport check |
| Production Build | `npm run build` | Exit `0` | All static/dynamic routes and API handlers built cleanly |
| Dependency Audit | `npm audit` | `0 vulnerabilities` | Zero known security advisories |

---

## 3. Bugs Caught & Fixed During Phase 3 Testing
1. **Form User Hydration Race (`components/shop/ShopProfileForm.tsx`):** Playwright's `/business/stores/new` test revealed that `contactName`, `phone`, and `email` initialized empty if `AuthContext` finished fetching `/api/auth/me` after form mount. Fixed via `useEffect([mode, user])` to populate empty contact defaults on load.
2. **Multipart Content-Type in CSRF Origin Check (`lib/security.ts`, `app/api/uploads/route.ts`):** `verifyCsrfOrigin()` strictly required `application/json`, blocking multipart image uploads (`415`), and Node Undici `Blob`/`File` realm differences failed `instanceof File`. Added `{ allowMultipart: true }` opt-in scoped strictly to `/api/uploads` (preserving Origin/Referer CSRF checks) and structural `Blob`/`File` duck-typing.

---

## 4. Captured Phase 3 Screenshots
Real headless Chromium screenshots generated during `npm run test:browser`:
- `business-add-store.png` (`Add New Store`)
- `business-my-stores.png` (`My Stores` showing independent `✓ Verified Shop` vs `PENDING` badges)
- `business-store-switcher.png` (`Business Dashboard` after switching via header Store Switcher)
- `business-products.png` (`Products` table with Add/Edit, package weight & dimensions)
- `business-inventory.png` (`Inventory Control` with Current, Reserved & Available stock)
