# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Commercial Pricing Configuration

All commercial charges are administrator-controlled, versioned (`ruleVersion`), concurrency-protected (`expectedRuleVersion` -> `409 Conflict`), and append-only audited (`PricingAuditLog`).

| Fee Type | Initial Founder Demo State | Modes & Controls |
| :--- | :--- | :--- |
| **Customer Platform Fee** | Disabled | `FIXED` or `PERCENT`, `minPaise`, `maxPaise` cap |
| **Additional Shop Pickup Fee** | Disabled | Fixed per extra compatible pickup + `maxAdditionalPickupPaise` |
| **Shop Commission** | Disabled | `PERCENT` or `FIXED` global default + per-store `storeOverrides` (deducted from shop settlement) |
| **Packaging Fee** | Disabled | Global default + per-shop `shopOverrides` |
| **Small-Order Fee** | Disabled | Triggered when `qualifyingSubtotalPaise < minSubtotalPaise` |
| **Future Additional Fees** | Empty (`[]`) | Validated extensible array with `effectiveFrom` |
| **Taxes** | Disabled | Not enabled without approved tax policy |
