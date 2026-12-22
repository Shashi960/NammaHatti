# WayBasket — Delivery Partner Operational Guide

1. **Application & Manual Verification:** Apply via `/partner/verification` with full name, profile photo (face portrait only — **never** upload Aadhaar, PAN, driving licence scans, vehicle number plates, or video recordings), residential locality, vehicle type, and capacity.
2. **Verification Rules:** Verification requires explicit Admin completion of manual identity check (in-person or **live unrecorded** video call), contact check, age 18+ confirmation, and residential locality approval (`5 km` default, `7 km` maximum delivery radius). Approval does not represent government certification.
3. **Trips & Recurring Schedules:** Declare one-off trips (`/partner/trips/new`) or save recurring templates (`/partner/schedules`) and explicitly confirm each day's trip (`Confirm & Activate Trip`). Templates never auto-accept orders.
4. **Destination-Wise Pooling & Capacity:** Review destination groups and shop pickup stops (`/partner/routes` or trip matches). Select orders within your weight and package capacity and confirm acceptance atomically.
5. **Pickup & Delivery Handover:**
   - Tap **Navigate to Shop** and share optional consent-based GPS while heading to pickup.
   - Show your **6-digit Pickup PIN** to the shopkeeper so they confirm pickup.
   - Tap **Navigate to Customer**, collect the **6-digit Delivery PIN** from the customer on arrival, and enter it to complete delivery.
   - For COD orders, record exact cash collected in `/partner/earnings` and remit to platform operations per schedule.
6. **Locality Changes:** Request locality updates via `/partner/profile` — your existing approved locality stays active until Admin approves the change.
