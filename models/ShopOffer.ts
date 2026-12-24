import mongoose, { Schema, Document } from 'mongoose';

export type ShopOfferType =
  | 'PRODUCT_PERCENT'
  | 'PRODUCT_FIXED'
  | 'SHOP_PERCENT'
  | 'SHOP_FIXED'
  | 'CATEGORY_PERCENT'
  | 'CATEGORY_FIXED'
  | 'MIN_PURCHASE_DISCOUNT'
  | 'LIMITED_QUANTITY'
  | 'ANNOUNCEMENT';

export type ShopOfferStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'EXHAUSTED';

export interface IShopOffer extends Document {
  offerId: string;
  shopId: string;
  shopName: string;
  title: string;
  titleKn?: string;
  description: string;
  descriptionKn?: string;
  bannerUrl?: string;
  offerType: ShopOfferType;
  discountPercent: number;
  discountFixedPaise: number;
  minPurchasePaise: number;
  maxDiscountPaise: number;
  applicableProductIds: string[];
  applicableCategoryIds: string[];
  status: ShopOfferStatus;
  startsAt: Date;
  expiresAt: Date;
  maxTotalRedemptions: number;
  maxRedemptionsPerCustomer: number;
  redemptionCount: number;
  audience: 'ALL_AREA' | 'FOLLOWERS' | 'CATEGORY_INTEREST';
  notifyOnPublish: boolean;
  fundedBy: 'SHOP';
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShopOfferSchema = new Schema<IShopOffer>(
  {
    offerId: { type: String, required: true, unique: true, index: true },
    shopId: { type: String, required: true, index: true },
    shopName: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    titleKn: { type: String, default: '', trim: true, maxlength: 140 },
    description: { type: String, default: '', maxlength: 800 },
    descriptionKn: { type: String, default: '', maxlength: 800 },
    bannerUrl: { type: String, default: '' },
    offerType: {
      type: String,
      enum: [
        'PRODUCT_PERCENT',
        'PRODUCT_FIXED',
        'SHOP_PERCENT',
        'SHOP_FIXED',
        'CATEGORY_PERCENT',
        'CATEGORY_FIXED',
        'MIN_PURCHASE_DISCOUNT',
        'LIMITED_QUANTITY',
        'ANNOUNCEMENT',
      ],
      required: true,
    },
    discountPercent: { type: Number, default: 0, min: 0, max: 90 },
    discountFixedPaise: { type: Number, default: 0, min: 0 },
    minPurchasePaise: { type: Number, default: 0, min: 0 },
    maxDiscountPaise: { type: Number, default: 0, min: 0 },
    applicableProductIds: { type: [String], default: [] },
    applicableCategoryIds: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'EXPIRED', 'CANCELLED', 'EXHAUSTED'],
      default: 'DRAFT',
      index: true,
    },
    startsAt: { type: Date, required: true, index: true },
    expiresAt: { type: Date, required: true, index: true },
    maxTotalRedemptions: { type: Number, default: 0, min: 0 },
    maxRedemptionsPerCustomer: { type: Number, default: 0, min: 0 },
    redemptionCount: { type: Number, default: 0, min: 0 },
    audience: {
      type: String,
      enum: ['ALL_AREA', 'FOLLOWERS', 'CATEGORY_INTEREST'],
      default: 'ALL_AREA',
    },
    notifyOnPublish: { type: Boolean, default: true },
    fundedBy: { type: String, enum: ['SHOP'], default: 'SHOP' },
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);

ShopOfferSchema.index({ shopId: 1, status: 1, expiresAt: 1 });
ShopOfferSchema.index({ status: 1, startsAt: 1, expiresAt: 1 });

export const ShopOfferModel =
  mongoose.models.ShopOffer || mongoose.model<IShopOffer>('ShopOffer', ShopOfferSchema);
