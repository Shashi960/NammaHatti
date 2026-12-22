import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { FinancialLedgerModel } from '@/models/FinancialLedger';

export const dynamic = 'force-dynamic';

function csvEscape(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const fromStr = searchParams.get('from')?.trim();
    const toStr = searchParams.get('to')?.trim();

    const query: Record<string, any> = {};
    if (fromStr || toStr) {
      query.timestamp = {};
      if (fromStr) {
        const d = new Date(fromStr);
        if (!Number.isNaN(d.getTime())) query.timestamp.$gte = d;
      }
      if (toStr) {
        const d = new Date(toStr);
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          query.timestamp.$lte = d;
        }
      }
    }

    const entries: any[] = await FinancialLedgerModel.find(query)
      .sort({ timestamp: -1 })
      .limit(5000)
      .lean();

    const header = [
      'Timestamp',
      'TransactionRef',
      'IdempotencyKey',
      'Type',
      'AmountPaise',
      'AmountRupees',
      'OrderId',
      'ShopId',
      'PartnerId',
      'SettlementId',
      'PricingRuleVersion',
      'ActorRole',
      'Reason',
      'LinesSummary',
    ].join(',');

    const rows = entries.map((e) => {
      const linesSummary = (e.lines || [])
        .map((l: any) => `${l.direction}:${l.account}(${l.entityType}:${l.entityId})=${l.amountPaise}`)
        .join(' | ');
      return [
        csvEscape(new Date(e.timestamp).toISOString()),
        csvEscape(e.transactionRef),
        csvEscape(e.idempotencyKey),
        csvEscape(e.transactionType),
        csvEscape(e.amountPaise),
        csvEscape((e.amountPaise / 100).toFixed(2)),
        csvEscape(e.orderId || ''),
        csvEscape(e.shopId || ''),
        csvEscape(e.partnerId || ''),
        csvEscape(e.settlementId || ''),
        csvEscape(e.pricingRuleVersion || ''),
        csvEscape(e.actorRole),
        csvEscape(e.reason),
        csvEscape(linesSummary),
      ].join(',');
    });

    const csv = [header, ...rows].join('\r\n');
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="waybasket-financial-ledger.csv"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('Admin finances CSV export error:', err);
    return NextResponse.json({ error: 'Failed to export financial ledger' }, { status: 500 });
  }
}
