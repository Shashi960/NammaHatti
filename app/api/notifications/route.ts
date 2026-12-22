import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { notificationService } from '@/services/NotificationService';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toNotificationDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const [notifications, unreadCount] = await Promise.all([
      notificationService.getUserNotifications(auth.session.userId, 50),
      notificationService.getUnreadCount(auth.session.userId),
    ]);
    return NextResponse.json({
      success: true,
      unreadCount,
      notifications: notifications.map((n: any) => toNotificationDTO(n)),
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
    return NextResponse.json({ success: true, message: 'All notifications marked as read' });
  } catch (err: any) {
    console.error('Mark all read error:', err);
    return NextResponse.json({ error: 'Failed to mark read' }, { status: 500 });
  }
}
