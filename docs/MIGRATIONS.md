# Database Migrations & Rollback Guide

## Migration 001: Multi-Role User Backfill (`roles[]` & `activeRole`)

**Script:** [`scripts/migrations/001-multi-role-backfill.ts`](../scripts/migrations/001-multi-role-backfill.ts)  
**Target Collection:** `users`

### What It Does
1. Inspects every document in `users`.
2. Backfills `roles: [user.role]` (deduplicated, preserving any already valid non-escalated marketplace roles and never granting `ADMIN` to non-admin users).
3. Backfills `activeRole` from existing `role` (or preserves valid `activeRole` if present).
4. Leaves `passwordHash`, `status`, `shopId`, `tokenVersion`, `savedAddresses`, shops, orders, trips, and KYC verifications completely untouched.
5. Defaults to **dry-run** (`--apply` is mandatory to mutate documents) and is safe to run multiple times (`MODIFIED=0` on repeat runs).

### Run Procedure
1. **Create a backup first** (`mongodump`) or test against a copied database (`--uri`):
   ```powershell
   npx tsx scripts/migrations/001-multi-role-backfill.ts
   ```
2. **Apply only after reviewing dry-run counts:**
   ```powershell
   npx tsx scripts/migrations/001-multi-role-backfill.ts --apply
   ```
3. **Verify idempotency:** Re-running `--apply` outputs `MODIFIED=0`.

### Rollback Procedure
If Phase 2 multi-role fields must be rolled back to legacy single-role documents:
```javascript
db.users.updateMany(
  {},
  {
    $unset: { roles: "", activeRole: "" },
    $inc: { tokenVersion: 1 }
  }
)
```
Incrementing `tokenVersion` forces re-authentication on existing sessions so every cookie reflects only the restored `role` field.

---

## Migration 002: Multi-Store Ownership & Shop Index Backfill

**Script:** [`scripts/migrations/002-multi-store-ownership.ts`](../scripts/migrations/002-multi-store-ownership.ts)  
**Target Collections:** `users`, `shops`

### What It Does
1. Scans every document in `shops` and verifies that `Shop.ownerId` maps to an existing user.
2. Flags **orphaned shops** (missing/nonexistent `ownerId`) and **conflicting ownership records** (`User.shopId` pointing to a shop owned by someone else or a missing shop) in console output instead of guessing.
3. Backfills `'SHOP'` into `user.roles[]` for legitimate shop owners (`role !== 'ADMIN'`) while preserving existing `shopId`, `passwordHash`, `verificationStatus`, shop IDs, products, and orders.
4. Creates compound indexes `{ ownerId: 1, createdAt: -1 }` and `{ ownerId: 1, verificationStatus: 1 }` on `shops`.
5. Defaults to **dry-run** (`--apply` is mandatory to mutate documents) and outputs `MODIFIED_USERS=0` on repeat runs.

### Run Procedure
```powershell
npx tsx scripts/migrations/002-multi-store-ownership.ts
npx tsx scripts/migrations/002-multi-store-ownership.ts --apply
```

### Rollback & Recovery Procedure
If Migration 002 needs to be reversed:
1. Restore from your pre-migration `mongodump` / JSON snapshot backup if reverting added `'SHOP'` roles is required.
2. Indexes `{ ownerId: 1, createdAt: -1 }` and `{ ownerId: 1, verificationStatus: 1 }` are non-destructive and safe to retain or drop via:
```javascript
db.shops.dropIndex({ ownerId: 1, createdAt: -1 })
db.shops.dropIndex({ ownerId: 1, verificationStatus: 1 })
```

---

## Migration 003: Shop Verification Lifecycle Backfill (Phase 4 — Stage A)

**Script:** [`scripts/migrations/003-verification-lifecycle.ts`](../scripts/migrations/003-verification-lifecycle.ts)  
**Target Collection:** `shops` *(Stage B will add partner KYC / locality backfill cleanly)*

