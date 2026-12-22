import mongoose, { Schema, Document } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';

export type RecurringCommuteStatus = 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'DELETED';

export interface IRecurringCommute extends Document {
  partnerId: string;
  partnerName: string;
  title: string;
  origin: Location;
  destination: Location;
  routeGeometryPoints: Array<{ lat: number; lng: number }>;
  routeDistanceKm?: number;
  routeDurationMinutes?: number | null;
  routeIsEstimate: boolean;
  weekdays: number[]; // 0 = Sun .. 6 = Sat
  departureTime: string; // HH:MM
  estimatedArrivalTime: string; // HH:MM
  vehicleType: 'WALKING' | 'BICYCLE' | 'TWO_WHEELER' | 'FOUR_WHEELER' | 'PUBLIC_TRANSIT';
  maxPackageCapacity: number;
  maxWeightKg: number;
  maxDetourKm: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: RecurringCommuteStatus;
  autoAcceptEnabled: boolean; // Always false — partners must explicitly accept orders
  lastActivatedDate?: string;
  activatedTripsCount: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RecurringCommuteSchema = new Schema<IRecurringCommute>(
  {
    partnerId: { type: String, required: true, index: true },
    partnerName: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    origin: { type: LocationSubSchema, required: true },
    destination: { type: LocationSubSchema, required: true },
    routeGeometryPoints: {
      type: [{ lat: Number, lng: Number, _id: false }],
      default: [],
    },
    routeDistanceKm: { type: Number },
    routeDurationMinutes: { type: Number, default: null },
    routeIsEstimate: { type: Boolean, default: true },
    weekdays: { type: [Number], required: true },
    departureTime: { type: String, required: true },
    estimatedArrivalTime: { type: String, required: true },
    vehicleType: {
      type: String,
      enum: ['WALKING', 'BICYCLE', 'TWO_WHEELER', 'FOUR_WHEELER', 'PUBLIC_TRANSIT'],
      default: 'TWO_WHEELER',
    },
    maxPackageCapacity: { type: Number, required: true, min: 1, max: 25, default: 5 },
    maxWeightKg: { type: Number, required: true, min: 1, max: 100, default: 10 },
    maxDetourKm: { type: Number, required: true, min: 1, max: 20, default: 5 },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'PAUSED', 'EXPIRED', 'DELETED'],
      default: 'ACTIVE',
      index: true,
    },
    autoAcceptEnabled: { type: Boolean, default: false },
    lastActivatedDate: { type: String, default: '' },
    activatedTripsCount: { type: Number, default: 0 },
    notes: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true }
);

RecurringCommuteSchema.index({ partnerId: 1, status: 1, createdAt: -1 });
RecurringCommuteSchema.index({ 'origin.geoJSON': '2dsphere' });
RecurringCommuteSchema.index({ 'destination.geoJSON': '2dsphere' });

export const RecurringCommuteModel =
  mongoose.models.RecurringCommute ||
  mongoose.model<IRecurringCommute>('RecurringCommute', RecurringCommuteSchema);
