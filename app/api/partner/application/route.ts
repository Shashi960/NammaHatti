import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import {
  findDisallowedSensitivePatterns,
  findForbiddenPartnerFields,
  partnerApplicationSchema,
} from '@/schemas/index';
import {
  getPartnerApplicationChecklist,
  isMotorizedVehicleType,
} from '@/lib/partnerVerification';
import { toPartnerLocalityDTO, toPartnerProfileDTO } from '@/lib/dto';
import { kycService } from '@/services/KYCService';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const [dbUser, profile, locality]: [any, any, any] = await Promise.all([
      UserModel.findById(session.userId).select('name email phone status').lean(),
      PartnerProfileModel.findOne({ partnerId: session.userId }).lean(),
      PartnerLocalityModel.findOne({ partnerId: session.userId }).lean(),
    ]);

    const merged = profile || {
      partnerId: session.userId,
      verificationStatus: 'DRAFT',
      fullName: dbUser?.name || session.name,
      email: dbUser?.email || session.email,
      phone: dbUser?.phone || session.phone || '',
    };

    return NextResponse.json({
      success: true,
      profile: toPartnerProfileDTO(merged),
      locality: locality ? toPartnerLocalityDTO(locality) : null,
      checklist: getPartnerApplicationChecklist(merged, locality),
    });
  } catch (err: any) {
    console.error('Get partner application error:', err);
    return NextResponse.json({ error: 'Failed to load partner application' }, { status: 500 });
  }
}

/**
 * Save incomplete or editable partner application profile fields.
 * Never approves verification, never alters already-approved locality directly,
 * and strictly rejects Aadhaar, PAN, DL#, vehicle RC#, DOB, or emergency contacts.
 */
