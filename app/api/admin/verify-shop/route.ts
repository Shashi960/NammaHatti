import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { OrderModel } from '@/models/Order';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import {
  ALL_SHOP_STATUSES,
  doesAdminTransitionRequireReason,
  validateAdminShopTransition,
} from '@/lib/shopVerification';
import { getClientIp } from '@/lib/security';
import { notificationService } from '@/services/NotificationService';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';
import { ShopVerificationStatus } from '@/types/shop';

const ACTIVE_ORDER_STATUSES = [
  'PENDING',
  'SHOP_CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'ROUTE_MATCHING',
  'TRAVELLER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const { shopId, status, note, reason, expectedReviewVersion } = body;
    const nextStatus = status as ShopVerificationStatus;
    const effectiveReason = String(reason ?? note ?? '').trim().slice(0, 800);

    if (!shopId || !ALL_SHOP_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ error: 'Valid shopId and status required' }, { status: 400 });
    }

    await connectDB();
    const existingShop = await ShopModel.findById(shopId).lean() as any;
    if (!existingShop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const previousStatus = existingShop.verificationStatus;
    const transCheck = validateAdminShopTransition(previousStatus, nextStatus);
    if (!transCheck.valid) {
      return NextResponse.json({ error: transCheck.error }, { status: 400 });
    }

    if (doesAdminTransitionRequireReason(previousStatus, nextStatus) && !effectiveReason) {
      return NextResponse.json(
        {
          error: `A written reason is mandatory for setting status to ${nextStatus} or restoring a suspended store.`,
        },
        { status: 400 }
      );
    }

    const filter: any = { _id: shopId, verificationStatus: previousStatus };
    if (typeof expectedReviewVersion === 'number') {
      filter.reviewVersion = expectedReviewVersion;
    }

    const now = new Date();
    const setFields: any = {
      verificationStatus: nextStatus,
      lastReviewedBy: session.userId,
      lastReviewedAt: now,
    };
    if (effectiveReason) {
      setFields.decisionReason = effectiveReason;
    }
    if (nextStatus === 'ADDITIONAL_INFORMATION_REQUIRED') {
      setFields.additionalInfoRequest = effectiveReason;
    } else if (nextStatus === 'VERIFIED' || nextStatus === 'REJECTED') {
      setFields.additionalInfoRequest = '';
    }

    const updatedShop = await ShopModel.findOneAndUpdate(
      filter,
      {
        $set: setFields,
        $inc: { reviewVersion: 1 },
        $push: {
          verificationHistory: {
            status: nextStatus,
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: 'ADMIN',
            reason: effectiveReason || `Updated to ${nextStatus}`,
            createdAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    ).lean() as any;

    if (!updatedShop) {
      return NextResponse.json(
        {
          error:
            'Optimistic concurrency conflict: Another administrator modified this store application. Refresh and review the latest version.',
        },
        { status: 409 }
      );
    }

    // If suspending a shop, preserve all existing orders and flag active in-flight ones for controlled admin resolution
    let flaggedActiveOrders = 0;
    if (nextStatus === 'SUSPENDED') {
      const [flagRes] = await Promise.all([
        OrderModel.updateMany(
          { shopId, orderStatus: { $in: ACTIVE_ORDER_STATUSES } },
          {
            $set: {
              requiresAdminResolution: true,
              suspensionFlagReason: effectiveReason,
            },
          }
        ),
        PartnerLiveLocationModel.updateMany(
          { shopIds: shopId },
          { $pull: { shopIds: shopId } }
        ),
      ]);
      flaggedActiveOrders = flagRes.modifiedCount || 0;
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: `SHOP_VERIFICATION_${nextStatus}`,
      targetType: 'SHOP',
      targetId: shopId,
      previousStatus,
      newStatus: nextStatus,
      reason: effectiveReason,
      changedFields: ['verificationStatus'],
      ipAddress: getClientIp(req),
      details: {
        previousStatus,
        newStatus: nextStatus,
        shopName: updatedShop.businessName,
        reason: effectiveReason,
        flaggedActiveOrders,
      },
    });

    await notificationService.notify({
      userId: updatedShop.ownerId,
      title: `Store Status: ${nextStatus.replace(/_/g, ' ')}`,
      message: `Your store "${updatedShop.businessName}" is now ${nextStatus.replace(/_/g, ' ')}.${
        effectiveReason ? ` Note: ${effectiveReason}` : ''
      }`,
      type: 'SYSTEM_ALERT',
      entityType: 'SHOP',
      entityId: shopId,
    });

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(updatedShop),
      flaggedActiveOrders,
    });
  } catch (err: any) {
    console.error('Verify shop error:', err);
    return NextResponse.json({ error: 'Failed to verify shop' }, { status: 500 });
  }
}
