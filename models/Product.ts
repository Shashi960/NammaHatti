import mongoose, { Schema, Document } from 'mongoose';
import { InventoryState } from '@/types/product';

export interface IProduct extends Document {
  shopId: string;
  name: string;
  nameEn?: string;
  nameKn?: string;
  brand?: string;
  description: string;
  descriptionEn?: string;
  descriptionKn?: string;
  searchAliases?: string[];
  transliterationAliases?: string[];
  variant?: string;
  attributes?: Record<string, unknown>;
  attributeSchemaVersion?: number;
  barcode?: string;
  masterProductId?: string;
  isDraft?: boolean;
  catalogSubmissionStatus?: 'NONE' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  catalogReviewNote?: string;
  lowStockThreshold?: number;
  lastLowStockAlertAt?: Date;
  categoryId: string;
  categoryName: string;
  price: number;
  discountPrice?: number;
  stock: number;
  unit: string;
  sku: string;
  images: string[];
  weightKg: number;
  dimensions?: {
    lengthCm: number;
    widthCm: number;
    heightCm: number;
  };
  availability: InventoryState;
  isArchived: boolean;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ProductSchema = new Schema<IProduct>(
  {
    shopId: { type: String, required: true, index: true },
    name: { type: String, required: true, index: 'text' },
    nameEn: { type: String, default: '', trim: true },
    nameKn: { type: String, default: '', trim: true },
    brand: { type: String, default: '', trim: true, maxlength: 120, index: true },
    description: { type: String, default: '' },
    descriptionEn: { type: String, default: '' },
    descriptionKn: { type: String, default: '' },
    searchAliases: { type: [String], default: [] },
    transliterationAliases: { type: [String], default: [] },
    variant: { type: String, default: '', trim: true, maxlength: 80 },
    attributes: { type: Schema.Types.Mixed, default: {} },
    attributeSchemaVersion: { type: Number, default: 1 },
    barcode: { type: String, default: '', trim: true, maxlength: 64, index: true },
    masterProductId: { type: String, default: '', index: true },
    isDraft: { type: Boolean, default: false, index: true },
    catalogSubmissionStatus: {
      type: String,
      enum: ['NONE', 'PENDING_REVIEW', 'APPROVED', 'REJECTED'],
      default: 'NONE',
      index: true,
    },
    catalogReviewNote: { type: String, default: '', maxlength: 300 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    lastLowStockAlertAt: { type: Date },
    categoryId: { type: String, required: true, index: true },
    categoryName: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    discountPrice: { type: Number, min: 0 },
    stock: { type: Number, required: true, default: 0 },
    unit: { type: String, default: 'piece' },
    sku: { type: String, default: '', index: true },
    images: { type: [String], default: [] },
    weightKg: { type: Number, default: 0.5 },
    dimensions: {
      lengthCm: { type: Number, default: 10 },
      widthCm: { type: Number, default: 10 },
      heightCm: { type: Number, default: 10 },
    },
    availability: {
      type: String,
      enum: ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'UNAVAILABLE'],
      default: 'IN_STOCK',
      index: true,
    },
    isArchived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date },
  },
  { timestamps: true }
);

ProductSchema.index({ shopId: 1, availability: 1 });
ProductSchema.index({ shopId: 1, isArchived: 1, availability: 1 });
ProductSchema.index({ shopId: 1, isArchived: 1, availability: 1, categoryId: 1, price: 1 });
ProductSchema.index({ isArchived: 1, availability: 1, categoryId: 1, price: 1 });
ProductSchema.index({ isArchived: 1, brand: 1, createdAt: -1 });
ProductSchema.index({ name: 'text', description: 'text', sku: 'text' });
ProductSchema.index(
  { shopId: 1, masterProductId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      masterProductId: { $type: 'string', $gt: '' },
      isArchived: { $eq: false },
    },
    name: 'uniq_shop_master_product',
  }
);

export const ProductModel = mongoose.models.Product || mongoose.model<IProduct>('Product', ProductSchema);
