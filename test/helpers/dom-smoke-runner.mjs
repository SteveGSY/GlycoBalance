import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const scenario = process.argv[2] || 'fresh';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, {
  url: 'https://stevegsy.github.io/Pipsteady/',
  pretendToBeVisual: true,
  userAgent: scenario === 'android'
    ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
    : undefined
});
const { window } = dom;
if (scenario === 'android') {
  Object.defineProperty(window, 'innerWidth', { value: 360, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 740, configurable: true });
  Object.defineProperty(window.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    configurable: true
  });
}
window.__scrollCalls=[]; window.scrollTo = (...a) => { window.__scrollCalls.push(a); };
// jsdom has no <dialog> modal implementation; polyfill open/close so
// PIN/confirm dialogs can be exercised. The app itself fails closed
// when showModal is unavailable.
if (window.HTMLDialogElement && typeof window.HTMLDialogElement.prototype.showModal !== 'function') {
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
}
window.matchMedia = (query) => ({
  matches: false, media: query,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
});
window.fetch = async (url) => {
  const text = String(url);
  if (text.includes('dexcom.com')) {
    if (text.includes('AuthenticatePublisherAccount')) {
      return { ok: true, status: 200, text: async () => '"account-1"' };
    }
    if (text.includes('LoginPublisherAccountById')) {
      return { ok: true, status: 200, text: async () => '"session-1"' };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify([{
        WT: `Date(${Date.now() - 3 * 60000})`, Value: 126, Trend: 'Flat'
      }])
    };
  }
  return { ok: true, json: async () => ({ version: '0.0.0' }) };
};

if (scenario === 'existing') {
  const now = Date.now();
  window.localStorage.setItem('glycobalance_state_v4', JSON.stringify({
    version: 4,
    settings: { targetBg: 6, dia: 3.5, roundStep: 0.5, roundingRule: 'down', scheduleMode: 'flat', flatIcr: 12, flatIsf: 3, slots: [] },
    quickCarbs: [{ label: 'Snack', carbs: 15 }],
    history: [{ id: 'smoke1', type: 'dose', timestamp: now - 3600000, bg: 7, carbs: 45, units: 4.5, updatedAt: now - 3600000 }]
  }));
  window.localStorage.setItem('glycobalance_install_v1', JSON.stringify({
    firstRunSeenAt: now, setupCompletedAt: now, disclaimerAcknowledgedAt: now,
    lastRemindedAt: now, updateSnoozedUntil: null, lastUpdateCheckedAt: now
  }));
  const b64 = (n) => Buffer.alloc(n, 7).toString('base64url');
  window.localStorage.setItem('glycobalance_cloudsync_v1', JSON.stringify({
    v: 1, enabled: true, role: 'owner', mainFileId: 'smoke-main-file-id',
    glucoseFileId: 'smoke-glucose-file-id', familySalt: b64(16), masterKey: b64(32),
    includeDexcom: true, canEdit: true, pending: false, lastSyncedAt: now - 60000, lastRevision: 1
  }));
  window.localStorage.setItem('glycobalance_age_mode', 'adult');
  window.localStorage.setItem('glycobalance_dexcom_v1', JSON.stringify({
    account: 'smoke@example.com', password: 'smoke-password', region: 'ous', shareLogin: false
  }));
}

if (scenario === 'child' || scenario === 'android') {
  const now = Date.now();
  window.localStorage.setItem('glycobalance_state_v4', JSON.stringify({
    version: 4,
    settings: {
      targetBg: 5.5, dia: 4, roundStep: 0.5, roundingRule: 'down', scheduleMode: 'slots',
      flatIcr: 10, flatIsf: 2.5,
      slots: [
        { id: 'slot_breakfast', name: 'Breakfast', icon: '🍳', start: '05:00', end: '11:00', icr: 10, isf: 2.5 },
        { id: 'slot_lunch', name: 'Lunch', icon: '🍕', start: '11:00', end: '16:00', icr: 10, isf: 2.5 },
        { id: 'slot_evening', name: 'Evening meal', icon: '🍝', start: '16:00', end: '21:00', icr: 10, isf: 2.5 },
        { id: 'slot_supper', name: 'Supper / night', icon: '🥣', start: '21:00', end: '05:00', icr: 12, isf: 2.5 }
      ]
    },
    quickCarbs: [{ label: 'Snack', carbs: 15 }],
    history: [{ id: 'child-smoke1', type: 'dose', timestamp: now - 3600000, bg: 7, carbs: 45, units: 4.5, window: 'Lunch', updatedAt: now - 3600000 }]
  }));
  window.localStorage.setItem('glycobalance_install_v1', JSON.stringify({
    firstRunSeenAt: now, setupCompletedAt: now, disclaimerAcknowledgedAt: now,
    lastRemindedAt: now, updateSnoozedUntil: null, lastUpdateCheckedAt: now
  }));
  window.localStorage.setItem('glycobalance_age_mode', 'child');
  window.localStorage.setItem('glycobalance_grownup_contact_v1', JSON.stringify({
    label: 'Mum', display: '07123 456789', dial: '+447123456789'
  }));
}

