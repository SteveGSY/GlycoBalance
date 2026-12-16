/**
 * State: defaults, migration from older localStorage shapes, and
 * defensive load/save. Everything that touches storage lives here.
 */

import {
  DEFAULT_SLOTS,
  LIMITS,
  normalizeSlots,
  normalizeTargetRange,
  normalizeStackingThreshold,
  num
} from './calc.js';
import { KETONE_MAX, KETONE_THRESHOLD, ketoneBand } from './ketone.js';
import { normalizeDexcomComparison } from './dexcom-accuracy.js';

export const STORAGE_KEY = 'glycobalance_state_v4';
const LEGACY_KEYS = ['glycobalance_state_v3', 'glycobalance_state_v2'];
export const THEME_KEY = 'glycobalance_theme';
/**
 * Family-sync bookkeeping (device ID, sequence counter, which entry
 * versions have been shared, permanent-deletion tombstones, last
 * sync). Separate from the main state/backup: syncing merges entries
 * into the one continuous logbook, but this bookkeeping is local to
 * this device and never travels in a backup file.
 */
export const SYNC_STORAGE_KEY = 'glycobalance_sync_v1';

export const DEFAULT_QUICK_CARBS = Object.freeze([
  { label: 'Snack', carbs: 15 },
  { label: 'Bigger snack', carbs: 30 },
  { label: 'Light meal', carbs: 45 },
  { label: 'Main meal', carbs: 60 }
]);

