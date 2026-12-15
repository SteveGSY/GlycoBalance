import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  INSTALL_REMINDER_INTERVAL_MS,
  UPDATE_CHECK_INTERVAL_MS,
  buildVersionCheckUrl,
  compareVersions,
  detectInstallPlatform,
  installInstructions,
  isNewerVersion,
  isStandaloneDisplay,
  manualUpdateCheckResult,
  parseVersion,
  shouldShowFirstRunInstall,
  shouldShowInstallReminder,
  updateBannerDecision,
  updatePillState
} from '../src/install.js';
import {
  buildExport,
  defaultInstallState,
  defaultState,
  loadInstallState,
  normalizeInstallState,
  saveInstallState
} from '../src/state.js';
import { APP_VERSION } from '../src/version.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

test('standalone detection: display-mode or iOS navigator.standalone', () => {
  assert.equal(isStandaloneDisplay({ displayModeStandalone: true }), true);
  assert.equal(isStandaloneDisplay({ navigatorStandalone: true }), true);
  assert.equal(isStandaloneDisplay({ displayModeStandalone: false, navigatorStandalone: false }), false);
  assert.equal(isStandaloneDisplay({}), false);
  assert.equal(isStandaloneDisplay(), false);
  // Truthy non-booleans from odd browsers are not trusted.
  assert.equal(isStandaloneDisplay({ displayModeStandalone: 'yes' }), false);
});

test('platform detection incl. iPadOS desktop user agent', () => {
  assert.equal(detectInstallPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' }), 'ios');
  assert.equal(detectInstallPlatform({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' }), 'ios');
  assert.equal(
    detectInstallPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }),
    'ios'
  );
  assert.equal(
    detectInstallPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }),
    'desktop'
  );
  assert.equal(detectInstallPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }), 'android');
  assert.equal(detectInstallPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }), 'desktop');
  assert.equal(detectInstallPlatform({}), 'desktop');
});

test('install instructions are platform-specific', () => {
  const ios = installInstructions('ios');
  assert.match(ios.steps.join(' '), /Safari/);
  assert.match(ios.steps.join(' '), /Share/);
  assert.match(ios.steps.join(' '), /Add to Home Screen/);

  const androidPrompt = installInstructions('android', { canPrompt: true });
  assert.match(androidPrompt.steps.join(' '), /Install button/);
  const androidMenu = installInstructions('android');
  assert.match(androidMenu.steps.join(' '), /Install app/);

  const desktop = installInstructions('desktop');
  assert.match(desktop.steps.join(' ') + desktop.note, /browser/);
});

test('first run shows only when never seen and not installed', () => {
  assert.equal(shouldShowFirstRunInstall({ firstRunSeenAt: null, standalone: false }), true);
  assert.equal(shouldShowFirstRunInstall({ firstRunSeenAt: NOW, standalone: false }), false);
  assert.equal(shouldShowFirstRunInstall({ firstRunSeenAt: null, standalone: true }), false);
  assert.equal(shouldShowFirstRunInstall({ firstRunSeenAt: 'junk', standalone: false }), true);
});

test('monthly reminder: 29 days no, 30 days yes, standalone never', () => {
  const firstRunSeenAt = NOW - 40 * DAY;
  assert.equal(
    shouldShowInstallReminder({ standalone: false, firstRunSeenAt, lastRemindedAt: NOW - 29 * DAY, now: NOW }),
    false
  );
  assert.equal(
    shouldShowInstallReminder({ standalone: false, firstRunSeenAt, lastRemindedAt: NOW - 30 * DAY, now: NOW }),
    true
  );
  assert.equal(
    shouldShowInstallReminder({
      standalone: false,
      firstRunSeenAt,
      lastRemindedAt: NOW - INSTALL_REMINDER_INTERVAL_MS + 1,
      now: NOW
    }),
    false
  );
  // First-run dismissal counts as the reminder when none recorded since.
  assert.equal(
    shouldShowInstallReminder({ standalone: false, firstRunSeenAt: NOW - 29 * DAY, lastRemindedAt: null, now: NOW }),
    false
  );
  assert.equal(
    shouldShowInstallReminder({ standalone: false, firstRunSeenAt: NOW - 30 * DAY, lastRemindedAt: null, now: NOW }),
    true
  );
  // Installed: never nag, however old the reminder is.
  assert.equal(
    shouldShowInstallReminder({ standalone: true, firstRunSeenAt, lastRemindedAt: NOW - 365 * DAY, now: NOW }),
    false
  );
  // Before first run completes, the first-run screen owns it.
  assert.equal(
    shouldShowInstallReminder({ standalone: false, firstRunSeenAt: null, lastRemindedAt: null, now: NOW }),
    false
  );
});

