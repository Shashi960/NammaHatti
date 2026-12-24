export interface ServiceableZoneConfig {
  zoneId: string;
  name: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  isActive: boolean;
}

export interface DeliveryDistanceSlab {
  slabId: string;
  label: string;
  minKm: number;
  maxKm: number | null; // null = open-ended (> minKm)
  standardFeePaise: number | null; // null = admin config / unavailable
  expressFeePaise: number | null; // null = subject to availability / unavailable
  urgentFeePaise: number | null; // null = custom quote / unavailable
  isActive: boolean;
}

export interface CustomerPlatformFeeConfig {
  enabled: boolean;
  mode: 'FIXED' | 'PERCENT';
  fixedPaise: number;
  percent: number;
  minPaise: number;
  maxPaise: number;
  description: string;
}

export interface AdditionalPickupFeeConfig {
  enabled: boolean;
  feePerExtraPickupPaise: number;
  maxAdditionalPickupPaise: number;
  description: string;
}

export interface ShopCommissionOverride {
  shopId: string;
  mode: 'PERCENT' | 'FIXED';
  percent: number;
  fixedPaise: number;
}

export interface ShopCommissionConfig {
  enabled: boolean;
  mode: 'PERCENT' | 'FIXED';
  defaultPercent: number;
  defaultFixedPaise: number;
  storeOverrides: ShopCommissionOverride[];
}

export interface ShopPackagingOverride {
  shopId: string;
  enabled: boolean;
  fixedPaise: number;
}

export interface PackagingFeeConfig {
  enabled: boolean;
  defaultFixedPaise: number;
  shopOverrides: ShopPackagingOverride[];
  description: string;
}

export interface SmallOrderFeeConfig {
  enabled: boolean;
  minSubtotalPaise: number;
  feePaise: number;
  description: string;
}

export interface AdditionalCommercialFeeConfig {
  feeId: string;
  name: string;
  description: string;
  calculationBasis: 'FIXED' | 'PERCENT';
  amountPaise: number;
  percent: number;
  minPaise: number;
  maxPaise: number;
  enabled: boolean;
  effectiveFrom?: Date | null;
}

export interface PartnerCompensationConfig {
  enabled: boolean; // true = use independent per-journey compensation; false = legacy % share fallback
  baseJourneyPayPaise: number;
  perDeliveryPayPaise: number;
  additionalPickupPayPaise: number;
  freeKmIncluded: number;
  perKmPayPaise: number;
  detourPerKmPayPaise: number;
  freeKgIncluded: number;
  perExtraKgPayPaise: number;
  expressBonusPaise: number;
  urgentBasePayPaise: number;
  urgentPerKmPayPaise: number;
}

export interface BusinessRulesConfig {
  _id?: string;
  ruleVersion: number;
  pricingBasis: 'PER_CHECKOUT_JOURNEY' | 'PER_SHOP_LEGACY';
  distanceBasedPricingEnabled: boolean;
  standardDeliveryEnabled: boolean;
  expressDeliveryEnabled: boolean;
  urgentDeliveryEnabled: boolean;
  maxStandardDistanceKm: number;
  maxExpressDistanceKm: number;
  maxUrgentDistanceKm: number;
  distanceSlabs: DeliveryDistanceSlab[];

  baseDeliveryFee: number; // legacy/fallback e.g. 35
  expressDeliveryFee: number; // legacy/fallback e.g. 70
  urgentMinFee: number; // e.g. 50
  urgentMaxFee: number; // e.g. 100
  urgentPerKmFee: number; // e.g. 10
  urgentPartnerSharePercent: number; // e.g. 85%
  distanceFreeKm: number; // e.g. 5
  distancePerExtraKmFee: number; // e.g. 5
  weightFreeKg: number; // e.g. 3
  weightPerExtraKgFee: number; // e.g. 5
  platformCommissionPercent: number; // legacy fallback e.g. 5%
  shopCommissionPercent: number; // legacy fallback e.g. 5%
  travellerPayoutSharePercent: number; // legacy fallback e.g. 80%

  customerPlatformFee: CustomerPlatformFeeConfig;
  additionalPickupFee: AdditionalPickupFeeConfig;
  shopCommission: ShopCommissionConfig;
  packagingFee: PackagingFeeConfig;
  smallOrderFee: SmallOrderFeeConfig;
  additionalFees: AdditionalCommercialFeeConfig[];
  partnerCompensation: PartnerCompensationConfig;

