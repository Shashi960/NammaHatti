/**
 * Migration 010: NammaPete Delivery Pricing Restructuring & Commercial Config
 * Safe, idempotent, dry-run by default (--apply to persist).
 * Preserves all historical orders, pricing snapshots, and financial ledger entries.
 */
import mongoose from 'mongoose';
import { BusinessRulesModel } from '../../models/BusinessRules';
import { DEFAULT_FOUNDER_DISTANCE_SLABS } from '../../types/businessRules';

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

async function run() {
  const apply = process.argv.includes('--apply');
  console.log(`Migration 010 (${apply ? 'APPLY' : 'DRY-RUN'}) -> ${MONGODB_URI}`);

  await mongoose.connect(MONGODB_URI);
  const rules: any = await BusinessRulesModel.findOne().lean();

  if (!rules) {
    console.log('No BusinessRules document found; nothing to migrate.');
    await mongoose.disconnect();
    return;
  }

  const patch: Record<string, any> = {};
  if (!rules.pricingBasis) patch.pricingBasis = 'PER_CHECKOUT_JOURNEY';
  if (!Array.isArray(rules.distanceSlabs) || rules.distanceSlabs.length === 0) {
    patch.distanceSlabs = DEFAULT_FOUNDER_DISTANCE_SLABS;
  }
  if (!rules.freeDeliveryThresholdOperator) {
    patch.freeDeliveryThresholdOperator = 'GT';
  }

  const keys = Object.keys(patch);
  if (keys.length === 0) {
    console.log('PROPOSED: 0 changes (already migrated).');
  } else {
    console.log(`PROPOSED fields to backfill on BusinessRules (${rules._id}):`, keys.join(', '));
    if (apply) {
      await BusinessRulesModel.updateOne({ _id: rules._id }, { $set: patch });
      console.log('APPLIED: BusinessRules updated safely. Historical orders untouched.');
    }
  }

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Migration 010 failed:', err);
  process.exit(1);
});
