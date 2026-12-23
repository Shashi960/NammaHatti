# NammaPete — Enforced Business Invariants

1. **Non-Negative Stock:** `ProductModel.findOneAndUpdate({ _id, stock: { $gte: quantity } }, { $inc: { stock: -quantity } })` prevents overselling and negative inventory.
2. **Store Ownership & Verification:** Only `VERIFIED` + `isActive` stores appear in public search and checkout (`isStorePubliclyOrderable`).
3. **Partner Verification:** Only manually verified, `VERIFIED` + `ADMIN_APPROVED` locality + `ACTIVE` partners pass `authorizeOperationalDeliveryPartner()`.
4. **No Conflicting Active Assignments:** Conditional `{ travellerId: { $in: [null, ''] }, orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING'] } }` prevents duplicate assignment.
5. **Valid Custody Progression:** A package cannot be delivered before valid Pickup PIN verification (`PICKED_UP` / `OUT_FOR_DELIVERY`).
6. **Single-Use PINs:** Constant-time HMAC verification + `assignmentNonce` invalidation on reassignment; used PINs cannot be replayed.
7. **Integer Paise & Balanced Ledger:** All persisted monetary values use integer paise; `FinancialLedgerService.recordBalancedTransaction()` rejects any entry where `sum(debits) !== sum(credits)`.
8. **Immutable Historical Records:** `FinancialLedger`, `CustodyEvent`, `AdminAction`, and `PricingAuditLog` enforce append-only Mongoose pre-hooks blocking `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`.
9. **Promotion Budget Caps:** Atomic `$expr` conditional updates prevent daily or monthly budget overrun under concurrency.
10. **Confirmed Price Stability:** Confirmed orders store `pricingRuleVersion` and `pricingRuleSnapshot`; subsequent admin pricing updates or partner reassignments never alter confirmed customer totals.
