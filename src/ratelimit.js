/**
 * Passcode-guessing limiter for the sync function.
 *
 * Two counters guard a login attempt, both keyed on things the attacker
 * cannot forge cheaply:
 *   - the account (username): stops one account being ground down
 *   - the caller (client IP):  stops one machine spraying many usernames
 *
 * A failed attempt costs one token from each bucket. A success clears the
 * account's bucket, so a real user who fat-fingers their passcode twice is
 * never locked out for long.
 *
 * The store is in-memory, so it is per function instance: on Netlify that
 * means per warm lambda. That is enough to turn a 50 000-guesses-per-minute
 * attack into a trickle, but it is a speed bump, not a wall — a passcode
 * still needs to be long, and the PBKDF2 hash is what makes each guess slow.
 */

export const LIMITS = Object.freeze({
  // Per account, within WINDOW_MS.
  account: { max: 5, windowMs: 15 * 60 * 1000, lockoutMs: 15 * 60 * 1000 },
  // Per caller, within WINDOW_MS (covers spraying many usernames).
  caller: { max: 20, windowMs: 15 * 60 * 1000, lockoutMs: 30 * 60 * 1000 },
  // Bounds on the store itself, so memory cannot grow without limit.
  maxEntries: 10000,
  entryTtlMs: 60 * 60 * 1000
});

const now = () => Date.now();

/** A counter with a rolling window plus a hard lockout once it trips. */
function bucketFor(store, key, ttlMs, clock = now()) {
  const existing = store.get(key);
  if (existing && existing.lockedUntil && existing.lockedUntil > clock) return existing;
  if (existing && clock - existing.lastSeen > ttlMs) {
    store.delete(key);
    return null;
  }
  return existing || null;
}

function prune(store) {
  if (store.size <= LIMITS.maxEntries) return;
  const cutoff = now() - LIMITS.entryTtlMs;
  for (const [key, entry] of store) {
    if (entry.lastSeen < cutoff || (entry.lockedUntil && entry.lockedUntil < now())) store.delete(key);
  }
  // Still too big: drop the oldest insertions (Map keeps insertion order).
  while (store.size > LIMITS.maxEntries) store.delete(store.keys().next().value);
}

/**
 * Check whether an attempt may proceed.
 * @returns {{allowed: boolean, retryAfterSec?: number, scope?: 'account'|'caller', remaining?: number}}
 */
export function checkAttempt(store, { username, ip }, clock = now()) {
  for (const [scope, key, rule] of [
    ['account', `u:${username}`, LIMITS.account],
    ['caller', `ip:${ip}`, LIMITS.caller]
  ]) {
    const entry = bucketFor(store, key, LIMITS.entryTtlMs, clock);
    if (!entry) continue;
    if (entry.lockedUntil && entry.lockedUntil > clock) {
      return {
        allowed: false,
        scope,
        retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - clock) / 1000))
      };
    }
    if (entry.count >= rule.max && clock - entry.windowStart < rule.windowMs) {
      // Trip the lockout the moment the window is exhausted.
      entry.lockedUntil = clock + rule.lockoutMs;
      entry.lastSeen = clock;
      return { allowed: false, scope, retryAfterSec: Math.ceil(rule.lockoutMs / 1000) };
    }
  }
  return { allowed: true };
}

/** Record a failed attempt against both buckets. */
export function recordFailure(store, { username, ip }, clock = now()) {
  for (const [key, rule] of [
    [`u:${username}`, LIMITS.account],
    [`ip:${ip}`, LIMITS.caller]
  ]) {
    let entry = bucketFor(store, key, LIMITS.entryTtlMs, clock);
    if (!entry) {
      entry = { count: 0, windowStart: clock, lockedUntil: 0, lastSeen: clock };
      store.set(key, entry);
    }
    // An entry is only stale when its whole window has passed since it was
    // first opened; `>=` would reset a bucket touched within the same
    // millisecond, letting a fast attacker start over on every attempt.
    if (clock - entry.windowStart > rule.windowMs) {
      entry.count = 0;
      entry.windowStart = clock;
    }
    entry.count += 1;
    entry.lastSeen = clock;
    if (entry.count >= rule.max) entry.lockedUntil = clock + rule.lockoutMs;
  }
  prune(store);
}

/** A correct passcode clears the account's failures (but not the caller's). */
export function recordSuccess(store, { username }, clock = now()) {
  store.delete(`u:${username}`);
  const ipKeys = [];
  for (const key of store.keys()) if (key.startsWith('ip:')) ipKeys.push(key);
  for (const key of ipKeys) {
    const entry = store.get(key);
    if (entry) entry.lastSeen = clock;
  }
}

/** The caller's address as seen by Netlify, or 'unknown'. */
export function clientIp(req) {
  const forwarded = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || '';
  return String(forwarded).split(',')[0].trim() || 'unknown';
}