### What It Does
1. Converts legacy `verificationStatus: 'PENDING'` -> `'PENDING_VERIFICATION'` while leaving `'DRAFT'`, `'VERIFIED'`, `'REJECTED'`, `'SUSPENDED'`, `'UNDER_REVIEW'`, and `'ADDITIONAL_INFORMATION_REQUIRED'` untouched (never auto-approving any pending store).
2. Initializes missing Phase 4 fields: `reviewVersion: 0`, `submissionAttempts: 0`, `contactVerified: false`, `pendingChanges: null`, `verificationHistory: []`.
3. Defaults to **dry-run** (`--apply` is required to write; `--shops-col=<name>` lets you run against isolated test collections) and reports `MODIFIED=0` when re-executed cleanly.

### Run Procedure
```powershell
npx tsx scripts/migrations/003-verification-lifecycle.ts
npx tsx scripts/migrations/003-verification-lifecycle.ts --apply
```

### Rollback & Recovery Procedure
1. Restore from the pre-Phase-4 JSON/BSON backup created before running `--apply`.
2. Or revert `'PENDING_VERIFICATION'` back to `'PENDING'` on untouched applications (`{ verificationStatus: 'PENDING_VERIFICATION', reviewVersion: 0 }`).

---

## Migration 004: Delivery Partner Verification Lifecycle & Legacy Mock KYC Quarantine (Phase 4 — Stage B)

**Script:** [`scripts/migrations/004-partner-verification-lifecycle.ts`](../scripts/migrations/004-partner-verification-lifecycle.ts)  
**Target Collections:** `users`, `kycverifications`, `partnerlocalities`, `partnerprofiles`

### What It Does
1. Scans every `TRAVELLER` user and `KYCVerification` record without modifying existing user accounts, roles, orders, assignments, trips, route pools, or earnings.
2. Detects legacy `MockKYCProvider` records (`[LEGACY_MOCK_KYC]`) and creates missing `PartnerProfile` records **quarantined in `PENDING_VERIFICATION`** (`requiresManualLegacyReview: true`, `isDevelopmentMockVerification: true` when legacy mock), ensuring unverified or mock-verified records are **never** auto-promoted to operational Stage B `VERIFIED` status.
3. Normalizes legacy `KYCVerification.status` (`PENDING` and unreviewed `MockKYCProvider` `VERIFIED` rows) -> `'PENDING_VERIFICATION'`.
4. Initializes missing `reviewVersion: 0` on `PartnerLocality` records while retaining existing locality boundaries, `pendingChange`, and `history`.
5. Defaults to **dry-run** (`--apply` required to write; supports isolated collection flags `--users-col=`, `--kyc-col=`, `--loc-col=`, `--profiles-col=`) and reports zero modifications on repeat runs.

### Run Procedure
```powershell
npx tsx scripts/migrations/004-partner-verification-lifecycle.ts
npx tsx scripts/migrations/004-partner-verification-lifecycle.ts --apply
```

### Rollback & Recovery Procedure
1. Restore from the pre-Stage B JSON/BSON backup created before running `--apply`.
2. Any backfilled legacy profiles carry `requiresManualLegacyReview: true` and `verificationHistory` tagged `migration-004` for selective inspection or cleanup without touching historical orders.

---

## Migration 005: Geospatial & Compound Discovery Indexes (Phase 5)

**Script:** [`scripts/migrations/005-geospatial-discovery-indexes.ts`](../scripts/migrations/005-geospatial-discovery-indexes.ts)  
**Target Collections:** `shops`, `products`

### What It Does
1. Scans every document in `shops` to inspect `location.geoJSON` alignment with `[location.longitude, location.latitude]` and reports shops missing valid coordinates cleanly without fabricating coordinates.
2. When executed with `--apply`, backfills missing `location.geoJSON` Point fields only where valid finite `[lng, lat]` already exist on `shop.location`.
3. Synchronizes missing `$geoNear` and compound discovery indexes:
   - `shops`: `{ "location.geoJSON": "2dsphere" }` and `{ verificationStatus: 1, category: 1 }`
   - `products`: `{ isArchived: 1, availability: 1, categoryId: 1, stock: 1 }` and `{ isArchived: 1, availability: 1, brand: 1 }`
