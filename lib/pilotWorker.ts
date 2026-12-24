import { connectDB } from '@/lib/mongodb';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { offerService } from '@/services/OfferService';
import { notificationService } from '@/services/NotificationService';

export interface PilotWorkerTickResult {
  ranAt: string;
  expiredReservationsProcessed: number;
  releasedOrderIds: string[];
  offersActivated: number;
  offersExpired: number;
  notificationsCleaned: number;
}

/**
 * Idempotent maintenance tick safe for concurrent worker instances and restarts.
 * Uses conditional atomic updates in each service; never releases physically collected packages.
 */
export async function runPilotMaintenanceTick(now = new Date()): Promise<PilotWorkerTickResult> {
  await connectDB();

  const [resResult, offerResult, notifResult] = await Promise.all([
    onDemandDeliveryService.reconcileExpiredReservations({ now, limit: 100 }),
    offerService.reconcileOfferStatuses(now),
    notificationService.cleanupExpiredNotifications({ now, limit: 200 }),
  ]);

  return {
    ranAt: now.toISOString(),
    expiredReservationsProcessed: resResult.processedCount,
    releasedOrderIds: resResult.releasedOrderIds,
    offersActivated: offerResult.activated,
    offersExpired: offerResult.expired,
    notificationsCleaned: notifResult.deletedCount,
  };
}
