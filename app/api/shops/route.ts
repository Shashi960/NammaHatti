import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { shopRegisterSchema } from '@/schemas/index';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';
import { createLocation } from '@/types/location';
import { haversineDistanceKm } from '@/services/MapService';
import { toOwnerOrAdminShopDTO, toPublicShopDTO } from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const url = new URL(req.url);
    const search = url.searchParams.get('search') || '';
    const category = url.searchParams.get('category') || '';
    const latStr = url.searchParams.get('lat');
    const lngStr = url.searchParams.get('lng');
    const radiusKm = parseFloat(url.searchParams.get('radius') || '25');
    const mineOnly = url.searchParams.get('mine') === 'true';

    if (url.searchParams.has('all')) {
      return NextResponse.json(
        { error: 'Removed: ?all=true is no longer supported. Use /api/admin/shops.' },
        { status: 403 }
      );
    }

    const session = mineOnly ? await getAuthenticatedSession(req) : await getAuthenticatedSession(req);

    if (mineOnly && !session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const query: any = {};
    if (mineOnly && session) {
      query.ownerId = session.userId;
    } else {
      Object.assign(query, PUBLIC_VERIFIED_SHOP_FILTER);
    }

    if (category && category !== 'all') {
      query.category = { $regex: new RegExp(`^${category}$`, 'i') };
    }

    if (search) {
      query.$or = [
        { businessName: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { 'location.city': { $regex: search, $options: 'i' } },
      ];
    }

    const shops: any[] = await ShopModel.find(query).lean();

    const userLat = latStr ? parseFloat(latStr) : null;
    const userLng = lngStr ? parseFloat(lngStr) : null;

    const shopsWithDetails = await Promise.all(
      shops.map(async (shop: any) => {
        const productCount = await ProductModel.countDocuments({
          shopId: shop._id.toString(),
          availability: { $ne: 'UNAVAILABLE' },
        });

        let distanceKm: number | null = null;
        if (userLat !== null && userLng !== null && shop.location?.latitude && shop.location?.longitude) {
          distanceKm = haversineDistanceKm(
            userLat,
            userLng,
            shop.location.latitude,
            shop.location.longitude
          );
        }

        const isAdminOrOwner =
          session?.role === 'ADMIN' || (session && shop.ownerId === session.userId);
        const dto = isAdminOrOwner
          ? toOwnerOrAdminShopDTO({ ...shop, productCount, distanceKm })
          : toPublicShopDTO({ ...shop, productCount, distanceKm });

        return dto!;
      })
    );

    let results = shopsWithDetails;
    if (userLat !== null && userLng !== null) {
      results = results.filter((s) => s.distanceKm == null || s.distanceKm <= radiusKm);
      results.sort((a, b) => (a.distanceKm || 0) - (b.distanceKm || 0));
    }

    return NextResponse.json({ success: true, count: results.length, shops: results });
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
