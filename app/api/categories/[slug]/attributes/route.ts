import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { CategoryModel } from '@/models/Category';
import { CategoryAttributeModel } from '@/models/CategoryAttribute';

export async function GET(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const normalized = slug.toLowerCase().trim();
    const includeInactive = new URL(req.url).searchParams.get('includeInactive') === '1';

    await connectDB();
    const cat = await CategoryModel.findOne({ slug: normalized }).lean();
    const slugs = [normalized];
    if (cat?.parentSlug) {
      slugs.push(String(cat.parentSlug).toLowerCase());
    }

    const filter: Record<string, unknown> = { categorySlug: { $in: slugs } };
    if (!includeInactive) filter.isActive = true;

    const attributes = await CategoryAttributeModel.find(filter)
      .sort({ displayOrder: 1, attributeKey: 1 })
      .lean();

    return NextResponse.json({ categorySlug: normalized, attributes });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load category attributes' },
      { status: 500 }
    );
  }
}
