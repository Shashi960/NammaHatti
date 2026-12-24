# WayBasket — Automated Verification & Test Report (Phase 9 Stage C)

**Last Updated:** 2026-12-22  
**Branch:** `feat/waybasket-tier1`  
**Database Test Mode:** MongoDB Replica Set `rs0` (`REQUIRE_DB_TRANSACTIONS=true`, `transactionsSupported: true`)

---

## 1. Failing-First Evidence

### Phase 2–7 Baselines
- **Phase 2:** `16 PASSED, 0 FAILED` (failing baseline `2 PASSED, 14 FAILED`).
- **Phase 3:** `24 PASSED, 0 FAILED` (failing baseline `1 PASSED, 21 FAILED`).
- **Phase 4 Stage A:** `21 PASSED, 0 FAILED` (failing baseline `3 PASSED, 18 FAILED`).
- **Phase 4 Stage B:** `24 PASSED, 0 FAILED` (failing baseline blocked unverified applicants from 11 endpoints).
- **Phase 5 (`0dd51e3`):** `6 PASSED, 0 FAILED` (failing baseline `2 PASSED, 4 FAILED`).
- **Phase 6 Acceptance (`2a4d0bf`):** `6 PASSED, 0 FAILED`.
- **Phase 7 Acceptance (`checkpoint-phase7`):** `8 PASSED, 0 FAILED`.

### Phase 8 Failing-First Findings Caught & Fixed During Verification
1. **Concurrent Settlement Snapshot-Isolation Race:** Initial concurrent `POST /api/admin/settlements` requests for `shopEligiblePaise` under `rs0` both succeeded (`201`) under WiredTiger snapshot isolation until an atomic `$inc: { settlementConcurrencySeq: 1 }` lock on the parent `Shop`/`User` record was added inside `runWithTransaction`, producing clean `201` + `409 Conflict`.
2. **Parallel MongoDB Session Error & Schema Alignment in Promos:** Initial `npm run test:phase8` failed on `[2]` (`500`) because `PricingService.isFirstOrderFreeDeliveryEligible` executed `Promise.all` sharing a single `ClientSession` and `PromotionRedemptionModel` required `qualifyingSubtotalPaise`/`originalDeliveryFeePaise`/`subsidyPaise`/`pricingRuleVersion`. Sequentializing session reads and aligning fields brought `[1]`–`[8]` to `9 PASSED, 0 FAILED`.
3. **Shop Net Payable Zero-Default Shadowing:** Visual inspection of `business-finances.png` + `test-browser-roles.ts` `[11]` caught `Order.shopNetPayablePaise: { default: 0 }` shadowing `subtotalPaise - shopCommissionPaise` on non-checkout orders (`₹0.00` instead of `₹142.00`). Removed unsafe defaults and fixed fallback guards across `Order.ts`, `FinancialLedgerService.ts`, and `app/api/business/finances/route.ts`, bringing `npm run test:browser` to `45 PASSED, 0 FAILED`.

> **PIN Secret & Pickup Security Alignment Note:** Pre-existing `next start` test runners supply a distinct `PIN_SECRET` env var, and pickup tests follow genuine Shop Pickup PIN verification (asserting direct `/pickup-stop` bypass returns `403`).

---

## 2. Full Verification Suite Summary (`rs0`)

