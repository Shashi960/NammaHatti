import mongoose, { Schema, Document } from 'mongoose';

export interface ICategory extends Document {
  slug: string;
  name: string;
  nameEn: string;
  nameKn: string;
  description: string;
  iconName: string;
  imageUrl?: string;
  parentSlug?: string | null;
  displayOrder: number;
  searchAliases: string[];
  applicableTemplateIds: string[];
  attributeSchemaVersion: number;
  isActive: boolean;
}

const CategorySchema = new Schema<ICategory>(
  {
    slug: { type: String, required: true, unique: true, index: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    nameEn: { type: String, default: '', trim: true },
    nameKn: { type: String, default: '', trim: true },
    description: { type: String, default: '' },
    iconName: { type: String, default: 'ShoppingBag' },
    imageUrl: { type: String, default: '' },
    parentSlug: { type: String, default: null, index: true },
    displayOrder: { type: Number, default: 100, index: true },
    searchAliases: { type: [String], default: [] },
    applicableTemplateIds: { type: [String], default: [] },
    attributeSchemaVersion: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const CategoryModel =
  mongoose.models.Category || mongoose.model<ICategory>('Category', CategorySchema);
