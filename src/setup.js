/**
 * First-ever-use setup decisions. Pure: no DOM, no storage — ui.js
 * gathers the signals (was there saved state before this load, any
 * history, any sync/install flags) and paints what this returns.
 *
 * The rule that matters most: existing users are NEVER forced
 * through setup. Anyone with saved state from an earlier version,
 * any log history, a previous first-run, or a family sync behind
 * them counts as already set up, and setup is recorded silently.
 * Only a genuinely new device — nothing stored at all — is asked
 * for insulin ratios before calculating or logging a dose.
 */

import {
  DEFAULT_SLOTS,
  LIMITS,
  normalizeSlots,
  normalizeStackingThreshold,
  num,
  validateClinicalSettings
} from './calc.js';
import { DEFAULT_QUICK_CARBS, normalizeQuickCarbs } from './state.js';

const validTime = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/**
 * True only for a genuinely new user. `hadStoredState` must be
 * captured BEFORE the app first saves its default state, otherwise
 * every fresh install would look like an existing user on its
 * second load (which is exactly the grandfathering we want then,
 * but not on the very first load).
 */
export function needsFirstSetup({
  setupCompletedAt = null,
  hadStoredState = false,
  historyCount = 0,
  firstRunSeenAt = null,
  lastSyncAt = null,
  lastShareAt = null
} = {}) {
  if (validTime(setupCompletedAt) !== null) return false;
  if (hadStoredState) return false;
  if (Number(historyCount) > 0) return false;
  if (validTime(firstRunSeenAt) !== null) return false;
  if (validTime(lastSyncAt) !== null) return false;
  if (validTime(lastShareAt) !== null) return false;
  return true;
}

const NON_CLINICAL_SETTING_CHANGES = new Set(['quickCarbs', 'slots-order']);

/**
 * Decide whether restored family settings satisfy first-use setup.
 *
 * A re-added Home Screen app starts with example defaults. Joining
 * cloud sync (or importing a family share) and accepting the synced
 * clinical settings is a restore, not a new setup: the ratio wizard
 * must not run again just because the resulting hash differs from a
 * legacy payload (for example an older cloud file with no rounding
 * rule/setup flag). Rejecting a clinical setting keeps setup owed,
 * because the local example value for that setting may still be in
 * force. Rejecting only quick-carb presets, a meal name/icon or slot order
 * does not block the calculator.
 *
 * `setupCompleted` is the non-sensitive flag now carried in sync
 * payloads: true/false when the sender's app knew, null for legacy
 * payloads. An explicit false never completes setup from settings
 * alone; a legacy null is treated as restored settings for backwards
 * compatibility with cloud files created before the flag existed.
 * This never counts as disclaimer acknowledgement — ui.js still
 * shows that separately on a genuinely new copy.
 */
export function setupRestoredBySyncedSettings({
  incomingSettings = null,
  setupCompleted = null,
  changeIds = [],
  acceptedIds = [],
  resultMatchesIncoming = false
} = {}) {
  if (!incomingSettings || typeof incomingSettings !== 'object') return false;
  if (setupCompleted === false) return false;
  if (resultMatchesIncoming) return true;
  const changes = Array.isArray(changeIds) ? changeIds.filter((id) => typeof id === 'string') : [];
  if (!changes.length) return true;
  const accepted = new Set(Array.isArray(acceptedIds) ? acceptedIds : []);
  return changes.every((id) =>
    accepted.has(id) ||
    NON_CLINICAL_SETTING_CHANGES.has(id) ||
    /^slot:[^:]+:(name|icon)$/.test(id)
  );
}

/**
 * Example values the setup form starts from. These are placeholders
 * to replace with the user's own agreed ratios — the form says so,
 * and finishing requires an explicit confirmation tick, so nobody
 * drifts onto example ratios by tapping through.
 */
