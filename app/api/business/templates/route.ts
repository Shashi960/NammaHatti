import { NextRequest, NextResponse } from 'next/server';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ShopTemplateModel } from '@/models/ShopTemplate';
import { MasterProductModel } from '@/models/MasterProduct';
import { ProductModel } from '@/models/Product';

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

    const templates = await ShopTemplateModel.find({ isActive: true }).sort({ nameEn: 1 }).lean();
    const allIds = Array.from(
      new Set(templates.flatMap((t: any) => (Array.isArray(t.masterProductIds) ? t.masterProductIds : [])))
    );
    const masters = await MasterProductModel.find({
      masterProductId: { $in: allIds },
      verificationStatus: 'VERIFIED',
    })
      .select('masterProductId nameEn nameKn brand categoryName unit packageSize')
      .lean();
    const masterMap = new Map<string, any>();
    for (const m of masters as any[]) masterMap.set(m.masterProductId, m);

    const populated = (templates as any[]).map((t) => ({
      templateId: t.templateId,
      nameEn: t.nameEn,
      nameKn: t.nameKn,
      shopType: t.shopType,
      descriptionEn: t.descriptionEn,
      descriptionKn: t.descriptionKn,
      items: (t.masterProductIds || []).map((id: string) => masterMap.get(id)).filter(Boolean),
    }));

    return NextResponse.json({ templates: populated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to load shop templates' }, { status: 500 });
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

    const templateId = typeof body?.templateId === 'string' ? body.templateId.trim() : '';
    if (!templateId) {
      return NextResponse.json({ error: 'templateId is required' }, { status: 400 });
    }

    const template = await ShopTemplateModel.findOne({ templateId, isActive: true }).lean();
    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    const excluded = new Set<string>(
      Array.isArray(body?.excludedMasterProductIds)
        ? body.excludedMasterProductIds.map((x: unknown) => String(x).trim())
        : []
    );

    const targetIds = (template.masterProductIds || []).filter((id) => !excluded.has(id));
    if (targetIds.length === 0) {
      return NextResponse.json({ error: 'No items remaining after exclusions' }, { status: 400 });
    }

    const masters = await MasterProductModel.find({
      masterProductId: { $in: targetIds },
      verificationStatus: 'VERIFIED',
    }).lean();

    const { result } = await runWithTransaction(async (dbSession) => {
      let created = 0;
      let skippedDuplicates = 0;
      const existing = await ProductModel.find({
        shopId: auth.shop._id,
        masterProductId: { $in: targetIds },
        isArchived: { $ne: true },
      })
        .select('masterProductId')
        .session(dbSession)
        .lean();
      const existingSet = new Set((existing as any[]).map((e) => e.masterProductId));

      for (const m of masters as any[]) {
        if (existingSet.has(m.masterProductId)) {
          skippedDuplicates++;
          continue;
        }
        await ProductModel.create(
          [
            {
              shopId: auth.shop._id,
              masterProductId: m.masterProductId,
              name: m.nameEn,
              nameKn: m.nameKn || undefined,
              description: m.descriptionEn || '',
              descriptionKn: m.descriptionKn || undefined,
              brand: m.brand || undefined,
              categoryId: m.categoryId,
              categoryName: m.categoryName,
              price: 0,
              pricePaise: 0,
              stock: 0,
              unit: m.unit || 'piece',
              weightKg: 0.5,
              dimensions: { lengthCm: 10, widthCm: 10, heightCm: 10 },
              sku: `TPL-${m.masterProductId}-${Date.now().toString().slice(-4)}`,
              barcode: m.barcode || undefined,
              images: Array.isArray(m.images) ? m.images : [],
              variant: m.variant || undefined,
              attributes: m.attributes || {},
              attributeSchemaVersion: m.attributeSchemaVersion || 1,
              searchAliases: m.searchAliases || [],
              transliterationAliases: m.transliterationAliases || [],
              availability: 'UNAVAILABLE',
              isDraft: true,
              isArchived: false,
            },
          ],
          { session: dbSession }
        );
        created++;
      }

      return { created, skippedDuplicates, templateId };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to load template' }, { status: 500 });
  }
}
