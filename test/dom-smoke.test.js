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
  assert.match(result.context.setupTitle, /web browser/);
  assert.match(result.context.setupText, /separate settings, log and sign-ins/);
  assert.match(result.context.setupText, /You can set up and sync here in the browser/);
  assert.match(result.context.syncText, /Syncing works here/);
  assert.equal(result.context.syncNoticeHiddenBefore, false);
  assert.match(result.context.syncNoticeText, /shown once in this browser copy/);
  assert.match(result.context.syncNoticeText, /install Pipsteady .* to stop seeing it/);
  assert.equal(result.context.cloudSetupDisabled, false);
  assert.equal(result.context.syncNoticeHiddenAfterDismiss, true);
  assert.equal(result.context.syncNoticeSeenStored, true);
  assert.equal(result.dexcomPanel.connectedHidden, true);
  assert.equal(result.dexcomPanel.loginFormHidden, false);
  assert.equal(result.dexcomPanel.loginPersistentChecked, true);
  assert.equal(result.dexcomPanel.loginPersistentDisabled, true);
  assert.equal(result.passphraseField.name, '');
  assert.equal(result.passphraseField.autocomplete, 'off');
  assert.equal(result.passphraseField.autocapitalize, 'none');
  assert.equal(result.passphraseField.autocorrect, 'off');
  assert.equal(result.passphraseField.spellcheck, 'false');
  assert.equal(result.passphraseField.lpignore, 'true');
  assert.equal(result.passphraseField.pressedBefore, 'false');
  assert.equal(result.passphraseField.pressedAfterShow, 'true');
  assert.equal(result.passphraseField.visibleClass, true);
  assert.equal(result.passphraseField.typeAfterShow, 'text');
  assert.equal(result.passphraseField.pressedAfterHide, 'false');
  assert.equal(result.passphraseField.visibleClassAfterHide, false);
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
  assert.equal(result.setupVisible, false);
  assert.equal(result.dexcomPanel.connectedHidden, false);
  assert.equal(result.dexcomPanel.loginFormHidden, true);
  assert.equal(result.dexcomPanel.persistentChecked, true);
  assert.equal(result.dexcomPanel.persistentDisabled, true);
  assert.equal(result.dexcomPanel.accountValue, '');
  assert.equal(result.dexcomPanel.passwordValue, '');
  assert.match(result.dexcomPanel.status, /Logged in and syncing as smoke@example\.com/);
  assert.match(result.dexcomPanel.connectedStatus, /Connected as smoke@example\.com/);
  assert.equal(result.dexcomPinGate.open, false); // adult phone: no PIN unless opted in
  assert.equal(result.dexcomChange.connectedHidden, true);
  assert.equal(result.dexcomChange.loginFormHidden, false);
  assert.equal(result.dexcomChange.accountValue, 'smoke@example.com');
  assert.equal(result.dexcomChange.passwordValue, '');
  assert.equal(result.dexcomChange.cancelHidden, false);
  assert.equal(result.dexcomChange.cancelledConnectedHidden, false);
  assert.equal(result.dexcomChange.cancelledLoginFormHidden, true);
  assert.equal(result.dexcomChange.cancelledAccountValue, '');
  assert.deepEqual(result.tabs, { data: true, log: true, settings: true, calc: true });
  assert.equal(result.dexcomFilled.glucose, '7.0');
  assert.equal(result.dexcomFilled.compareHidden, true);
  assert.match(result.dexcomFilled.status, /Dexcom 7\.0 mmol\/L/);
  assert.equal(result.dexcomManualEdit.glucose, '10');
  assert.equal(result.dexcomManualEdit.compareHidden, false);
  assert.equal(result.dexcomManualEdit.badge, 'Outside 20/20 range — check sensor');
  assert.match(result.dexcomManualEdit.main, /Finger-prick 10\.0 · Dexcom 7\.0 mmol\/L/);
  assert.match(result.dexcomManualEdit.main, /Dexcom 7\.0 mmol\/L/);
  assert.equal(result.dexcomManualEdit.warningHidden, false);
});

test('DOM smoke: child Pip, meal icons, serious contact and hypo drink button', () => {
  const result = runSmoke('child');
  assert.equal(result.child.ageMode, 'child');
  assert.equal(result.child.mealTileIcons.length, 0); assert.match(result.child.autoMealLine, /(Auto —|Meal time: All day)/); assert.match(result.child.autoMealLine, /1 U per/);
  assert.equal(result.child.pickerCount, 72); // 4 meals x 18 icons, Settings only
  assert.deepEqual(result.child.pickerSelected, ['🍳', '🍕', '🍝', '🥣']);
  assert.match(result.child.logText, /🍕 4\.50 U \(Lunch\)/);
  assert.match(result.child.dotLabel, /Pip — tap for a wiggle/);
  assert.equal(result.child.contactLabel, 'Mum');
  assert.equal(result.child.seriousHidden, false);
  assert.match(result.child.seriousText, /Hey — you need to tell a grown-up/);
  assert.equal(result.child.callHref, 'tel:+447123456789');
  assert.equal(result.child.hypoButton, 'I took my 15g fast carbs');
  assert.equal(result.child.hypoCallHref, 'tel:+447123456789');
  assert.match(result.child.bandClass, /hypo/);
  assert.equal(result.child.hypoCallVisibleAfterTreat, true);
  assert.match(result.child.countdownText, /^15:00|14:5\d$/);
  assert.equal(result.child.highRoutineHidden, false);
  assert.equal(result.child.highKetoneRowHidden, true);
  assert.match(result.child.highRoutineText, /Pip is up high/);
  assert.match(result.child.highRoutineText, /No extra insulin/);
  assert.match(result.child.highRoutineText, /Drink water/);
  assert.equal(result.child.highDotLeft, '80%');
  assert.equal(result.child.highDoneHidden, false);
  assert.equal(result.child.ketoneRowHidden, false);
  assert.match(result.child.ketoneBandClass, /ketone/);
  assert.equal(result.child.reminderHidden, false);
  assert.match(result.child.reminderText, /Check glucose again at/);
  assert.equal(result.child.voiceHidden, false);
  assert.match(result.child.calendarText, /Add 15-minute reminder/); assert.equal(result.child.panelCalendarPresent, false);
  assert.equal(result.child.storedReminder.dueAt - result.child.storedReminder.startedAt, 15 * 60 * 1000);
});

