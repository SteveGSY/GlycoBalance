/**
 * Pip visibility preference, per phone only.
 * Child mode: Pip is always on. Adult mode: off by default, with a
 * Settings switch to turn a subtler adult Pip on. Never synced,
 * shared or backed up.
 */

export const ADULT_DOT_KEY = 'glycobalance_adult_dot_v1';

function storageOrDefault(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function loadAdultDotEnabled(storage) {
  const store = storageOrDefault(storage);
  if (!store) return false;
  try { return store.getItem(ADULT_DOT_KEY) === 'on'; }
  catch { return false; }
}

export function saveAdultDotEnabled(enabled, storage) {
  const store = storageOrDefault(storage);
  if (store) {
    try { store.setItem(ADULT_DOT_KEY, enabled ? 'on' : 'off'); } catch { /* ignore */ }
  }
  return Boolean(enabled);
}

export function clearAdultDotEnabled(storage) {
  const store = storageOrDefault(storage);
  if (!store) return;
  try { store.removeItem(ADULT_DOT_KEY); } catch { /* ignore */ }
}

/** Pip shows for every child phone; adults opt in per phone. */
export function dotVisible(ageMode, adultDotEnabled) {
  return ageMode === 'child' || adultDotEnabled === true;
}
