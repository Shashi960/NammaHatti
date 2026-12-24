import mongoose, { Schema, Document } from 'mongoose';

export interface INotificationAnnouncement extends Document {
  announcementId: string;
  shopId: string;
  shopName: string;
  sourceOfferId?: string;
  audience: 'ALL_AREA' | 'FOLLOWERS' | 'CATEGORY_INTEREST';
  categoryId?: string;
  title: string;
  message: string;
  actionUrl: string;
  status: 'ACTIVE' | 'EXPIRED' | 'SUPPRESSED';
  expiresAt: Date;
  createdAt: Date;
}

const NotificationAnnouncementSchema = new Schema<INotificationAnnouncement>(
  {
    announcementId: { type: String, required: true, unique: true, index: true },
    shopId: { type: String, required: true, index: true },
    shopName: { type: String, required: true },
    sourceOfferId: { type: String, index: true },
    audience: {
      type: String,
      enum: ['ALL_AREA', 'FOLLOWERS', 'CATEGORY_INTEREST'],
      default: 'ALL_AREA',
    },
    categoryId: { type: String, default: '' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    actionUrl: { type: String, default: '/customer/offers' },
    status: { type: String, enum: ['ACTIVE', 'EXPIRED', 'SUPPRESSED'], default: 'ACTIVE', index: true },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

export const NotificationAnnouncementModel =
  mongoose.models.NotificationAnnouncement ||
  mongoose.model<INotificationAnnouncement>('NotificationAnnouncement', NotificationAnnouncementSchema);
