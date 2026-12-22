import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { z } from 'zod';
import { runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { verifyCsrfOrigin } from '@/lib/security';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import {
  ensurePackagesForOrder,
  recordCustodyEvent,
  splitOrderIntoPackages,
} from '@/lib/packageCustody';
import { toShopOrderDTO, toShopPackageDTO } from '@/lib/dto';
import { validateOrderTransition } from '@/lib/orderStateMachine';

const managePackagesSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('SPLIT_PACKAGES'),
    count: z.number().int().min(1).max(20),
  }),
  z.object({
    action: z.literal('MARK_PACKED'),
  }),
  z.object({
    action: z.literal('MARK_READY'),
  }),
]);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
    }

    const order: any = await OrderModel.findById(id).lean();
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: order.shopId,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const packages: any[] = await PackageModel.find({ orderId: id }).sort({ sequenceNumber: 1 }).lean();
    const pkgIds = packages.map((p) => p.packageId);
    const events: any[] = pkgIds.length
      ? await CustodyEventModel.find({ packageId: { $in: pkgIds } }).sort({ timestamp: 1 }).lean()
      : [];

    const eventsByPkg = new Map<string, any[]>();
    for (const ev of events) {
      const list = eventsByPkg.get(ev.packageId) || [];
      list.push(ev);
      eventsByPkg.set(ev.packageId, list);
    }

    return NextResponse.json(
      {
        success: true,
        order: toShopOrderDTO(order),
        packages: packages.map((p) => toShopPackageDTO(p, eventsByPkg.get(p.packageId) || [])),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Business get order packages error:', err);
    return NextResponse.json({ error: 'Failed to load order packages' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
    }

    const body = await req.json();
    const parsed = managePackagesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid package action payload' },
        { status: 400 }
      );
    }

    const storeCheck = await authorizeBusinessStoreAccess(req, session, { body });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      const order: any = await OrderModel.findById(id, null, opt);
      if (!order) return { errorStatus: 404, errorMsg: 'Order not found' };

      const targetStoreId = storeCheck.shop?._id?.toString();
      if (targetStoreId && String(order.shopId) !== targetStoreId) {
        return { errorStatus: 403, errorMsg: 'Forbidden: Order does not belong to selected store' };
      }

      if (parsed.data.action === 'SPLIT_PACKAGES') {
        const pkgs = await splitOrderIntoPackages(
          { order, count: parsed.data.count, actorId: session.userId },
          opt
        );
        const refreshedOrder: any = await OrderModel.findById(id, null, opt).lean();
        return { order: refreshedOrder, packages: pkgs.map((p: any) => (p.toObject ? p.toObject() : p)) };
      }

      const pkgs = await ensurePackagesForOrder(order, opt);
      const nextPkgState = parsed.data.action === 'MARK_PACKED' ? 'PACKED' : 'READY_FOR_PICKUP';

      for (const pkg of pkgs) {
        if (!['CREATED', 'PACKED', 'READY_FOR_PICKUP'].includes(pkg.custodyState)) {
          return {
            errorStatus: 400,
            errorMsg: `Package ${pkg.packageId} is already in state ${pkg.custodyState} and cannot be repacked`,
          };
        }
      }

      const now = new Date();
      for (const pkg of pkgs) {
        const prev = pkg.custodyState;
        if (prev !== nextPkgState) {
          pkg.custodyState = nextPkgState;
          if (nextPkgState === 'PACKED') pkg.packedAt = now;
          if (nextPkgState === 'READY_FOR_PICKUP') {
            pkg.packedAt = pkg.packedAt || now;
            pkg.readyAt = now;
          }
          await pkg.save(opt);

          await recordCustodyEvent(
            {
              packageId: pkg.packageId,
              orderId: id,
              orderReference: pkg.shopOrderCode || pkg.orderNumber,
              checkoutCode: pkg.checkoutCode,
              previousState: prev,
              newState: nextPkgState,
              actorId: session.userId,
              actorRole: 'SHOP',
              verificationMethod: 'SHOP_PREP',
              reason:
                nextPkgState === 'PACKED'
                  ? 'Shop owner packed package and prepared QR label'
                  : 'Shop owner marked package ready for verified partner pickup',
            },
            opt
          );
        }
      }

      if (nextPkgState === 'READY_FOR_PICKUP' && order.orderStatus !== 'READY_FOR_PICKUP') {
        try {
          // Allow direct prep shortcut from PENDING / SHOP_CONFIRMED / PREPARING -> READY_FOR_PICKUP
          if (['PENDING', 'SHOP_CONFIRMED', 'PREPARING'].includes(order.orderStatus)) {
            order.orderStatus = 'READY_FOR_PICKUP';
            order.statusHistory.push({
              status: 'READY_FOR_PICKUP',
              timestamp: now,
              updatedBy: `${session.name} (SHOP)`,
              note: 'Packages packed and marked Ready for Pickup',
            });
            await order.save(opt);
          } else {
            validateOrderTransition(order.orderStatus, 'READY_FOR_PICKUP');
          }
        } catch (err: any) {
          return { errorStatus: 400, errorMsg: err.message };
        }
      } else if (nextPkgState === 'PACKED' && ['PENDING', 'SHOP_CONFIRMED'].includes(order.orderStatus)) {
        order.orderStatus = 'PREPARING';
        order.statusHistory.push({
          status: 'PREPARING',
          timestamp: now,
          updatedBy: `${session.name} (SHOP)`,
          note: 'Packages packed and labelled',
        });
        await order.save(opt);
      }

      const refreshedOrder: any = await OrderModel.findById(id, null, opt).lean();
      return { order: refreshedOrder, packages: pkgs.map((p: any) => (p.toObject ? p.toObject() : p)) };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    const pkgIds = result.packages!.map((p: any) => p.packageId);
    const events: any[] = await CustodyEventModel.find({ packageId: { $in: pkgIds } })
      .sort({ timestamp: 1 })
      .lean();
    const evMap = new Map<string, any[]>();
    for (const ev of events) {
      const l = evMap.get(ev.packageId) || [];
      l.push(ev);
      evMap.set(ev.packageId, l);
    }

    return NextResponse.json({
      success: true,
      order: toShopOrderDTO(result.order),
      packages: result.packages!.map((p: any) => toShopPackageDTO(p, evMap.get(p.packageId) || [])),
    });
  } catch (err: any) {
    console.error('Business manage order packages error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update packages' }, { status: 400 });
  }
}
