import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { applySafeShopUpdate } from '@/lib/shopMutation';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { toOwnerOrAdminShopDTO, toProductDTO, toPublicShopDTO } from '@/lib/dto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await connectDB();

    const shop: any = await ShopModel.findById(id).lean();
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const session = await getAuthenticatedSession(req);
    const isAdminOrOwner =
      session?.activeRole === 'ADMIN' || (session && shop.ownerId === session.userId);

    if (!isStorePubliclyOrderable(shop) && !isAdminOrOwner) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const products = await ProductModel.find({ shopId: id }).sort({ createdAt: -1 }).lean();

    return NextResponse.json({
      success: true,
      shop: isAdminOrOwner ? toOwnerOrAdminShopDTO(shop) : toPublicShopDTO(shop),
      products: products.map((p: any) => toProductDTO(p)),
    });
  } catch (err: any) {
    console.error('Get shop detail error:', err);
    return NextResponse.json({ error: 'Failed to retrieve shop' }, { status: 500 });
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

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: id,
      body,
      allowAdmin: true,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const shop = await ShopModel.findById(id);
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const updated = await applySafeShopUpdate({ shop, body, session });
    if (updated.errorResponse) return updated.errorResponse;

    return NextResponse.json({
      success: true,
      shop: updated.shopDto,
    });
  } catch (err: any) {
    console.error('Update shop error:', err);
    return NextResponse.json({ error: 'Failed to update shop' }, { status: 500 });
  }
}
