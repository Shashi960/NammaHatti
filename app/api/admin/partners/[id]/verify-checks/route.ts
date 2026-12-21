import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { getClientIp } from '@/lib/security';
import { isMotorizedVehicleType } from '@/lib/partnerVerification';
import { findDisallowedSensitivePatterns } from '@/schemas/index';
import { toPartnerLocalityDTO, toPartnerProfileDTO } from '@/lib/dto';
import { notificationService } from '@/services/NotificationService';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id: partnerId } = await context.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    await connectDB();
    const existing: any = await PartnerProfileModel.findOne({ partnerId }).lean();
    if (!existing) {
      return NextResponse.json({ error: 'Partner application not found' }, { status: 404 });
    }

    const expectedReviewVersion =
      typeof body.expectedReviewVersion === 'number' ? body.expectedReviewVersion : undefined;

    for (const noteField of [body.identityCheckNote, body.contactVerificationNote, body.vehicleCheckNote]) {
      if (typeof noteField === 'string') {
        const sensitiveErr = findDisallowedSensitivePatterns(noteField);
        if (sensitiveErr) {
          return NextResponse.json(
            { error: `Admin note rejected under privacy rules: ${sensitiveErr}` },
            { status: 400 }
          );
        }
      }
    }

    const now = new Date();
    const setFields: Record<string, any> = {};
    const changedFields: string[] = [];

    // NOTE: VIDEO_CHECK is strictly a live call only — nothing is recorded or stored, and no ID screenshots may be saved.
    if (body.identityChecked === true) {
      const method = body.identityCheckMethod;
      if (method !== 'IN_PERSON' && method !== 'VIDEO_CHECK') {
        return NextResponse.json(
          { error: 'Manual identity check requires method IN_PERSON or VIDEO_CHECK' },
          { status: 400 }
        );
      }
      setFields.identityChecked = true;
      setFields.identityCheckMethod = method;
      setFields.identityCheckedBy = session.userId;
      setFields.identityCheckedAt = now;
      setFields.identityCheckNote = String(body.identityCheckNote || '').trim().slice(0, 500);
      setFields.isDevelopmentMockVerification = false;
      setFields.requiresManualLegacyReview = false;
      changedFields.push(`identityChecked(${method})`);
    } else if (body.identityChecked === false) {
      setFields.identityChecked = false;
      setFields.identityCheckMethod = '';
      changedFields.push('identityChecked(false)');
    }

    if (body.contactVerified === true) {
      const cMethod = body.contactVerificationMethod;
      if (cMethod !== 'PHONE_CALL' && cMethod !== 'IN_PERSON_VISIT') {
        return NextResponse.json(
          { error: 'Manual contact verification requires method PHONE_CALL or IN_PERSON_VISIT' },
          { status: 400 }
        );
      }
      setFields.contactVerified = true;
      setFields.contactVerificationMethod = cMethod;
      setFields.contactVerifiedBy = session.userId;
      setFields.contactVerifiedAt = now;
      setFields.contactVerificationNote = String(body.contactVerificationNote || '').trim().slice(0, 500);
      changedFields.push(`contactVerified(${cMethod})`);
    } else if (body.contactVerified === false) {
      setFields.contactVerified = false;
      setFields.contactVerificationMethod = '';
      changedFields.push('contactVerified(false)');
    }

    if (typeof body.age18PlusConfirmed === 'boolean') {
      if (body.age18PlusConfirmed && !existing.age18PlusDeclared) {
        return NextResponse.json(
          { error: 'Applicant must declare age 18+ eligibility before admin confirmation' },
          { status: 400 }
        );
      }
      setFields.age18PlusConfirmed = body.age18PlusConfirmed;
      setFields.ageConfirmedBy = body.age18PlusConfirmed ? session.userId : '';
      setFields.ageConfirmedAt = body.age18PlusConfirmed ? now : null;
      changedFields.push(`age18PlusConfirmed(${body.age18PlusConfirmed})`);
    }

    if (typeof body.drivingLicenceChecked === 'boolean') {
      setFields.drivingLicenceChecked = body.drivingLicenceChecked;
      changedFields.push(`drivingLicenceChecked(${body.drivingLicenceChecked})`);
    }
    if (typeof body.vehicleDocsChecked === 'boolean') {
      setFields.vehicleDocsChecked = body.vehicleDocsChecked;
      changedFields.push(`vehicleDocsChecked(${body.vehicleDocsChecked})`);
    } else if (
      !isMotorizedVehicleType(existing.vehicleType) &&
      (body.identityChecked || body.contactVerified)
    ) {
      setFields.vehicleDocsChecked = true;
    }
    if (typeof body.vehicleCheckNote === 'string') {
      setFields.vehicleCheckNote = body.vehicleCheckNote.trim().slice(0, 500);
    }

    if (changedFields.length === 0 && !body.approveLocality) {
      return NextResponse.json(
        { error: 'Provide at least one manual verification check or approveLocality flag' },
        { status: 400 }
      );
    }

    const filter: any = { partnerId };
    if (expectedReviewVersion !== undefined) {
      filter.reviewVersion = expectedReviewVersion;
    }

    const updatedProfile = await PartnerProfileModel.findOneAndUpdate(
      filter,
      {
        $set: setFields,
        $inc: { reviewVersion: 1 },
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

    let updatedLoc = await PartnerLocalityModel.findOne({ partnerId }).lean();
    if (body.approveLocality === true && updatedLoc) {
      updatedLoc = await PartnerLocalityModel.findOneAndUpdate(
        { partnerId },
        {
          $set: {
            verificationStatus: 'ADMIN_APPROVED',
            verifiedAt: now,
            verifiedBy: session.email,
          },
          $inc: { reviewVersion: 1 },
        },
        { returnDocument: 'after' }
      ).lean();
      changedFields.push('localityApproved');
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'PARTNER_MANUAL_VERIFICATION_CHECKS',
      targetType: 'TRAVELLER',
      targetId: partnerId,
      previousStatus: existing.verificationStatus,
      newStatus: existing.verificationStatus,
      reason:
        body.identityCheckNote ||
        body.contactVerificationNote ||
        body.vehicleCheckNote ||
        `Recorded manual checks: ${changedFields.join(', ')}`,
      changedFields,
      ipAddress: getClientIp(req),
      details: { changedFields, approveLocality: Boolean(body.approveLocality) },
    });

    if (changedFields.includes('localityApproved')) {
      await notificationService.notify({
        userId: partnerId,
        title: 'Residential Locality Approved',
        message: 'Your initial residential delivery locality has been approved by an administrator.',
        type: 'LOCALITY_APPROVED',
        entityType: 'KYC',
        entityId: partnerId,
      });
    }

    return NextResponse.json({
      success: true,
      profile: toPartnerProfileDTO(updatedProfile),
      locality: updatedLoc ? toPartnerLocalityDTO(updatedLoc) : null,
    });
  } catch (err: any) {
    console.error('Admin partner verify-checks error:', err);
    return NextResponse.json(
      { error: 'Failed to record manual verification checks' },
      { status: 500 }
    );
  }
}
