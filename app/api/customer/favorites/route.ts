import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { FavoriteShopModel } from '@/models/FavoriteShop';
import { ShopModel } from '@/models/Shop';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { toPublicShopDTO } from '@/lib/dto';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

const favSchema = z.object({
  shopId: z.string().min(12),
  notifyPromotions: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const favs: any[] = await FavoriteShopModel.find({ customerId: auth.session.userId })
      .sort({ createdAt: -1 })
      .lean();
    const shopIds = favs.map((f) => f.shopId);
    const shops: any[] = shopIds.length
      ? await ShopModel.find({ _id: { $in: shopIds } }).lean()
      : [];
    const shopMap = new Map(shops.map((s) => [s._id.toString(), toPublicShopDTO(s)]));

    return NextResponse.json({
      success: true,
      favorites: favs
        .map((f) => ({
          shopId: f.shopId,
          notifyPromotions: f.notifyPromotions,
          shop: shopMap.get(f.shopId) || null,
          createdAt: f.createdAt,
        }))
        .filter((f) => f.shop !== null),
    });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to load favorite shops' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const parsed = favSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid shopId' }, { status: 400 });
    }

    await connectDB();
    const shop: any = await ShopModel.findById(parsed.data.shopId).lean();
    if (!shop || !isStorePubliclyOrderable(shop)) {
      return NextResponse.json({ error: 'Verified shop not found' }, { status: 404 });
    }

    const fav = await FavoriteShopModel.findOneAndUpdate(
      { customerId: auth.session.userId, shopId: parsed.data.shopId },
      { $set: { notifyPromotions: parsed.data.notifyPromotions } },
      { upsert: true, new: true }
    ).lean();

    return NextResponse.json({ success: true, favorite: fav }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to follow shop' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(req.url);
    const shopId = (url.searchParams.get('shopId') || '').trim();
    if (!shopId) {
      return NextResponse.json({ error: 'shopId is required' }, { status: 400 });
    }

    await connectDB();
    await FavoriteShopModel.deleteOne({ customerId: auth.session.userId, shopId });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to unfollow shop' }, { status: 500 });
  }
}
