/**
 * High-glucose "check again" reminder (15 minutes, as Stephen asked;
 * the grown-up plan may differ and the UI says so). Persistent on
 * this phone only — never synced, shared or backed up. Dot voice is
 * opt-in by tap: speech only ever starts from the speaker button,
 * never automatically, and a Settings toggle can turn it off.
 */

export const RECHECK_REMINDER_MS = 15 * 60 * 1000;
export const RECHECK_REMINDER_KEY = 'glycobalance_recheck_reminder_v1';
export const DOT_VOICE_KEY = 'glycobalance_dot_voice_v1';
export const DOT_VOICE_TEXT = 'Hey, time to check again. Tell a grown-up and check your glucose.';

function storageOrDefault(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function normalizeRecheckReminder(value) {
  if (!value || typeof value !== 'object') return null;
  const startedAt = Number(value.startedAt);
  const dueAt = Number(value.dueAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(dueAt) || dueAt <= startedAt) return null;
  return {
    startedAt,
    dueAt,
    source: value.source === 'dose-log' ? 'dose-log' : 'routine',
    notified: value.notified === true,
    acknowledged: value.acknowledged === true
  };
}

export function createRecheckReminder(now = Date.now(), source = 'routine') {
  return normalizeRecheckReminder({
    startedAt: now,
    dueAt: now + RECHECK_REMINDER_MS,
    source,
    notified: false,
    acknowledged: false
  });
}

export function loadRecheckReminder(storage) {
  const store = storageOrDefault(storage);
  if (!store) return null;
  try { return normalizeRecheckReminder(JSON.parse(store.getItem(RECHECK_REMINDER_KEY) || 'null')); }
  catch { return null; }
}

export function saveRecheckReminder(reminder, storage) {
  const store = storageOrDefault(storage);
  const normalized = normalizeRecheckReminder(reminder);
  if (!store) return normalized;
  try {
    if (normalized) store.setItem(RECHECK_REMINDER_KEY, JSON.stringify(normalized));
    else store.removeItem(RECHECK_REMINDER_KEY);
  } catch { /* storage unavailable: in-memory reminder still renders */ }
  return normalized;
}

export function clearRecheckReminder(storage) {
  return saveRecheckReminder(null, storage);
}

export function recheckReminderState(reminder, now = Date.now()) {
  const normalized = normalizeRecheckReminder(reminder);
  if (!normalized) return { status: 'none', remainingMs: 0, reminder: null };
  const remainingMs = Math.max(0, normalized.dueAt - now);
  return {
    status: remainingMs > 0 ? 'counting' : 'due',
    remainingMs,
    reminder: normalized
  };
}

/** Dot voice defaults on, but only ever speaks from a speaker tap. */
export function loadDotVoiceEnabled(storage) {
  const store = storageOrDefault(storage);
  if (!store) return true;
  try { return store.getItem(DOT_VOICE_KEY) !== 'off'; }
  catch { return true; }
}

export function saveDotVoiceEnabled(enabled, storage) {
  const store = storageOrDefault(storage);
  if (store) {
    try { store.setItem(DOT_VOICE_KEY, enabled ? 'on' : 'off'); } catch { /* ignore */ }
  }
  return Boolean(enabled);
}

export function clearDotVoiceEnabled(storage) {
  const store = storageOrDefault(storage);
  if (!store) return;
  try { store.removeItem(DOT_VOICE_KEY); } catch { /* ignore */ }
}
