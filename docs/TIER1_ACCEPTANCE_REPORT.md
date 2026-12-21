# WayBasket — Tier 1 Final Acceptance Review Report

**Review Baseline Tag:** `checkpoint-phase4b` (`d44037e`)  
**Branch:** `feat/waybasket-tier1`  
**Acceptance Scope:** Phases 0–4 (Security Foundations, Multi-Role Auth & 4 Role Shells, Multi-Store Ownership, Shop Onboarding, and Manual Pilot Delivery Partner Onboarding). Phases 5–9 remain out of scope and unstarted.

---

## 1. Confirmed Review Findings & Surgical Resolutions

| ID | Finding Discovered on `d44037e` | Severity | Fix Commit | Resolution Verified |
| :--- | :--- | :---: | :---: | :--- |
| **T1-01** | `authorizeOperationalDeliveryPartner()` & `RouteMatchingService` blocked legacy mock KYC in prod only when BOTH `legacyKyc?.providerName === 'MockKYCProvider'` and `profile.isDevelopmentMockVerification === true` held simultaneously; a profile with `isDevelopmentMockVerification: true` and no `KYCVerification` record returned HTTP `200` in prod | **HIGH** | `cd517a9` | Added shared `isMockVerificationBlockedInProduction()` across `lib/partnerVerification.ts`, `lib/partnerAuth.ts`, `lib/auth.ts`, and `services/RouteMatchingService.ts`; blocks any mock-flagged profile or unreviewed `MockKYCProvider` in prod (`403`) while allowing zero-KYC manually approved partners (`200`) |
| **T1-02** | Operational routes (`/api/orders/[id]/verify-otp`, `/api/traveller/trips`, `/api/traveller/trips/[id]/matches`, `/api/traveller/route-pools`, `/api/traveller/route-pools/[id]/pickup-stop`) checked `session.role` instead of `session.activeRole`; multi-role users (`role='CUSTOMER'`, `activeRole='TRAVELLER'`) could diverge on ownership checks; `acceptRoutePool` did not pre-guard existing `travellerId` before lock | **HIGH** | `cd517a9` | Standardized `session.activeRole` across all operational/shared routes, enforced active-role DTO selection on `GET /api/orders` & `GET /api/orders/[id]`, and pre-guarded `RoutePoolModel.findOneAndUpdate` against claiming another partner's trip-owned `OPEN` pool |
| **T1-03** | `POST /api/uploads` still allowed `partner_evidence` for partners ("vehicle carrying photo / address proof"), fell back silently from invalid `purpose` strings (e.g. `vehicle_photo`, `unknown`) to `store_asset`, allowed non-empty `supportingEvidenceUrls` on partner applications/locality changes, and lacked Aadhaar/PAN regex checks in text fields | **MEDIUM** | `9ed8a1b` | Replaced fallback with strict per-role allowlist (`ALLOWED_UPLOAD_PURPOSES_BY_ROLE`: `TRAVELLER` -> `['partner_profile']` only; `SHOP` -> `['store_asset']` only; `ADMIN` -> `['store_asset', 'partner_profile']`), disabled `partner_evidence` & `vehicle_photo` (`400`), added `findDisallowedSensitivePatterns()`, removed `partner_evidence` upload UI from `/partner/verification`, and clarified LIVE-only unrecorded video check wording |
| **T1-04** | `scripts/migrations/004-partner-verification-lifecycle.ts` logged `MODIFIED_PROFILES=` during `DRY_RUN` rather than distinguishing proposed counts from actual DB writes | **LOW** | `a5d1aee` | Dry-run now outputs `PROPOSED_PROFILES=… PROPOSED_KYC=… PROPOSED_LOCALITIES=… ACTUAL_WRITES=0` cleanly separate from `APPLIED_*` on `--apply` |

---

## 2. Manual Verification Compatibility in Production (`Item 1` & `7A`)

- Verified in `npm run test:tier1` (`[A]`) against a live `next start` server running with `NODE_ENV=production`, `ALLOW_MOCK_INTEGRATIONS=false` (overriding dev `.env.local`), and active production `getJwtSecretString()` validation:
  1. **Zero-KYC Manually Verified Partner (`pNoKyc`):** Registered with all `KYCVerification` records explicitly deleted (`KYCVerificationModel.findOne() === null`). After admin recorded manual checks (`IN_PERSON` / `VIDEO_CHECK`, `PHONE_CALL` / `IN_PERSON_VISIT`, `age18PlusConfirmed`, `approveLocality`) and transitioned to `VERIFIED`, the partner succeeded across `POST /api/traveller/trips` (`200`), `GET /api/traveller/trips/[id]/matches` (`200`, matching verified order), `POST /api/traveller/route-pools` (`200`), `GET /api/traveller/route-pools` (`200`), and `GET /api/orders` (`200`).
  2. **Mock-Only Partner (`pMockOnly`) & Legacy Mock Profile (`pLegacyMock`):** A partner holding only a `MockKYCProvider` `VERIFIED` record (no manual approval) and a `VERIFIED` profile flagged `isDevelopmentMockVerification: true` were both blocked with **HTTP `403`** across operational routes.
  3. **Incomplete Manual Checks Guard:** Attempting `VERIFIED` while missing any of identity check, contact verification, 18+ confirmation, approved locality, agreement consent, or motorized vehicle/DL manual check returns HTTP `400` (`missingChecks[]`) and blocks `authorizeOperationalDeliveryPartner()` (`403`).

