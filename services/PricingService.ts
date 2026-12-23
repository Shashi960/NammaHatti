import { BusinessRulesModel } from '@/models/BusinessRules';
import { PromotionRedemptionModel } from '@/models/PromotionRedemption';
import { OrderModel } from '@/models/Order';
import {
  BusinessRulesConfig,
  DEFAULT_BUSINESS_RULES,
  DEFAULT_FOUNDER_DISTANCE_SLABS,
  DeliveryDistanceSlab,
} from '@/types/businessRules';
import { DeliveryType } from '@/types/order';
import { PromotionType } from '@/types/finance';
import { toPaise, fromPaise, computePercentagePaise } from '@/lib/money';
import { haversineDistanceKm } from '@/services/MapService';
import { isValidCoordPair } from '@/lib/navigation';

export interface FeeCalculation {
  subtotal: number;
  subtotalPaise: number;
  originalDeliveryFeePaise: number;
  deliveryDiscountPaise: number;
  platformSubsidyPaise: number;
  deliveryFee: number;
  deliveryFeePaise: number;
  platformFee: number;
  platformFeePaise: number;
  additionalPickupFeePaise: number;
  packagingFeePaise: number;
  smallOrderFeePaise: number;
  travellerEarnings: number;
  travellerEarningsPaise: number;
  shopCommission: number;
  shopCommissionPaise: number;
  shopNetPayablePaise: number;
  total: number;
  totalPaise: number;
  deliveryType: DeliveryType;
  rulesUsed: {
    ruleVersion: number;
    pricingBasis: string;
    baseDeliveryFee: number;
    expressDeliveryFee: number;
    urgentMinFee: number;
    urgentMaxFee: number;
    platformCommissionPercent: number;
    shopCommissionPercent: number;
    travellerPayoutSharePercent: number;
    urgentPartnerSharePercent: number;
  };
}

export interface ShopQuoteInput {
  shopId: string;
  shopName: string;
  subtotalPaise: number;
  distanceKm: number;
  totalWeightKg: number;
  minOrderAmountPaise?: number;
  latitude?: number;
  longitude?: number;
}

export interface ShopQuoteAllocation extends FeeCalculation {
  shopId: string;
  shopName: string;
  tipPaise: number;
  tipAllocationRule: string;
  customerPayableWithTipPaise: number;
}

export interface CheckoutQuoteResult {
  pricingRuleVersion: number;
  pricingRuleSnapshot: Record<string, any>;
  pricingBasis: 'PER_CHECKOUT_JOURNEY' | 'PER_SHOP_LEGACY';
  deliveryType: DeliveryType;
  deliveryCategoryAvailable: boolean;
  deliveryCategoryReason?: string;
  isUrgentDedicated: boolean;
  allowRoutePooling: boolean;
  journeyCount: number;
  compatibleSingleJourney: boolean;
  requiresMultiJourneyConfirmation: boolean;
  multiJourneyExplanation?: string;
  pricingDistanceKm: number;
  isDistanceEstimate: boolean;
  promotionApplied: PromotionType;
  promotionLabel: string;
  qualifyingSubtotalPaise: number;
  freeDeliveryThresholdPaise: number;
  amountNeededToQualifyPaise: number;
  originalDeliveryFeePaise: number;
  additionalPickupFeePaise: number;
  deliveryDiscountPaise: number;
  platformSubsidyPaise: number;
  customerDeliveryFeePaise: number;
  platformFeePaise: number;
  packagingFeePaise: number;
  smallOrderFeePaise: number;
  additionalFeesPaise: number;
  tipPaise: number;
  tipAllocationRule: string;
  grandTotalPaise: number;
  totalTravellerEarningsPaise: number;
  totalShopCommissionPaise: number;
  totalShopNetPayablePaise: number;
  shopAllocations: ShopQuoteAllocation[];
}

export interface IPricingService {
  getRules(): Promise<BusinessRulesConfig>;
  calculateFees(subtotal: number, deliveryType: DeliveryType, distanceKm?: number): Promise<FeeCalculation>;
  calculateFeesFromPaise(
    subtotalPaise: number,
    deliveryType: DeliveryType,
    distanceKm?: number,
    weightKg?: number
  ): Promise<FeeCalculation>;
}

/**
 * Validates admin-submitted distance slabs for negative values, inverted bounds, and overlaps.
 */
export function validateDistanceSlabs(slabs: DeliveryDistanceSlab[]): string | null {
  if (!Array.isArray(slabs) || slabs.length === 0) {
    return 'At least one distance slab is required';
  }
  const active = slabs
    .filter((s) => s.isActive !== false)
    .slice()
    .sort((a, b) => a.minKm - b.minKm);

  for (let i = 0; i < active.length; i++) {
    const s = active[i];
    if (!Number.isFinite(s.minKm) || s.minKm < 0) {
      return `Invalid minKm on slab "${s.label || s.slabId}"`;
    }
    if (s.maxKm !== null && (!Number.isFinite(s.maxKm) || s.maxKm <= s.minKm)) {
      return `maxKm must be greater than minKm on slab "${s.label || s.slabId}"`;
    }
    for (const fee of [s.standardFeePaise, s.expressFeePaise, s.urgentFeePaise]) {
      if (fee !== null && (!Number.isFinite(fee) || fee < 0)) {
        return `Negative fee is not permitted on slab "${s.label || s.slabId}"`;
      }
    }
    if (i > 0) {
      const prev = active[i - 1];
      if (prev.maxKm === null || s.minKm < prev.maxKm) {
        return `Overlapping distance slabs: "${prev.label || prev.slabId}" and "${s.label || s.slabId}"`;
      }
    }
  }
  return null;
}

/**
 * Deterministic largest-remainder integer-paise allocator.
 * Guarantees sum(result) === totalPaise with zero paise drift.
 */
export function allocateIntegerPaise(totalPaise: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (totalPaise === 0) return new Array(n).fill(0);
  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 1));
  const sumW = safeWeights.reduce((a, b) => a + b, 0);
  if (sumW <= 0) {
    const base = Math.floor(totalPaise / n);
    const rem = totalPaise % n;
    return safeWeights.map((_, idx) => base + (idx < rem ? 1 : 0));
  }
  const exacts = safeWeights.map((w) => (totalPaise * w) / sumW);
  const floors = exacts.map((v) => Math.floor(v));
  let remainder = totalPaise - floors.reduce((a, b) => a + b, 0);
  const ranked = exacts
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
  for (let i = 0; i < ranked.length && remainder > 0; i++) {
    floors[ranked[i].idx] += 1;
    remainder--;
  }
  return floors;
}

