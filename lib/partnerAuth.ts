import { NextResponse } from 'next/server';
import { UserSession } from '@/types/auth';
import { connectDB } from './mongodb';
import { UserModel } from '@/models/User';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCVerificationModel } from '@/models/KYCVerification';
import {
  getAdminPartnerApprovalReadiness,
  isMotorizedVehicleType,
} from './partnerVerification';

export interface PartnerAuthorizationResult {
  authorized: boolean;
  profile?: any;
  locality?: any;
  missingChecks?: string[];
  error?: string;
  errorResponse?: NextResponse;
}

/**
 * Centralized server-side operational delivery partner gate.
 * Enforces every Stage B + Section 19 approval criterion against live DB state:
 * - Active user account & TRAVELLER role
 * - Submitted VERIFIED PartnerProfile (not DRAFT/PENDING_VERIFICATION/UNDER_REVIEW/INFO_REQ/REJECTED/SUSPENDED)
 * - Manual identity check (IN_PERSON / VIDEO_CHECK)
 * - Manual contact verification (PHONE_CALL / IN_PERSON_VISIT)
 * - Age 18+ declared & confirmed by admin
 * - Approved residential locality (ADMIN_APPROVED, radius <= 7km)
 * - Vehicle/driving licence manual checks if motorized
 * - Agreement consent accepted
 * - Blocks mock KYC in production when ALLOW_MOCK_INTEGRATIONS !== 'true'
 */
export async function authorizeOperationalDeliveryPartner(
  session: UserSession,
  opts?: { allowAdminBypass?: boolean }
): Promise<PartnerAuthorizationResult> {
  if (opts?.allowAdminBypass && session.activeRole === 'ADMIN') {
    return { authorized: true };
  }

  if (session.activeRole !== 'TRAVELLER' || !session.roles.includes('TRAVELLER')) {
    return {
      authorized: false,
      error: 'Forbidden: Active TRAVELLER role required for delivery operations',
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Active TRAVELLER role required for delivery operations' },
        { status: 403 }
      ),
    };
  }

  await connectDB();

  const [dbUser, profile, locality, legacyKyc]: [any, any, any, any] = await Promise.all([
    UserModel.findById(session.userId).select('status roles').lean(),
    PartnerProfileModel.findOne({ partnerId: session.userId }).lean(),
    PartnerLocalityModel.findOne({ partnerId: session.userId }).lean(),
    KYCVerificationModel.findOne({ partnerId: session.userId }).lean(),
  ]);

  if (!dbUser || dbUser.status === 'SUSPENDED') {
    return {
      authorized: false,
      error: 'Account suspended. Contact support.',
      errorResponse: NextResponse.json(
        { error: 'Account suspended. Delivery operations are disabled.' },
        { status: 403 }
      ),
    };
  }

  if (legacyKyc?.status === 'SUSPENDED' || profile?.verificationStatus === 'SUSPENDED') {
    return {
      authorized: false,
      profile,
      locality,
      error: 'Delivery partner account is suspended. Operational access is revoked.',
      errorResponse: NextResponse.json(
        {
          error:
            'Your delivery partner privileges are suspended pending administrative review.',
        },
        { status: 403 }
      ),
    };
  }

  if (
    !profile ||
    profile.verificationStatus !== 'VERIFIED' ||
    (legacyKyc && ['REJECTED', 'SUSPENDED'].includes(legacyKyc.status))
  ) {
    return {
      authorized: false,
      profile,
      locality,
      error:
        'Delivery partner verification approval is required before accessing customer orders, trips, or route pools.',
      errorResponse: NextResponse.json(
        {
          error:
            'Delivery partner verification approval is required before accessing customer orders, trips, or route pools.',
          verificationStatus: profile?.verificationStatus || legacyKyc?.status || 'NOT_SUBMITTED',
        },
        { status: 403 }
      ),
    };
  }

  const readiness = getAdminPartnerApprovalReadiness(profile, locality);
  if (!readiness.ready) {
    return {
      authorized: false,
      profile,
      locality,
      missingChecks: readiness.missingChecks,
      error: `Delivery partner verification incomplete: ${readiness.missingChecks[0]}`,
      errorResponse: NextResponse.json(
        {
          error: `Delivery partner verification incomplete: ${readiness.missingChecks.join('; ')}`,
          missingChecks: readiness.missingChecks,
        },
        { status: 403 }
      ),
    };
  }

  if (
    legacyKyc?.providerName === 'MockKYCProvider' &&
    profile.isDevelopmentMockVerification === true &&
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_MOCK_INTEGRATIONS !== 'true'
  ) {
    return {
      authorized: false,
      profile,
      locality,
      error: 'Mock KYC verification cannot authorize production delivery operations.',
      errorResponse: NextResponse.json(
        { error: 'Mock KYC verification cannot authorize production delivery operations.' },
        { status: 403 }
      ),
    };
  }

  if (
    isMotorizedVehicleType(profile.vehicleType) &&
    (!profile.drivingLicenceChecked || !profile.vehicleDocsChecked)
  ) {
    return {
      authorized: false,
      profile,
      locality,
      error: 'Manual vehicle and driving licence checks are required for this vehicle type.',
      errorResponse: NextResponse.json(
        { error: 'Manual vehicle and driving licence checks are required for this vehicle type.' },
        { status: 403 }
      ),
    };
  }

  return { authorized: true, profile, locality };
}
