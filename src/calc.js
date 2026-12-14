/**
 * Pure calculation engine. No DOM, no storage — every function is
 * deterministic and unit-tested in test/unit.test.js.
 *
 * Clinical model (UK mmol/L):
 *   meal bolus      = carbs / ICR
 *   correction      = (BG - target) / ISF
 *   recommended     = max(0, meal + correction - IOB)
 *   IOB (linear)    = units * (1 - elapsed / DIA)
 */

export const LIMITS = {
  bg: { min: 1.0, max: 40.0 },
  carbs: { min: 0, max: 500 },
  units: { min: 0, max: 50 },
  icr: { min: 1, max: 50 },
  isf: { min: 0.2, max: 15 },
  dia: { min: 2, max: 8 },
  targetBg: { min: 4.0, max: 10.0 },
  // Below this the app stops calculating and shows a hypo alert instead.
  hypoThreshold: 3.9,
  // Hard safety ceiling on a single recommended bolus (U).
  maxRecommendedBolus: 30
};

export const DEFAULT_SLOTS = Object.freeze([
  { id: 'slot_breakfast', name: 'Breakfast', start: '05:00', end: '11:00', icr: 10, isf: 2.5 },
  { id: 'slot_lunch', name: 'Lunch', start: '11:00', end: '16:00', icr: 10, isf: 2.5 },
  { id: 'slot_evening', name: 'Evening meal', start: '16:00', end: '21:00', icr: 10, isf: 2.5 },
  { id: 'slot_supper', name: 'Supper / night', start: '21:00', end: '05:00', icr: 12, isf: 2.5 }
]);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Parse a user-entered number; returns null for '', NaN and non-finite. */
export function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** 'HH:MM' -> minutes past midnight. Invalid input -> fallback. */
export function timeToMinutes(hhmm, fallback = 0) {
  if (typeof hhmm !== 'string' || !hhmm.includes(':')) return fallback;
  const [h, m] = hhmm.split(':');
  const hh = parseInt(h, 10);
  const mm = parseInt(m, 10);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return fallback;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return hh * 60 + mm;
}

/** True when `mins` falls inside [start, end), handling windows that cross midnight. */
export function isMinuteInSlot(mins, startMins, endMins) {
  if (startMins === endMins) return true;
  if (startMins < endMins) return mins >= startMins && mins < endMins;
  return mins >= startMins || mins < endMins;
}

/** Round to the nearest increment (0.05 / 0.5 / 1 U), avoiding float drift. */
export function roundToStep(value, step) {
  const s = num(step) && num(step) > 0 ? num(step) : 0.05;
  const rounded = Math.round(value / s) * s;
  // toFixed then Number removes 0.30000000000000004 style artefacts.
  return Number(rounded.toFixed(2));
}

/** Validate and repair a list of time slots; always returns at least one. */
export function normalizeSlots(list) {
  if (!Array.isArray(list) || !list.length) return DEFAULT_SLOTS.map((s) => ({ ...s }));
  return list.map((s, i) => {
    const icr = num(s && s.icr);
    const isf = num(s && s.isf);
    return {
      id: String((s && s.id) || `slot_${i}`),
      name: String((s && s.name) || `Slot ${i + 1}`).trim() || `Slot ${i + 1}`,
      start: /^\d{2}:\d{2}$/.test(s && s.start) ? s.start : '08:00',
      end: /^\d{2}:\d{2}$/.test(s && s.end) ? s.end : '12:00',
      icr: clamp(icr === null ? 10 : icr, LIMITS.icr.min, LIMITS.icr.max),
      isf: clamp(isf === null ? 2.5 : isf, LIMITS.isf.min, LIMITS.isf.max)
    };
  });
}

/**
 * Report overlapping windows so the UI can warn instead of silently
 * picking whichever slot happens to come first in the list.
 * @returns {number[]} indexes of slots that overlap an earlier slot.
 */
export function findOverlappingSlots(slots) {
  const bad = new Set();
  const mins = (slots || []).map((s) => ({
    start: timeToMinutes(s.start, 0),
    end: timeToMinutes(s.end, 0)
  }));
  const contains = (a, b) => {
    // Sample the overlapping window at one-minute resolution; slot windows
    // are small enough (< 1440 checks) that this is exact and simple.
    let m = b.start;
    for (let i = 0; i < 1440; i++) {
      if (isMinuteInSlot(m, a.start, a.end) && isMinuteInSlot(m, b.start, b.end)) return true;
      m = (m + 1) % 1440;
    }
    return false;
  };
  for (let i = 0; i < mins.length; i++) {
    for (let j = i + 1; j < mins.length; j++) {
      if (contains(mins[i], mins[j])) {
        bad.add(j);
      }
    }
  }
  return [...bad].sort((a, b) => a - b);
}

/** Pick the slot in force at `date`, or the explicit slot id when given. */
export function resolveActiveSlot(settings, date = new Date(), selectedId = 'auto') {
  const s = settings || {};
  if (s.scheduleMode === '24h') {
    return {
      id: '24h',
      name: '24-hour flat',
      icr: clamp(num(s.flatIcr) ?? 10, LIMITS.icr.min, LIMITS.icr.max),
      isf: clamp(num(s.flatIsf) ?? 2.5, LIMITS.isf.min, LIMITS.isf.max)
    };
  }
  const slots = normalizeSlots(s.slots);
  if (selectedId && selectedId !== 'auto') {
    const chosen = slots.find((slot) => slot.id === selectedId);
    if (chosen) return chosen;
  }
  const mins = date.getHours() * 60 + date.getMinutes();
  return slots.find((slot) => isMinuteInSlot(mins, timeToMinutes(slot.start), timeToMinutes(slot.end))) || slots[0];
}

