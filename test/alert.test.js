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
  assert.equal(alert.cls, 'in-range'); // 4.0 in range: calm mint
  assert.match(alert.title, /^Below target: 4\.0 mmol\/L$/);
  assert.match(alert.sub, /Close to hypo range/);
  assert.match(alert.sub, /No insulin has been taken off/i);
});

test('at target still says in target', () => {
  const result = calculateBolus({ bg: 5.5, carbs: 60 }, settings);
  const alert = alertForResult(result, 5.5, settings.dia);
  assert.equal(alert.cls, 'in-range');
  assert.match(alert.title, /^Steady, in target: 5\.5 mmol\/L$/);
});

test('over target says over target and how far over', () => {
  const result = calculateBolus({ bg: 9.0, carbs: 60 }, settings);
  const alert = alertForResult(result, 9.0, settings.dia);
  assert.equal(alert.cls, 'in-range'); // 9.0 in range: calm, gentle note
  assert.match(alert.title, /^Steady, in range: 9\.0 mmol\/L$/);
  assert.match(alert.sub, /A bit over your 5\.5 target/);
  assert.match(alert.sub, /\+3\.5 mmol\/L/);
  assert.match(alert.sub, /Correction included, minus insulin on board/);
  assert.doesNotMatch(alert.title + alert.sub, /ketone/i);
});

test('14.0 exactly does not prompt a ketone check', () => {
  for (const carbs of [0, 60]) {
    const result = calculateBolus({ bg: 14.0, carbs }, settings);
    const alert = alertForResult(result, 14.0, settings.dia);
    assert.equal(alert.cls, 'high');
    assert.doesNotMatch(alert.title + alert.sub, /ketone/i);
  }
});

test('over 14 prompts a ketone check, with and without carbs, dose unchanged', () => {
  for (const carbs of [0, 60]) {
    const result = calculateBolus({ bg: 14.1, carbs }, settings);
    const alert = alertForResult(result, 14.1, settings.dia);
    assert.equal(result.status, 'high');
    assert.equal(alert.cls, 'ketone');
    assert.match(alert.title, /^Over target: 14\.1 mmol\/L\. Check ketones$/);
    assert.match(alert.sub, /Check ketones now/);
    assert.match(alert.sub, /sick-day plan/);
    assert.match(alert.sub, /medical advice promptly/);
    // Correction maths untouched: (14.1 - 5.5) / 2.5 = 3.44, meal 60/10 = 6.
    assert.equal(result.correctionUnits, 3.44);
    assert.equal(result.total, carbs ? 9.45 : 3.45);
  }
});

test('ketone prompt does not affect hypo, below, in-range, meal-only or blocked', () => {
  const cases = [
    [{ bg: 3.5, carbs: 60 }, 3.5, 'hypo'],
    [{ bg: 4.5, carbs: 60 }, 4.5, 'below-target'],
    [{ bg: 5.5, carbs: 60 }, 5.5, 'in-range'],
    [{ bg: null, carbs: 60 }, null, 'meal-only'],
    [{ bg: 99, carbs: 60 }, 99, 'blocked']
  ];
  for (const [input, bg, status] of cases) {
    const result = calculateBolus(input, settings);
    const alert = alertForResult(result, bg, settings.dia);
    assert.equal(result.status, status);
    assert.notEqual(alert.cls, 'ketone');
    assert.doesNotMatch(alert.title, /Check ketones/);
  }
});

test('severity: >10 amber high, >14 ketone, hypo red (v4.61.0)', () => {
  for (const [bg, cls] of [[10.0,'in-range'],[10.1,'high'],[14.0,'high'],[14.1,'ketone'],[3.8,'hypo'],[3.9,'in-range']]) {
    const r = calculateBolus({ bg, carbs: 0 }, settings);
    assert.equal(alertForResult(r, bg, settings.dia).cls, cls, String(bg));
  }
});
