import mongoose, { Schema, Model } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';

export type AssistedTaskStatus =
  | 'OPEN'
  | 'ACCEPTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface IAssistedShopStop {
  stopId: string;
  merchantId: string;
  merchantName: string;
  merchantType: 'REGISTERED_SHOP' | 'ASSISTED_SHOP' | 'UNREGISTERED_MERCHANT';
  locality: string;
  landmark?: string;
  location: Location;
  items: Array<{
    itemId: string;
    productName: string;
    quantity: number;
    unit: string;
    approvedTotalPaise: number;
    referenceImageUrls: string[];
    specifications?: string;
  }>;
  approvedSpendPaise: number;
  status: 'PENDING' | 'COLLECTED' | 'UNAVAILABLE' | 'PRICE_CHANGED' | 'SHOP_CLOSED';
  verificationMethod?: 'PICKUP_PIN' | 'RECEIPT_VERIFIED' | 'ADMIN_EXCEPTION' | '';
  receiptUploadId?: string;
  actualSpendPaise?: number;
  collectedAt?: Date | null;
}

export interface IAssistedTask {
  taskId: string;
  requestId: string;
  requestCode: string;
  customerId: string;
  customerName: string;
  destinationLocality: string;
  deliveryLocation: Location;
  shopStops: IAssistedShopStop[];
  status: AssistedTaskStatus;
  assignedPartnerId?: string;
  assignedPartnerName?: string;
  acceptedAt?: Date | null;
  reservationExpiresAt?: Date | null;
  deadlineMinutes: number;
  partnerCompensationPaise: number;
  fundingArrangement: 'COMPANY_ADVANCE' | 'DIRECT_COMPANY_PAY' | 'MERCHANT_CREDIT';
  deliveryPinHash?: string;
  deliveryPinEncrypted?: string;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AssistedTaskSchema = new Schema<IAssistedTask>(
  {
    taskId: { type: String, required: true, unique: true, index: true },
    requestId: { type: String, required: true, unique: true, index: true },
    requestCode: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    destinationLocality: { type: String, required: true },
    deliveryLocation: { type: LocationSubSchema, required: true },
    shopStops: { type: Schema.Types.Mixed, default: [] },
    status: {
      type: String,
      enum: ['OPEN', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED'],
      default: 'OPEN',
      index: true,
    },
    assignedPartnerId: { type: String, default: '', index: true },
    assignedPartnerName: { type: String, default: '' },
    acceptedAt: { type: Date, default: null },
    reservationExpiresAt: { type: Date, default: null, index: true },
    deadlineMinutes: { type: Number, default: 60 },
    partnerCompensationPaise: { type: Number, default: 0, min: 0 },
    fundingArrangement: {
      type: String,
      enum: ['COMPANY_ADVANCE', 'DIRECT_COMPANY_PAY', 'MERCHANT_CREDIT'],
      default: 'COMPANY_ADVANCE',
    },
    deliveryPinHash: { type: String, default: '' },
    deliveryPinEncrypted: { type: String, default: '' },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AssistedTaskModel: Model<IAssistedTask> =
  mongoose.models.AssistedTask ||
  mongoose.model<IAssistedTask>('AssistedTask', AssistedTaskSchema);
