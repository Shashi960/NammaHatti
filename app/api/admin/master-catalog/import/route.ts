import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { z } from 'zod';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { MasterProductModel } from '@/models/MasterProduct';
import { CategoryAttributeModel } from '@/models/CategoryAttribute';
import { AdminActionModel } from '@/models/AdminAction';
import { escapeCsvCell, normalizeSearchTerm } from '@/lib/bilingualSearch';
import { validateProductAttributes } from '@/lib/catalog/attributeEngine';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

const UNITS = ['g', 'kg', 'ml', 'litre', 'piece', 'packet', 'bottle', 'box', 'dozen', 'bunch'] as const;

const importRowSchema = z.object({
  nameEn: z.string().trim().min(2).max(160),
  nameKn: z.string().trim().max(160).optional().default(''),
  brand: z.string().trim().max(120).optional().default(''),
  categoryId: z.string().trim().min(1).default('grocery'),
  categoryName: z.string().trim().min(1).default('Grocery & Essentials'),
  subcategory: z.string().trim().max(120).optional().default(''),
  packageSize: z.string().trim().max(60).optional().default(''),
  unit: z.enum(UNITS).default('piece'),
  variant: z.string().trim().max(80).optional().default(''),
  barcode: z.string().trim().max(64).optional().default(''),
  descriptionEn: z.string().trim().max(2000).optional().default(''),
  descriptionKn: z.string().trim().max(2000).optional().default(''),
  searchAliases: z.array(z.string().trim().max(80)).max(25).optional().default([]),
  transliterationAliases: z.array(z.string().trim().max(80)).max(25).optional().default([]),
  source: z.string().trim().max(120).optional().default('CSV_IMPORT'),
  verifiedMrpPaise: z.number().int().min(0).optional(),
  verificationStatus: z.enum(['DRAFT', 'PENDING_REVIEW', 'VERIFIED']).optional().default('DRAFT'),
});