test('DOM smoke: Android Chrome child mode, install, icons, tel, voice, reminder', () => {
  const result = runSmoke('android');
  assert.match(result.child.userAgent, /Android/);
  assert.equal(result.child.innerWidth, 360);
  assert.equal(result.child.ageMode, 'child');
  assert.equal(result.child.mealTileIcons.length, 0); assert.match(result.child.autoMealLine, /(Auto —|Meal time: All day)/); assert.match(result.child.autoMealLine, /1 U per/);
  assert.equal(result.child.pickerCount, 72);
  assert.equal(result.child.callHref, 'tel:+447123456789');
  assert.equal(result.child.hypoButton, 'I took my 15g fast carbs');
  assert.equal(result.child.reminderHidden, false);
  assert.equal(result.child.voiceHidden, false);
  assert.equal(result.child.shortcutPresent, false);
});

test('DOM smoke: Settings home menu, search, section back, adult Pip, PIN before delete', () => {
  const adult = runSmoke('existing');
  assert.equal(adult.settingsMenu.menuHidden, false);
  assert.equal(adult.settingsMenu.clinicalHidden, true);
  assert.equal(adult.settingsMenu.firstRow, 'settings-ratios');
  assert.equal(adult.settingsMenu.lastRow, 'settings-danger');
  assert.ok(adult.settingsMenu.searchVisibleRows.every((id) => id === 'settings-dexcom'));
  assert.equal(adult.settingsMenu.appearanceHidden, false);
  assert.equal(adult.settingsMenu.menuHiddenInSection, true);
  assert.equal(adult.settingsMenu.backHidden, false);
  assert.equal(adult.settingsMenu.dotDataset, 'off'); // adult default off
  assert.equal(adult.settingsMenu.adultDotCheckedBefore, false);
  assert.equal(adult.settingsMenu.dotDatasetAfterToggle, 'on');
  assert.equal(adult.settingsMenu.adultDotStored, 'on');
  assert.equal(adult.settingsMenu.menuHiddenAfterBack, false);

  const child = runSmoke('child');
  assert.equal(child.settingsMenu.dotDataset, 'on'); // child always on
  assert.match(child.settingsMenu.ratiosSummary, /🍕 Lunch/);
  assert.equal(child.settingsMenu.pinDialogOpen, true);
  assert.match(child.settingsMenu.pinTitle, /Set a PIN first/);
  assert.match(child.settingsMenu.pinBody, /Clearing all Pipsteady data/);
});

test('DOM smoke: delete works adult no PIN, child with keypad PIN', () => {
  for (const scenario of ['logdelete', 'logdelete-child']) {
    const r = runSmoke(scenario).logDelete;
    assert.equal(r.ageMode, scenario.endsWith('child') ? 'child' : 'adult');
    if (scenario.endsWith('child')) {
      assert.equal(r.setPinTitle, 'Set a PIN first');
      assert.equal(r.biometricHiddenWhileSetting, true);
      assert.equal(r.confirmPinTitle, 'Confirm with PIN');
      assert.equal(r.biometricHiddenWithoutEnrolment, true);
    }
    assert.equal(r.hypoConfirmTitle, 'Delete this hypo treatment?');
    assert.match(r.hypoConfirmBody, /15g fast carbs/);
    assert.equal(r.hypoDeleted, true);
    assert.match(r.hypoToast, /Hypo treatment deleted/);
    assert.equal(r.permanentConfirmTitle, 'Delete this entry permanently?');
    assert.match(r.permanentConfirmBody, /Hypo treatment 15g fast carbs/);
    assert.equal(r.hypoGone, true);
    if (scenario.endsWith('child')) {
      assert.match(r.wrongPinError, /Wrong PIN/);
      assert.equal(r.wrongPinStillOpen, true);
    }
    assert.equal(r.doseConfirmTitle, 'Delete this dose?');
    assert.equal(r.doseKeptAfterCancel, true);
    assert.equal(r.doseDeleted, true);
    assert.equal(r.ketoneDeleted, true);
    assert.equal(r.declinedDeleted, true);
  }
});
