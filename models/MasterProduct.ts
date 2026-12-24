import mongoose, { Schema, Document } from 'mongoose';

export type MasterProductUnit =
  | 'g'
  | 'kg'
  | 'ml'
  | 'litre'
  | 'piece'
  | 'packet'
  | 'bottle'
  | 'box'
  | 'dozen'
  | 'bunch';

export type MasterProductVerificationStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'ARCHIVED';

export interface IMasterProduct extends Document {
  masterProductId: string;
  nameEn: string;
  nameKn: string;
  descriptionEn: string;
  descriptionKn: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  subcategory: string;
  variant: string;
  packageSize: string;
  unit: MasterProductUnit;
  barcode: string;
  images: string[];
  searchAliases: string[];
  transliterationAliases: string[];
  verifiedMrpPaise?: number;
  productFamilyId?: string;
  attributes?: Record<string, unknown>;
  attributeSchemaVersion?: number;
  variantSignature?: string;
  source: string;
  verificationStatus: MasterProductVerificationStatus;
  normalizedName: string;
  normalizedBrand: string;
  normalizedSize: string;
  normalizedVariant: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const MasterProductSchema = new Schema<IMasterProduct>(
  {
    masterProductId: { type: String, required: true, unique: true, index: true },
    nameEn: { type: String, required: true, trim: true, maxlength: 160, index: true },
    nameKn: { type: String, default: '', trim: true, maxlength: 160 },
    descriptionEn: { type: String, default: '', maxlength: 2000 },
    descriptionKn: { type: String, default: '', maxlength: 2000 },
    brand: { type: String, default: '', trim: true, maxlength: 120, index: true },
    categoryId: { type: String, required: true, index: true },
    categoryName: { type: String, required: true },
    subcategory: { type: String, default: '', trim: true, maxlength: 120 },
    variant: { type: String, default: '', trim: true, maxlength: 80 },
    packageSize: { type: String, default: '', trim: true, maxlength: 60 },
    unit: {
      type: String,
      enum: ['g', 'kg', 'ml', 'litre', 'piece', 'packet', 'bottle', 'box', 'dozen', 'bunch'],
      default: 'piece',
      index: true,
    },
    barcode: { type: String, default: '', trim: true, maxlength: 64 },
    images: { type: [String], default: [] },
    searchAliases: { type: [String], default: [] },
    transliterationAliases: { type: [String], default: [] },
    verifiedMrpPaise: { type: Number, min: 0 },
    productFamilyId: { type: String, default: '', trim: true, index: true },
    attributes: { type: Schema.Types.Mixed, default: {} },
    attributeSchemaVersion: { type: Number, default: 1 },
    variantSignature: { type: String, default: '', trim: true },
    source: { type: String, default: 'ADMIN_VERIFIED', maxlength: 120 },
    verificationStatus: {
      type: String,
      enum: ['DRAFT', 'PENDING_REVIEW', 'VERIFIED', 'ARCHIVED'],
      default: 'DRAFT',
      index: true,
    },
    normalizedName: { type: String, required: true, index: true },
    normalizedBrand: { type: String, default: '' },
    normalizedSize: { type: String, default: '' },
    normalizedVariant: { type: String, default: '' },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

MasterProductSchema.index({ verificationStatus: 1, categoryId: 1, nameEn: 1 });
MasterProductSchema.index(
  { barcode: 1 },
  {
    unique: true,
    partialFilterExpression: {
      barcode: { $type: 'string', $gt: '' },
      verificationStatus: { $in: ['DRAFT', 'PENDING_REVIEW', 'VERIFIED'] },
    },
    name: 'uniq_master_barcode',
  }
);
MasterProductSchema.index(
  { normalizedName: 1, normalizedBrand: 1, normalizedSize: 1, unit: 1, normalizedVariant: 1 },
  {
    unique: true,
    partialFilterExpression: {
      verificationStatus: { $in: ['DRAFT', 'PENDING_REVIEW', 'VERIFIED'] },
    },
    name: 'uniq_master_identity',
  }
);

export const MasterProductModel =
  mongoose.models.MasterProduct ||
  mongoose.model<IMasterProduct>('MasterProduct', MasterProductSchema);
