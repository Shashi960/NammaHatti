# WayBasket — Target Product Specification (Reference Only)

> This document is reference only. Implement only the phase explicitly approved by the user.

---

## B1. Four Role-Based Interfaces on One Backend

| Role | Brand | Purpose | Route Prefix | Main Navigation |
| :--- | :--- | :--- | :--- | :--- |
| Customer | WayBasket | Discover products, buy, track orders | `/customer/*` | Home, Categories, Shops, Cart, My Orders, Profile, Support |
| Shop Owner | WayBasket Business | Manage stores, products, inventory, orders | `/business/*` | Dashboard, Orders, Products, Inventory, My Stores, Product Requests, Sales, Settlements, Notifications, Settings |
| Commuter | WayBasket Partner | Find delivery opportunities, collect and deliver packages, earn | `/partner/*` | Home, Available Routes, My Trips, Active Deliveries, History, Earnings, Verification, Profile, Support |
| Admin | WayBasket Admin | Verify participants, monitor operations, resolve problems | `/admin/*` | Dashboard, Shop Verification, Commuter Verification, Locality Approvals, Stores, Orders, Route Pools, Disputes, Risk Alerts, Audit Logs, Settings |

- Each role has its own layout, navigation (sidebar on desktop, bottom navigation on mobile), dashboard, notifications, profile settings, protected routes and API authorization rules.
- After login, redirect each user to their own dashboard. Keep old URLs working through redirects.
- Show no shopping UI inside business, partner or admin areas, and no shop-management or delivery-acceptance tools inside the customer area.
- One account may hold several roles (for example customer and delivery partner), with a role switcher in the header. Authorization checks the active role on the server.
- Keep the product name and brand names in one central configuration so they stay changeable. Do not assume domain or trademark ownership.
- Customer and partner screens are mobile-first. The admin area is a professional desktop dashboard that also works on smaller screens.
- Use consistent components and design tokens, and provide loading, empty, success, error and unavailable states. Do not copy the interfaces of Amazon, Flipkart, Blinkit, Zepto or Swiggy.
- Keep the architecture ready for English and Kannada localization.

---

## B2. Customer Marketplace

- Home: current delivery location, product and shop search, categories, nearby products, popular and recently added products, nearby verified shops, favourites, active order tracking, cart.
- Product-first discovery: customers can search products from all approved shops whether or not the shop is nearby. Nearby items show first by default, with a toggle to show items from farther away. The commuter residential radius does not apply to customer discovery.
- Filters: all or nearby, category, shop, distance, price range, rating, availability, estimated delivery time, delivery availability, open shops.
- Delivery availability labels: `Available for delivery`, `Awaiting a compatible route`, `Express delivery available`, `Self-pickup available`, `Currently unavailable for delivery`, `Out of stock`. Recheck at checkout. Never promise delivery without checking feasibility, and never accept an order the platform cannot reasonably fulfil.
- Product card: image, name, price, discount, shop name and verification status, distance, stock, delivery availability, estimated delivery window, add to cart.
- Distance queries: use MongoDB `$geoNear` or `$geoWithin` with the existing `2dsphere` indexes and apply filters before pagination totals. Add the compound indexes needed.
- Multi-shop cart and Standard and Express delivery stay. Standard is affordable pooled delivery with a flexible window and no guaranteed immediate delivery. Express costs more, needs the customer's explicit consent to the extra fee, and is offered only when capacity exists. If no suitable commuter is available, the customer can wait, switch delivery type or cancel under the cancellation policy.
- Product availability requests (Tier 3): a customer who cannot find a product submits name, category, description, optional image, quantity, delivery location and preferred window. The request goes to relevant nearby verified shops, which reply Available, Not available, or a price quotation with preparation time. The customer can accept a quotation and convert it into an order. Prevent spam and fake quotations, and do not expose personal contact details.

---

## B3. Shop Owner and Multiple Stores

