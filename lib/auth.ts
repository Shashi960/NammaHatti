import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { UserRole, UserSession } from '@/types/auth';
import { verifySessionToken, getSessionCookieName, getCurrentSession } from './session';
import { connectDB } from './mongodb';
import { UserModel } from '@/models/User';
import { ShopModel } from '@/models/Shop';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { verifyCsrfOrigin } from './security';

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
  if (!allowedRoles.includes(session.role)) {
    return { allowed: false, error: `Forbidden: Requires role ${allowedRoles.join(' or ')}` };
  }
  return { allowed: true };
}

/**
 * Loads the authoritative session validated directly against MongoDB:
 * - Rejects revoked tokens (tokenVersion mismatch)
 * - Immediately blocks SUSPENDED users
 * - Resolves fresh shopId for SHOP owners and fresh isKycVerified for TRAVELLERs
 */
export async function getAuthenticatedSession(req?: NextRequest): Promise<UserSession | null> {
  const tokenSession = req ? await getSessionFromRequest(req) : await getCurrentSession();
  if (!tokenSession?.userId) {
    return null;
  }

  await connectDB();
  const dbUser: any = await UserModel.findById(tokenSession.userId)
    .select('name email phone role status shopId tokenVersion')
    .lean();

  if (!dbUser || dbUser.status === 'SUSPENDED') {
    return null;
  }

  const dbTokenVersion = dbUser.tokenVersion ?? 0;
  const jwtTokenVersion = tokenSession.tokenVersion ?? 0;
  if (dbTokenVersion !== jwtTokenVersion) {
    return null;
  }

  let shopId = dbUser.shopId;
  if (dbUser.role === 'SHOP' && !shopId) {
    const shop: any = await ShopModel.findOne({ ownerId: dbUser._id.toString() })
      .select('_id')
      .lean();
    if (shop) {
      shopId = shop._id.toString();
      await UserModel.updateOne({ _id: dbUser._id }, { $set: { shopId } });
    }
  }

  let isKycVerified = false;
  if (dbUser.role === 'TRAVELLER') {
    const kyc: any = await KYCVerificationModel.findOne({ partnerId: dbUser._id.toString() })
      .select('status')
      .lean();
    isKycVerified = kyc?.status === 'VERIFIED';
  }

  return {
    userId: dbUser._id.toString(),
    name: dbUser.name,
    email: dbUser.email,
    phone: dbUser.phone,
    role: dbUser.role,
    status: dbUser.status,
    shopId,
    isKycVerified,
    tokenVersion: dbTokenVersion,
  };
}

/**
 * Unified API route guard combining CSRF origin validation, DB-backed auth,
 * suspension rejection, and optional role checks.
 */
export async function requireAuthenticatedRequest(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<{ session: UserSession; errorResponse?: undefined } | { session?: undefined; errorResponse: NextResponse }> {
  const csrf = verifyCsrfOrigin(req);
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

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: `Forbidden: Requires role ${allowedRoles.join(' or ')}` },
        { status: 403 }
      ),
    };
  }

  return { session };
}
