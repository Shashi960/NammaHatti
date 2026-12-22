import mongoose, { Schema, Document } from 'mongoose';
import { CustodyVerificationMethod, PackageCustodyState } from '@/types/package';

export interface ICustodyEvent extends Document {
  eventId: string;
  packageId: string;
  orderId: string;
  orderReference: string;
  checkoutCode?: string;
  previousState: PackageCustodyState | 'NONE';
  newState: PackageCustodyState;
  actorId: string;
  actorRole: string;
  assignmentId?: string;
  verificationMethod: CustodyVerificationMethod;
  reason?: string;
  metadata?: Record<string, any>;
  timestamp: Date;
}

const CustodyEventSchema = new Schema<ICustodyEvent>(
  {
    eventId: { type: String, required: true, unique: true, index: true },
    packageId: { type: String, required: true, index: true },
    orderId: { type: String, required: true, index: true },
    orderReference: { type: String, required: true, index: true },
    checkoutCode: { type: String, index: true },
    previousState: { type: String, required: true },
    newState: { type: String, required: true },
    actorId: { type: String, required: true, index: true },
    actorRole: { type: String, required: true },
    assignmentId: { type: String, default: '' },
    verificationMethod: {
      type: String,
      enum: [
        'SYSTEM_CHECKOUT',
        'SHOP_PREP',
        'ROUTE_ASSIGNMENT',
        'PICKUP_PIN',
        'DELIVERY_PIN',
        'PARTNER_TRANSIT',
        'PARTNER_RELEASE',
        'ADMIN_OVERRIDE',
        'PIN_REISSUE',
        'MIGRATION_007',
      ],
      required: true,
    },
    reason: { type: String, default: '' },
    metadata: { type: Schema.Types.Mixed, default: {} },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

CustodyEventSchema.index({ packageId: 1, timestamp: 1 });
CustodyEventSchema.index({ orderId: 1, timestamp: 1 });

CustodyEventSchema.pre(
  ['updateOne', 'findOneAndUpdate', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'],
  function () {
    throw new Error('CustodyEvent ledger is strictly append-only and immutable.');
  }
);

export const CustodyEventModel =
  mongoose.models.CustodyEvent || mongoose.model<ICustodyEvent>('CustodyEvent', CustodyEventSchema);
