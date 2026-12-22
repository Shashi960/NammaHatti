import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { InventoryReservationModel } from '@/models/InventoryReservation';
import { PromotionRedemptionModel } from '@/models/PromotionRedemption';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { validateOrderTransition } from '@/lib/orderStateMachine';
import { routeMatchingService } from '@/services/RouteMatchingService';
import { notificationService } from '@/services/NotificationService';
import { OrderStatus } from '@/types/order';
import {
  toAdminOrderDTO,
  toCustomerOrderDTO,
  toShopOrderDTO,
  toTravellerOrderDTO,
} from '@/lib/dto';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json();
    const nextStatus = body.status as OrderStatus;
    const note = typeof body.note === 'string' ? body.note.slice(0, 300) : '';

    if (!nextStatus) {
      return NextResponse.json({ error: 'Status is required' }, { status: 400 });
    }

    if (session.activeRole === 'SHOP') {
      const spoofCheck = await authorizeBusinessStoreAccess(req, session, { body });
      if (spoofCheck.errorResponse) return spoofCheck.errorResponse;
    } else if (session.activeRole === 'TRAVELLER') {
      const partnerAuth = await authorizeOperationalDeliveryPartner(session);
      if (!partnerAuth.authorized && partnerAuth.errorResponse) {
        return partnerAuth.errorResponse;
      }
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const order = await OrderModel.findById(id, null, opt);
      if (!order) {
        return { errorStatus: 404, errorMsg: 'Order not found' };
      }

      const orderShop: any =
        session.activeRole === 'SHOP'
          ? await ShopModel.findById(order.shopId, 'ownerId', opt).lean()
          : null;

      const isShopOwner = Boolean(
        session.activeRole === 'SHOP' && orderShop?.ownerId === session.userId
      );
      const isAssignedTraveller = order.travellerId === session.userId;
      const isCustomer = order.customerId === session.userId;
      const isAdmin = session.activeRole === 'ADMIN';

      if (isAdmin) {
        // Admin may perform administrative transitions subject to state machine
      } else if (isShopOwner) {
        if (!['SHOP_CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'CANCELLED'].includes(nextStatus)) {
          return {
            errorStatus: 403,
            errorMsg: 'Shops can only update status to Confirmed, Preparing, Ready, or Cancelled',
          };
        }
      } else if (isAssignedTraveller) {
        if (nextStatus === 'PICKED_UP') {
          return {
            errorStatus: 403,
            errorMsg:
              'Direct pickup status changes cannot bypass Pickup PIN verification. Present your 6-digit Pickup PIN to the shop owner.',
          };
        }
        if (nextStatus !== 'OUT_FOR_DELIVERY') {
          return {
            errorStatus: 403,
            errorMsg:
              'Travellers can only mark Out for Delivery after Pickup PIN verification. Delivery requires customer Delivery PIN verification.',
          };
        }
      } else if (isCustomer) {
        if (nextStatus !== 'CANCELLED' && nextStatus !== 'DISPUTED') {
          return { errorStatus: 403, errorMsg: 'Customers can only Cancel or Dispute orders' };
        }
        if (
          nextStatus === 'CANCELLED' &&
          ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'REFUNDED'].includes(
            order.orderStatus
          )
        ) {
          return {
            errorStatus: 400,
            errorMsg: 'Order has already been picked up or delivered and cannot be cancelled',
          };
        }
      } else {
        return { errorStatus: 403, errorMsg: 'Forbidden' };
      }

      try {
        validateOrderTransition(order.orderStatus, nextStatus);
      } catch (err: any) {
        return { errorStatus: 400, errorMsg: err.message };
      }

      // Guard against invalid double cancellation / duplicate stock restoration
      if (nextStatus === 'CANCELLED' || nextStatus === 'FAILED') {
        if (order.isPickedUp || ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'].includes(order.orderStatus)) {
          return {
            errorStatus: 400,
            errorMsg: 'Collected orders cannot be silently cancelled or released without admin resolution',
          };
        }

        const lockedCancel = await OrderModel.findOneAndUpdate(
          {
            _id: order._id,
            orderStatus: order.orderStatus,
            stockRestored: { $ne: true },
          },
          {
            $set: {
              orderStatus: nextStatus,
              stockRestored: true,
              cancellationReason: note || `Order ${nextStatus.toLowerCase()}`,
            },
            $push: {
              statusHistory: {
                status: nextStatus,
                timestamp: new Date(),
                updatedBy: `${session.name} (${session.role})`,
                note,
              },
            },
          },
          { returnDocument: 'after', ...opt }
        );

        if (!lockedCancel) {
          return {
            errorStatus: 409,
            errorMsg: 'Order was already cancelled/updated concurrently',
          };
        }

        await routeMatchingService.releaseCancelledOrderFromPool(order, dbSession);

        // Restore product stock atomically once
        for (const item of order.items) {
          const restoredProd = await ProductModel.findOneAndUpdate(
            { _id: item.productId },
            { $inc: { stock: item.quantity } },
            { returnDocument: 'after', ...opt }
          );
          if (restoredProd && restoredProd.availability !== 'UNAVAILABLE') {
            const nextAvail =
              restoredProd.stock <= 0
                ? 'OUT_OF_STOCK'
                : restoredProd.stock <= 3
                ? 'LOW_STOCK'
                : 'IN_STOCK';
            if (restoredProd.availability !== nextAvail) {
              await ProductModel.updateOne(
                { _id: restoredProd._id },
                { $set: { availability: nextAvail } },
                opt
              );
            }
          }
        }

        await InventoryReservationModel.updateMany(
          { orderId: order._id.toString(), status: { $in: ['RESERVED', 'COMMITTED'] } },
          { $set: { status: 'RELEASED', releasedAt: new Date() } },
          opt
        );

        await financialLedgerService.recordOrderCancellationOrException(
          {
            order: lockedCancel.toObject ? lockedCancel.toObject() : lockedCancel,
            reason: lockedCancel.cancellationReason || `Order ${nextStatus.toLowerCase()}`,
            actorId: session.userId,
            actorRole: session.activeRole || session.role,
          },
          opt
        );

        if (order.promotionApplied === 'FIRST_ORDER_FREE_DELIVERY' && order.checkoutSessionId) {
          const siblingActive = await OrderModel.countDocuments(
            {
              checkoutSessionId: order.checkoutSessionId,
              orderStatus: { $nin: ['CANCELLED', 'REFUNDED', 'FAILED'] },
            },
            opt
          );
          if (siblingActive === 0) {
            const releasedPromo: any = await PromotionRedemptionModel.findOneAndUpdate(
              {
                checkoutSessionId: order.checkoutSessionId,
                promotionType: 'FIRST_ORDER_FREE_DELIVERY',
                status: 'APPLIED',
              },
              { $set: { status: 'RELEASED', releasedAt: new Date() } },
              { returnDocument: 'before', ...opt }
            ).lean();
            if (releasedPromo && releasedPromo.discountPaise > 0) {
              await BusinessRulesModel.updateOne(
                {},
                { $inc: { promotionSpendPaise: -releasedPromo.discountPaise } },
                opt
              );
            }
          }
        } else if (order.platformSubsidyPaise && order.platformSubsidyPaise > 0) {
          await BusinessRulesModel.updateOne(
            {},
            { $inc: { promotionSpendPaise: -order.platformSubsidyPaise } },
            opt
          );
        }

        return { updatedOrder: lockedCancel.toObject(), isShopOwner, isCustomer, isAdmin };
      }

      // Standard non-cancellation transition
      const updateSet: any = { orderStatus: nextStatus };
      if (nextStatus === 'PICKED_UP') {
        updateSet.isPickedUp = true;
        updateSet.pickedUpAt = new Date();
      }

      const updatedOrder = await OrderModel.findOneAndUpdate(
        { _id: order._id, orderStatus: order.orderStatus },
        {
          $set: updateSet,
          $push: {
            statusHistory: {
              status: nextStatus,
              timestamp: new Date(),
              updatedBy: `${session.name} (${session.role})`,
              note,
            },
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!updatedOrder) {
        return { errorStatus: 409, errorMsg: 'Order status changed concurrently; please retry' };
      }

      return { updatedOrder: updatedOrder.toObject(), isShopOwner, isCustomer, isAdmin };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    const updatedOrder = result.updatedOrder!;

    if (nextStatus === 'READY_FOR_PICKUP') {
      await notificationService.notify({
        userId: updatedOrder.customerId,
        title: 'Order Ready for Pickup',
        message: `Your order #${updatedOrder.orderNumber} is packed and ready. Finding compatible travellers on this route!`,
        type: 'ORDER_READY',
        entityType: 'ORDER',
        entityId: updatedOrder._id.toString(),
      });
    } else if (nextStatus === 'PICKED_UP') {
      await notificationService.notify({
        userId: updatedOrder.customerId,
        title: 'Order Picked Up',
        message: `Your order #${updatedOrder.orderNumber} was picked up from ${updatedOrder.shopName} by ${session.name}.`,
        type: 'ORDER_PICKED_UP',
        entityType: 'ORDER',
        entityId: updatedOrder._id.toString(),
      });
    } else if (nextStatus === 'OUT_FOR_DELIVERY') {
      await notificationService.notify({
        userId: updatedOrder.customerId,
        title: 'Out for Delivery',
        message: `Your package #${updatedOrder.orderNumber} is on its way to your destination! Keep your delivery OTP ready.`,
        type: 'OUT_FOR_DELIVERY',
        entityType: 'ORDER',
        entityId: updatedOrder._id.toString(),
      });
    }

    const dto = result.isAdmin
      ? toAdminOrderDTO(updatedOrder)
      : result.isCustomer
      ? toCustomerOrderDTO(updatedOrder)
      : result.isShopOwner
      ? toShopOrderDTO(updatedOrder)
      : toTravellerOrderDTO(updatedOrder);

    return NextResponse.json({
      success: true,
      order: dto,
    });
  } catch (err: any) {
    console.error('Update order status error:', err);
    return NextResponse.json({ error: 'Failed to update order status' }, { status: 500 });
  }
}
