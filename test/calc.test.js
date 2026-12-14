import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITS,
  calculateBolus,
  computeIOB,
  findOverlappingSlots,
  isMinuteInSlot,
  normalizeSlots,
  resolveActiveSlot,
  roundToStep,
  summarize,
  timeToMinutes
} from '../src/calc.js';

const settings = (over = {}) => ({
  targetBg: 5.5,
  dia: 4,
  roundStep: 0.05,
  scheduleMode: '24h',
  flatIcr: 10,
  flatIsf: 2.5,
  slots: normalizeSlots(null),
  ...over
});

const HOUR = 3600 * 1000;
const NOW = new Date('2026-06-01T12:00:00Z');
const baseSettings = settings;

test('timeToMinutes parses and rejects junk', () => {
  assert.equal(timeToMinutes('08:30'), 510);
  assert.equal(timeToMinutes('00:00'), 0);
  assert.equal(timeToMinutes('23:59'), 1439);
  assert.equal(timeToMinutes('nope', 42), 42);
  assert.equal(timeToMinutes('25:00', 7), 7);
  assert.equal(timeToMinutes(undefined, 3), 3);
});

test('isMinuteInSlot handles windows crossing midnight', () => {
  assert.equal(isMinuteInSlot(600, 480, 720), true);
  assert.equal(isMinuteInSlot(720, 480, 720), false, 'end is exclusive');
  assert.equal(isMinuteInSlot(30, 1260, 300), true, '01:30 is inside 21:00-05:00');
  assert.equal(isMinuteInSlot(1200, 1260, 300), false);
});

test('roundToStep avoids floating point noise', () => {
  assert.equal(roundToStep(1.234, 0.05), 1.25);
  assert.equal(roundToStep(0.3, 0.1), 0.3);
  assert.equal(roundToStep(7.44, 0.5), 7.5);
  assert.equal(roundToStep(2.4, 0), 2.4, 'invalid step falls back to 0.05');
});

test('normalizeSlots repairs bad data and always returns one slot', () => {
  assert.equal(normalizeSlots([]).length, 4);
  assert.equal(normalizeSlots('junk').length, 4);
  const fixed = normalizeSlots([{ name: '', start: 'oops', icr: 'abc' }]);
  assert.equal(fixed[0].name, 'Slot 1');
  assert.equal(fixed[0].start, '08:00');
  assert.equal(fixed[0].icr, 10);
});

test('findOverlappingSlots flags the later slot only', () => {
  const slots = normalizeSlots([
    { id: 'a', start: '05:00', end: '12:00' },
    { id: 'b', start: '11:00', end: '16:00' },
    { id: 'c', start: '16:00', end: '21:00' }
  ]);
  assert.deepEqual(findOverlappingSlots(slots), [1]);
  assert.deepEqual(findOverlappingSlots(normalizeSlots(null)), []);
});

test('resolveActiveSlot picks by time and honours an explicit choice', () => {
  const s = settings({ scheduleMode: 'slots', slots: normalizeSlots([
    { id: 'am', name: 'AM', start: '06:00', end: '12:00', icr: 8 },
    { id: 'pm', name: 'PM', start: '12:00', end: '06:00', icr: 12 }
  ]) });
  assert.equal(resolveActiveSlot(s, new Date(2025, 0, 1, 9, 0)).id, 'am');
  assert.equal(resolveActiveSlot(s, new Date(2025, 0, 1, 23, 0)).id, 'pm');
  assert.equal(resolveActiveSlot(s, new Date(2025, 0, 1, 9, 0), 'pm').id, 'pm');
});

test('computeIOB decays linearly and ignores junk rows', () => {
  const now = Date.now();
  const history = [
    { units: 4, timestamp: now },                 // full
    { units: 4, timestamp: now - 2 * HOUR },      // half
    { units: 4, timestamp: now - 5 * HOUR },      // gone
    { units: 'x', timestamp: now },               // ignored
    { units: 3, timestamp: now + HOUR },          // future: counted in full
    null
  ];
  assert.equal(computeIOB(history, settings(), now), 9);
});

test('meal bolus uses the slot ratio', () => {
  const r = calculateBolus({ bg: null, carbs: 60 }, settings());
  assert.equal(r.status, 'meal-only', 'carbs without glucose is its own status, not in-range');
  assert.equal(r.mealUnits, 6);
  assert.equal(r.total, 6);
});

test('correction only applies above target', () => {
  const high = calculateBolus({ bg: 9, carbs: 0 }, settings());
  assert.equal(high.status, 'high');
  assert.equal(high.correctionUnits, 1.4);
  const low = calculateBolus({ bg: 5, carbs: 30 }, settings());
  assert.equal(low.status, 'below-target');
  assert.equal(low.correctionUnits, 0);
});

test('below target warns near hypo range without changing the dose', () => {
  // 4.0 mmol/L, target 5.5, 60 g at ICR 10: full 6 U meal bolus, no
  // negative correction — but it must be flagged, not called "in target".
  const r = calculateBolus({ bg: 4.0, carbs: 60 }, settings());
  assert.equal(r.status, 'below-target');
  assert.equal(r.total, 6);
  assert.ok(r.warnings.some((w) => /below your 5\.5/.test(w)), r.warnings.join(' '));
  const atTarget = calculateBolus({ bg: 5.5, carbs: 60 }, settings());
  assert.equal(atTarget.status, 'in-range');
  assert.equal(atTarget.total, 6);
});

