import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { CategoryModel } from '@/models/Category';
import { MasterProductModel } from '@/models/MasterProduct';
import { ProductModel } from '@/models/Product';
import { AdminActionModel } from '@/models/AdminAction';
import { verifyCsrfOrigin } from '@/lib/security';
import { toCategoryDTO } from '@/lib/dto';

const createSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/).min(2).max(64),
  nameEn: z.string().trim().min(2).max(120),
  nameKn: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  iconName: z.string().trim().max(60).optional().default('Package'),
  imageUrl: z.string().trim().max(300).optional().default(''),
  parentSlug: z.string().trim().toLowerCase().nullable().optional().default(null),
  displayOrder: z.number().int().min(0).max(9999).optional().default(100),
  searchAliases: z.array(z.string().trim().max(60)).max(25).optional().default([]),
  applicableTemplateIds: z.array(z.string().trim().max(64)).max(25).optional().default([]),
});

async function wouldCreateCycle(slug: string, candidateParent: string | null): Promise<boolean> {
  let curr = candidateParent;
  const visited = new Set<string>([slug]);
  while (curr) {
    if (visited.has(curr)) return true;
    visited.add(curr);
    const parent = await CategoryModel.findOne({ slug: curr }).select('parentSlug').lean();
    curr = parent?.parentSlug || null;
  }
  return false;
}

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;
  await connectDB();
  const categories = await CategoryModel.find({}).sort({ displayOrder: 1, name: 1 }).lean();
  return NextResponse.json({ categories: categories.map((c: any) => toCategoryDTO(c)) });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid category' }, { status: 400 });
    }
    await connectDB();
    const d = parsed.data;
    if (d.parentSlug) {
      const parentExists = await CategoryModel.findOne({ slug: d.parentSlug }).lean();
      if (!parentExists) {
        return NextResponse.json({ error: 'Parent category does not exist' }, { status: 400 });
      }
      if (await wouldCreateCycle(d.slug, d.parentSlug)) {
        return NextResponse.json({ error: 'Circular category hierarchy is not allowed' }, { status: 400 });
      }
    }

    const exists = await CategoryModel.findOne({ slug: d.slug }).lean();
    if (exists) {
      return NextResponse.json({ error: `Category slug "${d.slug}" already exists` }, { status: 409 });
    }

    const created = await CategoryModel.create({
      slug: d.slug,
      name: d.nameEn,
      nameEn: d.nameEn,
      nameKn: d.nameKn,
      description: d.description,
      iconName: d.iconName,
      imageUrl: d.imageUrl,
      parentSlug: d.parentSlug,
      displayOrder: d.displayOrder,
      searchAliases: d.searchAliases,
      applicableTemplateIds: d.applicableTemplateIds,
      isActive: true,
    });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'CREATE_CATEGORY',
      targetType: 'CATEGORY',
      targetId: d.slug,
      details: { nameEn: d.nameEn, nameKn: d.nameKn, parentSlug: d.parentSlug },
    });

    return NextResponse.json({ category: toCategoryDTO(created.toObject()) }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to create category' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const slug = typeof body?.slug === 'string' ? body.slug.toLowerCase().trim() : '';
    if (!slug) return NextResponse.json({ error: 'slug is required' }, { status: 400 });

    await connectDB();
    const cat = await CategoryModel.findOne({ slug });
    if (!cat) return NextResponse.json({ error: 'Category not found' }, { status: 404 });

    if (body.parentSlug !== undefined) {
      const nextParent = body.parentSlug ? String(body.parentSlug).toLowerCase().trim() : null;
      if (nextParent && (await wouldCreateCycle(slug, nextParent))) {
        return NextResponse.json({ error: 'Circular category hierarchy is not allowed' }, { status: 400 });
      }
      cat.parentSlug = nextParent;
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) {
      cat.nameEn = body.nameEn.trim();
      cat.name = body.nameEn.trim();
    }
    if (typeof body.nameKn === 'string') cat.nameKn = body.nameKn.trim();
    if (typeof body.description === 'string') cat.description = body.description.trim();
    if (typeof body.iconName === 'string') cat.iconName = body.iconName.trim();
    if (typeof body.displayOrder === 'number') cat.displayOrder = body.displayOrder;
    if (typeof body.isActive === 'boolean') cat.isActive = body.isActive;
    if (Array.isArray(body.searchAliases)) cat.searchAliases = body.searchAliases.map(String);

    await cat.save();
    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'UPDATE_CATEGORY',
      targetType: 'CATEGORY',
      targetId: slug,
      details: { isActive: cat.isActive, parentSlug: cat.parentSlug },
    });

    return NextResponse.json({ category: toCategoryDTO(cat.toObject()) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to update category' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  const slug = new URL(req.url).searchParams.get('slug')?.toLowerCase().trim() || '';
  if (!slug) return NextResponse.json({ error: 'slug query parameter is required' }, { status: 400 });

  await connectDB();
  const [masterRefs, prodRefs, childRefs] = await Promise.all([
    MasterProductModel.countDocuments({ categoryId: slug }),
    ProductModel.countDocuments({ categoryId: slug }),
    CategoryModel.countDocuments({ parentSlug: slug }),
  ]);

  if (masterRefs > 0 || prodRefs > 0 || childRefs > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete category "${slug}" while referenced by ${masterRefs} master products, ${prodRefs} shop products, and ${childRefs} subcategories. Deactivate it instead.`,
      },
      { status: 409 }
    );
  }

  await CategoryModel.deleteOne({ slug });
  await AdminActionModel.create({
    adminId: session.userId,
    adminEmail: session.email,
    actorRole: 'ADMIN',
    action: 'DELETE_CATEGORY',
    targetType: 'CATEGORY',
    targetId: slug,
  });

  return NextResponse.json({ deleted: true, slug });
}
