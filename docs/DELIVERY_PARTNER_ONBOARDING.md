# WayBasket Delivery Partner Onboarding & Pilot Verification Policy (Phase 4 — Stage B)

> Status: **Tier 1 Complete & Phase 5–6 Complete** (`feat/waybasket-tier1`). **Phases 7–9** (Pickup PINs, custody ledger, financial ledger, recurring commutes) remain **NOT STARTED** pending explicit approval.

---

## 1. Pilot Verification Policy & Data Minimization (Mandatory Overrides)

During the WayBasket pilot, no third-party external KYC or SMS OTP provider is used. Every partner applicant undergoes explicit manual checks recorded by an authorized platform administrator:

1. **Manual Identity Verification (`IN_PERSON` / `VIDEO_CHECK`):** Stored strictly as `{ identityChecked, identityCheckedBy, identityCheckedAt, identityCheckMethod, identityCheckNote }`. `VIDEO_CHECK` is strictly a **LIVE video call only** — no audio or video is recorded or stored, and no video recording or ID card screenshot may be uploaded. Manual verification is an operational trust review and **is never government-certified KYC**.
2. **Manual Contact Verification (`PHONE_CALL` / `IN_PERSON_VISIT`):** Stored strictly as `{ contactVerified, contactVerifiedBy, contactVerifiedAt, contactVerificationMethod, contactVerificationNote }`.
3. **Minimum Age Requirement (18+):** Applicant declares `age18PlusDeclared: true` and Admin confirms `age18PlusConfirmed: true` (by admin ID & timestamp). **Dates of birth are never collected or stored.**
4. **No Emergency Contact:** Emergency contact fields are excluded from all Stage B application forms, schemas, and DB collections.
5. **No Sensitive Identity Documents or Vehicle Photos Retained:** `PartnerProfile`, `/api/partner/application`, `/api/traveller/locality`, and `/api/uploads` strictly reject **Aadhaar numbers, PAN numbers, driving licence numbers, vehicle registration/RC numbers, dates of birth, emergency contacts, vehicle/number-plate photos, video recordings, and government ID scans or screenshots**. Server uploads enforce an explicit per-role purpose allowlist (`ALLOWED_UPLOAD_PURPOSES_BY_ROLE`): `TRAVELLER` accounts may upload **`partner_profile` (clear face portrait) ONLY**; `partner_evidence`, `vehicle_photo`, `id_document`, and `video_recording` are disabled under pilot policy (`400`). Admins visually inspect uploaded portraits during review and reject/deny approval if any applicant uploads an ID card or number plate image. Only booleans (`drivingLicenceChecked`, `vehicleDocsChecked`) + admin notes are stored after manual inspection for motorized vehicles.
6. **Development Mock Guard:** Pre-Stage-B `MockKYCProvider` records are quarantined by Migration `004` (`PENDING_VERIFICATION`, `requiresManualLegacyReview: true`) and blocked from authorizing production delivery operations unless replaced by real manual Stage B approval.

---

## 2. Verification Lifecycle & Pending Screen Isolation

Lifecycle states implemented in `PartnerProfile` (`models/PartnerProfile.ts`, `lib/partnerVerification.ts`):

- `DRAFT` (saved incomplete application — zero operational access)
- `PENDING_VERIFICATION` (submitted with complete checklist + Delivery Partner Agreement `ConsentRecord`)
- `UNDER_REVIEW`
- `ADDITIONAL_INFORMATION_REQUIRED` (applicant may update & resubmit)
- `VERIFIED` (requires manual identity check, contact verification, age 18+ confirmation, approved residential locality `1–7 km`, vehicle/DL check if motorized, and consent)
- `REJECTED` (mandatory written reason)
- `SUSPENDED` (mandatory written reason; blocks all operational APIs, preserves historical deliveries & earnings, flags in-flight `Order` & `RoutePool` records with `requiresAdminResolution: true` for `/api/admin/partners/[id]/resolve-active`, and requires written reason for restoration)

Before approval (`!operationalAuthorized`), `PartnerShell` and `/partner/*` pages display `<PartnerPendingGate />` (checklist, manual check milestones, admin notes, notifications, profile, and support) without leaking customer orders, customer addresses, or trip creation controls.

---

## 3. Residential Locality Rule & Staged Change Workflow

