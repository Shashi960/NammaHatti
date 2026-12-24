# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Founder Demonstration & Private Field Testing Guide

This guide prepares NammaPete on an **isolated local development database (`nammapete_founder_demo`)** with MongoDB replica-set (`rs0`) transactions enabled, **assisted shopping and simulated purchase advances enabled only in the demo database**, and zero live payments or public deployment.

---

## 1. Windows PowerShell Startup Commands

Open **4 separate PowerShell terminals** (or run MongoDB + Worker in the background):

### Terminal 1: Start MongoDB Replica Set (`rs0` on port `27018`)
```powershell
if (!(Test-Path "C:\data\rs0_27018")) { New-Item -ItemType Directory -Force -Path "C:\data\rs0_27018" | Out-Null }
& "C:\Program Files\MongoDB\Server\8.3\bin\mongod.exe" --port 27018 --dbpath C:\data\rs0_27018 --replSet rs0 --bind_ip 127.0.0.1
```
*(First-time `rs0` initialization only, if never initiated before):*
```powershell
npx tsx -e "import mongoose from 'mongoose'; (async () => { const c = await mongoose.createConnection('mongodb://127.0.0.1:27018/admin?directConnection=true').asPromise(); await c.db.admin().command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27018' }] } }); await c.close(); })()"
```

### Terminal 2: Seed the Isolated Demo Database
```powershell
npm run seed:founder
```

### Terminal 3: Start the NammaPete Application
```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27018/nammapete_founder_demo?replicaSet=rs0"
$env:REQUIRE_DB_TRANSACTIONS = "true"
npm run build
npm run start
```
*(For hot-reload development instead of production build, replace `npm run build; npm run start` with `npm run dev`.)*

### Terminal 4: Start the Background Worker (`pilot-worker.ts`)
```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27018/nammapete_founder_demo?replicaSet=rs0"
npx tsx scripts/pilot-worker.ts
```
*(Or run a single immediate tick with `npx tsx scripts/pilot-worker.ts --once`.)*

---

## 2. Demo Credentials & Role-Specific URLs

All demo accounts share password: **`FounderDemo123!`**

| Role | Email (Username) | Password | Primary Dashboard URL |
| :--- | :--- | :--- | :--- |
| **Customer** | `customer@nammapete.demo` | `FounderDemo123!` | `/customer/home` & `/customer/request-anything` |
| **Shop Owner** | `shop@nammapete.demo` | `FounderDemo123!` | `/business/dashboard` & `/business/orders` |
| **Verified Delivery Partner** | `partner@nammapete.demo` | `FounderDemo123!` | `/partner/dashboard` & `/partner/assisted` |
| **Administrator** | `admin@nammapete.demo` | `FounderDemo123!` | `/admin/dashboard` & `/admin/assisted-shopping` |

### Seeded Demo Entities
- **4 Verified Shops** (all owned by `shop@nammapete.demo`):
  1. **Malnad Provisions & Groceries** (`groceries`, `SELF_MANAGED`) — Unpolished Sona Masoori Rice (₹75, with ₹15 product offer), Cold-Pressed Coconut Oil (₹160)
  2. **Coastal Spice & Bakery House** (`bakery`, `SELF_MANAGED`) — Palm Jaggery Block (₹90), Roasted Cashew Pack (₹220)
  3. **Karavali Electricals & Hardware** (`electrical`, `SELF_MANAGED`) — LED Bulb 9W Cool White (₹95), LED Bulb 12W Warm White (₹125)
  4. **Ganesh Auto Spares & Service (Assisted)** (`automobile`, `ASSISTED` with owner authorization) — Two-Wheeler Rear Brake Shoe Kit (₹185)
- **1 Unregistered Merchant Reference:** `Shree Durga Motor Winding & Spares` (`UM-DEMO-01`) — for testing assisted sourcing without a registered merchant account.
- **Verified Master Products & Variants:** `MP-DEMO-RICE-1KG`, `MP-DEMO-LED-9W`, `MP-DEMO-LED-12W`, `MP-DEMO-BRAKE-01`.
- **Simulated Assisted Shopping Budget:** Enabled **in this demo DB only** (`assistedShopping.enabled = true`, `allowUnregisteredMerchants = true`, ₹5,000 simulated daily advance limit, ₹2,000 per-task advance cap). Production defaults remain `false`.

---

## 3. Android Mobile Access & Camera / GPS / PWA Requirements

