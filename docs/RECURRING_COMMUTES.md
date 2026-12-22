# WayBasket — Recurring Commute Schedules (Phase 9 Stage B)

Verified, operational delivery partners can save recurring commute templates so they do not re-enter regular journeys every day.

## Key Safeguards
1. **No Auto-Acceptance:** `autoAcceptEnabled` is permanently `false`. Templates never accept customer orders automatically.
2. **Explicit Trip Activation:** Partners call `POST /api/partner/schedules/[id]/activate` with a `travelDate` (`YYYY-MM-DD`) to instantiate one `TravellerTrip` (`PLANNED`).
3. **Duplicate & Overlap Prevention:** Partial unique index `uniq_schedule_trip_per_day` prevents duplicate trips from the same schedule on the same date, and server-side time-window validation rejects overlapping `PLANNED`/`ACTIVE` trips on the same date (`409 Conflict`).
4. **Pause, Resume, Edit & Delete:** Paused or expired schedules cannot be activated; expired schedules cannot be resumed without extending `endDate`.
5. **Operational Authorization:** All endpoints enforce `authorizeOperationalDeliveryPartner()`, blocking customers, pending/rejected applicants, and suspended partners (`403`).

## API Endpoints
- `GET /api/partner/schedules` — List own recurring commute templates
- `POST /api/partner/schedules` — Create template (origin, destination, weekdays, times, vehicle, capacity, detour, date range)
- `GET / PATCH / DELETE /api/partner/schedules/[id]` — Read, pause/resume/edit, or soft-delete owned template
- `POST /api/partner/schedules/[id]/activate` — Explicitly confirm & create one `TravellerTrip`

## UI
- `/partner/schedules` — Manage recurring commute templates and activate trips.
