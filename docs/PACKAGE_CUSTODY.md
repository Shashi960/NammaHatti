# WayBasket — Package Custody State Machine & Append-Only Ledger (Phase 7)

**Last Updated:** 2026-12-22  
**Branch:** `feat/waybasket-tier1`  
**Core Files:** `models/Package.ts` · `models/CustodyEvent.ts` · `lib/packageStateMachine.ts` · `lib/packageCustody.ts`

---

## 1. Custody State Machine (`PackageCustodyState`)

Controlled transitions defined in `lib/packageStateMachine.ts`:

- **Preparation & Pooling:** `CREATED` -> `PACKED` -> `READY_FOR_PICKUP` -> `ASSIGNED`
- **Transit & Handover:** `ASSIGNED` -> `PICKED_UP` -> `OUT_FOR_DELIVERY` -> `DELIVERED`
- **Controlled Exceptions:** `FAILED_DELIVERY`, `DAMAGED`, `LOST`, `RETURNED_TO_SHOP`, `DISPUTED`, `ADMIN_RESOLVED`

### Multi-Package Order Rollup Rules
- An order transitions to `PICKED_UP` only when **every** package belonging to that order has passed **Shop Pickup PIN verification** (`PICKED_UP`).
- A shop stop (`RoutePool.pickupStops`) closes (`isPickedUp: true`) and revokes `PartnerLiveLocation` shop GPS visibility only when all packages/orders for that shop in the pool are picked up.
- An order with `> 1` package **never transitions to `DELIVERED`** (`deriveOrderRollupFromPackages`) until all required packages are `DELIVERED` or formally resolved (`RETURNED_TO_SHOP` / `ADMIN_RESOLVED`); single-package delivery of a 2-package order transitions the order to `OUT_FOR_DELIVERY` and logs partial progress.

---

## 2. Append-Only Custody Ledger (`CustodyEventModel`)

Every physical custody change, assignment rotation, PIN verification, PIN reissue, or administrative override writes an immutable `CustodyEvent` record atomically inside the same `rs0` MongoDB transaction (`runWithTransaction`):

- **Recorded Fields:** `eventId` (unique `CE-...`), `packageId`, `orderId`, `orderReference`, `checkoutCode`, `previousState`, `newState`, `actorId`, `actorRole`, `assignmentId`, `verificationMethod`, `reason`, and `timestamp`.
- **Zero Secrets:** Raw PINs are **never** persisted in `reason` or `metadata`.
- **Database Mutability Lock:** `CustodyEventSchema.pre(['updateOne', 'findOneAndUpdate', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'], ...)` throws immediately on any update/delete attempt. Application APIs expose read-only history only.

---

## 3. Role Workflows & Controlled Admin Overrides

1. **Shop Handover (`POST /api/business/packages/[packageId]/verify-pickup`):** Partner presents their 6-digit Pickup PIN in person; shop enters it to transfer custody (`ASSIGNED` -> `PICKED_UP`). Direct `PUT /api/orders/[id]/status` (`PICKED_UP`) and `/pickup-stop` bypasses are rejected (`403`).
2. **Customer Drop-off (`POST /api/partner/packages/[packageId]/verify-delivery`):** Customer provides their 6-digit Delivery PIN in person; assigned partner verifies it to complete delivery (`DELIVERED`).
3. **Admin Exception Resolution (`POST /api/admin/packages/[packageId]/resolve`):** Requires `ADMIN` role, CSRF check, and mandatory `reason` (`>= 10` chars) for `FLAG_FAILED_DELIVERY`, `MARK_DAMAGED`, `MARK_LOST`, `MARK_RETURNED_TO_SHOP`, `REISSUE_PICKUP_PIN`, `REISSUE_DELIVERY_PIN`, or `ADMIN_RESOLVE_CUSTODY`. Writes both `CustodyEvent` and immutable `AdminAction` without revealing raw PINs.
