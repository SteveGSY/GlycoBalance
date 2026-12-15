import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLOUD_STORAGE_KEY,
  CloudToken,
  DriveClient,
  GOOGLE_SCOPE,
  b64urlEncode,
  buildCloudGlucosePlaintext,
  clearCloudState,
  cloudStatusText,
  createCloudFiles,
  decideCloudSettings,
  decryptCloudEnvelope,
  deriveMasterSecret,
  encryptCloudEnvelope,
  joinedCloudState,
  loadCloudState,
  newFamilySalt,
  normalizeCloudState,
  parseCloudEnvelopeText,
  passphraseStrength,
  previewCloudJoin,
  saveCloudState,
  syncCloudOnce,
  validateCloudMainPlaintext
} from '../src/cloudsync.js';
import { defaultState, defaultSyncState } from '../src/state.js';
import { sharedSettingsHash } from '../src/familyshare.js';

const NOW = Date.UTC(2026, 11, 15, 19, 0, 0);
const PASS = 'correct family passphrase';

function makeLocal({ entries = [], settings = null, glucose = null, dexcomLogin = null, deviceId = 'dev_phoneA' } = {}) {
  const base = defaultState();
  return {
    history: entries,
    settings: settings || base.settings,
    quickCarbs: base.quickCarbs,
    syncState: { ...defaultSyncState(), deviceId },
    glucose: glucose || { readings: [], smbg: [] },
    dexcomLogin
  };
}

const dose = (id, timestamp, units = 4) => ({
  id, type: 'dose', timestamp, updatedAt: timestamp, units, bg: 7.2, carbs: 40, window: 'Lunch'
});

class MockDrive {
  constructor() {
    this.files = new Map();
    this.counter = 0;
    this.onDownload = null;
  }
  async createFile(name, text) {
    const id = `file_${++this.counter}_abcdefgh`;
    this.files.set(id, { id, name, text, rev: 1, canEdit: true });
    return { id, name, headRevisionId: 'rev1', canEdit: true };
  }
  async getMeta(id) {
    const f = this.files.get(id);
    if (!f) { const e = new Error('not found'); e.code = 'not-found'; throw e; }
    return { id, name: f.name, headRevisionId: `rev${f.rev}`, canEdit: f.canEdit };
  }
  async downloadText(id) {
    const f = this.files.get(id);
    if (!f) { const e = new Error('not found'); e.code = 'not-found'; throw e; }
    const text = f.text;
    if (this.onDownload) {
      const hook = this.onDownload;
      this.onDownload = null;
      await hook(this, id);
    }
    return text;
  }
  async updateFile(id, text) {
    const f = this.files.get(id);
    if (!f) { const e = new Error('not found'); e.code = 'not-found'; throw e; }
    f.text = text;
    f.rev += 1;
    return { id, name: f.name, headRevisionId: `rev${f.rev}`, canEdit: true };
  }
}

const applyTo = (local) => (merged, info) => {
  local.history = merged.history;
  local.syncState.tombstones = merged.syncState.tombstones;
  if (merged.glucose) local.glucose = merged.glucose;
  if (info && info.dexcomLogin) local.receivedDexcom = info.dexcomLogin;
};

async function setupFamily({ aEntries = [], bEntries = [], aGlucose = null, dexcomLogin = null, includeDexcom = false } = {}) {
  const drive = new MockDrive();
  const a = makeLocal({ entries: aEntries, glucose: aGlucose, dexcomLogin, deviceId: 'dev_phoneA' });
  const aState = await createCloudFiles({ drive, passphrase: PASS, local: a, includeDexcom, now: NOW });
  const b = makeLocal({ entries: bEntries, deviceId: 'dev_phoneB' });
  const preview = await previewCloudJoin({ drive, mainFileId: aState.mainFileId, passphrase: PASS, now: NOW });
  const bState = joinedCloudState({
    mainFileId: aState.mainFileId,
    glucoseFileId: aState.glucoseFileId,
    envelope: preview.envelope,
    masterSecret: preview.masterSecret,
    canEdit: true,
    settingsBaseHash: preview.incoming.share.settingsHash,
    now: NOW
  });
  return { drive, a, aState, b, bState, preview };
}

test('cloud: passphrase strength rules', () => {
  assert.equal(passphraseStrength('short').ok, false);
  assert.equal(passphraseStrength('1234567890').ok, true);
  assert.match(passphraseStrength('four word family phrase').label, /Strong|Good/);
});

