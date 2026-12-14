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