export function normalizeRules(doc: any): BusinessRulesConfig {
  return {
    ...DEFAULT_BUSINESS_RULES,
    ...(doc || {}),
    ruleVersion: Number(doc?.ruleVersion) || 1,
    pricingBasis:
      doc?.pricingBasis === 'PER_SHOP_LEGACY' ? 'PER_SHOP_LEGACY' : 'PER_CHECKOUT_JOURNEY',
    distanceBasedPricingEnabled:
      doc?.distanceBasedPricingEnabled ?? DEFAULT_BUSINESS_RULES.distanceBasedPricingEnabled,
    standardDeliveryEnabled:
      doc?.standardDeliveryEnabled ?? DEFAULT_BUSINESS_RULES.standardDeliveryEnabled,
    expressDeliveryEnabled:
      doc?.expressDeliveryEnabled ?? DEFAULT_BUSINESS_RULES.expressDeliveryEnabled,
    urgentDeliveryEnabled:
      doc?.urgentDeliveryEnabled ?? DEFAULT_BUSINESS_RULES.urgentDeliveryEnabled,
    maxStandardDistanceKm: Number(
      doc?.maxStandardDistanceKm ?? DEFAULT_BUSINESS_RULES.maxStandardDistanceKm
    ),
    maxExpressDistanceKm: Number(
      doc?.maxExpressDistanceKm ?? DEFAULT_BUSINESS_RULES.maxExpressDistanceKm
    ),
    maxUrgentDistanceKm: Number(
      doc?.maxUrgentDistanceKm ?? DEFAULT_BUSINESS_RULES.maxUrgentDistanceKm
    ),
    distanceSlabs:
      Array.isArray(doc?.distanceSlabs) && doc.distanceSlabs.length > 0
        ? doc.distanceSlabs
        : DEFAULT_FOUNDER_DISTANCE_SLABS,
    urgentMinFee: Number(doc?.urgentMinFee ?? DEFAULT_BUSINESS_RULES.urgentMinFee),
    urgentMaxFee: Number(doc?.urgentMaxFee ?? DEFAULT_BUSINESS_RULES.urgentMaxFee),
    urgentPerKmFee: Number(doc?.urgentPerKmFee ?? DEFAULT_BUSINESS_RULES.urgentPerKmFee),
    urgentPartnerSharePercent: Number(
      doc?.urgentPartnerSharePercent ?? DEFAULT_BUSINESS_RULES.urgentPartnerSharePercent
    ),
    distanceFreeKm: Number(doc?.distanceFreeKm ?? DEFAULT_BUSINESS_RULES.distanceFreeKm),
    distancePerExtraKmFee: Number(
      doc?.distancePerExtraKmFee ?? DEFAULT_BUSINESS_RULES.distancePerExtraKmFee
    ),
    weightFreeKg: Number(doc?.weightFreeKg ?? DEFAULT_BUSINESS_RULES.weightFreeKg),
    weightPerExtraKgFee: Number(
      doc?.weightPerExtraKgFee ?? DEFAULT_BUSINESS_RULES.weightPerExtraKgFee
    ),
    customerPlatformFee: {
      ...DEFAULT_BUSINESS_RULES.customerPlatformFee,
      ...(doc?.customerPlatformFee || {}),
    },
    additionalPickupFee: {
      ...DEFAULT_BUSINESS_RULES.additionalPickupFee,
      ...(doc?.additionalPickupFee || {}),
    },
    shopCommission: {
      ...DEFAULT_BUSINESS_RULES.shopCommission,
      ...(doc?.shopCommission || {}),
    },
    packagingFee: {
      ...DEFAULT_BUSINESS_RULES.packagingFee,
      ...(doc?.packagingFee || {}),
    },
    smallOrderFee: {
      ...DEFAULT_BUSINESS_RULES.smallOrderFee,
      ...(doc?.smallOrderFee || {}),
    },
    additionalFees: Array.isArray(doc?.additionalFees) ? doc.additionalFees : [],
    partnerCompensation: {
      ...DEFAULT_BUSINESS_RULES.partnerCompensation,
      ...(doc?.partnerCompensation || {}),
    },
    firstOrderFreeDeliveryEnabled:
      doc?.firstOrderFreeDeliveryEnabled ?? DEFAULT_BUSINESS_RULES.firstOrderFreeDeliveryEnabled,
    freeDeliveryAboveSubtotalEnabled:
      doc?.freeDeliveryAboveSubtotalEnabled ?? DEFAULT_BUSINESS_RULES.freeDeliveryAboveSubtotalEnabled,
    freeDeliveryThresholdOperator:
      doc?.freeDeliveryThresholdOperator === 'GTE' ? 'GTE' : 'GT',
    freeDeliveryThresholdRupees: Number(
      doc?.freeDeliveryThresholdRupees ?? DEFAULT_BUSINESS_RULES.freeDeliveryThresholdRupees
    ),
    expressPromoEnabled:
      doc?.expressPromoEnabled ?? DEFAULT_BUSINESS_RULES.expressPromoEnabled,
    urgentPromoEnabled:
      doc?.urgentPromoEnabled ?? DEFAULT_BUSINESS_RULES.urgentPromoEnabled,
    maxPromoEligibleDistanceKm: Number(
      doc?.maxPromoEligibleDistanceKm ?? DEFAULT_BUSINESS_RULES.maxPromoEligibleDistanceKm
    ),
    maxPromoSubsidyPaise: Number(
      doc?.maxPromoSubsidyPaise ?? DEFAULT_BUSINESS_RULES.maxPromoSubsidyPaise
    ),
    maxPromoEligibleShopCount: Number(
      doc?.maxPromoEligibleShopCount ?? DEFAULT_BUSINESS_RULES.maxPromoEligibleShopCount
    ),
    dailyPromotionBudgetPaise: Number(
      doc?.dailyPromotionBudgetPaise ?? DEFAULT_BUSINESS_RULES.dailyPromotionBudgetPaise
    ),
    dailyPromotionSpendPaise: Number(doc?.dailyPromotionSpendPaise ?? 0),
    dailyPromotionSpendDate: String(doc?.dailyPromotionSpendDate || ''),
    promotionBudgetRupees: Number(
      doc?.promotionBudgetRupees ?? DEFAULT_BUSINESS_RULES.promotionBudgetRupees
    ),
    promotionSpendPaise: Number(doc?.promotionSpendPaise ?? 0),
    tipSuggestionsRupees:
      Array.isArray(doc?.tipSuggestionsRupees) && doc.tipSuggestionsRupees.length > 0
        ? doc.tipSuggestionsRupees
        : DEFAULT_BUSINESS_RULES.tipSuggestionsRupees,
    maxOrderTotalPaise: Number(
      doc?.maxOrderTotalPaise ?? DEFAULT_BUSINESS_RULES.maxOrderTotalPaise
    ),
  };
}

