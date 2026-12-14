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

/**
 * Pick the slot in force at `date`, or the explicit slot id when given.
 * The returned copy carries `selection` metadata describing *why* this
 * window is in force, so the UI can label the exact slot the dose maths
 * used instead of re-deriving it (and possibly disagreeing):
 *   'all-day'      24-hour flat ratios, no meal times
 *   'manual'       user explicitly chose this dose window
 *   'auto'         the meal window covering the current time
 *   'gap-fallback' no meal window covers now, first slot used
 */
export function resolveActiveSlot(settings, date = new Date(), selectedId = 'auto') {
  const s = settings || {};
  if (s.scheduleMode === '24h') {
    return {
      id: '24h',
      name: '24-hour flat',
      start: '00:00',
      end: '00:00',
      selection: 'all-day',
      icr: clamp(num(s.flatIcr) ?? 10, LIMITS.icr.min, LIMITS.icr.max),
      isf: clamp(num(s.flatIsf) ?? 2.5, LIMITS.isf.min, LIMITS.isf.max)
    };
  }
  const slots = normalizeSlots(s.slots);
  if (selectedId && selectedId !== 'auto') {
    const chosen = slots.find((slot) => slot.id === selectedId);
    if (chosen) return { ...chosen, selection: 'manual' };
  }
  const mins = date.getHours() * 60 + date.getMinutes();
  const covering = slots.find((slot) =>
    isMinuteInSlot(mins, timeToMinutes(slot.start), timeToMinutes(slot.end))
  );
  if (covering) return { ...covering, selection: 'auto' };
  return { ...slots[0], selection: 'gap-fallback' };
}

const formatRatio = (value) => {
  const n = num(value);
  return n === null ? '—' : String(Number(n.toFixed(2)));
};

/**
 * Prominent meal-window wording for the bolus calculation display.
 * Pure and derived only from the calculation result, so the label can
 * never name a different window or ratios from the ones the dose used.
 * @returns {{kind:string, title:string, detail:string, sticky:string,
 *            ariaLabel:string}}
 */
export function mealWindowDisplay(result) {
  const slot = (result && result.slot) || {};
  const icr = formatRatio(result && result.icr);
  const isf = formatRatio(result && result.isf);
  const target = num(result && result.targetBg);
  const ratios =
    `Carb ratio 1 U per ${icr} g · Correction 1 U per ${isf} mmol/L` +
    (target === null ? '' : ` · Target ${target.toFixed(1)} mmol/L`);
  const name = String(slot.name || 'Meal time').trim() || 'Meal time';
  const range =
    slot.start && slot.end
      ? slot.start === slot.end
        ? 'Covers all day'
        : `${slot.start}–${slot.end}`
      : '';

  let kind = slot.selection || 'auto';
  let title;
  let detail;
  if (kind === 'all-day' || slot.id === '24h') {
    kind = 'all-day';
    title = 'All day';
    detail = `Same ratios all day · ${ratios}`;
  } else if (kind === 'gap-fallback') {
    title = `No meal time covers now — using ${name}`;
    detail = [range, ratios].filter(Boolean).join(' · ');
  } else if (kind === 'manual') {
    title = `${name} (chosen)`;
    detail = [range, ratios].filter(Boolean).join(' · ');
  } else {
    kind = 'auto';
    title = name;
    detail = [range, ratios].filter(Boolean).join(' · ');
  }

  return {
    kind,
    title,
    detail,
    // Sticky bar has room for the window name beside the dose; the
    // gap-fallback wording is too long there, so it keeps the slot name
    // and the hero panel carries the full explanation.
    sticky: kind === 'all-day' ? 'All day' : name,
    ariaLabel: `Dose window: ${title}. ${detail}.`
  };
}

/**
 * Human duration for insulin timing, e.g. "45 min", "2 h 15 min",
 * "3 h", "<1 min". Zero/negative (exactly expired) is "0 min".
 * Rounds to the nearest minute; a positive sub-minute remainder
 * never displays as zero while insulin is still active.
 */
