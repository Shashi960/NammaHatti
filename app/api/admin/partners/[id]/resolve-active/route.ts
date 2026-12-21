import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { RoutePoolModel } from '@/models/RoutePool';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { getClientIp } from '@/lib/security';
import { notificationService } from '@/services/NotificationService';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id: partnerId } = await context.params;
    const body = await req.json().catch(() => null);
    const resolutionAction = body?.action;
    const reason = String(body?.reason || '').trim().slice(0, 500);

    if (
      !['UNASSIGN_FOR_REASSIGNMENT', 'INITIATE_RETURN'].includes(resolutionAction) ||
      reason.length < 5
    ) {
      return NextResponse.json(
        {
          error:
            'action (UNASSIGN_FOR_REASSIGNMENT or INITIATE_RETURN) and a reason (min 5 chars) are required',
        },
        { status: 400 }
      );
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      if (resolutionAction === 'UNASSIGN_FOR_REASSIGNMENT') {
        const unpickedOrders: any[] = await OrderModel.find(
          {
            travellerId: partnerId,
            requiresAdminResolution: true,
            orderStatus: { $in: ['TRAVELLER_ASSIGNED', 'READY_FOR_PICKUP'] },
          },
          null,
          opt
        ).lean();

        const orderIds = unpickedOrders.map((o) => o._id.toString());
        if (orderIds.length > 0) {
          await OrderModel.updateMany(
            { _id: { $in: orderIds } },
            {
              $set: {
                travellerId: null,
                travellerName: null,
                routePoolId: null,
                orderStatus: 'READY_FOR_PICKUP',
                requiresAdminResolution: false,
                suspensionFlagReason: '',
              },
              $push: {
                statusHistory: {
                  status: 'READY_FOR_PICKUP',
                  timestamp: new Date(),
                  updatedBy: `${session.name} (ADMIN)`,
                  note: `Admin released unassigned/unpicked order for reassignment: ${reason}`,
                },
              },
            },
            opt
          );
        }

        const poolRes = await RoutePoolModel.updateMany(
          { travellerId: partnerId, status: { $in: ['OPEN', 'ACCEPTED'] } },
          {
            $set: {
              status: 'CANCELLED',
              requiresAdminResolution: false,
              suspensionFlagReason: `Released for reassignment: ${reason}`,
            },
          },
          opt
        );

        return {
          ordersAffected: orderIds.length,
          poolsAffected: poolRes.modifiedCount || 0,
          notifiedCustomers: unpickedOrders.map((o) => ({
            userId: o.customerId,
            orderNumber: o.orderNumber,
            orderId: o._id.toString(),
          })),
        };
      }

      // INITIATE_RETURN for packages already picked up by suspended partner
      const pickedOrders: any[] = await OrderModel.find(
        {
          travellerId: partnerId,
          requiresAdminResolution: true,
          orderStatus: { $in: ['PICKED_UP', 'OUT_FOR_DELIVERY'] },
        },
        null,
        opt
      ).lean();

      const pickedIds = pickedOrders.map((o) => o._id.toString());
      if (pickedIds.length > 0) {
        await OrderModel.updateMany(
          { _id: { $in: pickedIds } },
          {
            $set: {
              orderStatus: 'DISPUTED',
              requiresAdminResolution: false,
              suspensionFlagReason: `Controlled return initiated by admin: ${reason}`,
            },
            $push: {
              statusHistory: {
                status: 'DISPUTED',
                timestamp: new Date(),
                updatedBy: `${session.name} (ADMIN)`,
                note: `Controlled return/resolution workflow started: ${reason}`,
              },
            },
          },
          opt
        );
      }

      const poolRes = await RoutePoolModel.updateMany(
        { travellerId: partnerId, status: 'IN_PROGRESS', requiresAdminResolution: true },
        {
          $set: {
            requiresAdminResolution: false,
            suspensionFlagReason: `Return initiated: ${reason}`,
          },
        },
        opt
      );

      return {
        ordersAffected: pickedIds.length,
        poolsAffected: poolRes.modifiedCount || 0,
        notifiedCustomers: pickedOrders.map((o) => ({
          userId: o.customerId,
          orderNumber: o.orderNumber,
          orderId: o._id.toString(),
        })),
      };
    });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: `PARTNER_ACTIVE_RESOLUTION_${resolutionAction}`,
      targetType: 'TRAVELLER',
      targetId: partnerId,
      reason,
      changedFields: ['activeOrders', 'routePools'],
      ipAddress: getClientIp(req),
      details: {
        ordersAffected: result.ordersAffected,
        poolsAffected: result.poolsAffected,
      },
    });

    for (const c of result.notifiedCustomers) {
      await notificationService.notify({
        userId: c.userId,
        title: `Delivery Update for Order #${c.orderNumber}`,
        message:
          resolutionAction === 'UNASSIGN_FOR_REASSIGNMENT'
            ? `Your order #${c.orderNumber} was returned to READY_FOR_PICKUP for assignment to another verified partner.`
            : `Support initiated a controlled resolution/return for order #${c.orderNumber}: ${reason}`,
        type: 'SYSTEM_ALERT',
        entityType: 'ORDER',
        entityId: c.orderId,
      });
    }

    return NextResponse.json({
      success: true,
      ordersAffected: result.ordersAffected,
      poolsAffected: result.poolsAffected,
    });
  } catch (err: any) {
    console.error('Resolve partner active deliveries error:', err);
    return NextResponse.json({ error: 'Failed to resolve active deliveries' }, { status: 500 });
  }
}
