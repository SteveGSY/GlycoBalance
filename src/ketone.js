/**
 * Blood-ketone bands and guidance wording. Pure: no DOM, no storage.
 *
 * Bands follow NHS guidance for blood ketone meters
 * (https://www.nhs.uk/conditions/diabetic-ketoacidosis/):
 *   under 0.6 mmol/L      normal
 *   0.6 to 1.5 mmol/L     slightly high — test again in 2 hours
 *   1.6 to 3.0 mmol/L     at risk of DKA — speak to the diabetes care team
 *   over 3.0 mmol/L       high, may have DKA — call 999 or go to A&E
 * Boundaries are continuous here (no gaps): >1.5 to 3.0 is the risk band,
 * which covers the NHS 1.6–3.0 wording for readings between 1.5 and 1.6.
 *
 * This module never gives insulin dose instructions for ketones and never
 * diagnoses DKA. Every band tells the user to follow their own diabetes
 * team plan, and symptoms override the band wording.
 */

/** Glucose strictly above this (mmol/L) prompts a ketone check. */
export const KETONE_THRESHOLD = 14;

/** Highest ketone reading the log accepts (mmol/L); above this is a typo. */
export const KETONE_MAX = 10;

export const NHS_KETONE_URL = 'https://www.nhs.uk/conditions/diabetic-ketoacidosis/';

const SYMPTOMS =
  'Whatever the reading, get urgent medical help if you feel unwell, are vomiting, ' +
  'have stomach pain, are breathing more deeply or rapidly than usual, have fruity-smelling ' +
  'breath, or feel confused or drowsy.';

const GUIDE =
  'These levels are a guide — normal ketone levels differ between people, so always ' +
  'follow the plan agreed with your own diabetes care team.';

/**
 * True only when the app is asking for a ketone check: a valid glucose
 * strictly over 14 mmol/L. The ketone log must not exist as an option at
 * any other time.
 */
export function shouldShowKetoneLog(bg, status) {
  return status === 'high' && typeof bg === 'number' && Number.isFinite(bg) && bg > KETONE_THRESHOLD;
}

/**
 * How strongly to prompt over 14. A falling post-meal spike is common
 * and a full alarm can cause panic, so that is a calm optional check.
 * The full check is kept when glucose is not dropping, has stayed
 * over 14 for about 2 hours, or the person is unwell (sick-day mode).
 * Unknown trend/history is treated as not dropping: safety first.
 * context: {trendLabel, dexcomAt, readings, history, unwell, now}
 * @returns {'none'|'calm'|'required'}
 */
export function ketonePromptLevel(bg, status, context = {}) {
  if (!shouldShowKetoneLog(bg, status)) return 'none';
  const now = Number.isFinite(context.now) ? context.now : Date.now();
  if (context.unwell) return 'required';
  const readings = (Array.isArray(context.readings) ? context.readings : [])
    .filter((r) => r && Number.isFinite(r.mmol) && Number.isFinite(r.timestamp) && r.timestamp <= now + 5*60000)
    .sort((a,b) => a.timestamp-b.timestamp);
  // Still over 14 for about 2 hours: a run of high readings spanning
  // >=110 minutes with no reading at/below 14 inside it.
  const recent = readings.filter((r) => now - r.timestamp <= 150*60000);
  if (recent.length >= 3) {
    let start = null;
    for (const r of recent) {
      if (r.mmol > KETONE_THRESHOLD) { if (start === null) start = r.timestamp; }
      else start = null;
    }
    const last = recent[recent.length-1];
    if (start !== null && last.mmol > KETONE_THRESHOLD && last.timestamp - start >= 110*60000) return 'required';
  }
  const trend = String(context.trendLabel || '').toLowerCase();
  const freshTrend = Number.isFinite(context.dexcomAt) && now - context.dexcomAt <= 15*60000 && context.dexcomAt <= now + 5*60000;
  const fallingTrend = freshTrend && trend.includes('falling');
  // Or the saved readings themselves show a clear fall.
  let fallingReadings = false;
  if (recent.length >= 2) {
    const last = recent[recent.length-1];
    const earlier = [...recent].reverse().find((r) => last.timestamp - r.timestamp >= 10*60000 && last.timestamp - r.timestamp <= 45*60000);
    if (earlier && earlier.mmol - last.mmol >= 0.6) fallingReadings = true;
  }
  const history = Array.isArray(context.history) ? context.history : [];
  const recentMeal = history.some((h) => h && h.deleted !== true && h.type === 'dose' &&
    Number(h.carbs) >= 10 && Number.isFinite(h.timestamp) && now - h.timestamp >= 0 && now - h.timestamp <= 2*3600000);
  if (fallingTrend || fallingReadings) return 'calm';
  if (recentMeal) return 'calm';
  return 'required';
}