- Business dashboard: today's orders by stage (new, accepted, preparing, ready for pickup, picked up, completed), today's and total sales, low-stock products, store verification status, pending settlements.
- Product management: add, edit, archive, images, price, discount, stock, category, package weight and dimensions, mark unavailable, sales performance. Inventory states: `IN_STOCK`, `LOW_STOCK`, `OUT_OF_STOCK`.
- Multiple stores per owner: a Shop has an `ownerId`. Remove the single `shopId` from the user record and the JWT, and check that the logged-in user owns the shop on every shop-related request. Each store has its own ID, name, category, address, map location, contact details, opening hours, images, products, inventory, orders, verification status, ratings, sales reports and settlements.
- Store switcher with My Stores, Add New Store, Edit Store Details, Edit Store Location, Verification Status, Manage Products, Manage Orders and Store Analytics. Every new store needs independent admin approval. Approval of one store never approves another.
- Order fulfilment states: `NEW ORDER`, `ACCEPTED`, `PREPARING`, `PACKED`, `READY FOR PICKUP`, `COMMUTER ASSIGNED`, `PICKUP VERIFIED`, `PICKED UP`, `DELIVERED`, `COMPLETED`. Also support rejection, cancellation, failure, return, refund and dispute.
- The shopkeeper sees: order ID, products and quantities, amount, preparation deadline, package weight and ID, customer destination locality only, assigned commuter and verification status, pickup status, and the pickup verification screen. Never customer phone numbers or exact addresses.
- Write a safe, documented database migration for existing single-shop data.

---

## B4. Verification and Admin Approval

Anyone may apply as a shop or a commuter, but nothing becomes public or operational until an admin approves it.
- Shop statuses: `DRAFT`, `PENDING_VERIFICATION`, `UNDER_REVIEW`, `ADDITIONAL_INFORMATION_REQUIRED`, `VERIFIED`, `REJECTED`, `SUSPENDED`. Commuter statuses: the same without `DRAFT`.
- Shop registration collects: business name, owner name, category, verified phone, email, address, map location, shopfront photos, description, opening hours, and business registration or licence details only where legally applicable. Do not require GST or other licences universally, and do not collect sensitive documents unnecessarily. Documents the pilot cannot verify stay optional but visible to the admin.
- A pending shop may complete its profile, add draft products, upload requested information, view its status and respond to the admin. It must not appear in public search or listings, accept orders, receive payments, join route pooling or show a verified badge.
- Admin review screen: registration details, photos, location on a map, evidence, duplicate indicators, previous decisions, admin notes. Actions: mark under review, request more information, approve, reject with reason, suspend, restore after review.
- Red flags for human review (never automatic proof of fraud): duplicate phone, email, name or location; location outside the pilot area; very new account; repeated registration attempts; map location that does not match the address; suspicious product prices; repeated complaints; unusual cancellation rates.
- Changes to an approved shop's location, name or business details go to re-review. The previously approved data stays live until the admin approves the change.
- Commuter application collects: name, verified phone, email, identity verification status, verified residential locality, vehicle type, carrying capacity, preferred travel areas, and vehicle or licence details where applicable. Use an authorized identity provider where appropriate. Mock verification is allowed only in development and testing. Keep only the minimum metadata: verified yes or no, reference ID, coarse locality, timestamps.
- Locality change workflow: `REQUESTED`, `PENDING_VERIFICATION`, then `ADMIN_APPROVED` or `REJECTED`. The existing verified locality stays in force until approval.
- An unverified or suspended commuter cannot see or accept any delivery. Enforce this in every relevant backend API.
- Every decision needs a recorded reason for rejection, suspension and more-information requests, writes an append-only `AdminAction` entry (who, what, when, before and after, reason), and notifies the applicant with the outcome and next step. Prevent two admins from silently overwriting each other's decisions.
- Suspending a shop: remove its products from public discovery, block new orders and new delivery assignments, keep existing orders and records, and flag active orders for controlled resolution.
- Suspending a commuter: block new acceptances, flag active deliveries for admin intervention, keep custody records, and provide a safe return or reassignment path for packages already collected. Never abandon a customer's order because an account is suspended.

---

## B5. Partner Delivery Opportunities

