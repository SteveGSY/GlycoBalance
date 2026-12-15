import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { APP_VERSION } from '../src/version.js';

function runSmoke(scenario) {
  const run = spawnSync(process.execPath, ['test/helpers/dom-smoke-runner.mjs', scenario], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 30000
  });
  assert.equal(run.status, 0, `${scenario} init crashed:\n${run.stderr}\n${run.stdout}`);
  return JSON.parse(run.stdout.trim().split('\n').at(-1));
}

test('DOM smoke: fresh state init binds tabs and shows setup', () => {
  const result = runSmoke('fresh');
  assert.equal(result.homeVersion, `v${APP_VERSION}`);
  assert.equal(result.setupVisible, true);
  assert.equal(result.updatePill, `Up to date v${APP_VERSION}`);
  assert.ok(result.quickCarbs > 0);
  assert.deepEqual(result.tabs, { data: true, log: true, settings: true, calc: true });
  assert.deepEqual(result.clearInputs, { glucose: '', carbs: '', activeElementId: '' });
  assert.deepEqual(result.hypo, {
    initialHidden: true, at39Hidden: true, at38Hidden: false,
    inRangeHidden: true, timerVisibleAfterClear: true, countdownVisible: true
  });
});

test('DOM smoke: existing cloud/settings/log state survives init', () => {
  const result = runSmoke('existing');
  assert.equal(result.homeVersion, `v${APP_VERSION}`);
  assert.match(result.familyPill, /Family sync on · (checking sign-in|tap Sync now to sign in again)/);
  assert.equal(result.updatePill, `Up to date v${APP_VERSION}`);
  assert.equal(result.storedState.settings.flatIcr, 12);
  assert.equal(result.storedState.history.length, 1);
  assert.equal(result.storedCloud.enabled, true);
  assert.equal(result.storedCloud.mainFileId, 'smoke-main-file-id');
  assert.deepEqual(result.tabs, { data: true, log: true, settings: true, calc: true });
  assert.equal(result.dexcomFilled.glucose, '7.0');
  assert.equal(result.dexcomFilled.compareHidden, true);
  assert.match(result.dexcomFilled.status, /Dexcom 7\.0 mmol\/L/);
  assert.equal(result.dexcomManualEdit.glucose, '10');
  assert.equal(result.dexcomManualEdit.compareHidden, false);
  assert.equal(result.dexcomManualEdit.badge, 'Bigger than lag explains — check sensor');
  assert.match(result.dexcomManualEdit.main, /Finger-prick 10\.0 mmol\/L used for dose/);
  assert.match(result.dexcomManualEdit.main, /Dexcom 7\.0 mmol\/L/);
  assert.equal(result.dexcomManualEdit.warningHidden, false);
});
