import mongoose, { Schema, Model } from 'mongoose';

export interface IShopTemplate {
  templateId: string;
  nameEn: string;
  nameKn?: string;
  shopType: string;
  descriptionEn?: string;
  descriptionKn?: string;
  masterProductIds: string[];
  isActive: boolean;
  createdBy?: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShopTemplateSchema = new Schema<IShopTemplate>(
  {
    templateId: { type: String, required: true, unique: true, trim: true },
    nameEn: { type: String, required: true, trim: true },
    nameKn: { type: String, trim: true },
    shopType: { type: String, required: true, trim: true, index: true },
    descriptionEn: { type: String, trim: true },
    descriptionKn: { type: String, trim: true },
    masterProductIds: [{ type: String, required: true }],
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

export const ShopTemplateModel: Model<IShopTemplate> =
  mongoose.models.ShopTemplate || mongoose.model<IShopTemplate>('ShopTemplate', ShopTemplateSchema);
