import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateBolus, normalizeTargetRange, validateClinicalSettings } from '../src/calc.js';
import { alertForResult } from '../src/alert.js';
import { defaultState, migrate } from '../src/state.js';
import {
  applySharedSettings,
  buildSyncShareMessage,
  diffSharedSettings,
  parseSyncShareMessage
} from '../src/familyshare.js';
import { defaultSyncState } from '../src/state.js';

const base = {
  targetBg: 5.5, dia: 4, roundStep: 0.05, scheduleMode: '24h',
  flatIcr: 10, flatIsf: 2.5, slots: []
};
const narrow = { ...base, targetLow: 4.5, targetHigh: 7.5 };

test('personal target range defaults to the old broad range', () => {
  assert.deepEqual(normalizeTargetRange({}), { targetLow: 3.9, targetHigh: 10 });
  assert.equal(defaultState().settings.targetLow, 3.9);
  assert.equal(defaultState().settings.targetHigh, 10);
  const migrated = migrate({ settings: { targetBg: 6 }, history: [] });
  assert.equal(migrated.settings.targetLow, 3.9);
  assert.equal(migrated.settings.targetHigh, 10);
});

test('narrow range colours wording only, dose maths unchanged', () => {
  for (const bg of [4.2, 6, 8.5, 9.4, 12]) {
    const a = calculateBolus({ bg, carbs: 60 }, base);
    const b = calculateBolus({ bg, carbs: 60 }, narrow);
    assert.equal(b.total, a.total, String(bg));
    assert.equal(b.correctionUnits, a.correctionUnits, String(bg));
    assert.equal(b.targetLow, 4.5);
    assert.equal(b.targetHigh, 7.5);
  }
  const above = calculateBolus({ bg: 8.5, carbs: 0 }, narrow);
  const alert = alertForResult(above, 8.5, 4);
  assert.equal(alert.cls, 'above-range');
  assert.match(alert.title, /Above your range/);
  assert.match(alert.sub, /4\.5–7\.5/);

  const below = calculateBolus({ bg: 4.2, carbs: 0 }, narrow);
  const belowAlert = alertForResult(below, 4.2, 4);
  assert.equal(belowAlert.cls, 'below-target');
  assert.match(belowAlert.title, /Below your range/);

  const inside = calculateBolus({ bg: 7, carbs: 0 }, narrow);
  assert.equal(alertForResult(inside, 7, 4).cls, 'in-range');

  // Safety states unchanged by a narrow range.
  assert.equal(alertForResult(calculateBolus({ bg: 3.8, carbs: 0 }, narrow), 3.8, 4).cls, 'hypo');
  assert.equal(alertForResult(calculateBolus({ bg: 10.1, carbs: 0 }, narrow), 10.1, 4).cls, 'high');
  assert.equal(alertForResult(calculateBolus({ bg: 14.1, carbs: 0 }, narrow), 14.1, 4).cls, 'ketone');
});

test('range validation rejects crossed numbers and target outside range', () => {
  const ok = validateClinicalSettings({ ...narrow, scheduleMode: '24h' });
  assert.deepEqual(ok, []);
  const crossed = validateClinicalSettings({
    ...base, targetLow: 7, targetHigh: 6, scheduleMode: '24h'
  });
  assert.ok(crossed.some((e) => e.field === 'targetHigh'));
  const outside = validateClinicalSettings({
    ...base, targetBg: 8, targetLow: 4.5, targetHigh: 7.5, scheduleMode: '24h'
  });
  assert.ok(outside.some((e) => e.field === 'targetBg'));
});

test('target range travels in family sync with tick-box diff', () => {
  const senderSettings = {
    ...narrow, scheduleMode: 'slots', slots: defaultState().settings.slots
  };
  const built = buildSyncShareMessage([], senderSettings, {
    ...defaultSyncState(), deviceId: 'dev-a'
  }, { quickCarbs: defaultState().quickCarbs });
  assert.ok(built.text);
  const parsed = parseSyncShareMessage(built.text);
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.settings.targetLow, 4.5);
  assert.equal(parsed.share.settings.targetHigh, 7.5);
  const diff = diffSharedSettings(base, defaultState().quickCarbs, parsed.share.settings);
  assert.ok(diff.changes.some((c) => c.id === 'targetLow'));
  assert.ok(diff.changes.some((c) => c.id === 'targetHigh'));
  const applied = applySharedSettings(
    base, defaultState().quickCarbs, parsed.share.settings, ['targetLow', 'targetHigh']
  );
  assert.equal(applied.settings.targetLow, 4.5);
  assert.equal(applied.settings.targetHigh, 7.5);
});

test('PIN unlock asks once, setting asks twice, hidden means hidden', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(css, /\[hidden\] \{ display: none !important; \}/);
  assert.match(html, /id="pinKeypad"/);
  assert.doesNotMatch(html, /id="pinInput"|id="parentPinInput"|id="setupPin"/);
  assert.match(ui, /Enter the same PIN again/);
  assert.match(html, /id="adultPinOptInToggle"/);
  assert.match(html, /id="setTargetLow"/);
  assert.match(html, /id="setTargetHigh"/);
});

test('light theme is toned down from near-white', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(css, /Light theme toned down/);
  assert.match(css, /--bg: #efe5d2/);
  assert.match(css, /--surface-2: #f6eedd/);
});
