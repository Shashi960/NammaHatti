import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { kycService } from '@/services/KYCService';
import { localityChangeRequestSchema } from '@/schemas/index';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const locality: any = await PartnerLocalityModel.findOne({ partnerId: session.userId }).lean();
    return NextResponse.json({ success: true, locality });
  } catch (err: any) {
    console.error('Get locality error:', err);
    return NextResponse.json({ error: 'Failed to retrieve locality' }, { status: 500 });
  }
}

/**
 * Travellers cannot directly overwrite an approved residential locality.
 * Submitting a locality change enters PENDING_VERIFICATION while preserving any existing ADMIN_APPROVED locality.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = localityChangeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid locality change request' },
        { status: 400 }
      );
    }

    await connectDB();

    const locality = await kycService.requestLocalityChange({
      partnerId: session.userId,
      localityName: parsed.data.localityName,
      city: parsed.data.city,
      district: parsed.data.district,
      state: parsed.data.state,
      postalCode: parsed.data.postalCode,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      radiusKm: parsed.data.radiusKm,
      reason: parsed.data.reason,
    });

    return NextResponse.json({
      success: true,
      message:
        'Locality change request submitted for admin verification. Existing verified locality remains active until approved.',
      locality,
    });
  } catch (err: any) {
    console.error('Update locality request error:', err);
    return NextResponse.json({ error: 'Failed to submit locality change request' }, { status: 500 });
  }
}
