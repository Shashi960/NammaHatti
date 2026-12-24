import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  await connectDB();
  const { searchParams } = new URL(req.url);
  const status = (searchParams.get('status') || '').trim();
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 25)));

  const filter: Record<string, unknown> = {};
  if (status && status !== 'all') filter.status = status;

  const [total, requests] = await Promise.all([
    ShoppingRequestModel.countDocuments(filter),
    ShoppingRequestModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  return NextResponse.json({ requests, total, page, limit });
}