test('cloud: envelope round-trip, wrong passphrase, fresh salt and IV', async () => {
  const familySalt = newFamilySalt();
  const master = await deriveMasterSecret(PASS, familySalt);
  const wrong = await deriveMasterSecret('wrong family passphrase', familySalt);
  const plaintext = { v: 1, kind: 'main', secret: 'dose-data-here' };
  const one = await encryptCloudEnvelope({ kind: 'main', plaintext, masterSecret: master, familySalt, deviceId: 'dev_x', now: NOW });
  const two = await encryptCloudEnvelope({ kind: 'main', plaintext, masterSecret: master, familySalt, deviceId: 'dev_x', now: NOW });
  assert.notEqual(one.salt, two.salt);
  assert.notEqual(one.iv, two.iv);
  assert.notEqual(one.ciphertext, two.ciphertext);
  assert.equal(JSON.stringify(one).includes('dose-data-here'), false);
  assert.deepEqual(await decryptCloudEnvelope(one, master), plaintext);
  await assert.rejects(() => decryptCloudEnvelope(one, wrong), /did not unlock/);
  assert.throws(() => parseCloudEnvelopeText(JSON.stringify(one), 'glucose'), /not a GlycoBalance/);
  assert.throws(() => parseCloudEnvelopeText('not json', 'main'), /could not be read/);
});

test('cloud: create + join + sync merges entries once, dedupes, glucose follows', async () => {
  const reading = { timestamp: NOW - 5 * 60000, mgdl: 120 };
  const { drive, a, aState, b, bState, preview } = await setupFamily({
    aEntries: [dose('dose_a1', NOW - 3600000)],
    bEntries: [dose('dose_b1', NOW - 1800000, 2)],
    aGlucose: { readings: [reading], smbg: [] }
  });
  assert.equal(preview.incoming.share.entries.length, 1);
  const summary = await syncCloudOnce({
    drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 60000
  });
  assert.equal(summary.added, 1);
  assert.equal(b.history.length, 2);
  assert.equal(b.glucose.readings.length, 1);
  // A syncs back: gets B's entry, no duplicates on a second pass.
  await syncCloudOnce({ drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 120000 });
  assert.equal(a.history.length, 2);
  const again = await syncCloudOnce({
    drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 180000
  });
  assert.equal(again.added, 0);
  assert.equal(a.history.length, 2);
  assert.equal(aState.pending, false);
});

test('cloud: tombstones propagate and deleted entries stay deleted', async () => {
  const { drive, a, aState, b, bState } = await setupFamily({
    aEntries: [dose('dose_a1', NOW - 3600000)]
  });
  await syncCloudOnce({ drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 1000 });
  assert.equal(b.history.length, 1);
  a.history = [];
  a.syncState.tombstones = [{ id: 'dose_a1', updatedAt: NOW + 2000 }];
  await syncCloudOnce({ drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 3000 });
  await syncCloudOnce({ drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 4000 });
  assert.equal(b.history.length, 0);
});

test('cloud: settings changes wait for review and uploads preserve them', async () => {
  const { drive, a, aState, b, bState } = await setupFamily({});
  // B changes a ratio and syncs.
  b.settings = { ...b.settings, targetBg: 6.5 };
  await syncCloudOnce({ drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 1000 });
  // A syncs: entries merge, settings do NOT apply silently.
  const aTargetBefore = a.settings.targetBg;
  const summary = await syncCloudOnce({
    drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 2000
  });
  assert.equal(summary.settingsPending, true);
  assert.equal(a.settings.targetBg, aTargetBefore);
  assert.equal(aState.pendingSettings.settings.targetBg, 6.5);
  // A's upload preserved B's settings in the cloud file.
  const envelope = parseCloudEnvelopeText(drive.files.get(aState.mainFileId).text, 'main');
  const master = await deriveMasterSecret(PASS, envelope.familySalt);
  const plain = validateCloudMainPlaintext(await decryptCloudEnvelope(envelope, master), { now: NOW + 2000 });
  assert.equal(plain.share.settings.targetBg, 6.5);
  // Rejecting keeps local settings and does not re-prompt for the same hash.
  const localHash = sharedSettingsHash(a.settings, a.quickCarbs);
  aState.settingsRejectedHash = aState.pendingSettings.hash;
  aState.settingsRejectedLocalHash = localHash;
  aState.pendingSettings = null;
  const after = await syncCloudOnce({
    drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 3000
  });
  assert.equal(after.settingsPending, false);
  assert.equal(a.settings.targetBg, aTargetBefore);
});

