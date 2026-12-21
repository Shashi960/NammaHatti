import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { UserModel } from '@/models/User';
import { PartnerRiskIndicator } from '@/types/traveller';
import { isMotorizedVehicleType } from './partnerVerification';
import { haversineDistanceKm } from '@/services/MapService';

/**
 * Computes informational, non-conclusive review signals for an admin reviewing
 * a delivery partner application or locality change. Never auto-rejects applicants.
 */
export async function computePartnerRiskIndicators(
  profile: any,
  locality: any
): Promise<PartnerRiskIndicator[]> {
  if (!profile) return [];
  const signals: PartnerRiskIndicator[] = [];
  const partnerId = String(profile.partnerId || '');
  const cleanPhone = String(profile.phone || '').trim();

  if (cleanPhone.length >= 7) {
    const dupPhoneCount = await PartnerProfileModel.countDocuments({
      partnerId: { $ne: partnerId },
      phone: cleanPhone,
    });
    if (dupPhoneCount > 0) {
      signals.push({
        code: 'DUPLICATE_PHONE',
        label: 'Shared Mobile Number',
        detail: `${dupPhoneCount} other partner application(s) use the same mobile number.`,
        severity: 'REVIEW',
      });
    }
  }

  const history: any[] = Array.isArray(profile.verificationHistory)
    ? profile.verificationHistory
    : [];
  const rejectedCount = history.filter((h) => h?.status === 'REJECTED').length;
  if (rejectedCount > 0 || (profile.submissionAttempts || 0) >= 3) {
    signals.push({
      code: 'REPEATED_OR_REJECTED_APPS',
      label: 'Repeated / Prior Rejected Applications',
      detail: `Submission attempts: ${profile.submissionAttempts || 1}; prior rejections recorded: ${rejectedCount}.`,
      severity: 'REVIEW',
    });
  }

  const suspendedCount = history.filter((h) => h?.status === 'SUSPENDED').length;
  if (suspendedCount > 0) {
    signals.push({
      code: 'PRIOR_SUSPENSION',
      label: 'Prior Account Suspension',
      detail: `Partner history includes ${suspendedCount} prior suspension event(s).`,
      severity: 'REVIEW',
    });
  }

  if (
    isMotorizedVehicleType(profile.vehicleType) &&
    (!profile.hasValidDrivingLicenceDeclared || !profile.hasVehicleEligibilityDeclared)
  ) {
    signals.push({
      code: 'INCONSISTENT_VEHICLE_INFO',
      label: 'Incomplete Motorized Eligibility',
      detail: `Selected vehicle ${profile.vehicleType} without both licence and vehicle eligibility declared.`,
      severity: 'REVIEW',
    });
  } else if (
    (profile.vehicleType === 'WALKING' || profile.vehicleType === 'BICYCLE') &&
    (Number(profile.maxWeightKg || 0) > 20 || Number(profile.maxPackageCapacity || 0) > 8)
  ) {
    signals.push({
      code: 'INCONSISTENT_CAPACITY',
      label: 'High Capacity Claim for Non-Motorized Mode',
      detail: `${profile.vehicleType} declared capacity of ${profile.maxPackageCapacity} packages / ${profile.maxWeightKg} kg.`,
      severity: 'INFO',
    });
  }

  if (locality?.pendingChange?.status === 'PENDING_VERIFICATION' && locality?.centroid) {
    const jumpKm = haversineDistanceKm(
      locality.centroid.latitude,
      locality.centroid.longitude,
      locality.pendingChange.centroid?.latitude || locality.centroid.latitude,
      locality.pendingChange.centroid?.longitude || locality.centroid.longitude
    );
    const historyCount = Array.isArray(locality.history) ? locality.history.length : 0;
    if (jumpKm > 20 || historyCount >= 2) {
      signals.push({
        code: 'LOCALITY_CHANGE_REVIEW',
        label: 'Notable Locality Change Activity',
        detail: `Proposed locality shifts by ~${jumpKm.toFixed(1)} km (straight-line estimate); previous locality changes: ${historyCount}.`,
        severity: 'INFO',
      });
    }
  }

  if (profile.requiresManualLegacyReview) {
    signals.push({
      code: 'LEGACY_MOCK_MIGRATED',
      label: 'Legacy Mock Record Requires Manual Review',
      detail:
        'Migrated from a pre-Stage-B MockKYC record; manual identity, contact, age, and locality checks must be confirmed before approval.',
      severity: 'REVIEW',
    });
  }

  const applicantUser: any = partnerId
    ? await UserModel.findById(partnerId).select('createdAt').lean()
    : null;
  if (applicantUser?.createdAt && (profile.submissionAttempts || 0) >= 2) {
    const ageHours = (Date.now() - new Date(applicantUser.createdAt).getTime()) / (1000 * 60 * 60);
    if (ageHours < 24) {
      signals.push({
        code: 'UNUSUAL_RECENT_ACTIVITY',
        label: 'New Account With Rapid Resubmissions',
        detail: `Account age is ${Math.max(1, Math.round(ageHours))}h with ${profile.submissionAttempts} submissions.`,
        severity: 'INFO',
      });
    }
  }

  return signals;
}

export async function getAllPartnerLocalityMap(partnerIds: string[]): Promise<Map<string, any>> {
  const locs: any[] = partnerIds.length
    ? await PartnerLocalityModel.find({ partnerId: { $in: partnerIds } }).lean()
    : [];
  return new Map(locs.map((l) => [l.partnerId, l]));
}
