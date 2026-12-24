import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { CategoryModel } from '@/models/Category';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { INITIAL_CATEGORIES } from '@/lib/categories';
import { UNIVERSAL_CATEGORIES } from '@/lib/catalog/universalCategories';
import { toCategoryDTO } from '@/lib/dto';

export async function GET() {
  try {
    await connectDB();
    let categories = await CategoryModel.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).lean();

    if (!categories.length) {
      await CategoryModel.insertMany(
        UNIVERSAL_CATEGORIES.length ? UNIVERSAL_CATEGORIES : INITIAL_CATEGORIES
      );
      categories = await CategoryModel.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).lean();
    }

    return NextResponse.json({
      success: true,
      categories: categories.map((c: any) => toCategoryDTO(c)),
    });
  } catch (err: any) {
    console.error('Categories API error:', err);
    return NextResponse.json({ error: 'Failed to fetch categories' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    if (!body.name || !body.slug) {
      return NextResponse.json({ error: 'Name and slug required' }, { status: 400 });
    }

    await connectDB();
    const cat = await CategoryModel.create({
      name: body.name,
      slug: body.slug.toLowerCase().trim(),
      description: body.description || '',
      iconName: body.iconName || 'Package',
      isActive: true,
    });

    return NextResponse.json({ success: true, category: toCategoryDTO(cat.toObject()) });
  } catch (err: any) {
    console.error('Create category error:', err);
    return NextResponse.json({ error: 'Failed to create category' }, { status: 500 });
  }
}
