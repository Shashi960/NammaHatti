import mongoose, { Schema, Document } from 'mongoose';
import { RiskAlertSeverity, RiskAlertStatus } from '@/types/finance';

export interface IRiskAlert extends Document {
  alertCode: string;
  dedupeKey: string;
  category:
    | 'UNRECONCILED_COD'
    | 'COD_DISCREPANCY'
    | 'REPEATED_DELIVERY_FAILURE'
    | 'UNUSUAL_CANCELLATIONS'
    | 'DUPLICATE_FINANCIAL_EVENT'
    | 'SETTLEMENT_DISCREPANCY'
    | 'REPEATED_CUSTODY_DISPUTES'
    | 'EXCESSIVE_PIN_FAILURES'
    | 'STUCK_ACTIVE_ORDER';
  severity: RiskAlertSeverity;
  entityType: 'ORDER' | 'PACKAGE' | 'PARTNER' | 'SHOP' | 'CUSTOMER' | 'SETTLEMENT';
  entityId: string;
  title: string;
  description: string;
  metricValue?: number;
  status: RiskAlertStatus;
  reviewedBy?: string;
  reviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RiskAlertSchema = new Schema<IRiskAlert>(
  {
    alertCode: { type: String, required: true, unique: true, index: true },
    dedupeKey: { type: String, required: true, index: true },
    category: {
      type: String,
      enum: [
        'UNRECONCILED_COD',
        'COD_DISCREPANCY',
        'REPEATED_DELIVERY_FAILURE',
        'UNUSUAL_CANCELLATIONS',
        'DUPLICATE_FINANCIAL_EVENT',
        'SETTLEMENT_DISCREPANCY',
        'REPEATED_CUSTODY_DISPUTES',
        'EXCESSIVE_PIN_FAILURES',
        'STUCK_ACTIVE_ORDER',
      ],
      required: true,
      index: true,
    },
    severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM', index: true },
    entityType: {
      type: String,
      enum: ['ORDER', 'PACKAGE', 'PARTNER', 'SHOP', 'CUSTOMER', 'SETTLEMENT'],
      required: true,
    },
    entityId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    metricValue: { type: Number },
    status: {
      type: String,
      enum: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED'],
      default: 'OPEN',
      index: true,
    },
    reviewedBy: { type: String },
    reviewedAt: { type: Date },
    reviewNote: { type: String, default: '' },
  },
  { timestamps: true }
);

RiskAlertSchema.index(
  { dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['OPEN', 'ACKNOWLEDGED'] } },
    name: 'uniq_open_risk_alert_dedupe',
  }
);

export const RiskAlertModel =
  mongoose.models.RiskAlert || mongoose.model<IRiskAlert>('RiskAlert', RiskAlertSchema);
