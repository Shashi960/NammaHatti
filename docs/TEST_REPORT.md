# WayBasket — Automated Verification & Test Report (Phase 4 Stage A)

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
- **Failing-Before:** `npm run test:phase4` exited `1` before Stage A implementation (`3 PASSED, 18 FAILED`, plus missing Migration `003` — failing on required `consentAccepted` at registration, `DRAFT` initial shop status, checklist submission, `reviewVersion` optimistic concurrency `409`, risk signals, `pendingChanges` staging/review, manual contact verification, `Report This Shop`, active order flagging on suspension, private evidence ACL, and S3 SigV4 adapter).
- **Passing-After:** `npm run test:phase4` exits `0` (`21 PASSED, 0 FAILED`).

> **Phase 4 Test Updates in Earlier Suites:** Public `POST /api/auth/register` payloads in `test-api-security.ts`, `test-phase2-roles.ts`, and `test-phase3-stores.ts` now pass `consentAccepted: true` per Section E; `test-phase3-stores.ts` asserts initial store `DRAFT` status and Phase 4 staged `pendingChanges` behavior (`200`) instead of Phase 3's temporary `403` sensitive-field lock; `test-runner.ts` `[6]` creates an explicit `VERIFIED` `Shop` document for deterministic route-matching verification.

---

## 2. Full Verification Suite Summary (`rs0`)

| Check / Suite | Command | Exit / Counts | Coverage Summary |
| :--- | :--- | :---: | :--- |
| TypeScript Check | `npx tsc --noEmit` | Exit `0` | Zero compiler errors across App Router, services, schemas, models, tests |
| ESLint | `npm run lint` | Exit `0` | `0` errors (`131` pre-existing unused-import/variable warnings) |
| Unit & Domain Suite | `npm test` | `37 PASSED, 0 FAILED` | Auth, MapService fallback, integer paise pricing, state machine, KYC/locality cap, route matching, OTP |
| HTTP Security & Concurrency (`rs0`) | `npm run test:api` | `40 PASSED, 0 FAILED` | RBAC, CSRF, immediate suspension, multi-shop ACID transactions & concurrency, OTP privacy, review DTOs |
| Multi-Role, Redirect & Migration 001 | `npm run test:phase2` | `16 PASSED, 0 FAILED` | Migration 001 dry-run/apply/idempotency, switch-role guards, admin isolation, legacy redirects |
| Multi-Store, Spoofing, Upload, Apply & Migration 002 | `npm run test:phase3` | `24 PASSED, 0 FAILED` | Multi-store registration, independent verification, body/query/header `storeId` spoofing, old `JWT.shopId` session compatibility, staged sensitive edits, historical order archiving, magic-byte image uploads, role applications, Migration 002 idempotency |
| Shop Verification, Trust & Migration 003 | `npm run test:phase4` | `21 PASSED, 0 FAILED` | Legal drafts, `ConsentRecord`, `DRAFT` -> submit checklist, 7-status transitions, `reviewVersion` `409`, risk indicators, manual contact check, `pendingChanges` approve/reject, `Report This Shop`, suspension + order flagging + restore reason, private evidence ACL, S3 SigV4 mock + prod fail-closed, Migration 003 dry-run/apply/idempotency |
| Playwright Browser Suite | `npm run test:browser` | `17 PASSED, 0 FAILED` | Role shell isolation, 0-store onboarding, Add 2nd store, independent `Verified`/`DRAFT` badges, Store Switcher, UI `DRAFT` checklist submit, staged edit in `Edit Store`, Add/Edit Product, Inventory columns, mobile `0px` overflow, Admin Shop Verification Workspace (call verify + reject w/ reason), Customer `Report This Shop` -> Admin Disputes |
| Production Build | `npm run build` | Exit `0` | All static/dynamic routes and API handlers built cleanly |
| Dependency Audit | `npm audit` | `0 vulnerabilities` | Zero known security advisories |

---

## 3. Captured Stage A Screenshots
Real headless Chromium screenshots generated during `npm run test:browser`:
- `business-draft-checklist.png` (Selected `DRAFT` store verification checklist + Draft Shop Agreement consent on `/business/dashboard`)
- `admin-verification-workspace.png` (`/admin/verification` Shop Verification Workspace showing non-conclusive review signals, manual contact verification controls, map, decision actions, and status tabs)
- Prior Phase 2–3 screenshots also refreshed cleanly (`business-my-stores.png`, `business-store-switcher.png`, `business-products.png`, `business-inventory.png`, `customer-dashboard.png`, `business-dashboard.png`, `partner-home.png`, `admin-dashboard.png`)
