import mongoose, { Schema, Document } from 'mongoose';
import { LedgerTransactionType, JournalLineInput } from '@/types/finance';

export interface IFinancialLedger extends Document {
  transactionRef: string;
  idempotencyKey: string;
  transactionType: LedgerTransactionType;
  currency: 'INR';
  amountPaise: number;
  lines: JournalLineInput[];
  checkoutSessionId?: string;
  checkoutCode?: string;
  orderId?: string;
  shopOrderCode?: string;
  packageId?: string;
  shopId?: string;
  partnerId?: string;
  settlementId?: string;
  pricingRuleVersion?: number;
  actorId: string;
  actorRole: string;
  reason: string;
  reversesTransactionRef?: string;
  timestamp: Date;
}

const JournalLineSchema = new Schema(
  {
    account: {
      type: String,
      enum: [
        'CUSTOMER_RECEIVABLE',
        'PLATFORM_CASH_CLEARING',
        'UNEARNED_ORDER_CLEARING',
        'PARTNER_COD_HELD',
        'PLATFORM_PROMO_SUBSIDY',
        'SHOP_PAYABLE',
        'PARTNER_PAYABLE',
        'PARTNER_TIP_PAYABLE',
        'PLATFORM_REVENUE',
        'REFUND_OBLIGATION',
        'SETTLEMENT_CLEARING',
        'PARTNER_ADVANCE_HELD',
      ],
      required: true,
    },
    entityType: {
      type: String,
      enum: ['CUSTOMER', 'SHOP', 'PARTNER', 'PLATFORM', 'ORDER'],
      required: true,
    },
    entityId: { type: String, required: true },
    direction: { type: String, enum: ['DEBIT', 'CREDIT'], required: true },
    amountPaise: { type: Number, required: true },
  },
  { _id: false }
);

const FinancialLedgerSchema = new Schema<IFinancialLedger>(
  {
    transactionRef: { type: String, required: true, unique: true, index: true },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    transactionType: {
      type: String,
      enum: [
        'CHECKOUT_AUTH',
        'PAYMENT_DEMO_CAPTURED',
        'ORDER_DELIVERY_EARNING',
        'PROMO_SUBSIDY',
        'CHECKOUT_TIP',
        'POST_DELIVERY_TIP',
        'COD_COLLECTION',
        'COD_REMITTANCE',
        'ORDER_CANCELLATION',
        'REFUND_OBLIGATION',
        'EARNING_REVERSAL',
        'SETTLEMENT_PAYOUT',
        'PURCHASE_ADVANCE_ISSUED',
        'PURCHASE_ADVANCE_SETTLED',
        'PURCHASE_ADVANCE_RETURNED',
        'PURCHASE_ADVANCE_CANCELLED',
        'PARTNER_REIMBURSEMENT',
        'MANUAL_ADJUSTMENT',
      ],
      required: true,
      index: true,
    },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    amountPaise: { type: Number, required: true },
    lines: { type: [JournalLineSchema], required: true },
    checkoutSessionId: { type: String, index: true },
    checkoutCode: { type: String, index: true },
    orderId: { type: String, index: true },
    shopOrderCode: { type: String },
    packageId: { type: String, index: true },
    shopId: { type: String, index: true },
    partnerId: { type: String, index: true },
    settlementId: { type: String, index: true },
    pricingRuleVersion: { type: Number },
    actorId: { type: String, required: true },
    actorRole: { type: String, required: true },
    reason: { type: String, required: true },
    reversesTransactionRef: { type: String, index: true },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

FinancialLedgerSchema.pre('validate', function () {
  if (!Number.isInteger(this.amountPaise) || this.amountPaise <= 0) {
    throw new Error('Ledger amountPaise must be a positive integer in paise');
  }
  if (!Array.isArray(this.lines) || this.lines.length < 2) {
    throw new Error('Balanced journal transaction requires at least two entries');
  }
  let debitTotal = 0;
  let creditTotal = 0;
  for (const line of this.lines) {
    if (!Number.isInteger(line.amountPaise) || line.amountPaise <= 0) {
      throw new Error('Every ledger line amountPaise must be a positive integer in paise');
    }
    if (line.direction === 'DEBIT') debitTotal += line.amountPaise;
    else if (line.direction === 'CREDIT') creditTotal += line.amountPaise;
  }
  if (debitTotal !== creditTotal || debitTotal !== this.amountPaise) {
    throw new Error(
      `Unbalanced financial journal entry rejected: debits=${debitTotal}, credits=${creditTotal}, header=${this.amountPaise}`
    );
  }
});

FinancialLedgerSchema.pre(
  ['updateOne', 'findOneAndUpdate', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'],
  function () {
    throw new Error('FinancialLedger is strictly append-only and immutable. Post a reversal entry instead.');
  }
);

FinancialLedgerSchema.index({ shopId: 1, timestamp: -1 });
FinancialLedgerSchema.index({ partnerId: 1, timestamp: -1 });

export const FinancialLedgerModel =
  mongoose.models.FinancialLedger ||
  mongoose.model<IFinancialLedger>('FinancialLedger', FinancialLedgerSchema);
