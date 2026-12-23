import mongoose, { Schema, Document } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';
import { RoutePoolStatus, PickupStop } from '@/types/routePool';

export interface IRoutePool extends Document {
  poolCode: string;
  travellerTripId?: string;
  reservationId?: string;
  pickupReservationExpiresAt?: Date;
  assignmentMode?: 'ON_DEMAND' | 'TRIP_POOLED';
  travellerId?: string;
  travellerName?: string;
  origin: Location;
  destination: Location;
  destinationLocalityKey?: string;
  destinationLabel?: string;
  orderIds: string[];
  pickupStops: PickupStop[];
  packageCount: number;
  totalWeightKg: number;
  status: RoutePoolStatus;
  estimatedExtraTimeMinutes: number;
  estimatedRouteDistanceKm?: number;
  estimatedDetourKm?: number;
  routeIsEstimate?: boolean;
  estimatedEarnings: number;
  requiresAdminResolution?: boolean;
  suspensionFlagReason?: string;
  acceptedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PickupStopSchema = new Schema(
  {
    shopId: { type: String, required: true },
    shopName: { type: String, required: true },
    shopAddress: { type: String, required: true },
    location: { type: LocationSubSchema, required: true },
    orderIds: { type: [String], required: true },
    packageCount: { type: Number, required: true },
    isPickedUp: { type: Boolean, default: false },
    pickedUpAt: { type: Date },
  },
  { _id: false }
);

const RoutePoolSchema = new Schema<IRoutePool>(
  {
    poolCode: { type: String, required: true, unique: true, index: true },
    travellerTripId: { type: String, index: true },
    reservationId: { type: String, index: true },
    pickupReservationExpiresAt: { type: Date },
    assignmentMode: { type: String, enum: ['ON_DEMAND', 'TRIP_POOLED'], default: 'ON_DEMAND' },
    travellerId: { type: String, index: true },
    travellerName: { type: String },
    origin: { type: LocationSubSchema, required: true },
    destination: { type: LocationSubSchema, required: true },
    destinationLocalityKey: { type: String, index: true },
    destinationLabel: { type: String },
    orderIds: { type: [String], default: [], index: true },
    pickupStops: { type: [PickupStopSchema], default: [] },
    packageCount: { type: Number, default: 0 },
    totalWeightKg: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['OPEN', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
      default: 'OPEN',
      index: true,
    },
    estimatedExtraTimeMinutes: { type: Number, default: 15 },
    estimatedRouteDistanceKm: { type: Number },
    estimatedDetourKm: { type: Number },
    routeIsEstimate: { type: Boolean, default: true },
    estimatedEarnings: { type: Number, default: 0 },
    requiresAdminResolution: { type: Boolean, default: false, index: true },
    suspensionFlagReason: { type: String, default: '' },
    acceptedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

RoutePoolSchema.index({ 'origin.geoJSON': '2dsphere' });
RoutePoolSchema.index({ 'destination.geoJSON': '2dsphere' });
RoutePoolSchema.index(
  { orderIds: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['ACCEPTED', 'IN_PROGRESS'] } },
    name: 'uniq_active_pool_order',
  }
);

export const RoutePoolModel =
  mongoose.models.RoutePool || mongoose.model<IRoutePool>('RoutePool', RoutePoolSchema);
