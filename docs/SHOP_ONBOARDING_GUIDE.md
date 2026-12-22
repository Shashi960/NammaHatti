# WayBasket — Shop Owner Operational Guide

1. **Registration & Store Submission:** Sign in or register, switch to **Business** (`/business/stores/new`), enter shop details, pin exact coordinates on the map, upload shopfront photos, accept the draft Shop Agreement, and submit for Admin verification.
2. **While Pending:** Add draft products and stock under `/business/products` and `/business/inventory`. Pending stores are hidden from public customers until verified.
3. **Managing Orders & QR Labels:** When orders arrive (`/business/orders`), confirm stock, mark `PREPARING` -> `READY_FOR_PICKUP`, and print the QR package label (`PK-...`) containing only opaque IDs and destination locality (customer phone and street address are never shown).
4. **Pickup Handover (Pickup PIN):** When the verified delivery partner arrives, view their name/live tracking badge, ask for their **6-digit Pickup PIN**, and enter it in **Verify Pickup** to transfer package custody.
5. **Product Requests & Finances:** View open nearby requests in `/business/requests` to send confirmed price/availability offers, and track net payable sales, commissions, and manual settlements in `/business/finances`.
6. **Sensitive Changes:** Updating a verified store's name, category, address, coordinates, or phone creates a `pendingChanges` review request while keeping approved store details live.
