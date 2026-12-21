import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { notificationService } from '@/services/NotificationService';
import { requireAuthenticatedRequest } from '@/lib/auth';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    await connectDB();

    const updated = await notificationService.markAsRead(id, auth.session.userId);
    if (!updated) {
      return NextResponse.json(
        { error: 'Notification not found or not owned by current user' },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Mark read error:', err);
    return NextResponse.json({ error: 'Failed to mark notification read' }, { status: 500 });
  }
}
