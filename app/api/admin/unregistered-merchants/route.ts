import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { UnregisteredMerchantModel } from '@/models/UnregisteredMerchant';
import { AdminActionModel } from '@/models/AdminAction';
import { createLocation } from '@/types/location';
import { verifyCsrfOrigin } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  await connectDB();
  const merchants = await UnregisteredMerchantModel.find({}).sort({ updatedAt: -1 }).limit(100).lean();
  return NextResponse.json({ merchants });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const shopName = typeof body?.shopName === 'string' ? body.shopName.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    const locality = typeof body?.locality === 'string' ? body.locality.trim() : '';
    if (!shopName || !category || !locality) {
      return NextResponse.json({ error: 'shopName, category, and locality are required' }, { status: 400 });
    }

    await connectDB();
    const merchantRefId = `UM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const merchant = await UnregisteredMerchantModel.create({
      merchantRefId,
      shopName,
      category,
      locality,
      location: createLocation({
        formattedAddress: `${shopName}, ${locality}`,
        latitude: Number(body?.latitude ?? 14.2798),
        longitude: Number(body?.longitude ?? 74.4439),
        city: locality,
        state: 'Karnataka',
        country: 'India',
      }),
      contactPhone: typeof body?.contactPhone === 'string' ? body.contactPhone.trim() : '',
      contactSource: typeof body?.contactSource === 'string' ? body.contactSource.trim() : 'PUBLIC_BUSINESS_LISTING',
      participationStatus: 'ACTIVE',
      createdByAdminId: session.userId,
    });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'CREATE_UNREGISTERED_MERCHANT_REF',
      targetType: 'UNREGISTERED_MERCHANT',
      targetId: merchantRefId,
      details: { shopName, category, locality },
    });

    return NextResponse.json({ merchant }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to create merchant reference' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  const body = await req.json();
  const merchantRefId = typeof body?.merchantRefId === 'string' ? body.merchantRefId.trim() : '';
  const participationStatus = body?.participationStatus as 'ACTIVE' | 'DECLINED' | 'CONVERTED_TO_SHOP';
  if (!merchantRefId || !['ACTIVE', 'DECLINED', 'CONVERTED_TO_SHOP'].includes(participationStatus)) {
    return NextResponse.json({ error: 'merchantRefId and valid participationStatus are required' }, { status: 400 });
  }

  await connectDB();
  const updated = await UnregisteredMerchantModel.findOneAndUpdate(
    { merchantRefId },
    { $set: { participationStatus } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) return NextResponse.json({ error: 'Merchant reference not found' }, { status: 404 });

  return NextResponse.json({ merchant: updated });
}
