import mongoose, { Schema, Document } from 'mongoose';

export type PickupReservationStatus =
  | 'ACTIVE'
  | 'PARTIALLY_PICKED_UP'
  | 'PICKED_UP'
  | 'EXPIRED'
  | 'RELEASED'
  | 'CANCELLED'
  | 'COMPLETED';

export type AssignmentMode = 'ON_DEMAND' | 'TRIP_POOLED';

export interface IPickupReservation extends Document {
  reservationId: string;
  orderIds: string[];
  packageIds: string[];
  routePoolId: string;
  travellerTripId?: string;
  assignmentMode: AssignmentMode;
  partnerId: string;
  partnerName: string;
  status: PickupReservationStatus;
  reservedAt: Date;
  expiresAt: Date;
  durationSeconds: number;
  pickupConfirmedAt?: Date;
  releasedAt?: Date;
  releaseReason?: string;
  assignmentVersion: number;
  assignmentNonce: string;
  acceptedCompensationPaise: number;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PickupReservationSchema = new Schema<IPickupReservation>(
  {
    reservationId: { type: String, required: true, unique: true, index: true },
    orderIds: { type: [String], required: true, index: true },
    packageIds: { type: [String], default: [], index: true },
    routePoolId: { type: String, required: true, index: true },
    travellerTripId: { type: String, index: true },
    assignmentMode: {
      type: String,
      enum: ['ON_DEMAND', 'TRIP_POOLED'],
      default: 'ON_DEMAND',
      index: true,
    },
    partnerId: { type: String, required: true, index: true },
    partnerName: { type: String, required: true },
    status: {
      type: String,
      enum: [
        'ACTIVE',
        'PARTIALLY_PICKED_UP',
        'PICKED_UP',
        'EXPIRED',
        'RELEASED',
        'CANCELLED',
        'COMPLETED',
      ],
      default: 'ACTIVE',
      index: true,
    },
    reservedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    durationSeconds: { type: Number, required: true, default: 1200 },
    pickupConfirmedAt: { type: Date },
    releasedAt: { type: Date },
    releaseReason: { type: String, default: '' },
    assignmentVersion: { type: Number, required: true, default: 1 },
    assignmentNonce: { type: String, required: true },
    acceptedCompensationPaise: { type: Number, required: true, default: 0 },
    idempotencyKey: { type: String },
  },
  { timestamps: true }
);

PickupReservationSchema.index({ status: 1, expiresAt: 1 });
PickupReservationSchema.index({ partnerId: 1, status: 1, reservedAt: -1 });
PickupReservationSchema.index(
  { orderIds: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['ACTIVE', 'PARTIALLY_PICKED_UP', 'PICKED_UP'] },
    },
    name: 'uniq_active_reservation_order',
  }
);
PickupReservationSchema.index(
  { partnerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } },
    name: 'uniq_partner_reservation_idempotency',
  }
);

export const PickupReservationModel =
  mongoose.models.PickupReservation ||
  mongoose.model<IPickupReservation>('PickupReservation', PickupReservationSchema);
