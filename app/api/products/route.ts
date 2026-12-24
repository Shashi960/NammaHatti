import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { ProductModel } from '@/models/Product';
import { CategoryAttributeModel } from '@/models/CategoryAttribute';
import { validateProductAttributes } from '@/lib/catalog/attributeEngine';
import { ShopModel } from '@/models/Shop';
import { productSchema } from '@/schemas/index';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { isStorePubliclyOrderable, PUBLIC_VERIFIED_SHOP_FILTER } from '@/lib/shopVerification';
import {
  escapeRegex,
  hasValidShopCoordinates,
  normalizePagination,
  normalizeRadiusKm,
  parseValidatedCoordinates,
} from '@/lib/geospatial';
import { evaluateProductDeliveryEligibility } from '@/lib/deliveryEligibility';
import { haversineDistanceKm } from '@/services/MapService';
import { toProductDTO, toPublicShopDTO } from '@/lib/dto';
import { expandBilingualSearchTokens } from '@/lib/bilingualSearch';
import { isSafeAttributeKey } from '@/lib/catalog/attributeEngine';

export const dynamic = 'force-dynamic';

type DiscoverySort = 'relevance' | 'nearest' | 'price_asc' | 'price_desc' | 'rating';
const ALLOWED_SORTS = new Set<DiscoverySort>([
  'relevance',
  'nearest',
  'price_asc',
  'price_desc',
  'rating',
]);

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const url = new URL(req.url);
    const searchRaw = url.searchParams.get('search') || url.searchParams.get('q') || '';
    const searchEscaped = escapeRegex(searchRaw, 80);
    const categoryId = (url.searchParams.get('categoryId') || '').trim();
    const brandRaw = (url.searchParams.get('brand') || '').trim();
    const brandEscaped = escapeRegex(brandRaw, 80);
    const shopId = (url.searchParams.get('shopId') || url.searchParams.get('storeId') || '').trim();
    const includeArchived = url.searchParams.get('includeArchived') === 'true';
    const availability = (url.searchParams.get('availability') || '').trim();
    const inStockOnly = url.searchParams.get('inStockOnly') === 'true';
    const discountOnly = url.searchParams.get('discountOnly') === 'true';

    const minPriceParam = url.searchParams.get('minPrice');
    const maxPriceParam = url.searchParams.get('maxPrice');
    const minPrice =
      minPriceParam !== null && minPriceParam !== '' && Number.isFinite(Number(minPriceParam))
        ? Math.max(0, Number(minPriceParam))
        : null;
    const maxPrice =
      maxPriceParam !== null && maxPriceParam !== '' && Number.isFinite(Number(maxPriceParam))
        ? Math.max(0, Number(maxPriceParam))
        : null;

    const coords = parseValidatedCoordinates(
      url.searchParams.get('lat'),
      url.searchParams.get('lng')
    );
    if (coords.error) {
      return NextResponse.json({ error: coords.error }, { status: 400 });
    }

    const modeParam = (url.searchParams.get('mode') || '').trim().toLowerCase();
    const mode: 'nearby' | 'all' =
      modeParam === 'all' ? 'all' : modeParam === 'nearby' ? 'nearby' : coords.provided ? 'nearby' : 'all';

    const radiusKm = normalizeRadiusKm(url.searchParams.get('radius'), 15, 100);
    const sortParam = (url.searchParams.get('sort') || 'relevance').trim() as DiscoverySort;
    const sortBy: DiscoverySort = ALLOWED_SORTS.has(sortParam) ? sortParam : 'relevance';
    const { page, limit } = normalizePagination(
      url.searchParams.get('page'),
      url.searchParams.get('limit'),
      24,
      50
    );

    const shopMap = new Map<string, any>();
    const shopDistanceMetersMap = new Map<string, number>();
    let eligibleShopIds: string[] = [];
    let forceArchiveFilter = true;

    if (shopId) {
      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return NextResponse.json({
          success: true,
          total: 0,
          page,
          limit,
          totalPages: 0,
          mode,
          radiusKm,
          distanceIsEstimate: coords.provided,
          products: [],
          availableBrands: [],
        });
      }

      const requestedShop: any = await ShopModel.findById(shopId).lean();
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
          totalPages: 0,
          mode,
          radiusKm,
          distanceIsEstimate: coords.provided,
          products: [],
          availableBrands: [],
        });
      }

      if (includeArchived && isAdminOrOwner) {
        forceArchiveFilter = false;
      }

      let distKm: number | null = null;
      if (coords.provided && coords.lat !== null && coords.lng !== null && hasValidShopCoordinates(requestedShop)) {
        distKm = haversineDistanceKm(
          coords.lat,
          coords.lng,
          requestedShop.location.latitude,
          requestedShop.location.longitude
        );
        if (mode === 'nearby' && distKm > radiusKm) {
          return NextResponse.json({
            success: true,
            total: 0,
            page,
            limit,
            totalPages: 0,
            mode,
            radiusKm,
            distanceIsEstimate: true,
            products: [],
            availableBrands: [],
          });
        }
        shopDistanceMetersMap.set(shopId, Math.round(distKm * 1000));
      }

      shopMap.set(shopId, requestedShop);
      eligibleShopIds = [shopId];
    } else if (coords.provided && coords.lat !== null && coords.lng !== null) {
      // Indexed MongoDB $geoNear on verified shops using 2dsphere index BEFORE product pagination
      const geoNearStage: any = {
        $geoNear: {
          near: { type: 'Point', coordinates: [coords.lng, coords.lat] },
          distanceField: 'distanceMeters',
          spherical: true,
          query: PUBLIC_VERIFIED_SHOP_FILTER,
          ...(mode === 'nearby' ? { maxDistance: radiusKm * 1000 } : {}),
        },
      };

      const geoShops: any[] = await ShopModel.aggregate([geoNearStage]);
      for (const s of geoShops) {
        const sid = s._id.toString();
        shopMap.set(sid, s);
        if (typeof s.distanceMeters === 'number' && Number.isFinite(s.distanceMeters)) {
          shopDistanceMetersMap.set(sid, s.distanceMeters);
        }
        eligibleShopIds.push(sid);
      }

      // In 'all' mode, safely include verified shops missing valid GeoJSON coordinates without fabricating distance
      if (mode === 'all') {
        const unlocatedShops: any[] = await ShopModel.find({
          ...PUBLIC_VERIFIED_SHOP_FILTER,
          'location.geoJSON.coordinates.0': { $exists: false },
        }).lean();
        for (const s of unlocatedShops) {
          const sid = s._id.toString();
          if (!shopMap.has(sid)) {
            shopMap.set(sid, s);
            eligibleShopIds.push(sid);
          }
        }
      }
    } else {
      const verifiedShops: any[] = await ShopModel.find(PUBLIC_VERIFIED_SHOP_FILTER).lean();
      for (const s of verifiedShops) {
        const sid = s._id.toString();
        shopMap.set(sid, s);
        eligibleShopIds.push(sid);
      }
    }

    if (eligibleShopIds.length === 0) {
      return NextResponse.json(
        {
          success: true,
          total: 0,
          page,
          limit,
          totalPages: 0,
          mode,
          radiusKm,
          distanceIsEstimate: coords.provided,
          products: [],
          availableBrands: [],
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Build DB-level product filter pipeline
    const baseMatch: Record<string, any> = {
      shopId: { $in: eligibleShopIds },
    };
    if (forceArchiveFilter) {
      baseMatch.isArchived = { $ne: true };
      baseMatch.isDraft = { $ne: true };
    }
    if (categoryId && categoryId !== 'all') {
      baseMatch.categoryId = categoryId;
    }

    // Bounded customer category-specific attribute filters (attr_<key>=<val>, max 5)
    let custAttrCount = 0;
    for (const [k, v] of url.searchParams.entries()) {
      if (!k.startsWith('attr_') || !v.trim()) continue;
      if (custAttrCount >= 5) break;
      const attrKey = k.slice(5).toLowerCase();
      if (!isSafeAttributeKey(attrKey)) continue;
      const valTrim = v.trim();
      baseMatch[`attributes.${attrKey}`] = /^\d+(\.\d+)?$/.test(valTrim)
        ? Number(valTrim)
        : { $regex: `^${escapeRegex(valTrim, 80)}$`, $options: 'i' };
      custAttrCount++;
    }
    if (brandEscaped && brandRaw.toLowerCase() !== 'all') {
      baseMatch.brand = { $regex: `^${brandEscaped}$`, $options: 'i' };
    }
    if (inStockOnly) {
      baseMatch.stock = { $gt: 0 };
      baseMatch.availability = { $in: ['IN_STOCK', 'LOW_STOCK'] };
    } else if (availability && availability !== 'all') {
      baseMatch.availability = availability;
    } else if (forceArchiveFilter) {
      baseMatch.availability = { $ne: 'UNAVAILABLE' };
    }

    if (searchEscaped) {
      const tokens = expandBilingualSearchTokens(searchRaw);
      const tokenRegexes = (tokens.length > 0 ? tokens : [searchRaw]).map((t) => ({
        $regex: escapeRegex(t, 80),
        $options: 'i',
      }));
      baseMatch.$or = tokenRegexes.flatMap((rx) => [
        { name: rx },
        { nameEn: rx },
        { nameKn: rx },
        { brand: rx },
        { description: rx },
        { descriptionKn: rx },
        { variant: rx },
        { sku: rx },
        { categoryName: rx },
        { searchAliases: rx },
        { transliterationAliases: rx },
      ]);
    }

    const distBranches = Array.from(shopDistanceMetersMap.entries()).map(([sid, meters]) => ({
      case: { $eq: ['$shopId', sid] },
      then: meters,
    }));

    const ratingBranches = Array.from(shopMap.entries()).map(([sid, s]) => ({
      case: { $eq: ['$shopId', sid] },
      then: typeof s.rating === 'number' && (s.reviewCount || 0) > 0 ? s.rating : -1,
    }));

    const addFieldsStage: Record<string, any> = {
      hasValidDiscount: {
        $and: [
          { $gt: [{ $ifNull: ['$discountPrice', 0] }, 0] },
          { $lt: ['$discountPrice', '$price'] },
        ],
      },
      effectivePrice: {
        $cond: [
          {
            $and: [
              { $gt: [{ $ifNull: ['$discountPrice', 0] }, 0] },
              { $lt: ['$discountPrice', '$price'] },
            ],
          },
          '$discountPrice',
          '$price',
        ],
      },
      shopDistanceMeters:
        distBranches.length > 0
          ? {
              $switch: {
                branches: distBranches,
                default: 999999999,
              },
            }
          : 999999999,
      shopRatingSort:
        ratingBranches.length > 0
          ? {
              $switch: {
                branches: ratingBranches,
                default: -1,
              },
            }
          : -1,
      nameMatchScore: searchEscaped
        ? {
            $cond: [
              { $regexMatch: { input: '$name', regex: `^${searchEscaped}`, options: 'i' } },
              2,
              {
                $cond: [
                  { $regexMatch: { input: '$name', regex: searchEscaped, options: 'i' } },
                  1,
                  0,
                ],
              },
            ],
          }
        : 0,
    };

    const postComputedMatch: Record<string, any> = {};
    if (discountOnly) {
      postComputedMatch.hasValidDiscount = true;
    }
    if (minPrice !== null || maxPrice !== null) {
      postComputedMatch.effectivePrice = {};
      if (minPrice !== null) postComputedMatch.effectivePrice.$gte = minPrice;
      if (maxPrice !== null) postComputedMatch.effectivePrice.$lte = maxPrice;
    }

    let sortStage: Record<string, 1 | -1>;
    switch (sortBy) {
      case 'nearest':
        sortStage = coords.provided
          ? { shopDistanceMeters: 1, effectivePrice: 1, createdAt: -1, _id: 1 }
          : { createdAt: -1, _id: 1 };
        break;
      case 'price_asc':
        sortStage = { effectivePrice: 1, shopDistanceMeters: 1, _id: 1 };
        break;
      case 'price_desc':
        sortStage = { effectivePrice: -1, shopDistanceMeters: 1, _id: 1 };
        break;
      case 'rating':
        sortStage = { shopRatingSort: -1, shopDistanceMeters: 1, createdAt: -1, _id: 1 };
        break;
      case 'relevance':
      default:
        sortStage = searchEscaped
          ? { nameMatchScore: -1, shopDistanceMeters: 1, effectivePrice: 1, _id: 1 }
          : coords.provided
          ? { shopDistanceMeters: 1, createdAt: -1, _id: 1 }
          : { createdAt: -1, _id: 1 };
        break;
    }

    const pipeline: any[] = [
      { $match: baseMatch },
      { $addFields: addFieldsStage },
      ...(Object.keys(postComputedMatch).length > 0 ? [{ $match: postComputedMatch }] : []),
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          brands: [
            { $match: { brand: { $nin: ['', null] } } },
            { $group: { _id: '$brand' } },
            { $sort: { _id: 1 } },
            { $limit: 40 },
          ],
          items: [
            { $sort: sortStage },
            { $skip: (page - 1) * limit },
            { $limit: limit },
          ],
        },
      },
    ];

    const [aggResult] = await ProductModel.aggregate(pipeline);
    const totalCount = aggResult?.metadata?.[0]?.total || 0;
    const rawProducts: any[] = aggResult?.items || [];
    const availableBrands: string[] = (aggResult?.brands || []).map((b: any) => String(b._id));

    const productsWithShop = rawProducts.map((p: any) => {
      const shop = shopMap.get(p.shopId);
      const meters = shopDistanceMetersMap.get(p.shopId);
      const distanceKm =
        coords.provided && typeof meters === 'number'
          ? Math.round((meters / 1000) * 100) / 100
          : null;

      const publicShop = shop ? toPublicShopDTO({ ...shop, distanceKm }) : null;
      const eligibility = evaluateProductDeliveryEligibility({
        product: p,
        shop,
        hasCoordinates: coords.provided,
        distanceKm,
        nearbyRadiusKm: radiusKm,
      });

      const dto = toProductDTO(p, {
        shopName: shop?.businessName || 'Local Shop',
        shopRating: publicShop?.rating ?? null,
        shop: publicShop,
        distanceKm,
      })!;

      return {
        ...dto,
        distanceIsEstimate: coords.provided && distanceKm !== null,
        deliveryEligibility: eligibility,
      };
    });

    return NextResponse.json(
      {
        success: true,
        total: totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit),
        mode,
        radiusKm,
        distanceIsEstimate: coords.provided,
        availableBrands,
        products: productsWithShop,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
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

    let validatedAttributes: Record<string, unknown> = {};
    if (body?.attributes !== undefined) {
      const defs = await CategoryAttributeModel.find({
        categorySlug: parsed.data.categoryId.toLowerCase(),
        isActive: true,
      }).lean();
      const attrCheck = validateProductAttributes(defs as any[], body.attributes);
      if (!attrCheck.valid) {
        return NextResponse.json(
          { error: attrCheck.errors[0] || 'Invalid category attributes', details: attrCheck.errors },
          { status: 400 }
        );
      }
      validatedAttributes = attrCheck.sanitized;
    }

    const product = await ProductModel.create({
      shopId,
      name: parsed.data.name,
      nameEn: parsed.data.nameEn || parsed.data.name,
      nameKn: parsed.data.nameKn || '',
      brand: parsed.data.brand || '',
      description: parsed.data.description,
      descriptionEn: parsed.data.descriptionEn || parsed.data.description,
      descriptionKn: parsed.data.descriptionKn || '',
      searchAliases: parsed.data.searchAliases || [],
      transliterationAliases: parsed.data.transliterationAliases || [],
      variant: parsed.data.variant || '',
      attributes: validatedAttributes,
      barcode: parsed.data.barcode || '',
      masterProductId: parsed.data.masterProductId || '',
      lowStockThreshold: parsed.data.lowStockThreshold ?? 5,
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
