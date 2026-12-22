import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { OrderModel } from '@/models/Order';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { SettlementRecordModel } from '@/models/SettlementRecord';
import { CodRecordModel } from '@/models/CodRecord';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { toPaise } from '@/lib/money';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const fromStr = searchParams.get('from')?.trim();
    const toStr = searchParams.get('to')?.trim();

    const fromDate = fromStr ? new Date(fromStr) : undefined;
    const toDate = toStr ? new Date(toStr) : undefined;
    const validFrom = fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : undefined;
    const validTo = toDate && !Number.isNaN(toDate.getTime()) ? toDate : undefined;
    if (validTo) validTo.setHours(23, 59, 59, 999);

    const dateQuery: Record<string, any> = {};
    if (validFrom || validTo) {
      dateQuery.createdAt = {};
      if (validFrom) dateQuery.createdAt.$gte = validFrom;
      if (validTo) dateQuery.createdAt.$lte = validTo;
    }

    const ledgerTimeQuery: Record<string, any> = {};
    if (validFrom || validTo) {
      ledgerTimeQuery.timestamp = {};
      if (validFrom) ledgerTimeQuery.timestamp.$gte = validFrom;
      if (validTo) ledgerTimeQuery.timestamp.$lte = validTo;
    }

    const [
      accountsSummary,
      orders,
      recentLedger,
      settlements,
      codDiscrepanciesCount,
      shopPayablesRows,
      partnerBaseRows,
      partnerTipRows,
      activePendingSettlements,
    ] = await Promise.all([
      financialLedgerService.summarizeAccounts({ from: validFrom, to: validTo }),
      OrderModel.find(dateQuery)
        .select(
          '_id total totalPaise deliveryFee deliveryFeePaise platformSubsidyPaise orderStatus paymentMethod codStatus requiresFinancialReconciliation'
        )
        .lean(),
      FinancialLedgerModel.find(ledgerTimeQuery).sort({ timestamp: -1 }).limit(150).lean(),
      SettlementRecordModel.find(dateQuery).sort({ createdAt: -1 }).limit(150).lean(),
      CodRecordModel.countDocuments({ discrepancyPaise: { $ne: 0 } }),
      FinancialLedgerModel.aggregate([
        { $unwind: '$lines' },
        { $match: { 'lines.account': 'SHOP_PAYABLE', 'lines.entityType': 'SHOP' } },
        {
          $group: {
            _id: '$lines.entityId',
            credits: {
              $sum: { $cond: [{ $eq: ['$lines.direction', 'CREDIT'] }, '$lines.amountPaise', 0] },
            },
            debits: {
              $sum: { $cond: [{ $eq: ['$lines.direction', 'DEBIT'] }, '$lines.amountPaise', 0] },
            },
          },
        },
      ]),
      FinancialLedgerModel.aggregate([
        { $unwind: '$lines' },
        { $match: { 'lines.account': 'PARTNER_PAYABLE', 'lines.entityType': 'PARTNER' } },
        {
          $group: {
            _id: '$lines.entityId',
            credits: {
              $sum: { $cond: [{ $eq: ['$lines.direction', 'CREDIT'] }, '$lines.amountPaise', 0] },
            },
            debits: {
              $sum: { $cond: [{ $eq: ['$lines.direction', 'DEBIT'] }, '$lines.amountPaise', 0] },
            },
          },
        },
      ]),
      FinancialLedgerModel.aggregate([
        { $unwind: '$lines' },
        { $match: { 'lines.account': 'PARTNER_TIP_PAYABLE', 'lines.entityType': 'PARTNER' } },
        {
          $group: {
            _id: '$lines.entityId',
            credits: {
              $sum: { $cond: [{ $eq: ['$lines.direction', 'CREDIT'] }, '$lines.amountPaise', 0] },
            },
            debits: {
              $sum: { $cond: [{ $eq: ['$lines.direction', 'DEBIT'] }, '$lines.amountPaise', 0] },
            },
          },
        },
      ]),
      SettlementRecordModel.find({
        status: { $in: ['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED'] },
      })
        .select('recipientType recipientId amountPaise')
        .lean(),
    ]);

    let gmvPaise = 0;
    let deliveryFeesCollectedPaise = 0;
    let legacyReconcileCount = 0;
    for (const o of orders as any[]) {
      if (o.requiresFinancialReconciliation) legacyReconcileCount++;
      if (!['CANCELLED', 'REFUNDED', 'FAILED'].includes(o.orderStatus)) {
        gmvPaise += Number.isInteger(o.totalPaise) ? o.totalPaise : toPaise(o.total || 0);
        deliveryFeesCollectedPaise += Number.isInteger(o.deliveryFeePaise)
          ? o.deliveryFeePaise
          : toPaise(o.deliveryFee || 0);
      }
    }

    const reservedByEntity = new Map<string, number>();
    for (const s of activePendingSettlements as any[]) {
      const k = `${s.recipientType}:${s.recipientId}`;
      reservedByEntity.set(k, (reservedByEntity.get(k) || 0) + (s.amountPaise || 0));
    }

    const shopIds = shopPayablesRows.map((r: any) => String(r._id));
    const shops: any[] = shopIds.length
      ? await ShopModel.find({ _id: { $in: shopIds } }, 'businessName').lean()
      : [];
    const shopNameMap = new Map(shops.map((s) => [s._id.toString(), s.businessName]));

    const payableShops = shopPayablesRows
      .map((r: any) => {
        const sid = String(r._id);
        const bal = Math.max(0, (r.credits || 0) - (r.debits || 0));
        const reserved = reservedByEntity.get(`SHOP:${sid}`) || 0;
        return {
          recipientType: 'SHOP' as const,
          recipientId: sid,
          recipientName: shopNameMap.get(sid) || `Store ${sid.slice(-6)}`,
          ledgerBalancePaise: bal,
          reservedPaise: reserved,
          eligiblePaise: Math.max(0, bal - reserved),
        };
      })
      .filter((x) => x.ledgerBalancePaise > 0);

    const partnerBalMap = new Map<string, number>();
    for (const r of [...partnerBaseRows, ...partnerTipRows] as any[]) {
      const pid = String(r._id);
      const net = (r.credits || 0) - (r.debits || 0);
      partnerBalMap.set(pid, (partnerBalMap.get(pid) || 0) + net);
    }
    const partnerIds = Array.from(partnerBalMap.keys());
    const partnerUsers: any[] = partnerIds.length
      ? await UserModel.find({ _id: { $in: partnerIds } }, 'name').lean()
      : [];
    const partnerNameMap = new Map(partnerUsers.map((u) => [u._id.toString(), u.name]));

    const payablePartners = partnerIds
      .map((pid) => {
        const bal = Math.max(0, partnerBalMap.get(pid) || 0);
        const reserved = reservedByEntity.get(`PARTNER:${pid}`) || 0;
        return {
          recipientType: 'PARTNER' as const,
          recipientId: pid,
          recipientName: partnerNameMap.get(pid) || `Partner ${pid.slice(-6)}`,
          ledgerBalancePaise: bal,
          reservedPaise: reserved,
          eligiblePaise: Math.max(0, bal - reserved),
        };
      })
      .filter((x) => x.ledgerBalancePaise > 0);

    return NextResponse.json({
      success: true,
      summary: {
        gmvPaise,
        deliveryFeesCollectedPaise,
        platformRevenuePaise: accountsSummary.PLATFORM_REVENUE,
        promoSubsidyPaise: accountsSummary.PLATFORM_PROMO_SUBSIDY,
        shopPayablesPaise: accountsSummary.SHOP_PAYABLE,
        partnerPayablesPaise:
          accountsSummary.PARTNER_PAYABLE + accountsSummary.PARTNER_TIP_PAYABLE,
        partnerTipsPayablePaise: accountsSummary.PARTNER_TIP_PAYABLE,
        pendingCodHeldPaise: accountsSummary.PARTNER_COD_HELD,
        refundObligationsPaise: accountsSummary.REFUND_OBLIGATION,
        completedSettlementsPaise: accountsSummary.SETTLEMENT_CLEARING,
        codDiscrepanciesCount,
        legacyReconcileCount,
      },
      payableRecipients: [...payableShops, ...payablePartners],
      settlements,
      recentLedger,
    });
  } catch (err: any) {
    console.error('Admin finances GET error:', err);
    return NextResponse.json({ error: 'Failed to load financial overview' }, { status: 500 });
  }
}
