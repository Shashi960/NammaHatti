import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { AdminActionModel } from '@/models/AdminAction';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { getClientIp } from '@/lib/security';
import { kycService } from '@/services/KYCService';
import { toPartnerLocalityDTO } from '@/lib/dto';
import { notificationService } from '@/services/NotificationService';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    const {
      partnerId,
      decision,
      localityName,
      city,
      district,
      state,
      postalCode,
      latitude,
      longitude,
      radiusKm,
      reason,
      expectedReviewVersion,
    } = body;

    if (!partnerId) {
      return NextResponse.json({ error: 'partnerId is required' }, { status: 400 });
    }

    await connectDB();

    const existing = await PartnerLocalityModel.findOne({ partnerId });
    if (
      typeof expectedReviewVersion === 'number' &&
      existing &&
      (existing.reviewVersion ?? 0) !== expectedReviewVersion
    ) {
      return NextResponse.json(
        {
          error:
            'Optimistic concurrency conflict: Partner locality was modified by another administrator.',
        },
        { status: 409 }
      );
    }

    if (decision === 'REJECT') {
      if (!existing) {
        return NextResponse.json({ error: 'Partner locality record not found' }, { status: 404 });
      }
      const cleanReason = String(reason || '').trim().slice(0, 500);
      if (!cleanReason) {
        return NextResponse.json(
          { error: 'A written reason is required to reject a residential locality change.' },
          { status: 400 }
        );
      }

      const prevStatus = existing.pendingChange?.status || existing.verificationStatus;
      if (existing.pendingChange) {
        existing.pendingChange.status = 'REJECTED';
        existing.pendingChange.rejectionReason = cleanReason;
      } else {
        existing.verificationStatus = 'REJECTED';
      }
      existing.reviewVersion = (existing.reviewVersion ?? 0) + 1;
      await existing.save();

      await AdminActionModel.create({
        adminId: session.userId,
        adminEmail: session.email,
        actorRole: 'ADMIN',
        action: 'ADMIN_REJECT_PARTNER_LOCALITY',
        targetType: 'TRAVELLER',
        targetId: partnerId,
        previousStatus: prevStatus,
        newStatus: 'REJECTED',
        reason: cleanReason,
        changedFields: ['pendingChange'],
        ipAddress: getClientIp(req),
        details: { reason: cleanReason },
      });

      await notificationService.notify({
        userId: partnerId,
        title: 'Locality Change Request Declined',
        message: `Your locality update was declined (${cleanReason}). Your previously approved residential locality remains active.`,
        type: 'LOCALITY_REJECTED',
        entityType: 'KYC',
        entityId: partnerId,
      });

      return NextResponse.json({
        success: true,
        locality: toPartnerLocalityDTO(existing.toObject()),
      });
    }

    // Approve pending change OR directly set admin-approved locality
    let targetData = {
      localityName,
      city,
      district,
      state,
      postalCode,
      latitude,
      longitude,
      radiusKm,
    };

    if (decision === 'APPROVE_PENDING') {
      if (!existing?.pendingChange || existing.pendingChange.status !== 'PENDING_VERIFICATION') {
        return NextResponse.json(
          { error: 'No pending locality change request found' },
          { status: 404 }
        );
      }
      const p = existing.pendingChange;
      targetData = {
        localityName: p.localityName,
        city: p.city,
        district: p.district,
        state: p.state,
        postalCode: p.postalCode,
        latitude: p.centroid.latitude,
        longitude: p.centroid.longitude,
        radiusKm: p.radiusKm,
      };
    }

    if (
      !targetData.localityName ||
      typeof targetData.latitude !== 'number' ||
      typeof targetData.longitude !== 'number'
    ) {
      return NextResponse.json(
        { error: 'partnerId, localityName and valid coordinates are required' },
        { status: 400 }
      );
    }

    const locality = await kycService.setPartnerLocality({
      partnerId,
      localityName: targetData.localityName,
      city: targetData.city || 'Local Area',
      district: targetData.district || '',
      state: targetData.state || '',
      postalCode: targetData.postalCode || '000000',
      latitude: targetData.latitude,
      longitude: targetData.longitude,
      radiusKm: targetData.radiusKm || 5,
      verifiedBy: session.email,
      reason: String(reason || 'Admin approved residential locality change').trim(),
    });

    await PartnerLocalityModel.updateOne(
      { partnerId },
      { $inc: { reviewVersion: 1 } }
    );
    const updatedLoc: any = await PartnerLocalityModel.findOne({ partnerId }).lean();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'ADMIN_APPROVE_PARTNER_LOCALITY',
      targetType: 'TRAVELLER',
      targetId: partnerId,
      previousStatus: existing?.verificationStatus || 'PENDING_VERIFICATION',
      newStatus: 'ADMIN_APPROVED',
      reason: String(reason || 'Locality verified and approved').trim(),
      changedFields: ['localityName', 'city', 'centroid', 'radiusKm'],
      ipAddress: getClientIp(req),
      details: {
        localityName: locality.localityName,
        city: locality.city,
        radiusKm: locality.radiusKm,
      },
    });

    await notificationService.notify({
      userId: partnerId,
      title: 'Locality Approved ✓',
      message: `Your residential locality is now approved as "${locality.localityName}" (${locality.radiusKm} km radius).`,
      type: 'LOCALITY_APPROVED',
      entityType: 'KYC',
      entityId: partnerId,
    });

    return NextResponse.json({
      success: true,
      locality: toPartnerLocalityDTO(updatedLoc || locality),
    });
  } catch (err: any) {
    console.error('Admin update locality error:', err);
    return NextResponse.json({ error: 'Failed to update partner locality' }, { status: 500 });
  }
}