export function resolveSlabFeeForDistance(
  rules: BusinessRulesConfig,
  deliveryType: DeliveryType,
  distanceKm: number
): { available: boolean; feePaise: number; slabLabel?: string; reason?: string } {
  const safeDist = Number.isFinite(distanceKm) && distanceKm >= 0 ? distanceKm : 0;

  if (deliveryType === 'STANDARD' && rules.standardDeliveryEnabled === false) {
    return { available: false, feePaise: 0, reason: 'Standard pooled delivery is currently disabled.' };
  }
  if (deliveryType === 'EXPRESS' && rules.expressDeliveryEnabled === false) {
    return { available: false, feePaise: 0, reason: 'Fast priority delivery is currently disabled.' };
  }
  if (deliveryType === 'URGENT' && rules.urgentDeliveryEnabled === false) {
    return { available: false, feePaise: 0, reason: 'Urgent dedicated delivery is currently disabled.' };
  }

  const maxCatDist =
    deliveryType === 'URGENT'
      ? rules.maxUrgentDistanceKm
      : deliveryType === 'EXPRESS'
        ? rules.maxExpressDistanceKm
        : rules.maxStandardDistanceKm;
  if (maxCatDist > 0 && safeDist > maxCatDist) {
    return {
      available: false,
      feePaise: 0,
      reason: `Delivery distance (${safeDist.toFixed(1)} km) exceeds maximum serviceable distance (${maxCatDist} km) for ${deliveryType}.`,
    };
  }

  if (!rules.distanceBasedPricingEnabled) {
    return {
      available: true,
      feePaise: computeRawDeliveryFeePaise(rules, deliveryType, safeDist, 0.5),
    };
  }

  const activeSlabs = (rules.distanceSlabs || [])
    .filter((s) => s.isActive !== false)
    .slice()
    .sort((a, b) => a.minKm - b.minKm);

  const matched = activeSlabs.find((s, idx) => {
    const lowerOk = idx === 0 ? safeDist >= s.minKm : safeDist > s.minKm;
    const upperOk = s.maxKm === null || safeDist <= s.maxKm;
    return lowerOk && upperOk;
  });

  if (!matched) {
    return {
      available: false,
      feePaise: 0,
      reason: `No active distance slab configured for ${safeDist.toFixed(1)} km.`,
    };
  }

  const rawFee =
    deliveryType === 'URGENT'
      ? matched.urgentFeePaise
      : deliveryType === 'EXPRESS'
        ? matched.expressFeePaise
        : matched.standardFeePaise;

  if (rawFee === null || rawFee === undefined || rawFee < 0) {
    return {
      available: false,
      feePaise: 0,
      slabLabel: matched.label,
      reason: `${deliveryType} delivery is unavailable or requires a custom quote for ${matched.label}.`,
    };
  }

  return { available: true, feePaise: Math.round(rawFee), slabLabel: matched.label };
}

export function computeRawDeliveryFeePaise(
  rules: BusinessRulesConfig,
  deliveryType: DeliveryType,
  distanceKm: number,
  weightKg = 0.5
): number {
  const safeDist = Number.isFinite(distanceKm) && distanceKm >= 0 ? distanceKm : 0;
  const safeWt = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0.5;

  if (rules.distanceBasedPricingEnabled) {
    const slab = resolveSlabFeeForDistance(rules, deliveryType, safeDist);
    if (slab.available) return slab.feePaise;
  }

  if (deliveryType === 'URGENT') {
    const minPaise = toPaise(Math.max(0, rules.urgentMinFee));
    const maxPaise = toPaise(Math.max(rules.urgentMinFee, rules.urgentMaxFee));
    const rawUrgentPaise =
      minPaise + toPaise(Math.round(safeDist * Math.max(0, rules.urgentPerKmFee)));
    return Math.min(maxPaise, Math.max(minPaise, rawUrgentPaise));
  }

  const baseFeeRupees =
    deliveryType === 'EXPRESS' ? rules.expressDeliveryFee : rules.baseDeliveryFee;
  let deliveryFeePaise = toPaise(baseFeeRupees);

  const freeKm = Math.max(0, rules.distanceFreeKm);
  if (safeDist > freeKm) {
    const extraKm = safeDist - freeKm;
    deliveryFeePaise += toPaise(Math.round(extraKm * Math.max(0, rules.distancePerExtraKmFee)));
  }

  const freeKg = Math.max(0, rules.weightFreeKg);
  if (safeWt > freeKg) {
    const extraKg = Math.ceil(safeWt - freeKg);
    deliveryFeePaise += toPaise(extraKg * Math.max(0, rules.weightPerExtraKgFee));
  }

  return Math.max(0, deliveryFeePaise);
}

/**
 * Evaluates multi-shop journey compatibility and pickup chain distance.
 */
