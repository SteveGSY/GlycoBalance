/* Pipsteady service worker.
 *
 * Update strategy (v4.56.0): app code must never lag a deploy.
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
const VERSION = 'pipsteady-v4.86.1';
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
  './src/grownup-contact.js',
  './src/recheck-reminder.js',
  './src/calendar-reminder.js',
  './src/dot-preference.js',
  './src/top5.js',
  './src/family-view.js',
  './about.html',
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

/* Check-again reminder, best effort only: if this service worker is
 * still alive at the due time it shows a notification. Browsers —
 * especially iOS — may stop the worker when the app is closed, and
 * there is no push server, so this can never be guaranteed. The app
 * says so and offers Add to Calendar as the reliable route. */
let recheckTimer = null;
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'glycobalance-cancel-recheck') {
    if (recheckTimer) clearTimeout(recheckTimer);
    recheckTimer = null;
    return;
  }
  if (data.type !== 'glycobalance-schedule-recheck') return;
  if (recheckTimer) clearTimeout(recheckTimer);
  const delay = Number(data.dueAt) - Date.now();
  if (!Number.isFinite(delay) || delay < 0 || delay > 60 * 60 * 1000) return;
  recheckTimer = setTimeout(() => {
    recheckTimer = null;
    self.registration.showNotification(
      String(data.title || 'Hey — time to check again'),
      {
        body: String(data.body || 'Tell a grown-up and check your glucose.'),
        tag: 'glycobalance-check-again',
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png'
      }
    ).catch(() => {});
  }, delay);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      return self.clients.openWindow('./');
    })
  );
});
