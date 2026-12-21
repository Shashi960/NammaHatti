import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { AdminActionModel } from '@/models/AdminAction';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { kycService } from '@/services/KYCService';
import { notificationService } from '@/services/NotificationService';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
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
    } = body;

    if (!partnerId) {
      return NextResponse.json({ error: 'partnerId is required' }, { status: 400 });
    }

    await connectDB();

    if (decision === 'REJECT') {
      const existing = await PartnerLocalityModel.findOne({ partnerId });
      if (!existing) {
        return NextResponse.json({ error: 'Partner locality record not found' }, { status: 404 });
      }
      if (existing.pendingChange) {
        existing.pendingChange.status = 'REJECTED';
        existing.pendingChange.rejectionReason = reason || 'Rejected by administration';
      } else {
        existing.verificationStatus = 'REJECTED';
      }
      await existing.save();

      await AdminActionModel.create({
        adminId: session.userId,
        adminEmail: session.email,
        action: 'ADMIN_REJECT_PARTNER_LOCALITY',
        targetType: 'TRAVELLER',
        targetId: partnerId,
        details: { reason },
      });

      return NextResponse.json({ success: true, locality: existing.toObject() });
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
      const existing: any = await PartnerLocalityModel.findOne({ partnerId }).lean();
      if (!existing?.pendingChange) {
        return NextResponse.json({ error: 'No pending locality change found' }, { status: 404 });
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
      reason: reason || 'Admin verified and updated residential locality',
    });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: 'ADMIN_UPDATE_PARTNER_LOCALITY',
      targetType: 'TRAVELLER',
      targetId: partnerId,
      details: {
        localityName: locality.localityName,
        city: locality.city,
        latitude: locality.centroid.latitude,
        longitude: locality.centroid.longitude,
        radiusKm: locality.radiusKm,
        reason,
      },
    });

    await notificationService.notify({
      userId: partnerId,
      title: 'Locality Updated and Approved ✓',
      message: `Your residential locality has been updated to "${locality.localityName}" (${locality.radiusKm} km radius) by administration.`,
      type: 'KYC_STATUS_UPDATED',
      entityType: 'KYC',
      entityId: partnerId,
    });

    return NextResponse.json({ success: true, locality });
  } catch (err: any) {
    console.error('Admin update locality error:', err);
    return NextResponse.json({ error: 'Failed to update partner locality' }, { status: 500 });
  }
}
