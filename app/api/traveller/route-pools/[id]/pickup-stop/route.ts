import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { RoutePoolModel } from '@/models/RoutePool';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { notificationService } from '@/services/NotificationService';
import { toRoutePoolDTO } from '@/lib/dto';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json();
    const { shopId } = body;
    if (!shopId || typeof shopId !== 'string') {
      return NextResponse.json({ error: 'shopId is required' }, { status: 400 });
    }

    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const existingPool: any = await RoutePoolModel.findById(id, null, opt).lean();
      if (!existingPool) return { errorStatus: 404, errorMsg: 'Route pool not found' };
      if (existingPool.travellerId !== session.userId && session.activeRole !== 'ADMIN') {
        return { errorStatus: 403, errorMsg: 'Forbidden: You are not assigned to this pool' };
      }
      const targetStop = existingPool.pickupStops?.find((s: any) => s.shopId === shopId);
      if (!targetStop) return { errorStatus: 404, errorMsg: 'Pickup stop not found in this pool' };
      if (targetStop.isPickedUp) {
        return { errorStatus: 409, errorMsg: 'Pickup stop has already been scanned/picked up' };
      }

      // Phase 7 Pickup PIN Gate: NEVER permit bypassing Shop Pickup PIN verification!
      const stopPackages: any[] = await PackageModel.find(
        { orderId: { $in: targetStop.orderIds || [] } },
        'packageId custodyState pickupPinVerifiedAt',
        opt
      ).lean();
      const unverifiedPackages = stopPackages.filter(
        (pk) =>
          !pk.pickupPinVerifiedAt ||
          ['CREATED', 'PACKED', 'READY_FOR_PICKUP', 'ASSIGNED'].includes(pk.custodyState)
      );
      if (stopPackages.length === 0 || unverifiedPackages.length > 0) {
        return {
          errorStatus: 403,
          errorMsg:
            'Pickup stop cannot be completed without shop verification of each package 6-digit Pickup PIN.',
        };
      }

      // Atomically mark this stop picked up only if it has not already been picked up
      const pool = await RoutePoolModel.findOneAndUpdate(
        {
          _id: id,
          status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
          ...(session.activeRole === 'ADMIN' ? {} : { travellerId: session.userId }),
          pickupStops: {
            $elemMatch: { shopId, isPickedUp: false },
          },
        },
        {
          $set: {
            'pickupStops.$.isPickedUp': true,
            'pickupStops.$.pickedUpAt': new Date(),
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!pool) {
        const existing: any = await RoutePoolModel.findById(id, null, opt).lean();
        if (!existing) return { errorStatus: 404, errorMsg: 'Route pool not found' };
        if (existing.travellerId !== session.userId && session.activeRole !== 'ADMIN') {
          return { errorStatus: 403, errorMsg: 'Forbidden: You are not assigned to this pool' };
        }
        const stop = existing.pickupStops?.find((s: any) => s.shopId === shopId);
        if (!stop) return { errorStatus: 404, errorMsg: 'Pickup stop not found in this pool' };
        if (stop.isPickedUp) {
          return { errorStatus: 409, errorMsg: 'Pickup stop has already been scanned/picked up' };
        }
        return { errorStatus: 400, errorMsg: `Route pool is in status ${existing.status}` };
      }

      const stop = pool.pickupStops.find((s: any) => s.shopId === shopId)!;
      const allPickedUp = pool.pickupStops.every((s: any) => s.isPickedUp);
      if (allPickedUp && pool.status !== 'IN_PROGRESS') {
        pool.status = 'IN_PROGRESS';
        await pool.save(opt);
      }

      await OrderModel.updateMany(
        {
          _id: { $in: stop.orderIds },
          orderStatus: 'TRAVELLER_ASSIGNED',
        },
        {
          $set: {
            isPickedUp: true,
            pickedUpAt: new Date(),
            orderStatus: 'PICKED_UP',
          },
          $push: {
            statusHistory: {
              status: 'PICKED_UP',
              timestamp: new Date(),
              updatedBy: session.name,
              note: `Picked up package from ${stop.shopName}`,
            },
          },
        },
        opt
      );

      // Immediately revoke completed shop's access to partner live telemetry
      const remainingUnpickedShopIds = pool.pickupStops
        .filter((s: any) => !s.isPickedUp)
        .map((s: any) => s.shopId);
      await PartnerLiveLocationModel.updateOne(
        { partnerId: pool.travellerId, poolId: pool._id.toString() },
        {
          $set: {
            shopIds: remainingUnpickedShopIds,
            ...(remainingUnpickedShopIds.length === 0 ? { isSharingActive: false } : {}),
          },
        },
        opt
      );

      const orders: any[] = await OrderModel.find({ _id: { $in: stop.orderIds } }, null, opt).lean();
      return { pool: pool.toObject(), stop, orders };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    for (const ord of result.orders!) {
      await notificationService.notify({
        userId: ord.customerId,
        title: 'Order Picked Up! 📦',
        message: `Your package from ${result.stop!.shopName} has been picked up by traveller ${session.name} and is in transit.`,
        type: 'ORDER_PICKED_UP',
        entityType: 'ORDER',
        entityId: ord._id.toString(),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Pickup confirmed from ${result.stop!.shopName}`,
      routePool: toRoutePoolDTO(result.pool!),
    });
  } catch (err: any) {
    console.error('Pickup stop error:', err);
    return NextResponse.json({ error: 'Failed to update pickup stop' }, { status: 500 });
  }
}