test('cloud: settings decision table', () => {
  assert.equal(decideCloudSettings({ localHash: 'aaaaaaaa', incomingHash: 'aaaaaaaa', baseHash: 'bbbbbbbb' }).action, 'none');
  assert.equal(decideCloudSettings({ localHash: 'cccccccc', incomingHash: 'bbbbbbbb', baseHash: 'bbbbbbbb' }).action, 'upload-local');
  assert.equal(decideCloudSettings({ localHash: 'bbbbbbbb', incomingHash: 'cccccccc', baseHash: 'bbbbbbbb' }).action, 'review');
  assert.equal(decideCloudSettings({
    localHash: 'dddddddd', incomingHash: 'cccccccc', baseHash: 'bbbbbbbb',
    rejectedHash: 'cccccccc', rejectedLocalHash: 'dddddddd'
  }).action, 'rejected');
});

test('cloud: conflict revision check retries and merges both phones', async () => {
  const { drive, a, aState, b, bState } = await setupFamily({
    aEntries: [dose('dose_a1', NOW - 3600000)]
  });
  // While B is mid-sync, A logs and uploads a newer file.
  drive.onDownload = async () => {
    a.history = [...a.history, dose('dose_a2', NOW - 600000, 3)];
    await syncCloudOnce({ drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 1000 });
  };
  b.history = [dose('dose_b1', NOW - 300000, 1)];
  await syncCloudOnce({ drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 2000 });
  const ids = b.history.map((e) => e.id).sort();
  assert.deepEqual(ids, ['dose_a1', 'dose_a2', 'dose_b1']);
  // And the uploaded file contains all three for the next phone.
  await syncCloudOnce({ drive, cloudState: aState, getLocal: () => a, applyLocal: applyTo(a), now: NOW + 3000 });
  assert.equal(a.history.length, 3);
});

test('cloud: Dexcom login only when opted in, never plaintext, removal works', async () => {
  const login = { account: 'parent@example.com', password: 'dexcom-secret-pw', region: 'ous', shareLogin: false };
  // Off by default.
  const off = await setupFamily({ dexcomLogin: login, includeDexcom: false });
  const offText = off.drive.files.get(off.aState.mainFileId).text;
  assert.equal(offText.includes('dexcom-secret-pw'), false);
  assert.equal(off.preview.incoming.dexcom, null);
  // Opted in: encrypted in file, receiver gets it after merge.
  const on = await setupFamily({ dexcomLogin: login, includeDexcom: true });
  const onText = on.drive.files.get(on.aState.mainFileId).text;
  assert.equal(onText.includes('dexcom-secret-pw'), false);
  assert.equal(onText.includes('parent@example.com'), false);
  assert.equal(on.preview.incoming.dexcom.account, 'parent@example.com');
  await syncCloudOnce({ drive: on.drive, cloudState: on.bState, getLocal: () => on.b, applyLocal: applyTo(on.b), now: NOW + 1000 });
  assert.equal(on.b.receivedDexcom.password, 'dexcom-secret-pw');
  // Receiver never opted in, but its upload preserves the cloud copy.
  const preserved = await previewCloudJoin({ drive: on.drive, mainFileId: on.aState.mainFileId, passphrase: PASS, now: NOW + 2000 });
  assert.equal(preserved.incoming.dexcom.account, 'parent@example.com');
  // Owner switches it off: next upload removes it.
  on.aState.includeDexcom = false;
  on.aState.removeDexcom = true;
  await syncCloudOnce({ drive: on.drive, cloudState: on.aState, getLocal: () => on.a, applyLocal: applyTo(on.a), now: NOW + 3000 });
  const removed = await previewCloudJoin({ drive: on.drive, mainFileId: on.aState.mainFileId, passphrase: PASS, now: NOW + 4000 });
  assert.equal(removed.incoming.dexcom, null);
});

test('cloud: wrong passphrase at join merges nothing', async () => {
  const { drive, aState } = await setupFamily({ aEntries: [dose('dose_a1', NOW - 1000)] });
  await assert.rejects(
    () => previewCloudJoin({ drive, mainFileId: aState.mainFileId, passphrase: 'not the passphrase', now: NOW }),
    /did not unlock/
  );
});