  firstOrderFreeDeliveryEnabled: boolean;
  freeDeliveryAboveSubtotalEnabled: boolean;
  freeDeliveryThresholdOperator: 'GT' | 'GTE';
  freeDeliveryThresholdRupees: number; // e.g. 100
  expressPromoEnabled: boolean;
  urgentPromoEnabled: boolean;
  maxPromoEligibleDistanceKm: number; // 0 = no limit
  maxPromoSubsidyPaise: number; // 0 = no cap
  maxPromoEligibleShopCount: number; // 0 = no cap
  dailyPromotionBudgetPaise: number; // 0 = unlimited
  dailyPromotionSpendPaise: number;
  dailyPromotionSpendDate: string;
  promotionBudgetRupees: number; // monthly/total cap, 0 = unlimited in pilot
  promotionSpendPaise: number;
  promotionValidFrom?: Date | null;
  promotionValidUntil?: Date | null;

  tipSuggestionsRupees: number[]; // e.g. [10, 20, 30, 50]
  maxOrderTotalPaise: number; // safety ceiling in integer paise
  settlementMinEligibleHours: number;
  partnerDefaultRadiusKm: number; // default 5 km
  partnerMaxRadiusKm: number; // hard cap 7 km
  orderMatchRadiusKm: number; // 5 km match proximity
  maxPackageCapacity: number; // default 10 packages
  maxRouteDistanceKm: number; // 50 km
  serviceableLocalitiesNote: string;
  enforceServiceableZones: boolean;
  serviceableZones: ServiceableZoneConfig[];
  shopOnboardingEnabled: boolean;
  partnerOnboardingEnabled: boolean;
  customerOrderingEnabled: boolean;
  emergencyOrderingPause: boolean;
  emergencyPauseMessage: string;
  maxActiveOrdersPerCustomer: number; // 0 = unlimited
  maxActiveOrdersPerPartner: number; // 0 = unlimited
  pickupReservationDurationSeconds?: number; // default 1200 (20 min)
  maxSimultaneousReservations?: number; // default 1
  pickupReminderThresholdsSeconds?: number[]; // default [600, 300, 60]
  reservationCooldownMinutes?: number; // default 15
  reservationAbuseExpiryThreshold?: number; // default 3
  onDemandServiceAreaMode?: 'CONFIGURED_SERVICE_AREA' | 'STRICT_PARTNER_RADIUS';
  assistedShopping?: {
    enabled: boolean;
    assistedMerchantEnabled: boolean;
    unregisteredMerchantEnabled: boolean;
    mixedRequestsEnabled: boolean;
    customerImageUploadsEnabled: boolean;
    directCallingEnabled: boolean;
    maxItemsPerRequest: number;
    maxImagesPerItem: number;
    maxPickupShops: number;
    maxPurchaseAmountPaise: number;
    maxOutstandingRequests: number;
    quotationValidityMinutes: number;
    assistedCollectionDeadlineMinutes: number;
    fixedFeePaise: number;
    additionalShopFeePaise: number;
    dailyPurchaseBudgetPaise: number;
    maxPerTaskAdvancePaise: number;
  };
  supportEmail: string;
  supportPhone: string;
  supportHours: string;
  updatedAt: Date;
  updatedBy: string;
}

export const DEFAULT_FOUNDER_DISTANCE_SLABS: DeliveryDistanceSlab[] = [
  {
    slabId: 'slab-0-2',
    label: '0–2 km',
    minKm: 0,
    maxKm: 2,
    standardFeePaise: 1000,
    expressFeePaise: 2000,
    urgentFeePaise: 5000,
    isActive: true,
  },
  {
    slabId: 'slab-2-5',
    label: 'Above 2–5 km',
    minKm: 2,
    maxKm: 5,
    standardFeePaise: 1500,
    expressFeePaise: 3500,
    urgentFeePaise: 6000,
    isActive: true,
  },
  {
    slabId: 'slab-5-7',
    label: 'Above 5–7 km',
    minKm: 5,
    maxKm: 7,
    standardFeePaise: 2000,
    expressFeePaise: 4500,
    urgentFeePaise: 8000,
    isActive: true,
  },
  {
    slabId: 'slab-7-10',
    label: 'Above 7–10 km',
    minKm: 7,
    maxKm: 10,
    standardFeePaise: 2500,
    expressFeePaise: 5000,
    urgentFeePaise: 10000,
    isActive: true,
  },
  {
    slabId: 'slab-10-15',
    label: 'Above 10–15 km',
    minKm: 10,
    maxKm: 15,
    standardFeePaise: 3500,
    expressFeePaise: null, // Admin configured
    urgentFeePaise: null, // Custom quote / unavailable
    isActive: true,
  },
  {
    slabId: 'slab-15-plus',
    label: 'Above 15 km',
    minKm: 15,
    maxKm: null,
    standardFeePaise: null, // Admin configured
    expressFeePaise: null, // Subject to availability
    urgentFeePaise: null, // Custom quote
    isActive: true,
  },
];

