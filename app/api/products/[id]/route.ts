import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { OrderModel } from '@/models/Order';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { productUpdateSchema } from '@/schemas/index';
import { toOwnerOrAdminShopDTO, toProductDTO, toPublicShopDTO } from '@/lib/dto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await connectDB();

    const product: any = await ProductModel.findById(id).lean();
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const shop: any = await ShopModel.findById(product.shopId).lean();
    const session = await getAuthenticatedSession(req);
    const isAdminOrOwner =
      session?.activeRole === 'ADMIN' || (session && shop?.ownerId === session.userId);

    if (!shop || ((!isStorePubliclyOrderable(shop) || product.isArchived) && !isAdminOrOwner)) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      product: toProductDTO(product, {
        shop: isAdminOrOwner ? toOwnerOrAdminShopDTO(shop) : toPublicShopDTO(shop),
      }),
    });
  } catch (err: any) {
    console.error('Get product error:', err);
    return NextResponse.json({ error: 'Failed to retrieve product' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json();
    await connectDB();

    const product = await ProductModel.findById(id);
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: product.shopId,
      body,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const parsed = productUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid product update payload' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.name !== undefined) product.name = data.name;
    if (data.brand !== undefined) product.brand = data.brand;
    if (data.description !== undefined) product.description = data.description;
    if (data.categoryId !== undefined) product.categoryId = data.categoryId;
    if (data.categoryName !== undefined) product.categoryName = data.categoryName;
    if (data.price !== undefined) product.price = data.price;
    if (data.discountPrice !== undefined) product.discountPrice = data.discountPrice;
    if (data.stock !== undefined) {
      product.stock = data.stock;
      if (product.stock <= 0) product.availability = 'OUT_OF_STOCK';
      else if (product.stock <= 3) product.availability = 'LOW_STOCK';
      else product.availability = 'IN_STOCK';
    }
    if (data.availability !== undefined) {
      if (data.availability === 'UNAVAILABLE' || product.stock > 0 || data.availability === 'OUT_OF_STOCK') {
        product.availability = data.availability;
      }
    }
    if (data.unit !== undefined) product.unit = data.unit;
    if (data.sku !== undefined) product.sku = data.sku;
    if (data.images !== undefined) product.images = data.images;
    if (data.weightKg !== undefined) product.weightKg = data.weightKg;
    if (data.dimensions !== undefined) product.dimensions = data.dimensions;
    if (data.isArchived !== undefined) {
      product.isArchived = data.isArchived;
      product.archivedAt = data.isArchived ? new Date() : undefined;
      if (data.isArchived) {
        product.availability = 'UNAVAILABLE';
      }
    }

    await product.save();

    return NextResponse.json({
      success: true,
      product: toProductDTO(product.toObject()),
    });
  } catch (err: any) {
    console.error('Update product error:', err);
    return NextResponse.json({ error: 'Failed to update product' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const product = await ProductModel.findById(id);
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: product.shopId,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const hasHistoricalOrders = await OrderModel.exists({ 'items.productId': id });
    if (hasHistoricalOrders) {
      product.isArchived = true;
      product.availability = 'UNAVAILABLE';
      product.archivedAt = new Date();
      await product.save();
      return NextResponse.json({
        success: true,
        archived: true,
        product: toProductDTO(product.toObject()),
        message: 'Product referenced in historical orders was archived safely instead of deleted',
      });
    }

    await ProductModel.findByIdAndDelete(id);
    return NextResponse.json({ success: true, archived: false, message: 'Product removed' });
  } catch (err: any) {
    console.error('Delete product error:', err);
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}
