/**
 * Banner wording for a calculation result. Pure: no DOM, so the text for
 * every status — including meal-only (no glucose entered) and below-target —
 * is unit-tested in test/alert.test.js. ui.js only paints what this returns.
 */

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
        sub: 'Treat with 15–20 g fast carbs, re-test in 15 minutes. No bolus is calculated while you are low.'
      };
    case 'high':
      return {
        cls: 'high',
        title: `Above target — ${reading}`,
        sub: `Correction included, working toward ${target} mmol/L, minus insulin on board.`
      };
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
        title: `In target — ${reading}`,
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
