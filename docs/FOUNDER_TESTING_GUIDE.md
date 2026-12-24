# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Founder End-to-End Testing Guide

> **Scope & Safety Notice:** This guide uses an isolated local development database (`nammapete_founder_demo`) on MongoDB replica set `rs0`. All demo credentials below are strictly for local development and founder testing — **never** use them in production.

---

## 1. Windows PowerShell Startup Commands (MongoDB `rs0` + App)

### Step A — Start MongoDB `rs0` (Terminal 1)
If `rs0` is not already running, start `mongod.exe` on port `27018`:
```powershell
New-Item -ItemType Directory -Force -Path "C:\data\nammapete-rs0" | Out-Null
& "C:\Program Files\MongoDB\Server\8.3\bin\mongod.exe" --replSet rs0 --port 27018 --bind_ip 127.0.0.1 --dbpath "C:\data\nammapete-rs0"
```
*(First time only, in another terminal, initialize the replica set:)*
```powershell
mongosh --port 27018 --eval "rs.initiate({_id:'rs0', members:[{_id:0, host:'127.0.0.1:27018'}]})"
```

### Step B — Seed the Isolated Founder Demo Database (Terminal 2)
```powershell
cd C:\NammaMart
npm run seed:founder
```

### Step C — Start NammaPete Against `nammapete_founder_demo`
```powershell
$env:MONGODB_URI="mongodb://127.0.0.1:27018/nammapete_founder_demo?replicaSet=rs0"
$env:REQUIRE_DB_TRANSACTIONS="true"
$env:ALLOW_HTTP_LOCAL="true"
$env:ALLOW_LOCAL_UPLOADS="true"
npm run dev
```
Open **http://localhost:3000** in your desktop browser.

---

## 2. Testing from an Actual Mobile Device (Private Wi-Fi)

1. Connect your PC and mobile phone to the **same private Wi-Fi network**.
2. Find your PC's Wi-Fi IPv4 address in PowerShell:
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -like "*Wi-Fi*" -or $_.InterfaceAlias -like "*WiFi*" } | Select-Object InterfaceAlias, IPAddress
   ```
3. If Windows Firewall blocks incoming port `3000` on your Private Wi-Fi profile, allow it in an elevated PowerShell:
   ```powershell
   New-NetFirewallRule -DisplayName "NammaPete Local Dev 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
   ```
4. On your phone browser, open **`http://<YOUR_WIFI_IP>:3000`** (for example `http://192.168.0.6:3000`).
5. **Note on Mobile GPS & PWA Install:** Modern mobile browsers restrict `navigator.geolocation` and Service Worker / PWA install prompts to HTTPS (or `localhost`). On plain HTTP LAN (`http://<IP>:3000`), use the **Search / Map Pin** picker for location selection; test PWA install & GPS on `localhost` or via a private HTTPS tunnel when needed.

---

## 3. Isolated Development Accounts (`Password: FounderDemo123!`)

| Role | Email | Notes |
| :--- | :--- | :--- |
| **Administrator** | `admin@nammapete.demo` | Isolated admin console (`/admin/dashboard`) |
| **Shop Owner** | `shop@nammapete.demo` | Owns 2 verified stores in `Town Center` & `Junction Cross` |
| **Delivery Partner** | `partner@nammapete.demo` | Verified partner (`Riverbank Colony`, 5 km radius) + 1 scheduled trip |
| **Customer** | `customer@nammapete.demo` | Fresh customer (`0` prior orders — eligible for first-order free delivery) |

---

## 4. Step-by-Step End-to-End Testing Scenarios

### 1. Customer Registration
- Sign out or open an Incognito window → `/register`.
- Register a new Customer (`CUSTOMER`) and accept Draft Terms & Privacy.
- **Expected:** Redirects to `/customer/dashboard` with NammaPete branding and English/Kannada language switcher. Admin role is never selectable.

### 2. Shop Registration & Admin Verification
- Log in as `shop@nammapete.demo` → `/business/stores/new` → create a 3rd store (starts in `DRAFT`), submit with consent → moves to `PENDING_VERIFICATION`.
- Log in as `admin@nammapete.demo` → `/admin/verification` → inspect store, record verification checks, and **Approve**.
- **Expected:** Store becomes `VERIFIED` and appears in public search; other pending stores remain hidden until independently approved.

### 3. Delivery Partner Application & Admin Approval
- Register a fresh user → `/customer/profile` → apply to become a Delivery Partner → `/partner/verification` → fill residential locality, vehicle type, upload profile photo only, and submit.
- Log in as `admin@nammapete.demo` → `/admin/commuters` → complete manual identity (in-person or LIVE unrecorded call), contact, age 18+, locality, and vehicle checks → **Approve**.
- **Expected:** Unverified applicant is blocked (`403`) from trips/pools; after approval, `/partner/home` unlocks operational trip and pooling tools.

