import mongoose, { Schema, Document } from 'mongoose';
import { PackageCustodyState, PackageItemSummary, PackageDestinationLocality } from '@/types/package';

export interface IPackage extends Document {
  packageId: string;
  checkoutSessionId: string;
  checkoutCode: string;
  orderId: string;
  shopOrderCode: string;
  orderNumber: string;
  sequenceNumber: number;
  totalOrderPackages: number;
  shopId: string;
  shopName: string;
  customerId: string;
  destinationLocality: PackageDestinationLocality;
  assignedPartnerId?: string;
  assignedPartnerName?: string;
  routePoolId?: string;
  travellerTripId?: string;
  assignmentNonce?: string;
  weightKg: number;
  custodyState: PackageCustodyState;
  itemSummary: PackageItemSummary[];

  // Pickup PIN (viewed only by currently assigned operational partner; verified only by shop owner)
  pickupPinHash?: string;
  pickupPinEncrypted?: string;
  pickupPinExpiresAt?: Date;
  pickupPinAttempts: number;
  pickupPinMaxAttempts: number;
  pickupPinLockedUntil?: Date;
  pickupPinVerifiedAt?: Date;
  pickupPinKeyVersion: number;

  // Delivery PIN (viewed only by customer; verified only by currently assigned partner)
  deliveryPinHash?: string;
  deliveryPinEncrypted?: string;
  deliveryPinExpiresAt?: Date;
  deliveryPinAttempts: number;
  deliveryPinMaxAttempts: number;
  deliveryPinLockedUntil?: Date;
  deliveryPinVerifiedAt?: Date;
  deliveryPinKeyVersion: number;

  exceptionReason?: string;
  packedAt?: Date;
  readyAt?: Date;
  assignedAt?: Date;
  pickedUpAt?: Date;
  outForDeliveryAt?: Date;
  deliveredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PackageItemSummarySchema = new Schema(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true },
    unit: { type: String, default: 'piece' },
    weightKg: { type: Number, default: 0.5 },
  },
  { _id: false }
);

const PackageDestinationLocalitySchema = new Schema(
  {
    city: { type: String, default: 'Destination Area' },
    district: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '' },
  },
  { _id: false }
);

const PackageSchema = new Schema<IPackage>(
  {
    packageId: { type: String, required: true, unique: true, index: true },
    checkoutSessionId: { type: String, required: true, index: true },
    checkoutCode: { type: String, required: true, index: true },
    orderId: { type: String, required: true, index: true },
    shopOrderCode: { type: String, required: true, index: true },
    orderNumber: { type: String, required: true, index: true },
    sequenceNumber: { type: Number, required: true, default: 1 },
    totalOrderPackages: { type: Number, required: true, default: 1 },
    shopId: { type: String, required: true, index: true },
    shopName: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    destinationLocality: {
      type: PackageDestinationLocalitySchema,
      default: () => ({ city: 'Destination Area', district: '', state: '', postalCode: '' }),
    },
    assignedPartnerId: { type: String, index: true },
    assignedPartnerName: { type: String },
    routePoolId: { type: String, index: true },
    travellerTripId: { type: String, index: true },
    assignmentNonce: { type: String },
    weightKg: { type: Number, required: true, default: 0.5 },
    custodyState: {
      type: String,
      enum: [
        'CREATED',
        'PACKED',
        'READY_FOR_PICKUP',
        'ASSIGNED',
        'PICKED_UP',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'FAILED_DELIVERY',
        'DAMAGED',
        'LOST',
        'RETURNED_TO_SHOP',
        'DISPUTED',
        'ADMIN_RESOLVED',
      ],
      default: 'CREATED',
      index: true,
    },
    itemSummary: { type: [PackageItemSummarySchema], default: [] },

    pickupPinHash: { type: String },
    pickupPinEncrypted: { type: String },
    pickupPinExpiresAt: { type: Date },
    pickupPinAttempts: { type: Number, default: 0 },
    pickupPinMaxAttempts: { type: Number, default: 5 },
    pickupPinLockedUntil: { type: Date },
    pickupPinVerifiedAt: { type: Date },
    pickupPinKeyVersion: { type: Number, default: 1 },

    deliveryPinHash: { type: String },
    deliveryPinEncrypted: { type: String },
    deliveryPinExpiresAt: { type: Date },
    deliveryPinAttempts: { type: Number, default: 0 },
    deliveryPinMaxAttempts: { type: Number, default: 5 },
    deliveryPinLockedUntil: { type: Date },
    deliveryPinVerifiedAt: { type: Date },
    deliveryPinKeyVersion: { type: Number, default: 1 },

    exceptionReason: { type: String, default: '' },
    packedAt: { type: Date },
    readyAt: { type: Date },
    assignedAt: { type: Date },
    pickedUpAt: { type: Date },
    outForDeliveryAt: { type: Date },
    deliveredAt: { type: Date },
  },
  { timestamps: true }
);

PackageSchema.index({ orderId: 1, sequenceNumber: 1 }, { unique: true });
PackageSchema.index({ assignedPartnerId: 1, custodyState: 1 });
PackageSchema.index({ shopId: 1, custodyState: 1 });

export const PackageModel =
  mongoose.models.Package || mongoose.model<IPackage>('Package', PackageSchema);
