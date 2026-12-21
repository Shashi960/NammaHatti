import mongoose, { Schema, Document } from 'mongoose';

export type ConsentType = 'USER_REGISTER' | 'SHOP_SUBMISSION' | 'PARTNER_APPLICATION';

export interface IConsentRecord extends Document {
  userId: string;
  consentType: ConsentType;
  consentVersion: string;
  targetId?: string;
  ipAddress?: string;
  acceptedAt: Date;
}

export const CURRENT_LEGAL_CONSENT_VERSION = 'DRAFT-2026-12';

const ConsentRecordSchema = new Schema<IConsentRecord>(
  {
    userId: { type: String, required: true, index: true },
    consentType: {
      type: String,
      enum: ['USER_REGISTER', 'SHOP_SUBMISSION', 'PARTNER_APPLICATION'],
      required: true,
      index: true,
    },
    consentVersion: { type: String, required: true, default: CURRENT_LEGAL_CONSENT_VERSION },
    targetId: { type: String, index: true },
    ipAddress: { type: String, default: '' },
    acceptedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false }
);

ConsentRecordSchema.pre(['updateOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany'], function () {
  throw new Error('Consent records are append-only and cannot be modified or deleted.');
});

export const ConsentRecordModel =
  mongoose.models.ConsentRecord ||
  mongoose.model<IConsentRecord>('ConsentRecord', ConsentRecordSchema);
