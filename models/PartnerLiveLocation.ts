import mongoose, { Schema, Document } from 'mongoose';

export interface IPartnerLiveLocation extends Document {
  partnerId: string;
  poolId: string;
  shopIds: string[];
  latitude: number;
  longitude: number;
  geoJSON: {
    type: 'Point';
    coordinates: [number, number];
  };
  accuracyMeters: number | null;
  isSharingActive: boolean;
  lastUpdatedAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Ephemeral consent-based pickup telemetry shared strictly with assigned, unpicked shops.
 * Contains zero residential addresses or off-duty history; TTL expires records automatically.
 */
const PartnerLiveLocationSchema = new Schema<IPartnerLiveLocation>(
  {
    partnerId: { type: String, required: true, unique: true, index: true },
    poolId: { type: String, required: true, index: true },
    shopIds: { type: [String], default: [], index: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    geoJSON: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    accuracyMeters: { type: Number, default: null },
    isSharingActive: { type: Boolean, default: false, index: true },
    lastUpdatedAt: { type: Date, default: Date.now, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

PartnerLiveLocationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
PartnerLiveLocationSchema.index({ geoJSON: '2dsphere' });

export const PartnerLiveLocationModel =
  mongoose.models.PartnerLiveLocation ||
  mongoose.model<IPartnerLiveLocation>('PartnerLiveLocation', PartnerLiveLocationSchema);
