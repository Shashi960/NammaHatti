# WayBasket — Customer Product Requests (Phase 9 Stage B)

Customers can request unavailable products and compare responses from verified local shops without exposing private contact details or exact residential addresses.

## Security & Privacy Design
1. **Privacy Masking:** `toProductRequestDTO()` strips `customerId`, email, phone number, and exact street addresses from all shop views. Shops receive only the approximate locality name (`customerLocality`).
2. **Verified Shops Only:** Only `VERIFIED` active stores may view open requests or submit offers (`403` for pending/rejected/suspended stores).
3. **No Auto-Payment:** Selecting an offer (`POST /api/product-requests/[id]/offers/[offerId]/select`) **never** creates a paid order. It creates/updates a real `Product` listing at the server-confirmed price & stock and returns a `cartItem` for standard checkout (`POST /api/checkout`).
4. **Expiry, Cancellation & Abuse Reporting:** Requests and offers carry explicit expiry timestamps; expired offers are rejected (`400`). Customers can cancel open requests, and any authenticated user can file an abuse report into `ProblemReport`.

## API Endpoints
- `GET / POST /api/product-requests` — List (role-scoped) & create product requests
- `GET / DELETE /api/product-requests/[id]` — Detail & cancel owned request
- `POST /api/product-requests/[id]/offers` — Submit/update verified shop offer
- `POST /api/product-requests/[id]/offers/[offerId]/select` — Select valid offer -> returns `cartItem`
- `POST /api/product-requests/[id]/report` — Report request/offer abuse

## UI
- `/customer/requests` — Customer request form, offer comparison, cart handoff, cancel & report
- `/business/requests` — Verified shop owner incoming request queue and offer submission
