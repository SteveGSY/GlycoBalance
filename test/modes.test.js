import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  activeModeTags, defaultModeProfiles, effectiveSettings, loadModeLog,
  loadModeProfiles, modeLogLabel, normalizeModeProfiles, recordModeLog,
  saveModeLog, saveModeProfiles
} from '../src/modes.js';
import { calculateBolus } from '../src/calc.js';
import { buildExport, defaultState } from '../src/state.js';
import { buildSyncShareMessage, sharedSettingsHash } from '../src/familyshare.js';
import { defaultSyncState } from '../src/state.js';

const settings = () => ({
  targetBg: 5.5, targetLow: 3.9, targetHigh: 10, dia: 4, roundStep: 0.5,
  roundingRule: 'nearest', scheduleMode: 'slots', flatIcr: 10, flatIsf: 2.5,
  slots: [{ id: 'a', name: 'Breakfast', icon: '☕', start: '05:00', end: '11:00', icr: 10, isf: 2.5 }]
});
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k), map };
};

test('modes are opt-in, off by default, and cannot be active without enabling', () => {
  assert.deepEqual(activeModeTags(defaultModeProfiles()), []);
  const clean = normalizeModeProfiles({ period: { active: true }, exercise: { active: true }, sick: { enabled: true, active: true } });
  assert.equal(clean.period.active, false);
  assert.equal(clean.exercise.active, false);
  assert.deepEqual(activeModeTags(clean), ['sick-day']);
});

test('blank profile values keep usual settings and dose exactly', () => {
  const profiles = { period: { enabled: true, active: true }, exercise: { enabled: true, active: true }, sick: { enabled: false, active: false } };
  const eff = effectiveSettings(settings(), profiles);
  assert.equal(eff.targetBg, 5.5);
  assert.equal(eff.slots[0].icr, 10);
  const input = { bg: 8, carbs: 50, slotId: 'a', history: [] };
  assert.equal(calculateBolus(input, eff, new Date('2026-12-16T08:00')).total,
    calculateBolus(input, settings(), new Date('2026-12-16T08:00')).total);
});

test('only user-entered clinician values override; exercise then sick win', () => {
  const profiles = {
    period: { enabled: true, active: true, targetBg: 6, icr: 8, isf: 2 },
    exercise: { enabled: true, active: true, targetBg: 6.5, icr: 12 },
    sick: { enabled: true, active: true, targetBg: 7, isf: 1.5 }
  };
  const eff = effectiveSettings(settings(), profiles);
  assert.equal(eff.targetBg, 7);
  assert.equal(eff.flatIcr, 12);
  assert.equal(eff.slots[0].icr, 12);
  assert.equal(eff.slots[0].isf, 1.5);
  assert.equal(settings().targetBg, 5.5, 'base settings not mutated');
});

test('profiles and log tags persist only under local mode keys', () => {
  const storage = memory();
  saveModeProfiles({ period: { enabled: true, active: true, planNote: 'agreed plan' }, exercise: { enabled: true, active: true, planNote: 'football plan' } }, storage);
  assert.equal(loadModeProfiles(storage).period.planNote, 'agreed plan');
  assert.equal(loadModeProfiles(storage).exercise.planNote, 'football plan');
  let log = recordModeLog({}, 'dose_1', loadModeProfiles(storage), 'football 60 min');
  saveModeLog(log, storage);
  assert.equal(modeLogLabel(loadModeLog(storage).dose_1), 'Period · Exercise · football 60 min');
  assert.deepEqual([...storage.map.keys()].sort(), ['glycobalance_mode_log_v1', 'glycobalance_modes_v1']);
});

test('mode data never enters backup export, family share or shared settings hash', () => {
  const state = defaultState();
  const exported = JSON.stringify(buildExport(state));
  assert.doesNotMatch(exported, /period|exercise|sick-day|modeProfiles/i);
  const before = sharedSettingsHash(state.settings, state.quickCarbs);
  const built = buildSyncShareMessage([], state.settings, defaultSyncState(), { quickCarbs: state.quickCarbs });
  assert.equal(sharedSettingsHash(state.settings, state.quickCarbs), before);
  assert.doesNotMatch(JSON.stringify(built), /period|exercise|sick-day/i);
});

test('UI offers guidance without automatic dose changes', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = fs.readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /Period, exercise &amp; sick days/);
  assert.match(html, /Exercise hypo checks/);
  assert.match(html, /Carry fast carbs and hypo treatment/);
  assert.match(html, /delayed hypos for hours afterwards/);
  assert.match(html, /id="modeEnabledExercise"/);
  assert.match(html, /id="modeTargetExercise"[^>]*placeholder="Usual"/);
  assert.match(html, /never switches a mode on or changes a dose by itself/);
  assert.match(html, /Do not stop insulin/);
  assert.match(html, /Check ketones when ill/);
  assert.match(html, /Sip fluids little and often/);
  assert.match(html, /ketones over 1\.5 mmol\/L/);
  assert.match(html, /Only enter alternative values agreed with your diabetes team/);
  assert.match(ui, /effectiveSettings\(state\.settings, modeProfiles\)/);
  assert.match(ui, /recordModeForEntry\(entry\)/);
});
