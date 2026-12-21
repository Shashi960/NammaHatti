# WayBasket — Automated Verification & Test Report (Phase 6)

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

### Phase 5 Failing-First Baseline & Acceptance Additions
- **Failing-Before:** `npm run test:phase5` exited `1` (`2 PASSED, 4 FAILED`): `GET /api/products` computed `total=5` BEFORE filtering distance (`MED-02`), accepted invalid/partial coords (`200`), returned unfiltered brands/price bounds (`limit=100` uncapped), crashed HTTP `500` on regex `(a+)+$`, omitted `distanceIsEstimate` / `deliveryEligibility` / `similarProducts` on product details, and lacked Migration `005`.
- **Passing-After (`0dd51e3`):** `npm run test:phase5` exits `0` (`6 PASSED, 0 FAILED`), including acceptance additions for `UNDER_REVIEW` & `ADDITIONAL_INFORMATION_REQUIRED` hiding, `?shopId=` suspended shop filtering, distant product `distant store` eligibility labeling, and `minOrderAmount` + delivery fee tampering rejection in `/api/checkout`.

### Phase 6 Failing-First Baseline
- **Failing-Before (`b4c53d8`):** `npm run test:phase6` exited `1` (`0 PASSED, 5 FAILED`, crashing in `[6]` with missing `scripts/migrations/006-phase6-pooling-and-tracking.ts`): `/api/partner/opportunities` & `/api/partner/assignments/accept` & `/api/partner/location` & `/api/business/partner-tracking` returned `404`, and cancelling collected orders returned `200`.
- **Passing-After:** `npm run test:phase6` exits `0` (`6 PASSED, 0 FAILED`).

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
| Tier 1 Final Acceptance Review (Prod No-KYC, Route Inventory, Cross-Partner, Uploads) | `npm run test:tier1` | `7 PASSED, 0 FAILED` | Live `NODE_ENV=production` (`ALLOW_MOCK_INTEGRATIONS=false`) zero-KYC manual approval vs MockKYC block (`403`), automated 20-route inventory guard, cross-partner & multi-role `activeRole` isolation across shared order endpoints, strict upload allowlist (`partner_profile` only) & Aadhaar/PAN pattern checks, Migration 004 `PROPOSED` vs `APPLIED`, admin check spoof protection & append-only audit immutability |
| Phase 5 Product-First Marketplace & Geospatial (`$geoNear`) | `npm run test:phase5` | `6 PASSED, 0 FAILED` | Verified-only active product/shop visibility (`DRAFT`..`SUSPENDED`) & direct URL `404` blocks, `$geoNear` + `$facet` pre-pagination counts, `nearby` vs `all` discovery modes, coordinate & `limit <= 50` validation (`400`), ReDoS-safe `escapeRegex`, price/brand/category/discount/stock filters & sorting, honest `deliveryEligibility` & `similarProducts`, ACID multi-store checkout tampering/`minOrderAmount`/oversell locks, Migration `005` dry-run & idempotency |
| Phase 6 Destination-Wise Pooling, Corridor Matching, Nav & Live Tracking | `npm run test:phase6` | `6 PASSED, 0 FAILED` | Eligibility gating, trip declaration, corridor geometry, direction/detour/deadline/hours/weight checks, destination & shop grouping, single/multi-shop/full-group selection, atomic acceptance & concurrency (`409`), rollback, cancellation capacity release, collected non-release, pre/post-assign DTO privacy, nav deep links, consent live GPS + shop ACL + stale/post-pickup revocation, Migration `006` |
| Playwright Browser Suite | `npm run test:browser` | `36 PASSED, 0 FAILED` | Role shell isolation, multi-store & Stage A/B verification, Phase 5 customer marketplace & mobile (`0px` overflow), Phase 6 destination/shop grouping UI, pre-assignment address masking, weight capacity warning banner, atomic acceptance, `Navigate to Shop`/`Customer`, consent live GPS sharing, Business Orders live tracking panel, Admin Route Pools monitor, mobile (`390x844`) `0px` overflow |
| Production Build | `npm run build` | Exit `0` | All static/dynamic routes and API handlers built cleanly |
| Dependency Audit | `npm audit` | `0 vulnerabilities` | Zero known security advisories |

