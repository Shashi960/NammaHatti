/**
 * Phase 4 Idempotent Migration 003: Shop Verification Lifecycle Normalization
 *
 * Defaults to DRY-RUN mode. Pass `--apply` to persist normalized shop statuses & review locks.
 * Usage:
 *   npx tsx scripts/migrations/003-verification-lifecycle.ts
 *   npx tsx scripts/migrations/003-verification-lifecycle.ts --apply
 *   npx tsx scripts/migrations/003-verification-lifecycle.ts --apply --uri "mongodb://..."
 *
 * Testing option:
 *   --shops-col <collectionName>  (default: shops)
 */
import mongoose from 'mongoose';

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

function getArg(flag: string, fallback = ''): string {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return fallback;
}

async function runMigration() {
  const apply = hasFlag('--apply');
  const uri = getArg('--uri', process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh');
  const shopsColName = getArg('--shops-col', 'shops');

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const shopsCol = db.collection(shopsColName);

  const shops = await shopsCol.find({}).toArray();
  let legacyPendingCount = 0;
  let needingDefaultsCount = 0;
  let modifiedShops = 0;

  for (const shop of shops) {
    const updateSet: Record<string, any> = {};

    if (shop.verificationStatus === 'PENDING') {
      legacyPendingCount++;
      updateSet.verificationStatus = 'PENDING_VERIFICATION';
    }
    if (typeof shop.reviewVersion !== 'number') {
      updateSet.reviewVersion = 0;
    }
    if (shop.pendingChanges === undefined) {
      updateSet.pendingChanges = null;
    }
    if (typeof shop.contactVerified !== 'boolean') {
      updateSet.contactVerified = false;
    }
    if (!Array.isArray(shop.verificationHistory)) {
      updateSet.verificationHistory = [];
    }

    if (Object.keys(updateSet).length > 0) {
      needingDefaultsCount++;
      if (apply) {
        const res = await shopsCol.updateOne({ _id: shop._id }, { $set: updateSet });
        if (res.modifiedCount > 0) modifiedShops++;
      }
    }
  }

  console.log(`=== MIGRATION 003 (verification lifecycle) MODE=${apply ? 'APPLY' : 'DRY_RUN'} ===`);
  console.log(
    `SHOPS_SCANNED=${shops.length} LEGACY_PENDING=${legacyPendingCount} ELIGIBLE_UPDATES=${needingDefaultsCount} MODIFIED_SHOPS=${modifiedShops}`
  );

  await mongoose.disconnect();
}

runMigration().catch(async (err) => {
  console.error('Migration 003 failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
