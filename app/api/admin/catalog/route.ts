import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { AdminActionModel } from '@/models/AdminAction';
import { notificationService } from '@/services/NotificationService';
import { toProductDTO } from '@/lib/dto';
import { verifyCsrfOrigin } from '@/lib/security';
import { escapeRegex } from '@/lib/geospatial';

export const dynamic = 'force-dynamic';

const adminCreateProductSchema = z.object({
  shopId: z.string().min(12),
  name: z.string().min(2).max(160),
  nameEn: z.string().max(160).optional(),
  nameKn: z.string().max(160).optional(),
  description: z.string().max(2000).optional().default(''),
  descriptionKn: z.string().max(2000).optional().default(''),
  categoryId: z.string().min(1).default('grocery'),
  categoryName: z.string().min(1).default('Grocery & Essentials'),
  brand: z.string().max(120).optional().default(''),
  unit: z.string().max(40).optional().default('piece'),
  variant: z.string().max(80).optional().default(''),
  price: z.number().min(0.01),
  stock: z.number().int().min(0).default(0),
  images: z.array(z.string().max(500)).max(8).optional().default([]),
  searchAliases: z.array(z.string().max(80)).max(20).optional().default([]),
  transliterationAliases: z.array(z.string().max(80)).max(20).optional().default([]),
  barcode: z.string().max(64).optional().default(''),
  reason: z.string().trim().min(3, 'Reason for admin-assisted catalog action is required').max(300),
  shopAuthorizationRef: z.string().trim().min(3, 'Shop authorization reference is required for initial price/stock'),
});

