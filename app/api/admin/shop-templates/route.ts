import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShopTemplateModel } from '@/models/ShopTemplate';
import { MasterProductModel } from '@/models/MasterProduct';
import { AdminActionModel } from '@/models/AdminAction';
import { verifyCsrfOrigin } from '@/lib/security';

const upsertTemplateSchema = z.object({
  templateId: z.string().trim().min(2).max(64),
  nameEn: z.string().trim().min(2).max(160),
  nameKn: z.string().trim().max(160).optional().default(''),
  shopType: z.string().trim().min(2).max(64),
  descriptionEn: z.string().trim().max(500).optional().default(''),
  descriptionKn: z.string().trim().max(500).optional().default(''),
  masterProductIds: z.array(z.string().trim().min(1)).min(1).max(300),
  isActive: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    await connectDB();
    const templates = await ShopTemplateModel.find({}).sort({ nameEn: 1 }).lean();
    return NextResponse.json({ templates });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to load templates' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const parsed = upsertTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid template' }, { status: 400 });
    }
    await connectDB();
    const uniqueIds = Array.from(new Set(parsed.data.masterProductIds));
    const foundCount = await MasterProductModel.countDocuments({
      masterProductId: { $in: uniqueIds },
      verificationStatus: 'VERIFIED',
    });
    if (foundCount !== uniqueIds.length) {
      return NextResponse.json(
        { error: 'All template items must reference VERIFIED MasterProduct entries' },
        { status: 400 }
      );
    }

    const template = await ShopTemplateModel.findOneAndUpdate(
      { templateId: parsed.data.templateId },
      {
        $set: {
          nameEn: parsed.data.nameEn,
          nameKn: parsed.data.nameKn,
          shopType: parsed.data.shopType,
          descriptionEn: parsed.data.descriptionEn,
          descriptionKn: parsed.data.descriptionKn,
          masterProductIds: uniqueIds,
          isActive: parsed.data.isActive,
          updatedBy: session.userId,
        },
        $setOnInsert: { createdBy: session.userId },
      },
      { upsert: true, new: true }
    ).lean();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'UPSERT_SHOP_TEMPLATE',
      targetType: 'SHOP_TEMPLATE',
      targetId: parsed.data.templateId,
      details: { itemCount: uniqueIds.length, shopType: parsed.data.shopType },
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to save template' }, { status: 500 });
  }
}
