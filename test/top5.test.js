import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addFavouriteMeal, clinicReport, normalizeFavouriteMeals, repeatLastMeal, todayStrip } from '../src/top5.js';

const now = new Date(2026, 11, 16, 12, 0).getTime();
const history = [
  { id: '1', type: 'dose', timestamp: now - 3600000, units: 5, carbs: 60, bg: 7.2, window: 'Lunch' },
  { id: '2', type: 'hypo-treatment', timestamp: now - 7200000, carbs: 15, bg: 3.5 },
  { id: '3', type: 'dose', timestamp: now - 90000000, units: 4, carbs: 45, window: 'Tea', deleted: true }
];
const readings = [3.5, 5, 7, 11].map((mmol, i) => ({ timestamp: now - (4 - i) * 300000, mmol }));

test('today strip: in range, hypos, last dose, totals', () => {
  const t = todayStrip({ history, readings, iob: 1.234, now });
  assert.equal(t.inRangePercent, 50);
  assert.equal(t.hyposToday, 1);
  assert.equal(t.dosesToday, 1);
  assert.equal(t.unitsToday, 5);
  assert.equal(t.carbsToday, 60);
  assert.equal(t.iob, 1.23);
  assert.equal(t.lastDose.units, 5);
  assert.equal(t.latestGlucose.mmol, 11);
});

test('today strip with no readings is honest, not fake zeros for range', () => {
  const t = todayStrip({ history, readings: [], now });
  assert.equal(t.inRangePercent, null);
  assert.equal(t.hyposToday, 1); // hypo treatment
  assert.equal(t.latestGlucose, null);
});

test('repeat last meal skips deleted and hypo entries', () => {
  assert.deepEqual(repeatLastMeal(history), { label: 'Lunch', carbs: 60, timestamp: now - 3600000 });
  assert.equal(repeatLastMeal([]), null);
});

test('favourite meals normalise, dedupe and cap', () => {
  assert.deepEqual(normalizeFavouriteMeals([
    { label: ' Pasta ', carbs: 65 }, { label: 'pasta', carbs: 65 },
    { label: '', carbs: 10 }, { label: 'Bad', carbs: 9999 }
  ]), [{ label: 'Pasta', carbs: 65 }]);
  assert.equal(addFavouriteMeal([{ label: 'Soup', carbs: 30 }], 'Pasta', 65)[0].label, 'Pasta');
});

test('clinic report is plain, complete and guidance-only', () => {
  const report = clinicReport({ history, readings, days: 14, now,
    settings: { targetBg: 5.5, dia: 4, slots: [{ name: 'Lunch', icr: 10, isf: 2.5 }] } });
  assert.match(report, /Pipsteady clinic report/);
  assert.match(report, /Time in range 3\.9–10\.0 mmol\/L: 50%/);
  assert.match(report, /Doses logged: 1/);
  assert.match(report, /Lunch: 1 U per 10 g carbs/);
  assert.match(report, /not a medical device/);
  assert.doesNotMatch(report, /Tea/); // deleted entry excluded
});

test('top-5 UI is wired: big Log, today card, favourites, clinic print', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  for (const id of ['bigLogBtn', 'todayCard', 'favouriteMealsRow', 'saveFavouriteMealBtn', 'clinicReportBtn', 'clinicPrintBtn'])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.match(ui, /bindTop5\(\)/);
  assert.match(ui, /clearFavouriteMeals\(\)/);
  assert.match(css, /\.big-log-btn\{[^}]*min-height:56px/);
  assert.match(css, /@media print/);
});
