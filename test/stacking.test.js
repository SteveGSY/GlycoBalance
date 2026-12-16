import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LIMITS,
  normalizeStackingThreshold,
  stackingDecision,
  stackingStatus,
  stackingThresholdLabel,
  validateClinicalSettings
} from '../src/calc.js';
import {
  SHARE_BLOCK_END,
  SHARE_BLOCK_START,
  SHARE_BLOCK_START_V2,
  applySharedSettings,
  buildSyncShareMessage,
  diffSharedSettings,
  parseSyncShareMessage,
  settingsSharePending,
  shareHash
} from '../src/familyshare.js';
import { defaultState, defaultSyncState, migrate } from '../src/state.js';
import { buildSetupSettings } from '../src/setup.js';

const NOW = new Date(2026, 11, 14, 12, 0).getTime();
const HOUR = 3600 * 1000;
const settings = (stackingWarnIobU = 2) => ({ ...defaultState().settings, dia: 4, stackingWarnIobU });
const dose = (units, ageMs, extra = {}) => ({
  id: `dose_${units}_${ageMs}`,
  type: 'dose',
  timestamp: NOW - ageMs,
  units,
  bg: 8,
  carbs: 50,
  ...extra
});
const decide = (history, doseUnits, stackingWarnIobU = 2) =>
  stackingDecision({ history, settings: settings(stackingWarnIobU), doseUnits, nowMs: NOW });

test('no insulin on board logs normally, no prompt', () => {
  const d = decide([], 6);
  assert.equal(d.action, 'allow');
  assert.equal(d.iob, 0);
  assert.equal(d.totalActive, 6);
  assert.equal(d.lastDoseAt, null);
});

test('below threshold logs normally (meal dose, little IOB left)', () => {
  // 4 U logged 3 h ago, 4 h action: 1 U left, below the 2 U level.
  const d = decide([dose(4, 3 * HOUR)], 6);
  assert.equal(d.iob, 1);
  assert.equal(d.action, 'allow');
});

test('at the threshold exactly warns (boundary equality)', () => {
  // 4 U logged 2 h ago: exactly 2 U left.
  const d = decide([dose(4, 2 * HOUR)], 6);
  assert.equal(d.iob, 2);
  assert.equal(d.action, 'warn');
  assert.equal(d.totalActive, 8);
  assert.equal(d.activeDoseCount, 1);
  assert.equal(d.sinceLastDoseMs, 2 * HOUR);
  assert.equal(d.finishesAt, NOW + 2 * HOUR);
  assert.equal(d.remainingMs, 2 * HOUR);
});

test('above threshold warns with timing details', () => {
  const d = decide([dose(6, HOUR), dose(4, 30 * 60 * 1000)], 5);
  // 6 U at 1 h: 4.5 left. 4 U at 30 min: 3.5 left. Total 8.
  assert.equal(d.iob, 8);
  assert.equal(d.action, 'warn');
  assert.equal(d.totalActive, 13);
  assert.equal(d.activeDoseCount, 2);
  assert.equal(d.sinceLastDoseMs, 30 * 60 * 1000);
  assert.equal(d.finishesAt, NOW + 3.5 * HOUR);
});

test('threshold Off never warns, but the hard cap still blocks', () => {
  assert.equal(decide([dose(10, 0)], 5, null).action, 'allow');
  assert.equal(decide([dose(28, 0)], 5, null).action, 'block');
});

test('threshold Always warns on any insulin on board, not on none', () => {
  assert.equal(decide([dose(0.5, 3.5 * HOUR)], 6, 0).action, 'warn');
  assert.equal(decide([], 6, 0).action, 'allow');
  // Fully expired dose is not "on board".
  assert.equal(decide([dose(4, 4 * HOUR)], 6, 0).action, 'allow');
});