if (scenario === 'logdelete' || scenario === 'logdelete-child') {
  const now = Date.now();
  window.localStorage.setItem('glycobalance_state_v4', JSON.stringify({
    version: 4,
    settings: { targetBg: 6, dia: 3.5, roundStep: 0.5, roundingRule: 'nearest', scheduleMode: 'flat', flatIcr: 12, flatIsf: 3, slots: [] },
    quickCarbs: [{ label: 'Snack', carbs: 15 }],
    history: [
      { id: 'delete-dose', type: 'dose', timestamp: now - 3600000, bg: 7, carbs: 45, units: 4.5, updatedAt: now - 3600000 },
      { id: 'delete-hypo', type: 'hypo-treatment', timestamp: now - 3500000, bg: 3.5, carbs: 15, updatedAt: now - 3500000 },
      { id: 'delete-ketone', type: 'ketone', timestamp: now - 3400000, bg: 15, ketones: 0.4, band: 'normal', updatedAt: now - 3400000 },
      { id: 'delete-declined', type: 'ketone-declined', timestamp: now - 3300000, bg: 15, updatedAt: now - 3300000 }
    ]
  }));
  window.localStorage.setItem('glycobalance_install_v1', JSON.stringify({
    firstRunSeenAt: now, setupCompletedAt: now, disclaimerAcknowledgedAt: now,
    lastRemindedAt: now, updateSnoozedUntil: null, lastUpdateCheckedAt: now
  }));
  window.localStorage.setItem('glycobalance_age_mode', scenario.endsWith('child') ? 'child' : 'adult');
}

for (const key of ['window','document','localStorage','sessionStorage','navigator','location','history','MutationObserver','requestAnimationFrame','getComputedStyle','HTMLElement','Element','Node','Event','CustomEvent','KeyboardEvent','MouseEvent','NodeFilter','CSS','Blob','File','FileReader','FormData','URLSearchParams']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? window : window[key], configurable: true, writable: true });
}
globalThis.fetch = window.fetch;

await import('../../src/ui.js');
window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
await new Promise((resolve) => setTimeout(resolve, 50));

const doc = window.document;
const result = {
  scenario,
  homeVersion: doc.getElementById('homeVersion')?.textContent,
  familyPill: doc.getElementById('familySyncText')?.textContent,
  updatePill: doc.getElementById('updateStatusText')?.textContent,
  setupVisible: !doc.getElementById('setupOverlay')?.hidden,
  quickCarbs: doc.querySelectorAll('#quickCarbsRow button').length,
  tabs: {}
};
for (const tab of ['data','log','settings','calc']) {
  doc.getElementById(`tab-${tab}`).click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.tabs[tab] = !doc.getElementById(`view-${tab}`).hidden;
}

