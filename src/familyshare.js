/**
 * Family sync via share messages: a readable summary plus a compact,
 * machine-readable block that MERGES into the recipient's main
 * log as one continuous log (e.g. family tracking a child who
 * takes insulin). Pure: no DOM, no storage — unit-tested in
 * test/familyshare.test.js. WhatsApp is only the transport; there is
 * no server and nothing imports automatically — paste + preview +
 * confirm is the import step.
 *
 * Message shape (v3; v1/v2 messages from older app versions still
 * import — v1 entries only, v2 settings without the stacking-warning
 * level):
 *   <readable summary + sync instructions>
 *   --- GLYCOBALANCE SHARE v3 ---
 *   <base64url compact JSON>.<checksum>
 *   --- END GLYCOBALANCE SHARE ---
 *
 * v2/v3 also carry ALL calculation/logging settings (target, insulin
 * action, dose step, schedule mode, flat ratios, every meal time,
 * quick-carb presets and, from v3, the stacking-warning level —
 * there are no credentials in settings, and the
 * light/dark theme is deliberately excluded as a device-local
 * appearance choice). Settings never apply silently: the import
 * preview lists each difference old -> new with a tick box, and only
 * ticked settings apply on Merge. A last-shared settings hash tracks
 * whether local settings have changed since the last completed share,
 * so a settings-only change still produces a share update.
 *
 * Checking algorithm:
 * - Every entry carries a stable unique ID (device-scoped for entries
 *   created since v4.17). Same ID = same entry, never duplicated.
 * - Each entry carries updatedAt (creation, soft-delete and restore
 *   all stamp it). On merge, the newer updatedAt wins; on a tie,
 *   deleted beats live; remaining ties break deterministically on
 *   canonical content so two devices converge to the same log.
 * - Permanent deletions travel as tombstones (id + updatedAt), so a
 *   deleted entry cannot be resurrected by an older share.
 * - New entries carry a per-origin-device sequence number. An
 *   incremental share whose earliest sequence for a device is not
 *   preceded by entries the recipient already has is flagged as a
 *   likely gap ("ask for a full sync share").
 * - The manifest (sender device, full/incremental, payload count,
 *   sender total log count, latest entry time, hash of payload entry
 *   IDs) plus the block checksum detect truncated/corrupted messages:
 *   they are rejected whole, nothing merges.
 * - Importing the same message twice adds nothing the second time.
 *
 * Compact entry arrays (age = seconds before shared-at):
 *   dose:            [0, id, age, updatedAge, seq, originIdx, units, bg|null, carbs, windowIdx, deleted, dexcomCheck?]
 *   ketone:          [1, id, age, updatedAge, seq, originIdx, ketones, bg|null, deleted, dexcomCheck?]
 *   ketone-declined: [2, id, age, updatedAge, seq, originIdx, bg, deleted, dexcomCheck?]
 *   hypo-treatment:  [3, id, age, updatedAge, seq, originIdx, carbs, bg|null, deleted, dexcomCheck?]
 * dexcomCheck (only when a manual finger-prick was compared with
 * Dexcom) is [manualMmol, dexcomMmol, dexcomAgeSeconds,
 * checkedAgeSeconds, trendLabel]. Derived difference/verdict are
 * recomputed on import, never trusted.
 * seq 0 / originIdx -1 = legacy entry from before sequence tracking.
 * Tombstones: [id, updatedAge].
 */

import {
  DEFAULT_SLOTS,
  LIMITS,
  MEAL_ICONS,
  computeIOB,
  normalizeMealIcon,
  normalizeSlots,
  normalizeStackingThreshold,
  stackingThresholdLabel
} from './calc.js';
import { normalizeQuickCarbs } from './state.js';
import { KETONE_MAX, KETONE_THRESHOLD, ketoneBand } from './ketone.js';
import { buildLogSummary } from './share.js';
import { normalizeDexcomComparison } from './dexcom-accuracy.js';
import { APP_VERSION } from './version.js';

export const SHARE_BLOCK_START = '--- GLYCOBALANCE SHARE v3 ---';
export const SHARE_BLOCK_START_V2 = '--- GLYCOBALANCE SHARE v2 ---';
export const LEGACY_SHARE_BLOCK_START = '--- GLYCOBALANCE SHARE v1 ---';
const SHARE_BLOCK_STARTS = [SHARE_BLOCK_START, SHARE_BLOCK_START_V2, LEGACY_SHARE_BLOCK_START];
export const SHARE_BLOCK_END = '--- END GLYCOBALANCE SHARE ---';
/** One WhatsApp message must stay pasteable; sync data is never
 *  silently truncated to fit — oversize full shares are refused with
 *  a pointer to the backup file instead. */
export const SHARE_MESSAGE_MAX_LENGTH = 15000;
const MAX_PAYLOAD_ENTRIES = 2000;
const MAX_BLOCK_LENGTH = 60000;
const MAX_MESSAGE_LENGTH = 80000;
const MAX_IMPORT_AGE_MS = 30 * 24 * 3600 * 1000;
const MAX_FUTURE_MS = 15 * 60 * 1000;

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round = (n, dp) => Number(n.toFixed(dp));
export const entryUpdatedAt = (entry) =>
  finite(entry && entry.updatedAt) ?? finite(entry && entry.timestamp) ?? 0;

/* ------------------------------------------------------------ base64url */

function encodeBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(encoded) {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error('bad encoding');
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** FNV-1a hash (hex) — block checksum and manifest ID hash. */
/** FNV-1a checksum: detects accidental corruption only; NOT sender authentication. Preview-and-confirm remains required. */
// FNV-1a checksum: detects accidental damage only. It does NOT
// authenticate the sender; preview-and-confirm remains required.
export function shareHash(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const idsHash = (ids) => shareHash([...ids].sort().join('\n'));

function wrapBlock(encoded) {
  const lines = [];
  for (let i = 0; i < encoded.length; i += 72) lines.push(encoded.slice(i, i + 72));
  return lines.join('\n');
}


/* ------------------------------------------------------ settings sync */

/**
 * All settings that travel in a family share. Audit of state:
 * settings.{targetBg,dia,roundStep,scheduleMode,flatIcr,flatIsf,
 * stackingWarnIobU,slots} plus quickCarbs presets. There is no
 * dose-cap setting (the 30 U cap
 * is a hard safety limit in calc.js) and no credential-like field
 * anywhere in settings. Theme is stored separately and excluded on
 * purpose: appearance is a per-device choice, not a clinical setting.
 */
export const SHARED_SETTINGS_FIELDS = Object.freeze([
  'targetBg', 'targetLow', 'targetHigh', 'dia', 'roundStep', 'roundingRule', 'scheduleMode', 'flatIcr', 'flatIsf',
  'stackingWarnIobU', 'slots', 'quickCarbs'
]);
const ROUND_STEPS = [0.05, 0.1, 0.5, 1];
const MAX_SHARED_SLOTS = 24;
const MAX_SHARED_QUICK_CARBS = 20;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const cleanNum = (v, fallback, lo, hi) => clamp(finite(v) ?? fallback, lo, hi);

/** Canonical settings shape used for hashing, diffing and the payload. */
export function canonicalSharedSettings(settings, quickCarbs, { incomingShare = false } = {}) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const slots = normalizeSlots(Array.isArray(s.slots) && s.slots.length ? s.slots : DEFAULT_SLOTS)
    .slice(0, MAX_SHARED_SLOTS)
    .map((slot) => ({
      id: String(slot.id).slice(0, 64),
      name: String(slot.name).trim().slice(0, 40) || 'Slot',
      icon: normalizeMealIcon(slot.icon, slot),
      start: TIME_RE.test(slot.start) ? slot.start : '08:00',
      end: TIME_RE.test(slot.end) ? slot.end : '12:00',
      icr: round(cleanNum(slot.icr, 10, LIMITS.icr.min, LIMITS.icr.max), 3),
      isf: round(cleanNum(slot.isf, 2.5, LIMITS.isf.min, LIMITS.isf.max), 3)
    }));
  return {
    targetBg: round(cleanNum(s.targetBg, 5.5, LIMITS.targetBg.min, LIMITS.targetBg.max), 3),
    targetLow: incomingShare && s.targetLow === undefined ? undefined
      : round(cleanNum(s.targetLow, 3.9, LIMITS.targetLow.min, LIMITS.targetLow.max), 3),
    targetHigh: incomingShare && s.targetHigh === undefined ? undefined
      : round(cleanNum(s.targetHigh, 10, LIMITS.targetHigh.min, LIMITS.targetHigh.max), 3),
    dia: round(cleanNum(s.dia, 4, LIMITS.dia.min, LIMITS.dia.max), 3),
    roundStep: ROUND_STEPS.includes(finite(s.roundStep)) ? finite(s.roundStep) : 0.05,
    roundingRule: incomingShare && s.roundingRule===undefined ? undefined : (['nearest','down','up'].includes(s.roundingRule) ? s.roundingRule : 'nearest'),
    scheduleMode: s.scheduleMode === '24h' ? '24h' : 'slots',
    flatIcr: round(cleanNum(s.flatIcr, 10, LIMITS.icr.min, LIMITS.icr.max), 3),
    flatIsf: round(cleanNum(s.flatIsf, 2.5, LIMITS.isf.min, LIMITS.isf.max), 3),
    // undefined only for an incoming v2 share that predates this
    // setting: the diff then skips it instead of inventing a change.
    // Local settings always carry a value (migrate defaults it);
    // anything missing locally normalises to the default.
    stackingWarnIobU:
      incomingShare && s.stackingWarnIobU === undefined
        ? undefined
        : normalizeStackingThreshold(s.stackingWarnIobU),
    slots,
    quickCarbs: normalizeQuickCarbs(quickCarbs)
      .slice(0, MAX_SHARED_QUICK_CARBS)
      .map((q) => ({
        label: String(q.label).trim().slice(0, 40) || 'Preset',
        carbs: clamp(Math.round(q.carbs), 1, 300)
      }))
  };
}

export function sharedSettingsHash(settings, quickCarbs) {
  return shareHash(JSON.stringify(canonicalSharedSettings(settings, quickCarbs)));
}

/** True when local settings differ from the last completed share. */
export function settingsSharePending(settings, quickCarbs, syncState) {
  return sharedSettingsHash(settings, quickCarbs) !== (syncState && syncState.lastSharedSettingsHash);
}

function compactSharedSettings(canonical) {
  return [
    canonical.targetBg,
    canonical.dia,
    canonical.roundStep,
    canonical.scheduleMode === '24h' ? 1 : 0,
    canonical.flatIcr,
    canonical.flatIsf,
    // -1 encodes Off (null); 0 = Always; >0 = threshold units.
    canonical.stackingWarnIobU === null ? -1 : canonical.stackingWarnIobU,
    canonical.slots.map((s) => [s.id, s.name, s.start, s.end, s.icr, s.isf, s.icon]),
    canonical.quickCarbs.map((q) => [q.label, q.carbs]),
    canonical.roundingRule,
    canonical.targetLow,
    canonical.targetHigh
  ];
}

function failSettings(label) {
  fail(`Shared data has invalid settings (${label}). Nothing was merged.`);
}

/**
 * Strictly validate the compact settings block. Unlike migrate(),
 * which clamps old local data so it can load, shared clinical values
 * are rejected whole when out of range — never silently clamped into
 * a different dose calculation.
 */
function validateSharedSettings(raw, payloadVersion = 3) {
  // v3 settings carry the stacking-warning level (9 fields); v2
  // shares predate it (8 fields) and import with it absent.
  const expected = payloadVersion >= 3 ? 9 : 8;
  if (!Array.isArray(raw) || ![expected, expected + 1, expected + 3].includes(raw.length)) failSettings('shape');
  const [targetBg, dia, roundStep, mode, flatIcr, flatIsf] = raw;
  const stackingRaw = payloadVersion >= 3 ? raw[6] : undefined;
  const slots = raw[payloadVersion >= 3 ? 7 : 6];
  const quickCarbs = raw[payloadVersion >= 3 ? 8 : 7];
  const inRange = (v, lo, hi) => finite(v) !== null && v >= lo && v <= hi;
  if (!inRange(targetBg, LIMITS.targetBg.min, LIMITS.targetBg.max)) failSettings('target glucose');
  if (!inRange(dia, LIMITS.dia.min, LIMITS.dia.max)) failSettings('insulin action time');
  if (!ROUND_STEPS.includes(roundStep)) failSettings('dose step');
  if (mode !== 0 && mode !== 1) failSettings('schedule mode');
  if (!inRange(flatIcr, LIMITS.icr.min, LIMITS.icr.max)) failSettings('flat carb ratio');
  if (!inRange(flatIsf, LIMITS.isf.min, LIMITS.isf.max)) failSettings('flat correction ratio');
  // -1 = Off, 0 = Always, otherwise threshold units in range.
  let stackingWarnIobU;
  if (payloadVersion >= 3) {
    if (stackingRaw === -1) stackingWarnIobU = null;
    else if (inRange(stackingRaw, LIMITS.stackingWarn.min, LIMITS.stackingWarn.max)) {
      stackingWarnIobU = round(stackingRaw, 2);
    } else failSettings('stacking warning level');
  }
  if (!Array.isArray(slots) || !slots.length || slots.length > MAX_SHARED_SLOTS) failSettings('meal times');
  const slotIds = new Set();
  const cleanSlots = slots.map((row) => {
    // Seven fields carry the Settings-chosen meal icon. Six-field
    // rows from older versions still import and gain a sensible
    // default icon; a present-but-unknown icon is rejected whole,
    // like every other invalid shared setting.
    if (!Array.isArray(row) || (row.length !== 6 && row.length !== 7)) failSettings('meal time');
    const [id, name, start, end, icr, isf, icon] = row;
    if (typeof id !== 'string' || !id || id.length > 64 || /[\s<>"']/.test(id)) failSettings('slot ID');
    if (slotIds.has(id)) failSettings('duplicated slot ID');
    slotIds.add(id);
    if (typeof name !== 'string' || !name.trim() || name.length > 40) failSettings('slot name');
    if (!TIME_RE.test(start) || !TIME_RE.test(end)) failSettings('slot times');
    if (!inRange(icr, LIMITS.icr.min, LIMITS.icr.max)) failSettings('slot carb ratio');
    if (!inRange(isf, LIMITS.isf.min, LIMITS.isf.max)) failSettings('slot correction ratio');
    if (row.length === 7 && !MEAL_ICONS.includes(icon)) failSettings('meal icon');
    return {
      id,
      name: name.trim(),
      icon: row.length === 7 ? icon : normalizeMealIcon(null, { id, name }),
      start,
      end,
      icr: round(icr, 3),
      isf: round(isf, 3)
    };
  });
  if (!Array.isArray(quickCarbs) || !quickCarbs.length || quickCarbs.length > MAX_SHARED_QUICK_CARBS) {
    failSettings('quick carb presets');
  }
  const cleanQuick = quickCarbs.map((row) => {
    if (!Array.isArray(row) || row.length !== 2) failSettings('quick carb preset');
    const [label, carbs] = row;
    if (typeof label !== 'string' || !label.trim() || label.length > 40) failSettings('preset label');
    if (!Number.isInteger(carbs) || carbs < 1 || carbs > 300) failSettings('preset carbs');
    return { label: label.trim(), carbs };
  });
  const targetLow = raw[expected + 1];
  const targetHigh = raw[expected + 2];
  if (raw.length === expected + 3) {
    if (!inRange(targetLow, LIMITS.targetLow.min, LIMITS.targetLow.max)) failSettings('target range low');
    if (!inRange(targetHigh, LIMITS.targetHigh.min, LIMITS.targetHigh.max)) failSettings('target range high');
    if (targetHigh < targetLow + 0.5) failSettings('target range');
    if (targetBg < targetLow || targetBg > targetHigh) failSettings('target inside range');
  }
  return {
    targetBg: round(targetBg, 3),
    targetLow: raw.length === expected + 3 ? round(targetLow, 3) : undefined,
    targetHigh: raw.length === expected + 3 ? round(targetHigh, 3) : undefined,
    dia: round(dia, 3),
    roundStep,
    roundingRule: ['nearest','down','up'].includes(raw[expected]) ? raw[expected] : undefined,
    scheduleMode: mode === 1 ? '24h' : 'slots',
    flatIcr: round(flatIcr, 3),
    flatIsf: round(flatIsf, 3),
    stackingWarnIobU,
    slots: cleanSlots,
    quickCarbs: cleanQuick
  };
}

const fmtSettingNum = (n) => String(round(n, 3));
const fmtQuickCarbs = (list) => list.map((q) => `${q.label} ${q.carbs} g`).join(', ');

/**
 * Human-readable settings diff for the import preview. Every changed
 * setting is one tickable item (per-field for slots); unchanged
 * settings are counted only. All items start ticked in the UI, so
 * OK/Merge imports entries + all settings in one tap.
 */
export function diffSharedSettings(currentSettings, currentQuickCarbs, incoming) {
  const current = canonicalSharedSettings(currentSettings, currentQuickCarbs);
  const next = canonicalSharedSettings(incoming, incoming && incoming.quickCarbs, {
    incomingShare: true
  });
  const changes = [];
  let unchangedCount = 0;
  const compare = (id, label, from, to, format = fmtSettingNum) => {
    if (from === to) unchangedCount++;
    else changes.push({ id, label: `${label}: ${format(from)} → ${format(to)}` });
  };
  compare('targetBg', 'Target glucose (mmol/L)', current.targetBg, next.targetBg);
  if (next.targetLow !== undefined) compare('targetLow', 'Target range low (mmol/L)', current.targetLow, next.targetLow);
  if (next.targetHigh !== undefined) compare('targetHigh', 'Target range high (mmol/L)', current.targetHigh, next.targetHigh);
  compare('dia', 'Insulin action time (h)', current.dia, next.dia);
  compare('roundStep', 'Injection device step (U)', current.roundStep, next.roundStep);
  if (next.roundingRule !== undefined) compare('roundingRule', 'Dose rounding rule', current.roundingRule, next.roundingRule, (v)=>v);
  compare(
    'scheduleMode',
    'Ratio schedule',
    current.scheduleMode,
    next.scheduleMode,
    (v) => (v === '24h' ? 'Same ratios all day' : 'Meal times')
  );
  compare('flatIcr', 'All-day carb ratio (ICR, g per unit)', current.flatIcr, next.flatIcr);
  compare('flatIsf', 'All-day correction ratio (ISF, mmol/L per unit)', current.flatIsf, next.flatIsf);
  // Absent on v2 shares: skip entirely rather than invent a change.
  if (next.stackingWarnIobU !== undefined) {
    compare(
      'stackingWarnIobU',
      'Stacking warning level',
      current.stackingWarnIobU,
      next.stackingWarnIobU,
      (v) => stackingThresholdLabel(v)
    );
  }
  if (JSON.stringify(current.quickCarbs) === JSON.stringify(next.quickCarbs)) unchangedCount++;
  else {
    changes.push({
      id: 'quickCarbs',
      label: `Quick carb presets: ${fmtQuickCarbs(current.quickCarbs)} → ${fmtQuickCarbs(next.quickCarbs)}`
    });
  }

  const currentById = new Map(current.slots.map((s) => [s.id, s]));
  const nextById = new Map(next.slots.map((s) => [s.id, s]));
  for (const slot of next.slots) {
    const mine = currentById.get(slot.id);
    if (!mine) {
      changes.push({
        id: `slot-added:${slot.id}`,
        label:
          `New meal time ${slot.icon} “${slot.name}” ${slot.start}–${slot.end}, ` +
          `ICR ${fmtSettingNum(slot.icr)} g per unit, ISF ${fmtSettingNum(slot.isf)} mmol/L per unit — add it`
      });
      continue;
    }
    compare(`slot:${slot.id}:name`, 'Time slot name', mine.name, slot.name, (v) => `“${v}”`);
    compare(`slot:${slot.id}:icon`, `${mine.name} icon`, mine.icon, slot.icon, (v) => v);
    // Meal times are one tickable setting, shown as a whole window so
    // a shifted breakfast reads "Breakfast meal time: 06:00–10:00 →
    // 07:00–11:00", never as two separate half-changes.
    compare(
      `slot:${slot.id}:times`,
      `${mine.name} meal time`,
      `${mine.start}–${mine.end}`,
      `${slot.start}–${slot.end}`,
      (v) => v
    );
    compare(`slot:${slot.id}:icr`, `${mine.name} carb ratio (ICR, g per unit)`, mine.icr, slot.icr);
    compare(
      `slot:${slot.id}:isf`,
      `${mine.name} correction ratio (ISF, mmol/L per unit)`,
      mine.isf,
      slot.isf
    );
  }
  for (const slot of current.slots) {
    if (!nextById.has(slot.id)) {
      changes.push({
        id: `slot-removed:${slot.id}`,
        label: `Remove meal time “${slot.name}” ${slot.start}–${slot.end}`
      });
    }
  }
  const commonCurrentOrder = current.slots.filter((s) => nextById.has(s.id)).map((s) => s.id);
  const commonNextOrder = next.slots.filter((s) => currentById.has(s.id)).map((s) => s.id);
  if (JSON.stringify(commonCurrentOrder) === JSON.stringify(commonNextOrder)) unchangedCount++;
  else changes.push({ id: 'slots-order', label: 'Time slot order changed to match the sender' });

  return { changes, unchangedCount, current, incoming: next };
}

/**
 * Apply only the accepted (ticked) setting changes. Rejected settings
 * keep the recipient's values. Returns app-shaped settings/quickCarbs.
 */
export function applySharedSettings(currentSettings, currentQuickCarbs, incoming, acceptedIds) {
  const accepted = new Set(acceptedIds || []);
  const { changes, current, incoming: next } = diffSharedSettings(
    currentSettings,
    currentQuickCarbs,
    incoming
  );
  const applied = changes.filter((c) => accepted.has(c.id)).map((c) => c.id);
  const result = JSON.parse(JSON.stringify(current));
  for (const field of ['targetBg', 'targetLow', 'targetHigh', 'dia', 'roundStep', 'roundingRule', 'scheduleMode', 'flatIcr', 'flatIsf', 'stackingWarnIobU']) {
    if (accepted.has(field)) result[field] = next[field];
  }
  if (accepted.has('quickCarbs')) result.quickCarbs = JSON.parse(JSON.stringify(next.quickCarbs));

  let slots = result.slots.filter(
    (slot) => !(accepted.has(`slot-removed:${slot.id}`) && !next.slots.some((s) => s.id === slot.id))
  );
  for (const slot of next.slots) {
    const mine = slots.find((s) => s.id === slot.id);
    if (!mine) {
      if (accepted.has(`slot-added:${slot.id}`)) slots.push({ ...slot });
      continue;
    }
    for (const field of ['name', 'icon', 'icr', 'isf']) {
      if (accepted.has(`slot:${slot.id}:${field}`)) mine[field] = slot[field];
    }
    if (accepted.has(`slot:${slot.id}:times`)) {
      mine.start = slot.start;
      mine.end = slot.end;
    }
  }
  if (accepted.has('slots-order')) {
    const rank = new Map(next.slots.map((s, i) => [s.id, i]));
    slots = slots
      .map((slot, i) => ({ slot, i }))
      .sort((a, b) => (rank.get(a.slot.id) ?? 1000 + a.i) - (rank.get(b.slot.id) ?? 1000 + b.i))
      .map(({ slot }) => slot);
  }
  // Never leave the app with no slot: if accepted removals emptied the
  // list (and no addition was accepted), keep the recipient's first.
  if (!slots.length) slots = [{ ...current.slots[0] }];
  result.slots = slots;

  const { quickCarbs, ...settings } = result;
  return { settings, quickCarbs, applied, appliedCount: applied.length };
}

/* ------------------------------------------------------- unsynced state */

/**
 * Entries/tombstones not yet included in a completed share from this
 * device. syncState.shared maps entryId -> updatedAt last shared;
 * syncState.sharedTombstones maps id -> updatedAt last shared.
 * An entry edited/deleted/restored after sharing (newer updatedAt)
 * becomes unsynced again, so deletions and updates propagate.
 */
export function unsyncedEntries(history, syncState) {
  const shared = (syncState && syncState.shared) || {};
  return (Array.isArray(history) ? history : []).filter(
    (entry) => entry && entry.id && (shared[entry.id] ?? -1) < entryUpdatedAt(entry)
  );
}

export function unsyncedTombstones(syncState) {
  const shared = (syncState && syncState.sharedTombstones) || {};
  return ((syncState && syncState.tombstones) || []).filter(
    (t) => t && t.id && (shared[t.id] ?? -1) < (finite(t.updatedAt) ?? 0)
  );
}

/* ------------------------------------------------------------- building */

function validSenderEntry(entry) {
  if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id) return false;
  if (finite(entry.timestamp) === null || entry.timestamp <= 0) return false;
  if (entry.dexcomCheck !== undefined) {
    const check = normalizeDexcomComparison(entry.dexcomCheck, entry.timestamp);
    if (!check) return false;
    if (finite(entry.bg) !== null && Math.abs(entry.bg - check.manualMmol) > 0.05) return false;
  }
  if (entry.type === 'ketone') {
    const k = finite(entry.ketones);
    return k !== null && k >= 0 && k <= KETONE_MAX;
  }
  if (entry.type === 'hypo-treatment') { const c=finite(entry.carbs); return c!==null && c>=0 && c<=100; }
  if (entry.type === 'sensor-change') return true;
  if (entry.type === 'ketone-declined') {
    const bg = finite(entry.bg);
    return bg !== null && bg > KETONE_THRESHOLD && bg <= LIMITS.bg.max;
  }
  const units = finite(entry.units);
  return units !== null && units > 0 && units <= LIMITS.units.max;
}

function compactPayload(entries, tombstones, meta) {
  const windows = [];
  const devices = [];
  const indexOf = (list, value) => {
    if (typeof value !== 'string' || !value.trim()) return -1;
    const clean = value.trim().slice(0, 64);
    let idx = list.indexOf(clean);
    if (idx === -1) {
      list.push(clean);
      idx = list.length - 1;
    }
    return idx;
  };
  const age = (ts) => Math.max(0, Math.round((meta.at - ts) / 1000));
  const bgOrNull = (bg) => {
    const n = finite(bg);
    return n === null || n < LIMITS.bg.min || n > LIMITS.bg.max ? null : round(n, 1);
  };
  const compact = entries.map((entry) => {
    const head = [
      entry.type === 'ketone' ? 1 : entry.type === 'ketone-declined' ? 2 : entry.type === 'hypo-treatment' ? 3 : entry.type === 'sensor-change' ? 4 : 0,
      entry.id.slice(0, 64),
      age(entry.timestamp),
      age(entryUpdatedAt(entry)),
      Number.isInteger(entry.seq) && entry.seq > 0 ? entry.seq : 0,
      indexOf(devices, entry.origin)
    ];
    const deleted = entry.deleted === true ? 1 : 0;
    const check = normalizeDexcomComparison(entry.dexcomCheck, entry.timestamp);
    const checkFields = check ? [[
      check.manualMmol,
      check.dexcomMmol,
      age(check.dexcomAt),
      age(check.checkedAt),
      check.trendLabel,
      check.calibrated ? 1 : 0
    ]] : [];
    if (entry.type === 'ketone') {
      return [...head, round(entry.ketones, 1), bgOrNull(entry.bg), deleted, ...checkFields];
    }
    if (entry.type === 'ketone-declined') {
      return [...head, round(entry.bg, 1), deleted, ...checkFields];
    }
    if (entry.type === 'hypo-treatment') {
      return [...head, Math.round(finite(entry.carbs) ?? 15), bgOrNull(entry.bg), deleted, ...checkFields];
    }
    if (entry.type === 'sensor-change') {
      return [...head, deleted];
    }
    const carbs = finite(entry.carbs);
    return [
      ...head,
      round(entry.units, 2),
      bgOrNull(entry.bg),
      carbs === null ? 0 : clamp(Math.round(carbs), LIMITS.carbs.min, LIMITS.carbs.max),
      indexOf(windows, entry.window),
      deleted,
      ...checkFields
    ];
  });
  return {
    v: 3,
    app: meta.app,
    at: meta.at,
    dev: meta.dev,
    full: meta.full ? 1 : 0,
    total: meta.total,
    latest: meta.latest,
    dia: meta.dia,
    target: meta.target,
    set: compactSharedSettings(meta.settings),
    setHash: meta.settingsHash,
    // Non-sensitive restore flag: whether the sender had completed
    // first-use setup. Lets a re-added Home Screen app skip the ratio
    // wizard after accepting synced settings. Absent = legacy payload.
    ...(typeof meta.setupCompleted === 'boolean'
      ? { setup: meta.setupCompleted ? 1 : 0 }
      : {}),
    w: windows,
    d: devices,
    e: compact,
    del: tombstones.map((t) => [t.id.slice(0, 64), age(t.updatedAt)]),
    ids: idsHash([...entries.map((e) => e.id), ...tombstones.map((t) => t.id)])
  };
}

function encodePayload(payload) {
  const encoded = encodeBase64Url(JSON.stringify(payload));
  return `${encoded}.${shareHash(encoded)}`;
}

/**
 * Build a sync share message.
 * @param {Array} history sender's full log
 * @param {object} settings sender settings (ALL settings travel)
 * @param {object} syncState {deviceId, shared, tombstones,
 *   sharedTombstones, lastSharedSettingsHash}
 * @param {object} [options] {now, full=false, appVersion, maxLength,
 *   quickCarbs, setupCompleted}
 * @returns {{text:string|null, payload:object|null, included:Array,
 *   includedTombstones:Array, full:boolean, tooLarge:boolean,
 *   size:number, activeInsulin:number, settingsHash:string,
 *   settingsChanged:boolean}}
 *   Incremental (default): only unsynced entries + unsynced
 *   tombstones, plus settings when they changed since the last
 *   completed share (a settings-only update is still a share).
 *   Full: the whole history + all tombstones + settings.
 *   text is null when there is nothing to share, or tooLarge when a
 *   full log cannot fit one message (never silently truncated).
 */
export function buildSyncShareMessage(history, settings, syncState, options = {}) {
  const now = finite(options.now) ?? Date.now();
  const full = options.full === true;
  const maxLength = finite(options.maxLength) ?? SHARE_MESSAGE_MAX_LENGTH;
  const canonicalSettings = canonicalSharedSettings(settings, options.quickCarbs);
  const settingsHash = shareHash(JSON.stringify(canonicalSettings));
  const settingsChanged = settingsHash !== (syncState && syncState.lastSharedSettingsHash);
  const dia = canonicalSettings.dia;
  const target = canonicalSettings.targetBg;
  const all = (Array.isArray(history) ? history : [])
    .filter((e) => validSenderEntry(e) && e.timestamp <= now)
    .sort((a, b) => b.timestamp - a.timestamp);

  const included = full ? all : unsyncedEntries(all, syncState);
  const includedTombstones = full
    ? ((syncState && syncState.tombstones) || []).filter((t) => t && t.id)
    : unsyncedTombstones(syncState);
  const activeInsulin = computeIOB(all, { dia }, now);
  if (!included.length && !includedTombstones.length && !full && !settingsChanged) {
    return {
      text: null, payload: null, included, includedTombstones, full,
      tooLarge: false, size: 0, activeInsulin, settingsHash, settingsChanged
    };
  }

  const payload = compactPayload(included, includedTombstones, {
    app: typeof options.appVersion === 'string' ? options.appVersion : APP_VERSION,
    at: now,
    dev: typeof (syncState && syncState.deviceId) === 'string' ? syncState.deviceId.slice(0, 64) : 'unknown',
    full,
    total: all.length,
    latest: all.length ? all[0].timestamp : null,
    dia,
    target,
    settings: canonicalSettings,
    settingsHash,
    setupCompleted: typeof options.setupCompleted === 'boolean' ? options.setupCompleted : undefined
  });

  const footer =
    'Family sync: copy this whole message, open Pipsteady, go to ' +
    'Sync tab → Import shared message, paste it, check the preview and ' +
    'tap Merge. WhatsApp does not import it automatically — pasting ' +
    'and merging is the sync step. Guidance only — not a medical device. ' +
    'Always check all settings and every dosage yourself. ' +
    'Please do not edit the block below.';
  // Readable summary: included entries for an update; last 7 days for
  // a full share (the importable data still carries the whole log).
  const summaryEntries = full
    ? included.filter((e) => e.timestamp >= now - 7 * 24 * 3600 * 1000)
    : included;
  const assemble = (summaryMaxLength) => {
    const summary = buildLogSummary(summaryEntries, {
      now,
      days: full ? 7 : 3650,
      maxLength: summaryMaxLength,
      footer,
      headerLabel: full
        ? null
        : included.length || includedTombstones.length
          ? `Pipsteady sync update — ${included.length} new/updated ${included.length === 1 ? 'entry' : 'entries'}` +
            (includedTombstones.length ? ` and ${includedTombstones.length} deletion${includedTombstones.length === 1 ? '' : 's'}` : '')
          : 'Pipsteady settings update'
    });
    const note =
      `${full ? 'Full sync share' : 'Sync update'}: ${included.length} ` +
      `${included.length === 1 ? 'entry' : 'entries'} in the importable data` +
      (includedTombstones.length ? ` plus ${includedTombstones.length} deletion${includedTombstones.length === 1 ? '' : 's'}` : '') +
      `; sender log has ${all.length} ${all.length === 1 ? 'entry' : 'entries'} in total. ` +
      `Active insulin when shared: ${activeInsulin.toFixed(2)} U ` +
      `(insulin action ${dia.toFixed(1)} h, target ${target.toFixed(1)} mmol/L). ` +
      'Settings included — you will review any changes before merging.';
    const summaryText =
      summary.text ||
      (full
        ? 'Pipsteady full sync share\n\n' + footer
        : 'Pipsteady settings update — settings changed since the last share.\n\n' + footer);
    return [
      summaryText,
      '',
      note,
      SHARE_BLOCK_START,
      wrapBlock(encodePayload(payload)),
      SHARE_BLOCK_END
    ].join('\n');
  };

  // Only the readable summary may shrink to fit; sync data may not.
  let summaryMaxLength = 3200;
  let text = assemble(summaryMaxLength);
  while (text.length > maxLength && summaryMaxLength > 500) {
    summaryMaxLength = Math.max(500, Math.floor(summaryMaxLength * 0.6));
    text = assemble(summaryMaxLength);
  }
  if (text.length > maxLength) {
    return {
      text: null, payload, included, includedTombstones, full,
      tooLarge: true, size: text.length, activeInsulin, settingsHash, settingsChanged
    };
  }
  return {
    text, payload, included, includedTombstones, full,
    tooLarge: false, size: text.length, activeInsulin, settingsHash, settingsChanged
  };
}

/** Full-log compact payload for encrypted cloud sync (no message text). */
export function buildFullSyncPayload(history, settings, syncState, options = {}) {
  const now = finite(options.now) ?? Date.now();
  const canonicalSettings = canonicalSharedSettings(settings, options.quickCarbs);
  const settingsHash = shareHash(JSON.stringify(canonicalSettings));
  const all = (Array.isArray(history) ? history : [])
    .filter((e) => validSenderEntry(e) && e.timestamp <= now)
    .sort((a, b) => b.timestamp - a.timestamp);
  const tombstones = ((syncState && syncState.tombstones) || []).filter((t) => t && t.id);
  const payload = compactPayload(all, tombstones, {
    app: typeof options.appVersion === 'string' ? options.appVersion : APP_VERSION,
    at: now,
    dev: typeof (syncState && syncState.deviceId) === 'string' ? syncState.deviceId.slice(0, 64) : 'unknown',
    full: true,
    total: all.length,
    latest: all.length ? all[0].timestamp : null,
    dia: canonicalSettings.dia,
    target: canonicalSettings.targetBg,
    settings: canonicalSettings,
    settingsHash,
    setupCompleted: typeof options.setupCompleted === 'boolean' ? options.setupCompleted : undefined
  });
  return { payload, settingsHash, entries: all, tombstones };
}

/* ------------------------------------------------------------ validating */

function fail(message) {
  throw new Error(message);
}

function checkNumber(value, lo, hi, label) {
  const n = finite(value);
  if (n === null || n < lo || n > hi) fail(`Shared data has an invalid ${label}.`);
  return n;
}

function checkDeleted(value) {
  if (value !== 0 && value !== 1) fail('Shared data has an invalid deleted flag.');
  return value === 1;
}

function checkBg(value, { required = false } = {}) {
  if (value === null && !required) return null;
  return round(checkNumber(value, LIMITS.bg.min, LIMITS.bg.max, 'glucose reading'), 1);
}

function checkId(value) {
  if (typeof value !== 'string' || !value || value.length > 64 || /[\s<>"']/.test(value)) {
    fail('Shared data has an invalid entry ID.');
  }
  return value;
}

/**
 * Strictly validate a decoded payload. Anything hostile, malformed or
 * inconsistent with its manifest is rejected whole — values are never
 * clamped or trusted, because merged entries feed active insulin.
 */
export function validateSyncPayload(payload, options = {}) {
  const now = finite(options.now) ?? Date.now();
  // Cloud sync reuses this validation for its encrypted payload, but
  // a cloud file may legitimately be older than a WhatsApp share and
  // hold a longer log, so those two limits are options there. Every
  // other strict check is identical.
  const maxAgeMs = options.maxAgeMs === null ? null : (finite(options.maxAgeMs) ?? MAX_IMPORT_AGE_MS);
  const maxEntries = Number.isInteger(options.maxEntries) ? options.maxEntries : MAX_PAYLOAD_ENTRIES;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    fail('That shared message could not be read.');
  }
  const allowed = new Set(['v', 'app', 'at', 'dev', 'full', 'total', 'latest', 'dia', 'target', 'set', 'setHash', 'setup', 'w', 'd', 'e', 'del', 'ids']);
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) fail('Shared data contains unexpected fields.');
  }
  if (payload.v !== 1 && payload.v !== 2 && payload.v !== 3) {
    fail('That share was made by a newer version of Pipsteady — update the app and try again.');
  }
  if (typeof payload.app !== 'string' || !/^\d+\.\d+\.\d+$/.test(payload.app)) {
    fail('Shared data has an invalid app version.');
  }
  const sharedAt = finite(payload.at);
  if (sharedAt === null || !Number.isInteger(sharedAt) || sharedAt <= 0) {
    fail('Shared data has an invalid shared time.');
  }
  if (sharedAt > now + MAX_FUTURE_MS) {
    fail('That share is dated in the future — check this phone’s clock, or ask for a fresh share.');
  }
  if (maxAgeMs !== null && now - sharedAt > maxAgeMs) {
    fail('That share is too old to import — ask for a fresh share.');
  }
  if (typeof payload.dev !== 'string' || !payload.dev || payload.dev.length > 64) {
    fail('Shared data has an invalid sender device.');
  }
  if (payload.full !== 0 && payload.full !== 1) fail('Shared data has an invalid sync type.');
  if (!Number.isInteger(payload.total) || payload.total < 0 || payload.total > 100000) {
    fail('Shared data has an invalid log size.');
  }
  if (payload.latest !== null && (finite(payload.latest) === null || payload.latest <= 0 || payload.latest > sharedAt + MAX_FUTURE_MS)) {
    fail('Shared data has an invalid latest-entry time.');
  }
  const dia = checkNumber(payload.dia, LIMITS.dia.min, LIMITS.dia.max, 'insulin action time');
  const targetBg = checkNumber(payload.target, LIMITS.targetBg.min, LIMITS.targetBg.max, 'target glucose');
  // Settings: v2/v3 must carry the full validated block + its hash
  // (v3 adds the stacking-warning level); v1 (older app) carries
  // none and merges entries only.
  let sharedSettings = null;
  let settingsHash = null;
  if (payload.v === 2 || payload.v === 3) {
    sharedSettings = validateSharedSettings(payload.set, payload.v);
    settingsHash = shareHash(JSON.stringify(sharedSettings));
    // Older versions hashed settings before meal icons existed and
    // sent six-field slot rows. Accept that legacy hash (icons then
    // default by meal) so old family shares/cloud files still import;
    // the returned hash is the current canonical one.
    const slotRows = Array.isArray(payload.set) ? payload.set[payload.v >= 3 ? 7 : 6] : [];
    const legacyRows = Array.isArray(slotRows) && slotRows.some((row) => Array.isArray(row) && row.length === 6);
    const legacySettings = legacyRows
      ? {
          ...sharedSettings,
          slots: sharedSettings.slots.map(({ icon, ...slot }) => slot)
        }
      : null;
    const legacyHash = legacySettings ? shareHash(JSON.stringify(legacySettings)) : null;
    if (payload.setHash !== settingsHash && payload.setHash !== legacyHash) {
      fail('That shared message looks damaged or incomplete — ask family to send it again. Nothing was added.');
    }
    if (sharedSettings.dia !== round(dia, 3) || sharedSettings.targetBg !== round(targetBg, 3)) {
      failSettings('insulin action/target mismatch');
    }
  } else if ('set' in payload || 'setHash' in payload || 'setup' in payload) {
    fail('Shared data contains unexpected fields.');
  }
  let setupCompleted = null;
  if ('setup' in payload) {
    if (payload.setup !== 0 && payload.setup !== 1) {
      fail('Shared data has an invalid setup flag.');
    }
    setupCompleted = payload.setup === 1;
  }

  const checkNames = (list, label) => {
    if (!Array.isArray(list) || list.length > 100) fail(`Shared data has invalid ${label}.`);
    return list.map((name) => {
      if (typeof name !== 'string' || !name.trim() || name.length > 64) {
        fail(`Shared data has an invalid ${label}.`);
      }
      return name;
    });
  };
  const windows = checkNames(payload.w, 'slot names');
  const devices = checkNames(payload.d, 'device list');

  if (!Array.isArray(payload.e) || payload.e.length > maxEntries) {
    fail('Shared data has an invalid number of entries.');
  }
  if (!Array.isArray(payload.del) || payload.del.length > maxEntries) {
    fail('Shared data has an invalid number of deletions.');
  }
  if (!payload.e.length && !payload.del.length && payload.v === 1) {
    fail('That share contains no entries to merge.');
  }

  const seenIds = new Set();
  const decodeDexcomCheck = (raw, entryTimestamp, entryBg) => {
    if (raw === undefined) return {};
    if (!Array.isArray(raw) || (raw.length !== 5 && raw.length !== 6)) {
      fail('Shared data has an invalid Dexcom comparison.');
    }
    const [manualMmol, dexcomMmol, dexcomAge, checkedAge, trendLabel, calibratedFlag] = raw;
    for (const ageValue of [dexcomAge, checkedAge]) {
      if (!Number.isInteger(ageValue) || ageValue < 0 || ageValue > 366 * 24 * 3600) {
        fail('Shared data has an invalid Dexcom comparison time.');
      }
    }
    if (typeof trendLabel !== 'string' || !trendLabel.trim() || trendLabel.length > 40 ||
        /[<>]/.test(trendLabel)) {
      fail('Shared data has an invalid Dexcom trend.');
    }
    const check = normalizeDexcomComparison({
      manualMmol,
      dexcomMmol,
      dexcomAt: sharedAt - dexcomAge * 1000,
      checkedAt: sharedAt - checkedAge * 1000,
      trendLabel,
      calibrated: calibratedFlag === 1
    }, entryTimestamp);
    if (!check || (entryBg !== null && Math.abs(entryBg - check.manualMmol) > 0.05)) {
      fail('Shared data has an invalid Dexcom comparison.');
    }
    return { dexcomCheck: check };
  };
  const entries = payload.e.map((row) => {
    if (!Array.isArray(row) || row.length < 7) fail('Shared data has an invalid entry.');
    const [type, rawId, ageSeconds, updatedAgeSeconds, seq, originIdx] = row;
    const id = checkId(rawId);
    if (seenIds.has(id)) fail('Shared data contains a duplicated entry ID.');
    seenIds.add(id);
    for (const age of [ageSeconds, updatedAgeSeconds]) {
      if (!Number.isInteger(age) || age < 0 || age > 366 * 24 * 3600) {
        fail('Shared data has an entry with an invalid time.');
      }
    }
    if (!Number.isInteger(seq) || seq < 0 || seq > 1000000) fail('Shared data has an invalid sequence number.');
    if (!Number.isInteger(originIdx) || originIdx < -1 || originIdx >= devices.length) {
      fail('Shared data has an invalid origin device.');
    }
    const timestamp = sharedAt - ageSeconds * 1000;
    const updatedAt = sharedAt - updatedAgeSeconds * 1000;
    const head = {
      id,
      timestamp,
      updatedAt,
      ...(seq > 0 ? { seq } : {}),
      ...(originIdx >= 0 ? { origin: devices[originIdx] } : {})
    };
    if (type === 0) {
      if (row.length !== 11 && row.length !== 12) fail('Shared data has an invalid dose entry.');
      const units = checkNumber(row[6], 0.01, LIMITS.units.max, 'dose');
      const bg = checkBg(row[7]);
      const carbs = checkNumber(row[8], LIMITS.carbs.min, LIMITS.carbs.max, 'carbs value');
      if (!Number.isInteger(row[9]) || row[9] < -1 || row[9] >= windows.length) {
        fail('Shared data has an invalid dose window.');
      }
      return {
        ...head,
        type: 'dose',
        units: round(units, 2),
        bg,
        carbs: Math.round(carbs),
        window: row[9] === -1 ? '' : windows[row[9]],
        ...decodeDexcomCheck(row[11], timestamp, bg),
        ...(checkDeleted(row[10]) ? { deleted: true, deletedAt: updatedAt } : {})
      };
    }
    if (type === 1) {
      if (row.length !== 9 && row.length !== 10) fail('Shared data has an invalid ketone entry.');
      const ketones = round(checkNumber(row[6], 0, KETONE_MAX, 'ketone reading'), 1);
      const bg = checkBg(row[7]);
      return {
        ...head,
        type: 'ketone',
        ketones,
        band: ketoneBand(ketones),
        bg,
        ...decodeDexcomCheck(row[9], timestamp, bg),
        ...(checkDeleted(row[8]) ? { deleted: true, deletedAt: updatedAt } : {})
      };
    }
    if (type === 2) {
      if (row.length !== 8 && row.length !== 9) fail('Shared data has an invalid ketone-decline entry.');
      const bg = checkBg(row[6], { required: true });
      if (bg <= KETONE_THRESHOLD) fail('Shared data has an invalid ketone-decline entry.');
      return {
        ...head,
        type: 'ketone-declined',
        bg,
        ...decodeDexcomCheck(row[8], timestamp, bg),
        ...(checkDeleted(row[7]) ? { deleted: true, deletedAt: updatedAt } : {})
      };
    }
    if (type === 3) {
      if (row.length !== 9 && row.length !== 10) fail('Shared data has an invalid hypo-treatment entry.');
      const bg = checkBg(row[7]);
      return { ...head, type: 'hypo-treatment', carbs: checkNumber(row[6], 0, 100, 'hypo carbs'),
        bg, ...decodeDexcomCheck(row[9], timestamp, bg),
        ...(checkDeleted(row[8]) ? { deleted: true, deletedAt: updatedAt } : {}) };
    }
    if (type === 4) {
      if (row.length !== 7) fail('Shared data has an invalid sensor-change entry.');
      return { ...head, type: 'sensor-change',
        ...(checkDeleted(row[6]) ? { deleted: true, deletedAt: updatedAt } : {}) };
    }
    fail('Shared data has an unknown entry type.');
    return null;
  });

  const tombstones = payload.del.map((row) => {
    if (!Array.isArray(row) || row.length !== 2) fail('Shared data has an invalid deletion.');
    const id = checkId(row[0]);
    if (seenIds.has(id)) fail('Shared data contains a duplicated entry ID.');
    seenIds.add(id);
    if (!Number.isInteger(row[1]) || row[1] < 0 || row[1] > 366 * 24 * 3600) {
      fail('Shared data has a deletion with an invalid time.');
    }
    return { id, updatedAt: sharedAt - row[1] * 1000 };
  });

  // Manifest integrity: the ID hash must match the payload contents.
  if (typeof payload.ids !== 'string' || payload.ids !== idsHash([...seenIds])) {
    fail('That shared message looks damaged or incomplete — ask family to send it again. Nothing was added.');
  }

  entries.sort((a, b) => b.timestamp - a.timestamp);
  return {
    version: payload.v,
    appVersion: payload.app,
    sharedAt,
    senderDevice: payload.dev,
    full: payload.full === 1,
    senderTotal: payload.total,
    senderLatest: payload.latest,
    dia,
    targetBg,
    settings: sharedSettings,
    settingsHash,
    setupCompleted,
    entries,
    tombstones
  };
}

