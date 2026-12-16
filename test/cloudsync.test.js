import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLOUD_STORAGE_KEY,
  CLOUD_TOKEN_STORAGE_KEY,
  CloudToken,
  cloudTokenRenewalDelayMs,
  DriveClient,
  GOOGLE_SCOPE,
  b64urlEncode,
  buildCloudGlucosePlaintext,
  clearCloudState,
  cloudDexcomControl,
  cloudStatusText,
  dexcomForCloudUpload,
  createCloudFiles,
  decideCloudSettings,
  decideCloudStart,
  decryptCloudEnvelope,
  deriveMasterSecret,
  googleSignInErrorInfo,
  encryptCloudEnvelope,
  findExistingCloudFiles,
  joinedCloudState,
  loadCloudState,
  newFamilySalt,
  normalizeCloudState,
  parseCloudEnvelopeText,
  passphraseStrength,
  previewCloudJoin,
  runGoogleConnectionTest,
  saveCloudState,
  syncCloudOnce,
  tokenResponseGrantsDriveScope,
  validateCloudMainPlaintext,
  withCloudTimeout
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

async function setupFamily({ aEntries = [], bEntries = [], aGlucose = null, dexcomLogin = null } = {}) {
  const drive = new MockDrive();
  const a = makeLocal({ entries: aEntries, glucose: aGlucose, dexcomLogin, deviceId: 'dev_phoneA' });
  const aState = await createCloudFiles({ drive, passphrase: PASS, local: a, now: NOW });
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
  assert.throws(() => parseCloudEnvelopeText(JSON.stringify(one), 'glucose'), /not a Pipsteady/);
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

test('cloud: Dexcom opt-in included encrypted, only main account unlinks', async () => {
  const login = { account: 'parent@example.com', password: 'dexcom-secret-pw', region: 'ous', shareLogin: true };
  // Explicit opt-in: connected on the main account means it is in the
  // encrypted cloud file from setup, never plaintext.
  const fam = await setupFamily({ dexcomLogin: login });
  const text = fam.drive.files.get(fam.aState.mainFileId).text;
  assert.equal(text.includes('dexcom-secret-pw'), false);
  assert.equal(text.includes('parent@example.com'), false);
  assert.equal(fam.preview.incoming.dexcom.account, 'parent@example.com');
  assert.equal(fam.aState.role, 'owner');
  assert.equal(fam.bState.role, 'member');
  // Joined phone receives it automatically on sync.
  await syncCloudOnce({ drive: fam.drive, cloudState: fam.bState, getLocal: () => fam.b, applyLocal: applyTo(fam.b), now: NOW + 1000 });
  assert.equal(fam.b.receivedDexcom.password, 'dexcom-secret-pw');
  // Joined phone cannot remove or overwrite: local change + remove
  // flag are both ignored by the sync-layer guard.
  fam.b.dexcomLogin = { account: 'other@example.com', password: 'other-pw', region: 'us' };
  fam.bState.removeDexcom = true;
  await syncCloudOnce({ drive: fam.drive, cloudState: fam.bState, getLocal: () => fam.b, applyLocal: applyTo(fam.b), now: NOW + 2000 });
  const preserved = await previewCloudJoin({ drive: fam.drive, mainFileId: fam.aState.mainFileId, passphrase: PASS, now: NOW + 3000 });
  assert.equal(preserved.incoming.dexcom.account, 'parent@example.com');
  // Main account disconnect removes it on next sync.
  fam.a.dexcomLogin = null;
  fam.aState.removeDexcom = true;
  await syncCloudOnce({ drive: fam.drive, cloudState: fam.aState, getLocal: () => fam.a, applyLocal: applyTo(fam.a), now: NOW + 4000 });
  const removed = await previewCloudJoin({ drive: fam.drive, mainFileId: fam.aState.mainFileId, passphrase: PASS, now: NOW + 5000 });
  assert.equal(removed.incoming.dexcom, null);
  // Existing file without a Dexcom copy gains it next owner sync.
  fam.a.dexcomLogin = login;
  fam.aState.removeDexcom = false;
  await syncCloudOnce({ drive: fam.drive, cloudState: fam.aState, getLocal: () => fam.a, applyLocal: applyTo(fam.a), now: NOW + 6000 });
  const regained = await previewCloudJoin({ drive: fam.drive, mainFileId: fam.aState.mainFileId, passphrase: PASS, now: NOW + 7000 });
  assert.equal(regained.incoming.dexcom.account, 'parent@example.com');
});

test('cloud: Dexcom control — owner, joined, same-account, unknown', async () => {
  assert.equal(cloudDexcomControl({ enabled: false }).canUnlink, true);
  assert.equal(cloudDexcomControl({ enabled: true, role: 'owner' }).canUnlink, true);
  const member = cloudDexcomControl({ enabled: true, role: 'member' });
  assert.equal(member.canUnlink, false);
  assert.match(member.reason, /Only the main account can unlink Dexcom/);
  const unknown = cloudDexcomControl({ enabled: true, role: null });
  assert.equal(unknown.canUnlink, false);
  assert.match(unknown.reason, /Sync now/);
  // Upload guard matrix.
  const local = { account: 'a@x', password: 'p', shareLogin: true };
  const incoming = { account: 'b@x', password: 'q' };
  assert.equal(dexcomForCloudUpload({
    cloudState: { enabled: true, role: 'owner' }, localLogin: local, incomingLogin: incoming
  }), local);
  assert.equal(dexcomForCloudUpload({
    cloudState: { enabled: true, role: 'member', removeDexcom: true },
    localLogin: local, incomingLogin: incoming
  }), incoming);
  assert.equal(dexcomForCloudUpload({
    cloudState: { enabled: true, role: null }, localLogin: local, incomingLogin: null
  }), null);
  assert.equal(dexcomForCloudUpload({
    cloudState: { enabled: true, role: 'owner', removeDexcom: true },
    localLogin: null, incomingLogin: incoming
  }), null);
  // Same Google account on a second device: ownedByMe at join makes
  // it the main account there too; a sync also upgrades the role.
  const fam = await setupFamily({});
  const joinedAsOwner = joinedCloudState({
    mainFileId: fam.aState.mainFileId, glucoseFileId: fam.aState.glucoseFileId,
    envelope: fam.preview.envelope, masterSecret: fam.preview.masterSecret,
    canEdit: true, ownedByMe: true,
    settingsBaseHash: fam.preview.incoming.share.settingsHash, now: NOW
  });
  assert.equal(joinedAsOwner.role, 'owner');
  fam.drive.files.get(fam.aState.mainFileId).ownedByMe = true;
  const origGetMeta = fam.drive.getMeta.bind(fam.drive);
  fam.drive.getMeta = async (id) => ({ ...(await origGetMeta(id)), ownedByMe: true });
  fam.bState.role = null;
  await syncCloudOnce({ drive: fam.drive, cloudState: fam.bState, getLocal: () => fam.b, applyLocal: applyTo(fam.b), now: NOW + 1000 });
  assert.equal(fam.bState.role, 'owner');
  // Explicit non-ownership downgrades a stale owner role.
  fam.drive.getMeta = async (id) => ({ ...(await origGetMeta(id)), ownedByMe: false });
  await syncCloudOnce({ drive: fam.drive, cloudState: fam.bState, getLocal: () => fam.b, applyLocal: applyTo(fam.b), now: NOW + 2000 });
  assert.equal(fam.bState.role, 'member');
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
  assert.equal(state.includeDexcom, true); // forced on when cloud sync is on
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
  assert.match(cloudStatusText(enabled, { online: true, signedIn: false }).text, /sign in again/);
  assert.match(cloudStatusText({ enabled: false }).text, /off/);
  assert.match(
    cloudStatusText({ ...enabled, pending: false }, { online: true, signedIn: true }).text,
    /Synced/
  );
});

test('cloud: Drive client auth/offline errors and request shape', async () => {
  const noToken = new DriveClient({ fetchImpl: async () => { throw new Error('x'); }, getToken: () => null });
  await assert.rejects(
    () => noToken.getMeta('file_1_abcdefgh'),
    (err) => err.code === 'auth-missing' && /not signed in/.test(err.message) && !/token/i.test(err.message)
  );
  const unauthorized = new DriveClient({
    fetchImpl: async () => ({ status: 401, ok: false }),
    getToken: () => 'tok'
  });
  await assert.rejects(
    () => unauthorized.downloadText('file_1_abcdefgh'),
    (err) => err.code === 'auth-expired' && /expired/.test(err.message)
  );
  const offline = new DriveClient({
    fetchImpl: async () => { throw new Error('down'); },
    getToken: () => 'tok',
    retryDelayMs: 0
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
    // Plainest possible request shape (like the working Dexcom
    // fetch): no explicit mode/credentials/cache for Safari.
    assert.equal('credentials' in call.options, false);
    assert.equal('mode' in call.options, false);
    assert.equal('cache' in call.options, false);
    assert.equal(call.url.includes('key='), false, 'API key never sent to Drive');
  }
});

test('cloud: scope is drive.file only and UI/privacy are wired', () => {
  assert.equal(GOOGLE_SCOPE, 'https://www.googleapis.com/auth/drive.file');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of [
    'cloudSyncCard', 'cloudStatus', 'cloudSetupBtn', 'cloudJoinBtn',
    'cloudSyncNowBtn', 'cloudSignInBtn', 'cloudInvitePanel',
    'cloudSettingsReview', 'cloudJoinPreview', 'cloudDisconnectBtn',
    'cloudErrorBanner', 'cloudErrorText', 'cloudErrorDismissBtn',
    'cloudTestBtn', 'cloudTestResults', 'cloudTestClearBtn', 'cloudProgress'
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /href="privacy\.html"/);
  const privacy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  assert.match(privacy, /drive\.file/);
  assert.match(privacy, /no analytics/i);
  assert.match(privacy, /not a medical device/);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /prompt: selectAccount \? 'select_account'/);
  assert.match(ui, /preloadGoogleSignIn\(\)/);
  assert.match(privacy, /Test Google connection/);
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
    if (failMain && name === 'Pipsteady family sync') {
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
  assert.equal(progress.glucoseFileId, null);
  assert.equal(progress.mainFileId, null);
  assert.equal(drive.files.size, 0);
  // Retry with the saved progress: the one sync file is created.
  const state = await createCloudFiles({
    drive, passphrase: PASS, local, now: NOW + 1000,
    resume: progress, onProgress: (p) => { progress = p; }
  });
  assert.equal(state.enabled, true);
  assert.equal(state.glucoseFileId, progress.glucoseFileId);
  assert.equal(drive.files.size, 1);
  // A further resume adopts by name and still creates nothing new.
  const again = await createCloudFiles({
    drive, passphrase: PASS, local, now: NOW + 2000,
    resume: { familySalt: progress.familySalt, glucoseFileId: null, mainFileId: null }
  });
  assert.equal(again.mainFileId, state.mainFileId);
  assert.equal(again.glucoseFileId, null);
  assert.equal(drive.files.size, 1);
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
  // Drive calls are plain fetch/XHR with standard options only.
  assert.match(cloud, /XMLHttpRequest/);
  assert.doesNotMatch(cloud, /cache: 'no-store'/);
  assert.doesNotMatch(cloud, /multipart\/related; boundary/);
  // Cloud card buttons are full-width with 48px link targets, fine
  // at Android widths (360px+) as well as iPhone widths.
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(css, /#cloudSyncCard \.btn-primary,[\s\S]*?width: 100%/);
  assert.match(css, /\.cloud-link-btn \{[\s\S]*?min-height: 48px/);
});

test('cloud: fresh setup folds a lone legacy glucose file into one sync file', async () => {
  const drive = new MockDrive();
  drive.findFilesByName = async (name) =>
    [...drive.files.values()].filter((f) => f.name === name)
      .map((f) => ({ id: f.id, name: f.name, modifiedTime: '2026-12-15T19:00:00Z' }));
  const reading = { timestamp: NOW - 60000, mgdl: 123 };
  const local = makeLocal({ entries: [dose('dose_a1', NOW - 1000)], glucose: { readings: [reading], smbg: [] } });
  const familySalt = newFamilySalt();
  const master = await deriveMasterSecret(PASS, familySalt);
  const legacy = await encryptCloudEnvelope({
    kind: 'glucose',
    plaintext: buildCloudGlucosePlaintext(local.glucose, { now: NOW, deviceId: 'dev_old' }),
    masterSecret: master, familySalt, deviceId: 'dev_old', now: NOW
  });
  const legacyFile = await drive.createFile('GlycoBalance glucose history', JSON.stringify(legacy));
  const retry = await createCloudFiles({ drive, passphrase: PASS, local: makeLocal({}), now: NOW + 1000 });
  assert.equal(retry.glucoseFileId, legacyFile.id);
  assert.equal(drive.files.size, 2); // legacy kept for older phones; no new glucose file
  const preview = await previewCloudJoin({ drive, mainFileId: retry.mainFileId, passphrase: PASS, now: NOW + 1000 });
  assert.equal(preview.incoming.glucose.readings.length, 1);
});

test('cloud: existing two-file family migrates glucose into the one file', async () => {
  const { drive, aState, b, bState } = await setupFamily({});
  assert.equal(drive.files.size, 1);
  assert.equal([...drive.files.values()][0].name, 'Pipsteady family sync');
  const reading = { timestamp: NOW - 120000, mgdl: 140 };
  const master = await deriveMasterSecret(PASS, aState.familySalt);
  const legacy = await encryptCloudEnvelope({
    kind: 'glucose',
    plaintext: buildCloudGlucosePlaintext({ readings: [reading], smbg: [] }, { now: NOW, deviceId: 'dev_old' }),
    masterSecret: master, familySalt: aState.familySalt, deviceId: 'dev_old', now: NOW
  });
  const legacyFile = await drive.createFile('GlycoBalance glucose history', JSON.stringify(legacy));
  bState.glucoseFileId = legacyFile.id;
  await syncCloudOnce({ drive, cloudState: bState, getLocal: () => b, applyLocal: applyTo(b), now: NOW + 1000 });
  assert.equal(b.glucose.readings.length, 1);
  const preview = await previewCloudJoin({ drive, mainFileId: aState.mainFileId, passphrase: PASS, now: NOW + 1000 });
  assert.equal(preview.incoming.glucose.readings.length, 1);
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
    /already exists.*Nothing was overwritten/s
  );
  assert.equal(drive.files.size, 1);
  // Same passphrase re-setup adopts and overwrites its own files.
  const again = await createCloudFiles({ drive, passphrase: PASS, local, now: NOW + 2000 });
  assert.equal(again.enabled, true);
  assert.equal(drive.files.size, 1);
});

test('cloud: sign-in failures are distinct, plain, one next tap, no settings advice', () => {
  const cancelled = googleSignInErrorInfo('popup_closed', { interactive: true });
  const needed = googleSignInErrorInfo('popup_closed', { interactive: false });
  const blocked = googleSignInErrorInfo('popup_failed_to_open');
  const denied = googleSignInErrorInfo('access_denied');
  const scope = googleSignInErrorInfo('scope_missing');
  const load = googleSignInErrorInfo('script_load');
  assert.equal(cancelled.code, 'signin-cancelled');
  assert.match(cancelled.message, /closed before it finished.*nothing changed.*Tap/s);
  assert.equal(needed.code, 'signin-needed');
  assert.equal(blocked.code, 'signin-popup-blocked');
  assert.equal(denied.code, 'signin-denied');
  assert.equal(scope.code, 'signin-scope');
  assert.match(scope.message, /Drive permission was not granted.*Tap/s);
  assert.equal(load.code, 'signin-load');
  assert.match(load.message, /Test Google connection/);
  const codes = new Set([cancelled, needed, blocked, denied, scope, load].map((i) => i.code));
  assert.equal(codes.size, 6);
  for (const info of [cancelled, needed, blocked, denied, scope, load]) {
    assert.doesNotMatch(info.message, /token|scope|diagnostic|content blocker|VPN|pop-ups|turn off|disable/i);
  }
  // No user-facing settings-change advice anywhere in sync code/UI.
  for (const file of ['../src/cloudsync.js', '../src/ui.js', '../index.html']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /content blocker|turn off any|Allow pop-ups|disable.*Private Relay/i, file);
  }
  // Scope grant check: present-without-drive.file fails, absent is unknown.
  assert.equal(tokenResponseGrantsDriveScope({ scope: GOOGLE_SCOPE }), true);
  assert.equal(tokenResponseGrantsDriveScope({ scope: 'openid email' }), false);
  assert.equal(tokenResponseGrantsDriveScope({}), true);
  assert.equal(tokenResponseGrantsDriveScope(null), true);
});

test('cloud: Drive fetch failure falls back to XHR; both failing is plain offline', async () => {
  const xhrCalls = [];
  const makeXhr = (status, body) => () => ({
    headers: {},
    open(method, url) { this.method = method; this.url = url; },
    setRequestHeader(name, value) { this.headers[name] = value; },
    send(sentBody) {
      xhrCalls.push({ method: this.method, url: this.url, headers: this.headers, body: sentBody });
      this.status = status;
      this.responseText = body;
      this.onload();
    }
  });
  const client = new DriveClient({
    fetchImpl: async () => { throw new TypeError('Load failed'); },
    xhrImpl: makeXhr(200, JSON.stringify({ id: 'file_1_abcdefgh', name: 'x', headRevisionId: 'r1' })),
    getToken: () => 'tok',
    retryDelayMs: 0
  });
  const meta = await client.getMeta('file_1_abcdefgh');
  assert.equal(meta.id, 'file_1_abcdefgh');
  assert.equal(client.lastTransport, 'xhr');
  assert.equal(xhrCalls[0].headers.Authorization, 'Bearer tok');

  const dead = new DriveClient({
    fetchImpl: async () => { throw new TypeError('Load failed'); },
    xhrImpl: () => ({
      open() {}, setRequestHeader() {},
      send() { this.onerror(); }
    }),
    getToken: () => 'tok',
    retryDelayMs: 0
  });
  await assert.rejects(
    () => dead.findFilesByName('GlycoBalance family sync'),
    (err) => err.code === 'offline' &&
      /Could not reach Google Drive/.test(err.message) &&
      /nothing was lost/.test(err.message) &&
      /Test Google connection/.test(err.message) &&
      !/blocker|VPN/i.test(err.message) &&
      /find sync files: TypeError via fetch\+xhr/.test(err.detail)
  );
});

test('cloud: Drive HTTP errors map distinctly; transient 503 retries automatically', async () => {
  const httpClient = (status, reason) => new DriveClient({
    fetchImpl: async () => ({
      status, ok: false,
      clone() { return { json: async () => ({ error: { errors: [{ reason }] } }) }; }
    }),
    getToken: () => 'tok',
    retryDelayMs: 0
  });
  await assert.rejects(() => httpClient(403, 'insufficientPermissions').listTiny(),
    (err) => err.code === 'scope' && /Drive permission was not granted/.test(err.message));
  await assert.rejects(() => httpClient(403, 'accessNotConfigured').listTiny(),
    (err) => err.code === 'api-disabled' && /not on this phone/.test(err.message));
  await assert.rejects(() => httpClient(403, 'storageQuotaExceeded').listTiny(),
    (err) => err.code === 'quota' && /Drive is full/.test(err.message));
  await assert.rejects(() => httpClient(403, 'userRateLimitExceeded').listTiny(),
    (err) => err.code === 'rate-limit');
  await assert.rejects(() => httpClient(404, 'notFound').getMeta('file_1_abcdefgh'),
    (err) => err.code === 'not-found');

  let attempts = 0;
  const flaky = new DriveClient({
    fetchImpl: async () => {
      attempts++;
      if (attempts === 1) {
        return { status: 503, ok: false, clone() { return { json: async () => ({}) }; } };
      }
      return { status: 200, ok: true, json: async () => ({ files: [] }) };
    },
    getToken: () => 'tok',
    retryDelayMs: 0
  });
  assert.equal(await flaky.listTiny(), 0);
  assert.equal(attempts, 2);
});

function mockTestDrive(overrides = {}) {
  const drive = {
    lastTransport: 'fetch',
    deleted: [],
    createdText: null,
    async listTiny() { return 2; },
    async getAbout() { return { usagePercent: 41 }; },
    async createFile(name, text) {
      this.createdText = text;
      return { id: 'testfile_abcdefgh', name };
    },
    async downloadText() { return this.createdText; },
    async deleteFile(id) { this.deleted.push(id); return true; },
    ...overrides
  };
  return drive;
}

test('cloud: connection test steps all pass and clean up the test file', async () => {
  const drive = mockTestDrive();
  const seen = [];
  const result = await runGoogleConnectionTest({
    loadGis: async () => {},
    requestToken: async () => 'tok',
    drive,
    onStep: (steps) => seen.push(steps.length),
    now: NOW
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.steps.map((s) => s.id),
    ['gis', 'token', 'list', 'about', 'create', 'download', 'delete']);
  assert.ok(result.steps.every((s) => s.status === 'ok'));
  assert.deepEqual(drive.deleted, ['testfile_abcdefgh']);
  assert.ok(seen.length >= 7, 'progress reported per step');
  for (const step of result.steps) {
    assert.doesNotMatch(step.detail, /tok|testfile_abcdefgh|@/);
  }
});

test('cloud: connection test identifies GIS-blocked vs denied vs Drive-down, always cleans up', async () => {
  // GIS script blocked: token and Drive steps skip, nothing created.
  const gisFail = await runGoogleConnectionTest({
    loadGis: async () => {
      const info = googleSignInErrorInfo('script_load');
      const e = new Error(info.message); e.code = info.code; e.detail = info.detail; throw e;
    },
    requestToken: async () => 'tok',
    drive: mockTestDrive()
  });
  assert.equal(gisFail.ok, false);
  assert.equal(gisFail.steps[0].status, 'fail');
  assert.match(gisFail.steps[0].detail, /could not load/);
  assert.ok(gisFail.steps.slice(1).every((s) => s.status === 'skip'));

  // Sign-in denied: Drive steps skip with the denied message shown.
  const denied = await runGoogleConnectionTest({
    loadGis: async () => {},
    requestToken: async () => {
      const info = googleSignInErrorInfo('access_denied');
      const e = new Error(info.message); e.code = info.code; e.detail = info.detail; throw e;
    },
    drive: mockTestDrive()
  });
  assert.match(denied.steps[1].detail, /permission was not granted/);
  assert.equal(denied.steps[2].status, 'skip');

  // Download fails after create: delete still runs.
  const drive = mockTestDrive({
    async downloadText() {
      const e = new Error('Could not reach Google Drive from this phone.');
      e.code = 'offline'; e.detail = 'download file: TypeError via fetch+xhr';
      throw e;
    }
  });
  const downFail = await runGoogleConnectionTest({
    loadGis: async () => {}, requestToken: async () => 'tok', drive
  });
  assert.equal(downFail.steps.find((s) => s.id === 'download').status, 'fail');
  assert.equal(downFail.steps.find((s) => s.id === 'delete').status, 'ok');
  assert.deepEqual(drive.deleted, ['testfile_abcdefgh']);

  // Create fails halfway with a file ID: cleanup still deletes it.
  const partial = mockTestDrive({
    async createFile() {
      const e = new Error('Could not reach Google Drive from this phone.');
      e.code = 'offline'; e.fileId = 'partial_abcdefgh';
      throw e;
    }
  });
  const partialResult = await runGoogleConnectionTest({
    loadGis: async () => {}, requestToken: async () => 'tok', drive: partial
  });
  assert.equal(partialResult.steps.find((s) => s.id === 'create').status, 'fail');
  assert.deepEqual(partial.deleted, ['partial_abcdefgh']);

  // Delete fails: plain message naming the file, safe to delete.
  const stuck = mockTestDrive({
    async deleteFile() { throw new Error('Could not reach Google Drive from this phone.'); }
  });
  const stuckResult = await runGoogleConnectionTest({
    loadGis: async () => {}, requestToken: async () => 'tok', drive: stuck
  });
  const deleteStep = stuckResult.steps.find((s) => s.id === 'delete');
  assert.equal(deleteStep.status, 'fail');
  assert.match(deleteStep.detail, /safe to delete/);
});

test('cloud: persistent banner, preload, synchronous token, setup avoids Picker', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // Banner + dismiss + test button wired; errors go through setCloudError.
  assert.match(html, /id="cloudErrorBanner"[^>]*role="alert"/);
  assert.match(ui, /cloudErrorDismissBtn/);
  assert.match(ui, /function setCloudError/);
  assert.doesNotMatch(ui, /toast\(cloudError/);
  assert.doesNotMatch(ui, /toast\(info\.message/);
  // GIS preloads on Sync tab; token request is not async so the
  // popup starts synchronously inside the tap gesture.
  assert.match(ui, /tab === 'sync'.*preloadGoogleSignIn\(\)/s);
  assert.match(ui, /^function requestGoogleToken/m);
  assert.doesNotMatch(ui, /async function requestGoogleToken/);
  // GIS script load retries and is not cached on failure.
  assert.match(ui, /attempt < 3/);
  assert.match(ui, /delete googleScriptPromises\[src\]/);
  // Owner setup never touches the Picker / api.js (Join only).
  const setup = ui.slice(ui.indexOf('async function setupCloudSync'),
    ui.indexOf('async function pickDriveFiles'));
  assert.doesNotMatch(setup, /pickDriveFiles\(|apis\.google\.com/);
  assert.match(ui, /apis\.google\.com\/js\/api\.js/);
  // Guided progress for setup and join.
  assert.match(ui, /step 1 of 3: sign in with Google/);
  assert.match(ui, /step 3 of 3: creating “Pipsteady family sync”/);
  assert.match(ui, /step 1 of 3: sign in and check for the family sync file/);
  // Dexcom disconnect only wipes the Dexcom login.
  const disconnect = ui.slice(ui.indexOf('function disconnectDexcom'),
    ui.indexOf('function onDexcomShareToggle'));
  assert.doesNotMatch(disconnect, /clearCloudState|clearGlucoseHistory/);
});


test('existing sync files steer to join, never silent new setup', async () => {
  const drive = {
    async findFilesByName(name) {
      if (name.includes('family')) return [
        { id: 'old-main', name, modifiedTime: '2026-12-14T00:00:00Z' },
        { id: 'new-main', name, modifiedTime: '2026-12-15T00:00:00Z' }
      ];
      return [{ id: 'glucose-1', name, modifiedTime: '2026-12-15T00:00:00Z' }];
    }
  };
  const existing = await findExistingCloudFiles(drive);
  assert.equal(existing.found, true);
  assert.equal(existing.main.id, 'new-main');
  assert.equal(existing.glucose.id, 'glucose-1');
  assert.equal(decideCloudStart({ existing, intent: 'setup' }), 'join-found');
  assert.equal(decideCloudStart({ existing, intent: 'join' }), 'join-found');
  assert.equal(decideCloudStart({ existing, intent: 'setup', forceNew: true }), 'create-new');
  const none = { found: false, main: null, glucose: null };
  assert.equal(decideCloudStart({ existing: none, intent: 'join' }), 'picker-join');
  assert.equal(decideCloudStart({ existing: none, intent: 'setup' }), 'create');
});

test('cloud timeout rejects plainly instead of hanging ghosted', async () => {
  await assert.rejects(
    withCloudTimeout(new Promise(() => {}), 20, 'Picker did not finish.', 'picker-timeout'),
    (error) => error.code === 'picker-timeout' && /did not finish/.test(error.message));
  assert.equal(await withCloudTimeout(Promise.resolve(7), 1000, 'x'), 7);
});

test('join checks existing files before picker and picker cannot ghost', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const join = ui.slice(ui.indexOf('async function joinCloudSync'));
  assert.ok(join.indexOf('checkExistingCloudFiles') < join.indexOf('pickDriveFiles({ multi: false })'));
  assert.match(ui, /cleanupPickerOverlay/);
  assert.match(ui, /picker-dialog-bg/);
  assert.match(ui, /setOwnedByMe\(false\)/);
  assert.match(ui, /setOwnedByMe\(true\)/);
  assert.match(ui, /preloadGooglePicker/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /cloudFoundPanel/);
  assert.match(html, /Join this family sync/);
  assert.match(html, /Start a new family instead/);
});

test('cloud token: persists until expiry only when sync enabled, wipes cleanly', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  // Not enabled: never persisted (e.g. connection test only).
  const off = new CloudToken(storage, { persist: false });
  off.set('tok-off', 3600, NOW);
  assert.equal(store.has(CLOUD_TOKEN_STORAGE_KEY), false);
  // Enabled: survives a reopen (new instance) within the hour.
  const on = new CloudToken(storage, { persist: true, now: NOW });
  on.set('tok-on', 3600, NOW);
  assert.equal(store.has(CLOUD_TOKEN_STORAGE_KEY), true);
  const reopened = new CloudToken(storage, { persist: true, now: NOW });
  assert.equal(reopened.get(NOW + 30 * 60 * 1000), 'tok-on');
  // Renewal is due ~10 minutes before the (30s-early) expiry.
  assert.equal(cloudTokenRenewalDelayMs(reopened, NOW), (3600 - 30 - 600) * 1000);
  assert.equal(cloudTokenRenewalDelayMs(reopened, NOW + 3600 * 1000), null);
  // Expiry wipes the stored copy.
  assert.equal(reopened.get(NOW + 3600 * 1000), null);
  assert.equal(store.has(CLOUD_TOKEN_STORAGE_KEY), false);
  // Disconnect/clear paths wipe it.
  on.set('tok-again', 3600, NOW);
  on.setPersistEnabled(false);
  assert.equal(store.has(CLOUD_TOKEN_STORAGE_KEY), false);
  on.setPersistEnabled(true);
  on.clear();
  assert.equal(store.has(CLOUD_TOKEN_STORAGE_KEY), false);
  assert.equal(on.get(NOW), null);
  // Corrupt/expired stored values are dropped, never trusted.
  store.set(CLOUD_TOKEN_STORAGE_KEY, '{"value":"x","expiresAt":1}');
  assert.equal(new CloudToken(storage, { persist: true, now: NOW }).get(NOW), null);
  assert.equal(store.has(CLOUD_TOKEN_STORAGE_KEY), false);
  store.set(CLOUD_TOKEN_STORAGE_KEY, 'not json');
  assert.equal(new CloudToken(storage, { persist: true, now: NOW }).get(NOW), null);
});

test('cloud token: never in cloud state, shares or backups', () => {
  const state = normalizeCloudState({
    enabled: true, mainFileId: 'file_1_abcdefgh', glucoseFileId: 'file_2_abcdefgh',
    masterKey: 'a2V5', familySalt: 'c2FsdA', token: 'tok-secret', accessToken: 'tok-secret'
  });
  assert.equal(JSON.stringify(state).includes('tok-secret'), false);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  // Token storage key is only touched via CloudToken, never exported.
  assert.equal(ui.includes('glycobalance_google_token_v1'), false);
});

test('forced sync triggers: open, foreground, online, update (v4.42.0)', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /force sync at every open and every update/);
  assert.match(ui, /forceCloudSync\(postUpdateSync \? 'update' : 'open'\)/);
  assert.match(ui, /forceCloudSync\('foreground'\)/);
  assert.match(ui, /forceCloudSync\('online'\)/);
  assert.match(ui, /allowSilentRenewal: true/);
  assert.match(ui, /scheduleCloudTokenRenewal\(\)/);
  // 401 mid-sync: wipe, silent renewal, one retry, calm expiry.
  assert.match(ui, /error\.code === 'auth-expired'[\s\S]{0,400}attempt\(false\)/);
  assert.match(ui, /cloudSignInNeeded = true;[\s\S]{0,200}cloudError = null/);
  // Persisted token only while enabled; disconnect/clear wipe it.
  assert.match(ui, /persist: cloudState\.enabled/);
  assert.equal((ui.match(/cloudToken\.setPersistEnabled\(false\)/g) || []).length, 2);
});


test('opening sync is calm: no popup prompt, no flicker, immediate start', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  // Silent/background renewal truly silent; only taps may prompt.
  assert.match(ui, /silentRenewal \? 'none' : ''/);
  // Checking (not sign-in bubble) from first paint while quiet renewal tries.
  assert.match(ui, /let cloudCheckingSignIn = cloudState\.enabled && !cloudToken\.get\(\);/);
  // Opening sync starts at once, not on a cancellable 800ms timer.
  assert.doesNotMatch(ui, /cloudSyncTimer = setTimeout\(async \(\) => \{\s*const ok = await forceCloudSync/);
  assert.match(ui, /forceCloudSync\(postUpdateSync \? 'update' : 'open'\);[\s\S]{0,500}\}, 0\);/);
  // Repeated foreground opens do not hammer silent renewal.
  assert.match(ui, /cloudSilentRenewalBlockedUntil = Date\.now\(\) \+ 5 \* 60 \* 1000/);
});

