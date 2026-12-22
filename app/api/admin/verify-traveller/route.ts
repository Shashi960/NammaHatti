import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { OrderModel } from '@/models/Order';
import { RoutePoolModel } from '@/models/RoutePool';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { AdminActionModel } from '@/models/AdminAction';
import { UserModel } from '@/models/User';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { getClientIp } from '@/lib/security';
import {
  ALL_PARTNER_STATUSES,
  doesPartnerTransitionRequireReason,
  getAdminPartnerApprovalReadiness,
  validateAdminPartnerTransition,
} from '@/lib/partnerVerification';
import { toPartnerProfileDTO } from '@/lib/dto';
import { notificationService } from '@/services/NotificationService';
import { PartnerVerificationStatus } from '@/types/traveller';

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

    const body = await req.json().catch(() => null);
    const partnerId = body?.partnerId;
    const rawStatus = body?.status === 'PENDING' ? 'PENDING_VERIFICATION' : body?.status;
    const nextStatus = rawStatus as PartnerVerificationStatus;
    const effectiveReason = String(body?.reason ?? body?.rejectionReason ?? body?.note ?? '')
      .trim()
      .slice(0, 800);
    const expectedReviewVersion =
      typeof body?.expectedReviewVersion === 'number' ? body.expectedReviewVersion : undefined;

    if (!partnerId || !ALL_PARTNER_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ error: 'Valid partnerId and status required' }, { status: 400 });
    }

    await connectDB();

    const [profile, locality, user]: [any, any, any] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId }).lean(),
      PartnerLocalityModel.findOne({ partnerId }).lean(),
      UserModel.findById(partnerId).select('status roles').lean(),
    ]);

    if (!profile) {
      return NextResponse.json(
        { error: 'Delivery partner application profile not found' },
        { status: 404 }
      );
    }

    const previousStatus = profile.verificationStatus;
    const transCheck = validateAdminPartnerTransition(previousStatus, nextStatus);
    if (!transCheck.valid) {
      return NextResponse.json({ error: transCheck.error }, { status: 400 });
    }

    if (doesPartnerTransitionRequireReason(previousStatus, nextStatus) && !effectiveReason) {
      return NextResponse.json(
        {
          error: `A recorded reason is mandatory when setting partner status to ${nextStatus} or restoring a suspended partner.`,
        },
        { status: 400 }
      );
    }

    // Strict approval readiness check: ALL manual Stage B checks + locality + consent required before VERIFIED
    if (nextStatus === 'VERIFIED') {
      if (!user || user.status === 'SUSPENDED') {
        return NextResponse.json(
          { error: 'Cannot approve delivery partner while user account is suspended.' },
          { status: 400 }
        );
      }
      const readiness = getAdminPartnerApprovalReadiness(profile, locality);
      if (!readiness.ready) {
        return NextResponse.json(
          {
            error: `Cannot approve partner until all mandatory manual verification checks complete: ${readiness.missingChecks.join(
              '; '
            )}`,
            missingChecks: readiness.missingChecks,
          },
          { status: 400 }
        );
      }
    }

    const filter: any = { partnerId, verificationStatus: previousStatus };
    if (expectedReviewVersion !== undefined) {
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

    const updatedProfile = await PartnerProfileModel.findOneAndUpdate(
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
    ).lean();

    if (!updatedProfile) {
      return NextResponse.json(
        {
          error:
            'Optimistic concurrency conflict: Another administrator modified this partner application. Refresh and try again.',
        },
        { status: 409 }
      );
    }

    // Keep KYCVerification synchronized cleanly without treating mock records as verified
    await KYCVerificationModel.findOneAndUpdate(
      { partnerId },
      {
        $set: {
          status: nextStatus,
          reviewedBy: session.email,
          ...(nextStatus === 'VERIFIED'
            ? { verifiedAt: now, rejectionReason: null, providerName: 'ManualPilotReview' }
            : {}),
          ...(nextStatus === 'REJECTED' || nextStatus === 'SUSPENDED'
            ? { rejectionReason: effectiveReason }
            : {}),
        },
      },
      { upsert: true }
    );

    // On partner suspension: revoke operational pools & flag active orders/route pools for controlled admin return/reassignment
    let flaggedActiveOrders = 0;
    let flaggedActivePools = 0;
    if (nextStatus === 'SUSPENDED') {
      const [orderFlagRes, poolFlagRes] = await Promise.all([
        OrderModel.updateMany(
          { travellerId: partnerId, orderStatus: { $in: ACTIVE_ORDER_STATUSES } },
          {
            $set: {
              requiresAdminResolution: true,
              suspensionFlagReason: `Delivery partner suspended: ${effectiveReason}`,
            },
          }
        ),
        RoutePoolModel.updateMany(
          { travellerId: partnerId, status: { $in: ['OPEN', 'ACCEPTED', 'IN_PROGRESS'] } },
          {
            $set: {
              requiresAdminResolution: true,
              suspensionFlagReason: `Delivery partner suspended: ${effectiveReason}`,
            },
          }
        ),
        PartnerLiveLocationModel.updateOne(
          { partnerId },
          { $set: { isSharingActive: false, shopIds: [] } }
        ),
      ]);
      flaggedActiveOrders = orderFlagRes.modifiedCount || 0;
      flaggedActivePools = poolFlagRes.modifiedCount || 0;
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: `PARTNER_VERIFICATION_${nextStatus}`,
      targetType: 'TRAVELLER',
      targetId: partnerId,
      previousStatus,
      newStatus: nextStatus,
      reason: effectiveReason || `Updated to ${nextStatus}`,
      changedFields: ['verificationStatus'],
      ipAddress: getClientIp(req),
      details: {
        flaggedActiveOrders,
        flaggedActivePools,
      },
    });

    const msgMap: Record<string, string> = {
      UNDER_REVIEW: 'An administrator has started reviewing your delivery partner application.',
      ADDITIONAL_INFORMATION_REQUIRED: `More information requested before partner approval: ${effectiveReason}`,
      VERIFIED:
        previousStatus === 'SUSPENDED'
          ? `Your NammaPete delivery partner account has been reinstated (${effectiveReason}). You can resume deliveries.`
          : 'Your NammaPete delivery partner verification is approved! You can now declare trips and accept route pools.',
      REJECTED: `Your delivery partner application was declined: ${effectiveReason}`,
      SUSPENDED: `Your delivery partner privileges have been suspended: ${effectiveReason}. Historical earnings are preserved while active packages are reviewed.`,
    };

    await notificationService.notify({
      userId: partnerId,
      title: `Delivery Partner Status: ${nextStatus.replace(/_/g, ' ')}`,
      message: msgMap[nextStatus] || `Your partner application status changed to ${nextStatus}.`,
      type: 'KYC_STATUS_UPDATED',
      entityType: 'KYC',
      entityId: partnerId,
    });

    return NextResponse.json({
      success: true,
      profile: toPartnerProfileDTO(updatedProfile),
      flaggedActiveOrders,
      flaggedActivePools,
    });
  } catch (err: any) {
    console.error('Verify partner API error:', err);
    return NextResponse.json({ error: 'Failed to update partner verification' }, { status: 500 });
  }
}
