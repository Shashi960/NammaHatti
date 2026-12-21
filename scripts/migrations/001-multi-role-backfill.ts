/**
 * Safe Idempotent Migration 001: Multi-Role Backfill (`roles[]` & `activeRole`).
 *
 * Defaults to DRY RUN (`--apply` is required to write to MongoDB).
 * Preserves passwordHash, status, legacy role, shopId, orders, shops, and verifications.
 *
 * Usage:
 *   Dry run:  npx tsx scripts/migrations/001-multi-role-backfill.ts
 *   Apply:    npx tsx scripts/migrations/001-multi-role-backfill.ts --apply
 */
import mongoose from 'mongoose';

const VALID_ROLES = new Set(['CUSTOMER', 'SHOP', 'TRAVELLER', 'ADMIN']);

async function runMigration() {
  const apply = process.argv.includes('--apply');
  const uriArgIdx = process.argv.indexOf('--uri');
  const uri =
    (uriArgIdx !== -1 && process.argv[uriArgIdx + 1]) ||
    process.env.MONGODB_URI ||
    'mongodb://localhost:27017/localmesh';

  console.log(`=== MIGRATION 001 (multi-role backfill) MODE=${apply ? 'APPLY' : 'DRY_RUN'} ===`);
  await mongoose.connect(uri);

  const usersColl = mongoose.connection.collection('users');
  const cursor = usersColl.find({});

  let scanned = 0;
  let eligible = 0;
  let modified = 0;

  while (await cursor.hasNext()) {
    const doc = await cursor.next();
    if (!doc) continue;
    scanned++;

    const legacyRole = VALID_ROLES.has(doc.role) ? doc.role : 'CUSTOMER';
    const existingRoles: string[] = Array.isArray(doc.roles)
      ? Array.from(new Set(doc.roles.filter((r: unknown) => typeof r === 'string' && VALID_ROLES.has(r))))
      : [];

    // Ensure ADMIN can never be added unless doc.role === 'ADMIN'
    const sanitizedExistingRoles =
      legacyRole === 'ADMIN'
        ? existingRoles
        : existingRoles.filter((r) => r !== 'ADMIN');

    const targetRoles =
      sanitizedExistingRoles.length > 0
        ? Array.from(new Set([legacyRole, ...sanitizedExistingRoles]))
        : [legacyRole];

    const targetActiveRole =
      typeof doc.activeRole === 'string' && targetRoles.includes(doc.activeRole)
        ? doc.activeRole
        : legacyRole;

    const rolesEqual =
      Array.isArray(doc.roles) &&
      doc.roles.length === targetRoles.length &&
      targetRoles.every((r, idx) => doc.roles[idx] === r);

    const activeEqual = doc.activeRole === targetActiveRole;
    const roleEqual = doc.role === targetActiveRole;

    if (!rolesEqual || !activeEqual || !roleEqual) {
      eligible++;
      if (apply) {
        const res = await usersColl.updateOne(
          { _id: doc._id },
          {
            $set: {
              roles: targetRoles,
              activeRole: targetActiveRole,
              role: targetActiveRole,
            },
          }
        );
        if (res.modifiedCount > 0) modified++;
      }
    }
  }

  console.log(
    `MODE=${apply ? 'APPLY' : 'DRY_RUN'} SCANNED=${scanned} ELIGIBLE=${eligible} MODIFIED=${modified}`
  );
  await mongoose.disconnect();
}

runMigration().catch(async (err) => {
  console.error('Migration 001 error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
