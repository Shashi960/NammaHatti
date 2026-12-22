# WayBasket — Destination-Wise Delivery Pooling, Navigation & Live Tracking (Phase 6 & Phase 7 Pickup Integration)

**Last Updated:** 2026-12-22  
**Branch:** `feat/waybasket-tier1`  
**Service Modules:** `services/RouteMatchingService.ts` · `lib/routeCorridor.ts` · `lib/navigation.ts` · `lib/packageCustody.ts` · `models/PartnerLiveLocation.ts`

---

## 1. End-to-End Destination-Wise Crowd-Delivery Model

Instead of forcing one delivery trip per small order, WayBasket groups compatible `READY_FOR_PICKUP` / `ROUTE_MATCHING` orders along a verified partner's declared trip corridor:

1. **Trip Declaration (`/partner/trips/new`, `POST /api/traveller/trips`):**
   - Verified operational partners declare origin, destination, travel date, departure & expected arrival windows (validated `arrival > departure`), vehicle/travel mode, `maxPackageCapacity`, `maxWeightKg`, and `maxDetourKm`.
   - `mapService.getRouteCorridor()` resolves Google Directions polyline/metrics when configured or falls back cleanly to straight-line corridor geometry labeled `routeIsEstimate: true` (never fabricating road ETA).
2. **Destination-Wise Grouping (`GET /api/partner/opportunities?tripId=...`):**
   - Orders passing corridor, direction, residential locality (`<= 5 km` default / `7 km` cap), capacity, hours, and deadline checks are grouped by validated composite key `buildDestinationLocalityKey(deliveryLocation)` (`slugCity:postalCode:latCell_lngCell`), preventing unrelated places with similar city names from merging.
   - Displays destination label, approximate destination map link (`quantizeApproximateCoord`), order count, pickup shop count, total package weight, distinct lateral corridor deviation (`lateralDeviationKm`) vs road detour (`estimatedRoadDetourKm`, explicitly `null` when straight-line estimated fallback is active with `durationMinutes: null`), earliest deadline, and configured payout estimate.
3. **Shop-Wise Pickup Grouping & Flexible Selection (`/partner/trips/[id]/matches`):**
   - Inside each destination group, compatible orders are ordered along the route by pickup shop, exposing `✓ Verified Shop` status, public pickup address, opening hours, `"Go to Shop"` Google Maps deep link, shop map pin modal, and selectable order cards.
   - Supports selecting **individual orders**, **one entire shop**, **multiple shops**, or an **entire destination group**, with real-time client weight/package capacity checks (selection never reserves orders prior to acceptance).
4. **Atomic All-or-Nothing Assignment Acceptance (`POST /api/partner/assignments/accept`):**
   - Executes inside `runWithTransaction` (MongoDB `rs0` replica set):
     - Revalidates active `VERIFIED` partner profile, approved locality, trip ownership, shop `PUBLIC_VERIFIED_SHOP_FILTER` (blocks `SUSPENDED` shops), order readiness (`READY_FOR_PICKUP`/`ROUTE_MATCHING`), non-expired deadlines, finite `weightKg > 0`, and corridor compatibility.
     - Atomically locks remaining trip capacity via conditional `$expr $lte` (`$inc` cannot overbook concurrently).
     - Inserts an `ACCEPTED` `RoutePool` protected by partial unique multikey index `uniq_active_pool_order` (`{ orderIds: 1 }` unique across `ACCEPTED`/`IN_PROGRESS`).
     - Atomically transitions all selected orders via `OrderModel.updateMany(..., { travellerId: { $in: [null, undefined, ''] } })`, rolling back the entire batch on any `modifiedCount !== uniqueOrderIds.length` conflict (`409 Conflict`).
     - Cancels competing `OPEN` pools containing any claimed order.
