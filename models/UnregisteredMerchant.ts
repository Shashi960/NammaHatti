import mongoose, { Schema, Model } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';

export type UnregisteredMerchantStatus = 'ACTIVE' | 'DECLINED' | 'CONVERTED_TO_SHOP';

export interface IUnregisteredMerchant {
  merchantRefId: string;
  shopName: string;
  category: string;
  locality: string;
  location: Location;
  contactPhone: string;
  contactSource: string;
  participationStatus: UnregisteredMerchantStatus;
  availabilityHistory: Array<{
    checkedAt: Date;
    checkedByAdminId: string;
    available: boolean;
    note?: string;
  }>;
  purchaseCount: number;
  convertedShopId?: string;
  createdByAdminId: string;
  createdAt: Date;
  updatedAt: Date;
}

const UnregisteredMerchantSchema = new Schema<IUnregisteredMerchant>(
  {
    merchantRefId: { type: String, required: true, unique: true, index: true },
    shopName: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, required: true, trim: true, index: true },
    locality: { type: String, required: true, trim: true, index: true },
    location: { type: LocationSubSchema, required: true },
    contactPhone: { type: String, default: '', trim: true, maxlength: 24 },
    contactSource: { type: String, default: 'PUBLIC_BUSINESS_LISTING', maxlength: 120 },
    participationStatus: {
      type: String,
      enum: ['ACTIVE', 'DECLINED', 'CONVERTED_TO_SHOP'],
      default: 'ACTIVE',
      index: true,
    },
    availabilityHistory: { type: Schema.Types.Mixed, default: [] },
    purchaseCount: { type: Number, default: 0, min: 0 },
    convertedShopId: { type: String, default: '' },
    createdByAdminId: { type: String, required: true },
  },
  { timestamps: true }
);

export const UnregisteredMerchantModel: Model<IUnregisteredMerchant> =
  mongoose.models.UnregisteredMerchant ||
  mongoose.model<IUnregisteredMerchant>('UnregisteredMerchant', UnregisteredMerchantSchema);
