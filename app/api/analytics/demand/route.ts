import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ProductRequestModel } from '@/models/ProductRequest';
import { ShopOfferModel } from '@/models/ShopOffer';

export const dynamic = 'force-dynamic';

/**
 * GET /api/analytics/demand
 * Privacy-safe aggregated product demand & offer analytics for Shop Owners and Admins.
 * Never exposes individual customer IDs, phone numbers, or search histories.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();

    let shopId: string | null = null;
    if (session.activeRole === 'SHOP') {
      const storeAccess = await authorizeBusinessStoreAccess(req, session, {
        requireExplicitStore: true,
      });
      if (storeAccess.errorResponse) return storeAccess.errorResponse;
      shopId = storeAccess.shop._id.toString();
    } else {
      const url = new URL(req.url);
      shopId = (url.searchParams.get('storeId') || '').trim() || null;
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000);

    const [topRequests, requestStats, offerStats]: [any[], any[], any[]] = await Promise.all([
      ProductRequestModel.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { name: { $toLower: '$productName' }, category: '$categoryId' },
            requestCount: { $sum: 1 },
            sampleName: { $first: '$productName' },
          },
        },
        { $sort: { requestCount: -1 } },
        { $limit: 15 },
      ]),
      ProductRequestModel.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: null,
            totalRequests: { $sum: 1 },
            withOffers: {
              $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ['$offers', []] } }, 0] }, 1, 0] },
            },
          },
        },
      ]),
      ShopOfferModel.aggregate([
        { $match: shopId ? { shopId } : {} },
        {
          $group: {
            _id: null,
            totalOffers: { $sum: 1 },
            totalRedemptions: { $sum: '$redemptionCount' },
          },
        },
      ]),
    ]);

    const reqTotals = requestStats[0] || { totalRequests: 0, withOffers: 0 };
    const offTotals = offerStats[0] || { totalOffers: 0, totalRedemptions: 0 };

    return NextResponse.json({
      success: true,
      periodDays: 30,
      topRequestedProducts: topRequests.map((r) => ({
        name: r.sampleName,
        categoryId: r._id.category,
        requestCount: r.requestCount,
      })),
      requestSummary: {
        totalRequests: reqTotals.totalRequests,
        requestsWithShopOffers: reqTotals.withOffers,
        responseRatePercent:
          reqTotals.totalRequests > 0
            ? Math.round((reqTotals.withOffers / reqTotals.totalRequests) * 100)
            : 0,
      },
      offerSummary: {
        totalOffers: offTotals.totalOffers,
        totalRedemptions: offTotals.totalRedemptions,
      },
    });
  } catch (err: any) {
    console.error('Demand analytics GET error:', err);
    return NextResponse.json({ error: 'Failed to load demand analytics' }, { status: 500 });
  }
}
