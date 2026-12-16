/**
 * Banner wording for a calculation result. Pure: no DOM, so the text for
 * every status — including meal-only (no glucose entered) and below-target —
 * is unit-tested in test/alert.test.js. ui.js only paints what this returns.
 */

import { KETONE_CALM_NOTE, KETONE_THRESHOLD, ketonePromptLevel } from './ketone.js';

export { KETONE_THRESHOLD };

/**
 * @param {object} result  from calculateBolus()
 * @param {number|null} bg  glucose in mmol/L, or null when not entered
 * @param {number} dia  insulin action time in hours, for the empty state
 * @returns {{cls:string, title:string, sub:string}}
 */
export function alertForResult(result, bg, dia, ketoneContext) {
  const target = result.targetBg.toFixed(1);
  const rangeLow = Number(result.targetLow ?? 3.9).toFixed(1);
  const rangeHigh = Number(result.targetHigh ?? 10.0).toFixed(1);
  const range = `${rangeLow}–${rangeHigh}`;
  const reading = bg === null || bg === undefined ? null : `${bg.toFixed(1)} mmol/L`;

  switch (result.status) {
    case 'blocked':
      return { cls: '', title: 'Check your inputs', sub: result.errors.bg || result.errors.carbs };
    case 'hypo':
      return {
        cls: 'hypo',
        title: `Low glucose: ${reading}`,
        sub: 'Use the 15g hypo treatment box below, then check glucose again in 15 minutes. No bolus is calculated while you are low.'
      };
    case 'high': {
      const over = (bg - result.targetBg).toFixed(1);
      // Over 14 mmol/L the banner becomes a ketone-check prompt. This is
      // wording/colour only — the calculated correction is unchanged.
      if (bg > KETONE_THRESHOLD && ketonePromptLevel(bg, result.status, ketoneContext) === 'calm') {
        return {
          cls: 'high',
          title: `High, over range: ${reading}`,
          sub: `+${over} mmol/L over your ${target} target. Correction included below, minus insulin on board. ${KETONE_CALM_NOTE}`
        };
      }
      if (bg > KETONE_THRESHOLD) {
        return {
          cls: 'ketone',
          title: `Over target: ${reading}. Check ketones`,
          sub:
            `+${over} mmol/L over your ${target} target. Check ketones now and follow ` +
            'your diabetes team / sick-day plan. Correction included below, minus insulin ' +
            'on board. Get medical advice promptly if ketones are present, you feel unwell, ' +
            'are vomiting, have abdominal pain or rapid breathing, or glucose stays high.'
        };
      }
      // Severity follows the reading and the personal target range:
      // inside the range stays calm mint even when a bit over the
      // correction target; above the personal range (but 10.0 or
      // under) is a calm amber note, not a grown-up alarm; over
      // 10.0 is amber high; serious red is reserved for hypo and
      // over-14 ketone states. Banner, Pip and band agree.
      if (bg <= Number(rangeHigh)) {
        return {
          cls: 'in-range',
          title: `Steady, in range: ${reading}`,
          sub: `Inside your ${range} range. A bit over your ${target} target (+${over} mmol/L). Correction included, minus insulin on board.`
        };
      }
      if (bg <= 10.0) {
        return {
          cls: 'above-range',
          title: `Above your range: ${reading}`,
          sub: `Your range is ${range} mmol/L. Correction toward your ${target} target included, minus insulin on board.`
        };
      }
      return {
        cls: 'high',
        title: `High, over range: ${reading}`,
        sub: `+${over} mmol/L over your ${target} target. Correction included, minus insulin on board.`
      };
    }
    case 'below-target': {
      const belowRange = bg < Number(rangeLow);
      return {
        // Below the personal range is calm amber; inside it stays mint.
        cls: belowRange ? 'below-target' : 'in-range',
        title: belowRange ? `Below your range: ${reading}` : `Below target: ${reading}`,
        sub:
          bg <= 4.4
            ? `Close to hypo range. Meal bolus only. No insulin has been taken off for low glucose. Your range is ${range} mmol/L. Target ${target} mmol/L. Check this dose against your own plan.`
            : `Meal bolus only. No insulin has been taken off for low glucose. Your range is ${range} mmol/L. Target ${target} mmol/L.`
      };
    }
    case 'meal-only':
      return {
        cls: '',
        title: 'Meal bolus only: no glucose entered',
        sub: `Add a glucose reading to include a correction toward ${target} mmol/L.`
      };
    case 'in-range':
      return {
        cls: 'in-range',
        title: `Steady, in target: ${reading}`,
        sub: `Meal bolus only. Your range is ${range} mmol/L. Target ${target} mmol/L.`
      };
    default:
      return {
        cls: '',
        title: 'Enter glucose and carbs',
        sub: `Your range is ${range} mmol/L. Target ${target} mmol/L. Insulin action ${Number(dia).toFixed(1)} hours.`
      };
  }
}
