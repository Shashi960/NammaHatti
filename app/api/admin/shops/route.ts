import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const url = new URL(req.url);
    const status = url.searchParams.get('status');
    const search = url.searchParams.get('search')?.trim();

    const query: any = {};
    if (status && status !== 'all') {
      query.verificationStatus = status;
    }
    if (search) {
      query.$or = [
        { businessName: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { 'location.city': { $regex: search, $options: 'i' } },
      ];
    }

    const shops: any[] = await ShopModel.find(query).sort({ createdAt: -1 }).lean();
    const shopIds = shops.map((s) => s._id.toString());
    const productCounts: Array<{ _id: string; count: number }> = await ProductModel.aggregate([
      { $match: { shopId: { $in: shopIds }, availability: { $ne: 'UNAVAILABLE' } } },
      { $group: { _id: '$shopId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(productCounts.map((c) => [c._id, c.count]));

    const dtos = shops.map((shop) =>
      toOwnerOrAdminShopDTO({
        ...shop,
        productCount: countMap.get(shop._id.toString()) ?? 0,
      })
    );

    return NextResponse.json({ success: true, count: dtos.length, shops: dtos });
  } catch (err: any) {
    console.error('Get admin shops error:', err);
    return NextResponse.json({ error: 'Failed to retrieve shops' }, { status: 500 });
  }
}