export const DEFAULT_BUSINESS_RULES: BusinessRulesConfig = {
  ruleVersion: 1,
  pricingBasis: 'PER_CHECKOUT_JOURNEY',
  distanceBasedPricingEnabled: false,
  standardDeliveryEnabled: true,
  expressDeliveryEnabled: true,
  urgentDeliveryEnabled: true,
  maxStandardDistanceKm: 25,
  maxExpressDistanceKm: 15,
  maxUrgentDistanceKm: 10,
  distanceSlabs: DEFAULT_FOUNDER_DISTANCE_SLABS,

  baseDeliveryFee: 35,
  expressDeliveryFee: 70,
  urgentMinFee: 50,
  urgentMaxFee: 100,
  urgentPerKmFee: 10,
  urgentPartnerSharePercent: 85,
  distanceFreeKm: 5,
  distancePerExtraKmFee: 5,
  weightFreeKg: 3,
  weightPerExtraKgFee: 5,
  platformCommissionPercent: 5,
  shopCommissionPercent: 5,
  travellerPayoutSharePercent: 80,

  customerPlatformFee: {
    enabled: false,
    mode: 'FIXED',
    fixedPaise: 0,
    percent: 0,
    minPaise: 0,
    maxPaise: 0,
    description: 'Platform service fee',
  },
  additionalPickupFee: {
    enabled: false,
    feePerExtraPickupPaise: 0,
    maxAdditionalPickupPaise: 0,
    description: 'Additional shop pickup fee',
  },
  shopCommission: {
    enabled: false,
    mode: 'PERCENT',
    defaultPercent: 0,
    defaultFixedPaise: 0,
    storeOverrides: [],
  },
  packagingFee: {
    enabled: false,
    defaultFixedPaise: 0,
    shopOverrides: [],
    description: 'Packaging fee',
  },
  smallOrderFee: {
    enabled: false,
    minSubtotalPaise: 0,
    feePaise: 0,
    description: 'Small-order fee',
  },
  additionalFees: [],
  partnerCompensation: {
    enabled: false,
    baseJourneyPayPaise: 2000,
    perDeliveryPayPaise: 500,
    additionalPickupPayPaise: 500,
    freeKmIncluded: 3,
    perKmPayPaise: 300,
    detourPerKmPayPaise: 400,
    freeKgIncluded: 5,
    perExtraKgPayPaise: 200,
    expressBonusPaise: 1000,
    urgentBasePayPaise: 4500,
    urgentPerKmPayPaise: 600,
  },

  firstOrderFreeDeliveryEnabled: false,
  freeDeliveryAboveSubtotalEnabled: false,
  freeDeliveryThresholdOperator: 'GT',
  freeDeliveryThresholdRupees: 100,
  expressPromoEnabled: false,
  urgentPromoEnabled: false,
  maxPromoEligibleDistanceKm: 0,
  maxPromoSubsidyPaise: 0,
  maxPromoEligibleShopCount: 0,
  dailyPromotionBudgetPaise: 0,
  dailyPromotionSpendPaise: 0,
  dailyPromotionSpendDate: '',
  promotionBudgetRupees: 0,
  promotionSpendPaise: 0,
  promotionValidFrom: null,
  promotionValidUntil: null,

  tipSuggestionsRupees: [10, 20, 30, 50],
  maxOrderTotalPaise: 10000000, // ₹1,00,000 ceiling
  settlementMinEligibleHours: 0,
  partnerDefaultRadiusKm: 5,
  partnerMaxRadiusKm: 7,
  orderMatchRadiusKm: 5,
  maxPackageCapacity: 10,
  maxRouteDistanceKm: 50,
  serviceableLocalitiesNote:
    'Serviceable areas are dynamically determined by verified stores and approved partner residential localities.',
  enforceServiceableZones: false,
  serviceableZones: [],
  shopOnboardingEnabled: true,
  partnerOnboardingEnabled: true,
  customerOrderingEnabled: true,
  emergencyOrderingPause: false,
  emergencyPauseMessage: 'Ordering is temporarily paused by platform operations.',
  maxActiveOrdersPerCustomer: 20,
  maxActiveOrdersPerPartner: 15,
  supportEmail: 'support@nammapete.local',
  supportPhone: 'In-app Support Center',
  supportHours: '08:00 - 20:00 Local Time',
  updatedAt: new Date(),
  updatedBy: 'system',
};

