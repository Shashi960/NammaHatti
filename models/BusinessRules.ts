import mongoose, { Schema, Document } from 'mongoose';
import { BusinessRulesConfig, DEFAULT_FOUNDER_DISTANCE_SLABS } from '@/types/businessRules';

export interface IBusinessRules extends Document, Omit<BusinessRulesConfig, '_id'> {}

const DistanceSlabSchema = new Schema(
  {
    slabId: { type: String, required: true },
    label: { type: String, required: true },
    minKm: { type: Number, required: true },
    maxKm: { type: Number, default: null },
    standardFeePaise: { type: Number, default: null },
    expressFeePaise: { type: Number, default: null },
    urgentFeePaise: { type: Number, default: null },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const BusinessRulesSchema = new Schema<IBusinessRules>(
  {
    ruleVersion: { type: Number, default: 1 },
    pricingBasis: {
      type: String,
      enum: ['PER_CHECKOUT_JOURNEY', 'PER_SHOP_LEGACY'],
      default: 'PER_CHECKOUT_JOURNEY',
    },
    distanceBasedPricingEnabled: { type: Boolean, default: false },
    standardDeliveryEnabled: { type: Boolean, default: true },
    expressDeliveryEnabled: { type: Boolean, default: true },
    urgentDeliveryEnabled: { type: Boolean, default: true },
    maxStandardDistanceKm: { type: Number, default: 25 },
    maxExpressDistanceKm: { type: Number, default: 15 },
    maxUrgentDistanceKm: { type: Number, default: 10 },
    distanceSlabs: { type: [DistanceSlabSchema], default: () => DEFAULT_FOUNDER_DISTANCE_SLABS },

    baseDeliveryFee: { type: Number, default: 35 },
    expressDeliveryFee: { type: Number, default: 70 },
    urgentMinFee: { type: Number, default: 50 },
    urgentMaxFee: { type: Number, default: 100 },
    urgentPerKmFee: { type: Number, default: 10 },
    urgentPartnerSharePercent: { type: Number, default: 85 },
    distanceFreeKm: { type: Number, default: 5 },
    distancePerExtraKmFee: { type: Number, default: 5 },
    weightFreeKg: { type: Number, default: 3 },
    weightPerExtraKgFee: { type: Number, default: 5 },
    platformCommissionPercent: { type: Number, default: 5 },
    shopCommissionPercent: { type: Number, default: 5 },
    travellerPayoutSharePercent: { type: Number, default: 80 },

    customerPlatformFee: {
      type: {
        enabled: { type: Boolean, default: false },
        mode: { type: String, enum: ['FIXED', 'PERCENT'], default: 'FIXED' },
        fixedPaise: { type: Number, default: 0 },
        percent: { type: Number, default: 0 },
        minPaise: { type: Number, default: 0 },
        maxPaise: { type: Number, default: 0 },
        description: { type: String, default: 'Platform service fee' },
      },
      default: () => ({
        enabled: false,
        mode: 'FIXED',
        fixedPaise: 0,
        percent: 0,
        minPaise: 0,
        maxPaise: 0,
        description: 'Platform service fee',
      }),
    },
    additionalPickupFee: {
      type: {
        enabled: { type: Boolean, default: false },
        feePerExtraPickupPaise: { type: Number, default: 0 },
        maxAdditionalPickupPaise: { type: Number, default: 0 },
        description: { type: String, default: 'Additional shop pickup fee' },
      },
      default: () => ({
        enabled: false,
        feePerExtraPickupPaise: 0,
        maxAdditionalPickupPaise: 0,
        description: 'Additional shop pickup fee',
      }),
    },
    shopCommission: {
      type: {
        enabled: { type: Boolean, default: false },
        mode: { type: String, enum: ['PERCENT', 'FIXED'], default: 'PERCENT' },
        defaultPercent: { type: Number, default: 0 },
        defaultFixedPaise: { type: Number, default: 0 },
        storeOverrides: {
          type: [
            {
              shopId: { type: String, required: true },
              mode: { type: String, enum: ['PERCENT', 'FIXED'], default: 'PERCENT' },
              percent: { type: Number, default: 0 },
              fixedPaise: { type: Number, default: 0 },
            },
          ],
          default: [],
        },
      },
      default: () => ({
        enabled: false,
        mode: 'PERCENT',
        defaultPercent: 0,
        defaultFixedPaise: 0,
        storeOverrides: [],
      }),
    },
    packagingFee: {
      type: {
        enabled: { type: Boolean, default: false },
        defaultFixedPaise: { type: Number, default: 0 },
        shopOverrides: {
          type: [
            {
              shopId: { type: String, required: true },
              enabled: { type: Boolean, default: true },
              fixedPaise: { type: Number, default: 0 },
            },
          ],
          default: [],
        },
        description: { type: String, default: 'Packaging fee' },
      },
      default: () => ({
        enabled: false,
        defaultFixedPaise: 0,
        shopOverrides: [],
        description: 'Packaging fee',
      }),
    },
    smallOrderFee: {
      type: {
        enabled: { type: Boolean, default: false },
        minSubtotalPaise: { type: Number, default: 0 },
        feePaise: { type: Number, default: 0 },
        description: { type: String, default: 'Small-order fee' },
      },
      default: () => ({
        enabled: false,
        minSubtotalPaise: 0,
        feePaise: 0,
        description: 'Small-order fee',
      }),
    },
    additionalFees: {
      type: [
        {
          feeId: { type: String, required: true },
          name: { type: String, required: true },
          description: { type: String, default: '' },
          calculationBasis: { type: String, enum: ['FIXED', 'PERCENT'], default: 'FIXED' },
          amountPaise: { type: Number, default: 0 },
          percent: { type: Number, default: 0 },
          minPaise: { type: Number, default: 0 },
          maxPaise: { type: Number, default: 0 },
          enabled: { type: Boolean, default: false },
          effectiveFrom: { type: Date, default: null },
        },
      ],
      default: [],
    },
    partnerCompensation: {
      type: {
        enabled: { type: Boolean, default: false },
        baseJourneyPayPaise: { type: Number, default: 2000 },
        perDeliveryPayPaise: { type: Number, default: 500 },
        additionalPickupPayPaise: { type: Number, default: 500 },
        freeKmIncluded: { type: Number, default: 3 },
        perKmPayPaise: { type: Number, default: 300 },
        detourPerKmPayPaise: { type: Number, default: 400 },
        freeKgIncluded: { type: Number, default: 5 },
        perExtraKgPayPaise: { type: Number, default: 200 },
        expressBonusPaise: { type: Number, default: 1000 },
        urgentBasePayPaise: { type: Number, default: 4500 },
        urgentPerKmPayPaise: { type: Number, default: 600 },
      },
      default: () => ({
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
      }),
    },

    firstOrderFreeDeliveryEnabled: { type: Boolean, default: false },
    freeDeliveryAboveSubtotalEnabled: { type: Boolean, default: false },
    freeDeliveryThresholdOperator: { type: String, enum: ['GT', 'GTE'], default: 'GT' },
    freeDeliveryThresholdRupees: { type: Number, default: 100 },
    expressPromoEnabled: { type: Boolean, default: false },
    urgentPromoEnabled: { type: Boolean, default: false },
    maxPromoEligibleDistanceKm: { type: Number, default: 0 },
    maxPromoSubsidyPaise: { type: Number, default: 0 },
    maxPromoEligibleShopCount: { type: Number, default: 0 },
    dailyPromotionBudgetPaise: { type: Number, default: 0 },
    dailyPromotionSpendPaise: { type: Number, default: 0 },
    dailyPromotionSpendDate: { type: String, default: '' },
    promotionBudgetRupees: { type: Number, default: 0 },
    promotionSpendPaise: { type: Number, default: 0 },
    promotionValidFrom: { type: Date, default: null },
    promotionValidUntil: { type: Date, default: null },

    tipSuggestionsRupees: { type: [Number], default: [10, 20, 30, 50] },
    maxOrderTotalPaise: { type: Number, default: 10000000 },
    settlementMinEligibleHours: { type: Number, default: 0 },
    partnerDefaultRadiusKm: { type: Number, default: 5 },
    partnerMaxRadiusKm: { type: Number, default: 7 },
    orderMatchRadiusKm: { type: Number, default: 5 },
    maxPackageCapacity: { type: Number, default: 10 },
    maxRouteDistanceKm: { type: Number, default: 50 },
    serviceableLocalitiesNote: {
      type: String,
      default:
        'Serviceable areas are dynamically determined by verified stores and approved partner residential localities.',
    },
    enforceServiceableZones: { type: Boolean, default: false },
    serviceableZones: {
      type: [
        {
          zoneId: { type: String, required: true },
          name: { type: String, required: true },
          centerLat: { type: Number, required: true },
          centerLng: { type: Number, required: true },
          radiusKm: { type: Number, required: true },
          isActive: { type: Boolean, default: true },
        },
      ],
      default: [],
    },
    shopOnboardingEnabled: { type: Boolean, default: true },
    partnerOnboardingEnabled: { type: Boolean, default: true },
    customerOrderingEnabled: { type: Boolean, default: true },
    emergencyOrderingPause: { type: Boolean, default: false },
    emergencyPauseMessage: {
      type: String,
      default: 'Ordering is temporarily paused by platform operations.',
    },
    maxActiveOrdersPerCustomer: { type: Number, default: 20 },
    maxActiveOrdersPerPartner: { type: Number, default: 15 },
    pickupReservationDurationSeconds: { type: Number, default: 1200, min: 120, max: 7200 },
    maxSimultaneousReservations: { type: Number, default: 1, min: 1, max: 10 },
    pickupReminderThresholdsSeconds: { type: [Number], default: () => [600, 300, 60] },
    reservationCooldownMinutes: { type: Number, default: 15, min: 0, max: 1440 },
    reservationAbuseExpiryThreshold: { type: Number, default: 3, min: 1, max: 50 },
    onDemandServiceAreaMode: {
      type: String,
      enum: ['CONFIGURED_SERVICE_AREA', 'STRICT_PARTNER_RADIUS'],
      default: 'CONFIGURED_SERVICE_AREA',
    },
    assistedShopping: {
      type: Schema.Types.Mixed,
      default: () => ({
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
      }),
    },
    supportEmail: { type: String, default: 'support@nammapete.local' },
    supportPhone: { type: String, default: 'In-app Support Center' },
    supportHours: { type: String, default: '08:00 - 20:00 Local Time' },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

export const BusinessRulesModel =
  mongoose.models.BusinessRules || mongoose.model<IBusinessRules>('BusinessRules', BusinessRulesSchema);
