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
  // Personal target range (colours/wording only; the correction
  // still aims at the single targetBg point, dose maths unchanged).
  targetLow: { min: 3.9, max: 8.0 },
  targetHigh: { min: 5.0, max: 10.0 },
  // Below this the app stops calculating and shows a hypo alert instead.
  hypoThreshold: 3.9,
  // Hard safety ceiling on a single recommended bolus (U).
  maxRecommendedBolus: 30,
  // Hard safety ceiling on TOTAL active insulin: a dose log that
  // would take insulin on board + the new dose over this is blocked
  // with no override (see stackingDecision). Same 30 U figure as the
  // recommendation cap, applied to what is actually active.
  maxActiveInsulin: 30,
  // Stacking-warning threshold setting: null = Off, 0 = Always (any
  // insulin on board), otherwise warn at/above this many units.
  stackingWarn: { min: 0, max: 30 },
  defaultStackingWarnIobU: 2
};

export const MEAL_ICONS = Object.freeze([
  '☕', '🥐', '🍳', '🥣', '🥪', '🍔',
  '🍕', '🍝', '🥗', '🍣', '🍛', '🌮',
  '🍽️', '🍎', '🍌', '🍰', '🧁', '🥤'
]);

export function defaultMealIcon(slot = {}) {
  const key = `${slot.id || ''} ${slot.name || ''}`.toLowerCase();
  if (/breakfast|morning/.test(key)) return '☕';
  if (/lunch|midday/.test(key)) return '🥪';
  if (/evening|dinner|tea/.test(key)) return '🍽️';
  if (/supper|night/.test(key)) return '🥣';
  if (/snack/.test(key)) return '🍎';
  return '🍽️';
}

export function normalizeMealIcon(icon, slot = {}) {
  return MEAL_ICONS.includes(icon) ? icon : defaultMealIcon(slot);
}

