// Bump SW_VERSION whenever the precache list or fetch strategy changes.
// Cache names derive from it, so a bump makes the activate handler delete
// every older cache (including any stale precached files). Brand icons are
// additionally served network-first below, so replacing an icon file lands
// on the next visit even without a version bump.
const SW_VERSION = 'v2';
const STATIC_CACHE = `oversight-static-${SW_VERSION}`;
const API_CACHE = `oversight-api-${SW_VERSION}`;

const PRECACHE_URLS = [
  '/',
  '/offline.html',
  '/favicon.ico',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
];

// Install: precache essential assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  const currentCaches = [STATIC_CACHE, API_CACHE];
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => !currentCaches.includes(name))
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

// Fetch strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip chrome-extension, etc.
  if (!url.protocol.startsWith('http')) return;

  // API calls: network-first with cache fallback
  if (url.pathname.startsWith('/api/') || url.hostname !== self.location.hostname) {
    event.respondWith(networkFirst(request, API_CACHE));
    return;
  }

  // Brand icons (favicons, app icons, header logo): network-first.
  // These live at stable URLs, so cache-first would pin an old icon
  // forever after a rebrand; the cache remains the offline fallback.
  if (isBrandIcon(url.pathname)) {
    event.respondWith(networkFirst(request, STATIC_CACHE));
    return;
  }

  // Static assets (JS, CSS, images, fonts):
  // - Vite build output under /assets/ has a content hash in its filename,
  //   so it is immutable and safe to serve cache-first.
  // - Other files keep stable URLs (everything else in public/), so serve
  //   them stale-while-revalidate: instant from cache, refreshed in the
  //   background, and a replaced file lands by the next load.
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      url.pathname.startsWith('/assets/')
        ? cacheFirst(request, STATIC_CACHE)
        : staleWhileRevalidate(event, request, STATIC_CACHE)
    );
    return;
  }

  // HTML navigation: network-first with offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(navigationHandler(request));
    return;
  }

  // Default: network-first
  event.respondWith(networkFirst(request, STATIC_CACHE));
});

function isStaticAsset(pathname) {
  return /\.(js|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot)(\?.*)?$/.test(pathname);
}

function isBrandIcon(pathname) {
  return /^\/(favicon[^/]*|icon-\d+\.png|apple-touch-icon\.png)$/.test(pathname);
}

async function staleWhileRevalidate(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    // Keep the worker alive until the background refresh settles.
    event.waitUntil(refresh);
    return cached;
  }
  const response = await refresh;
  return response || new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
}

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    return cached || new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

async function navigationHandler(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(STATIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return caches.match('/offline.html');
  }
}
