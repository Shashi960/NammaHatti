import { Location } from './location';

export type OrderStatus =
  | 'PENDING'
  | 'SHOP_CONFIRMED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'ROUTE_MATCHING'
  | 'TRAVELLER_ASSIGNED'
  | 'PICKED_UP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED'
  | 'REFUNDED'
  | 'DISPUTED';

export type DeliveryType = 'STANDARD' | 'EXPRESS' | 'URGENT';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type PaymentMethod = 'COD' | 'DEMO_ONLINE';

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  unitPricePaise?: number;
  originalPricePaise?: number;
  discountAppliedPaise?: number;
  quantity: number;
  unit: string;
  weightKg: number;
  subtotal: number;
  subtotalPaise?: number;
  imageUrl?: string;
}

export interface StatusHistoryEntry {
  status: OrderStatus;
  timestamp: Date;
  updatedBy: string;
  note?: string;
}

export interface Order {
  _id: string;
  orderNumber: string; // e.g. ORD-2026-9281
  checkoutCode?: string; // e.g. WB-K7M3P
  shopOrderCode?: string; // e.g. WB-K7M3P-01
  packageId?: string;
  packageIds?: string[];
  packageCountExpected?: number;
  checkoutSessionId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  shopId: string;
  shopName: string;
  shopLocation: Location;
  items: OrderItem[];
  subtotal: number;
  subtotalPaise?: number;
  deliveryFee: number;
  deliveryFeePaise?: number;
  platformFee: number;
  platformFeePaise?: number;
  shopCommissionPaise?: number;
  travellerEarnings: number;
  travellerEarningsPaise?: number;
  total: number;
  totalPaise?: number;
  pricingRuleVersion?: number;
  originalDeliveryFeePaise?: number;
  deliveryDiscountPaise?: number;
  platformSubsidyPaise?: number;
  shopSubsidyContributionPaise?: number;
  promotionApplied?: string;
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
  deliveryLocation: Location;
  deliveryType: DeliveryType;
  deliveryDeadlineAt?: Date;
  routePoolId?: string;
  travellerTripId?: string;
  travellerId?: string;
  travellerName?: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  orderStatus: OrderStatus;
  deliveryOtp?: string; // 6-digit code shown to customer only
  deliveryOtpExpiresAt?: Date;
  otpVerifiedAt?: Date;
  otpAttempts: number;
  stockRestored?: boolean;
  isPickedUp: boolean;
  pickedUpAt?: Date;
  deliveredAt?: Date;
  cancellationReason?: string;
  disputeReason?: string;
  statusHistory: StatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CartItem {
  productId: string;
  shopId: string;
  shopName: string;
  name: string;
  price: number;
  originalPrice?: number;
  quantity: number;
  unit: string;
  weightKg: number;
  imageUrl?: string;
}

export interface CheckoutSession {
  _id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: CartItem[];
  deliveryLocation: Location;
  deliveryType: DeliveryType;
  paymentMethod: PaymentMethod;
  orderIds: string[];
  totalAmount: number;
  createdAt: Date;
}
