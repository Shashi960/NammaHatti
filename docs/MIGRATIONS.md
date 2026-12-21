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