/**
 * Extract and validate the share block from a pasted message. The
 * whole WhatsApp message can be pasted — surrounding summary text and
 * whitespace are tolerated. Summary-only shares are rejected with
 * guidance, never half-imported.
 */
export function parseSyncShareMessage(text, options = {}) {
  try {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'Paste the whole shared message first.' };
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      return { ok: false, error: 'That message is too long to be a Pipsteady share.' };
    }
    const startMarker = SHARE_BLOCK_STARTS.find((marker) => text.includes(marker));
    const starts = SHARE_BLOCK_STARTS.reduce(
      (count, marker) => count + text.split(marker).length - 1,
      0
    );
    const ends = text.split(SHARE_BLOCK_END).length - 1;
    if (starts === 0 || ends === 0) {
      return {
        ok: false,
        error:
          'No importable Pipsteady block found. Paste the whole family-sync ' +
          'message, including the lines between the GLYCOBALANCE SHARE markers. ' +
          'A readable summary on its own cannot be imported.'
      };
    }
    if (starts > 1 || ends > 1) {
      return { ok: false, error: 'That paste contains more than one share — paste one message at a time.' };
    }
    const start = text.indexOf(startMarker) + startMarker.length;
    const end = text.indexOf(SHARE_BLOCK_END);
    if (end <= start) return { ok: false, error: 'That shared message looks damaged — ask for a fresh share. Nothing was merged.' };
    const block = text.slice(start, end).replace(/\s+/g, '');
    if (!block || block.length > MAX_BLOCK_LENGTH) {
      return { ok: false, error: 'That shared message looks damaged — ask for a fresh share. Nothing was merged.' };
    }
    const dot = block.lastIndexOf('.');
    if (dot <= 0) return { ok: false, error: 'That shared message looks damaged — ask for a fresh share. Nothing was merged.' };
    const encoded = block.slice(0, dot);
    const givenChecksum = block.slice(dot + 1);
    if (!/^[0-9a-f]{8}$/.test(givenChecksum) || shareHash(encoded) !== givenChecksum) {
      return {
        ok: false,
        error:
          'That shared message failed its integrity check — it may be truncated ' +
          'or damaged. Nothing was merged; copy the whole message or ask for a fresh share.'
      };
    }
    let payload;
    try {
      payload = JSON.parse(decodeBase64Url(encoded));
    } catch {
      return { ok: false, error: 'That shared message could not be read — ask for a fresh share. Nothing was merged.' };
    }
    const share = validateSyncPayload(payload, options);
    return { ok: true, share, payload };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'That shared message could not be imported.' };
  }
}