export function evaluateMultiShopJourney(
  shopOrders: ShopQuoteInput[],
  deliveryType: DeliveryType,
  deliveryLocation?: { latitude?: number; longitude?: number }
): {
  journeyCount: number;
  compatibleSingleJourney: boolean;
  requiresMultiJourneyConfirmation: boolean;
  multiJourneyExplanation?: string;
  pricingDistanceKm: number;
  isDistanceEstimate: boolean;
} {
  if (shopOrders.length <= 1) {
    const d = shopOrders[0]?.distanceKm ?? 2.5;
    const hasCoords = isValidCoordPair(deliveryLocation?.latitude, deliveryLocation?.longitude);
    return {
      journeyCount: 1,
      compatibleSingleJourney: true,
      requiresMultiJourneyConfirmation: false,
      pricingDistanceKm: Math.round(d * 100) / 100,
      isDistanceEstimate: !hasCoords || !process.env.GOOGLE_MAPS_API_KEY,
    };
  }

  const hasDelivery = isValidCoordPair(deliveryLocation?.latitude, deliveryLocation?.longitude);
  const allHaveShopCoords = shopOrders.every((s) => isValidCoordPair(s.latitude, s.longitude));

  if (!hasDelivery || !allHaveShopCoords) {
    // Unknown coordinates: conservative single-journey estimate with explicit confirmation flag
    const maxDist = Math.max(...shopOrders.map((s) => s.distanceKm || 2.5));
    return {
      journeyCount: 1,
      compatibleSingleJourney: false,
      requiresMultiJourneyConfirmation: true,
      multiJourneyExplanation:
        'Exact route compatibility requires verified shop and delivery coordinates; quote uses an estimated distance.',
      pricingDistanceKm: Math.round(maxDist * 100) / 100,
      isDistanceEstimate: true,
    };
  }

  // Pairwise shop separation and pickup-chain distance from farthest shop -> nearest shops -> customer
  let maxShopSpreadKm = 0;
  for (let i = 0; i < shopOrders.length; i++) {
    for (let j = i + 1; j < shopOrders.length; j++) {
      const gap = haversineDistanceKm(
        shopOrders[i].latitude!,
        shopOrders[i].longitude!,
        shopOrders[j].latitude!,
        shopOrders[j].longitude!
      );
      if (gap > maxShopSpreadKm) maxShopSpreadKm = gap;
    }
  }

  const sortedByDistDesc = shopOrders
    .slice()
    .sort((a, b) => (b.distanceKm || 0) - (a.distanceKm || 0));
  let chainKm = 0;
  for (let i = 0; i < sortedByDistDesc.length - 1; i++) {
    chainKm += haversineDistanceKm(
      sortedByDistDesc[i].latitude!,
      sortedByDistDesc[i].longitude!,
      sortedByDistDesc[i + 1].latitude!,
      sortedByDistDesc[i + 1].longitude!
    );
  }
  const lastShop = sortedByDistDesc[sortedByDistDesc.length - 1];
  chainKm += haversineDistanceKm(
    lastShop.latitude!,
    lastShop.longitude!,
    deliveryLocation!.latitude!,
    deliveryLocation!.longitude!
  );

  // Compatible single journey threshold:
  // For URGENT, shops must be within 5 km of each other; for STANDARD/EXPRESS, within 10 km spread.
  const maxAllowedSpreadKm = deliveryType === 'URGENT' ? 5 : 10;
  if (maxShopSpreadKm <= maxAllowedSpreadKm) {
    return {
      journeyCount: 1,
      compatibleSingleJourney: true,
      requiresMultiJourneyConfirmation: false,
      pricingDistanceKm: Math.round(chainKm * 100) / 100,
      isDistanceEstimate: !process.env.GOOGLE_MAPS_API_KEY,
    };
  }

  // Genuinely incompatible corridors -> independent journeys
  const avgDist =
    shopOrders.reduce((s, o) => s + (o.distanceKm || 2.5), 0) / shopOrders.length;
  return {
    journeyCount: shopOrders.length,
    compatibleSingleJourney: false,
    requiresMultiJourneyConfirmation: true,
    multiJourneyExplanation: `Selected shops are ${maxShopSpreadKm.toFixed(1)} km apart and require ${shopOrders.length} separate delivery journeys.`,
    pricingDistanceKm: Math.round(avgDist * 100) / 100,
    isDistanceEstimate: !process.env.GOOGLE_MAPS_API_KEY,
  };
}

export function computeIndependentPartnerCompensationPaise(params: {
  rules: BusinessRulesConfig;
  deliveryType: DeliveryType;
  journeyCount: number;
  shopCount: number;
  distanceKm: number;
  totalWeightKg: number;
  originalDeliveryFeePaise: number;
}): number {
  const { rules, deliveryType, journeyCount, shopCount, distanceKm, totalWeightKg, originalDeliveryFeePaise } =
    params;
  const pc = rules.partnerCompensation;
  if (!pc?.enabled) {
    const payoutPercent =
      deliveryType === 'URGENT'
        ? rules.urgentPartnerSharePercent
        : rules.travellerPayoutSharePercent;
    return computePercentagePaise(originalDeliveryFeePaise, payoutPercent);
  }

  if (deliveryType === 'URGENT') {
    const extraKg = Math.max(0, Math.ceil(totalWeightKg - (pc.freeKgIncluded || 0)));
    const extraPickups = Math.max(0, shopCount - journeyCount);
    return Math.max(
      0,
      Math.round(
        pc.urgentBasePayPaise * journeyCount +
          Math.round(distanceKm * pc.urgentPerKmPayPaise) +
          extraPickups * pc.additionalPickupPayPaise +
          extraKg * pc.perExtraKgPayPaise
      )
    );
  }

  const extraKm = Math.max(0, Math.round(distanceKm - (pc.freeKmIncluded || 0)));
  const extraKg = Math.max(0, Math.ceil(totalWeightKg - (pc.freeKgIncluded || 0)));
  const extraPickups = Math.max(0, shopCount - journeyCount);
  const expressBonus = deliveryType === 'EXPRESS' ? pc.expressBonusPaise * journeyCount : 0;

  return Math.max(
    0,
    Math.round(
      pc.baseJourneyPayPaise * journeyCount +
        pc.perDeliveryPayPaise * journeyCount +
        extraPickups * pc.additionalPickupPayPaise +
        extraKm * pc.perKmPayPaise +
        extraKg * pc.perExtraKgPayPaise +
        expressBonus
    )
  );
}

