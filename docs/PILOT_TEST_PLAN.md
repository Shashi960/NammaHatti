# WayBasket — Controlled Pilot End-to-End Test Plan

Separates **automated verification** (executed against MongoDB `rs0` + production `next start`) from **manual real-device and physical delivery testing** (must be executed physically by the pilot team before commercial rollout; **never** mark physical steps as passed without real-world execution).

| # | Pilot Scenario | Automated Coverage | Manual Physical / Real-Device Verification Required |
| :-: | :--- | :--- | :--- |
| 1 | New customer first-order free delivery | `test-phase8-finance.ts` `[2]`, `test-phase9a-readiness.ts` `[16]` | Verify customer UI cart & order receipt on Android Chrome + iOS Safari |
| 2 | Standard order above ₹100 (strict `> ₹100`) | `test-runner.ts` `[9]`, `test-phase8-finance.ts` `[2]` | Verify live cart quote transitions cleanly at ₹100 vs ₹101 |
| 3 | Paid standard order `<= ₹100` | `test-phase9c-pilot.ts` `[4]` | Verify customer sees clear delivery fee breakdown before confirming |
| 4 | Urgent dedicated delivery (`₹50–₹100`, non-pooled) | `test-runner.ts` `[9]`, `test-phase8-finance.ts` `[3]` | Test urgent acceptance & dedicated handover on real mobile devices |
| 5 | Multi-store checkout | `test-api-security.ts` `[2]`, `test-browser-roles.ts` `[7]` | Confirm shop-wise split orders (`WB-XXXXX-01`, `-02`) appear independently |
| 6 | Multiple customers sharing a destination | `test-phase6-pooling.ts` `[2]` | Confirm partner destination group merges compatible orders |
| 7 | Multiple pickup shops | `test-phase6-pooling.ts` `[2],[3]` | Physical pickup across 2 real shops on one commuter trip |
| 8 | Delivery partner capacity limits | `test-phase6-pooling.ts` `[3]`, `test-browser-roles.ts` `[9]` | Verify partner weight/package cap blocks overloaded selections |
| 9 | Concurrent assignment attempts | `test-phase6-pooling.ts` `[3]`, `test-api-security.ts` `[3]` | Two real partner phones tapping Accept simultaneously |
| 10 | Partner GPS sharing (consent-based) | `test-phase6-pooling.ts` `[4]` | Verify live location updates on Shop Orders while moving & stops after pickup |
| 11 | Correct & incorrect Pickup PIN | `test-phase7-custody.ts` `[3],[4]` | Physical shopkeeper enters partner's 6-digit Pickup PIN at counter |
| 12 | Multiple packages per order (`1..N`) | `test-phase7-custody.ts` `[5]` | Print QR labels (`PK-...`), scan/lookup, and verify multi-package completion |
| 13 | Correct & incorrect Delivery PIN | `test-phase7-custody.ts` `[5]` | Physical handover at customer doorstep using customer's 6-digit Delivery PIN |
| 14 | COD collection & reconciliation | `test-phase8-finance.ts` `[6]` | Record real cash collected & verify Admin `/admin/cod` remittance marking |
| 15 | Customer tips (pre-checkout & post-delivery, 0% comm.) | `test-phase8-finance.ts` `[4]` | Verify tip shows separately on Partner `/partner/earnings` |
| 16 | Partner earnings | `test-phase8-finance.ts` `[5]` | Confirm earnings accrue only after Delivery PIN verification |
| 17 | Shop settlement | `test-phase8-finance.ts` `[7]` | Record manual bank/UPI settlement reference & verify balance deduction |
| 18 | Cancellation before pickup | `test-api-security.ts` `[2]`, `test-phase6-pooling.ts` `[5]` | Verify stock & trip capacity restore cleanly |
| 19 | Failed delivery | `test-phase7-custody.ts` `[6]` | Rehearse `FLAG_FAILED_DELIVERY` custody event by Admin |
| 20 | Damaged or lost package | `test-phase7-custody.ts` `[6]` | Verify `MARK_DAMAGED` / `MARK_LOST` excludes normal delivery earnings |
| 21 | Partner suspension during active delivery | `test-phase4b-partners.ts` `[4]`, `test-phase7-custody.ts` `[6]` | Verify suspended partner is locked out & admin resolves flagged parcels |
| 22 | Shop suspension | `test-phase4-shops.ts` `[4]` | Confirm suspended store disappears from customer discovery immediately |
| 23 | Product requests & shop offers | `test-phase9b-stageb.ts` `[5]-[10]` | Customer posts request -> Shop offers -> Cart checkout end-to-end |
| 24 | Recurring commute activation | `test-phase9b-stageb.ts` `[1]-[4]` | Partner creates template -> activates one trip -> checks matches |
| 25 | Internet interruption during delivery | `test-phase9b-stageb.ts` `[14],[15]` | Enable Airplane mode on phone -> confirm offline banner & no silent queuing |
| 26 | GPS permission denial | `test-browser-roles.ts` `[7]` | Deny browser location prompt -> verify manual address/map pin works |
| 27 | Expired sessions | `test-phase9c-pilot.ts` `[5]` | Confirm expired cookie redirects cleanly to `/login` |
| 28 | Duplicate checkout submission | `test-phase9c-pilot.ts` `[6]`, `test-api-security.ts` `[2]` | Rapid double-tap Pay/Place Order on slow network |
| 29 | Database & Redis failure recovery | `test-phase9a-readiness.ts` `[8c],[9]` | Simulate Redis restart + run `/api/health/ready` & isolated DB restore |
| 30 | Unauthorized access attempts | `test-tier1-acceptance.ts`, `test-phase9c-pilot.ts` `[7]` | Verify cross-role URLs & APIs return `403`/`401` |
