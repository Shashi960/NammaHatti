import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { logEvent } from '@/lib/logger';
import { verifyOtpHash, verifyScopedPinHash } from '@/lib/crypto';
import { recordCustodyEvent } from '@/lib/packageCustody';
import { deriveOrderRollupFromPackages } from '@/lib/packageStateMachine';
import { PackageModel } from '@/models/Package';
import { OrderModel } from '@/models/Order';
import { RoutePoolModel } from '@/models/RoutePool';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { notificationService } from '@/services/NotificationService';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { toPartnerPackageDTO, toTravellerOrderDTO } from '@/lib/dto';

const verifyDeliverySchema = z.object({
  deliveryPin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Delivery PIN must be a valid 6-digit number'),
});

/**
 * POST /api/partner/packages/[packageId]/verify-delivery
 * Verified assigned delivery partner enters customer's 6-digit Delivery PIN for a specific package.
 * Multi-package orders stay in transit until ALL required packages are DELIVERED / resolved.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ packageId: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { packageId } = await context.params;
    if (!packageId || packageId.length < 4 || packageId.length > 64) {
      return NextResponse.json({ error: 'Invalid package ID' }, { status: 400 });
    }

    const rate = await checkSharedRateLimit(
      `delivery:pin:${session.userId}:${packageId}:${getClientIp(req)}`,
      15,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many Delivery PIN attempts. Please wait.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = verifyDeliverySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Valid 6-digit deliveryPin is required' },
        { status: 400 }
      );
    }

    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const pkg: any = await PackageModel.findOne({ packageId }, null, opt);
      if (!pkg) {
        return { errorStatus: 404, errorMsg: 'Package not found' };
      }

      if (pkg.assignedPartnerId !== session.userId) {
        return {
          errorStatus: 403,
          errorMsg: 'Forbidden: Only the assigned delivery partner can confirm delivery',
        };
      }

      if (pkg.deliveryPinVerifiedAt || pkg.custodyState === 'DELIVERED') {
        return {
          errorStatus: 409,
          errorMsg: 'Package Delivery PIN has already been verified (replay blocked)',
        };
      }

      if (!['PICKED_UP', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY'].includes(pkg.custodyState)) {
        return {
          errorStatus: 400,
          errorMsg: `Package is in custody state "${pkg.custodyState}" and must be Picked Up before delivery verification`,
        };
      }

      const order: any = await OrderModel.findById(pkg.orderId, null, opt);
      if (!order) {
        return { errorStatus: 404, errorMsg: 'Associated order not found' };
      }
      if (order.travellerId !== session.userId) {
        return { errorStatus: 403, errorMsg: 'Forbidden: Order not assigned to this partner' };
      }

      const now = new Date();
      if (pkg.deliveryPinLockedUntil && new Date(pkg.deliveryPinLockedUntil) > now) {
        return {
          errorStatus: 429,
          errorMsg: 'Delivery PIN locked due to repeated invalid attempts. Request Admin reissue.',
        };
      }

      const maxAttempts = pkg.deliveryPinMaxAttempts || 5;
      if ((pkg.deliveryPinAttempts || 0) >= maxAttempts) {
        return {
          errorStatus: 429,
          errorMsg: 'Maximum Delivery PIN attempts reached. Request Admin reissue.',
        };
      }

      if (!pkg.deliveryPinExpiresAt || new Date(pkg.deliveryPinExpiresAt) < now) {
        return {
          errorStatus: 400,
          errorMsg: 'Delivery PIN has expired. Request Admin PIN reissue.',
        };
      }

      const candidate = parsed.data.deliveryPin;
      const pkgScopedMatch = pkg.deliveryPinHash
        ? verifyScopedPinHash('DELIVERY', `${pkg.packageId}:${pkg.orderId}`, candidate, pkg.deliveryPinHash)
        : false;
      // Compatibility fallback ONLY to hashed order deliveryOtpHash for seq 1 migrated packages (NEVER plaintext!)
      const legacyOrderHashMatch =
        !pkgScopedMatch &&
        pkg.sequenceNumber === 1 &&
        order.deliveryOtpHash &&
        verifyOtpHash(order._id.toString(), candidate, order.deliveryOtpHash);

      if (!pkgScopedMatch && !legacyOrderHashMatch) {
        const nextAttempts = (pkg.deliveryPinAttempts || 0) + 1;
        const lockUpdate: Record<string, any> = {};
        if (nextAttempts >= maxAttempts) {
          lockUpdate.deliveryPinLockedUntil = new Date(now.getTime() + 30 * 60 * 1000);
        }
        await PackageModel.updateOne(
          { _id: pkg._id },
          { $inc: { deliveryPinAttempts: 1 }, ...(Object.keys(lockUpdate).length ? { $set: lockUpdate } : {}) },
          opt
        );
        return {
          errorStatus: nextAttempts >= maxAttempts ? 429 : 400,
          errorMsg:
            nextAttempts >= maxAttempts
              ? 'Too many failed Delivery PIN attempts. Package locked for security.'
              : `Incorrect 6-digit Delivery PIN (${maxAttempts - nextAttempts} attempts remaining)`,
        };
      }

      const lockedPkg: any = await PackageModel.findOneAndUpdate(
        {
          _id: pkg._id,
          custodyState: { $in: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY'] },
          deliveryPinVerifiedAt: { $in: [null, undefined] },
          assignedPartnerId: session.userId,
        },
        {
          $set: {
            custodyState: 'DELIVERED',
            deliveryPinVerifiedAt: now,
            deliveredAt: now,
          },
          $unset: {
            deliveryPinEncrypted: '',
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!lockedPkg) {
        return {
          errorStatus: 409,
          errorMsg: 'Package delivery was already confirmed concurrently',
        };
      }

      await recordCustodyEvent(
        {
          packageId: lockedPkg.packageId,
          orderId: order._id.toString(),
          orderReference: lockedPkg.shopOrderCode || order.orderNumber,
          checkoutCode: lockedPkg.checkoutCode,
          previousState: pkg.custodyState,
          newState: 'DELIVERED',
          actorId: session.userId,
          actorRole: 'TRAVELLER',
          assignmentId: lockedPkg.routePoolId || lockedPkg.assignmentNonce,
          verificationMethod: 'DELIVERY_PIN',
          reason: `Package ${lockedPkg.packageId} (${lockedPkg.sequenceNumber}/${lockedPkg.totalOrderPackages}) delivered via Delivery PIN verification`,
        },
        opt
      );

      // Multi-package completion rollup
      const allOrderPkgs: any[] = await PackageModel.find(
        { orderId: order._id.toString() },
        null,
        opt
      ).lean();
      const rollup = deriveOrderRollupFromPackages(allOrderPkgs.map((p) => p.custodyState));

      let updatedOrderObj = order.toObject();
      if (rollup.allDeliveredOrResolved && rollup.suggestedOrderStatus === 'DELIVERED') {
        const updatedOrder: any = await OrderModel.findOneAndUpdate(
          { _id: order._id, otpVerifiedAt: { $in: [null, undefined] } },
          {
            $set: {
              orderStatus: 'DELIVERED',
              ...(order.paymentMethod === 'COD' && !order.codStatus
                ? { codStatus: 'PAYMENT_PENDING' }
                : {}),
              deliveredAt: now,
              otpVerifiedAt: now,
            },
            $unset: {
              deliveryOtpEncrypted: '',
              deliveryOtp: '',
            },
            $push: {
              statusHistory: {
                status: 'DELIVERED',
                timestamp: now,
                updatedBy: `${session.name} (Delivery PIN Verified)`,
                note: `All ${allOrderPkgs.length} package(s) delivered cleanly`,
              },
            },
          },
          { returnDocument: 'after', ...opt }
        );
        if (updatedOrder) {
          updatedOrderObj = updatedOrder.toObject();
        }
      } else if (order.orderStatus === 'PICKED_UP') {
        const partialOrd: any = await OrderModel.findOneAndUpdate(
          { _id: order._id, orderStatus: 'PICKED_UP' },
          {
            $set: { orderStatus: 'OUT_FOR_DELIVERY' },
            $push: {
              statusHistory: {
                status: 'OUT_FOR_DELIVERY',
                timestamp: now,
                updatedBy: `${session.name}`,
                note: `Partial delivery: package ${lockedPkg.sequenceNumber}/${lockedPkg.totalOrderPackages} delivered`,
              },
            },
          },
          { returnDocument: 'after', ...opt }
        );
        if (partialOrd) updatedOrderObj = partialOrd.toObject();
      }

      // Check RoutePool auto-completion ONLY when ALL orders in the pool are delivered/resolved
      if (updatedOrderObj.routePoolId && updatedOrderObj.orderStatus === 'DELIVERED') {
        const pool: any = await RoutePoolModel.findById(updatedOrderObj.routePoolId, null, opt);
        if (pool) {
          const siblingOrders: any[] = await OrderModel.find(
            { _id: { $in: pool.orderIds } },
            'orderStatus',
            opt
          ).lean();
          const allDone =
            siblingOrders.length > 0 &&
            siblingOrders.every((o) =>
              ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED'].includes(o.orderStatus)
            );
          if (allDone && pool.status !== 'COMPLETED') {
            pool.status = 'COMPLETED';
            pool.completedAt = now;
            await pool.save(opt);
          }
        }
      }

      if (updatedOrderObj.orderStatus === 'DELIVERED') {
        await financialLedgerService.recognizeOrderDeliveryEarnings(
          {
            orderId: updatedOrderObj._id.toString(),
            actorId: session.userId,
            actorRole: 'TRAVELLER',
          },
          opt
        );
      }

      return {
        pkg: lockedPkg.toObject(),
        order: updatedOrderObj,
        orderCompleted: updatedOrderObj.orderStatus === 'DELIVERED',
        deliveredPackagesCount: allOrderPkgs.filter((p) => p.custodyState === 'DELIVERED').length,
        totalPackagesCount: allOrderPkgs.length,
      };
    });

    if ('errorStatus' in result && result.errorStatus) {
      logEvent({
        level: 'warn',
        category: 'PIN_VERIFICATION',
        event: 'DELIVERY_PIN_REJECTED',
        message: 'Package delivery PIN verification rejected',
        actorId: session.userId,
        entityId: packageId,
        details: { status: result.errorStatus, reason: result.errorMsg },
      });
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    await notificationService.notify({
      userId: result.order!.customerId,
      title: result.orderCompleted ? 'Order Delivered!' : 'Package Delivered (Partial)',
      message: result.orderCompleted
        ? `Order ${result.order!.shopOrderCode || result.order!.orderNumber} has been delivered via PIN verification.`
        : `Package ${result.pkg!.packageId} (${result.deliveredPackagesCount}/${result.totalPackagesCount}) delivered. Remaining packages are in transit.`,
      type: 'ORDER_DELIVERED',
      entityType: 'ORDER',
      entityId: result.order!._id.toString(),
    });

    const events: any[] = await CustodyEventModel.find({ packageId })
      .sort({ timestamp: 1 })
      .lean();

    return NextResponse.json({
      success: true,
      message: result.orderCompleted
        ? 'All packages delivered — order marked DELIVERED'
        : `Package ${packageId} delivered (${result.deliveredPackagesCount}/${result.totalPackagesCount})`,
      orderCompleted: result.orderCompleted,
      package: toPartnerPackageDTO(result.pkg, events, {
        currentPartnerId: session.userId,
        includePickupPin: false,
      }),
      order: toTravellerOrderDTO(result.order),
    });
  } catch (err: any) {
    logEvent({
      level: 'error',
      category: 'PIN_VERIFICATION',
      event: 'DELIVERY_PIN_ERROR',
      message: 'Failed to verify Delivery PIN',
      details: { error: err?.message },
    });
    console.error('Verify delivery PIN error:', err);
    return NextResponse.json({ error: 'Failed to verify Delivery PIN' }, { status: 500 });
  }
}
