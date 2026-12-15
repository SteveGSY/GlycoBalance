import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { calculateBolus, mealWindowDisplay, resolveActiveSlot } from '../src/calc.js';

const settings = {
  scheduleMode: 'slots',
  targetBg: 5.5,
  dia: 4,
  roundStep: 0.05,
  flatIcr: 9,
  flatIsf: 3,
  slots: [
    { id: 'slot_breakfast', name: 'Breakfast', start: '05:00', end: '11:00', icr: 10, isf: 2.5 },
    { id: 'slot_lunch', name: 'Lunch', start: '11:00', end: '16:00', icr: 8, isf: 2 },
    { id: 'slot_tea', name: 'Tea', start: '16:00', end: '21:00', icr: 11, isf: 2.2 },
    { id: 'slot_supper', name: 'Supper', start: '21:00', end: '05:00', icr: 12, isf: 2.5 }
  ]
};

const at = (hh, mm = 0) => new Date(2026, 11, 14, hh, mm, 0, 0);
const displayAt = (date, overrides = {}, input = {}) =>
  mealWindowDisplay(
    calculateBolus({ bg: 6, carbs: 60, history: [], ...input }, { ...settings, ...overrides }, date)
  );

test('meal window label names the window, range and ratios used', () => {
  const lunch = displayAt(at(12, 30));
  assert.equal(lunch.kind, 'auto');
  assert.equal(lunch.title, 'Lunch');
  assert.match(lunch.detail, /11:00–16:00/);
  assert.match(lunch.detail, /Carb ratio \(ICR\) 1 U per 8 g/);
  assert.match(lunch.detail, /Correction ratio \(ISF\) 1 U per 2 mmol\/L/);
  assert.match(lunch.detail, /Target 5\.5 mmol\/L/);
  assert.equal(lunch.sticky, 'Lunch');
  assert.match(lunch.ariaLabel, /Dose window: Lunch/);
});

test('window boundaries: start inclusive, end exclusive, wraps midnight', () => {
  assert.equal(displayAt(at(10, 59)).title, 'Breakfast');
  assert.equal(displayAt(at(11, 0)).title, 'Lunch');
  assert.equal(displayAt(at(15, 59)).title, 'Lunch');
  assert.equal(displayAt(at(16, 0)).title, 'Tea');
  assert.equal(displayAt(at(20, 59)).title, 'Tea');
  assert.equal(displayAt(at(21, 0)).title, 'Supper');
  assert.equal(displayAt(at(4, 59)).title, 'Supper');
  assert.equal(displayAt(at(5, 0)).title, 'Breakfast');
});

test('all-day mode shows All day with flat ratios, no meal name', () => {
  const allDay = displayAt(at(12, 30), { scheduleMode: '24h' });
  assert.equal(allDay.kind, 'all-day');
  assert.equal(allDay.title, 'All day');
  assert.equal(allDay.sticky, 'All day');
  assert.match(allDay.detail, /Same ratios all day/);
  assert.match(allDay.detail, /Carb ratio \(ICR\) 1 U per 9 g/);
  assert.match(allDay.detail, /Correction ratio \(ISF\) 1 U per 3 mmol\/L/);
  assert.doesNotMatch(allDay.detail, /11:00/);
});

test('gap fallback says no meal time covers now and names the slot used', () => {
  const gappy = {
    slots: [
      { id: 'slot_breakfast', name: 'Breakfast', start: '05:00', end: '10:00', icr: 10, isf: 2.5 },
      { id: 'slot_tea', name: 'Tea', start: '16:00', end: '21:00', icr: 11, isf: 2.2 }
    ]
  };
  const gap = displayAt(at(12, 0), gappy);
  assert.equal(gap.kind, 'gap-fallback');
  assert.equal(gap.title, 'No meal time covers now — using Breakfast');
  assert.match(gap.detail, /05:00–10:00/);
  assert.equal(gap.sticky, 'Breakfast');
  // The dose still uses the first slot's ratios, exactly as labelled.
  const result = calculateBolus({ bg: null, carbs: 60, history: [] }, { ...settings, ...gappy }, at(12));
  assert.equal(result.icr, 10);
  assert.equal(result.slot.selection, 'gap-fallback');
});

test('manually chosen window is labelled as chosen', () => {
  const chosen = displayAt(at(12, 30), {}, { slotId: 'slot_tea' });
  assert.equal(chosen.kind, 'manual');
  assert.equal(chosen.title, 'Tea (chosen)');
  assert.match(chosen.detail, /16:00–21:00/);
  assert.match(chosen.detail, /Carb ratio \(ICR\) 1 U per 11 g/);
  assert.equal(chosen.sticky, 'Tea');
});

test('resolveActiveSlot selection metadata matches the slot maths uses', () => {
  assert.equal(resolveActiveSlot(settings, at(12)).selection, 'auto');
  assert.equal(resolveActiveSlot(settings, at(12), 'slot_supper').selection, 'manual');
  assert.equal(resolveActiveSlot({ ...settings, scheduleMode: '24h' }, at(12)).selection, 'all-day');
  // Unknown manual id falls back to the time-based window, not a guess.
  assert.equal(resolveActiveSlot(settings, at(12), 'nope').name, 'Lunch');
});

test('dose summary card carries the meal window prominently, no floating bar', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

  assert.match(html, /id="mealWindowTitle"/);
  assert.match(html, /id="mealWindowDetail"/);
  assert.doesNotMatch(html, /id="stickyWindow"/);
  // No duplicate window badge in the card title: the summary card
  // head is the one place the window is named in the dose area.
  assert.doesNotMatch(html, /activeWindowBadge/);
  assert.match(html, /id="mealWindowRange"/);

  // Large, bold title; detail readable; status ink reused on hero.
  assert.match(css, /\.meal-window-title \{[^}]*font-size: 1\.3rem;[^}]*font-weight: 850;/s);
  assert.match(css, /\.meal-window-detail \{[^}]*font-size: 0\.84rem;/s);
  for (const status of ['in-range', 'below-target', 'high', 'hypo', 'ketone']) {
    // Status ink is inherited by the whole card (AA pairing).
    assert.match(css, new RegExp(`\\.dose-hero\\.${status} \\{[^}]*color: var\\(--status-${status}-ink\\);`));
  }

  // Rendered from the calculation result on every recalculation.
  assert.match(ui, /const mealWindow = mealWindowDisplay\(result\);/);
  assert.match(ui, /setText\('mealWindowTitle', `\$\{normalizeMealIcon\(result\.slot\?\.icon, result\.slot\)\} \$\{mealWindow\.title\}`\);/);
  assert.doesNotMatch(ui, /stickyWindow/);
});
