import mongoose, { Schema, Document } from 'mongoose';
import {
  PartnerVehicleType,
  PartnerVerificationHistoryEntry,
  PartnerVerificationStatus,
} from '@/types/traveller';

export interface IPartnerProfile extends Document {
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
  ageConfirmedAt?: Date;
  identityChecked: boolean;
  identityCheckedBy?: string;
  identityCheckedAt?: Date;
  identityCheckMethod: '' | 'IN_PERSON' | 'VIDEO_CHECK';
  identityCheckNote: string;
  contactVerified: boolean;
  contactVerifiedBy?: string;
  contactVerifiedAt?: Date;
  contactVerificationMethod: '' | 'PHONE_CALL' | 'IN_PERSON_VISIT';
  contactVerificationNote: string;
  drivingLicenceChecked: boolean;
  vehicleDocsChecked: boolean;
  vehicleCheckNote: string;
  isDevelopmentMockVerification: boolean;
  requiresManualLegacyReview: boolean;
  reviewVersion: number;
  submissionAttempts: number;
  submittedAt?: Date;
  lastReviewedBy?: string;
  lastReviewedAt?: Date;
  decisionReason: string;
  additionalInfoRequest: string;
  consentVersion: string;
  consentAcceptedAt?: Date;
  isAvailableOnline?: boolean;
  currentLocation?: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
    updatedAt: Date;
  };
  reservationExpiryCount?: number;
  voluntaryReleaseCount?: number;
  lastReservationExpiryAt?: Date;
  reservationCooldownUntil?: Date;
  verificationHistory: PartnerVerificationHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const PartnerProfileSchema = new Schema<IPartnerProfile>(
  {
    partnerId: { type: String, required: true, unique: true, index: true },
    verificationStatus: {
      type: String,
      enum: [
        'DRAFT',
        'PENDING_VERIFICATION',
        'UNDER_REVIEW',
        'ADDITIONAL_INFORMATION_REQUIRED',
        'VERIFIED',
        'REJECTED',
        'SUSPENDED',
      ],
      default: 'DRAFT',
      index: true,
    },
    fullName: { type: String, default: '', trim: true, maxlength: 120 },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 160 },
    phone: { type: String, default: '', trim: true, maxlength: 32 },
    profilePhotoUrl: { type: String, default: '', trim: true, maxlength: 300 },
    residentialAddress: { type: String, default: '', trim: true, maxlength: 400 },
    vehicleType: {
      type: String,
      enum: ['WALKING', 'BICYCLE', 'TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER'],
      default: 'BICYCLE',
    },
    requiresLicence: { type: Boolean, default: false },
    hasValidDrivingLicenceDeclared: { type: Boolean, default: false },
    hasVehicleEligibilityDeclared: { type: Boolean, default: false },
    maxPackageCapacity: { type: Number, default: 5, min: 1, max: 20 },
    maxWeightKg: { type: Number, default: 15, min: 1, max: 50 },
    preferredTravelAreas: { type: [String], default: [] },
    supportingEvidenceUrls: { type: [String], default: [] },
    age18PlusDeclared: { type: Boolean, default: false },
    age18PlusConfirmed: { type: Boolean, default: false },
    ageConfirmedBy: { type: String },
    ageConfirmedAt: { type: Date },
    identityChecked: { type: Boolean, default: false },
    identityCheckedBy: { type: String },
    identityCheckedAt: { type: Date },
    identityCheckMethod: {
      type: String,
      enum: ['', 'IN_PERSON', 'VIDEO_CHECK'],
      default: '',
    },
    identityCheckNote: { type: String, default: '', maxlength: 500 },
    contactVerified: { type: Boolean, default: false },
    contactVerifiedBy: { type: String },
    contactVerifiedAt: { type: Date },
    contactVerificationMethod: {
      type: String,
      enum: ['', 'PHONE_CALL', 'IN_PERSON_VISIT'],
      default: '',
    },
    contactVerificationNote: { type: String, default: '', maxlength: 500 },
    drivingLicenceChecked: { type: Boolean, default: false },
    vehicleDocsChecked: { type: Boolean, default: false },
    vehicleCheckNote: { type: String, default: '', maxlength: 500 },
    isDevelopmentMockVerification: { type: Boolean, default: false },
    requiresManualLegacyReview: { type: Boolean, default: false },
    reviewVersion: { type: Number, default: 0 },
    submissionAttempts: { type: Number, default: 0 },
    submittedAt: { type: Date },
    lastReviewedBy: { type: String },
    lastReviewedAt: { type: Date },
    decisionReason: { type: String, default: '', maxlength: 800 },
    additionalInfoRequest: { type: String, default: '', maxlength: 800 },
    consentVersion: { type: String, default: '' },
    consentAcceptedAt: { type: Date },
    isAvailableOnline: { type: Boolean, default: true },
    currentLocation: {
      latitude: { type: Number },
      longitude: { type: Number },
      accuracyMeters: { type: Number },
      updatedAt: { type: Date },
    },
    reservationExpiryCount: { type: Number, default: 0 },
    voluntaryReleaseCount: { type: Number, default: 0 },
    lastReservationExpiryAt: { type: Date },
    reservationCooldownUntil: { type: Date },
    verificationHistory: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true }
);

PartnerProfileSchema.index({ verificationStatus: 1, createdAt: -1 });
PartnerProfileSchema.index({ phone: 1 });

export const PartnerProfileModel =
  mongoose.models.PartnerProfile ||
  mongoose.model<IPartnerProfile>('PartnerProfile', PartnerProfileSchema);