test('cloud: view-only member receives but cannot upload', async () => {
  const { drive, aState, b, bState } = await setupFamily({
    aEntries: [dose('dose_a1', NOW - 1000)]
  });
  drive.files.get(aState.mainFileId).canEdit = false;
  drive.files.get(aState.glucoseFileId).canEdit = false;
  b.history = [dose('dose_b1', NOW - 500, 1)];
  const summary = await syncCloudOnce({
    drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 1000
  });
  assert.equal(summary.viewOnly, true);
  assert.equal(summary.uploaded, false);
  assert.equal(b.history.length, 2);
  assert.match(cloudStatusText({ ...bState, canEdit: false }, { signedIn: true }).text, /View-only/);
});

test('cloud: glucose merge dedupes by minute, caps at 90 days, markers stay local', async () => {
  const old = { timestamp: NOW - 100 * 24 * 3600000, mgdl: 100 };
  const fresh = { timestamp: NOW - 60000, mgdl: 110 };
  const plain = buildCloudGlucosePlaintext(
    { readings: [old, fresh], smbg: [], markers: [{ timestamp: NOW, units: 5, carbs: 40 }] },
    { now: NOW, deviceId: 'dev_x' }
  );
  assert.equal(plain.readings.length, 1);
  assert.equal('markers' in plain, false);
  const { drive, b, bState } = await setupFamily({
    aGlucose: { readings: [fresh, { ...fresh, mgdl: 111 }], smbg: [{ timestamp: NOW - 120000, mgdl: 90 }] }
  });
  await syncCloudOnce({ drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 1000 });
  assert.equal(b.glucose.readings.length, 1);
  assert.equal(b.glucose.smbg.length, 1);
});

test('cloud: state storage, disconnect wipe, token never persisted', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  const state = normalizeCloudState({
    enabled: true,
    role: 'owner',
    mainFileId: 'file_1_abcdefgh',
    familySalt: newFamilySalt(),
    masterKey: b64urlEncode(new Uint8Array(32).fill(7)),
    includeDexcom: false,
    token: 'should-never-persist',
    accessToken: 'also-not'
  });
  assert.equal(state.enabled, true);
  assert.equal(state.includeDexcom, false);
  saveCloudState(state, storage);
  const saved = store.get(CLOUD_STORAGE_KEY);
  assert.equal(saved.includes('should-never-persist'), false);
  assert.equal(loadCloudState(storage).enabled, true);
  const cleared = clearCloudState(storage);
  assert.equal(cleared.enabled, false);
  assert.equal(cleared.masterKey, null);
  assert.equal(loadCloudState(storage).enabled, false);
  // Polluted pending settings are re-canonicalised, not trusted.
  const polluted = normalizeCloudState({
    ...state,
    pendingSettings: { settings: { targetBg: 6, dexcom: { password: 'x' } }, hash: 'abcdef12', at: NOW }
  });
  assert.equal('dexcom' in polluted.pendingSettings.settings, false);
});

test('cloud: offline queue and token expiry status', () => {
  const token = new CloudToken();
  token.set('abc', 3600, NOW);
  assert.equal(token.get(NOW + 1000), 'abc');
  assert.equal(token.get(NOW + 3600 * 1000), null);
  token.clear();
  assert.equal(token.get(NOW), null);
  const enabled = { enabled: true, pending: true, pendingSettings: null, canEdit: true, lastSyncedAt: NOW };
  assert.match(cloudStatusText(enabled, { online: false }).text, /queued/);
  assert.match(cloudStatusText(enabled, { online: true, signedIn: false }).text, /Sign in again/);
  assert.match(cloudStatusText({ enabled: false }).text, /off/);
  assert.match(
    cloudStatusText({ ...enabled, pending: false }, { online: true, signedIn: true }).text,
    /Synced/
  );
});