/**
 * Isolated founder demonstration environment configuration (Section 20).
 * Never applied automatically to production.
 */
export const DEFAULT_FOUNDER_DEMO_RULES: Partial<BusinessRulesConfig> = {
  pricingBasis: 'PER_CHECKOUT_JOURNEY',
  distanceBasedPricingEnabled: true,
  standardDeliveryEnabled: true,
  expressDeliveryEnabled: true,
  urgentDeliveryEnabled: true,
  maxStandardDistanceKm: 15,
  maxExpressDistanceKm: 10,
  maxUrgentDistanceKm: 10,
  distanceSlabs: DEFAULT_FOUNDER_DISTANCE_SLABS,
  platformCommissionPercent: 0,
  shopCommissionPercent: 0,
  customerPlatformFee: {
    enabled: false,
    mode: 'FIXED',
    fixedPaise: 0,
    percent: 0,
    minPaise: 0,
    maxPaise: 0,
    description: 'Platform service fee',
  },
  additionalPickupFee: {
    enabled: false,
    feePerExtraPickupPaise: 0,
    maxAdditionalPickupPaise: 0,
    description: 'Additional shop pickup fee',
  },
  shopCommission: {
    enabled: false,
    mode: 'PERCENT',
    defaultPercent: 0,
    defaultFixedPaise: 0,
    storeOverrides: [],
  },
  packagingFee: {
    enabled: false,
    defaultFixedPaise: 0,
    shopOverrides: [],
    description: 'Packaging fee',
  },
  smallOrderFee: {
    enabled: false,
    minSubtotalPaise: 0,
    feePaise: 0,
    description: 'Small-order fee',
  },
  partnerCompensation: {
    enabled: true,
    baseJourneyPayPaise: 2000,
    perDeliveryPayPaise: 500,
    additionalPickupPayPaise: 500,
    freeKmIncluded: 3,
    perKmPayPaise: 300,
    detourPerKmPayPaise: 400,
    freeKgIncluded: 5,
    perExtraKgPayPaise: 200,
    expressBonusPaise: 1000,
    urgentBasePayPaise: 4500,
    urgentPerKmPayPaise: 600,
  },
  firstOrderFreeDeliveryEnabled: true,
  freeDeliveryAboveSubtotalEnabled: false,
  freeDeliveryThresholdOperator: 'GT',
  freeDeliveryThresholdRupees: 100,
  expressPromoEnabled: false,
  urgentPromoEnabled: false,
  maxPromoEligibleDistanceKm: 15,
  maxPromoSubsidyPaise: 5000,
  maxPromoEligibleShopCount: 5,
  dailyPromotionBudgetPaise: 200000, // ₹2,000 daily demo budget
  promotionBudgetRupees: 10000, // ₹10,000 monthly demo budget
  pickupReservationDurationSeconds: 1200,
  maxSimultaneousReservations: 1,
  pickupReminderThresholdsSeconds: [600, 300, 60],
  reservationCooldownMinutes: 15,
  reservationAbuseExpiryThreshold: 3,
  onDemandServiceAreaMode: 'CONFIGURED_SERVICE_AREA',
  assistedShopping: {
    enabled: false,
    assistedMerchantEnabled: false,
    unregisteredMerchantEnabled: false,
    mixedRequestsEnabled: false,
    customerImageUploadsEnabled: true,
    directCallingEnabled: true,
    maxItemsPerRequest: 15,
    maxImagesPerItem: 3,
    maxPickupShops: 3,
    maxPurchaseAmountPaise: 500000,
    maxOutstandingRequests: 3,
    quotationValidityMinutes: 120,
    assistedCollectionDeadlineMinutes: 60,
    fixedFeePaise: 0,
    additionalShopFeePaise: 0,
    dailyPurchaseBudgetPaise: 5000000,
    maxPerTaskAdvancePaise: 500000,
  },
};