export function formatDurationMs(ms) {
  const n = num(ms);
  if (n === null || n <= 0) return '0 min';
  if (n < 60 * 1000) return '<1 min';
  const totalMinutes = Math.round(n / (60 * 1000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/**
 * Per-dose insulin-on-board timing, using exactly the linear-decay
 * model computeIOB has always used — this only exposes the working:
 *   remaining units = units * (1 - elapsed / DIA)
 * Deleted, ketone and ketone-declined entries never contribute, and a
 * dose at/past its expiry contributes nothing and is not listed.
 * Future-dated entries (clock skew, bad import) count in full, as
 * before: age is reported as 0 with `future: true` and
 * `startsInMs`, and expiry is timestamp + DIA, so the display can
 * say "starts in …" instead of showing a negative age.
 * Doses are newest first. `finishesAt` is when the last contributing
 * dose expires (null when nothing is active).
 */
export function iobBreakdown(history, settings, nowMs = Date.now()) {
  const diaHours = clamp(num(settings && settings.dia) ?? 4, LIMITS.dia.min, LIMITS.dia.max);
  const diaMs = diaHours * 3600 * 1000;
  const doses = [];
  for (const item of Array.isArray(history) ? history : []) {
    if (!item || item.deleted === true) continue;
    if (item.type === 'ketone' || item.type === 'ketone-declined') continue;
    const units = num(item.units);
    const ts = num(item && item.timestamp);
    if (!units || units <= 0 || !ts || ts <= 0) continue;
    const elapsed = nowMs - ts;
    if (elapsed >= diaMs) continue; // fully expired, incl. exactly at expiry
    const future = elapsed < 0;
    const remainingUnits = future ? units : units * (1 - elapsed / diaMs);
    const expiresAt = ts + diaMs;
    doses.push({
      id: item.id ?? null,
      timestamp: ts,
      units,
      remainingUnits: Number(remainingUnits.toFixed(2)),
      _rawRemaining: remainingUnits,
      ageMs: future ? 0 : elapsed,
      startsInMs: future ? -elapsed : 0,
      remainingMs: expiresAt - nowMs,
      expiresAt,
      future
    });
  }
  doses.sort((a, b) => b.timestamp - a.timestamp);
  const total = Math.max(
    0,
    Number(doses.reduce((sum, d) => sum + d._rawRemaining, 0).toFixed(2))
  );
  for (const d of doses) delete d._rawRemaining;
  const finishesAt = doses.length ? Math.max(...doses.map((d) => d.expiresAt)) : null;
  return {
    total,
    diaHours,
    doses,
    finishesAt,
    remainingMs: finishesAt === null ? 0 : Math.max(0, finishesAt - nowMs)
  };
}

/**
 * Linear-decay insulin on board.
 * Entries in the future (clock skew, bad import) count in full rather than
 * being ignored, and every non-finite value is skipped.
 */
export function computeIOB(history, settings, nowMs = Date.now()) {
  return iobBreakdown(history, settings, nowMs).total;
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

/**
 * Stepper arithmetic for the glucose/carbs − / + buttons.
 * A blank field steps from `blankStart` (target glucose, or 0 g carbs),
 * so the first tap lands one step away from that sensible starting point.
 * The result is clamped to the same limits typing enforces.
 */
export function stepInputValue(value, direction, { step, min, max, blankStart = 0, decimals = 0 }) {
  const current = num(value) ?? blankStart;
  const next = current + (direction < 0 ? -step : step);
  return Number(clamp(next, min, max).toFixed(decimals));
}

/** Minutes past midnight -> 'HH:MM'. */
export function minutesToTime(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Window for a newly added slot: one hour starting where the previous
 * slot ends. (Start === end means "all day" in isMinuteInSlot, so a new
 * slot must never default to that.)
 */
export function newSlotWindow(previousEnd) {
  const start = timeToMinutes(previousEnd, 8 * 60);
  return { start: minutesToTime(start), end: minutesToTime(start + 60) };
}

/**
 * Parts of the day no slot covers, as [{start, end}] in minutes past
 * midnight (end may be 1440). Empty when the slots cover the whole day.
 * A slot with start === end covers everything, matching isMinuteInSlot.
 */
export function findSlotGaps(slots) {
  const covered = new Array(1440).fill(false);
  for (const slot of slots || []) {
    const start = timeToMinutes(slot && slot.start, 0);
    const end = timeToMinutes(slot && slot.end, 0);
    for (let m = 0; m < 1440; m++) {
      if (isMinuteInSlot(m, start, end)) covered[m] = true;
    }
  }
  const gaps = [];
  let gapStart = null;
  for (let m = 0; m < 1440; m++) {
    if (!covered[m] && gapStart === null) gapStart = m;
    if (covered[m] && gapStart !== null) {
      gaps.push({ start: gapStart, end: m });
      gapStart = null;
    }
  }
  if (gapStart !== null) gaps.push({ start: gapStart, end: 1440 });
  return gaps;
}

/**
 * Validate clinical settings the user is about to save. Unlike migrate(),
 * which clamps old/imported data so it can load, saving must reject and
 * explain: silently changing a dose-critical number is not acceptable.
 * Only the ratio fields in use are checked (flat vs slots).
 * @returns {{field:string, message:string}[]} empty when valid.
 */
export function validateClinicalSettings(input) {
  const s = input || {};
  const errors = [];
  const check = (field, label, value, limits, unit) => {
    const n = num(value);
    if (n === null || n < limits.min || n > limits.max) {
      errors.push({
        field,
        message: `${label} must be between ${limits.min} and ${limits.max}${unit ? ' ' + unit : ''}`
      });
    }
  };

  check('targetBg', 'Target glucose', s.targetBg, LIMITS.targetBg, 'mmol/L');
  check('dia', 'Insulin action', s.dia, LIMITS.dia, 'hours');
  if (s.scheduleMode === '24h') {
    check('flatIcr', 'Carb ratio (ICR)', s.flatIcr, LIMITS.icr, 'g per unit');
    check('flatIsf', 'Correction factor (ISF)', s.flatIsf, LIMITS.isf, 'mmol/L per unit');
  } else {
    (Array.isArray(s.slots) ? s.slots : []).forEach((slot, i) => {
      const name = (slot && slot.name) || `Slot ${i + 1}`;
      check(`slot-${i}-icr`, `${name} carb ratio (ICR)`, slot && slot.icr, LIMITS.icr, 'g per unit');
      check(`slot-${i}-isf`, `${name} correction factor (ISF)`, slot && slot.isf, LIMITS.isf, 'mmol/L per unit');
    });
  }
  return errors;
}

/**
 * True when an identical dose was logged moments ago — the double-tap
 * guard. Same units, glucose and carbs within the window counts as the
 * same tap, not a second dose.
 */
export function isRecentDuplicateDose(history, candidate, windowMs = 3000) {
  if (!candidate) return false;
  return (Array.isArray(history) ? history : []).some((h) => {
    if (!h || h.deleted === true || h.type === 'ketone' || h.type === 'ketone-declined') return false;
    const age = num(candidate.timestamp) - num(h.timestamp);
    return (
      age !== null &&
      age >= 0 &&
      age <= windowMs &&
      num(h.units) === num(candidate.units) &&
      (num(h.bg) ?? null) === (num(candidate.bg) ?? null) &&
      (num(h.carbs) ?? 0) === (num(candidate.carbs) ?? 0)
    );
  });
}

/** Aggregate history for the logbook summary. */
export function summarize(history, now = new Date()) {
  const list = (Array.isArray(history) ? history : []).filter(
    (h) =>
      h &&
      h.deleted !== true &&
      h.type !== 'ketone' &&
      h.type !== 'ketone-declined' &&
      num(h.units) > 0 &&
      num(h.timestamp) > 0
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
