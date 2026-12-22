import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import { kycService } from '@/services/KYCService';
import { localityChangeRequestSchema } from '@/schemas/index';
import { toPartnerLocalityDTO } from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const locality: any = await PartnerLocalityModel.findOne({ partnerId: session.userId }).lean();
    return NextResponse.json({ success: true, locality: toPartnerLocalityDTO(locality) });
  } catch (err: any) {
    console.error('Get locality error:', err);
    return NextResponse.json({ error: 'Failed to retrieve locality' }, { status: 500 });
  }
}

/**
 * Partners cannot directly overwrite an approved residential locality.
 * Submitting a locality change enters PENDING_VERIFICATION while preserving any existing ADMIN_APPROVED locality.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(
      `partner:locality:${session.userId}:${ip}`,
      6,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many locality change requests. Please wait before trying again.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => null);
    if (Array.isArray(body?.supportingEvidenceUrls) && body.supportingEvidenceUrls.length > 0) {
      return NextResponse.json(
        {
          error:
            'Partner document and vehicle photo uploads are disabled during the pilot; only a profile photograph is permitted.',
        },
        { status: 400 }
      );
    }
    const parsed = localityChangeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid locality change request' },
        { status: 400 }
      );
    }

    await connectDB();

    const profile: any = await PartnerProfileModel.findOne({ partnerId: session.userId })
      .select('verificationStatus')
      .lean();
    if (profile?.verificationStatus === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'Suspended partner accounts cannot submit locality changes.' },
        { status: 403 }
      );
    }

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

    if (
      Array.isArray(parsed.data.supportingEvidenceUrls) &&
      parsed.data.supportingEvidenceUrls.length > 0
    ) {
      await PartnerLocalityModel.updateOne(
        { partnerId: session.userId, 'pendingChange.status': 'PENDING_VERIFICATION' },
        {
          $set: {
            'pendingChange.supportingEvidenceUrls': parsed.data.supportingEvidenceUrls.slice(0, 6),
          },
        }
      );
    }

    const fresh: any = await PartnerLocalityModel.findOne({ partnerId: session.userId }).lean();
    return NextResponse.json({
      success: true,
      message:
        'Locality change request submitted for admin verification. Existing verified locality remains active until approved.',
      locality: toPartnerLocalityDTO(fresh || locality),
    });
  } catch (err: any) {
    console.error('Update locality request error:', err);
    return NextResponse.json({ error: 'Failed to submit locality change request' }, { status: 500 });
  }
}
