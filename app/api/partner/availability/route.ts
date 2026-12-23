import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { isValidCoordPair } from '@/lib/navigation';
import { verifyCsrfOrigin } from '@/lib/security';

const availabilitySchema = z.object({
  isAvailableOnline: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().min(0).max(50000).optional().nullable(),
});

/**
 * POST /api/partner/availability
 * Updates online/offline availability and optional current GPS reading for nearby sorting.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const parsed = availabilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid availability payload' }, { status: 400 });
    }

    const update: Record<string, any> = {};
    if (typeof parsed.data.isAvailableOnline === 'boolean') {
      update.isAvailableOnline = parsed.data.isAvailableOnline;
    }
    if (
      typeof parsed.data.latitude === 'number' &&
      typeof parsed.data.longitude === 'number' &&
      isValidCoordPair(parsed.data.latitude, parsed.data.longitude)
    ) {
      update.currentLocation = {
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        accuracyMeters: parsed.data.accuracyMeters ?? undefined,
        updatedAt: new Date(),
      };
    }

    const profile: any = await PartnerProfileModel.findOneAndUpdate(
      { partnerId: session.userId },
      { $set: update },
      { new: true }
    ).lean();

    return NextResponse.json({
      success: true,
      isAvailableOnline: profile?.isAvailableOnline !== false,
      currentLocation: profile?.currentLocation || null,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to update availability' }, { status: 500 });
  }
}
