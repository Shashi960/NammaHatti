# NammaPete (ನಮ್ಮ ಪೇಟೆ) — On-Demand Delivery Partner Architecture & Acceptance Matrix

## 1. Stage A: Existing Architecture Audit

### Previous Route-Based Workflow (Superseded as Mandatory Prerequisite)
Previously, verified delivery partners had to create a `TravellerTrip` (`POST /api/traveller/trips`), query `GET /api/partner/opportunities?tripId=...`, and call `POST /api/partner/assignments/accept` with `{ tripId, orderIds }`.

### Preserved Optional Functionality
- `TravellerTripModel`, `RecurringCommuteModel`, `RoutePoolModel`, `/partner/trips/*`, `/partner/schedules/*`, and `/api/partner/opportunities` remain intact as optional advanced features.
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
5. Partner sees the order in **Active Deliveries**, taps **Go to Customer** (exact customer address & coordinates unlocked **only after pickup**), and completes delivery with the customer's 6-digit Delivery PIN.
6. If pickup is not verified within 20 minutes (including at the exact `now >= expiresAt` boundary), server-side expiry reconciliation (`reconcileExpiredReservations`, triggered both by `lib/reservationExpiryWorker.ts` and request-time reconciliation) atomically marks the reservation `EXPIRED`, invalidates `assignmentNonce` & Pickup PIN, releases uncollected packages back to `READY_FOR_PICKUP`, and never releases already-collected packages.

## 2. Migration Strategy (`Migration 011`)
- `scripts/migrations/011-on-demand-delivery-indexes.ts` (forward-only sequential number after `010-pricing-restructuring.ts`) adds/syncs indexes on `PickupReservation`, `Order`, `RoutePool`, and `PartnerProfile` without modifying historical completed/collected records.
- Supports `--dry-run` (default, 0 writes) and `--apply` (idempotent).

## 3. Modified Existing Assertions
- `scripts/test-tier1-acceptance.ts`: registered the 4 new operational partner routes (`availability`, `available-orders`, `orders/take`, `reservations/[reservationId]/release`) in the automated route-inventory guard; all 4 enforce `authorizeOperationalDeliveryPartner`.
- `scripts/test-browser-roles.ts`: updated the approved `/partner/home` check to verify `[data-testid="partner-on-demand-home"]` and `[data-testid="tab-available-orders"]` instead of the superseded `a[href="/partner/trips/new"]` primary CTA.

## 4. 70-Scenario Coverage Matrix

| Scenarios | Category | Covered By |
|---|---|---|
| 1–4 | Eligibility without trip, remote acceptance, service area | `test:on-demand` (`1-3, 8, 34-35`), `test:phase9a` (`15d`) |
| 5–7 | Unverified / rejected / suspended partner blocked | `test:on-demand` (`5-7`), `test:phase4b`, `test:tier1` |
| 8–10 | Unready / cancelled / reserved order excluded | `test:on-demand` (`1-3`, `11-16`) |
| 11–16 | 20-min server reservation, idempotent retry, concurrency, refresh/re-login/clock-skew resilience | `test:on-demand` (`11-16`), `test:browser` (`[13]`) |
| 17–22 | Server expiry, capacity release, PIN invalidation, delayed worker reconciliation, voluntary release, duplicate expiry idempotency | `test:on-demand` (`17-20, 22, 50`, `21`) |
| 23–31 | Pickup before/after expiry, pickup-vs-expiry race, collected package protection, partial multi-shop, duplicate/unauthorized PIN | `test:on-demand` (`23, 27, 30, 32, 36`), `test:phase7` |
| 32–41 | Go to Shop, pre-pickup address & delivery PIN masking, Go to Customer post-pickup, unassigned/expired access blocked, shop GPS tracking & revocation | `test:on-demand` (`1-3`, `11-16`, `23..54`), `test:phase6` |
| 42–49 | Mandatory confirmed location, GPS/manual/saved/landmark, invalid/unconfirmed/out-of-zone rejection, immutable order snapshot | `test:on-demand` (`42, 45, 47, 49`), `test:phase5`, `test:browser` |
| 50–60 | Zero earnings on expiry, no duplicate delivery fees, ledger integrity, urgent isolation, shared on-demand vs route-pool race, overlapping reservations, ACID fault rollback, admin RBAC & deadline preservation | `test:on-demand` (`Shared Assignment`, `Overlapping`, `ACID Fault Injection`, `55`, `59-60`), `test:phase8`, `test:pricing`, `test:acid`, `test:concurrency` |
| 61–70 | Partner login to Available Orders, Take Order UI, mobile countdown, Go to Shop/Customer, EN/KN mobile 0px overflow, retry/conflict refresh | `test:browser` (`[13]` + `[9]-[12]`) |
