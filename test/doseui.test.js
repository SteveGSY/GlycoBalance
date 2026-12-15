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
  assert.equal((html.match(/Recommended dose/g) || []).length, 3); // comment + card + sticky bar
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

test('sticky bar dose announcement and status painting preserved', () => {
  assert.match(html, /id="stickyDose" aria-live="polite" aria-atomic="true"/);
  assert.match(ui, /hero\.className = 'dose-hero' \+ \(cls \? ' ' \+ cls : ''\);/);
  assert.match(ui, /setText\('mealWindowRange', mealWindow\.range\);/);
  assert.match(ui, /setSegmentedText\('mealWindowDetail', mealWindow\.ratios\);/);
});
