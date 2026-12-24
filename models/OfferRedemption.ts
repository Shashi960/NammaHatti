import mongoose, { Schema, Document } from 'mongoose';

export interface IOfferRedemption extends Document {
  offerId: string;
  shopId: string;
  customerId: string;
  checkoutSessionId: string;
  orderId: string;
  discountPaise: number;
  idempotencyKey?: string;
  status: 'REDEEMED' | 'REVERSED';
  redeemedAt: Date;
  reversedAt?: Date;
}

const OfferRedemptionSchema = new Schema<IOfferRedemption>(
  {
    offerId: { type: String, required: true, index: true },
    shopId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    checkoutSessionId: { type: String, required: true, index: true },
    orderId: { type: String, required: true, index: true },
    discountPaise: { type: Number, required: true, min: 0 },
    idempotencyKey: { type: String },
    status: { type: String, enum: ['REDEEMED', 'REVERSED'], default: 'REDEEMED', index: true },
    redeemedAt: { type: Date, default: Date.now },
    reversedAt: { type: Date },
  },
  { timestamps: true }
);

OfferRedemptionSchema.index({ offerId: 1, customerId: 1, status: 1 });
OfferRedemptionSchema.index(
  { offerId: 1, customerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } },
    name: 'uniq_offer_redemption_idempotency',
  }
);

export const OfferRedemptionModel =
  mongoose.models.OfferRedemption ||
  mongoose.model<IOfferRedemption>('OfferRedemption', OfferRedemptionSchema);
