# WayBasket — Automated Verification & Test Report (Through Phase 2)

**Last Updated:** 2026-12-21  
**Branch:** `feat/waybasket-tier1`  
**Database Test Mode:** MongoDB Replica Set `rs0` (`REQUIRE_DB_TRANSACTIONS=true`, `transactionsSupported: true`)

---

## 1. Phase 2 Failing-First Evidence

Before implementing Phase 2 multi-role authorization, shells, redirects, or migrations, `scripts/test-phase2-roles.ts` ran against the Phase 1 baseline:
- **Failing-Before Baseline:** Exit code `1` (`2 PASSED, 14 FAILED`).
  - Failed checks prior to Phase 2 implementation included: missing `001-multi-role-backfill.ts` migration script, `Customer` permitted or missing dedicated `/api/business/dashboard` & `/api/partner/dashboard` boundaries, missing `POST /api/auth/switch-role`, non-isolated `roles[]`/`activeRole` login payloads, unguarded legacy `/shop/*` & `/traveller/*` redirects, and admin isolation checks.
- **Passing-After Fix:** Exit code `0` (`16 PASSED, 0 FAILED`).

---

## 2. Suite Summary (Run Against Replica Set `rs0`)

| Check / Suite | Command | Exit Code | Result | Notes |
| :--- | :--- | :---: | :--- | :--- |
| TypeScript Check | `npx tsc --noEmit` | `0` | **PASS** | 0 type errors |
| ESLint | `npm run lint` | `0` | **PASS** | 0 errors, 131 non-blocking unused/hook warnings |
| Unit & Domain Suite | `npm test` | `0` | **37 PASSED, 0 FAILED** | Auth, Haversine/MapService fallback, integer paise pricing, order state machine, KYC/locality cap, route matching, cryptographic Delivery OTP |
| HTTP Security & Concurrency Suite (`rs0`) | `npm run test:api` | `0` | **40 PASSED, 0 FAILED** | Verified `transactionsSupported === true`; RBAC, CSRF origin, immediate suspension invalidation, multi-shop ACID rollback, concurrent stock anti-oversell (`2 succeeded, 3 rejected, stock=0`), single-winner route-pool concurrency, `toAdminOrderDTO` OTP privacy, review ownership |
| Phase 2 Multi-Role, Redirect & Migration Suite (`rs0`) | `npm run test:phase2` | `0` | **16 PASSED, 0 FAILED** | Dry-run & idempotent backfill on copied collection (`MODIFIED=3` then `MODIFIED=0`), `ADMIN` escalation blocked across register & switch-role, role switching + token rotation, KYC gate preserved across switch, open-redirect blocking, legacy param/query redirect preservation |
| Playwright Browser Isolation Suite (`rs0`) | `npm run test:browser` | `0` | **7 PASSED, 0 FAILED** | Verified real browser redirects, `403` Access Denied screen, navigation isolation across all 4 shells, multi-role `RoleSwitcher`, mobile Partner KYC gate, Admin isolation, and captured 4 role dashboard screenshots |
| Production Build | `npm run build` | `0` | **PASS** | 30/30 static workers, all App Router pages & APIs compiled |
| Dependency Audit | `npm audit` | `0` | **0 vulnerabilities** | Clean after `mongoose@^9.x` & `semver` upgrades |

---

## 3. Regression Discovery & Fix During Verification
During `rs0` verification after Phase 2 commits, `npm run test:api` caught a regression in `models/User.ts`: static schema defaults (`activeRole: 'CUSTOMER'`, `roles: ['CUSTOMER']`) overrode `role: 'ADMIN'` / `'SHOP'` / `'TRAVELLER'` when legacy callers omitted `roles` and `activeRole` on creation. Updating `UserSchema` defaults to derive dynamically from `this.role` resolved the issue and restored `test:api` to `40 PASSED, 0 FAILED`.

---

## 4. Captured Role Dashboard Screenshots
Real headless Chromium screenshots generated during `npm run test:browser`:
- `customer-dashboard.png` (`WayBasket` customer portal, desktop `1280x800`)
- `business-dashboard.png` (`WayBasket Business` shop workspace, desktop `1280x800`)
- `partner-home.png` (`WayBasket Partner` mobile-first `412x892` layout with KYC warning & bottom nav)
- `admin-dashboard.png` (`WayBasket Admin` platform operations dashboard, desktop `1280x800`)