test('hard cap: IOB + dose over 30 U blocks, exactly 30 fits', () => {
  const blocked = decide([dose(28, 0)], 5);
  assert.equal(blocked.action, 'block');
  assert.equal(blocked.totalActive, 33);
  assert.equal(blocked.cap, LIMITS.maxActiveInsulin);
  // 28 U decays to 25 U (leaving room for 5) after 3/28 of 4 h.
  const expectedWait = NOW + (3 / 28) * 4 * HOUR;
  assert.ok(Math.abs(blocked.waitUntilMs - expectedWait) < 2000, blocked.waitUntilMs);
  assert.ok(blocked.waitMs > 0);

  assert.equal(decide([dose(25, 0)], 5).action, 'warn'); // exactly 30 total
  assert.equal(decide([], 30).action, 'allow'); // single dose at cap, no IOB
});

test('hard cap: a dose alone over 30 U can never fit by waiting', () => {
  // Actual-dose override can enter up to 50 U; the old cap only
  // limited the recommendation. Total-active cap blocks it outright.
  const d = decide([], 31);
  assert.equal(d.action, 'block');
  assert.equal(d.waitUntilMs, null);
  assert.equal(decide([dose(10, 0)], 25).action, 'block');
});

test('deleted and expired doses never trigger the check', () => {
  assert.equal(decide([dose(20, 0, { deleted: true })], 6).action, 'allow');
  assert.equal(decide([dose(20, 4 * HOUR)], 6).action, 'allow');
  assert.equal(decide([dose(20, 5 * HOUR)], 6).action, 'allow');
  const ketone = { id: 'k1', type: 'ketone', timestamp: NOW, ketones: 1.2, bg: 15 };
  assert.equal(decide([ketone], 6).action, 'allow');
});

test('actual-dose override is checked the same as recommended', () => {
  // Decision only sees the units about to log, whatever their source.
  assert.equal(decide([dose(4, HOUR)], 1).action, 'warn'); // IOB 3
  assert.equal(decide([dose(4, HOUR)], 28).action, 'block'); // total 31
});

test('threshold normalisation: default, Off, Always, invalid', () => {
  assert.equal(normalizeStackingThreshold(undefined), 2);
  assert.equal(normalizeStackingThreshold(null), null);
  assert.equal(normalizeStackingThreshold(0), 0);
  assert.equal(normalizeStackingThreshold(3.5), 3.5);
  assert.equal(normalizeStackingThreshold(99), 2);
  assert.equal(normalizeStackingThreshold('x'), 2);
  assert.equal(stackingThresholdLabel(null), 'Off');
  assert.equal(stackingThresholdLabel(0), 'Always (any insulin on board)');
  assert.equal(stackingThresholdLabel(2), 'At least 2 U on board');
});

test('old saved state gains the default; explicit Off/Always survive migrate', () => {
  const old = migrate({ settings: { targetBg: 5.5, dia: 4 }, history: [] });
  assert.equal(old.settings.stackingWarnIobU, 2);
  assert.equal(migrate({ settings: { stackingWarnIobU: null } }).settings.stackingWarnIobU, null);
  assert.equal(migrate({ settings: { stackingWarnIobU: 0 } }).settings.stackingWarnIobU, 0);
  assert.equal(migrate({ settings: { stackingWarnIobU: 99 } }).settings.stackingWarnIobU, 2);
  assert.equal(defaultState().settings.stackingWarnIobU, 2);
});

test('settings validation accepts Off/Always/values, rejects out of range', () => {
  const base = { targetBg: 5.5, dia: 4, scheduleMode: '24h', flatIcr: 10, flatIsf: 2.5 };
  for (const value of [null, 0, 0.5, 2, 30]) {
    assert.equal(validateClinicalSettings({ ...base, stackingWarnIobU: value }).length, 0, value);
  }
  for (const value of [-1, 31, 'x']) {
    const errors = validateClinicalSettings({ ...base, stackingWarnIobU: value });
    assert.ok(errors.some((e) => e.field === 'stackingWarnIobU'), value);
  }
  // Absent (first-use setup) is not an error.
  assert.equal(validateClinicalSettings(base).length, 0);
});

test('IOB card status: warning level reached / at cap / off', () => {
  const breakdown = (total) => ({ total, doses: total ? [{}] : [], finishesAt: null, remainingMs: 0 });
  assert.equal(stackingStatus(settings(2), breakdown(2)).warningReached, true);
  assert.equal(stackingStatus(settings(2), breakdown(1.99)).warningReached, false);
  assert.equal(stackingStatus(settings(null), breakdown(10)).warningReached, false);
  assert.equal(stackingStatus(settings(0), breakdown(0.1)).warningReached, true);
  assert.equal(stackingStatus(settings(null), breakdown(30)).atCap, true);
});

