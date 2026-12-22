import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { CodRecordModel } from '@/models/CodRecord';
import { OrderModel } from '@/models/Order';
import { AdminActionModel } from '@/models/AdminAction';
import { financialLedgerService } from '@/services/FinancialLedgerService';

export const dynamic = 'force-dynamic';

const adminCodActionSchema = z.object({
  codRecordId: z.string().min(1),
  action: z.enum(['MARK_REMITTED', 'RECONCILE', 'DISPUTE', 'MARK_REFUNDED']),
  note: z.string().trim().min(5, 'Audit note of at least 5 characters is required').max(500),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status')?.trim();
    const discrepancy = searchParams.get('discrepancy')?.trim();

    const filter: Record<string, any> = {};
    if (status) filter.status = status;
    if (discrepancy && discrepancy !== 'ALL') filter.discrepancyType = discrepancy;

    const [records, pendingOrders] = await Promise.all([
      CodRecordModel.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
      OrderModel.find({
        paymentMethod: 'COD',
        orderStatus: { $in: ['DELIVERED', 'COMPLETED'] },
        codStatus: { $in: [null, 'PAYMENT_PENDING', 'RECONCILIATION_PENDING'] },
      })
        .select(
          '_id orderNumber shopOrderCode shopId shopName travellerId travellerName total totalPaise codStatus deliveredAt'
        )
        .sort({ deliveredAt: -1 })
        .limit(100)
        .lean(),
    ]);

    const summary = {
      totalRecords: records.length,
      awaitingCollectionOrders: pendingOrders.length,
      cashHeldByPartnersPaise: records
        .filter((r: any) => r.cashHolder === 'PARTNER')
        .reduce((s: number, r: any) => s + (r.collectedAmountPaise || 0), 0),
      discrepanciesCount: records.filter((r: any) => r.discrepancyPaise !== 0).length,
      reconciledCount: records.filter((r: any) => r.status === 'RECONCILED').length,
    };

    return NextResponse.json({
      success: true,
      summary,
      records,
      awaitingCollectionOrders: pendingOrders,
    });
  } catch (err: any) {
    console.error('Admin COD list error:', err);
    return NextResponse.json({ error: 'Failed to load COD reconciliation records' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `admin:cod:${session.userId}:${getClientIp(req)}`,
      40,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many requests.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = adminCodActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid COD action payload' },
        { status: 400 }
      );
    }

    const { codRecordId, action, note } = parsed.data;

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const rec: any = await CodRecordModel.findById(codRecordId, null, opt);
      if (!rec) {
        return { errorStatus: 404, errorMsg: 'COD record not found' };
      }

      const prevStatus = rec.status;
      const now = new Date();

      if (action === 'MARK_REMITTED' || action === 'RECONCILE') {
        if (rec.cashHolder !== 'PLATFORM_REMITTED' && rec.collectedAmountPaise > 0) {
          await financialLedgerService.recordBalancedTransaction(
            {
              idempotencyKey: `COD_REM:${rec._id.toString()}`,
              transactionType: 'COD_REMITTANCE',
              amountPaise: rec.collectedAmountPaise,
              lines: [
                {
                  account: 'PLATFORM_CASH_CLEARING',
                  entityType: 'PLATFORM',
                  entityId: 'platform',
                  direction: 'DEBIT',
                  amountPaise: rec.collectedAmountPaise,
                },
                {
                  account: 'PARTNER_COD_HELD',
                  entityType: 'PARTNER',
                  entityId: rec.collectorPartnerId,
                  direction: 'CREDIT',
                  amountPaise: rec.collectedAmountPaise,
                },
              ],
              orderId: rec.orderId,
              shopOrderCode: rec.shopOrderCode,
              shopId: rec.shopId,
              partnerId: rec.collectorPartnerId,
              actorId: session.userId,
              actorRole: 'ADMIN',
              reason: `Admin marked COD cash remitted/reconciled: ${note}`,
            },
            opt
          );
        }

        rec.status = 'RECONCILED';
        rec.cashHolder = 'PLATFORM_REMITTED';
        rec.reconciledBy = session.userId;
        rec.reconciledAt = now;
        rec.reconciliationNote = note;
        await rec.save(opt);

        await OrderModel.updateOne(
          { _id: rec.orderId },
          { $set: { codStatus: 'RECONCILED', paymentStatus: 'PAID' } },
          opt
        );

        await financialLedgerService.releaseConfirmedOrderTips(
          {
            orderId: rec.orderId,
            actorId: session.userId,
            actorRole: 'ADMIN',
          },
          opt
        );
      } else if (action === 'DISPUTE') {
        rec.status = 'PAYMENT_DISPUTED';
        rec.cashHolder = 'DISPUTED';
        rec.reconciledBy = session.userId;
        rec.reconciledAt = now;
        rec.reconciliationNote = note;
        await rec.save(opt);

        await OrderModel.updateOne(
          { _id: rec.orderId },
          { $set: { codStatus: 'PAYMENT_DISPUTED' } },
          opt
        );
      } else if (action === 'MARK_REFUNDED') {
        rec.status = 'REFUNDED';
        rec.reconciledBy = session.userId;
        rec.reconciledAt = now;
        rec.reconciliationNote = note;
        await rec.save(opt);

        await OrderModel.updateOne(
          { _id: rec.orderId },
          { $set: { codStatus: 'REFUNDED', paymentStatus: 'REFUNDED' } },
          opt
        );
      }

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: `COD_${action}`,
            targetType: 'ORDER',
            targetId: rec.orderId,
            previousStatus: prevStatus,
            newStatus: rec.status,
            reason: note,
            details: {
              codRecordId: rec._id.toString(),
              collectedAmountPaise: rec.collectedAmountPaise,
              expectedAmountPaise: rec.expectedAmountPaise,
              discrepancyPaise: rec.discrepancyPaise,
            },
            ipAddress: getClientIp(req),
          },
        ],
        opt
      );

      return { record: rec.toObject() };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    return NextResponse.json({ success: true, record: result.record });
  } catch (err: any) {
    console.error('Admin COD update error:', err);
    return NextResponse.json({ error: 'Failed to update COD reconciliation' }, { status: 500 });
  }
}