const importPayloadSchema = z.object({
  mode: z.enum(['preview', 'import']).default('preview'),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  rows: z.array(z.any()).min(1).max(200),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const doExport = url.searchParams.get('export') === 'true';
  const categoryIdParam = (url.searchParams.get('categoryId') || '').trim().toLowerCase();

  await connectDB();
  const catAttrs = categoryIdParam
    ? await CategoryAttributeModel.find({ categorySlug: categoryIdParam, isActive: true }).sort({ displayOrder: 1 }).lean()
    : [];

  const headers = [
    'MasterProductId',
    'English Name',
    'Kannada Name',
    'Brand',
    'Category',
    'Subcategory',
    'Package Size',
    'Unit',
    'Variant',
    'Barcode',
    'English Description',
    'Kannada Description',
    'Search Aliases',
    'Transliteration Aliases',
    'Source',
    'Verification Status',
    ...catAttrs.map((a: any) => `attr_${a.attributeKey}`),
  ];

  const rows: any[][] = [];
  if (doExport) {
    await connectDB();
    const docs: any[] = await MasterProductModel.find({}).sort({ categoryId: 1, nameEn: 1 }).limit(2000).lean();
    for (const d of docs) {
      rows.push([
        d.masterProductId,
        d.nameEn,
        d.nameKn,
        d.brand,
        d.categoryId,
        d.subcategory,
        d.packageSize,
        d.unit,
        d.variant,
        d.barcode,
        d.descriptionEn,
        d.descriptionKn,
        (d.searchAliases || []).join(';'),
        (d.transliterationAliases || []).join(';'),
        d.source,
        d.verificationStatus,
      ]);
    }
  } else {
    rows.push([
      '',
      'Tata Salt',
      'ಟಾಟಾ ಉಪ್ಪು',
      'Tata',
      'grocery',
      'Salt & Sugar',
      '1 kg',
      'kg',
      'Iodized',
      '',
      'Iodized crystal salt',
      'ಅಯೋಡೈಸ್ಡ್ ಉಪ್ಪು',
      'salt;uppu',
      'uppu',
      'ADMIN_VERIFIED',
      'DRAFT',
    ]);
  }

  const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\r\n');
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${doExport ? 'nammapete-master-catalog-export.csv' : 'nammapete-master-catalog-template.csv'}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = importPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid master catalog import payload' },
        { status: 400 }
      );
    }

    await connectDB();

    if (parsed.data.mode === 'import' && parsed.data.idempotencyKey) {
      const prev: any = await AdminActionModel.findOne({
        action: 'MASTER_CATALOG_IMPORT',
        'details.idempotencyKey': parsed.data.idempotencyKey,
      }).lean();
      if (prev) {
        return NextResponse.json({
          success: true,
          idempotentReplay: true,
          summary: prev.details?.summary || { created: 0, skippedDuplicates: 0, invalid: 0 },
        });
      }
    }

    const existing: any[] = await MasterProductModel.find({ verificationStatus: { $ne: 'ARCHIVED' } })
      .select('barcode normalizedName normalizedBrand normalizedSize unit normalizedVariant')
      .lean();
    const existingBarcodes = new Set(existing.map((e) => e.barcode).filter(Boolean));
    const existingKeys = new Set(
      existing.map((e) => `${e.normalizedName}|${e.normalizedBrand}|${e.normalizedSize}|${e.unit}|${e.normalizedVariant}`)
    );

    const allCategoryAttrs = await CategoryAttributeModel.find({ isActive: true }).lean();
    const attrsByCategory = new Map<string, any[]>();
    for (const a of allCategoryAttrs as any[]) {
      const list = attrsByCategory.get(a.categorySlug) || [];
      list.push(a);
      attrsByCategory.set(a.categorySlug, list);
    }

    const seenKeys = new Set<string>();
    const validRows: any[] = [];
    const duplicateRows: Array<{ rowNumber: number; nameEn: string; reason: string }> = [];
    const invalidRows: Array<{ rowNumber: number; error: string }> = [];

    parsed.data.rows.forEach((raw, idx) => {
      const rowNumber = idx + 1;
      const toArr = (v: unknown) =>
        Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[;,]/).map((s) => s.trim()).filter(Boolean) : [];
      const rowRes = importRowSchema.safeParse({
        ...raw,
        searchAliases: toArr(raw?.searchAliases),
        transliterationAliases: toArr(raw?.transliterationAliases),
      });
      if (!rowRes.success) {
        invalidRows.push({ rowNumber, error: rowRes.error.issues[0]?.message || 'Invalid row' });
        return;
      }

      const d = rowRes.data;
      const defs = attrsByCategory.get(d.categoryId.toLowerCase()) || [];
      const attrInput: Record<string, unknown> =
        raw?.attributes && typeof raw.attributes === 'object' ? { ...raw.attributes } : {};
      for (const [rk, rv] of Object.entries((raw || {}) as Record<string, unknown>)) {
        if (rk.startsWith('attr_') && rv !== '' && rv !== undefined) {
          attrInput[rk.slice(5)] = rv;
        }
      }
      const attrCheck = validateProductAttributes(defs, attrInput);
      if (!attrCheck.valid) {
        invalidRows.push({ rowNumber, error: attrCheck.errors[0] || 'Invalid category attribute' });
        return;
      }

      const nName = normalizeSearchTerm(d.nameEn).toLowerCase();
      const nBrand = normalizeSearchTerm(d.brand).toLowerCase();
      const nSize = normalizeSearchTerm(d.packageSize).toLowerCase();
      const nVar = normalizeSearchTerm(attrCheck.variantSignature || d.variant).toLowerCase();
      const idKey = `${nName}|${nBrand}|${nSize}|${d.unit}|${nVar}`;

      if ((d.barcode && existingBarcodes.has(d.barcode)) || existingKeys.has(idKey) || seenKeys.has(idKey)) {
        duplicateRows.push({ rowNumber, nameEn: d.nameEn, reason: 'Duplicate master product or barcode' });
        return;
      }

      seenKeys.add(idKey);
      validRows.push({
        ...d,
        masterProductId: `MP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        attributes: attrCheck.sanitized,
        variantSignature: attrCheck.variantSignature,
        normalizedName: nName,
        normalizedBrand: nBrand,
        normalizedSize: nSize,
        normalizedVariant: nVar,
        verificationStatus: d.verificationStatus === 'VERIFIED' ? 'PENDING_REVIEW' : d.verificationStatus,
        createdBy: session.userId,
        updatedBy: session.userId,
      });
    });

    const summary = {
      totalRows: parsed.data.rows.length,
      toCreate: validRows.length,
      skippedDuplicates: duplicateRows.length,
      invalid: invalidRows.length,
    };

    if (parsed.data.mode === 'preview') {
      return NextResponse.json({ success: true, mode: 'preview', summary, validRows, duplicateRows, invalidRows });
    }

    let created = 0;
    await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      if (validRows.length > 0) {
        const res = await MasterProductModel.insertMany(validRows, opt);
        created = res.length;
      }
      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: 'MASTER_CATALOG_IMPORT',
            targetType: 'MASTER_CATALOG',
            targetId: 'BATCH',
            reason: `Master catalog CSV import: ${created} created, ${duplicateRows.length} duplicates skipped`,
            details: {
              idempotencyKey: parsed.data.idempotencyKey || '',
              summary: { ...summary, created },
            },
          },
        ],
        opt
      );
    });

    return NextResponse.json({
      success: true,
      mode: 'import',
      summary: { ...summary, created },
      duplicateRows,
      invalidRows,
    });
  } catch (err: any) {
    console.error('Master catalog import error:', err);
    return NextResponse.json({ error: err?.message || 'Import failed' }, { status: 500 });
  }
}
