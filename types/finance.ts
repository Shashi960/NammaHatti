export type LedgerAccount =
  | 'CUSTOMER_RECEIVABLE'
  | 'PLATFORM_CASH_CLEARING'
  | 'UNEARNED_ORDER_CLEARING'
  | 'PARTNER_COD_HELD'
  | 'PLATFORM_PROMO_SUBSIDY'
  | 'SHOP_PAYABLE'
  | 'PARTNER_PAYABLE'
  | 'PARTNER_TIP_PAYABLE'
  | 'PLATFORM_REVENUE'
  | 'REFUND_OBLIGATION'
  | 'SETTLEMENT_CLEARING'
  | 'PARTNER_ADVANCE_HELD';

export type LedgerEntryDirection = 'DEBIT' | 'CREDIT';

export type LedgerTransactionType =
  | 'CHECKOUT_AUTH'
  | 'PAYMENT_DEMO_CAPTURED'
  | 'ORDER_DELIVERY_EARNING'
  | 'PROMO_SUBSIDY'
  | 'CHECKOUT_TIP'
  | 'POST_DELIVERY_TIP'
  | 'COD_COLLECTION'
  | 'COD_REMITTANCE'
  | 'ORDER_CANCELLATION'
  | 'REFUND_OBLIGATION'
  | 'EARNING_REVERSAL'
  | 'SETTLEMENT_PAYOUT'
  | 'PURCHASE_ADVANCE_ISSUED'
  | 'PURCHASE_ADVANCE_SETTLED'
  | 'PURCHASE_ADVANCE_RETURNED'
  | 'PURCHASE_ADVANCE_CANCELLED'
  | 'PARTNER_REIMBURSEMENT'
  | 'MANUAL_ADJUSTMENT';

export type PromotionType =
  | 'NONE'
  | 'FIRST_ORDER_FREE_DELIVERY'
  | 'FREE_DELIVERY_ABOVE_THRESHOLD';

export type CodReconciliationStatus =
  | 'PAYMENT_PENDING'
  | 'CASH_COLLECTED'
  | 'RECONCILIATION_PENDING'
  | 'RECONCILED'
  | 'PAYMENT_DISPUTED'
  | 'REFUNDED';

export type SettlementStatus =
  | 'PENDING_SETTLEMENT'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'PAID'
  | 'FAILED'
  | 'REVERSED';

export type RiskAlertSeverity = 'LOW' | 'MEDIUM' | 'HIGH';
export type RiskAlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED';

export interface JournalLineInput {
  account: LedgerAccount;
  entityType: 'CUSTOMER' | 'SHOP' | 'PARTNER' | 'PLATFORM' | 'ORDER';
  entityId: string;
  direction: LedgerEntryDirection;
  amountPaise: number;
}
