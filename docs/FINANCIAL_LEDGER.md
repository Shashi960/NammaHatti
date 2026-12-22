# WayBasket Append-Only Financial Ledger (`FinancialLedger`)

## 1. Purpose & Core Principles
Every monetary flow in WayBasket is recorded in integer paise (`1 INR = 100 paise`) as a balanced, double-entry, append-only journal entry inside MongoDB Replica Set (`rs0`) transactions (`FinancialLedgerModel`).

- **Integer Paise Only:** Floating-point rupees are never used for persisted financial arithmetic or ledger lines.
- **Balanced Debit/Credit Invariant:** `FinancialLedgerSchema.pre('validate')` rejects any transaction where lines have non-positive amounts, fewer than 2 lines, unbalanced debits vs. credits, or `debits !== header.amountPaise`.
- **Append-Only Immutability:** `FinancialLedgerSchema.pre(['updateOne', 'findOneAndUpdate', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'])` throws unconditionally. Historical entries can never be edited or deleted; corrections post balanced `EARNING_REVERSAL` or `MANUAL_ADJUSTMENT` entries referencing `reversesTransactionRef`.
- **Idempotency Keys:** Every transaction carries a unique `idempotencyKey` (`CHK:<orderId>`, `PAY:<orderId>`, `DELIVER:<orderId>`, `TIP_POST:<orderId>`, `COD_COL:<orderId>`, `COD_REM:<codId>`, `CANCEL:<orderId>`, `REV:<orderId>`, `REFUND:<orderId>`, `SETTLE:<settlementId>`, `SETTLE_REV:<settlementId>`) backed by a unique DB index.

## 2. Chart of Accounts
| Account | Normal Balance | Description |
| :--- | :--- | :--- |
| `CUSTOMER_RECEIVABLE` | Debit | Amount owed by customer (cleared via `PAYMENT_DEMO_CAPTURED`, `COD_COLLECTION`, or `ORDER_CANCELLATION`) |
| `PLATFORM_CASH_CLEARING` | Debit | Simulated online demo receipts (`DEMO_ONLINE`) and remitted COD cash |
| `PARTNER_COD_HELD` | Debit | Physical cash physically collected & held by a delivery partner awaiting remittance |
| `PLATFORM_PROMO_SUBSIDY` | Debit | Delivery promotion discount absorbed by the platform when free delivery applies |
| `UNEARNED_ORDER_CLEARING` | Credit | Held clearing balance between checkout placement and final delivery recognition / cancellation |
| `SHOP_PAYABLE` | Credit | Net payable owed to a store (`subtotalPaise - shopCommissionPaise`) after clean delivery |
| `PARTNER_PAYABLE` | Credit | Base delivery share owed to the assigned delivery partner after clean delivery |
| `PARTNER_TIP_PAYABLE` | Credit | Pre-checkout and post-delivery tips (`100%` allocated to delivery partner) |
| `PLATFORM_REVENUE` | Credit | Platform fee + store commission + platform delivery margin |
| `REFUND_OBLIGATION` | Credit | Pending refund liability on cancelled/damaged/returned prepaid orders |
| `SETTLEMENT_CLEARING` | Credit | Manual settlement clearing recorded against `SETTLEMENT_PAYOUT` |

## 3. Lifecycle Journal Flows
1. **Checkout (`CHECKOUT_AUTH`):** Debits `CUSTOMER_RECEIVABLE` (customer payable) + `PLATFORM_PROMO_SUBSIDY` (if free delivery promo applies); credits `UNEARNED_ORDER_CLEARING`. If `paymentMethod === 'DEMO_ONLINE'`, posts `PAYMENT_DEMO_CAPTURED`.
2. **Clean Delivery (`ORDER_DELIVERY_EARNING`):** Triggered atomically on `DELIVERED`/`COMPLETED` only when zero packages are `DAMAGED`, `LOST`, `RETURNED`, `FAILED_DELIVERY`, or `ADMIN_RESOLVED` and guarded by `Order.earningsRecognizedAt: null`. Clears `UNEARNED_ORDER_CLEARING` into `SHOP_PAYABLE`, `PARTNER_PAYABLE`, `PARTNER_TIP_PAYABLE`, and `PLATFORM_REVENUE`.
3. **Pre-Delivery Cancel (`ORDER_CANCELLATION` + optional `REFUND_OBLIGATION`):** Clears `UNEARNED_ORDER_CLEARING` back to `CUSTOMER_RECEIVABLE` & `PLATFORM_PROMO_SUBSIDY`, and logs `REFUND_OBLIGATION` once if prepaid.
4. **Post-Delivery Exception Reversal (`EARNING_REVERSAL`):** Guards against negative payables (blocks direct reversal `409` if already settled until settlement is reversed) and acquires atomic `earningsReversedAt` lock before reversing `DELIVER:<orderId>`.
5. **COD Cash & Remittance (`COD_COLLECTION`, `COD_REMITTANCE`):** Moves cash from `CUSTOMER_RECEIVABLE` to `PARTNER_COD_HELD`, then `PLATFORM_CASH_CLEARING`.
6. **Settlement Payout & Reversal (`SETTLEMENT_PAYOUT`, `MANUAL_ADJUSTMENT`):** Debits `SHOP_PAYABLE` or `PARTNER_PAYABLE` + `PARTNER_TIP_PAYABLE` and credits `SETTLEMENT_CLEARING`.
