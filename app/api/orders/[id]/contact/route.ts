import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { OrderModel } from '@/models/Order';
import { AssistedTaskModel } from '@/models/AssistedTask';
import { UnregisteredMerchantModel } from '@/models/UnregisteredMerchant';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { AdminActionModel } from '@/models/AdminAction';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';

export const dynamic = 'force-dynamic';

/**
 * GET /api/orders/[id]/contact?target=partner|customer|shop|support&stopId=...
 * Server-authoritative, order- and assisted-task-scoped calling authorization.
 * - Customer -> Assigned Partner: active delivery states only
 * - Partner -> Customer: ONLY after verified physical pickup/collection
 * - Partner <-> Shop: ONLY during active pickup assignment
 * - Support: returns platform support contact for authenticated order/task participants
 * - Admin: authorized with audit log
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  const url = new URL(req.url);
  const target = (url.searchParams.get('target') || '').trim().toLowerCase();
  const stopId = (url.searchParams.get('stopId') || '').trim();
  if (!['partner', 'customer', 'shop', 'support'].includes(target)) {
    return NextResponse.json(
      { error: 'target query param must be partner, customer, shop, or support' },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  await connectDB();

  const rules: any = (await BusinessRulesModel.findOne({}).lean()) || DEFAULT_BUSINESS_RULES;
  const directCallingEnabled = rules?.assistedShopping?.directCallingEnabled !== false;

  if (target === 'support') {
    const supportPhone = String(rules?.supportPhone || process.env.SUPPORT_PHONE || '+918000000000').replace(
      /[^+\d]/g,
      ''
    );
    return NextResponse.json(
      {
        label: 'NammaPete Support',
        phone: supportPhone,
        telUrl: `tel:${supportPhone}`,
        privacyNotice: 'Contacting NammaPete support does not expose participant personal numbers.',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!directCallingEnabled) {
    return NextResponse.json({ error: 'Direct calling is disabled; please use support.' }, { status: 403 });
  }

  const isAdmin = session.activeRole === 'ADMIN' || session.role === 'ADMIN';

  // 1. Check ordinary Order first
  const order: any = mongoose.Types.ObjectId.isValid(id) ? await OrderModel.findById(id).lean() : null;
  if (order) {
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
        privacyNotice: 'Ordinary phone calls reveal your phone number to the recipient; saved numbers cannot be remotely revoked.',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // 2. Check AssistedTask (by taskId e.g. ATSK-... or _id)
  const taskQuery = mongoose.Types.ObjectId.isValid(id)
    ? { $or: [{ taskId: id }, { _id: id }] }
    : { taskId: id };
  const task: any = await AssistedTaskModel.findOne(taskQuery).lean();
  if (!task) return NextResponse.json({ error: 'Order or assisted task not found' }, { status: 404 });

  const isCustomer = String(task.customerId) === session.userId;
  const isAssignedPartner = Boolean(task.assignedPartnerId && String(task.assignedPartnerId) === session.userId);
  if (!isAdmin && !isCustomer && !isAssignedPartner) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const taskStatus = String(task.status || '');
  if (!isAdmin && ['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(taskStatus)) {
    return NextResponse.json(
      { error: 'Assisted-task calling access ends once the task is completed, cancelled, or expired' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let phone = '';
  let label = '';

  if (target === 'partner') {
    if (!task.assignedPartnerId) {
      return NextResponse.json({ error: 'No partner currently assigned to this assisted task' }, { status: 404 });
    }
    if (!isAdmin && !['ACCEPTED', 'IN_PROGRESS'].includes(taskStatus)) {
      return NextResponse.json({ error: 'Partner calling unavailable in current task state' }, { status: 403 });
    }
    const partner = await UserModel.findById(task.assignedPartnerId).select('phone name').lean();
    phone = partner?.phone || '';
    label = partner?.name || 'Delivery Partner';
  } else if (target === 'customer') {
    const anyCollected = Array.isArray(task.shopStops) && task.shopStops.some((s: any) => s.status === 'COLLECTED');
    if (!isAdmin && (!isAssignedPartner || !anyCollected)) {
      return NextResponse.json(
        { error: 'Customer phone number is hidden until verified collection of at least one stop' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const cust = await UserModel.findById(task.customerId).select('phone name').lean();
    phone = cust?.phone || '';
    label = cust?.name || 'Customer';
  } else if (target === 'shop') {
    if (!isAdmin && (!isAssignedPartner || !['ACCEPTED', 'IN_PROGRESS'].includes(taskStatus))) {
      return NextResponse.json({ error: 'Partner-to-shop calling is only active during collection' }, { status: 403 });
    }
    const stops = Array.isArray(task.shopStops) ? task.shopStops : [];
    const targetStop = (stopId ? stops.find((s: any) => s.stopId === stopId) : stops[0]) || stops[0];
    if (!targetStop) {
      return NextResponse.json({ error: 'No merchant stop found on task' }, { status: 404 });
    }
    if (targetStop.merchantType === 'UNREGISTERED_MERCHANT') {
      const um = await UnregisteredMerchantModel.findOne({ merchantRefId: targetStop.merchantId })
        .select('contactPhone shopName')
        .lean();
      phone = um?.contactPhone || '';
      label = um?.shopName || targetStop.merchantName;
    } else if (mongoose.Types.ObjectId.isValid(targetStop.merchantId)) {
      const sh = await ShopModel.findById(targetStop.merchantId).select('phone businessName').lean();
      phone = sh?.phone || '';
      label = sh?.businessName || targetStop.merchantName;
    }
  }

  if (!phone) {
    return NextResponse.json({ error: 'Contact number unavailable' }, { status: 404 });
  }

  if (isAdmin) {
    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'ADMIN_ASSISTED_TASK_CONTACT_ACCESS',
      targetType: 'ASSISTED_TASK',
      targetId: String(task.taskId),
      details: { target, stopId: stopId || undefined },
    });
  }

  const sanitizedPhone = phone.replace(/[^+\d]/g, '');
  return NextResponse.json(
    {
      label,
      phone: sanitizedPhone,
      telUrl: `tel:${sanitizedPhone}`,
      privacyNotice: 'Ordinary phone calls reveal your phone number to the recipient; saved numbers cannot be remotely revoked.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
