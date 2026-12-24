import mongoose, { Schema, Model } from 'mongoose';

export interface IPurchaseBudgetBucket {
  budgetDateKey: string;
  reservedPaise: number;
  updatedAt: Date;
}

const PurchaseBudgetBucketSchema = new Schema<IPurchaseBudgetBucket>(
  {
    budgetDateKey: { type: String, required: true, unique: true, index: true },
    reservedPaise: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true }
);

export const PurchaseBudgetBucketModel: Model<IPurchaseBudgetBucket> =
  mongoose.models.PurchaseBudgetBucket ||
  mongoose.model<IPurchaseBudgetBucket>('PurchaseBudgetBucket', PurchaseBudgetBucketSchema);