test('cloud: Drive client auth/offline errors and request shape', async () => {
  const noToken = new DriveClient({ fetchImpl: async () => { throw new Error('x'); }, getToken: () => null });
  await assert.rejects(() => noToken.getMeta('file_1_abcdefgh'), /sign in again/);
  const unauthorized = new DriveClient({
    fetchImpl: async () => ({ status: 401, ok: false }),
    getToken: () => 'tok'
  });
  await assert.rejects(
    () => unauthorized.downloadText('file_1_abcdefgh'),
    (err) => err.code === 'auth'
  );
  const offline = new DriveClient({
    fetchImpl: async () => { throw new Error('down'); },
    getToken: () => 'tok'
  });
  await assert.rejects(
    () => offline.getMeta('file_1_abcdefgh'),
    (err) => err.code === 'offline' && /check file/.test(err.detail)
  );
  const calls = [];
  const okClient = new DriveClient({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return { status: 200, ok: true, json: async () => ({ id: 'file_9_abcdefgh', name: 'GlycoBalance family sync', headRevisionId: 'r1' }) };
    },
    getToken: () => 'tok'
  });
  const created = await okClient.createFile('GlycoBalance family sync', '{"ciphertext":"x"}');
  assert.equal(created.id, 'file_9_abcdefgh');
  // Two plain JSON requests, no multipart/related (v4.37.2).
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /drive\/v3\/files\?fields=/);
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(JSON.parse(calls[0].options.body).name, 'GlycoBalance family sync');
  assert.match(calls[1].url, /upload\/drive\/v3\/files\/file_9_abcdefgh\?uploadType=media/);
  assert.equal(calls[1].options.method, 'PATCH');
  for (const call of calls) {
    assert.equal(call.options.headers.Authorization, 'Bearer tok');
    assert.equal(call.options.credentials, 'omit');
    assert.equal(call.options.mode, 'cors');
  }
});

test('cloud: scope is drive.file only and UI/privacy are wired', () => {
  assert.equal(GOOGLE_SCOPE, 'https://www.googleapis.com/auth/drive.file');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of [
    'cloudSyncCard', 'cloudStatus', 'cloudSetupBtn', 'cloudJoinBtn',
    'cloudSyncNowBtn', 'cloudSignInBtn', 'cloudDexcomToggle',
    'cloudSettingsReview', 'cloudJoinPreview', 'cloudDisconnectBtn'
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /href="privacy\.html"/);
  const privacy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  assert.match(privacy, /drive\.file/);
  assert.match(privacy, /no analytics/i);
  assert.match(privacy, /not a medical device/);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /prompt: interactive \? '' : 'none'/);
  assert.match(ui, /window\.addEventListener\('online'/);
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /cloudsync\.js/);
  assert.match(sw, /privacy\.html/);
});

test('cloud: Drive client retries a transient network failure once', async () => {
  let attempts = 0;
  const flaky = new DriveClient({
    fetchImpl: async () => {
      attempts++;
      if (attempts === 1) throw new TypeError('Load failed');
      return { status: 200, ok: true, json: async () => ({ id: 'file_1_abcdefgh', name: 'x', headRevisionId: 'r1' }) };
    },
    getToken: () => 'tok',
    retryDelayMs: 0
  });
  const meta = await flaky.getMeta('file_1_abcdefgh');
  assert.equal(meta.id, 'file_1_abcdefgh');
  assert.equal(attempts, 2);
});

test('cloud: HTTP failure carries step and status diagnostic, no token', async () => {
  const failing = new DriveClient({
    fetchImpl: async () => ({
      status: 500, ok: false,
      clone() { return { json: async () => ({ error: { status: 'INTERNAL' } }) }; }
    }),
    getToken: () => 'secret-token-value',
    retryDelayMs: 0
  });
  await assert.rejects(
    () => failing.updateFile('file_1_abcdefgh', '{}'),
    (err) => err.code === 'http' && /upload file: HTTP 500 INTERNAL/.test(err.detail) &&
      !err.detail.includes('secret-token-value') && !err.message.includes('secret-token-value')
  );
});