/**
 * Linear-decay insulin on board.
 * Entries in the future (clock skew, bad import) count in full rather than
 * being ignored, and every non-finite value is skipped.
 */
export function computeIOB(history, settings, nowMs = Date.now()) {
  const diaHours = clamp(num(settings && settings.dia) ?? 4, LIMITS.dia.min, LIMITS.dia.max);
  const diaMs = diaHours * 3600 * 1000;
  let total = 0;
  for (const item of Array.isArray(history) ? history : []) {
    const units = num(item && item.units);
    const ts = num(item && item.timestamp);
    if (!units || units <= 0 || !ts || ts <= 0) continue;
    const elapsed = nowMs - ts;
    if (elapsed <= 0) {
      total += units;
    } else if (elapsed < diaMs) {
      total += units * (1 - elapsed / diaMs);
    }
  }
  return Math.max(0, Number(total.toFixed(2)));
}

/**
 * The bolus recommendation.
 * @returns {{status:'empty'|'hypo'|'meal-only'|'below-target'|'in-range'|'high'|'blocked',
 *            mealUnits:number, correctionUnits:number, iob:number,
 *            total:number, rawTotal:number, capped:boolean,
 *            slot:object, targetBg:number, icr:number, isf:number,
 *            errors:object, warnings:string[]}}
 */
export function calculateBolus(input, settings, now = new Date()) {
  const s = settings || {};
  const slot = resolveActiveSlot(s, now, input && input.slotId);
  const icr = slot.icr;
  const isf = slot.isf;
  const targetBg = clamp(num(s.targetBg) ?? 5.5, LIMITS.targetBg.min, LIMITS.targetBg.max);
  const step = num(s.roundStep) ?? 0.05;
  const iob = computeIOB(input && input.history, s, now.getTime());

  const bg = num(input && input.bg);
  const carbs = num(input && input.carbs);
  const errors = {};

  if (bg !== null && (bg < LIMITS.bg.min || bg > LIMITS.bg.max)) {
    errors.bg = `Enter a glucose between ${LIMITS.bg.min} and ${LIMITS.bg.max} mmol/L`;
  }
  if (carbs !== null && (carbs < LIMITS.carbs.min || carbs > LIMITS.carbs.max)) {
    errors.carbs = `Enter carbs between ${LIMITS.carbs.min} and ${LIMITS.carbs.max} g`;
  }

  const base = {
    slot,
    targetBg,
    icr,
    isf,
    iob,
    mealUnits: 0,
    correctionUnits: 0,
    total: 0,
    rawTotal: 0,
    capped: false,
    errors,
    warnings: []
  };

  if (errors.bg || errors.carbs) return { ...base, status: 'blocked' };
  if (bg === null && !carbs) return { ...base, status: 'empty' };

  // Hypoglycaemia always wins: no correction, no meal bolus suggested.
  if (bg !== null && bg < LIMITS.hypoThreshold) {
    return { ...base, status: 'hypo' };
  }

  const mealUnits = carbs && carbs > 0 ? carbs / icr : 0;
  const correctionUnits = bg !== null && bg > targetBg ? (bg - targetBg) / isf : 0;
  const rawTotal = Math.max(0, mealUnits + correctionUnits - iob);
  const capped = rawTotal > LIMITS.maxRecommendedBolus;
  const total = roundToStep(Math.min(rawTotal, LIMITS.maxRecommendedBolus), step);

  const warnings = [];
  if (capped) {
    warnings.push(
      `Capped at ${LIMITS.maxRecommendedBolus} U — check the inputs (a single bolus this large is unusual).`
    );
  }
  if (bg === null && mealUnits > 0) {
    warnings.push('No blood glucose entered, so no correction was included.');
  }
  if (bg !== null && bg < targetBg && bg <= 4.4) {
    warnings.push(
      `Glucose is below your ${targetBg.toFixed(1)} mmol/L target and close to hypo range. ` +
        'No negative correction has been applied — check this dose against your own plan.'
    );
  }

  // Distinct statuses so the UI never has to guess: meal-only has no glucose
  // to format, and below-target must not be labelled "in target". The dose
  // maths is unchanged — correction still only applies above target.
  let status = 'in-range';
  if (bg === null) status = 'meal-only';
  else if (bg > targetBg) status = 'high';
  else if (bg < targetBg) status = 'below-target';

  return { ...base, status, mealUnits, correctionUnits, rawTotal, total, capped, warnings };
}

/** Aggregate history for the logbook summary. */
export function summarize(history, now = new Date()) {
  const list = (Array.isArray(history) ? history : []).filter(
    (h) => h && num(h.units) > 0 && num(h.timestamp) > 0
  );
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekStart = dayStart - 6 * 24 * 3600 * 1000;
  let today = 0;
  let week = 0;
  let total = 0;
  for (const h of list) {
    const u = num(h.units);
    total += u;
    if (h.timestamp >= dayStart) today += u;
    if (h.timestamp >= weekStart) week += u;
  }
  return {
    count: list.length,
    today: Number(today.toFixed(2)),
    week: Number(week.toFixed(2)),
    total: Number(total.toFixed(2))
  };
}
