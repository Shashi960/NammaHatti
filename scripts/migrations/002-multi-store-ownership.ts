/**
 * Phase 3 Idempotent Migration 002: Multi-Store Ownership & Index Verification
 *
 * Defaults to DRY-RUN mode. Pass `--apply` to persist role backfills and indexes.
 * Usage:
 *   npx tsx scripts/migrations/002-multi-store-ownership.ts
 *   npx tsx scripts/migrations/002-multi-store-ownership.ts --apply
 *   npx tsx scripts/migrations/002-multi-store-ownership.ts --apply --uri "mongodb://..."
 *
 * Testing options:
 *   --users-col <collectionName>  (default: users)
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
  const usersColName = getArg('--users-col', 'users');
  const shopsColName = getArg('--shops-col', 'shops');

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const usersCol = db.collection(usersColName);
  const shopsCol = db.collection(shopsColName);

  const users = await usersCol.find({}).toArray();
  const shops = await shopsCol.find({}).toArray();

  const userMap = new Map<string, any>();
  for (const u of users) {
    userMap.set(String(u._id), u);
  }

  const shopMap = new Map<string, any>();
  for (const s of shops) {
    shopMap.set(String(s._id), s);
  }

  let orphanedShops = 0;
  let ownershipConflicts = 0;
  const ownersNeedingShopRole = new Set<string>();

  for (const shop of shops) {
    const shopIdStr = String(shop._id);
    const ownerId = shop.ownerId ? String(shop.ownerId) : '';
    const ownerDoc = ownerId ? userMap.get(ownerId) : null;

    if (!ownerDoc) {
      orphanedShops++;
      console.warn(
        `[ORPHAN] Shop "${shop.businessName || shopIdStr}" (${shopIdStr}) references missing ownerId "${ownerId || 'NONE'}".`
      );
      continue;
    }

    const existingRoles: string[] = Array.isArray(ownerDoc.roles) && ownerDoc.roles.length > 0
      ? ownerDoc.roles
      : [ownerDoc.role || 'CUSTOMER'];

    if (!existingRoles.includes('SHOP') && ownerDoc.role !== 'ADMIN') {
      ownersNeedingShopRole.add(ownerId);
    }
  }

  // Detect conflicting legacy User.shopId pointers without silently overwriting
  for (const u of users) {
    if (u.shopId) {
      const legacyShop = shopMap.get(String(u.shopId));
      if (!legacyShop) {
        ownershipConflicts++;
        console.warn(
          `[CONFLICT] User "${u.email || u._id}" has legacy shopId "${u.shopId}" which does not exist in ${shopsColName}.`
        );
      } else if (String(legacyShop.ownerId) !== String(u._id)) {
        ownershipConflicts++;
        console.warn(
          `[CONFLICT] User "${u.email || u._id}" (${u._id}) references shopId "${u.shopId}" whose Shop.ownerId is "${legacyShop.ownerId}".`
        );
      }
    }
  }

  let modifiedUsers = 0;
  let indexesVerified = 0;

  if (apply) {
    for (const ownerId of ownersNeedingShopRole) {
      const u = userMap.get(ownerId);
      if (!u) continue;
      const baseRoles = Array.isArray(u.roles) && u.roles.length > 0
        ? u.roles
        : [u.role || 'CUSTOMER'];
      if (baseRoles.includes('SHOP')) continue;

      const updatedRoles = Array.from(new Set([...baseRoles, 'SHOP']));
      const res = await usersCol.updateOne(
        { _id: u._id },
        { $set: { roles: updatedRoles } }
      );
      if (res.modifiedCount > 0) modifiedUsers++;
    }

    await shopsCol.createIndex({ ownerId: 1, createdAt: -1 });
    await shopsCol.createIndex({ ownerId: 1, verificationStatus: 1 });
    indexesVerified = 2;
  }

  console.log(`=== MIGRATION 002 (multi-store ownership) MODE=${apply ? 'APPLY' : 'DRY_RUN'} ===`);
  console.log(
    `USERS_SCANNED=${users.length} SHOPS_SCANNED=${shops.length} ORPHANED_SHOPS=${orphanedShops} OWNERSHIP_CONFLICTS=${ownershipConflicts} USERS_MISSING_SHOP_ROLE=${ownersNeedingShopRole.size} MODIFIED_USERS=${modifiedUsers} INDEXES_VERIFIED=${indexesVerified}`
  );

  await mongoose.disconnect();
}

runMigration().catch(async (err) => {
  console.error('Migration 002 failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
