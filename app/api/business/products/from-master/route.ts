import { NextRequest, NextResponse } from 'next/server';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { MasterProductModel } from '@/models/MasterProduct';
import { ProductModel } from '@/models/Product';

function toPaise(rupees?: unknown, paise?: unknown): number | undefined {
  if (typeof paise === 'number' && Number.isFinite(paise) && paise >= 0) {
    return Math.round(paise);
  }
  if (typeof rupees === 'number' && Number.isFinite(rupees) && rupees >= 0) {
    return Math.round(rupees * 100);
  }
  return undefined;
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

    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'At least one master product item is required' }, { status: 400 });
    }
    if (rawItems.length > 200) {
      return NextResponse.json({ error: 'Maximum 200 items per batch' }, { status: 400 });
    }

    const mode: 'draft' | 'publish' = body?.mode === 'publish' ? 'publish' : 'draft';
    const overwriteExisting = Boolean(body?.overwriteExisting);

    const masterIds = Array.from(
      new Set(rawItems.map((i: any) => String(i?.masterProductId || '').trim()).filter(Boolean))
    );
    if (masterIds.length === 0) {
      return NextResponse.json({ error: 'Valid masterProductId values are required' }, { status: 400 });
    }

    const masters = await MasterProductModel.find({
      masterProductId: { $in: masterIds },
      verificationStatus: 'VERIFIED',
    }).lean();
    const masterMap = new Map<string, any>();
    for (const m of masters as any[]) {
      masterMap.set(m.masterProductId, m);
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      let created = 0;
      let updated = 0;
      const skippedDuplicates: string[] = [];
      const errors: string[] = [];
      const savedProducts: any[] = [];

      for (const item of rawItems) {
        const masterProductId = String(item?.masterProductId || '').trim();
        const master = masterMap.get(masterProductId);
        if (!master) {
          errors.push(`Master product ${masterProductId} not found or not verified`);
          continue;
        }

        const pricePaise = toPaise(item?.priceRupees, item?.pricePaise);
        const discountPricePaise = toPaise(item?.discountPriceRupees, item?.discountPricePaise);
        const hasStock = typeof item?.stock === 'number' && Number.isFinite(item.stock) && item.stock >= 0;
        const stock = hasStock ? Math.floor(item.stock) : 0;

        const wantPublish = mode === 'publish' && item?.isDraft !== true;
        if (wantPublish && (!pricePaise || pricePaise <= 0)) {
          errors.push(`${master.nameEn}: selling price must be greater than ₹0 to publish`);
          continue;
        }
        if (discountPricePaise !== undefined && pricePaise !== undefined && discountPricePaise >= pricePaise) {
          errors.push(`${master.nameEn}: discount price must be less than selling price`);
          continue;
        }

        const isDraft = !wantPublish || !pricePaise || pricePaise <= 0;
        const finalPricePaise = pricePaise && pricePaise > 0 ? pricePaise : 0;
        const finalPriceRupees = Math.round(finalPricePaise / 100);
        const finalDiscountRupees =
          discountPricePaise !== undefined && discountPricePaise > 0
            ? Math.round(discountPricePaise / 100)
            : undefined;

        const availability = isDraft
          ? 'UNAVAILABLE'
          : stock <= 0
          ? 'OUT_OF_STOCK'
          : stock <= 5
          ? 'LOW_STOCK'
          : 'IN_STOCK';

        const images =
          typeof item?.customImageUrl === 'string' && item.customImageUrl.trim()
            ? [item.customImageUrl.trim()]
            : Array.isArray(master.images)
            ? master.images
            : [];

        const existing = await ProductModel.findOne({
          shopId: auth.shop._id,
          masterProductId,
          isArchived: { $ne: true },
        }).session(dbSession);

        if (existing) {
          if (!overwriteExisting) {
            skippedDuplicates.push(masterProductId);
            continue;
          }
          existing.price = finalPriceRupees;
          existing.pricePaise = finalPricePaise;
          existing.discountPrice = finalDiscountRupees;
          existing.discountPricePaise = discountPricePaise;
          existing.stock = stock;
          existing.isDraft = isDraft;
          existing.availability = availability;
          if (typeof item?.customImageUrl === 'string' && item.customImageUrl.trim()) {
            existing.images = [item.customImageUrl.trim()];
          }
          await existing.save({ session: dbSession });
          updated += 1;
          savedProducts.push({
            _id: String(existing._id),
            masterProductId,
            name: existing.name,
            price: existing.price,
            pricePaise: existing.pricePaise,
            stock: existing.stock,
            isDraft: existing.isDraft,
          });
        } else {
          const [doc] = await ProductModel.create(
            [
              {
                shopId: auth.shop._id,
                masterProductId,
                name: master.nameEn,
                nameKn: master.nameKn || undefined,
                description: master.descriptionEn || '',
                descriptionKn: master.descriptionKn || undefined,
                brand: master.brand || undefined,
                categoryId: master.categoryId,
                categoryName: master.categoryName,
                price: finalPriceRupees,
                pricePaise: finalPricePaise,
                discountPrice: finalDiscountRupees,
                discountPricePaise,
                stock,
                unit: master.unit || 'piece',
                weightKg: typeof item?.weightKg === 'number' && item.weightKg > 0 ? item.weightKg : 0.5,
                dimensions: { lengthCm: 10, widthCm: 10, heightCm: 10 },
                sku:
                  typeof item?.sku === 'string' && item.sku.trim()
                    ? item.sku.trim()
                    : `MP-${masterProductId}-${Date.now().toString().slice(-4)}`,
                barcode: master.barcode || undefined,
                images,
                variant: master.variant || undefined,
                attributes: master.attributes || {},
                attributeSchemaVersion: master.attributeSchemaVersion || 1,
                searchAliases: master.searchAliases || [],
                transliterationAliases: master.transliterationAliases || [],
                availability,
                isDraft,
                isArchived: false,
              },
            ],
            { session: dbSession }
          );
          created += 1;
          savedProducts.push({
            _id: String(doc._id),
            masterProductId,
            name: doc.name,
            price: doc.price,
            pricePaise: doc.pricePaise,
            stock: doc.stock,
            isDraft: doc.isDraft,
          });
        }
      }

      return { created, updated, skippedDuplicates, errors, products: savedProducts };
    });

    if (result.errors.length > 0 && result.created === 0 && result.updated === 0 && result.skippedDuplicates.length === 0) {
      return NextResponse.json({ error: result.errors[0], details: result.errors }, { status: 400 });
    }

    return NextResponse.json(result, { status: 201 });
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: 'Duplicate store listing for the same master product' }, { status: 409 });
    }
    return NextResponse.json({ error: err.message || 'Failed to add products from master catalog' }, { status: 500 });
  }
}