- Dashboard: verification status, verified residential locality, available opportunities, active deliveries, upcoming trips, today's and total earnings, completed deliveries, pending payouts.
- Destination groups: group open orders by delivery locality, generated dynamically from real eligible orders (e.g., Destination Locality: 11 orders, 5 pickup shops, 11 packages, total weight, estimated earnings, estimated extra travel time). Show only groups the commuter is eligible to serve, and distinguish possibly available orders from orders confirmed compatible with a declared trip.
- Shop-wise grouping: opening a destination shows packages grouped by pickup shop, with order count, weight, earnings and readiness (opening hours and when each package will be ready).
- Selection: the commuter can select individual orders, all compatible orders from one shop, orders from several shops, or accept an entire compatible pool, and can deselect. Never force acceptance of everything.
- Before acceptance show: total packages, total weight, vehicle capacity, pickup and delivery stops, estimated detour and extra time, delivery deadlines, expected earnings. Show only the delivery area before acceptance, not the exact address.
- On acceptance: revalidate availability and eligibility on the server and assign atomically. An order never has two active assignments. Handle simultaneous acceptance, cancellation, expiry, partial pickup, failed pickup, reassignment and capacity exhaustion. Update capacity atomically.
- Eligibility: verified identity, approved residential locality, customer destination within the allowed radius, compatible declared trip, feasible pickup, enough capacity, valid deadline, shop open at pickup time, order available and unassigned.
- Trip declaration: origin, destination, departure date and time, estimated arrival, vehicle type, maximum package count and weight, maximum acceptable detour. Recurring commutes (e.g., Monday to Saturday) notify the commuter about compatible packages but never accept orders without consent.
- Route validation: use route geometry, pickup proximity to the route, road distance, extra distance and time, shop hours, package readiness and delivery deadlines, not only straight-line distance between endpoints. If map services are unavailable, label results as estimates and do not auto-assign anything that needs route validation.

---

## B6. Identifiers, Pickup, Delivery and Custody

- Identifiers: the server generates a checkout ID (e.g., `WB-00842`), a per-shop order ID (`WB-00842-01`, `WB-00842-02`) and a unique package ID per physical package, with uniqueness constraints. An order ID is an identifier, never a credential. Package labels carry the package ID and a QR code or barcode, but no secret PINs or unnecessary customer information. QR scanning supports identification and never replaces authorization.
- Pickup PIN (shop to commuter): a cryptographically secure six-digit PIN generated when a verified commuter is assigned. Only the assigned commuter sees it. At the shop the commuter gives the order ID and PIN, the shopkeeper selects the package and enters the PIN, and the server checks the PIN, package, shop, assigned commuter, order status, active assignment, expiry and remaining attempts. Store only a keyed hash, never log the PIN, invalidate old PINs when assignments change, and prevent reuse, brute force, pickup by another commuter, and pickup of cancelled or unassigned packages. Backup when a phone is dead: a QR code the commuter shows, or an audit-logged admin override. A successful pickup is recorded and the customer is notified.
- Delivery PIN (commuter to customer): a separate six-digit PIN, different from the pickup PIN, visible only to the customer. The commuter does not see it before delivery and the shopkeeper never sees it. The commuter enters it on delivery; the server validates order, package, commuter and PIN. Add expiry, attempt limits, secure reissue and replay prevention. Cancelled, unassigned or uncollected packages cannot be completed. Delivery confirmation and earnings update happen atomically and only once. Exceptional delivery problems go through an audited support workflow, never a silent bypass.
- Chain of custody: keep append-only events per package: checkout, order, package, shop, commuter, preparation, assignment, pickup verification, handover, delivery verification, delivery, condition, cancellation, return and dispute events.
- Customer tracking shows each shop package separately: order and package ID, products, fulfilling shop and its verification status, preparation status, assigned commuter (first name, photo, verified badge, rating), pickup status and time, estimated delivery window, delivery status. For multi-shop orders, show the right commuter per package. Do not imply live GPS unless authorized location updates really exist; show the latest known status and timestamp.

### Role Visibility Matrix

| Item | Customer | Shop | Commuter | Admin |
| :--- | :--- | :--- | :--- | :--- |
| Order and package IDs | Yes | Yes | Yes | Yes |
| Shop name | Yes | Yes | Yes | Yes |
| Commuter first name, photo, verified badge | Yes | Yes | Yes | Yes |
| Commuter phone and home locality | No | No | Own only | Verification result only |
| Customer exact address and phone | Own only | No | After accepting, delivery needs only | Yes, audited |
| Customer destination locality | Yes | Yes | Yes | Yes |
| Pickup PIN | No | Enters it, never reads it | Own assignment only | Never |
| Delivery PIN | Own order only | Never | Enters it, never reads it | Never |

