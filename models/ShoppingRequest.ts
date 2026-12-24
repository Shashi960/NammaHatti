import mongoose, { Schema, Model } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';

export type ShoppingRequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'SOURCING'
  | 'QUOTED'
  | 'CUSTOMER_APPROVED'
  | 'READY_FOR_FULFILLMENT'
  | 'IN_FULFILLMENT'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'UNFULFILLABLE';

export type ShoppingRequestItemStatus =
  | 'PENDING_CONFIRMATION'
  | 'AVAILABLE'
  | 'UNAVAILABLE'
  | 'ALTERNATIVE_PROPOSED'
  | 'CUSTOMER_APPROVED'
  | 'CUSTOMER_REJECTED'
  | 'PURCHASED'
  | 'COLLECTED'
  | 'DELIVERED'
  | 'CANCELLED';

export type MerchantParticipationType =
  | 'REGISTERED_SHOP'
  | 'ASSISTED_SHOP'
  | 'UNREGISTERED_MERCHANT';

export interface IShoppingRequestItem {
  itemId: string;
  productId?: string;
  masterProductId?: string;
  candidateId?: string;
  productName: string;
  categoryId: string;
  subcategory?: string;
  quantity: number;
  unit: string;
  brand?: string;
  attributes: Record<string, unknown>;
  specifications?: string;
  referenceImageUrls: string[];
  preferredShopId?: string;
  allowAlternative: boolean;
  maxItemBudgetPaise?: number;
  instructions?: string;
  status: ShoppingRequestItemStatus;
  confirmedUnitPricePaise?: number;
  confirmedTotalPaise?: number;
  selectedMerchantId?: string;
  selectedMerchantName?: string;
  selectedMerchantType?: MerchantParticipationType;
  alternativeDescription?: string;
  estimatedReadiness?: string;
}

export interface IShoppingRequest {
  requestCode: string;
  customerId: string;
  customerName: string;
  requestType: 'CUSTOM_ONLY' | 'MIXED';
  status: ShoppingRequestStatus;
  items: IShoppingRequestItem[];
  preferredShopId?: string;
  maxTotalBudgetPaise?: number;
  deliveryLocation?: Location;
  quotationVersion: number;
  quotationExpiresAt?: Date | null;
  quotedSubtotalPaise: number;
  quotedDeliveryFeePaise: number;
  quotedAssistedFeePaise: number;
  quotedTipPaise: number;
  quotedGrandTotalPaise: number;
  approvedQuotationVersion?: number;
  approvedAt?: Date | null;
  linkedOrderIds: string[];
  linkedTaskId?: string;
  idempotencyKey?: string;
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShoppingRequestSchema = new Schema<IShoppingRequest>(
  {
    requestCode: { type: String, required: true, unique: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    requestType: { type: String, enum: ['CUSTOM_ONLY', 'MIXED'], default: 'CUSTOM_ONLY' },
    status: {
      type: String,
      enum: [
        'DRAFT',
        'SUBMITTED',
        'UNDER_REVIEW',
        'SOURCING',
        'QUOTED',
        'CUSTOMER_APPROVED',
        'READY_FOR_FULFILLMENT',
        'IN_FULFILLMENT',
        'COMPLETED',
        'CANCELLED',
        'EXPIRED',
        'UNFULFILLABLE',
      ],
      default: 'DRAFT',
      index: true,
    },
    items: { type: Schema.Types.Mixed, default: [] },
    preferredShopId: { type: String, default: '' },
    maxTotalBudgetPaise: { type: Number, min: 0 },
    deliveryLocation: { type: LocationSubSchema },
    quotationVersion: { type: Number, default: 0 },
    quotationExpiresAt: { type: Date, default: null },
    quotedSubtotalPaise: { type: Number, default: 0, min: 0 },
    quotedDeliveryFeePaise: { type: Number, default: 0, min: 0 },
    quotedAssistedFeePaise: { type: Number, default: 0, min: 0 },
    quotedTipPaise: { type: Number, default: 0, min: 0 },
    quotedGrandTotalPaise: { type: Number, default: 0, min: 0 },
    approvedQuotationVersion: { type: Number },
    approvedAt: { type: Date, default: null },
    linkedOrderIds: { type: [String], default: [] },
    linkedTaskId: { type: String, default: '' },
    idempotencyKey: { type: String, trim: true },
    cancellationReason: { type: String, default: '' },
  },
  { timestamps: true }
);

ShoppingRequestSchema.index(
  { customerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } },
    name: 'uniq_shopping_request_idempotency',
  }
);

export const ShoppingRequestModel: Model<IShoppingRequest> =
  mongoose.models.ShoppingRequest ||
  mongoose.model<IShoppingRequest>('ShoppingRequest', ShoppingRequestSchema);
