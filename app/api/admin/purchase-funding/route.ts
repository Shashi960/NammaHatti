import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { PurchaseAdvanceModel } from '@/models/PurchaseAdvance';
import { AssistedTaskModel } from '@/models/AssistedTask';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { verifyCsrfOrigin } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  await connectDB();
  const todayKey = new Date().toISOString().slice(0, 10);
  const [advances, todayAgg] = await Promise.all([
    PurchaseAdvanceModel.find({}).sort({ createdAt: -1 }).limit(100).lean(),
    PurchaseAdvanceModel.aggregate([
      { $match: { budgetDateKey: todayKey, reimbursementStatus: { $ne: 'CANCELLED' } } },
      { $group: { _id: null, totalAuthorizedPaise: { $sum: '$authorizedAmountPaise' } } },
    ]),
  ]);

  return NextResponse.json({
    advances,
    todayAuthorizedPaise: todayAgg[0]?.totalAuthorizedPaise || 0,
  });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const action = body?.action as 'AUTHORIZE_ADVANCE' | 'SETTLE_RECEIPT';
    await connectDB();

    if (action === 'AUTHORIZE_ADVANCE') {
      const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
      const amountPaise = Math.round(Number(body?.authorizedAmountPaise));
      if (!taskId || !Number.isFinite(amountPaise) || amountPaise <= 0) {
        return NextResponse.json({ error: 'taskId and positive authorizedAmountPaise are required' }, { status: 400 });
      }

      const rules = (await BusinessRulesModel.findOne({}).lean()) || DEFAULT_BUSINESS_RULES;
      const limits = (rules as any)?.assistedShopping || DEFAULT_BUSINESS_RULES.assistedShopping || {};
      if ((limits?.maxPerTaskAdvancePaise || 0) > 0 && amountPaise > limits.maxPerTaskAdvancePaise) {
        return NextResponse.json(
          { error: `Advance exceeds per-task limit of ₹${Math.round(limits.maxPerTaskAdvancePaise / 100)}` },
          { status: 400 }
        );
      }

      const todayKey = new Date().toISOString().slice(0, 10);
      const { result } = await runWithTransaction(async (dbSession) => {
        const task = await AssistedTaskModel.findOne({ taskId }).session(dbSession).lean();
        if (!task || !task.assignedPartnerId) {
          throw new Error('Assigned assisted task not found');
        }

        const dayAgg = await PurchaseAdvanceModel.aggregate([
          { $match: { budgetDateKey: todayKey, reimbursementStatus: { $ne: 'CANCELLED' } } },
          { $group: { _id: null, total: { $sum: '$authorizedAmountPaise' } } },
        ]).session(dbSession);
        const currentSpend = dayAgg[0]?.total || 0;
        if ((limits?.dailyPurchaseBudgetPaise || 0) > 0 && currentSpend + amountPaise > limits.dailyPurchaseBudgetPaise) {
          throw new Error('Daily company purchase budget exceeded');
        }

        const advanceId = `ADV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const [adv] = await PurchaseAdvanceModel.create(
          [
            {
              advanceId,
              taskId,
              requestId: task.requestId,
              partnerId: task.assignedPartnerId,
              budgetDateKey: todayKey,
              authorizedAmountPaise: amountPaise,
              advancedAmountPaise: amountPaise,
              reimbursementStatus: 'ADVANCED',
              authorizedByAdminId: session.userId,
            },
          ],
          { session: dbSession }
        );

        return adv.toObject();
      });

      return NextResponse.json({ advance: result }, { status: 201 });
    }

    if (action === 'SETTLE_RECEIPT') {
      const advanceId = typeof body?.advanceId === 'string' ? body.advanceId.trim() : '';
      const actualPurchasePaise = Math.round(Number(body?.actualPurchasePaise));
      const receiptHash = typeof body?.receiptHash === 'string' ? body.receiptHash.trim() : '';
      const receiptUploadId = typeof body?.receiptUploadId === 'string' ? body.receiptUploadId.trim() : '';
      if (!advanceId || !Number.isFinite(actualPurchasePaise) || actualPurchasePaise < 0 || !receiptHash) {
        return NextResponse.json({ error: 'advanceId, actualPurchasePaise, and receiptHash are required' }, { status: 400 });
      }

      const { result } = await runWithTransaction(async (dbSession) => {
        const adv = await PurchaseAdvanceModel.findOne({ advanceId }).session(dbSession);
        if (!adv) throw new Error('Purchase advance not found');
        if (adv.reimbursementStatus === 'SETTLED') {
          throw new Error('CONFLICT: Advance already settled');
        }

        const dupReceipt = await PurchaseAdvanceModel.findOne({
          receiptHash,
          advanceId: { $ne: advanceId },
        })
          .session(dbSession)
          .lean();
        if (dupReceipt) {
          throw new Error('CONFLICT: Duplicate receipt hash already reimbursed');
        }

        const unusedAdvancePaise = Math.max(0, adv.advancedAmountPaise - actualPurchasePaise);
        adv.actualPurchasePaise = actualPurchasePaise;
        adv.unusedAdvancePaise = unusedAdvancePaise;
        adv.receiptHash = receiptHash;
        adv.receiptUploadId = receiptUploadId;
        adv.reimbursementStatus = 'SETTLED';
        adv.settledByAdminId = session.userId;

        const txRef = `FIN-AST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        if (actualPurchasePaise > 0) {
          await FinancialLedgerModel.create(
            [
              {
                transactionRef: txRef,
                idempotencyKey: `assisted-settle:${advanceId}`,
                transactionType: 'SETTLEMENT_PAYOUT',
                amountPaise: actualPurchasePaise,
                lines: [
                  { account: 'CUSTOMER_RECEIVABLE', entityType: 'CUSTOMER', entityId: adv.requestId, direction: 'DEBIT', amountPaise: actualPurchasePaise, memo: `Assisted purchase ${adv.taskId}` },
                  { account: 'SHOP_PAYABLE', entityType: 'SHOP', entityId: adv.taskId, direction: 'CREDIT', amountPaise: actualPurchasePaise, memo: `Merchant purchase settled ${adv.taskId}` },
                ],
                actorId: session.userId,
                actorRole: 'ADMIN',
                reason: `Assisted purchase receipt settlement (${advanceId})`,
              },
            ],
            { session: dbSession }
          );
          adv.ledgerEntryId = txRef;
        }

        await adv.save({ session: dbSession });
        return adv.toObject();
      });

      return NextResponse.json({ advance: result });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    if (err?.code === 11000 || err?.message?.startsWith('CONFLICT:')) {
      return NextResponse.json({ error: err?.message || 'Duplicate funding or receipt submission' }, { status: 409 });
    }
    return NextResponse.json({ error: err?.message || 'Purchase funding error' }, { status: 400 });
  }
}
