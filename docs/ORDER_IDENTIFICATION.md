# WayBasket — Public Order References, Packages & QR Labels (Phase 7)

**Last Updated:** 2026-12-22  
**Branch:** `feat/waybasket-tier1`  
**Core Files:** `lib/crypto.ts` · `lib/packageLabels.ts` · `lib/qrSvg.ts` · `models/CheckoutSession.ts` · `models/Order.ts` · `models/Package.ts` · `app/api/packages/lookup/route.ts`

---

## 1. Multi-Tier Identifier Hierarchy

Every multi-store customer checkout generates a clean, collision-safe identifier hierarchy while keeping internal MongoDB `_id` keys intact for transactional joins and legacy APIs:

| Level | Format / Field | Scope | Authorization Rule |
| :--- | :--- | :--- | :--- |
| **Parent Checkout** | `WB-XXXXX` (`CheckoutSession.checkoutCode`) | Customer checkout across `1..N` shops | Display reference only; **never grants API authorization** |
| **Child Shop Order** | `WB-XXXXX-01`, `WB-XXXXX-02` (`Order.shopOrderCode`) | Individual selling store's order inside a checkout | Customer (`customerId`), Shop (`authorizeBusinessStoreAccess`), Assigned Partner (`travellerId`), Admin |
| **Legacy Internal Order #** | `ORD-...` (`Order.orderNumber`) | Preserved for backward API & test compatibility | Existing order DTOs |
| **Physical Package ID** | `PK-XXXXXXXX` (`Package.packageId`) | Individual parcel (`1..20` per shop order, e.g., `Pkg 1 of 2`) | Owning Shop Owner, Assigned Operational Partner, Owning Customer, Admin |

- **Cryptographic Reference Generation (`allocateUniqueCheckoutReference`):** Uses `crypto.randomInt` over an unambiguous 32-character alphabet (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`), expands length (`5 -> 6 -> 7 -> 8` chars) automatically on collision, and enforces MongoDB partial unique index `uniq_checkout_code` on `CheckoutSession.checkoutCode` and sparse unique index on `Order.shopOrderCode`.
- **Historical Preservation:** Legacy orders without `checkoutCode`, `shopOrderCode`, or `Package` docs are safely backfilled via Migration `007` and runtime `ensurePackagesForOrder()`.

---

## 2. Multi-Package Support & Printable QR Labels

- Shops prepare orders via `POST /api/business/orders/[id]/packages` (`MARK_PACKED`, `MARK_READY`, and `SPLIT_PACKAGES` for `1..20` parcels before assignment/pickup).
- Each parcel carries independent `sequenceNumber` / `totalOrderPackages`, `weightKg`, `custodyState`, scoped `Pickup PIN`, and scoped `Delivery PIN`.
- **Offline QR Code Generator (`lib/qrSvg.ts`):** Pure TypeScript ISO/IEC 18004 QR Version 3-M (`29x29` matrix + Reed-Solomon ECC) rendering offline crisp SVGs in both Node.js and browser components (`components/packages/PackageLabelModal.tsx`).
- **QR Payload Privacy (`lib/packageLabels.ts`):**
  - QR encodes **ONLY** `waybasket:pkg:<packageId>`.
  - Labels show: WayBasket branding, `PKG seq of total`, `packageId`, `shopOrderCode`, `checkoutCode`, `shopName`, `weightKg`, `itemCount`, and coarse `destinationLocality` (`city`, `postalCode`).
  - Labels **strictly exclude**: Pickup PINs, Delivery PINs, customer phone numbers, full customer names, street addresses, and exact coordinates.
- **Authenticated Lookup (`GET /api/packages/lookup?packageId=...`):** Requires active session cookie, checks active role (`CUSTOMER` / `SHOP` / `TRAVELLER` / `ADMIN`), verifies ownership/assignment, and returns the role-strict DTO (`403` otherwise). Scanning a QR code never bypasses authentication or ownership.
