import { NotificationModel } from '@/models/Notification';
import { NotificationAnnouncementModel } from '@/models/NotificationAnnouncement';
import { Notification, NotificationType } from '@/types/notification';

export interface CreateNotificationInput {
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
  expiresAt?: Date;
}

const PIN_PATTERN = /\b(?:pickup\s*pin|delivery\s*pin|otp)\s*[:=#-]?\s*\d{4,6}\b/gi;
const STREET_PATTERN = /\b(?:flat|apt|apartment|door\s*no|house\s*no)\s*[#:.-]?\s*[a-z0-9/-]+/gi;

/**
 * Strips raw PINs, OTPs, secrets, and obvious exact apartment/door numbers from notification previews.
 */
export function sanitizeNotificationPreview(text: string): string {
  if (!text) return '';
  return text
    .replace(PIN_PATTERN, '[PIN REDACTED]')
    .replace(STREET_PATTERN, '[ADDRESS REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[TOKEN REDACTED]')
    .trim();
}

export interface INotificationService {
  notify(input: CreateNotificationInput): Promise<Notification>;
  getUserNotifications(userId: string, limit?: number): Promise<Notification[]>;
  getUnreadCount(userId: string): Promise<number>;
  markAsRead(notificationId: string, userId: string): Promise<boolean>;
  markAllAsRead(userId: string): Promise<boolean>;
}

export class InAppNotificationService implements INotificationService {
  async notify(input: CreateNotificationInput): Promise<Notification> {
    const safeTitle = sanitizeNotificationPreview(input.title).slice(0, 140);
    const safeMessage = sanitizeNotificationPreview(input.message).slice(0, 500);

    if (input.dedupeKey) {
      const existing: any = await NotificationModel.findOne({
        userId: input.userId,
        dedupeKey: input.dedupeKey,
      }).lean();
      if (existing) {
        return existing as unknown as Notification;
      }
    }

    try {
      const safeActionUrl =
        input.actionUrl && input.actionUrl.startsWith('/') && !input.actionUrl.startsWith('//')
          ? input.actionUrl.slice(0, 200)
          : '';
      const doc = await NotificationModel.create({
        userId: input.userId,
        roleScope: input.roleScope || 'ALL',
        title: safeTitle,
        message: safeMessage,
        type: input.type,
        entityType: input.entityType,
        entityId: input.entityId,
        category: input.category || 'TRANSACTIONAL',
        priority: input.priority || 'NORMAL',
        actionUrl: safeActionUrl,
        status: 'ACTIVE',
        ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
        ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
        isRead: false,
      });
      return doc.toObject() as Notification;
    } catch (err: any) {
      if (err?.code === 11000 && input.dedupeKey) {
        const dup: any = await NotificationModel.findOne({
          userId: input.userId,
          dedupeKey: input.dedupeKey,
        }).lean();
        if (dup) return dup as unknown as Notification;
      }
      throw err;
    }
  }

  async getUserNotifications(userId: string, limit: number = 30, now: Date = new Date()): Promise<Notification[]> {
    const docs: any[] = await NotificationModel.find({
      userId,
      status: { $ne: 'SUPPRESSED' },
      $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
    })
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(1, limit), 100))
      .lean();
    return docs as unknown as Notification[];
  }

  async getUnreadCount(userId: string, now: Date = new Date()): Promise<number> {
    return NotificationModel.countDocuments({
      userId,
      isRead: false,
      status: { $ne: 'SUPPRESSED' },
      $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
    });
  }

  async markAsRead(notificationId: string, userId: string): Promise<boolean> {
    const res = await NotificationModel.updateOne(
      { _id: notificationId, userId },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return res.modifiedCount > 0;
  }

  async markAllAsRead(userId: string): Promise<boolean> {
    const res = await NotificationModel.updateMany({ userId, isRead: false }, { isRead: true, readAt: new Date() });
    return res.modifiedCount > 0;
  }

  async invalidateOfferNotifications(offerId: string): Promise<void> {
    await Promise.all([
      NotificationModel.updateMany(
        { entityId: offerId, category: 'PROMOTIONAL' },
        { $set: { status: 'SUPPRESSED' } }
      ),
      NotificationAnnouncementModel.updateMany(
        { sourceOfferId: offerId },
        { $set: { status: 'SUPPRESSED' } }
      ),
    ]);
  }

  /**
   * Bounded idempotent cleanup of ONLY expired/suppressed PROMOTIONAL notifications.
   * Never deletes transactional order records, financial ledger entries, or offer redemption history.
   */
  async cleanupExpiredNotifications(opts?: { limit?: number; now?: Date }): Promise<{ deletedCount: number }> {
    const now = opts?.now || new Date();
    const limit = Math.min(500, Math.max(1, opts?.limit || 200));

    const expiredIds: any[] = await NotificationModel.find({
      category: 'PROMOTIONAL',
      $or: [{ expiresAt: { $lte: now } }, { status: 'SUPPRESSED' }],
    })
      .select('_id')
      .limit(limit)
      .lean();

    let deletedCount = 0;
    if (expiredIds.length > 0) {
      const res = await NotificationModel.deleteMany({
        _id: { $in: expiredIds.map((d) => d._id) },
      });
      deletedCount += res.deletedCount || 0;
    }

    await NotificationAnnouncementModel.updateMany(
      { status: 'ACTIVE', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } }
    );

    return { deletedCount };
  }
}

export const notificationService = new InAppNotificationService();
