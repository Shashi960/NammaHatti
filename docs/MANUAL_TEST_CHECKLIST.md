# WayBasket — Manual Real-Device & Physical Delivery Checklist

**Status:** **NOT YET EXECUTED PHYSICALLY.** Do not mark items complete until executed on real mobile devices with real local participants during the controlled pilot rehearsal.

## 1. Mobile Device & PWA Checks (Android Chrome + iOS Safari)
- [ ] Install WayBasket PWA to Home Screen from `/customer/home` and `/partner/home`.
- [ ] Verify standalone launch (no address bar) and crisp `192x192` / `512x512` icons.
- [ ] Switch language `EN` <-> `ಕನ್ನಡ` and verify Kannada rendering across all 4 role menus.
- [ ] Deny GPS permission intentionally -> verify manual locality search & map pin work cleanly.
- [ ] Toggle Airplane Mode during checkout/PIN entry -> verify offline banner appears and offline mutations fail cleanly (`503`) without queuing.

## 2. Physical Shop & Partner Handover Rehearsal
- [ ] Admin manually verifies 1 pilot store (checklist + consent) and 1 pilot partner (live/in-person ID, contact, 18+, locality centroid <= 7 km).
- [ ] Customer places 2-shop order + 1 product request offer; verifies `WB-XXXXX-01` / `-02` and 6-digit Delivery PINs.
- [ ] Shop prints QR label (`PK-...`), partner scans/looks up package, shop enters partner's 6-digit Pickup PIN (`PICKED_UP`).
- [ ] Partner taps **Go to Shop** and **Navigate to Customer**, delivers physically, enters customer's 6-digit Delivery PIN (`DELIVERED`), and records COD cash collected.
- [ ] Admin reconciles COD (`MARK_REMITTED`) and logs manual settlement reference in `/admin/finances`.
