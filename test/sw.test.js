import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/version.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('version is consistent across version.js, sw.js, package.json and index.html', () => {
  assert.match(read('sw.js'), new RegExp(`glycobalance-v${APP_VERSION.replaceAll('.', '\\.')}`));
  assert.equal(JSON.parse(read('package.json')).version, APP_VERSION);
  assert.match(read('index.html'), new RegExp(`id="aboutVersion"[^>]*>v${APP_VERSION.replaceAll('.', '\\.')}`));
});

test('service worker is network-first for app code, cache fallback offline', () => {
  const sw = read('sw.js');
  // App code (html/js/css/json + navigations) goes network-first...
  assert.match(sw, /isAppCode/);
  assert.match(sw, /fetch\(request, \{ cache: 'no-cache' \}\)/);
  // ...with the cache only as the offline fallback.
  assert.match(sw, /\.catch\(\(\) =>\s*caches/);
  // Precaching bypasses the HTTP cache so a new cache can't hold stale files.
  assert.match(sw, /cache: 'reload'/);
  // New worker activates immediately and old caches are deleted.
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(sw, /caches\.delete/);
});

test('registration checks for updates past the HTTP cache', () => {
  const ui = read('src/ui.js');
  assert.match(ui, /updateViaCache: 'none'/);
  assert.match(ui, /registration\.update\(\)/);
  assert.match(ui, /controllerchange/);
});
