import mongoose, { Schema, Model } from 'mongoose';

export type AttributeDataType =
  | 'short_text'
  | 'long_text'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'single_select'
  | 'multi_select'
  | 'measurement'
  | 'date';

export interface ICategoryAttribute {
  categorySlug: string;
  subcategorySlug?: string;
  attributeKey: string;
  labelEn: string;
  labelKn: string;
  dataType: AttributeDataType;
  required: boolean;
  allowedValues: string[];
  minValue?: number;
  maxValue?: number;
  applicableUnits: string[];
  defaultValue?: unknown;
  searchable: boolean;
  filterable: boolean;
  variantDefining: boolean;
  displayOrder: number;
  schemaVersion: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CategoryAttributeSchema = new Schema<ICategoryAttribute>(
  {
    categorySlug: { type: String, required: true, trim: true, lowercase: true, index: true },
    subcategorySlug: { type: String, default: '', trim: true, lowercase: true },
    attributeKey: { type: String, required: true, trim: true, lowercase: true },
    labelEn: { type: String, required: true, trim: true, maxlength: 120 },
    labelKn: { type: String, default: '', trim: true, maxlength: 120 },
    dataType: {
      type: String,
      enum: [
        'short_text',
        'long_text',
        'integer',
        'decimal',
        'boolean',
        'single_select',
        'multi_select',
        'measurement',
        'date',
      ],
      required: true,
    },
    required: { type: Boolean, default: false },
    allowedValues: { type: [String], default: [] },
    minValue: { type: Number },
    maxValue: { type: Number },
    applicableUnits: { type: [String], default: [] },
    defaultValue: { type: Schema.Types.Mixed },
    searchable: { type: Boolean, default: true },
    filterable: { type: Boolean, default: false },
    variantDefining: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 10 },
    schemaVersion: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

CategoryAttributeSchema.index({ categorySlug: 1, attributeKey: 1 }, { unique: true });
CategoryAttributeSchema.index({ categorySlug: 1, isActive: 1, displayOrder: 1 });

export const CategoryAttributeModel: Model<ICategoryAttribute> =
  mongoose.models.CategoryAttribute ||
  mongoose.model<ICategoryAttribute>('CategoryAttribute', CategoryAttributeSchema);