| Check / Suite | Command | Exit / Counts | Coverage Summary |
| :--- | :--- | :---: | :--- |
| ESLint | `npm run lint` | Exit `0` | Zero errors (`81` pre-existing unused-var/hook warnings) |
| TypeScript Check | `npx tsc --noEmit` | Exit `0` | Zero compiler errors across App Router, services, schemas, models, tests |
| Production Build | `npm run build` | Exit `0` | `39/39` static pages + dynamic/API routes compiled cleanly |
| Unit & Domain Suite | `npm test` | `43 PASSED, 0 FAILED` (Exit `0`) | Auth, MapService fallback, integer paise pricing, state machine, KYC/locality cap, route matching, OTP, balanced ledger invariants, Phase 8 `> ₹100` & Urgent quote math |
| HTTP Security & Concurrency (`rs0`) | `npm run test:api` | `40 PASSED, 0 FAILED` (Exit `0`) | RBAC, CSRF, immediate suspension, multi-shop ACID transactions & concurrency, Shop Pickup PIN handover & `/pickup-stop` bypass guard, OTP privacy, review DTOs |
| Multi-Role, Redirect & Migration 001 | `npm run test:phase2` | `16 PASSED, 0 FAILED` (Exit `0`) | Migration 001 dry-run/apply/idempotency, switch-role guards, admin isolation, legacy redirects |
| Multi-Store, Spoofing, Upload, Apply & Migration 002 | `npm run test:phase3` | `24 PASSED, 0 FAILED` (Exit `0`) | Multi-store registration, verification independence, `storeId` spoofing defense, staged sensitive edits, archive, magic-byte uploads, Migration 002 |
| Shop Verification, Trust & Migration 003 | `npm run test:phase4` | `21 PASSED, 0 FAILED` (Exit `0`) | Legal drafts, `ConsentRecord`, 7-status transitions, `reviewVersion` `409`, risk indicators, `pendingChanges`, S3/R2 SigV4 adapter, Migration 003 |
| Delivery Partner Onboarding & Migration 004 | `npm run test:phase4b` | `24 PASSED, 0 FAILED` (Exit `0`) | Operational gate (`403`), manual identity/contact/18+ checks, staged locality change, Shop Pickup PIN handover, rate limits (`429`), Migration 004 |
| Tier 1 Acceptance Review (`NODE_ENV=production`) | `npm run test:tier1` | `7 PASSED, 0 FAILED` (Exit `0`) | Zero-KYC prod manual approval vs MockKYC block (`403`), route inventory guard (`24` routes), cross-partner & `activeRole` isolation, strict upload allowlist, audit immutability |
| Phase 5 Product-First Marketplace (`$geoNear`) | `npm run test:phase5` | `6 PASSED, 0 FAILED` (Exit `0`) | Verified-only visibility, `$geoNear` + `$facet` pagination, ReDoS defense, filters/sorting, honest availability & ACID multi-store checkout, Migration 005 |
| Phase 6 Destination-Wise Pooling & Live GPS | `npm run test:phase6` | `6 PASSED, 0 FAILED` (Exit `0`) | Eligibility, corridor matching, `lateralDeviationKm` vs `estimatedRoadDetourKm`, pre/post-assign masking, concurrent acceptance/capacity protection (`409`/`400`), consent GPS + Shop Pickup PIN revocation, Migration 006 |
| Phase 7 Order IDs, Dual PINs & Custody (`NODE_ENV=production`) | `npm run test:phase7` | `8 PASSED, 0 FAILED` (Exit `0`) | `PIN_SECRET` fail-closed/rotation, `CustodyEvent` immutability, independent RS QR decoding, `WB-XXXXX` & `PK-...` split capacity protection, scoped Pickup/Delivery PINs, multi-package completion rollup, Admin custody overrides, Migration 007 |
| Phase 8 Finance, Promos, Urgent, Tips, COD & Risk (`rs0`) | `npm run test:phase8` | `10 PASSED, 0 FAILED` (Exit `0`) | Versioned pricing rules (`ruleVersion`), concurrent first-order promo lock, budget race cap & pre-pickup release, strict `> ₹100` excluding tips, multi-shop 101p tip remainder, Urgent partner coverage & non-pooling lock, clean PIN earnings vs unpaid COD tips (`409`), separated COD & discrepancy risk alerts, concurrent manual settlements & historical snapshots, CSV export, Migration 008 |
| Phase 9 Stage A Production Readiness (`rs0`) | `npm run test:phase9a` | `40 PASSED, 0 FAILED` (Exit `0`) | Strict prod secrets/mock/S3/Redis/`rs0` startup guards, Redis fail-closed outage behavior, cross-process RESP2 Redis rate limiting & Maps quota cap across 2 Node child processes, AES-256-GCM encrypted EJSON backup/isolated restore/tamper guard, `/api/health/{live,ready}` probes, CSP/nosniff/XFO headers, structured redacting logger, private upload ACL & orphan cleanup, admin pilot caps + dynamic `serviceableZones`, DTO privacy, draft legal disclaimers |
| Phase 9 Stage B Final Product Improvements (`rs0`) | `npm run test:phase9b` | `21 PASSED, 0 FAILED` (Exit `0`) | Recurring commute templates & explicit activation (`409` duplicate/overlap/concurrent race, `403` suspended/unverified, `400` paused), Product Requests privacy & verified offer handoff into ACID checkout (no auto-payment or unrelated product overwrite), abuse report, Notification dedupe/unread/prefs/PIN redaction, English & Kannada parity & DB persistence, strict PWA SW allowlist & offline fallback, Migration 009 dry-run/apply/idempotency |
| Phase 9 Stage C Controlled Pilot Acceptance (`rs0`) | `npm run test:phase9c` | `7 PASSED, 0 FAILED` (Exit `0`) | Pilot Mode toggles (`customerOrderingEnabled`, `urgentDeliveryEnabled`, `emergencyOrderingPause`), independent shop onboarding, paid `<= ₹100` standard fee & 0% commission on tips, idempotent checkout replay, expired JWT `401`, cross-role admin lock `403`, 15 shell & legal routes non-404 |
| Playwright Browser E2E Suite | `npm run test:browser` | `49 PASSED, 0 FAILED` (Exit `0`) | Role shell isolation, multi-store, verification, Phase 5 discovery & mobile, Phase 6 grouping/tracking/monitor, Phase 7 Partner Pickup PIN + Shop QR Label + Customer Delivery PIN/Timeline + Admin Custody Console, Phase 8 Post-Tip + Cart Urgent/Tips + Partner Mobile Earnings/COD (`390x844`, `0px` overflow) + Business Store Finances (`₹142.00`) + Admin Finances/Risk/Settings, Phase 9 Stage B Kannada switcher + Customer Product Requests (`390x844`, `0px` overflow) + Notification Centre + PWA Manifest/Offline Fallback + Partner Recurring Schedules (`390x844`, `0px` overflow) |
| Dependency Audit | `npm audit` | `0 vulnerabilities` (Exit `0`) | Zero known security advisories |

