import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { CategoryModel } from '@/models/Category';
import { CategoryAttributeModel } from '@/models/CategoryAttribute';
import { AdminActionModel } from '@/models/AdminAction';
import { isSafeAttributeKey } from '@/lib/catalog/attributeEngine';
import { verifyCsrfOrigin } from '@/lib/security';

const DATA_TYPES = [
  'short_text',
  'long_text',
  'integer',
  'decimal',
  'boolean',
  'single_select',
  'multi_select',
  'measurement',
  'date',
] as const;

const createAttrSchema = z.object({
  categorySlug: z.string().trim().toLowerCase().min(2).max(64),
  subcategorySlug: z.string().trim().toLowerCase().max(64).optional().default(''),
  attributeKey: z.string().trim().toLowerCase().min(2).max(48),
  labelEn: z.string().trim().min(1).max(120),
  labelKn: z.string().trim().max(120).optional().default(''),
  dataType: z.enum(DATA_TYPES),
  required: z.boolean().optional().default(false),
  allowedValues: z.array(z.string().trim().max(80)).max(100).optional().default([]),
  minValue: z.number().optional(),
  maxValue: z.number().optional(),
  applicableUnits: z.array(z.string().trim().max(24)).max(20).optional().default([]),
  defaultValue: z.any().optional(),
  searchable: z.boolean().optional().default(true),
  filterable: z.boolean().optional().default(false),
  variantDefining: z.boolean().optional().default(false),
  displayOrder: z.number().int().min(0).max(9999).optional().default(10),
});

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;
  await connectDB();
  const categorySlug = new URL(req.url).searchParams.get('categorySlug')?.toLowerCase().trim();
  const filter = categorySlug ? { categorySlug } : {};
  const attributes = await CategoryAttributeModel.find(filter)
    .sort({ categorySlug: 1, displayOrder: 1 })
    .lean();
  return NextResponse.json({ attributes });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const parsed = createAttrSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid attribute definition' }, { status: 400 });
    }
    const d = parsed.data;
    if (!isSafeAttributeKey(d.attributeKey)) {
      return NextResponse.json({ error: 'attributeKey must be lowercase alphanumeric/underscore starting with a letter' }, { status: 400 });
    }

    await connectDB();
    const cat = await CategoryModel.findOne({ slug: d.categorySlug }).lean();
    if (!cat) {
      return NextResponse.json({ error: `Category "${d.categorySlug}" not found` }, { status: 404 });
    }

    const exists = await CategoryAttributeModel.findOne({
      categorySlug: d.categorySlug,
      attributeKey: d.attributeKey,
    }).lean();
    if (exists) {
      return NextResponse.json({ error: `Attribute "${d.attributeKey}" already exists on ${d.categorySlug}` }, { status: 409 });
    }

    const created = await CategoryAttributeModel.create({
      ...d,
      schemaVersion: cat.attributeSchemaVersion || 1,
      isActive: true,
    });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'CREATE_CATEGORY_ATTRIBUTE',
      targetType: 'CATEGORY_ATTRIBUTE',
      targetId: `${d.categorySlug}.${d.attributeKey}`,
      details: { dataType: d.dataType, required: d.required, variantDefining: d.variantDefining },
    });

    return NextResponse.json({ attribute: created.toObject() }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to create attribute' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const categorySlug = typeof body?.categorySlug === 'string' ? body.categorySlug.toLowerCase().trim() : '';
    const attributeKey = typeof body?.attributeKey === 'string' ? body.attributeKey.toLowerCase().trim() : '';
    if (!categorySlug || !attributeKey) {
      return NextResponse.json({ error: 'categorySlug and attributeKey are required' }, { status: 400 });
    }

    await connectDB();
    const attr = await CategoryAttributeModel.findOne({ categorySlug, attributeKey });
    if (!attr) {
      return NextResponse.json({ error: 'Attribute definition not found' }, { status: 404 });
    }

    // Safe evolution policy: forbid silent dataType mutation without explicit replacement key
    if (body.dataType && body.dataType !== attr.dataType) {
      return NextResponse.json(
        { error: 'Changing attribute dataType in-place is blocked to preserve existing product data. Deactivate this attribute and create a new attributeKey.' },
        { status: 409 }
      );
    }

    if (typeof body.labelEn === 'string' && body.labelEn.trim()) attr.labelEn = body.labelEn.trim();
    if (typeof body.labelKn === 'string') attr.labelKn = body.labelKn.trim();
    if (typeof body.required === 'boolean') attr.required = body.required;
    if (Array.isArray(body.allowedValues)) attr.allowedValues = body.allowedValues.map(String);
    if (typeof body.searchable === 'boolean') attr.searchable = body.searchable;
    if (typeof body.filterable === 'boolean') attr.filterable = body.filterable;
    if (typeof body.displayOrder === 'number') attr.displayOrder = body.displayOrder;
    if (typeof body.isActive === 'boolean') attr.isActive = body.isActive;

    await attr.save();
    await CategoryModel.updateOne({ slug: categorySlug }, { $inc: { attributeSchemaVersion: 1 } });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'UPDATE_CATEGORY_ATTRIBUTE',
      targetType: 'CATEGORY_ATTRIBUTE',
      targetId: `${categorySlug}.${attributeKey}`,
      details: { isActive: attr.isActive, labelEn: attr.labelEn, labelKn: attr.labelKn },
    });

    return NextResponse.json({ attribute: attr.toObject() });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to update attribute' }, { status: 500 });
  }
}
