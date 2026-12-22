# WayBasket — Unified Role Notification Centre (Phase 9 Stage B)

In-app notification centre supporting Customers, Shop Owners, Delivery Partners, and Administrators without paid SMS or external email dependencies.

## Features
- **Unread Counts & Bulk Read:** `GET /api/notifications` returns `{ unreadCount, notifications }`. Supports single-item mark-read (`POST /api/notifications/[id]/read`) and mark-all-read (`PUT /api/notifications`).
- **Deduplication:** Unique partial index `uniq_notification_dedupe` on `{ userId, dedupeKey }` ensures duplicate triggers never flood users.
- **Sensitive-Data Redaction:** `sanitizeNotificationPreview()` strips raw Pickup/Delivery PINs, OTPs, apartment/door numbers, and JWT tokens from notification titles and messages.
- **Preferences & Local Browser Push Consent:** `GET / PUT /api/notifications/preferences` persists per-user toggles (`inAppEnabled`, `orderUpdates`, `productRequests`, `commuteReminders`, `financeUpdates`, and explicit opt-in `browserPushConsent`).

## UI
- `/notifications` — Unified role-aware Notification Centre with unread badge, entity quick-links, and preferences drawer.
