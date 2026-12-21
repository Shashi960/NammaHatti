import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { applySafeShopUpdate } from '@/lib/shopMutation';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: id,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(storeCheck.shop),
    });
  } catch (err: any) {
    console.error('Get business store detail error:', err);
    return NextResponse.json({ error: 'Failed to retrieve store' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json();
    await connectDB();

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: id,
      body,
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
    console.error('Update business store error:', err);
    return NextResponse.json({ error: 'Failed to update store' }, { status: 500 });
  }
}
