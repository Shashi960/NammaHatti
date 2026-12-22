# NammaPete — Founder Decisions Required Before Pilot Launch

1. **Public Order Reference Prefix (`NP-XXXXX` vs `WB-XXXXX`):** Approve migrating newly generated public checkout references from `WB-XXXXX` to `NP-XXXXX` (historical `WB-XXXXX` orders and `waybasket:pkg:...` QR payloads remain 100% compatible).
2. **Production Domain & Trademark Review:** Approve final production domain name and legal trademark clearance before public launch.
3. **Initial Pilot Geography & Zones:** Confirm the exact pilot coordinates, radii (`km`), and whether `enforceServiceableZones` should start enabled on Day 1.
4. **Initial Commercial Rates:** Confirm `baseDeliveryFee`, `expressDeliveryFee`, `urgentMinFee`/`urgentMaxFee`, `shopCommissionPercent`, `travellerPayoutSharePercent`, and `promotionBudgetRupees` in `/admin/settings`.
5. **Launch Sequence:** Confirm whether to open **Shop & Partner Onboarding first** (`customerOrderingEnabled=false`) before enabling public customer ordering.
6. **Infrastructure Hosting & Budget Approval:** Approve provisioning of VPS/container host, MongoDB `rs0`, Redis, S3/R2 storage, HTTPS domain, and Google Maps API daily quota cap.
7. **Legal & Tax Counsel Engagement:** Approve legal review of the 4 draft agreements and GST/merchant compliance requirements.
8. **Deferred Post-Pilot Roadmap (Out of Scope Now):** Live payment gateway (Razorpay/UPI), automated payouts, external KYC/DigiLocker adapter, and SMS/WhatsApp notifications remain frozen until post-pilot approval.
