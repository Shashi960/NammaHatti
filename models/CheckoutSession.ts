import mongoose, { Schema, Document } from 'mongoose';
import { LocationSubSchema } from './LocationSchema';
import { Location } from '@/types/location';
import { CartItem, DeliveryType, PaymentMethod } from '@/types/order';

export interface ICheckoutSession extends Document {
  checkoutCode: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  idempotencyKey?: string;
  items: CartItem[];
  deliveryLocation: Location;
  deliveryType: DeliveryType;
  paymentMethod: PaymentMethod;
  orderIds: string[];
  totalAmount: number;
  totalAmountPaise: number;
  pricingRuleVersion?: number;
  originalDeliveryFeePaise?: number;
  deliveryDiscountPaise?: number;
  platformSubsidyPaise?: number;
  platformFeePaise?: number;
  additionalPickupFeePaise?: number;
  packagingFeePaise?: number;
  smallOrderFeePaise?: number;
  journeyCount?: number;
  pricingDistanceKm?: number;
  isDistanceEstimate?: boolean;
  promotionApplied?: string;
  tipPaise?: number;
  tipAllocationRule?: string;
  createdAt: Date;
}

const CartItemSchema = new Schema(
  {
    productId: { type: String, required: true },
    shopId: { type: String, required: true },
    shopName: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    unitPricePaise: { type: Number },
    quantity: { type: Number, required: true },
    unit: { type: String, default: 'piece' },
    weightKg: { type: Number, default: 0.5 },
    imageUrl: { type: String },
  },
  { _id: false }
);

const CheckoutSessionSchema = new Schema<ICheckoutSession>(
  {
    checkoutCode: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, default: '' },
    idempotencyKey: { type: String },
    items: { type: [CartItemSchema], required: true },
    deliveryLocation: { type: LocationSubSchema, required: true },
    deliveryType: { type: String, enum: ['STANDARD', 'EXPRESS', 'URGENT'], default: 'STANDARD' },
    paymentMethod: { type: String, enum: ['COD', 'DEMO_ONLINE'], default: 'COD' },
    orderIds: { type: [String], default: [] },
    totalAmount: { type: Number, required: true },
    totalAmountPaise: { type: Number, default: 0 },
    pricingRuleVersion: { type: Number, default: 1 },
    originalDeliveryFeePaise: { type: Number, default: 0 },
    deliveryDiscountPaise: { type: Number, default: 0 },
    platformSubsidyPaise: { type: Number, default: 0 },
    platformFeePaise: { type: Number, default: 0 },
    additionalPickupFeePaise: { type: Number, default: 0 },
    packagingFeePaise: { type: Number, default: 0 },
    smallOrderFeePaise: { type: Number, default: 0 },
    journeyCount: { type: Number, default: 1 },
    pricingDistanceKm: { type: Number, default: 0 },
    isDistanceEstimate: { type: Boolean, default: true },
    promotionApplied: { type: String, default: 'NONE' },
    tipPaise: { type: Number, default: 0 },
    tipAllocationRule: { type: String, default: '' },
  },
  { timestamps: true }
);

CheckoutSessionSchema.index(
  { checkoutCode: 1 },
  {
    unique: true,
    partialFilterExpression: { checkoutCode: { $type: 'string' } },
  }
);
CheckoutSessionSchema.index(
  { customerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

export const CheckoutSessionModel =
  mongoose.models.CheckoutSession ||
  mongoose.model<ICheckoutSession>('CheckoutSession', CheckoutSessionSchema);
