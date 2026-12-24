import { NextRequest, NextResponse } from 'next/server';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ProductModel } from '@/models/Product';
import { escapeCsvCell } from '@/lib/bilingualSearch';

function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"' && csvText[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur.trim());
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csvText[i + 1] === '\n') i++;
      row.push(cur.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  row.push(cur.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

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

    const draftsOnly = new URL(req.url).searchParams.get('draftsOnly') === '1';
    const filter: Record<string, any> = {
      shopId: auth.shop._id,
      masterProductId: { $exists: true, $ne: '' },
      isArchived: { $ne: true },
    };
    if (draftsOnly) filter.isDraft = true;

    const listings = await ProductModel.find(filter).sort({ name: 1 }).limit(500).lean();
    const header = [
      'masterProductId',
      'nameEn',
      'nameKn',
      'brand',
      'unit',
      'sellingPriceRupees',
      'discountPriceRupees',
      'stock',
    ];
    const lines = [header.join(',')];
    for (const p of listings as any[]) {
      lines.push(
        [
          escapeCsvCell(p.masterProductId || ''),
          escapeCsvCell(p.name || ''),
          escapeCsvCell(p.nameKn || ''),
          escapeCsvCell(p.brand || ''),
          escapeCsvCell(p.unit || 'piece'),
          escapeCsvCell(p.price > 0 ? p.price : ''),
          escapeCsvCell(p.discountPrice && p.discountPrice > 0 ? p.discountPrice : ''),
          escapeCsvCell(p.stock ?? 0),
        ].join(',')
      );
    }

    return new NextResponse(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="shop-master-prices-${auth.shop.shopCode || auth.shop._id}.csv"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to generate CSV' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    await connectDB();
    const auth = await authorizeBusinessStoreAccess(req, session, {
      body,
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (auth.errorResponse || !auth.shop) {
      return auth.errorResponse || NextResponse.json({ error: 'Store access denied' }, { status: 403 });
    }

    const csvText = typeof body?.csvText === 'string' ? body.csvText : '';
    const mode: 'preview' | 'import' = body?.mode === 'import' ? 'import' : 'preview';
    const confirmOverwrite = Boolean(body?.confirmOverwrite);

    const rows = parseCsvLines(csvText);
    if (rows.length < 2) {
      return NextResponse.json({ error: 'CSV must contain a header row and at least one data row' }, { status: 400 });
    }

    const headers = rows[0].map((h) => h.trim());
    const idx = (name: string) => headers.indexOf(name);
    const iMaster = idx('masterProductId');
    const iPrice = idx('sellingPriceRupees');
    const iDiscount = idx('discountPriceRupees');
    const iStock = idx('stock');

    if (iMaster < 0 || iPrice < 0 || iStock < 0) {
      return NextResponse.json(
        { error: 'CSV must include masterProductId, sellingPriceRupees, and stock columns' },
        { status: 400 }
      );
    }

    const dataRows = rows.slice(1, 201);
    const existingListings = await ProductModel.find({
      shopId: auth.shop._id,
      masterProductId: { $exists: true, $ne: '' },
      isArchived: { $ne: true },
    }).lean();
    const byMaster = new Map<string, any>();
    for (const l of existingListings as any[]) {
      if (l.masterProductId) byMaster.set(l.masterProductId, l);
    }

    const parsed: any[] = [];
    const errors: { row: number; error: string }[] = [];
    let overwriteCount = 0;

    for (let r = 0; r < dataRows.length; r++) {
      const cols = dataRows[r];
      const masterProductId = (cols[iMaster] || '').trim();
      const priceRupees = Number(cols[iPrice]);
      const stock = Number(cols[iStock]);
      const discountRaw = iDiscount >= 0 ? (cols[iDiscount] || '').trim() : '';
      const discountPriceRupees = discountRaw ? Number(discountRaw) : undefined;

      if (!masterProductId) {
        errors.push({ row: r + 2, error: 'Missing masterProductId' });
        continue;
      }
      if (!byMaster.has(masterProductId)) {
        errors.push({ row: r + 2, error: `${masterProductId} is not added to this store yet` });
        continue;
      }
      if (!Number.isFinite(priceRupees) || priceRupees <= 0) {
        errors.push({ row: r + 2, error: `${masterProductId}: sellingPriceRupees must be > 0` });
        continue;
      }
      if (!Number.isFinite(stock) || stock < 0) {
        errors.push({ row: r + 2, error: `${masterProductId}: stock must be >= 0` });
        continue;
      }
      if (discountPriceRupees !== undefined && (!Number.isFinite(discountPriceRupees) || discountPriceRupees <= 0 || discountPriceRupees >= priceRupees)) {
        errors.push({ row: r + 2, error: `${masterProductId}: invalid discountPriceRupees` });
        continue;
      }

      const existing = byMaster.get(masterProductId);
      const willOverwrite = !existing.isDraft && existing.price > 0;
      if (willOverwrite) overwriteCount++;

      parsed.push({
        masterProductId,
        name: existing.name,
        priceRupees: Math.round(priceRupees),
        pricePaise: Math.round(priceRupees * 100),
        discountPriceRupees: discountPriceRupees !== undefined ? Math.round(discountPriceRupees) : undefined,
        discountPricePaise: discountPriceRupees !== undefined ? Math.round(discountPriceRupees * 100) : undefined,
        stock: Math.floor(stock),
        willOverwrite,
      });
    }

    if (mode === 'preview') {
      return NextResponse.json({
        mode: 'preview',
        validCount: parsed.length,
        overwriteCount,
        errorCount: errors.length,
        previewRows: parsed.slice(0, 50),
        errors,
      });
    }

    if (overwriteCount > 0 && !confirmOverwrite) {
      return NextResponse.json(
        {
          error: `${overwriteCount} active products already have prices. Pass confirmOverwrite: true to update them.`,
          overwriteCount,
        },
        { status: 409 }
      );
    }

    const { result: updatedCount } = await runWithTransaction(async (dbSession) => {
      let count = 0;
      for (const item of parsed) {
        const availability =
          item.stock <= 0 ? 'OUT_OF_STOCK' : item.stock <= 5 ? 'LOW_STOCK' : 'IN_STOCK';
        await ProductModel.updateOne(
          { shopId: auth.shop._id, masterProductId: item.masterProductId, isArchived: { $ne: true } },
          {
            $set: {
              price: item.priceRupees,
              pricePaise: item.pricePaise,
              discountPrice: item.discountPriceRupees,
              discountPricePaise: item.discountPricePaise,
              stock: item.stock,
              isDraft: false,
              availability,
            },
          },
          { session: dbSession ?? undefined }
        );
        count++;
      }
      return count;
    });

    return NextResponse.json({
      mode: 'import',
      updatedCount,
      errors,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'CSV price import failed' }, { status: 500 });
  }
}
