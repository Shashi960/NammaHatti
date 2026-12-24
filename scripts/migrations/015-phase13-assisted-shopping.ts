/**
 * Migration 015: Phase 13 Extension — Assisted Shopping, Universal Lists, Purchase Funding & Calling
 * - Dry-run by default; pass --apply to sync new collection indexes and apply additive Shop defaults.
 * - Preserves all existing users, shops, products, master products, orders, and financial records.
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

  const { ShopModel } = await import('../../models/Shop');
  const { UnregisteredMerchantModel } = await import('../../models/UnregisteredMerchant');
  const { ShopSuggestionModel } = await import('../../models/ShopSuggestion');
  const { MissingProductCandidateModel } = await import('../../models/MissingProductCandidate');
  const { ShoppingRequestModel } = await import('../../models/ShoppingRequest');
  const { AssistedTaskModel } = await import('../../models/AssistedTask');
  const { PurchaseAdvanceModel } = await import('../../models/PurchaseAdvance');

  const shopsMissingMode = await ShopModel.countDocuments({
    managementMode: { $exists: false },
  });

  console.log('================================================================');
  console.log(`MIGRATION 015 — ASSISTED SHOPPING & CALLING (${apply ? 'APPLY' : 'DRY-RUN'})`);
  console.log('================================================================');
  console.log(`Existing shops needing additive managementMode=SELF_MANAGED: ${shopsMissingMode}`);

  if (apply) {
    await Promise.all([
      UnregisteredMerchantModel.syncIndexes(),
      ShopSuggestionModel.syncIndexes(),
      MissingProductCandidateModel.syncIndexes(),
      ShoppingRequestModel.syncIndexes(),
      AssistedTaskModel.syncIndexes(),
      PurchaseAdvanceModel.syncIndexes(),
    ]);

    await ShopModel.updateMany(
      { managementMode: { $exists: false } },
      { $set: { managementMode: 'SELF_MANAGED' } }
    );

    console.log('Applied Migration 015 indexes and additive shop defaults.');
  } else {
    console.log('Dry-run complete (no writes performed). Pass --apply to apply.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 015 failed:', err);
  process.exit(1);
});