### 4. Product Listing
- As `shop@nammapete.demo` → `/business/products` → select a verified store in the Store Switcher → add a product with price, stock, and `weightKg`.
- **Expected:** Product appears immediately under that store in customer search (`/search`).

### 5. First-Order Free Delivery
- As `customer@nammapete.demo` (0 prior orders), set delivery location to `Riverbank Colony` (`14.236, 74.482`), add 1× `Unpolished Sona Masoori Rice` (`₹75`), open `/cart`.
- **Expected:** Quote shows **First-order free standard delivery (`₹0`)** and generates an `NP-XXXXX` checkout reference on placement.

### 6. Free Standard Delivery Above ₹100
- Place a second order as `customer@nammapete.demo` with `Cold-Pressed Coconut Oil` (`₹160`, net `> ₹100`).
- **Expected:** Standard delivery fee is **`₹0`** (free above `₹100`, excluding tips).

### 7. Paid Standard Delivery
- Place a third order as `customer@nammapete.demo` with `Organic Toor Dal` (`₹85`, `< ₹100`).
- **Expected:** Standard delivery fee is charged per configured `BusinessRules` (`baseDeliveryFee`).

### 8. Urgent Dedicated Delivery (₹50–₹100)
- In `/cart`, select **Urgent Dedicated Delivery**.
- **Expected:** Fee is server-calculated within `₹50–₹100` bounds (configurable in `/admin/settings`).

### 9. Customer Tips
- In `/cart` (or post-delivery on `/orders/[id]`), add a voluntary partner tip (e.g. `₹20`).
- **Expected:** `100%` of the tip is allocated to the delivery partner with zero platform commission and does not count toward the `₹100` free-delivery threshold.

### 10. Destination-Wise Delivery Pooling
- Mark the placed orders `READY_FOR_PICKUP` in `/business/orders` (as `shop@nammapete.demo`).
- Log in as `partner@nammapete.demo` → `/partner/trips` (or `/partner/available-routes`) → view grouped destination `Riverbank Colony` → select orders across both shops → **Accept**.
- **Expected:** Exact customer street address is masked before acceptance; atomic acceptance updates trip remaining weight/package capacity.

### 11. Go to Shop Navigation
- On `/partner/active-deliveries`, click **Navigate to Shop**.
- **Expected:** Opens Google Maps directions to the pickup shop's verified coordinates.

### 12. Partner GPS Visibility to Shop
- On `/partner/active-deliveries`, toggle **Share Live GPS** (consent-based).
- **Expected:** `shop@nammapete.demo` sees the partner's live distance/telemetry on `/business/orders` only while pickup is pending; sharing stops automatically after pickup.

### 13. Customer Destination Navigation
- After pickup, click **Navigate to Customer** on `/partner/active-deliveries`.
- **Expected:** Unlocks customer delivery address and opens Google Maps directions to the destination.

### 14. QR Package Labels
- As `shop@nammapete.demo` → `/business/orders` → click **Package Label / QR**.
- **Expected:** Printable modal displays NammaPete (ನಮ್ಮ ಪೇಟೆ) header, `NP-XXXXX-01` reference, `PK-...` package ID, destination locality, and QR code — **zero** PINs, phone numbers, or street addresses.

### 15. Pickup PIN
- `partner@nammapete.demo` views the 6-digit **Pickup PIN** on the accepted route.
- `shop@nammapete.demo` enters that PIN in `/business/orders` to confirm handover.
- **Expected:** Wrong PIN increments failure count; valid PIN transfers custody to `PICKED_UP` and logs an append-only `CustodyEvent`.

### 16. Delivery PIN
- `customer@nammapete.demo` views the 6-digit **Delivery PIN** on `/orders/[id]`.
- `partner@nammapete.demo` enters the Delivery PIN on `/partner/active-deliveries`.
- **Expected:** Order transitions to `DELIVERED`, custody completes, and ledger entries are recorded atomically.

### 17. COD Collection
- On `/partner/earnings`, record COD cash collected for the delivered COD order.
- **Expected:** Order COD status updates to `CASH_COLLECTED` / `RECONCILIATION_PENDING`.

### 18. Partner Earnings
- Check `/partner/earnings` (and test on 390px mobile viewport).
- **Expected:** Displays recognized delivery earnings, tips, COD cash held, and available settlement balance.