test('stacking level syncs in family settings share, diff + accept', () => {
  const sender = { ...defaultState().settings, stackingWarnIobU: 3.5 };
  const recipient = defaultState();
  const sync = { ...defaultSyncState(), deviceId: 'dev_aaaa1111' };
  const built = buildSyncShareMessage([], sender, sync, {
    now: NOW,
    quickCarbs: recipient.quickCarbs
  });
  assert.ok(built.text.includes(SHARE_BLOCK_START));
  const parsed = parseSyncShareMessage(built.text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.settings.stackingWarnIobU, 3.5);

  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, parsed.share.settings);
  const change = diff.changes.find((c) => c.id === 'stackingWarnIobU');
  assert.equal(change.label, 'Stacking warning level: At least 2 U on board → At least 3.5 U on board');

  const accepted = applySharedSettings(
    recipient.settings, recipient.quickCarbs, parsed.share.settings, ['stackingWarnIobU']
  );
  assert.equal(accepted.settings.stackingWarnIobU, 3.5);
  const rejected = applySharedSettings(
    recipient.settings, recipient.quickCarbs, parsed.share.settings, []
  );
  assert.equal(rejected.settings.stackingWarnIobU, 2);

  // Changing only the stacking level marks settings unsynced.
  const clean = { ...defaultSyncState(), deviceId: 'dev_bbbb2222' };
  const first = buildSyncShareMessage([], recipient.settings, clean, {
    now: NOW, quickCarbs: recipient.quickCarbs
  });
  clean.lastSharedSettingsHash = first.settingsHash;
  assert.equal(settingsSharePending(recipient.settings, recipient.quickCarbs, clean), false);
  assert.equal(
    settingsSharePending({ ...recipient.settings, stackingWarnIobU: null }, recipient.quickCarbs, clean),
    true
  );
});

test('Off and Always round-trip; hostile stacking value rejected whole', () => {
  const recipient = defaultState();
  for (const value of [null, 0]) {
    const sender = { ...defaultState().settings, stackingWarnIobU: value };
    const built = buildSyncShareMessage([], sender, { ...defaultSyncState(), deviceId: 'dev_aaaa1111' }, {
      now: NOW, quickCarbs: recipient.quickCarbs
    });
    const parsed = parseSyncShareMessage(built.text, { now: NOW });
    assert.equal(parsed.ok, true, parsed.error);
    assert.equal(parsed.share.settings.stackingWarnIobU, value);
  }
  const sender = { ...defaultState().settings, stackingWarnIobU: 2 };
  const built = buildSyncShareMessage([], sender, { ...defaultSyncState(), deviceId: 'dev_aaaa1111' }, {
    now: NOW, quickCarbs: recipient.quickCarbs
  });
  const payload = structuredClone(built.payload);
  payload.set[6] = 99; // stacking level out of range
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8')
    .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const parsed = parseSyncShareMessage(
    `${SHARE_BLOCK_START}\n${encoded}.${shareHash(encoded)}\n${SHARE_BLOCK_END}`,
    { now: NOW }
  );
  assert.equal(parsed.ok, false);
  assert.match(parsed.error, /stacking warning level/);
});