5. **Cancellation Capacity Release & Suspension Safeguards:**
   - Cancelling a `TRAVELLER_ASSIGNED` pre-pickup order (`!isPickedUp`) via `PUT /api/orders/[id]/status` atomically restores product stock and decrements `TravellerTrip` & `RoutePool` package/weight capacity (`releaseCancelledOrderFromPool`).
   - Already-collected (`PICKED_UP` / `OUT_FOR_DELIVERY`) orders block silent cancellation or reassignment without administrative resolution.
   - Suspending a partner or shop immediately revokes operational endpoints (`403`), stops live location sharing, and flags active orders/pools (`requiresAdminResolution: true`).

---

## 2. Pre- vs Post-Assignment Privacy & Navigation (Section 23)

- **Before Assignment (`toTravellerOrderSummaryDTO`):** Customer phone numbers, house street addresses, landmarks, full names, OTPs, and exact coordinates are stripped; only quantized destination areas (~1.1 km grid) and verified public shop locations are returned.
- **After Assignment (`toTravellerOrderDTO` / `toRoutePoolDTO`):** Only the assigned, non-suspended partner receives full `deliveryLocation` fields, shop pickup checklist ordered along the route, `"Navigate to Shop"` URLs, `"Navigate to Customer"` URLs, and multi-stop `"Open Full Route in Maps"` deep links (`lib/navigation.ts`).

---

## 3. Consent-Based Live Partner Location Tracking (Section 24)

- **`POST` / `DELETE /api/partner/location` & `models/PartnerLiveLocation.ts`:**
  - Triggered only by partner action (`Start Sharing Pickup GPS`) via device browser Geolocation (`navigator.geolocation`), rate-limited (`60/min`), restricted to active unpicked stops (`!stop.isPickedUp`) on an `ACCEPTED`/`IN_PROGRESS` pool, and auto-expiring via MongoDB TTL (`expiresAt`).
  - Automatically revokes shop visibility on stop pickup completion (`pickup-stop`), pre-pickup cancellation, or partner/shop suspension (`shopIds` cleared, `isSharingActive: false`).
- **`GET /api/business/partner-tracking?storeId=...` (`/business/orders`):**
  - Strictly scoped via `authorizeBusinessStoreAccess(requireExplicitStore: true)` to verified shops currently awaiting pickup (`orderStatus: 'TRAVELLER_ASSIGNED'`, `!isPickedUp`).
  - Never exposes partner residential addresses or off-duty movement history; displays estimated distance (`straight-line est.` unless Maps routing is enabled), `APPROACHING` (`<= 1.0 km`) / `ARRIVED` (`<= 0.15 km`) alerts, `lastUpdatedAt`, and explicit stale warnings (`> 90s`).

---

## 4. Phase 6 API Inventory

| Endpoint | Method | Access Gate | Purpose |
| :--- | :---: | :--- | :--- |
| `/api/traveller/trips` | `GET`, `POST` | `authorizeOperationalDeliveryPartner` | Declare/list corridor trips with vehicle mode & `maxDetourKm` |
| `/api/partner/opportunities` | `GET` | `authorizeOperationalDeliveryPartner` | Grouped destination -> shop -> masked order opportunities |
| `/api/partner/assignments/accept` | `POST` | `authorizeOperationalDeliveryPartner` | Atomic all-or-nothing multi-order/destination acceptance |
| `/api/partner/trips/[id]/matches` | `GET` | `authorizeOperationalDeliveryPartner` | Trip matches & corridor explanations |
| `/api/partner/route-pools/[id]/accept` | `POST` | `authorizeOperationalDeliveryPartner` | Atomic pool acceptance alias |
| `/api/partner/route-pools/[id]/pickup-stop` | `POST` | `authorizeOperationalDeliveryPartner` | Atomic shop pickup confirmation + live location shop clear |
| `/api/partner/location` | `POST`, `DELETE` | `authorizeOperationalDeliveryPartner` | Consent-based active pickup GPS telemetry |
| `/api/business/partner-tracking` | `GET` | `authorizeBusinessStoreAccess` (`SHOP`) | Store-scoped live tracking of assigned unpicked partners |
| `/api/admin/monitoring` | `GET` | `requireAuthenticatedRequest(['ADMIN'])` | Real DB-derived active trips, pools, dest groups & flagged resolutions |
