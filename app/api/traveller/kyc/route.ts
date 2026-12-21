import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { localityChangeRequestSchema } from '@/schemas/index';
import { kycService } from '@/services/KYCService';
import { toPartnerLocalityDTO, toPartnerProfileDTO } from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerId = session.userId;
    const [profile, kyc, locality]: [any, any, any] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId }).lean(),
      KYCVerificationModel.findOne({ partnerId }).lean(),
      PartnerLocalityModel.findOne({ partnerId }).lean(),
    ]);

    return NextResponse.json({
      success: true,
      profile: profile ? toPartnerProfileDTO(profile) : null,
      kyc: {
        status: profile?.verificationStatus || kyc?.status || 'DRAFT',
        providerName: kyc?.providerName || 'ManualPilotReview',
        verifiedAt: profile?.lastReviewedAt || kyc?.verifiedAt || null,
        rejectionReason: profile?.decisionReason || kyc?.rejectionReason || '',
        identityChecked: Boolean(profile?.identityChecked),
        contactVerified: Boolean(profile?.contactVerified),
        age18PlusConfirmed: Boolean(profile?.age18PlusConfirmed),
      },
      locality: locality ? toPartnerLocalityDTO(locality) : null,
    });
  } catch (err: any) {
    console.error('Get partner verification error:', err);
    return NextResponse.json({ error: 'Failed to retrieve partner status' }, { status: 500 });
  }
}

/**
 * Legacy /api/traveller/kyc compatibility route:
 * Never simulates verified identity in production and never approves an applicant directly.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_MOCK_INTEGRATIONS !== 'true' &&
      !process.env.KYC_PROVIDER_API_KEY
    ) {
      return NextResponse.json(
        {
          error:
            'Legacy mock KYC is disabled in production. Use /api/partner/application with pilot manual verification.',
        },
        { status: 503 }
      );
    }

    await connectDB();
    const body = await req.json().catch(() => ({}));

    const existingProfile: any = await PartnerProfileModel.findOne({ partnerId: session.userId }).lean();
    if (!existingProfile) {
      await PartnerProfileModel.create({
        partnerId: session.userId,
        verificationStatus: 'PENDING_VERIFICATION',
        fullName: session.name,
        email: session.email,
        phone: session.phone || '',
        isDevelopmentMockVerification: true,
        requiresManualLegacyReview: true,
        submissionAttempts: 1,
        submittedAt: new Date(),
      });
    }

    await KYCVerificationModel.findOneAndUpdate(
      { partnerId: session.userId },
      {
        $set: {
          status: 'PENDING_VERIFICATION',
          providerName: 'MockKYCProvider',
          documentType: 'MANUAL_PILOT_REVIEW',
          verifiedAt: null,
        },
      },
      { upsert: true }
    );

    if (body?.locality) {
      const parsedLoc = localityChangeRequestSchema.safeParse({
        localityName: body.locality.localityName,
        city: body.locality.city || 'Local Area',
        district: body.locality.district || '',
        state: body.locality.state || '',
        postalCode: body.locality.postalCode || '000000',
        latitude: body.locality.latitude,
        longitude: body.locality.longitude,
        radiusKm: body.locality.radiusKm || 5,
        reason: 'Initial partner locality submission',
      });
      if (!parsedLoc.success) {
        return NextResponse.json(
          { error: parsedLoc.error.issues[0]?.message || 'Invalid locality fields' },
          { status: 400 }
        );
      }
      await kycService.requestLocalityChange({
        partnerId: session.userId,
        ...parsedLoc.data,
      });
    }

    const updatedLoc: any = await PartnerLocalityModel.findOne({ partnerId: session.userId }).lean();
    return NextResponse.json({
      success: true,
      verificationStatus: existingProfile?.verificationStatus || 'PENDING_VERIFICATION',
      locality: updatedLoc ? toPartnerLocalityDTO(updatedLoc) : null,
      message:
        'Application recorded in PENDING_VERIFICATION. Manual admin identity, contact, age, and locality checks are required before approval.',
    });
  } catch (err: any) {
    console.error('Submit legacy KYC route error:', err);
    return NextResponse.json({ error: 'Failed to record partner submission' }, { status: 500 });
  }
}