/* ------------------------------------------- fastest import shortcuts */

/** True when text contains both Pipsteady share markers. */
export function hasSyncShareBlock(text) {
  return (
    typeof text === 'string' &&
    SHARE_BLOCK_STARTS.some((marker) => text.includes(marker)) &&
    text.includes(SHARE_BLOCK_END)
  );
}

/**
 * Decide what a clipboard read should do. Pure: the UI only calls
 * navigator.clipboard.readText() on an explicit button tap, then
 * follows this. Nothing merges here — 'check' only opens the preview.
 */
export function clipboardImportAction(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return {
      action: 'error',
      error:
        'Your clipboard is empty. Copy the whole family-sync message in ' +
        'WhatsApp first, then tap Paste from clipboard again.'
    };
  }
  if (!hasSyncShareBlock(text)) {
    return {
      action: 'error',
      error:
        'No Pipsteady sync block found on your clipboard. Copy the whole ' +
        'family-sync message (including the GLYCOBALANCE SHARE lines), then ' +
        'try again. Nothing was merged.'
    };
  }
  return { action: 'check', text };
}

/**
 * Extract text shared into the installed PWA (Android Web Share
 * Target, GET params title/text/url). Returns null when this load
 * was not a share. iOS Safari does not support PWA share targets,
 * so iPhone uses copy + Paste from clipboard instead.
 */
