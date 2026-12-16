import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  INVITE_CODE_PREFIX,
  buildInviteLink,
  encodeInviteCode,
  identifyInvitedFiles,
  inviteFromHash,
  inviteJoinDecision,
  invitePickerFileIds,
  inviteQrSvg,
  makeInvite,
  parseInviteInput,
  validateInviteEmail
} from '../src/invite.js';
import { DriveClient, shareCloudFilesWithEmail } from '../src/cloudsync.js';
import { launchPlan } from '../src/launch.js';
import { familySyncStatusText } from '../src/ui-helpers.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const MAIN = '1MainFileId_abcdefghijklmnopqrstuv';
const GLUCOSE = '1GlucoseFileId_abcdefghijklmnopqrst';
const invite = { mainFileId: MAIN, glucoseFileId: GLUCOSE };

test('invite: code and link round-trip, IDs only in the fragment', () => {
  const code = encodeInviteCode(invite);
  assert.ok(code.startsWith(INVITE_CODE_PREFIX));
  const parsed = parseInviteInput(code);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.invite, { mainFileId: MAIN, glucoseFileId: null });

  const link = buildInviteLink('https://stevegsy.github.io/Pipsteady/', invite);
  assert.ok(link.startsWith('https://stevegsy.github.io/Pipsteady/#invite='));
  // Nothing before the fragment carries the code (never sent to server).
  assert.ok(!link.split('#')[0].includes(code));
  assert.deepEqual(parseInviteInput(link).invite, { mainFileId: MAIN, glucoseFileId: null });
  assert.deepEqual(inviteFromHash(new URL(link).hash).invite, { mainFileId: MAIN, glucoseFileId: null });
  // Whitespace/line breaks from message apps are tolerated.
  assert.equal(parseInviteInput(`  ${code.slice(0, 20)}\n${code.slice(20)} `).ok, true);
  // Glucose file is optional.
  const mainOnly = parseInviteInput(encodeInviteCode({ mainFileId: MAIN }));
  assert.deepEqual(mainOnly.invite, { mainFileId: MAIN, glucoseFileId: null });
});

test('invite: payload carries only file IDs — extra fields are ignored', () => {
  const payload = Buffer.from(JSON.stringify({
    v: 1, m: MAIN, g: GLUCOSE,
    passphrase: 'should never travel', settings: { evil: true }, token: 'x'
  })).toString('base64url');
  const parsed = parseInviteInput(INVITE_CODE_PREFIX + payload);
  assert.equal(parsed.ok, true);
  assert.deepEqual(Object.keys(parsed.invite).sort(), ['glucoseFileId', 'mainFileId']);
  const code = encodeInviteCode(invite);
  const decoded = JSON.parse(
    Buffer.from(code.slice(INVITE_CODE_PREFIX.length), 'base64url').toString());
  assert.deepEqual(Object.keys(decoded).sort(), ['m', 'v']);
});

test('invite: malformed input explains plainly and changes nothing', () => {
  for (const bad of [
    '', 'hello', 'GBINV1.', 'GBINV1.not-base64!!', 'GBINV2.abc',
    'https://stevegsy.github.io/Pipsteady/#invite=GBINV1.%%%',
    INVITE_CODE_PREFIX + Buffer.from('{"v":2,"m":"x"}').toString('base64url'),
    INVITE_CODE_PREFIX + Buffer.from('{"v":1,"m":"short"}').toString('base64url'),
    INVITE_CODE_PREFIX + Buffer.from('not json').toString('base64url'),
    null, undefined, 42
  ]) {
    const parsed = parseInviteInput(bad);
    assert.equal(parsed.ok, false, String(bad));
    assert.match(parsed.error, /could not be read/);
    assert.match(parsed.error, /Nothing was changed/);
  }
  assert.equal(inviteFromHash('#calc'), null);
  assert.equal(inviteFromHash(''), null);
  assert.equal(makeInvite({ mainFileId: 'no' }), null);
  assert.equal(encodeInviteCode({}), null);
  assert.equal(buildInviteLink('', invite), null);
});

test('invite: already-joined and different-family are plain no-ops', () => {
  assert.equal(inviteJoinDecision({ invite, cloudState: null }), 'join');
  assert.equal(inviteJoinDecision({
    invite, cloudState: { enabled: false, mainFileId: null }
  }), 'join');
  assert.equal(inviteJoinDecision({
    invite, cloudState: { enabled: true, mainFileId: MAIN }
  }), 'already-joined');
  assert.equal(inviteJoinDecision({
    invite, cloudState: { enabled: true, mainFileId: '1OtherFamilyFile_abcdefghijklmno' }
  }), 'different-family');
  assert.equal(inviteJoinDecision({ invite: null, cloudState: null }), 'invalid');
  const ui = read('src/ui.js');
  assert.match(ui, /already joined to that family sync/);
  assert.match(ui, /already joined to a different family sync/);
});

