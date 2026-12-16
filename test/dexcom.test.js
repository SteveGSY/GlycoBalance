import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEXCOM_KDF_ITERATIONS,
  DEXCOM_STORAGE_KEY,
  ageText,
  buildDexcomShareBlock,
  cleanDexcomId,
  clearDexcomLogin,
  decryptDexcomLogin,
  dexcomBase,
  dexcomStatusText,
  encryptDexcomLogin,
  extractDexcomShareBlock,
  fetchLatestGlucose,
  isStaleReading,
  loadDexcomLogin,
  mgdlToMmol,
  normalizeDexcomRegion,
  parseDexcomTime,
  parseLatestReading,
  saveDexcomLogin,
  trendLabel,
  validateDexcomBundle
} from '../src/dexcom.js';
import { buildExport, defaultState, defaultSyncState, migrate } from '../src/state.js';
import { buildSyncShareMessage, parseSyncShareMessage } from '../src/familyshare.js';
import { buildLogSummary } from '../src/share.js';

const NOW = new Date(2026, 11, 15, 18, 12).getTime();
const LOGIN = { account: 'steve@example.com', password: 'dexcom-secret-pw', region: 'ous' };

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map
  };
}

test('dexcom: region defaults to UK/outside US', () => {
  assert.equal(normalizeDexcomRegion('us'), 'us');
  assert.equal(normalizeDexcomRegion('ous'), 'ous');
  assert.equal(normalizeDexcomRegion(undefined), 'ous');
  assert.equal(normalizeDexcomRegion('nonsense'), 'ous');
  assert.match(dexcomBase('ous'), /shareous1\.dexcom\.com/);
  assert.match(dexcomBase('us'), /share2\.dexcom\.com/);
});

test('dexcom: account/session IDs parse from quoted string or object', () => {
  assert.equal(cleanDexcomId('"abc-123"'), 'abc-123');
  assert.equal(cleanDexcomId('{"accountId":"abc-123"}'), 'abc-123');
  assert.equal(cleanDexcomId('{"sessionId":"sess-9"}'), 'sess-9');
  assert.equal(cleanDexcomId('plain-id'), 'plain-id');
  assert.equal(cleanDexcomId(''), '');
  assert.equal(cleanDexcomId(null), '');
});

test('dexcom: times, conversion and trend labels', () => {
  assert.equal(parseDexcomTime(`Date(${NOW})`), NOW);
  assert.equal(parseDexcomTime(`Date(${NOW}-0000)`), NOW);
  assert.equal(parseDexcomTime(''), null);
  assert.equal(parseDexcomTime('not a date'), null);
  assert.equal(mgdlToMmol(180).toFixed(1), '10.0');
  assert.equal(mgdlToMmol('x'), null);
  assert.equal(trendLabel('Flat'), 'steady →');
  assert.equal(trendLabel('DoubleDown'), 'falling fast ↓↓');
  assert.equal(trendLabel(4), 'steady →');
  assert.equal(trendLabel('Whatever'), 'trend unknown');
});

test('dexcom: latest reading normalises, ages and flags stale over 15 min', () => {
  const fresh = parseLatestReading(
    [{ WT: `Date(${NOW - 3 * 60000})`, Value: 115, Trend: 'FortyFiveUp' }],
    NOW
  );
  assert.equal(fresh.mmolText, '6.4');
  assert.equal(fresh.trendLabel, 'rising slowly ↗');
  assert.equal(fresh.stale, false);
  assert.match(dexcomStatusText(fresh, NOW), /Dexcom 6\.4 mmol\/L · rising slowly ↗ · \d{2}:\d{2} \(3 min ago\)/);

  const stale = parseLatestReading(
    [{ WT: `Date(${NOW - 20 * 60000})`, Value: 200, Trend: 'Flat' }],
    NOW
  );
  assert.equal(stale.stale, true);
  assert.equal(isStaleReading(stale, NOW), true);
  assert.match(dexcomStatusText(stale, NOW), /over 15 minutes old, check before using/);

  assert.equal(parseLatestReading([], NOW), null);
  assert.equal(parseLatestReading([{ Value: 0 }], NOW), null);
  assert.equal(parseLatestReading(null, NOW), null);
  assert.equal(ageText(0), 'just now');
  assert.equal(ageText(null), 'time unknown');
});

test('dexcom: login is remembered under its own key and disconnect wipes it', () => {
  const storage = memoryStorage();
  assert.equal(loadDexcomLogin(storage), null);
  assert.equal(saveDexcomLogin(LOGIN, storage), true);
  assert.deepEqual(loadDexcomLogin(storage), { ...LOGIN, shareLogin: false });
  // Its own key only — never the app state key.
  assert.deepEqual([...storage.map.keys()], [DEXCOM_STORAGE_KEY]);
  clearDexcomLogin(storage);
  assert.equal(loadDexcomLogin(storage), null);
  assert.equal(saveDexcomLogin({ account: '', password: '' }, storage), false);
});

