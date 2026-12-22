# WayBasket Manual Settlement Management Workflow

## 1. Strict Pilot Boundaries (No Live Payouts or Stored-Value Wallets)
WayBasket does **not** run live bank/UPI APIs, automatic wallet withdrawals, or stored-value wallets, and never collects raw bank account numbers, IFSC codes, UPI PINs, or card credentials (`AGENTS.md` + Privacy policy). Every settlement batch is an audited administrative record of a real offline/manual payout.

## 2. State Machine & Endpoints
- `PENDING_SETTLEMENT` -> `UNDER_REVIEW` -> `APPROVED` -> `PAID` (or `FAILED`) -> `REVERSED` (only from `PAID`).
- **Create Batch (`POST /api/admin/settlements`):**
  - Verifies admin role, CSRF origin, and recipient (`SHOP` or `PARTNER`).
  - Acquires an atomic concurrency sequence lock (`$inc: { settlementConcurrencySeq: 1 }`) on the parent `Shop` / `User` document inside the `rs0` MongoDB transaction so concurrent settlement creations competing for the same balance are serialized under snapshot isolation and the second request fails cleanly with `409 Conflict`.
  - Validates `amountPaise <= eligibleBalancePaise` (`ledgerPayable - activePendingReserved`).
- **Transition Batch (`POST|PATCH /api/admin/settlements/[id]`):**
  - Enforces valid state transitions (`409` on skipped or duplicate steps).
  - `MARK_PAID` requires `APPROVED` status, re-checks live `ledgerPayable >= amountPaise`, requires a mandatory non-empty manual `externalReference` (bank UTR / UPI receipt / voucher ID), posts `SETTLEMENT_PAYOUT` (`SETTLE:<id>`), and records an immutable `AdminAction`.
  - `REVERSE` transitions `PAID -> REVERSED` atomically and posts a balanced compensating `MANUAL_ADJUSTMENT` entry restoring `SHOP_PAYABLE` / `PARTNER_PAYABLE`.
