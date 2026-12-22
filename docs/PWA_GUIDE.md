# WayBasket — Progressive Web App (PWA) Guide (Phase 9 Stage B)

WayBasket is installable on mobile and desktop browsers via `public/manifest.json`, PNG icons (`192x192`, `512x512`), `public/sw.js`, `public/offline.html`, and `components/pwa/PwaClient.tsx`.

## Strict Offline Security Policy
1. **Allowlist-Only Caching:** `sw.js` caches only explicitly approved public static assets (`/manifest.json`, `/icon-192.png`, `/icon-512.png`, `/placeholder-product.svg`, `/offline.html`).
2. **Never Caches Private Data:** `/api/*`, `/admin`, `/business`, `/partner`, `/traveller`, `/orders`, `/customer/orders`, `/cart`, and `/notifications` are strictly excluded from caching.
3. **No Offline Queuing of Sensitive Actions:** Non-GET requests (checkout, settlements, Pickup PIN, Delivery PIN, uploads) return an immediate `503` offline JSON error rather than queuing locally.
4. **Honest Browser Limitations:** WayBasket does not claim continuous background GPS tracking is supported across all mobile browsers.

## UX Components
- Offline interruption banner when `navigator.onLine === false`
- New-version update prompt (`SKIP_WAITING`)
- Optional install prompt banner on `beforeinstallprompt`
- Clean offline fallback page (`/offline.html`)
