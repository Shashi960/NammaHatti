import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { KYCVerificationModel } from '@/models/KYCVerification';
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
    const partnerId = session.userId;
    const kyc: any = await KYCVerificationModel.findOne({ partnerId }).lean();
    const locality: any = await PartnerLocalityModel.findOne({ partnerId }).lean();

    return NextResponse.json({
      success: true,
      kyc: kyc
        ? {
            status: kyc.status,
            providerName: kyc.providerName,
            providerReferenceId: kyc.providerReferenceId,
            verifiedAt: kyc.verifiedAt,
            documentType: kyc.documentType,
            rejectionReason: kyc.rejectionReason,
          }
        : { status: 'PENDING', isMissing: true },
      locality: locality
        ? {
            localityName: locality.localityName,
            city: locality.city,
            district: locality.district,
            state: locality.state,
            postalCode: locality.postalCode,
            centroid: locality.centroid,
            radiusKm: locality.radiusKm,
            verificationStatus: locality.verificationStatus,
            pendingChange: locality.pendingChange || null,
            verifiedAt: locality.verifiedAt,
          }
        : null,
    });
  } catch (err: any) {
    console.error('Get KYC error:', err);
    return NextResponse.json({ error: 'Failed to retrieve KYC status' }, { status: 500 });
  }
}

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
        { error: 'KYC provider is not configured for production use.' },
        { status: 503 }
      );
    }

    await connectDB();
    const body = await req.json();
    const documentType =
      typeof body.documentType === 'string' && body.documentType.trim()
        ? body.documentType.trim().slice(0, 60)
        : 'GOVERNMENT_ID';

    const kyc = await kycService.initiateKYC(session.userId, documentType);

    // Queue locality as PENDING_VERIFICATION (never auto-approve or overwrite an approved locality)
    if (body.locality) {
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

    return NextResponse.json({
      success: true,
      message: 'KYC verification submitted successfully. Awaiting admin verification.',
      kyc,
    });
  } catch (err: any) {
    console.error('Initiate KYC error:', err);
    return NextResponse.json({ error: 'Failed to initiate KYC' }, { status: 500 });
  }
}
