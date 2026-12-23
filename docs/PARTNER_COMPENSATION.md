# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Independent Delivery Partner Compensation & Tips

- **Independent Calculation (`partnerCompensation`):** When `partnerCompensation.enabled` is `true`, partner earnings are calculated from `baseJourneyPayPaise`, `perDeliveryPayPaise`, `additionalPickupPayPaise`, `perKmPayPaise`, `perExtraKgPayPaise`, and `expressBonusPaise` / `urgentBasePayPaise`, completely independent of customer delivery discounts.
- **Promotion Subsidy Protection:** Free customer delivery (`FIRST_ORDER_FREE_DELIVERY` or `FREE_DELIVERY_ABOVE_THRESHOLD`) never reduces partner earnings; the platform records the subsidy in `PLATFORM_PROMO_SUBSIDY` in `FinancialLedger`.
- **Voluntary Tips:** `100%` of pre-checkout and post-delivery tips go to the assigned partner (`0%` platform commission), never count toward free-delivery thresholds, and are only settlement-eligible after payment/COD collection.