export function setupDefaults() {
  return {
    mode: 'all-day',
    targetBg: 5.5,
    dia: 4.0,
    flatIcr: 10,
    flatIsf: 2.5,
    slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
    quickCarbs: DEFAULT_QUICK_CARBS.map((q) => ({ ...q }))
  };
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Validate what the user entered in setup and build the settings to
 * save. Rejects and explains (never silently clamps dose-critical
 * numbers), using the same ranges as Settings.
 *
 * @param {object} input {mode:'all-day'|'meal-times', targetBg, dia,
 *   flatIcr, flatIsf, slots:[{id,name,start,end,icr,isf}],
 *   quickCarbs:[{label,carbs}], confirmed:boolean}
 * @returns {{errors:string[], settings:object|null, quickCarbs:object[]|null}}
 */
export function buildSetupSettings(input, currentSettings = {}) {
  const data = input || {};
  const errors = [];
  const mode = data.mode === 'meal-times' ? 'meal-times' : 'all-day';

  if (data.confirmed !== true) {
    errors.push(
      'Please tick the confirmation box to accept the disclaimer and say these are your own values, agreed with your diabetes team.'
    );
  }

  const slots = Array.isArray(data.slots) ? data.slots : [];
  if (mode === 'meal-times') {
    if (!slots.length) errors.push('Add at least one meal time, or choose the all-day option.');
    slots.forEach((slot, i) => errors.push(...validateSetupMeal(slot, i)));
  }

  const candidate = {
    targetBg: num(data.targetBg),
    dia: num(data.dia),
    scheduleMode: mode === 'all-day' ? '24h' : 'slots',
    flatIcr: num(data.flatIcr),
    flatIsf: num(data.flatIsf),
    slots
  };
  for (const error of validateClinicalSettings(candidate)) errors.push(error.message + '.');

  const quickCarbs = Array.isArray(data.quickCarbs) ? data.quickCarbs : [];
  if (!quickCarbs.length) {
    errors.push('Keep at least one quick-carb preset, or restore the examples.');
  }
  quickCarbs.forEach((preset, i) => {
    const label =
      preset && typeof preset.label === 'string' && preset.label.trim()
        ? preset.label.trim()
        : `Preset ${i + 1}`;
    const carbs = num(preset && preset.carbs);
    if (carbs === null || carbs < 1 || carbs > 300) {
      errors.push(`${label} quick-carb value must be between 1 and 300 g.`);
    }
  });

  const uniqueErrors = [...new Set(errors)];
  if (uniqueErrors.length) return { errors: uniqueErrors, settings: null, quickCarbs: null };

  const settings = {
    ...currentSettings,
    targetBg: candidate.targetBg,
    dia: candidate.dia,
    roundStep: [0.05, 0.1, 0.5, 1].includes(num(currentSettings.roundStep))
      ? num(currentSettings.roundStep)
      : 0.05,
    scheduleMode: candidate.scheduleMode,
    // Keep both ratio sets: switching all-day <-> meal-times later in
    // Settings must not lose the values entered here.
    flatIcr: candidate.flatIcr ?? num(currentSettings.flatIcr) ?? 10,
    flatIsf: candidate.flatIsf ?? num(currentSettings.flatIsf) ?? 2.5,
    // Setup does not ask about stacking: the default warning level
    // (prompt at 2 U on board) applies and can be changed in
    // Settings, as the setup screen notes.
    stackingWarnIobU: normalizeStackingThreshold(currentSettings.stackingWarnIobU),
    slots: normalizeSlots(mode === 'meal-times' ? slots : currentSettings.slots)
  };
  return { errors: uniqueErrors, settings, quickCarbs: normalizeQuickCarbs(quickCarbs) };
}

/**
 * Validate one meal-time step of setup before moving to the next
 * meal. Defaults are prefilled exactly as the app ships them, but
 * each meal's carb calculation is confirmed or changed individually
 * — never silently accepted as a block.
 */
export function validateSetupMeal(slot, index = 0) {
  const errors = [];
  const name = slot && typeof slot.name === 'string' ? slot.name.trim() : '';
  const label = name || `Meal time ${index + 1}`;
  if (!name) errors.push(`Meal time ${index + 1} needs a name.`);
  if (!TIME_RE.test(slot && slot.start) || !TIME_RE.test(slot && slot.end)) {
    errors.push(`${label} needs a valid start and end time.`);
  } else if (slot.start === slot.end) {
    errors.push(`${label} starts and ends at the same time — give it a start and end.`);
  }
  const icr = num(slot && slot.icr);
  if (icr === null || icr < LIMITS.icr.min || icr > LIMITS.icr.max) {
    errors.push(
      `${label} carb ratio (ICR) must be between ${LIMITS.icr.min} and ${LIMITS.icr.max} g per unit.`
    );
  }
  const isf = num(slot && slot.isf);
  if (isf === null || isf < LIMITS.isf.min || isf > LIMITS.isf.max) {
    errors.push(
      `${label} correction ratio (ISF) must be between ${LIMITS.isf.min} and ${LIMITS.isf.max} mmol/L per unit.`
    );
  }
  return errors;
}

export { LIMITS };
