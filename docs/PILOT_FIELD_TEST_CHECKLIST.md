# NammaPete — Pilot Field Test Checklist (Founder-Led Mobile & Physical Testing)

> **Status Note:** Browser automation has verified desktop (`1280x850`) and mobile (`390x844`) layouts on Chromium. Physical device testing on real mobile networks in Honnavara–Gunavante is **FOUNDER ACTION REQUIRED / PENDING**.

## Device Coverage
- [ ] **Android Chrome (Physical Device):** Registration, GPS permission grant & denial fallback, Kannada UI, checkout, delivery PIN. *(Pending founder field test)*
- [ ] **Android Installed PWA:** Add to Home Screen, launch standalone, verify private API routes are not cached offline. *(Pending founder field test)*
- [ ] **iOS Safari (If Available):** Layout, touch targets, Kannada font (`Noto Sans Kannada`), checkout. *(Pending / Unavailable if no iOS test device)*

## Physical Field Scenarios
- [ ] Weak 3G/4G network during checkout (verify duplicate click cannot create duplicate order via `idempotencyKey`).
- [ ] Weak network during Pickup PIN & Delivery PIN entry.
- [ ] Real GPS navigation from partner phone to Shop and from Shop to Customer in Honnavara–Gunavante.
- [ ] Physical COD cash collection & manual settlement reconciliation.
