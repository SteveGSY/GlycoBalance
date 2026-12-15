import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { appContextGuidance } from '../src/install.js';
import { setupRestoredBySyncedSettings } from '../src/setup.js';
import {
  buildFullSyncPayload,
  buildSyncShareMessage,
  parseSyncShareMessage,
  validateSyncPayload
} from '../src/familyshare.js';
import {
  buildCloudMainPlaintext,
  normalizeCloudState,
  validateCloudMainPlaintext
} from '../src/cloudsync.js';
import { defaultState, defaultSyncState } from '../src/state.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 15, 22, 0, 0);

test('app context guidance: iOS Safari and Home Screen app are separate copies', () => {
  const browser = appContextGuidance({ standalone: false, platform: 'ios' });
  assert.equal(browser.mode, 'browser');
  assert.match(browser.title, /in Safari/);
  assert.match(browser.setupText, /not the Home Screen app/);
  assert.match(browser.setupText, /separate settings, log and sign-ins/);
  assert.match(browser.setupText, /add GlycoBalance to the Home Screen first/);
  assert.match(browser.setupText, /will not carry into the app/);
  assert.match(browser.syncText, /Google sign-in and Dexcom login/);

  const app = appContextGuidance({ standalone: true, platform: 'ios' });
  assert.equal(app.mode, 'app');
  assert.match(app.title, /Home Screen app/);
  assert.match(app.setupText, /separate from Safari/);
  assert.match(app.setupText, /remove it and add it again/);
  assert.match(app.setupText, /sign in to Google again — that is normal/);
  assert.match(app.setupText, /should not need to enter ratios again/);
  assert.match(app.setupText, /Dexcom is restored only if/);
  assert.match(app.settingsText, /Dexcom may need reconnecting/);
});

test('app context guidance: Android and desktop wording stays platform-plain', () => {
  const android = appContextGuidance({ standalone: false, platform: 'android' });
  assert.match(android.setupText, /web browser, not the installed app/);
  assert.match(android.setupText, /to the Home Screen first/);

  const desktop = appContextGuidance({ standalone: false, platform: 'desktop' });
  assert.match(desktop.setupText, /as an installed app first/);
  assert.doesNotMatch(desktop.setupText, /Home Screen/);
  assert.match(desktop.setupText, /On this computer/);

  const desktopApp = appContextGuidance({ standalone: true, platform: 'desktop' });
  assert.match(desktopApp.settingsText, /installed app on this computer/);
  assert.doesNotMatch(desktopApp.settingsText, /on this phone/);
});

test('setup restore decision: accepted clinical settings skip ratio wizard', () => {
  const incomingSettings = { targetBg: 6 };
  // Legacy cloud/share: no setup flag and hash differs, but every
  // clinical change was accepted. This was the repeat-setup bug.
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings,
    setupCompleted: null,
    changeIds: ['targetBg', 'slot:breakfast:icr'],
    acceptedIds: ['targetBg', 'slot:breakfast:icr'],
    resultMatchesIncoming: false
  }), true);
  // Rejecting only non-clinical changes still restores setup.
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings,
    setupCompleted: true,
    changeIds: ['targetBg', 'quickCarbs', 'slots-order', 'slot:breakfast:name'],
    acceptedIds: ['targetBg'],
    resultMatchesIncoming: false
  }), true);
  // Exact match / no changes restore even with no tick-box diff.
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings, setupCompleted: null, resultMatchesIncoming: true
  }), true);
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings, setupCompleted: null, changeIds: [], acceptedIds: []
  }), true);
});

test('setup restore decision: rejected clinical or explicit incomplete keeps setup owed', () => {
  const incomingSettings = { targetBg: 6 };
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings,
    setupCompleted: true,
    changeIds: ['targetBg', 'slot:breakfast:icr'],
    acceptedIds: ['targetBg'],
    resultMatchesIncoming: false
  }), false);
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings,
    setupCompleted: false,
    changeIds: [],
    acceptedIds: [],
    resultMatchesIncoming: true
  }), false);
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings: null,
    setupCompleted: true,
    resultMatchesIncoming: true
  }), false);
});

test('setup flag round-trips in family share and cloud payloads; legacy stays null', () => {
  const base = defaultState();
  const syncState = { ...defaultSyncState(), deviceId: 'dev_restore1' };
  for (const [setupCompleted, payloadValue] of [[true, 1], [false, 0]]) {
    const built = buildSyncShareMessage([], base.settings, syncState, {
      now: NOW,
      full: true,
      quickCarbs: base.quickCarbs,
      setupCompleted
    });
    assert.equal(built.payload.setup, payloadValue);
    const parsed = parseSyncShareMessage(built.text, { now: NOW });
    assert.equal(parsed.ok, true, parsed.error);
    assert.equal(parsed.share.setupCompleted, setupCompleted);
  }

  const legacy = buildFullSyncPayload([], base.settings, syncState, {
    now: NOW,
    quickCarbs: base.quickCarbs
  });
  assert.equal('setup' in legacy.payload, false);
  assert.equal(validateSyncPayload(legacy.payload, { now: NOW }).setupCompleted, null);

  const invalid = { ...legacy.payload, setup: 2 };
  assert.throws(
    () => validateSyncPayload(invalid, { now: NOW }),
    /invalid setup flag/
  );
});

