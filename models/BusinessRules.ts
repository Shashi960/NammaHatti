import mongoose, { Schema, Document } from 'mongoose';
import { BusinessRulesConfig } from '@/types/businessRules';

export interface IBusinessRules extends Document, Omit<BusinessRulesConfig, '_id'> {}

const BusinessRulesSchema = new Schema<IBusinessRules>(
  {
    ruleVersion: { type: Number, default: 1 },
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
    firstOrderFreeDeliveryEnabled: { type: Boolean, default: false },
    freeDeliveryAboveSubtotalEnabled: { type: Boolean, default: false },
    freeDeliveryThresholdRupees: { type: Number, default: 100 },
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
    urgentDeliveryEnabled: { type: Boolean, default: true },
    emergencyOrderingPause: { type: Boolean, default: false },
    emergencyPauseMessage: {
      type: String,
      default: 'Ordering is temporarily paused by platform operations.',
    },
    maxActiveOrdersPerCustomer: { type: Number, default: 20 },
    maxActiveOrdersPerPartner: { type: Number, default: 15 },
    supportEmail: { type: String, default: 'support@nammapete.local' },
    supportPhone: { type: String, default: 'In-app Support Center' },
    supportHours: { type: String, default: '08:00 - 20:00 Local Time' },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true }
);

export const BusinessRulesModel =
  mongoose.models.BusinessRules || mongoose.model<IBusinessRules>('BusinessRules', BusinessRulesSchema);
