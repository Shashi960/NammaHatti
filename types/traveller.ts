import { Location, GeoJSONPoint } from './location';

export type KYCStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'PENDING_VERIFICATION'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type PartnerVerificationStatus =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type PartnerVehicleType =
  | 'WALKING'
  | 'BICYCLE'
  | 'TWO_WHEELER'
  | 'THREE_WHEELER'
  | 'FOUR_WHEELER';

export type PartnerIdentityCheckMethod = 'IN_PERSON' | 'VIDEO_CHECK';
export type PartnerContactMethod = 'PHONE_CALL' | 'IN_PERSON_VISIT';

export interface PartnerVerificationHistoryEntry {
  status: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  reason?: string;
  createdAt: Date | string;
}

export interface PartnerRiskIndicator {
  code: string;
  label: string;
  detail: string;
  severity: 'INFO' | 'REVIEW';
}

export interface PartnerProfileDTO {
  _id: string;
  partnerId: string;
  verificationStatus: PartnerVerificationStatus;
  fullName: string;
  email: string;
  phone: string;
  profilePhotoUrl: string;
  residentialAddress: string;
  vehicleType: PartnerVehicleType;
  requiresLicence: boolean;
  hasValidDrivingLicenceDeclared: boolean;
  hasVehicleEligibilityDeclared: boolean;
  maxPackageCapacity: number;
  maxWeightKg: number;
  preferredTravelAreas: string[];
  supportingEvidenceUrls: string[];
  age18PlusDeclared: boolean;
  age18PlusConfirmed: boolean;
  ageConfirmedBy?: string;
  ageConfirmedAt?: Date | string | null;
  identityChecked: boolean;
  identityCheckedBy?: string;
  identityCheckedAt?: Date | string | null;
  identityCheckMethod: string;
  identityCheckNote: string;
  contactVerified: boolean;
  contactVerifiedBy?: string;
  contactVerifiedAt?: Date | string | null;
  contactVerificationMethod: string;
  contactVerificationNote: string;
  drivingLicenceChecked: boolean;
  vehicleDocsChecked: boolean;
  vehicleCheckNote: string;
  isDevelopmentMockVerification?: boolean;
  requiresManualLegacyReview?: boolean;
  reviewVersion: number;
  submissionAttempts: number;
  submittedAt?: Date | string | null;
  lastReviewedBy?: string;
  lastReviewedAt?: Date | string | null;
  decisionReason: string;
  additionalInfoRequest: string;
  consentVersion: string;
  consentAcceptedAt?: Date | string | null;
  verificationHistory: PartnerVerificationHistoryEntry[];
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface LocalityCentroid {
  latitude: number;
  longitude: number;
  geoJSON: GeoJSONPoint;
}

export interface LocalityHistory {
  localityName: string;
  city: string;
  centroid: LocalityCentroid;
  radiusKm: number;
  changedAt: Date;
  changedBy: string;
  reason?: string;
}

export interface PendingLocalityChange {
  localityName: string;
  city: string;
  district?: string;
  state?: string;
  postalCode: string;
  centroid: LocalityCentroid;
  radiusKm: number;
  status: 'PENDING_VERIFICATION' | 'REJECTED';
  requestedAt: Date;
  reason?: string;
  rejectionReason?: string;
}

export interface PartnerLocality {
  _id: string;
  partnerId: string;
  localityName: string;
  city: string;
  district?: string;
  state?: string;
  postalCode: string;
  centroid: LocalityCentroid;
  radiusKm: number; // default 5, capped at 7
  verifiedAt?: Date;
  verifiedBy?: string;
  verificationStatus?: 'PENDING_VERIFICATION' | 'ADMIN_APPROVED' | 'REJECTED';
  pendingChange?: PendingLocalityChange | null;
  history?: LocalityHistory[];
}

export interface KYCVerification {
  _id: string;
  partnerId: string;
  status: KYCStatus;
  providerName: string;
  providerReferenceId: string;
  documentType: string;
  verifiedAt?: Date;
  reviewedBy?: string;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type TripStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface TravellerTrip {
  _id: string;
  travellerId: string;
  travellerName: string;
  travellerPhone: string;
  origin: Location;
  destination: Location;
  travelDate: string; // YYYY-MM-DD
  departureTime: string; // HH:MM
  estimatedArrivalTime: string; // HH:MM
  maxPackageCapacity: number;
  currentPackageCount: number;
  maxWeightKg: number;
  currentWeightKg: number;
  vehicleType?: PartnerVehicleType | string;
  maxDetourKm?: number;
  routeDistanceKm?: number;
  routeDurationMinutes?: number;
  routeIsEstimate?: boolean;
  status: TripStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}