---

## 3. Phase 7 Coverage Matrix (`scripts/test-phase7-custody.ts` & `scripts/test-browser-roles.ts`)

| Coverage Area | Test Group & Assertion |
| :--- | :--- |
| Public `WB-XXXXX` parent ref & `WB-XXXXX-01`/`-02` child order refs | `test-phase7-custody.ts` `[2]` (`/WB-[A-Z0-9]{5,}/`, `checkoutCode`, `shopOrderCode`) |
| Multi-package shop split (`1..N`) & opaque QR SVG labels without PINs/PII | `test-phase7-custody.ts` `[1],[2]` & `test-browser-roles.ts` `[10]` (`shop-qr-label.png`) |
| Authenticated QR / manual package lookup (`401`/`403` cross-role/cross-store) | `test-phase7-custody.ts` `[2],[3]` (`shopBLookupOnA=403`, `custBLookupOnA=403`, `pBLookupA1=403`) |
| `PIN_SECRET` prod guard, `PIN_SECRET_PREVIOUS` rotation, domain key separation | `test-phase7-custody.ts` `[1]` (`pinMissingThrew`, `pinSameAsJwtThrew`, `rotationWorks`) |
| Strict role PIN confidentiality (zero leak in shop, admin, or cross-partner DTOs) | `test-phase7-custody.ts` `[3],[4]` & `test-browser-roles.ts` `[10]` (`admin-custody-resolution.png`) |
| Direct pickup bypass blocked (`PUT /status PICKED_UP` & `/pickup-stop` -> `403`) | `test-phase7-custody.ts` `[3]` (`bypassStatusRes=403`, `bypassStopRes=403`), `test-api-security.ts` `[3]` |
| Concurrent Pickup PIN scan protection, replay block & tracking end | `test-phase7-custody.ts` `[4]` (`200/409`, `replayPkA2`, `shopATrackAfter.partners.length === 0`) |
| Old Pickup PIN invalidation on rotation / release | `test-phase7-custody.ts` `[4]` (`oldPinBAfterReissue=400`, `newPinBWorks=200`) |
| Hardened Delivery PIN (attempt limits `429`, expiry `400`, multi-pkg completion rollup) | `test-phase7-custody.ts` `[5]` (`orderAAfterPkg1 !== DELIVERED`, `orderAAfterPkg2 === DELIVERED`) |
| Append-only `CustodyEvent` immutability (`updateOne`/`deleteOne` throw) | `test-phase7-custody.ts` `[1]` (`updateBlocked`, `deleteBlocked`) |
| Controlled Admin custody exceptions & PIN rotation with audit logging | `test-phase7-custody.ts` `[6]` (`MARK_DAMAGED`, `ADMIN_RESOLVE_CUSTODY`, `nonAdmin=403`, `reason<10=400`) |
| Migration `007` dry-run/apply/idempotency + plaintext `deliveryOtp` fallback removal | `test-phase7-custody.ts` `[7]` (`ACTUAL_WRITES=0`, zero raw OTPs logged, `rawOtpVerifyAttempt=400`) |

