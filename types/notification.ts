export type NotificationType =
  | 'ORDER_PLACED'
  | 'ORDER_CONFIRMED'
  | 'ORDER_READY'
  | 'ROUTE_FOUND'
  | 'TRAVELLER_ASSIGNED'
  | 'APPROACHING_PARTNER'
  | 'ORDER_PICKED_UP'
  | 'OUT_FOR_DELIVERY'
  | 'ORDER_DELIVERED'
  | 'ORDER_CANCELLED'
  | 'REFUND_UPDATED'
  | 'EARNINGS_CREDITED'
  | 'SETTLEMENT_UPDATED'
  | 'KYC_STATUS_UPDATED'
  | 'SHOP_VERIFICATION_PENDING'
  | 'PARTNER_VERIFICATION_PENDING'
  | 'LOCALITY_APPROVED'
  | 'LOCALITY_REJECTED'
  | 'PRODUCT_REQUEST_NEW'
  | 'PRODUCT_REQUEST_OFFER'
  | 'COMMUTE_REMINDER'
  | 'RISK_ALERT'
  | 'DISPUTE_ALERT'
  | 'FINANCIAL_DISCREPANCY'
  | 'SYSTEM_ALERT';

export interface Notification {
  _id: string;
  userId: string;
  roleScope?: 'CUSTOMER' | 'SHOP' | 'TRAVELLER' | 'ADMIN' | 'ALL';
  title: string;
  message: string;
  type: NotificationType;
  entityType?: 'ORDER' | 'TRIP' | 'ROUTE_POOL' | 'SHOP' | 'KYC' | 'PRODUCT_REQUEST' | 'SETTLEMENT' | 'RISK';
  entityId?: string;
  dedupeKey?: string;
  isRead: boolean;
  createdAt: Date;
}
