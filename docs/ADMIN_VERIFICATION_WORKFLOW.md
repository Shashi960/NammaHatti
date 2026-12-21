# WayBasket Admin Verification Workflow (Phase 4 — Stage A)

> Status: **Stage A Complete (Shop Verification & Onboarding)**. **Stage B** (Delivery Partner Verification & Onboarding) is paused awaiting explicit approval (`"continue"`).

## 1. Shop Verification Lifecycle

Every newly created store starts independently in `DRAFT` status regardless of the owner's other stores or client-supplied payload fields.

1. **`DRAFT`**: Owner fills out profile fields, map coordinates, hours, contact details, shopfront photos, and optional private evidence documents. Store is hidden from public listings, search, checkout, and delivery pools.
2. **`PENDING_VERIFICATION`**: Entered only via `POST /api/business/stores/[id]/submit` after the owner completes the required readiness checklist and explicitly accepts the Draft Shop Agreement (`ConsentRecord` recorded).
3. **`UNDER_REVIEW`**: Admin moves the application into active review via `POST /api/admin/verify-shop`.
4. **`ADDITIONAL_INFORMATION_REQUIRED`**: Admin requests missing or clarifying details with a recorded reason. Owner can edit details and resubmit back to `PENDING_VERIFICATION`.
5. **`VERIFIED`**: Store becomes visible in public listings (`PUBLIC_VERIFIED_SHOP_FILTER`) and eligible for customer orders (`isStorePubliclyOrderable`).
6. **`REJECTED`**: Admin declines the application with a mandatory recorded reason (`>= 5` chars). Owner may update details and resubmit.
7. **`SUSPENDED`**: Store is immediately hidden from public discovery, new checkouts are blocked (`400`), and any non-terminal open orders are flagged (`requiresAdminResolution: true`, `suspensionFlagReason`) for admin follow-up. Restoring `SUSPENDED -> VERIFIED` also requires a recorded reason.

## 2. Manual Contact Verification

Since pilot SMS OTP is deferred, admins verify store phone/contact numbers manually in `/admin/verification`:

- `POST /api/admin/shops/[id]/verify-contact` records `contactVerified: true`, `contactVerifiedBy`, `contactVerifiedAt`, `contactVerificationMethod` (`PHONE_CALL` or `IN_PERSON_VISIT`), and an optional note, creating an append-only `AdminAction` entry.

## 3. Staged Re-Review for Verified Stores (`pendingChanges`)

Instead of locking verified store fields completely:

- When a shop owner updates sensitive fields (`businessName`, `category`, `contactName`, `phone`, `email`, `address`, `location`, `businessRegistrationNumber`, `verificationEvidenceImages`) on a `VERIFIED` store via `PUT /api/business/stores/[id]`, non-sensitive fields (operating hours, description, `minOrderAmount`, public `images`) apply immediately while sensitive fields are staged in `shop.pendingChanges` (`status: 'PENDING_REVIEW'`).
- Live approved store details remain active until an admin reviews the before/after diff in `/admin/verification` (`POST /api/admin/shops/[id]/pending-changes` with `decision: 'APPROVE' | 'REJECT'`).
- Ownership transfers remain restricted to administrators via `POST /api/admin/shops/[id]/transfer-ownership` with mandatory `reason` and `AdminAction` audit logging.

## 4. Non-Conclusive Risk Signals

`lib/riskIndicators.ts` (`computeShopRiskIndicators`) surfaces informational alerts to reviewers (never automatic rejections):

- Duplicate shop/contact phone numbers
- Duplicate shop emails
- Similar store names
- Close coordinates (`<= 50m`) matching existing shops
- Repeated submission attempts (`>= 3`)
- Locality/address city mismatch
- High shop cancellation rate
- Active customer reports against the shop

## 5. Concurrency & Audit Guarantees

