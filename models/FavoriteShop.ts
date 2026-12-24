import mongoose, { Schema, Document } from 'mongoose';

export interface IFavoriteShop extends Document {
  customerId: string;
  shopId: string;
  notifyPromotions: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const FavoriteShopSchema = new Schema<IFavoriteShop>(
  {
    customerId: { type: String, required: true, index: true },
    shopId: { type: String, required: true, index: true },
    notifyPromotions: { type: Boolean, default: true },
  },
  { timestamps: true }
);

FavoriteShopSchema.index({ customerId: 1, shopId: 1 }, { unique: true, name: 'uniq_favorite_shop' });

export const FavoriteShopModel =
  mongoose.models.FavoriteShop || mongoose.model<IFavoriteShop>('FavoriteShop', FavoriteShopSchema);