---

## 3. Complete Endpoint Authorization Matrix (`Item 2`, `7B`, `7C`)

An automated directory walk (`scripts/test-tier1-acceptance.ts` `[C]`) enumerates every `route.ts` under `app/api/traveller`, `app/api/partner`, and `app/api/orders` (14 route files total) and **fails the suite** if any new file is added without an entry in `EXPECTED_ROUTE_MATRIX` or without calling `authorizeOperationalDeliveryPartner()` (for operational endpoints) / `requireAuthenticatedRequest()`.

| API Path | HTTP Method(s) | Classification | Pending | Rejected | Suspended | Approved (Own) | Cross-Partner Ownership (`B -> A` / Unassigned) | Customer & Shop Shared Access | Test File & Identifier |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `/api/partner/dashboard` | `GET` | Operational Dashboard (`authorizeOperationalDeliveryPartner`) | `200` (`trips=[]`, `routePools=[]`, no addresses) | `200` (`trips=[]`, `routePools=[]`, no addresses) | `200` (`trips=[]`, `routePools=[]`, `SUSPENDED`) | `200` (own trips/pools only) | Filtered strictly by `travellerId === session.userId` | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[2]`, `[4]`; `test-phase2` `[3]` |
| `/api/traveller/trips` | `GET`, `POST` | Operational (`authorizeOperationalDeliveryPartner`) | `403` | `403` | `403` | `200` | `GET` returns `0` of Partner A's trips | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[2]`, `[3]`; `test-tier1` `[A]`, `[B]`; `test-api` `[3]` |
| `/api/traveller/trips/[id]/matches` | `GET` | Operational (`authorizeOperationalDeliveryPartner`) | `403` | `403` | `403` | `200` | `403` (Partner B on Partner A's trip) | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[2]`, `[3]`; `test-tier1` `[A]`, `[B]` |
| `/api/traveller/route-pools` | `GET`, `POST` | Operational (`authorizeOperationalDeliveryPartner`) | `403` | `403` | `403` | `200` | `GET` omits A's pools; `POST` with A's `tripId` -> `403` | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[2]`, `[3]`; `test-tier1` `[B]`; `test-api` `[3]` |
| `/api/traveller/route-pools/[id]/accept` | `POST` | Operational (`authorizeOperationalDeliveryPartner` + atomic lock) | `403` | `403` | `403` | `200` (loser `409`) | `403` (Partner B on Partner A's `OPEN` trip pool) | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[2]`, `[3]`; `test-tier1` `[B]`; `test-api` `[3]` |
| `/api/traveller/route-pools/[id]/pickup-stop` | `POST` | Operational (`authorizeOperationalDeliveryPartner`) | `403` | `403` | `403` | `200` (repeat `409`) | `403` (Partner B on Partner A's pool) | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[2]`, `[3]`; `test-tier1` `[B]`; `test-api` `[3]` |
| `/api/orders` | `GET` | Shared Operational (`authorizeOperationalDeliveryPartner` for `TRAVELLER`) | `403` | `403` | `403` | `200` (assigned orders, `toTravellerOrderDTO`) | Returns `0` unassigned/Partner A orders (`count=0`) | Customer `200` (own orders + OTP); Shop `200` (own store orders, masked) | `test-phase4b` `[2]`; `test-tier1` `[B]` |
| `/api/orders/[id]` | `GET` | Shared Operational (`authorizeOperationalDeliveryPartner` for `TRAVELLER`) | `403` | `403` | `403` | `200` (assigned only, no OTP) | `403` (Partner A's or unassigned order) | Customer `200` (sees OTP); Shop `200` (locality-only, no phone/OTP) | `test-phase4b` `[2]`, `[3]`; `test-tier1` `[B]`; `test-api` `[3]` |
| `/api/orders/[id]/status` | `PUT` | Shared Operational (`authorizeOperationalDeliveryPartner` for `TRAVELLER`) | `403` | `403` | `403` | `200` (`PICKED_UP` / `OUT_FOR_DELIVERY`) | `403` (Partner B on Partner A's order) | Customer `CANCEL`/`DISPUTED` `200`; Shop `CONFIRM`/`PREP`/`READY` `200` | `test-phase4b` `[2]`; `test-tier1` `[B]` |
| `/api/orders/[id]/verify-otp` | `POST` | Operational (`authorizeOperationalDeliveryPartner`) | `403` | `403` | `403` | `200` (once, `409` replay) | `403` (Partner B on Partner A's order, incl multi-role) | `403` (`CUSTOMER` & `SHOP` blocked) | `test-phase4b` `[2]`, `[4]`; `test-tier1` `[B]`; `test-api` `[3]` |
| `/api/partner/application` | `GET`, `PUT` | Onboarding (`requireAuthenticatedRequest(['TRAVELLER'])`) | `200` (admin fields locked) | `200` | `403` (`PUT`) | `200` (re-clears motorised checks on vehicle change) | Scoped strictly by `partnerId = session.userId` | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[1]`; `test-tier1` `[D]`, `[E/F]` |
| `/api/partner/application/submit` | `POST` | Onboarding (`requireAuthenticatedRequest(['TRAVELLER'])`) | `400` (already pending) | `200` (resubmit w/ rate limit `429`) | `400` | `400` | Scoped strictly by `partnerId = session.userId` | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[1]`, `[4]` |
| `/api/traveller/locality` | `GET`, `POST` | Locality Staging (`requireAuthenticatedRequest(['TRAVELLER','ADMIN'])`) | `200` | `200` | `403` (`POST`) | `200` (writes `pendingChange`, preserves active locality) | Scoped strictly by `partnerId = session.userId` | `403` (`CUSTOMER` / `SHOP`) | `test-phase4b` `[4]`; `test-api` `[3]` |
| `/api/traveller/kyc` | `GET`, `POST` | Legacy Onboarding Compat (`requireAuthenticatedRequest(['TRAVELLER','ADMIN'])`) | `POST` disabled in prod (`503`), creates `PENDING_VERIFICATION` only in dev | Never grants `VERIFIED` | Never grants `VERIFIED` | Never overrides Stage B approval | Scoped strictly by `partnerId = session.userId` | `403` (`CUSTOMER` / `SHOP`) | Checked via `test-tier1` `[C]` |

---

## 4. Privacy, Data Minimization & Upload Controls (`Item 3`, `7D`, `7E`)

- **Upload Categories & Server Allowlist (`app/api/uploads/route.ts`):**
  - Previously existing upload purposes: `store_asset` (Shop), `partner_profile` (Partner), `partner_evidence` (Partner).
  - **Enforced Pilot Allowlist (`ALLOWED_UPLOAD_PURPOSES_BY_ROLE`):**
    - `TRAVELLER`: **`['partner_profile']` ONLY**. `partner_evidence`, `vehicle_photo`, `id_document`, `video_recording`, and unknown purposes are explicitly rejected with HTTP `400`. Submitting `store_asset` as `TRAVELLER` returns HTTP `403`.
    - `SHOP`: `['store_asset']` ONLY.
    - `ADMIN`: `['store_asset', 'partner_profile']`.
  - Non-empty `supportingEvidenceUrls` payloads in `PUT /api/partner/application` and `POST /api/traveller/locality` are rejected with HTTP `400`.
- **Prohibited Identifiers & Fields:**
  - Rejected in keys & content (`schemas/index.ts`, `app/api/partner/application/route.ts`, `app/api/admin/partners/[id]/verify-checks/route.ts`): Aadhaar numbers (including 12-digit patterns in text fields), PAN numbers (including `[A-Z]{5}\d{4}[A-Z]` patterns), driving licence numbers, vehicle registration/RC numbers, dates of birth, emergency contacts, vehicle/number-plate photos, ID document scans, and video recordings.
- **Live-Only Video Check (`7E`):**
  - Clarified across `/partner/verification`, `/partner-agreement`, `AdminPartnerVerificationTab`, and `/api/admin/partners/[id]/verify-checks`: `VIDEO_CHECK` is a **LIVE video call only** — no video/audio is recorded or stored, and no ID screenshots or video files can be uploaded.
- **Limitations of Automated Image Validation & Manual Admin Rejection Procedure:**
  - Automated upload guards inspect binary magic bytes (PNG/JPEG/WebP), maximum byte size (`2 MB`), explicit per-role `purpose` allowlist, random server filenames, non-executable serving (`X-Content-Type-Options: nosniff`, sandbox CSP), and blocked filename/metadata tokens (`aadhaar`, `pan_card`, `dl_`, `rc_`, `number_plate`, `vehicle_photo`, `id_screenshot`, `video_call`).
  - **Inherent Limitation:** Without heavy OCR/computer-vision models, binary image validation cannot inspect pixels inside an uploaded JPEG/PNG portrait to guarantee the photo is solely a human face and does not contain a photographed ID card or vehicle licence plate.
  - **Mandatory Manual Procedure:** During admin review in `/admin/verification?tab=partners`, administrators MUST inspect the displayed partner portrait before checking `Identity Check` or `Verify Contact`. If the portrait shows an ID document, driving licence, vehicle number plate, or anything other than a face portrait, the administrator MUST refuse `Identity Check`, click **Request Info** or **Reject** with reason (e.g., *"Uploaded prohibited ID/plate image instead of face portrait"*), and never approve verification until a compliant portrait is re-uploaded.

---

## 5. Migration 004 Dry-Run & Legacy Mock Quarantine (`Item 4`)

- Executed `npx tsx scripts/migrations/004-partner-verification-lifecycle.ts` (dry-run) against `localmesh` (`rs0`):
  - Output:
    `=== MIGRATION 004 (partner verification lifecycle) MODE=DRY_RUN ===`
    `[LEGACY_MOCK_KYC] partnerId=test_partner_1797855121474 kycStatus=VERIFIED provider=MockKYCProvider`
    `PARTNERS_SCANNED=1 LEGACY_MOCK_COUNT=1 PROPOSED_PROFILES=1 PROPOSED_KYC=1 PROPOSED_LOCALITIES=3 ACTUAL_WRITES=0`
  - **Finding:** Dry-run executes zero writes (`ACTUAL_WRITES=0`), clearly distinguishes `PROPOSED_*` from `APPLIED_*`, and flags residual dev mock record `test_partner_1797855121474` requiring manual pilot review if migrating existing data. Isolated collection test (`test:tier1` `[E/F]` & `test:phase4b` `[5]`) proves historical order/earning preservation and `MODIFIED_PROFILES=0` idempotency on repeat runs.

---

## 6. Rate-Limit Storage Audit (`Addition 7F`)

- **Current Implementation:** Rate-limit buckets are stored in an **in-process `Map<string, RateLimitBucket>`** on `globalThis.__waybasketRateLimits` (`lib/security.ts` lines 8–67), bounded opportunistically at 5,000 entries and keyed by flow + user/email + client IP.
- **Multi-Instance Behavior:** When **more than one Node.js / serverless instance** runs behind a load balancer, counters are **not shared** between instances; each instance maintains an independent in-memory `Map`, effectively scaling permitted burst rates by the number of instances and resetting on process restart.
- **Pilot Impact:** Acceptable for a single-instance controlled pilot deployment; must be replaced with a shared backing store (e.g., Redis) before horizontal multi-instance production scaling.

---

## 7. Final Validation Summary (`rs0`, `REQUIRE_DB_TRANSACTIONS=true`)

*(All checks executed post-final documentation update — see exact CLI outputs in `docs/TEST_REPORT.md`.)*

---

## 8. Remaining Risks & Pre-Staging Blockers

1. **`MED-06` Legacy Plaintext OTP Fallback Removal (Mandatory Staging Blocker):** Retain compatibility until an approved OTP migration script backfills/expires legacy orders, then purge legacy plaintext `deliveryOtp` reads before staging deployment.
2. **Legal Counsel Sign-Off:** `/terms`, `/privacy`, `/shop-agreement`, and `/partner-agreement` contain `DRAFT` pilot text and require formal counsel review before public launch.
3. **Production Object Storage (`STORAGE_DRIVER=s3`):** Provision `STORAGE_S3_*` credentials (R2/S3); production fails closed (`501`) without them.
4. **Production `.env` Configuration Guard:** Ensure `.env.local` dev flag `ALLOW_MOCK_INTEGRATIONS=true` is **never** present in production `.env*`; configure real `JWT_SECRET` (>= 32 chars), MongoDB `rs0` with `REQUIRE_DB_TRANSACTIONS=true`, and Google Maps keys.
5. **Multi-Instance Rate Limiting (`globalThis.__waybasketRateLimits`):** Replace in-memory `Map` with Redis/shared store before multi-instance horizontal scaling.
6. **Out-of-Scope Tier 2–3 Work (Not Started):** Phase 5 (`$geoNear` paginated customer discovery), Phase 6 (destination-wise pooling & route corridors), Phase 7 (Pickup PIN & package custody ledger), Phase 8–9 (`FinancialLedger`, Razorpay, Email/SMS/Push, external KYC).
