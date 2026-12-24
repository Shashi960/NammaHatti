# NammaPete — Pilot Operations & Support Guide

## Pilot Targets (Planning Only)
- 5–10 verified shops, 5–10 verified partners, 20–30 initial customers, 300–500 reviewed catalog products, 50 controlled deliveries in Honnavara–Gunavante.

## Safety Controls (`/admin/settings`)
- Keep `customerOrderingEnabled = false` during shop-only onboarding; enable only after founder approval.
- Keep `urgentDeliveryEnabled` configurable; use `emergencyPause = true` immediately if an operational incident occurs.

## Support & Dispute Procedures (Privacy-Preserving)
Use configured support contacts & WhatsApp links (`NEXT_PUBLIC_SUPPORT_WHATSAPP`). Never add users to public WhatsApp groups or expose customer phone numbers/addresses.
- **Wrong / Missing / Damaged Product:** Log report on `/admin/disputes`, inspect custody trail (`CustodyEvent`), coordinate shop replacement or manual refund/ledger reversal.
- **Delayed Delivery / Partner Unavailable:** Inspect `/admin/delivery-operations`; expired 20-min reservations auto-reopen via `pilot-worker.ts`.
- **Incorrect Location / Payment Dispute:** Verify `COD` ledger & `AdminAction` logs on `/admin/finances`.
