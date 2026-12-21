import { Location } from './location';

export type ShopVerificationStatus =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export interface ShopPendingChanges {
  status: 'PENDING_REVIEW' | 'REJECTED';
  proposedFields: {
    businessName?: string;
    contactName?: string;
    category?: string;
    address?: string;
    phone?: string;
    email?: string;
    businessRegistrationNumber?: string;
    location?: Location;
  };
  supportingEvidence?: string[];
  submissionNote?: string;
  submittedAt: Date | string;
  submittedBy: string;
  reviewNote?: string;
  reviewedAt?: Date | string;
  reviewedBy?: string;
}

export interface ShopVerificationHistoryEntry {
  status: ShopVerificationStatus | 'PENDING_CHANGES_APPROVED' | 'PENDING_CHANGES_REJECTED' | 'CONTACT_VERIFIED' | 'OWNERSHIP_TRANSFERRED';
  actorId: string;
  actorEmail?: string;
  actorRole: string;
  reason?: string;
  createdAt: Date | string;
}

export interface Shop {
  _id: string;
  ownerId: string;
  businessName: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  description: string;
  address: string;
  landmark?: string;
  openingTime: string; // e.g. "08:00"
  closingTime: string; // e.g. "21:00"
  images: string[];
  verificationEvidenceImages?: string[];
  verificationStatus: ShopVerificationStatus;
  reviewVersion?: number;
  submissionAttempts?: number;
  submittedAt?: Date | string | null;
  lastReviewedBy?: string;
  lastReviewedAt?: Date | string | null;
  decisionReason?: string;
  additionalInfoRequest?: string;
  contactVerified?: boolean;
  contactVerifiedBy?: string;
  contactVerifiedAt?: Date | string | null;
  contactVerificationMethod?: 'PHONE_CALL' | 'IN_PERSON_VISIT' | '';
  contactVerificationNote?: string;
  pendingChanges?: ShopPendingChanges | null;
  verificationHistory?: ShopVerificationHistoryEntry[];
  consentVersion?: string;
  consentAcceptedAt?: Date | string | null;
  businessRegistrationNumber?: string;
  minOrderAmount: number; // 0 if no minimum
  location: Location;
  rating: number | null;
  reviewCount: number;
  distanceKm?: number;
  productCount?: number;
  createdAt: Date;
  updatedAt: Date;
}
