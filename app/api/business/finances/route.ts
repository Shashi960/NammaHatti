import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { OrderModel } from '@/models/Order';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { SettlementRecordModel } from '@/models/SettlementRecord';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { computePercentagePaise, toPaise } from '@/lib/money';

export const dynamic = 'force-dynamic';

/**
 * GET /api/business/finances?storeId=...
 * Store-scoped financial dashboard API for shop owners.
 * Enforces multi-store ownership via authorizeBusinessStoreAccess and strips customer PII.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const storeAuth = await authorizeBusinessStoreAccess(req, session);
    if (storeAuth.errorResponse) return storeAuth.errorResponse;
    const shop = storeAuth.shop;
    if (!shop) {
      return NextResponse.json(
        { error: 'No registered store found for this business account.' },
        { status: 404 }
      );
    }
    const storeId = shop._id.toString();

    await connectDB();

    const [orders, balances, ledgerEntries, settlements] = await Promise.all([
      OrderModel.find({ shopId: storeId })
        .select(
          '_id orderNumber shopOrderCode subtotal subtotalPaise shopCommissionPaise shopNetPayablePaise deliveryType orderStatus paymentMethod paymentStatus codStatus earningsRecognizedAt earningsReversedAt createdAt deliveredAt deliveryLocation.city'
        )
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      financialLedgerService.summarizeAccounts({ shopId: storeId }),
      FinancialLedgerModel.find({ shopId: storeId })
        .sort({ timestamp: -1 })
        .limit(200)
        .lean(),
      SettlementRecordModel.find({ recipientType: 'SHOP', recipientId: storeId })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ]);

    let grossSalesPaise = 0;
    let completedSalesPaise = 0;
    let cancelledOrRefundedPaise = 0;
    let commissionDeductedPaise = 0;
    let recognizedNetPayableTotalPaise = 0;

    const orderBreakdown = orders.map((o: any) => {
      const subtotalPaise = Number.isInteger(o.subtotalPaise)
        ? o.subtotalPaise
        : toPaise(o.subtotal || 0);
      const commissionPaise = Number.isInteger(o.shopCommissionPaise)
        ? o.shopCommissionPaise
        : computePercentagePaise(subtotalPaise, 5);
      const computedShopNet = Math.max(0, subtotalPaise - commissionPaise);
      const netPaise =
        Number.isInteger(o.shopNetPayablePaise) &&
        (o.shopNetPayablePaise > 0 || computedShopNet === 0)
          ? o.shopNetPayablePaise
          : computedShopNet;

      if (['CANCELLED', 'REFUNDED', 'FAILED'].includes(o.orderStatus)) {
        cancelledOrRefundedPaise += subtotalPaise;
      } else {
        grossSalesPaise += subtotalPaise;
      }

      if (
        ['DELIVERED', 'COMPLETED'].includes(o.orderStatus) &&
        o.earningsRecognizedAt &&
        !o.earningsReversedAt
      ) {
        completedSalesPaise += subtotalPaise;
        commissionDeductedPaise += commissionPaise;
        recognizedNetPayableTotalPaise += netPaise;
      }

      return {
        orderId: o._id.toString(),
        orderNumber: o.orderNumber,
        shopOrderCode: o.shopOrderCode || '',
        destinationCity: o.deliveryLocation?.city || 'Customer Locality',
        orderStatus: o.orderStatus,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        codStatus: o.codStatus || null,
        subtotalPaise,
        commissionPaise,
        netPayablePaise: netPaise,
        earningsRecognized: Boolean(o.earningsRecognizedAt && !o.earningsReversedAt),
        earningsReversed: Boolean(o.earningsReversedAt),
        createdAt: o.createdAt,
        deliveredAt: o.deliveredAt || null,
      };
    });

    const pendingSettlementPaise = settlements
      .filter((s: any) => ['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED'].includes(s.status))
      .reduce((sum: number, s: any) => sum + (s.amountPaise || 0), 0);

    const completedSettlementsPaise = settlements
      .filter((s: any) => s.status === 'PAID')
      .reduce((sum: number, s: any) => sum + (s.amountPaise || 0), 0);

    const currentPayableBalancePaise = balances.SHOP_PAYABLE;
    const availableSettlementBalancePaise = Math.max(
      0,
      currentPayableBalancePaise - pendingSettlementPaise
    );

    return NextResponse.json({
      success: true,
      shop: {
        _id: storeId,
        businessName: shop.businessName,
        verificationStatus: shop.verificationStatus,
      },
      summary: {
        grossSalesPaise,
        completedSalesPaise,
        cancelledOrRefundedPaise,
        commissionDeductedPaise,
        recognizedNetPayableTotalPaise,
        currentPayableBalancePaise,
        pendingSettlementPaise,
        availableSettlementBalancePaise,
        completedSettlementsPaise,
      },
      orders: orderBreakdown,
      settlements,
      ledgerEntries,
    });
  } catch (err: any) {
    console.error('Business finances API error:', err);
    return NextResponse.json({ error: 'Failed to load shop finances' }, { status: 500 });
  }
}
