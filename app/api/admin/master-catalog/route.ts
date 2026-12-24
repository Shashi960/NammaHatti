import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { MasterProductModel } from '@/models/MasterProduct';
import { CategoryAttributeModel } from '@/models/CategoryAttribute';
import { ProductModel } from '@/models/Product';
import { AdminActionModel } from '@/models/AdminAction';
import { validateProductAttributes } from '@/lib/catalog/attributeEngine';
import { expandBilingualSearchTokens, normalizeSearchTerm } from '@/lib/bilingualSearch';
import { escapeRegex, normalizePagination } from '@/lib/geospatial';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

const UNITS = ['g', 'kg', 'ml', 'litre', 'piece', 'packet', 'bottle', 'box', 'dozen', 'bunch'] as const;

const createMasterSchema = z.object({
  nameEn: z.string().trim().min(2).max(160),
  nameKn: z.string().trim().max(160).optional().default(''),
  descriptionEn: z.string().trim().max(2000).optional().default(''),
  descriptionKn: z.string().trim().max(2000).optional().default(''),
  brand: z.string().trim().max(120).optional().default(''),
  categoryId: z.string().trim().min(1).default('grocery'),
  categoryName: z.string().trim().min(1).default('Grocery & Essentials'),
  subcategory: z.string().trim().max(120).optional().default(''),
  variant: z.string().trim().max(80).optional().default(''),
  packageSize: z.string().trim().max(60).optional().default(''),
  unit: z.enum(UNITS).default('piece'),
  barcode: z.string().trim().max(64).optional().default(''),
  images: z.array(z.string().max(500)).max(8).optional().default([]),
  searchAliases: z.array(z.string().max(80)).max(25).optional().default([]),
  transliterationAliases: z.array(z.string().max(80)).max(25).optional().default([]),
  verifiedMrpPaise: z.number().int().min(0).optional(),
  source: z.string().trim().max(120).optional().default('ADMIN_VERIFIED'),
  verificationStatus: z.enum(['DRAFT', 'PENDING_REVIEW', 'VERIFIED', 'ARCHIVED']).optional().default('VERIFIED'),
});

const patchMasterSchema = createMasterSchema.partial().extend({
  masterProductId: z.string().min(4),
  reason: z.string().trim().min(2).max(300).optional().default('Admin master catalog update'),
});

