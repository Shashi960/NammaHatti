import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { verifyScopedPinHash } from '@/lib/crypto';
import { recordCustodyEvent } from '@/lib/packageCustody';
import { deriveOrderRollupFromPackages } from '@/lib/packageStateMachine';
import { PackageModel } from '@/models/Package';
import { OrderModel } from '@/models/Order';
import { PickupReservationModel } from '@/models/PickupReservation';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { RoutePoolModel } from '@/models/RoutePool';
import { ShopModel } from '@/models/Shop';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { UserModel } from '@/models/User';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { notificationService } from '@/services/NotificationService';
import { logEvent } from '@/lib/logger';
import { toShopOrderDTO, toShopPackageDTO } from '@/lib/dto';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';

const verifyPickupSchema = z.object({
  pickupPin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Pickup PIN must be a valid 6-digit number'),
});

/**
 * POST /api/business/packages/[packageId]/verify-pickup
 * Shop owner enters the 6-digit Pickup PIN presented by the assigned delivery partner.
 * Atomically verifies assignment, PIN HMAC, expiry & single-use lock, transfers custody to PICKED_UP,
 * writes append-only CustodyEvent, updates Order/RoutePool stop when complete, and revokes shop GPS tracking.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ packageId: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { packageId } = await context.params;
    if (!packageId || packageId.length < 4 || packageId.length > 64) {
      return NextResponse.json({ error: 'Invalid package ID' }, { status: 400 });
    }

    const rate = await checkSharedRateLimit(
      `pickup:pin:${session.userId}:${packageId}:${getClientIp(req)}`,
      15,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many pickup verification attempts. Please wait before retrying.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = verifyPickupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Valid 6-digit pickupPin is required' },
        { status: 400 }
      );
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, { body });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const pkg: any = await PackageModel.findOne({ packageId }, null, opt);
      if (!pkg) {
        return { errorStatus: 404, errorMsg: 'Package not found' };
      }

      const targetShop: any = await ShopModel.findById(pkg.shopId, null, opt).lean();
      if (!targetShop || targetShop.ownerId !== session.userId) {
        return {
          errorStatus: 403,
          errorMsg: 'Forbidden: Package belongs to another shop owner',
        };
      }
      if (
        storeCheck.shop &&
        storeCheck.shop._id.toString() !== String(pkg.shopId)
      ) {
        return {
          errorStatus: 403,
          errorMsg: 'Forbidden: Package does not belong to the selected store',
        };
      }
      if (!isStorePubliclyOrderable(targetShop)) {
        return {
          errorStatus: 403,
          errorMsg: 'Store is suspended or inactive and cannot hand over packages',
        };
      }

      if (pkg.pickupPinVerifiedAt || ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(pkg.custodyState)) {
        return {
          errorStatus: 409,
          errorMsg: 'Pickup PIN already verified for this package (replay rejected)',
        };
      }
      if (pkg.custodyState !== 'ASSIGNED' || !pkg.assignedPartnerId || !pkg.assignmentNonce) {
        return {
          errorStatus: 400,
          errorMsg: `Package is in state ${pkg.custodyState} and cannot verify pickup`,
        };
      }

      const order: any = await OrderModel.findById(pkg.orderId, null, opt);
      if (!order) {
        return { errorStatus: 404, errorMsg: 'Order not found' };
      }
      if (order.orderStatus !== 'TRAVELLER_ASSIGNED' || order.travellerId !== pkg.assignedPartnerId) {
        return {
          errorStatus: 400,
          errorMsg: 'Order assignment does not match active package assignment',
        };
      }

      // Ensure assigned partner is still ACTIVE & VERIFIED right at handover
      const [partnerUser, partnerProf]: [any, any] = await Promise.all([
        UserModel.findById(pkg.assignedPartnerId, null, opt).select('status roles').lean(),
        PartnerProfileModel.findOne({ partnerId: pkg.assignedPartnerId }, null, opt).lean(),
      ]);
      if (
        !partnerUser ||
        partnerUser.status !== 'ACTIVE' ||
        !partnerProf ||
        partnerProf.verificationStatus !== 'VERIFIED'
      ) {
        return {
          errorStatus: 403,
          errorMsg: 'Assigned delivery partner is suspended or no longer verified. Escalate to Admin.',
        };
      }

      const now = onDemandDeliveryService.getNow();
      if (pkg.pickupPinExpiresAt && new Date(pkg.pickupPinExpiresAt) <= now) {
        return {
          errorStatus: 410,
          errorMsg: 'Pickup reservation expired. Order is being returned to Available Orders.',
        };
      }
      if (order.reservationId) {
        const activeRes: any = await PickupReservationModel.findOne(
          { reservationId: order.reservationId },
          null,
          opt
        ).lean();
        if (activeRes && (activeRes.status !== 'ACTIVE' && activeRes.status !== 'PARTIALLY_PICKED_UP' || new Date(activeRes.expiresAt) <= now)) {
          return {
            errorStatus: 410,
            errorMsg: 'Pickup reservation expired or released. Cannot verify pickup.',
          };
        }
      }
      if (pkg.pickupPinLockedUntil && new Date(pkg.pickupPinLockedUntil) > now) {
        return {
          errorStatus: 429,
          errorMsg: 'Pickup PIN temporarily locked after repeated wrong attempts. Contact Admin to reissue.',
        };
      }

      const maxAttempts = pkg.pickupPinMaxAttempts || 5;
      if ((pkg.pickupPinAttempts || 0) >= maxAttempts) {
        return {
          errorStatus: 429,
          errorMsg: 'Maximum Pickup PIN attempts reached. Request Admin Pickup PIN reissue.',
        };
      }

      if (!pkg.pickupPinExpiresAt || new Date(pkg.pickupPinExpiresAt) < now) {
        return {
          errorStatus: 400,
          errorMsg: 'Pickup PIN has expired. Request Admin PIN reissue.',
        };
      }

      if (!pkg.pickupPinHash) {
        return {
          errorStatus: 400,
          errorMsg: 'No active Pickup PIN exists for this package.',
        };
      }

      const scopeKey = `${pkg.packageId}:${pkg.assignmentNonce}`;
      const isValid = verifyScopedPinHash('PICKUP', scopeKey, parsed.data.pickupPin, pkg.pickupPinHash);
      if (!isValid) {
        const nextAttempts = (pkg.pickupPinAttempts || 0) + 1;
        const lockUpdate: Record<string, any> = {};
        if (nextAttempts >= maxAttempts) {
          lockUpdate.pickupPinLockedUntil = new Date(now.getTime() + 30 * 60 * 1000);
        }
        await PackageModel.updateOne(
          { _id: pkg._id },
          { $inc: { pickupPinAttempts: 1 }, ...(Object.keys(lockUpdate).length ? { $set: lockUpdate } : {}) },
          opt
        );
        return {
          errorStatus: nextAttempts >= maxAttempts ? 429 : 400,
          errorMsg:
            nextAttempts >= maxAttempts
              ? 'Too many incorrect Pickup PIN attempts. Package PIN locked.'
              : `Invalid 6-digit Pickup PIN (${maxAttempts - nextAttempts} attempts left)`,
        };
      }

      // Atomic single-use custody transition ASSIGNED -> PICKED_UP
      const lockedPkg: any = await PackageModel.findOneAndUpdate(
        {
          _id: pkg._id,
          custodyState: 'ASSIGNED',
          assignmentNonce: pkg.assignmentNonce,
          pickupPinVerifiedAt: { $in: [null, undefined] },
        },
        {
          $set: {
            custodyState: 'PICKED_UP',
            pickupPinVerifiedAt: now,
            pickedUpAt: now,
          },
          $unset: {
            pickupPinEncrypted: '',
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!lockedPkg) {
        return {
          errorStatus: 409,
          errorMsg: 'Package pickup was already confirmed concurrently (replay blocked)',
        };
      }

      await recordCustodyEvent(
        {
          packageId: lockedPkg.packageId,
          orderId: order._id.toString(),
          orderReference: lockedPkg.shopOrderCode || order.orderNumber,
          checkoutCode: lockedPkg.checkoutCode,
          previousState: 'ASSIGNED',
          newState: 'PICKED_UP',
          actorId: session.userId,
          actorRole: 'SHOP',
          assignmentId: lockedPkg.routePoolId || lockedPkg.assignmentNonce,
          verificationMethod: 'PICKUP_PIN',
          reason: `Shop verified Pickup PIN and handed over ${lockedPkg.packageId} to ${lockedPkg.assignedPartnerName || 'Partner'}`,
        },
        opt
      );

      // Recompute order-level state from ALL packages of this order
      const siblingPkgs: any[] = await PackageModel.find({ orderId: order._id.toString() }, null, opt).lean();
      const rollup = deriveOrderRollupFromPackages(siblingPkgs.map((p) => p.custodyState));

      if (order.reservationId) {
        const resDoc: any = await PickupReservationModel.findOne(
          { reservationId: order.reservationId },
          null,
          opt
        );
        if (resDoc && ['ACTIVE', 'PARTIALLY_PICKED_UP'].includes(resDoc.status)) {
          const allResPkgs: any[] = await PackageModel.find(
            { orderId: { $in: resDoc.orderIds || [] } },
            { custodyState: 1 },
            opt
          ).lean();
          const allPicked = allResPkgs.every((p: any) =>
            ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(p.custodyState)
          );
          resDoc.status = allPicked ? 'PICKED_UP' : 'PARTIALLY_PICKED_UP';
          if (allPicked) resDoc.pickupConfirmedAt = now;
          await resDoc.save(opt);
        }
      }

      let updatedOrderObj = order.toObject();
      if (rollup.allPickedUpOrFurther && order.orderStatus === 'TRAVELLER_ASSIGNED') {
        const updatedOrder: any = await OrderModel.findOneAndUpdate(
          { _id: order._id, orderStatus: 'TRAVELLER_ASSIGNED' },
          {
            $set: {
              isPickedUp: true,
              pickedUpAt: now,
              orderStatus: 'PICKED_UP',
            },
            $push: {
              statusHistory: {
                status: 'PICKED_UP',
                timestamp: now,
                updatedBy: `${session.name} (SHOP PIN Verified)`,
                note: `All packages (${siblingPkgs.length}) handed over via Pickup PIN verification`,
              },
            },
          },
          { returnDocument: 'after', ...opt }
        );
        if (updatedOrder) {
          updatedOrderObj = updatedOrder.toObject();
        }
      }

      // Check if ALL orders at this shop in the RoutePool are now PICKED_UP -> close pickup stop & revoke shop tracking!
      if (lockedPkg.routePoolId) {
        const pool: any = await RoutePoolModel.findById(lockedPkg.routePoolId, null, opt);
        if (pool) {
          const stop = pool.pickupStops?.find((s: any) => s.shopId === String(lockedPkg.shopId));
          if (stop && !stop.isPickedUp) {
            const stopOrders: any[] = await OrderModel.find(
              { _id: { $in: stop.orderIds } },
              'orderStatus isPickedUp',
              opt
            ).lean();
            const stopDone =
              stopOrders.length > 0 &&
              stopOrders.every((o) =>
                ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'].includes(o.orderStatus)
              );
            if (stopDone) {
              stop.isPickedUp = true;
              stop.pickedUpAt = now;
              if (pool.pickupStops.every((s: any) => s.isPickedUp) && pool.status === 'ACCEPTED') {
                pool.status = 'IN_PROGRESS';
              }
              await pool.save(opt);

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
            }
          }
        }
      }

      return { pkg: lockedPkg.toObject(), order: updatedOrderObj };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    if (result.order?.orderStatus === 'PICKED_UP') {
      await notificationService.notify({
        userId: result.order.customerId,
        title: 'Package Picked Up (PIN Verified)',
        message: `Your package ${result.pkg!.packageId} from ${result.order.shopName} has been handed over to ${result.pkg!.assignedPartnerName || 'your partner'}.`,
        type: 'ORDER_PICKED_UP',
        entityType: 'ORDER',
        entityId: result.order._id.toString(),
      });
    }

    const events: any[] = await CustodyEventModel.find({ packageId })
      .sort({ timestamp: 1 })
      .lean();

    return NextResponse.json({
      success: true,
      message: `Pickup PIN verified for package ${packageId}`,
      package: toShopPackageDTO(result.pkg, events),
      order: toShopOrderDTO(result.order),
    });
  } catch (err: any) {
    console.error('Verify pickup PIN error:', err);
    return NextResponse.json({ error: 'Failed to verify Pickup PIN' }, { status: 500 });
  }
}