---

## B7. Admin Monitoring, Fraud and Access Control

- Dashboard metrics from real database aggregations, never fabricated: customers, shop owners, stores by status, commuters by status, pending applications and locality approvals, products, orders by stage, active and completed deliveries, cancelled and failed orders, active disputes, gross merchandise value, platform revenue, pending settlements and payouts. Filters: date range, location, shop, commuter, order, verification and delivery status.
- Order and route monitoring: full lifecycle per order, including payment status, route pool, pickup and delivery verification results, custody history and dispute status. Surface unassigned orders, expired assignments, delayed pickups and deliveries, capacity violations, failed attempts, cancelled trips and reassignment needs. Add a map overview where supported. Limit location monitoring to active deliveries, with user notice and consent.
- Risk alerts: flag duplicate or fake registrations, unauthorized locality changes, suspicious pricing, repeated wrong PIN attempts, unusual cancellations, repeated complaints, duplicate package scans, repeated failed deliveries, suspicious payments and repeated unauthorized access attempts. One indicator alone never classifies a user as fraudulent.
- Disputes: case records with dispute ID, related order and package IDs, complainant, parties, description, evidence, status, assigned admin, resolution and timestamp. Cover fake shops, wrong, damaged or missing products, non-delivery, misconduct, payment problems and refunds. Admins cannot silently alter order history or financial records. Add a Report this shop action for customers that lands in the admin queue.
- Access control: least-privilege admin permissions (shop verification, commuter verification, operations, disputes, finance, configuration, super admin). Strong authentication and MFA for production admin accounts. Sensitive actions need authorization and audit logging.

---

## B8. Notifications

Send role-specific, de-duplicated notifications:
- **Customer:** order confirmed, shop preparing, package ready, commuter assigned, picked up, out for delivery, delivered, cancelled, refund update, product request response.
- **Shop owner:** registration submitted, verification outcome, more information requested, new order, commuter assigned, pickup verified, delivered, settlement update, product request.
- **Commuter:** verification and locality outcomes, compatible orders or new destination pool, assignment confirmed, pickup and delivery reminders, delivery completed, earnings credited.
- **Admin:** new shop or commuter application, locality change request, suspicious registration, repeated verification failures, delayed deliveries, failed pickups, new dispute, payment anomaly.

---

## Testing & Verification Matrix (Reference)

- **Access:** customers cannot call business, partner or admin APIs; public users cannot register as admin; non-admins cannot call admin endpoints; suspended users and suspended shops or commuters are blocked immediately; non-owners cannot change another owner's stores.
- **Shops:** pending, rejected and suspended shops never appear in search and cannot receive orders; approved shops do; one owner can register several stores, each approved independently; a location change on an approved shop keeps the old location live until approval.
- **Checkout & Stock:** price tampering rejected; concurrent checkout does not oversell; multi-shop checkout rolls back safely; cancellation restores stock once; duplicate orders prevented.
- **Commuters & Routes:** unverified or suspended commuters cannot see or accept orders; locality changes need admin review; 5 km default and 7 km maximum hold; pickup outside the residential radius works when the destination is inside; destination and shop-wise group counts are accurate; individual selection works; capacity violations are rejected; simultaneous acceptance gives exactly one winner.
- **PINs & Delivery:** unique checkout, order and package IDs; wrong, expired and reused pickup PINs rejected; unassigned commuters and cancelled orders cannot be collected; delivery PIN wrong, expired and reused rejected; uncollected packages cannot be marked delivered; earnings credited once; PINs never appear in shop, customer or admin responses.
- **Privacy & Audit:** shops never see customer phone or exact address; customers see the correct shop and commuter per package; notification and review ownership enforced; every admin decision creates an audit record.
- **Discovery & Maps:** customers can find products outside the nearby radius with unavailable routes labelled; geospatial pagination is correct; map-service failure is handled and labelled as an estimate.
