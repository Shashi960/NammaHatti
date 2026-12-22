import crypto from 'crypto';
import { RiskAlertModel } from '@/models/RiskAlert';
import { CodRecordModel } from '@/models/CodRecord';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { SettlementRecordModel } from '@/models/SettlementRecord';
import { RiskAlertSeverity } from '@/types/finance';

export class RiskMonitoringService {
  private async upsertAlert(params: {
    dedupeKey: string;
    category:
      | 'UNRECONCILED_COD'
      | 'COD_DISCREPANCY'
      | 'REPEATED_DELIVERY_FAILURE'
      | 'UNUSUAL_CANCELLATIONS'
      | 'DUPLICATE_FINANCIAL_EVENT'
      | 'SETTLEMENT_DISCREPANCY'
      | 'REPEATED_CUSTODY_DISPUTES'
      | 'EXCESSIVE_PIN_FAILURES'
      | 'STUCK_ACTIVE_ORDER';
    severity: RiskAlertSeverity;
    entityType: 'ORDER' | 'PACKAGE' | 'PARTNER' | 'SHOP' | 'CUSTOMER' | 'SETTLEMENT';
    entityId: string;
    title: string;
    description: string;
    metricValue?: number;
  }): Promise<boolean> {
    const existing = await RiskAlertModel.findOne({
      dedupeKey: params.dedupeKey,
      status: { $in: ['OPEN', 'ACKNOWLEDGED'] },
    }).lean();
    if (existing) {
      return false;
    }

    const alertCode = `ALT-${Date.now().toString().slice(-6)}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    try {
      await RiskAlertModel.create({
        alertCode,
        dedupeKey: params.dedupeKey,
        category: params.category,
        severity: params.severity,
        entityType: params.entityType,
        entityId: params.entityId,
        title: params.title,
        description: params.description,
        metricValue: params.metricValue,
        status: 'OPEN',
      });
      return true;
    } catch (err: any) {
      if (err?.code === 11000) return false;
      throw err;
    }
  }

  /**
   * Scans real DB collections to generate deduplicated informational risk signals.
   * Never automatically suspends accounts, confiscates earnings, or rejects users.
   */
  async scanAndSyncAlerts(): Promise<{ createdCount: number }> {
    let createdCount = 0;
    const now = Date.now();
    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(now - 48 * 60 * 60 * 1000);

    // 1. Unreconciled / discrepancies in COD
    const codIssues: any[] = await CodRecordModel.find({
      $or: [
        { discrepancyPaise: { $ne: 0 } },
        { status: { $in: ['CASH_COLLECTED', 'RECONCILIATION_PENDING'] }, collectedAt: { $lte: oneDayAgo } },
      ],
    })
      .limit(100)
      .lean();

    for (const c of codIssues) {
      const created =
        c.discrepancyPaise !== 0
          ? await this.upsertAlert({
              dedupeKey: `COD_DISCREPANCY:${c.orderId}`,
              category: 'COD_DISCREPANCY',
              severity: 'HIGH',
              entityType: 'ORDER',
              entityId: c.orderId,
              title: `COD ${c.discrepancyType} on Order #${c.orderNumber}`,
              description: `Expected ₹${(c.expectedAmountPaise / 100).toFixed(2)} vs collected ₹${(c.collectedAmountPaise / 100).toFixed(2)}. Review before settling partner.`,
              metricValue: Math.abs(c.discrepancyPaise),
            })
          : await this.upsertAlert({
              dedupeKey: `UNRECONCILED_COD:${c.orderId}`,
              category: 'UNRECONCILED_COD',
              severity: 'MEDIUM',
              entityType: 'ORDER',
              entityId: c.orderId,
              title: `COD remittance overdue (>24h) on #${c.orderNumber}`,
              description: `Partner ${c.collectorPartnerName} holds ₹${(c.collectedAmountPaise / 100).toFixed(2)} COD cash awaiting admin reconciliation.`,
              metricValue: c.collectedAmountPaise,
            });
      if (created) createdCount++;
    }

    // 2. Excessive failed PIN attempts on packages
    const pinFails: any[] = await PackageModel.find({
      $or: [{ pickupPinAttempts: { $gte: 3 } }, { deliveryPinAttempts: { $gte: 3 } }],
      custodyState: { $nin: ['DELIVERED', 'ADMIN_RESOLVED', 'RETURNED_TO_SHOP'] },
    })
      .limit(100)
      .lean();

    for (const p of pinFails) {
      const attempts = Math.max(p.pickupPinAttempts || 0, p.deliveryPinAttempts || 0);
      const created = await this.upsertAlert({
        dedupeKey: `PIN_FAIL:${p.packageId}`,
        category: 'EXCESSIVE_PIN_FAILURES',
        severity: attempts >= 5 ? 'HIGH' : 'MEDIUM',
        entityType: 'PACKAGE',
        entityId: p.packageId,
        title: `Repeated PIN verification failures on ${p.packageId}`,
        description: `Package ${p.packageId} recorded ${attempts} incorrect PIN attempt(s). Verify custody manually.`,
        metricValue: attempts,
      });
      if (created) createdCount++;
    }

    // 3. Repeated custody exceptions per partner (>= 2 damaged/lost/failed)
    const partnerFailures: any[] = await PackageModel.aggregate([
      {
        $match: {
          assignedPartnerId: { $ne: null },
          custodyState: { $in: ['DAMAGED', 'LOST', 'FAILED_DELIVERY'] },
        },
      },
      {
        $group: {
          _id: '$assignedPartnerId',
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gte: 2 } } },
    ]);

    for (const pf of partnerFailures) {
      const created = await this.upsertAlert({
        dedupeKey: `REPEATED_FAIL_PARTNER:${pf._id}`,
        category: 'REPEATED_DELIVERY_FAILURE',
        severity: pf.count >= 4 ? 'HIGH' : 'MEDIUM',
        entityType: 'PARTNER',
        entityId: String(pf._id),
        title: `Repeated delivery/custody exceptions (${pf.count}) for partner`,
        description: `Partner ${pf._id} has ${pf.count} packages flagged as damaged, lost, or failed delivery. Review assignment history.`,
        metricValue: pf.count,
      });
      if (created) createdCount++;
    }

    // 4. Unusual cancellations (>= 3 per customer or shop in past 30 days)
    const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
    const cancelByShop: any[] = await OrderModel.aggregate([
      { $match: { orderStatus: 'CANCELLED', createdAt: { $gte: thirtyDaysAgo } } },
      { $group: { _id: '$shopId', count: { $sum: 1 }, shopName: { $first: '$shopName' } } },
      { $match: { count: { $gte: 3 } } },
    ]);
    for (const cs of cancelByShop) {
      const created = await this.upsertAlert({
        dedupeKey: `UNUSUAL_CANCEL_SHOP:${cs._id}`,
        category: 'UNUSUAL_CANCELLATIONS',
        severity: cs.count >= 5 ? 'HIGH' : 'LOW',
        entityType: 'SHOP',
        entityId: String(cs._id),
        title: `High cancellation count (${cs.count}) at ${cs.shopName}`,
        description: `Store recorded ${cs.count} cancellations in the last 30 days. Check stock accuracy and fulfilment capacity.`,
        metricValue: cs.count,
      });
      if (created) createdCount++;
    }

    // 5. Stuck active orders (>48h without delivery/cancellation)
    const stuckOrders: any[] = await OrderModel.find({
      orderStatus: {
        $in: ['SHOP_CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'TRAVELLER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'],
      },
      createdAt: { $lte: twoDaysAgo },
    })
      .select('_id orderNumber orderStatus createdAt')
      .limit(50)
      .lean();

    for (const so of stuckOrders) {
      const created = await this.upsertAlert({
        dedupeKey: `STUCK_ORDER:${so._id.toString()}`,
        category: 'STUCK_ACTIVE_ORDER',
        severity: 'LOW',
        entityType: 'ORDER',
        entityId: so._id.toString(),
        title: `Order #${so.orderNumber} stuck in ${so.orderStatus} (>48h)`,
        description: `Order has remained active since ${new Date(so.createdAt).toLocaleDateString()} without completion or cancellation.`,
      });
      if (created) createdCount++;
    }

    // 6. Failed or reversed settlements needing finance follow-up
    const failedSettlements: any[] = await SettlementRecordModel.find({
      status: { $in: ['FAILED', 'REVERSED'] },
    })
      .limit(50)
      .lean();
    for (const fs of failedSettlements) {
      const created = await this.upsertAlert({
        dedupeKey: `SETTLEMENT_ALERT:${fs._id.toString()}`,
        category: 'SETTLEMENT_DISCREPANCY',
        severity: 'MEDIUM',
        entityType: 'SETTLEMENT',
        entityId: fs._id.toString(),
        title: `Settlement ${fs.settlementRef} marked ${fs.status}`,
        description: `Manual payout to ${fs.recipientName} (₹${(fs.amountPaise / 100).toFixed(2)}) is in ${fs.status}. Review ledger balance before re-issuing.`,
        metricValue: fs.amountPaise,
      });
      if (created) createdCount++;
    }

    // Check duplicate financial ledger idempotency anomalies (defensive sanity metric)
    const dupCheck: any[] = await FinancialLedgerModel.aggregate([
      { $group: { _id: '$idempotencyKey', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ]);
    for (const d of dupCheck) {
      const created = await this.upsertAlert({
        dedupeKey: `DUP_FIN:${d._id}`,
        category: 'DUPLICATE_FINANCIAL_EVENT',
        severity: 'HIGH',
        entityType: 'ORDER',
        entityId: String(d._id),
        title: `Duplicate financial event key detected: ${d._id}`,
        description: `Review financial ledger for duplicate key ${d._id}.`,
        metricValue: d.count,
      });
      if (created) createdCount++;
    }

    return { createdCount };
  }
}

export const riskMonitoringService = new RiskMonitoringService();
