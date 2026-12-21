import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { OrderModel } from '@/models/Order';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { shopRegisterSchema } from '@/schemas/index';
import { createLocation } from '@/types/location';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    // Enforce spoofing check if storeId is passed in query or headers
    const storeCheck = await authorizeBusinessStoreAccess(req, session);
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const shops = storeCheck.ownedShops;
    const shopIds = shops.map((s) => s._id.toString());

    const [productStats, orderStats] =
      shopIds.length > 0
        ? await Promise.all([
            ProductModel.aggregate([
              { $match: { shopId: { $in: shopIds }, isArchived: { $ne: true } } },
              {
                $group: {
                  _id: '$shopId',
                  totalProducts: { $sum: 1 },
                  lowStockCount: {
                    $sum: {
                      $cond: [{ $in: ['$availability', ['LOW_STOCK', 'OUT_OF_STOCK']] }, 1, 0],
                    },
                  },
                },
              },
            ]),
            OrderModel.aggregate([
              { $match: { shopId: { $in: shopIds } } },
              {
                $group: {
                  _id: '$shopId',
                  totalOrders: { $sum: 1 },
                  pendingOrders: {
                    $sum: { $cond: [{ $eq: ['$orderStatus', 'PENDING'] }, 1, 0] },
                  },
                },
              },
            ]),
          ])
        : [[], []];

    const prodMap = new Map(productStats.map((r: any) => [r._id, r]));
    const ordMap = new Map(orderStats.map((r: any) => [r._id, r]));

    const stores = shops.map((shop) => {
      const id = shop._id.toString();
      const pStat: any = prodMap.get(id) || {};
      const oStat: any = ordMap.get(id) || {};
      return {
        ...toOwnerOrAdminShopDTO(shop),
        productCount: pStat.totalProducts || 0,
        lowStockCount: pStat.lowStockCount || 0,
        orderCount: oStat.totalOrders || 0,
        pendingOrderCount: oStat.pendingOrders || 0,
      };
    });

    return NextResponse.json({
      success: true,
      count: stores.length,
      stores,
    });
  } catch (err: any) {
    console.error('Get business stores error:', err);
    return NextResponse.json({ error: 'Failed to retrieve owned stores' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    await connectDB();

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      body,
      rejectStoreSelection: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const parsed = shopRegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid store details' },
        { status: 400 }
      );
    }

    const locationObj = createLocation({
      formattedAddress: parsed.data.location.formattedAddress,
      latitude: parsed.data.location.latitude,
      longitude: parsed.data.location.longitude,
      city: parsed.data.location.city,
      district: parsed.data.location.district,
      state: parsed.data.location.state,
      country: parsed.data.location.country,
      postalCode: parsed.data.location.postalCode,
      landmark: parsed.data.location.landmark,
    });

    const shop = await ShopModel.create({
      ownerId: session.userId,
      businessName: parsed.data.businessName.trim(),
      contactName: parsed.data.contactName.trim(),
      phone: parsed.data.phone.trim(),
      email: parsed.data.email.trim(),
      category: parsed.data.category.trim(),
      description: parsed.data.description,
      address: parsed.data.address.trim(),
      landmark: parsed.data.landmark,
      openingTime: parsed.data.openingTime,
      closingTime: parsed.data.closingTime,
      minOrderAmount: parsed.data.minOrderAmount,
      businessRegistrationNumber: parsed.data.businessRegistrationNumber || '',
      images: parsed.data.images || [],
      location: locationObj,
      verificationStatus: 'DRAFT', // New stores always start in DRAFT
      reviewVersion: 0,
      contactVerified: false,
      pendingChanges: null,
      verificationHistory: [
        {
          status: 'DRAFT',
          actorId: session.userId,
          actorEmail: session.email,
          actorRole: session.activeRole,
          reason: 'Initial store draft created',
          createdAt: new Date(),
        },
      ],
      rating: null,
      reviewCount: 0,
    });

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(shop.toObject()),
    });
  } catch (err: any) {
    console.error('Register new business store error:', err);
    return NextResponse.json({ error: 'Failed to create store' }, { status: 500 });
  }
}
