import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ProductModel } from '@/models/Product';

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    await connectDB();

    const product = await ProductModel.findById(id);
    if (!product || product.isArchived) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const auth = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: String(product.shopId),
      body,
      allowAdmin: true,
    });
    if (auth.errorResponse || !auth.shop) {
      return auth.errorResponse || NextResponse.json({ error: 'Store access denied' }, { status: 403 });
    }

    if (product.masterProductId) {
      return NextResponse.json({ error: 'Product is already linked to a Master Catalog item' }, { status: 409 });
    }

    product.catalogSubmissionStatus = 'PENDING_REVIEW';
    await product.save();

    return NextResponse.json({
      productId: String(product._id),
      catalogSubmissionStatus: product.catalogSubmissionStatus,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Submission failed' }, { status: 500 });
  }
}
