import mongoose, { Schema, Document } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';
import { OrderStatus, DeliveryType, PaymentStatus, PaymentMethod, OrderItem, StatusHistoryEntry } from '@/types/order';

export interface IOrder extends Document {
  orderNumber: string;
  checkoutCode?: string;
  shopOrderCode?: string;
  packageId?: string;
  packageIds?: string[];
  packageCountExpected?: number;
  checkoutSessionId?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  shopId: string;
  shopName: string;
  shopLocation: Location;
  items: OrderItem[];
  subtotal: number;
  subtotalPaise: number;
  deliveryFee: number;
  deliveryFeePaise: number;
  platformFee: number;
  platformFeePaise: number;
  additionalPickupFeePaise?: number;
  packagingFeePaise?: number;
  smallOrderFeePaise?: number;
  journeyCount?: number;
  pricingDistanceKm?: number;
  isDistanceEstimate?: boolean;
  shopCommissionPaise: number;
  travellerEarnings: number;
  travellerEarningsPaise: number;
  total: number;
  totalPaise: number;
  pricingRuleVersion?: number;
  pricingRuleSnapshot?: Record<string, any>;
  originalDeliveryFeePaise?: number;
  deliveryDiscountPaise?: number;
  platformSubsidyPaise?: number;
  shopSubsidyContributionPaise?: number;
  promotionApplied?: 'NONE' | 'FIRST_ORDER_FREE_DELIVERY' | 'FREE_DELIVERY_ABOVE_THRESHOLD';
  isUrgentDedicated?: boolean;
  allowRoutePooling?: boolean;
  tipPaise?: number;
  tipAllocationRule?: string;
  postDeliveryTipPaise?: number;
  tipPaymentMethod?: string;
  codStatus?: string;
  shopNetPayablePaise?: number;
  earningsRecognizedAt?: Date;
  earningsReversedAt?: Date;
  refundRecordedAt?: Date;
  requiresFinancialReconciliation?: boolean;
  deliveryLocation: Location;
  deliveryType: DeliveryType;
  deliveryDeadlineAt?: Date;
  routePoolId?: string;
  travellerTripId?: string;
  reservationId?: string;
  pickupReservationExpiresAt?: Date;
  assignmentMode?: 'ON_DEMAND' | 'TRIP_POOLED';
  travellerId?: string;
  travellerName?: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  orderStatus: OrderStatus;
  deliveryOtp?: string;
  deliveryOtpHash?: string;
  deliveryOtpEncrypted?: string;
  deliveryOtpExpiresAt?: Date;
  otpVerifiedAt?: Date;
  otpAttempts: number;
  stockRestored: boolean;
  isPickedUp: boolean;
  pickedUpAt?: Date;
  deliveredAt?: Date;
  cancellationReason?: string;
  disputeReason?: string;
  requiresAdminResolution?: boolean;
  suspensionFlagReason?: string;
  statusHistory: StatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    unitPricePaise: { type: Number },
    originalPricePaise: { type: Number },
    discountAppliedPaise: { type: Number, default: 0 },
    quantity: { type: Number, required: true },
    unit: { type: String, default: 'piece' },
    weightKg: { type: Number, default: 0.5 },
    subtotal: { type: Number, required: true },
    subtotalPaise: { type: Number },
    imageUrl: { type: String },
  },
  { _id: false }
);

