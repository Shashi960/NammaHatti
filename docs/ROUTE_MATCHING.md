# WayBasket — Corridor Route-Matching Algorithm (Phase 6)

**Last Updated:** 2026-12-21  
**Resolves Audit Item:** `HIGH-07`  
**Implementation:** `lib/routeCorridor.ts` · `services/MapService.ts` · `services/RouteMatchingService.ts`

---

## 1. Limitations Replaced

Prior to Phase 6, `DeterministicRouteMatchingService` checked only spherical radius around `trip.origin` and `trip.destination` (`<= 5 km`). Shops situated partway along the trip corridor failed to match, travel direction and pickup-before-delivery sequencing were not verified, missing item weights silently defaulted to `0.5 kg`, and `SHOP_CONFIRMED`/`PREPARING` orders mixed with ready stock.

---

## 2. Deterministic Corridor Compatibility Criteria

`evaluateOrderCorridorCompatibility()` evaluates every candidate order against 8 deterministic rules before allowing eligibility or atomic acceptance:

1. **Verified & Active Merchant:** `isStorePubliclyOrderable(shop)` must be `true` (`VERIFIED` only; `SUSPENDED` shops blocked).
2. **Order Readiness:** Only unassigned `READY_FOR_PICKUP` and `ROUTE_MATCHING` orders are eligible. Unready (`SHOP_CONFIRMED`, `PREPARING`) and cancelled orders are excluded (`explanations` logs exact reasons).
3. **Valid Coordinates:** Shop pickup & customer delivery coordinates must be finite non-zero coordinates (`isValidCoordPair`).
4. **Delivery Deadlines & Expiry:** If `order.deliveryDeadlineAt` exists, it must be strictly in the future and not earlier than `trip.travelDate + trip.estimatedArrivalTime`.
5. **Shop Operating Hours:** Checks whether `shop.openingTime–closingTime` overlaps `[trip.departureTime, trip.estimatedArrivalTime]`.
6. **Approved Residential Locality Rule (Preserved):**
   - Distance from partner's admin-approved `PartnerLocality.centroid` to the customer's delivery destination MUST satisfy `<= Math.min(locality.radiusKm || 5, partnerMaxRadiusKm 7)`.
   - Pickup shops MAY be outside the partner's residential locality whenever the declared trip corridor accommodates the pickup.
7. **Corridor Geometry, Direction, Ordering & Detour Cap:**
   - Uses `mapService.getRouteCorridor(origin, destination, vehicleType)` (Google Directions encoded polyline when `GOOGLE_MAPS_API_KEY` is present, or 2-point straight-line segment cleanly labeled `isEstimate: true`).
   - Projects both pickup shop and delivery point onto the corridor polyline via equirectangular local projection + Haversine (`projectPointOntoCorridor()`):
     - Lateral shop distance from corridor must be `<= trip.maxDetourKm`.
     - Travel direction vector dot product (`(del - shop) · (tripDest - tripOrigin)`) must be non-negative (`cosAngle >= 0` when separated > 0.25 km), rejecting reverse-direction deliveries.
     - Along-route progression `deliveryProgress >= pickupProgress - 0.08` enforces pickup-before-delivery feasibility.
     - Total path detour penalty `(dist(O, P) + dist(P, D) + dist(D, Dest)) - directCorridorKm` must stay within `maxDetourKm` tolerance.
8. **Strict Weight & Package Capacity (`analyzeOrderCapacity`):**
   - Rejects orders if any item lacks finite `weightKg > 0` (`"Requires clarification — missing valid capacity data"` — never silently assumes zero weight).
   - Verifies remaining `maxPackageCapacity - currentPackageCount` and `maxWeightKg - currentWeightKg` accommodate the order cleanly.

---

## 3. Distance & ETA Honesty Policy

When `GOOGLE_MAPS_API_KEY` is absent or Directions fails, `geometryType` returns `'STRAIGHT_LINE_FALLBACK'`, `isEstimate` is `true`, and `durationMinutes` is `null`. UI and API payloads explicitly surface `straight-line estimate` badges without fabricating road travel times.
