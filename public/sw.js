// PRO MART POS by WebRajya - PWA Service Worker (v4.0.0 - Cache Bust Icons & Network-First Bundles)
const CACHE_NAME = 'pro-mart-pos-v4';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json?v=4',
  '/logo.png?v=4',
  '/favicon.png?v=4',
  '/pwa-192x192.png?v=4',
  '/pwa-512x512.png?v=4',
  '/apple-touch-icon.png?v=4'
];

// Install event: Pre-cache core shell assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Cache addAll warning:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate event: Clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch event: Network-first with cache fallback for HTML/navigation; cache-first for static assets
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Don't intercept Supabase API calls, non-GET requests, or Vite dev assets
  if (
    request.method !== 'GET' || 
    request.url.includes('/@vite') ||
    request.url.includes('/@react-refresh') ||
    request.url.includes('/src/') ||
    request.url.includes('/node_modules/') ||
    request.url.includes('supabase.co') || 
    request.url.startsWith('chrome-extension')
  ) {
    return;
  }

  // Handle navigation requests
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => {
        return caches.match('/index.html') || caches.match('/');
      })
    );
    return;
  }

  // Network-first for JS/CSS assets so installed PWAs always get latest fixes immediately when online
  const isAppBundle = request.url.includes('/assets/') || request.url.endsWith('.js') || request.url.endsWith('.css');
  if (isAppBundle) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // For static images/icons: try cache first, fall back to network, then update cache
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        // Fetch in background to keep cache fresh (stale-while-revalidate)
        fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
          }
        }).catch(() => {/* offline */});
        return cachedResponse;
      }

      return fetch(request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(request, responseToCache);
        });

        return networkResponse;
      }).catch(() => {
        return caches.match(request);
      });
    })
  );
});
