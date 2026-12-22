import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProductRequestModel } from '@/models/ProductRequest';
import { ShopModel } from '@/models/Shop';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { productRequestCreateSchema } from '@/schemas/index';
import { PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';
import { notificationService } from '@/services/NotificationService';
import { toProductRequestDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

/**
 * GET /api/product-requests
 * - CUSTOMER: lists own product requests with all shop offers to compare.
 * - SHOP: lists OPEN non-expired requests (explicitly passing `storeId`), masking customer PII
 *   and showing only this store's own offer.
 * - ADMIN: lists requests for moderation/disputes.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER', 'SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const role = session.activeRole;

    if (role === 'CUSTOMER') {
      const docs = await ProductRequestModel.find({ customerId: session.userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      return NextResponse.json({
        success: true,
        requests: docs.map((d: any) => toProductRequestDTO(d, { role: 'CUSTOMER' })),
      });
    }

    if (role === 'SHOP') {
      const storeAccess = await authorizeBusinessStoreAccess(req, session, {
        requireExplicitStore: true,
        allowAdmin: false,
      });
      if (storeAccess.errorResponse) return storeAccess.errorResponse;
      const shop = storeAccess.shop;

      if (shop.verificationStatus !== 'VERIFIED') {
        return NextResponse.json({
          success: true,
          requests: [],
          verificationRequired: true,
        });
      }

      const docs = await ProductRequestModel.find({
        status: { $in: ['OPEN', 'OFFER_SELECTED'] },
        expiresAt: { $gt: new Date() },
      })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

      return NextResponse.json({
        success: true,
        storeId: shop._id.toString(),
        requests: docs.map((d: any) =>
          toProductRequestDTO(d, { role: 'SHOP', shopId: shop._id.toString() })
        ),
      });
    }

    // ADMIN moderation view
    const statusFilter = searchParams.get('status')?.trim();
    const query: Record<string, any> = {};
    if (statusFilter) query.status = statusFilter;
    const docs = await ProductRequestModel.find(query).sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({
      success: true,
      requests: docs.map((d: any) => toProductRequestDTO(d, { role: 'ADMIN' })),
    });
  } catch (err: any) {
    console.error('Get product requests error:', err);
    return NextResponse.json({ error: 'Failed to load product requests' }, { status: 500 });
  }
}

/**
 * POST /api/product-requests
 * Allows a CUSTOMER to request an unavailable product and notifies eligible verified stores.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `prodreq:create:${session.userId}:${getClientIp(req)}`,
      10,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many product requests. Please wait before submitting another.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = productRequestCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid product request payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const d = parsed.data;
    const expiresAt = new Date(Date.now() + d.expiresInDays * 24 * 60 * 60 * 1000);

    const hasCoords =
      typeof d.latitude === 'number' &&
      typeof d.longitude === 'number' &&
      Number.isFinite(d.latitude) &&
      Number.isFinite(d.longitude);

    // Find eligible verified shops (within 35 km when coordinates supplied)
    let eligibleShops: any[] = [];
    if (hasCoords) {
      eligibleShops = await ShopModel.find({
        ...PUBLIC_VERIFIED_SHOP_FILTER,
        'location.geoJSON': {
          $nearSphere: {
            $geometry: { type: 'Point', coordinates: [d.longitude!, d.latitude!] },
            $maxDistance: 35000,
          },
        },
      })
        .select('_id ownerId businessName')
        .limit(20)
        .lean();
    } else {
      eligibleShops = await ShopModel.find(PUBLIC_VERIFIED_SHOP_FILTER)
        .select('_id ownerId businessName')
        .limit(20)
        .lean();
    }

    const created = await ProductRequestModel.create({
      customerId: session.userId,
      customerLocality: d.approximateLocality,
      ...(hasCoords
        ? {
            localityGeoJSON: {
              type: 'Point',
              // GeoJSON [longitude, latitude] order
              coordinates: [d.longitude!, d.latitude!],
            },
          }
        : {}),
      productName: d.productName,
      category: d.category,
      requiredQuantity: d.requiredQuantity,
      unit: d.unit,
      brand: d.brand,
      referenceImageUrl: d.referenceImageUrl,
      description: d.description,
      status: 'OPEN',
      expiresAt,
      offers: [],
      notifiedShopIds: eligibleShops.map((s) => s._id.toString()),
    });

    // Notify verified shop owners without exposing customer PII
    const notifiedOwners = new Set<string>();
    for (const shop of eligibleShops) {
      const ownerId = String(shop.ownerId || '');
      if (!ownerId || notifiedOwners.has(ownerId)) continue;
      notifiedOwners.add(ownerId);
      await notificationService.notify({
        userId: ownerId,
        title: 'New Product Request Nearby',
        message: `A customer near ${d.approximateLocality} requested "${d.productName}" (Qty: ${d.requiredQuantity} ${d.unit}). Respond with availability and price.`,
        type: 'PRODUCT_REQUEST_NEW',
        entityType: 'PRODUCT_REQUEST',
        entityId: created._id.toString(),
        dedupeKey: `prodreq:new:${created._id.toString()}:${ownerId}`,
      });
    }

    return NextResponse.json(
      {
        success: true,
        request: toProductRequestDTO(created.toObject(), { role: 'CUSTOMER' }),
        notifiedShopsCount: eligibleShops.length,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Create product request error:', err);
    return NextResponse.json({ error: 'Failed to create product request' }, { status: 500 });
  }
}