export const KETONE_CALM_NOTE =
  'Glucose often rises after eating, then comes down as insulin works. ' +
  'Check ketones now if you feel unwell, are vomiting, have stomach pain, ' +
  'are breathing faster or deeper than usual, or feel confused or drowsy. ' +
  'Otherwise recheck soon, and check ketones if it is not dropping or is ' +
  'still over 14 mmol/L after about 2 hours. Follow the plan agreed with ' +
  'your diabetes team.';


/* ------------------------------------------------------------------ *
 * Forced ketone check before dose logging (glucose over 14).
 *
 * Requirement state is a small pure value held by the UI:
 *   null                                  -> not satisfied
 *   { bg, entryId, kind }                 -> satisfied for that exact
 *     glucose reading by logging ketones ('ketone') or by explicitly
 *     declining ('ketone-declined'); entryId is the log entry.
 * Changing the glucose value (even to another value over 14) resets it:
 * a new reading needs its own check or decline. At or below 14, blank,
 * or in a blocked/hypo state there is no requirement at all. Undoing
 * or deleting the satisfying entry reinstates the requirement.
 * ------------------------------------------------------------------ */

const roundedBg = (bg) =>
  typeof bg === 'number' && Number.isFinite(bg) ? Number(bg.toFixed(1)) : null;

/** True when dose logging must wait for a ketone log or a decline. */
export function ketoneCheckRequired(bg, status, requirement, context) {
  if (ketonePromptLevel(bg, status, context) !== 'required') return false;
  return !(
    requirement &&
    requirement.entryId &&
    requirement.bg === roundedBg(bg) &&
    (requirement.kind === 'ketone' || requirement.kind === 'ketone-declined')
  );
}

/** Mark the requirement satisfied for this glucose reading. */
export function satisfyKetoneCheck(bg, status, entryId, kind) {
  if (!shouldShowKetoneLog(bg, status) || !entryId) return null;
  if (kind !== 'ketone' && kind !== 'ketone-declined') return null;
  return { bg: roundedBg(bg), entryId, kind };
}

/**
 * Keep the requirement only while the glucose reading it was satisfied
 * for is still on screen. Any change — a different value over 14, at or
 * below 14, blank, blocked — clears it.
 */
export function syncKetoneRequirement(requirement, bg, status) {
  if (!requirement || !shouldShowKetoneLog(bg, status)) return null;
  return requirement.bg === roundedBg(bg) ? requirement : null;
}

/** Undo/delete of the satisfying entry reinstates the requirement. */
export function clearKetoneRequirementForEntry(requirement, entryId) {
  return requirement && requirement.entryId === entryId ? null : requirement;
}

/**
 * Wording for the full-screen forced-check prompt shown when the user
 * tries to log a dose with glucose over 14 and no ketone log/decline
 * yet for that reading. Honest, non-coercive, no dose instructions.
 */
export function ketoneCheckPrompt(bg) {
  const reading = `${Number(bg).toFixed(1)} mmol/L`;
  return {
    title: `Check ketones — glucose ${reading}`,
    body:
      `Your glucose is over 14 mmol/L and is not dropping, has stayed high, ` +
      `or you are unwell, so please check your blood ketones. This dose cannot ` +
      `be logged until you log a ketone reading for this glucose, or ` +
      `confirm below that you do not want to do a ketone test. Without a ` +
      `ketone result the app cannot show you ketone guidance. ${SYMPTOMS} ${GUIDE}`,
    logLabel: 'Log ketones',
    declineLabel: "I understand — I don't want to do a ketone test",
    backLabel: 'Not now — back to calculator'
  };
}

/** Validate a typed ketone reading. Returns {value} or {error}. */
export function validateKetoneInput(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { error: 'Enter your blood ketone reading in mmol/L' };
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > KETONE_MAX) {
    return { error: `Enter ketones between 0 and ${KETONE_MAX} mmol/L` };
  }
  return { value: Number(value.toFixed(1)) };
}

