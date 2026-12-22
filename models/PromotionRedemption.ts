import mongoose, { Schema, Document } from 'mongoose';
import { PromotionType } from '@/types/finance';

export interface IPromotionRedemption extends Document {
  customerId: string;
  promotionType: PromotionType;
  checkoutSessionId: string;
  checkoutCode: string;
  orderIds: string[];
  qualifyingSubtotalPaise: number;
  originalDeliveryFeePaise: number;
  subsidyPaise: number;
  pricingRuleVersion: number;
  status: 'APPLIED' | 'RELEASED_ON_CANCEL';
  createdAt: Date;
  updatedAt: Date;
}

const PromotionRedemptionSchema = new Schema<IPromotionRedemption>(
  {
    customerId: { type: String, required: true, index: true },
    promotionType: {
      type: String,
      enum: ['NONE', 'FIRST_ORDER_FREE_DELIVERY', 'FREE_DELIVERY_ABOVE_THRESHOLD'],
      required: true,
    },
    checkoutSessionId: { type: String, required: true, index: true },
    checkoutCode: { type: String, required: true },
    orderIds: { type: [String], default: [] },
    qualifyingSubtotalPaise: { type: Number, required: true },
    originalDeliveryFeePaise: { type: Number, required: true },
    subsidyPaise: { type: Number, required: true },
    pricingRuleVersion: { type: Number, required: true },
    status: {
      type: String,
      enum: ['APPLIED', 'RELEASED_ON_CANCEL'],
      default: 'APPLIED',
      index: true,
    },
  },
  { timestamps: true }
);

// Guarantees a customer can NEVER concurrently or repeatedly redeem FIRST_ORDER_FREE_DELIVERY
PromotionRedemptionSchema.index(
  { customerId: 1, promotionType: 1 },
  {
    unique: true,
    partialFilterExpression: {
      promotionType: 'FIRST_ORDER_FREE_DELIVERY',
      status: 'APPLIED',
    },
    name: 'uniq_first_order_promo_per_customer',
  }
);

export const PromotionRedemptionModel =
  mongoose.models.PromotionRedemption ||
  mongoose.model<IPromotionRedemption>('PromotionRedemption', PromotionRedemptionSchema);
