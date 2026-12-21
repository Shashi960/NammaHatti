import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import {
  toAdminOrderDTO,
  toCustomerOrderDTO,
  toShopOrderDTO,
  toTravellerOrderDTO,
} from '@/lib/dto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const order: any = await OrderModel.findById(id).lean();
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (session.activeRole === 'SHOP') {
      const storeCheck = await authorizeBusinessStoreAccess(req, session, {
        pathStoreId: order.shopId,
      });
      if (storeCheck.errorResponse) return storeCheck.errorResponse;
    } else if (session.activeRole === 'TRAVELLER') {
      const partnerAuth = await authorizeOperationalDeliveryPartner(session);
      if (!partnerAuth.authorized && partnerAuth.errorResponse) {
        return partnerAuth.errorResponse;
      }
    }

    const orderShop: any =
      session.activeRole === 'SHOP'
        ? await ShopModel.findById(order.shopId).select('ownerId').lean()
        : null;

    const isOwner = session.activeRole === 'CUSTOMER' && order.customerId === session.userId;
    const isShop = Boolean(session.activeRole === 'SHOP' && orderShop?.ownerId === session.userId);
    const isTraveller = session.activeRole === 'TRAVELLER' && order.travellerId === session.userId;
    const isAdmin = session.activeRole === 'ADMIN';

    if (!isOwner && !isShop && !isTraveller && !isAdmin) {
      return NextResponse.json({ error: 'Forbidden: Access denied to this order' }, { status: 403 });
    }

    const dto = isAdmin
      ? toAdminOrderDTO(order)
      : isShop
      ? toShopOrderDTO(order)
      : isOwner
      ? toCustomerOrderDTO(order)
      : toTravellerOrderDTO(order);

    return NextResponse.json({
      success: true,
      order: dto,
    });
  } catch (err: any) {
    console.error('Get order detail error:', err);
    return NextResponse.json({ error: 'Failed to retrieve order' }, { status: 500 });
  }
}