---

## 4. Captured Phase 7 Screenshots

Real headless Chromium screenshots saved in `C:\Users\ADMIN\.gemini\antigravity\brain\cf84eee1-c8e1-4483-8786-d1fd6fae9352\screenshots\`:
- `shop-qr-label.png` — Business Orders printable QR label modal (`PK-...`, `WB-...`, crisp 29x29 SVG QR, opaque `waybasket:pkg:` payload, locality-only drop-off, zero PINs/phones/streets).
- `partner-pickup-pin.png` — Partner Active Route Pool showing route corridor map, consent live GPS status, and scoped 6-digit Pickup PIN.
- `partner-mobile-phase7.png` — Mobile (`390x844`) responsive Partner active route view (`0px` horizontal overflow).
- `shop-verify-pickup.png` — Business Orders showing verified Pickup PIN handover confirmation (`PICKED_UP` package & order state).
- `customer-package-tracking.png` — Customer order tracking (`WB-...`) showing physical Package ID, per-package 6-digit Delivery PIN, and append-only custody timeline.
- `admin-custody-resolution.png` — Admin Orders & Package Custody workspace showing `PIN SECRECY: Strictly Redacted`, attempt counters, append-only 4-event ledger, and controlled exception/PIN rotation form.

---

## 5. Captured Phase 8 Screenshots

Real headless Chromium screenshots saved in `C:\Users\ADMIN\.gemini\antigravity\brain\cf84eee1-c8e1-4483-8786-d1fd6fae9352\screenshots\`:
- `customer-cart-phase8.png` — Customer `/cart` showing Standard / Express / Urgent Dedicated delivery tier (`₹50–₹100 / store`), non-pooled notice, Optional Delivery Partner Tip selector, and server-quoted price summary without fabricated taxes.
- `partner-earnings-mobile.png` — Mobile (`390x844`, `0px` horizontal overflow) Partner `/partner/earnings` dashboard showing recognized earnings (`₹48.00 = ₹28.00 base + ₹20.00 tips`), `COD CASH HELD / OWED (₹213.00)`, and recorded `CASH_COLLECTED` reconciliation row.
- `business-finances.png` — Store-scoped `/business/finances` dashboard showing `GROSS ORDER SALES (₹300.00)`, `COMMISSION DEDUCTED (₹8.00)`, `NET PAYABLE BALANCE (₹142.00)`, and order financial table.
- `admin-finances.png` — Admin `/admin/finances` workspace displaying GMV, Platform Revenue, Payables Remaining (Shops vs. Partners & Tips), Pending COD Held, Manual Settlement Batch creator, COD Reconciliation tab, Append-Only Ledger tab, and Export Ledger CSV.
- `admin-risk-alerts.png` — Admin `/admin/risk-alerts` informational signal scanner and review workflow.
- `admin-pricing-settings.png` — Admin `/admin/settings` versioned pricing (`v1`), Urgent delivery bounds, promotion toggles/budget caps, and tip suggestions console.

### Phase 9 Stage B Scenario-to-Test Coverage Matrix
| Scenario | Automated Test Coverage |
| :--- | :--- |
| Verified partner recurring schedule creation (`autoAcceptEnabled=false`) | `test-phase9b-stageb.ts` `[1]` & `test-browser-roles.ts` `[12]` (`partner-schedules.png`) |
| Unauthorized schedule creation (Customer / Pending partner blocked `403`) | `test-phase9b-stageb.ts` `[2]` |
| Duplicate trip (`409`) & overlapping time-window (`409`) prevention | `test-phase9b-stageb.ts` `[3a]`, `[3b]` |
| Schedule pause/expiry (`400`) & suspended partner activation rejection (`403`) | `test-phase9b-stageb.ts` `[1b]`, `[4]` |
| Product request creation & customer PII masking in shop view | `test-phase9b-stageb.ts` `[5a]`, `[5b]` & `test-browser-roles.ts` `[12]` (`customer-requests-mobile.png`) |
| Verified shop offer creation (`201`) & unverified offer rejection (`403`) | `test-phase9b-stageb.ts` `[6]` |
| Expired offer rejection (`400`) & cart handoff without auto-payment | `test-phase9b-stageb.ts` `[7]`, `[8]`, `[9]` |
| Request cancellation & abuse reporting (`ProblemReport`) | `test-phase9b-stageb.ts` `[10]` |
| Notification unread count, deduplication, preferences & PIN redaction | `test-phase9b-stageb.ts` `[11]`, `[12]` & `test-browser-roles.ts` `[12]` (`notifications-centre.png`) |
| English & Kannada dictionary parity, persistence & `<html lang="kn">` UI | `test-phase9b-stageb.ts` `[13a]`, `[13b]` & `test-browser-roles.ts` `[12]` (`kannada-ui.png`) |
| PWA standalone manifest, strict SW allowlist & offline financial/PIN block | `test-phase9b-stageb.ts` `[14]`, `[15]` & `test-browser-roles.ts` `[12]` |
| Migration 009 dry-run (`0` writes), apply & repeat idempotency | `test-phase9b-stageb.ts` `[16]` |

### Phase 9 Stage A Failing-First Fixes Caught During Verification
1. **Production Compatibility & Optional `PIN_SECRET` Alignment:** Added `instrumentation.ts` startup hook and aligned `validateProductionEnvironment()` so strict `https://` non-local production enforces separated `PIN_SECRET` (`>= 32` chars, distinct from `JWT_SECRET`), `STORAGE_DRIVER=s3`, `REQUIRE_DB_TRANSACTIONS=true`, and `REDIS_URL`, while local `NODE_ENV=production` + `ALLOW_HTTP_LOCAL=true` test harnesses cleanly continue to operate.
2. **Orphan Cleanup Mongoose `timestamps: true` Discovery:** Backdating `UploadAsset.createdAt` via Mongoose `updateOne` left `createdAt` unchanged due to schema immutable timestamps; verified using native `.collection.updateOne` and proved dry-run vs `--apply` cleanup deletes orphan files and records (`freedBytes` logged).
3. **RESP2 Argument & Backup CLI Flag Alignment:** Fixed cross-process `tsx -e` argv slicing, `db-restore.ts --from=` argument alignment in `test-phase9a-readiness.ts`, and Mongoose `connectDB()` fast-path reuse of an active existing connection in unit tests.