test('cloud: setup resumes into created files instead of duplicating', async () => {
  const drive = new MockDrive();
  drive.findFilesByName = async (name) =>
    [...drive.files.values()].filter((f) => f.name === name)
      .map((f) => ({ id: f.id, name: f.name, modifiedTime: '2026-12-15T19:00:00Z' }));
  const local = makeLocal({ entries: [dose('dose_a1', NOW - 1000)] });
  let progress = null;
  const realCreate = drive.createFile.bind(drive);
  let failMain = true;
  drive.createFile = async (name, text) => {
    if (failMain && name === 'GlycoBalance family sync') {
      failMain = false;
      const err = new Error('Could not reach Google Drive.');
      err.code = 'offline';
      throw err;
    }
    return realCreate(name, text);
  };
  await assert.rejects(
    () => createCloudFiles({
      drive, passphrase: PASS, local, now: NOW,
      onProgress: (p) => { progress = p; }
    }),
    /Could not reach/
  );
  assert.ok(progress.glucoseFileId);
  assert.equal(progress.mainFileId, null);
  assert.equal(drive.files.size, 1);
  // Retry with the saved progress: glucose file reused, main created.
  const state = await createCloudFiles({
    drive, passphrase: PASS, local, now: NOW + 1000,
    resume: progress, onProgress: (p) => { progress = p; }
  });
  assert.equal(state.enabled, true);
  assert.equal(state.glucoseFileId, progress.glucoseFileId);
  assert.equal(drive.files.size, 2);
  // A further resume adopts by name and still creates nothing new.
  const again = await createCloudFiles({
    drive, passphrase: PASS, local, now: NOW + 2000,
    resume: { familySalt: progress.familySalt, glucoseFileId: null, mainFileId: null }
  });
  assert.equal(again.mainFileId, state.mainFileId);
  assert.equal(again.glucoseFileId, state.glucoseFileId);
  assert.equal(drive.files.size, 2);
});

test('cloud: Android Chrome/PWA compatible — standard APIs, no platform sniffing', () => {
  const cloud = readFileSync(new URL('../src/cloudsync.js', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  // Sync engine: no user-agent/platform branching at all.
  assert.doesNotMatch(cloud, /userAgent|navigator\.platform|iPhone|Android/);
  // GIS token client + Picker are the standard cross-platform web
  // flows (Android Chrome popup/tab and iOS Safari alike); Picker
  // gets an explicit origin, which embedded/Android contexts need.
  assert.match(ui, /initTokenClient/);
  assert.match(ui, /setOrigin\(window\.location\.origin\)/);
  assert.match(ui, /MULTISELECT_ENABLED/);
  // Drive calls are plain fetch with standard options only.
  assert.match(cloud, /credentials: 'omit'/);
  assert.doesNotMatch(cloud, /multipart\/related; boundary/);
  // Cloud card buttons are full-width with 48px link targets, fine
  // at Android widths (360px+) as well as iPhone widths.
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(css, /#cloudSyncCard \.btn-primary,[\s\S]*?width: 100%/);
  assert.match(css, /\.cloud-link-btn \{[\s\S]*?min-height: 48px/);
});

test('cloud: fresh setup adopts lone glucose file from a failed attempt', async () => {
  const drive = new MockDrive();
  drive.findFilesByName = async (name) =>
    [...drive.files.values()].filter((f) => f.name === name)
      .map((f) => ({ id: f.id, name: f.name, modifiedTime: '2026-12-15T19:00:00Z' }));
  const local = makeLocal({ entries: [dose('dose_a1', NOW - 1000)] });
  // Simulate v4.37.0 failure: glucose created server-side, main not,
  // no progress saved on the phone.
  const first = await createCloudFiles({ drive, passphrase: PASS, local, now: NOW });
  drive.files.delete(first.mainFileId);
  assert.equal(drive.files.size, 1);
  const retry = await createCloudFiles({ drive, passphrase: PASS, local, now: NOW + 1000 });
  assert.equal(retry.glucoseFileId, first.glucoseFileId);
  assert.equal(drive.files.size, 2);
});

test('cloud: fresh setup refuses to overwrite existing family files', async () => {
  const drive = new MockDrive();
  drive.findFilesByName = async (name) =>
    [...drive.files.values()].filter((f) => f.name === name)
      .map((f) => ({ id: f.id, name: f.name, modifiedTime: '2026-12-15T19:00:00Z' }));
  const local = makeLocal({});
  await createCloudFiles({ drive, passphrase: PASS, local, now: NOW });
  await assert.rejects(
    () => createCloudFiles({ drive, passphrase: 'a different passphrase', local, now: NOW + 1000 }),
    /already exist.*Nothing was overwritten/s
  );
  assert.equal(drive.files.size, 2);
  // Same passphrase re-setup adopts and overwrites its own files.
  const again = await createCloudFiles({ drive, passphrase: PASS, local, now: NOW + 2000 });
  assert.equal(again.enabled, true);
  assert.equal(drive.files.size, 2);
});