test('invite: picker is pre-filtered to exactly the invited file IDs', () => {
  assert.equal(invitePickerFileIds(invite), MAIN);
  assert.equal(invitePickerFileIds({ mainFileId: MAIN }), MAIN);
  const ui = read('src/ui.js');
  assert.match(ui, /setFileIds\(fileIds\)/);
  assert.match(ui, /invitePickerFileIds\(cleanInvite\)/);
  // Matched by exact ID, never by name.
  const both = identifyInvitedFiles(
    [{ id: GLUCOSE, name: 'x' }, { id: MAIN, name: 'y' }], invite);
  assert.equal(both.main.id, MAIN);
  assert.equal(both.glucose.id, GLUCOSE);
  assert.equal(both.missingMain, false);
  const onlyMain = identifyInvitedFiles([{ id: MAIN }], invite);
  assert.equal(onlyMain.missingMain, false);
  assert.equal(onlyMain.missingGlucose, false);
  const none = identifyInvitedFiles([], invite);
  assert.equal(none.missingMain, true);
  const wrong = identifyInvitedFiles([{ id: '1SomeOtherFile_abcdefghijklmnop' }], invite);
  assert.equal(wrong.missingMain, true);
  // Not-shared explanation names the next step.
  assert.match(ui, /Google showed no family file/);
  assert.match(ui, /Share the sync file with them/);
});

test('invite: share-to-email validation', () => {
  assert.deepEqual(validateInviteEmail(' family@example.com '),
    { ok: true, email: 'family@example.com' });
  for (const bad of ['', '  ', 'family', 'family@', 'family@example',
    'a b@example.com', '@example.com', null]) {
    const checked = validateInviteEmail(bad);
    assert.equal(checked.ok, false, String(bad));
    assert.ok(checked.error.length > 10);
  }
});

test('invite: Drive share uses permissions.create with drive.file scope', async () => {
  const calls = [];
  const drive = new DriveClient({
    getToken: () => 'token',
    xhrImpl: false,
    retryDelayMs: 0,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 'perm1', role: 'writer', emailAddress: 'family@example.com' }),
        text: async () => '{}',
        clone() { return this; }
      };
    }
  });
  const result = await shareCloudFilesWithEmail({
    drive, mainFileId: MAIN, glucoseFileId: GLUCOSE,
    email: 'family@example.com', role: 'writer'
  });
  assert.deepEqual(result.shared, ['main']);
  assert.deepEqual(result.failed, []);
  assert.equal(calls.length, 1);
  for (const call of calls) {
    assert.match(call.url, /\/drive\/v3\/files\/.+\/permissions\?sendNotificationEmail=true/);
    assert.equal(call.options.method, 'POST');
    assert.deepEqual(JSON.parse(call.options.body),
      { type: 'user', role: 'writer', emailAddress: 'family@example.com' });
    assert.equal(call.options.headers.Authorization, 'Bearer token');
  }
  // Partial failure is reported per file, never hidden.
  const flaky = {
    shareFileWithEmail: async () => { throw new Error('nope'); }
  };
  const partial = await shareCloudFilesWithEmail({
    drive: flaky, mainFileId: MAIN, glucoseFileId: GLUCOSE,
    email: 'family@example.com'
  });
  assert.deepEqual(partial.shared, []);
  assert.equal(partial.failed.length, 1);
  assert.equal(partial.failed[0].kind, 'main');
});

test('invite: QR code is generated on-device as SVG, no third party', () => {
  const link = buildInviteLink('https://stevegsy.github.io/Pipsteady/', invite);
  const svg = inviteQrSvg(link);
  assert.ok(svg.startsWith('<svg'));
  assert.match(svg, /viewBox=/);
  assert.match(svg, /Pipsteady family invite/);
  assert.equal(inviteQrSvg(''), null);
  const vendor = read('src/vendor/qrcode.mjs');
  assert.match(vendor, /Copyright \(c\) 2009 Kazuhiko Arase/);
  assert.match(vendor, /MIT license/);
  const inviteSrc = read('src/invite.js');
  assert.ok(!/https?:\/\//.test(inviteSrc.replace(/stevegsy\.github\.io/g, '')),
    'invite module must not call any QR/web service');
  assert.match(read('sw.js'), /src\/invite\.js/);
  assert.match(read('sw.js'), /src\/vendor\/qrcode\.mjs/);
});

