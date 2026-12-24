import mongoose, { Schema, Document } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import {
  ShopVerificationStatus,
  ShopPendingChanges,
  ShopVerificationHistoryEntry,
} from '@/types/shop';
import { Location } from '@/types/location';

export interface IShop extends Document {
  ownerId: string;
  businessName: string;
  businessNameKn?: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  description: string;
  address: string;
  landmark?: string;
  openingTime: string;
  closingTime: string;
  weeklyDaysOpen?: string[];
  isTemporarilyClosed?: boolean;
  closureReason?: string;
  acceptingOrders?: boolean;
  locationAccuracyMeters?: number;
  locationConfirmedAt?: Date;
  locationSelectionMethod?: 'GPS' | 'MAP_PIN' | 'MANUAL';
  images: string[];
  verificationEvidenceImages: string[];
  verificationStatus: ShopVerificationStatus;
  reviewVersion: number;
  submissionAttempts: number;
  submittedAt?: Date;
  lastReviewedBy?: string;
  lastReviewedAt?: Date;
  decisionReason?: string;
  additionalInfoRequest?: string;
  contactVerified: boolean;
  contactVerifiedBy?: string;
  contactVerifiedAt?: Date;
  contactVerificationMethod?: 'PHONE_CALL' | 'IN_PERSON_VISIT' | '';
  contactVerificationNote?: string;
  pendingChanges?: ShopPendingChanges | null;
  verificationHistory: ShopVerificationHistoryEntry[];
  consentVersion?: string;
  consentAcceptedAt?: Date;
  businessRegistrationNumber?: string;
  minOrderAmount: number;
  location: Location;
  rating: number | null;
  reviewCount: number;
  managementMode: 'SELF_MANAGED' | 'ASSISTED';
  assistedAuthorization?: {
    authorizedByOwner: boolean;
    authorizedAt?: Date;
    adminUserId?: string;
    allowedActions: string[];
    expiresAt?: Date | null;
    revokedAt?: Date | null;
    revocationReason?: string;
    history?: Array<Record<string, unknown>>;
  };
  createdAt: Date;
  updatedAt: Date;
}

const ShopSchema = new Schema<IShop>(
  {
    ownerId: { type: String, required: true, index: true },
    businessName: { type: String, required: true, index: 'text' },
    businessNameKn: { type: String, default: '', trim: true },
    contactName: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    category: { type: String, required: true, index: true },
    description: { type: String, default: '' },
    address: { type: String, required: true },
    landmark: { type: String, default: '' },
    openingTime: { type: String, default: '08:00' },
    closingTime: { type: String, default: '21:00' },
    weeklyDaysOpen: {
      type: [String],
      default: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    },
    isTemporarilyClosed: { type: Boolean, default: false },
    closureReason: { type: String, default: '', maxlength: 200 },
    acceptingOrders: { type: Boolean, default: true },
    locationAccuracyMeters: { type: Number },
    locationConfirmedAt: { type: Date },
    locationSelectionMethod: {
      type: String,
      enum: ['GPS', 'MAP_PIN', 'MANUAL'],
      default: 'MAP_PIN',
    },
    images: { type: [String], default: [] },
    verificationEvidenceImages: { type: [String], default: [] },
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
    reviewVersion: { type: Number, default: 0 },
    submissionAttempts: { type: Number, default: 0 },
    submittedAt: { type: Date },
    lastReviewedBy: { type: String },
    lastReviewedAt: { type: Date },
    decisionReason: { type: String, default: '' },
    additionalInfoRequest: { type: String, default: '' },
    contactVerified: { type: Boolean, default: false },
    contactVerifiedBy: { type: String },
    contactVerifiedAt: { type: Date },
    contactVerificationMethod: {
      type: String,
      enum: ['', 'PHONE_CALL', 'IN_PERSON_VISIT'],
      default: '',
    },
    contactVerificationNote: { type: String, default: '' },
    pendingChanges: { type: Schema.Types.Mixed, default: null },
    verificationHistory: { type: Schema.Types.Mixed, default: [] },
    consentVersion: { type: String, default: '' },
    consentAcceptedAt: { type: Date },
    businessRegistrationNumber: { type: String, default: '', trim: true, maxlength: 64 },
    minOrderAmount: { type: Number, default: 0 },
    location: { type: LocationSubSchema, required: true },
    rating: { type: Number, default: null },
    reviewCount: { type: Number, default: 0 },
    managementMode: {
      type: String,
      enum: ['SELF_MANAGED', 'ASSISTED'],
      default: 'SELF_MANAGED',
      index: true,
    },
    assistedAuthorization: {
      type: Schema.Types.Mixed,
      default: null,
    },
  },
  { timestamps: true }
);

ShopSchema.index({ ownerId: 1, createdAt: -1 });
ShopSchema.index({ ownerId: 1, verificationStatus: 1 });
ShopSchema.index({ verificationStatus: 1, category: 1 });
ShopSchema.index({ 'location.geoJSON': '2dsphere' });
ShopSchema.index({ businessName: 'text', description: 'text' });

export const ShopModel = mongoose.models.Shop || mongoose.model<IShop>('Shop', ShopSchema);