test('v4.54 sync sign-in: checking state, diag, hint, gesture renewal', async () => {
  const { cloudDiagText, cloudStatusText: cst, normalizeCloudState: ncs } = await import('../src/cloudsync.js');
  const { familySyncStatusText } = await import('../src/ui-helpers.js');
  assert.match(familySyncStatusText({ cloudEnabled: true, cloudChecking: true }).text, /checking sign-in/);
  assert.match(cst({ enabled: true }, { checking: true, signedIn: false }).text, /checking Google sign-in quietly/);
  assert.match(cloudDiagText({ tokenExpiresAt: Date.now() + 60000, lastSilentAt: Date.now(), lastSilentOk: false, lastSilentCode: 'popup_failed_to_open' }), /quiet re-sign-in did not work.*popup_failed_to_open/);
  assert.equal(ncs({ accountHint: 'a@b.co' }).accountHint, 'a@b.co');
  assert.equal(ncs({ accountHint: 'not-an-email' }).accountHint, null);
  const ui = await import('node:fs').then(fs => fs.readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8'));
  assert.match(ui, /silentRenewalWithRetry/);
  assert.match(ui, /login_hint: cloudState\.accountHint/);
  assert.match(ui, /pointerdown/);
  assert.match(ui, /preloadGoogleSignIn\(\);\n    \/\/ First tap/);
});

test('forgot passphrase reset: owner re-locks same files, local data preserved, no back door', async () => {
  const { resetCloudSyncFiles, FORGOT_PASSPHRASE_GUIDANCE } = await import('../src/cloudsync.js');
  const { drive, a, aState } = await setupFamily({ aEntries: [dose('e1', NOW - 1000, 2)] });
  const result = await resetCloudSyncFiles({
    drive, passphrase: 'brand new family phrase', local: a,
    mainFileId: aState.mainFileId, glucoseFileId: aState.glucoseFileId,
    canEdit: true, now: NOW + 5000
  });
  assert.equal(result.reusedFiles, true);
  assert.equal(result.state.mainFileId, aState.mainFileId);
  assert.equal(result.state.glucoseFileId, aState.glucoseFileId);
  assert.equal(result.state.role, 'owner');
  // Old passphrase is dead: no back door unlocks the reset copy.
  await assert.rejects(
    () => previewCloudJoin({ drive, mainFileId: aState.mainFileId, passphrase: PASS, now: NOW + 6000 }),
    /did not unlock/);
  // New passphrase unlocks and the local log survived the reset.
  const preview = await previewCloudJoin({
    drive, mainFileId: aState.mainFileId,
    passphrase: 'brand new family phrase', now: NOW + 6000
  });
  assert.equal(preview.incoming.share.entries.length, 1);
  assert.equal(preview.incoming.share.entries[0].id, 'e1');
  assert.match(FORGOT_PASSPHRASE_GUIDANCE, /no back door/i);
  assert.match(FORGOT_PASSPHRASE_GUIDANCE, /Nothing on any phone is deleted/);
});

test('forgot passphrase reset: view-only phone creates fresh files, old files untouched', async () => {
  const { resetCloudSyncFiles } = await import('../src/cloudsync.js');
  const { drive, a, aState, b } = await setupFamily({});
  const before = await drive.downloadText(aState.mainFileId);
  const result = await resetCloudSyncFiles({
    drive, passphrase: 'another new family phrase', local: b,
    mainFileId: aState.mainFileId, glucoseFileId: aState.glucoseFileId,
    canEdit: false, role: 'member', now: NOW + 5000
  });
  assert.equal(result.reusedFiles, false);
  assert.notEqual(result.state.mainFileId, aState.mainFileId);
  assert.equal(result.state.role, 'owner');
  assert.equal(await drive.downloadText(aState.mainFileId), before);
  // Weak new passphrase refused before anything is written.
  await assert.rejects(
    () => resetCloudSyncFiles({ drive, passphrase: 'short', local: a, canEdit: true, mainFileId: aState.mainFileId }),
    /at least|characters/);
});

test('forgot passphrase reset: UI is PIN-gated with owner and rejoin warnings', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="cloudResetPassBtn">Forgot passphrase\? Reset family sync</);
  assert.match(html, /id="cloudForgotPassBtn">Forgot the family passphrase\?</);
  assert.match(html, /No back door exists/);
  assert.match(ui, /requireDestructivePin\('Resetting family sync with a new passphrase'\)/);
  assert.match(ui, /Every other family phone must disconnect and join again/);
  assert.match(ui, /Only reset from a phone whose log and/);
  assert.match(ui, /view-only, so it cannot re-lock/);
  assert.match(ui, /FORGOT_PASSPHRASE_GUIDANCE/);
});
