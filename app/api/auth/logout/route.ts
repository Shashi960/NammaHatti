import { NextRequest, NextResponse } from 'next/server';
import { getSessionCookieName } from '@/lib/session';
import { getSessionCookieOptions } from '@/lib/config';
import { getAuthenticatedSession } from '@/lib/auth';
import { verifyCsrfOrigin } from '@/lib/security';
import { UserModel } from '@/models/User';
import { connectDB } from '@/lib/mongodb';

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok && csrf.response) return csrf.response;

  try {
    const session = await getAuthenticatedSession(req);
    if (session?.userId) {
      await connectDB();
      // Server-side session invalidation: increment tokenVersion so existing JWTs cannot be replayed
      await UserModel.updateOne({ _id: session.userId }, { $inc: { tokenVersion: 1 } });
    }
  } catch {
    // Still clear cookie even if DB lookup fails
  }

  const response = NextResponse.json({ success: true, message: 'Logged out successfully' });
  response.cookies.set(getSessionCookieName(), '', {
    ...getSessionCookieOptions(0),
    expires: new Date(0),
  });
  return response;
}
