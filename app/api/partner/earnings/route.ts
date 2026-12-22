import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { OrderModel } from '@/models/Order';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { SettlementRecordModel } from '@/models/SettlementRecord';
import { CodRecordModel } from '@/models/CodRecord';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { toPaise } from '@/lib/money';

export const dynamic = 'force-dynamic';

/**
 * GET /api/partner/earnings
 * Returns ledger-derived partner earnings, tips, COD cash held/owed, pending orders,
 * trip-wise & order-wise breakdowns, and settlement history.
 * Suspended partners preserve historical read-only visibility; unverified applicants receive 403.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized) {
      const prof: any = await PartnerProfileModel.findOne({ partnerId: session.userId })
        .select('verificationStatus')
        .lean();
      if (prof?.verificationStatus !== 'SUSPENDED') {
        return (
          partnerAuth.errorResponse ||
          NextResponse.json(
            { error: 'Delivery partner verification is required to view operational earnings.' },
            { status: 403 }
          )
        );
      }
    }

    await connectDB();
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startOfMonth = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [balances, partnerOrders, ledgerEntries, settlements, codRecords, trips] =
      await Promise.all([
        financialLedgerService.summarizeAccounts({ partnerId: session.userId }),
        OrderModel.find({ travellerId: session.userId })
          .select(
            '_id orderNumber shopOrderCode shopName deliveryType orderStatus paymentMethod codStatus total totalPaise travellerEarnings travellerEarningsPaise tipPaise postDeliveryTipPaise travellerTripId deliveredAt earningsRecognizedAt earningsReversedAt createdAt'
          )
          .sort({ createdAt: -1 })
          .limit(200)
          .lean(),
        FinancialLedgerModel.find({ partnerId: session.userId })
          .sort({ timestamp: -1 })
          .limit(200)
          .lean(),
        SettlementRecordModel.find({
          recipientType: 'PARTNER',
          recipientId: session.userId,
        })
          .sort({ createdAt: -1 })
          .limit(100)
          .lean(),
        CodRecordModel.find({ collectorPartnerId: session.userId })
          .sort({ createdAt: -1 })
          .limit(100)
          .lean(),
        TravellerTripModel.find({ travellerId: session.userId })
          .select('_id travelDate origin destination status currentPackageCount')
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
      ]);

    const computeNetRecognizedInWindow = (since: Date) => {
      let sumPaise = 0;
      for (const entry of ledgerEntries as any[]) {
        if (new Date(entry.timestamp) < since) continue;
        for (const line of entry.lines || []) {
          if (
            line.entityType === 'PARTNER' &&
            line.entityId === session.userId &&
            (line.account === 'PARTNER_PAYABLE' || line.account === 'PARTNER_TIP_PAYABLE')
          ) {
            if (entry.transactionType === 'SETTLEMENT_PAYOUT') continue;
            sumPaise += line.direction === 'CREDIT' ? line.amountPaise : -line.amountPaise;
          }
        }
      }
      return Math.max(0, sumPaise);
    };

    const todayEarningsPaise = computeNetRecognizedInWindow(startOfToday);
    const weeklyEarningsPaise = computeNetRecognizedInWindow(startOfWeek);
    const monthlyEarningsPaise = computeNetRecognizedInWindow(startOfMonth);

    const pendingInFlightPaise = partnerOrders
      .filter((o: any) =>
        ['TRAVELLER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(o.orderStatus)
      )
      .reduce(
        (s: number, o: any) =>
          s +
          (Number.isInteger(o.travellerEarningsPaise)
            ? o.travellerEarningsPaise
            : toPaise(o.travellerEarnings || 0)) +
          (o.tipPaise || 0),
        0
      );

    const pendingSettlementReservedPaise = settlements
      .filter((s: any) => ['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED'].includes(s.status))
      .reduce((s: number, r: any) => s + (r.amountPaise || 0), 0);

    const settledPaise = settlements
      .filter((s: any) => s.status === 'PAID')
      .reduce((s: number, r: any) => s + (r.amountPaise || 0), 0);

    const payableBasePaise = balances.PARTNER_PAYABLE;
    const payableTipsPaise = balances.PARTNER_TIP_PAYABLE;
    const uncollectedTipsPaise = partnerOrders
      .filter(
        (o: any) =>
          o.paymentMethod === 'COD' &&
          o.paymentStatus !== 'PAID' &&
          !['RECONCILED'].includes(o.codStatus)
      )
      .reduce((s: number, o: any) => s + (o.tipPaise || 0) + (o.postDeliveryTipPaise || 0), 0);
    const totalPayablePaise = payableBasePaise + payableTipsPaise;
    const availableSettlementBalancePaise = Math.max(
      0,
      totalPayablePaise - pendingSettlementReservedPaise
    );
    const codCashHeldPaise = balances.PARTNER_COD_HELD;

    // Group trip-wise earnings
    const tripMap = new Map<
      string,
      {
        tripId: string;
        routeLabel: string;
        travelDate: string;
        ordersCount: number;
        recognizedEarningsPaise: number;
        tipsPaise: number;
      }
    >();
    const tripLookup = new Map(trips.map((t: any) => [t._id.toString(), t]));

    for (const o of partnerOrders as any[]) {
      const tid = o.travellerTripId || 'UNLINKED';
      if (!tripMap.has(tid)) {
        const tr: any = tripLookup.get(tid);
        tripMap.set(tid, {
          tripId: tid,
          routeLabel: tr
            ? `${tr.origin?.city || 'Origin'} -> ${tr.destination?.city || 'Destination'}`
            : 'Direct / Historic Assignment',
          travelDate: tr?.travelDate || '',
          ordersCount: 0,
          recognizedEarningsPaise: 0,
          tipsPaise: 0,
        });
      }
      const grp = tripMap.get(tid)!;
      grp.ordersCount += 1;
      if (o.earningsRecognizedAt && !o.earningsReversedAt) {
        grp.recognizedEarningsPaise += Number.isInteger(o.travellerEarningsPaise)
          ? o.travellerEarningsPaise
          : toPaise(o.travellerEarnings || 0);
        grp.tipsPaise += (o.tipPaise || 0) + (o.postDeliveryTipPaise || 0);
      }
    }

    return NextResponse.json({
      success: true,
      operationalAuthorized: partnerAuth.authorized,
      summary: {
        todayEarningsPaise,
        weeklyEarningsPaise,
        monthlyEarningsPaise,
        pendingInFlightPaise,
        payableBasePaise,
        payableTipsPaise,
        uncollectedTipsPaise,
        totalPayablePaise,
        pendingSettlementReservedPaise,
        availableSettlementBalancePaise,
        settledPaise,
        codCashHeldPaise,
        cashOwedToPlatformPaise: Math.max(0, codCashHeldPaise),
        netPositionAfterCodPaise: availableSettlementBalancePaise - codCashHeldPaise,
      },
      tripEarnings: Array.from(tripMap.values()),
      orderEarnings: partnerOrders.map((o: any) => ({
        orderId: o._id.toString(),
        orderNumber: o.orderNumber,
        shopOrderCode: o.shopOrderCode || '',
        shopName: o.shopName,
        deliveryType: o.deliveryType,
        orderStatus: o.orderStatus,
        paymentMethod: o.paymentMethod,
        codStatus: o.codStatus || null,
        totalPaise: Number.isInteger(o.totalPaise) ? o.totalPaise : toPaise(o.total || 0),
        travellerEarningsPaise: Number.isInteger(o.travellerEarningsPaise)
          ? o.travellerEarningsPaise
          : toPaise(o.travellerEarnings || 0),
        tipPaise: (o.tipPaise || 0) + (o.postDeliveryTipPaise || 0),
        earningsRecognized: Boolean(o.earningsRecognizedAt && !o.earningsReversedAt),
        earningsReversed: Boolean(o.earningsReversedAt),
        deliveredAt: o.deliveredAt || null,
      })),
      adjustments: ledgerEntries.filter((e: any) =>
        ['EARNING_REVERSAL', 'MANUAL_ADJUSTMENT'].includes(e.transactionType)
      ),
      codRecords,
      settlements,
    });
  } catch (err: any) {
    console.error('Partner earnings API error:', err);
    return NextResponse.json({ error: 'Failed to load partner earnings' }, { status: 500 });
  }
}
