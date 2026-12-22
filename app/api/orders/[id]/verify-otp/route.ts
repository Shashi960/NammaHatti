import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { RoutePoolModel } from '@/models/RoutePool';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { verifyOtpSchema } from '@/schemas/index';
import { notificationService } from '@/services/NotificationService';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { verifyOtpHash, verifyScopedPinHash } from '@/lib/crypto';
import { recordCustodyEvent } from '@/lib/packageCustody';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import { logEvent } from '@/lib/logger';
import { toAdminOrderDTO, toTravellerOrderDTO } from '@/lib/dto';

const DELIVERABLE_STATUSES = ['PICKED_UP', 'OUT_FOR_DELIVERY'];
const MAX_OTP_ATTEMPTS = 5;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`otp:${session.userId}:${ip}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many OTP verification requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = verifyOtpSchema.safeParse({ orderId: id, ...body });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Valid 6-digit OTP is required' },
        { status: 400 }
      );
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      if (session.activeRole === 'TRAVELLER') {
        const partnerAuth = await authorizeOperationalDeliveryPartner(session);
        if (!partnerAuth.authorized) {
          return {
            errorStatus: 403,
            errorBody: {
              error:
                partnerAuth.error ||
                'Delivery partner verification is required before completing customer deliveries.',
            },
          };
        }
      }

      const order: any = await OrderModel.findById(id, null, opt).lean();
      if (!order) {
        return { errorStatus: 404, errorBody: { error: 'Order not found' } };
      }

      if (session.activeRole === 'TRAVELLER' && order.travellerId !== session.userId) {
        return {
          errorStatus: 403,
          errorBody: { error: 'You are not the assigned traveller for this order' },
        };
      }

      if (!order.travellerId) {
        return {
          errorStatus: 400,
          errorBody: { error: 'Unassigned orders cannot be delivered' },
        };
      }

      if (order.otpVerifiedAt || order.orderStatus === 'COMPLETED' || order.orderStatus === 'DELIVERED') {
        return {
          errorStatus: 409,
          errorBody: { error: 'Order delivery has already been completed' },
        };
      }

      if (!DELIVERABLE_STATUSES.includes(order.orderStatus)) {
        return {
          errorStatus: 400,
          errorBody: {
            error: `Order in status "${order.orderStatus}" cannot be delivered via OTP. Order must be picked up or out for delivery.`,
          },
        };
      }

      if (order.deliveryOtpExpiresAt && new Date(order.deliveryOtpExpiresAt).getTime() < Date.now()) {
        return {
          errorStatus: 400,
          errorBody: { error: 'Delivery OTP has expired. Contact support or admin to reissue.' },
        };
      }

      if ((order.otpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
        return {
          errorStatus: 429,
          errorBody: {
            error: 'Maximum OTP attempts reached. Order delivery is locked. Please contact support.',
          },
        };
      }

      // Phase 7 multi-package guard & legacy plaintext OTP fallback REMOVED (post Migration 007)
      const orderPkgs: any[] = await PackageModel.find({ orderId: id }, null, opt).sort({
        sequenceNumber: 1,
      });
      if (orderPkgs.length > 1) {
        return {
          errorStatus: 400,
          errorMsg:
            'Multi-package order requires individual package Delivery PIN verification via /api/partner/packages/[packageId]/verify-delivery',
        };
      }

      const singlePkg = orderPkgs[0];
      const candidateOtp = parsed.data.otp.trim();
      const hashedOrderMatch = order.deliveryOtpHash
        ? verifyOtpHash(order._id.toString(), candidateOtp, order.deliveryOtpHash)
        : false;
      const hashedPkgMatch =
        !hashedOrderMatch && singlePkg?.deliveryPinHash
          ? verifyScopedPinHash(
              'DELIVERY',
              `${singlePkg.packageId}:${order._id.toString()}`,
              candidateOtp,
              singlePkg.deliveryPinHash
            )
          : false;
      const otpValid = hashedOrderMatch || hashedPkgMatch;

      if (!otpValid) {
        const incremented: any = await OrderModel.findOneAndUpdate(
          { _id: order._id, otpAttempts: { $lt: MAX_OTP_ATTEMPTS } },
          { $inc: { otpAttempts: 1 } },
          { returnDocument: 'after', ...opt }
        ).lean();

        const attempts = incremented?.otpAttempts ?? MAX_OTP_ATTEMPTS;
        return {
          errorStatus: 400,
          errorBody: {
            success: false,
            error: 'Incorrect delivery code',
            remainingAttempts: Math.max(0, MAX_OTP_ATTEMPTS - attempts),
          },
        };
      }

      const now = new Date();
      const updateFields: any = {
        orderStatus: 'COMPLETED',
        deliveredAt: now,
        otpVerifiedAt: now,
      };
      // Delivery PIN confirms handover only; COD cash collection & reconciliation are tracked separately.
      if (order.paymentMethod === 'COD' && !order.codStatus) {
        updateFields.codStatus = 'PAYMENT_PENDING';
      }

      // Single-use atomic transition guaranteeing delivery + earnings credit happen at most once
      const completedOrder = await OrderModel.findOneAndUpdate(
        {
          _id: order._id,
          orderStatus: { $in: DELIVERABLE_STATUSES },
          otpVerifiedAt: { $in: [null, undefined] },
        },
        {
          $set: updateFields,
          $push: {
            statusHistory: {
              $each: [
                {
                  status: 'DELIVERED',
                  timestamp: now,
                  updatedBy: session.name,
                  note: 'OTP successfully verified with customer',
                },
                {
                  status: 'COMPLETED',
                  timestamp: now,
                  updatedBy: session.name,
                  note: 'Delivery confirmed and finalized',
                },
              ],
            },
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!completedOrder) {
        return {
          errorStatus: 409,
          errorBody: { error: 'Delivery already verified concurrently' },
        };
      }

      if (singlePkg && singlePkg.custodyState !== 'DELIVERED') {
        const prevPkgState = singlePkg.custodyState;
        await PackageModel.updateOne(
          { _id: singlePkg._id },
          {
            $set: {
              custodyState: 'DELIVERED',
              deliveryPinVerifiedAt: now,
              deliveredAt: now,
            },
            $unset: { deliveryPinEncrypted: '' },
          },
          opt
        );
        await recordCustodyEvent(
          {
            packageId: singlePkg.packageId,
            orderId: completedOrder._id.toString(),
            orderReference: singlePkg.shopOrderCode || completedOrder.orderNumber,
            checkoutCode: singlePkg.checkoutCode,
            previousState: prevPkgState,
            newState: 'DELIVERED',
            actorId: session.userId,
            actorRole: session.activeRole,
            assignmentId: singlePkg.routePoolId || singlePkg.assignmentNonce,
            verificationMethod: 'DELIVERY_PIN',
            reason: 'Order delivery OTP verified and package custody finalized',
          },
          opt
        );
      }

      if (completedOrder.routePoolId) {
        const remainingInPool = await OrderModel.countDocuments(
          {
            routePoolId: completedOrder.routePoolId,
            orderStatus: { $ne: 'COMPLETED' },
          },
          opt
        );

        if (remainingInPool === 0) {
          await RoutePoolModel.findByIdAndUpdate(
            completedOrder.routePoolId,
            { status: 'COMPLETED', completedAt: now },
            opt
          );
        }
      }

      await financialLedgerService.recognizeOrderDeliveryEarnings(
        {
          orderId: completedOrder._id.toString(),
          actorId: session.userId,
          actorRole: session.activeRole || session.role,
        },
        opt
      );

      return { completedOrder: completedOrder.toObject() };
    });

    if ('errorStatus' in result && result.errorStatus) {
      logEvent({
        level: 'warn',
        category: 'PIN_VERIFICATION',
        event: 'ORDER_OTP_VERIFICATION_REJECTED',
        message: 'Order delivery OTP verification rejected',
        actorId: session.userId,
        entityId: id,
        details: { status: result.errorStatus, reason: result.errorBody?.error },
      });
      return NextResponse.json(result.errorBody, { status: result.errorStatus });
    }

    const completed = result.completedOrder!;

    await notificationService.notify({
      userId: completed.customerId,
      title: 'Package Delivered! ✓',
      message: `Your order #${completed.orderNumber} from ${completed.shopName} was successfully delivered. Thank you for supporting local businesses!`,
      type: 'ORDER_DELIVERED',
      entityType: 'ORDER',
      entityId: completed._id.toString(),
    });

    if (completed.travellerId) {
      await notificationService.notify({
        userId: completed.travellerId,
        title: 'Earnings Credited! ✓',
        message: `Delivery confirmed for order #${completed.orderNumber}. ₹${completed.travellerEarnings} credited to your earnings!`,
        type: 'EARNINGS_CREDITED',
        entityType: 'ORDER',
        entityId: completed._id.toString(),
      });
    }

    const dto =
      session.role === 'ADMIN' ? toAdminOrderDTO(completed) : toTravellerOrderDTO(completed);

    return NextResponse.json({
      success: true,
      message: '✓ Delivery Confirmed',
      order: dto,
    });
  } catch (err: any) {
    logEvent({
      level: 'error',
      category: 'PIN_VERIFICATION',
      event: 'ORDER_OTP_ERROR',
      message: 'Failed to verify delivery OTP',
      details: { error: err?.message },
    });
    console.error('Verify OTP error:', err);
    return NextResponse.json({ error: 'Failed to verify delivery OTP' }, { status: 500 });
  }
}
