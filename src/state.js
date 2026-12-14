/**
 * State: defaults, migration from older localStorage shapes, and
 * defensive load/save. Everything that touches storage lives here.
 */

import { DEFAULT_SLOTS, normalizeSlots, num } from './calc.js';

export const STORAGE_KEY = 'glycobalance_state_v4';
const LEGACY_KEYS = ['glycobalance_state_v3', 'glycobalance_state_v2'];
export const THEME_KEY = 'glycobalance_theme';

export const DEFAULT_QUICK_CARBS = Object.freeze([
  { label: 'Hypo fix', carbs: 15 },
  { label: 'Juice / tabs', carbs: 20 },
  { label: 'Snack', carbs: 30 },
  { label: 'Light meal', carbs: 45 },
  { label: 'Main meal', carbs: 60 }
]);

export function defaultState() {
  return {
    version: 4,
    settings: {
      targetBg: 5.5,
      dia: 4.0,
      roundStep: 0.05,
      scheduleMode: 'slots',
      flatIcr: 10,
      flatIsf: 2.5,
      slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
      settingsUpdatedAt: 0
    },
    quickCarbs: DEFAULT_QUICK_CARBS.map((q) => ({ ...q })),
    history: [],
    deletedIds: [],
    sync: { endpoint: '/api/sync', username: '', passcode: '', lastSyncTs: 0 }
  };
}

const clone = (v) => JSON.parse(JSON.stringify(v));

export function normalizeQuickCarbs(list) {
  const cleaned = (Array.isArray(list) ? list : [])
    .map((item, i) => {
      if (typeof item === 'number') {
        return Number.isFinite(item) && item > 0 ? { label: `Preset ${i + 1}`, carbs: item } : null;
      }
      if (!item || typeof item !== 'object') return null;
      const carbs = num(item.carbs ?? item.grams ?? item.g ?? item.value);
      if (carbs === null || carbs <= 0) return null;
      const label =
        (typeof item.label === 'string' && item.label.trim()) ||
        (typeof item.name === 'string' && item.name.trim()) ||
        `${carbs} g`;
      return { label: String(label).slice(0, 40), carbs: Math.round(carbs) };
    })
    .filter(Boolean);
  return cleaned.length ? cleaned : clone(DEFAULT_QUICK_CARBS);
}

function normalizeHistory(list) {
  return (Array.isArray(list) ? list : [])
    .map((h) => {
      if (!h || typeof h !== 'object') return null;
      const units = num(h.units);
      const timestamp = num(h.timestamp);
      if (units === null || units <= 0 || timestamp === null || timestamp <= 0) return null;
      const bg = num(h.bg);
      const carbs = num(h.carbs);
      return {
        id: typeof h.id === 'string' && h.id ? h.id.slice(0, 64) : `dose_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        units: Number(units.toFixed(2)),
        bg: bg === null ? null : Number(bg.toFixed(1)),
        carbs: carbs === null ? 0 : carbs,
        window: typeof h.window === 'string' ? h.window.slice(0, 40) : ''
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.timestamp - a.timestamp);
}

/** Coerce anything loaded from disk into a valid state object. */
export function migrate(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;

  const rs = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const settings = {
    targetBg: num(rs.targetBg) ?? base.settings.targetBg,
    dia: num(rs.dia) ?? base.settings.dia,
    roundStep: [0.05, 0.1, 0.5, 1].includes(num(rs.roundStep)) ? num(rs.roundStep) : 0.05,
    scheduleMode: rs.scheduleMode === '24h' ? '24h' : 'slots',
    flatIcr: num(rs.flatIcr) ?? num(rs.icr) ?? base.settings.flatIcr,
    flatIsf: num(rs.flatIsf) ?? num(rs.isf) ?? base.settings.flatIsf,
    slots: normalizeSlots(rs.slots || legacySlots(rs)),
    settingsUpdatedAt: num(rs.settingsUpdatedAt) ?? 0
  };

  const sync = raw.sync && typeof raw.sync === 'object' ? raw.sync : {};
  return {
    version: 4,
    settings,
    quickCarbs: normalizeQuickCarbs(raw.quickCarbs || raw.quickFoods),
    history: normalizeHistory(raw.history),
    deletedIds: (Array.isArray(raw.deletedIds) ? raw.deletedIds : []).filter((x) => typeof x === 'string').slice(0, 500),
    sync: {
      endpoint: typeof sync.endpoint === 'string' && sync.endpoint ? sync.endpoint : '/api/sync',
      username: typeof sync.username === 'string' ? sync.username : '',
      passcode: typeof sync.passcode === 'string' ? sync.passcode : '',
      lastSyncTs: num(sync.lastSyncTs) ?? 0
    }
  };
}

/** Convert the v2 `timeSlots` + `icr` map into slot objects. */
function legacySlots(rs) {
  if (!rs.timeSlots || !rs.icr || typeof rs.icr !== 'object') return null;
  const keys = [
    ['breakfast', 'Breakfast', '05:00', '11:00', 10],
    ['dinner', 'Lunch', '11:00', '16:00', 10],
    ['tea', 'Evening meal', '16:00', '21:00', 10],
    ['supper', 'Supper / night', '21:00', '05:00', 12]
  ];
  return keys.map(([key, name, defStart, defEnd, defIcr]) => ({
    id: `slot_${key}`,
    name,
    start: rs.timeSlots[key]?.start || defStart,
    end: rs.timeSlots[key]?.end || defEnd,
    icr: num(rs.icr[key]) ?? defIcr,
    isf: num(rs.isf) ?? 2.5
  }));
}

/** Read state from localStorage, falling back to older keys, then defaults. */
export function loadState(storage = globalThis.localStorage) {
  const read = (key) => {
    try {
      const raw = storage && storage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const current = read(STORAGE_KEY);
  if (current) return migrate(current);
  for (const key of LEGACY_KEYS) {
    const legacy = read(key);
    if (legacy) return migrate(legacy);
  }
  return defaultState();
}

/** @returns {boolean} false when the write failed (quota, private mode). */
export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadTheme(storage = globalThis.localStorage) {
  try {
    const t = storage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme, storage = globalThis.localStorage) {
  try {
    if (theme === 'light' || theme === 'dark') storage.setItem(THEME_KEY, theme);
    else storage.removeItem(THEME_KEY);
  } catch {
    /* ignore */
  }
}
