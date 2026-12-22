# WayBasket — Database Backup, Replica Set & Recovery Guide

---

## 1. Replica Set (`rs0`) Production & Local Setup

WayBasket requires multi-document ACID MongoDB transactions (`REQUIRE_DB_TRANSACTIONS=true`) for checkout stock reservation, route-pool atomic acceptance, Package + CustodyEvent updates, and double-entry `FinancialLedger` commits.

### Local `rs0` Setup Summary
Start `mongod` with `--replSet rs0 --port 27018 --bind_ip 127.0.0.1` and initialize once via `rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27018' }] })`. In managed staging/production (e.g., MongoDB Atlas M10+ or self-hosted 3-node replica set), include `replicaSet=...` and `w=majority` in `MONGODB_URI`.

### Key Index Verification
Migrations `001`–`008` synchronize critical constraints:
- `Shop`: `2dsphere` index on `location.coordinates` (`[longitude, latitude]`) + `{ ownerId: 1, createdAt: -1 }`.
- `Product`: `{ shopId: 1, isArchived: 1, availability: 1 }`, text index.
- `RoutePool`: `uniq_active_pool_order` partial unique index preventing an order from belonging to multiple `ACCEPTED` / `IN_PROGRESS` pools.
- `Package` & `CustodyEvent`: `uniq_package_id`, `uniq_order_seq`, `uniq_custody_event_id`.
- `FinancialLedger` & `PromotionRedemption`: idempotency keys + `uniq_first_order_promo_per_customer`.
- `PartnerLiveLocation`: TTL expiry index for consent-based partner GPS pings.

---

## 2. Backup Procedure (`scripts/db-backup.ts`)

Creates an Extended JSON (`EJSON`) per-collection archive, index metadata dump, and SHA-256 checksum `manifest.json`:

```powershell
$env:BACKUP_ENCRYPTION_KEY="your-32-plus-char-passphrase"
npx tsx scripts/db-backup.ts --out ./backups/waybasket-2026-12-22
```

- When `BACKUP_ENCRYPTION_KEY` is provided (mandatory in `NODE_ENV=production` unless `--allow-unencrypted` is passed explicitly), each collection archive is encrypted at rest using **AES-256-GCM** (`.ejson.enc` with random 12-byte IV and 16-byte authentication tag) so exported PII (`email`, `phone`, addresses, password hashes) is not left in plaintext.
- Preserves BSON types (`ObjectId`, `Date`, decimals) safely via MongoDB EJSON serialization.
- Computes SHA-256 checksums per archive file cleanly for tamper detection before restore.
- Automate daily scheduled backups (e.g., cron / managed snapshot policy with encrypted offsite S3 storage and 30-day retention).

---

## 3. Safe Restoration Procedure (`scripts/db-restore.ts`)

1. **Dry-run verification first (default, zero database writes):**
   ```powershell
   npx tsx scripts/db-restore.ts --from=./backups/waybasket-2026-12-22
   ```
   Verifies every file's SHA-256 digest against `manifest.json` without touching any collection.

2. **Restore into an isolated verification database:**
   ```powershell
   npx tsx scripts/db-restore.ts --from=./backups/waybasket-2026-12-22 --target-db=waybasket_restore_verify --apply
   ```

3. **Safety Guard on Production Restores:**
   `db-restore.ts` refuses `--apply` when `NODE_ENV=production` unless `--confirm-production-restore` is passed explicitly.

---

## 4. Safe Deployment Rollback Reference
Refer to [`docs/PRODUCTION_DEPLOYMENT.md`](./PRODUCTION_DEPLOYMENT.md) for deployment rollback steps (`--from=<backupDir> --target-db=<isolated-verify-db> --apply`).

---

## 4. Data Retention Policies (Summary)

- **Append-Only Ledgers (`FinancialLedger`, `CustodyEvent`, `AdminAction`, `ConsentRecord`):** Immutable audit & financial records retained according to applicable statutory accounting laws; corrections use reversal/adjustment entries only.
- **Identity & Privacy Data Minimization:** Zero storage of raw Aadhaar, PAN, driving licence numbers, RC numbers, DOB, emergency contacts, or identity-document scans.
- **Partner Live Location Telemetry:** Short-lived TTL auto-expiration once trip/order completion or consent revocation occurs.
- **Orphaned Upload Assets (`scripts/cleanup-uploads.ts`):** Run dry-run (`npx tsx scripts/cleanup-uploads.ts`) then `--apply` via scheduled maintenance to remove unreferenced files older than `60` minutes.