test('invite: UI wiring — owner panel, banner, paste code, launch', () => {
  const html = read('index.html');
  for (const id of [
    'cloudInvitePanel', 'cloudInviteEmail', 'cloudInviteViewOnly',
    'cloudInviteShareBtn', 'cloudInviteQr', 'cloudInviteLink',
    'cloudInviteShareLinkBtn', 'cloudInviteCopyBtn', 'cloudInviteCode',
    'cloudInviteBanner', 'cloudInviteJoinBtn', 'cloudInviteDismissBtn',
    'cloudInviteCodeInput', 'cloudInviteCodeJoinBtn'
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /family passphrase separately\. It is never in the link or QR code/);
  assert.match(html, /like a house key/);
  const ui = read('src/ui.js');
  assert.match(ui, /inviteFromHash\(location\.hash\)/);
  assert.match(ui, /acceptInvite\(inviteParsed\)/);
  assert.match(ui, /joinCloudSync\(pendingInvite\)/);
  assert.match(ui, /shareCloudFilesWithEmail/);
  assert.match(ui, /confirmAction\(\{\s*\n?\s*title: 'Share the sync file with them\?'/);
  // Invite launch lands on Sync; plain launch still lands on Calc.
  assert.equal(launchPlan({ hasInvite: true }).tab, 'sync');
  assert.equal(launchPlan({}).tab, 'calc');
});

test('header pill: family sync state at a glance, tap opens Sync', () => {
  const now = Date.UTC(2026, 11, 15, 20, 0, 0);
  assert.deepEqual(familySyncStatusText({ now }),
    { tone: 'off', text: 'This device only · family sync off' });
  assert.equal(familySyncStatusText({
    cloudEnabled: true, lastSyncedAt: now - 30000, now
  }).text, 'Family sync on · synced just now');
  assert.equal(familySyncStatusText({
    cloudEnabled: true, lastSyncedAt: now - 5 * 60000, now
  }).text, 'Family sync on · synced 5 min ago');
  assert.equal(familySyncStatusText({
    cloudEnabled: true, cloudPending: true, online: false, now
  }).text, 'Family sync on · waiting to sync (offline)');
  assert.equal(familySyncStatusText({
    cloudEnabled: true, cloudPending: true, online: true, now
  }).text, 'Family sync on · waiting to sync');
  assert.equal(familySyncStatusText({
    cloudEnabled: true, cloudBusy: true, now
  }).text, 'Family sync on · syncing…');
  assert.equal(familySyncStatusText({
    cloudEnabled: true, cloudError: true, now
  }).tone, 'error');
  assert.equal(familySyncStatusText({
    cloudEnabled: true, now
  }).text, 'Family sync on · not synced yet');
  assert.equal(familySyncStatusText({ messagePending: 2, now }).text,
    'Not shared yet · 2 entries to share');
  assert.equal(familySyncStatusText({ settingsPending: true, now }).text,
    'Not shared yet · settings changed');
  assert.equal(familySyncStatusText({
    sharingUsed: true, lastShareAt: now - 60000, now
  }).text, 'Shared with family · 1 min ago');
  const html = read('index.html');
  assert.match(html, /id="familySyncPill"/);
  assert.match(html, /id="familySyncText"/);
  const ui = read('src/ui.js');
  assert.match(ui, /familySyncPill.*switchTab\('sync'\)/s);
  assert.match(ui, /renderFamilySyncPill\(\)/);
  // No cloud Dexcom tick boxes anywhere; WhatsApp one remains.
  assert.ok(!html.includes('cloudDexcomToggle'));
  assert.ok(!html.includes('cloudJoinDexcomAccept'));
  assert.match(html, /id="dexcomShareToggle"/);
  assert.match(html, /Dexcom login included<\/strong>It will be set up on this phone/);
  assert.match(html, /only the main account/);
});

test('invite: empty Picker is explained, with account check and recovery routes', () => {
  const ui = read('src/ui.js');
  const html = read('index.html');
  // Guidance before the Picker opens: No documents -> Cancel, not frozen.
  assert.match(html, /No documents/);
  assert.match(html, /tap Cancel: that means the file is not shared/);
  assert.match(ui, /Signed in as \$\{cloudJoinAccountEmail\}/);
  assert.match(ui, /tap Cancel: the file is not shared with/);
  // Invite on an account that can already see the files skips Picker.
  const join = ui.slice(ui.indexOf('async function joinCloudSync'));
  assert.ok(join.indexOf('existing.main.id === cleanInvite.mainFileId') <
    join.indexOf('invitePickerFileIds(cleanInvite)'));
  // Exact-ID invite view carries no extra MIME filter.
  const inviteView = ui.slice(ui.indexOf('const inviteView'), ui.indexOf('builder.addView(inviteView)'));
  assert.doesNotMatch(inviteView, /setMimeTypes/);
  assert.match(inviteView, /setFileIds\(fileIds\)/);
  // Cancel/empty recovery panel: retry, switch account, invite code.
  assert.match(html, /id="cloudJoinRecovery"/);
  assert.match(html, /id="cloudJoinRetryBtn"/);
  assert.match(html, /Use a different Google account/);
  assert.match(html, /Paste an invite code instead/);
  assert.match(ui, /cloudJoinRecovery = \{ invite: cleanInvite, email: cloudJoinAccountEmail \}/);
  assert.match(ui, /select_account/);
  assert.match(ui, /joinCloudSync\(invite, \{ selectAccount: true \}\)/);
  // No Picker search/MIME prefilter trap after the rename.
  assert.doesNotMatch(ui, /setQuery\(/);
  assert.match(ui, /CLOUD_MAIN_FILE_NAME/);
  // Escape hatch if Google Cancel strands the person on the Picker.
  assert.match(ui, /pickerEscapeBtn/);
  assert.match(ui, /Stuck\? Close Google picker/);
  assert.match(read('css/app.css'), /\.picker-escape-btn/);
});