4. Defaults to **dry-run** (`--apply` required to write; supports isolated collection flags `--shops-col=` and `--products-col=`) and reports `ACTUAL_WRITES=0` on repeat dry-runs and `MODIFIED_SHOPS=0`, `MODIFIED_INDEXES=0` on idempotent re-applies.

### Run Procedure
```powershell
npx tsx scripts/migrations/005-geospatial-discovery-indexes.ts
npx tsx scripts/migrations/005-geospatial-discovery-indexes.ts --apply
```

### Rollback & Recovery Procedure
1. Restore from the pre-Phase 5 snapshot (`mongodump` / scratch backup) if reverting backfilled `geoJSON` subfields is needed.
2. New compound indexes are additive and can be dropped non-destructively via `db.shops.dropIndex({ verificationStatus: 1, category: 1 })` and `db.products.dropIndex(...)` if desired.

---

## Migration 006: Destination Pooling, Corridor Fields & Live Tracking Indexes (Phase 6)

**Script:** [`scripts/migrations/006-phase6-pooling-and-tracking.ts`](../scripts/migrations/006-phase6-pooling-and-tracking.ts)  
**Target Collections:** `travellertrips`, `routepools`, `orders`, `partnerlivelocations`

### What It Does
1. Scans active `routepools` (`ACCEPTED` / `IN_PROGRESS`) for any overlapping/conflicting active `orderIds` and outputs `CONFLICT_DETAIL` + `CONFLICTING_ACTIVE_ORDER_POOLS=<n>` for manual admin review without altering or deleting historical records (and skips creating the unique partial index if conflicts exist on a collection).
2. Backfills missing Phase 6 trip fields (`maxDetourKm: 5`, `routeIsEstimate: true`, `vehicleType: 'TWO_WHEELER'`) on `travellertrips` only when `--apply` is specified.
3. Synchronizes Phase 6 indexes:
   - `orders`: `{ orderStatus: 1, travellerId: 1, deliveryDeadlineAt: 1 }` (`idx_order_pool_eligibility`)
   - `partnerlivelocations`: `{ expiresAt: 1 }` TTL index (`expireAfterSeconds: 0`, `idx_live_loc_ttl`) + `{ geoJSON: '2dsphere' }` (`idx_live_loc_geo`)
   - `routepools`: unique partial multikey index on `{ orderIds: 1 }` where `status in ['ACCEPTED', 'IN_PROGRESS']` (`uniq_active_pool_order`)
4. Observed local `rs0` verification: Dry-run printed `ACTUAL_WRITES=0`, initial `--apply` printed `MODIFIED_TRIPS=2 MODIFIED_INDEXES=3 CONFLICTING_ACTIVE_ORDER_POOLS=0 ACTUAL_WRITES=5`, and repeat `--apply` printed `MODIFIED_TRIPS=0 MODIFIED_INDEXES=0 ACTUAL_WRITES=0` (100% idempotent).

### Run Procedure
```powershell
npx tsx scripts/migrations/006-phase6-pooling-and-tracking.ts
npx tsx scripts/migrations/006-phase6-pooling-and-tracking.ts --apply
```

### Rollback & Recovery Procedure
1. Restore from the pre-Phase 6 snapshot (`db-backup-pre-phase6`) if reverting backfilled trip defaults is desired.
2. Drop additive Phase 6 indexes cleanly via `db.routepools.dropIndex("uniq_active_pool_order")`, `db.orders.dropIndex("idx_order_pool_eligibility")`, and `db.partnerlivelocations.drop()` (no impact on historical orders).

---

## Migration 007: Legacy Plaintext OTP Purge & Package Custody Backfill (Phase 7)

**Script:** [`scripts/migrations/007-legacy-otp-and-custody-backfill.ts`](../scripts/migrations/007-legacy-otp-and-custody-backfill.ts)  
**Target Collections:** `checkoutsessions`, `orders`, `packages`, `custodyevents`

