/**
 * Parent PIN: gates Settings/Sync/Danger zone in Child mode.
 * PIN is stored only as a salted SHA-256 hash on this phone.
 * Forgot PIN: no secret back door. Recovery proves a grown-up via
 * Google sign-in / family passphrase / Dexcom password, then only
 * the PIN record is replaced — log and settings are preserved.
 */
export const PIN_KEY = 'glycobalance_parent_pin_v1';
export const ADULT_PIN_OPT_IN_KEY = 'glycobalance_adult_pin_opt_in_v1';

export function validPin(pin) {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}

async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadPinRecord(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(PIN_KEY);
    const rec = raw ? JSON.parse(raw) : null;
    return rec && typeof rec.salt === 'string' && typeof rec.hash === 'string' ? rec : null;
  } catch {
    return null;
  }
}

export function hasPin(storage = globalThis.localStorage) {
  return loadPinRecord(storage) !== null;
}

export async function setPin(pin, storage = globalThis.localStorage) {
  if (!validPin(pin)) return false;
  const salt = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const hash = await hashPin(pin, salt);
  try {
    storage.setItem(PIN_KEY, JSON.stringify({ salt, hash }));
    return true;
  } catch {
    return false;
  }
}

export async function verifyPin(pin, storage = globalThis.localStorage) {
  const rec = loadPinRecord(storage);
  if (!rec || !validPin(pin)) return false;
  return (await hashPin(pin, rec.salt)) === rec.hash;
}

export function clearPin(storage = globalThis.localStorage) {
  try { storage.removeItem(PIN_KEY); } catch { /* ignore */ }
}

export const FORGOT_PIN_TEXT =
  'Mistyped or forgotten? You do not lose anything. Prove you are ' +
  'the grown-up with Google sign-in, the family passphrase, or the ' +
  'Dexcom password, then set a new PIN. Your log and settings stay ' +
  'exactly as they are — only the PIN changes. There is no secret ' +
  'back door: each route checks a grown-up account or secret.';

export function adultPinOptedIn(storage = globalThis.localStorage) {
  try { return storage?.getItem(ADULT_PIN_OPT_IN_KEY) === '1'; } catch { return false; }
}
export function setAdultPinOptIn(on, storage = globalThis.localStorage) {
  try { on ? storage.setItem(ADULT_PIN_OPT_IN_KEY, '1') : storage.removeItem(ADULT_PIN_OPT_IN_KEY); return true; }
  catch { return false; }
}
export function pinRequired(ageMode, storage = globalThis.localStorage) {
  return ageMode === 'child' || adultPinOptedIn(storage);
}
