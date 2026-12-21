import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { createLocation } from '@/types/location';
import { getClientIp } from '@/lib/security';
import { notificationService } from '@/services/NotificationService';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const decision = body?.decision;
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const expectedReviewVersion = body?.expectedReviewVersion;

    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      return NextResponse.json({ error: 'decision must be APPROVE or REJECT' }, { status: 400 });
    }
    if (decision === 'REJECT' && !reason) {
      return NextResponse.json(
        { error: 'A recorded reason is required when rejecting proposed store changes.' },
        { status: 400 }
      );
    }

    await connectDB();
    const shop = await ShopModel.findById(id).lean() as any;
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    if (!shop.pendingChanges || shop.pendingChanges.status !== 'PENDING_REVIEW') {
      return NextResponse.json({ error: 'No pending profile changes to review' }, { status: 400 });
    }

    const filter: any = {
      _id: id,
      'pendingChanges.status': 'PENDING_REVIEW',
    };
    if (typeof expectedReviewVersion === 'number') {
      filter.reviewVersion = expectedReviewVersion;
    }

    const now = new Date();
    const proposed = shop.pendingChanges.proposedFields || {};
    const changedFields = Object.keys(proposed);
    const setFields: Record<string, any> = {
      pendingChanges: null,
      lastReviewedBy: session.userId,
      lastReviewedAt: now,
    };

    if (decision === 'APPROVE') {
      if (proposed.businessName !== undefined) setFields.businessName = proposed.businessName;
      if (proposed.contactName !== undefined) setFields.contactName = proposed.contactName;
      if (proposed.category !== undefined) setFields.category = proposed.category;
      if (proposed.address !== undefined) setFields.address = proposed.address;
      if (proposed.email !== undefined) setFields.email = proposed.email;
      if (proposed.businessRegistrationNumber !== undefined) {
        setFields.businessRegistrationNumber = proposed.businessRegistrationNumber;
      }
      if (proposed.phone !== undefined) {
        setFields.phone = proposed.phone;
        if (proposed.phone !== shop.phone) {
          setFields.contactVerified = false;
        }
      }
      if (proposed.location) {
        setFields.location = createLocation(proposed.location);
      }
    }

    const historyStatus =
      decision === 'APPROVE' ? 'PENDING_CHANGES_APPROVED' : 'PENDING_CHANGES_REJECTED';

    const updatedShop = await ShopModel.findOneAndUpdate(
      filter,
      {
        $set: setFields,
        $inc: { reviewVersion: 1 },
        $push: {
          verificationHistory: {
            status: historyStatus,
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: 'ADMIN',
            reason:
              reason ||
              (decision === 'APPROVE'
                ? `Approved changes: ${changedFields.join(', ')}`
                : 'Rejected changes'),
            createdAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    ).lean() as any;

    if (!updatedShop) {
      return NextResponse.json(
        { error: 'Optimistic concurrency conflict. Refresh and review the latest submission.' },
        { status: 409 }
      );
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action:
        decision === 'APPROVE'
          ? 'SHOP_PENDING_CHANGES_APPROVED'
          : 'SHOP_PENDING_CHANGES_REJECTED',
      targetType: 'SHOP',
      targetId: id,
      previousStatus: shop.verificationStatus,
      newStatus: updatedShop.verificationStatus,
      reason: reason || (decision === 'APPROVE' ? 'Approved proposed shop changes' : ''),
      changedFields,
      ipAddress: getClientIp(req),
      details: {
        decision,
        changedFields,
        proposedFields: proposed,
        reason,
      },
    });

    await notificationService.notify({
      userId: updatedShop.ownerId,
      title:
        decision === 'APPROVE'
          ? 'Store Profile Changes Approved'
          : 'Store Profile Changes Rejected',
      message:
        decision === 'APPROVE'
          ? `Your proposed profile updates (${changedFields.join(', ')}) for "${updatedShop.businessName}" are now live.`
          : `Your proposed updates for "${updatedShop.businessName}" were rejected (${reason}). Your previously approved details remain active.`,
      type: 'SYSTEM_ALERT',
      entityType: 'SHOP',
      entityId: id,
    });

    return NextResponse.json({
      success: true,
      decision,
      shop: toOwnerOrAdminShopDTO(updatedShop),
    });
  } catch (err: any) {
    console.error('Review shop pending changes error:', err);
    return NextResponse.json({ error: 'Failed to review pending shop changes' }, { status: 500 });
  }
}
