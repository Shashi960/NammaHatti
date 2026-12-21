import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { productSchema } from '@/schemas/index';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { isStorePubliclyOrderable, PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';
import { haversineDistanceKm } from '@/services/MapService';
import { toProductDTO, toPublicShopDTO } from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const url = new URL(req.url);
    const search = url.searchParams.get('search') || '';
    const categoryId = url.searchParams.get('categoryId') || '';
    const shopId = url.searchParams.get('shopId') || url.searchParams.get('storeId') || '';
    const includeArchived = url.searchParams.get('includeArchived') === 'true';
    const availability = url.searchParams.get('availability') || '';
    const minPrice = url.searchParams.get('minPrice') ? parseFloat(url.searchParams.get('minPrice')!) : null;
    const maxPrice = url.searchParams.get('maxPrice') ? parseFloat(url.searchParams.get('maxPrice')!) : null;
    const latStr = url.searchParams.get('lat');
    const lngStr = url.searchParams.get('lng');
    const radiusKm = parseFloat(url.searchParams.get('radius') || '30');
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '40', 10) || 40, 1), 100);

    const query: any = {};

    if (shopId) {
      const requestedShop: any = await ShopModel.findById(shopId)
        .select('verificationStatus ownerId')
        .lean();
      const session =
        (requestedShop && !isStorePubliclyOrderable(requestedShop)) || includeArchived
          ? await getAuthenticatedSession(req)
          : null;
      const isAdminOrOwner =
        session?.activeRole === 'ADMIN' ||
        (session && requestedShop && requestedShop.ownerId === session.userId);

      if (!requestedShop || (!isStorePubliclyOrderable(requestedShop) && !isAdminOrOwner)) {
        return NextResponse.json({
          success: true,
          total: 0,
          page,
          limit,
          products: [],
        });
      }
      query.shopId = shopId;
      if (!includeArchived || !isAdminOrOwner) {
        query.isArchived = { $ne: true };
      }
    } else {
      // Public product browsing should only expose active products belonging to VERIFIED shops
      const verifiedShops: any[] = await ShopModel.find(PUBLIC_VERIFIED_SHOP_FILTER)
        .select('_id')
        .lean();
      query.shopId = { $in: verifiedShops.map((s) => s._id.toString()) };
      query.isArchived = { $ne: true };
    }

    if (categoryId && categoryId !== 'all') {
      query.categoryId = categoryId;
    }

    if (availability && availability !== 'all') {
      query.availability = availability;
    }

    if (minPrice !== null || maxPrice !== null) {
      query.price = {};
      if (minPrice !== null) query.price.$gte = minPrice;
      if (maxPrice !== null) query.price.$lte = maxPrice;
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { sku: { $regex: search, $options: 'i' } },
        { categoryName: { $regex: search, $options: 'i' } },
      ];
    }

    const rawProducts: any[] = await ProductModel.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const totalCount = await ProductModel.countDocuments(query);

    const shopIds = Array.from(new Set(rawProducts.map((p: any) => p.shopId)));
    const shops: any[] = await ShopModel.find({ _id: { $in: shopIds } }).lean();
    const shopMap = new Map<string, any>(shops.map((s: any) => [s._id.toString(), s]));

    const userLat = latStr ? parseFloat(latStr) : null;
    const userLng = lngStr ? parseFloat(lngStr) : null;

    let productsWithShop = rawProducts.map((p: any) => {
      const shop = shopMap.get(p.shopId);
      let distanceKm: number | null = null;

      if (userLat !== null && userLng !== null && shop?.location?.latitude && shop?.location?.longitude) {
        distanceKm = haversineDistanceKm(
          userLat,
          userLng,
          shop.location.latitude,
          shop.location.longitude
        );
      }

      const publicShop = shop ? toPublicShopDTO({ ...shop, distanceKm }) : null;

      return toProductDTO(p, {
        shopName: shop?.businessName || 'Local Shop',
        shopRating: publicShop?.rating ?? null,
        shop: publicShop,
        distanceKm,
      })!;
    });

    if (userLat !== null && userLng !== null) {
      productsWithShop = productsWithShop.filter(
        (p) => p.distanceKm == null || p.distanceKm <= radiusKm
      );
      productsWithShop.sort((a, b) => (a.distanceKm || 0) - (b.distanceKm || 0));
    }

    return NextResponse.json({
      success: true,
      total: totalCount,
      page,
      limit,
      products: productsWithShop,
    });
  } catch (err: any) {
    console.error('Products search error:', err);
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    await connectDB();

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      body,
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const shopId = storeCheck.shop._id.toString();

    const parsed = productSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid product payload' },
        { status: 400 }
      );
    }

    let availability = parsed.data.availability;
    if (parsed.data.stock <= 0) {
      availability = 'OUT_OF_STOCK';
    } else if (parsed.data.stock <= 3 && availability !== 'UNAVAILABLE') {
      availability = 'LOW_STOCK';
    }

    const product = await ProductModel.create({
      shopId,
      name: parsed.data.name,
      brand: parsed.data.brand || '',
      description: parsed.data.description,
      categoryId: parsed.data.categoryId,
      categoryName: parsed.data.categoryName,
      price: parsed.data.price,
      discountPrice: parsed.data.discountPrice,
      stock: parsed.data.stock,
      unit: parsed.data.unit,
      sku: parsed.data.sku || `SKU-${Date.now().toString().slice(-6)}`,
      images: parsed.data.images.length > 0 ? parsed.data.images : ['/placeholder-product.svg'],
      weightKg: parsed.data.weightKg,
      dimensions: parsed.data.dimensions || { lengthCm: 10, widthCm: 10, heightCm: 10 },
      availability,
      isArchived: Boolean(parsed.data.isArchived),
    });

    return NextResponse.json({
      success: true,
      product: toProductDTO(product.toObject()),
    });
  } catch (err: any) {
    console.error('Create product error:', err);
    return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
  }
}
