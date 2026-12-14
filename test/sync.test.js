import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPayload, mergeResponse, sync } from '../src/sync.js';
import { defaultState } from '../src/state.js';

const signedIn = () => {
  const s = defaultState();
  s.sync.username = 'stephen';
  s.sync.passcode = '1234';
  s.history = [{ id: 'keep', timestamp: Date.now(), units: 2 }];
  return s;
};

const fakeFetch = (response) => async () => response;

test('buildPayload sends the legacy field names the function expects', () => {
  const p = buildPayload(signedIn());
  assert.equal(p.username, 'stephen');
  assert.ok(Array.isArray(p.quickFoods), 'server field name is quickFoods');
  assert.ok(Array.isArray(p.history));
});

test('sync returns signed-out without touching the network', async () => {
  const s = defaultState();
  let called = false;
  const r = await sync(s, { fetchImpl: async () => { called = true; } });
  assert.equal(r.ok, false);
  assert.equal(r.status, 'signed-out');
  assert.equal(called, false);
});

test('sync parses a good response', async () => {
  const r = await sync(signedIn(), {
    fetchImpl: fakeFetch({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, history: [] }) })
  });
  assert.equal(r.ok, true);
});

test('sync reports non-JSON and HTTP errors without throwing', async () => {
  const bad = await sync(signedIn(), {
    fetchImpl: fakeFetch({ ok: true, status: 200, text: async () => '<html>' })
  });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /unreadable/);

  const err = await sync(signedIn(), {
    fetchImpl: fakeFetch({ ok: false, status: 500, text: async () => JSON.stringify({ error: 'boom' }) })
  });
  assert.equal(err.ok, false);
  assert.equal(err.error, 'boom');
});

test('sync reports a network failure as a message', async () => {
  const r = await sync(signedIn(), {
    fetchImpl: async () => {
      throw new Error('Failed to fetch');
    }
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'Failed to fetch');
});

test('mergeResponse drops deleted ids and prefers newer remote settings', () => {
  const s = signedIn();
  s.deletedIds = ['gone'];
  s.settings.settingsUpdatedAt = 100;
  const merged = mergeResponse(s, {
    history: [{ id: 'keep' }, { id: 'gone' }],
    settings: { settingsUpdatedAt: 200, targetBg: 6 }
  });
  assert.deepEqual(merged.history.map((h) => h.id), ['keep']);
  assert.equal(merged.settings.targetBg, 6);
  assert.deepEqual(merged.deletedIds, []);
});

test('mergeResponse keeps local settings when the server copy is older', () => {
  const s = signedIn();
  s.settings.settingsUpdatedAt = 300;
  const merged = mergeResponse(s, { settings: { settingsUpdatedAt: 200, targetBg: 9 } });
  assert.equal(merged.settings.targetBg, s.settings.targetBg);
});

/* ------------------------------------------------------------- recovery */

test('the recovery endpoint sits beside the sync endpoint', async () => {
  const { recoveryUrl } = await import('../src/sync.js');
  assert.equal(recoveryUrl('/api/sync'), '/api/recover');
  assert.equal(recoveryUrl(''), '/api/recover');
  assert.equal(recoveryUrl('https://example.com/api/sync'), 'https://example.com/api/recover');
  assert.equal(recoveryUrl('/api/sync?x=1'), '/api/recover');
  assert.equal(recoveryUrl('/custom/hook'), '/custom/hook', 'left alone when it is not /sync');
});

test('a rate-limited recovery reply keeps its retry-after', async () => {
  const { resetWithRecovery } = await import('../src/sync.js');
  const result = await resetWithRecovery(
    { username: 'u', email: 'a@b.com', code: 'x', newPasscode: 'longenough12' },
    '/api/sync',
    {
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: 'Too many attempts. Try again in 15 min.', retryAfter: 900 }), {
          status: 429,
          headers: { 'content-type': 'application/json' }
        })
    }
  );
  assert.equal(result.ok, false);
  assert.equal(result.status, 'rate-limited');
  assert.equal(result.retryAfter, 900);
  assert.match(result.error, /15 min/);
});

test('a recovery request that cannot reach the server fails cleanly', async () => {
  const { setupRecovery } = await import('../src/sync.js');
  const result = await setupRecovery({ username: 'u', passcode: 'p', email: 'a@b.com' }, '/api/sync', {
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    }
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 'offline');
});