if (scenario === 'logdelete' || scenario === 'logdelete-child') {
  const wait = (ms=30) => new Promise((resolve) => setTimeout(resolve, ms));
  const stored = () => JSON.parse(window.localStorage.getItem('glycobalance_state_v4'));
  const button = (label) => [...doc.querySelectorAll('#historyList button')]
    .find((b) => (b.getAttribute('aria-label') || '').includes(label));
  const enterPin = async (pin) => {
    if (!doc.getElementById('pinDialog').open) return;
    const tapPin = () => { for (const digit of pin) doc.querySelector(`[data-pin-key="${digit}"]`).click(); };
    tapPin(); doc.getElementById('pinOk').click(); await wait(60);
    if (doc.getElementById('pinDialog').open && /same PIN again/.test(doc.getElementById('pinStage').textContent)) {
      tapPin(); doc.getElementById('pinOk').click(); await wait(60);
    }
  };
  doc.getElementById('tab-log').click(); await wait();
  result.logDelete = { ageMode: doc.documentElement.dataset.ageMode, initial: doc.getElementById('historyList').textContent };
  // No PIN yet: hypo entry (no insulin units) must set PIN, re-enter it,
  // then show its own confirm — this is Stephen's v4.57.0 bug.
  button('Delete hypo treatment').click(); await wait();
  result.logDelete.setPinTitle = doc.getElementById('pinTitle').textContent;
  result.logDelete.biometricHiddenWhileSetting = doc.getElementById('pinBiometricBtn').hidden;
  await enterPin('1234');
  result.logDelete.confirmPinTitle = doc.getElementById('pinTitle').textContent;
  result.logDelete.biometricHiddenWithoutEnrolment = doc.getElementById('pinBiometricBtn').hidden;
  await enterPin('1234');
  result.logDelete.hypoConfirmTitle = doc.getElementById('confirmTitle').textContent;
  result.logDelete.hypoConfirmBody = doc.getElementById('confirmBody').textContent;
  doc.getElementById('confirmOk').click(); await wait();
  result.logDelete.hypoDeleted = stored().history.find((h) => h.id === 'delete-hypo')?.deleted === true;
  result.logDelete.hypoToast = doc.getElementById('toast').textContent;
  // Permanent delete of the same hypo entry, fresh PIN again.
  button('Delete permanently').click(); await wait(); 
  await enterPin('1234');
  result.logDelete.permanentConfirmTitle = doc.getElementById('confirmTitle').textContent;
  result.logDelete.permanentConfirmBody = doc.getElementById('confirmBody').textContent;
  doc.getElementById('confirmOk').click(); await wait();
  result.logDelete.hypoGone = !stored().history.some((h) => h.id === 'delete-hypo');
  // Dose: wrong PIN stays in dialog, right PIN then cancel confirm keeps it,
  // then a fresh PIN + confirm soft-deletes it.
  button('Delete 4.50 unit dose').click(); await wait();
  await enterPin('9999');
  result.logDelete.wrongPinError = doc.getElementById('pinError').textContent;
  result.logDelete.wrongPinStillOpen = doc.getElementById('pinDialog').open;
  await enterPin('1234');
  result.logDelete.doseConfirmTitle = doc.getElementById('confirmTitle').textContent;
  doc.getElementById('confirmCancel').click(); await wait();
  result.logDelete.doseKeptAfterCancel = stored().history.find((h) => h.id === 'delete-dose')?.deleted !== true;
  button('Delete 4.50 unit dose').click(); await wait();
  await enterPin('1234');
  doc.getElementById('confirmOk').click(); await wait();
  result.logDelete.doseDeleted = stored().history.find((h) => h.id === 'delete-dose')?.deleted === true;
  // Ketone + declined entries have no units either.
  for (const [key, label] of [['ketone','Delete ketone reading'],['declined','Delete ketone check decline']]) {
    button(label).click(); await wait();
    await enterPin('1234');
    result.logDelete[key+'ConfirmTitle'] = doc.getElementById('confirmTitle').textContent;
    doc.getElementById('confirmOk').click(); await wait();
    result.logDelete[key+'Deleted'] = stored().history.find((h) => h.id === 'delete-'+key)?.deleted === true;
  }
  result.logDelete.finalText = doc.getElementById('historyList').textContent;
  console.log(JSON.stringify(result));
  process.exit(0);
}