export function extractShareTargetText(search) {
  const params = new URLSearchParams(
    typeof search === 'string' ? search.replace(/^\?/, '') : ''
  );
  if (!params.has('text') && !params.has('title') && !params.has('url')) return null;
  const parts = [params.get('title'), params.get('text'), params.get('url')]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  return parts.join('\n');
}

/**
 * Remove share-target params from a URL so the health payload does
 * not linger in the address bar or browser history. Other params
 * and the hash are preserved. Pure string logic, unit-tested.
 */
export function stripShareTargetParams(url) {
  const hashAt = url.indexOf('#');
  const hash = hashAt >= 0 ? url.slice(hashAt) : '';
  const beforeHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const queryAt = beforeHash.indexOf('?');
  if (queryAt < 0) return url;
  const path = beforeHash.slice(0, queryAt);
  const params = new URLSearchParams(beforeHash.slice(queryAt + 1));
  for (const key of ['title', 'text', 'url']) params.delete(key);
  const query = params.toString();
  return path + (query ? `?${query}` : '') + hash;
}

/* ------------------------------------------------------------ merge plan */

function canonical(entry) {
  const { deletedAt, ...rest } = entry || {};
  return JSON.stringify(rest, Object.keys(rest).sort());
}

/**
 * Decide the winner between two copies of the same entry:
 * newer updatedAt wins; tie -> deleted beats live; further tie ->
 * deterministic canonical-content order, so both devices converge.
 */
