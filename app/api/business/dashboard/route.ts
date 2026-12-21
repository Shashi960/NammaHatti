import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ProductModel } from '@/models/Product';
import { InventoryReservationModel } from '@/models/InventoryReservation';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { toOwnerOrAdminShopDTO, toProductDTO, toShopOrderDTO } from '@/lib/dto';
import { toPaise } from '@/lib/money';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();

    const storeCheck = await authorizeBusinessStoreAccess(req, session);
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const stores = storeCheck.ownedShops;
    const selectedShop = storeCheck.shop;

    const ownedStoresSummaryList = stores.map((s) => toOwnerOrAdminShopDTO(s));

    if (!selectedShop) {
      return NextResponse.json({
        success: true,
        stores: [],
        shop: null,
        orders: [],
        products: [],
        stats: {
          totalProducts: 0,
          availableProducts: 0,
          lowStockProducts: 0,
          outOfStockProducts: 0,
          todaysOrdersCount: 0,
          pendingOrdersCount: 0,
          completedOrdersCount: 0,
          todaysSalesPaise: 0,
          totalSalesPaise: 0,
        },
        allStoresSummary: {
          totalStores: 0,
          verifiedStores: 0,
          pendingStores: 0,
          totalProducts: 0,
          totalOrders: 0,
          totalSalesPaise: 0,
        },
      });
    }

    const shopId = selectedShop._id.toString();
    const ownedShopIds = stores.map((s) => s._id.toString());
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [orders, products, activeReservations, allOrdersAgg, allProdsCount] = await Promise.all([
      OrderModel.find({ shopId }).sort({ createdAt: -1 }).limit(100).lean(),
      ProductModel.find({ shopId }).sort({ isArchived: 1, createdAt: -1 }).limit(200).lean(),
      InventoryReservationModel.aggregate([
        {
          $match: {
            shopId,
            status: 'RESERVED',
            expiresAt: { $gt: now },
          },
        },
        { $group: { _id: '$productId', reserved: { $sum: '$quantity' } } },
      ]),
      OrderModel.aggregate([
        { $match: { shopId: { $in: ownedShopIds } } },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalSalesPaise: {
              $sum: {
                $cond: [
                  { $ne: ['$orderStatus', 'CANCELLED'] },
                  {
                    $cond: [
                      { $gt: ['$subtotalPaise', 0] },
                      '$subtotalPaise',
                      { $multiply: ['$subtotal', 100] },
                    ],
                  },
                  0,
                ],
              },
            },
          },
        },
      ]),
      ProductModel.countDocuments({ shopId: { $in: ownedShopIds }, isArchived: { $ne: true } }),
    ]);

    const reservedMap = new Map<string, number>(
      activeReservations.map((r: any) => [String(r._id), Number(r.reserved || 0)])
    );

    const activeProducts = products.filter((p: any) => !p.isArchived);
    const totalProducts = activeProducts.length;
    const availableProducts = activeProducts.filter(
      (p: any) => p.availability === 'IN_STOCK' || p.availability === 'LOW_STOCK'
    ).length;
    const lowStockProducts = activeProducts.filter(
      (p: any) => p.availability === 'LOW_STOCK' || (p.stock > 0 && p.stock <= 3)
    ).length;
    const outOfStockProducts = activeProducts.filter(
      (p: any) => p.availability === 'OUT_OF_STOCK' || p.stock <= 0
    ).length;

    const todaysOrders = orders.filter((o: any) => new Date(o.createdAt) >= startOfToday);
    const pendingOrdersCount = orders.filter((o: any) => o.orderStatus === 'PENDING').length;
    const completedOrdersCount = orders.filter((o: any) => o.orderStatus === 'COMPLETED').length;

    const orderPaise = (o: any) =>
      typeof o.subtotalPaise === 'number' && o.subtotalPaise > 0
        ? o.subtotalPaise
        : toPaise(o.subtotal || 0);

    const todaysSalesPaise = todaysOrders
      .filter((o: any) => o.orderStatus !== 'CANCELLED')
      .reduce((acc: number, o: any) => acc + orderPaise(o), 0);

    const totalSalesPaise = orders
      .filter((o: any) => o.orderStatus !== 'CANCELLED')
      .reduce((acc: number, o: any) => acc + orderPaise(o), 0);

    const aggSummary: any = allOrdersAgg[0] || {};

    return NextResponse.json({
      success: true,
      stores: ownedStoresSummaryList,
      shop: toOwnerOrAdminShopDTO(selectedShop),
      orders: orders.map((o: any) => toShopOrderDTO(o)),
      products: products.map((p: any) =>
        toProductDTO(p, { reservedStock: reservedMap.get(p._id.toString()) || 0 })
      ),
      stats: {
        totalProducts,
        availableProducts,
        lowStockProducts,
        outOfStockProducts,
        todaysOrdersCount: todaysOrders.length,
        pendingOrdersCount,
        completedOrdersCount,
        todaysSalesPaise,
        totalSalesPaise,
      },
      allStoresSummary: {
        totalStores: stores.length,
        verifiedStores: stores.filter((s) => s.verificationStatus === 'VERIFIED').length,
        pendingStores: stores.filter((s) => s.verificationStatus === 'PENDING').length,
        totalProducts: allProdsCount,
        totalOrders: aggSummary.totalOrders || 0,
        totalSalesPaise: Math.round(aggSummary.totalSalesPaise || 0),
      },
    });
  } catch (err: any) {
    console.error('Business dashboard API error:', err);
    return NextResponse.json({ error: 'Failed to load business dashboard' }, { status: 500 });
  }
}
