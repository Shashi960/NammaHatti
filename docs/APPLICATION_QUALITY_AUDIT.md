# NammaPete — Application Quality Audit (Phase 10 Stage A)

**Baseline Commit:** `d4474dd` (`checkpoint-nammapete-pricing`)  
**Branch:** `feat/nammapete-phase10-qa`

---

## 1. Classification Summary
| Severity | Finding | Evidence & Location | Resolution Plan |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | None found in existing auth/checkout/ledger core | `test:api` (40/40), `test:tier1` (7/7), `test:pricing` (12/12) pass | Preserve & add `test:acid` / `test:concurrency` |
| **HIGH** | `session.withTransaction` lacked explicit `readConcern: majority` / `writeConcern: majority`; `CheckoutSessionModel.exists` in `allocateUniqueCheckoutReference` omitted `.session(dbSession)` | `lib/mongodb.ts:111`, `app/api/checkout/route.ts:443` | Enforce majority read/write concern & pass `.session(dbSession)` (Stage B) |
| **HIGH** | Concurrent identical `idempotencyKey` POST `/api/checkout` racing past the pre-check could surface `11000` instead of replaying committed session | `app/api/checkout/route.ts:99-121` | Catch `11000` on `(customerId, idempotencyKey)` and replay committed session (Stage B) |
| **MEDIUM** | 85 ESLint warnings (unused imports/vars, unused `eslint-disable` directives) | `npm run lint` baseline | Clean safe unused imports/directives without weakening rules (Stage D) |
| **MEDIUM** | Compound read-path index coverage for `Order` (`shopId + orderStatus + createdAt`, `travellerId + orderStatus`), `Product` (`shopId + isArchived + isAvailable`), `Notification` (`userId + isRead + createdAt`) | `models/Order.ts`, `models/Product.ts`, `models/Notification.ts` | Verify & add missing compound indexes + benchmark latency (Stage C) |
| **LOW** | `evaluateMultiShopJourney()` uses straight-line spread thresholds (`10 km` / `5 km`) when road routing is unavailable | `services/PricingService.ts` | Explicitly labeled `isDistanceEstimate: true`; document road-routing readiness |
