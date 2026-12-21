# WayBasket — Production & Pilot Readiness Report (Phase 3 Status)

**Report Date:** 2026-12-21  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase2` -> Phase 3)  
**Pilot Gate Status:** **NOT YET READY FOR PUBLIC PILOT OR STAGING SHOP REGISTRATION** — Phases 0–3 of Tier 1 are complete; **Phase 4 plus mandatory staging prerequisites below are still required**.

---

## 1. Implementation Status Matrix

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Phase 0: Audit & Restructuring Plan** | **Implemented** | `docs/SECURITY_AUDIT.md`, `docs/FEATURE_RESTRUCTURING_PLAN.md` |
| **Phase 1: Security & ACID Integrity** | **Implemented** | Public `ADMIN` blocked, server-authoritative checkout pricing & integer paise, ACID stock transactions (`rs0`), single-use cancellation restoration, strict DTO allowlists, `toAdminOrderDTO` OTP stripped, `mongoose` + `semver` patched (`0` vulnerabilities) |
| **Phase 2: Multi-Role Auth & 4 Shells** | **Implemented** | `roles[]` & `activeRole`, `POST /api/auth/switch-role`, idempotent `001-multi-role-backfill.ts`, `CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell`, server-side `requirePageRole`, legacy redirects + open-redirect protection |
| **Phase 3: Multi-Store Ownership & Shop Onboarding** | **Implemented** | Authoritative `Shop.ownerId`, operational `User.shopId`/`JWT.shopId` removed, `authorizeBusinessStoreAccess()` spoofing checks, Store Switcher, My Stores, Add New Store, Edit Store (with verified sensitive field locks), Store-scoped Products (archive on historical orders) & Inventory (`reservedStock`), locality-masked `toShopOrderDTO`, magic-byte validated `/api/uploads` (dev local storage), `/api/auth/apply-role`, idempotent `002-multi-store-ownership.ts` |
| **Phase 4: Expanded Verification & Monitoring** | **Not Yet Started** | Staged shop `pendingChanges` re-review, `DRAFT`/`UNDER_REVIEW`/`ADDITIONAL_INFORMATION_REQUIRED` statuses, admin red flags, optimistic concurrency locking |
| **Tier 2–3 (Phases 5–9)** | **Not Yet Started** | `$geoNear` pagination totals, route-corridor geometry, Pickup PIN + package custody ledger, FinancialLedger, live Google Maps / Razorpay / KYC / S3-R2 / Email-SMS-Push adapters |

---

## 2. Database Migrations

1. **Migration 001 (`scripts/migrations/001-multi-role-backfill.ts`):** Multi-role `roles[]` & `activeRole` backfill (verified dry-run & idempotent `--apply`).
2. **Migration 002 (`scripts/migrations/002-multi-store-ownership.ts`):** Multi-store `'SHOP'` role backfill + `{ ownerId: 1, createdAt: -1 }` and `{ ownerId: 1, verificationStatus: 1 }` indexes, orphan/conflict reporting without guessing (`MODIFIED_USERS=1` then `MODIFIED_USERS=0` idempotency verified).

---

## 3. Mandatory Blockers & Prerequisites Before First Staging / Pilot Deployment

1. **Mandatory Prerequisite for First Staging Deployment — Legacy Plaintext `deliveryOtp` Fallback Removal (`MED-06`):**
   - `lib/dto.ts` and `app/api/orders/[id]/verify-otp/route.ts` retain legacy plaintext `deliveryOtp` read fallback until an approved OTP data migration backfills/expires old orders. Removal is a **mandatory prerequisite before the first staging deployment**.
2. **Phase 4 Completion Required Before Public Shop Registration:**
   - Expanded verification lifecycle statuses, `pendingChanges` re-review staging for verified stores (replacing Phase 3's sensitive-field edit lock), admin review red flags, and concurrent-admin optimistic locking (`HIGH-05`).
3. **Production Infrastructure & Storage Requirements:**
   - **Database:** MongoDB replica set (`rs0`) with `REQUIRE_DB_TRANSACTIONS=true`.
   - **Media Storage:** Local disk storage (`storage/uploads/`) is strictly for development/local verification (`ALLOW_LOCAL_UPLOADS` / `ALLOW_HTTP_LOCAL`); production deployments must configure cloud object storage (S3 / Cloudflare R2 in Phase 9), otherwise uploads fail closed with `501`.
4. **Remaining Tier 2–3 Open Items:**
   - `HIGH-03` (Pickup PIN & package custody — Phase 7), `HIGH-07` (corridor route matching & duplicate OPEN pool prevention — Phase 6), `MED-02` (`$geoNear` pre-pagination filters — Phase 5), `MED-04` (dev-only static `JWT_SECRET` fallback outside prod).
