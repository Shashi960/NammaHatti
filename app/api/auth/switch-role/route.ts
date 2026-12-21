import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { ShopModel } from '@/models/Shop';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { switchRoleSchema } from '@/schemas/auth';
import { requireAuthenticatedRequest, resolveAuthoritativeRoles } from '@/lib/auth';
import { createSessionToken, getSessionCookieName } from '@/lib/session';
import { getSessionCookieOptions } from '@/lib/config';
import { getDashboardPathForRole } from '@/lib/redirects';
import { checkRateLimit, getClientIp } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = checkRateLimit(`auth:switch-role:${session.userId}:${ip}`, 30, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many role switch attempts. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    // Isolate admin sessions completely from marketplace role switching
    if (session.activeRole === 'ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden: Administrative sessions are isolated from marketplace role switching.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    if (body && typeof body.role === 'string' && body.role === 'ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden: Administrative role cannot be granted via role switching.' },
        { status: 403 }
      );
    }

    const parsed = switchRoleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid role switch request' },
        { status: 400 }
      );
    }

    const targetRole = parsed.data.role;

    await connectDB();
    const dbUser: any = await UserModel.findById(session.userId).lean();
    if (!dbUser || dbUser.status === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'Unauthorized: Account is inactive or suspended' },
        { status: 401 }
      );
    }

    const { roles } = resolveAuthoritativeRoles(dbUser);
    const switchableRoles = roles.filter((r) => r !== 'ADMIN');
    if (!switchableRoles.includes(targetRole)) {
      return NextResponse.json(
        { error: `Forbidden: Account does not possess role ${targetRole}` },
        { status: 403 }
      );
    }

    const updatedUser: any = await UserModel.findOneAndUpdate(
      {
        _id: session.userId,
        status: 'ACTIVE',
      },
      {
        $set: { activeRole: targetRole, role: targetRole },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after' }
    ).lean();

    if (!updatedUser) {
      return NextResponse.json(
        { error: 'Unauthorized: Account status changed' },
        { status: 401 }
      );
    }

    let shopId = updatedUser.shopId;
    if ((targetRole === 'SHOP' || roles.includes('SHOP')) && !shopId) {
      const shop: any = await ShopModel.findOne({ ownerId: session.userId })
        .select('_id')
        .lean();
      if (shop) {
        shopId = shop._id.toString();
        await UserModel.updateOne({ _id: session.userId }, { $set: { shopId } });
      }
    }

    let isKycVerified = false;
    if (targetRole === 'TRAVELLER' || roles.includes('TRAVELLER')) {
      const kyc: any = await KYCVerificationModel.findOne({ partnerId: session.userId })
        .select('status')
        .lean();
      isKycVerified = kyc?.status === 'VERIFIED';
    }

    const sessionPayload = {
      userId: updatedUser._id.toString(),
      name: updatedUser.name,
      email: updatedUser.email,
      phone: updatedUser.phone,
      role: targetRole,
      activeRole: targetRole,
      roles,
      status: updatedUser.status,
      shopId,
      isKycVerified,
      tokenVersion: updatedUser.tokenVersion ?? 0,
    };

    const token = await createSessionToken(sessionPayload);
    const response = NextResponse.json({
      success: true,
      user: sessionPayload,
      redirectTo: getDashboardPathForRole(targetRole),
    });

    response.cookies.set(
      getSessionCookieName(),
      token,
      getSessionCookieOptions(7 * 24 * 60 * 60)
    );

    return response;
  } catch (err: any) {
    console.error('Switch role API error:', err);
    return NextResponse.json({ error: 'Failed to switch role' }, { status: 500 });
  }
}
