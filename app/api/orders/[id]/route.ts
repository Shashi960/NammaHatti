import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import {
  toAdminOrderDTO,
  toAdminPackageDTO,
  toCustomerOrderDTO,
  toCustomerPackageDTO,
  toPartnerPackageDTO,
  toShopOrderDTO,
  toShopPackageDTO,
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

    const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
    const order: any = isObjectId
      ? await OrderModel.findById(id).lean()
      : await OrderModel.findOne({
          $or: [{ shopOrderCode: id }, { orderNumber: id }, { checkoutCode: id }],
        }).lean();
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    const resolvedOrderId = order._id.toString();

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

    const [pkgDocs, custodyDocs]: [any[], any[]] = await Promise.all([
      PackageModel.find({ orderId: resolvedOrderId }).sort({ sequenceNumber: 1 }).lean(),
      CustodyEventModel.find({ orderId: resolvedOrderId }).sort({ timestamp: 1 }).lean(),
    ]);
    const eventsByPkg = new Map<string, any[]>();
    for (const ev of custodyDocs) {
      const l = eventsByPkg.get(ev.packageId) || [];
      l.push(ev);
      eventsByPkg.set(ev.packageId, l);
    }

    const dto = isAdmin
      ? toAdminOrderDTO(order)
      : isShop
      ? toShopOrderDTO(order)
      : isOwner
      ? toCustomerOrderDTO(order)
      : toTravellerOrderDTO(order);

    const packagesDto = pkgDocs.map((pkg) => {
      const evs = eventsByPkg.get(pkg.packageId) || [];
      if (isAdmin) return toAdminPackageDTO(pkg, evs);
      if (isShop) return toShopPackageDTO(pkg, evs);
      if (isOwner) return toCustomerPackageDTO(pkg, evs);
      return toPartnerPackageDTO(pkg, evs, {
        currentPartnerId: session.userId,
        includePickupPin: true,
      });
    });

    return NextResponse.json(
      {
        success: true,
        order: dto,
        packages: packagesDto,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Get order detail error:', err);
    return NextResponse.json({ error: 'Failed to retrieve order' }, { status: 500 });
  }
}
