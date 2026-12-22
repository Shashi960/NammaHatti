export interface ServiceableZoneConfig {
  zoneId: string;
  name: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  isActive: boolean;
}

export interface BusinessRulesConfig {
  _id?: string;
  ruleVersion: number;
  baseDeliveryFee: number; // e.g. 35
  expressDeliveryFee: number; // e.g. 70
  urgentMinFee: number; // e.g. 50
  urgentMaxFee: number; // e.g. 100
  urgentPerKmFee: number; // e.g. 10
  urgentPartnerSharePercent: number; // e.g. 85%
  distanceFreeKm: number; // e.g. 5
  distancePerExtraKmFee: number; // e.g. 5
  weightFreeKg: number; // e.g. 3
  weightPerExtraKgFee: number; // e.g. 5
  platformCommissionPercent: number; // e.g. 5%
  shopCommissionPercent: number; // e.g. 5%
  travellerPayoutSharePercent: number; // e.g. 80% of original delivery fee
  firstOrderFreeDeliveryEnabled: boolean;
  freeDeliveryAboveSubtotalEnabled: boolean;
  freeDeliveryThresholdRupees: number; // e.g. 100
  promotionBudgetRupees: number; // 0 = unlimited in pilot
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
  urgentDeliveryEnabled: boolean;
  emergencyOrderingPause: boolean;
  emergencyPauseMessage: string;
  maxActiveOrdersPerCustomer: number; // 0 = unlimited
  maxActiveOrdersPerPartner: number; // 0 = unlimited
  supportEmail: string;
  supportPhone: string;
  supportHours: string;
  updatedAt: Date;
  updatedBy: string;
}

export const DEFAULT_BUSINESS_RULES: BusinessRulesConfig = {
  ruleVersion: 1,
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
  firstOrderFreeDeliveryEnabled: false,
  freeDeliveryAboveSubtotalEnabled: false,
  freeDeliveryThresholdRupees: 100,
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
  urgentDeliveryEnabled: true,
  emergencyOrderingPause: false,
  emergencyPauseMessage: 'Ordering is temporarily paused by platform operations.',
  maxActiveOrdersPerCustomer: 20,
  maxActiveOrdersPerPartner: 15,
  supportEmail: 'support@waybasket.local',
  supportPhone: 'In-app Support Center',
  supportHours: '08:00 - 20:00 Local Time',
  updatedAt: new Date(),
  updatedBy: 'system',
};
