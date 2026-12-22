import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { postDeliveryTipSchema } from '@/schemas/index';
import { OrderModel } from '@/models/Order';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { notificationService } from '@/services/NotificationService';
import { toCustomerOrderDTO } from '@/lib/dto';
import { toPaise } from '@/lib/money';

/**
 * POST /api/orders/[id]/tip
 * Allows the ordering customer to add a post-delivery optional partner tip once on a delivered/completed order.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const rate = await checkSharedRateLimit(
      `order:tip:${session.userId}:${id}:${getClientIp(req)}`,
      10,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many tip requests. Please wait.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = postDeliveryTipSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Valid tip amount is required' },
        { status: 400 }
      );
    }

    const tipPaise =
      typeof parsed.data.tipPaise === 'number'
        ? parsed.data.tipPaise
        : typeof parsed.data.tipRupees === 'number'
        ? toPaise(parsed.data.tipRupees)
        : 0;

    if (!Number.isInteger(tipPaise) || tipPaise <= 0 || tipPaise > 500000) {
      return NextResponse.json(
        { error: 'Post-delivery tip must be between ₹1 and ₹5,000' },
        { status: 400 }
      );
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const order: any = await OrderModel.findById(id, null, opt);
      if (!order) {
        return { errorStatus: 404, errorMsg: 'Order not found' };
      }
      if (order.customerId !== session.userId) {
        return { errorStatus: 403, errorMsg: 'Forbidden: Only the ordering customer can add a tip' };
      }
      if (!['DELIVERED', 'COMPLETED'].includes(order.orderStatus)) {
        return {
          errorStatus: 400,
          errorMsg: 'Post-delivery tips can only be added after order delivery is confirmed',
        };
      }
      if (!order.travellerId) {
        return { errorStatus: 400, errorMsg: 'No delivery partner is assigned to this order' };
      }
      if ((order.postDeliveryTipPaise || 0) > 0) {
        return {
          errorStatus: 409,
          errorMsg: 'A post-delivery tip has already been added to this order',
        };
      }

      const locked: any = await OrderModel.findOneAndUpdate(
        {
          _id: id,
          customerId: session.userId,
          orderStatus: { $in: ['DELIVERED', 'COMPLETED'] },
          postDeliveryTipPaise: { $in: [0, null, undefined] },
        },
        {
          $set: {
            postDeliveryTipPaise: tipPaise,
            postDeliveryTipAt: new Date(),
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!locked) {
        return { errorStatus: 409, errorMsg: 'Post-delivery tip was already submitted' };
      }

      const { entry } = await financialLedgerService.recordPostDeliveryTip(
        {
          order: locked.toObject ? locked.toObject() : locked,
          tipPaise,
          actorId: session.userId,
        },
        opt
      );

      return { order: locked.toObject(), transactionRef: entry?.transactionRef };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    if (result.order?.travellerId) {
      await notificationService.notify({
        userId: result.order.travellerId,
        title: 'Customer Tip Received!',
        message: `Customer added a ₹${(tipPaise / 100).toFixed(2)} appreciation tip on order #${result.order.orderNumber}.`,
        type: 'EARNINGS_CREDITED',
        entityType: 'ORDER',
        entityId: result.order._id.toString(),
      });
    }

    return NextResponse.json({
      success: true,
      transactionRef: result.transactionRef,
      order: toCustomerOrderDTO(result.order),
    });
  } catch (err: any) {
    console.error('Post-delivery tip error:', err);
    return NextResponse.json({ error: 'Failed to submit tip' }, { status: 500 });
  }
}