---

## Phase 12 & Universal Catalog Extension Test Summary (`rs0`, `REQUIRE_DB_TRANSACTIONS=true`)
- `npm run test:phase12` (`scripts/test-phase12.ts`): **8 passed, 0 failed** (80-scenario master catalog, templates, CSV, scale 500/1000/5000, and concurrent duplicate protection).
- `npm run test:universal` (`scripts/test-universal-catalog.ts`): **7 passed, 0 failed** (45-scenario dynamic category/attribute engine, variants, category filters, safe schema evolution, checkout stock decrement, 5,000-item dynamic filter latency `19ms`).
- `scripts/test-phase12-browser.ts` & `scripts/test-universal-browser.ts`: Captured all Phase 12 and Universal Catalog screenshots across Admin, Shop Owner, Customer filters, and Mobile EN/KN views.


## Phase 13 Extension — Assisted Shopping Acceptance Run
- **Commit / Branch:** `feat/nammapete-assisted-shopping` (post-`abca725` audit fixes)
- **Checks:** `tsc --noEmit` (0 errors), `npm run lint` (0 errors, 87 warnings), `npm run build` (60/60 routes), `npm audit` (0 vulnerabilities).
- **All 27 `package.json` test suites under `rs0` (`REQUIRE_DB_TRANSACTIONS=true`):** All exited `0`, including `test:assisted` (**7 passed, 0 failed**).
- **Migration 015 (`015-phase13-assisted-shopping.ts`):** Dry-run, `--apply`, and idempotent re-execution verified on isolated `rs0` database.
