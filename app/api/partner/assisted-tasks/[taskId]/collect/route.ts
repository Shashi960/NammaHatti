import { NextRequest, NextResponse } from 'next/server';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { AssistedTaskModel } from '@/models/AssistedTask';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';
import { verifyScopedPinHash } from '@/lib/crypto';
import { verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['TRAVELLER']);
  if (errorResponse || !session) return errorResponse!;
  const auth = await authorizeOperationalDeliveryPartner(session);
  if (!auth.authorized) return auth.errorResponse!;
  const partnerId = session.userId;

  try {
    const { taskId } = await context.params;
    const body = await req.json();
    const action = body?.action as 'UPDATE_STOP' | 'COMPLETE_DELIVERY';

    await connectDB();

    const { result } = await runWithTransaction(async (dbSession) => {
      const task = await AssistedTaskModel.findOne({ taskId }).session(dbSession);
      if (!task) throw new Error('NOT_FOUND: Assisted task not found');
      if (task.assignedPartnerId !== partnerId) {
        throw new Error('FORBIDDEN: You are not assigned to this assisted task');
      }

      if (action === 'UPDATE_STOP') {
        const stopId = typeof body?.stopId === 'string' ? body.stopId.trim() : '';
        const status = body?.status as 'COLLECTED' | 'UNAVAILABLE' | 'PRICE_CHANGED' | 'SHOP_CLOSED';
        if (!stopId || !['COLLECTED', 'UNAVAILABLE', 'PRICE_CHANGED', 'SHOP_CLOSED'].includes(status)) {
          throw new Error('stopId and valid status are required');
        }

        const stop = task.shopStops.find((s) => s.stopId === stopId);
        if (!stop) throw new Error('NOT_FOUND: Stop not found');

        if (status === 'COLLECTED') {
          if (stop.merchantType === 'UNREGISTERED_MERCHANT') {
            const hasReceipt = typeof body?.receiptUploadId === 'string' && body.receiptUploadId.trim().length > 0;
            const adminEx = body?.adminExceptionAuthorized === true;
            if (!hasReceipt && !adminEx) {
              throw new Error('Unregistered merchant collection requires a receipt upload or admin exception authorization (checkbox alone is insufficient)');
            }
            const actualSpendPaise = Number(body?.actualSpendPaise);
            if (!Number.isFinite(actualSpendPaise) || actualSpendPaise <= 0) {
              throw new Error('Confirmed actualSpendPaise > 0 is required');
            }
            stop.receiptUploadId = hasReceipt ? body.receiptUploadId.trim() : '';
            stop.actualSpendPaise = Math.round(actualSpendPaise);
            stop.verificationMethod = hasReceipt ? 'RECEIPT_VERIFIED' : 'ADMIN_EXCEPTION';
          } else {
            stop.verificationMethod = 'PICKUP_PIN';
          }
          stop.collectedAt = new Date();
        }

        stop.status = status;
        task.status = 'IN_PROGRESS';
        task.markModified('shopStops');
        await task.save({ session: dbSession });
        return { taskId: task.taskId, status: task.status, stop };
      }

      if (action === 'COMPLETE_DELIVERY') {
        const deliveryPin = typeof body?.deliveryPin === 'string' ? body.deliveryPin.trim() : '';
        if (!deliveryPin || !task.deliveryPinHash || !verifyScopedPinHash('DELIVERY', task.taskId, deliveryPin, task.deliveryPinHash)) {
          throw new Error('Invalid customer delivery PIN');
        }
        const anyCollected = task.shopStops.some((s) => s.status === 'COLLECTED');
        if (!anyCollected) {
          throw new Error('Cannot complete delivery before collecting at least one stop');
        }
        task.status = 'COMPLETED';
        task.completedAt = new Date();
        await task.save({ session: dbSession });

        await ShoppingRequestModel.updateOne(
          { _id: task.requestId },
          { $set: { status: 'COMPLETED' } },
          { session: dbSession ?? undefined }
        );

        return { taskId: task.taskId, status: task.status, completedAt: task.completedAt };
      }

      throw new Error('Unsupported action');
    });

    return NextResponse.json(result);
  } catch (err: any) {
    if (err?.message?.startsWith('FORBIDDEN:')) return NextResponse.json({ error: err.message }, { status: 403 });
    if (err?.message?.startsWith('NOT_FOUND:')) return NextResponse.json({ error: err.message }, { status: 404 });
    return NextResponse.json({ error: err?.message || 'Collection update failed' }, { status: 400 });
  }
}