### 19. Shop Settlement
- Check `/business/finances` as `shop@nammapete.demo`.
- **Expected:** Displays gross sales, commission deduction, and net shop payable for the selected store.

### 20. Administrative Reconciliation
- Log in as `admin@nammapete.demo` → `/admin/finances` and `/admin/risk-alerts`.
- **Expected:** Reconcile COD cash collected, create a manual settlement record, and verify balanced ledger entries + CSV export (`nammapete-financial-ledger.csv`).

---

## 5. Resetting Demo Promotion Eligibility for Repeat Founder Testing
To reset first-order promotion usage and daily/monthly demo promo spend in the isolated `nammapete_founder_demo` database without touching real accounts, re-run:
```powershell
npm run seed:founder
```

## 6. How to Report Bugs Found During Founder Testing
Record each issue with:
1. **Scenario # & Role** (e.g., Scenario 15, Shop Owner)
2. **URL & Viewport** (e.g., `/business/orders`, Mobile 390px)
3. **Steps to Reproduce & Actual vs. Expected Result**
4. **Screenshot + Browser Console / Server Terminal Output**


---

## Real Grocery Shop Onboarding Walkthrough (100-Product Pilot Shop)

1. **Required Shop Information**
   - Business name, category (`groceries`), owner contact name, verified phone/email, physical address, GPS/map pin coordinates, opening/closing hours, and shopfront photo.
2. **Identify & Select Predefined Products (`/business/products`)**
   - Click **Load Shop Template** -> choose **Grocery & Provisions Store Starter (`TPL-GROCERY-PROVISIONS`)** -> uncheck any items the shop does not carry -> click **Load Selected as Drafts** (~20 items in ~15 seconds).
   - Click **Select from Predefined Catalog (ಪೂರ್ವನಿರ್ಧರಿತ ಪಟ್ಟಿ)** -> search in English, Kannada (`ಅಕ್ಕಿ`), or transliteration (`akki`, `bella`, `uppu`) across pages -> check remaining ~80 items -> click **Save as Draft (ಡ್ರಾಫ್ಟ್ ಉಳಿಸಿ)**.
3. **Verify Prices & Enter Stock**
   - Either edit prices/stock directly in the catalog modal or click **Bulk Upload CSV** -> **Download Drafts Price CSV**, fill `sellingPriceRupees` and `stock` in a spreadsheet, click **Preview CSV**, and **Import & Publish Prices**.
   - **Measured 100-Product Simulation Time:** Bulk draft creation of 100 master-linked items took **185 ms** server-side; filling prices in CSV/UI and publishing in 1 batch took **< 10 minutes** end-to-end (compared to > 90 minutes for manual single-item entry with descriptions and translations).
4. **Add Missing Custom Products**
   - Click **Add Custom Product (ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ)** -> enter local item details -> save -> click **Submit to Master** so an Admin can promote it to the shared catalog without altering your store's price, stock, or order history.
5. **Maintain Stock After Walk-In Sales & Temporary Unavailability**
   - Use the inline stock number input on `/business/products` to decrement stock after walk-in sales (setting `0` automatically marks `OUT_OF_STOCK`), or click **Archive** / set `UNAVAILABLE` to temporarily hide an item from customer checkout without deleting it.


---

## Universal Categories & Dynamic Attributes Guide (Admin & Non-Grocery Shops)
- **Admin Category & Attribute Setup:** Open `/admin/categories` to create categories/subcategories, configure dynamic attributes (English & Kannada labels, type, required, customer filter, variant-defining), and preview the generated form live.
- **Non-Grocery Shop Onboarding:** Electrical, Clothing, Footwear, Hardware, Mobile Accessories, and Automobile Spare Parts shops can load their category starter template on `/business/products` or select verified variants from **Select from Predefined Catalog** without re-entering shared specifications.


## Assisted Shopping & Order-Scoped Calling Testing
1. Keep `assistedShopping.enabled = false` in production until ready; enable in a local/staging test DB via Admin Settings.
2. Open `/customer/request-anything` to test mixed listed + unlisted items, dynamic category attributes, camera/gallery WebP upload, and partial quotation approval.
3. Open `/admin/assisted-shopping` to quote items, register unregistered merchant references, promote missing-product candidates, and authorize/cancel/settle `PurchaseAdvance` records.
4. Open `/partner/assisted` to accept assisted tasks, upload merchant receipts, test `Call Shop` / `Call Customer` (post-collection only) / `Contact Support`, and complete delivery via Delivery PIN.
5. Note: Physical camera capture and native `tel:` dialer placement must be verified on a real mobile phone.