function normKey(v: string | undefined): string {
  return normalizeSearchTerm(v || '').toLowerCase();
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const url = new URL(req.url);
    const searchRaw = url.searchParams.get('search') || url.searchParams.get('q') || '';
    const categoryId = (url.searchParams.get('categoryId') || '').trim();
    const brand = (url.searchParams.get('brand') || '').trim();
    const unit = (url.searchParams.get('unit') || '').trim();
    const status = (url.searchParams.get('verificationStatus') || '').trim();
    const { page, limit } = normalizePagination(url.searchParams.get('page'), url.searchParams.get('limit'), 24, 100);

    const query: Record<string, any> = {};
    if (categoryId && categoryId !== 'all') query.categoryId = categoryId;
    if (brand && brand !== 'all') query.brand = { $regex: `^${escapeRegex(brand, 80)}$`, $options: 'i' };
    if (unit && unit !== 'all') query.unit = unit;
    if (status && status !== 'all') query.verificationStatus = status;

    if (searchRaw.trim()) {
      const tokens = expandBilingualSearchTokens(searchRaw);
      const rxs = (tokens.length > 0 ? tokens : [searchRaw]).map((t) => ({
        $regex: escapeRegex(t, 80),
        $options: 'i',
      }));
      query.$or = rxs.flatMap((rx) => [
        { nameEn: rx },
        { nameKn: rx },
        { brand: rx },
        { variant: rx },
        { packageSize: rx },
        { barcode: rx },
        { searchAliases: rx },
        { transliterationAliases: rx },
      ]);
    }

    const [total, items, verifiedCount, pendingCount, draftCount]: [number, any[], number, number, number] =
      await Promise.all([
        MasterProductModel.countDocuments(query),
        MasterProductModel.find(query)
          .sort({ updatedAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        MasterProductModel.countDocuments({ verificationStatus: 'VERIFIED' }),
        MasterProductModel.countDocuments({ verificationStatus: 'PENDING_REVIEW' }),
        MasterProductModel.countDocuments({ verificationStatus: 'DRAFT' }),
      ]);

    const mpIds = items.map((m) => m.masterProductId);
    const shopCountsAgg: any[] = mpIds.length
      ? await ProductModel.aggregate([
          { $match: { masterProductId: { $in: mpIds }, isArchived: { $ne: true } } },
          { $group: { _id: '$masterProductId', shopIds: { $addToSet: '$shopId' } } },
        ])
      : [];
    const shopCountMap = new Map(shopCountsAgg.map((r) => [r._id, (r.shopIds || []).length]));

    return NextResponse.json({
      success: true,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      counts: { verified: verifiedCount, pendingReview: pendingCount, draft: draftCount },
      items: items.map((m) => ({
        ...m,
        shopCount: shopCountMap.get(m.masterProductId) || 0,
      })),
    });
  } catch (err: any) {
    console.error('Master catalog GET error:', err);
    return NextResponse.json({ error: 'Failed to load master catalog' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = createMasterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid master product payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const d = parsed.data;
    const attrDefs = await CategoryAttributeModel.find({
      categorySlug: d.categoryId.toLowerCase(),
      isActive: true,
    }).lean();
    const attrValidation = validateProductAttributes(attrDefs as any[], body?.attributes);
    if (!attrValidation.valid) {
      return NextResponse.json(
        { error: attrValidation.errors[0] || 'Invalid category attributes', details: attrValidation.errors },
        { status: 400 }
      );
    }

    const normalizedName = normKey(d.nameEn);
    const normalizedBrand = normKey(d.brand);
    const normalizedSize = normKey(d.packageSize);
    const effectiveVariant = attrValidation.variantSignature || d.variant;
    const normalizedVariant = normKey(effectiveVariant);

    if (d.barcode) {
      const dupBc = await MasterProductModel.findOne({
        barcode: d.barcode,
        verificationStatus: { $ne: 'ARCHIVED' },
      }).lean();
      if (dupBc) {
        return NextResponse.json(
          { error: `Duplicate barcode "${d.barcode}" already exists in master catalog` },
          { status: 409 }
        );
      }
    }

    const dupId = await MasterProductModel.findOne({
      normalizedName,
      normalizedBrand,
      normalizedSize,
      unit: d.unit,
      normalizedVariant,
      verificationStatus: { $ne: 'ARCHIVED' },
    }).lean();
    if (dupId) {
      return NextResponse.json(
        { error: 'An active master product with the same name, brand, size, unit, and variant already exists' },
        { status: 409 }
      );
    }

    const masterProductId = `MP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const created: any = await MasterProductModel.create({
      ...d,
      masterProductId,
      productFamilyId: typeof body?.productFamilyId === 'string' ? body.productFamilyId.trim() : '',
      attributes: attrValidation.sanitized,
      variantSignature: attrValidation.variantSignature,
      normalizedName,
      normalizedBrand,
      normalizedSize,
      normalizedVariant,
      createdBy: session.userId,
      updatedBy: session.userId,
    });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'MASTER_PRODUCT_CREATE',
      targetType: 'MASTER_PRODUCT',
      targetId: masterProductId,
      reason: `Created master product ${d.nameEn}`,
      details: { verificationStatus: d.verificationStatus, categoryId: d.categoryId },
    });

    return NextResponse.json({ success: true, item: created.toObject() }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: 'Duplicate master product identity or barcode' }, { status: 409 });
    }
    console.error('Master catalog POST error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to create master product' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = patchMasterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const item: any = await MasterProductModel.findOne({ masterProductId: parsed.data.masterProductId });
    if (!item) {
      return NextResponse.json({ error: 'Master product not found' }, { status: 404 });
    }

    const { masterProductId, reason, ...updates } = parsed.data;
    Object.assign(item, updates);
    if (updates.nameEn !== undefined) item.normalizedName = normKey(updates.nameEn);
    if (updates.brand !== undefined) item.normalizedBrand = normKey(updates.brand);
    if (updates.packageSize !== undefined) item.normalizedSize = normKey(updates.packageSize);
    if (updates.variant !== undefined) item.normalizedVariant = normKey(updates.variant);
    item.updatedBy = session.userId;
    await item.save();

    // Propagate shared non-financial metadata (name/Kannada/images) to linked shop listings without touching price/stock
    if (updates.nameEn !== undefined || updates.nameKn !== undefined || updates.images !== undefined) {
      const shopSet: Record<string, any> = {};
      if (updates.nameEn !== undefined) {
        shopSet.name = updates.nameEn;
        shopSet.nameEn = updates.nameEn;
      }
      if (updates.nameKn !== undefined) shopSet.nameKn = updates.nameKn;
      if (updates.images !== undefined && updates.images.length > 0) shopSet.images = updates.images;
      if (Object.keys(shopSet).length > 0) {
        await ProductModel.updateMany({ masterProductId }, { $set: shopSet });
      }
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'MASTER_PRODUCT_UPDATE',
      targetType: 'MASTER_PRODUCT',
      targetId: masterProductId,
      reason,
      details: { updatedFields: Object.keys(updates) },
    });

    return NextResponse.json({ success: true, item: item.toObject() });
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: 'Duplicate master product identity or barcode' }, { status: 409 });
    }
    return NextResponse.json({ error: err?.message || 'Failed to update master product' }, { status: 500 });
  }
}
