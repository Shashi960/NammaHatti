import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { getAuthenticatedSession } from '@/lib/auth';
import { ShopOfferModel } from '@/models/ShopOffer';
import { ShopModel } from '@/models/Shop';
import { FavoriteShopModel } from '@/models/FavoriteShop';
import { offerService } from '@/services/OfferService';
import { PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';

export const dynamic = 'force-dynamic';

/**
 * GET /api/offers
 * Customer-facing active offers from verified shops.
 * Independently filters out expired, paused, cancelled, and exhausted offers.
 */
export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const now = new Date();
    await offerService.reconcileOfferStatuses(now);

    const url = new URL(req.url);
    const categoryId = (url.searchParams.get('categoryId') || '').trim();
    const favoritesOnly = url.searchParams.get('favorites') === 'true';
    const expiringSoon = url.searchParams.get('expiringSoon') === 'true';

    const verifiedShops: any[] = await ShopModel.find(PUBLIC_VERIFIED_SHOP_FILTER)
      .select('_id businessName category location.city')
      .lean();
    let eligibleShopIds = verifiedShops.map((s) => s._id.toString());

    if (favoritesOnly) {
      const session = await getAuthenticatedSession(req);
      if (!session) {
        return NextResponse.json({ success: true, offers: [] });
      }
      const favs: any[] = await FavoriteShopModel.find({ customerId: session.userId })
        .select('shopId')
        .lean();
      const favSet = new Set(favs.map((f) => String(f.shopId)));
      eligibleShopIds = eligibleShopIds.filter((id) => favSet.has(id));
    }

    if (eligibleShopIds.length === 0) {
      return NextResponse.json({ success: true, offers: [] });
    }

    const query: Record<string, any> = {
      shopId: { $in: eligibleShopIds },
      status: 'ACTIVE',
      startsAt: { $lte: now },
      expiresAt: { $gt: now },
      $or: [
        { maxTotalRedemptions: 0 },
        { $expr: { $lt: ['$redemptionCount', '$maxTotalRedemptions'] } },
      ],
    };

    if (categoryId && categoryId !== 'all') {
      query.applicableCategoryIds = categoryId;
    }
    if (expiringSoon) {
      query.expiresAt = { $gt: now, $lte: new Date(now.getTime() + 48 * 3600 * 1000) };
    }

    const offers: any[] = await ShopOfferModel.find(query)
      .sort(expiringSoon ? { expiresAt: 1 } : { createdAt: -1 })
      .limit(50)
      .lean();

    return NextResponse.json(
      { success: true, serverNow: now.toISOString(), offers },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Customer offers GET error:', err);
    return NextResponse.json({ error: 'Failed to load active offers' }, { status: 500 });
  }
}
