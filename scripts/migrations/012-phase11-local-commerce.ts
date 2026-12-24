/**
 * Migration 012: Phase 11 Local Commerce, Bilingual Catalog, Offers & Smart Notifications
 * - Dry-run by default; pass --apply to execute index sync & additive defaults.
 * - Preserves all historical products, orders, notifications, assignments, and financial records.
 */
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !process.env[m[1].trim()]) {
        process.env[m[1].trim()] = m[2].trim();
      }
    }
  }
}

loadEnv();

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart?replicaSet=rs0';
  await mongoose.connect(uri);

  const { ProductModel } = await import('../../models/Product');
  const { ShopModel } = await import('../../models/Shop');
  const { ShopOfferModel } = await import('../../models/ShopOffer');
  const { OfferRedemptionModel } = await import('../../models/OfferRedemption');
  const { FavoriteShopModel } = await import('../../models/FavoriteShop');
  const { NotificationModel } = await import('../../models/Notification');
  const { NotificationAnnouncementModel } = await import('../../models/NotificationAnnouncement');

  const productsMissingNameEn = await ProductModel.countDocuments({
    $or: [{ nameEn: { $exists: false } }, { nameEn: '' }],
  });
  const shopsMissingAcceptingOrders = await ShopModel.countDocuments({
    acceptingOrders: { $exists: false },
  });

  console.log('================================================================');
  console.log(`MIGRATION 012 — PHASE 11 LOCAL COMMERCE (${apply ? 'APPLY' : 'DRY-RUN'})`);
  console.log('================================================================');
  console.log(`Products needing additive nameEn backfill: ${productsMissingNameEn}`);
  console.log(`Shops needing additive acceptingOrders default: ${shopsMissingAcceptingOrders}`);

  if (apply) {
    await Promise.all([
      ProductModel.syncIndexes(),
      ShopModel.syncIndexes(),
      ShopOfferModel.syncIndexes(),
      OfferRedemptionModel.syncIndexes(),
      FavoriteShopModel.syncIndexes(),
      NotificationModel.syncIndexes(),
      NotificationAnnouncementModel.syncIndexes(),
    ]);

    await ProductModel.updateMany(
      { $or: [{ nameEn: { $exists: false } }, { nameEn: '' }] },
      [{ $set: { nameEn: '$name', lowStockThreshold: { $ifNull: ['$lowStockThreshold', 5] } } }]
    );

    await ShopModel.updateMany(
      { acceptingOrders: { $exists: false } },
      {
        $set: {
          acceptingOrders: true,
          isTemporarilyClosed: false,
          weeklyDaysOpen: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
        },
      }
    );

    console.log('Applied Phase 11 indexes and additive defaults cleanly.');
  } else {
    console.log('Dry-run complete: 0 database writes performed.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 012 failed:', err);
  process.exit(1);
});
