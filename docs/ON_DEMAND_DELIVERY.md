# NammaPete (ನಮ್ಮ ಪೇಟೆ) — On-Demand Delivery Partner Architecture

## 1. Stage A: Existing Architecture Audit

### Previous Route-Based Workflow (Superseded as Mandatory Prerequisite)
Previously, verified delivery partners had to:
1. Create a `TravellerTrip` (`POST /api/traveller/trips`) with origin, destination, departure time, and route geometry.
2. Call `GET /api/partner/opportunities?tripId=...` which ran `RouteMatchingService.findDestinationGroupedOpportunities()` requiring corridor proximity and residential locality radius matching.
3. Call `POST /api/partner/assignments/accept` with `{ tripId, orderIds }`, creating a `RoutePool` bound to `travellerTripId`.

### Preserved Optional Functionality
- `TravellerTripModel`, `RecurringCommuteModel`, `RoutePoolModel`, `/partner/trips/*`, `/partner/schedules/*`, and `/api/partner/opportunities` remain intact as optional advanced pooling/commute features.
- Historical `TravellerTrip`, `RoutePool`, `Order`, `Package`, and `CustodyEvent` records are never deleted or overwritten.

### New Simplified On-Demand Workflow
1. Verified partner opens `/partner/home` → **Available Orders** marketplace (`GET /api/partner/available-orders`), with no `TravellerTrip` required.
2. Partner taps **Take Order** → confirms the 20-minute pickup requirement → `POST /api/partner/orders/take` atomically creates:
   - `PickupReservation` (`status: 'ACTIVE'`, `reservedAt: now`, `expiresAt: now + 1200s`, `assignmentMode: 'ON_DEMAND'`, `assignmentNonce`, `acceptedCompensationPaise`)
   - `RoutePool` (`travellerTripId: undefined`, `assignmentMode: 'ON_DEMAND'`)
   - `Order` (`orderStatus: 'TRAVELLER_ASSIGNED'`, `travellerId`, `reservationId`)
   - `Package` (`custodyState: 'ASSIGNED'`, `assignedPartnerId`, `assignmentNonce`, scoped 6-digit `pickupPin` valid until `expiresAt`)
3. Partner sees live server-synced 20-minute countdown in **My Pickups**, taps **Go to Shop** (`https://www.google.com/maps/dir/?api=1&destination=LAT,LNG&travelmode=driving`), and presents the Pickup PIN.
4. Shop verifies Pickup PIN (`POST /api/business/packages/[packageId]/verify-pickup`), atomically checking `reservation.status === 'ACTIVE'` and `now < reservation.expiresAt`, transitioning custody to `PICKED_UP` and stopping the 20-minute countdown.
5. Partner sees the order in **Active Deliveries**, taps **Go to Customer** (exact customer address unlocked only after pickup), and completes delivery with the customer's 6-digit Delivery PIN.
6. If pickup is not verified within 20 minutes, server-side expiry reconciliation (`reconcileExpiredReservations`, triggered both by a background worker and request-time reconciliation) atomically marks the reservation `EXPIRED`, invalidates `assignmentNonce` & Pickup PIN, releases uncollected packages back to `READY_FOR_PICKUP`, and never releases already-collected packages.

## 2. Migration Strategy (`Migration 010`)
- Adds/ensures indexes on `PickupReservation`, `Order`, `RoutePool`, and `PartnerProfile` without modifying historical completed/collected records.
- Supports `--dry-run` (default) and `--apply`, idempotent re-runs, and safe preservation of any in-flight `ASSIGNED` orders.