test('old v2 share imports settings without inventing a stacking change', () => {
  const sender = { ...defaultState().settings, dia: 5 };
  const recipient = defaultState();
  const built = buildSyncShareMessage([], sender, { ...defaultSyncState(), deviceId: 'dev_aaaa1111' }, {
    now: NOW, quickCarbs: recipient.quickCarbs
  });
  // Downgrade to v2 shape as the previous app version sent it:
  // 8-field settings block, hash over the settings without stacking.
  const v2 = structuredClone(built.payload);
  v2.v = 2;
  v2.set.splice(6, 1); v2.set.pop(); v2.set.pop(); v2.set.pop(); // rounding rule + target range
  // The old hash covered canonical settings JSON without the field;
  // reconstruct it from the validated shape minus stackingWarnIobU.
  const validatedShape = {
    targetBg: sender.targetBg,
    dia: sender.dia,
    roundStep: sender.roundStep,
    scheduleMode: sender.scheduleMode,
    flatIcr: sender.flatIcr,
    flatIsf: sender.flatIsf,
    slots: sender.slots,
    quickCarbs: recipient.quickCarbs
  };
  v2.setHash = shareHash(JSON.stringify(validatedShape));
  const encoded = Buffer.from(JSON.stringify(v2), 'utf8')
    .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const parsed = parseSyncShareMessage(
    `${SHARE_BLOCK_START_V2}\n${encoded}.${shareHash(encoded)}\n${SHARE_BLOCK_END}`,
    { now: NOW }
  );
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.settings.stackingWarnIobU, undefined);
  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, parsed.share.settings);
  assert.ok(!diff.changes.some((c) => c.id === 'stackingWarnIobU'));
  const applied = applySharedSettings(
    recipient.settings, recipient.quickCarbs, parsed.share.settings,
    diff.changes.map((c) => c.id)
  );
  assert.equal(applied.settings.dia, 5);
  assert.equal(applied.settings.stackingWarnIobU, 2); // recipient's kept
});

test('first setup keeps the default stacking level', () => {
  const built = buildSetupSettings(
    {
      mode: 'all-day', targetBg: 5.5, dia: 4, flatIcr: 10, flatIsf: 2.5,
      slots: [], quickCarbs: [{ label: 'Snack', carbs: 30 }], confirmed: true
    },
    defaultState().settings
  );
  assert.equal(built.errors.length, 0, built.errors.join('; '));
  assert.equal(built.settings.stackingWarnIobU, 2);
});

test('UI wiring: prompt, settings control, IOB warning, order of checks', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

  for (const id of [
    'stackingPrompt', 'stackingPromptTitle', 'stackingPromptBody',
    'stackingPromptDetails', 'stackingCancelBtn', 'stackingConfirmBtn',
    'setStackingWarn', 'iobStackingWarning', 'iobCard'
  ]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /Cancel — don’t log/);
  assert.match(html, /I understand — log dose anyway/);
  assert.match(html, /Stacking warning/);
  assert.match(html, /total active insulin over 30 U is always blocked/);
  // Below ketone guidance (4000), above install/setup.
  assert.match(css, /\.stacking-prompt \{ z-index: 3900; \}/);
  assert.match(css, /\.stacking-prompt\.stacking-warning/);
  assert.match(css, /\.stacking-prompt\.stacking-block/);

  // Ketone check first, then duplicate guard, then stacking, then log.
  const logDoseBody = ui.slice(ui.indexOf('function logDose('));
  const ketoneAt = logDoseBody.indexOf('ketoneCheckRequired');
  const duplicateAt = logDoseBody.indexOf('isRecentDuplicateDose');
  const stackingAt = logDoseBody.indexOf('stackingDecision({');
  const identityAt = logDoseBody.indexOf('nextEntryIdentity');
  assert.ok(ketoneAt > -1 && ketoneAt < duplicateAt, 'ketone before duplicate');
  assert.ok(duplicateAt < stackingAt, 'duplicate before stacking');
  assert.ok(stackingAt < identityAt, 'stacking before commit');
  assert.match(logDoseBody, /stacking\.action === 'block'/);
  assert.match(logDoseBody, /stackingAcknowledged/);
  // Both Log dose buttons go through the same checked path.
  assert.match(ui, /\$\('logDoseBtn'\)\.addEventListener\('click', \(\) => logDose\(\)\)/);
  assert.doesNotMatch(ui, /stickyLogBtn/);
  // Exact prompt wording.
  assert.match(ui, /Insulin is still active from earlier doses\. Adding more now can stack/);
  assert.match(ui, /Only continue if this is part of your agreed plan/);
  assert.match(ui, /Too much insulin active — dose blocked/);
  assert.match(ui, /There is no override for this cap/);
  assert.match(ui, /Stacking warning level reached/);
});
