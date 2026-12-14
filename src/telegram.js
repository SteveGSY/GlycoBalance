/**
 * Message format for the Telegram bot. Pure: no network, no DOM, no storage.
 *
 * Kept in src/ (not in netlify/functions/) so it can be unit-tested and so the
 * wording lives beside the calculator it reports on.
 */

import { LIMITS, calculateBolus } from './calc.js';

/** Telegram rejects messages longer than this. */
export const MAX_MESSAGE = 4000;

/** A sane default profile until the user's own settings are stored. */
export const DEMO_SETTINGS = Object.freeze({
  targetBg: 5.5,
  roundStep: 0.5,
  slots: [
    { id: 'slot_breakfast', name: 'Breakfast', start: '05:00', end: '11:00', icr: 10, isf: 2.5 },
    { id: 'slot_lunch', name: 'Lunch', start: '11:00', end: '16:00', icr: 10, isf: 2.5 },
    { id: 'slot_evening', name: 'Evening meal', start: '16:00', end: '21:00', icr: 10, isf: 2.5 },
    { id: 'slot_supper', name: 'Supper / night', start: '21:00', end: '05:00', icr: 12, isf: 2.5 }
  ]
});

const DISCLAIMER = 'Not medical advice — check any dose against your own plan.';

/**
 * Parse "9.0 60", "9.0/60", "bg 9.0 carbs 60" or "9.0".
 * @returns {{bg:number|null, carbs:number|null}|{error:string}}
 */
export function parseDoseMessage(text) {
  const raw = String(text || '').trim();
  if (!raw) return { error: 'Send two numbers: blood glucose in mmol/L, then carbs in grams.' };

  const cleaned = raw
    .toLowerCase()
    .replace(/\b(bg|glucose|sugar|mmol|carbs?|g|grams?)\b/g, ' ')
    .replace(/[,;/|]+/g, '.')   // 8,5 is 8.5, not two numbers
    .replace(/\s+/g, ' ');
  const numbers = cleaned.match(/-?\d+(?:\.\d+)?/g) || [];

  if (numbers.length === 0) {
    return { error: 'I could not find a number there. Try "9.0 60" — glucose first, then carbs.' };
  }
  if (numbers.length > 2) {
    return { error: 'Two numbers only, please: glucose then carbs, for example "9.0 60".' };
  }

  const bg = Number(numbers[0]);
  const carbs = numbers.length === 2 ? Number(numbers[1]) : null;

  if (!Number.isFinite(bg) || bg < LIMITS.bg.min || bg > LIMITS.bg.max) {
    return { error: `Blood glucose should be between ${LIMITS.bg.min} and ${LIMITS.bg.max} mmol/L.` };
  }
  if (carbs !== null && (!Number.isFinite(carbs) || carbs < LIMITS.carbs.min || carbs > LIMITS.carbs.max)) {
    return { error: `Carbs should be between ${LIMITS.carbs.min} and ${LIMITS.carbs.max} g.` };
  }
  return { bg, carbs };
}

const oneDecimal = (n) => (Math.round(n * 10) / 10).toFixed(1);
const twoDecimal = (n) => (Math.round(n * 100) / 100).toFixed(2);

/**
 * Turn a calculation into the reply text.
 * @param {object} result  from calculateBolus()
 * @param {{bg:number, carbs:number|null}} input
 * @param {object} [settings]
 */
export function formatDoseReply(result, input, settings = DEMO_SETTINGS) {
  const slotName = result.slot?.name || 'this time of day';

  if (result.status === 'hypo') {
    return [
      `🩸 ${oneDecimal(input.bg)} mmol/L is below ${LIMITS.hypoThreshold}.`,
      '',
      'Treat the low first — fast-acting carbs, then re-test. Do not bolus on this reading.',
      '',
      DISCLAIMER
    ].join('\n');
  }

  if (result.status === 'blocked') {
    const problems = Object.values(result.errors || {}).filter(Boolean);
    return ['I cannot calculate that:', ...problems.map((p) => `• ${p}`)].join('\n');
  }

  if (result.status === 'empty') {
    return 'Send a glucose reading, carbs, or both — for example "9.0 60".';
  }

  const lines = [];
  const carbs = input.carbs;
  lines.push(`🩸 ${oneDecimal(input.bg)} mmol/L${carbs !== null ? ` · 🍞 ${carbs} g` : ''}`);
  lines.push(`⏱ ${slotName} · ICR ${result.icr} · ISF ${result.isf}`);
  lines.push('');

  if (carbs !== null && carbs > 0) lines.push(`Meal bolus      ${twoDecimal(result.mealUnits)} U`);
  lines.push(`Correction      ${twoDecimal(result.correctionUnits)} U`);
  if (result.iob > 0) lines.push(`Less insulin on board  −${twoDecimal(result.iob)} U`);
  lines.push('');

  if (result.total <= 0) {
    lines.push('Suggested bolus: **0 U** — nothing needed for this reading.');
  } else {
    lines.push(`Suggested bolus: **${twoDecimal(result.total)} U**`);
  }

  if (result.capped) {
    lines.push('');
    lines.push(`⚠️ Capped at ${LIMITS.maxRecommendedBolus} U. The raw figure was ${twoDecimal(result.rawTotal)} U — that is a lot, so check your settings.`);
  }

  lines.push('');
  lines.push(DISCLAIMER);
  return lines.join('\n');
}

/** The whole answer for one message: parse, calculate, format. Never throws. */
export function answerDoseMessage(text, settings = DEMO_SETTINGS, now = new Date()) {
  const parsed = parseDoseMessage(text);
  if (parsed.error) return parsed.error;
  const result = calculateBolus({ bg: parsed.bg, carbs: parsed.carbs }, settings, now);
  const reply = formatDoseReply(result, parsed, settings);
  return reply.length > MAX_MESSAGE ? reply.slice(0, MAX_MESSAGE - 20) + '\n…(truncated)' : reply;
}

/** /start and /help. */
export function helpText() {
  return [
    'GlycoBalance — bolus calculator',
    '',
    'Send two numbers: blood glucose (mmol/L) then carbs (grams).',
    '• "9.0 60" — glucose and a meal',
    '• "5.2" — correction only',
    '',
    'Using the default profile (ICR 10, ISF 2.5, target 5.5 mmol/L).',
    DISCLAIMER
  ].join('\n');
}
