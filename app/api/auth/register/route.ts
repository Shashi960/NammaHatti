import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { ConsentRecordModel, CURRENT_LEGAL_CONSENT_VERSION } from '@/models/ConsentRecord';
import { registerSchema, PUBLIC_REGISTER_ROLES } from '@/schemas/auth';
import { hashPassword } from '@/lib/auth';
import { createSessionToken, getSessionCookieName } from '@/lib/session';
import { getSessionCookieOptions } from '@/lib/config';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`auth:register:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many registration attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();

    // Explicit privilege-escalation defense before Zod parsing
    const hasTamperedAdminRole =
      (body && typeof body.role === 'string' && !PUBLIC_REGISTER_ROLES.includes(body.role as any)) ||
      (body && typeof body.activeRole === 'string' && body.activeRole === 'ADMIN') ||
      (body && Array.isArray(body.roles) && body.roles.includes('ADMIN'));

    if (hasTamperedAdminRole) {
      return NextResponse.json(
        { error: 'Forbidden: Only CUSTOMER, SHOP, or TRAVELLER accounts can self-register.' },
        { status: 403 }
      );
    }

    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid registration data' },
        { status: 400 }
      );
    }

    await connectDB();

    const existing = await UserModel.findOne({ email: parsed.data.email.toLowerCase() });
    if (existing) {
      return NextResponse.json({ error: 'User with this email already exists' }, { status: 409 });
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const user = await UserModel.create({
      name: parsed.data.name.trim(),
      email: parsed.data.email.toLowerCase().trim(),
      passwordHash,
      phone: parsed.data.phone.trim(),
      role: parsed.data.role,
      activeRole: parsed.data.role,
      roles: [parsed.data.role],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    await ConsentRecordModel.create({
      userId: user._id.toString(),
      consentType: 'USER_REGISTER',
      consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
      ipAddress: ip,
      acceptedAt: new Date(),
    });

    const sessionPayload = {
      userId: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.activeRole,
      activeRole: user.activeRole,
      roles: user.roles,
      status: user.status,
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
    console.error('Register API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
