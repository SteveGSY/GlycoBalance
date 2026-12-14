/* GlycoBalance service worker — cache-first for the app shell. */
const VERSION = 'glycobalance-v4.5.0';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './src/ui.js',
  './src/calc.js',
  './src/state.js',
  './src/sync.js',
  './src/recovery.js',
  './src/host.js',
  './src/telegram.js',
  './manifest.json',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // The dev server has no cache headers; always fetch the HTML itself.
  if (request.mode === 'navigate' && new URL(request.url).searchParams.has('sw')) {
    // fallthrough handled below
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never cache the sync API.
  if (url.pathname.includes('/api/') || url.pathname.includes('/.netlify/')) return;

  // Navigations always try the network first: a stale cached page must never
  // outlive a deploy, and a 2 MB HTML file costs almost nothing to fetch.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Static assets: cache-first with a background refresh.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