- Store decisions validate state transitions via `validateAdminShopTransition` and require `expectedReviewVersion` when supplied (`409 Conflict` if another admin already reviewed the application).
- All admin shop transitions, manual contact verifications, pending-change decisions, ownership transfers, and report status updates write append-only `AdminAction` documents (with Mongoose hooks rejecting `updateOne`/`findOneAndUpdate`/`deleteOne`/`deleteMany`).
- Raw passwords, OTPs, session secrets, Aadhaar numbers, and reporter identities on public shop pages are never exposed.

## 6. Storage & Evidence Access Control

- `lib/uploads.ts` implements `STORAGE_DRIVER=local|s3` (S3/R2 SigV4 client using pure Node `crypto` + `fetch`).
- Production (`NODE_ENV=production`) fails closed (`501`) if S3 credentials are missing (`ALLOW_LOCAL_UPLOADS_IN_PROD` is not set).
- Evidence files uploaded with `visibility=private` are indexed in `UploadAsset` and served through `/api/uploads/[filename]` only to the owning merchant (`Shop.ownerId`) or an `ADMIN`.

## 7. Customer Reporting & Legal Consent Drafts

- Logged-in users can report verified stores from `/shops/[id]` (`Report This Shop` modal -> `POST /api/reports`).
- Reports are rate-limited (`10 / 15 min`), deduplicated per active `(reporterId, shopId)`, never exposed to the shop owner, and never trigger automatic store suspension.
- `/terms`, `/privacy`, `/shop-agreement`, and `/partner-agreement` are clearly labeled **`DRAFT — Legal Review Required Prior to Pilot Launch`**. Acceptance creates an append-only `ConsentRecord`.

## 8. Stage B: Delivery Partner Verification Workspace (`/admin/verification?tab=partners`)

Detailed endpoint inventory and pilot privacy rules live in [DELIVERY_PARTNER_ONBOARDING.md](file:///c:/NammaMart/docs/DELIVERY_PARTNER_ONBOARDING.md). Summary of admin controls:

1. **Workspace Filters & Non-Conclusive Signals:** Tabs for `PENDING_VERIFICATION`, `UNDER_REVIEW`, `ADDITIONAL_INFORMATION_REQUIRED`, `VERIFIED`, `REJECTED`, `SUSPENDED`, `DRAFT`, `Locality Requests`, and search; informational signals (`DUPLICATE_PHONE`, `REPEATED_OR_REJECTED_APPS`, `PRIOR_SUSPENSION`, `INCONSISTENT_VEHICLE_INFO`, `LOCALITY_CHANGE_REVIEW`, `LEGACY_MOCK_MIGRATED`, `UNUSUAL_RECENT_ACTIVITY`) never auto-reject applicants.
2. **Mandatory Manual Checks (`/api/admin/partners/[id]/verify-checks`):** Before approving any applicant (`VERIFIED`), admin must record:
   - Manual Identity Check (`IN_PERSON` or `VIDEO_CHECK` — explicitly not government-certified KYC)
   - Manual Contact Verification (`PHONE_CALL` or `IN_PERSON_VISIT`)
   - Age 18+ confirmation (`age18PlusConfirmed` after `age18PlusDeclared`, no DOB stored)
   - Initial approved residential locality (`ADMIN_APPROVED`, `1–7 km` cap)
   - Manual driving licence & vehicle eligibility confirmation when motorized (`TWO_WHEELER | THREE_WHEELER | FOUR_WHEELER`), storing booleans/notes only (no DL/RC numbers or ID scans).
3. **Staged Locality Change Requests (`/api/admin/update-locality`):** Displays active approved locality vs proposed coordinates/radius/reason + private evidence, with `expectedReviewVersion` optimistic concurrency (`409 Conflict`). Declining preserves approved locality cleanly.
4. **Partner Suspension & Controlled Resolution (`/api/admin/verify-traveller` & `/api/admin/partners/[id]/resolve-active`):** Suspending immediately revokes operational endpoint access (`authorizeOperationalDeliveryPartner`), preserves historical orders & earnings, flags active orders/pools (`requiresAdminResolution: true`), and provides `UNASSIGN_FOR_REASSIGNMENT` / `INITIATE_RETURN` workflows.

