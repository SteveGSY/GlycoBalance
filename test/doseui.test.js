import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mealWindowDisplay } from '../src/calc.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

test('recommended dose is one summary card: window, dose, breakdown, ratios', () => {
  const card = html.match(/<div class="dose-hero" id="doseHero">[\s\S]*?\n        <\/div>\n/)[0];
  const order = ['mealWindowTitle', 'mealWindowRange', 'totalCell', 'mealUnitsCell',
    'correctionUnitsCell', 'iobCell', 'mealWindowDetail'];
  let last = -1;
  for (const id of order) {
    const at = card.indexOf(`id="${id}"`);
    assert.ok(at > last, `${id} in hierarchy order`);
    last = at;
  }
  // Each fact once in the dose area: no duplicate badge or ratio notes.
  assert.doesNotMatch(html, /activeWindowBadge|icrUsed|isfUsed|dose-table/);
  assert.match(html, /Dose from entered glucose and carbs/); assert.match(html, /Entered glucose and carbs/);
});

test('dose is the single dominant element, breakdown values aligned', () => {
  assert.match(css, /\.dose-hero-value \{[^}]*font-size: 3\.4rem;[^}]*font-weight: 850;[^}]*white-space: nowrap;/s);
  assert.match(css, /\.dose-hero-centre \{[^}]*align-items: center;/s);
  assert.match(css, /\.dose-breakdown-row \{[^}]*justify-content: space-between;/s);
  assert.match(css, /\.dose-breakdown dd \{[^}]*font-variant-numeric: tabular-nums;[^}]*white-space: nowrap;[^}]*text-align: right;/s);
  // Narrow phones shrink the dose rather than squeezing side-by-side.
  assert.match(css, /@media \(max-width: 380px\) \{[\s\S]*?\.dose-hero-value \{ font-size: 2\.9rem; \}/);
});

test('mealWindowDisplay splits range and ratios for the card head/foot', () => {
  const lunch = mealWindowDisplay({
    slot: { name: 'Lunch', start: '11:00', end: '16:00', selection: 'auto' },
    icr: 8, isf: 2, targetBg: 5.5
  });
  assert.equal(lunch.title, 'Lunch');
  assert.equal(lunch.range, '11:00–16:00');
  assert.match(lunch.ratios, /Carb ratio \(ICR\) 1 U per 8 g · Correction ratio \(ISF\) 1 U per 2 mmol\/L · Target 5\.5 mmol\/L/);
  assert.doesNotMatch(lunch.ratios, /11:00/);

  const allDay = mealWindowDisplay({
    slot: { id: '24h', name: 'All day', selection: 'all-day' },
    icr: 10, isf: 2.5, targetBg: 5.5
  });
  assert.equal(allDay.range, '');
  assert.match(allDay.ratios, /^Same ratios all day · /);
});

test('dose announcement and status painting preserved, no floating bar', () => {
  assert.doesNotMatch(html, /stickyDoseBar/);
  assert.match(ui, /hero\.className = 'dose-hero' \+ \(cls \? ' ' \+ cls : ''\);/);
  assert.match(ui, /setText\('mealWindowRange', mealWindow\.range\);/);
  assert.match(ui, /setSegmentedText\('mealWindowDetail', mealWindow\.ratios\);/);
});

test('no dose-actually-taken card; adjust option with warning (v4.47.1)', () => {
  assert.doesNotMatch(html, /Dose actually taken/);
  assert.match(html, /id="adjustDoseBtn"[^>]*>Adjust insulin dose</);
  assert.match(html, /id="adjustDosePanel" hidden>/);
  assert.match(html, /Warning: this changes the dose from the recommended amount/);
  assert.match(html, /id="adjustDoseStepDown"/);
  assert.match(html, /id="adjustDoseStepUp"/);
  assert.match(html, /id="adjustDoseResetBtn">Use recommended dose</);
  // Adjust option lives inside the dose card; Log dose is full width.
  assert.ok(html.indexOf('adjustDoseBtn') < html.indexOf('logDoseBtn'));
  assert.match(ui, /Tell a grown-up and check with them before changing it/);
  assert.match(ui, /Warning: this is an adjusted dose/);
  assert.match(ui, /function resetDoseAdjustment\(\)/);
  assert.match(css, /\.adjust-dose-panel\[hidden\] \{ display: none; \}/);
});
