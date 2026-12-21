# WayBasket — Production & Pilot Readiness Report (Phase 4 Stage A Status)

**Report Date:** 2026-12-21  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase3` -> Phase 4 Stage A)  
**Pilot Gate Status:** **NOT YET READY FOR PUBLIC PILOT** — Phase 4 **Stage A** (Shop Verification & Onboarding) is complete; **Stage B (Delivery Partner Onboarding) plus the mandatory staging blockers below remain required**.

---

## 1. Implementation Status Matrix

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Phase 0: Audit & Restructuring Plan** | **Implemented** | `docs/SECURITY_AUDIT.md`, `docs/FEATURE_RESTRUCTURING_PLAN.md` |
| **Phase 1: Security & ACID Integrity** | **Implemented** | Public `ADMIN` blocked, server-authoritative checkout pricing & integer paise, ACID stock transactions (`rs0`), single-use cancellation restoration, strict DTO allowlists, `toAdminOrderDTO` OTP stripped, `mongoose` + `semver` patched (`0` vulnerabilities) |
| **Phase 2: Multi-Role Auth & 4 Shells** | **Implemented** | `roles[]` & `activeRole`, `POST /api/auth/switch-role`, idempotent `001-multi-role-backfill.ts`, `CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell`, server-side `requirePageRole`, legacy redirects + open-redirect protection |
| **Phase 3: Multi-Store Ownership & Shop Onboarding** | **Implemented** | Authoritative `Shop.ownerId`, operational `User.shopId`/`JWT.shopId` removed, `authorizeBusinessStoreAccess()` spoofing checks, Store Switcher, My Stores, Add New Store, Edit Store, Store-scoped Products & Inventory, locality-masked `toShopOrderDTO`, `/api/uploads`, `/api/auth/apply-role`, idempotent `002-multi-store-ownership.ts` |
| **Phase 4 Stage A: Shop Verification & Trust** | **Implemented** | 7-status shop lifecycle (`DRAFT`, `PENDING_VERIFICATION`, `UNDER_REVIEW`, `ADDITIONAL_INFORMATION_REQUIRED`, `VERIFIED`, `REJECTED`, `SUSPENDED`), required checklist + `ConsentRecord` submission (`/terms`, `/privacy`, `/shop-agreement` marked `DRAFT`), central `PUBLIC_VERIFIED_SHOP_FILTER`, `pendingChanges` staged re-review, manual phone/visit contact verify, non-conclusive risk indicators, optimistic `reviewVersion` CAS (`409`), append-only `AdminAction`, shop suspension active-order flagging, private evidence ACL (`UploadAsset`), S3/R2 SigV4 adapter (`STORAGE_DRIVER=local\|s3`, fail-closed in prod), `Report This Shop`, `003-verification-lifecycle.ts` |
| **Phase 4 Stage B: Delivery Partner Onboarding** | **Pending `"continue"`** | 6-status partner lifecycle, full partner registration fields (without storing raw Aadhaar/licence docs), Admin Partner Verification workspace, partner locality change approvals & suspension handling |
| **Tier 2–3 (Phases 5–9)** | **Not Yet Started** | `$geoNear` pagination totals, route-corridor geometry, Pickup PIN + package custody ledger, FinancialLedger, live Google Maps / Razorpay / KYC / Email-SMS-Push adapters |

---

## 2. Database Migrations

1. **Migration 001 (`scripts/migrations/001-multi-role-backfill.ts`):** Multi-role `roles[]` & `activeRole` backfill (verified dry-run & idempotent `--apply`).
2. **Migration 002 (`scripts/migrations/002-multi-store-ownership.ts`):** Multi-store `'SHOP'` role backfill + `{ ownerId: 1, createdAt: -1 }` and `{ ownerId: 1, verificationStatus: 1 }` indexes, orphan/conflict reporting.
3. **Migration 003 (`scripts/migrations/003-verification-lifecycle.ts`):** Normalizes legacy `PENDING` shops -> `PENDING_VERIFICATION` without auto-approval, backfills `reviewVersion: 0`, `submissionAttempts: 0`, `contactVerified: false`, `pendingChanges: null`, `verificationHistory: []` (Stage B will add partner KYC/locality migration coverage).

---

## 3. Mandatory Blockers & Prerequisites Before First Staging / Pilot Deployment

1. **Phase 4 Stage B Completion:** Delivery Partner onboarding, KYC metadata lifecycle, Admin partner verification workspace, and locality change UI/enforcement remain pending Stage B execution.
2. **Mandatory Staging Prerequisite — Legacy Plaintext `deliveryOtp` Fallback Removal (`MED-06`):** `lib/dto.ts` and `app/api/orders/[id]/verify-otp/route.ts` retain legacy plaintext `deliveryOtp` read fallback until an approved OTP data migration backfills/expires old orders. Removal is a **mandatory prerequisite before the first staging deployment**.
3. **Legal Review Required:** `/terms`, `/privacy`, and `/shop-agreement` contain `DRAFT` placeholder legal copy and must be replaced with counsel-reviewed legal text prior to public pilot launch.
4. **Cloudflare R2 / AWS S3 Credentials in Production (`STORAGE_DRIVER=s3`):** `lib/uploads.ts` implements pure-Node AWS SigV4 `PUT`/`GET` against S3/R2 buckets and fails closed (`501`) in unconfigured production unless `STORAGE_S3_*` credentials are provisioned (never rely on local filesystem uploads in production).
5. **Production Infrastructure:** MongoDB replica set (`rs0`) with `REQUIRE_DB_TRANSACTIONS=true`; Google Maps Platform API keys configured in `.env`.
6. **Remaining Tier 2–3 Open Items:** `HIGH-03` (Pickup PIN & custody — Phase 7), `HIGH-07` (corridor route matching — Phase 6), `MED-02` (`$geoNear` pagination — Phase 5), `MED-04` (dev static `JWT_SECRET` fallback outside prod).