export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`partner:app:save:${session.userId}:${ip}`, 25, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many partner application updates. Please wait briefly.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    const forbidden = findForbiddenPartnerFields(rawBody as Record<string, unknown>);
    if (forbidden.length > 0) {
      return NextResponse.json(
        {
          error: `Disallowed sensitive fields rejected under pilot privacy rules (${forbidden.join(
            ', '
          )}). Do not submit Aadhaar/PAN/DL/RC numbers, dates of birth, emergency contacts, or ID document scans.`,
        },
        { status: 400 }
      );
    }

    if (Array.isArray((rawBody as any).supportingEvidenceUrls) && (rawBody as any).supportingEvidenceUrls.length > 0) {
      return NextResponse.json(
        {
          error:
            'Partner supporting evidence, document scans, and vehicle photo uploads are disabled during the pilot; only a face profile photograph is permitted.',
        },
        { status: 400 }
      );
    }

    const textToInspect = [
      rawBody.fullName,
      rawBody.residentialAddress,
      rawBody.responseNote,
      ...(Array.isArray(rawBody.preferredTravelAreas) ? rawBody.preferredTravelAreas : []),
    ];
    for (const val of textToInspect) {
      if (typeof val === 'string') {
        const match = findDisallowedSensitivePatterns(val);
        if (match) {
          return NextResponse.json(
            { error: `Rejected under pilot privacy policy: ${match}` },
            { status: 400 }
          );
        }
      }
    }

    const parsed = partnerApplicationSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid application details' },
        { status: 400 }
      );
    }

    await connectDB();
    const [dbUser, existingProfile, existingLocality]: [any, any, any] = await Promise.all([
      UserModel.findById(session.userId).select('name email phone status').lean(),
      PartnerProfileModel.findOne({ partnerId: session.userId }),
      PartnerLocalityModel.findOne({ partnerId: session.userId }).lean(),
    ]);

    if (!dbUser || dbUser.status === 'SUSPENDED') {
      return NextResponse.json({ error: 'Account unavailable' }, { status: 401 });
    }

    if (existingProfile?.verificationStatus === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'Suspended partner accounts cannot modify applications.' },
        { status: 403 }
      );
    }

    const data = parsed.data;
    const requiresLicence = isMotorizedVehicleType(data.vehicleType);

    // Strip any client attempt to spoof verification flags; preserve existing status
    const preservedStatus = existingProfile?.verificationStatus || 'DRAFT';
    const nextFields: Record<string, any> = {
      fullName: (data.fullName || dbUser.name || session.name).trim(),
      email: (data.email || dbUser.email || session.email).trim().toLowerCase(),
      phone: (data.phone || dbUser.phone || session.phone || '').trim(),
      profilePhotoUrl: data.profilePhotoUrl || existingProfile?.profilePhotoUrl || '',
      residentialAddress: data.residentialAddress || existingProfile?.residentialAddress || '',
      vehicleType: data.vehicleType,
      requiresLicence,
      hasValidDrivingLicenceDeclared: requiresLicence
        ? Boolean(data.hasValidDrivingLicenceDeclared)
        : false,
      hasVehicleEligibilityDeclared: requiresLicence
        ? Boolean(data.hasVehicleEligibilityDeclared)
        : true,
      maxPackageCapacity: data.maxPackageCapacity,
      maxWeightKg: data.maxWeightKg,
      preferredTravelAreas: Array.isArray(data.preferredTravelAreas)
        ? data.preferredTravelAreas.map((s) => s.trim()).filter(Boolean)
        : [],
      supportingEvidenceUrls: [],
      age18PlusDeclared: Boolean(data.age18PlusDeclared),
    };

    // If an approved partner edits vehicle type to motorized, clear prior vehicle checks so manual check re-applies cleanly
    if (
      existingProfile?.verificationStatus === 'VERIFIED' &&
      existingProfile.vehicleType !== data.vehicleType &&
      requiresLicence
    ) {
      nextFields.drivingLicenceChecked = false;
      nextFields.vehicleDocsChecked = false;
    }

    let savedProfile;
    if (!existingProfile) {
      savedProfile = await PartnerProfileModel.create({
        partnerId: session.userId,
        verificationStatus: 'DRAFT',
        ...nextFields,
        reviewVersion: 0,
        submissionAttempts: 0,
        verificationHistory: [
          {
            status: 'DRAFT',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: 'TRAVELLER',
            reason: 'Partner application draft saved',
            createdAt: new Date(),
          },
        ],
      });
    } else {
      savedProfile = await PartnerProfileModel.findOneAndUpdate(
        { partnerId: session.userId },
        {
          $set: {
            ...nextFields,
            verificationStatus: preservedStatus,
          },
        },
        { returnDocument: 'after' }
      );
    }

    // Handle optional locality inside save cleanly: NEVER directly overwrite an ADMIN_APPROVED locality
    if (data.locality) {
      await kycService.requestLocalityChange({
        partnerId: session.userId,
        localityName: data.locality.localityName,
        city: data.locality.city,
        district: data.locality.district,
        state: data.locality.state,
        postalCode: data.locality.postalCode,
        latitude: data.locality.latitude,
        longitude: data.locality.longitude,
        radiusKm: data.locality.radiusKm,
        reason: data.locality.reason || 'Partner application locality selection',
      });
    }

    // Keep legacy KYC record initialized as non-verified pilot record
    const existingKyc = await KYCVerificationModel.findOne({ partnerId: session.userId }).lean();
    if (!existingKyc) {
      await KYCVerificationModel.create({
        partnerId: session.userId,
        status: preservedStatus === 'DRAFT' ? 'PENDING_VERIFICATION' : preservedStatus,
        providerName: 'ManualPilotReview',
        providerReferenceId: `PILOT-APP-${Date.now()}`,
        documentType: 'MANUAL_IN_PERSON_OR_VIDEO',
      });
    }

    const updatedLoc: any = await PartnerLocalityModel.findOne({ partnerId: session.userId }).lean();
    return NextResponse.json({
      success: true,
      profile: toPartnerProfileDTO(savedProfile?.toObject ? savedProfile.toObject() : savedProfile),
      locality: updatedLoc
        ? toPartnerLocalityDTO(updatedLoc)
        : existingLocality
        ? toPartnerLocalityDTO(existingLocality)
        : null,
      checklist: getPartnerApplicationChecklist(savedProfile, updatedLoc || existingLocality),
    });
  } catch (err: any) {
    console.error('Save partner application error:', err);
    return NextResponse.json({ error: 'Failed to save partner application' }, { status: 500 });
  }
}
