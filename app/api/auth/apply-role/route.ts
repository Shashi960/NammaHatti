import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { ShopModel } from '@/models/Shop';
import { ConsentRecordModel, CURRENT_LEGAL_CONSENT_VERSION } from '@/models/ConsentRecord';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { requireAuthenticatedRequest, resolveAuthoritativeRoles } from '@/lib/auth';
import { createSessionToken, getSessionCookieName } from '@/lib/session';
import { getSessionCookieOptions } from '@/lib/config';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import { shopRegisterSchema, localityChangeRequestSchema } from '@/schemas/index';
import { createLocation } from '@/types/location';
import { kycService } from '@/services/KYCService';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    if (session.activeRole === 'ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden: Administrative accounts cannot submit marketplace role applications.' },
        { status: 403 }
      );
    }

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`auth:apply-role:${session.userId}:${ip}`, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many role application requests. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    // Explicitly block any attempt to grant ADMIN via application payload
    if (
      body.applicationType === 'ADMIN' ||
      body.role === 'ADMIN' ||
      body.grantRole === 'ADMIN' ||
      body.activeRole === 'ADMIN' ||
      (Array.isArray(body.roles) && body.roles.includes('ADMIN'))
    ) {
      return NextResponse.json(
        { error: 'Forbidden: ADMIN role cannot be obtained via applications.' },
        { status: 403 }
      );
    }

    const applicationType = body.applicationType;
    if (applicationType !== 'SHOP_OWNER' && applicationType !== 'DELIVERY_PARTNER') {
      return NextResponse.json(
        { error: 'applicationType must be SHOP_OWNER or DELIVERY_PARTNER' },
        { status: 400 }
      );
    }

    await connectDB();

    const { BusinessRulesModel } = await import('@/models/BusinessRules');
    const rulesDoc: any = await BusinessRulesModel.findOne().lean();
    if (applicationType === 'SHOP_OWNER' && rulesDoc?.shopOnboardingEnabled === false) {
      return NextResponse.json(
        { error: 'Shop onboarding applications are temporarily paused by administrator.' },
        { status: 403 }
      );
    }
    if (applicationType === 'DELIVERY_PARTNER' && rulesDoc?.partnerOnboardingEnabled === false) {
      return NextResponse.json(
        { error: 'Delivery partner onboarding applications are temporarily paused by administrator.' },
        { status: 403 }
      );
    }

    if (applicationType === 'SHOP_OWNER') {
      const parsed = shopRegisterSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid store application details' },
          { status: 400 }
        );
      }

      const locationObj = createLocation({
        formattedAddress: parsed.data.location.formattedAddress,
        latitude: parsed.data.location.latitude,
        longitude: parsed.data.location.longitude,
        city: parsed.data.location.city,
        district: parsed.data.location.district,
        state: parsed.data.location.state,
        country: parsed.data.location.country,
        postalCode: parsed.data.location.postalCode,
        landmark: parsed.data.location.landmark,
      });

      const shop = await ShopModel.create({
        ownerId: session.userId,
        businessName: parsed.data.businessName.trim(),
        contactName: parsed.data.contactName.trim(),
        phone: parsed.data.phone.trim(),
        email: parsed.data.email.trim(),
        category: parsed.data.category.trim(),
        description: parsed.data.description,
        address: parsed.data.address.trim(),
        landmark: parsed.data.landmark,
        openingTime: parsed.data.openingTime,
        closingTime: parsed.data.closingTime,
        minOrderAmount: parsed.data.minOrderAmount,
        businessRegistrationNumber: parsed.data.businessRegistrationNumber || '',
        images: parsed.data.images || [],
        location: locationObj,
        verificationStatus: 'DRAFT', // New stores always start in DRAFT
        reviewVersion: 0,
        contactVerified: false,
        pendingChanges: null,
        verificationHistory: [
          {
            status: 'DRAFT',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: session.activeRole,
            reason: 'Initial store draft created via role application',
            createdAt: new Date(),
          },
        ],
        rating: null,
        reviewCount: 0,
      });

      if (body.consentAccepted === true) {
        await ConsentRecordModel.create({
          userId: session.userId,
          consentType: 'SHOP_SUBMISSION',
          consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
          targetId: shop._id.toString(),
          ipAddress: ip,
          acceptedAt: new Date(),
        });
      }

      const updatedUser: any = await UserModel.findOneAndUpdate(
        { _id: session.userId, status: 'ACTIVE' },
        {
          $addToSet: { roles: 'SHOP' },
          $set: { activeRole: 'SHOP', role: 'SHOP' },
          $inc: { tokenVersion: 1 },
        },
        { returnDocument: 'after' }
      ).lean();

      if (!updatedUser) {
        return NextResponse.json({ error: 'Account unavailable' }, { status: 401 });
      }

      const { roles } = resolveAuthoritativeRoles(updatedUser);
      const kyc: any = roles.includes('TRAVELLER')
        ? await KYCVerificationModel.findOne({ partnerId: session.userId }).select('status').lean()
        : null;

      const sessionPayload = {
        userId: updatedUser._id.toString(),
        name: updatedUser.name,
        email: updatedUser.email,
        phone: updatedUser.phone,
        role: 'SHOP' as const,
        activeRole: 'SHOP' as const,
        roles,
        status: updatedUser.status,
        isKycVerified: kyc?.status === 'VERIFIED',
        tokenVersion: updatedUser.tokenVersion ?? 0,
      };

      const token = await createSessionToken(sessionPayload);
      const res = NextResponse.json({
        success: true,
        applicationType: 'SHOP_OWNER',
        verificationStatus: 'PENDING',
        user: sessionPayload,
        shop: toOwnerOrAdminShopDTO(shop.toObject()),
        redirectTo: '/business/dashboard',
      });
      res.cookies.set(
        getSessionCookieName(),
        token,
        getSessionCookieOptions(7 * 24 * 60 * 60)
      );
      return res;
    }

    // applicationType === 'DELIVERY_PARTNER'
    const locParsed = localityChangeRequestSchema.safeParse(body);
    if (!locParsed.success) {
      return NextResponse.json(
        { error: locParsed.error.issues[0]?.message || 'Valid residential locality required' },
        { status: 400 }
      );
    }

    const applicantUser: any = await UserModel.findById(session.userId)
      .select('name email phone status')
      .lean();
    if (!applicantUser || applicantUser.status === 'SUSPENDED') {
      return NextResponse.json({ error: 'Account unavailable' }, { status: 401 });
    }

    // Initialize PartnerProfile strictly in DRAFT status (never grants VERIFIED or operational permissions)
    const existingProfile: any = await PartnerProfileModel.findOne({ partnerId: session.userId }).lean();
    if (!existingProfile) {
      await PartnerProfileModel.create({
        partnerId: session.userId,
        verificationStatus: 'DRAFT',
        fullName: applicantUser.name || session.name,
        email: (applicantUser.email || session.email || '').toLowerCase(),
        phone: applicantUser.phone || session.phone || '',
        vehicleType: 'BICYCLE',
        requiresLicence: false,
        maxPackageCapacity: 5,
        maxWeightKg: 15,
        preferredTravelAreas: locParsed.data.city ? [locParsed.data.city] : [],
        age18PlusDeclared: body.age18PlusDeclared === true,
        consentVersion: body.consentAccepted === true ? CURRENT_LEGAL_CONSENT_VERSION : '',
        consentAcceptedAt: body.consentAccepted === true ? new Date() : undefined,
        verificationHistory: [
          {
            status: 'DRAFT',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: session.activeRole,
            reason: 'Initial delivery partner application started via role application',
            createdAt: new Date(),
          },
        ],
      });
    }

    const existingLoc: any = await PartnerLocalityModel.findOne({ partnerId: session.userId }).lean();
    if (!existingLoc) {
      await kycService.requestLocalityChange({
        partnerId: session.userId,
        localityName: locParsed.data.localityName,
        city: locParsed.data.city,
        district: locParsed.data.district,
        state: locParsed.data.state,
        postalCode: locParsed.data.postalCode,
        latitude: locParsed.data.latitude,
        longitude: locParsed.data.longitude,
        radiusKm: locParsed.data.radiusKm,
        reason: locParsed.data.reason,
      });
    }

    const existingKyc: any = await KYCVerificationModel.findOne({ partnerId: session.userId }).lean();
    if (!existingKyc) {
      await KYCVerificationModel.create({
        partnerId: session.userId,
        status: 'PENDING_VERIFICATION',
        providerName: 'ManualPilotReview',
        providerReferenceId: `PILOT-APP-${Date.now()}`,
        documentType: 'MANUAL_IN_PERSON_OR_VIDEO',
      });
    }

    if (body.consentAccepted === true) {
      await ConsentRecordModel.create({
        userId: session.userId,
        consentType: 'PARTNER_APPLICATION',
        consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
        targetId: session.userId,
        ipAddress: ip,
        acceptedAt: new Date(),
      });
    }

    const updatedUser: any = await UserModel.findOneAndUpdate(
      { _id: session.userId, status: 'ACTIVE' },
      {
        $addToSet: { roles: 'TRAVELLER' },
        $set: { activeRole: 'TRAVELLER', role: 'TRAVELLER' },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    ).lean();

    if (!updatedUser) {
      return NextResponse.json({ error: 'Account unavailable' }, { status: 401 });
    }

    const { roles } = resolveAuthoritativeRoles(updatedUser);
    const currentProfile: any = await PartnerProfileModel.findOne({ partnerId: session.userId })
      .select('verificationStatus identityChecked contactVerified age18PlusConfirmed')
      .lean();
    const isKycVerified = Boolean(
      currentProfile?.verificationStatus === 'VERIFIED' &&
        currentProfile?.identityChecked &&
        currentProfile?.contactVerified &&
        currentProfile?.age18PlusConfirmed
    );

    const sessionPayload = {
      userId: updatedUser._id.toString(),
      name: updatedUser.name,
      email: updatedUser.email,
      phone: updatedUser.phone,
      role: 'TRAVELLER' as const,
      activeRole: 'TRAVELLER' as const,
      roles,
      status: updatedUser.status,
      isKycVerified,
      tokenVersion: updatedUser.tokenVersion ?? 0,
    };

    const token = await createSessionToken(sessionPayload);
    const res = NextResponse.json({
      success: true,
      applicationType: 'DELIVERY_PARTNER',
      verificationStatus: currentProfile?.verificationStatus || 'DRAFT',
      user: sessionPayload,
      redirectTo: '/partner/verification',
    });
    res.cookies.set(
      getSessionCookieName(),
      token,
      getSessionCookieOptions(7 * 24 * 60 * 60)
    );
    return res;
  } catch (err: any) {
    console.error('Apply role API error:', err);
    return NextResponse.json({ error: 'Failed to submit role application' }, { status: 500 });
  }
}
