/**
 * Optional period, exercise and sick-day profiles.
 *
 * Privacy by design: profiles, active flags, log tags and notes live
 * under their own localStorage keys on this phone only. They are not
 * part of state.settings, so they never travel in family shares,
 * cloud sync or backup exports.
 *
 * Safety by design: Pipsteady never invents or suggests alternative
 * ratios/targets and never turns a mode on by itself. A profile only
 * changes the calculation when the person has opted in, switched it
 * on, and typed clinician-agreed values themselves. Blank fields keep
 * the usual settings.
 */
import { LIMITS, normalizeSlots, normalizeTargetRange, num } from './calc.js';

export const MODES_STORAGE_KEY = 'glycobalance_modes_v1';
export const MODE_LOG_STORAGE_KEY = 'glycobalance_mode_log_v1';
export const MODE_IDS = Object.freeze(['period', 'exercise', 'sick']);
export const MODE_LABELS = Object.freeze({ period: 'Period', exercise: 'Exercise', sick: 'Sick day' });
export const MODE_TAGS = Object.freeze({ period: 'period', exercise: 'exercise', sick: 'sick-day' });

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const cleanText = (value, max = 240) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

function optionalNumber(value, limits) {
  const n = num(value);
  if (n === null) return null;
  return Number(clamp(n, limits.min, limits.max).toFixed(2));
}

export function defaultModeProfile() {
  return {
    enabled: false,
    active: false,
    targetBg: null,
    targetLow: null,
    targetHigh: null,
    icr: null,
    isf: null,
    planNote: ''
  };
}

export function defaultModeProfiles() {
  return { period: defaultModeProfile(), exercise: defaultModeProfile(), sick: defaultModeProfile() };
}

export function normalizeModeProfile(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const enabled = p.enabled === true;
  return {
    enabled,
    // Never active unless explicitly opted in first.
    active: enabled && p.active === true,
    targetBg: optionalNumber(p.targetBg, LIMITS.targetBg),
    targetLow: optionalNumber(p.targetLow, LIMITS.targetLow),
    targetHigh: optionalNumber(p.targetHigh, LIMITS.targetHigh),
    icr: optionalNumber(p.icr, LIMITS.icr),
    isf: optionalNumber(p.isf, LIMITS.isf),
    planNote: cleanText(p.planNote)
  };
}

export function normalizeModeProfiles(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    period: normalizeModeProfile(source.period),
    exercise: normalizeModeProfile(source.exercise),
    sick: normalizeModeProfile(source.sick)
  };
}

export function loadModeProfiles(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(MODES_STORAGE_KEY);
    return normalizeModeProfiles(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultModeProfiles();
  }
}

export function saveModeProfiles(profiles, storage = globalThis.localStorage) {
  const clean = normalizeModeProfiles(profiles);
  try {
    storage.setItem(MODES_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  } catch {
    return clean;
  }
}

export function clearModeProfiles(storage = globalThis.localStorage) {
  try {
    storage.removeItem(MODES_STORAGE_KEY);
    storage.removeItem(MODE_LOG_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function activeModeIds(profiles) {
  const clean = normalizeModeProfiles(profiles);
  return MODE_IDS.filter((id) => clean[id].enabled && clean[id].active);
}

export function activeModeTags(profiles) {
  return activeModeIds(profiles).map((id) => MODE_TAGS[id]);
}

/**
 * Settings the calculator should use right now. Period values apply
 * first, exercise second, sick-day values last (so a sick-day plan
 * wins if modes overlap). Only non-blank, user-entered values override; everything else
 * is exactly the usual settings. The input object is never mutated.
 */
export function effectiveSettings(settings, profiles) {
  const base = settings && typeof settings === 'object' ? settings : {};
  const clean = normalizeModeProfiles(profiles);
  const out = {
    ...base,
    slots: normalizeSlots(base.slots).map((slot) => ({ ...slot }))
  };
  for (const id of MODE_IDS) {
    const profile = clean[id];
    if (!profile.enabled || !profile.active) continue;
    if (profile.targetBg !== null) out.targetBg = profile.targetBg;
    if (profile.targetLow !== null) out.targetLow = profile.targetLow;
    if (profile.targetHigh !== null) out.targetHigh = profile.targetHigh;
    if (profile.icr !== null) {
      out.flatIcr = profile.icr;
      out.slots = out.slots.map((slot) => ({ ...slot, icr: profile.icr }));
    }
    if (profile.isf !== null) {
      out.flatIsf = profile.isf;
      out.slots = out.slots.map((slot) => ({ ...slot, isf: profile.isf }));
    }
  }
  Object.assign(out, normalizeTargetRange(out));
  return out;
}

/** Plain summary of what an active profile changes, for Calc. */
export function modeProfileSummary(profile) {
  const p = normalizeModeProfile(profile);
  const parts = [];
  if (p.targetBg !== null) parts.push(`target ${p.targetBg.toFixed(1)} mmol/L`);
  if (p.targetLow !== null || p.targetHigh !== null) {
    parts.push(
      `range ${p.targetLow === null ? 'usual low' : p.targetLow.toFixed(1)}–` +
      `${p.targetHigh === null ? 'usual high' : p.targetHigh.toFixed(1)} mmol/L`
    );
  }
  if (p.icr !== null) parts.push(`carb ratio 1 U per ${p.icr} g`);
  if (p.isf !== null) parts.push(`correction 1 U per ${p.isf} mmol/L`);
  return parts.length ? parts.join(' · ') : 'usual target and ratios (no alternative values entered)';
}

/**
 * Local-only tags/notes for log entries: { entryId: {tags, note} }.
 * Kept apart from history so family sync, cloud sync and backups —
 * which all carry history — can never carry period/exercise/sick-day details.
 */
export function normalizeModeLog(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!id || id.length > 64 || !value || typeof value !== 'object') continue;
    const tags = [...new Set(
      (Array.isArray(value.tags) ? value.tags : []).filter((tag) => Object.values(MODE_TAGS).includes(tag))
    )];
    const note = cleanText(value.note);
    if (tags.length || note) out[id] = { tags, note };
  }
  return out;
}

export function loadModeLog(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(MODE_LOG_STORAGE_KEY);
    return normalizeModeLog(raw ? JSON.parse(raw) : null);
  } catch {
    return {};
  }
}

export function saveModeLog(modeLog, storage = globalThis.localStorage) {
  const clean = normalizeModeLog(modeLog);
  try {
    storage.setItem(MODE_LOG_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* local-only extra; never block logging a dose */
  }
  return clean;
}

/** Record tags/note for a just-logged entry. Returns updated map. */
export function recordModeLog(modeLog, entryId, profiles, note = '') {
  const clean = normalizeModeLog(modeLog);
  const tags = activeModeTags(profiles);
  const text = cleanText(note);
  if (typeof entryId === 'string' && entryId && (tags.length || text)) {
    clean[entryId] = { tags, note: text };
  }
  return clean;
}

export function modeLogLabel(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const tags = (Array.isArray(entry.tags) ? entry.tags : [])
    .map((tag) => (tag === 'period' ? 'Period' : tag === 'exercise' ? 'Exercise' : tag === 'sick-day' ? 'Sick day' : ''))
    .filter(Boolean);
  const note = cleanText(entry.note);
  return [...tags, note].filter(Boolean).join(' · ');
}
