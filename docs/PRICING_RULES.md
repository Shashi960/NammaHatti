# WayBasket Configurable Pricing, Promotions, Urgent Delivery & Tipping Rules (`PricingService`)

## 1. Versioned Business Rules (`BusinessRules`)
All delivery pricing, commissions, promo budgets, and tip options live in `BusinessRulesModel` with an auto-incremented `ruleVersion` (`PUT /api/admin/business-rules`, Admin-only, audited via `AdminAction`).
- Every checkout snapshots `pricingRuleVersion` and `pricingRuleSnapshot` onto each `Order` and `CheckoutSession`.
- Updating configuration affects **future quotes and checkouts only** and never alters historical order totals, earnings, or settlements.

## 2. Server-Authoritative Quote & Checkout Integrity (`POST /api/pricing/quote`, `POST /api/checkout`)
- Client-submitted product prices, weights, delivery fees, discounts, tips above cap, commissions, or earnings are ignored or rejected (`400`/`409`).
- All calculations execute in integer paise via `PricingService.calculateCheckoutQuote`.
- Straight-line Haversine distance is explicitly labeled as an estimate (`distanceIsEstimate`) when road distance routing is unavailable.
- No GST or tax line items are fabricated or collected without an approved tax policy.

## 3. Delivery Tiers
- **STANDARD:** Base fee (`baseDeliveryFee`, default `₹35`) + extra distance/weight fees. Eligible for route pooling and enabled delivery promotions.
- **EXPRESS:** Express base fee (`expressDeliveryFee`, default `₹70`) + extra distance/weight fees.
- **URGENT (Dedicated Non-Pooled Delivery):**
  - Raw distance fee clamped cleanly between `[urgentMinFee, urgentMaxFee]` (`toPaise`).
  - Pre-checkout verified partner coverage check: rejects `URGENT` with `400` unless at least one active, manually `VERIFIED` partner with `ADMIN_APPROVED` residential locality covers the customer's delivery destination within `min(7 km, radiusKm)`.
  - `isUrgentDedicated = true`, `allowRoutePooling = false`.
  - Excluded from all delivery promotions (`FIRST_ORDER_FREE_DELIVERY`, `FREE_DELIVERY_ABOVE_THRESHOLD`).
  - Enforced in `RouteMatchingService` so Urgent orders can only be accepted solo on an empty trip and can never be mixed with pooled orders.

## 4. Delivery Promotions (`STANDARD` Delivery Only)
1. **First-Order Free Standard Delivery (`firstOrderFreeDeliveryEnabled`):**
   - Controlled atomically inside `rs0` transaction by `PromotionRedemptionModel` unique partial index `uniq_first_order_promo_per_customer` (`customerId` + `promotionType = 'FIRST_ORDER_FREE_DELIVERY'` + `status = 'APPLIED'`).
   - Concurrent first-order submissions cannot double-redeem (`409`).
   - Full pre-pickup cancellation across a checkout session marks the redemption `RELEASED_ON_CANCEL` and decrements `promotionSpendPaise`, restoring first-order eligibility.
2. **Free Standard Delivery Above Threshold (`freeDeliveryAboveSubtotalEnabled`):**
   - Strictly `>` comparison on product subtotal alone (`qualifyingSubtotalPaise > toPaise(freeDeliveryThresholdRupees)`). E.g. at threshold `₹100`, a `₹100` cart + `₹20` tip stays `NONE`; `₹101` qualifies!
   - Optional delivery partner tips, delivery charges, and platform fees never count toward the qualifying product subtotal.
3. **Budget & Campaign Window Guard:** Enforces `promotionValidFrom`, `promotionValidUntil`, and atomic `promotionSpendPaise + subsidy <= toPaise(promotionBudgetRupees)` when budget > 0.
4. **Partner Protection:** When free delivery applies, `customerDeliveryFeePaise = 0`, `platformSubsidyPaise = originalDeliveryFeePaise`, and `travellerEarningsPaise` continues to calculate on `originalDeliveryFeePaise` so partners are never underpaid by platform promos.

## 5. Customer Tips (100% Partner-Allocated)
- Pre-checkout tips (`tipPaise` or `tipRupees`, bounded `₹0..₹5,000`) are split evenly across `k` stores in a multi-store checkout: `floor(tipPaise / k)` with `+1` paise remainder distributed sequentially to the first `tipPaise % k` stores (`EQUAL_SPLIT_REMAINDER_FIRST_N`), guaranteeing exact sum reconciliation (`sum === tipPaise`).
- Post-delivery optional tips (`POST /api/orders/[id]/tip`) may be added once on `DELIVERED`/`COMPLETED` orders via atomic check on `postDeliveryTipPaise` and posted as `POST_DELIVERY_TIP` to `PARTNER_TIP_PAYABLE`.
