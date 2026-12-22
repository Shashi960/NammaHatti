import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { ConsentRecordModel, CURRENT_LEGAL_CONSENT_VERSION } from '@/models/ConsentRecord';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import {
  getPartnerApplicationChecklist,
  PARTNER_APPLICANT_SUBMITTABLE_FROM,
} from '@/lib/partnerVerification';
import { toPartnerProfileDTO } from '@/lib/dto';
import { notificationService } from '@/services/NotificationService';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`partner:app:submit:${session.userId}:${ip}`, 6, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many partner application submissions. Please wait before resubmitting.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    if (body?.consentAccepted !== true) {
      return NextResponse.json(
        {
          error:
            'Please read and accept the Delivery Partner Agreement (Draft) before submitting your application.',
        },
        { status: 400 }
      );
    }

    await connectDB();
    const [profile, locality]: [any, any] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId: session.userId }),
      PartnerLocalityModel.findOne({ partnerId: session.userId }).lean(),
    ]);

    if (!profile) {
      return NextResponse.json(
        { error: 'Save your delivery partner application profile before submitting.' },
        { status: 400 }
      );
    }

    if (!PARTNER_APPLICANT_SUBMITTABLE_FROM.includes(profile.verificationStatus)) {
      return NextResponse.json(
        {
          error: `Partner application in status ${profile.verificationStatus} cannot be submitted by applicant`,
        },
        { status: 400 }
      );
    }

    const checklist = getPartnerApplicationChecklist(profile, locality);
    if (!checklist.ready) {
      return NextResponse.json(
        {
          error: `Complete all mandatory application fields before submitting: ${checklist.missingFields.join(
            ', '
          )}`,
          checklist,
        },
        { status: 400 }
      );
    }

    const previousStatus = profile.verificationStatus;
    const responseNote =
      typeof body?.responseNote === 'string' && body.responseNote.trim()
        ? body.responseNote.trim().slice(0, 500)
        : previousStatus === 'ADDITIONAL_INFORMATION_REQUIRED'
        ? 'Applicant submitted requested information'
        : 'Delivery partner application submitted for manual admin review';

    const now = new Date();
    const updatedProfile = await PartnerProfileModel.findOneAndUpdate(
      { _id: profile._id, verificationStatus: previousStatus },
      {
        $set: {
          verificationStatus: 'PENDING_VERIFICATION',
          submittedAt: now,
          additionalInfoRequest: '',
          consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
          consentAcceptedAt: now,
        },
        $inc: {
          submissionAttempts: 1,
          reviewVersion: 1,
        },
        $push: {
          verificationHistory: {
            status: 'PENDING_VERIFICATION',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: 'TRAVELLER',
            reason: responseNote,
            createdAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    ).lean();

    await KYCVerificationModel.findOneAndUpdate(
      { partnerId: session.userId },
      {
        $set: {
          status: 'PENDING_VERIFICATION',
          providerName: 'ManualPilotReview',
          documentType: 'MANUAL_IN_PERSON_OR_VIDEO',
        },
      },
      { upsert: true }
    );

    await ConsentRecordModel.create({
      userId: session.userId,
      consentType: 'PARTNER_APPLICATION',
      consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
      targetId: session.userId,
      ipAddress: ip,
      acceptedAt: now,
    });

    await notificationService.notify({
      userId: session.userId,
      title: 'Delivery Partner Application Submitted',
      message:
        'Your delivery partner application is now PENDING_VERIFICATION. An administrator will review your details and conduct manual contact & identity checks.',
      type: 'KYC_STATUS_UPDATED',
      entityType: 'KYC',
      entityId: session.userId,
    });

    return NextResponse.json({
      success: true,
      profile: toPartnerProfileDTO(updatedProfile),
      checklist,
    });
  } catch (err: any) {
    console.error('Submit partner application error:', err);
    return NextResponse.json({ error: 'Failed to submit partner application' }, { status: 500 });
  }
}
