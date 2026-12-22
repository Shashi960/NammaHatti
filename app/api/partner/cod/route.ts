import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { OrderModel } from '@/models/Order';
import { CodRecordModel } from '@/models/CodRecord';
import { RiskAlertModel } from '@/models/RiskAlert';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { toPaise } from '@/lib/money';

export const dynamic = 'force-dynamic';

const submitCodSchema = z.object({
  orderId: z.string().min(1),
  collectedAmountRupees: z.number().min(0).max(1000000).optional(),
  collectedAmountPaise: z.number().int().min(0).max(100000000).optional(),
  note: z.string().trim().max(300).optional().default(''),
});

/**
 * GET /api/partner/cod
 * Lists COD orders assigned to this verified partner and their collection/reconciliation state.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    await connectDB();
    const [codOrders, codRecords, balances] = await Promise.all([
      OrderModel.find({
        travellerId: session.userId,
        paymentMethod: 'COD',
        orderStatus: { $in: ['DELIVERED', 'COMPLETED'] },
      })
        .select(
          '_id orderNumber shopOrderCode shopId shopName total totalPaise postDeliveryTipPaise orderStatus codStatus paymentStatus deliveredAt'
        )
        .sort({ deliveredAt: -1 })
        .limit(100)
        .lean(),
      CodRecordModel.find({ collectorPartnerId: session.userId })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      financialLedgerService.summarizeAccounts({ partnerId: session.userId }),
    ]);

    const recordByOrderId = new Map(codRecords.map((r: any) => [r.orderId, r]));
    const items = codOrders.map((o: any) => {
      const rec: any = recordByOrderId.get(o._id.toString());
      const basePaise = Number.isInteger(o.totalPaise) ? o.totalPaise : toPaise(o.total || 0);
      const expectedAmountPaise = basePaise + (o.postDeliveryTipPaise || 0);
      return {
        orderId: o._id.toString(),
        orderNumber: o.orderNumber,
        shopOrderCode: o.shopOrderCode || '',
        shopName: o.shopName,
        orderStatus: o.orderStatus,
        expectedAmountPaise,
        codStatus: rec?.status || o.codStatus || 'PAYMENT_PENDING',
        collectedAmountPaise: rec?.collectedAmountPaise ?? null,
        discrepancyPaise: rec?.discrepancyPaise ?? 0,
        discrepancyType: rec?.discrepancyType ?? null,
        cashHolder: rec?.cashHolder ?? null,
        collectedAt: rec?.collectedAt || null,
        reconciledAt: rec?.reconciledAt || null,
      };
    });

    return NextResponse.json({
      success: true,
      partnerCodHeldPaise: balances.PARTNER_COD_HELD,
      items,
      records: codRecords,
    });
  } catch (err: any) {
    console.error('Partner COD list error:', err);
    return NextResponse.json({ error: 'Failed to load COD records' }, { status: 500 });
  }
}

/**
 * POST /api/partner/cod
 * Records physical cash collection for a delivered COD order (separate from Delivery PIN verification).
 * Detects exact match, underpayment, or overpayment and prevents duplicate collection records.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `partner:cod:${session.userId}:${getClientIp(req)}`,
      30,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many COD submission requests.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const parsed = submitCodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid COD collection payload' },
        { status: 400 }
      );
    }

    const collectedAmountPaise =
      typeof parsed.data.collectedAmountPaise === 'number'
        ? parsed.data.collectedAmountPaise
        : typeof parsed.data.collectedAmountRupees === 'number'
        ? toPaise(parsed.data.collectedAmountRupees)
        : -1;

    if (!Number.isInteger(collectedAmountPaise) || collectedAmountPaise < 0) {
      return NextResponse.json(
        { error: 'collectedAmountPaise or collectedAmountRupees must be a valid non-negative amount' },
        { status: 400 }
      );
    }

    const { orderId, note } = parsed.data;

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const order: any = await OrderModel.findById(orderId, null, opt);
      if (!order) {
        return { errorStatus: 404, errorMsg: 'Order not found' };
      }
      if (order.travellerId !== session.userId) {
        return { errorStatus: 403, errorMsg: 'Forbidden: Order is not assigned to you' };
      }
      if (order.paymentMethod !== 'COD') {
        return { errorStatus: 400, errorMsg: 'Order is not a Cash-on-Delivery order' };
      }
      if (!['DELIVERED', 'COMPLETED'].includes(order.orderStatus)) {
        return {
          errorStatus: 400,
          errorMsg: 'Cash collection can only be recorded after delivery handover',
        };
      }

      const existing = await CodRecordModel.findOne({ orderId }, null, opt).lean();
      if (existing) {
        return {
          errorStatus: 409,
          errorMsg: 'COD cash collection has already been recorded for this order',
        };
      }

      const expectedBasePaise = Number.isInteger(order.totalPaise)
        ? order.totalPaise
        : toPaise(order.total || 0);
      const expectedAmountPaise = expectedBasePaise + (order.postDeliveryTipPaise || 0);
      const discrepancyPaise = collectedAmountPaise - expectedAmountPaise;
      const discrepancyType =
        discrepancyPaise === 0
          ? 'EXACT'
          : discrepancyPaise < 0
          ? 'UNDERPAYMENT'
          : 'OVERPAYMENT';
      const nextCodStatus = discrepancyPaise === 0 ? 'CASH_COLLECTED' : 'PAYMENT_DISPUTED';

      let ledgerRef = '';
      if (collectedAmountPaise > 0) {
        const { entry } = await financialLedgerService.recordBalancedTransaction(
          {
            idempotencyKey: `COD_COL:${orderId}`,
            transactionType: 'COD_COLLECTION',
            amountPaise: collectedAmountPaise,
            lines: [
              {
                account: 'PARTNER_COD_HELD',
                entityType: 'PARTNER',
                entityId: session.userId,
                direction: 'DEBIT',
                amountPaise: collectedAmountPaise,
              },
              {
                account: 'CUSTOMER_RECEIVABLE',
                entityType: 'CUSTOMER',
                entityId: order.customerId,
                direction: 'CREDIT',
                amountPaise: collectedAmountPaise,
              },
            ],
            checkoutSessionId: order.checkoutSessionId,
            checkoutCode: order.checkoutCode,
            orderId,
            shopOrderCode: order.shopOrderCode,
            shopId: order.shopId,
            partnerId: session.userId,
            actorId: session.userId,
            actorRole: 'TRAVELLER',
            reason:
              discrepancyPaise === 0
                ? `COD cash collected (exact ₹${(collectedAmountPaise / 100).toFixed(2)})`
                : `COD cash collected with ${discrepancyType}: collected ₹${(collectedAmountPaise / 100).toFixed(2)} vs expected ₹${(expectedAmountPaise / 100).toFixed(2)}`,
          },
          opt
        );
        ledgerRef = entry?.transactionRef || '';
      }

      const [codDoc] = await CodRecordModel.create(
        [
          {
            orderId,
            shopOrderCode: order.shopOrderCode,
            orderNumber: order.orderNumber,
            shopId: order.shopId,
            customerId: order.customerId,
            collectorPartnerId: session.userId,
            collectorPartnerName: session.name,
            expectedAmountPaise,
            collectedAmountPaise,
            tipCollectedPaise: (order.tipPaise || 0) + (order.postDeliveryTipPaise || 0),
            discrepancyPaise,
            discrepancyType,
            status: nextCodStatus,
            cashHolder: discrepancyPaise === 0 ? 'PARTNER' : 'DISPUTED',
            collectedAt: new Date(),
            reconciliationNote: note,
            ledgerTransactionRef: ledgerRef,
          },
        ],
        opt
      );

      await OrderModel.updateOne(
        { _id: orderId },
        {
          $set: {
            codStatus: nextCodStatus,
          },
        },
        opt
      );

      if (discrepancyPaise !== 0) {
        const alertCode = `ALT-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        await RiskAlertModel.updateOne(
          { dedupeKey: `COD_DISCREPANCY:${orderId}`, status: { $in: ['OPEN', 'ACKNOWLEDGED'] } },
          {
            $setOnInsert: {
              alertCode,
              dedupeKey: `COD_DISCREPANCY:${orderId}`,
              category: 'COD_DISCREPANCY',
              severity: 'HIGH',
              entityType: 'ORDER',
              entityId: orderId,
              title: `COD ${discrepancyType} on Order #${order.orderNumber}`,
              description: `Expected ₹${(expectedAmountPaise / 100).toFixed(2)}, partner reported ₹${(collectedAmountPaise / 100).toFixed(2)} (diff ${discrepancyPaise} paise). Manual admin reconciliation required.`,
              metricValue: Math.abs(discrepancyPaise),
              status: 'OPEN',
            },
          },
          { upsert: true, ...opt }
        );
      }

      return { codRecord: codDoc.toObject() };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    return NextResponse.json(
      {
        success: true,
        codRecord: result.codRecord,
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json(
        { error: 'Duplicate COD collection record rejected' },
        { status: 409 }
      );
    }
    console.error('Partner COD submit error:', err);
    return NextResponse.json({ error: 'Failed to submit COD collection' }, { status: 500 });
  }
}
