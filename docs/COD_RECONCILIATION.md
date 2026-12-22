# WayBasket Cash-on-Delivery (COD) Reconciliation Workflow

## 1. Separation of Handover PIN and Cash Receipt
Delivery PIN verification (`POST /api/partner/packages/[packageId]/verify-delivery` and legacy `POST /api/orders/[id]/verify-otp`) confirms **physical package handover** only. It **never** sets `paymentStatus = 'PAID'` on COD orders. Delivered COD orders stay `paymentStatus: 'PENDING'` with `codStatus: 'PAYMENT_PENDING'` until physical cash collection is recorded and reconciled.

## 2. COD Lifecycle States
`PAYMENT_PENDING` -> `CASH_COLLECTED` (or `PAYMENT_DISPUTED`) -> `RECONCILED` (or `REFUNDED`).

## 3. Collection & Discrepancy Handling
- **Partner Cash Submission (`POST /api/partner/cod`):**
  - Requires `authorizeOperationalDeliveryPartner(session)` and `order.travellerId === session.userId` + `DELIVERED`/`COMPLETED`.
  - Uniqueness constraint on `CodRecord.orderId` prevents duplicate cash submissions (`409`).
  - Expected cash equals `order.totalPaise + (order.postDeliveryTipPaise || 0)` (in integer paise).
  - Classifies `EXACT` (`CASH_COLLECTED`, `cashHolder: 'PARTNER'`), `UNDERPAYMENT` (`PAYMENT_DISPUTED`, `cashHolder: 'DISPUTED'`), or `OVERPAYMENT` (`PAYMENT_DISPUTED`, `cashHolder: 'DISPUTED'`).
  - Posts `COD_COLLECTION` (`DEBIT PARTNER_COD_HELD`, `CREDIT CUSTOMER_RECEIVABLE`).
  - Automatically generates a deduplicated `COD_DISCREPANCY` informational `RiskAlert` whenever `discrepancyPaise !== 0`.
- **Admin Reconciliation (`POST /api/admin/cod`):**
  - `MARK_REMITTED` / `RECONCILE`: Posts `COD_REMITTANCE` (`DEBIT PLATFORM_CASH_CLEARING`, `CREDIT PARTNER_COD_HELD`), transitions `CodRecord.status = 'RECONCILED'`, `cashHolder = 'PLATFORM_REMITTED'`, and updates `Order.codStatus = 'RECONCILED'` + `Order.paymentStatus = 'PAID'`.
  - `DISPUTE` / `MARK_REFUNDED`: Records audit note via `AdminAction` without fabricating cash receipt.
