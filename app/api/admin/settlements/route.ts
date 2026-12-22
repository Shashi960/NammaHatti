import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { SettlementRecordModel } from '@/models/SettlementRecord';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
import { AdminActionModel } from '@/models/AdminAction';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { toPaise } from '@/lib/money';

export const dynamic = 'force-dynamic';

const createSettlementSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
  recipientType: z.enum(['SHOP', 'PARTNER']),
  recipientId: z.string().min(1),
  amountRupees: z.number().positive().max(10000000).optional(),
  amountPaise: z.number().int().positive().max(1000000000).optional(),
  paymentMode: z
    .enum(['MANUAL_BANK_TRANSFER', 'MANUAL_UPI_RECORD', 'CASH_ADJUSTMENT', 'OTHER'])
    .default('MANUAL_BANK_TRANSFER'),
  externalReference: z.string().trim().max(120).optional().default(''),
  auditReason: z.string().trim().min(5, 'Audit reason of at least 5 characters is required').max(500),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status')?.trim();
    const recipientType = searchParams.get('recipientType')?.trim();

    const filter: Record<string, any> = {};
    if (status) filter.status = status;
    if (recipientType) filter.recipientType = recipientType;

    const settlements = await SettlementRecordModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    return NextResponse.json({
      success: true,
      settlements,
    });
  } catch (err: any) {
    console.error('Admin settlements list error:', err);
    return NextResponse.json({ error: 'Failed to load settlements' }, { status: 500 });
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
      `admin:settlement:create:${session.userId}:${getClientIp(req)}`,
      30,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many settlement requests.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = createSettlementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid settlement request payload' },
        { status: 400 }
      );
    }

    const amountPaise =
      typeof parsed.data.amountPaise === 'number'
        ? parsed.data.amountPaise
        : typeof parsed.data.amountRupees === 'number'
        ? toPaise(parsed.data.amountRupees)
        : 0;

    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      return NextResponse.json(
        { error: 'Settlement amount must be a positive integer in paise' },
        { status: 400 }
      );
    }

    const idempotencyKey =
      req.headers.get('idempotency-key')?.trim() ||
      parsed.data.idempotencyKey?.trim() ||
      `SETREQ-${crypto.randomUUID()}`;

    await connectDB();
    const existing = await SettlementRecordModel.findOne({ idempotencyKey }).lean();
    if (existing) {
      return NextResponse.json({
        success: true,
        idempotentReplay: true,
        settlement: existing,
      });
    }

    const { recipientType, recipientId, paymentMode, externalReference, auditReason } = parsed.data;

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      let recipientName = '';
      let shopId: string | undefined = undefined;
      let totalPayablePaise = 0;

      if (recipientType === 'SHOP') {
        const shop: any = await ShopModel.findOneAndUpdate(
          { _id: recipientId },
          { $inc: { settlementConcurrencySeq: 1 } },
          { returnDocument: 'after', projection: { businessName: 1 }, ...opt }
        ).lean();
        if (!shop) {
          return { errorStatus: 404, errorMsg: 'Shop not found' };
        }
        recipientName = shop.businessName;
        shopId = recipientId;
        totalPayablePaise = await financialLedgerService.getAccountBalance(
          'SHOP_PAYABLE',
          'SHOP',
          recipientId,
          opt
        );
      } else {
        const usr: any = await UserModel.findOneAndUpdate(
          { _id: recipientId },
          { $inc: { settlementConcurrencySeq: 1 } },
          { returnDocument: 'after', projection: { name: 1 }, ...opt }
        ).lean();
        if (!usr) {
          return { errorStatus: 404, errorMsg: 'Delivery partner not found' };
        }
        recipientName = usr.name;
        const baseBal = await financialLedgerService.getAccountBalance(
          'PARTNER_PAYABLE',
          'PARTNER',
          recipientId,
          opt
        );
        const tipBal = await financialLedgerService.getAccountBalance(
          'PARTNER_TIP_PAYABLE',
          'PARTNER',
          recipientId,
          opt
        );
        totalPayablePaise = baseBal + tipBal;
      }

      const activeReserved: any[] = await SettlementRecordModel.find(
        {
          recipientType,
          recipientId,
          status: { $in: ['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED'] },
        },
        'amountPaise',
        opt
      ).lean();

      const reservedPaise = activeReserved.reduce((s, r) => s + (r.amountPaise || 0), 0);
      const eligibleBalancePaise = Math.max(0, totalPayablePaise - reservedPaise);

      if (amountPaise > eligibleBalancePaise) {
        return {
          errorStatus: 409,
          errorMsg: `Requested settlement (₹${(amountPaise / 100).toFixed(2)}) exceeds eligible payable balance (₹${(eligibleBalancePaise / 100).toFixed(2)})`,
        };
      }

      const settlementRef = `STL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const [created] = await SettlementRecordModel.create(
        [
          {
            settlementRef,
            idempotencyKey,
            recipientType,
            recipientId,
            recipientName,
            shopId,
            amountPaise,
            status: 'PENDING_SETTLEMENT',
            paymentMode,
            externalReference,
            auditReason,
            createdBy: session.userId,
          },
        ],
        opt
      );

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: 'SETTLEMENT_CREATE',
            targetType: recipientType === 'SHOP' ? 'SHOP' : 'PARTNER',
            targetId: recipientId,
            previousStatus: 'NONE',
            newStatus: 'PENDING_SETTLEMENT',
            reason: auditReason,
            details: {
              settlementId: created._id.toString(),
              settlementRef,
              amountPaise,
              eligibleBalanceAtCreationPaise: eligibleBalancePaise,
            },
            ipAddress: getClientIp(req),
          },
        ],
        opt
      );

      return { settlement: created.toObject() };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    return NextResponse.json({ success: true, settlement: result.settlement }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json(
        { error: 'Duplicate settlement request detected' },
        { status: 409 }
      );
    }
    console.error('Create settlement error:', err);
    return NextResponse.json({ error: 'Failed to create settlement record' }, { status: 500 });
  }
}