/**
 * Classify a blood-ketone reading (mmol/L) into an NHS band.
 * @returns {'normal'|'slightly-high'|'risk'|'emergency'|null}
 */
export function ketoneBand(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > KETONE_MAX) return null;
  if (n < 0.6) return 'normal';
  if (n <= 1.5) return 'slightly-high';
  if (n <= 3.0) return 'risk';
  return 'emergency';
}

export const KETONE_BAND_LABELS = Object.freeze({
  normal: 'Normal',
  'slightly-high': 'Slightly high',
  risk: 'At risk of DKA',
  emergency: 'High — urgent'
});

const clock = (ms) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/**
 * Guidance panel content for a logged ketone reading.
 * @param {number} value ketones in mmol/L
 * @param {number} [nowMs] when the reading was logged (for the retest time)
 * The overlay fields (actionLabel / call / escapeDismisses) drive the
 * full-screen guidance dialog in ui.js: urgent bands get a tap-to-call
 * link and cannot be dismissed with Escape — they need the explicit
 * acknowledgement button, so urgent advice is never closed by accident.
 * @returns {{band:string, cls:string, title:string, body:string,
 *            urgent:boolean, retestAt:number|null, retestLabel:string|null,
 *            actionLabel:string, call:{href:string,label:string}|null,
 *            escapeDismisses:boolean} | null}
 */
export function ketoneGuidance(value, nowMs = Date.now()) {
  const band = ketoneBand(value);
  if (!band) return null;
  const reading = `${Number(value).toFixed(1)} mmol/L`;

  switch (band) {
    case 'normal':
      return {
        band,
        cls: 'ketone-normal',
        urgent: false,
        retestAt: null,
        retestLabel: null,
        actionLabel: "I've read this",
        call: null,
        escapeDismisses: true,
        title: `Ketones ${reading} — normal`,
        body:
          `Under 0.6 mmol/L is the normal range. Keep following your diabetes team / ` +
          `sick-day plan, and check ketones again if your glucose stays high or you ` +
          `become unwell. ${SYMPTOMS} ${GUIDE}`
      };
    case 'slightly-high': {
      const retestAt = nowMs + 2 * 3600 * 1000;
      return {
        band,
        cls: 'ketone-slightly-high',
        urgent: false,
        retestAt,
        retestLabel: `Test ketones again by ${clock(retestAt)}`,
        actionLabel: "I've read this",
        call: null,
        escapeDismisses: true,
        title: `Ketones ${reading} — slightly high`,
        body:
          `Test again in 2 hours (by ${clock(retestAt)}). Drink sugar-free fluids if your ` +
          `sick-day plan advises it, and follow that plan. Call your diabetes care team ` +
          `or NHS 111 if you feel unwell, or if ketones rise or stay high. ${SYMPTOMS} ${GUIDE}`
      };
    }
    case 'risk':
      return {
        band,
        cls: 'ketone-risk',
        urgent: true,
        retestAt: null,
        retestLabel: null,
        actionLabel: "I've read this — I'll contact my team / NHS 111",
        call: { href: 'tel:111', label: 'Call NHS 111' },
        escapeDismisses: false,
        title: `Ketones ${reading} — at risk of DKA`,
        body:
          `Speak to your diabetes care team for advice now, or get help from NHS 111 — ` +
          `even if you do not feel unwell. Follow your sick-day plan while you wait for ` +
          `advice. ${SYMPTOMS} ${GUIDE}`
      };
    case 'emergency':
      return {
        band,
        cls: 'ketone-emergency',
        urgent: true,
        retestAt: null,
        retestLabel: null,
        actionLabel: "I've read this — I'm getting urgent help now",
        call: { href: 'tel:999', label: 'Call 999 now' },
        escapeDismisses: false,
        title: `Ketones ${reading} — high, get urgent help now`,
        body:
          `Over 3.0 mmol/L is high and may mean diabetic ketoacidosis (DKA). ` +
          `Call 999 or go to A&E now. Do not drive yourself — ask someone to drive ` +
          `you or call 999 for an ambulance, and bring your medicines with you. ` +
          `${SYMPTOMS} ${GUIDE}`
      };
    default:
      return null;
  }
}
