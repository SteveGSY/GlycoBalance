import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const desktop = css.slice(css.indexOf('v4.72.0 desktop tidy'));
test('balance card two bordered columns, capped inputs', () => {
  assert.match(html, /class="card balance-card"/);
  assert.match(desktop, /@media \(min-width: 900px\)/);
  assert.match(desktop, /\.balance-card \.grid-calc-inputs > \.field \{[^}]*border: 1px solid/);
  assert.match(desktop, /max-width: 360px/);
  assert.match(desktop, /\.dexcom-fetch-btn \{[^}]*width: auto/);
});
test('quick carbs no empty cell, clear quiet, emoji unclipped', () => {
  assert.match(desktop, /repeat\(auto-fit, minmax\(118px, 1fr\)\)/);
  assert.match(desktop, /\.chip-clear \{[^}]*grid-column: auto;[^}]*background: transparent/);
  assert.match(desktop, /\.quick-carbs \.chip \{[^}]*overflow: visible/);
});
test('other tabs use desktop width, mobile auto line compact', () => {
  assert.match(desktop, /#view-data:not\(\[hidden\]\)/);
  assert.match(desktop, /\.settings-menu-group \{ grid-template-columns: minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(css, /Mobile Auto meal line: two lines max[\s\S]*?@media \(max-width: 700px\)/);
});
import { glucoseGaps, chartSegments } from '../src/glucose-data.js';
test('dexcom gaps shown as gaps, never fake readings', () => {
  const rows = [
    { timestamp: 60000, mgdl: 108 }, { timestamp: 6 * 60000, mgdl: 112 },
    { timestamp: 96 * 60000, mgdl: 126 }, { timestamp: 101 * 60000, mgdl: 128 }
  ];
  assert.deepEqual(glucoseGaps(rows), [{ from: 6 * 60000, to: 96 * 60000, minutes: 90 }]);
  assert.equal(chartSegments(rows).length, 2);
});
