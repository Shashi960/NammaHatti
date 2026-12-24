# NammaPete — Purchase Funding & Financial Reconciliation

- **Purchase Advances (`models/PurchaseAdvance.ts`, `/api/admin/purchase-funding`):** Admin authorizes advances inside `runWithTransaction` enforcing `maxPerTaskAdvancePaise` and `dailyPurchaseBudgetPaise`. Partners never spend personal money.
- **Receipt Settlement & Ledger:** Enforces unique `receiptHash` (`uniq_purchase_receipt_hash`) to block duplicate reimbursement (`409`), computes `unusedAdvancePaise`, and posts balanced integer-paise `FinancialLedger` entries keeping merchandise funds separate from NammaPete revenue and partner earnings.
