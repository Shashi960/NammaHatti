# WayBasket — Automated Verification & Test Report (Phase 5)

**Last Updated:** 2026-12-21  
**Branch:** `feat/waybasket-tier1`  
**Database Test Mode:** MongoDB Replica Set `rs0` (`REQUIRE_DB_TRANSACTIONS=true`, `transactionsSupported: true`)

---

## 1. Failing-First Evidence

### Phase 2 Failing-First Baseline
- **Failing-Before:** `npx tsx scripts/test-phase2-roles.ts` exited `1` (`2 PASSED, 14 FAILED`).
- **Passing-After:** `npm run test:phase2` exits `0` (`16 PASSED, 0 FAILED`).

### Phase 3 Failing-First Baseline
- **Failing-Before:** `npm run test:phase3` exited `1` before Phase 3 implementation (`1 PASSED, 21 FAILED`).
- **Passing-After:** `npm run test:phase3` exits `0` (`24 PASSED, 0 FAILED`).

### Phase 4 Stage A Failing-First Baseline
- **Failing-Before:** `npm run test:phase4` exited `1` before Stage A implementation (`3 PASSED, 18 FAILED`, plus missing Migration `003`).
- **Passing-After:** `npm run test:phase4` exits `0` (`21 PASSED, 0 FAILED`).

### Phase 4 Stage B Failing-First Baseline
- **Failing-Before:** `npm run test:phase4b` exited `1` before centralizing `authorizeOperationalDeliveryPartner()` and Stage B onboarding rules (unverified/rejected applicants received HTTP `200` from `GET /api/traveller/trips`, `POST /api/traveller/trips`, `GET /api/traveller/trips/[id]/matches`, `GET /api/traveller/route-pools`, and `GET /api/orders`).
- **Passing-After:** `npm run test:phase4b` exits `0` (`24 PASSED, 0 FAILED`).

### Phase 5 Failing-First Baseline
- **Failing-Before:** `npm run test:phase5` exited `1` (`2 PASSED, 4 FAILED`): `GET /api/products` computed `total=5` BEFORE filtering distance (`MED-02`), accepted invalid/partial coords (`200`), returned unfiltered brands/price bounds (`limit=100` uncapped), crashed HTTP `500` on regex `(a+)+$`, omitted `distanceIsEstimate` / `deliveryEligibility` / `similarProducts` on product details, and lacked Migration `005`.
- **Passing-After:** `npm run test:phase5` exits `0` (`6 PASSED, 0 FAILED`).

> **Test Suite Alignment Notes:** Public `POST /api/auth/register` payloads include `consentAccepted: true` per Stage A Section E; Stage B operational partner checks in `test-runner.ts`, `test-api-security.ts`, and `test-phase3-stores.ts` verify against `PartnerProfile` + `KYCVerification` + `PartnerLocality` (`MANUAL_ADMIN_PILOT` / `IN_PERSON` + `PHONE_CALL` + `age18PlusConfirmed`) rather than legacy auto-approved mock KYC.

---

## 2. Full Verification Suite Summary (`rs0`)

