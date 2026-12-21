import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { shopRegisterSchema } from '@/schemas/index';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';
import { createLocation } from '@/types/location';
import {
  escapeRegex,
  normalizePagination,
  normalizeRadiusKm,
  parseValidatedCoordinates,
} from '@/lib/geospatial';
import { toOwnerOrAdminShopDTO, toPublicShopDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const url = new URL(req.url);
    const searchEscaped = escapeRegex(url.searchParams.get('search') || '', 80);
    const categoryEscaped = escapeRegex(url.searchParams.get('category') || '', 60);
    const coords = parseValidatedCoordinates(
      url.searchParams.get('lat'),
      url.searchParams.get('lng')
    );
    if (coords.error) {
      return NextResponse.json({ error: coords.error }, { status: 400 });
    }

    const radiusKm = normalizeRadiusKm(url.searchParams.get('radius'), 25, 100);
    const mode = (url.searchParams.get('mode') || 'nearby').toLowerCase();
    const mineOnly = url.searchParams.get('mine') === 'true';
    const { page, limit } = normalizePagination(
      url.searchParams.get('page'),
      url.searchParams.get('limit'),
      30,
      50
    );

    if (url.searchParams.has('all')) {
      return NextResponse.json(
        { error: 'Removed: ?all=true is no longer supported. Use /api/admin/shops.' },
        { status: 403 }
      );
    }

    const session = await getAuthenticatedSession(req);

    if (mineOnly && !session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const query: any = {};
    if (mineOnly && session) {
      query.ownerId = session.userId;
    } else {
      Object.assign(query, PUBLIC_VERIFIED_SHOP_FILTER);
    }

    if (categoryEscaped && categoryEscaped.toLowerCase() !== 'all') {
      query.category = { $regex: new RegExp(`^${categoryEscaped}$`, 'i') };
    }

    if (searchEscaped) {
      query.$or = [
        { businessName: { $regex: searchEscaped, $options: 'i' } },
        { description: { $regex: searchEscaped, $options: 'i' } },
        { category: { $regex: searchEscaped, $options: 'i' } },
        { 'location.city': { $regex: searchEscaped, $options: 'i' } },
      ];
    }

    let shops: any[] = [];
    let total = 0;

    if (!mineOnly && coords.provided && coords.lat !== null && coords.lng !== null) {
      const pipeline: any[] = [
        {
          $geoNear: {
            near: { type: 'Point', coordinates: [coords.lng, coords.lat] },
            distanceField: 'distanceMeters',
            spherical: true,
            query,
            ...(mode === 'nearby' ? { maxDistance: radiusKm * 1000 } : {}),
          },
        },
        {
          $facet: {
            metadata: [{ $count: 'total' }],
            items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          },
        },
      ];
      const [resAgg] = await ShopModel.aggregate(pipeline);
      total = resAgg?.metadata?.[0]?.total || 0;
      shops = (resAgg?.items || []).map((s: any) => ({
        ...s,
        distanceKm:
          typeof s.distanceMeters === 'number'
            ? Math.round((s.distanceMeters / 1000) * 100) / 100
            : undefined,
      }));
    } else {
      total = await ShopModel.countDocuments(query);
      shops = await ShopModel.find(query)
        .sort({ createdAt: -1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();
    }

    const shopIds = shops.map((s: any) => s._id.toString());
    const productCountsRaw: any[] =
      shopIds.length > 0
        ? await ProductModel.aggregate([
            {
              $match: {
                shopId: { $in: shopIds },
                isArchived: { $ne: true },
                availability: { $ne: 'UNAVAILABLE' },
              },
            },
            { $group: { _id: '$shopId', count: { $sum: 1 } } },
          ])
        : [];
    const countMap = new Map<string, number>(
      productCountsRaw.map((c: any) => [String(c._id), Number(c.count || 0)])
    );

    const results = shops.map((shop: any) => {
      const sid = shop._id.toString();
      const productCount = countMap.get(sid) ?? 0;
      const isAdminOrOwner =
        session?.activeRole === 'ADMIN' || (session && shop.ownerId === session.userId);
      return (
        isAdminOrOwner
          ? toOwnerOrAdminShopDTO({ ...shop, productCount })
          : toPublicShopDTO({ ...shop, productCount })
      )!;
    });

    return NextResponse.json(
      {
        success: true,
        total,
        count: results.length,
        page,
        limit,
        distanceIsEstimate: !mineOnly && coords.provided,
        shops: results,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Get shops error:', err);
    return NextResponse.json({ error: 'Failed to fetch shops' }, { status: 500 });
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
      rejectStoreSelection: true,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const parsed = shopRegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid shop data' },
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
      verificationStatus: 'DRAFT',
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
    console.error('Create shop error:', err);
    return NextResponse.json({ error: 'Failed to create shop' }, { status: 500 });
  }
}
