# WayBasket — Founder Decisions Required Before Pilot Launch

1. **Initial Pilot Geography & Zones:** Confirm the exact pilot coordinates, radii (`km`), and whether `enforceServiceableZones` should start enabled on Day 1.
2. **Initial Commercial Rates:** Confirm `baseDeliveryFee`, `expressDeliveryFee`, `urgentMinFee`/`urgentMaxFee`, `shopCommissionPercent`, `travellerPayoutSharePercent`, and `promotionBudgetRupees` in `/admin/settings`.
3. **Launch Sequence:** Confirm whether to open **Shop & Partner Onboarding first** (`customerOrderingEnabled=false`) before enabling public customer ordering.
4. **Infrastructure Hosting & Budget Approval:** Approve provisioning of VPS/container host, MongoDB `rs0`, Redis, S3/R2 storage, HTTPS domain, and Google Maps API daily quota cap.
5. **Legal & Tax Counsel Engagement:** Approve legal review of the 4 draft agreements and GST/merchant compliance requirements.
6. **Deferred Phase 9 Stage C / Post-Pilot Roadmap (Out of Scope Now):** Live payment gateway (Razorpay/UPI), automated payouts, external KYC/DigiLocker adapter, and SMS/WhatsApp notifications remain frozen until post-pilot approval.
