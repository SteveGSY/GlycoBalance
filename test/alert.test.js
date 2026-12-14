import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBolus } from '../src/calc.js';
import { alertForResult } from '../src/alert.js';

const settings = {
  targetBg: 5.5,
  dia: 4,
  roundStep: 0.05,
  scheduleMode: '24h',
  flatIcr: 10,
  flatIsf: 2.5,
  slots: []
};

test('carbs entered before glucose renders a meal-only banner, not a crash', () => {
  const result = calculateBolus({ bg: null, carbs: 60 }, settings);
  const alert = alertForResult(result, null, settings.dia);
  assert.match(alert.title, /Meal bolus only/);
  assert.doesNotMatch(alert.title, /In target/);
  assert.equal(result.total, 6);
});

test('below target is labelled below target, never in target', () => {
  const result = calculateBolus({ bg: 4.0, carbs: 60 }, settings);
  const alert = alertForResult(result, 4.0, settings.dia);
  assert.equal(alert.cls, 'below-target');
  assert.match(alert.title, /^Below target — 4\.0 mmol\/L$/);
  assert.match(alert.sub, /Close to hypo range/);
  assert.match(alert.sub, /no negative correction/i);
});

test('at target still says in target', () => {
  const result = calculateBolus({ bg: 5.5, carbs: 60 }, settings);
  const alert = alertForResult(result, 5.5, settings.dia);
  assert.equal(alert.cls, 'in-range');
  assert.match(alert.title, /^In target — 5\.5 mmol\/L$/);
});
