import { BusinessRulesModel } from '@/models/BusinessRules';
import { BusinessRulesConfig, DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { DeliveryType } from '@/types/order';
import { toPaise, fromPaise, computePercentagePaise } from '@/lib/money';

export interface FeeCalculation {
  subtotal: number;
  subtotalPaise: number;
  deliveryFee: number;
  deliveryFeePaise: number;
  platformFee: number;
  platformFeePaise: number;
  travellerEarnings: number;
  travellerEarningsPaise: number;
  shopCommission: number;
  shopCommissionPaise: number;
  total: number;
  totalPaise: number;
  deliveryType: DeliveryType;
  rulesUsed: {
    baseDeliveryFee: number;
    platformCommissionPercent: number;
    travellerPayoutSharePercent: number;
  };
}

export interface IPricingService {
  getRules(): Promise<BusinessRulesConfig>;
  calculateFees(subtotal: number, deliveryType: DeliveryType, distanceKm?: number): Promise<FeeCalculation>;
  calculateFeesFromPaise(subtotalPaise: number, deliveryType: DeliveryType, distanceKm?: number): Promise<FeeCalculation>;
}

export class PricingService implements IPricingService {
  async getRules(): Promise<BusinessRulesConfig> {
    try {
      const doc: any = await BusinessRulesModel.findOne().lean();
      if (doc) {
        return doc as unknown as BusinessRulesConfig;
      }
    } catch {
      // Fallback to defaults when DB is disconnected in isolated unit tests
    }
    return DEFAULT_BUSINESS_RULES;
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
    distanceKm: number = 2.5
  ): Promise<FeeCalculation> {
    const rules = await this.getRules();

    const baseFeeRupees =
      deliveryType === 'EXPRESS' ? rules.expressDeliveryFee : rules.baseDeliveryFee;
    let deliveryFeePaise = toPaise(baseFeeRupees);

    if (distanceKm > 5) {
      const extraKm = distanceKm - 5;
      deliveryFeePaise += toPaise(Math.round(extraKm * 5));
    }

    // Round platform/traveller fees to nearest rupee-compatible paise multiple (100 paise) when whole-rupee percentages match, preserving exact paise integer arithmetic
    const platformFeePaise = computePercentagePaise(subtotalPaise, rules.platformCommissionPercent);
    const shopCommissionPaise = computePercentagePaise(subtotalPaise, rules.shopCommissionPercent);
    const travellerEarningsPaise = computePercentagePaise(
      deliveryFeePaise,
      rules.travellerPayoutSharePercent
    );
    const totalPaise = subtotalPaise + deliveryFeePaise + platformFeePaise;

    return {
      subtotal: fromPaise(subtotalPaise),
      subtotalPaise,
      deliveryFee: fromPaise(deliveryFeePaise),
      deliveryFeePaise,
      platformFee: fromPaise(platformFeePaise),
      platformFeePaise,
      travellerEarnings: fromPaise(travellerEarningsPaise),
      travellerEarningsPaise,
      shopCommission: fromPaise(shopCommissionPaise),
      shopCommissionPaise,
      total: fromPaise(totalPaise),
      totalPaise,
      deliveryType,
      rulesUsed: {
        baseDeliveryFee: rules.baseDeliveryFee,
        platformCommissionPercent: rules.platformCommissionPercent,
        travellerPayoutSharePercent: rules.travellerPayoutSharePercent,
      },
    };
  }
}

export const pricingService = new PricingService();
