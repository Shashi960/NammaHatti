import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { SettlementRecordModel } from '@/models/SettlementRecord';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { AdminActionModel } from '@/models/AdminAction';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { JournalLineInput, SettlementStatus } from '@/types/finance';

export const dynamic = 'force-dynamic';

const settlementActionSchema = z.object({
  action: z.enum(['START_REVIEW', 'APPROVE', 'MARK_PAID', 'MARK_FAILED', 'REVERSE']),
  reason: z.string().trim().min(5, 'Audit reason of at least 5 characters is required').max(500),
  externalReference: z.string().trim().max(120).optional(),
});

async function handleAction(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `admin:settlement:act:${session.userId}:${getClientIp(req)}`,
      40,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many requests.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = settlementActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid settlement action payload' },
        { status: 400 }
      );
    }

    const { action, reason, externalReference } = parsed.data;
    if (action === 'MARK_PAID' && (!externalReference || externalReference.length < 3)) {
      return NextResponse.json(
        {
          error:
            'Manual external payment reference (bank UTR / UPI receipt / voucher ID) is required before recording a settlement as PAID.',
        },
        { status: 400 }
      );
    }

    const allowedPrevMap: Record<typeof action, SettlementStatus[]> = {
      START_REVIEW: ['PENDING_SETTLEMENT'],
      APPROVE: ['PENDING_SETTLEMENT', 'UNDER_REVIEW'],
      MARK_PAID: ['APPROVED'],
      MARK_FAILED: ['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED'],
      REVERSE: ['PAID'],
    };
    const nextStatusMap: Record<typeof action, SettlementStatus> = {
      START_REVIEW: 'UNDER_REVIEW',
      APPROVE: 'APPROVED',
      MARK_PAID: 'PAID',
      MARK_FAILED: 'FAILED',
      REVERSE: 'REVERSED',
    };

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const existing: any = await SettlementRecordModel.findById(id, null, opt);
      if (!existing) {
        return { errorStatus: 404, errorMsg: 'Settlement record not found' };
      }

      const prevStatus: SettlementStatus = existing.status;
      if (!allowedPrevMap[action].includes(prevStatus)) {
        return {
          errorStatus: 409,
          errorMsg: `Cannot perform ${action} when settlement is in status ${prevStatus}`,
        };
      }

      const nextStatus = nextStatusMap[action];
      const now = new Date();
      const setFields: Record<string, any> = { status: nextStatus };

      if (action === 'START_REVIEW' || action === 'APPROVE') {
        setFields.reviewedBy = session.userId;
        setFields.reviewedAt = now;
      }

      if (action === 'MARK_PAID') {
        // Guard against race conditions & ensure ledger payable still covers full amount
        let ledgerPayablePaise = 0;
        let basePartnerBal = 0;
        let tipPartnerBal = 0;
        if (existing.recipientType === 'SHOP') {
          ledgerPayablePaise = await financialLedgerService.getAccountBalance(
            'SHOP_PAYABLE',
            'SHOP',
            existing.recipientId,
            opt
          );
        } else {
          basePartnerBal = await financialLedgerService.getAccountBalance(
            'PARTNER_PAYABLE',
            'PARTNER',
            existing.recipientId,
            opt
          );
          tipPartnerBal = await financialLedgerService.getAccountBalance(
            'PARTNER_TIP_PAYABLE',
            'PARTNER',
            existing.recipientId,
            opt
          );
          ledgerPayablePaise = basePartnerBal + tipPartnerBal;
        }

        if (existing.amountPaise > ledgerPayablePaise) {
          return {
            errorStatus: 409,
            errorMsg: `Settlement amount (₹${(existing.amountPaise / 100).toFixed(2)}) exceeds current ledger payable balance (₹${(ledgerPayablePaise / 100).toFixed(2)})`,
          };
        }

        const payoutLines: JournalLineInput[] = [];
        if (existing.recipientType === 'SHOP') {
          payoutLines.push({
            account: 'SHOP_PAYABLE',
            entityType: 'SHOP',
            entityId: existing.recipientId,
            direction: 'DEBIT',
            amountPaise: existing.amountPaise,
          });
        } else {
          const fromTips = Math.min(tipPartnerBal, existing.amountPaise);
          const fromBase = existing.amountPaise - fromTips;
          if (fromBase > 0) {
            payoutLines.push({
              account: 'PARTNER_PAYABLE',
              entityType: 'PARTNER',
              entityId: existing.recipientId,
              direction: 'DEBIT',
              amountPaise: fromBase,
            });
          }
          if (fromTips > 0) {
            payoutLines.push({
              account: 'PARTNER_TIP_PAYABLE',
              entityType: 'PARTNER',
              entityId: existing.recipientId,
              direction: 'DEBIT',
              amountPaise: fromTips,
            });
          }
        }
        payoutLines.push({
          account: 'SETTLEMENT_CLEARING',
          entityType: 'PLATFORM',
          entityId: 'platform',
          direction: 'CREDIT',
          amountPaise: existing.amountPaise,
        });

        const { entry } = await financialLedgerService.recordBalancedTransaction(
          {
            idempotencyKey: `SETTLE:${existing._id.toString()}`,
            transactionType: 'SETTLEMENT_PAYOUT',
            amountPaise: existing.amountPaise,
            lines: payoutLines,
            shopId: existing.recipientType === 'SHOP' ? existing.recipientId : undefined,
            partnerId: existing.recipientType === 'PARTNER' ? existing.recipientId : undefined,
            settlementId: existing._id.toString(),
            actorId: session.userId,
            actorRole: 'ADMIN',
            reason: `Manual settlement ${existing.settlementRef} recorded paid (${externalReference}): ${reason}`,
          },
          opt
        );

        setFields.paidBy = session.userId;
        setFields.paidAt = now;
        setFields.externalReference = externalReference;
        setFields.ledgerTransactionRef = entry?.transactionRef;
      }

      if (action === 'REVERSE') {
        const origEntry: any = existing.ledgerTransactionRef
          ? await FinancialLedgerModel.findOne(
              { transactionRef: existing.ledgerTransactionRef },
              null,
              opt
            ).lean()
          : null;

        let reversalRef = '';
        if (origEntry) {
          const reversedLines: JournalLineInput[] = (origEntry.lines || []).map((l: any) => ({
            account: l.account,
            entityType: l.entityType,
            entityId: l.entityId,
            direction: l.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
            amountPaise: l.amountPaise,
          }));
          const { entry: revEntry } = await financialLedgerService.recordBalancedTransaction(
            {
              idempotencyKey: `SETTLE_REV:${existing._id.toString()}`,
              transactionType: 'MANUAL_ADJUSTMENT',
              amountPaise: origEntry.amountPaise,
              lines: reversedLines,
              shopId: existing.recipientType === 'SHOP' ? existing.recipientId : undefined,
              partnerId: existing.recipientType === 'PARTNER' ? existing.recipientId : undefined,
              settlementId: existing._id.toString(),
              actorId: session.userId,
              actorRole: 'ADMIN',
              reason: `Reversed settlement ${existing.settlementRef}: ${reason}`,
              reversesTransactionRef: origEntry.transactionRef,
            },
            opt
          );
          reversalRef = revEntry?.transactionRef || '';
        }
        setFields.reversedBy = session.userId;
        setFields.reversedAt = now;
        setFields.reversalReason = reason;
        setFields.reversalLedgerRef = reversalRef;
      }

      const locked = await SettlementRecordModel.findOneAndUpdate(
        { _id: id, status: prevStatus },
        { $set: setFields },
        { returnDocument: 'after', ...opt }
      );
      if (!locked) {
        return {
          errorStatus: 409,
          errorMsg: 'Settlement status changed concurrently; please refresh and retry',
        };
      }

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: `SETTLEMENT_${action}`,
            targetType: existing.recipientType === 'SHOP' ? 'SHOP' : 'PARTNER',
            targetId: existing.recipientId,
            previousStatus: prevStatus,
            newStatus: nextStatus,
            reason,
            details: {
              settlementId: id,
              settlementRef: existing.settlementRef,
              amountPaise: existing.amountPaise,
              externalReference: externalReference || existing.externalReference || '',
            },
            ipAddress: getClientIp(req),
          },
        ],
        opt
      );

      return { settlement: locked.toObject() };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    return NextResponse.json({ success: true, settlement: result.settlement });
  } catch (err: any) {
    console.error('Update settlement error:', err);
    return NextResponse.json({ error: 'Failed to update settlement status' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleAction(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleAction(req, context);
}
