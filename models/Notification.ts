import mongoose, { Schema, Document } from 'mongoose';
import { NotificationType } from '@/types/notification';

export interface INotification extends Document {
  userId: string;
  roleScope?: 'CUSTOMER' | 'SHOP' | 'TRAVELLER' | 'ADMIN' | 'ALL';
  title: string;
  message: string;
  type: NotificationType;
  entityType?: 'ORDER' | 'TRIP' | 'ROUTE_POOL' | 'SHOP' | 'KYC' | 'PRODUCT_REQUEST' | 'SETTLEMENT' | 'RISK';
  entityId?: string;
  dedupeKey?: string;
  category?: 'TRANSACTIONAL' | 'PROMOTIONAL' | 'SYSTEM';
  priority?: 'LOW' | 'NORMAL' | 'HIGH';
  actionUrl?: string;
  status?: 'ACTIVE' | 'EXPIRED' | 'SUPPRESSED';
  expiresAt?: Date;
  readAt?: Date;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: String, required: true, index: true },
    roleScope: {
      type: String,
      enum: ['CUSTOMER', 'SHOP', 'TRAVELLER', 'ADMIN', 'ALL'],
      default: 'ALL',
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: { type: String, required: true },
    entityType: { type: String },
    entityId: { type: String },
    dedupeKey: { type: String },
    category: {
      type: String,
      enum: ['TRANSACTIONAL', 'PROMOTIONAL', 'SYSTEM'],
      default: 'TRANSACTIONAL',
      index: true,
    },
    priority: { type: String, enum: ['LOW', 'NORMAL', 'HIGH'], default: 'NORMAL' },
    actionUrl: { type: String, default: '' },
    status: { type: String, enum: ['ACTIVE', 'EXPIRED', 'SUPPRESSED'], default: 'ACTIVE', index: true },
    expiresAt: { type: Date, index: true },
    readAt: { type: Date },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, isRead: 1 });
NotificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  {
    name: 'uniq_notification_dedupe',
    unique: true,
    partialFilterExpression: { dedupeKey: { $exists: true, $type: 'string', $gt: '' } },
  }
);

export const NotificationModel =
  mongoose.models.Notification || mongoose.model<INotification>('Notification', NotificationSchema);
