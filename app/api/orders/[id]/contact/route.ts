import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { AdminActionModel } from '@/models/AdminAction';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';

export const dynamic = 'force-dynamic';

/**
 * GET /api/orders/[id]/contact?target=partner|customer|shop
 * Server-authoritative, order-scoped calling authorization.
 * - Customer -> Assigned Partner: active delivery states only
 * - Partner -> Customer: ONLY after verified physical pickup (PICKED_UP | OUT_FOR_DELIVERY)
 * - Partner <-> Shop: ONLY during active pickup assignment (TRAVELLER_ASSIGNED)
 * - Admin: authorized with audit log
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  const target = (new URL(req.url).searchParams.get('target') || '').trim().toLowerCase();
  if (!['partner', 'customer', 'shop'].includes(target)) {
    return NextResponse.json({ error: 'target query param must be partner, customer, or shop' }, { status: 400 });
  }

  const { id } = await context.params;
  await connectDB();

  const rules = (await BusinessRulesModel.findOne({}).lean()) || DEFAULT_BUSINESS_RULES;
  const directCallingEnabled = (rules as any)?.assistedShopping?.directCallingEnabled !== false;
  if (!directCallingEnabled) {
    return NextResponse.json({ error: 'Direct calling is disabled; please use support.' }, { status: 403 });
  }

  const order: any = await OrderModel.findById(id).lean();
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const isAdmin = session.activeRole === 'ADMIN' || session.role === 'ADMIN';
  const isCustomer = String(order.customerId) === session.userId;
  const isAssignedPartner = Boolean(order.travellerId && String(order.travellerId) === session.userId);
  const shop: any = await ShopModel.findById(order.shopId).select('ownerId phone businessName').lean();
  const isShopOwner = Boolean(shop && String(shop.ownerId) === session.userId);

  if (!isAdmin && !isCustomer && !isAssignedPartner && !isShopOwner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const status = String(order.orderStatus || '');
  const terminal = ['CANCELLED', 'COMPLETED', 'DELIVERED'].includes(status);
  if (!isAdmin && terminal) {
    return NextResponse.json(
      { error: 'Order-scoped calling access ends once an order is completed or cancelled' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let phone = '';
  let label = '';

  if (target === 'partner') {
    if (!order.travellerId) {
      return NextResponse.json({ error: 'No partner currently assigned' }, { status: 404 });
    }
    if (!isAdmin) {
      if (isCustomer && !['TRAVELLER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(status)) {
        return NextResponse.json({ error: 'Partner calling unavailable in current order state' }, { status: 403 });
      }
      if (isShopOwner && status !== 'TRAVELLER_ASSIGNED') {
        return NextResponse.json({ error: 'Shop-to-partner calling ends after pickup handover' }, { status: 403 });
      }
    }
    const partner = await UserModel.findById(order.travellerId).select('phone name').lean();
    phone = partner?.phone || '';
    label = partner?.name || 'Delivery Partner';
  } else if (target === 'customer') {
    if (!isAdmin && (!isAssignedPartner || !['PICKED_UP', 'OUT_FOR_DELIVERY'].includes(status))) {
      return NextResponse.json(
        { error: 'Customer phone number is hidden until verified pickup' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const cust = await UserModel.findById(order.customerId).select('phone name').lean();
    phone = cust?.phone || '';
    label = cust?.name || 'Customer';
  } else if (target === 'shop') {
    if (!isAdmin && (!isAssignedPartner || status !== 'TRAVELLER_ASSIGNED')) {
      return NextResponse.json({ error: 'Partner-to-shop calling is only active during pickup' }, { status: 403 });
    }
    phone = shop?.phone || '';
    label = shop?.businessName || 'Local Shop';
  }

  if (!phone) {
    return NextResponse.json({ error: 'Contact number unavailable' }, { status: 404 });
  }

  if (isAdmin) {
    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'ADMIN_ORDER_CONTACT_ACCESS',
      targetType: 'ORDER',
      targetId: String(order._id),
      details: { target },
    });
  }

  const sanitizedPhone = phone.replace(/[^+\d]/g, '');
  return NextResponse.json(
    {
      label,
      phone: sanitizedPhone,
      telUrl: `tel:${sanitizedPhone}`,
      privacyNotice: 'Ordinary phone calls reveal your phone number to the recipient.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
