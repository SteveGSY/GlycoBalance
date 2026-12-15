import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateBolus } from '../src/calc.js';
import {
  LEGACY_SHARE_BLOCK_START,
  SHARE_BLOCK_END,
  SHARE_BLOCK_START,
  applySharedSettings,
  buildSyncShareMessage,
  canonicalSharedSettings,
  diffSharedSettings,
  logbookSyncReminder,
  parseSyncShareMessage,
  planSyncMerge,
  settingsSharePending,
  shareHash,
  sharedSettingsHash
} from '../src/familyshare.js';
import {
  defaultState,
  defaultSyncState,
  loadSyncState,
  markShared,
  nextEntryIdentity,
  saveSyncState
} from '../src/state.js';

const NOW = new Date(2026, 11, 14, 12, 0).getTime();
const at = (h, m = 0) => new Date(2026, 11, 14, h, m).getTime();

function senderSettings() {
  const base = defaultState();
  return {
    settings: {
      ...base.settings,
      targetBg: 6.0,
      dia: 5,
      roundStep: 0.1,
      flatIcr: 9,
      flatIsf: 2.0,
      slots: [
        { id: 'slot_breakfast', name: 'Breakfast', icon: '🥐', start: '07:00', end: '11:00', icr: 12, isf: 2.0 },
        { id: 'slot_lunch', name: 'Lunch', icon: '🍕', start: '11:00', end: '16:00', icr: 11, isf: 2.2 },
        { id: 'slot_evening', name: 'Evening meal', icon: '🍝', start: '16:00', end: '21:00', icr: 10, isf: 2.5 },
        { id: 'slot_supper', name: 'Supper / night', icon: '🥣', start: '21:00', end: '07:00', icr: 14, isf: 3.0 },
        { id: 'slot_school', name: 'School snack', icon: '🍌', start: '10:30', end: '11:00', icr: 15, isf: 2.5 }
      ]
    },
    quickCarbs: [
      { label: 'Hypo fix', carbs: 15 },
      { label: 'School snack', carbs: 25 }
    ]
  };
}

function recipientSettings() {
  const base = defaultState();
  // Recipient breakfast window differs (06:00-10:00) for meal-time diff.
  base.settings.slots[0] = { ...base.settings.slots[0], start: '06:00', end: '10:00' };
  return base;
}

function device(id) {
  return { ...defaultSyncState(), deviceId: id };
}

function buildShare(history, syncState, { settings, quickCarbs }, options = {}) {
  return buildSyncShareMessage(history, settings, syncState, {
    now: NOW,
    quickCarbs,
    ...options
  });
}

