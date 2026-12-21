import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { OrderModel } from '@/models/Order';
import { ProblemReportModel } from '@/models/ProblemReport';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';
import { computeShopRiskIndicators } from '@/lib/riskIndicators';

export const dynamic = 'force-dynamic';

const ACTIVE_ORDER_STATUSES = [
  'PENDING',
  'SHOP_CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'ROUTE_MATCHING',
  'TRAVELLER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const url = new URL(req.url);
    const status = url.searchParams.get('status');
    const search = url.searchParams.get('search')?.trim();
    const sortMode = url.searchParams.get('sort') || 'newest';
    const pendingChangesOnly = url.searchParams.get('pendingChangesOnly') === 'true';

    const query: any = {};
    if (status && status !== 'all') {
      if (status === 'PENDING') {
        query.verificationStatus = { $in: ['PENDING', 'PENDING_VERIFICATION'] };
      } else {
        query.verificationStatus = status;
      }
    }
    if (pendingChangesOnly) {
      query['pendingChanges.status'] = 'PENDING_REVIEW';
    }
    if (search) {
      query.$or = [
        { businessName: { $regex: search, $options: 'i' } },
        { contactName: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { 'location.city': { $regex: search, $options: 'i' } },
      ];
    }

    const sortSpec: any =
      sortMode === 'oldest'
        ? { createdAt: 1 }
        : sortMode === 'attempts'
        ? { submissionAttempts: -1, createdAt: -1 }
        : { createdAt: -1 };

    const [shops, allShopsForRisk]: [any[], any[]] = await Promise.all([
      ShopModel.find(query).sort(sortSpec).lean(),
      ShopModel.find({}).select('phone email businessName location ownerId').lean(),
    ]);

    const shopIds = shops.map((s) => s._id.toString());
    const [productCounts, orderAgg, reportCounts] =
      shopIds.length > 0
        ? await Promise.all([
            ProductModel.aggregate([
              { $match: { shopId: { $in: shopIds }, availability: { $ne: 'UNAVAILABLE' } } },
              { $group: { _id: '$shopId', count: { $sum: 1 } } },
            ]),
            OrderModel.aggregate([
              { $match: { shopId: { $in: shopIds } } },
              {
                $group: {
                  _id: '$shopId',
                  total: { $sum: 1 },
                  cancelled: {
                    $sum: { $cond: [{ $eq: ['$orderStatus', 'CANCELLED'] }, 1, 0] },
                  },
                  active: {
                    $sum: { $cond: [{ $in: ['$orderStatus', ACTIVE_ORDER_STATUSES] }, 1, 0] },
                  },
                },
              },
            ]),
            ProblemReportModel.aggregate([
              { $match: { shopId: { $in: shopIds } } },
              { $group: { _id: '$shopId', count: { $sum: 1 } } },
            ]),
          ])
        : [[], [], []];

    const countMap = new Map(productCounts.map((c: any) => [c._id, c.count]));
    const ordMap = new Map(orderAgg.map((o: any) => [o._id, o]));
    const repMap = new Map(reportCounts.map((r: any) => [r._id, r.count]));

    const dtos = shops.map((shop) => {
      const id = shop._id.toString();
      const ordStat: any = ordMap.get(id);
      const repCount = Number(repMap.get(id) || 0);
      const riskIndicators = computeShopRiskIndicators({
        shop,
        allShops: allShopsForRisk,
        orderStats: ordStat ? { total: ordStat.total, cancelled: ordStat.cancelled } : undefined,
        reportCount: repCount,
      });
      return {
        ...toOwnerOrAdminShopDTO({
          ...shop,
          productCount: countMap.get(id) ?? 0,
        }),
        activeOrderCount: ordStat?.active ?? 0,
        reportCount: repCount,
        riskIndicators,
      };
    });

    return NextResponse.json({ success: true, count: dtos.length, shops: dtos });
  } catch (err: any) {
    console.error('Get admin shops error:', err);
    return NextResponse.json({ error: 'Failed to retrieve shops' }, { status: 500 });
  }
}