test('cloud plaintext carries setup flag and pending review preserves it', () => {
  const base = defaultState();
  const local = {
    history: [],
    settings: base.settings,
    quickCarbs: base.quickCarbs,
    syncState: { ...defaultSyncState(), deviceId: 'dev_restore2' },
    setupCompleted: true
  };
  const built = buildCloudMainPlaintext(local, { now: NOW });
  assert.equal(built.plaintext.share.setup, 1);
  assert.equal(validateCloudMainPlaintext(built.plaintext, { now: NOW }).share.setupCompleted, true);

  const b64 = (n) => Buffer.alloc(n, 7).toString('base64url');
  const normalized = normalizeCloudState({
    enabled: true,
    mainFileId: 'main-file-id',
    familySalt: b64(16),
    masterKey: b64(32),
    pendingSettings: {
      settings: { ...base.settings, quickCarbs: base.quickCarbs },
      hash: '1234abcd',
      at: NOW,
      setupCompleted: false
    }
  });
  assert.equal(normalized.pendingSettings.setupCompleted, false);
});

test('setup/Sync/Settings markup explains browser vs app and restore', () => {
  for (const id of [
    'setupContextTitle', 'setupContextText', 'syncContextNote',
    'dexcomConnectedPanel', 'dexcomLoginForm', 'dexcomPersistentCheck',
    'dexcomPersistentLoginCheck', 'dexcomChangeAccountBtn',
    'dexcomCancelChangeBtn', 'passphraseVisibilityBtn'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /Restore from family sync \/ share instead/);
  assert.match(html, /Accepting the restored clinical settings skips this ratio setup/);
  assert.match(html, /still be asked to acknowledge the disclaimer on this copy/i);
  assert.match(html, /signing in again in this copy is normal/);
  assert.match(ui, /renderAppContextGuidance\(\)/);
  assert.match(ui, /standalone: isInstalledApp\(\)/);
  assert.match(ui, /setupRestoredBySyncedSettings\(\{/);
  assert.match(ui, /Imported settings never count as disclaimer acknowledgement/);
  assert.match(ui, /markSetupCompleted\(\);/);
});

test('Dexcom connected UI: persistent checkmark, no credential fields left behind', () => {
  assert.match(html, /✓<\/span> Logged in and syncing/);
  assert.match(html, /id="dexcomPersistentCheck" checked disabled/);
  assert.match(html, /id="dexcomPersistentLoginCheck" checked disabled/);
  assert.match(html, /Keep Dexcom logged in on this phone/);
  assert.match(html, /always on after a successful Dexcom login/);
  assert.match(html, /id="dexcomChangeAccountBtn">Change account/);
  assert.match(html, /id="dexcomDisconnectBtn">Disconnect/);
  // The only real credential field is Dexcom login itself.
  assert.match(html, /id="dexcomPassword" name="dexcom-password" autocomplete="current-password"/);
  assert.match(ui, /check\.checked = true; check\.disabled = true/);
  assert.match(ui, /connectedPanel\.hidden = !showConnected/);
  assert.match(ui, /loginForm\.hidden = showConnected/);
  assert.match(ui, /account\.value = showConnected \? ''/);
  assert.match(ui, /password\.value = ''/);
  assert.match(ui, /dexcomEditingAccount = false;\n    dexcomReading = reading/);
  assert.match(ui, /Logged in and syncing —/);
});

test('passphrase and PIN fields avoid iOS save-password semantics', () => {
  for (const id of [
    'passphraseInput', 'passphraseConfirmInput',
    'pinInput', 'parentPinInput', 'setupPin'
  ]) {
    const tag = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] || '';
    assert.match(tag, /type="text"/, id);
    assert.match(tag, /class="masked-secret"/, id);
    assert.match(tag, /autocomplete="off"/, id);
    assert.match(tag, /autocapitalize="none"/, id);
    assert.match(tag, /autocorrect="off"/, id);
    assert.match(tag, /spellcheck="false"/, id);
    assert.match(tag, /data-lpignore="true"/, id);
    assert.doesNotMatch(tag, /new-password|current-password/, id);
  }
  assert.match(html, /name="glyco-family-code"/);
  assert.match(html, /name="glyco-family-code-confirm"/);
  assert.match(html, /not a website password, so your phone should not ask to save it/);
  assert.match(html, /id="passphraseVisibilityBtn" aria-pressed="false">Show passphrase/);
  assert.match(css, /\.masked-secret \{\n  -webkit-text-security: disc;/);
  assert.match(css, /\.masked-secret\.is-visible \{\n  -webkit-text-security: none;/);
  assert.match(ui, /CSS\.supports\('-webkit-text-security: disc'\)/);
  assert.match(ui, /input\.type = supportsTextSecurity \? 'text' : 'password'/);
  assert.match(ui, /setPassphraseVisible\(false\)/);
  assert.match(ui, /button\.setAttribute\('aria-pressed'/);
});
