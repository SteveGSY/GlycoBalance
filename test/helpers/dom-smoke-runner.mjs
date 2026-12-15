import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const scenario = process.argv[2] || 'fresh';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, {
  url: 'https://stevegsy.github.io/GlycoBalance/',
  pretendToBeVisual: true
});
const { window } = dom;
window.scrollTo = () => {};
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

result.context = {
  setupTitle: doc.getElementById('setupContextTitle')?.textContent,
  setupText: doc.getElementById('setupContextText')?.textContent,
  syncText: doc.getElementById('syncContextNote')?.textContent
};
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
  doc.getElementById('dexcomChangeAccountBtn').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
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
    status: doc.getElementById('dexcomStatus').textContent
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
result.hypo.inRangeHidden = await setBg('6.5');
await setBg('3.5');
doc.getElementById('hypoTreatBtn').click();
await new Promise((resolve) => setTimeout(resolve, 20));
result.hypo.timerVisibleAfterClear = !hypoBox.hidden && bgInput.value === '';
result.hypo.countdownVisible = !doc.getElementById('hypoTimerPanel').hidden;
console.log(JSON.stringify(result));
process.exit(0);