export function defaultState() {
  return {
    version: 4,
    settings: {
      targetBg: 5.5,
      targetLow: 3.9,
      targetHigh: 10.0,
      dia: 4.0,
      roundStep: 0.05,
      roundingRule: 'nearest',
      scheduleMode: 'slots',
      flatIcr: 10,
      flatIsf: 2.5,
      // Stacking warning: prompt before logging when insulin on
      // board is at/above this many units (null = Off, 0 = Always).
      stackingWarnIobU: LIMITS.defaultStackingWarnIobU,
      slots: DEFAULT_SLOTS.map((s) => ({ ...s }))
    },
    quickCarbs: DEFAULT_QUICK_CARBS.map((q) => ({ ...q })),
    history: []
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
  const rows = (Array.isArray(list) ? list : [])
    .map((h) => {
      if (!h || typeof h !== 'object') return null;
      const timestamp = num(h.timestamp);
      if (timestamp === null || timestamp <= 0) return null;
      const bg = num(h.bg);
      // Soft-delete flag: only boolean true counts. Anything else
      // ("true", 1, objects from a hostile/old file) is stripped, so a
      // malformed row loads as a normal live entry rather than a
      // half-deleted one. deletedAt is kept only when it is a sane
      // timestamp; a deleted entry without one still stays deleted.
      const deleted = h.deleted === true;
      const deletedAtRaw = num(h.deletedAt);
      const deletedFields = deleted
        ? { deleted: true, deletedAt: deletedAtRaw !== null && deletedAtRaw > 0 ? deletedAtRaw : null }
        : {};
      const id =
        typeof h.id === 'string' && h.id
          ? h.id.slice(0, 64)
          : `${h.type === 'ketone' || h.type === 'ketone-declined' ? h.type : 'dose'}_${timestamp}_${Math.random().toString(36).slice(2, 8)}`;
      // Sync fields: updatedAt drives merge winner selection (legacy
      // entries fall back to their timestamp); seq/origin are the
      // per-device sequence used for gap detection. Malformed values
      // are stripped, never trusted.
      const updatedAtRaw = num(h.updatedAt);
      const dexcomCheck = normalizeDexcomComparison(h.dexcomCheck, timestamp);
      const dexcomFields = dexcomCheck ? { dexcomCheck } : {};
      const syncFields = {
        updatedAt:
          updatedAtRaw !== null && updatedAtRaw > 0 ? updatedAtRaw : deleted && deletedAtRaw ? deletedAtRaw : timestamp,
        ...(Number.isInteger(h.seq) && h.seq > 0 ? { seq: h.seq } : {}),
        ...(typeof h.origin === 'string' && h.origin ? { origin: h.origin.slice(0, 64) } : {})
      };

      // Ketone entries are a separate type with no units, so they can
      // never feed the insulin-on-board maths. Out-of-range readings in
      // stored/imported data are dropped, not trusted or clamped.
      if (h.type === 'ketone') {
        const ketones = num(h.ketones);
        if (ketones === null || ketones < 0 || ketones > KETONE_MAX) return null;
        const value = Number(ketones.toFixed(1));
        return {
          id,
          type: 'ketone',
          timestamp,
          ketones: value,
          // Band is recomputed, never trusted from the file.
          band: ketoneBand(value),
          bg: bg === null ? null : Number(bg.toFixed(1)),
          ...dexcomFields,
          ...syncFields,
          ...deletedFields
        };
      }

      // A declined ketone check is its own type with no units, so it can
      // never feed the insulin-on-board maths. It only exists for a
      // glucose over the ketone threshold; anything else is dropped.
      if (h.type === 'ketone-declined') {
        if (bg === null || bg <= KETONE_THRESHOLD || bg > LIMITS.bg.max) return null;
        return {
          id,
          type: 'ketone-declined',
          timestamp,
          bg: Number(bg.toFixed(1)),
          ...dexcomFields,
          ...syncFields,
          ...deletedFields
        };
      }

      if (h.type === 'hypo-treatment') {
        const carbs = num(h.carbs);
        return {
          id, type: 'hypo-treatment', timestamp,
          carbs: carbs === null ? 15 : Math.min(100, Math.max(0, carbs)),
          bg: bg === null ? null : Number(bg.toFixed(1)),
          ...dexcomFields, ...syncFields, ...deletedFields
        };
      }
      if (h.type === 'sensor-change') {
        return { id, type: 'sensor-change', timestamp, ...syncFields, ...deletedFields };
      }
      const units = num(h.units);
      if (units === null || units <= 0) return null;
      const carbs = num(h.carbs);
      return {
        id,
        type: 'dose',
        timestamp,
        // Cap at the same ceiling the dose field enforces: history feeds the
        // insulin-on-board maths, so an imported 999 U row must not
        // zero out recommendations for hours.
        units: Number(Math.min(units, LIMITS.units.max).toFixed(2)),
        bg: bg === null ? null : Number(bg.toFixed(1)),
        carbs: carbs === null ? 0 : carbs,
        window: typeof h.window === 'string' ? h.window.slice(0, 40) : '',
        ...dexcomFields,
        ...syncFields,
        ...deletedFields
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.timestamp - a.timestamp);
  // One row per id: duplicates would double-count IOB. If copies of
  // the same entry disagree about deletion, deleted wins (see
  // mergeHistoryEntries) so a deleted dose can never be resurrected
  // into insulin on board by a duplicate row.
  return mergeHistoryEntries([], rows);
}

/**
 * The JSON backup. State loaded from an older version may still carry
 * a legacy `sync` block (with a passcode) until it is next saved —
 * strip it, and the old `deletedIds` list, so a backup file never
 * hands either over. The Dexcom login lives under its own storage
 * key, never in state; strip any `dexcom` block too, so a backup can
 * never carry credentials even if state is ever polluted with one.
 */
export function buildExport(state, exportedAt = new Date().toISOString()) {
  const { sync, deletedIds, dexcom, cloud, cloudsync, google, ...rest } = state || {};
  if (rest.settings && typeof rest.settings === 'object' && 'dexcom' in rest.settings) {
    const { dexcom: _settingsDexcom, ...settings } = rest.settings;
    rest.settings = settings;
  }
  return { ...rest, exportedAt };
}

/** History without one entry (undo / permanent delete). New array. */
export function removeHistoryEntry(history, id) {
  return (Array.isArray(history) ? history : []).filter((h) => h && h.id !== id);
}

/**
 * Soft-delete one entry: it stays in the logbook, marked deleted, and
 * stops counting towards insulin on board and statistics (calc.js
 * excludes deleted entries). Undo-after-logging is different — that
 * removes the entry entirely via removeHistoryEntry.
 */
export function softDeleteHistoryEntry(history, id, deletedAt = Date.now()) {
  return (Array.isArray(history) ? history : []).map((h) =>
    h && h.id === id ? { ...h, deleted: true, deletedAt, updatedAt: deletedAt } : h
  );
}

/** Bring a soft-deleted entry back: it counts again from now on. */
export function restoreHistoryEntry(history, id, restoredAt = Date.now()) {
  return (Array.isArray(history) ? history : []).map((h) => {
    if (!h || h.id !== id) return h;
    const { deleted, deletedAt, ...rest } = h;
    // updatedAt stamps the restore so sync merge can tell it is newer
    // than the deletion it undoes.
    return { ...rest, updatedAt: restoredAt };
  });
}

/**
 * Merge two history lists by id (import merge, and de-duplication
 * within one list). Merge rule for copies of the same entry:
 *   - deleted beats live, whichever side it came from, so importing
 *     an older backup can never resurrect a deleted dose into
 *     insulin on board, and importing a backup where it was deleted
 *     deletes the live copy here;
 *   - if both copies are deleted, the newer deletedAt wins;
 *   - if both are live, the incoming copy wins (existing behaviour).
 * Result is newest-first by entry timestamp.
 */
export function mergeHistoryEntries(existing, incoming) {
  const byId = new Map();
  const consider = (entry, isIncoming) => {
    if (!entry || !entry.id) return;
    const current = byId.get(entry.id);
    if (!current) {
      byId.set(entry.id, entry);
      return;
    }
    const currentDeleted = current.deleted === true;
    const entryDeleted = entry.deleted === true;
    if (entryDeleted && !currentDeleted) byId.set(entry.id, entry);
    else if (currentDeleted && entryDeleted) {
      if ((num(entry.deletedAt) ?? 0) > (num(current.deletedAt) ?? 0)) byId.set(entry.id, entry);
    } else if (!currentDeleted && !entryDeleted && isIncoming) {
      byId.set(entry.id, entry);
    }
    // Live incoming over deleted current: keep deleted (never resurrect).
  };
  for (const h of Array.isArray(existing) ? existing : []) consider(h, false);
  for (const h of Array.isArray(incoming) ? incoming : []) consider(h, true);
  return [...byId.values()].sort((a, b) => b.timestamp - a.timestamp);
}

/** Coerce anything loaded from disk into a valid state object. */
export function migrate(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;

  const rs = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const settings = {
    targetBg: num(rs.targetBg) ?? base.settings.targetBg,
    ...normalizeTargetRange(rs),
    dia: num(rs.dia) ?? base.settings.dia,
    roundStep: [0.05, 0.1, 0.5, 1].includes(num(rs.roundStep)) ? num(rs.roundStep) : 0.05,
    roundingRule: ['nearest','down','up'].includes(rs.roundingRule) ? rs.roundingRule : 'nearest',
    scheduleMode: rs.scheduleMode === '24h' ? '24h' : 'slots',
    flatIcr: num(rs.flatIcr) ?? num(rs.icr) ?? base.settings.flatIcr,
    flatIsf: num(rs.flatIsf) ?? num(rs.isf) ?? base.settings.flatIsf,
    // Missing (older save/backup) gains the default warning level;
    // explicit null (Off) and 0 (Always) are preserved.
    stackingWarnIobU: normalizeStackingThreshold(
      'stackingWarnIobU' in rs ? rs.stackingWarnIobU : undefined
    ),
    slots: normalizeSlots(rs.slots || legacySlots(rs))
  };

  // Local-only: any legacy `sync` block (endpoint/username/passcode) or
  // `deletedIds` list in stored data or an old backup is dropped here, so
  // existing on-device data and old exports load cleanly and the old
  // passcode is not retained or re-saved.
  return {
    version: 4,
    settings,
    quickCarbs: normalizeQuickCarbs(raw.quickCarbs || raw.quickFoods),
    history: normalizeHistory(raw.history)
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
/**
 * True when a previous version of the app has already saved state on
 * this device. Must be checked BEFORE loadState()/saveState() run on
 * first load: init re-saves migrated state immediately, after which
 * a brand-new install is indistinguishable from an existing user.
 * First-use setup uses this so existing users are never forced
 * through it on upgrade.
 */
export function hasStoredState(storage = globalThis.localStorage) {
  try {
    return [STORAGE_KEY, ...LEGACY_KEYS].some((key) => {
      const raw = storage && storage.getItem(key);
      return typeof raw === 'string' && raw.length > 0;
    });
  } catch {
    return false;
  }
}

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

/**
 * Family-sync bookkeeping for this device:
 *   deviceId          stable ID stamped into new entry IDs/origin
 *   seqCounter        per-device sequence for gap detection
 *   shared            entryId -> updatedAt last included in a share
 *   lastSharedSettingsHash  hash of settings last included in a
 *                     completed share (null = never shared); local
 *                     settings differing from it are unsynced
 *   tombstones        permanent deletions to propagate [{id, updatedAt}]
 *   sharedTombstones  tombstone id -> updatedAt last shared
 *   lastShareAt       when this device last completed a share
 *   lastSync          {at, added, updated, duplicates, sharedAt} of
 *                     the last merge imported here
 */
export function defaultSyncState() {
  return {
    deviceId: `dev_${Math.random().toString(36).slice(2, 10)}`,
    seqCounter: 0,
    shared: {},
    lastSharedSettingsHash: null,
    tombstones: [],
    sharedTombstones: {},
    lastShareAt: null,
    lastSync: null
  };
}

function cleanIdMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    const n = num(value);
    if (id && id.length <= 64 && n !== null && n > 0) out[id] = n;
  }
  return out;
}

export function normalizeSyncState(raw) {
  const base = defaultSyncState();
  if (!raw || typeof raw !== 'object') return base;
  const tombstones = (Array.isArray(raw.tombstones) ? raw.tombstones : [])
    .filter((t) => t && typeof t.id === 'string' && t.id && num(t.updatedAt) > 0)
    .map((t) => ({ id: t.id.slice(0, 64), updatedAt: num(t.updatedAt) }));
  const lastSync =
    raw.lastSync && typeof raw.lastSync === 'object' && num(raw.lastSync.at) > 0
      ? {
          at: num(raw.lastSync.at),
          added: Math.max(0, Math.floor(num(raw.lastSync.added) ?? 0)),
          updated: Math.max(0, Math.floor(num(raw.lastSync.updated) ?? 0)),
          duplicates: Math.max(0, Math.floor(num(raw.lastSync.duplicates) ?? 0)),
          sharedAt: num(raw.lastSync.sharedAt)
        }
      : null;
  return {
    deviceId:
      typeof raw.deviceId === 'string' && raw.deviceId ? raw.deviceId.slice(0, 64) : base.deviceId,
    seqCounter: Number.isInteger(raw.seqCounter) && raw.seqCounter >= 0 ? raw.seqCounter : 0,
    shared: cleanIdMap(raw.shared),
    lastSharedSettingsHash:
      typeof raw.lastSharedSettingsHash === 'string' &&
      /^[0-9a-f]{8}$/.test(raw.lastSharedSettingsHash)
        ? raw.lastSharedSettingsHash
        : null,
    tombstones,
    sharedTombstones: cleanIdMap(raw.sharedTombstones),
    lastShareAt: num(raw.lastShareAt),
    lastSync
  };
}

export function loadSyncState(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(SYNC_STORAGE_KEY);
    return normalizeSyncState(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultSyncState();
  }
}

/** @returns {boolean} false when the write failed. */
export function saveSyncState(syncState, storage = globalThis.localStorage) {
  try {
    storage.setItem(SYNC_STORAGE_KEY, JSON.stringify(normalizeSyncState(syncState)));
    return true;
  } catch {
    return false;
  }
}

export function clearSyncState(storage = globalThis.localStorage) {
  try {
    storage.removeItem(SYNC_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Identity for a new entry created on this device: device-scoped
 * stable ID plus the next per-device sequence number. Mutates the
 * counter on syncState; caller persists it.
 */
export function nextEntryIdentity(syncState, type, timestamp = Date.now()) {
  syncState.seqCounter = (Number.isInteger(syncState.seqCounter) ? syncState.seqCounter : 0) + 1;
  const deviceShort = String(syncState.deviceId || 'dev').replace(/^dev_/, '').slice(0, 8);
  return {
    id: `${type}_${deviceShort}_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    seq: syncState.seqCounter,
    origin: syncState.deviceId,
    updatedAt: timestamp
  };
}

/** Record that these entry/tombstone versions were shared. */
export function markShared(syncState, entries, tombstones, sharedAt = Date.now(), settingsHash = null) {
  for (const entry of entries || []) {
    if (entry && entry.id) {
      syncState.shared[entry.id] = num(entry.updatedAt) ?? entry.timestamp;
    }
  }
  for (const t of tombstones || []) {
    if (t && t.id) syncState.sharedTombstones[t.id] = t.updatedAt;
  }
  if (typeof settingsHash === 'string' && /^[0-9a-f]{8}$/.test(settingsHash)) {
    syncState.lastSharedSettingsHash = settingsHash;
  }
  syncState.lastShareAt = sharedAt;
  return syncState;
}

/** Remember a permanent deletion so it can propagate on next share. */
export function recordTombstone(syncState, id, updatedAt = Date.now()) {
  const existing = syncState.tombstones.find((t) => t.id === id);
  if (existing) existing.updatedAt = Math.max(existing.updatedAt, updatedAt);
  else syncState.tombstones.push({ id, updatedAt });
  return syncState;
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

/**
 * Install / setup / update bookkeeping for this device: when the
 * first-run install guidance was seen, when first-use ratio setup
 * was completed (or silently grandfathered for existing users),
 * when the one-time browser install notice was dismissed,
 * and until when the update banner is snoozed. Separate from
 * the main state on purpose — these flags are local to this browser,
 * never travel in a backup export, and carry no health data.
 */
export const INSTALL_STORAGE_KEY = 'glycobalance_install_v1';

export function defaultInstallState() {
  return {
    firstRunSeenAt: null,
    setupCompletedAt: null,
    disclaimerAcknowledgedAt: null,
    lastRemindedAt: null,
    syncInstallNoticeSeenAt: null,
    updateSnoozedUntil: null,
    lastUpdateCheckedAt: null
  };
}

export function normalizeInstallState(raw) {
  const base = defaultInstallState();
  if (!raw || typeof raw !== 'object') return base;
  const time = (value) => {
    const n = num(value);
    return n !== null && n > 0 ? n : null;
  };
  return {
    firstRunSeenAt: time(raw.firstRunSeenAt),
    setupCompletedAt: time(raw.setupCompletedAt),
    disclaimerAcknowledgedAt: time(raw.disclaimerAcknowledgedAt),
    lastRemindedAt: time(raw.lastRemindedAt),
    syncInstallNoticeSeenAt: time(raw.syncInstallNoticeSeenAt),
    updateSnoozedUntil: time(raw.updateSnoozedUntil),
    lastUpdateCheckedAt: time(raw.lastUpdateCheckedAt)
  };
}

export function loadInstallState(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(INSTALL_STORAGE_KEY);
    return normalizeInstallState(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultInstallState();
  }
}

/** @returns {boolean} false when the write failed. */
export function saveInstallState(installState, storage = globalThis.localStorage) {
  try {
    storage.setItem(INSTALL_STORAGE_KEY, JSON.stringify(normalizeInstallState(installState)));
    return true;
  } catch {
    return false;
  }
}

export function clearInstallState(storage = globalThis.localStorage) {
  try {
    storage.removeItem(INSTALL_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
