import mongoose, { Schema, Document } from 'mongoose';

export type ProductRequestStatus =
  | 'OPEN'
  | 'OFFER_SELECTED'
  | 'CONVERTED_TO_CART'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REPORTED';

export type ProductOfferStatus =
  | 'ACTIVE'
  | 'SELECTED'
  | 'EXPIRED'
  | 'WITHDRAWN';

export interface IProductRequestOffer {
  offerId: string;
  shopId: string;
  shopName: string;
  ownerId: string;
  availability: 'IN_STOCK' | 'AVAILABLE_ON_ORDER' | 'LIMITED_STOCK';
  confirmedPricePaise: number;
  availableQuantity: number;
  prepTimeMinutes: number;
  note?: string;
  expiresAt: Date;
  status: ProductOfferStatus;
  linkedProductId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IProductRequest extends Document {
  customerId: string;
  customerLocality: string;
  localityGeoJSON?: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat] coarse area centroid only
  };
  productName: string;
  category: string;
  requiredQuantity: number;
  unit: string;
  brand?: string;
  referenceImageUrl?: string;
  description?: string;
  status: ProductRequestStatus;
  expiresAt: Date;
  offers: IProductRequestOffer[];
  selectedOfferId?: string;
  notifiedShopIds: string[];
  reportCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const ProductRequestOfferSubSchema = new Schema<IProductRequestOffer>(
  {
    offerId: { type: String, required: true },
    shopId: { type: String, required: true },
    shopName: { type: String, required: true },
    ownerId: { type: String, required: true },
    availability: {
      type: String,
      enum: ['IN_STOCK', 'AVAILABLE_ON_ORDER', 'LIMITED_STOCK'],
      default: 'IN_STOCK',
    },
    confirmedPricePaise: { type: Number, required: true, min: 100 },
    availableQuantity: { type: Number, required: true, min: 1 },
    prepTimeMinutes: { type: Number, required: true, min: 5, max: 10080 },
    note: { type: String, default: '', maxlength: 300 },
    expiresAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'SELECTED', 'EXPIRED', 'WITHDRAWN'],
      default: 'ACTIVE',
    },
    linkedProductId: { type: String, default: '' },
  },
  { timestamps: true, _id: false }
);

const ProductRequestSchema = new Schema<IProductRequest>(
  {
    customerId: { type: String, required: true, index: true },
    customerLocality: { type: String, required: true, trim: true, maxlength: 120 },
    localityGeoJSON: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
      },
    },
    productName: { type: String, required: true, trim: true, maxlength: 140 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    requiredQuantity: { type: Number, required: true, min: 1, max: 1000 },
    unit: { type: String, default: 'unit', trim: true, maxlength: 32 },
    brand: { type: String, default: '', trim: true, maxlength: 80 },
    referenceImageUrl: { type: String, default: '', trim: true, maxlength: 400 },
    description: { type: String, default: '', trim: true, maxlength: 600 },
    status: {
      type: String,
      enum: ['OPEN', 'OFFER_SELECTED', 'CONVERTED_TO_CART', 'CANCELLED', 'EXPIRED', 'REPORTED'],
      default: 'OPEN',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    offers: { type: [ProductRequestOfferSubSchema], default: [] },
    selectedOfferId: { type: String, default: '' },
    notifiedShopIds: { type: [String], default: [] },
    reportCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ProductRequestSchema.index({ status: 1, expiresAt: 1, createdAt: -1 });
ProductRequestSchema.index({ localityGeoJSON: '2dsphere' }, { sparse: true });
ProductRequestSchema.index({ 'offers.shopId': 1 });

export const ProductRequestModel =
  mongoose.models.ProductRequest ||
  mongoose.model<IProductRequest>('ProductRequest', ProductRequestSchema);
