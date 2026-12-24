import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { MasterProductModel } from '@/models/MasterProduct';
import { ProductModel } from '@/models/Product';
import { expandBilingualSearchTokens } from '@/lib/bilingualSearch';
import { isSafeAttributeKey } from '@/lib/catalog/attributeEngine';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    await connectDB();
    const auth = await authorizeBusinessStoreAccess(req, session, {
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (auth.errorResponse || !auth.shop) {
      return auth.errorResponse || NextResponse.json({ error: 'Store access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const categoryId = (searchParams.get('categoryId') || '').trim();
    const brand = (searchParams.get('brand') || '').trim();
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 30)));

    const filter: Record<string, any> = { verificationStatus: 'VERIFIED' };
    if (categoryId) filter.categoryId = categoryId;
    if (brand) filter.brand = { $regex: brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

    // Bounded dynamic attribute filters (attr_<key>=<val>, max 5)
    let attrCount = 0;
    for (const [k, v] of searchParams.entries()) {
      if (!k.startsWith('attr_') || !v.trim()) continue;
      if (attrCount >= 5) break;
      const attrKey = k.slice(5).toLowerCase();
      if (!isSafeAttributeKey(attrKey)) continue;
      const numVal = Number(v);
      filter[`attributes.${attrKey}`] = Number.isFinite(numVal) && v.trim() !== '' && /^\d+(\.\d+)?$/.test(v.trim())
        ? numVal
        : { $regex: `^${v.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' };
      attrCount++;
    }

    if (q) {
      const tokens = expandBilingualSearchTokens(q);
      const regexes = tokens.map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
      filter.$or = [
        { nameEn: { $in: regexes } },
        { nameKn: { $in: regexes } },
        { brand: { $in: regexes } },
        { categoryName: { $in: regexes } },
        { barcode: { $in: regexes } },
        { searchAliases: { $in: regexes } },
        { transliterationAliases: { $in: regexes } },
      ];
    }

    const [total, items, shopListings] = await Promise.all([
      MasterProductModel.countDocuments(filter),
      MasterProductModel.find(filter)
        .sort({ nameEn: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ProductModel.find({
        shopId: auth.shop._id,
        masterProductId: { $exists: true, $ne: '' },
        isArchived: { $ne: true },
      })
        .select('_id masterProductId price pricePaise stock isDraft availability')
        .lean(),
    ]);

    const listingMap = new Map<string, any>();
    for (const l of shopListings as any[]) {
      if (l.masterProductId) listingMap.set(l.masterProductId, l);
    }

    const data = (items as any[]).map((m) => {
      const existing = listingMap.get(m.masterProductId);
      return {
        masterProductId: m.masterProductId,
        nameEn: m.nameEn,
        nameKn: m.nameKn,
        descriptionEn: m.descriptionEn,
        descriptionKn: m.descriptionKn,
        brand: m.brand,
        categoryId: m.categoryId,
        categoryName: m.categoryName,
        subcategory: m.subcategory,
        variant: m.variant,
        packageSize: m.packageSize,
        unit: m.unit,
        barcode: m.barcode,
        images: m.images || [],
        attributes: m.attributes || {},
        productFamilyId: m.productFamilyId || '',
        verifiedMrpPaise: m.verifiedMrpPaise,
        alreadyListed: Boolean(existing),
        existingProduct: existing
          ? {
              _id: String(existing._id),
              price: existing.price,
              pricePaise: existing.pricePaise,
              stock: existing.stock,
              isDraft: Boolean(existing.isDraft),
              availability: existing.availability,
            }
          : null,
      };
    });

    return NextResponse.json({
      items: data,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to browse master catalog' }, { status: 500 });
  }
}