export class PricingService implements IPricingService {
  async getRules(): Promise<BusinessRulesConfig> {
    try {
      const doc: any = await BusinessRulesModel.findOne().lean();
      if (doc) {
        return normalizeRules(doc);
      }
    } catch {
      // Fallback to defaults when DB is disconnected in isolated unit tests
    }
    return normalizeRules(DEFAULT_BUSINESS_RULES);
  }

  async isFirstOrderFreeDeliveryEligible(
    customerId: string,
    rules: BusinessRulesConfig,
    sessionOpt: Record<string, any> = {}
  ): Promise<boolean> {
    if (!customerId || !rules.firstOrderFreeDeliveryEnabled) return false;
    const existingPromo = await PromotionRedemptionModel.findOne(
      {
        customerId,
        promotionType: 'FIRST_ORDER_FREE_DELIVERY',
        status: 'APPLIED',
      },
      '_id',
      sessionOpt
    ).lean();
    if (existingPromo) return false;
    const nonCancelledOrderCount = await OrderModel.countDocuments(
      {
        customerId,
        orderStatus: { $nin: ['CANCELLED', 'FAILED', 'REFUNDED'] },
      },
      sessionOpt
    );
    return nonCancelledOrderCount === 0;
  }

  async calculateFees(
    subtotal: number,
    deliveryType: DeliveryType = 'STANDARD',
    distanceKm: number = 2.5
  ): Promise<FeeCalculation> {
    return this.calculateFeesFromPaise(toPaise(subtotal), deliveryType, distanceKm);
  }

  async calculateFeesFromPaise(
    subtotalPaise: number,
    deliveryType: DeliveryType = 'STANDARD',
    distanceKm: number = 2.5,
    weightKg: number = 1,
    rulesOverride?: BusinessRulesConfig
  ): Promise<FeeCalculation> {
    if (!Number.isInteger(subtotalPaise) || subtotalPaise < 0) {
      throw new Error('subtotalPaise must be a non-negative integer');
    }
    const rules = rulesOverride || (await this.getRules());
    const originalDeliveryFeePaise = computeRawDeliveryFeePaise(
      rules,
      deliveryType,
      distanceKm,
      weightKg
    );

    let platformFeePaise = 0;
    if (rules.customerPlatformFee?.enabled) {
      const pf = rules.customerPlatformFee;
      const rawPf =
        pf.mode === 'FIXED'
          ? Math.max(0, Math.round(pf.fixedPaise))
          : computePercentagePaise(subtotalPaise, pf.percent);
      const minCapped = Math.max(pf.minPaise || 0, rawPf);
      platformFeePaise = pf.maxPaise > 0 ? Math.min(pf.maxPaise, minCapped) : minCapped;
    } else if (rules.platformCommissionPercent > 0) {
      platformFeePaise = computePercentagePaise(subtotalPaise, rules.platformCommissionPercent);
    }

    let shopCommissionPaise = 0;
    if (rules.shopCommission?.enabled) {
      shopCommissionPaise =
        rules.shopCommission.mode === 'FIXED'
          ? Math.max(0, Math.round(rules.shopCommission.defaultFixedPaise))
          : computePercentagePaise(subtotalPaise, rules.shopCommission.defaultPercent);
    } else if (rules.shopCommissionPercent > 0) {
      shopCommissionPaise = computePercentagePaise(subtotalPaise, rules.shopCommissionPercent);
    }

    const travellerEarningsPaise = computeIndependentPartnerCompensationPaise({
      rules,
      deliveryType,
      journeyCount: 1,
      shopCount: 1,
      distanceKm,
      totalWeightKg: weightKg,
      originalDeliveryFeePaise,
    });
    const shopNetPayablePaise = Math.max(0, subtotalPaise - shopCommissionPaise);
    const totalPaise = subtotalPaise + originalDeliveryFeePaise + platformFeePaise;

    return {
      subtotal: fromPaise(subtotalPaise),
      subtotalPaise,
      originalDeliveryFeePaise,
      deliveryDiscountPaise: 0,
      platformSubsidyPaise: 0,
      deliveryFee: fromPaise(originalDeliveryFeePaise),
      deliveryFeePaise: originalDeliveryFeePaise,
      platformFee: fromPaise(platformFeePaise),
      platformFeePaise,
      additionalPickupFeePaise: 0,
      packagingFeePaise: 0,
      smallOrderFeePaise: 0,
      travellerEarnings: fromPaise(travellerEarningsPaise),
      travellerEarningsPaise,
      shopCommission: fromPaise(shopCommissionPaise),
      shopCommissionPaise,
      shopNetPayablePaise,
      total: fromPaise(totalPaise),
      totalPaise,
      deliveryType,
      rulesUsed: {
        ruleVersion: rules.ruleVersion || 1,
        pricingBasis: rules.pricingBasis,
        baseDeliveryFee: rules.baseDeliveryFee,
        expressDeliveryFee: rules.expressDeliveryFee,
        urgentMinFee: rules.urgentMinFee,
        urgentMaxFee: rules.urgentMaxFee,
        platformCommissionPercent: rules.platformCommissionPercent,
        shopCommissionPercent: rules.shopCommissionPercent,
        travellerPayoutSharePercent: rules.travellerPayoutSharePercent,
        urgentPartnerSharePercent: rules.urgentPartnerSharePercent,
      },
    };
  }

