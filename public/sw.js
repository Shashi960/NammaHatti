// NammaPete Service Worker (Strict Public-Asset Allowlist)
// Security guarantee:
// - NEVER caches /api/* responses, authenticated HTML, financial records, PINs,
//   customer addresses, partner GPS coordinates, or private evidence.
// - NEVER queues offline financial transactions, pickup confirmations, or delivery PINs.

const CACHE_NAME = 'nammapete-public-v2';
const PUBLIC_PRECACHE_ALLOWLIST = [
  '/manifest.json',
  '/brand/icon-192.png',
  '/brand/icon-512.png',
  '/brand/nammapete-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/placeholder-product.svg',
  '/offline.html',
];

const SENSITIVE_PATH_PREFIXES = [
  '/api/',
  '/admin',
  '/business',
  '/partner',
  '/traveller',
  '/orders',
  '/customer/orders',
  '/cart',
  '/notifications',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PUBLIC_PRECACHE_ALLOWLIST))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache non-GET requests (checkout, PIN verification, settlements, uploads, etc.)
  if (req.method !== 'GET') {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            JSON.stringify({
              error: 'Internet connection required. NammaPete never queues financial, pickup, or delivery PIN actions offline.',
              offline: true,
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          )
      )
    );
    return;
  }

  // Never cache API calls or authenticated/sensitive routes
  if (SENSITIVE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Explicit allowlist cache-first for safe public static assets only
  if (PUBLIC_PRECACHE_ALLOWLIST.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  // Navigation fallback to offline.html when network is unavailable (no caching of live HTML)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/offline.html'))
    );
  }
});
