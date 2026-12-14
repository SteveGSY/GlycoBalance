import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_API_ORIGIN, defaultEndpoint, detectHost, probeServer } from '../src/host.js';

test('GitHub Pages is recognised as a static-only host', () => {
  const host = detectHost('https://stevegsy.github.io/GlycoBalance/');
  assert.equal(host.kind, 'pages');
  assert.equal(host.label, 'GitHub Pages');
  assert.equal(host.needsApiOrigin, true);
});

test('a Pages URL with a hash and sub-path is still Pages', () => {
  assert.equal(detectHost('https://someone.github.io/app/index.html#calc').kind, 'pages');
});

test('a github.io lookalike is not treated as Pages', () => {
  // github.io.evil.com and notgithub.io are different hosts.
  assert.equal(detectHost('https://github.io.evil.com/app/').kind, 'netlify');
  assert.equal(detectHost('https://notgithub.io/app/').kind, 'netlify');
});

test('Netlify and custom domains are treated as server hosts', () => {
  assert.equal(detectHost('https://glycobal.netlify.app/').kind, 'netlify');
  assert.equal(detectHost('https://glycobalance.example.nhs.uk/').kind, 'netlify');
});

test('local development is recognised', () => {
  for (const url of [
    'http://localhost:8080/',
    'http://127.0.0.1:8888/index.html',
    'http://192.168.1.20:8080/',
    'file:///Users/me/Desktop/GlycoBalance/index.html'
  ]) {
    assert.equal(detectHost(url).kind, 'local', url);
  }
});

test('a nonsense URL does not throw', () => {
  const host = detectHost('not a url');
  assert.equal(host.kind, 'local');
  assert.equal(typeof host.label, 'string');
});

test('Pages copies point at the deployed API, not at themselves', () => {
  assert.equal(defaultEndpoint('pages'), `${DEFAULT_API_ORIGIN}/api/sync`);
  assert.equal(defaultEndpoint('netlify'), '/api/sync');
  assert.equal(defaultEndpoint('local'), `${DEFAULT_API_ORIGIN}/api/sync`);
});

/* ------------------------------------------------------------- probeServer */

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body)
});

const htmlResponse = (status) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => '<!DOCTYPE html><html><body>404</body></html>'
});

test('a live server with a ready database is reported available', async () => {
  const result = await probeServer(
    async () => jsonResponse({ ok: true, server: 'glycobalance-sync', database: 'ready' }),
    '/api/sync'
  );
  assert.equal(result.available, true);
  assert.equal(result.reason, 'Sync server ready');
});

test('a static host (HTML 404 page) is reported unavailable', async () => {
  const result = await probeServer(async () => htmlResponse(404), '/api/sync');
  assert.equal(result.available, false);
  assert.match(result.reason, /static files only/);
});

test('a server whose database is not ready is not silently accepted', async () => {
  const result = await probeServer(
    async () => jsonResponse({ ok: false, error: 'Sync server is up but its database is not ready: nope' }, 503),
    '/api/sync'
  );
  assert.equal(result.available, false);
  assert.match(result.reason, /database is not ready/);
});

test('a network failure is reported, not thrown', async () => {
  const result = await probeServer(async () => {
    throw new TypeError('Failed to fetch');
  }, '/api/sync');
  assert.equal(result.available, false);
  assert.equal(result.checked, true);
  assert.match(result.reason, /Could not reach/);
});

test('the probe sends a health action, not a sign-in attempt', async () => {
  let seen;
  await probeServer(async (url, init) => {
    seen = { url, body: JSON.parse(init.body), method: init.method };
    return jsonResponse({ ok: true, server: 'glycobalance-sync', database: 'ready' });
  }, 'https://glycobal.netlify.app/api/sync');
  assert.equal(seen.method, 'POST');
  assert.deepEqual(seen.body, { action: 'health' });
  assert.equal(seen.url, 'https://glycobal.netlify.app/api/sync');
});
