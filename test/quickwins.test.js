import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  LIMITS,
  findSlotGaps,
  isRecentDuplicateDose,
  minutesToTime,
  newSlotWindow,
  stepInputValue,
  validateClinicalSettings
} from '../src/calc.js';
import { removeHistoryEntry } from '../src/state.js';

const bgStep = { step: 0.1, min: LIMITS.bg.min, max: LIMITS.bg.max, blankStart: 5.5, decimals: 1 };
const carbsStep = { step: 5, min: LIMITS.carbs.min, max: LIMITS.carbs.max, blankStart: 0, decimals: 0 };

test('stepper: blank glucose steps from target, blank carbs from 0', () => {
  assert.equal(stepInputValue('', 1, bgStep), 5.6);
  assert.equal(stepInputValue('', -1, bgStep), 5.4);
  assert.equal(stepInputValue('', 1, carbsStep), 5);
  assert.equal(stepInputValue('', -1, carbsStep), 0);
});

test('stepper: steps existing values and clamps to input limits', () => {
  assert.equal(stepInputValue('6.4', 1, bgStep), 6.5);
  assert.equal(stepInputValue('6.4', -1, bgStep), 6.3);
  assert.equal(stepInputValue('40', 1, bgStep), 40);
  assert.equal(stepInputValue('1', -1, bgStep), 1);
  assert.equal(stepInputValue('60', 1, carbsStep), 65);
  assert.equal(stepInputValue('3', -1, carbsStep), 0);
  assert.equal(stepInputValue('500', 1, carbsStep), 500);
  assert.equal(stepInputValue('not-a-number', 1, carbsStep), 5);
});

test('new slot defaults to a one-hour window after the previous slot', () => {
  assert.deepEqual(newSlotWindow('21:00'), { start: '21:00', end: '22:00' });
  assert.deepEqual(newSlotWindow('23:30'), { start: '23:30', end: '00:30' });
  assert.deepEqual(newSlotWindow(''), { start: '08:00', end: '09:00' });
  const w = newSlotWindow('05:00');
  assert.notEqual(w.start, w.end);
});

test('slot gaps: full coverage has none, gaps are reported in minutes', () => {
  const full = [
    { start: '05:00', end: '11:00' },
    { start: '11:00', end: '21:00' },
    { start: '21:00', end: '05:00' }
  ];
  assert.deepEqual(findSlotGaps(full), []);
  assert.deepEqual(findSlotGaps([{ start: '08:00', end: '08:00' }]), []); // all day

  const gappy = [
    { start: '05:00', end: '11:00' },
    { start: '16:00', end: '21:00' }
  ];
  assert.deepEqual(findSlotGaps(gappy), [
    { start: 0, end: 300 },
    { start: 660, end: 960 },
    { start: 1260, end: 1440 }
  ]);
  assert.equal(minutesToTime(660), '11:00');
  assert.equal(minutesToTime(1440), '00:00');
});

test('settings validation rejects out-of-range clinical values with ranges', () => {
  const valid = {
    targetBg: 5.5,
    dia: 4,
    scheduleMode: 'slots',
    slots: [{ name: 'Breakfast', icr: 10, isf: 2.5 }]
  };
  assert.deepEqual(validateClinicalSettings(valid), []);

  const bad = validateClinicalSettings({
    ...valid,
    targetBg: 12,
    dia: 1,
    slots: [{ name: 'Breakfast', icr: 0.5, isf: 99 }]
  });
  assert.equal(bad.length, 4);
  assert.match(bad[0].message, /Target glucose must be between 4 and 10 mmol\/L/);
  assert.match(bad[1].message, /Insulin action must be between 2 and 8 hours/);
  assert.match(bad[2].message, /Breakfast carb ratio \(ICR\) must be between 1 and 50/);
  assert.match(bad[3].message, /Breakfast correction factor \(ISF\) must be between 0\.2 and 15/);
});

test('settings validation checks flat ratios only in 24-hour mode', () => {
  const flatBad = validateClinicalSettings({
    targetBg: 5.5,
    dia: 4,
    scheduleMode: '24h',
    flatIcr: 0,
    flatIsf: null,
    slots: [{ name: 'Unused', icr: 0, isf: 0 }]
  });
  assert.deepEqual(flatBad.map((e) => e.field), ['flatIcr', 'flatIsf']);

  const slotsModeIgnoresFlat = validateClinicalSettings({
    targetBg: 5.5,
    dia: 4,
    scheduleMode: 'slots',
    flatIcr: 0,
    flatIsf: 0,
    slots: [{ name: 'Day', icr: 10, isf: 2.5 }]
  });
  assert.deepEqual(slotsModeIgnoresFlat, []);
});

test('duplicate guard: identical dose moments ago is a double-tap', () => {
  const history = [{ id: 'a', timestamp: 100000, units: 6, bg: 6.4, carbs: 60 }];
  assert.equal(
    isRecentDuplicateDose(history, { timestamp: 101000, units: 6, bg: 6.4, carbs: 60 }),
    true
  );
  // Later, different, or different meal: a real second dose.
  assert.equal(
    isRecentDuplicateDose(history, { timestamp: 200000, units: 6, bg: 6.4, carbs: 60 }),
    false
  );
  assert.equal(
    isRecentDuplicateDose(history, { timestamp: 101000, units: 3, bg: 6.4, carbs: 60 }),
    false
  );
  assert.equal(
    isRecentDuplicateDose(history, { timestamp: 101000, units: 6, bg: null, carbs: 0 }),
    false
  );
  assert.equal(isRecentDuplicateDose([], { timestamp: 1, units: 6, bg: null, carbs: 0 }), false);
});

test('undo removes exactly the logged entry', () => {
  const history = [
    { id: 'new', units: 6, timestamp: 2 },
    { id: 'old', units: 4, timestamp: 1 }
  ];
  assert.deepEqual(removeHistoryEntry(history, 'new'), [{ id: 'old', units: 4, timestamp: 1 }]);
  assert.deepEqual(removeHistoryEntry(history, 'missing'), history);
  assert.deepEqual(removeHistoryEntry(null, 'new'), []);
});
