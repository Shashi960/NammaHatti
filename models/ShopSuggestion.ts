import mongoose, { Schema, Model } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';

export type ShopSuggestionStatus = 'PENDING' | 'CONTACTED' | 'ONBOARDED' | 'REJECTED';

export interface IShopSuggestion {
  suggestionId: string;
  shopName: string;
  normalizedKey: string;
  category: string;
  locality: string;
  landmark: string;
  publicContact: string;
  location?: Location;
  reason: string;
  suggestedByUserIds: string[];
  demandCount: number;
  status: ShopSuggestionStatus;
  reviewedByAdminId?: string;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShopSuggestionSchema = new Schema<IShopSuggestion>(
  {
    suggestionId: { type: String, required: true, unique: true, index: true },
    shopName: { type: String, required: true, trim: true, maxlength: 160 },
    normalizedKey: { type: String, required: true, unique: true, index: true },
    category: { type: String, required: true, trim: true },
    locality: { type: String, required: true, trim: true, index: true },
    landmark: { type: String, default: '', trim: true, maxlength: 160 },
    publicContact: { type: String, default: '', trim: true, maxlength: 40 },
    location: { type: LocationSubSchema },
    reason: { type: String, default: '', trim: true, maxlength: 400 },
    suggestedByUserIds: { type: [String], default: [] },
    demandCount: { type: Number, default: 1, min: 1 },
    status: {
      type: String,
      enum: ['PENDING', 'CONTACTED', 'ONBOARDED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    reviewedByAdminId: { type: String },
    reviewNote: { type: String, default: '' },
  },
  { timestamps: true }
);

export const ShopSuggestionModel: Model<IShopSuggestion> =
  mongoose.models.ShopSuggestion ||
  mongoose.model<IShopSuggestion>('ShopSuggestion', ShopSuggestionSchema);