test('dexcom: fetch signs in once per step and returns the reading', async () => {
  const calls = [];
  const replies = [
    '"account-1"',
    '"session-1"',
    JSON.stringify([{ WT: `Date(${Date.now() - 60000})`, Value: 126, Trend: 'Flat' }])
  ];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return { ok: true, status: 200, text: async () => replies[calls.length - 1] };
  };
  const reading = await fetchLatestGlucose(LOGIN, fetchImpl);
  assert.equal(reading.mmolText, '7.0');
  assert.equal(calls.length, 3);
  assert.match(calls[0].url, /shareous1\.dexcom\.com.*AuthenticatePublisherAccount$/);
  assert.equal(calls[0].body.accountName, LOGIN.account);
  assert.match(calls[1].url, /LoginPublisherAccountById$/);
  assert.equal(calls[1].body.accountId, 'account-1');
  assert.match(calls[2].url, /ReadPublisherLatestGlucoseValues$/);
  assert.equal(calls[2].body.sessionId, 'session-1');
  assert.equal(calls[2].body.maxCount, 1);
});

test('dexcom: a refused login fails once, without echoing credentials', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: false, status: 500, text: async () => 'AccountPasswordInvalid' };
  };
  await assert.rejects(
    () => fetchLatestGlucose(LOGIN, fetchImpl),
    (error) => {
      assert.equal(error.code, 'dexcom-auth');
      assert.match(error.message, /Check your login details are correct/);
      assert.match(error.message, /Manual glucose entry works/);
      assert.doesNotMatch(error.message, /dexcom-secret-pw|steve@example\.com/);
      return true;
    }
  );
  assert.equal(calls, 1);
});

test('dexcom: saved login never appears in backup, family share or summary', () => {
  const storage = memoryStorage();
  saveDexcomLogin(LOGIN, storage);

  // Backup export, even from a hostile/polluted state object.
  const state = defaultState();
  state.history = [{
    id: 'd1', type: 'dose', timestamp: NOW - 3600000, units: 6, bg: 9, carbs: 60, window: 'Tea'
  }];
  const hostile = {
    ...state,
    dexcom: { ...LOGIN },
    settings: { ...state.settings, dexcom: { ...LOGIN } }
  };
  const backup = JSON.stringify(buildExport(hostile));
  assert.doesNotMatch(backup, /dexcom-secret-pw|steve@example\.com/);

  // Importing such a backup drops the credentials in migration.
  const imported = migrate(JSON.parse(backup));
  assert.doesNotMatch(JSON.stringify(imported), /dexcom-secret-pw|steve@example\.com/);

  // Family sync share: settings are whitelisted, login cannot travel.
  const syncState = { ...defaultSyncState(), deviceId: 'dev_test1234' };
  const built = buildSyncShareMessage(
    state.history,
    { ...state.settings, dexcom: { ...LOGIN } },
    syncState,
    { now: NOW, full: true }
  );
  assert.ok(built.text);
  assert.doesNotMatch(built.text, /dexcom-secret-pw|steve@example\.com/);
  assert.doesNotMatch(JSON.stringify(built.payload), /dexcom-secret-pw|steve@example\.com/);

  // Readable summary likewise.
  const { text } = buildLogSummary(state.history, { now: NOW });
  assert.doesNotMatch(text, /dexcom-secret-pw|steve@example\.com/);
});

test('dexcom: UI is wired — calculator button, settings card, manual override', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  for (const id of [
    'dexcomFetchBtn', 'dexcomStatus', 'dexcomRegion', 'dexcomAccount',
    'dexcomPassword', 'dexcomConnectBtn', 'dexcomDisconnectBtn',
    'dexcomSettingsStatus'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }
  assert.match(html, /Connect Dexcom in Settings/);
  assert.match(ui, /dexcomLogin \? 'Get from Dexcom' : 'Connect Dexcom in Settings'/);
  assert.match(html, /only the main account \(the Google account that set family sync up\) can change or unlink/);
  assert.match(html, /Backups and exports never include the login/);
  // Manual glucose entry and steppers clear the Dexcom badge.
  assert.match(ui, /clearDexcomBadge\(\);[\s\S]{0,80}recalculate\(\)/);
  assert.match(ui, /bgStepDown.*clearDexcomBadge/);
  // Clear-all wipes the saved login too.
  assert.match(ui, /clearDexcomLogin\(\);\s*\n\s*dexcomLogin = null;/);
  // The password is never written into app state/settings.
  assert.doesNotMatch(ui, /state\.settings\.dexcom|state\.dexcom/);
});