test('insulin on board reduces the recommendation but never goes negative', () => {
  const now = new Date();
  const r = calculateBolus(
    { bg: 5.5, carbs: 60, history: [{ units: 10, timestamp: now.getTime() }] },
    settings(),
    now
  );
  assert.equal(r.iob, 10);
  assert.equal(r.total, 0);
  assert.equal(r.rawTotal, 0);
});

test('hypo blocks the calculation entirely', () => {
  const r = calculateBolus({ bg: 3.2, carbs: 60 }, settings());
  assert.equal(r.status, 'hypo');
  assert.equal(r.total, 0);
  assert.equal(r.mealUnits, 0);
});

test('out-of-range inputs are rejected rather than calculated', () => {
  const r = calculateBolus({ bg: 999, carbs: 10 }, settings());
  assert.equal(r.status, 'blocked');
  assert.match(r.errors.bg, /between/);
  const r2 = calculateBolus({ bg: 6, carbs: 5000 }, settings());
  assert.equal(r2.status, 'blocked');
});

test('an implausible bolus is capped and flagged', () => {
  const r = calculateBolus({ bg: 30, carbs: 400 }, settings({ flatIcr: 2, flatIsf: 0.5 }));
  assert.equal(r.capped, true);
  assert.equal(r.total, LIMITS.maxRecommendedBolus);
  assert.ok(r.warnings.length);
});

test('empty input produces no dose and no crash', () => {
  const r = calculateBolus({ bg: '', carbs: '' }, settings());
  assert.equal(r.status, 'empty');
  assert.equal(r.total, 0);
});

test('summarize splits today from the week and skips junk', () => {
  const now = new Date(2025, 5, 10, 12, 0, 0);
  const history = [
    { units: 2, timestamp: now.getTime() },
    { units: 3, timestamp: now.getTime() - 2 * 24 * HOUR },
    { units: 5, timestamp: now.getTime() - 30 * 24 * HOUR },
    { units: null, timestamp: now.getTime() }
  ];
  const s = summarize(history, now);
  assert.equal(s.today, 2);
  assert.equal(s.week, 5);
  assert.equal(s.total, 10);
  assert.equal(s.count, 3);
});

/* --------------------------------------------- targets & rounding (UI) */

test('the target glucose the calculator uses is the one in settings', () => {
  const settings = baseSettings({ targetBg: 6.0, roundStep: 0.1 });
  const result = calculateBolus({ bg: 10, carbs: 0 }, settings, NOW);
  // (10 - 6) / 2.5 = 1.6 U
  assert.equal(result.correctionUnits, 1.6);
  assert.equal(result.total, 1.6);
});

test('a target above the reading gives no correction at all', () => {
  const result = calculateBolus({ bg: 5, carbs: 0 }, baseSettings({ targetBg: 6 }), NOW);
  assert.equal(result.correctionUnits, 0);
  assert.equal(result.total, 0);
});

test('the dose step rounds to the nearest step, not always down', () => {
  // (12 - 5.5) / 2.5 = 2.6 U
  const base = baseSettings({ roundStep: 0.5 });
  const r = calculateBolus({ bg: 12, carbs: 0 }, base, NOW);
  assert.equal(r.rawTotal, 2.6);
  assert.equal(r.total, 2.5, '2.6 U at a 0.5 U step rounds to 2.5 U');
  const r2 = calculateBolus({ bg: 12.6, carbs: 0 }, base, NOW);
  // (12.6 - 5.5) / 2.5 = 2.84 → 3.0
  assert.equal(r2.total, 3);
});

test('rounding never produces a floating point artefact', () => {
  for (const step of [0.05, 0.1, 0.5, 1]) {
    for (let bg = 4; bg <= 20; bg += 0.3) {
      const r = calculateBolus({ bg: Number(bg.toFixed(1)), carbs: 0 }, baseSettings({ roundStep: step }), NOW);
      assert.equal(r.total, Number(r.total.toFixed(2)), `step ${step} bg ${bg} → ${r.total}`);
      assert.equal(Number.isInteger(r.total / step * 100) || Math.abs(r.total / step - Math.round(r.total / step)) < 1e-9, true, `step ${step} gives ${r.total}`);
    }
  }
});

test('insulin action (dia) changes the insulin on board, and so the dose', () => {
  const history = [{ id: 'h', timestamp: NOW.getTime() - 2 * 3600 * 1000, units: 4, bg: 8, carbs: 40 }];
  const short = calculateBolus({ bg: 10, carbs: 0, history }, baseSettings({ dia: 3 }), NOW);
  const long = calculateBolus({ bg: 10, carbs: 0, history }, baseSettings({ dia: 6 }), NOW);
  // 2 h into a 3 h action: 1/3 left; into a 6 h action: 2/3 left.
  assert.ok(short.iob < long.iob, `3 h IOB ${short.iob} should be less than 6 h IOB ${long.iob}`);
  assert.equal(short.total > long.total, true, 'a shorter action means less IOB and a bigger dose');
});

test('out-of-range settings are clamped rather than trusted', () => {
  const wild = calculateBolus({ bg: 10, carbs: 0 }, baseSettings({ targetBg: 99, dia: 99 }), NOW);
  assert.equal(wild.targetBg, LIMITS.targetBg.max);
  // A 99 mmol/L target means no correction.
  assert.equal(wild.total, 0);
});
