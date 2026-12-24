import mongoose, { Schema, Document } from 'mongoose';

export interface IAnnouncementRead extends Document {
  userId: string;
  announcementId: string;
  readAt: Date;
}

const AnnouncementReadSchema = new Schema<IAnnouncementRead>(
  {
    userId: { type: String, required: true, index: true },
    announcementId: { type: String, required: true, index: true },
    readAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

AnnouncementReadSchema.index(
  { userId: 1, announcementId: 1 },
  { unique: true, name: 'uniq_user_announcement_read' }
);

export const AnnouncementReadModel =
  mongoose.models.AnnouncementRead ||
  mongoose.model<IAnnouncementRead>('AnnouncementRead', AnnouncementReadSchema);
