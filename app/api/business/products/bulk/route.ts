import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ProductModel } from '@/models/Product';
import { AdminActionModel } from '@/models/AdminAction';
import { escapeCsvCell } from '@/lib/bilingualSearch';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

const MAX_BULK_ROWS = 200;

const bulkRowSchema = z.object({
  name: z.string().trim().min(2, 'English product name is required').max(160),
  nameKn: z.string().trim().max(160).optional().default(''),
  categoryId: z.string().trim().min(1).default('grocery'),
  categoryName: z.string().trim().min(1).default('Grocery & Essentials'),
  brand: z.string().trim().max(120).optional().default(''),
  unit: z.string().trim().min(1).max(40).default('piece'),
  variant: z.string().trim().max(80).optional().default(''),
  price: z.number().min(0.01, 'Price must be > 0'),
  stock: z.number().int().min(0, 'Stock must be >= 0'),
  description: z.string().trim().max(2000).optional().default(''),
  searchAliases: z.array(z.string().trim().max(80)).max(20).optional().default([]),
  barcode: z.string().trim().max(64).optional().default(''),
});

const bulkImportSchema = z.object({
  storeId: z.string().optional(),
  mode: z.enum(['preview', 'import']).default('preview'),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  rows: z.array(z.any()).min(1, 'At least 1 row required').max(MAX_BULK_ROWS, `Maximum ${MAX_BULK_ROWS} rows per upload`),
});

/**
 * GET /api/business/products/bulk
 * Downloads a formula-injection-safe CSV template for bulk product upload.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const headers = [
    'English Name',
    'Kannada Name',
    'Category',
    'Brand',
    'Unit',
    'Variant',
    'Price',
    'Stock',
    'Description',
    'Search Aliases',
    'Barcode',
  ];
  const sampleRow = [
    'Sona Masoori Rice',
    'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    'grocery',
    'Local Harvest',
    'kg',
    '5 kg bag',
    280,
    25,
    'Unpolished local rice',
    'akki;rice;ಅಕ್ಕಿ',
    '',
  ];

  const csv = [
    headers.map(escapeCsvCell).join(','),
    sampleRow.map(escapeCsvCell).join(','),
  ].join('\r\n');

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="nammapete-product-template.csv"',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/**
 * POST /api/business/products/bulk
 * Validates CSV rows (preview mode) or imports new products atomically without overwriting existing prices/stock.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = bulkImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid bulk upload payload' },
        { status: 400 }
      );
    }

    await connectDB();
    let targetShopId = (parsed.data.storeId || '').trim();
    if (session.activeRole === 'SHOP') {
      const storeAccess = await authorizeBusinessStoreAccess(req, session, { body });
      if (storeAccess.errorResponse) return storeAccess.errorResponse;
      targetShopId = storeAccess.shop._id.toString();
    } else if (!targetShopId) {
      return NextResponse.json({ error: 'storeId is required' }, { status: 400 });
    }

    // Check idempotency key for import
    if (parsed.data.mode === 'import' && parsed.data.idempotencyKey) {
      const existingAction: any = await AdminActionModel.findOne({
        action: 'BULK_PRODUCT_IMPORT',
        targetId: targetShopId,
        'details.idempotencyKey': parsed.data.idempotencyKey,
      }).lean();
      if (existingAction) {
        return NextResponse.json({
          success: true,
          idempotentReplay: true,
          summary: existingAction.details?.summary || { created: 0, skippedDuplicates: 0, invalid: 0 },
        });
      }
    }

    const existingProducts: any[] = await ProductModel.find({ shopId: targetShopId })
      .select('name barcode')
      .lean();
    const existingNames = new Set(existingProducts.map((p) => String(p.name || '').trim().toLowerCase()));
    const existingBarcodes = new Set(
      existingProducts.map((p) => String(p.barcode || '').trim()).filter(Boolean)
    );

    const seenInBatch = new Set<string>();
    const validNewRows: Array<{ rowNumber: number; data: z.infer<typeof bulkRowSchema> }> = [];
    const duplicateRows: Array<{ rowNumber: number; name: string; reason: string }> = [];
    const invalidRows: Array<{ rowNumber: number; error: string }> = [];

    parsed.data.rows.forEach((raw, idx) => {
      const rowNumber = idx + 1;
      const aliases = Array.isArray(raw?.searchAliases)
        ? raw.searchAliases
        : typeof raw?.searchAliases === 'string'
        ? raw.searchAliases.split(/[;,]/).map((s: string) => s.trim()).filter(Boolean)
        : [];

      const rowParsed = bulkRowSchema.safeParse({
        ...raw,
        price: Number(raw?.price),
        stock: Number(raw?.stock ?? 0),
        searchAliases: aliases,
      });

      if (!rowParsed.success) {
        invalidRows.push({
          rowNumber,
          error: rowParsed.error.issues[0]?.message || 'Invalid row data',
        });
        return;
      }

      const normName = rowParsed.data.name.toLowerCase();
      const bc = rowParsed.data.barcode;
      if (
        existingNames.has(normName) ||
        seenInBatch.has(normName) ||
        (bc && existingBarcodes.has(bc))
      ) {
        duplicateRows.push({
          rowNumber,
          name: rowParsed.data.name,
          reason: 'Existing product or duplicate in batch (existing price & stock preserved)',
        });
        return;
      }

      seenInBatch.add(normName);
      validNewRows.push({ rowNumber, data: rowParsed.data });
    });

    const summary = {
      totalRows: parsed.data.rows.length,
      toCreate: validNewRows.length,
      skippedDuplicates: duplicateRows.length,
      invalid: invalidRows.length,
    };

    if (parsed.data.mode === 'preview') {
      return NextResponse.json({
        success: true,
        mode: 'preview',
        summary,
        validNewRows: validNewRows.map((r) => ({ rowNumber: r.rowNumber, ...r.data })),
        duplicateRows,
        invalidRows,
      });
    }

    let createdCount = 0;
    await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      if (validNewRows.length > 0) {
        const docs = validNewRows.map(({ data }) => ({
          shopId: targetShopId,
          name: data.name,
          nameEn: data.name,
          nameKn: data.nameKn,
          categoryId: data.categoryId,
          categoryName: data.categoryName,
          brand: data.brand,
          unit: data.unit,
          variant: data.variant,
          price: data.price,
          stock: data.stock,
          availability: data.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
          description: data.description,
          descriptionEn: data.description,
          searchAliases: data.searchAliases,
          transliterationAliases: data.searchAliases,
          barcode: data.barcode,
        }));
        const inserted = await ProductModel.insertMany(docs, opt);
        createdCount = inserted.length;
      }

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: session.activeRole || 'SHOP',
            action: 'BULK_PRODUCT_IMPORT',
            targetType: 'SHOP',
            targetId: targetShopId,
            reason: `Bulk CSV import: ${createdCount} created, ${duplicateRows.length} skipped`,
            details: {
              idempotencyKey: parsed.data.idempotencyKey || '',
              summary: { ...summary, created: createdCount },
            },
          },
        ],
        opt
      );
    });

    return NextResponse.json({
      success: true,
      mode: 'import',
      summary: { ...summary, created: createdCount },
      duplicateRows,
      invalidRows,
    });
  } catch (err: any) {
    console.error('Bulk product upload error:', err);
    return NextResponse.json({ error: err?.message || 'Bulk upload failed' }, { status: 500 });
  }
}
