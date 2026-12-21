import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { UserRole, UserSession } from '@/types/auth';
import { verifySessionToken, getSessionCookieName, getCurrentSession } from './session';
import { connectDB } from './mongodb';
import { UserModel } from '@/models/User';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { getAdminPartnerApprovalReadiness } from './partnerVerification';
import { verifyCsrfOrigin } from './security';

const VALID_ROLES: readonly UserRole[] = ['CUSTOMER', 'SHOP', 'TRAVELLER', 'ADMIN'];

export function resolveAuthoritativeRoles(dbUser: {
  role?: unknown;
  roles?: unknown;
  activeRole?: unknown;
}): { roles: UserRole[]; activeRole: UserRole } {
  const legacyRole: UserRole = VALID_ROLES.includes(dbUser.role as UserRole)
    ? (dbUser.role as UserRole)
    : 'CUSTOMER';

  const rawRoles = Array.isArray(dbUser.roles)
    ? dbUser.roles.filter((r): r is UserRole => VALID_ROLES.includes(r as UserRole))
    : [];

  const roles = Array.from(new Set(rawRoles.length > 0 ? rawRoles : [legacyRole]));
  const candidateActive = dbUser.activeRole as UserRole | undefined;
  const activeRole: UserRole =
    candidateActive && roles.includes(candidateActive)
      ? candidateActive
      : roles.includes(legacyRole)
      ? legacyRole
      : roles[0];

  return { roles, activeRole };
}

export function getSwitchableMarketplaceRoles(
  roles: UserRole[],
  activeRole: UserRole
): UserRole[] {
  if (activeRole === 'ADMIN') return [];
  return roles.filter((r) => r !== 'ADMIN');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function getSessionFromRequest(req: NextRequest): Promise<UserSession | null> {
  const token = req.cookies.get(getSessionCookieName())?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export function requireRole(
  allowedRoles: UserRole[],
  session: UserSession | null
): { allowed: boolean; error?: string } {
  if (!session) {
    return { allowed: false, error: 'Unauthorized: Please log in' };
  }
  if (session.status === 'SUSPENDED') {
    return { allowed: false, error: 'Account suspended. Contact support.' };
  }
  const activeRole = session.activeRole || session.role;
  if (!allowedRoles.includes(activeRole)) {
    return { allowed: false, error: `Forbidden: Requires role ${allowedRoles.join(' or ')}` };
  }
  return { allowed: true };
}

/**
 * Loads the authoritative session validated directly against MongoDB:
 * - Rejects revoked tokens (tokenVersion mismatch)
 * - Immediately blocks SUSPENDED users
 * - Resolves authoritative roles[] and activeRole from the database
 * - Ignores legacy JWT/User.shopId claims so store access is always checked via Shop.ownerId
 * - Resolves fresh isKycVerified for TRAVELLER accounts
 */
export async function getAuthenticatedSession(req?: NextRequest): Promise<UserSession | null> {
  const tokenSession = req ? await getSessionFromRequest(req) : await getCurrentSession();
  if (!tokenSession?.userId) {
    return null;
  }

  await connectDB();
  const dbUser: any = await UserModel.findById(tokenSession.userId)
    .select('name email phone role roles activeRole status tokenVersion')
    .lean();

  if (!dbUser || dbUser.status === 'SUSPENDED') {
    return null;
  }

  const dbTokenVersion = dbUser.tokenVersion ?? 0;
  const jwtTokenVersion = tokenSession.tokenVersion ?? 0;
  if (dbTokenVersion !== jwtTokenVersion) {
    return null;
  }

  const { roles, activeRole } = resolveAuthoritativeRoles(dbUser);

  let isKycVerified = false;
  if (activeRole === 'TRAVELLER' || roles.includes('TRAVELLER')) {
    const [profile, locality, kyc]: [any, any, any] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId: dbUser._id.toString() }).lean(),
      PartnerLocalityModel.findOne({ partnerId: dbUser._id.toString() }).lean(),
      KYCVerificationModel.findOne({ partnerId: dbUser._id.toString() }).select('status providerName').lean(),
    ]);
    if (profile) {
      const readiness = getAdminPartnerApprovalReadiness(profile, locality);
      isKycVerified =
        profile.verificationStatus === 'VERIFIED' &&
        readiness.ready &&
        !(
          kyc?.providerName === 'MockKYCProvider' &&
          profile.isDevelopmentMockVerification === true &&
          process.env.NODE_ENV === 'production' &&
          process.env.ALLOW_MOCK_INTEGRATIONS !== 'true'
        );
    }
  }

  return {
    userId: dbUser._id.toString(),
    name: dbUser.name,
    email: dbUser.email,
    phone: dbUser.phone,
    role: activeRole,
    activeRole,
    roles,
    status: dbUser.status,
    isKycVerified,
    tokenVersion: dbTokenVersion,
  };
}

/**
 * Unified API route guard combining CSRF origin validation, DB-backed auth,
 * suspension rejection, and activeRole checks.
 */
export async function requireAuthenticatedRequest(
  req: NextRequest,
  allowedRoles?: UserRole[],
  opts?: { allowMultipart?: boolean }
): Promise<{ session: UserSession; errorResponse?: undefined } | { session?: undefined; errorResponse: NextResponse }> {
  const csrf = verifyCsrfOrigin(req, opts);
  if (!csrf.ok && csrf.response) {
    return { errorResponse: csrf.response };
  }

  const session = await getAuthenticatedSession(req);
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Please sign in with an active account' },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.activeRole)) {
    return {
      errorResponse: NextResponse.json(
        { error: `Forbidden: Requires active role ${allowedRoles.join(' or ')}` },
        { status: 403 }
      ),
    };
  }

  return { session };
}
