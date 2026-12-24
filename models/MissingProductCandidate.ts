import mongoose, { Schema, Model } from 'mongoose';

export type MissingCandidateStatus =
  | 'PENDING_REVIEW'
  | 'LINKED_TO_MASTER'
  | 'PROMOTED_TO_MASTER'
  | 'MERGED'
  | 'REJECTED';

export interface IMissingProductCandidate {
  candidateId: string;
  normalizedKey: string;
  proposedNameEn: string;
  proposedNameKn: string;
  categoryId: string;
  subcategory: string;
  brand: string;
  unit: string;
  attributes: Record<string, unknown>;
  referenceImageUrls: string[];
  publicImageReuseAuthorized: boolean;
  sourceRequestIds: string[];
  serviceLocalities: string[];
  demandCount: number;
  firstRequestedAt: Date;
  lastRequestedAt: Date;
  reviewStatus: MissingCandidateStatus;
  linkedMasterProductId: string;
  mergedIntoCandidateId: string;
  reviewedByAdminId?: string;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const MissingProductCandidateSchema = new Schema<IMissingProductCandidate>(
  {
    candidateId: { type: String, required: true, unique: true, index: true },
    normalizedKey: { type: String, required: true, unique: true, index: true },
    proposedNameEn: { type: String, required: true, trim: true, maxlength: 160 },
    proposedNameKn: { type: String, default: '', trim: true, maxlength: 160 },
    categoryId: { type: String, required: true, trim: true, index: true },
    subcategory: { type: String, default: '', trim: true, maxlength: 120 },
    brand: { type: String, default: '', trim: true, maxlength: 120 },
    unit: { type: String, default: 'piece', trim: true, maxlength: 32 },
    attributes: { type: Schema.Types.Mixed, default: {} },
    referenceImageUrls: { type: [String], default: [] },
    publicImageReuseAuthorized: { type: Boolean, default: false },
    sourceRequestIds: { type: [String], default: [] },
    serviceLocalities: { type: [String], default: [] },
    demandCount: { type: Number, default: 1, min: 1, index: true },
    firstRequestedAt: { type: Date, default: () => new Date() },
    lastRequestedAt: { type: Date, default: () => new Date() },
    reviewStatus: {
      type: String,
      enum: ['PENDING_REVIEW', 'LINKED_TO_MASTER', 'PROMOTED_TO_MASTER', 'MERGED', 'REJECTED'],
      default: 'PENDING_REVIEW',
      index: true,
    },
    linkedMasterProductId: { type: String, default: '' },
    mergedIntoCandidateId: { type: String, default: '' },
    reviewedByAdminId: { type: String },
    reviewNote: { type: String, default: '' },
  },
  { timestamps: true }
);

export const MissingProductCandidateModel: Model<IMissingProductCandidate> =
  mongoose.models.MissingProductCandidate ||
  mongoose.model<IMissingProductCandidate>(
    'MissingProductCandidate',
    MissingProductCandidateSchema
  );
