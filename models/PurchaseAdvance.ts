import mongoose, { Schema, Model } from 'mongoose';

export interface IPurchaseAdvance {
  advanceId: string;
  taskId: string;
  requestId: string;
  partnerId: string;
  budgetDateKey: string;
  authorizedAmountPaise: number;
  advancedAmountPaise: number;
  actualPurchasePaise: number;
  unusedAdvancePaise: number;
  receiptUploadId?: string;
  receiptHash?: string;
  reimbursementStatus: 'AUTHORIZED' | 'ADVANCED' | 'RECEIPT_SUBMITTED' | 'SETTLED' | 'CANCELLED';
  authorizedByAdminId: string;
  settledByAdminId?: string;
  ledgerEntryId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PurchaseAdvanceSchema = new Schema<IPurchaseAdvance>(
  {
    advanceId: { type: String, required: true, unique: true, index: true },
    taskId: { type: String, required: true, unique: true, index: true },
    requestId: { type: String, required: true, index: true },
    partnerId: { type: String, required: true, index: true },
    budgetDateKey: { type: String, required: true, index: true },
    authorizedAmountPaise: { type: Number, required: true, min: 0 },
    advancedAmountPaise: { type: Number, default: 0, min: 0 },
    actualPurchasePaise: { type: Number, default: 0, min: 0 },
    unusedAdvancePaise: { type: Number, default: 0, min: 0 },
    receiptUploadId: { type: String, default: '' },
    receiptHash: { type: String, default: '' },
    reimbursementStatus: {
      type: String,
      enum: ['AUTHORIZED', 'ADVANCED', 'RECEIPT_SUBMITTED', 'SETTLED', 'CANCELLED'],
      default: 'AUTHORIZED',
      index: true,
    },
    authorizedByAdminId: { type: String, required: true },
    settledByAdminId: { type: String },
    ledgerEntryId: { type: String },
  },
  { timestamps: true }
);

PurchaseAdvanceSchema.index(
  { receiptHash: 1 },
  {
    unique: true,
    partialFilterExpression: { receiptHash: { $type: 'string', $gt: '' } },
    name: 'uniq_purchase_receipt_hash',
  }
);

export const PurchaseAdvanceModel: Model<IPurchaseAdvance> =
  mongoose.models.PurchaseAdvance ||
  mongoose.model<IPurchaseAdvance>('PurchaseAdvance', PurchaseAdvanceSchema);