| Check / Suite | Command | Exit / Counts | Coverage Summary |
| :--- | :--- | :---: | :--- |
| TypeScript Check | `npx tsc --noEmit` | Exit `0` | Zero compiler errors across App Router, services, schemas, models, tests |
| ESLint | `npm run lint` | Exit `0` | Zero errors (only pre-existing unused-import/variable warnings) |
| Unit & Domain Suite | `npm test` | `37 PASSED, 0 FAILED` | Auth, MapService fallback, integer paise pricing, state machine, KYC/locality cap, route matching, OTP |
| HTTP Security & Concurrency (`rs0`) | `npm run test:api` | `40 PASSED, 0 FAILED` | RBAC, CSRF, immediate suspension, multi-shop ACID transactions & concurrency, OTP privacy, review DTOs |
| Multi-Role, Redirect & Migration 001 | `npm run test:phase2` | `16 PASSED, 0 FAILED` | Migration 001 dry-run/apply/idempotency, switch-role guards, admin isolation, legacy redirects |
| Multi-Store, Spoofing, Upload, Apply & Migration 002 | `npm run test:phase3` | `24 PASSED, 0 FAILED` | Multi-store registration, independent verification, body/query/header `storeId` spoofing, old `JWT.shopId` session compatibility, staged sensitive edits, historical order archiving, magic-byte image uploads, role applications, Migration 002 idempotency |
| Shop Verification, Trust & Migration 003 | `npm run test:phase4` | `21 PASSED, 0 FAILED` | Legal drafts, `ConsentRecord`, `DRAFT` -> submit checklist, 7-status transitions, `reviewVersion` `409`, risk indicators, manual contact check, `pendingChanges` approve/reject, `Report This Shop`, suspension + order flagging + restore reason, private evidence ACL, S3 SigV4 mock + prod fail-closed, Migration 003 dry-run/apply/idempotency |
| Delivery Partner Onboarding, Manual Pilot Checks & Migration 004 | `npm run test:phase4b` | `24 PASSED, 0 FAILED` | Applicant `TRAVELLER` gate (`403`), operational blocking across trips/matches/pools/accept/pickup/orders/OTP, non-admin `403`, mandatory manual identity+contact+18++locality+agreement approval, rejected/suspended revocation, mock KYC rejection in prod, locality change staging/rejection, partner_profile-only upload allowlist (`400` on `partner_evidence`/`vehicle_photo`/ID-scans), `reviewVersion` `409`, rate limits (`429`), audit logs + notifications, Migration 004 dry-run/mock-quarantine/idempotency |
| Tier 1 Final Acceptance Review (Prod No-KYC, Route Inventory, Cross-Partner, Uploads) | `npm run test:tier1` | `7 PASSED, 0 FAILED` | Live `NODE_ENV=production` (`ALLOW_MOCK_INTEGRATIONS=false`) zero-KYC manual approval vs MockKYC block (`403`), automated 14-route inventory guard, cross-partner & multi-role `activeRole` isolation across shared order endpoints, strict upload allowlist (`partner_profile` only) & Aadhaar/PAN pattern checks, Migration 004 `PROPOSED` vs `APPLIED`, admin check spoof protection & append-only audit immutability |
| Phase 5 Product-First Marketplace & Geospatial (`$geoNear`) | `npm run test:phase5` | `6 PASSED, 0 FAILED` | Verified-only active product/shop visibility & direct URL `404` blocks, `$geoNear` + `$facet` pre-pagination counts, `nearby` vs `all` discovery modes, coordinate & `limit <= 50` validation (`400`), ReDoS-safe `escapeRegex`, price/brand/category/discount/stock filters & sorting, honest `deliveryEligibility` & `similarProducts`, ACID multi-store checkout tampering/oversell locks, Migration `005` dry-run & idempotency |
| Playwright Browser Suite | `npm run test:browser` | `30 PASSED, 0 FAILED` | Role shell isolation, 0-store onboarding, Multi-store switching & Stage A verification, Admin Shop/Partner verification + suspension, Phase 5 customer marketplace without GPS, manual `LocationPicker` address entry, `Nearby` vs `All Products` discovery, search empty/reset states, product reviews & similar items, 2-store cart grouping without fake discounts, transactional multi-store checkout, mobile (`390x844`) `0px` horizontal overflow |
| Production Build | `npm run build` | Exit `0` | All static/dynamic routes and API handlers built cleanly |
| Dependency Audit | `npm audit` | `0 vulnerabilities` | Zero known security advisories |

---

## 3. Captured Phase 5 & Tier 1 Screenshots
Real headless Chromium screenshots generated during `npm run test:browser`:
- `customer-home.png` (Product-first WayBasket home showing active `Sector 2` location, search bar, category strip, Nearby Local Products within 15 km est., and real verified ratings/discounts only)
- `customer-search.png` (Customer Search showing `Nearby (15 km)` vs `All Products`, brand/price/stock/discount filters, `~km est.` distance labels, and honest distant delivery availability notice)
- `customer-product-detail.png` (Product details showing optional Brand badge, `25 × 1 kg available`, honest delivery availability box, straight-line estimate, and genuine Shop Reviews)
- `customer-cart.png` (Store-grouped multi-shop cart showing separate shop subtotals, zero fabricated discounts, transparent Standard vs Express delivery descriptions, and checkout summary)
- `customer-mobile.png` (`390x844` responsive mobile customer marketplace view with bottom nav and `0px` horizontal overflow)
- Prior Tier 1 screenshots also maintained (`partner-pending.png`, `partner-application.png`, `admin-partner-verification.png`, `partner-approved.png`, `business-draft-checklist.png`, `admin-verification-workspace.png`, `business-my-stores.png`, `business-store-switcher.png`, `business-products.png`, `business-inventory.png`, `customer-dashboard.png`, `business-dashboard.png`, `partner-home.png`, `admin-dashboard.png`)
