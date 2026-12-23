import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';

let workerStarted = false;
let isRunningCycle = false;

/**
 * Starts a bounded in-process background worker that reconciles expired 20-minute
 * pickup reservations every 30 seconds. Safe alongside request-time reconciliation.
 */
export function ensureReservationExpiryWorkerStarted() {
  if (workerStarted) return;
  workerStarted = true;

  const timer = setInterval(async () => {
    if (isRunningCycle) return;
    isRunningCycle = true;
    try {
      await onDemandDeliveryService.reconcileExpiredReservations({ limit: 50 });
    } catch (err) {
      console.error('Reservation expiry worker error:', err);
    } finally {
      isRunningCycle = false;
    }
  }, 30 * 1000);

  if (typeof (timer as any).unref === 'function') {
    (timer as any).unref();
  }
}
