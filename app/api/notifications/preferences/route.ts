import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

const prefsSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  orderUpdates: z.boolean().optional(),
  productRequests: z.boolean().optional(),
  commuteReminders: z.boolean().optional(),
  financeUpdates: z.boolean().optional(),
  promotionalOffers: z.boolean().optional(),
  browserPushConsent: z.boolean().optional(),
});

const DEFAULT_PREFS = {
  inAppEnabled: true,
  orderUpdates: true,
  productRequests: true,
  commuteReminders: true,
  financeUpdates: true,
  promotionalOffers: true,
  browserPushConsent: false,
};

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const user: any = await UserModel.findById(auth.session.userId)
      .select('notificationPreferences')
      .lean();
    return NextResponse.json({
      success: true,
      preferences: { ...DEFAULT_PREFS, ...(user?.notificationPreferences || {}) },
    });
  } catch (err: any) {
    console.error('Get notification prefs error:', err);
    return NextResponse.json({ error: 'Failed to load preferences' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => null);
    const parsed = prefsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid preferences payload' }, { status: 400 });
    }

    await connectDB();
    const user: any = await UserModel.findById(auth.session.userId);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const merged = {
      ...DEFAULT_PREFS,
      ...(user.notificationPreferences || {}),
      ...parsed.data,
    };
    user.notificationPreferences = merged;
    await user.save();

    return NextResponse.json({ success: true, preferences: merged });
  } catch (err: any) {
    console.error('Update notification prefs error:', err);
    return NextResponse.json({ error: 'Failed to update preferences' }, { status: 500 });
  }
}