test('semver parse and compare', () => {
  assert.deepEqual(parseVersion('4.19.0'), [4, 19, 0]);
  assert.deepEqual(parseVersion('v4.19'), [4, 19, 0]);
  assert.deepEqual(parseVersion(' 5 '), [5, 0, 0]);
  assert.equal(parseVersion('4.19.0-beta'), null);
  assert.equal(parseVersion(''), null);
  assert.equal(parseVersion(null), null);
  assert.equal(parseVersion(419), null);

  assert.equal(compareVersions('4.19.0', '4.18.0'), 1);
  assert.equal(compareVersions('4.18.0', '4.19.0'), -1);
  assert.equal(compareVersions('4.19.0', '4.19.0'), 0);
  assert.equal(compareVersions('5.0.0', '4.99.99'), 1);
  assert.equal(compareVersions('4.9.0', '4.10.0'), -1); // numeric, not string
  assert.equal(compareVersions('junk', '4.19.0'), null);

  assert.equal(isNewerVersion('4.20.0', '4.19.0'), true);
  assert.equal(isNewerVersion('4.19.0', '4.19.0'), false);
  assert.equal(isNewerVersion('4.18.0', '4.19.0'), false);
  assert.equal(isNewerVersion(null, '4.19.0'), false);
});

test('update banner decision: show, queue behind guidance, snooze, none', () => {
  const base = { currentVersion: '4.19.0', now: NOW };
  assert.equal(updateBannerDecision({ ...base, remoteVersion: '4.20.0' }), 'show');
  assert.equal(updateBannerDecision({ ...base, remoteVersion: '4.20.0', guidanceOpen: true }), 'queue');
  assert.equal(
    updateBannerDecision({ ...base, remoteVersion: '4.20.0', snoozedUntil: NOW + DAY }),
    'snoozed'
  );
  assert.equal(
    updateBannerDecision({ ...base, remoteVersion: '4.20.0', snoozedUntil: NOW - 1 }),
    'show'
  );
  assert.equal(updateBannerDecision({ ...base, remoteVersion: '4.19.0' }), 'none');
  assert.equal(updateBannerDecision({ ...base, remoteVersion: '4.18.0' }), 'none');
  assert.equal(updateBannerDecision({ ...base, remoteVersion: 'junk' }), 'none');
  assert.equal(updateBannerDecision({ ...base, remoteVersion: null }), 'none');
  // A manual check bypasses the snooze but still queues behind guidance.
  assert.equal(
    updateBannerDecision({ ...base, remoteVersion: '4.20.0', snoozedUntil: NOW + DAY, manual: true }),
    'show'
  );
  assert.equal(
    updateBannerDecision({
      ...base,
      remoteVersion: '4.20.0',
      snoozedUntil: NOW + DAY,
      manual: true,
      guidanceOpen: true
    }),
    'queue'
  );
});

test('version check URL is robust to entry path and cache-busted', () => {
  // The module always lives at <app>/src/ui.js, however the page was
  // opened (/GlycoBalance, /GlycoBalance/, index.html, hash, query).
  for (const moduleUrl of [
    'https://stevegsy.github.io/GlycoBalance/src/ui.js',
    'https://example.test/src/ui.js',
    'http://localhost:8080/GlycoBalance/src/ui.js?v=1#sync'
  ]) {
    const url = new URL(buildVersionCheckUrl(moduleUrl, NOW));
    assert.equal(url.pathname.endsWith('/version.json'), true, moduleUrl);
    assert.equal(url.pathname.includes('/src/'), false, moduleUrl);
    assert.equal(url.searchParams.get('t'), String(NOW));
  }
  assert.equal(
    new URL(buildVersionCheckUrl('https://stevegsy.github.io/GlycoBalance/src/ui.js', NOW)).pathname,
    '/GlycoBalance/version.json'
  );
  // Demonstrate the old bug: plain relative resolution against a
  // no-trailing-slash page URL points one directory too high.
  assert.equal(new URL('version.json', 'https://stevegsy.github.io/GlycoBalance').pathname, '/version.json');
  assert.equal(UPDATE_CHECK_INTERVAL_MS, 15 * 60 * 1000);
});

