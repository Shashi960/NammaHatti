# WayBasket — Administrator Operations Guide

1. **Provisioning & Security:** Admin accounts are provisioned strictly via `npm run create-admin` (never public registration). Admin sessions are isolated from marketplace role switching.
2. **Shop & Partner Verification (`/admin/verification`, `/admin/shops`, `/admin/commuters`):**
   - Inspect store details, shopfront photos, map coordinates, and `pendingChanges` updates; record reasons on every rejection, additional-info request, suspension, or reinstatement.
   - Complete all mandatory manual partner checks (in-person or live unrecorded video identity check, contact call/visit, age 18+, residential locality centroid `<= 7 km`, vehicle check) before approving partners. Never retain Aadhaar/DL/RC numbers or ID scans.
3. **Pilot Mode & Pricing Controls (`/admin/settings`):**
   - Toggle `customerOrderingEnabled`, `shopOnboardingEnabled`, `partnerOnboardingEnabled`, `urgentDeliveryEnabled`, `emergencyOrderingPause`, `enforceServiceableZones`, promotion budgets, and support contact info. Updates create a new `ruleVersion` without altering historical orders.
4. **Order Custody, COD & Settlements (`/admin/orders`, `/admin/finances`, `/admin/risk-alerts`):**
   - Resolve custody exceptions (`FLAG_FAILED_DELIVERY`, `MARK_DAMAGED`, `MARK_LOST`, `REISSUE_PICKUP_PIN`, `REISSUE_DELIVERY_PIN`) with mandatory audit reasons (raw PINs remain redacted).
   - Reconcile COD remittances (`MARK_REMITTED`, `RECONCILE`) before releasing unpaid COD tips or recording manual bank/UPI settlements (`MARK_PAID`).
   - Run risk scans (`/admin/risk-alerts`) and review customer/shop reports (`/admin/disputes`).