### What It Does
1. **Scrubs Legacy Plaintext `deliveryOtp` Without Logging Raw Secrets:**
   - Terminal historical orders (`DELIVERED`, `COMPLETED`, `CANCELLED`, `FAILED`, `REFUNDED`): unsets `deliveryOtp` cleanly.
   - Any active legacy order still containing plaintext `deliveryOtp` without `deliveryOtpHash`: computes keyed HMAC `deliveryOtpHash` + AES-256-GCM `deliveryOtpEncrypted` and `$unset`s plaintext `deliveryOtp`.
   - Never prints raw OTPs or decrypted PINs to console output.
2. **Backfills Public Order References & Package Records:**
   - Assigns unique `checkoutCode` (`WB-XXXXX`) to historical `CheckoutSession` records and `checkoutCode` / `shopOrderCode` (`WB-XXXXX-01`) to legacy `Order` docs without altering `_id` or `orderNumber`.
   - Creates `Package` documents and append-only `MIGRATION_007` `CustodyEvent` rows mapping historical order states cleanly.
3. **Synchronizes Phase 7 Indexes:** `uniq_package_id`, `uniq_order_seq`, `uniq_custody_event_id`, `uniq_checkout_code`.
4. **Observed Local `rs0` Verification:**
   - Dry-run: `MODE=DRY_RUN`, `PROPOSED_PLAINTEXT_OTP_PURGES=1`, `PROPOSED_SESSIONS=62`, `PROPOSED_ORDER_REFS=1`, `PROPOSED_PACKAGES=1`, `ACTUAL_WRITES=0`.
   - Apply #1: `PLAINTEXT_OTPS_PURGED=1`, `MODIFIED_SESSIONS=62`, `MODIFIED_ORDERS=1`, `BACKFILLED_PACKAGES=1`, `ACTUAL_WRITES=65`.
   - Apply #2 (Idempotency): `ACTUAL_WRITES=0`.

### Run Procedure
```powershell
npx tsx scripts/migrations/007-legacy-otp-and-custody-backfill.ts
npx tsx scripts/migrations/007-legacy-otp-and-custody-backfill.ts --apply
```

### Rollback & Recovery Procedure
1. Always restore from your pre-Phase 7 backup (`db-backup-pre-phase7`) if reverting legacy documents is required (never re-introduce plaintext OTP fallbacks in production).
2. Additive `packages` and `custodyevents` collections backfilled solely by Migration `007` can be rolled back from pre-Phase 7 snapshots without disturbing Phase 6 pools or historical orders.

---

## Migration 008: Financial Ledger, Rule Versioning, Promotions & Historical Markers (Phase 8)

**Script:** [`scripts/migrations/008-phase8-finance-and-promotions.ts`](../scripts/migrations/008-phase8-finance-and-promotions.ts)  
**Target Collections:** `businessrules`, `orders`, `financialledgers`, `promotionredemptions`, `codrecords`, `settlementrecords`, `riskalerts`

### What It Does
1. **Backfills `BusinessRules` Defaults Without Altering Existing Fees:** Sets `ruleVersion: 1`, `urgentMinFee: 50`, `urgentMaxFee: 100`, `urgentPerKmFee: 10`, `urgentPartnerSharePercent: 85`, `firstOrderFreeDeliveryEnabled: false`, `freeDeliveryAboveSubtotalEnabled: false`, `freeDeliveryThresholdRupees: 100`, `tipSuggestionsRupees: [10, 20, 30, 50]`, `maxOrderTotalPaise: 10000000`, `settlementMinEligibleHours: 0` where missing.
2. **Flags Historical Orders:** Marks pre-Phase-8 `DELIVERED` / `COMPLETED` orders that lack `pricingRuleVersion` with `requiresFinancialReconciliation: true` rather than fabricating historical ledger entries, commissions, or payouts.
3. **Synchronizes Phase 8 Unique Indexes:** Creates indexes on `financialledgers`, `promotionredemptions` (`uniq_first_order_promo_per_customer`), `codrecords`, `settlementrecords`, and `riskalerts` (`uniq_open_risk_alert_dedupe`).
4. **Observed Local `rs0` Verification:**
   - Dry-run: `MODE=DRY_RUN`, `ACTUAL_WRITES=0`.
   - Apply #1: `MODIFIED_RULES=1`, `MODIFIED_ORDERS=1`, `CREATED_INDEXES=9`, `ACTUAL_WRITES=11`.
   - Apply #2 (Idempotency): `ACTUAL_WRITES=0`.

