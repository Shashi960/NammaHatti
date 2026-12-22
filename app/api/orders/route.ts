import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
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
    const explicitStoreParam =
      url.searchParams.get('storeId') ||
      url.searchParams.get('shopId') ||
      req.headers.get('x-store-id') ||
      req.headers.get('x-shop-id');
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 1), 100);

    const query: any = {};

    if (session.activeRole === 'CUSTOMER') {
      query.customerId = session.userId;
    } else if (session.activeRole === 'SHOP') {
      const storeCheck = await authorizeBusinessStoreAccess(req, session);
      if (storeCheck.errorResponse) return storeCheck.errorResponse;

      if (explicitStoreParam && storeCheck.shop) {
        query.shopId = storeCheck.shop._id.toString();
      } else {
        const ownedShopIds = storeCheck.ownedShops.map((s) => s._id.toString());
        if (ownedShopIds.length === 0) {
          return NextResponse.json({ success: true, count: 0, orders: [] });
        }
        query.shopId = { $in: ownedShopIds };
      }
    } else if (session.activeRole === 'TRAVELLER') {
      const partnerAuth = await authorizeOperationalDeliveryPartner(session);
      if (!partnerAuth.authorized && partnerAuth.errorResponse) {
        return partnerAuth.errorResponse;
      }
      query.travellerId = session.userId;
    }

    if (status && status !== 'all') {
      query.orderStatus = status;
    }

    const orders: any[] = await OrderModel.find(query).sort({ createdAt: -1 }).limit(limit).lean();

    const sanitized = orders.map((ord: any) => {
      if (session.activeRole === 'ADMIN') return toAdminOrderDTO(ord);
      if (session.activeRole === 'SHOP') return toShopOrderDTO(ord);
      if (session.activeRole === 'TRAVELLER') return toTravellerOrderDTO(ord);
      return toCustomerOrderDTO(ord);
    });

    return NextResponse.json(
      { success: true, count: sanitized.length, orders: sanitized },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Get orders error:', err);
    return NextResponse.json({ error: 'Failed to retrieve orders' }, { status: 500 });
  }
}
