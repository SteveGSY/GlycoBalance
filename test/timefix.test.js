import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const section = css.slice(css.indexOf('/* 15. Meal-time inputs never overlap'));

test('timefix: fields and inputs can shrink to their grid column', () => {
  assert.ok(section.length > 0, 'timefix section exists');
  // Root cause: min-width:auto let iOS time inputs overflow their column.
  assert.match(section, /\.field \{ min-width: 0; \}/);
  assert.match(section, /input \{ min-width: 0; max-width: 100%; \}/);
  // Columns themselves are already minmax(0, 1fr).
  assert.match(css, /\.grid-2 \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
});

test('timefix: slot time inputs sized for HH:MM, targets kept', () => {
  assert.match(section, /\.slot-box input\[type="time"\] \{[^}]*font-variant-numeric: tabular-nums;/s);
  assert.match(section, /input\[type="time"\]::-webkit-datetime-edit \{ min-width: 0;/);
  // Global input height (48px) is untouched by the fix.
  assert.match(css, /input,\nselect \{[^}]*min-height: 48px;/s);
  assert.doesNotMatch(section, /min-height: (?:[0-3]\d|4[0-3])px/);
});

test('timefix: narrow phones get slimmer slot padding, not overlap', () => {
  assert.match(section, /@media \(max-width: 360px\) \{[^}]*\.slot-box \{ padding: 12px 10px; \}/s);
  assert.match(section, /@media \(max-width: 360px\) \{[\s\S]*\.slot-box \.grid-2 \{ gap: 8px; \}/);
});