export function winningEntry(existing, incoming) {
  const existingAt = entryUpdatedAt(existing);
  const incomingAt = entryUpdatedAt(incoming);
  if (incomingAt !== existingAt) return incomingAt > existingAt ? incoming : existing;
  const existingDeleted = existing.deleted === true;
  const incomingDeleted = incoming.deleted === true;
  if (existingDeleted !== incomingDeleted) return incomingDeleted ? incoming : existing;
  return canonical(incoming) > canonical(existing) ? incoming : existing;
}

/**
 * Gap detection: an incremental share whose earliest sequence number
 * for an origin device has no predecessor in the recipient log (and
 * is not sequence 1) means earlier entries are probably missing.
 * Legacy entries have no sequence, so an incremental share into an
 * empty log is also flagged. Full shares never gap.
 */
export function detectSyncGap(existingHistory, share) {
  if (!share || share.full) return { gap: false, message: null };
  const existing = Array.isArray(existingHistory) ? existingHistory : [];
  if (!existing.length && share.senderTotal > share.entries.length) {
    return {
      gap: true,
      message:
        'This looks like an update, not a full log — your log is empty and ' +
        'the sender log has more entries, so you may be missing earlier entries. ' +
        'Ask the sender for a full sync share.'
    };
  }
  const existingSeqs = new Map();
  for (const entry of existing) {
    if (entry && entry.origin && Number.isInteger(entry.seq)) {
      if (!existingSeqs.has(entry.origin)) existingSeqs.set(entry.origin, new Set());
      existingSeqs.get(entry.origin).add(entry.seq);
    }
  }
  const incomingByOrigin = new Map();
  for (const entry of share.entries) {
    if (entry.origin && Number.isInteger(entry.seq)) {
      if (!incomingByOrigin.has(entry.origin)) incomingByOrigin.set(entry.origin, []);
      incomingByOrigin.get(entry.origin).push(entry.seq);
    }
  }
  for (const [origin, seqs] of incomingByOrigin) {
    const earliest = Math.min(...seqs);
    if (earliest <= 1) continue;
    const have = existingSeqs.get(origin);
    if (!have || !have.has(earliest - 1)) {
      return {
        gap: true,
        message:
          'This looks like an update, not a full log — you may be missing earlier ' +
          'entries. Ask the sender for a full sync share.'
      };
    }
  }
  return { gap: false, message: null };
}

