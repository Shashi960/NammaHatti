import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { requireAuthenticatedRequest } from '@/lib/auth';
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

    const isOwner = order.customerId === session.userId;
    const isShop = Boolean(session.shopId && order.shopId === session.shopId);
    const isTraveller = order.travellerId === session.userId;
    const isAdmin = session.role === 'ADMIN';

    if (!isOwner && !isShop && !isTraveller && !isAdmin) {
      return NextResponse.json({ error: 'Forbidden: Access denied to this order' }, { status: 403 });
    }

    const dto = isAdmin
      ? toAdminOrderDTO(order)
      : isOwner
      ? toCustomerOrderDTO(order)
      : isShop
      ? toShopOrderDTO(order)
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
