import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import {
  generateAssignmentNonce,
  generateSecureOtp,
  hashScopedPin,
  encryptScopedPin,
} from '@/lib/crypto';
import { recordCustodyEvent, reissuePackageDeliveryPin } from '@/lib/packageCustody';
import { deriveOrderRollupFromPackages, validatePackageTransition } from '@/lib/packageStateMachine';
import { PackageModel } from '@/models/Package';
import { OrderModel } from '@/models/Order';
import { AdminActionModel } from '@/models/AdminAction';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { notificationService } from '@/services/NotificationService';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { toAdminOrderDTO, toAdminPackageDTO } from '@/lib/dto';
import { PackageCustodyState } from '@/types/package';

const resolveCustodySchema = z.object({
  action: z.enum([
    'FLAG_FAILED_DELIVERY',
    'MARK_DAMAGED',
    'MARK_LOST',
    'MARK_RETURNED_TO_SHOP',
    'REISSUE_PICKUP_PIN',
    'REISSUE_DELIVERY_PIN',
    'ADMIN_RESOLVE_CUSTODY',
  ]),
  reason: z.string().trim().min(10, 'Administrative reason of at least 10 characters is required').max(500),
});

/**
 * POST /api/admin/packages/[packageId]/resolve
 * Controlled administrative resolution for custody exceptions & PIN rotation.
 * Always requires ADMIN role, explicit reason, append-only CustodyEvent, and append-only AdminAction.
 * NEVER exposes raw PINs or credentials in any admin response.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ packageId: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `admin:pkg:resolve:${session.userId}:${getClientIp(req)}`,
      30,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const { packageId } = await context.params;
    const body = await req.json();
    const parsed = resolveCustodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Action and detailed reason are required' },
        { status: 400 }
      );
    }

    const { action, reason } = parsed.data;

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const pkg: any = await PackageModel.findOne({ packageId }, null, opt);
      if (!pkg) {
        return { errorStatus: 404, errorMsg: 'Package not found' };
      }
      const order: any = await OrderModel.findById(pkg.orderId, null, opt);
      if (!order) {
        return { errorStatus: 404, errorMsg: 'Associated order not found' };
      }

      const prevState: PackageCustodyState = pkg.custodyState;
      const now = new Date();

      if (action === 'REISSUE_PICKUP_PIN') {
        if (pkg.custodyState !== 'ASSIGNED' || !pkg.assignedPartnerId) {
          return {
            errorStatus: 400,
            errorMsg: 'Pickup PIN can only be reissued while package is ASSIGNED and awaiting pickup',
          };
        }
        const freshPin = generateSecureOtp();
        const newNonce = generateAssignmentNonce();
        pkg.assignmentNonce = newNonce;
        pkg.pickupPinHash = hashScopedPin('PICKUP', `${pkg.packageId}:${newNonce}`, freshPin);
        pkg.pickupPinEncrypted = encryptScopedPin('PICKUP', freshPin);
        pkg.pickupPinExpiresAt = new Date(Date.now() + 48 * 3600 * 1000);
        pkg.pickupPinAttempts = 0;
        pkg.pickupPinLockedUntil = undefined;
        pkg.pickupPinVerifiedAt = undefined;
        await pkg.save(opt);

        await recordCustodyEvent(
          {
            packageId: pkg.packageId,
            orderId: pkg.orderId,
            orderReference: pkg.shopOrderCode || pkg.orderNumber,
            checkoutCode: pkg.checkoutCode,
            previousState: prevState,
            newState: prevState,
            actorId: session.userId,
            actorRole: 'ADMIN',
            assignmentId: pkg.routePoolId || newNonce,
            verificationMethod: 'PIN_REISSUE',
            reason: `Admin rotated Pickup PIN: ${reason}`,
          },
          opt
        );
      } else if (action === 'REISSUE_DELIVERY_PIN') {
        if (['DELIVERED', 'RETURNED_TO_SHOP', 'ADMIN_RESOLVED'].includes(pkg.custodyState)) {
          return {
            errorStatus: 400,
            errorMsg: `Delivery PIN cannot be reissued in final state ${pkg.custodyState}`,
          };
        }
        await reissuePackageDeliveryPin(
          pkg,
          { id: session.userId, role: 'ADMIN', reason: `Admin reissued Delivery PIN: ${reason}` },
          opt
        );
      } else {
        const stateMap: Record<string, PackageCustodyState> = {
          FLAG_FAILED_DELIVERY: 'FAILED_DELIVERY',
          MARK_DAMAGED: 'DAMAGED',
          MARK_LOST: 'LOST',
          MARK_RETURNED_TO_SHOP: 'RETURNED_TO_SHOP',
          ADMIN_RESOLVE_CUSTODY: 'ADMIN_RESOLVED',
        };
        const targetState = stateMap[action];
        try {
          validatePackageTransition(prevState, targetState);
        } catch (err: any) {
          return { errorStatus: 400, errorMsg: err.message };
        }

        pkg.custodyState = targetState;
        pkg.exceptionReason = reason;
        await pkg.save(opt);

        await recordCustodyEvent(
          {
            packageId: pkg.packageId,
            orderId: pkg.orderId,
            orderReference: pkg.shopOrderCode || pkg.orderNumber,
            checkoutCode: pkg.checkoutCode,
            previousState: prevState,
            newState: targetState,
            actorId: session.userId,
            actorRole: 'ADMIN',
            assignmentId: pkg.routePoolId || pkg.assignmentNonce,
            verificationMethod: 'ADMIN_OVERRIDE',
            reason,
          },
          opt
        );

        const allPkgs: any[] = await PackageModel.find({ orderId: pkg.orderId }, null, opt).lean();
        const rollup = deriveOrderRollupFromPackages(allPkgs.map((p) => p.custodyState));
        if (['DAMAGED', 'LOST', 'FAILED_DELIVERY'].includes(targetState)) {
          order.requiresAdminResolution = true;
          order.disputeReason = reason;
          if (!['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.orderStatus)) {
            order.orderStatus = 'DISPUTED';
          }
          order.statusHistory.push({
            status: order.orderStatus,
            timestamp: now,
            updatedBy: `${session.name} (ADMIN)`,
            note: `Custody exception (${targetState}): ${reason}`,
          });
          await order.save(opt);
          await financialLedgerService.recordOrderCancellationOrException(
            {
              order: order.toObject ? order.toObject() : order,
              reason: `Custody exception (${targetState}): ${reason}`,
              actorId: session.userId,
              actorRole: 'ADMIN',
              issueRefundIfPaid: true,
            },
            opt
          );
        } else if (action === 'MARK_RETURNED_TO_SHOP') {
          order.requiresAdminResolution = false;
          if (!['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.orderStatus)) {
            order.orderStatus = 'CANCELLED';
          }
          order.statusHistory.push({
            status: order.orderStatus,
            timestamp: now,
            updatedBy: `${session.name} (ADMIN)`,
            note: `Package returned to shop: ${reason}`,
          });
          await order.save(opt);
          await financialLedgerService.recordOrderCancellationOrException(
            {
              order: order.toObject ? order.toObject() : order,
              reason: `Package returned to shop: ${reason}`,
              actorId: session.userId,
              actorRole: 'ADMIN',
              issueRefundIfPaid: true,
            },
            opt
          );
        } else if (action === 'ADMIN_RESOLVE_CUSTODY') {
          order.requiresAdminResolution = false;
          if (rollup.allDeliveredOrResolved && !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.orderStatus)) {
            order.orderStatus = rollup.suggestedOrderStatus || 'COMPLETED';
          }
          order.statusHistory.push({
            status: order.orderStatus,
            timestamp: now,
            updatedBy: `${session.name} (ADMIN)`,
            note: `Admin custody resolution: ${reason}`,
          });
          await order.save(opt);
        }
      }

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: `PACKAGE_${action}`,
            targetType: 'PACKAGE',
            targetId: pkg.packageId,
            previousStatus: prevState,
            newStatus: pkg.custodyState,
            reason,
            details: {
              orderId: pkg.orderId,
              shopOrderCode: pkg.shopOrderCode,
            },
            ipAddress: getClientIp(req),
          },
        ],
        opt
      );

      const refreshedOrder: any = await OrderModel.findById(pkg.orderId, null, opt).lean();
      return { pkg: pkg.toObject(), order: refreshedOrder };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    // Notify impacted customer without exposing sensitive admin internals
    await notificationService.notify({
      userId: result.order!.customerId,
      title: 'Order Custody Update',
      message: `Update on package ${packageId} (${result.order!.shopOrderCode || result.order!.orderNumber}): ${action.replace(/_/g, ' ').toLowerCase()}.`,
      type: 'SYSTEM_ALERT',
      entityType: 'ORDER',
      entityId: result.order!._id.toString(),
    });

    const events: any[] = await CustodyEventModel.find({ packageId })
      .sort({ timestamp: 1 })
      .lean();

    return NextResponse.json({
      success: true,
      package: toAdminPackageDTO(result.pkg, events),
      order: toAdminOrderDTO(result.order),
    });
  } catch (err: any) {
    console.error('Admin custody resolution error:', err);
    return NextResponse.json({ error: 'Failed to resolve package custody' }, { status: 500 });
  }
}
