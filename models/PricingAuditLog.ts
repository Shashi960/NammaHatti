import mongoose, { Schema, Document } from 'mongoose';

export interface IPricingAuditLog extends Document {
  ruleVersion: number;
  adminId: string;
  adminEmail: string;
  reason: string;
  effectiveDate: Date;
  previousValues: Record<string, any>;
  newValues: Record<string, any>;
  createdAt: Date;
}

const PricingAuditLogSchema = new Schema<IPricingAuditLog>(
  {
    ruleVersion: { type: Number, required: true, index: true },
    adminId: { type: String, required: true, index: true },
    adminEmail: { type: String, required: true },
    reason: { type: String, required: true },
    effectiveDate: { type: Date, default: Date.now },
    previousValues: { type: Schema.Types.Mixed, required: true },
    newValues: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

function rejectMutation(next: (err?: Error) => void) {
  next(new Error('PricingAuditLog is append-only and cannot be modified or deleted.'));
}

PricingAuditLogSchema.pre('updateOne', function (next) {
  rejectMutation(next as any);
});
PricingAuditLogSchema.pre('updateMany', function (next) {
  rejectMutation(next as any);
});
PricingAuditLogSchema.pre('findOneAndUpdate', function (next) {
  rejectMutation(next as any);
});
PricingAuditLogSchema.pre('deleteOne', function (next) {
  rejectMutation(next as any);
});
PricingAuditLogSchema.pre('deleteMany', function (next) {
  rejectMutation(next as any);
});

export const PricingAuditLogModel =
  mongoose.models.PricingAuditLog ||
  mongoose.model<IPricingAuditLog>('PricingAuditLog', PricingAuditLogSchema);
