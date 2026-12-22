import mongoose, { Schema, Document } from 'mongoose';
import { SettlementStatus } from '@/types/finance';

export interface ISettlementRecord extends Document {
  settlementRef: string;
  idempotencyKey: string;
  recipientType: 'SHOP' | 'PARTNER';
  recipientId: string;
  recipientName: string;
  shopId?: string;
  amountPaise: number;
  status: SettlementStatus;
  paymentMode: 'MANUAL_BANK_TRANSFER' | 'MANUAL_UPI_RECORD' | 'CASH_ADJUSTMENT' | 'OTHER';
  externalReference?: string;
  auditReason: string;
  createdBy: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  paidBy?: string;
  paidAt?: Date;
  reversedBy?: string;
  reversedAt?: Date;
  reversalReason?: string;
  ledgerTransactionRef?: string;
  reversalLedgerRef?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SettlementRecordSchema = new Schema<ISettlementRecord>(
  {
    settlementRef: { type: String, required: true, unique: true, index: true },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    recipientType: { type: String, enum: ['SHOP', 'PARTNER'], required: true, index: true },
    recipientId: { type: String, required: true, index: true },
    recipientName: { type: String, required: true },
    shopId: { type: String, index: true },
    amountPaise: { type: Number, required: true },
    status: {
      type: String,
      enum: ['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED', 'PAID', 'FAILED', 'REVERSED'],
      default: 'PENDING_SETTLEMENT',
      index: true,
    },
    paymentMode: {
      type: String,
      enum: ['MANUAL_BANK_TRANSFER', 'MANUAL_UPI_RECORD', 'CASH_ADJUSTMENT', 'OTHER'],
      default: 'MANUAL_BANK_TRANSFER',
    },
    externalReference: { type: String, default: '' },
    auditReason: { type: String, required: true },
    createdBy: { type: String, required: true },
    reviewedBy: { type: String },
    reviewedAt: { type: Date },
    paidBy: { type: String },
    paidAt: { type: Date },
    reversedBy: { type: String },
    reversedAt: { type: Date },
    reversalReason: { type: String },
    ledgerTransactionRef: { type: String },
    reversalLedgerRef: { type: String },
  },
  { timestamps: true }
);

SettlementRecordSchema.index({ recipientType: 1, recipientId: 1, status: 1 });

export const SettlementRecordModel =
  mongoose.models.SettlementRecord ||
  mongoose.model<ISettlementRecord>('SettlementRecord', SettlementRecordSchema);
