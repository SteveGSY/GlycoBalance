/**
 * Banner wording for a calculation result. Pure: no DOM, so the text for
 * every status — including meal-only (no glucose entered) and below-target —
 * is unit-tested in test/alert.test.js. ui.js only paints what this returns.
 */

import { KETONE_THRESHOLD } from './ketone.js';

export { KETONE_THRESHOLD };

/**
 * @param {object} result  from calculateBolus()
 * @param {number|null} bg  glucose in mmol/L, or null when not entered
 * @param {number} dia  insulin action time in hours, for the empty state
 * @returns {{cls:string, title:string, sub:string}}
 */
export function alertForResult(result, bg, dia) {
  const target = result.targetBg.toFixed(1);
  const reading = bg === null || bg === undefined ? null : `${bg.toFixed(1)} mmol/L`;

  switch (result.status) {
    case 'blocked':
      return { cls: '', title: 'Check your inputs', sub: result.errors.bg || result.errors.carbs };
    case 'hypo':
      return {
        cls: 'hypo',
        title: `Low glucose — ${reading}`,
        sub: 'Use the 15g hypo treatment box below, then check glucose again in 15 minutes. No bolus is calculated while you are low.'
      };
    case 'high': {
      const over = (bg - result.targetBg).toFixed(1);
      // Over 14 mmol/L the banner becomes a ketone-check prompt. This is
      // wording/colour only — the calculated correction is unchanged.
      if (bg > KETONE_THRESHOLD) {
        return {
          cls: 'ketone',
          title: `Over target — ${reading} · Check ketones`,
          sub:
            `+${over} mmol/L over your ${target} target. Check ketones now and follow ` +
            'your diabetes team / sick-day plan. Correction included below, minus insulin ' +
            'on board. Get medical advice promptly if ketones are present, you feel unwell, ' +
            'are vomiting, have abdominal pain or rapid breathing, or glucose stays high.'
        };
      }
      return {
        cls: 'high',
        title: `A bit high — over target — ${reading}`,
        sub: `+${over} mmol/L over your ${target} target · correction included, minus insulin on board.`
      };
    }
    case 'below-target':
      return {
        cls: 'below-target',
        title: `Below target — ${reading}`,
        sub:
          bg <= 4.4
            ? `Close to hypo range. Meal bolus only, no negative correction applied — target ${target} mmol/L. Check this dose against your own plan.`
            : `Meal bolus only, no negative correction applied — target ${target} mmol/L.`
      };
    case 'meal-only':
      return {
        cls: '',
        title: 'Meal bolus only — no glucose entered',
        sub: `Add a glucose reading to include a correction toward ${target} mmol/L.`
      };
    case 'in-range':
      return {
        cls: 'in-range',
        title: `Steady — in target — ${reading}`,
        sub: `Meal bolus only · target ${target} mmol/L`
      };
    default:
      return {
        cls: '',
        title: 'Enter glucose and carbs',
        sub: `Target ${target} mmol/L · ${Number(dia).toFixed(1)} h insulin action`
      };
  }
}
