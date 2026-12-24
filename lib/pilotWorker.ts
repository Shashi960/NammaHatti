import { connectDB } from '@/lib/mongodb';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { offerService } from '@/services/OfferService';
import { notificationService } from '@/services/NotificationService';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';
import { AssistedTaskModel } from '@/models/AssistedTask';

export interface PilotWorkerTickResult {
  ranAt: string;
  expiredReservationsProcessed: number;
  releasedOrderIds: string[];
  offersActivated: number;
  offersExpired: number;
  notificationsCleaned: number;
  expiredQuotationsClosed: number;
  expiredAssistedTasksReleased: number;
}

/**
 * Idempotent maintenance tick safe for concurrent worker instances and restarts.
 * Uses conditional atomic updates in each service; never releases physically collected packages or stops.
 */
export async function runPilotMaintenanceTick(now = new Date()): Promise<PilotWorkerTickResult> {
  await connectDB();

  const [resResult, offerResult, notifResult, expiredQuotes, expiredTasks] = await Promise.all([
    onDemandDeliveryService.reconcileExpiredReservations({ now, limit: 100 }),
    offerService.reconcileOfferStatuses(now),
    notificationService.cleanupExpiredNotifications({ now, limit: 200 }),
    ShoppingRequestModel.updateMany(
      { status: 'QUOTED', quotationExpiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } }
    ),
    (async () => {
      // Only release ACCEPTED assisted tasks that have expired AND have zero COLLECTED stops
      const candidates = await AssistedTaskModel.find({
        status: 'ACCEPTED',
        reservationExpiresAt: { $lte: now },
        'shopStops.status': { $ne: 'COLLECTED' },
      })
        .select('taskId requestId')
        .limit(100)
        .lean();

      let released = 0;
      for (const c of candidates) {
        const upd = await AssistedTaskModel.findOneAndUpdate(
          {
            taskId: c.taskId,
            status: 'ACCEPTED',
            reservationExpiresAt: { $lte: now },
            'shopStops.status': { $ne: 'COLLECTED' },
          },
          {
            $set: { status: 'OPEN' },
            $unset: {
              assignedPartnerId: '',
              assignedPartnerName: '',
              acceptedAt: '',
              reservationExpiresAt: '',
            },
          }
        );
        if (upd) {
          released++;
          await ShoppingRequestModel.updateOne(
            { _id: c.requestId, status: 'IN_FULFILLMENT' },
            { $set: { status: 'READY_FOR_FULFILLMENT' } }
          );
        }
      }
      return released;
    })(),
  ]);

  return {
    ranAt: now.toISOString(),
    expiredReservationsProcessed: resResult.processedCount,
    releasedOrderIds: resResult.releasedOrderIds,
    offersActivated: offerResult.activated,
    offersExpired: offerResult.expired,
    notificationsCleaned: notifResult.deletedCount,
    expiredQuotationsClosed: expiredQuotes.modifiedCount || 0,
    expiredAssistedTasksReleased: expiredTasks,
  };
}
