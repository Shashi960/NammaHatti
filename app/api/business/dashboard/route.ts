import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { OrderModel } from '@/models/Order';
import { ProductModel } from '@/models/Product';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toOwnerOrAdminShopDTO, toProductDTO, toShopOrderDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const shop: any = await ShopModel.findOne({ ownerId: session.userId }).lean();
    if (!shop) {
      return NextResponse.json({
        success: true,
        shop: null,
        orders: [],
        products: [],
      });
    }

    const shopId = shop._id.toString();
    const [orders, products] = await Promise.all([
      OrderModel.find({ shopId }).sort({ createdAt: -1 }).limit(50).lean(),
      ProductModel.find({ shopId }).sort({ createdAt: -1 }).limit(100).lean(),
    ]);

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(shop),
      orders: orders.map((o: any) => toShopOrderDTO(o)),
      products: products.map((p: any) => toProductDTO(p)),
    });
  } catch (err: any) {
    console.error('Business dashboard API error:', err);
    return NextResponse.json({ error: 'Failed to load business dashboard' }, { status: 500 });
  }
}