---

## 3. Phase 6 Scenario-to-Test Coverage Matrix (32 Rules + Sections 23–24)

| Scenario # | Requirement | Test File & Check Reference |
| :---: | :--- | :--- |
| 1 | Approved partner can declare a trip | `scripts/test-phase6-pooling.ts` `[1]` (`tripARes.status === 200`) |
| 2 | Pending partner cannot access opportunities | `scripts/test-phase6-pooling.ts` `[1]` (`pendTripRes.status === 403`) |
| 3 | Rejected partner cannot access opportunities | `scripts/test-phase6-pooling.ts` `[1]` (`rejTripRes.status === 403`) |
| 4 | Suspended partner cannot accept/access assignments | `scripts/test-phase6-pooling.ts` `[5]` (`suspOppRes === 403`, `suspShareRes === 403`) |
| 5 | Orders group correctly by destination without false merge | `scripts/test-phase6-pooling.ts` `[2]` (`g1.destinationLocalityKey !== g2.destinationLocalityKey`) |
| 6 | Orders group correctly by pickup shop | `scripts/test-phase6-pooling.ts` `[2]` (`g1Shops.length === 2`) |
| 7 | Individual order selection works | `scripts/test-phase6-pooling.ts` `[3]` (`singleAcceptRes.status === 200`) |
| 8 | Multi-shop selection works | `scripts/test-phase6-pooling.ts` `[3]` (`[ordG1S1a, ordG1S2]` race winner `200`) |
| 9 | Full compatible destination group selection works | `scripts/test-phase6-pooling.ts` `[3]` (`fullGroupAcceptRes.status === 200`) |
| 10 | Destination outside approved locality is excluded | `scripts/test-phase6-pooling.ts` `[2]` (`!groupedOrderIds.has(ordOutOfLocality)`) |
| 11 | Compatible pickup outside residential radius is allowed | `scripts/test-phase6-pooling.ts` `[2]` (`shopMid1` ~12km from locality included via corridor) |
| 12 | Incompatible route corridor is rejected | `scripts/test-phase6-pooling.ts` `[2]` (`!groupedOrderIds.has(ordDetour)`) |
| 13 | Incorrect travel direction is rejected | `scripts/test-phase6-pooling.ts` `[2]` (`!revEligibleIds.has(ordG1S1a)`) |
| 14 | Excessive detour is rejected | `scripts/test-phase6-pooling.ts` `[2]` (`ordDetour` 13.3km > 4km excluded) |
| 15 | Pickup-before-delivery feasibility is enforced | `scripts/test-phase6-pooling.ts` `[2]` (`!groupedOrderIds.has(ordBackwards)`) |
| 16 | Expired orders are excluded | `scripts/test-phase6-pooling.ts` `[2]` (`!groupedOrderIds.has(ordExpired)`) |
| 17 | Unready orders cannot be collected | `scripts/test-phase6-pooling.ts` `[2],[3],[4]` (`ordUnready` excluded/rejected `400`/`403`) |
| 18 | Excess weight is rejected | `scripts/test-phase6-pooling.ts` `[2],[3]` (`badHeavy >= 400`); UI `test-browser-roles.ts` `[9]` |
| 19 | Excess package count is rejected | `scripts/test-phase6-pooling.ts` `[2],[3]` (`badPkgs >= 400`) |
| 20 | Missing capacity/weight info is handled safely | `scripts/test-phase6-pooling.ts` `[2],[3]` (`ordMissingWeight` excluded & `badMissingWt >= 400`) |
| 21 | Duplicate assignment is prevented | `scripts/test-phase6-pooling.ts` `[3]` (`dupPoolAttempt` `409`/`400` + `uniq_active_pool_order`) |
| 22 | Concurrent acceptance permits only one winner | `scripts/test-phase6-pooling.ts` `[3]` (`[raceA, raceB]` -> `200/409`) |
| 23 | Concurrent acceptance cannot overbook trip capacity | `services/RouteMatchingService.ts` `$expr $lte`; `scripts/test-phase6-pooling.ts` `[3]` |
| 24 | Failed multi-order acceptance rolls back | `scripts/test-phase6-pooling.ts` `[3]` (`badRollbackMixed` keeps `ordG1S1a.travellerId` null) |
| 25 | Cross-partner trip access is denied | `scripts/test-phase6-pooling.ts` `[1]` (`crossTripOpp.status === 403`) |
| 26 | Suspended shop orders cannot receive new assignments | `scripts/test-phase6-pooling.ts` `[2],[3]` (`ordSuspShop` excluded & `badSusp >= 400`) |
| 27 | Cancellation releases capacity only when permitted | `scripts/test-phase6-pooling.ts` `[5]` (`cancelPrePickupRes === 200` decrements trip count/wt) |
| 28 | Active collected orders cannot be silently reassigned | `scripts/test-phase6-pooling.ts` `[5]` (`cancelPickedUpRes.status === 400`) |
| 29 | Unassigned order summaries protect customer privacy | `scripts/test-phase6-pooling.ts` `[2]` & `test-browser-roles.ts` `[9]` (street/phone masked) |
| 30 | Migration 006 dry-run, conflict report & idempotency | `scripts/test-phase6-pooling.ts` `[6]` (`DRY_RUN` writes=0, repeat apply `MODIFIED_TRIPS=0`) |
| 31 | Existing Tier 1 security tests remain passing | `npm test`, `npm run test:api`, `npm run test:phase4b`, `npm run test:tier1` |
| 32 | Phase 5 marketplace functionality remains passing | `npm run test:phase5` (`6 PASSED, 0 FAILED`) |
| Sec 23 | Coordinate navigation deep links & pre/post ACL | `scripts/test-phase6-pooling.ts` `[2],[4]` & `test-browser-roles.ts` `[9]` |
| Sec 24 | Consent live GPS, shop ACL, stale & post-pickup clear | `scripts/test-phase6-pooling.ts` `[4]` & `test-browser-roles.ts` `[9]` |

