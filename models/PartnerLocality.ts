import mongoose, { Schema, Document } from 'mongoose';
import { LocalityCentroid, LocalityHistory, PendingLocalityChange } from '@/types/traveller';

export interface IPartnerLocality extends Document {
  partnerId: string;
  localityName: string;
  city: string;
  district?: string;
  state?: string;
  postalCode: string;
  centroid: LocalityCentroid;
  radiusKm: number;
  verifiedAt?: Date;
  verifiedBy?: string;
  verificationStatus: 'PENDING_VERIFICATION' | 'ADMIN_APPROVED' | 'REJECTED';
  reviewVersion: number;
  pendingChange?: (PendingLocalityChange & { supportingEvidenceUrls?: string[] }) | null;
  history: LocalityHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const CentroidSchema = {
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  geoJSON: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
};

const LocalityHistorySchema = new Schema(
  {
    localityName: { type: String, required: true },
    city: { type: String, required: true },
    centroid: CentroidSchema,
    radiusKm: { type: Number, required: true },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: String, required: true },
    reason: { type: String },
  },
  { _id: false }
);

const PendingLocalityChangeSchema = new Schema(
  {
    localityName: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '000000' },
    centroid: CentroidSchema,
    radiusKm: { type: Number, default: 5, min: 1, max: 7 },
    status: {
      type: String,
      enum: ['PENDING_VERIFICATION', 'REJECTED'],
      default: 'PENDING_VERIFICATION',
    },
    requestedAt: { type: Date, default: Date.now },
    reason: { type: String, default: '' },
    supportingEvidenceUrls: { type: [String], default: [] },
    rejectionReason: { type: String },
  },
  { _id: false }
);

const PartnerLocalitySchema = new Schema<IPartnerLocality>(
  {
    partnerId: { type: String, required: true, unique: true, index: true },
    localityName: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '000000' },
    centroid: CentroidSchema,
    radiusKm: { type: Number, default: 5, min: 1, max: 7 },
    verifiedAt: { type: Date, default: Date.now },
    verifiedBy: { type: String, default: 'system' },
    verificationStatus: {
      type: String,
      enum: ['PENDING_VERIFICATION', 'ADMIN_APPROVED', 'REJECTED'],
      default: 'PENDING_VERIFICATION',
      index: true,
    },
    reviewVersion: { type: Number, default: 0 },
    pendingChange: { type: PendingLocalityChangeSchema, default: null },
    history: { type: [LocalityHistorySchema], default: [] },
  },
  { timestamps: true }
);

PartnerLocalitySchema.index({ 'centroid.geoJSON': '2dsphere' });

export const PartnerLocalityModel =
  mongoose.models.PartnerLocality ||
  mongoose.model<IPartnerLocality>('PartnerLocality', PartnerLocalitySchema);
