/**
 * One-time signed recovery override codes.
 *
 * Stephen (the developer) holds the PRIVATE key offline. Only the
 * PUBLIC key below ships in the app, so nobody can forge a code
 * from the app source. A code is bound to one install ID, one
 * purpose (PIN reset or passphrase reset), and an expiry, and its
 * nonce hash is stored after use so the same code can never work
 * twice — copying a code to another phone, or reusing it later,
 * fails. It never unlocks encrypted data: it only authorises
 * setting a new PIN, or starting the passphrase reset that
 * re-locks family sync from data already on the phone.
 */
export const RECOVERY_PUBLIC_KEY_JWK = {
  kty: 'EC', crv: 'P-256',
  x: 'jeTJDyx3AsDhL4shKM4Y62SI0iSvg52hZ8QQLqVOOI8',
  y: 'vy2BnZWypvwasxuOSTn2giArBMW_EvgNT62EO34xv6E'
};
export const INSTALL_ID_KEY = 'glycobalance_install_id_v1';
export const USED_RECOVERY_KEY = 'glycobalance_recovery_used_v1';
export const RECOVERY_PURPOSES = ['pin-reset', 'passphrase-reset'];

export function installId(storage = globalThis.localStorage, cryptoImpl = globalThis.crypto) {
  try {
    const existing = storage && storage.getItem(INSTALL_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const bytes = cryptoImpl.getRandomValues(new Uint8Array(9));
    const id = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (storage) storage.setItem(INSTALL_ID_KEY, id);
    return id;
  } catch {
    return 'unknown-install';
  }
}

function b64urlToBytes(text) {
  const b64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function parseRecoveryCode(code) {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 2) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    if (!payload || payload.v !== 1) return null;
    if (!RECOVERY_PURPOSES.includes(payload.purpose)) return null;
    if (typeof payload.device !== 'string' || !payload.device) return null;
    if (!Number.isFinite(payload.exp)) return null;
    if (typeof payload.nonce !== 'string' || payload.nonce.length < 8) return null;
    return { payload, payloadPart: parts[0], signature: b64urlToBytes(parts[1]) };
  } catch {
    return null;
  }
}

async function nonceHash(nonce, cryptoImpl) {
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function usedHashes(storage) {
  try {
    const raw = storage && storage.getItem(USED_RECOVERY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

/**
 * Verify and consume a recovery code. Returns {ok:true} once;
 * every failure is plain and specific. Consumption is recorded
 * before returning ok, so a crash cannot make it reusable.
 */
export async function verifyRecoveryCode(code, {
  purpose, storage = globalThis.localStorage,
  now = Date.now(), cryptoImpl = globalThis.crypto,
  publicKeyJwk = RECOVERY_PUBLIC_KEY_JWK
} = {}) {
  const parsed = parseRecoveryCode(code);
  if (!parsed) return { ok: false, error: 'That recovery code is not recognised. Check it was copied in full.' };
  const { payload } = parsed;
  if (payload.purpose !== purpose) {
    return { ok: false, error: 'That recovery code is for a different reset, so it cannot be used here.' };
  }
  if (payload.device !== installId(storage, cryptoImpl)) {
    return { ok: false, error: 'That recovery code was made for a different phone or app copy, so it cannot be used here.' };
  }
  if (now > payload.exp) {
    return { ok: false, error: 'That recovery code has expired. Ask for a new one.' };
  }
  let valid = false;
  try {
    const key = await cryptoImpl.subtle.importKey(
      'jwk', publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    valid = await cryptoImpl.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' }, key, parsed.signature,
      new TextEncoder().encode(parsed.payloadPart));
  } catch { valid = false; }
  if (!valid) return { ok: false, error: 'That recovery code did not check out. It may have been changed or copied incompletely.' };
  const hash = await nonceHash(payload.nonce, cryptoImpl);
  const used = usedHashes(storage);
  if (used.includes(hash)) {
    return { ok: false, error: 'That recovery code has already been used. Each code works once only — ask for a new one.' };
  }
  try {
    if (storage) storage.setItem(USED_RECOVERY_KEY, JSON.stringify([...used, hash].slice(-50)));
  } catch {
    return { ok: false, error: 'This phone could not record the code as used, so it was not accepted. Try again.' };
  }
  return { ok: true };
}
