# WayBasket — Production & Pilot Readiness Report (Phase 2 Status)

**Report Date:** 2026-12-21  
**Current Branch:** `feat/waybasket-tier1` (`checkpoint-phase1` -> Phase 2)  
**Pilot Gate Status:** **NOT YET READY FOR PUBLIC PILOT OR STAGING SHOP REGISTRATION** — Phases 0, 1, and 2 of Tier 1 are complete; **Phases 3 and 4 plus mandatory staging prerequisites below are still required**.

---

## 1. Implementation Status Matrix

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Phase 0: Repository Audit & Restructuring Plan** | **Implemented** | `docs/SECURITY_AUDIT.md`, `docs/FEATURE_RESTRUCTURING_PLAN.md` |
| **Phase 1: Core Security & ACID Data Integrity** | **Implemented** | Public `ADMIN` blocked, server-authoritative checkout pricing & integer paise, ACID multi-shop stock transactions (`rs0`), single-use stock restoration, strict DTO allowlists, `toAdminOrderDTO` OTP stripped, `mongoose` + `semver` patched (`0` npm audit advisories) |
| **Phase 2: Multi-Role Auth & 4 Isolated Shells** | **Implemented** | `roles[]` & `activeRole`, `POST /api/auth/switch-role`, idempotent `001-multi-role-backfill.ts`, `CustomerShell` (`/customer/*`), `BusinessShell` (`/business/*`), `PartnerShell` (`/partner/*`), `AdminShell` (`/admin/*`), server-side `requirePageRole`, legacy redirects + open-redirect protection |
| **Phase 3: Multi-Store `ownerId` Architecture** | **Not Yet Started** | Single `User.shopId` remains until Phase 3 migration & UI |
| **Phase 4: Expanded Verification & Monitoring** | **Not Yet Started** | Staged shop edit re-review, full `DRAFT`/`UNDER_REVIEW`/`ADDITIONAL_INFORMATION_REQUIRED` statuses, admin red flags |
| **Tier 2–3 (Phases 5–9)** | **Not Yet Started** | `$geoNear` pagination totals, route-corridor geometry, Pickup PIN + package custody ledger, FinancialLedger, real payment/KYC/object-storage/notification adapters |

---

## 2. Database Migrations

1. **Migration 001 (`scripts/migrations/001-multi-role-backfill.ts`):**
   - Backfills `roles[]` and `activeRole` on `users` without touching `passwordHash`, `status`, `shopId`, orders, or shops.
   - Tested on an isolated copy collection (`MODIFIED=3` first run, `MODIFIED=0` repeat run) and dry-run verified on local development DB (`SCANNED=6 ELIGIBLE=6 MODIFIED=0`).
   - Documented rollback instructions live in `docs/MIGRATIONS.md`.

---

## 3. Mandatory Blockers & Prerequisites Before First Staging / Pilot Deployment

1. **Mandatory Prerequisite for First Staging Deployment — Legacy Plaintext `deliveryOtp` Fallback Removal (`MED-06`):**
   - `lib/dto.ts` and `app/api/orders/[id]/verify-otp/route.ts` intentionally retain legacy plaintext `deliveryOtp` fallback reads for pre-Phase-1 records. A dedicated idempotent OTP migration script must backfill/expire legacy plaintext records and the plaintext fallback **must be removed before the first staging deployment**.
2. **Tier 1 Completion Required (Phases 3–4):**
   - Decouple single `User.shopId` into multi-store `Shop.ownerId` ownership (Phase 3) and implement staged re-review, duplicate/red-flag detection, optimistic admin concurrency locking, and expanded verification statuses (Phase 4).
3. **Production MongoDB Replica Set (`rs0`):**
   - Production & staging must run a replica-set MongoDB cluster (`REQUIRE_DB_TRANSACTIONS=true`). Running standalone MongoDB without `rs0` disables ACID multi-shop transactions.
4. **Remaining Non-Phase-2 Open Security/Performance Items:**
   - `HIGH-03` (Pickup PIN & package chain of custody — Phase 7)
   - `HIGH-04` (`User.shopId` multi-store limitation — Phase 3)
   - `HIGH-05` (Immediate overwrite on approved shop edits + incomplete review statuses — Phase 4)
   - `HIGH-07` (Overlapping `OPEN` route pools & corridor geometry matching — Phase 6)
   - `MED-02` (`$geoNear` pre-pagination filtering — Phase 5)
   - `MED-04` (Static dev fallback in `lib/config.ts` outside production runtime; production already fails closed on missing/weak `JWT_SECRET`)
5. **External Integrations Status:**
   - Google Maps Platform: Code supports real browser/server keys when configured; runs with OpenStreetMap/Haversine estimate fallback locally (`ALLOW_MOCK_INTEGRATIONS=true`).
   - Payments & KYC: Development/demo adapters only; real Razorpay/KYC/S3/R2/SMS/Push remain disabled until credentials and user approval are provided.

---

## 4. Infrastructure & Deployment Baseline

- **Runtime:** Node.js + Next.js 16 (`next build` / `next start`) with React `18.3.1`.
- **Database:** MongoDB replica set (`rs0`) with `2dsphere` geospatial indexes.
- **Required Production Env Vars:** Strong `JWT_SECRET` (minimum 32 chars, startup fails if missing/placeholder), `MONGODB_URI`, optional `OTP_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `REQUIRE_DB_TRANSACTIONS=true`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_API_KEY`.
- **Deployment Gate:** Do NOT deploy publicly or enable live shop registration until Phases 3–4 are complete, tests pass, and explicit owner approval is granted.
