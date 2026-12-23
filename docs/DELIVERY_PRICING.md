# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Delivery Pricing Architecture

## 1. Checkout-Level Pricing Principle
- One compatible customer checkout incurs **one base delivery charge** (`pricingBasis: 'PER_CHECKOUT_JOURNEY'`), never multiplied unconditionally by the number of shops.
- Multi-shop journeys (`evaluateMultiShopJourney`) compute pickup chain distance across compatible shops (`<= 10 km` spread for `STANDARD`/`EXPRESS`, `<= 5 km` for `URGENT`) and charge one distance-slab fee.
- When shops are genuinely incompatible (`> 10 km` apart), separate journeys are priced transparently with a customer-facing explanation before checkout confirmation.
- Straight-line / Haversine fallback distances are explicitly labeled as estimates (`isDistanceEstimate: true`).

## 2. Distance Slabs (Initial Founder Demo Configuration)
| Distance | Standard Pooled | Fast Priority | Urgent Dedicated |
|---|---:|---:|---:|
| 0–2 km | ₹10 | ₹20 | ₹50 |
| Above 2–5 km | ₹15 | ₹35 | ₹60 |
| Above 5–7 km | ₹20 | ₹45 | ₹80 |
| Above 7–10 km | ₹25 | ₹50 | ₹100 |
| Above 10–15 km | ₹35 | Admin configured | Custom quote / Unavailable |
| Above 15 km | Admin configured | Subject to availability | Custom quote / Unavailable |

## 3. Multi-Store Integer-Paise Allocation & Rounding
- `allocateIntegerPaise(totalPaise, weights)` uses proportional floor + largest-remainder distribution so child `Order` allocations always sum to the exact parent `CheckoutSession` integer paise total with zero drift.
- Historical confirmed orders retain their `pricingRuleVersion` and `pricingRuleSnapshot`.
