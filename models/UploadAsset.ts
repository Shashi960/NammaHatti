import mongoose, { Schema, Document } from 'mongoose';

export type UploadVisibility = 'public' | 'private';
export type UploadPurpose =
  | 'store_asset'
  | 'partner_profile'
  | 'partner_evidence'
  | 'assisted_request_ref'
  | 'assisted_request_thumb'
  | 'assisted_receipt';

export interface IUploadAsset extends Document {
  filename: string;
  ownerId: string;
  storeId?: string;
  partnerId?: string;
  purpose: UploadPurpose;
  visibility: UploadVisibility;
  storageDriver: 'local' | 's3';
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
}

const UploadAssetSchema = new Schema<IUploadAsset>(
  {
    filename: { type: String, required: true, unique: true, index: true },
    ownerId: { type: String, required: true, index: true },
    storeId: { type: String, default: '', index: true },
    partnerId: { type: String, default: '', index: true },
    purpose: {
      type: String,
      enum: [
        'store_asset',
        'partner_profile',
        'partner_evidence',
        'assisted_request_ref',
        'assisted_request_thumb',
        'assisted_receipt',
      ],
      default: 'store_asset',
    },
    visibility: { type: String, enum: ['public', 'private'], required: true, default: 'public' },
    storageDriver: { type: String, enum: ['local', 's3'], required: true, default: 'local' },
    storageKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const UploadAssetModel =
  mongoose.models.UploadAsset || mongoose.model<IUploadAsset>('UploadAsset', UploadAssetSchema);
