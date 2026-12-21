# WayBasket — Geospatial Discovery, Indexing & Query Architecture (Phase 5)

**Last Updated:** 2026-12-21  
**Resolves Audit Item:** `MED-02` (In-memory geo filtering breaking pagination totals)  
**Helper Modules:** `lib/geospatial.ts` · `lib/deliveryEligibility.ts` · `scripts/migrations/005-geospatial-discovery-indexes.ts`

---

## 1. Pre-Pagination Geospatial Pipeline (`$geoNear` + `$facet`)

Prior to Phase 5, `GET /api/products` and `GET /api/shops` calculated Haversine distances in Node.js application memory after computing total counts, causing skewed pagination totals and scanning unindexed collections.

### Implemented Database Query Strategy
1. **Strict Input Validation (`lib/geospatial.ts`):**
   - `parseValidatedCoordinates(lat, lng)` rejects partial coordinate pairs (`lat` without `lng`) and out-of-range values (`lat < -90 || lat > 90`, `lng < -180 || lng > 180`, `NaN`) with HTTP `400`.
   - `normalizeRadiusKm(val, 15, 100)` clamps radius to `0.5–100 km`.
   - `normalizePagination(page, limit, 24, 50)` enforces bounded page sizes (`<= 50`) so unauthenticated clients cannot request unbounded result dumps.
   - `escapeRegex(raw, 80)` escapes metacharacters (`.*+?^${}()|[]\`) to prevent ReDoS / `$regex` syntax `500` errors.
2. **Stage 1 — Verified Store Selection via `2dsphere` `$geoNear`:**
   - When coordinates are provided without a specific `shopId`, `GET /api/products` and `GET /api/shops` execute `ShopModel.aggregate([{ $geoNear: { near: { type: 'Point', coordinates: [lng, lat] }, distanceField: 'distanceMeters', spherical: true, query: PUBLIC_VERIFIED_SHOP_FILTER, ...(mode === 'nearby' ? { maxDistance: radiusKm * 1000 } : {}) } }])`.
   - All coordinates use GeoJSON `[longitude, latitude]` order.
   - In `mode=all`, verified shops lacking valid `location.geoJSON.coordinates` are safely merged via an indexed fallback query with `distanceKm: null` (never fabricated).
3. **Stage 2 — Indexed Product Filter, Effective Price Computation, Deterministic Sort & `$facet` Pagination:**
   - `ProductModel.aggregate` filters first with `{ shopId: { $in: eligibleShopIds }, isArchived: { $ne: true }, ... }` along with optional `categoryId`, `brand`, `stock > 0`, and escaped keyword `$regex`.
   - Computes `effectivePrice` (minimum of valid `discountPrice < price` or `price`) and applies `minPrice` / `maxPrice` / `discountOnly` filters BEFORE counting.
   - Applies deterministic tie-broken sorting (`{ sortKey, _id: 1 }` for `price_asc`, `price_desc`, `distanceMeters`, `storeRating`, or discount/`createdAt`).
   - Uses a single `$facet` stage (`totalCount: [{ $count: 'count' }]`, `items: [{ $skip }, { $limit }]`) so `total` and `totalPages` always match the exact filtered geographic and attribute slice.

---

## 2. Database Indexes (`Migration 005`)

Added in `models/Product.ts`, `models/Shop.ts`, and verified idempotently via `scripts/migrations/005-geospatial-discovery-indexes.ts`:

| Collection | Index Definition | Purpose |
| :--- | :--- | :--- |
| `shops` | `{ "location.geoJSON": "2dsphere" }` | Powers `$geoNear` spherical radius queries in GeoJSON `[lng, lat]` order |
| `shops` | `{ verificationStatus: 1, category: 1 }` | Selective predicate inside `$geoNear.query` for verified active stores |
| `products` | `{ shopId: 1, availability: 1, createdAt: -1 }` | Fast store catalog & recent product sorting |
| `products` | `{ isArchived: 1, availability: 1, categoryId: 1, stock: 1 }` | Multi-filter category + in-stock compound discovery scan |
| `products` | `{ isArchived: 1, availability: 1, brand: 1 }` | Brand-scoped filtering across active listings |

---

## 3. Measured Benchmark Execution (`rs0`)

Measured against an isolated fictional benchmark dataset (`100` stores across `0–44 km` — `80` `VERIFIED`, `20` non-verified — and `500` products across 4 categories & 4 brands) on local MongoDB `rs0` (`mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0`):

- **`Shop` `$geoNear` (`15 km`, `verificationStatus: 'VERIFIED'`):**
  - **Execution Plan First Stage:** `$geoNearCursor` (uses `2dsphere` index)
  - **Verified Stores Returned:** `36` of `100`
  - **Measured Client Elapsed Time:** `7.84 ms`
- **`Product` Filtered `$facet` Pipeline (`categoryId: 'grocery'`, in-stock, `effectivePrice` sort, page 1 of `12`):**
  - **Winning Cursor Plan Index:** `isArchived_1_availability_1_categoryId_1_stock_1`
  - **Keys / Docs Examined:** `117` index keys / `113` docs (zero full collection scan)
  - **MongoDB Cursor Exec Time / Client Round-Trip:** `2 ms` server / `4.61 ms` total
  - **Matched Before Pagination / Returned Slice:** `38` matched / `12` returned

---

## 4. Straight-Line Estimate & Eligibility Honesty

- `distanceIsEstimate: true` is returned by APIs whenever distance derives from Haversine / `$geoNear` spherical math rather than verified road routing, and every UI card/detail view displays `~X.Y km est.` or `straight-line estimate`.
- `evaluateProductDeliveryEligibility()` (`lib/deliveryEligibility.ts`) strictly separates discovery from route fulfilment: nearby stock shows `"Available for ordering — delivery availability requires confirmation"` and distant verified stock shows `"Delivery availability requires confirmation (distant store)"` until Phase 6 destination-wise route pooling is built.
