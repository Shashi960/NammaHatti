# WayBasket — Dual PIN Security, Key Separation & Rotation (Phase 7)

**Last Updated:** 2026-12-22  
**Branch:** `feat/waybasket-tier1`  
**Core Files:** `lib/config.ts` · `lib/crypto.ts` · `app/api/business/packages/[packageId]/verify-pickup/route.ts` · `app/api/partner/packages/[packageId]/verify-delivery/route.ts` · `app/api/orders/[id]/verify-otp/route.ts`

---

## 1. Key Management & Domain Separation

- **Dedicated Secret (`PIN_SECRET`):**
  - Production runtime (`NODE_ENV=production` excluding `phase-production-build`) **fails closed** on startup/use if `PIN_SECRET` is missing, shorter than 32 characters, matches any insecure placeholder, or equals `JWT_SECRET`.
- **Zero-Downtime Key Rotation (`PIN_SECRET_PREVIOUS`):**
  - Comma-separated retired `PIN_SECRET` values (`>= 32` chars) are accepted read-only for HMAC verification and AES-256-GCM decryption during staged key rollover. New PINs always encrypt and HMAC under active `PIN_SECRET`.
- **Strict Purpose Derivation (`derivePinKey`):**
  - Separate SHA-256 HMAC keys are derived per purpose:
    - `waybasket-pin:PICKUP:hmac:v1` / `waybasket-pin:PICKUP:aes:v1`
    - `waybasket-pin:DELIVERY:hmac:v1` / `waybasket-pin:DELIVERY:aes:v1`
  - **Scoped Context Binding:** Pickup PIN HMAC binds `PICKUP:${packageId}:${assignmentNonce}`; Delivery PIN HMAC binds `DELIVERY:${packageId}:${orderId}`. Cross-domain reuse (e.g., entering a Delivery PIN at Pickup or a Pickup PIN at Delivery, or re-using a PIN from another package/order) mathematically fails verification.

---

## 2. PIN Visibility & Confidentiality Matrix

| Credential | Customer (Owner) | Selling Shop Owner | Assigned Partner | Admin |
| :--- | :---: | :---: | :---: | :---: |
| **Pickup PIN** (6 digits) | Never shown | Never shown via API (enters in person at pickup) | Shown **only** for own active `ASSIGNED` parcel | **Strictly redacted** |
| **Delivery PIN** (6 digits) | Shown **only** on own order before delivery | Never shown | Never shown (enters in person at drop-off) | **Strictly redacted** |

- **Assignment Rotation Invalidation:** On route assignment or reassignment (`assignPickupPinsToOrderPackages` / `invalidateOrderPickupPins` / Admin `REISSUE_PICKUP_PIN`), `assignmentNonce` is regenerated with `crypto.randomBytes(12)` and prior PIN fields are overwritten or unset immediately.

---

## 3. Anti-Brute-Force, Expiry & Single-Use Atomicity

- Random generation via `crypto.randomInt(100000, 1000000)` (`100000`–`999999`).
- Constant-time HMAC comparison (`crypto.timingSafeEqual`).
- Per-package attempt counters (`maxAttempts = 5`) with 30-minute lock (`429`) + per-IP/user endpoint sliding rate limits (`15 / 15m`) + explicit expiration (`pickupPinExpiresAt`: 48h, `deliveryPinExpiresAt`: 72h).
- Single-use conditional `findOneAndUpdate` inside MongoDB `rs0` transactions (`pickupPinVerifiedAt: null` / `deliveryPinVerifiedAt: null`) unsets encrypted PIN ciphertexts upon successful verification and blocks concurrent double-submission and replay (`409 Conflict`).
- **Legacy Plaintext Removal (`MED-06` Resolved):** Following Migration `007`, both `lib/dto.ts` (`resolveOrderOtpForAuthorizedRole`) and `app/api/orders/[id]/verify-otp/route.ts` have had all legacy plaintext `order.deliveryOtp` read/verify fallbacks removed.
