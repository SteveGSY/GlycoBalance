import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateBolus, roundDose } from '../src/calc.js';
import { agePrompt, ageYears } from '../src/wording.js';
import { validPin } from '../src/parentlock.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('device rounding: worked out 4.67, 0.5 pen', () => {
  assert.equal(roundDose(4.67, 0.5, 'down'), 4.5);
  assert.equal(roundDose(4.67, 0.5, 'nearest'), 4.5);
  assert.equal(roundDose(4.76, 0.5, 'nearest'), 5);
  assert.equal(roundDose(4.76, 0.5, 'down'), 4.5);
  assert.equal(roundDose(4.67, 1, 'down'), 4);
  assert.equal(roundDose(4.67, 0.05, 'down'), 4.65);
  assert.equal(roundDose(4.5, 0.5, 'down'), 4.5);
  assert.equal(roundDose(0.4, 0.5, 'down'), 0);
});

test('calculateBolus Give vs worked out', () => {
  const settings = { targetBg: 5.5, dia: 4, roundStep: 0.5, roundingRule: 'down',
    scheduleMode: '24h', flatIcr: 10, flatIsf: 2.5, slots: [] };
  const r = calculateBolus({ bg: 5.5, carbs: 46.7, history: [] }, settings, new Date());
  assert.ok(Math.abs(r.workedOut - 4.67) < 0.001);
  assert.equal(r.total, 4.5);
});

test('DOB age boundaries 13/18 and keep-simple override', () => {
  const now = new Date('2026-12-15T12:00:00');
  assert.equal(ageYears('2013-12-15', now), 13);
  assert.equal(ageYears('2013-12-16', now), 12);
  assert.equal(ageYears('2008-12-15', now), 18);
  const base = { mode: 'child', dob: '2013-12-15', keepSimple: false, prompted13: false, prompted18: false };
  assert.equal(agePrompt(base, now), 'adult-13');
  assert.equal(agePrompt({ ...base, dob: '2008-12-15' }, now), 'adult-18');
  assert.equal(agePrompt({ ...base, keepSimple: true }, now), null);
  assert.equal(agePrompt({ ...base, prompted13: true }, now), null);
  assert.equal(agePrompt({ ...base, mode: 'adult' }, now), null);
});

test('parent PIN format and gate wiring', () => {
  assert.ok(validPin('1234') && validPin('12345678'));
  assert.ok(!validPin('123') && !validPin('abcd') && !validPin('123456789'));
  const ui = read('src/ui.js');
  assert.match(ui, /parentGateNeeded/);
  assert.match(ui, /askParentPin/);
  assert.match(read('index.html'), /Parent PIN/);
  assert.match(read('src/parentlock.js'), /no back door/);
});

test('hypo treatment separate, log confirm, setup grown-up', () => {
  const html = read('index.html'); const ui = read('src/ui.js');
  assert.match(html, /I treated a hypo — do NOT dose for this/);
  assert.match(ui, /logHypoTreatment/);
  assert.match(ui, /Have you given/);
  assert.match(html, /A grown-up must do this setup/);
  assert.match(html, /setupDevice/);
  assert.match(html, /setupDob/);
  assert.ok(!read('src/state.js').includes("label: 'Hypo fix'"));
});
