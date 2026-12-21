# WayBasket — Multi-Store Management & Shop Onboarding (Phase 3)

**Updated:** 2026-12-21  
**Branch:** `feat/waybasket-tier1`

WayBasket Business supports **one-to-many store ownership**: an authorized business owner (`activeRole === 'SHOP'`) can register, verify, and operate multiple independent physical stores under one account.

---

## 1. Authoritative Ownership Model (`Shop.ownerId`)

- Every store (`ShopModel`) carries `ownerId: string` indexed via `{ ownerId: 1, createdAt: -1 }` and `{ ownerId: 1, verificationStatus: 1 }`.
- Operational reliance on `User.shopId` and `JWT.shopId` has been removed across authentication, store APIs, products, inventory, and orders:
  - Old session JWTs that still include a legacy `shopId` field authenticate safely against `userId` + DB `roles`/`activeRole`/`status`, **ignore** `tokenSession.shopId`, and never elevate access to unowned stores.
- **Request Spoofing Defense (`lib/storeAuth.ts`):**
  - `authorizeBusinessStoreAccess()` inspects path params, query string (`?storeId=` / `?shopId=`), request headers (`x-store-id` / `x-shop-id`), and JSON/multipart payloads (`storeId` / `shopId`).
  - Any spoofed, conflicting, malformed, or foreign `storeId` is rejected server-side (`400` or `403`).
  - The header **Store Switcher** (`BusinessStoreContext`) selects the UI context only and never bypasses server authorization.

---

## 2. Store Onboarding & Independent Verification

1. **Multi-Store Registration (`/business/stores/new` & `POST /api/business/stores`):**
   - Owners can register any number of stores with category, contact details, hours, minimum order amount, optional registration reference (`businessRegistrationNumber`), map coordinates/manual address, and shopfront photos.
   - Every newly created store starts in `PENDING` verification (`rating: null`, `reviewCount: 0`), ignoring any spoofed payload status.
   - Approving Store A via `/api/admin/verify-shop` **never** approves Store B.
2. **Pending vs Approved Capabilities:**
   - **Pending stores** can complete their profile, upload shopfront photos, add/edit draft products, set initial inventory, and view verification status—while remaining hidden from public discovery and checkout.
   - **Approved (`VERIFIED`) stores** lock sensitive identity & location fields (`ownerId`, `businessName`, `contactName`, `category`, `address`, `location`, `businessRegistrationNumber`) server-side (`403`) until Phase 4 staged re-review is introduced, displaying support contact guidance in `/business/stores/edit`. Operational hours, minimum order, phone, email, description, and photos remain editable.

---

## 3. Store-Scoped Catalog, Inventory & Orders

- **Products (`/business/products` & `/api/products*`):**
  - Add, edit, upload images, configure prices/discounts, SKU, package weight & dimensions (`lengthCm`, `widthCm`, `heightCm`), stock, and archive status (`isArchived`).
  - Deleting a product referenced by any historical order softly archives it (`isArchived: true`, `availability: 'UNAVAILABLE'`) rather than deleting records, preserving order-time snapshots.
- **Inventory (`/business/inventory`):**
  - Displays live **Current Stock**, **Reserved Stock** (real aggregation of active `InventoryReservation` records), **Available Stock**, **Low-Stock** (`<= 3`), and **Out-of-Stock** states per selected store.
- **Orders (`/business/orders` & `/api/orders*`):**
  - Store-scoped queue displaying only `deliveryLocation` locality (`city`, `district`, `state`, `postalCode`, `country`). `toShopOrderDTO()` excludes customer phone numbers, exact street addresses, landmarks, GPS coordinates, and delivery OTPs.

---

## 4. Safe Image Uploads (`/api/uploads` & `/api/uploads/[filename]`)

- Validates authentic **binary magic bytes** (PNG, JPEG, WebP only), rejecting disguised HTML/PHP/SVG files even with image extensions.
- Enforces `2 MB` size limit (`413` on oversized files) and rate limits upload requests.
- Requires authenticated `SHOP` ownership of the target `storeId` (`403` for another owner's store).
- Generates cryptographically random 32-char hex filenames (`crypto.randomBytes(16)`), ignoring client filenames.
- Stores uploads in local dev storage outside `app/` and `public/` (`storage/uploads/`) served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`, explicitly refusing unconfigured production disk writes (`501`) until Phase 9 S3/R2 integration.

---

## 5. Customer Role Applications (`POST /api/auth/apply-role`)

- From `/customer/profile`, customers can submit:
  - **Become a Shop Owner:** Adds `'SHOP'` role and creates their first store strictly in `PENDING` state.
  - **Become a Delivery Partner:** Adds `'TRAVELLER'` role and initializes KYC + locality verification in `PENDING` state.
- Role ownership never grants verified capability: shop visibility stays gated on store `VERIFIED` status and commuter delivery pooling stays gated on verified KYC & locality (`403`). `ADMIN` cannot be granted via role applications.