### Run Procedure
```powershell
npx tsx scripts/migrations/008-phase8-finance-and-promotions.ts
npx tsx scripts/migrations/008-phase8-finance-and-promotions.ts --apply
```

### Rollback & Recovery Procedure
1. Restore from the pre-Phase-8 snapshot (`db-backup-pre-phase8`) if reverting Phase 8 schemas or backfilled flags.
2. Additive Phase 8 collections (`financialledgers`, `promotionredemptions`, `codrecords`, `settlementrecords`, `riskalerts`) may be dropped safely on rollback without disturbing Phase 7 orders or custody history.

---

## Operational Backup, Isolated Restore & Upload Cleanup (Phase 9 Stage A)

- **Backup:** `npx tsx scripts/db-backup.ts --out=<dir>` writes per-collection `.ejson.json` archives, `indexes.ejson.json`, and SHA-256 `manifest.json`.
- **Isolated Restore:** `npx tsx scripts/db-restore.ts --from=<dir>` defaults to dry-run checksum verification (`RESTORED_DOCS=0`); pass `--target-db=<isolated-db> --apply` to restore into a sandbox database (production `NODE_ENV=production --apply` is blocked without `--confirm-production-restore`).
- **Orphan Asset Pruning:** `npx tsx scripts/cleanup-uploads.ts` previews unreferenced uploads (`DRY_RUN`); pass `--apply` to delete stale orphaned records/files safely.

---

## Migration 009: Phase 9 Stage B Index Sync & Language Default

**Script:** [`scripts/migrations/009-phase9b-stageb.ts`](../scripts/migrations/009-phase9b-stageb.ts)  
**Target Collections:** `users`, `recurringcommutes`, `productrequests`, `travellertrips`, `notifications`

### What It Does
1. Sets `preferredLanguage: 'en'` only on existing `User` documents missing the field (preserves any existing `'kn'`/`'en'` choice).
2. Synchronizes Phase 9 Stage B indexes (`uniq_schedule_trip_per_day`, `uniq_notification_dedupe`, `ProductRequest` geospatial & status indexes, `RecurringCommute` indexes).
3. Never fabricates historical recurring schedules, product requests, or notifications.
4. Verified dry-run (`ACTUAL_WRITES=0`), apply, and repeat-run idempotency (`ACTUAL_WRITES=0`) via `npm run test:phase9b`.

### Run Procedure
```powershell
npx tsx scripts/migrations/009-phase9b-stageb.ts
npx tsx scripts/migrations/009-phase9b-stageb.ts --apply
```





---

## Migration 013 & Migration 014 (Phase 12 & Universal Catalog Extension)
- **`scripts/migrations/013-phase12-master-catalog.ts`**: Syncs `MasterProduct` and `ShopTemplate` indexes, creates `uniq_shop_master_product`, and backfills additive `isDraft: false` and `catalogSubmissionStatus: 'NONE'` on existing `Product` records. Dry-run by default; `--apply` is idempotent.
- **`scripts/migrations/014-phase12-universal-catalog.ts`**: Upserts 24 universal categories + subcategories (`UNIVERSAL_CATEGORIES`), seeds `CategoryAttribute` definitions (`$setOnInsert` only so admin edits are preserved), syncs `CategoryAttribute` indexes, and backfills additive `attributeSchemaVersion: 1` on existing `Product` records without altering existing grocery products or orders.
  - **Backup & Rollback:** Always run `scripts/db-backup.ts` before `--apply`; rollback by restoring the pre-migration snapshot or dropping `CategoryAttribute` / `attributeSchemaVersion` if reverting to pre-extension code.