/**
 * Plan a merge without applying it (import preview). Counts:
 * added (new IDs), updated (existing ID changed, incl. deletions
 * applied), duplicates (already present / stale, skipped).
 * Tombstones for unknown IDs are remembered so an older share
 * cannot resurrect them later.
 */
export function planSyncMerge(existingHistory, share, existingTombstones = []) {
  const byId = new Map();
  for (const entry of Array.isArray(existingHistory) ? existingHistory : []) {
    if (entry && entry.id) byId.set(entry.id, entry);
  }
  const tombstoneById = new Map();
  for (const t of Array.isArray(existingTombstones) ? existingTombstones : []) {
    if (t && t.id) tombstoneById.set(t.id, t);
  }

  let added = 0;
  let updated = 0;
  let duplicates = 0;
  let deletions = 0;

  for (const incoming of share.entries) {
    const existing = byId.get(incoming.id);
    if (!existing) {
      const tombstone = tombstoneById.get(incoming.id);
      if (tombstone && tombstone.updatedAt >= entryUpdatedAt(incoming)) {
        duplicates++; // permanently deleted here; do not resurrect
        continue;
      }
      if (tombstone) tombstoneById.delete(incoming.id);
      byId.set(incoming.id, incoming);
      added++;
      continue;
    }
    const winner = winningEntry(existing, incoming);
    if (winner === incoming && canonical(incoming) !== canonical(existing)) {
      byId.set(incoming.id, incoming);
      updated++;
      if (incoming.deleted === true && existing.deleted !== true) deletions++;
    } else {
      duplicates++;
    }
  }

  for (const tombstone of share.tombstones) {
    const existing = byId.get(tombstone.id);
    const known = tombstoneById.get(tombstone.id);
    if (!known || tombstone.updatedAt > known.updatedAt) {
      tombstoneById.set(tombstone.id, tombstone);
    }
    if (existing && tombstone.updatedAt >= entryUpdatedAt(existing)) {
      byId.delete(tombstone.id);
      updated++;
      deletions++;
    } else if (!existing && known && known.updatedAt >= tombstone.updatedAt) {
      duplicates++;
    } else if (!existing) {
      updated++; // new tombstone remembered
      deletions++;
    } else {
      duplicates++; // entry is newer than the deletion; it stays
    }
  }

  const merged = [...byId.values()].sort((a, b) => b.timestamp - a.timestamp);
  const timestamps = share.entries.map((e) => e.timestamp);
  return {
    merged,
    tombstones: [...tombstoneById.values()],
    added,
    updated,
    duplicates,
    deletions,
    gap: detectSyncGap(existingHistory, share),
    range: timestamps.length
      ? { from: Math.min(...timestamps), to: Math.max(...timestamps) }
      : null
  };
}

