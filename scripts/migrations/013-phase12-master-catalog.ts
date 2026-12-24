/**
 * Migration 013: Phase 12 Master Product Catalog & Rapid Shop Onboarding
 * - Dry-run by default; pass --apply to sync indexes and apply additive defaults.
 * - Preserves all existing Product._id, prices, stock, orders, and historical snapshots.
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

  const { MasterProductModel } = await import('../../models/MasterProduct');
  const { ShopTemplateModel } = await import('../../models/ShopTemplate');
  const { ProductModel } = await import('../../models/Product');

  const [productsMissingDraftFlag, productsMissingSubStatus, masterCount, templateCount] =
    await Promise.all([
      ProductModel.countDocuments({ isDraft: { $exists: false } }),
      ProductModel.countDocuments({ catalogSubmissionStatus: { $exists: false } }),
      MasterProductModel.countDocuments({}),
      ShopTemplateModel.countDocuments({}),
    ]);

  console.log('================================================================');
  console.log(`MIGRATION 013 — PHASE 12 MASTER CATALOG (${apply ? 'APPLY' : 'DRY-RUN'})`);
  console.log('================================================================');
  console.log(`Existing MasterProducts: ${masterCount}`);
  console.log(`Existing ShopTemplates: ${templateCount}`);
  console.log(`Products needing additive isDraft=false default: ${productsMissingDraftFlag}`);
  console.log(
    `Products needing additive catalogSubmissionStatus=NONE default: ${productsMissingSubStatus}`
  );

  if (apply) {
    await Promise.all([
      MasterProductModel.syncIndexes(),
      ShopTemplateModel.syncIndexes(),
      ProductModel.collection.createIndex(
        { shopId: 1, masterProductId: 1 },
        {
          unique: true,
          partialFilterExpression: {
            masterProductId: { $type: 'string', $gt: '' },
            isArchived: { $eq: false },
          },
          name: 'uniq_shop_master_product',
        }
      ),
    ]);

    await ProductModel.updateMany(
      { isDraft: { $exists: false } },
      { $set: { isDraft: false } }
    );
    await ProductModel.updateMany(
      { catalogSubmissionStatus: { $exists: false } },
      { $set: { catalogSubmissionStatus: 'NONE' } }
    );
    console.log('Applied Migration 013 indexes and additive defaults.');
  } else {
    console.log('Dry-run complete (no writes performed). Pass --apply to apply.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 013 failed:', err);
  process.exit(1);
});