### Option A: Same Wi-Fi Network (`http://<PC-LAN-IP>:3000`)
1. Find your Windows PC's Wi-Fi IPv4 address (`ipconfig`, e.g., `192.168.1.45` or `192.168.56.1`).
2. Ensure Windows Firewall allows inbound TCP on port `3000` on your **Private** Wi-Fi profile.
3. On your Android phone (connected to the **same Wi-Fi**), open Chrome and visit `http://<PC-LAN-IP>:3000`.
4. **Important Browser Security Note:** Over plain `http://192.168.x.x:3000`, Android Chrome blocks **Geolocation (GPS)**, **`getUserMedia` live camera**, and **PWA "Install App"** because non-localhost HTTP is not a Secure Context (`<input type="file" capture="environment">` may still open the system camera on some Android builds, but GPS & PWA install require a Secure Context).

### Option B: Safe Local Secure Context via USB (`adb reverse` — Recommended for Full Camera, GPS & PWA)
1. Enable **USB Debugging** on your Android phone and connect via USB cable.
2. Run in PowerShell:
   ```powershell
   adb reverse tcp:3000 tcp:3000
   ```
3. On your Android phone, open Chrome and visit **`http://localhost:3000`**.
4. Chrome treats `http://localhost:3000` as a **Secure Context**, enabling **GPS location permission**, **Camera capture**, and **PWA installation** privately without exposing the app publicly.

---

## 4. Step-by-Step Founder Testing Procedures

### Scenario 1: Normal Marketplace Order
1. Sign in as `customer@nammapete.demo` at `/login`.
2. Go to `/customer/home`, set delivery location inside **Riverbank Colony** (`14.236, 74.482`), and add **LED Bulb 9W Cool White** (₹95) from **Karavali Electricals & Hardware** to Cart.
3. Proceed to Checkout (`/customer/cart`) and place order.
4. **Expected:** Order created in `PENDING` status; stock decrements atomically from `30` to `29`. First-order free delivery applies if this is Customer's first order; otherwise ₹35 standard delivery fee applies.

### Scenario 2: Multi-Shop Order (Compatible Journey Pricing)
1. Clear first-order promo (or place a second order) as `customer@nammapete.demo`.
2. Add **Cold-Pressed Coconut Oil** (₹160, Shop 1) + **Palm Jaggery Block** (₹90, Shop 2) to Cart.
3. Review quote at `/customer/cart` and place checkout.
4. **Expected:** One compatible checkout charges **one base delivery fee** (or ₹0 standard delivery above ₹100 threshold), split into 2 child shop orders linked by one `NP-*` parent checkout reference.

### Scenario 3: First-Order Free Delivery
1. On a fresh `seed:founder` DB, place Customer's very first checkout (even under ₹100, e.g., **LED Bulb 9W** ₹95).
2. **Expected:** Customer delivery fee = **₹0** (`FIRST_ORDER_FREE_DELIVERY`); platform absorbs the delivery subsidy while Partner compensation remains funded in `FinancialLedger`.

### Scenario 4: Unregistered Shop Purchase (Assisted Shopping)
1. Customer goes to `/customer/request-anything`, enters `"Hero Splendor Stator Coil"`, category `automobile`, qty `1`, and submits.
2. Admin signs in at `/admin/assisted-shopping`, clicks **Quote** on the request, selects unregistered merchant `Shree Durga Motor Winding & Spares` (`UM-DEMO-01`), sets unit price `₹450`, and sends quote.
3. Customer approves quote -> Partner accepts `ATSK-*` at `/partner/assisted` -> uploads receipt photo + actual spend `₹450` -> marks **Collected** -> enters Customer Delivery PIN.
4. **Expected:** `ShoppingRequest` transitions `SUBMITTED -> QUOTED -> READY_FOR_FULFILLMENT -> IN_FULFILLMENT -> COMPLETED`. Unregistered merchant never appears as a verified marketplace shop.

### Scenario 5: Multi-Item Custom Shopping List with Image Uploads
1. Customer goes to `/customer/request-anything`, adds 2+ items across different categories (e.g., `electrical` + `automobile`), fills dynamic category attributes (`wattage`, `part_number`), and uploads a JPEG/PNG photo via **Camera / Gallery Photo**.
2. **Expected:** Upload returns a compressed WebP (`<=1280px`) + `320px` thumbnail stored privately (`/api/uploads/...` requires auth), EXIF/GPS metadata stripped, and missing items create `MissingProductCandidate` records (`PENDING_REVIEW`) for Admin.

### Scenario 6: Mixed Listed & Unlisted Shopping Request
1. On `/customer/request-anything`, use **Add Existing Catalog Product** to search and add **Unpolished Sona Masoori Rice (1 kg)**, then click **Add Another Item** and add an unlisted item (`"Activa Clutch Cable"`). Submit.
2. **Expected:** Created `ShoppingRequest` has `requestType: 'MIXED'`. On quotation approval, the listed rice decrements registered `Product` stock atomically while the unlisted item goes into the partner's `AssistedTask` stop list.

