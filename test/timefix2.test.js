import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const section = css.slice(css.indexOf('/* 15. Meal-time inputs never overlap'));
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

test('timefix2: iOS Safari must honour time-input width (appearance removed)', () => {
  // Stephen's screenshot: End box wider than Start, overlapping, spilling
  // past the card, despite width:100% + min-width:0. iOS ignores width on
  // native time inputs until the default appearance is removed.
  assert.match(section, /input\[type="time"\] \{[^}]*-webkit-appearance: none;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*appearance: none;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*display: block;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*width: 100%;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*min-width: 0;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*max-width: 100%;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*box-sizing: border-box;/s);
  assert.match(section, /input\[type="time"\] \{[^}]*margin: 0;/s);
});

test('timefix2: rule covers Settings slots and setup meal steps alike', () => {
  // Generic selector, not scoped to .slot-box, so setup inputs are covered.
  assert.doesNotMatch(section, /\.slot-box input\[type="time"\]/);
  // Both creation sites use type:'time' and nothing else creates date/time inputs.
  assert.equal((ui.match(/type: 'time'/g) || []).length, 2);
  assert.doesNotMatch(ui, /type: '(date|datetime-local|month|week)'/);
  // Columns stay equal halves with a gap.
  assert.match(css, /\.grid-2 \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(section, /\.slot-box \.grid-2 \{ gap: 10px; \}/);
});
