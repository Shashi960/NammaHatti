import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { PurchaseAdvanceModel } from '@/models/PurchaseAdvance';
import { PurchaseBudgetBucketModel } from '@/models/PurchaseBudgetBucket';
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
    const action = body?.action as 'AUTHORIZE_ADVANCE' | 'SETTLE_RECEIPT' | 'CANCEL_ADVANCE';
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
      const dailyLimitPaise = Number(limits?.dailyPurchaseBudgetPaise || 0);

      // Ensure bucket document exists outside/before atomic conditional increment
      await PurchaseBudgetBucketModel.updateOne(
        { budgetDateKey: todayKey },
        { $setOnInsert: { budgetDateKey: todayKey, reservedPaise: 0 } },
        { upsert: true }
      );

      const { result } = await runWithTransaction(async (dbSession) => {
        const task = await AssistedTaskModel.findOne({ taskId }).session(dbSession).lean();
        if (!task || !task.assignedPartnerId) {
          throw new Error('Assigned assisted task not found');
        }

        const existingAdv = await PurchaseAdvanceModel.findOne({ taskId }).session(dbSession).lean();
        if (existingAdv && existingAdv.reimbursementStatus !== 'CANCELLED') {
          throw new Error('CONFLICT: Purchase advance already authorized for this task');
        }

        // Atomic conditional daily budget reservation (prevents concurrent overspend)
        const bucketFilter: Record<string, unknown> = { budgetDateKey: todayKey };
        if (dailyLimitPaise > 0) {
          bucketFilter.reservedPaise = { $lte: dailyLimitPaise - amountPaise };
        }
        const reservedBucket = await PurchaseBudgetBucketModel.findOneAndUpdate(
          bucketFilter,
          { $inc: { reservedPaise: amountPaise } },
          { session: dbSession, returnDocument: 'after' }
        );
        if (!reservedBucket) {
          throw new Error('Daily company purchase budget exceeded');
        }

        const advanceId = `ADV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const txRef = `FIN-ADV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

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
              ledgerEntryId: txRef,
            },
          ],
          { session: dbSession }
        );

        // Balanced journal entry: Advance issued to partner (held in custody, NOT settled expense or partner earning)
        await FinancialLedgerModel.create(
          [
            {
              transactionRef: txRef,
              idempotencyKey: `assisted-advance:${advanceId}`,
              transactionType: 'PURCHASE_ADVANCE_ISSUED',
              amountPaise,
              lines: [
                {
                  account: 'PARTNER_ADVANCE_HELD',
                  entityType: 'PARTNER',
                  entityId: task.assignedPartnerId,
                  direction: 'DEBIT',
                  amountPaise,
                },
                {
                  account: 'PLATFORM_CASH_CLEARING',
                  entityType: 'PLATFORM',
                  entityId: 'PLATFORM',
                  direction: 'CREDIT',
                  amountPaise,
                },
              ],
              actorId: session.userId,
              actorRole: 'ADMIN',
              partnerId: task.assignedPartnerId,
              reason: `Purchase advance authorized & issued for ${taskId} (${advanceId})`,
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
        if (adv.reimbursementStatus === 'CANCELLED') {
          throw new Error('CONFLICT: Cancelled advance cannot be settled');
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
        const reimbursementPaise = Math.max(0, actualPurchasePaise - adv.advancedAmountPaise);
        const advanceUsedPaise = Math.min(adv.advancedAmountPaise, actualPurchasePaise);

        adv.actualPurchasePaise = actualPurchasePaise;
        adv.unusedAdvancePaise = unusedAdvancePaise;
        adv.receiptHash = receiptHash;
        adv.receiptUploadId = receiptUploadId;
        adv.reimbursementStatus = 'SETTLED';
        adv.settledByAdminId = session.userId;

        const txRef = `FIN-AST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        if (advanceUsedPaise > 0) {
          await FinancialLedgerModel.create(
            [
              {
                transactionRef: txRef,
                idempotencyKey: `assisted-settle:${advanceId}`,
                transactionType: 'PURCHASE_ADVANCE_SETTLED',
                amountPaise: advanceUsedPaise,
                lines: [
                  {
                    account: 'CUSTOMER_RECEIVABLE',
                    entityType: 'CUSTOMER',
                    entityId: adv.requestId,
                    direction: 'DEBIT',
                    amountPaise: advanceUsedPaise,
                  },
                  {
                    account: 'PARTNER_ADVANCE_HELD',
                    entityType: 'PARTNER',
                    entityId: adv.partnerId,
                    direction: 'CREDIT',
                    amountPaise: advanceUsedPaise,
                  },
                ],
                actorId: session.userId,
                actorRole: 'ADMIN',
                partnerId: adv.partnerId,
                reason: `Assisted purchase receipt settled (${advanceId})`,
              },
            ],
            { session: dbSession }
          );
          adv.ledgerEntryId = txRef;
        }

        if (unusedAdvancePaise > 0) {
          await FinancialLedgerModel.create(
            [
              {
                transactionRef: `FIN-RET-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
                idempotencyKey: `assisted-return:${advanceId}`,
                transactionType: 'PURCHASE_ADVANCE_RETURNED',
                amountPaise: unusedAdvancePaise,
                lines: [
                  {
                    account: 'PLATFORM_CASH_CLEARING',
                    entityType: 'PLATFORM',
                    entityId: 'PLATFORM',
                    direction: 'DEBIT',
                    amountPaise: unusedAdvancePaise,
                  },
                  {
                    account: 'PARTNER_ADVANCE_HELD',
                    entityType: 'PARTNER',
                    entityId: adv.partnerId,
                    direction: 'CREDIT',
                    amountPaise: unusedAdvancePaise,
                  },
                ],
                actorId: session.userId,
                actorRole: 'ADMIN',
                partnerId: adv.partnerId,
                reason: `Unused purchase advance returned (${advanceId})`,
              },
            ],
            { session: dbSession }
          );
        }

        if (reimbursementPaise > 0) {
          await FinancialLedgerModel.create(
            [
              {
                transactionRef: `FIN-RMB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
                idempotencyKey: `assisted-reimburse:${advanceId}`,
                transactionType: 'PARTNER_REIMBURSEMENT',
                amountPaise: reimbursementPaise,
                lines: [
                  {
                    account: 'CUSTOMER_RECEIVABLE',
                    entityType: 'CUSTOMER',
                    entityId: adv.requestId,
                    direction: 'DEBIT',
                    amountPaise: reimbursementPaise,
                  },
                  {
                    account: 'PARTNER_PAYABLE',
                    entityType: 'PARTNER',
                    entityId: adv.partnerId,
                    direction: 'CREDIT',
                    amountPaise: reimbursementPaise,
                  },
                ],
                actorId: session.userId,
                actorRole: 'ADMIN',
                partnerId: adv.partnerId,
                reason: `Approved partner purchase reimbursement (${advanceId})`,
              },
            ],
            { session: dbSession }
          );
        }

        await adv.save({ session: dbSession });
        return adv.toObject();
      });

      return NextResponse.json({ advance: result });
    }

    if (action === 'CANCEL_ADVANCE') {
      const advanceId = typeof body?.advanceId === 'string' ? body.advanceId.trim() : '';
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : 'Cancelled before purchase';
      if (!advanceId) {
        return NextResponse.json({ error: 'advanceId is required' }, { status: 400 });
      }

      const { result } = await runWithTransaction(async (dbSession) => {
        const adv = await PurchaseAdvanceModel.findOne({ advanceId }).session(dbSession);
        if (!adv) throw new Error('Purchase advance not found');
        if (adv.reimbursementStatus === 'SETTLED') {
          throw new Error('CONFLICT: Settled advance cannot be cancelled; use refund/reversal');
        }
        if (adv.reimbursementStatus === 'CANCELLED') {
          throw new Error('CONFLICT: Advance already cancelled');
        }

        adv.reimbursementStatus = 'CANCELLED';
        adv.unusedAdvancePaise = adv.advancedAmountPaise;
        await adv.save({ session: dbSession });

        if (adv.advancedAmountPaise > 0) {
          await PurchaseBudgetBucketModel.updateOne(
            { budgetDateKey: adv.budgetDateKey, reservedPaise: { $gte: adv.authorizedAmountPaise } },
            { $inc: { reservedPaise: -adv.authorizedAmountPaise } },
            { session: dbSession ?? undefined }
          );

          await FinancialLedgerModel.create(
            [
              {
                transactionRef: `FIN-CXL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
                idempotencyKey: `assisted-cancel:${advanceId}`,
                transactionType: 'PURCHASE_ADVANCE_CANCELLED',
                amountPaise: adv.advancedAmountPaise,
                lines: [
                  {
                    account: 'PLATFORM_CASH_CLEARING',
                    entityType: 'PLATFORM',
                    entityId: 'PLATFORM',
                    direction: 'DEBIT',
                    amountPaise: adv.advancedAmountPaise,
                  },
                  {
                    account: 'PARTNER_ADVANCE_HELD',
                    entityType: 'PARTNER',
                    entityId: adv.partnerId,
                    direction: 'CREDIT',
                    amountPaise: adv.advancedAmountPaise,
                  },
                ],
                actorId: session.userId,
                actorRole: 'ADMIN',
                partnerId: adv.partnerId,
                reason: `Advance cancelled: ${reason} (${advanceId})`,
              },
            ],
            { session: dbSession }
          );
        }

        return adv.toObject();
      });

      return NextResponse.json({ advance: result });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    if (err?.message?.startsWith('CONFLICT:')) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: err?.message || 'Purchase funding operation failed' }, { status: 400 });
  }
}