test('manual update check always reports a visible result', () => {
  assert.deepEqual(
    manualUpdateCheckResult({ currentVersion: '4.22.0', remoteVersion: '4.22.0' }),
    { state: 'up-to-date', remoteVersion: '4.22.0', message: "You're up to date (v4.22.0)." }
  );
  assert.deepEqual(
    manualUpdateCheckResult({ currentVersion: '4.21.0', remoteVersion: '4.22.0' }),
    { state: 'update-available', remoteVersion: '4.22.0', message: 'Update available (v4.22.0).' }
  );
  // Older remote (stale cache/host) is still "up to date", never a downgrade prompt.
  assert.equal(
    manualUpdateCheckResult({ currentVersion: '4.22.0', remoteVersion: '4.21.0' }).state,
    'up-to-date'
  );
  assert.deepEqual(manualUpdateCheckResult({ currentVersion: '4.22.0', online: false }), {
    state: 'offline',
    remoteVersion: null,
    message: "Couldn't check — you appear to be offline."
  });
  for (const input of [
    { currentVersion: '4.22.0', fetchFailed: true },
    { currentVersion: '4.22.0', remoteVersion: 'junk' },
    { currentVersion: '4.22.0', remoteVersion: null }
  ]) {
    const result = manualUpdateCheckResult(input);
    assert.equal(result.state, 'error');
    assert.match(result.message, /Couldn't check/);
  }
});

test('install state normalises and round-trips through storage', () => {
  assert.deepEqual(normalizeInstallState(null), defaultInstallState());
  assert.deepEqual(normalizeInstallState({ firstRunSeenAt: 'x', lastRemindedAt: -5 }), defaultInstallState());
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  const flags = {
    firstRunSeenAt: NOW,
    setupCompletedAt: NOW,
    disclaimerAcknowledgedAt: NOW,
    lastRemindedAt: NOW,
    updateSnoozedUntil: NOW + DAY,
    lastUpdateCheckedAt: NOW
  };
  assert.equal(saveInstallState(flags, storage), true);
  assert.deepEqual(loadInstallState(storage), flags);
  // Install flags never travel in a backup export.
  const exported = buildExport(defaultState());
  assert.equal('firstRunSeenAt' in exported, false);
  assert.equal(JSON.stringify(exported).includes('glycobalance_install'), false);
});

test('version.json is in sync and the update check is wired safely', () => {
  assert.equal(JSON.parse(read('version.json')).version, APP_VERSION);
  const sw = read('sw.js');
  // version.json: network-only in the worker, never cached/stale.
  assert.match(sw, /version\.json/);
  assert.match(sw, /cache: 'no-store'/);
  assert.match(sw, /src\/install\.js/);
  const ui = read('src/ui.js');
  // Robust module-relative, cache-busted URL — never plain relative
  // 'version.json', which 404s when opened without a trailing slash.
  assert.match(ui, /fetch\(buildVersionCheckUrl\(import\.meta\.url\), \{\s*cache: 'no-store',/);
  assert.doesNotMatch(ui, /fetch\('version\.json'/);
  assert.match(ui, /UPDATE_CHECK_INTERVAL_MS/);
  assert.match(ui, /checkForVersionUpdate\(\{ manual: true \}\)/);
  assert.match(ui, /lastUpdateCheckedAt/);
  assert.match(ui, /registration\.update\(\)|swRegistration\.update\(\)/);
  // First-run + monthly reminder + update banner + manual check markup.
  const html = read('index.html');
  for (const id of [
    'installOverlay',
    'installBar',
    'updateBar',
    'installShowBtn',
    'updateNowBtn',
    'settingsCurrentVersion',
    'updateCheckStatus',
    'updateLastChecked',
    'checkUpdatesBtn',
    'settingsUpdateNowBtn'
  ]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /id="homeVersionBtn"[^>]*>GlycoBalance <span id="homeVersion">v/);
  assert.match(ui, /homeVersionEl\.textContent = `v\$\{APP_VERSION\}`/);
  assert.match(read('css/app.css'), /\.home-version\{[^}]*font-size:\.8em/);
  assert.match(html, /Check for updates/);
  assert.match(html, /every 15 minutes/);
});


test('update status pill: checking, up to date, update, calm retry', () => {
  assert.deepEqual(updatePillState({ currentVersion: '4.49.0', checking: true }),
    { tone: 'pending', action: 'none', text: 'Checking for updates…' });
  assert.deepEqual(updatePillState({ currentVersion: '4.49.0', lastCheck: { state: 'up-to-date' } }),
    { tone: 'synced', action: 'check', text: 'Up to date v4.49.0' });
  assert.deepEqual(updatePillState({
    currentVersion: '4.49.0',
    lastCheck: { state: 'update-available', remoteVersion: '4.50.0' }
  }), { tone: 'update', action: 'update', text: 'Update available v4.50.0 — tap' });
  assert.equal(updatePillState({ currentVersion: '4.49.0', lastCheck: { state: 'error' } }).action, 'check');
  const html = read('index.html');
  const ui = read('src/ui.js');
  assert.match(html, /id="updateStatusPill"/);
  assert.match(html, /id="updateStatusText">Checking for updates…/);
  assert.match(ui, /updateStatusPill.*applyVersionUpdate\(\)/s);
  assert.match(ui, /updateStatusPill.*checkForVersionUpdate\(\{ manual: true \}\)/s);
  // Startup check is immediate, retries once quietly, SW updatefound rechecks.
  assert.match(ui, /renderUpdateSettings\(\);\s*checkForVersionUpdate\(\);/);
  assert.match(ui, /retry < 1/);
  assert.match(ui, /addEventListener\('updatefound'/);
  assert.match(ui, /addEventListener\('pageshow'/);
});
