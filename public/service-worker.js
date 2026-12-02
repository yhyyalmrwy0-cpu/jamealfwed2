const CACHE_NAME = 'jami-alfawaid-v4';
const PRECACHE_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/app_logo.svg",
  "/fonts/amiri-normal-400-arabic.woff2",
  "/fonts/amiri-normal-400-latin.woff2",
  "/fonts/amiri-normal-700-arabic.woff2",
  "/fonts/amiri-normal-700-latin.woff2",
  "/fonts/amiri-italic-400-arabic.woff2",
  "/fonts/amiri-italic-700-arabic.woff2",
  "/fonts/cairo-normal-400-arabic.woff2",
  "/fonts/cairo-normal-400-latin.woff2",
  "/fonts/cairo-normal-500-arabic.woff2",
  "/fonts/cairo-normal-600-arabic.woff2",
  "/fonts/cairo-normal-700-arabic.woff2",
  "/fonts/cairo-normal-700-latin.woff2",
  "/fonts/cairo-normal-800-arabic.woff2",
  "/fonts/cairo-normal-900-arabic.woff2",
  "/fonts/tajawal-normal-400-arabic.woff2",
  "/fonts/tajawal-normal-500-arabic.woff2",
  "/fonts/tajawal-normal-700-arabic.woff2",
  "/fonts/tajawal-normal-900-arabic.woff2"
];

// Install Event - Pre-cache core files
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Pre-caching core assets');
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// Activate Event - Clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('[Service Worker] Removing old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event - Serve from cache, fallback to network and dynamically cache
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  
  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        if (url.pathname.includes('/assets/')) {
          return cachedResponse;
        }

        fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
        }).catch(() => {});

        return cachedResponse;
      }

      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200) {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });

        return networkResponse;
      }).catch((err) => {
        if (event.request.mode === 'navigate') {
          return caches.match('/');
        }
        throw err;
      });
    })
  );
});