---

## 4. Captured Phase 6, Phase 5 & Tier 1 Screenshots
Real headless Chromium screenshots generated during `npm run test:browser`:
- `partner-dest-groups.png` (Grouped destination opportunities on `/partner/trips/[id]/matches` showing approximate drop area, `"View Destination"`, `"View Trip Route"`, and masked pre-assignment customer privacy)
- `partner-shop-selection.png` (Shop pickup group selection showing verified shop, `"Go to Shop"`, sticky capacity summary, and live overweight capacity warning banner)
- `partner-accepted-delivery.png` (Accepted Route Pool view on `/partner/route-pools/[id]` showing unlocked customer delivery address, `"Navigate to Shop"`, `"Navigate to Customer"`, `"Open Full Route in Maps"`, corridor map, and active consent-based live GPS sharing)
- `partner-mobile-pooling.png` (`390x844` responsive mobile partner route/delivery checklist with `0px` horizontal overflow)
- `business-partner-tracking.png` (Store-scoped Business Orders view showing live assigned verified partner tracker, `Partner Arrived at Shop` alert, straight-line distance estimate, and interactive map pin)
- `admin-monitoring.png` (Admin Route Pools & Operations Monitor displaying live DB KPI counts and accepted route pool status)
- Prior Phase 5 & Tier 1 screenshots also verified (`customer-home.png`, `customer-search.png`, `customer-product-detail.png`, `customer-cart.png`, `customer-mobile.png`, `partner-pending.png`, `partner-application.png`, `admin-partner-verification.png`, `partner-approved.png`, `business-draft-checklist.png`, `admin-verification-workspace.png`, `business-my-stores.png`, `business-store-switcher.png`, `business-products.png`, `business-inventory.png`, `customer-dashboard.png`, `business-dashboard.png`, `partner-home.png`, `admin-dashboard.png`)