const adminPatchProductSchema = z.object({
  productId: z.string().min(12),
  name: z.string().min(2).max(160).optional(),
  nameEn: z.string().max(160).optional(),
  nameKn: z.string().max(160).optional(),
  description: z.string().max(2000).optional(),
  descriptionKn: z.string().max(2000).optional(),
  categoryId: z.string().min(1).optional(),
  categoryName: z.string().min(1).optional(),
  brand: z.string().max(120).optional(),
  unit: z.string().max(40).optional(),
  variant: z.string().max(80).optional(),
  images: z.array(z.string().max(500)).max(8).optional(),
  searchAliases: z.array(z.string().max(80)).max(20).optional(),
  transliterationAliases: z.array(z.string().max(80)).max(20).optional(),
  barcode: z.string().max(64).optional(),
  isArchived: z.boolean().optional(),
  price: z.number().min(0.01).optional(),
  stock: z.number().int().min(0).optional(),
  reason: z.string().trim().min(3, 'Reason for modification is required').max(300),
  shopAuthorizationRef: z.string().trim().max(120).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const url = new URL(req.url);
    const shopId = (url.searchParams.get('shopId') || '').trim();
    const search = escapeRegex(url.searchParams.get('search') || '', 80);

    const shops: any[] = await ShopModel.find({})
      .select('businessName category verificationStatus address ownerId')
      .sort({ businessName: 1 })
      .limit(100)
      .lean();

    let products: any[] = [];
    if (shopId && mongoose.Types.ObjectId.isValid(shopId)) {
      const q: Record<string, any> = { shopId };
      if (search) {
        q.$or = [
          { name: { $regex: search, $options: 'i' } },
          { nameKn: { $regex: search, $options: 'i' } },
          { brand: { $regex: search, $options: 'i' } },
        ];
      }
      const docs: any[] = await ProductModel.find(q).sort({ createdAt: -1 }).limit(100).lean();
      products = docs.map((p) => toProductDTO(p));
    }

    return NextResponse.json({
      success: true,
      shops: shops.map((s) => ({
        _id: s._id.toString(),
        businessName: s.businessName,
        category: s.category,
        verificationStatus: s.verificationStatus,
        address: s.address,
      })),
      products,
    });
  } catch (err: any) {
    console.error('Admin catalog GET error:', err);
    return NextResponse.json({ error: 'Failed to load catalog' }, { status: 500 });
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
    const parsed = adminCreateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid product payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const shop: any = await ShopModel.findById(parsed.data.shopId).lean();
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      const createdDocs: any[] = await ProductModel.create(
        [
          {
            shopId: parsed.data.shopId,
            name: parsed.data.name,
            nameEn: parsed.data.nameEn || parsed.data.name,
            nameKn: parsed.data.nameKn || '',
            description: parsed.data.description,
            descriptionEn: parsed.data.description,
            descriptionKn: parsed.data.descriptionKn || '',
            categoryId: parsed.data.categoryId,
            categoryName: parsed.data.categoryName,
            brand: parsed.data.brand,
            unit: parsed.data.unit,
            variant: parsed.data.variant,
            price: parsed.data.price,
            stock: parsed.data.stock,
            availability: parsed.data.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
            images: parsed.data.images,
            searchAliases: parsed.data.searchAliases,
            transliterationAliases: parsed.data.transliterationAliases,
            barcode: parsed.data.barcode,
          },
        ],
        opt
      );
      const prod = createdDocs[0];

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: session.activeRole || 'ADMIN',
            action: 'ADMIN_CATALOG_CREATE',
            targetType: 'PRODUCT',
            targetId: prod._id.toString(),
            reason: parsed.data.reason,
            details: {
              shopId: parsed.data.shopId,
              shopAuthorizationRef: parsed.data.shopAuthorizationRef,
              newValues: { name: prod.name, nameKn: prod.nameKn, price: prod.price, stock: prod.stock },
            },
          },
        ],
        opt
      );

      return prod.toObject();
    });

    if (shop.ownerId) {
      await notificationService.notify({
        userId: shop.ownerId,
        roleScope: 'SHOP',
        title: 'Admin Added Catalog Product',
        message: `Admin added "${result.name}" to ${shop.businessName} (${parsed.data.reason}).`,
        type: 'ORDER_READY',
        entityType: 'SHOP',
        entityId: parsed.data.shopId,
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, product: toProductDTO(result) }, { status: 201 });
  } catch (err: any) {
    console.error('Admin catalog POST error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to add product' }, { status: 500 });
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
    const parsed = adminPatchProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload' },
        { status: 400 }
      );
    }

    // Price and stock edits require explicit shop authorization reference
    if (
      (parsed.data.price !== undefined || parsed.data.stock !== undefined) &&
      (!parsed.data.shopAuthorizationRef || parsed.data.shopAuthorizationRef.length < 3)
    ) {
      return NextResponse.json(
        {
          error:
            'Unauthorized financial modification: explicit shopAuthorizationRef is required to alter shop selling price or stock.',
        },
        { status: 403 }
      );
    }

    await connectDB();
    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      const prod: any = await ProductModel.findById(parsed.data.productId, null, opt);
      if (!prod) {
        throw new Error('Product not found');
      }

      const previousValues: Record<string, any> = {};
      const newValues: Record<string, any> = {};

      const editableFields = [
        'name',
        'nameEn',
        'nameKn',
        'description',
        'descriptionKn',
        'categoryId',
        'categoryName',
        'brand',
        'unit',
        'variant',
        'images',
        'searchAliases',
        'transliterationAliases',
        'barcode',
        'isArchived',
        'price',
        'stock',
      ] as const;

      for (const f of editableFields) {
        const val = (parsed.data as any)[f];
        if (val !== undefined) {
          previousValues[f] = prod[f];
          prod[f] = val;
          newValues[f] = val;
        }
      }
      if (parsed.data.isArchived === true && !prod.archivedAt) {
        prod.archivedAt = new Date();
      }
      if (parsed.data.stock !== undefined) {
        prod.availability = parsed.data.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK';
      }
      await prod.save(opt);

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: session.activeRole || 'ADMIN',
            action: 'ADMIN_CATALOG_UPDATE',
            targetType: 'PRODUCT',
            targetId: prod._id.toString(),
            reason: parsed.data.reason,
            details: {
              shopId: prod.shopId,
              shopAuthorizationRef: parsed.data.shopAuthorizationRef || '',
              previousValues,
              newValues,
            },
          },
        ],
        opt
      );

      return prod.toObject();
    });

    const shop: any = await ShopModel.findById(result.shopId).select('ownerId businessName').lean();
    if (shop?.ownerId) {
      await notificationService.notify({
        userId: shop.ownerId,
        roleScope: 'SHOP',
        title: 'Admin Updated Catalog Product',
        message: `Admin updated "${result.name}" in ${shop.businessName} (${parsed.data.reason}).`,
        type: 'ORDER_READY',
        entityType: 'SHOP',
        entityId: result.shopId,
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, product: toProductDTO(result) });
  } catch (err: any) {
    const status = err?.message === 'Product not found' ? 404 : 500;
    return NextResponse.json({ error: err?.message || 'Failed to update product' }, { status });
  }
}
