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

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const url = new URL(req.url);
    const status = url.searchParams.get('status');
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 1), 100);

    const query: any = {};

    if (session.role === 'CUSTOMER') {
      query.customerId = session.userId;
    } else if (session.role === 'SHOP') {
      if (!session.shopId) {
        return NextResponse.json({ success: true, count: 0, orders: [] });
      }
      query.shopId = session.shopId;
    } else if (session.role === 'TRAVELLER') {
      query.travellerId = session.userId;
    }

    if (status && status !== 'all') {
      query.orderStatus = status;
    }

    const orders: any[] = await OrderModel.find(query).sort({ createdAt: -1 }).limit(limit).lean();

    const sanitized = orders.map((ord: any) => {
      if (session.role === 'ADMIN') return toAdminOrderDTO(ord);
      if (ord.customerId === session.userId) return toCustomerOrderDTO(ord);
      if (session.role === 'SHOP' && ord.shopId === session.shopId) return toShopOrderDTO(ord);
      return toTravellerOrderDTO(ord);
    });

    return NextResponse.json({ success: true, count: sanitized.length, orders: sanitized });
  } catch (err: any) {
    console.error('Get orders error:', err);
    return NextResponse.json({ error: 'Failed to retrieve orders' }, { status: 500 });
  }
}