test('dexcom share encryption: round-trip, no plaintext, wrong passphrase fails', async () => {
  const passphrase = 'family phrase for steve';
  const bundle = await encryptDexcomLogin(
    { ...LOGIN, shareLogin: true },
    passphrase
  );
  assert.equal(bundle.v, 1);
  assert.equal(bundle.kdf, 'PBKDF2-SHA256');
  assert.equal(bundle.iterations, DEXCOM_KDF_ITERATIONS);
  assert.ok(bundle.iterations >= 210000);
  assert.ok(validateDexcomBundle(bundle));
  const bundleText = JSON.stringify(bundle);
  assert.doesNotMatch(bundleText, /dexcom-secret-pw|steve@example\.com|family phrase/);

  const decrypted = await decryptDexcomLogin(bundle, passphrase);
  assert.deepEqual(decrypted, { ...LOGIN, shareLogin: false });

  await assert.rejects(
    () => decryptDexcomLogin(bundle, 'wrong passphrase here'),
    /did not unlock/
  );
  await assert.rejects(
    () => encryptDexcomLogin(LOGIN, 'short'),
    /at least 10 characters/
  );

  // Random salt/IV: encrypting twice gives different bundles.
  const again = await encryptDexcomLogin(LOGIN, passphrase);
  assert.notEqual(again.salt, bundle.salt);
  assert.notEqual(again.iv, bundle.iv);
  assert.notEqual(again.ciphertext, bundle.ciphertext);

  // Tampered or hostile bundles are rejected before decryption.
  assert.equal(validateDexcomBundle({ ...bundle, iterations: 1000 }), null);
  assert.equal(validateDexcomBundle({ ...bundle, extra: 'x' }), null);
  assert.equal(validateDexcomBundle(null), null);
});

test('dexcom share block: travels with a share, old parser still imports the log', async () => {
  const state = defaultState();
  state.history = [{
    id: 'd1', type: 'dose', timestamp: NOW - 3600000, units: 6, bg: 9, carbs: 60, window: 'Tea'
  }];
  const syncState = { ...defaultSyncState(), deviceId: 'dev_test1234' };
  const built = buildSyncShareMessage(state.history, state.settings, syncState, {
    now: NOW, full: true
  });
  const bundle = await encryptDexcomLogin(LOGIN, 'family phrase for steve');
  const message = `${built.text}\n\n${buildDexcomShareBlock(bundle)}`;

  // No plaintext credentials or passphrase anywhere in the message.
  assert.doesNotMatch(message, /dexcom-secret-pw|steve@example\.com|family phrase/);
  assert.match(message, /Dexcom login included \(encrypted\)/);

  // The sync parser (what older versions run) ignores the extra
  // block and still imports entries/settings — no crash, no rejection.
  const parsed = parseSyncShareMessage(message, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.entries.length, 1);

  // New versions extract the bundle for the preview tick box.
  const extracted = extractDexcomShareBlock(message);
  assert.deepEqual(extracted.bundle, bundle);
  assert.equal(extractDexcomShareBlock(built.text), null);
  assert.ok(extractDexcomShareBlock(`${built.text}\n--- GLYCOBALANCE DEXCOM LOGIN (ENCRYPTED) ---\njunk\n--- END DEXCOM LOGIN ---`).error);
});

test('dexcom share encryption UI: toggle, passphrase dialog, preview tick box', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  for (const id of [
    'dexcomShareToggle', 'syncDexcomReview', 'syncDexcomAccept',
    'passphraseDialog', 'passphraseInput', 'passphraseConfirmInput',
    'passphraseOk', 'passphraseSkip', 'passphraseCancel'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }
  assert.match(html, /Share Dexcom login with family \(encrypted, off by default\)/);
  assert.match(html, /passphrase is never stored/);
  assert.match(html, /Anyone with the message and the passphrase gets the full Dexcom account login/);
  assert.match(html, /Dexcom login included \(encrypted\)/);
  // Default off, passphrase asked at share time, decrypt before merge.
  assert.match(ui, /dexcomLogin\.shareLogin/);
  assert.match(ui, /promptPassphrase\(\{\s*\n\s*title: 'Encrypt Dexcom login for family\?'/);
  assert.match(ui, /promptPassphrase\(\{\s*\n\s*title: 'Unlock Dexcom login\?'/);
  // The passphrase is never persisted.
  assert.doesNotMatch(ui, /localStorage\.setItem\([^)]*passphrase/i);
  assert.doesNotMatch(ui, /saveDexcomLogin\([^)]*passphrase/);
});