if (scenario === 'child' || scenario === 'android') {
  result.child = {
    ageMode: doc.documentElement.dataset.ageMode,
    greeting: doc.getElementById('warmGreetingTitle')?.textContent,
    mealTileIcons: [...doc.querySelectorAll('#mealTiles .meal-tile-icon')].map((n) => n.textContent),
    autoMealLine: doc.getElementById('autoMealLine')?.textContent,
    pickerCount: doc.querySelectorAll('#slotsEditorList .meal-icon-choice').length,
    pickerSelected: [...doc.querySelectorAll('#slotsEditorList .meal-icon-choice.is-selected')].map((n) => n.textContent),
    logText: doc.getElementById('historyList')?.textContent,
    dotLabel: doc.getElementById('balanceBandDot')?.getAttribute('aria-label'),
    contactLabel: doc.getElementById('grownupContactLabel')?.value,
    contactPhone: doc.getElementById('grownupContactPhone')?.value,
    userAgent: window.navigator.userAgent,
    innerWidth: window.innerWidth,
    installText: doc.getElementById('settingsInstallText')?.textContent,
    shortcutPresent: Boolean(doc.getElementById('recheckShortcutLink'))
  };
}
result.context = {
  setupTitle: doc.getElementById('setupContextTitle')?.textContent,
  setupText: doc.getElementById('setupContextText')?.textContent,
  syncText: doc.getElementById('syncContextNote')?.textContent,
  syncNoticeHiddenBefore: doc.getElementById('syncBrowserWarning')?.hidden,
  syncNoticeText: doc.getElementById('syncBrowserWarning')?.textContent,
  cloudSetupDisabled: doc.getElementById('cloudSetupBtn')?.disabled
};
doc.getElementById('syncBrowserDismissBtn')?.click();
result.context.syncNoticeHiddenAfterDismiss = doc.getElementById('syncBrowserWarning')?.hidden;
try {
  result.context.syncNoticeSeenStored = Boolean(
    JSON.parse(window.localStorage.getItem('glycobalance_install_v1'))?.syncInstallNoticeSeenAt
  );
} catch { result.context.syncNoticeSeenStored = false; }
result.dexcomPanel = {
  connectedHidden: doc.getElementById('dexcomConnectedPanel')?.hidden,
  loginFormHidden: doc.getElementById('dexcomLoginForm')?.hidden,
  persistentChecked: doc.getElementById('dexcomPersistentCheck')?.checked,
  persistentDisabled: doc.getElementById('dexcomPersistentCheck')?.disabled,
  loginPersistentChecked: doc.getElementById('dexcomPersistentLoginCheck')?.checked,
  loginPersistentDisabled: doc.getElementById('dexcomPersistentLoginCheck')?.disabled,
  accountValue: doc.getElementById('dexcomAccount')?.value,
  passwordValue: doc.getElementById('dexcomPassword')?.value,
  status: doc.getElementById('dexcomSettingsStatus')?.textContent,
  connectedStatus: doc.getElementById('dexcomConnectedStatus')?.textContent
};
if (scenario === 'existing') {
  // Changing the saved Dexcom account needs a fresh PIN (v4.57.0):
  // no PIN yet, so set one, then re-enter it to confirm.
  doc.getElementById('dexcomChangeAccountBtn').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.dexcomPinGate = {
    open: doc.getElementById('pinDialog')?.open,
    title: doc.getElementById('pinTitle')?.textContent
  };
  result.dexcomPinGate.confirmTitle = doc.getElementById('pinTitle')?.textContent;
  await new Promise((resolve) => setTimeout(resolve, 30));
  result.dexcomChange = {
    connectedHidden: doc.getElementById('dexcomConnectedPanel')?.hidden,
    loginFormHidden: doc.getElementById('dexcomLoginForm')?.hidden,
    accountValue: doc.getElementById('dexcomAccount')?.value,
    passwordValue: doc.getElementById('dexcomPassword')?.value,
    cancelHidden: doc.getElementById('dexcomCancelChangeBtn')?.hidden
  };
  doc.getElementById('dexcomCancelChangeBtn').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.dexcomChange.cancelledConnectedHidden =
    doc.getElementById('dexcomConnectedPanel')?.hidden;
  result.dexcomChange.cancelledLoginFormHidden =
    doc.getElementById('dexcomLoginForm')?.hidden;
  result.dexcomChange.cancelledAccountValue =
    doc.getElementById('dexcomAccount')?.value;
}
const passphraseInput = doc.getElementById('passphraseInput');
const passphraseButton = doc.getElementById('passphraseVisibilityBtn');
result.passphraseField = {
  type: passphraseInput?.type,
  name: passphraseInput?.name,
  autocomplete: passphraseInput?.autocomplete,
  autocapitalize: passphraseInput?.getAttribute('autocapitalize'),
  autocorrect: passphraseInput?.getAttribute('autocorrect'),
  spellcheck: passphraseInput?.getAttribute('spellcheck'),
  lpignore: passphraseInput?.getAttribute('data-lpignore'),
  pressedBefore: passphraseButton?.getAttribute('aria-pressed')
};
passphraseButton.click();
await new Promise((resolve) => setTimeout(resolve, 20));
result.passphraseField.pressedAfterShow = passphraseButton?.getAttribute('aria-pressed');
result.passphraseField.visibleClass = passphraseInput?.classList.contains('is-visible');
result.passphraseField.typeAfterShow = passphraseInput?.type;
passphraseButton.click();
await new Promise((resolve) => setTimeout(resolve, 20));
result.passphraseField.pressedAfterHide = passphraseButton?.getAttribute('aria-pressed');
result.passphraseField.visibleClassAfterHide = passphraseInput?.classList.contains('is-visible');

