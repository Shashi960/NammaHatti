import { PartnerVehicleType, PartnerVerificationStatus } from '@/types/traveller';

export const ALL_PARTNER_STATUSES: readonly PartnerVerificationStatus[] = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'UNDER_REVIEW',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
];

export const PARTNER_APPLICANT_SUBMITTABLE_FROM: readonly PartnerVerificationStatus[] = [
  'DRAFT',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'REJECTED',
];

export const ADMIN_ALLOWED_PARTNER_TRANSITIONS: Record<
  PartnerVerificationStatus,
  readonly PartnerVerificationStatus[]
> = {
  DRAFT: ['UNDER_REVIEW', 'REJECTED'],
  PENDING_VERIFICATION: [
    'UNDER_REVIEW',
    'ADDITIONAL_INFORMATION_REQUIRED',
    'VERIFIED',
    'REJECTED',
    'SUSPENDED',
  ],
  UNDER_REVIEW: ['ADDITIONAL_INFORMATION_REQUIRED', 'VERIFIED', 'REJECTED', 'SUSPENDED'],
  ADDITIONAL_INFORMATION_REQUIRED: ['UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'SUSPENDED'],
  VERIFIED: ['SUSPENDED'],
  REJECTED: ['UNDER_REVIEW', 'PENDING_VERIFICATION', 'VERIFIED'],
  SUSPENDED: ['VERIFIED'],
};

export const MOTORIZED_VEHICLES: readonly PartnerVehicleType[] = [
  'TWO_WHEELER',
  'THREE_WHEELER',
  'FOUR_WHEELER',
];

export function isMotorizedVehicleType(vehicleType?: string): boolean {
  return MOTORIZED_VEHICLES.includes(vehicleType as PartnerVehicleType);
}

/**
 * Normalizes legacy Partner status ('PENDING' -> 'PENDING_VERIFICATION') cleanly.
 */
export function normalizePartnerStatus(status?: string): PartnerVerificationStatus {
  if (!status || status === 'PENDING') return 'PENDING_VERIFICATION';
  if (ALL_PARTNER_STATUSES.includes(status as PartnerVerificationStatus)) {
    return status as PartnerVerificationStatus;
  }
  return 'PENDING_VERIFICATION';
}

export function validateAdminPartnerTransition(
  currentStatus: string,
  nextStatus: PartnerVerificationStatus
): { valid: boolean; error?: string } {
  const normalizedCurrent = normalizePartnerStatus(currentStatus);
  const allowed = ADMIN_ALLOWED_PARTNER_TRANSITIONS[normalizedCurrent];
  if (!allowed || !allowed.includes(nextStatus)) {
    return {
      valid: false,
      error: `Invalid delivery partner status transition from ${normalizedCurrent} to ${nextStatus}`,
    };
  }
  return { valid: true };
}

export function doesPartnerTransitionRequireReason(
  currentStatus: string,
  nextStatus: PartnerVerificationStatus
): boolean {
  if (
    nextStatus === 'REJECTED' ||
    nextStatus === 'SUSPENDED' ||
    nextStatus === 'ADDITIONAL_INFORMATION_REQUIRED'
  ) {
    return true;
  }
  if (normalizePartnerStatus(currentStatus) === 'SUSPENDED' && nextStatus === 'VERIFIED') {
    return true;
  }
  return false;
}

export interface PartnerChecklistItem {
  key: string;
  label: string;
  complete: boolean;
}

export function getPartnerApplicationChecklist(
  profile: {
    fullName?: string;
    phone?: string;
    email?: string;
    profilePhotoUrl?: string;
    residentialAddress?: string;
    vehicleType?: string;
    hasValidDrivingLicenceDeclared?: boolean;
    hasVehicleEligibilityDeclared?: boolean;
    maxPackageCapacity?: number;
    maxWeightKg?: number;
    preferredTravelAreas?: string[];
    age18PlusDeclared?: boolean;
  } | null,
  locality: {
    localityName?: string;
    city?: string;
    centroid?: { latitude?: number; longitude?: number };
    radiusKm?: number;
  } | null
): { ready: boolean; missingFields: string[]; items: PartnerChecklistItem[] } {
  const requiresLicence = isMotorizedVehicleType(profile?.vehicleType);
  const items: PartnerChecklistItem[] = [
    {
      key: 'identity_contact',
      label: 'Full Name, Mobile Number & Email',
      complete: Boolean(
        profile?.fullName?.trim() &&
          profile?.phone?.trim() &&
          profile?.phone.trim().length >= 7 &&
          profile?.email?.trim()
      ),
    },
    {
      key: 'profile_photo',
      label: 'Profile Photograph Uploaded',
      complete: Boolean(profile?.profilePhotoUrl?.trim()),
    },
    {
      key: 'residence',
      label: 'Residential Address & Locality Coordinates',
      complete: Boolean(
        profile?.residentialAddress?.trim() &&
          locality?.localityName?.trim() &&
          locality?.city?.trim() &&
          typeof locality?.centroid?.latitude === 'number' &&
          typeof locality?.centroid?.longitude === 'number' &&
          Number(locality?.radiusKm || 0) >= 1 &&
          Number(locality?.radiusKm || 0) <= 7
      ),
    },
    {
      key: 'vehicle_capacity',
      label: 'Vehicle Type, Carrying Capacity & Preferred Areas',
      complete: Boolean(
        profile?.vehicleType &&
          Number(profile?.maxPackageCapacity || 0) >= 1 &&
          Number(profile?.maxWeightKg || 0) >= 1 &&
          Array.isArray(profile?.preferredTravelAreas) &&
          profile.preferredTravelAreas.length > 0 &&
          (!requiresLicence ||
            (profile.hasValidDrivingLicenceDeclared === true &&
              profile.hasVehicleEligibilityDeclared === true))
      ),
    },
    {
      key: 'age_declaration',
      label: 'Confirmed Age 18+ Eligibility',
      complete: profile?.age18PlusDeclared === true,
    },
  ];

  const missingFields = items.filter((i) => !i.complete).map((i) => i.label);
  return { ready: missingFields.length === 0, missingFields, items };
}

export function getAdminPartnerApprovalReadiness(
  profile: {
    verificationStatus?: string;
    fullName?: string;
    phone?: string;
    email?: string;
    profilePhotoUrl?: string;
    residentialAddress?: string;
    vehicleType?: string;
    hasValidDrivingLicenceDeclared?: boolean;
    hasVehicleEligibilityDeclared?: boolean;
    age18PlusDeclared?: boolean;
    age18PlusConfirmed?: boolean;
    identityChecked?: boolean;
    identityCheckMethod?: string;
    contactVerified?: boolean;
    contactVerificationMethod?: string;
    drivingLicenceChecked?: boolean;
    vehicleDocsChecked?: boolean;
    isDevelopmentMockVerification?: boolean;
    consentAcceptedAt?: Date | string | null;
    submissionAttempts?: number;
  } | null,
  locality: {
    verificationStatus?: string;
    radiusKm?: number;
  } | null
): { ready: boolean; missingChecks: string[] } {
  const missingChecks: string[] = [];
  if (!profile) {
    return { ready: false, missingChecks: ['Partner application record missing'] };
  }

  if (profile.verificationStatus === 'DRAFT' || (profile.submissionAttempts || 0) < 1) {
    missingChecks.push('Submitted partner application required');
  }
  if (!profile.fullName?.trim() || !profile.phone?.trim() || !profile.email?.trim()) {
    missingChecks.push('Verified applicant name, phone, and email required');
  }
  if (!profile.profilePhotoUrl?.trim()) {
    missingChecks.push('Profile photograph required');
  }
  if (!profile.residentialAddress?.trim()) {
    missingChecks.push('Residential address required for admin inspection');
  }
  if (!profile.age18PlusDeclared || !profile.age18PlusConfirmed) {
    missingChecks.push('Age 18+ declaration and admin confirmation required');
  }
  if (
    !profile.identityChecked ||
    !['IN_PERSON', 'VIDEO_CHECK'].includes(String(profile.identityCheckMethod || ''))
  ) {
    missingChecks.push('Manual identity check (IN_PERSON or VIDEO_CHECK) required');
  }
  if (
    !profile.contactVerified ||
    !['PHONE_CALL', 'IN_PERSON_VISIT'].includes(String(profile.contactVerificationMethod || ''))
  ) {
    missingChecks.push('Manual contact verification (PHONE_CALL or IN_PERSON_VISIT) required');
  }
  if (!profile.consentAcceptedAt) {
    missingChecks.push('Delivery Partner Agreement consent acceptance required');
  }
  if (!locality || locality.verificationStatus !== 'ADMIN_APPROVED') {
    missingChecks.push('Admin-approved residential locality required');
  } else if (Number(locality.radiusKm || 5) > 7) {
    missingChecks.push('Residential delivery radius exceeds 7 km maximum cap');
  }

  if (isMotorizedVehicleType(profile.vehicleType)) {
    if (!profile.drivingLicenceChecked || !profile.vehicleDocsChecked) {
      missingChecks.push(
        'Manual driving licence & vehicle eligibility check required for motorized vehicle'
      );
    }
  }

  if (isMockVerificationBlockedInProduction(profile)) {
    missingChecks.push(
      'Development/mock KYC record cannot authorize production partner operations'
    );
  }

  return {
    ready: missingChecks.length === 0,
    missingChecks,
  };
}

/**
 * Blocks legacy/development MockKYC records in production unless ALLOW_MOCK_INTEGRATIONS=true.
 * Genuinely manually verified partners with ZERO KYCVerification records pass cleanly (`false`).
 */
export function isMockVerificationBlockedInProduction(
  profile: { isDevelopmentMockVerification?: boolean; identityChecked?: boolean } | null | undefined,
  legacyKyc?: { providerName?: string } | null
): boolean {
  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.ALLOW_MOCK_INTEGRATIONS === 'true'
  ) {
    return false;
  }
  if (profile?.isDevelopmentMockVerification === true) {
    return true;
  }
  if (legacyKyc?.providerName === 'MockKYCProvider' && !profile?.identityChecked) {
    return true;
  }
  return false;
}
