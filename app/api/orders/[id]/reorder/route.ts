import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { OrderModel } from '@/models/Order';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';

/**
 * POST /api/orders/[id]/reorder
 * Revalidates live product existence, shop status/hours, stock, and current price.
 * Never reuses historical prices or creates an order immediately.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    await connectDB();

    const order: any = await OrderModel.findById(id).lean();
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    if (order.customerId !== auth.session.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const shop: any = await ShopModel.findById(order.shopId).lean();
    if (!shop || !isStorePubliclyOrderable(shop)) {
      return NextResponse.json(
        { error: 'Shop is currently unavailable for new orders' },
        { status: 400 }
      );
    }
    if (shop.isTemporarilyClosed === true || shop.acceptingOrders === false) {
      return NextResponse.json(
        { error: `Shop "${shop.businessName}" is currently closed` },
        { status: 400 }
      );
    }

    const productIds = (order.items || []).map((it: any) => it.productId);
    const liveProducts: any[] = await ProductModel.find({
      _id: { $in: productIds },
      shopId: order.shopId,
    }).lean();
    const prodMap = new Map(liveProducts.map((p) => [p._id.toString(), p]));

    const itemsToAdd: any[] = [];
    const unavailableItems: Array<{ productId: string; name: string; reason: string }> = [];

    for (const item of order.items || []) {
      const live = prodMap.get(String(item.productId));
      if (!live || live.isArchived || live.availability === 'UNAVAILABLE' || live.availability === 'OUT_OF_STOCK' || live.stock <= 0) {
        unavailableItems.push({
          productId: String(item.productId),
          name: item.name,
          reason: 'Out of stock or no longer listed',
        });
        continue;
      }
      const qty = Math.min(Number(item.quantity) || 1, live.stock);
      const currentUnitPrice =
        typeof live.discountPrice === 'number' && live.discountPrice > 0 && live.discountPrice < live.price
          ? live.discountPrice
          : live.price;

      itemsToAdd.push({
        productId: live._id.toString(),
        shopId: shop._id.toString(),
        shopName: shop.businessName,
        name: live.name,
        price: currentUnitPrice,
        originalPrice: live.price,
        quantity: qty,
        unit: live.unit || 'piece',
        weightKg: live.weightKg ?? 0.5,
        imageUrl: live.images?.[0] || '/placeholder-product.svg',
        stock: live.stock,
      });
    }

    return NextResponse.json({
      success: true,
      itemsToAdd,
      unavailableItems,
    });
  } catch (err: any) {
    console.error('Quick reorder error:', err);
    return NextResponse.json({ error: 'Failed to prepare reorder' }, { status: 500 });
  }
}
