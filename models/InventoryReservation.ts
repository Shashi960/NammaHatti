import mongoose, { Schema, Document } from 'mongoose';

export type ReservationStatus = 'RESERVED' | 'COMMITTED' | 'RELEASED' | 'EXPIRED';

export interface IInventoryReservation extends Document {
  customerId: string;
  checkoutSessionId?: string;
  orderId?: string;
  productId: string;
  shopId: string;
  quantity: number;
  status: ReservationStatus;
  expiresAt: Date;
  releasedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryReservationSchema = new Schema<IInventoryReservation>(
  {
    customerId: { type: String, required: true, index: true },
    checkoutSessionId: { type: String, index: true },
    orderId: { type: String, index: true },
    productId: { type: String, required: true, index: true },
    shopId: { type: String, required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['RESERVED', 'COMMITTED', 'RELEASED', 'EXPIRED'],
      default: 'RESERVED',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    releasedAt: { type: Date },
  },
  { timestamps: true }
);

export const InventoryReservationModel =
  mongoose.models.InventoryReservation ||
  mongoose.model<IInventoryReservation>('InventoryReservation', InventoryReservationSchema);