const StatusHistorySchema = new Schema(
  {
    status: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    updatedBy: { type: String, required: true },
    note: { type: String },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    checkoutCode: { type: String, index: true },
    shopOrderCode: { type: String, unique: true, sparse: true, index: true },
    packageId: { type: String, index: true },
    packageIds: { type: [String], default: [] },
    packageCountExpected: { type: Number, default: 1 },
    checkoutSessionId: { type: String, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, default: '' },
    shopId: { type: String, required: true, index: true },
    shopName: { type: String, required: true },
    shopLocation: { type: LocationSubSchema, required: true },
    items: { type: [OrderItemSchema], required: true },
    subtotal: { type: Number, required: true },
    subtotalPaise: { type: Number, default: 0 },
    deliveryFee: { type: Number, required: true },
    deliveryFeePaise: { type: Number, default: 0 },
    platformFee: { type: Number, required: true },
    platformFeePaise: { type: Number, default: 0 },
    additionalPickupFeePaise: { type: Number, default: 0 },
    packagingFeePaise: { type: Number, default: 0 },
    smallOrderFeePaise: { type: Number, default: 0 },
    journeyCount: { type: Number, default: 1 },
    pricingDistanceKm: { type: Number, default: 0 },
    isDistanceEstimate: { type: Boolean, default: true },
    shopCommissionPaise: { type: Number, default: 0 },
    travellerEarnings: { type: Number, required: true },
    travellerEarningsPaise: { type: Number, default: 0 },
    total: { type: Number, required: true },
    totalPaise: { type: Number, default: 0 },
    pricingRuleVersion: { type: Number, default: 1 },
    pricingRuleSnapshot: { type: Schema.Types.Mixed, default: {} },
    originalDeliveryFeePaise: { type: Number },
    deliveryDiscountPaise: { type: Number, default: 0 },
    platformSubsidyPaise: { type: Number, default: 0 },
    shopSubsidyContributionPaise: { type: Number, default: 0 },
    promotionApplied: {
      type: String,
      enum: ['NONE', 'FIRST_ORDER_FREE_DELIVERY', 'FREE_DELIVERY_ABOVE_THRESHOLD'],
      default: 'NONE',
    },
    isUrgentDedicated: { type: Boolean, default: false, index: true },
    allowRoutePooling: { type: Boolean, default: true, index: true },
    tipPaise: { type: Number, default: 0 },
    tipAllocationRule: { type: String, default: '' },
    postDeliveryTipPaise: { type: Number, default: 0 },
    tipPaymentMethod: { type: String, default: '' },
    codStatus: {
      type: String,
      enum: [
        'PAYMENT_PENDING',
        'CASH_COLLECTED',
        'RECONCILIATION_PENDING',
        'RECONCILED',
        'PAYMENT_DISPUTED',
        'REFUNDED',
      ],
      default: 'PAYMENT_PENDING',
    },
    shopNetPayablePaise: { type: Number },
    earningsRecognizedAt: { type: Date },
    earningsReversedAt: { type: Date },
    refundRecordedAt: { type: Date },
    requiresFinancialReconciliation: { type: Boolean, default: false, index: true },
    deliveryLocation: { type: LocationSubSchema, required: true },
    deliveryType: { type: String, enum: ['STANDARD', 'EXPRESS', 'URGENT'], default: 'STANDARD' },
    deliveryDeadlineAt: { type: Date, index: true },
    reservationId: { type: String, index: true },
    pickupReservationExpiresAt: { type: Date },
    assignmentMode: { type: String, enum: ['ON_DEMAND', 'TRIP_POOLED'], default: 'ON_DEMAND' },
    routePoolId: { type: String, index: true },
    travellerTripId: { type: String, index: true },
    travellerId: { type: String, index: true },
    travellerName: { type: String },
    paymentStatus: {
      type: String,
      enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED'],
      default: 'PENDING',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['COD', 'DEMO_ONLINE'],
      default: 'COD',
    },
    orderStatus: {
      type: String,
      enum: [
        'PENDING',
        'SHOP_CONFIRMED',
        'PREPARING',
        'READY_FOR_PICKUP',
        'ROUTE_MATCHING',
        'TRAVELLER_ASSIGNED',
        'PICKED_UP',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'COMPLETED',
        'CANCELLED',
        'FAILED',
        'REFUNDED',
        'DISPUTED',
      ],
      default: 'PENDING',
      index: true,
    },
    deliveryOtp: { type: String },
    deliveryOtpHash: { type: String },
    deliveryOtpEncrypted: { type: String },
    deliveryOtpExpiresAt: { type: Date },
    otpVerifiedAt: { type: Date },
    otpAttempts: { type: Number, default: 0 },
    stockRestored: { type: Boolean, default: false },
    isPickedUp: { type: Boolean, default: false },
    pickedUpAt: { type: Date },
    deliveredAt: { type: Date },
    cancellationReason: { type: String },
    disputeReason: { type: String },
    requiresAdminResolution: { type: Boolean, default: false, index: true },
    suspensionFlagReason: { type: String },
    statusHistory: { type: [StatusHistorySchema], default: [] },
  },
  { timestamps: true }
);

OrderSchema.index({ 'shopLocation.geoJSON': '2dsphere' });
OrderSchema.index({ 'deliveryLocation.geoJSON': '2dsphere' });
OrderSchema.index({ orderStatus: 1, travellerId: 1, deliveryDeadlineAt: 1 });
OrderSchema.index({ customerId: 1, createdAt: -1 });
OrderSchema.index({ shopId: 1, orderStatus: 1, createdAt: -1 });
OrderSchema.index({ travellerId: 1, orderStatus: 1, createdAt: -1 });
OrderSchema.index({ createdAt: -1 });

export const OrderModel = mongoose.models.Order || mongoose.model<IOrder>('Order', OrderSchema);
