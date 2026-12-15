/**
 * Parent PIN: gates Settings/Sync/Danger zone in Child mode.
 * PIN is stored only as a salted SHA-256 hash on this phone.
 * Forgot PIN: no back door — recovery is clearing app data on the
 * phone (log/settings then re-import from family sync/backup), so
 * the PIN can never be bypassed to reach data or settings.
 */
export const PIN_KEY = 'glycobalance_parent_pin_v1';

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
  'There is no back door — that is what keeps settings safe. ' +
  'If the PIN is forgotten, a grown-up can clear GlycoBalance data ' +
  'in the phone browser/app settings, set the app up again, and ' +
  'rejoin family sync or import a backup to get the log back. ' +
  'Cloud family files are not deleted by clearing this phone.';
