import mongoose, { Schema, Document } from 'mongoose';
import { CodReconciliationStatus } from '@/types/finance';

export interface ICodRecord extends Document {
  orderId: string;
  shopOrderCode?: string;
  orderNumber: string;
  shopId: string;
  customerId: string;
  collectorPartnerId: string;
  collectorPartnerName: string;
  expectedAmountPaise: number;
  collectedAmountPaise: number;
  tipCollectedPaise: number;
  discrepancyPaise: number;
  discrepancyType: 'EXACT' | 'UNDERPAYMENT' | 'OVERPAYMENT';
  status: CodReconciliationStatus;
  cashHolder: 'PARTNER' | 'PLATFORM_REMITTED' | 'DISPUTED';
  collectedAt: Date;
  reconciledBy?: string;
  reconciledAt?: Date;
  reconciliationNote?: string;
  ledgerTransactionRef?: string;
  createdAt: Date;
  updatedAt: Date;
}

const CodRecordSchema = new Schema<ICodRecord>(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    shopOrderCode: { type: String },
    orderNumber: { type: String, required: true },
    shopId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    collectorPartnerId: { type: String, required: true, index: true },
    collectorPartnerName: { type: String, required: true },
    expectedAmountPaise: { type: Number, required: true },
    collectedAmountPaise: { type: Number, required: true },
    tipCollectedPaise: { type: Number, default: 0 },
    discrepancyPaise: { type: Number, required: true },
    discrepancyType: {
      type: String,
      enum: ['EXACT', 'UNDERPAYMENT', 'OVERPAYMENT'],
      required: true,
    },
    status: {
      type: String,
      enum: [
        'PAYMENT_PENDING',
        'CASH_COLLECTED',
        'RECONCILIATION_PENDING',
        'RECONCILED',
        'PAYMENT_DISPUTED',
        'REFUNDED',
      ],
      default: 'RECONCILIATION_PENDING',
      index: true,
    },
    cashHolder: {
      type: String,
      enum: ['PARTNER', 'PLATFORM_REMITTED', 'DISPUTED'],
      default: 'PARTNER',
    },
    collectedAt: { type: Date, default: Date.now },
    reconciledBy: { type: String },
    reconciledAt: { type: Date },
    reconciliationNote: { type: String, default: '' },
    ledgerTransactionRef: { type: String },
  },
  { timestamps: true }
);

export const CodRecordModel =
  mongoose.models.CodRecord || mongoose.model<ICodRecord>('CodRecord', CodRecordSchema);
