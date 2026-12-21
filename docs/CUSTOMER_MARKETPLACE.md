# WayBasket — Customer Marketplace Architecture (Phase 5)

**Last Updated:** 2026-12-21  
**Branch:** `feat/waybasket-tier1`  
**Routes:** `/` · `/customer/home` · `/search` · `/customer/search` · `/products/[id]` · `/customer/products/[id]` · `/shops` · `/customer/shops` · `/shops/[id]` · `/cart` · `/customer/cart`

---

## 1. Product-First Customer Experience

WayBasket shifts the primary customer journey from shop-first browsing to **product-first discovery across all verified and active local shops**, while retaining shop directory and storefront pages as an alternative view.

### Key Pages & Shared Components
- **Customer Home (`app/page.tsx`, wrapped by `/customer/home`):**
  - Displays the active shopping & delivery location selector (`LocationPicker`, browser GPS prompt, saved addresses, or quick `Clear`), prominent product search bar, category quick-scroller, verified **Nearby Local Products** / **Verified Store Products** grid, real-discount **Offers From Verified Local Stores** strip (shown strictly when real `discountPrice < price` listings exist), browser-local **Recently Viewed Products** (`wb_recent_products`), nearby verified shops (`ShopMap` + store cards), and quick links to Cart, My Orders, Profile & Saved Locations.
  - Zero fabricated discounts, fake stock urgency, default store ratings (`null` when `reviewCount === 0`), or synthetic delivery guarantees.
- **Product Search & Discovery (`app/search/page.tsx`, `/customer/search`):**
  - Debounced keyword search across product `name`, `brand`, `description`, `sku`, and `categoryName` (regex-escaped via `escapeRegex`).
  - Independent **Nearby (`5 km`–`50 km`, default `15 km`)** vs **All Products** discovery toggle.
  - Server-side filters: `categoryId`, `brand`, `shopId`/`storeId`, `minPrice` / `maxPrice` (against effective selling price), `inStockOnly`, and `discountOnly`.
  - Server-side sorting: `relevance`, `nearest` (estimated straight-line distance), `price_asc`, `price_desc`, and `rating` (only real reviewed store scores).
  - Grid / List toggle using shared `components/customer/ProductCard.tsx`, responsive 1/2/3/4-column layout, AbortController + sequence-number stale-fetch protection, server pagination controls, error retry banners, and empty-filter reset states.
- **Product Details Page (`app/products/[id]/page.tsx`, `/customer/products/[id]`):**
  - Multi-image viewer with neutral placeholder when no store photo exists, optional brand pill, selling shop verification badge, store hours, actual discount percentage, unit/weight details, live delivery eligibility status (`evaluateProductDeliveryEligibility`), straight-line distance estimate label, quantity selector capped at available stock, genuine `ReviewModel` store reviews, and **Similar Verified Offerings** queried strictly from the same `categoryId` across verified active stores (labeled without falsely claiming products are identical).
- **Multi-Store Cart & Checkout (`app/cart/page.tsx`, `/customer/cart`):**
  - Groups cart items cleanly by selling store (`shopsInCart`), showing per-store item subtotals and enforcing only genuine shop-configured `minOrderAmount` limits (zero platform minimum cart requirement).
  - Removed all earlier fabricated UI markups (`price * 1.35`, `"25% Off"`).
  - Requires an explicit selected delivery location (`hasCustomLocation`) before submitting `/api/checkout`, displays transparent **Standard Pooled Delivery** vs **Express Priority Request** rules without promising immediate commuter availability, and revalidates authoritative prices, stock, store verification, and fee totals server-side inside MongoDB ACID transactions (`rs0`).

---

## 2. Location Selection & Privacy Model

- **`context/LocationContext.tsx` & `components/maps/LocationPicker.tsx`:**
  - Starts in a neutral unset state (`loc_unset`, `hasCustomLocation = false`) when no saved address exists in `localStorage` (`wb_location`), allowing immediate catalog browsing without forcing GPS permission.
  - Supports browser Geolocation permission, Google Places / OSM Nominatim search autocomplete, interactive map pin drop + reverse geocode, manual street/city/postal entry (no nested `<form>`), and persisted `wb_saved_locations` quick-select chips.
- **Rule Separation:** Customer shopping discovery radius (`5–100 km`, default `15 km`) is strictly independent of the delivery partner's approved residential locality radius (`5 km` default / `7 km` cap measured between commuter locality and customer destination).

---

## 3. Security & Visibility Guarantees

1. **Public Storefront Enforcement (`PUBLIC_VERIFIED_SHOP_FILTER`):** `DRAFT`, `PENDING_VERIFICATION`, `UNDER_REVIEW`, `ADDITIONAL_INFORMATION_REQUIRED`, `REJECTED`, and `SUSPENDED` shops—as well as archived or `UNAVAILABLE` products—are excluded across `GET /api/products`, `GET /api/products/[id]`, `GET /api/shops`, `GET /api/shops/[id]`, and `POST /api/checkout` (returns `404` on direct hidden product/shop requests and rejects checkout tampering).
2. **Staged Shop Edits Protection:** `pendingChanges` on verified stores never overwrite live public `Shop` fields prior to admin approval.
3. **Cache Hygiene:** Discovery endpoints return `Cache-Control: no-store`, and `POST /api/checkout` always loads live store status, prices, weights, and inventory inside database transactions.