### Scenario 7: Partial Quotation Approval
1. Admin quotes a 2-item request (`Item A` + `Item B`).
2. Customer unchecks `Item B` in **My Assisted Shopping Requests** and clicks **Approve Selected Items**.
3. **Expected:** `Item A` becomes `CUSTOMER_APPROVED`, `Item B` becomes `CUSTOMER_REJECTED`, and `AssistedTask` is created only for `Item A` with subtotal matching `Item A` alone.

### Scenario 8: Purchase Funding & Receipt Reconciliation
1. After Customer approves an assisted quote (`ATSK-*` created), Admin goes to `/admin/assisted-shopping` -> **Purchase Funding & Reconciliation**, enters `ATSK-*` and `₹500`, and clicks **Authorize Advance**.
2. **Expected Ledger Balances:**
   - `PURCHASE_ADVANCE_ISSUED`: DEBIT `PARTNER_ADVANCE_HELD` ₹500 / CREDIT `PLATFORM_CASH_CLEARING` ₹500 (does **not** use `SETTLEMENT_PAYOUT` or `PARTNER_PAYABLE`).
   - When settled at `₹450` (`SETTLE_RECEIPT` via API or reconciliation): `PURCHASE_ADVANCE_SETTLED` (₹450 `CUSTOMER_RECEIVABLE` DEBIT / `PARTNER_ADVANCE_HELD` CREDIT) + `PURCHASE_ADVANCE_RETURNED` (₹50 `PLATFORM_CASH_CLEARING` DEBIT / `PARTNER_ADVANCE_HELD` CREDIT). `PARTNER_ADVANCE_HELD` nets to **₹0**.

### Scenario 9: Two-Way Customer, Shop & Delivery Partner Calling
1. Assign Partner to an ordinary order (`TRAVELLER_ASSIGNED`) or assisted task (`IN_PROGRESS`).
2. Before pickup/collection:
   - Customer -> **Call Partner** (`/orders/[id]` or `/customer/request-anything`): **Allowed (200)**
   - Shop -> **Call Partner** (`/business/orders`): **Allowed (200)**
   - Partner -> **Call Shop** (`/partner/assisted`): **Allowed (200)**
   - Partner -> **Call Customer**: **Blocked (403 — hidden until pickup/collection)**
3. After pickup/collection: Partner -> **Call Customer** becomes **Allowed (200)**; Shop -> **Call Partner** is **Revoked (403)**.
4. After `COMPLETED` / `CANCELLED`: all participant calling endpoints return **403** (`Cache-Control: no-store`).

### Scenario 10: Pickup and Delivery PIN Verification
1. On an ordinary order, Shop marks `PREPARING -> READY_FOR_PICKUP`, Partner takes order, Shop verifies **Pickup PIN** at `/business/orders` (`Packages, QR & Pickup PIN`).
2. Partner navigates to Customer, enters Customer's 6-digit **Delivery PIN** (shown to Customer on `/orders/[id]`), and completes delivery.
3. **Expected:** Order transitions `COMPLETED`; partner delivery earnings are credited once in `FinancialLedger` (`ORDER_DELIVERY_EARNING`); Pickup/Delivery PINs are never exposed to unauthorized roles.

### Scenario 11: Cancellation, Expiration & Refund
1. **Customer Cancellation:** Before fulfillment, Customer cancels a `SUBMITTED` or `QUOTED` shopping request (or pre-pickup ordinary order). Status becomes `CANCELLED`; reserved stock/advances are released cleanly.
2. **Worker Expiration:** Run `npx tsx scripts/pilot-worker.ts --once` when a `QUOTED` request's `quotationExpiresAt` has passed or an uncollected `ACCEPTED` assisted task's deadline has passed.
3. **Expected:** Expired `QUOTED` request -> `EXPIRED`; expired uncollected `ACCEPTED` task -> `OPEN` (and **any task with a `COLLECTED` stop is NEVER released**).

---

## 5. Safe Demo Reset Command

To wipe and re-seed **only** the isolated demo database (`nammapete_founder_demo`), run:
```powershell
npm run seed:founder
```
Or to clear transactional collections cleanly without demo seed data (strictly refuses `NODE_ENV=production` or non-local/non-demo URIs):
```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27018/nammapete_founder_demo?replicaSet=rs0"
npm run reset:clean
```

---

## 6. Remaining Limitations
- **Simulated Payments & Purchase Funds:** No live payment gateway or real bank/UPI transfers are active; purchase advances are simulated ledger entries only.
- **Direct Phone Calling Privacy:** `tel:` links initiate ordinary carrier calls, which reveal the caller's actual phone number to the recipient; previously dialed/saved numbers cannot be remotely revoked.
- **Physical Device Checks (`FOUNDER ACTION REQUIRED`):** Live Android camera capture, native `tel:` dialer placement, and real-world Honnavara–Gunavante GPS/delivery field testing must be verified manually by the founder.
