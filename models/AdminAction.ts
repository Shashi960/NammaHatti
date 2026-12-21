import mongoose, { Schema, Document } from 'mongoose';

export interface IAdminAction extends Document {
  adminId: string;
  adminEmail: string;
  actorRole?: string;
  action: string;
  targetType: string;
  targetId: string;
  previousStatus?: string;
  newStatus?: string;
  reason?: string;
  changedFields?: string[];
  details?: Record<string, any>;
  ipAddress?: string;
  createdAt: Date;
}

const AdminActionSchema = new Schema<IAdminAction>(
  {
    adminId: { type: String, required: true, index: true },
    adminEmail: { type: String, required: true },
    actorRole: { type: String, default: 'ADMIN' },
    action: { type: String, required: true, index: true },
    targetType: { type: String, required: true },
    targetId: { type: String, required: true, index: true },
    previousStatus: { type: String, default: '' },
    newStatus: { type: String, default: '' },
    reason: { type: String, default: '' },
    changedFields: { type: [String], default: [] },
    details: { type: Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true }
);

AdminActionSchema.index({ createdAt: -1 });
AdminActionSchema.pre(['updateOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany'], function () {
  throw new Error('AdminAction logs are strictly append-only and immutable.');
});

export const AdminActionModel =
  mongoose.models.AdminAction || mongoose.model<IAdminAction>('AdminAction', AdminActionSchema);