/**
 * Reminder decision after logging. Every dose / ketone / decline log
 * prompts a share update, but never over the ketone guidance or the
 * forced-check prompt — it queues until those are dismissed.
 * @returns {'show'|'queue'|'none'}
 */
export function shareReminderAction({ entryType, guidanceOpen = false, promptOpen = false } = {}) {
  if (entryType !== 'dose' && entryType !== 'ketone' && entryType !== 'ketone-declined' && entryType !== 'hypo-treatment' && entryType !== 'sensor-change') {
    return 'none';
  }
  return guidanceOpen || promptOpen ? 'queue' : 'show';
}

/**
 * Quick sync reminder shown as one slim line at the top of the
 * Log tab (the sync controls themselves live on the Sync tab).
 * Pure: the caller supplies the unsynced count and, when everything
 * is shared, a pre-formatted last-activity label (last merge or last
 * share sent) so wording is testable without clock/locale effects.
 * Tapping the bar opens the Sync tab either way.
 * @returns {{tone:'pending'|'synced', text:string}}
 */
export function logbookSyncReminder({ pending = 0, settingsPending = false, lastActivityLabel = null } = {}) {
  const count = Number.isFinite(pending) && pending > 0 ? Math.floor(pending) : 0;
  if (count > 0) {
    return {
      tone: 'pending',
      text:
        `Remember to sync — ${count} ${count === 1 ? 'entry' : 'entries'} not yet shared` +
        (settingsPending ? ', settings changed' : '')
    };
  }
  if (settingsPending) {
    return { tone: 'pending', text: 'Remember to sync — settings changed, not yet shared' };
  }
  if (typeof lastActivityLabel === 'string' && lastActivityLabel.trim()) {
    return { tone: 'synced', text: `Log is synced · ${lastActivityLabel.trim()}` };
  }
  return { tone: 'synced', text: 'Remember to sync — share updates with family from the Sync tab' };
}
