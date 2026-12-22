import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { verifyCsrfOrigin } from '@/lib/security';

const langSchema = z.object({
  language: z.enum(['en', 'kn']),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    await connectDB();
    const user: any = await UserModel.findById(auth.session.userId)
      .select('preferredLanguage')
      .lean();
    return NextResponse.json({
      success: true,
      language: user?.preferredLanguage === 'kn' ? 'kn' : 'en',
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load language preference' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => null);
    const parsed = langSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Language must be "en" or "kn"' }, { status: 400 });
    }

    await connectDB();
    await UserModel.updateOne(
      { _id: auth.session.userId },
      { $set: { preferredLanguage: parsed.data.language } }
    );

    return NextResponse.json({ success: true, language: parsed.data.language });
  } catch {
    return NextResponse.json({ error: 'Failed to save language preference' }, { status: 500 });
  }
}
