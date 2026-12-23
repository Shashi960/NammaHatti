# NammaPete — ACID Compliance Report (Phase 10)

- **Atomicity:** All multi-document workflows (`POST /api/checkout`, `PATCH /api/orders/[id]/status`, `RouteMatchingService.acceptGroupedOrders`, `verify-pickup`, `verify-delivery`, `verify-otp`, `partner/cod`, `admin/cod`, `admin/settlements`, `orders/[id]/tip`, `partner/schedules/[id]/activate`) execute inside `runWithTransaction(...)`.
- **Consistency:** Enforced via schema validators, `OrderModel` state machine (`validateOrderTransition`), integer-paise arithmetic, double-entry `FinancialLedgerService.recordBalancedTransaction()`, and append-only pre-hooks (`FinancialLedger`, `CustodyEvent`, `AdminAction`, `PricingAuditLog`).
- **Isolation:** Conditional atomic locks (`stock >= quantity`, `travellerId: null`, `stockRestored !== true`, `expectedRuleVersion`) plus unique partial indexes prevent race conditions.
- **Durability:** `lib/mongodb.ts` enforces `{ readConcern: { level: 'majority' }, writeConcern: { w: 'majority' }, readPreference: 'primary' }` on `session.withTransaction(...)` and `REQUIRE_DB_TRANSACTIONS=true` fails closed without a replica set.
