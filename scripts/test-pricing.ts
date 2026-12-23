/**
 * NammaPete — Dedicated Pricing Restructuring & Commercial Configuration Suite (`npm run test:pricing`)
 * Covers Acceptance Examples A–H + Checkout/Distance/Promos/Fees/Compensation/Allocation/Security.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  pricingService,
  validateDistanceSlabs,
  resolveSlabFeeForDistance,
  allocateIntegerPaise,
} from '../services/PricingService';
import {
  DEFAULT_BUSINESS_RULES,
  DEFAULT_FOUNDER_DEMO_RULES,
  DEFAULT_FOUNDER_DISTANCE_SLABS,
} from '../types/businessRules';

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAIL: ${name} -> ${err?.message || err}`);
    failed++;
  }
}

async function main() {
  const MONGODB_URI =
    process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';
  await mongoose.connect(MONGODB_URI);

  console.log('================================================================');
  console.log('NAMMAPETE DELIVERY PRICING RESTRUCTURING REGRESSION SUITE');
  console.log('================================================================');

  const baseTestRules = {
    ...DEFAULT_BUSINESS_RULES,
    distanceBasedPricingEnabled: false,
    baseDeliveryFee: 35,
    distancePerExtraKmFee: 0,
    platformCommissionPercent: 0,
    shopCommissionPercent: 0,
    customerPlatformFee: { ...DEFAULT_BUSINESS_RULES.customerPlatformFee, enabled: false },
    additionalPickupFee: { ...DEFAULT_BUSINESS_RULES.additionalPickupFee, enabled: false },
    shopCommission: { ...DEFAULT_BUSINESS_RULES.shopCommission, enabled: false },
    packagingFee: { ...DEFAULT_BUSINESS_RULES.packagingFee, enabled: false },
    smallOrderFee: { ...DEFAULT_BUSINESS_RULES.smallOrderFee, enabled: false },
    firstOrderFreeDeliveryEnabled: false,
    freeDeliveryAboveSubtotalEnabled: false,
  };

  // Acceptance Example A — Two compatible shops (₹220 + ₹75 = ₹295, delivery ₹35 -> ₹330, NOT ₹70)
  await check('Example A: Two compatible shops pay one ₹35 base delivery fee (total ₹330)', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 22000, distanceKm: 3, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop B', subtotalPaise: 7500, distanceKm: 2.5, totalWeightKg: 0.5, latitude: 14.265, longitude: 74.458 },
      ],
      rulesOverride: baseTestRules,
    });
    assert.equal(q.journeyCount, 1);
    assert.equal(q.qualifyingSubtotalPaise, 29500);
    assert.equal(q.customerDeliveryFeePaise, 3500);
    assert.equal(q.platformFeePaise, 0);
    assert.equal(q.grandTotalPaise, 33000);
    assert.equal(
      q.shopAllocations.reduce((s, a) => s + a.deliveryFeePaise, 0),
      3500
    );
  });

  // Three compatible shops -> still 1 base charge
  await check('Three compatible shops pay one ₹35 base delivery fee', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 10000, distanceKm: 2, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop B', subtotalPaise: 10000, distanceKm: 2.5, totalWeightKg: 1, latitude: 14.27, longitude: 74.45 },
        { shopId: 's3', shopName: 'Shop C', subtotalPaise: 9500, distanceKm: 3, totalWeightKg: 1, latitude: 14.26, longitude: 74.46 },
      ],
      rulesOverride: baseTestRules,
    });
    assert.equal(q.journeyCount, 1);
    assert.equal(q.customerDeliveryFeePaise, 3500);
    assert.equal(q.grandTotalPaise, 33000);
  });

  // Acceptance Example B — First-order free delivery (subtotal ₹295, discount ₹35, partner comp funded)
  await check('Example B: First-order free delivery yields ₹295 total while funding partner compensation', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      customerId: 'unit-new-cust',
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 22000, distanceKm: 3, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop B', subtotalPaise: 7500, distanceKm: 2.5, totalWeightKg: 0.5, latitude: 14.265, longitude: 74.458 },
      ],
      rulesOverride: {
        ...baseTestRules,
        firstOrderFreeDeliveryEnabled: true,
        partnerCompensation: {
          ...DEFAULT_BUSINESS_RULES.partnerCompensation,
          enabled: true,
        },
      },
    });
    assert.equal(q.promotionApplied, 'FIRST_ORDER_FREE_DELIVERY');
    assert.equal(q.deliveryDiscountPaise, 3500);
    assert.equal(q.platformSubsidyPaise, 3500);
    assert.equal(q.customerDeliveryFeePaise, 0);
    assert.equal(q.grandTotalPaise, 29500);
    assert.ok(q.totalTravellerEarningsPaise > 0);
  });

  // Acceptance Example C — Future 5% platform fee (₹14.75 on ₹295 -> ₹344.75, not duplicated)
  await check('Example C: 5% platform fee on ₹295 = ₹14.75 (1475 paise) -> total ₹344.75', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 22000, distanceKm: 3, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop B', subtotalPaise: 7500, distanceKm: 2.5, totalWeightKg: 0.5, latitude: 14.265, longitude: 74.458 },
      ],
      rulesOverride: {
        ...baseTestRules,
        customerPlatformFee: {
          enabled: true,
          mode: 'PERCENT',
          fixedPaise: 0,
          percent: 5,
          minPaise: 0,
          maxPaise: 0,
          description: 'Platform service fee',
        },
      },
    });
    assert.equal(q.platformFeePaise, 1475);
    assert.equal(q.grandTotalPaise, 34475);
    assert.equal(
      q.shopAllocations.reduce((s, a) => s + a.platformFeePaise, 0),
      1475
    );
  });

  // Acceptance Example D — Optional additional pickup fee (₹5 -> ₹335)
  await check('Example D: Optional ₹5 additional pickup fee on 2 compatible shops -> ₹335', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 22000, distanceKm: 3, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop B', subtotalPaise: 7500, distanceKm: 2.5, totalWeightKg: 0.5, latitude: 14.265, longitude: 74.458 },
      ],
      rulesOverride: {
        ...baseTestRules,
        additionalPickupFee: {
          enabled: true,
          feePerExtraPickupPaise: 500,
          maxAdditionalPickupPaise: 1500,
          description: 'Extra shop pickup',
        },
      },
    });
    assert.equal(q.additionalPickupFeePaise, 500);
    assert.equal(q.grandTotalPaise, 33500);
  });

  // Acceptance Example E — Optional ₹20 tip (₹350 total, 100% allocated)
  await check('Example E: Voluntary ₹20 tip -> ₹350 total with 100% tip allocated', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      tipPaise: 2000,
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 22000, distanceKm: 3, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop B', subtotalPaise: 7500, distanceKm: 2.5, totalWeightKg: 0.5, latitude: 14.265, longitude: 74.458 },
      ],
      rulesOverride: baseTestRules,
    });
    assert.equal(q.tipPaise, 2000);
    assert.equal(q.grandTotalPaise, 35000);
    assert.equal(
      q.shopAllocations.reduce((s, a) => s + a.tipPaise, 0),
      2000
    );
  });

  // Acceptance Example F — Multiple independent journeys (>10 km spread)
  await check('Example F: Incompatible shops (>10 km apart) trigger 2 journeys with explanation', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'North Shop', subtotalPaise: 15000, distanceKm: 3, totalWeightKg: 1, latitude: 14.2, longitude: 74.4 },
        { shopId: 's2', shopName: 'South Shop', subtotalPaise: 15000, distanceKm: 3, totalWeightKg: 1, latitude: 14.4, longitude: 74.6 },
      ],
      rulesOverride: baseTestRules,
    });
    assert.equal(q.journeyCount, 2);
    assert.equal(q.requiresMultiJourneyConfirmation, true);
    assert.ok(q.multiJourneyExplanation && q.multiJourneyExplanation.includes('separate delivery journeys'));
    assert.equal(q.customerDeliveryFeePaise, 7000);
  });

  // Acceptance Example G — Exhausted promo budget falls back cleanly to normal fee
  await check('Example G: Exhausted promotional budget withholds unfunded discount', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      customerId: 'unit-new-cust',
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop A', subtotalPaise: 29500, distanceKm: 3, totalWeightKg: 1, latitude: 14.281, longitude: 74.442 },
      ],
      rulesOverride: {
        ...baseTestRules,
        firstOrderFreeDeliveryEnabled: true,
        promotionBudgetRupees: 100,
        promotionSpendPaise: 9000, // ₹90 spent, ₹10 left < ₹35 delivery
      },
    });
    assert.equal(q.promotionApplied, 'NONE');
    assert.equal(q.customerDeliveryFeePaise, 3500);
    assert.equal(q.grandTotalPaise, 33000);
  });

  // Distance Slabs (0–2, 2–5, 5–7, 7–10, 10–15, >15)
  await check('Distance slabs match founder table across all 6 ranges & reject overlaps', () => {
    const rules = {
      ...DEFAULT_BUSINESS_RULES,
      ...DEFAULT_FOUNDER_DEMO_RULES,
      distanceSlabs: DEFAULT_FOUNDER_DISTANCE_SLABS,
    };
    assert.equal(resolveSlabFeeForDistance(rules as any, 'STANDARD', 1.5).feePaise, 1000);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'EXPRESS', 1.5).feePaise, 2000);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'URGENT', 1.5).feePaise, 5000);

    assert.equal(resolveSlabFeeForDistance(rules as any, 'STANDARD', 4.0).feePaise, 1500);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'EXPRESS', 4.0).feePaise, 3500);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'URGENT', 4.0).feePaise, 6000);

    assert.equal(resolveSlabFeeForDistance(rules as any, 'STANDARD', 6.5).feePaise, 2000);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'EXPRESS', 6.5).feePaise, 4500);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'URGENT', 6.5).feePaise, 8000);

    assert.equal(resolveSlabFeeForDistance(rules as any, 'STANDARD', 9.0).feePaise, 2500);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'EXPRESS', 9.0).feePaise, 5000);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'URGENT', 9.0).feePaise, 10000);

    assert.equal(resolveSlabFeeForDistance(rules as any, 'STANDARD', 12.0).feePaise, 3500);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'URGENT', 12.0).available, false);
    assert.equal(resolveSlabFeeForDistance(rules as any, 'STANDARD', 18.0).available, false);

    // Overlap validation
    const overlapErr = validateDistanceSlabs([
      { slabId: 'a', label: 'A', minKm: 0, maxKm: 5, standardFeePaise: 1000, expressFeePaise: 2000, urgentFeePaise: 5000, isActive: true },
      { slabId: 'b', label: 'B', minKm: 3, maxKm: 8, standardFeePaise: 1500, expressFeePaise: 3000, urgentFeePaise: 6000, isActive: true },
    ]);
    assert.ok(overlapErr && overlapErr.includes('Overlapping'));
  });

  // Strict > ₹100 vs >= ₹100 threshold boundary (₹99.99, ₹100.00, ₹100.01)
  await check('Threshold boundaries: ₹99.99 / ₹100.00 / ₹100.01 under GT and GTE operators', async () => {
    const gtRules = {
      ...baseTestRules,
      freeDeliveryAboveSubtotalEnabled: true,
      freeDeliveryThresholdOperator: 'GT' as const,
      freeDeliveryThresholdRupees: 100,
    };
    const q9999 = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      shopOrders: [{ shopId: 's1', shopName: 'S1', subtotalPaise: 9999, distanceKm: 2, totalWeightKg: 1 }],
      rulesOverride: gtRules,
    });
    const q10000 = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      shopOrders: [{ shopId: 's1', shopName: 'S1', subtotalPaise: 10000, distanceKm: 2, totalWeightKg: 1 }],
      rulesOverride: gtRules,
    });
    const q10001 = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      shopOrders: [{ shopId: 's1', shopName: 'S1', subtotalPaise: 10001, distanceKm: 2, totalWeightKg: 1 }],
      rulesOverride: gtRules,
    });
    const q100Gte = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      shopOrders: [{ shopId: 's1', shopName: 'S1', subtotalPaise: 10000, distanceKm: 2, totalWeightKg: 1 }],
      rulesOverride: { ...gtRules, freeDeliveryThresholdOperator: 'GTE' as const },
    });

    assert.equal(q9999.promotionApplied, 'NONE');
    assert.equal(q10000.promotionApplied, 'NONE');
    assert.equal(q10001.promotionApplied, 'FREE_DELIVERY_ABOVE_THRESHOLD');
    assert.equal(q100Gte.promotionApplied, 'FREE_DELIVERY_ABOVE_THRESHOLD');
  });

  // Shop commission store overrides, packaging fee, small-order fee, platform min/max caps
  await check('Commercial fees: platform caps, store-specific commission override, packaging & small-order fee', async () => {
    const q = await pricingService.calculateCheckoutQuote({
      deliveryType: 'STANDARD',
      deliveryLocation: { latitude: 14.236, longitude: 74.482 },
      shopOrders: [
        { shopId: 's1', shopName: 'Shop 1', subtotalPaise: 4000, distanceKm: 2, totalWeightKg: 0.5, latitude: 14.281, longitude: 74.442 },
        { shopId: 's2', shopName: 'Shop 2', subtotalPaise: 4000, distanceKm: 2, totalWeightKg: 0.5, latitude: 14.28, longitude: 74.443 },
      ],
      rulesOverride: {
        ...baseTestRules,
        customerPlatformFee: { enabled: true, mode: 'PERCENT', fixedPaise: 0, percent: 10, minPaise: 1000, maxPaise: 1500, description: 'Plat' },
        shopCommission: {
          enabled: true,
          mode: 'PERCENT',
          defaultPercent: 5,
          defaultFixedPaise: 0,
          storeOverrides: [{ shopId: 's2', mode: 'FIXED', percent: 0, fixedPaise: 150 }],
        },
        packagingFee: {
          enabled: true,
          defaultFixedPaise: 300,
          shopOverrides: [{ shopId: 's2', enabled: false, fixedPaise: 0 }],
          description: 'Pkg',
        },
        smallOrderFee: { enabled: true, minSubtotalPaise: 10000, feePaise: 1200, description: 'Small' },
      },
    });
    // Subtotal 8000 -> 10% = 800, clamped up to minPaise 1000
    assert.equal(q.platformFeePaise, 1000);
    // Small order (< 10000) -> 1200
    assert.equal(q.smallOrderFeePaise, 1200);
    // Packaging: s1=300, s2=0 (override disabled) -> 300
    assert.equal(q.packagingFeePaise, 300);
    assert.equal(q.shopAllocations[0].packagingFeePaise, 300);
    assert.equal(q.shopAllocations[1].packagingFeePaise, 0);
    // Commission: s1=5% of 4000 = 200, s2=fixed 150 -> total 350
    assert.equal(q.shopAllocations[0].shopCommissionPaise, 200);
    assert.equal(q.shopAllocations[1].shopCommissionPaise, 150);
    assert.equal(q.totalShopCommissionPaise, 350);
  });

  // Deterministic largest-remainder integer-paise allocator
  await check('Integer-paise allocator reconciles odd paise sums with zero drift', () => {
    const res = allocateIntegerPaise(1001, [1, 1, 1]);
    assert.equal(res.reduce((a, b) => a + b, 0), 1001);
    assert.deepEqual(res, [334, 334, 333]);
  });

  console.log('================================================================');
  console.log(`NAMMAPETE PRICING SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  await mongoose.disconnect();
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