export const DEFAULT_SLOTS = Object.freeze([
  { id: 'slot_breakfast', name: 'Breakfast', icon: '☕', start: '05:00', end: '11:00', icr: 10, isf: 2.5 },
  { id: 'slot_lunch', name: 'Lunch', icon: '🥪', start: '11:00', end: '16:00', icr: 10, isf: 2.5 },
  { id: 'slot_evening', name: 'Evening meal', icon: '🍽️', start: '16:00', end: '21:00', icr: 10, isf: 2.5 },
  { id: 'slot_supper', name: 'Supper / night', icon: '🥣', start: '21:00', end: '05:00', icr: 12, isf: 2.5 }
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
  return roundDose(value, step, 'nearest');
}

/**
 * Round a worked-out dose to what the injection device can give.
 * NHS practice varies: West Herts children's guidance rounds DOWN
 * to the nearest 0.5 U; adult workbooks round to nearest half/whole
 * unit. Rule is a setting: Child mode defaults down, Adult nearest,
 * changeable with the diabetes team.
 */
export function roundDose(value, step, rule = 'nearest') {
  const s = num(step) && num(step) > 0 ? num(step) : 0.05;
  const units = value / s;
  const rounded =
    (rule === 'down' ? Math.floor(units + 1e-9)
      : rule === 'up' ? Math.ceil(units - 1e-9)
      : Math.round(units)) * s;
  return Number(rounded.toFixed(2));
}

/**
 * Personal target range between two numbers (Stephen: 3.9–10.0 is
 * too broad for everyone). Colours and wording only — the correction
 * still aims at the single targetBg point, so dose maths is
 * unchanged. Defaults keep the old broad range until a narrower
 * personal range is set in Settings.
 */
export function normalizeTargetRange(settings) {
  const s = settings || {};
  const low = clamp(num(s.targetLow) ?? 3.9, LIMITS.targetLow.min, LIMITS.targetLow.max);
  let high = clamp(num(s.targetHigh) ?? 10.0, LIMITS.targetHigh.min, LIMITS.targetHigh.max);
  if (high < low + 0.5) high = Math.min(LIMITS.targetHigh.max, low + 0.5);
  return {
    targetLow: Number(low.toFixed(1)),
    targetHigh: Number(high.toFixed(1))
  };
}

export function normalizeRoundingRule(rule, fallback = 'nearest') {
  return ['nearest', 'down', 'up'].includes(rule) ? rule : fallback;
}

/** Validate and repair a list of time slots; always returns at least one. */
export function normalizeSlots(list) {
  if (!Array.isArray(list) || !list.length) return DEFAULT_SLOTS.map((s) => ({ ...s }));
  return list.map((s, i) => {
    const icr = num(s && s.icr);
    const isf = num(s && s.isf);
    const id = String((s && s.id) || `slot_${i}`);
    const name = String((s && s.name) || `Slot ${i + 1}`).trim() || `Slot ${i + 1}`;
    return {
      id,
      name,
      icon: normalizeMealIcon(s && s.icon, { id, name }),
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
      name: 'Same ratios all day',
      icon: '🍽️',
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
/** One-line Auto meal check for Calc home + dose confirmation. */
export function autoMealLine(result) {
  const d = mealWindowDisplay(result);
  const slot = (result && result.slot) || {};
  const icr = formatRatio(result && result.icr);
  const range = d.range ? ` (${d.range})` : '';
  return d.kind === 'all-day'
    ? `Meal time: All day · 1 U per ${icr} g`
    : `Auto — ${slot.name || d.title}${range} · 1 U per ${icr} g`;
}

export function mealWindowDisplay(result) {
  const slot = (result && result.slot) || {};
  const icr = formatRatio(result && result.icr);
  const isf = formatRatio(result && result.isf);
  const target = num(result && result.targetBg);
  const ratios =
    `Carb ratio (ICR) 1 U per ${icr} g · Correction ratio (ISF) 1 U per ${isf} mmol/L` +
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
    range: kind === 'all-day' ? '' : range,
    ratios: kind === 'all-day' ? `Same ratios all day · ${ratios}` : ratios,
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
 * Normalise the stacking-warning threshold setting.
 *   null      Off — no stacking prompt (the 30 U total-active hard
 *             cap still applies; it cannot be switched off)
 *   0         Always — prompt whenever any insulin is on board
 *   0.1–30    prompt when insulin on board is at/above this many units
 * Missing/invalid values fall back to the default (2 U) so an old
 * saved state or backup gains the check rather than silently losing
 * it. Explicit null is preserved: switching it off is a deliberate
 * user/team choice.
 */
export function normalizeStackingThreshold(value) {
  if (value === null) return null;
  const n = num(value);
  if (n === null || n < LIMITS.stackingWarn.min || n > LIMITS.stackingWarn.max) {
    return LIMITS.defaultStackingWarnIobU;
  }
  return Number(n.toFixed(2));
}

/** Human label for a stacking threshold, for settings/diff wording. */
export function stackingThresholdLabel(value) {
  const threshold = normalizeStackingThreshold(value);
  if (threshold === null) return 'Off';
  if (threshold === 0) return 'Always (any insulin on board)';
  return `At least ${Number(threshold.toFixed(2))} U on board`;
}

/**
 * Insulin-stacking check, run at log time (the recommended-dose
 * calculation itself is unchanged). Pure: the UI paints what this
 * returns and only logs on 'allow', or on 'warn' after the user
 * explicitly acknowledges.
 *
 *   action 'block'  insulin on board + dose would exceed the 30 U
 *                   total-active hard cap. No override. `waitUntilMs`
 *                   is when active insulin will have fallen enough
 *                   for this dose to fit under the cap (null when
 *                   the dose alone exceeds the cap, so waiting can
 *                   never make it fit).
 *   action 'warn'   insulin on board is at/above the configured
 *                   threshold (or any IOB when threshold is Always).
 *   action 'allow'  no IOB, below threshold, or warning switched off.
 *
 * Deleted and fully expired doses never contribute (iobBreakdown
 * already excludes them). Thresholds are the user's / diabetes
 * team's to set — this only enforces the numbers it is given.
 */
export function stackingDecision({ history, settings, doseUnits, nowMs = Date.now() } = {}) {
  const breakdown = iobBreakdown(history, settings, nowMs);
  const iob = breakdown.total;
  const dose = Math.max(0, num(doseUnits) ?? 0);
  const totalActive = Number((iob + dose).toFixed(2));
  const threshold = normalizeStackingThreshold(settings && settings.stackingWarnIobU);
  const lastDose = breakdown.doses.length ? breakdown.doses[0] : null;
  const base = {
    iob,
    doseUnits: Number(dose.toFixed(2)),
    totalActive,
    cap: LIMITS.maxActiveInsulin,
    threshold,
    thresholdLabel: stackingThresholdLabel(threshold),
    activeDoseCount: breakdown.doses.length,
    finishesAt: breakdown.finishesAt,
    remainingMs: breakdown.remainingMs,
    lastDoseAt: lastDose ? lastDose.timestamp : null,
    sinceLastDoseMs: lastDose ? Math.max(0, nowMs - lastDose.timestamp) : null,
    waitUntilMs: null,
    waitMs: null
  };

  if (totalActive > LIMITS.maxActiveInsulin) {
    // When will IOB have decayed enough for this dose to fit?
    // Remaining insulin is non-increasing over time (future-dated
    // doses hold in full, then decay), so binary-search the
    // breakdown. A dose that alone exceeds the cap never fits.
    let waitUntilMs = null;
    if (dose <= LIMITS.maxActiveInsulin && breakdown.finishesAt !== null) {
      const allowedIob = LIMITS.maxActiveInsulin - dose;
      // Unrounded remaining insulin at a future time (the breakdown
      // total is rounded to 2 dp for display, which would call the
      // wait over a couple of seconds early).
      const diaMs = breakdown.diaHours * 3600 * 1000;
      const rawIobAt = (atMs) =>
        iobBreakdown(history, settings, atMs).doses.reduce(
          (sum, d) => sum + Math.min(d.units, (d.units * d.remainingMs) / diaMs),
          0
        );
      let lo = nowMs;
      let hi = breakdown.finishesAt;
      for (let i = 0; i < 60 && hi - lo > 1000; i++) {
        const mid = Math.floor((lo + hi) / 2);
        if (rawIobAt(mid) <= allowedIob) hi = mid;
        else lo = mid;
      }
      waitUntilMs = hi;
    }
    return {
      ...base,
      action: 'block',
      waitUntilMs,
      waitMs: waitUntilMs === null ? null : Math.max(0, waitUntilMs - nowMs)
    };
  }

  const warn =
    threshold !== null && iob > 0 && (threshold === 0 || iob >= threshold);
  return { ...base, action: warn ? 'warn' : 'allow' };
}

/**
 * Calculator IOB-card stacking status: is the warning level already
 * reached (so the log-time prompt is no surprise), or is active
 * insulin at the hard cap? Pure, from the same breakdown the card
 * displays.
 */
export function stackingStatus(settings, breakdown) {
  const iob = num(breakdown && breakdown.total) ?? 0;
  const threshold = normalizeStackingThreshold(settings && settings.stackingWarnIobU);
  const atCap = iob >= LIMITS.maxActiveInsulin;
  const warningReached =
    threshold !== null && iob > 0 && (threshold === 0 || iob >= threshold);
  return { iob, threshold, thresholdLabel: stackingThresholdLabel(threshold), warningReached, atCap };
}


/** Max age for a Dexcom-sourced glucose to drive a recommendation. */
export const MAX_READING_AGE_MS = 15 * 60 * 1000;

/**
 * Explicit data-freshness state. Never treat cached as current.
 * @returns {{state:'LIVE'|'STALE'|'UNKNOWN'|'FUTURE', ageMs:number|null}}
 */
export function readingFreshness(timestamp, nowMs = Date.now()) {
  const ts = num(timestamp);
  if (ts === null || ts <= 0) return { state: 'UNKNOWN', ageMs: null };
  const ageMs = nowMs - ts;
  if (ageMs < -5 * 60 * 1000) return { state: 'FUTURE', ageMs };
  if (ageMs > MAX_READING_AGE_MS) return { state: 'STALE', ageMs };
  return { state: 'LIVE', ageMs: Math.max(0, ageMs) };
}

/**
 * Fail-closed safety gate, centralised in the calculation engine.
 * The UI must not override a 'block'. Dose maths for valid, fresh
 * inputs is unchanged; uncertain inputs suppress the recommendation
 * instead of guessing. Sync being behind is a 'confirm' (another
 * phone may hold a newer dose), matching the log-time check.
 */
export function doseSafetyGate(input, settings, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : num(now) ?? Date.now();
  const reasons = [];
  const bg = num(input && input.bg);
  const carbs = num(input && input.carbs);
  if (bg !== null && (bg < LIMITS.bg.min || bg > LIMITS.bg.max)) reasons.push('Glucose is outside the accepted range.');
  if (carbs !== null && (carbs < LIMITS.carbs.min || carbs > LIMITS.carbs.max)) reasons.push('Carbs are outside the accepted range.');
  if ((input && input.bg) !== '' && input && input.bg != null && bg === null) reasons.push('Glucose is not a number.');
  if ((input && input.carbs) !== '' && input && input.carbs != null && carbs === null) reasons.push('Carbs are not a number.');
  const slot = resolveActiveSlot(settings || {}, new Date(nowMs), input && input.slotId);
  for (const [label, value, limits] of [
    ['Carb ratio', slot.icr, LIMITS.icr],
    ['Correction ratio', slot.isf, LIMITS.isf],
    ['Target glucose', num(settings && settings.targetBg), LIMITS.targetBg],
    ['Insulin action time', num(settings && settings.dia), LIMITS.dia]
  ]) {
    if (value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < limits.min || Number(value) > limits.max) {
      // Only block when a dose would actually be worked out.
      if (bg !== null || carbs) reasons.push(`${label} setting is missing or implausible — check Settings with your diabetes team.`);
    }
  }
  let freshness = null;
  if (input && input.glucoseSource === 'dexcom' && bg !== null) {
    freshness = readingFreshness(input.glucoseTimestamp, nowMs);
    if (freshness.state !== 'LIVE') {
      reasons.push('This glucose came from Dexcom and is stale, future-dated or its time is unknown. Get a fresh Dexcom reading or enter a finger-prick first.');
    }
  }
  // Future-dated recorded doses make IOB uncertain.
  const futureDose = (Array.isArray(input && input.history) ? input.history : []).some(
    (h) => h && h.deleted !== true && num(h.units) > 0 && num(h.timestamp) > nowMs + 5 * 60 * 1000
  );
  if (futureDose && (bg !== null || carbs)) reasons.push('A logged dose is future-dated, so insulin on board is uncertain — check the log time / phone clock.');
  if (reasons.length) return { action: 'block', valid: false, safeToDisplay: false, reasons, freshness };
  if (input && input.syncEnabled && (input.syncPending || !input.lastSyncedAt || nowMs - input.lastSyncedAt > 60 * 60 * 1000)) {
    return { action: 'confirm', valid: true, safeToDisplay: true, freshness,
      reasons: ['Family sync may be behind, so a dose logged on another phone might not show here yet. Check nobody else has just dosed.'] };
  }
  return { action: 'ok', valid: true, safeToDisplay: true, reasons: [], freshness };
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
  const { targetLow, targetHigh } = normalizeTargetRange(s);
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

  const safety = doseSafetyGate(input, s, now);
  const base = {
    safety,
    slot,
    targetBg,
    targetLow,
    targetHigh,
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
  if (safety.action === 'block' && !(bg !== null && bg < LIMITS.hypoThreshold)) {
    return { ...base, status: 'blocked', warnings: safety.reasons };
  }
  if (bg === null && !carbs) return { ...base, status: 'empty' };

  // Hypoglycaemia always wins: no correction, no meal bolus suggested.
  if (bg !== null && bg < LIMITS.hypoThreshold) {
    return { ...base, status: 'hypo' };
  }

  const mealUnits = carbs && carbs > 0 ? carbs / icr : 0;
  const correctionUnits = bg !== null && bg > targetBg ? (bg - targetBg) / isf : 0;
  const rawTotal = Math.max(0, mealUnits + correctionUnits - iob);
  const capped = rawTotal > LIMITS.maxRecommendedBolus;
  const workedOut = Math.min(rawTotal, LIMITS.maxRecommendedBolus);
  const total = roundDose(workedOut, step, normalizeRoundingRule(s.roundingRule));

  const warnings = [];
  if (capped) {
    warnings.push(
      `Capped at ${LIMITS.maxRecommendedBolus} U — check the inputs with a grown-up (a single dose this large is unusual).`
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

  return { ...base, status, mealUnits, correctionUnits, rawTotal, workedOut, total, capped, warnings, roundStep: step, roundingRule: normalizeRoundingRule(s.roundingRule) };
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
  // Personal range: only checked when the caller supplies it
  // (Settings does; first-use setup keeps the broad default).
  if ('targetLow' in s || 'targetHigh' in s) {
    check('targetLow', 'Target range low', s.targetLow, LIMITS.targetLow, 'mmol/L');
    check('targetHigh', 'Target range high', s.targetHigh, LIMITS.targetHigh, 'mmol/L');
    const low = num(s.targetLow);
    const high = num(s.targetHigh);
    const target = num(s.targetBg);
    if (low !== null && high !== null && high < low + 0.5) {
      errors.push({
        field: 'targetHigh',
        message: 'Target range high must be at least 0.5 mmol/L above the low number'
      });
    } else if (
      low !== null && high !== null && target !== null &&
      (target < low || target > high)
    ) {
      errors.push({
        field: 'targetBg',
        message: 'Target glucose must sit inside your target range'
      });
    }
  }
  check('dia', 'Insulin action', s.dia, LIMITS.dia, 'hours');
  // Stacking-warning threshold: null = Off, 0 = Always, otherwise a
  // units figure. Only checked when present (first-use setup does
  // not ask for it and keeps the default).
  if ('stackingWarnIobU' in s && s.stackingWarnIobU !== null) {
    const n = num(s.stackingWarnIobU);
    if (n === null || n < LIMITS.stackingWarn.min || n > LIMITS.stackingWarn.max) {
      errors.push({
        field: 'stackingWarnIobU',
        message:
          `Stacking warning level must be Off, Always, or between 0.1 and ` +
          `${LIMITS.stackingWarn.max} U of insulin on board`
      });
    }
  }
  if (s.scheduleMode === '24h') {
    check('flatIcr', 'Carb ratio (ICR)', s.flatIcr, LIMITS.icr, 'g per unit');
    check('flatIsf', 'Correction ratio (ISF)', s.flatIsf, LIMITS.isf, 'mmol/L per unit');
  } else {
    (Array.isArray(s.slots) ? s.slots : []).forEach((slot, i) => {
      const name = (slot && slot.name) || `Slot ${i + 1}`;
      check(`slot-${i}-icr`, `${name} carb ratio (ICR)`, slot && slot.icr, LIMITS.icr, 'g per unit');
      check(`slot-${i}-isf`, `${name} correction ratio (ISF)`, slot && slot.isf, LIMITS.isf, 'mmol/L per unit');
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
