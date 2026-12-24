import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShopSuggestionModel } from '@/models/ShopSuggestion';
import { checkSharedRateLimit } from '@/lib/rateLimit';
import { getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { normalizeSearchTerm } from '@/lib/bilingualSearch';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  await connectDB();
  const suggestions = await ShopSuggestionModel.find({})
    .sort({ demandCount: -1, createdAt: -1 })
    .limit(100)
    .lean();
  return NextResponse.json({ suggestions });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  const ip = getClientIp(req);
  const rate = await checkSharedRateLimit(`shop-suggest:${session.userId}:${ip}`, 10, 60 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many shop suggestions. Try again later.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const shopName = typeof body?.shopName === 'string' ? body.shopName.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    const locality = typeof body?.locality === 'string' ? body.locality.trim() : '';
    if (!shopName || !category || !locality) {
      return NextResponse.json({ error: 'shopName, category, and locality are required' }, { status: 400 });
    }

    const normalizedKey = `${normalizeSearchTerm(shopName)}|${normalizeSearchTerm(locality)}`;
    await connectDB();

    const existing = await ShopSuggestionModel.findOne({ normalizedKey });
    if (existing) {
      const alreadyByUser = existing.suggestedByUserIds.includes(session.userId);
      if (!alreadyByUser) {
        existing.suggestedByUserIds.push(session.userId);
        existing.demandCount += 1;
        await existing.save();
      }
      return NextResponse.json({
        suggestionId: existing.suggestionId,
        duplicateDetected: true,
        demandCount: existing.demandCount,
        status: existing.status,
      });
    }

    const suggestionId = `SUG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const created = await ShopSuggestionModel.create({
      suggestionId,
      shopName,
      normalizedKey,
      category,
      locality,
      landmark: typeof body?.landmark === 'string' ? body.landmark.trim() : '',
      publicContact: typeof body?.publicContact === 'string' ? body.publicContact.trim() : '',
      reason: typeof body?.reason === 'string' ? body.reason.trim() : '',
      suggestedByUserIds: [session.userId],
      demandCount: 1,
      status: 'PENDING',
    });

    return NextResponse.json(
      {
        suggestionId: created.suggestionId,
        duplicateDetected: false,
        demandCount: 1,
        status: created.status,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to submit shop suggestion' }, { status: 500 });
  }
}
