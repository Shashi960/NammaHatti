import mongoose, { Schema, Document } from 'mongoose';

export type UploadVisibility = 'public' | 'private';

export interface IUploadAsset extends Document {
  filename: string;
  ownerId: string;
  storeId: string;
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
    storeId: { type: String, required: true, index: true },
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