  async calculateCheckoutQuote(params: {
    shopOrders: ShopQuoteInput[];
    deliveryType: DeliveryType;
    customerId?: string;
    tipPaise?: number;
    deliveryLocation?: { latitude?: number; longitude?: number };
    rulesOverride?: Partial<BusinessRulesConfig>;
    sessionOpt?: Record<string, any>;
    now?: Date;
  }): Promise<CheckoutQuoteResult> {
    const rules = params.rulesOverride
      ? normalizeRules(params.rulesOverride)
      : await this.getRules();
    const now = params.now || new Date();
    const deliveryType = params.deliveryType || 'STANDARD';
    const tipPaise = params.tipPaise ?? 0;

    if (!Number.isInteger(tipPaise) || tipPaise < 0 || tipPaise > 500000) {
      throw new Error('Tip amount must be between ₹0 and ₹5,000 in valid integer paise');
    }
    if (!Array.isArray(params.shopOrders) || params.shopOrders.length === 0) {
      throw new Error('At least one shop order is required for checkout quote');
    }

    const qualifyingSubtotalPaise = params.shopOrders.reduce((s, o) => s + o.subtotalPaise, 0);
    const totalWeightKg = params.shopOrders.reduce((s, o) => s + (o.totalWeightKg || 0.5), 0);
    const shopWeights = params.shopOrders.map((s) => s.subtotalPaise);

    // 1. Evaluate journey compatibility & base delivery fee
    let journeyCount = 1;
    let compatibleSingleJourney = true;
    let requiresMultiJourneyConfirmation = false;
    let multiJourneyExplanation: string | undefined;
    let pricingDistanceKm = params.shopOrders[0].distanceKm || 2.5;
    let isDistanceEstimate = !isValidCoordPair(
      params.deliveryLocation?.latitude,
      params.deliveryLocation?.longitude
    );
    let deliveryCategoryAvailable = true;
    let deliveryCategoryReason: string | undefined;
    let originalDeliveryFeePaise = 0;

    if (rules.pricingBasis === 'PER_SHOP_LEGACY') {
      journeyCount = params.shopOrders.length;
      originalDeliveryFeePaise = params.shopOrders.reduce(
        (s, o) => s + computeRawDeliveryFeePaise(rules, deliveryType, o.distanceKm, o.totalWeightKg),
        0
      );
    } else {
      const journey = evaluateMultiShopJourney(
        params.shopOrders,
        deliveryType,
        params.deliveryLocation
      );
      journeyCount = journey.journeyCount;
      compatibleSingleJourney = journey.compatibleSingleJourney;
      requiresMultiJourneyConfirmation = journey.requiresMultiJourneyConfirmation;
      multiJourneyExplanation = journey.multiJourneyExplanation;
      pricingDistanceKm = journey.pricingDistanceKm;
      isDistanceEstimate = journey.isDistanceEstimate;

      if (journeyCount === 1) {
        if (rules.distanceBasedPricingEnabled) {
          const slabRes = resolveSlabFeeForDistance(rules, deliveryType, pricingDistanceKm);
          if (!slabRes.available) {
            deliveryCategoryAvailable = false;
            deliveryCategoryReason = slabRes.reason;
          } else {
            originalDeliveryFeePaise = slabRes.feePaise;
          }
        } else {
          originalDeliveryFeePaise = computeRawDeliveryFeePaise(
            rules,
            deliveryType,
            pricingDistanceKm,
            totalWeightKg
          );
        }
      } else {
        // Multiple independent journeys: sum each journey's delivery fee transparently
        for (const sOrd of params.shopOrders) {
          if (rules.distanceBasedPricingEnabled) {
            const slabRes = resolveSlabFeeForDistance(rules, deliveryType, sOrd.distanceKm);
            if (!slabRes.available) {
              deliveryCategoryAvailable = false;
              deliveryCategoryReason = slabRes.reason;
              break;
            }
            originalDeliveryFeePaise += slabRes.feePaise;
          } else {
            originalDeliveryFeePaise += computeRawDeliveryFeePaise(
              rules,
              deliveryType,
              sOrd.distanceKm,
              sOrd.totalWeightKg
            );
          }
        }
      }
    }

    // 2. Additional shop pickup fee (checkout-level, only for extra compatible shops on a single journey)
    let additionalPickupFeePaise = 0;
    if (rules.additionalPickupFee?.enabled && params.shopOrders.length > journeyCount) {
      const extraPickups = params.shopOrders.length - journeyCount;
      const rawPickup = extraPickups * Math.max(0, rules.additionalPickupFee.feePerExtraPickupPaise);
      additionalPickupFeePaise =
        rules.additionalPickupFee.maxAdditionalPickupPaise > 0
          ? Math.min(rules.additionalPickupFee.maxAdditionalPickupPaise, rawPickup)
          : rawPickup;
    }

    // 3. Checkout-level Customer Platform Fee (never multiplied per shop)
    let totalPlatformFeePaise = 0;
    if (rules.customerPlatformFee?.enabled) {
      const pf = rules.customerPlatformFee;
      const rawPf =
        pf.mode === 'FIXED'
          ? Math.max(0, Math.round(pf.fixedPaise))
          : computePercentagePaise(qualifyingSubtotalPaise, pf.percent);
      const minCapped = Math.max(pf.minPaise || 0, rawPf);
      totalPlatformFeePaise = pf.maxPaise > 0 ? Math.min(pf.maxPaise, minCapped) : minCapped;
    } else if (
      !params.rulesOverride?.customerPlatformFee &&
      rules.platformCommissionPercent > 0 &&
      !rules.distanceBasedPricingEnabled
    ) {
      totalPlatformFeePaise = computePercentagePaise(
        qualifyingSubtotalPaise,
        rules.platformCommissionPercent
      );
    }

    // 4. Small-order fee & extensible future additional fees
    let totalSmallOrderFeePaise = 0;
    if (
      rules.smallOrderFee?.enabled &&
      qualifyingSubtotalPaise < Math.max(0, rules.smallOrderFee.minSubtotalPaise)
    ) {
      totalSmallOrderFeePaise = Math.max(0, Math.round(rules.smallOrderFee.feePaise));
    }

    let totalAdditionalFeesPaise = 0;
    for (const af of rules.additionalFees || []) {
      if (!af.enabled) continue;
      if (af.effectiveFrom && new Date(af.effectiveFrom) > now) continue;
      const rawAf =
        af.calculationBasis === 'FIXED'
          ? Math.max(0, Math.round(af.amountPaise))
          : computePercentagePaise(qualifyingSubtotalPaise, af.percent);
      const minCapped = Math.max(af.minPaise || 0, rawAf);
      totalAdditionalFeesPaise += af.maxPaise > 0 ? Math.min(af.maxPaise, minCapped) : minCapped;
    }
    totalPlatformFeePaise += totalAdditionalFeesPaise;

    // 5. Per-shop Packaging Fee & Shop Commission (authoritative per-shop rules)
    const shopPackagingFees = params.shopOrders.map((sOrd) => {
      if (!rules.packagingFee?.enabled) return 0;
      const ov = (rules.packagingFee.shopOverrides || []).find((o) => o.shopId === sOrd.shopId);
      if (ov) return ov.enabled ? Math.max(0, Math.round(ov.fixedPaise)) : 0;
      return Math.max(0, Math.round(rules.packagingFee.defaultFixedPaise));
    });
    const totalPackagingFeePaise = shopPackagingFees.reduce((a, b) => a + b, 0);

    const shopCommissions = params.shopOrders.map((sOrd) => {
      if (rules.shopCommission?.enabled) {
        const ov = (rules.shopCommission.storeOverrides || []).find((o) => o.shopId === sOrd.shopId);
        const mode = ov ? ov.mode : rules.shopCommission.mode;
        const pct = ov ? ov.percent : rules.shopCommission.defaultPercent;
        const fixed = ov ? ov.fixedPaise : rules.shopCommission.defaultFixedPaise;
        return mode === 'FIXED'
          ? Math.max(0, Math.round(fixed))
          : computePercentagePaise(sOrd.subtotalPaise, pct);
      }
      if (rules.shopCommissionPercent > 0 && !rules.distanceBasedPricingEnabled) {
        return computePercentagePaise(sOrd.subtotalPaise, rules.shopCommissionPercent);
      }
      return 0;
    });

    // 6. Promotions (Parent checkout level, budget-checked, category-gated)
    const thresholdPaise = toPaise(Math.max(0, rules.freeDeliveryThresholdRupees));
    const op = rules.freeDeliveryThresholdOperator || 'GT';
    const subtotalQualifies =
      op === 'GTE'
        ? qualifyingSubtotalPaise >= thresholdPaise
        : qualifyingSubtotalPaise > thresholdPaise;
    const amountNeededToQualifyPaise = subtotalQualifies
      ? 0
      : op === 'GTE'
        ? Math.max(0, thresholdPaise - qualifyingSubtotalPaise)
        : Math.max(1, thresholdPaise - qualifyingSubtotalPaise + 1);

    const categoryPromoAllowed =
      deliveryType === 'STANDARD' ||
      (deliveryType === 'EXPRESS' && rules.expressPromoEnabled) ||
      (deliveryType === 'URGENT' && rules.urgentPromoEnabled);

    const distPromoAllowed =
      !rules.maxPromoEligibleDistanceKm || pricingDistanceKm <= rules.maxPromoEligibleDistanceKm;
    const shopCountPromoAllowed =
      !rules.maxPromoEligibleShopCount || params.shopOrders.length <= rules.maxPromoEligibleShopCount;

    let promoWithinWindow = true;
    if (rules.promotionValidFrom && new Date(rules.promotionValidFrom) > now) {
      promoWithinWindow = false;
    }
    if (rules.promotionValidUntil && new Date(rules.promotionValidUntil) < now) {
      promoWithinWindow = false;
    }

    const rawDiscountCandidate =
      rules.maxPromoSubsidyPaise > 0
        ? Math.min(originalDeliveryFeePaise, rules.maxPromoSubsidyPaise)
        : originalDeliveryFeePaise;

    const monthlyCapPaise =
      rules.promotionBudgetRupees > 0 ? toPaise(rules.promotionBudgetRupees) : 0;
    const withinMonthlyBudget =
      monthlyCapPaise === 0 ||
      (rules.promotionSpendPaise || 0) + rawDiscountCandidate <= monthlyCapPaise;

    const todayKey = now.toISOString().slice(0, 10);
    const currentDailySpend =
      rules.dailyPromotionSpendDate === todayKey ? rules.dailyPromotionSpendPaise || 0 : 0;
    const dailyCapPaise = rules.dailyPromotionBudgetPaise || 0;
    const withinDailyBudget =
      dailyCapPaise === 0 || currentDailySpend + rawDiscountCandidate <= dailyCapPaise;

    let promotionApplied: PromotionType = 'NONE';
    let promotionLabel = '';

    if (
      deliveryCategoryAvailable &&
      categoryPromoAllowed &&
      distPromoAllowed &&
      shopCountPromoAllowed &&
      promoWithinWindow &&
      withinMonthlyBudget &&
      withinDailyBudget &&
      rawDiscountCandidate > 0
    ) {
      const firstOrderOk = params.customerId
        ? await this.isFirstOrderFreeDeliveryEligible(params.customerId, rules, params.sessionOpt)
        : false;
      if (firstOrderOk) {
        promotionApplied = 'FIRST_ORDER_FREE_DELIVERY';
        promotionLabel = 'First-Order Free Standard Delivery Applied';
      } else if (rules.freeDeliveryAboveSubtotalEnabled && subtotalQualifies) {
        promotionApplied = 'FREE_DELIVERY_ABOVE_THRESHOLD';
        promotionLabel = `Free Standard Delivery Applied (Subtotal ${op === 'GTE' ? '≥' : '>'} ₹${rules.freeDeliveryThresholdRupees})`;
      }
    }

    const totalDiscountPaise = promotionApplied !== 'NONE' ? rawDiscountCandidate : 0;
    const customerDeliveryFeePaise = Math.max(0, originalDeliveryFeePaise - totalDiscountPaise);

    // 7. Independent Partner Compensation (unaffected by customer promotions!)
    const totalPartnerCompPaise = computeIndependentPartnerCompensationPaise({
      rules,
      deliveryType,
      journeyCount,
      shopCount: params.shopOrders.length,
      distanceKm: pricingDistanceKm,
      totalWeightKg,
      originalDeliveryFeePaise,
    });

    // 8. Deterministic Integer-Paise Child Order Allocations
    const origDelAlloc = allocateIntegerPaise(originalDeliveryFeePaise, shopWeights);
    const discAlloc = allocateIntegerPaise(totalDiscountPaise, shopWeights);
    const pickupFeeAlloc = allocateIntegerPaise(additionalPickupFeePaise, shopWeights);
    const platFeeAlloc = allocateIntegerPaise(totalPlatformFeePaise, shopWeights);
    const smallOrdAlloc = allocateIntegerPaise(totalSmallOrderFeePaise, shopWeights);
    const partnerCompAlloc = allocateIntegerPaise(totalPartnerCompPaise, shopWeights);
    const tipAlloc = allocateIntegerPaise(tipPaise, new Array(params.shopOrders.length).fill(1));

    const tipAllocationRule =
      tipPaise === 0
        ? 'NONE'
        : params.shopOrders.length === 1
          ? 'SINGLE_ORDER_100_PERCENT_PARTNER'
          : 'EVENLY_SPLIT_ACROSS_SHOP_SHIPMENTS';

    const shopAllocations: ShopQuoteAllocation[] = params.shopOrders.map((shopInput, idx) => {
      const custDel = Math.max(0, origDelAlloc[idx] - discAlloc[idx]) + pickupFeeAlloc[idx];
      const platFee = platFeeAlloc[idx] + smallOrdAlloc[idx];
      const pkgFee = shopPackagingFees[idx];
      const shopComm = shopCommissions[idx];
      const shopNetPayablePaise = Math.max(0, shopInput.subtotalPaise + pkgFee - shopComm);
      const totalPaise = shopInput.subtotalPaise + custDel + platFee + pkgFee;
      const shopTipPaise = tipAlloc[idx];
      return {
        subtotal: fromPaise(shopInput.subtotalPaise),
        subtotalPaise: shopInput.subtotalPaise,
        originalDeliveryFeePaise: origDelAlloc[idx] + pickupFeeAlloc[idx],
        deliveryDiscountPaise: discAlloc[idx],
        platformSubsidyPaise: discAlloc[idx],
        deliveryFee: fromPaise(custDel),
        deliveryFeePaise: custDel,
        platformFee: fromPaise(platFee),
        platformFeePaise: platFee,
        additionalPickupFeePaise: pickupFeeAlloc[idx],
        packagingFeePaise: pkgFee,
        smallOrderFeePaise: smallOrdAlloc[idx],
        travellerEarnings: fromPaise(partnerCompAlloc[idx]),
        travellerEarningsPaise: partnerCompAlloc[idx],
        shopCommission: fromPaise(shopComm),
        shopCommissionPaise: shopComm,
        shopNetPayablePaise,
        total: fromPaise(totalPaise),
        totalPaise,
        deliveryType,
        rulesUsed: {
          ruleVersion: rules.ruleVersion || 1,
          pricingBasis: rules.pricingBasis,
          baseDeliveryFee: rules.baseDeliveryFee,
          expressDeliveryFee: rules.expressDeliveryFee,
          urgentMinFee: rules.urgentMinFee,
          urgentMaxFee: rules.urgentMaxFee,
          platformCommissionPercent: rules.platformCommissionPercent,
          shopCommissionPercent: rules.shopCommissionPercent,
          travellerPayoutSharePercent: rules.travellerPayoutSharePercent,
          urgentPartnerSharePercent: rules.urgentPartnerSharePercent,
        },
        shopId: shopInput.shopId,
        shopName: shopInput.shopName,
        tipPaise: shopTipPaise,
        tipAllocationRule,
        customerPayableWithTipPaise: totalPaise + shopTipPaise,
      };
    });

    const grandTotalPaise =
      qualifyingSubtotalPaise +
      customerDeliveryFeePaise +
      additionalPickupFeePaise +
      totalPlatformFeePaise +
      totalPackagingFeePaise +
      totalSmallOrderFeePaise +
      tipPaise;

    if (grandTotalPaise > (rules.maxOrderTotalPaise || 10000000)) {
      throw new Error('Checkout total exceeds maximum configured single-checkout safety ceiling');
    }

    const totalShopCommissionPaise = shopCommissions.reduce((a, b) => a + b, 0);
    const totalShopNetPayablePaise = shopAllocations.reduce(
      (s, a) => s + a.shopNetPayablePaise,
      0
    );

    return {
      pricingRuleVersion: rules.ruleVersion || 1,
      pricingRuleSnapshot: {
        ruleVersion: rules.ruleVersion || 1,
        pricingBasis: rules.pricingBasis,
        distanceBasedPricingEnabled: rules.distanceBasedPricingEnabled,
        baseDeliveryFee: rules.baseDeliveryFee,
        expressDeliveryFee: rules.expressDeliveryFee,
        urgentMinFee: rules.urgentMinFee,
        urgentMaxFee: rules.urgentMaxFee,
        customerPlatformFee: rules.customerPlatformFee,
        additionalPickupFee: rules.additionalPickupFee,
        shopCommission: rules.shopCommission,
        packagingFee: rules.packagingFee,
        smallOrderFee: rules.smallOrderFee,
        partnerCompensation: rules.partnerCompensation,
        firstOrderFreeDeliveryEnabled: rules.firstOrderFreeDeliveryEnabled,
        freeDeliveryAboveSubtotalEnabled: rules.freeDeliveryAboveSubtotalEnabled,
        freeDeliveryThresholdOperator: rules.freeDeliveryThresholdOperator,
        freeDeliveryThresholdRupees: rules.freeDeliveryThresholdRupees,
      },
      pricingBasis: rules.pricingBasis,
      deliveryType,
      deliveryCategoryAvailable,
      deliveryCategoryReason,
      isUrgentDedicated: deliveryType === 'URGENT',
      allowRoutePooling: deliveryType !== 'URGENT',
      journeyCount,
      compatibleSingleJourney,
      requiresMultiJourneyConfirmation,
      multiJourneyExplanation,
      pricingDistanceKm,
      isDistanceEstimate,
      promotionApplied,
      promotionLabel,
      qualifyingSubtotalPaise,
      freeDeliveryThresholdPaise: thresholdPaise,
      amountNeededToQualifyPaise,
      originalDeliveryFeePaise: originalDeliveryFeePaise + additionalPickupFeePaise,
      additionalPickupFeePaise,
      deliveryDiscountPaise: totalDiscountPaise,
      platformSubsidyPaise: totalDiscountPaise,
      customerDeliveryFeePaise: customerDeliveryFeePaise + additionalPickupFeePaise,
      platformFeePaise: totalPlatformFeePaise,
      packagingFeePaise: totalPackagingFeePaise,
      smallOrderFeePaise: totalSmallOrderFeePaise,
      additionalFeesPaise: totalAdditionalFeesPaise,
      tipPaise,
      tipAllocationRule,
      grandTotalPaise,
      totalTravellerEarningsPaise: totalPartnerCompPaise,
      totalShopCommissionPaise,
      totalShopNetPayablePaise,
      shopAllocations,
    };
  }
}

export const pricingService = new PricingService();
