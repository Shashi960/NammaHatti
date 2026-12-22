import { BusinessRulesModel } from '@/models/BusinessRules';
import { PromotionRedemptionModel } from '@/models/PromotionRedemption';
import { OrderModel } from '@/models/Order';
import { BusinessRulesConfig, DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { DeliveryType } from '@/types/order';
import { PromotionType } from '@/types/finance';
import { toPaise, fromPaise, computePercentagePaise } from '@/lib/money';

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
  deliveryType: DeliveryType;
  isUrgentDedicated: boolean;
  allowRoutePooling: boolean;
  promotionApplied: PromotionType;
  promotionLabel: string;
  qualifyingSubtotalPaise: number;
  freeDeliveryThresholdPaise: number;
  amountNeededToQualifyPaise: number;
  originalDeliveryFeePaise: number;
  deliveryDiscountPaise: number;
  platformSubsidyPaise: number;
  customerDeliveryFeePaise: number;
  platformFeePaise: number;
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

export function normalizeRules(doc: any): BusinessRulesConfig {
  return {
    ...DEFAULT_BUSINESS_RULES,
    ...(doc || {}),
    ruleVersion: Number(doc?.ruleVersion) || 1,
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
    firstOrderFreeDeliveryEnabled:
      doc?.firstOrderFreeDeliveryEnabled ?? DEFAULT_BUSINESS_RULES.firstOrderFreeDeliveryEnabled,
    freeDeliveryAboveSubtotalEnabled:
      doc?.freeDeliveryAboveSubtotalEnabled ?? DEFAULT_BUSINESS_RULES.freeDeliveryAboveSubtotalEnabled,
    freeDeliveryThresholdRupees: Number(
      doc?.freeDeliveryThresholdRupees ?? DEFAULT_BUSINESS_RULES.freeDeliveryThresholdRupees
    ),
    promotionBudgetRupees: Number(
      doc?.promotionBudgetRupees ?? DEFAULT_BUSINESS_RULES.promotionBudgetRupees
    ),
    promotionSpendPaise: Number(doc?.promotionSpendPaise ?? 0),
    tipSuggestionsRupees: Array.isArray(doc?.tipSuggestionsRupees) && doc.tipSuggestionsRupees.length > 0
      ? doc.tipSuggestionsRupees
      : DEFAULT_BUSINESS_RULES.tipSuggestionsRupees,
    maxOrderTotalPaise: Number(
      doc?.maxOrderTotalPaise ?? DEFAULT_BUSINESS_RULES.maxOrderTotalPaise
    ),
  };
}

export function computeRawDeliveryFeePaise(
  rules: BusinessRulesConfig,
  deliveryType: DeliveryType,
  distanceKm: number,
  weightKg = 0.5
): number {
  const safeDist = Number.isFinite(distanceKm) && distanceKm >= 0 ? distanceKm : 0;
  const safeWt = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0.5;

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
    const [existingPromo, nonCancelledOrderCount] = await Promise.all([
      PromotionRedemptionModel.findOne(
        {
          customerId,
          promotionType: 'FIRST_ORDER_FREE_DELIVERY',
          status: 'APPLIED',
        },
        '_id',
        sessionOpt
      ).lean(),
      OrderModel.countDocuments(
        {
          customerId,
          orderStatus: { $nin: ['CANCELLED', 'FAILED', 'REFUNDED'] },
        },
        sessionOpt
      ),
    ]);
    return !existingPromo && nonCancelledOrderCount === 0;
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

    const platformFeePaise = computePercentagePaise(
      subtotalPaise,
      rules.platformCommissionPercent
    );
    const shopCommissionPaise = computePercentagePaise(
      subtotalPaise,
      rules.shopCommissionPercent
    );
    const payoutPercent =
      deliveryType === 'URGENT'
        ? rules.urgentPartnerSharePercent
        : rules.travellerPayoutSharePercent;
    const travellerEarningsPaise = computePercentagePaise(
      originalDeliveryFeePaise,
      payoutPercent
    );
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

    const baseAllocations: FeeCalculation[] = [];
    let qualifyingSubtotalPaise = 0;
    let totalOriginalDeliveryPaise = 0;

    for (const sOrd of params.shopOrders) {
      const calc = await this.calculateFeesFromPaise(
        sOrd.subtotalPaise,
        deliveryType,
        sOrd.distanceKm,
        sOrd.totalWeightKg,
        rules
      );
      baseAllocations.push(calc);
      qualifyingSubtotalPaise += calc.subtotalPaise;
      totalOriginalDeliveryPaise += calc.originalDeliveryFeePaise;
    }

    const thresholdPaise = toPaise(Math.max(0, rules.freeDeliveryThresholdRupees));
    const amountNeededToQualifyPaise =
      qualifyingSubtotalPaise > thresholdPaise ? 0 : thresholdPaise - qualifyingSubtotalPaise + 1;

    // Promotion eligibility strictly ONLY on STANDARD delivery, never on URGENT (or EXPRESS)
    let promoWithinWindow = true;
    if (rules.promotionValidFrom && new Date(rules.promotionValidFrom) > now) {
      promoWithinWindow = false;
    }
    if (rules.promotionValidUntil && new Date(rules.promotionValidUntil) < now) {
      promoWithinWindow = false;
    }
    const budgetCapPaise =
      rules.promotionBudgetRupees > 0 ? toPaise(rules.promotionBudgetRupees) : 0;
    const withinBudget =
      budgetCapPaise === 0 ||
      (rules.promotionSpendPaise || 0) + totalOriginalDeliveryPaise <= budgetCapPaise;

    let promotionApplied: PromotionType = 'NONE';
    let promotionLabel = '';

    if (deliveryType === 'STANDARD' && promoWithinWindow && withinBudget) {
      const firstOrderOk = params.customerId
        ? await this.isFirstOrderFreeDeliveryEligible(params.customerId, rules, params.sessionOpt)
        : false;
      if (firstOrderOk) {
        promotionApplied = 'FIRST_ORDER_FREE_DELIVERY';
        promotionLabel = 'First-Order Free Standard Delivery Applied';
      } else if (
        rules.freeDeliveryAboveSubtotalEnabled &&
        qualifyingSubtotalPaise > thresholdPaise
      ) {
        promotionApplied = 'FREE_DELIVERY_ABOVE_THRESHOLD';
        promotionLabel = `Free Standard Delivery Applied (Subtotal > ₹${rules.freeDeliveryThresholdRupees})`;
      }
    }

    const k = params.shopOrders.length;
    const baseTipEach = Math.floor(tipPaise / k);
    const tipRemainder = tipPaise % k;
    const tipAllocationRule =
      tipPaise === 0
        ? 'NONE'
        : k === 1
        ? 'SINGLE_ORDER_100_PERCENT_PARTNER'
        : 'EVENLY_SPLIT_ACROSS_SHOP_SHIPMENTS';

    const shopAllocations: ShopQuoteAllocation[] = baseAllocations.map((base, idx) => {
      const shopInput = params.shopOrders[idx];
      const discountPaise = promotionApplied !== 'NONE' ? base.originalDeliveryFeePaise : 0;
      const customerDelPaise = base.originalDeliveryFeePaise - discountPaise;
      const shopTipPaise = baseTipEach + (idx < tipRemainder ? 1 : 0);
      // Note: order.totalPaise covers merchandise + customer-paid delivery + platform fee;
      // voluntary tip is tracked cleanly in tipPaise + customerPayableWithTipPaise!
      const totalPaise = base.subtotalPaise + customerDelPaise + base.platformFeePaise;
      return {
        ...base,
        shopId: shopInput.shopId,
        shopName: shopInput.shopName,
        deliveryDiscountPaise: discountPaise,
        platformSubsidyPaise: discountPaise,
        deliveryFee: fromPaise(customerDelPaise),
        deliveryFeePaise: customerDelPaise,
        total: fromPaise(totalPaise),
        totalPaise,
        tipPaise: shopTipPaise,
        tipAllocationRule,
        customerPayableWithTipPaise: totalPaise + shopTipPaise,
      };
    });

    const originalDeliveryFeePaise = shopAllocations.reduce(
      (s, a) => s + a.originalDeliveryFeePaise,
      0
    );
    const deliveryDiscountPaise = shopAllocations.reduce((s, a) => s + a.deliveryDiscountPaise, 0);
    const platformSubsidyPaise = shopAllocations.reduce((s, a) => s + a.platformSubsidyPaise, 0);
    const customerDeliveryFeePaise = shopAllocations.reduce((s, a) => s + a.deliveryFeePaise, 0);
    const platformFeePaise = shopAllocations.reduce((s, a) => s + a.platformFeePaise, 0);
    const grandTotalPaise =
      qualifyingSubtotalPaise + customerDeliveryFeePaise + platformFeePaise + tipPaise;

    if (grandTotalPaise > (rules.maxOrderTotalPaise || 10000000)) {
      throw new Error('Checkout total exceeds maximum configured single-checkout safety ceiling');
    }

    const totalTravellerEarningsPaise = shopAllocations.reduce(
      (s, a) => s + a.travellerEarningsPaise,
      0
    );
    const totalShopCommissionPaise = shopAllocations.reduce(
      (s, a) => s + a.shopCommissionPaise,
      0
    );
    const totalShopNetPayablePaise = shopAllocations.reduce(
      (s, a) => s + a.shopNetPayablePaise,
      0
    );

    return {
      pricingRuleVersion: rules.ruleVersion || 1,
      pricingRuleSnapshot: {
        ruleVersion: rules.ruleVersion || 1,
        baseDeliveryFee: rules.baseDeliveryFee,
        expressDeliveryFee: rules.expressDeliveryFee,
        urgentMinFee: rules.urgentMinFee,
        urgentMaxFee: rules.urgentMaxFee,
        urgentPerKmFee: rules.urgentPerKmFee,
        urgentPartnerSharePercent: rules.urgentPartnerSharePercent,
        distanceFreeKm: rules.distanceFreeKm,
        distancePerExtraKmFee: rules.distancePerExtraKmFee,
        weightFreeKg: rules.weightFreeKg,
        weightPerExtraKgFee: rules.weightPerExtraKgFee,
        platformCommissionPercent: rules.platformCommissionPercent,
        shopCommissionPercent: rules.shopCommissionPercent,
        travellerPayoutSharePercent: rules.travellerPayoutSharePercent,
        firstOrderFreeDeliveryEnabled: rules.firstOrderFreeDeliveryEnabled,
        freeDeliveryAboveSubtotalEnabled: rules.freeDeliveryAboveSubtotalEnabled,
        freeDeliveryThresholdRupees: rules.freeDeliveryThresholdRupees,
      },
      deliveryType,
      isUrgentDedicated: deliveryType === 'URGENT',
      allowRoutePooling: deliveryType !== 'URGENT',
      promotionApplied,
      promotionLabel,
      qualifyingSubtotalPaise,
      freeDeliveryThresholdPaise: thresholdPaise,
      amountNeededToQualifyPaise,
      originalDeliveryFeePaise,
      deliveryDiscountPaise,
      platformSubsidyPaise,
      customerDeliveryFeePaise,
      platformFeePaise,
      tipPaise,
      tipAllocationRule,
      grandTotalPaise,
      totalTravellerEarningsPaise,
      totalShopCommissionPaise,
      totalShopNetPayablePaise,
      shopAllocations,
    };
  }
}

export const pricingService = new PricingService();
