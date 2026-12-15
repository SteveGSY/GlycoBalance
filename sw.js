/* GlycoBalance service worker.
 *
 * Update strategy (v4.51.0): app code must never lag a deploy.
 * HTML, JS, CSS and the manifest are NETWORK-FIRST with cache fallback,
 * so an online load always runs the newest code as one consistent set,
 * and the cache only serves when offline. Icons are cache-first with a
 * background refresh — they don't change behaviour.
 *
 * Previously JS/CSS were cache-first with background refresh, which meant
 * the first load after a deploy ran the OLD code under the NEW html
 * (e.g. a new banner colour in CSS with old alert logic in JS).
 *
 * Keep VERSION in sync with src/version.js and package.json
 * (test/sw.test.js checks this).
 */
const VERSION = 'glycobalance-v4.51.0';
const SHELL = [
  './',
  './index.html',
  './privacy.html',
  './css/app.css',
  './src/ui.js',
  './src/ui-helpers.js',
  './src/calc.js',
  './src/alert.js',
  './src/hypo-timer.js',
  './src/ketone.js',
  './src/share.js',
  './src/familyshare.js',
  './src/cloudsync.js',
  './src/invite.js',
  './src/vendor/qrcode.mjs',
  './src/install.js',
  './src/setup.js',
  './src/disclaimer.js',
  './src/launch.js',
  './src/state.js',
  './src/dexcom.js',
  './src/dexcom-accuracy.js',
  './src/glucose-data.js',
  './src/glucose-insights.js',
  './src/glooko-import.js',
  './src/version.js',
  './src/wording.js',
  './src/parentlock.js',
  './src/biometric.js',
  './manifest.json',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // cache: 'reload' bypasses the HTTP cache so precaching a new
      // version can never store stale files under the new cache name.
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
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

function isAppCode(url, request) {
  if (request.mode === 'navigate') return true;
  return /\.(?:html|js|mjs|css|json)$/.test(url.pathname) || url.pathname.endsWith('/');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // version.json is the update check: NETWORK-ONLY, never cached and
  // never served stale. The check adds a cache-busting ?t= query;
  // url.pathname excludes the query, so this rule still matches.
  // Offline it simply fails and automatic checks stay silent — a
  // cached copy would defeat the whole check.
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (isAppCode(url, request)) {
    // Network-first: fresh code when online (revalidating past the HTTP
    // cache), cached copy only when the network fails, so offline use
    // still works and a reload can never mix old JS with new HTML/CSS.
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((hit) => hit || (request.mode === 'navigate' ? caches.match('./index.html') : undefined))
        )
    );
    return;
  }

  // Icons and other static assets: cache-first with a background refresh.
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
