import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { ReviewModel } from '@/models/Review';
import { OrderModel } from '@/models/Order';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { isStorePubliclyOrderable, PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';
import { hasValidShopCoordinates, parseValidatedCoordinates } from '@/lib/geospatial';
import { evaluateProductDeliveryEligibility } from '@/lib/deliveryEligibility';
import { haversineDistanceKm } from '@/services/MapService';
import { productUpdateSchema } from '@/schemas/index';
import { toOwnerOrAdminShopDTO, toProductDTO, toPublicShopDTO } from '@/lib/dto';
import { notificationService } from '@/services/NotificationService';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const coords = parseValidatedCoordinates(
      url.searchParams.get('lat'),
      url.searchParams.get('lng')
    );
    if (coords.error) {
      return NextResponse.json({ error: coords.error }, { status: 400 });
    }

    await connectDB();

    const product: any = await ProductModel.findById(id).lean();
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const shop: any = await ShopModel.findById(product.shopId).lean();
    const session = await getAuthenticatedSession(req);
    const isAdminOrOwner =
      session?.activeRole === 'ADMIN' || (session && shop?.ownerId === session.userId);

    if (!shop || ((!isStorePubliclyOrderable(shop) || product.isArchived) && !isAdminOrOwner)) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    let distanceKm: number | null = null;
    if (
      coords.provided &&
      coords.lat !== null &&
      coords.lng !== null &&
      hasValidShopCoordinates(shop)
    ) {
      distanceKm =
        Math.round(
          haversineDistanceKm(coords.lat, coords.lng, shop.location.latitude, shop.location.longitude) *
            100
        ) / 100;
    }

    const deliveryEligibility = evaluateProductDeliveryEligibility({
      product,
      shop,
      hasCoordinates: coords.provided,
      distanceKm,
    });

    const shopDto = isAdminOrOwner
      ? toOwnerOrAdminShopDTO({ ...shop, distanceKm })
      : toPublicShopDTO({ ...shop, distanceKm });

    // Load genuine reviews for the selling shop + up to 4 verified alternatives in same category
    const [rawReviews, otherVerifiedShops]: [any[], any[]] = await Promise.all([
      ReviewModel.find({ targetId: shop._id.toString(), targetType: 'SHOP' })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      ShopModel.find({
        ...PUBLIC_VERIFIED_SHOP_FILTER,
        _id: { $ne: shop._id },
      })
        .select('_id businessName rating reviewCount verificationStatus location address category openingTime closingTime minOrderAmount')
        .limit(20)
        .lean(),
    ]);

    const otherShopMap = new Map<string, any>(
      otherVerifiedShops.map((s) => [s._id.toString(), s])
    );

    const similarRaw =
      otherShopMap.size > 0
        ? await ProductModel.find({
            _id: { $ne: product._id },
            shopId: { $in: Array.from(otherShopMap.keys()) },
            categoryId: product.categoryId,
            isArchived: { $ne: true },
            availability: { $in: ['IN_STOCK', 'LOW_STOCK'] },
            stock: { $gt: 0 },
          })
            .sort({ createdAt: -1 })
            .limit(4)
            .lean()
        : [];

    const similarProducts = similarRaw.map((sp: any) => {
      const otherShop = otherShopMap.get(sp.shopId);
      let spDist: number | null = null;
      if (
        coords.provided &&
        coords.lat !== null &&
        coords.lng !== null &&
        hasValidShopCoordinates(otherShop)
      ) {
        spDist =
          Math.round(
            haversineDistanceKm(
              coords.lat,
              coords.lng,
              otherShop.location.latitude,
              otherShop.location.longitude
            ) * 100
          ) / 100;
      }
      return toProductDTO(sp, {
        shopName: otherShop?.businessName || 'Verified Shop',
        shopRating:
          typeof otherShop?.rating === 'number' && (otherShop?.reviewCount || 0) > 0
            ? otherShop.rating
            : null,
        shop: otherShop ? toPublicShopDTO({ ...otherShop, distanceKm: spDist }) : null,
        distanceKm: spDist,
      });
    });

    return NextResponse.json(
      {
        success: true,
        product: toProductDTO(product, {
          shopName: shop.businessName,
          shopRating: shopDto?.rating ?? null,
          shop: shopDto,
          distanceKm,
        }),
        distanceIsEstimate: coords.provided && distanceKm !== null,
        deliveryEligibility,
        reviews: rawReviews.map((r: any) => ({
          _id: r._id.toString(),
          authorName: r.authorName,
          rating: r.rating,
          comment: r.comment || '',
          createdAt: r.createdAt,
        })),
        similarProducts,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Get product error:', err);
    return NextResponse.json({ error: 'Failed to retrieve product' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json();
    await connectDB();

    const product = await ProductModel.findById(id);
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: product.shopId,
      body,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const parsed = productUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid product update payload' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.name !== undefined) {
      product.name = data.name;
      if (data.nameEn === undefined) product.nameEn = data.name;
    }
    if (data.nameEn !== undefined) product.nameEn = data.nameEn;
    if (data.nameKn !== undefined) product.nameKn = data.nameKn;
    if (data.brand !== undefined) product.brand = data.brand;
    if (data.description !== undefined) product.description = data.description;
    if (data.descriptionEn !== undefined) product.descriptionEn = data.descriptionEn;
    if (data.descriptionKn !== undefined) product.descriptionKn = data.descriptionKn;
    if (data.searchAliases !== undefined) product.searchAliases = data.searchAliases;
    if (data.transliterationAliases !== undefined) product.transliterationAliases = data.transliterationAliases;
    if (data.variant !== undefined) product.variant = data.variant;
    if (data.barcode !== undefined) product.barcode = data.barcode;
    if (data.lowStockThreshold !== undefined) product.lowStockThreshold = data.lowStockThreshold;
    if (data.categoryId !== undefined) product.categoryId = data.categoryId;
    if (data.categoryName !== undefined) product.categoryName = data.categoryName;
    if (data.price !== undefined) product.price = data.price;
    if (data.discountPrice !== undefined) product.discountPrice = data.discountPrice;
    if (data.stock !== undefined) {
      product.stock = data.stock;
      const threshold = Number(product.lowStockThreshold ?? 5);
      if (product.stock <= 0) product.availability = 'OUT_OF_STOCK';
      else if (product.stock <= threshold) product.availability = 'LOW_STOCK';
      else product.availability = 'IN_STOCK';

      if (product.stock > threshold) {
        product.lastLowStockAlertAt = undefined;
      } else if (!product.lastLowStockAlertAt && storeCheck.shop?.ownerId) {
        product.lastLowStockAlertAt = new Date();
        await notificationService.notify({
          userId: storeCheck.shop.ownerId,
          roleScope: 'SHOP',
          title: `Low Stock Alert: ${product.name}`,
          message: `Only ${product.stock} ${product.unit || 'unit'}(s) left in ${storeCheck.shop.businessName}.`,
          type: 'ORDER_PLACED',
          entityType: 'ORDER',
          entityId: product._id.toString(),
          dedupeKey: `lowstock:${product._id.toString()}:${product.lastLowStockAlertAt.getTime()}`,
        }).catch(() => {});
      }
    }
    if (data.availability !== undefined) {
      if (data.availability === 'UNAVAILABLE' || product.stock > 0 || data.availability === 'OUT_OF_STOCK') {
        product.availability = data.availability;
      }
    }
    if (data.unit !== undefined) product.unit = data.unit;
    if (data.sku !== undefined) product.sku = data.sku;
    if (data.images !== undefined) product.images = data.images;
    if (data.weightKg !== undefined) product.weightKg = data.weightKg;
    if (data.dimensions !== undefined) product.dimensions = data.dimensions;
    if (data.isArchived !== undefined) {
      product.isArchived = data.isArchived;
      product.archivedAt = data.isArchived ? new Date() : undefined;
      if (data.isArchived) {
        product.availability = 'UNAVAILABLE';
      }
    }

    await product.save();

    return NextResponse.json({
      success: true,
      product: toProductDTO(product.toObject()),
    });
  } catch (err: any) {
    console.error('Update product error:', err);
    return NextResponse.json({ error: 'Failed to update product' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const product = await ProductModel.findById(id);
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: product.shopId,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const hasHistoricalOrders = await OrderModel.exists({ 'items.productId': id });
    if (hasHistoricalOrders) {
      product.isArchived = true;
      product.availability = 'UNAVAILABLE';
      product.archivedAt = new Date();
      await product.save();
      return NextResponse.json({
        success: true,
        archived: true,
        product: toProductDTO(product.toObject()),
        message: 'Product referenced in historical orders was archived safely instead of deleted',
      });
    }

    await ProductModel.findByIdAndDelete(id);
    return NextResponse.json({ success: true, archived: false, message: 'Product removed' });
  } catch (err: any) {
    console.error('Delete product error:', err);
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}