result.storedState = JSON.parse(window.localStorage.getItem('glycobalance_state_v4') || 'null');
result.storedCloud = JSON.parse(window.localStorage.getItem('glycobalance_cloudsync_v1') || 'null');

const hypoBox = doc.getElementById('hypoBox');
const bgInput = doc.getElementById('bgInput');
const carbsInput = doc.getElementById('carbsInput');
if (scenario === 'existing') {
  doc.getElementById('dexcomFetchBtn').click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  result.dexcomFilled = {
    glucose: bgInput.value,
    compareHidden: doc.getElementById('dexcomCompare').hidden,
    status: doc.getElementById('dexcomLatest').textContent
  };
  bgInput.value = '10';
  bgInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 80));
  result.dexcomManualEdit = {
    glucose: bgInput.value,
    compareHidden: doc.getElementById('dexcomCompare').hidden,
    badge: doc.getElementById('dexcomCompareBadge').textContent,
    main: doc.getElementById('dexcomCompareMain').textContent,
    warningHidden: doc.getElementById('dexcomCompareWarning').hidden
  };
}
bgInput.value = '6.5';
carbsInput.value = '45';
bgInput.focus();
[...doc.querySelectorAll('#quickCarbsRow button')]
  .find((button) => button.textContent === 'Clear glucose + carbs')
  .click();
await new Promise((resolve) => setTimeout(resolve, 20));
result.clearInputs = {
  glucose: bgInput.value,
  carbs: carbsInput.value,
  activeElementId: doc.activeElement?.id || ''
};
const setBg = async (value) => {
  bgInput.value = value;
  bgInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  return hypoBox.hidden;
};
result.hypo = {};
result.hypo.initialHidden = hypoBox.hidden;
result.hypo.at39Hidden = await setBg('3.9');
result.hypo.at38Hidden = await setBg('3.8');
if (scenario === 'child' || scenario === 'android') {
  result.child.seriousHidden = doc.getElementById('dotSeriousPanel')?.hidden;
  result.child.seriousText = doc.getElementById('dotSeriousPanel')?.textContent;
  result.child.callHref = doc.getElementById('grownupCallBtn')?.getAttribute('href');
  result.child.hypoButton = doc.getElementById('hypoTreatBtn')?.textContent;
  result.child.hypoCallHref = doc.getElementById('hypoGrownupCallBtn')?.getAttribute('href');
  result.child.bandClass = doc.getElementById('balanceBand')?.className;
}
result.hypo.inRangeHidden = await setBg('6.5');
if (scenario === 'child' || scenario === 'android') {
  await setBg('12');
  result.child.highRoutineHidden = doc.getElementById('dotHighRoutine')?.hidden;
  result.child.highKetoneRowHidden = doc.getElementById('dotRoutineKetoneRow')?.hidden;
  result.child.highRoutineText = doc.getElementById('dotHighRoutine')?.textContent;
  const boxes = [...doc.querySelectorAll('#dotHighRoutine input[data-dot-step]')]
    .filter((box) => !box.closest('li')?.hidden);
  boxes.forEach((box) => { box.checked = true; box.dispatchEvent(new window.Event('change', { bubbles: true })); });
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.child.highDotLeft = doc.getElementById('dotStepsDot')?.style.left;
  result.child.highDoneHidden = doc.getElementById('dotRoutineDone')?.hidden;
  doc.getElementById('dotReminderStartBtn').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.child.reminderHidden = doc.getElementById('recheckReminderPanel')?.hidden;
  result.child.reminderText = doc.getElementById('recheckReminderText')?.textContent;
  result.child.voiceHidden = doc.getElementById('recheckVoiceBtn')?.hidden;
  result.child.calendarText = doc.getElementById('dotReminderStartBtn')?.textContent; result.child.panelCalendarPresent = Boolean(doc.getElementById('recheckCalendarBtn'));
  result.child.storedReminder = JSON.parse(window.localStorage.getItem('glycobalance_recheck_reminder_v1') || 'null');
  await setBg('15');
  result.child.ketoneRowHidden = doc.getElementById('dotRoutineKetoneRow')?.hidden;
  result.child.ketoneBandClass = doc.getElementById('balanceBand')?.className;
}
await setBg('3.5');
doc.getElementById('hypoTreatBtn').click();
await new Promise((resolve) => setTimeout(resolve, 20));
result.hypo.timerVisibleAfterClear = !hypoBox.hidden && bgInput.value === '';
result.hypo.countdownVisible = !doc.getElementById('hypoTimerPanel').hidden;
if (scenario === 'child' || scenario === 'android') {
  result.child.hypoCallVisibleAfterTreat = !doc.getElementById('hypoGrownupCallBtn')?.hidden;
  result.child.countdownText = doc.getElementById('hypoCountdown')?.textContent;
}
// Settings home menu + adult Dot + destructive PIN gate.
doc.getElementById('tab-settings').click();
await new Promise((resolve) => setTimeout(resolve, 30));
result.settingsMenu = {
  menuHidden: doc.getElementById('settingsMenu')?.hidden,
  clinicalHidden: doc.getElementById('settings-clinical')?.hidden,
  rowCount: doc.querySelectorAll('[data-settings-open]').length,
  firstRow: doc.querySelector('[data-settings-open]')?.dataset.settingsOpen,
  lastRow: [...doc.querySelectorAll('[data-settings-open]')].at(-1)?.dataset.settingsOpen,
  ratiosSummary: doc.querySelector('[data-summary-for="settings-ratios"]')?.textContent,
  dotDataset: doc.documentElement.dataset.dot
};
const search = doc.getElementById('settingsSearch');
search.value = 'dexcom';
search.dispatchEvent(new window.Event('input', { bubbles: true }));
await new Promise((resolve) => setTimeout(resolve, 20));
result.settingsMenu.searchVisibleRows = [...doc.querySelectorAll('[data-settings-open]')]
  .filter((row) => !row.hidden).map((row) => row.dataset.settingsOpen);
