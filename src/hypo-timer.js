/** Fixed hypo treatment + recheck timer. Pure/storage helpers only. */
export const HYPO_TREATMENT_CARBS_G = 15;
export const HYPO_RECHECK_MS = 15 * 60 * 1000;
export const HYPO_TIMER_KEY = 'glycobalance_hypo_timer_v1';

function storageOrDefault(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function normalizeHypoTimer(value) {
  if (!value || typeof value !== 'object') return null;
  const startedAt = Number(value.startedAt);
  const dueAt = Number(value.dueAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(dueAt) || dueAt <= startedAt) return null;
  return {
    startedAt,
    dueAt,
    carbs: HYPO_TREATMENT_CARBS_G,
    entryId: typeof value.entryId === 'string' ? value.entryId : null,
    notified: value.notified === true,
    acknowledged: value.acknowledged === true
  };
}

export function createHypoTimer(now = Date.now(), entryId = null) {
  return normalizeHypoTimer({
    startedAt: now,
    dueAt: now + HYPO_RECHECK_MS,
    entryId,
    notified: false,
    acknowledged: false
  });
}

export function loadHypoTimer(storage) {
  const store = storageOrDefault(storage);
  if (!store) return null;
  try { return normalizeHypoTimer(JSON.parse(store.getItem(HYPO_TIMER_KEY) || 'null')); }
  catch { return null; }
}

export function saveHypoTimer(timer, storage) {
  const store = storageOrDefault(storage);
  const normalized = normalizeHypoTimer(timer);
  if (!store) return normalized;
  try {
    if (normalized) store.setItem(HYPO_TIMER_KEY, JSON.stringify(normalized));
    else store.removeItem(HYPO_TIMER_KEY);
  } catch { /* storage unavailable: in-memory timer still renders */ }
  return normalized;
}

export function clearHypoTimer(storage) {
  return saveHypoTimer(null, storage);
}

export function hypoTimerState(timer, now = Date.now()) {
  const normalized = normalizeHypoTimer(timer);
  if (!normalized) return { status: 'none', remainingMs: 0, timer: null };
  const remainingMs = Math.max(0, normalized.dueAt - now);
  return {
    status: remainingMs > 0 ? 'counting' : 'due',
    remainingMs,
    timer: normalized
  };
}

export function formatHypoCountdown(remainingMs) {
  const totalSeconds = Math.max(0, Math.ceil(Number(remainingMs || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