function encodeBlock(payload, marker = SHARE_BLOCK_START) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${marker}\n${encoded}.${shareHash(encoded)}\n${SHARE_BLOCK_END}`;
}

test('all settings round-trip in the share payload', () => {
  const sender = senderSettings();
  const a = device('dev_aaaa1111');
  const built = buildShare([], a, sender);
  assert.ok(built.text, 'settings-only share should build');
  assert.match(built.text, /Settings included — you will review any changes before merging/);
  assert.equal(built.payload.v, 3);
  const parsed = parseSyncShareMessage(built.text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual(
    parsed.share.settings,
    canonicalSharedSettings(sender.settings, sender.quickCarbs)
  );
  assert.equal(parsed.share.settingsHash, built.settingsHash);
  assert.equal(parsed.share.entries.length, 0);
});

test('diff lists every changed setting old -> new, meal times as one window', () => {
  const sender = senderSettings();
  const recipient = recipientSettings();
  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, {
    ...sender.settings,
    quickCarbs: sender.quickCarbs
  });
  const labels = diff.changes.map((c) => c.label);
  assert.ok(labels.some((l) => l === 'Target glucose (mmol/L): 5.5 → 6'));
  assert.ok(labels.some((l) => l === 'Insulin action time (h): 4 → 5'));
  assert.ok(labels.some((l) => l === 'Breakfast meal time: 06:00–10:00 → 07:00–11:00'));
  assert.ok(labels.some((l) => l === 'Breakfast carb ratio (ICR, g per unit): 10 → 12'));
  assert.ok(labels.some((l) => l.startsWith('New meal time 🍌 “School snack” 10:30–11:00')));
  assert.ok(labels.some((l) => l.startsWith('Quick carb presets:')));
  assert.ok(diff.unchangedCount > 0);
  // Identical settings: no changes.
  const same = diffSharedSettings(sender.settings, sender.quickCarbs, {
    ...sender.settings,
    quickCarbs: sender.quickCarbs
  });
  assert.equal(same.changes.length, 0);
  assert.ok(same.unchangedCount >= 12);
});

test('slot add/remove/rename/order diff and subset apply', () => {
  const recipient = recipientSettings();
  const incoming = canonicalSharedSettings(
    {
      ...recipient.settings,
      slots: [
        { id: 'slot_lunch', name: 'Midday', start: '11:00', end: '16:00', icr: 10, isf: 2.5 },
        { id: 'slot_breakfast', name: 'Breakfast', start: '06:00', end: '10:00', icr: 10, isf: 2.5 },
        { id: 'slot_new', name: 'New', start: '16:00', end: '21:00', icr: 8, isf: 2.5 }
      ]
    },
    recipient.quickCarbs
  );
  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, incoming);
  const ids = diff.changes.map((c) => c.id);
  assert.ok(ids.includes('slot:slot_lunch:name'));
  assert.ok(ids.includes('slot-added:slot_new'));
  assert.ok(ids.includes('slot-removed:slot_evening'));
  assert.ok(ids.includes('slot-removed:slot_supper'));
  assert.ok(ids.includes('slots-order'));

  // Accept rename + addition only: removals/order rejected.
  const applied = applySharedSettings(recipient.settings, recipient.quickCarbs, incoming, [
    'slot:slot_lunch:name',
    'slot-added:slot_new'
  ]);
  assert.equal(applied.appliedCount, 2);
  assert.equal(applied.settings.slots.find((s) => s.id === 'slot_lunch').name, 'Midday');
  assert.ok(applied.settings.slots.some((s) => s.id === 'slot_new'));
  assert.ok(applied.settings.slots.some((s) => s.id === 'slot_evening'), 'rejected removal kept');
  assert.equal(applied.settings.slots[0].id, 'slot_breakfast', 'rejected order kept');
});

test('end-to-end: meal times + ratios sync, dose calculation matches sender exactly', () => {
  const sender = senderSettings();
  const recipient = recipientSettings();
  const a = device('dev_aaaa1111');
  const history = [];
  const entry = {
    ...nextEntryIdentity(a, 'dose', at(11, 30)),
    type: 'dose',
    timestamp: at(11, 30),
    units: 4,
    bg: 9,
    carbs: 40,
    window: 'Lunch'
  };
  history.unshift(entry);
  const built = buildShare(history, a, sender);
  const parsed = parseSyncShareMessage(built.text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);

  // Entries merge with no tick boxes; settings all ticked (default).
  const plan = planSyncMerge([], parsed.share, []);
  assert.equal(plan.added, 1);
  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, parsed.share.settings);
  const applied = applySharedSettings(
    recipient.settings,
    recipient.quickCarbs,
    parsed.share.settings,
    diff.changes.map((c) => c.id) // all ticked at start
  );
  assert.deepEqual(applied.settings.slots, sender.settings.slots);
  assert.deepEqual(applied.settings, sender.settings);
  assert.deepEqual(applied.quickCarbs, sender.quickCarbs);

  // Same time/carbs/glucose/history -> identical recommendation.
  const when = new Date(2026, 11, 14, 8, 0); // breakfast slot both sides after sync
  const input = { bg: 12, carbs: 60, history: plan.merged };
  const senderDose = calculateBolus(input, sender.settings, when);
  const recipientDose = calculateBolus(input, applied.settings, when);
  assert.equal(recipientDose.slot.id, 'slot_breakfast');
  assert.equal(recipientDose.icr, 12);
  assert.equal(recipientDose.total, senderDose.total);
  assert.equal(recipientDose.iob, senderDose.iob);
});

test('unticking a slot setting keeps recipient slot while entries still merge', () => {
  const sender = senderSettings();
  const recipient = recipientSettings();
  const a = device('dev_aaaa1111');
  const history = [
    {
      ...nextEntryIdentity(a, 'dose', at(11, 30)),
      type: 'dose',
      timestamp: at(11, 30),
      units: 4,
      bg: 9,
      carbs: 40,
      window: 'Lunch'
    }
  ];
  const parsed = parseSyncShareMessage(buildShare(history, a, sender).text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  const plan = planSyncMerge([], parsed.share, []);
  assert.equal(plan.added, 1, 'entry merges regardless of settings ticks');

  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, parsed.share.settings);
  const accepted = diff.changes
    .map((c) => c.id)
    .filter((id) => id !== 'slot:slot_breakfast:times' && id !== 'slot:slot_breakfast:icr');
  const applied = applySharedSettings(
    recipient.settings,
    recipient.quickCarbs,
    parsed.share.settings,
    accepted
  );
  const breakfast = applied.settings.slots.find((s) => s.id === 'slot_breakfast');
  assert.equal(breakfast.start, '06:00', 'unticked meal time kept');
  assert.equal(breakfast.end, '10:00');
  assert.equal(breakfast.icr, 10, 'unticked ratio kept');
  assert.equal(applied.settings.dia, 5, 'ticked DIA applied');
});

test('old v1 message imports entries only, no settings', () => {
  const a = device('dev_aaaa1111');
  const sender = senderSettings();
  const history = [
    {
      ...nextEntryIdentity(a, 'dose', at(11, 0)),
      type: 'dose',
      timestamp: at(11, 0),
      units: 5,
      bg: 8,
      carbs: 50,
      window: 'Lunch'
    }
  ];
  const built = buildShare(history, a, sender);
  // Downgrade the payload to v1 shape as an older app would send it.
  const v1 = structuredClone(built.payload);
  v1.v = 1;
  delete v1.set;
  delete v1.setHash;
  const parsed = parseSyncShareMessage(encodeBlock(v1, LEGACY_SHARE_BLOCK_START), { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.version, 1);
  assert.equal(parsed.share.settings, null);
  assert.equal(parsed.share.entries.length, 1);
  assert.equal(planSyncMerge([], parsed.share, []).added, 1);
});

test('hostile settings are rejected whole, never clamped', () => {
  const sender = senderSettings();
  const a = device('dev_aaaa1111');
  const built = buildShare([], a, sender);
  const cases = [
    (p) => { p.set[1] = 99; }, // DIA out of range
    (p) => { p.set[7][0][4] = 0; }, // slot ICR zero
    (p) => { p.set[7][0][2] = '25:00'; }, // bad meal time
    (p) => { p.set[2] = 5; }, // dose step not allowed
    (p) => { p.set[8] = [['x', 9999]]; }, // preset carbs absurd
    (p) => { p.setHash = 'deadbeef'; },
    (p) => { p.set.push('extra'); }
  ];
  for (const mutate of cases) {
    const payload = structuredClone(built.payload);
    mutate(payload);
    const parsed = parseSyncShareMessage(encodeBlock(payload), { now: NOW });
    assert.equal(parsed.ok, false, 'hostile settings must reject');
    assert.match(parsed.error, /settings|damaged or incomplete/);
  }
});

test('settings change marks unsynced; share clears it; nothing-shared when clean', () => {
  const sender = senderSettings();
  const a = device('dev_aaaa1111');
  assert.equal(settingsSharePending(sender.settings, sender.quickCarbs, a), true);
  const built = buildShare([], a, sender);
  assert.equal(built.settingsChanged, true);
  // Cancelled share: not marked, still pending.
  assert.equal(settingsSharePending(sender.settings, sender.quickCarbs, a), true);
  markShared(a, built.included, built.includedTombstones, NOW, built.settingsHash);
  assert.equal(settingsSharePending(sender.settings, sender.quickCarbs, a), false);
  // Clean state: update share has nothing to send.
  assert.equal(buildShare([], a, sender).text, null);
  // Local settings change -> pending again, settings-only update builds.
  const changed = { ...sender.settings, dia: 4.5 };
  assert.equal(settingsSharePending(changed, sender.quickCarbs, a), true);
  const update = buildShare([], a, { settings: changed, quickCarbs: sender.quickCarbs });
  assert.ok(update.text);
  assert.match(update.text, /settings update/);
  // Hash persists in sync state.
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  assert.equal(saveSyncState(a, storage), true);
  assert.equal(loadSyncState(storage).lastSharedSettingsHash, built.settingsHash);
  assert.equal(
    sharedSettingsHash(sender.settings, sender.quickCarbs),
    built.settingsHash
  );
  // Logbook reminder wording for settings-only pending.
  assert.match(
    logbookSyncReminder({ pending: 0, settingsPending: true }).text,
    /settings changed, not yet shared/
  );
});

test('busy week + full settings still fits one message', () => {
  const sender = senderSettings();
  const a = device('dev_aaaa1111');
  const history = [];
  for (let day = 7; day <= 13; day++) {
    for (let i = 0; i < 6; i++) {
      const ts = new Date(2026, 11, day, 7 + i * 2, 15).getTime();
      history.unshift({
        ...nextEntryIdentity(a, 'dose', ts),
        type: 'dose',
        timestamp: ts,
        units: 4 + (i % 3),
        bg: 7 + (i % 5),
        carbs: 40 + i * 5,
        window: 'Breakfast'
      });
    }
    const ts = new Date(2026, 11, day, 21, 0).getTime();
    history.unshift({
      ...nextEntryIdentity(a, 'ketone', ts),
      type: 'ketone',
      timestamp: ts,
      ketones: 0.4,
      bg: 15.1
    });
  }
  const full = buildShare(history, a, sender, { full: true });
  assert.ok(full.text, 'busy week + settings should fit');
  assert.ok(full.size < 15000, `message was ${full.size} chars`);
  const parsed = parseSyncShareMessage(full.text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.entries.length, 49);
  assert.deepEqual(parsed.share.settings.slots, sender.settings.slots);
});

test('preview UI: tick boxes only for settings, all ticked, OK wording', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /id="syncSettingsList"/);
  assert.match(html, /id="syncSettingsAcceptAll"[^>]*>Accept all</);
  assert.match(html, /id="syncSettingsAcceptNone"[^>]*>Accept none</);
  assert.match(html, /id="syncMergeBtn"[^>]*>OK — merge log and settings</);
  // Checkboxes are created only in settings reviews (message preview,
  // cloud settings review, cloud join preview), always checked=true.
  const checkboxCreations = ui.match(/type: 'checkbox'/g) || [];
  assert.equal(checkboxCreations.length, 3);
  assert.equal((ui.match(/type: 'checkbox', checked: true/g) || []).length, 3);
  assert.match(ui, /el\('input', \{ type: 'checkbox', checked: true \}\)/);
  assert.match(ui, /dataset\.settingId = change\.id/);
  assert.match(ui, /all ticked to start, so OK imports/);
  assert.match(ui, /applySharedSettings\(/);
});