search.value = '';
search.dispatchEvent(new window.Event('input', { bubbles: true }));
doc.querySelector('[data-settings-open="settings-appearance"]').click();
await new Promise((resolve) => setTimeout(resolve, 20));
result.settingsMenu.appearanceHidden = doc.getElementById('settings-appearance')?.hidden;
result.settingsMenu.menuHiddenInSection = doc.getElementById('settingsMenu')?.hidden;
result.settingsMenu.backHidden = doc.getElementById('settingsSectionBar')?.hidden;
const adultDotToggle = doc.getElementById('adultDotToggle');
result.settingsMenu.adultDotCheckedBefore = adultDotToggle?.checked;
if (scenario === 'existing') {
  adultDotToggle.click(); // real click: regression for html[data-age-mode] hijack resetting it
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.settingsMenu.dotDatasetAfterToggle = doc.documentElement.dataset.dot;
  result.settingsMenu.adultDotStored = window.localStorage.getItem('glycobalance_adult_dot_v1');
}
doc.getElementById('settingsBackBtn').click();
await new Promise((resolve) => setTimeout(resolve, 30));
result.settingsMenu.scrollCalls = window.__scrollCalls.length;
result.settingsMenu.menuHiddenAfterBack = doc.getElementById('settingsMenu')?.hidden;
if (scenario === 'child' || scenario === 'android') {
  doc.querySelector('.settings-menu-danger [data-settings-open="settings-danger"]').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  result.settingsMenu.pinOpenBefore = doc.getElementById('pinDialog')?.open;
  result.settingsMenu.confirmOpenBefore = doc.getElementById('confirmDialog')?.open;
  doc.getElementById('clearBtn').click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  result.settingsMenu.dangerHidden = doc.getElementById('settings-danger')?.hidden;
  result.settingsMenu.pinDialogOpen = doc.getElementById('pinDialog')?.open;
  result.settingsMenu.pinTitle = doc.getElementById('pinTitle')?.textContent;
  result.settingsMenu.pinBody = doc.getElementById('pinBody')?.textContent;
  result.settingsMenu.toast = doc.getElementById('toast')?.textContent;
  doc.getElementById('pinCancel').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
}
console.log(JSON.stringify(result));
process.exit(0);
