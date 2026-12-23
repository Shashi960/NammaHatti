# NammaPete — Concurrency & Race Protection Report

Verified in `scripts/test-phase10-qa.ts` (`npm run test:concurrency`):
- **Last-Item Stock Race:** Two concurrent checkouts for 1 remaining unit -> 1 winner (`200`), 1 rejected (`409`/`400`), `stock === 0`.
- **Simultaneous Duplicate Checkout:** Two concurrent `POST /api/checkout` calls with the same `idempotencyKey` -> both return `200`, 1 `CheckoutSession` created, stock decremented once.
- **Concurrent Partner Assignment:** Two verified partners concurrently accepting the same order -> 1 winner, 1 rejected.
- **Concurrent Admin Pricing Updates:** Stale `expectedRuleVersion` returns `409 Conflict`.
