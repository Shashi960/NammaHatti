# WayBasket Delivery Partner & Shop Earnings Accounting

## 1. Partner Earnings Dashboard (`/partner/earnings`, `GET /api/partner/earnings`)
- Displays ledger-computed metrics in integer paise:
  - **Today / Weekly / Monthly Recognized Earnings** (`ORDER_DELIVERY_EARNING` + `POST_DELIVERY_TIP` minus `EARNING_REVERSAL`).
  - **Available Settlement Balance:** `(PARTNER_PAYABLE + PARTNER_TIP_PAYABLE) - pendingReservedSettlementsPaise`.
  - **Separate Tip Tracking:** Base delivery share (`PARTNER_PAYABLE`) vs. 100% pass-through tips (`PARTNER_TIP_PAYABLE`).
  - **COD Cash Held / Owed (`PARTNER_COD_HELD`):** Physical cash held awaiting remittance, shown transparently alongside `netPositionAfterCodPaise`.
  - **Trip-Wise, Order-Wise & Settlement Tables:** Includes delivery tier (`STANDARD`, `EXPRESS`, `URGENT`), exception/reversal status, and historical payout batches.
- **Suspension Privacy & Continuity:** Suspended partners lose operational assignment/collection abilities immediately while retaining read-only visibility of their legitimate historical earnings; unverified applicants receive `403`.

## 2. Exception & Non-Delivery Safeguards
`financialLedgerService.recognizeOrderDeliveryEarnings` runs atomically on `DELIVERED` / `COMPLETED` ONLY when:
1. Zero packages on the order are in `DAMAGED`, `LOST`, `RETURNED`, `FAILED_DELIVERY`, or `ADMIN_RESOLVED`.
2. `Order.earningsRecognizedAt` is acquired atomically (`null -> now`) so duplicate completion retries never double-credit earnings.

## 3. Store-Scoped Shop Financial Dashboard (`/business/finances`, `GET /api/business/finances`)
- Strictly scoped via `authorizeBusinessStoreAccess(req, session)` using `Shop.ownerId === session.userId` (cross-owner `?storeId=` or header spoofing returns `403`).
- Reports Gross Order Sales, Completed Sales, Cancelled/Refunded Sales, Commission Deducted, Net Ledger Payable (`SHOP_PAYABLE`), Pending/Completed Settlements, and per-order breakdowns with zero customer phone numbers or exact customer addresses.
