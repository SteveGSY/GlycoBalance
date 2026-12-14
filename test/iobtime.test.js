import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeIOB, formatDurationMs, iobBreakdown } from '../src/calc.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOW = Date.parse('2026-06-01T12:00:00Z');
const settings = { dia: 4 };

test('formatDurationMs: minutes, hours, sub-minute and expired', () => {
  assert.equal(formatDurationMs(45 * MIN), '45 min');
  assert.equal(formatDurationMs(2 * HOUR + 15 * MIN), '2 h 15 min');
  assert.equal(formatDurationMs(3 * HOUR), '3 h');
  assert.equal(formatDurationMs(30 * 1000), '<1 min');
  assert.equal(formatDurationMs(0), '0 min', 'exactly expired');
  assert.equal(formatDurationMs(-5 * MIN), '0 min');
  assert.equal(formatDurationMs(NaN), '0 min');
});

test('per-dose age, remaining time and remaining units match the decay model', () => {
  const history = [
    { id: 'older', units: 6, timestamp: NOW - 80 * MIN },
    { id: 'newer', units: 4, timestamp: NOW - 60 * MIN }
  ];
  const b = iobBreakdown(history, settings, NOW);
  assert.equal(b.doses.length, 2);
  assert.equal(b.doses[0].id, 'newer', 'newest first');
  assert.equal(b.doses[0].ageMs, 60 * MIN);
  assert.equal(b.doses[0].remainingMs, 3 * HOUR);
  assert.equal(b.doses[0].remainingUnits, 3);
  assert.equal(b.doses[1].ageMs, 80 * MIN);
  assert.equal(b.doses[1].remainingMs, 160 * MIN);
  assert.equal(b.doses[1].remainingUnits, 4);
  assert.equal(b.total, computeIOB(history, settings, NOW));
  assert.equal(b.total, 7);
});

test('total finish time is the latest-expiring dose', () => {
  const b = iobBreakdown(
    [
      { id: 'a', units: 6, timestamp: NOW - 80 * MIN },
      { id: 'b', units: 4, timestamp: NOW - 60 * MIN }
    ],
    settings,
    NOW
  );
  assert.equal(b.finishesAt, NOW + 3 * HOUR);
  assert.equal(b.remainingMs, 3 * HOUR);
  assert.equal(formatDurationMs(b.remainingMs), '3 h');
});

test('expired and exactly-expired doses are excluded; empty state is clean', () => {
  const b = iobBreakdown(
    [
      { id: 'expired', units: 6, timestamp: NOW - 5 * HOUR },
      { id: 'exact', units: 6, timestamp: NOW - 4 * HOUR }
    ],
    settings,
    NOW
  );
  assert.deepEqual(b.doses, []);
  assert.equal(b.total, 0);
  assert.equal(b.finishesAt, null);
  assert.equal(b.remainingMs, 0);
});

test('deleted, ketone and declined entries never appear as active doses', () => {
  const b = iobBreakdown(
    [
      { id: 'del', units: 8, timestamp: NOW - HOUR, deleted: true },
      { id: 'ket', type: 'ketone', ketones: 1.2, timestamp: NOW - HOUR },
      { id: 'dec', type: 'ketone-declined', timestamp: NOW - HOUR },
      { id: 'live', units: 4, timestamp: NOW - HOUR }
    ],
    settings,
    NOW
  );
  assert.deepEqual(b.doses.map((d) => d.id), ['live']);
  assert.equal(b.total, 3);
});

test('future-dated dose counts in full, age never negative', () => {
  const b = iobBreakdown(
    [{ id: 'future', units: 5, timestamp: NOW + 20 * MIN }],
    settings,
    NOW
  );
  assert.equal(b.doses.length, 1);
  assert.equal(b.doses[0].future, true);
  assert.equal(b.doses[0].ageMs, 0);
  assert.equal(b.doses[0].startsInMs, 20 * MIN);
  assert.equal(b.doses[0].remainingUnits, 5);
  assert.equal(b.doses[0].expiresAt, NOW + 20 * MIN + 4 * HOUR);
  assert.equal(b.total, computeIOB([{ units: 5, timestamp: NOW + 20 * MIN }], settings, NOW));
});

test('multiple overlapping doses sum to the same IOB as before', () => {
  const history = [0, 30, 90, 200].map((mins, i) => ({
    id: `d${i}`,
    units: 3,
    timestamp: NOW - mins * MIN
  }));
  const b = iobBreakdown(history, settings, NOW);
  assert.equal(b.doses.length, 4);
  assert.equal(b.total, computeIOB(history, settings, NOW));
  assert.equal(b.finishesAt, NOW - 0 + 4 * HOUR, 'newest dose expires last');
});

test('IOB card markup has summary timing and collapsible per-dose list', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /id="iobDetails"/);
  assert.match(html, /id="iobDoseList"/);
  assert.match(html, /id="iobTimingCell"/);
  assert.match(ui, /All finished in/);
  assert.match(ui, /active for/);
  assert.match(ui, /No insulin on board/);
});
