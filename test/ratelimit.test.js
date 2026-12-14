import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITS,
  checkAttempt,
  clientIp,
  recordFailure,
  recordSuccess
} from '../src/ratelimit.js';

const T0 = 1_700_000_000_000;
const who = (over = {}) => ({ username: 'stephen', ip: '203.0.113.7', ...over });

test('the first attempts are allowed', () => {
  const store = new Map();
  assert.equal(checkAttempt(store, who(), T0).allowed, true);
});

test('an account locks out after its allowed failures', () => {
  const store = new Map();
  for (let i = 0; i < LIMITS.account.max; i++) {
    assert.equal(checkAttempt(store, who(), T0 + i).allowed, true, `attempt ${i + 1} allowed`);
    recordFailure(store, who(), T0 + i);
  }
  const verdict = checkAttempt(store, who(), T0 + LIMITS.account.max);
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.scope, 'account');
  assert.ok(verdict.retryAfterSec > 0);
});

test('a locked account refuses even the correct passcode until the lockout ends', () => {
  const store = new Map();
  for (let i = 0; i < LIMITS.account.max; i++) recordFailure(store, who(), T0);
  assert.equal(checkAttempt(store, who(), T0 + 1000).allowed, false);
  // Lockout is 15 minutes.
  assert.equal(checkAttempt(store, who(), T0 + LIMITS.account.lockoutMs + 1).allowed, true);
});

test('a success clears the account bucket but not the caller bucket', () => {
  const store = new Map();
  for (let i = 0; i < 3; i++) recordFailure(store, who(), T0);
  recordSuccess(store, who(), T0 + 10);
  assert.equal(store.has('u:stephen'), false);
  assert.equal(store.get('ip:203.0.113.7').count, 3);
});

test('spraying many usernames from one address trips the caller bucket', () => {
  const store = new Map();
  for (let i = 0; i < LIMITS.caller.max; i++) {
    recordFailure(store, { username: `user${i}`, ip: '198.51.100.9' }, T0 + i);
  }
  const verdict = checkAttempt(store, { username: 'brand-new', ip: '198.51.100.9' }, T0 + 100);
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.scope, 'caller');
});

test('a different account from a different address is unaffected', () => {
  const store = new Map();
  for (let i = 0; i < LIMITS.account.max; i++) recordFailure(store, who(), T0);
  assert.equal(checkAttempt(store, { username: 'someone-else', ip: '192.0.2.44' }, T0 + 5).allowed, true);
});

test('the counter resets after the window, without waiting for the lockout', () => {
  const store = new Map();
  recordFailure(store, who(), T0);
  recordFailure(store, who(), T0 + 1);
  const later = T0 + LIMITS.account.windowMs + 5;
  assert.equal(checkAttempt(store, who(), later).allowed, true);
  recordFailure(store, who(), later);
  assert.equal(store.get('u:stephen').count, 1, 'window restarted');
});

test('the store is pruned so memory cannot grow without limit', () => {
  const store = new Map();
  const many = LIMITS.maxEntries + 500;
  for (let i = 0; i < many; i++) recordFailure(store, { username: `u${i}`, ip: `ip${i}` }, T0);
  assert.ok(store.size <= LIMITS.maxEntries * 2, `store size ${store.size}`);
});

test('clientIp prefers the Netlify header and falls back safely', () => {
  const req = (h) => ({ headers: new Headers(h) });
  assert.equal(clientIp(req({ 'x-nf-client-connection-ip': '203.0.113.5' })), '203.0.113.5');
  assert.equal(clientIp(req({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' })), '198.51.100.1');
  assert.equal(clientIp(req({})), 'unknown');
});
