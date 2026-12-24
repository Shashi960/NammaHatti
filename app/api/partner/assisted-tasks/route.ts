import { NextRequest, NextResponse } from 'next/server';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { AssistedTaskModel } from '@/models/AssistedTask';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';
import { verifyCsrfOrigin } from '@/lib/security';

function toSafePartnerTaskDTO(t: any, isAssignedToMe: boolean) {
  const rest = { ...t };
  delete rest.deliveryPinHash;
  delete rest.deliveryPinEncrypted;
  const anyCollected = Array.isArray(t.shopStops) && t.shopStops.some((s: any) => s.status === 'COLLECTED');
  return {
    ...rest,
    deliveryLocation: isAssignedToMe && anyCollected
      ? t.deliveryLocation
      : {
          city: t.destinationLocality,
          formattedAddress: `${t.destinationLocality} (Exact address unlocked after collection)`,
        },
  };
}

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['TRAVELLER']);
  if (errorResponse || !session) return errorResponse!;
  const auth = await authorizeOperationalDeliveryPartner(session);
  if (!auth.authorized) return auth.errorResponse!;
  const partnerId = session.userId;

  await connectDB();
  const [openTasks, myTasks] = await Promise.all([
    AssistedTaskModel.find({ status: 'OPEN' }).sort({ createdAt: -1 }).limit(50).lean(),
    AssistedTaskModel.find({ assignedPartnerId: partnerId, status: { $in: ['ACCEPTED', 'IN_PROGRESS', 'COMPLETED'] } })
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean(),
  ]);

  return NextResponse.json({
    availableTasks: openTasks.map((t) => toSafePartnerTaskDTO(t, false)),
    myTasks: myTasks.map((t) => toSafePartnerTaskDTO(t, true)),
  });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['TRAVELLER']);
  if (errorResponse || !session) return errorResponse!;
  const auth = await authorizeOperationalDeliveryPartner(session);
  if (!auth.authorized) return auth.errorResponse!;
  const partnerId = session.userId;
  const partnerName = session.name;

  try {
    const body = await req.json();
    const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
    if (!taskId) return NextResponse.json({ error: 'taskId is required' }, { status: 400 });

    await connectDB();
    const now = new Date();

    const { result } = await runWithTransaction(async (dbSession) => {
      const task = await AssistedTaskModel.findOne({ taskId }).session(dbSession);
      if (!task) throw new Error('NOT_FOUND: Assisted task not found');

      const expiresAt = new Date(now.getTime() + (task.deadlineMinutes || 60) * 60 * 1000);
      const locked = await AssistedTaskModel.findOneAndUpdate(
        { taskId, status: 'OPEN' },
        {
          $set: {
            status: 'ACCEPTED',
            assignedPartnerId: partnerId,
            assignedPartnerName: partnerName,
            acceptedAt: now,
            reservationExpiresAt: expiresAt,
          },
        },
        { session: dbSession, returnDocument: 'after' }
      );
      if (!locked) throw new Error('CONFLICT: Assisted task was already accepted by another partner');

      await ShoppingRequestModel.updateOne(
        { _id: locked.requestId },
        { $set: { status: 'IN_FULFILLMENT' } },
        { session: dbSession ?? undefined }
      );

      return toSafePartnerTaskDTO(locked.toObject(), true);
    });

    return NextResponse.json({ task: result });
  } catch (err: any) {
    if (err?.message?.startsWith('CONFLICT:')) return NextResponse.json({ error: err.message }, { status: 409 });
    if (err?.message?.startsWith('NOT_FOUND:')) return NextResponse.json({ error: err.message }, { status: 404 });
    return NextResponse.json({ error: err?.message || 'Failed to accept assisted task' }, { status: 400 });
  }
}
