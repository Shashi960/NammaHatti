/**
 * WayBasket Migration 008 — Financial Ledger Indexes, Rule Versioning, Promotions & Historical Reconciliation Markers.
 *
 * Defaults to DRY_RUN (zero writes). Pass `--apply` to execute.
 * - Never fabricates historical earnings, payment confirmations, or settlements.
 * - Marks historical pre-Phase-8 orders lacking Phase 8 pricing snapshots / ledger entries
 *   with `requiresFinancialReconciliation: true` when active/delivered so finance reviewers know honestly.
 * - Synchronizes unique indexes across FinancialLedger, PromotionRedemption, CodRecord, SettlementRecord, RiskAlert.
 */
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/localmesh';

function parseArg(prefix: string, fallback: string): string {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

async function ensureIndexIfMissing(
  col: {
    indexes: () => Promise<any[]>;
    createIndex: (spec: Record<string, any>, options?: Record<string, any>) => Promise<any>;
  },
  spec: Record<string, any>,
  options: Record<string, any> & { name: string },
  apply: boolean
): Promise<boolean> {
  const existing = await col.indexes().catch(() => []);
  const specStr = JSON.stringify(spec);
  const found = existing.some(
    (idx: any) => idx.name === options.name || JSON.stringify(idx.key) === specStr
  );
  if (found) return false;
  if (apply) {
    await col.createIndex(spec, options);
  }
  return true;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const rulesColName = parseArg('--rules-col=', 'businessrules');
  const ordersColName = parseArg('--orders-col=', 'orders');
  const ledgerColName = parseArg('--ledger-col=', 'financialledgers');
  const promoColName = parseArg('--promos-col=', 'promotionredemptions');
  const codColName = parseArg('--cod-col=', 'codrecords');
  const settleColName = parseArg('--settlements-col=', 'settlementrecords');
  const riskColName = parseArg('--risk-col=', 'riskalerts');

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db!;

  const rulesCol = db.collection(rulesColName);
  const ordersCol = db.collection(ordersColName);
  const ledgerCol = db.collection(ledgerColName);
  const promoCol = db.collection(promoColName);
  const codCol = db.collection(codColName);
  const settleCol = db.collection(settleColName);
  const riskCol = db.collection(riskColName);

  // 1. Backfill new BusinessRules configuration defaults without altering existing fees
  const rulesFilter = {
    $or: [
      { ruleVersion: { $exists: false } },
      { urgentMinFee: { $exists: false } },
      { freeDeliveryThresholdRupees: { $exists: false } },
      { tipSuggestionsRupees: { $exists: false } },
    ],
  };
  const proposedRules = await rulesCol.countDocuments(rulesFilter);
  let modifiedRules = 0;

  if (apply && proposedRules > 0) {
    const r = await rulesCol.updateMany(rulesFilter, [
      {
        $set: {
          ruleVersion: { $ifNull: ['$ruleVersion', 1] },
          urgentMinFee: { $ifNull: ['$urgentMinFee', 50] },
          urgentMaxFee: { $ifNull: ['$urgentMaxFee', 100] },
          urgentPerKmFee: { $ifNull: ['$urgentPerKmFee', 10] },
          urgentPartnerSharePercent: { $ifNull: ['$urgentPartnerSharePercent', 85] },
          distanceFreeKm: { $ifNull: ['$distanceFreeKm', 5] },
          distancePerExtraKmFee: { $ifNull: ['$distancePerExtraKmFee', 5] },
          weightFreeKg: { $ifNull: ['$weightFreeKg', 3] },
          weightPerExtraKgFee: { $ifNull: ['$weightPerExtraKgFee', 5] },
          firstOrderFreeDeliveryEnabled: { $ifNull: ['$firstOrderFreeDeliveryEnabled', false] },
          freeDeliveryAboveSubtotalEnabled: { $ifNull: ['$freeDeliveryAboveSubtotalEnabled', false] },
          freeDeliveryThresholdRupees: { $ifNull: ['$freeDeliveryThresholdRupees', 100] },
          promotionBudgetRupees: { $ifNull: ['$promotionBudgetRupees', 0] },
          promotionSpendPaise: { $ifNull: ['$promotionSpendPaise', 0] },
          tipSuggestionsRupees: { $ifNull: ['$tipSuggestionsRupees', [10, 20, 30, 50]] },
          maxOrderTotalPaise: { $ifNull: ['$maxOrderTotalPaise', 10000000] },
          settlementMinEligibleHours: { $ifNull: ['$settlementMinEligibleHours', 0] },
        },
      },
    ]);
    modifiedRules = r.modifiedCount;
  }

  // 2. Flag legacy pre-Phase-8 orders that lack pricingRuleVersion / ledger evidence
  // NEVER invent ledger entries or fabricate historical earnings!
  const legacyOrderFilter = {
    requiresFinancialReconciliation: { $exists: false },
    $or: [{ pricingRuleVersion: { $exists: false } }, { originalDeliveryFeePaise: { $exists: false } }],
  };
  const proposedOrders = await ordersCol.countDocuments(legacyOrderFilter);
  let modifiedOrders = 0;

  if (apply && proposedOrders > 0) {
    const res = await ordersCol.updateMany(legacyOrderFilter, [
      {
        $set: {
          pricingRuleVersion: { $ifNull: ['$pricingRuleVersion', 0] },
          originalDeliveryFeePaise: {
            $ifNull: [
              '$originalDeliveryFeePaise',
              { $ifNull: ['$deliveryFeePaise', { $multiply: [{ $ifNull: ['$deliveryFee', 0] }, 100] }] },
            ],
          },
          deliveryDiscountPaise: { $ifNull: ['$deliveryDiscountPaise', 0] },
          platformSubsidyPaise: { $ifNull: ['$platformSubsidyPaise', 0] },
          shopSubsidyContributionPaise: { $ifNull: ['$shopSubsidyContributionPaise', 0] },
          promotionApplied: { $ifNull: ['$promotionApplied', 'NONE'] },
          isUrgentDedicated: { $ifNull: ['$isUrgentDedicated', false] },
          allowRoutePooling: { $ifNull: ['$allowRoutePooling', true] },
          tipPaise: { $ifNull: ['$tipPaise', 0] },
          codStatus: {
            $ifNull: [
              '$codStatus',
              {
                $cond: [
                  { $eq: ['$paymentStatus', 'REFUNDED'] },
                  'REFUNDED',
                  {
                    $cond: [
                      { $and: [{ $eq: ['$paymentMethod', 'COD'] }, { $eq: ['$paymentStatus', 'PAID'] }] },
                      'RECONCILED',
                      'PAYMENT_PENDING',
                    ],
                  },
                ],
              },
            ],
          },
          shopNetPayablePaise: {
            $ifNull: [
              '$shopNetPayablePaise',
              {
                $max: [
                  0,
                  {
                    $subtract: [
                      { $ifNull: ['$subtotalPaise', { $multiply: [{ $ifNull: ['$subtotal', 0] }, 100] }] },
                      { $ifNull: ['$shopCommissionPaise', 0] },
                    ],
                  },
                ],
              },
            ],
          },
          requiresFinancialReconciliation: true,
        },
      },
    ]);
    modifiedOrders = res.modifiedCount;
  }

  // 3. Synchronize Phase 8 unique & lookup indexes
  const indexSpecs: Array<{
    col: any;
    spec: Record<string, any>;
    options: Record<string, any> & { name: string };
  }> = [
    { col: ledgerCol, spec: { transactionRef: 1 }, options: { unique: true, name: 'uniq_ledger_txn_ref' } },
    { col: ledgerCol, spec: { idempotencyKey: 1 }, options: { unique: true, name: 'uniq_ledger_idemp_key' } },
    { col: ledgerCol, spec: { shopId: 1, timestamp: -1 }, options: { name: 'idx_ledger_shop_time' } },
    { col: ledgerCol, spec: { partnerId: 1, timestamp: -1 }, options: { name: 'idx_ledger_partner_time' } },
    {
      col: promoCol,
      spec: { customerId: 1, promotionType: 1 },
      options: {
        unique: true,
        partialFilterExpression: {
          promotionType: 'FIRST_ORDER_FREE_DELIVERY',
          status: 'APPLIED',
        },
        name: 'uniq_first_order_promo_per_customer',
      },
    },
    { col: codCol, spec: { orderId: 1 }, options: { unique: true, name: 'uniq_cod_order' } },
    { col: settleCol, spec: { settlementRef: 1 }, options: { unique: true, name: 'uniq_settlement_ref' } },
    { col: settleCol, spec: { idempotencyKey: 1 }, options: { unique: true, name: 'uniq_settlement_idemp' } },
    {
      col: riskCol,
      spec: { dedupeKey: 1 },
      options: {
        unique: true,
        partialFilterExpression: { status: { $in: ['OPEN', 'ACKNOWLEDGED'] } },
        name: 'uniq_open_risk_alert_dedupe',
      },
    },
  ];

  let proposedIndexes = 0;
  let createdIndexes = 0;
  for (const idx of indexSpecs) {
    const missing = await ensureIndexIfMissing(idx.col, idx.spec, idx.options, apply);
    if (missing) {
      proposedIndexes++;
      if (apply) createdIndexes++;
    }
  }

  console.log(`MODE=${apply ? 'APPLY' : 'DRY_RUN'}`);
  console.log(`PROPOSED_RULES=${proposedRules}`);
  console.log(`PROPOSED_ORDERS=${proposedOrders}`);
  console.log(`PROPOSED_INDEXES=${proposedIndexes}`);
  console.log(`MODIFIED_RULES=${apply ? modifiedRules : 0}`);
  console.log(`MODIFIED_ORDERS=${apply ? modifiedOrders : 0}`);
  console.log(`CREATED_INDEXES=${apply ? createdIndexes : 0}`);
  console.log(`ACTUAL_WRITES=${apply ? modifiedRules + modifiedOrders + createdIndexes : 0}`);

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 008 failed:', err);
  process.exit(1);
});
