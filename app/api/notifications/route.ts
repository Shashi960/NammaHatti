import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { notificationService } from '@/services/NotificationService';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toNotificationDTO } from '@/lib/dto';
import { UserModel } from '@/models/User';
import { NotificationAnnouncementModel } from '@/models/NotificationAnnouncement';
import { AnnouncementReadModel } from '@/models/AnnouncementRead';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const now = new Date();
    const [user, rawNotifs]: [any, any[]] = await Promise.all([
      UserModel.findById(auth.session.userId).select('notificationPreferences').lean(),
      notificationService.getUserNotifications(auth.session.userId, 50, now),
    ]);

    const allowPromos = user?.notificationPreferences?.promotionalOffers !== false;
    const filteredNotifs = allowPromos
      ? rawNotifs
      : rawNotifs.filter((n: any) => n.category !== 'PROMOTIONAL');

    let mapped = filteredNotifs.map((n: any) => toNotificationDTO(n));

    if (allowPromos && auth.session.activeRole === 'CUSTOMER') {
      const [announcements, readDocs]: [any[], any[]] = await Promise.all([
        NotificationAnnouncementModel.find({
          status: 'ACTIVE',
          expiresAt: { $gt: now },
          audience: { $in: ['ALL_AREA', 'CATEGORY_INTEREST'] },
        })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        AnnouncementReadModel.find({ userId: auth.session.userId })
          .select('announcementId')
          .lean(),
      ]);
      const readSet = new Set(readDocs.map((r) => r.announcementId));
      const annItems = announcements.map((a) => ({
        _id: a.announcementId,
        userId: auth.session.userId,
        roleScope: 'CUSTOMER',
        category: 'PROMOTIONAL',
        title: a.title,
        message: a.message,
        type: 'ORDER_READY',
        entityType: 'SHOP',
        entityId: a.sourceOfferId || a.shopId,
        actionUrl: a.actionUrl || '/customer/offers',
        expiresAt: a.expiresAt,
        isRead: readSet.has(a.announcementId),
        createdAt: a.createdAt,
      }));
      mapped = [...mapped, ...annItems].sort(
        (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    const unreadCount = mapped.filter((n: any) => !n.isRead).length;

    return NextResponse.json({
      success: true,
      unreadCount,
      notifications: mapped,
    });
  } catch (err: any) {
    console.error('Get notifications error:', err);
    return NextResponse.json({ error: 'Failed to retrieve notifications' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    await notificationService.markAllAsRead(auth.session.userId);
    const activeAnns: any[] = await NotificationAnnouncementModel.find({
      status: 'ACTIVE',
      expiresAt: { $gt: new Date() },
    })
      .select('announcementId')
      .limit(50)
      .lean();
    if (activeAnns.length > 0) {
      await Promise.all(
        activeAnns.map((a) =>
          AnnouncementReadModel.updateOne(
            { userId: auth.session.userId, announcementId: a.announcementId },
            { $setOnInsert: { readAt: new Date() } },
            { upsert: true }
          ).catch(() => {})
        )
      );
    }

    return NextResponse.json({ success: true, message: 'All notifications marked as read' });
  } catch (err: any) {
    console.error('Mark all read error:', err);
    return NextResponse.json({ error: 'Failed to mark read' }, { status: 500 });
  }
}