- Default residential delivery radius: **5 km**; hard maximum cap: **7 km** (enforced at schema, service, and authorization layers).
- The delivery radius constrains customer delivery destinations relative to the partner's verified residential locality centroid (`PartnerLocality`), while compatible trip pickup shops may lie outside that residential radius.
- Approved partners cannot overwrite verified locality directly: `POST /api/traveller/locality` writes to `PartnerLocality.pendingChange` (`PENDING_VERIFICATION`) while preserving the active `ADMIN_APPROVED` locality until an admin approves or declines via `POST /api/admin/update-locality` (with `reviewVersion` optimistic concurrency `409` and audit history).

---

## 4. Complete Operational Endpoint Inventory & Authorization Coverage

All delivery operational endpoints enforce server-side checks via `authorizeOperationalDeliveryPartner()` (`lib/partnerAuth.ts`) and/or service-layer checks (`services/RouteMatchingService.ts`):

| Method | Path | Source File | Required Role | Verification Gate | Ownership Check | Helper Applied | Regression Test Ref |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/partner/dashboard` | `app/api/partner/dashboard/route.ts` | `TRAVELLER` | Returns safe status/checklist + historical counts when unverified; omits `trips` & `routePools` (`[]`) until Stage B verified | Scoped to `session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]`, `test:phase2` `[3]` |
| `GET`, `POST` | `/api/traveller/trips` | `app/api/traveller/trips/route.ts` | `TRAVELLER` (or `ADMIN`) | Strict `403` for pending, draft, rejected, suspended, or incomplete manual checks | `travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]`, `test:api` `[3]` |
| `GET` | `/api/traveller/trips/[id]/matches` | `app/api/traveller/trips/[id]/matches/route.ts` | `TRAVELLER` (or `ADMIN`) | Strict `403` unless fully verified & locality approved (route + service guard) | `trip.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` + `RouteMatchingService` | `test:phase4b` `[2]` |
| `GET`, `POST` | `/api/traveller/route-pools` | `app/api/traveller/route-pools/route.ts` | `TRAVELLER` (or `ADMIN`) | Strict `403` unless Stage B verified (blocks viewing/forming pools) | `trip.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]`, `test:phase2` `[3]`, `test:api` `[3]` |
| `POST` | `/api/traveller/route-pools/[id]/accept` | `app/api/traveller/route-pools/[id]/accept/route.ts` | `TRAVELLER` (or `ADMIN`) | Strict `403` unless verified + atomic `OPEN -> ACCEPTED` transaction lock | Atomic pool lock & trip ownership | `authorizeOperationalDeliveryPartner` + `RouteMatchingService.acceptRoutePool` | `test:phase4b` `[2]`, `test:api` `[3]` |
| `POST` | `/api/traveller/route-pools/[id]/pickup-stop` | `app/api/traveller/route-pools/[id]/pickup-stop/route.ts` | `TRAVELLER` (or `ADMIN`) | Strict `403` unless verified + atomic pickup stop transition & revokes shop live location | Assigned `pool.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]`, `test:phase6` `[4]` |
| `GET` | `/api/partner/opportunities` | `app/api/partner/opportunities/route.ts` | `TRAVELLER` (or `ADMIN`) | `403` unless Stage B verified; destination/shop grouping with masked pre-assign customer areas | `trip.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase6` `[1]`, `[2]` |
| `POST` | `/api/partner/assignments/accept` | `app/api/partner/assignments/accept/route.ts` | `TRAVELLER` | `403` unless verified; atomic all-or-nothing transactional acceptance & `uniq_active_pool_order` | `trip.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` + `acceptSelectedOrdersForTrip` | `test:phase6` `[3]` |
| `GET`, `POST` | `/api/partner/trips/[id]/matches`, `accept`, `pickup-stop` | `app/api/partner/{trips/[id]/matches,route-pools/[id]/{accept,pickup-stop}}/route.ts` | `TRAVELLER` (or `ADMIN`) | Operational aliases aligned to UI routes, gated by central helper | `trip/pool.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:tier1` `[C]` |
| `POST`, `DELETE` | `/api/partner/location` | `app/api/partner/location/route.ts` | `TRAVELLER` | Consent-based GPS telemetry limited strictly to active unpicked stops; TTL 15 min | `pool.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase6` `[4]`, `[5]` |
| `GET` | `/api/orders` | `app/api/orders/route.ts` | Shared (`CUSTOMER`, `SHOP`, `TRAVELLER`, `ADMIN`) | When `activeRole === 'TRAVELLER'`, `403` if pending/rejected/suspended (shared Customer/Shop/Admin access preserved) | `travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]` |
| `GET` | `/api/orders/[id]` | `app/api/orders/[id]/route.ts` | Shared (`CUSTOMER`, `SHOP`, `TRAVELLER`, `ADMIN`) | When `activeRole === 'TRAVELLER'`, `403` if pending/rejected/suspended (no customer address exposure) | Assigned `order.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]` |
| `PUT` | `/api/orders/[id]/status` | `app/api/orders/[id]/status/route.ts` | Shared (`CUSTOMER`, `SHOP`, `TRAVELLER`, `ADMIN`) | When `activeRole === 'TRAVELLER'`, `403` if pending/rejected/suspended | Assigned `order.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]` |
| `POST` | `/api/orders/[id]/verify-otp` | `app/api/orders/[id]/verify-otp/route.ts` | `TRAVELLER` (or `ADMIN`) | Strict `403` if unverified/rejected/suspended + cryptographic 6-digit single-use OTP check | Assigned `order.travellerId === session.userId` | `authorizeOperationalDeliveryPartner` | `test:phase4b` `[2]`, `test:api` `[3]` |
| `GET`, `PUT` | `/api/partner/application` | `app/api/partner/application/route.ts` | `TRAVELLER` (`GET` allows `ADMIN`) | Saves draft only; rejects forbidden Aadhaar/PAN/DL#/RC#/DOB/emergency contact fields (`400`) & rate limits (`429`) | Scoped to `session.userId` | `requireAuthenticatedRequest(['TRAVELLER'])` | `test:phase4b` `[1]` |
| `POST` | `/api/partner/application/submit` | `app/api/partner/application/submit/route.ts` | `TRAVELLER` | Enforces mandatory checklist & Draft Delivery Partner Agreement `ConsentRecord`; rate limits (`429`) | Scoped to `session.userId` | `requireAuthenticatedRequest(['TRAVELLER'])` | `test:phase4b` `[1]`, `[4]` |
| `GET`, `POST` | `/api/traveller/locality` | `app/api/traveller/locality/route.ts` | `TRAVELLER` (or `ADMIN`) | Staged `pendingChange`; blocks suspended accounts (`403`) & excessive requests (`429`) | Scoped to `session.userId` | `requireAuthenticatedRequest(['TRAVELLER', 'ADMIN'])` | `test:phase4b` `[4]` |
| `POST` | `/api/uploads` & `GET /api/uploads/[filename]` | `app/api/uploads/route.ts`, `app/api/uploads/[filename]/route.ts` | `SHOP`, `TRAVELLER`, `ADMIN` | Explicit per-role allowlist: `TRAVELLER` allowed `partner_profile` portrait only; `partner_evidence`/`vehicle_photo` disabled (`400`); rejects ID-scan/plate filenames (`400`) & bursts (`429`) | `asset.ownerId === session.userId` or `ADMIN` | `requireAuthenticatedRequest` + allowlist | `test:phase4b` `[1]`, `test:tier1` `[D]` |

---

## 5. Rate Limits Enforced

| Flow | Key Scope | Limit | Status on Exceed |
| :--- | :--- | :--- | :--- |
| Partner application draft save | `partner:app:save:<userId>:<ip>` | `25 / 15 min` | `429 Too Many Requests` |
| Partner application submission / resubmit | `partner:app:submit:<userId>:<ip>` | `6 / 15 min` | `429 Too Many Requests` |
| Locality change request | `partner:locality:<userId>:<ip>` | `6 / 15 min` | `429 Too Many Requests` |
| Partner profile photo upload | `uploads:partner_profile:<userId>:<ip>` | `10 / 15 min` | `429 Too Many Requests` |

> **Storage Note:** Rate-limit buckets are stored in an in-process `Map` on `globalThis.__waybasketRateLimits` (`lib/security.ts`). This protects single-instance pilot deployments; horizontal multi-instance deployments require a shared store (e.g., Redis) before scaling beyond one server instance.
