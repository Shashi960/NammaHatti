import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { ShopModel } from '@/models/Shop';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { loginSchema } from '@/schemas/auth';
import { verifyPassword, resolveAuthoritativeRoles } from '@/lib/auth';
import { createSessionToken, getSessionCookieName } from '@/lib/session';
import { getSessionCookieOptions } from '@/lib/config';
import { checkRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const ip = getClientIp(req);
    const ipLimit = checkRateLimit(`auth:login:ip:${ip}`, 30, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many sign-in attempts. Please wait and try again.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid login credentials' },
        { status: 400 }
      );
    }

    const emailNormalized = parsed.data.email.toLowerCase().trim();
    const acctLimit = checkRateLimit(`auth:login:acct:${ip}:${emailNormalized}`, 10, 15 * 60 * 1000);
    if (!acctLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many failed attempts for this account. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(acctLimit.retryAfterSeconds) } }
      );
    }

    await connectDB();

    const user = await UserModel.findOne({ email: emailNormalized });
    if (!user) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    if (user.status === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'This account has been suspended by administration' },
        { status: 403 }
      );
    }

    const isValid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const { roles, activeRole } = resolveAuthoritativeRoles(user);

    let shopId = user.shopId;
    if ((activeRole === 'SHOP' || roles.includes('SHOP')) && !shopId) {
      const shop = await ShopModel.findOne({ ownerId: user._id.toString() });
      if (shop) {
        shopId = shop._id.toString();
        user.shopId = shopId;
        await user.save();
      }
    }

    let isKycVerified = false;
    if (activeRole === 'TRAVELLER' || roles.includes('TRAVELLER')) {
      const kyc = await KYCVerificationModel.findOne({ partnerId: user._id.toString() });
      isKycVerified = kyc?.status === 'VERIFIED';
    }

    const sessionPayload = {
      userId: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: activeRole,
      activeRole,
      roles,
      status: user.status,
      shopId,
      isKycVerified,
      tokenVersion: user.tokenVersion ?? 0,
    };

    const token = await createSessionToken(sessionPayload);

    const response = NextResponse.json({
      success: true,
      user: sessionPayload,
    });

    response.cookies.set(
      getSessionCookieName(),
      token,
      getSessionCookieOptions(7 * 24 * 60 * 60)
    );

    return response;
  } catch (err: any) {
    console.error('Login API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
