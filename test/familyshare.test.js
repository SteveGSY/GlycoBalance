import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeIOB } from '../src/calc.js';
import {
  SHARE_BLOCK_END,
  SHARE_BLOCK_START,
  buildSyncShareMessage,
  parseSyncShareMessage,
  planSyncMerge,
  shareReminderAction,
  unsyncedEntries,
  unsyncedTombstones
} from '../src/familyshare.js';
import {
  defaultSyncState,
  loadSyncState,
  markShared,
  migrate,
  nextEntryIdentity,
  recordTombstone,
  restoreHistoryEntry,
  saveSyncState,
  softDeleteHistoryEntry
} from '../src/state.js';

// Fixed local "now": 14 Dec 2026, 12:00.
const NOW = new Date(2026, 11, 14, 12, 0).getTime();
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime();
const SETTINGS = { dia: 4, targetBg: 5.5 };

function device(id) {
  return { ...defaultSyncState(), deviceId: id };
}
function logOn(syncState, history, fields) {
  const entry = {
    ...nextEntryIdentity(syncState, fields.type || 'dose', fields.timestamp),
    type: 'dose',
    ...fields
  };
  history.unshift(entry);
  return entry;
}
function shareAndMark(history, syncState, options = {}) {
  const built = buildSyncShareMessage(history, SETTINGS, syncState, { now: NOW, ...options });
  assert.ok(built.text, 'expected a share message');
  markShared(syncState, built.included, built.includedTombstones, NOW, built.settingsHash);
  return built;
}
function importInto(history, syncState, text) {
  const parsed = parseSyncShareMessage(text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  const plan = planSyncMerge(history, parsed.share, syncState.tombstones);
  syncState.tombstones = plan.tombstones;
  return { share: parsed.share, plan, history: plan.merged };
}

test('sync message round-trips entries, IDs, DIA and manifest', () => {
  const a = device('dev_aaaa1111');
  const history = [];
  logOn(a, history, { timestamp: at(14, 9, 30), units: 6, bg: 9, carbs: 60, window: 'Breakfast' });
  logOn(a, history, { type: 'ketone', timestamp: at(14, 8, 15), ketones: 1.8, bg: 15.2 });
  logOn(a, history, { type: 'ketone-declined', timestamp: at(13, 21, 5), bg: 16.4 });

  const built = buildSyncShareMessage(history, SETTINGS, a, { now: NOW });
  assert.match(built.text, /GlycoBalance sync update/);
  assert.match(built.text, /Family sync: copy this whole message/);
  assert.ok(built.text.includes(SHARE_BLOCK_START));
  assert.ok(built.text.includes(SHARE_BLOCK_END));
  assert.equal(built.payload.dev, 'dev_aaaa1111');
  assert.equal(built.payload.total, 3);
  assert.equal(built.payload.full, 0);

  // Paste tolerance: surrounding WhatsApp text/whitespace is fine.
  const parsed = parseSyncShareMessage(`[12:01] Steve: here you go\n${built.text}\nthanks`, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.dia, 4);
  assert.equal(parsed.share.targetBg, 5.5);
  assert.equal(parsed.share.entries.length, 3);
  assert.deepEqual(
    parsed.share.entries.map((e) => e.id).sort(),
    history.map((e) => e.id).sort()
  );
  const dose = parsed.share.entries.find((e) => e.type === 'dose');
  assert.equal(dose.units, 6);
  assert.equal(dose.window, 'Breakfast');
  assert.equal(dose.seq, 1);
  assert.equal(dose.origin, 'dev_aaaa1111');
});

test('importing the same message twice adds 0 entries the second time', () => {
  const a = device('dev_aaaa1111');
  const historyA = [];
  logOn(a, historyA, { timestamp: at(14, 10, 0), units: 5, bg: 8, carbs: 50, window: 'Breakfast' });
  logOn(a, historyA, { timestamp: at(14, 11, 0), units: 2, bg: 10, carbs: 0, window: 'Lunch' });
  const built = shareAndMark(historyA, a);

  const b = device('dev_bbbb2222');
  const first = importInto([], b, built.text);
  assert.equal(first.plan.added, 2);
  assert.equal(first.plan.duplicates, 0);

  const second = importInto(first.history, b, built.text);
  assert.equal(second.plan.added, 0);
  assert.equal(second.plan.updated, 0);
  assert.equal(second.plan.duplicates, 2);
  assert.equal(second.history.length, 2);
  // Active insulin identical, not doubled.
  assert.equal(
    computeIOB(second.history, SETTINGS, NOW),
    computeIOB(historyA, SETTINGS, NOW)
  );
});

test('two-way sync converges with no duplicates (A -> B -> A)', () => {
  const a = device('dev_aaaa1111');
  const b = device('dev_bbbb2222');
  let historyA = [];
  let historyB = [];

  logOn(a, historyA, { timestamp: at(14, 8, 0), units: 6, bg: 9, carbs: 60, window: 'Breakfast' });
  const share1 = shareAndMark(historyA, a);
  historyB = importInto(historyB, b, share1.text).history;

  // B logs a dose for the child, shares back (incremental: only B's
  // new entry is unsynced on B; A's entry arrived via sync and B has
  // not shared it — it is included, and A dedupes it by ID).
  logOn(b, historyB, { timestamp: at(14, 11, 30), units: 3, bg: 11, carbs: 30, window: 'Lunch' });
  const share2 = buildSyncShareMessage(historyB, SETTINGS, b, { now: NOW });
  const back = importInto(historyA, a, share2.text);
  historyA = back.history;
  assert.equal(back.plan.added, 1);
  assert.equal(back.plan.duplicates, 1);
  assert.equal(historyA.length, 2);
  assert.deepEqual(
    historyA.map((e) => e.id).sort(),
    historyB.map((e) => e.id).sort()
  );
  assert.equal(computeIOB(historyA, SETTINGS, NOW), computeIOB(historyB, SETTINGS, NOW));
});

test('deletions and restores propagate by updatedAt; deleted excluded from IOB', () => {
  const a = device('dev_aaaa1111');
  const b = device('dev_bbbb2222');
  let historyA = [];
  const dose = logOn(a, historyA, { timestamp: at(14, 11, 0), units: 8, bg: 9, carbs: 80, window: 'Lunch' });
  let historyB = importInto([], b, shareAndMark(historyA, a).text).history;
  assert.equal(computeIOB(historyB, SETTINGS, NOW), 6); // 8 U, 1 h into 4 h DIA

  // A soft-deletes; the update is unsynced again and propagates.
  historyA = softDeleteHistoryEntry(historyA, dose.id, at(14, 11, 30));
  assert.equal(unsyncedEntries(historyA, a).length, 1);
  const deleteShare = shareAndMark(historyA, a);
  const merged = importInto(historyB, b, deleteShare.text);
  historyB = merged.history;
  assert.equal(merged.plan.updated, 1);
  assert.equal(merged.plan.deletions, 1);
  assert.equal(historyB[0].deleted, true);
  assert.equal(computeIOB(historyB, SETTINGS, NOW), 0);

  // A restores later; newer updatedAt wins over the deletion.
  historyA = restoreHistoryEntry(historyA, dose.id, at(14, 11, 45));
  const restoreShare = shareAndMark(historyA, a);
  historyB = importInto(historyB, b, restoreShare.text).history;
  assert.equal(historyB[0].deleted, undefined);
  assert.equal(computeIOB(historyB, SETTINGS, NOW), 6);
});

test('permanent deletion tombstone propagates and blocks resurrection', () => {
  const a = device('dev_aaaa1111');
  const b = device('dev_bbbb2222');
  const historyA = [];
  const dose = logOn(a, historyA, { timestamp: at(14, 11, 0), units: 4, bg: 8, carbs: 40, window: 'Lunch' });
  const firstShare = shareAndMark(historyA, a);
  let historyB = importInto([], b, firstShare.text).history;
  assert.equal(historyB.length, 1);

  // A permanently deletes: entry removed locally, tombstone recorded.
  const afterDelete = historyA.filter((e) => e.id !== dose.id);
  recordTombstone(a, dose.id, at(14, 11, 20));
  assert.equal(unsyncedTombstones(a).length, 1);
  const tombstoneShare = shareAndMark(afterDelete, a);
  const merged = importInto(historyB, b, tombstoneShare.text);
  historyB = merged.history;
  assert.equal(historyB.length, 0);
  assert.equal(merged.plan.deletions, 1);

  // Re-importing the original share must not resurrect it.
  const again = importInto(historyB, b, firstShare.text);
  assert.equal(again.plan.added, 0);
  assert.equal(again.history.length, 0);
});

test('unsynced selection: only new/updated entries travel in an update', () => {
  const a = device('dev_aaaa1111');
  const history = [];
  logOn(a, history, { timestamp: at(14, 8, 0), units: 6, bg: 9, carbs: 60, window: 'Breakfast' });
  shareAndMark(history, a);
  assert.equal(unsyncedEntries(history, a).length, 0);
  // Nothing new: no message.
  assert.equal(buildSyncShareMessage(history, SETTINGS, a, { now: NOW }).text, null);

  logOn(a, history, { timestamp: at(14, 11, 0), units: 2, bg: 10, carbs: 20, window: 'Lunch' });
  const update = buildSyncShareMessage(history, SETTINGS, a, { now: NOW });
  assert.equal(update.included.length, 1);
  assert.equal(update.payload.total, 2);
  // Cancelled share: not marked, so it is offered again next time.
  assert.equal(unsyncedEntries(history, a).length, 1);
});

test('gap warning: incremental share into a log missing earlier entries', () => {
  const a = device('dev_aaaa1111');
  const historyA = [];
  logOn(a, historyA, { timestamp: at(14, 8, 0), units: 6, bg: 9, carbs: 60, window: 'Breakfast' });
  logOn(a, historyA, { timestamp: at(14, 9, 0), units: 2, bg: 10, carbs: 20, window: 'Breakfast' });
  shareAndMark(historyA, a);
  logOn(a, historyA, { timestamp: at(14, 11, 0), units: 3, bg: 11, carbs: 30, window: 'Lunch' });
  const update = shareAndMark(historyA, a); // only seq 3

  const b = device('dev_bbbb2222');
  const parsed = parseSyncShareMessage(update.text, { now: NOW });
  assert.equal(parsed.ok, true);
  const planEmpty = planSyncMerge([], parsed.share, b.tombstones);
  assert.equal(planEmpty.gap.gap, true);
  assert.match(planEmpty.gap.message, /update, not a full log/);
  assert.match(planEmpty.gap.message, /full sync share/);

  // A full share has no gap and brings the whole log.
  const full = buildSyncShareMessage(historyA, SETTINGS, a, { now: NOW, full: true });
  const parsedFull = parseSyncShareMessage(full.text, { now: NOW });
  assert.equal(parsedFull.share.full, true);
  assert.equal(parsedFull.share.entries.length, 3);
  assert.equal(planSyncMerge([], parsedFull.share, []).gap.gap, false);
});

test('checksum/manifest mismatch and hostile payloads are rejected whole', () => {
  const a = device('dev_aaaa1111');
  const history = [];
  logOn(a, history, { timestamp: at(14, 11, 0), units: 5, bg: 8, carbs: 50, window: 'Lunch' });
  const built = buildSyncShareMessage(history, SETTINGS, a, { now: NOW });

  // Truncated block.
  const truncated = built.text.slice(0, built.text.indexOf(SHARE_BLOCK_END) - 40) + '\n' + SHARE_BLOCK_END;
  assert.equal(parseSyncShareMessage(truncated, { now: NOW }).ok, false);
  // Altered character inside the block.
  const blockStart = built.text.indexOf(SHARE_BLOCK_START) + SHARE_BLOCK_START.length + 5;
  const altered =
    built.text.slice(0, blockStart) +
    (built.text[blockStart] === 'A' ? 'B' : 'A') +
    built.text.slice(blockStart + 1);
  const alteredResult = parseSyncShareMessage(altered, { now: NOW });
  assert.equal(alteredResult.ok, false);
  assert.match(alteredResult.error, /integrity|damaged/);
  // Summary-only share cannot import.
  assert.equal(parseSyncShareMessage('GlycoBalance log — 5.00 U', { now: NOW }).ok, false);
  assert.equal(parseSyncShareMessage('', { now: NOW }).ok, false);

  // Hostile payload values (valid checksum, invalid clinical data).
  const hostile = structuredClone(built.payload);
  hostile.e[0][6] = 999; // units
  hostile.ids = 'deadbeef';
  // Re-encode via a fresh build path is not available; use parse of a
  // hand-built block through the same encoding the app uses.
  const encoded = Buffer.from(JSON.stringify(hostile), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  // FNV-1a identical to familyshare.js shareHash.
  let hash = 0x811c9dc5;
  for (let i = 0; i < encoded.length; i++) {
    hash ^= encoded.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const block = `${SHARE_BLOCK_START}\n${encoded}.${hash.toString(16).padStart(8, '0')}\n${SHARE_BLOCK_END}`;
  const hostileResult = parseSyncShareMessage(block, { now: NOW });
  assert.equal(hostileResult.ok, false);
  assert.match(hostileResult.error, /invalid dose/);
});

test('busy week fits one message; oversize full log is refused, not truncated', () => {
  const a = device('dev_aaaa1111');
  const history = [];
  // 6 doses a day for 7 days + a ketone check most days.
  for (let day = 7; day <= 13; day++) {
    for (let i = 0; i < 6; i++) {
      logOn(a, history, {
        timestamp: at(day, 7 + i * 2, 15),
        units: 4 + (i % 3),
        bg: 7 + (i % 5),
        carbs: 40 + i * 5,
        window: 'Breakfast'
      });
    }
    logOn(a, history, { type: 'ketone', timestamp: at(day, 21, 0), ketones: 0.4, bg: 15.1 });
  }
  const full = buildSyncShareMessage(history, SETTINGS, a, { now: NOW, full: true });
  assert.ok(full.text, 'busy week should fit');
  assert.equal(full.included.length, 49);
  assert.ok(full.size < 15000, `message was ${full.size} chars`);
  const parsed = parseSyncShareMessage(full.text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.entries.length, 49);

  const tooLarge = buildSyncShareMessage(history, SETTINGS, a, {
    now: NOW,
    full: true,
    maxLength: 1000
  });
  assert.equal(tooLarge.tooLarge, true);
  assert.equal(tooLarge.text, null);
});

test('sync state persists; entry identity is device-scoped with sequence', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  const a = device('dev_aaaa1111');
  const history = [];
  const entry = logOn(a, history, { timestamp: at(14, 11, 0), units: 5, bg: 8, carbs: 50, window: 'Lunch' });
  assert.match(entry.id, /^dose_aaaa1111_/);
  assert.equal(entry.seq, 1);
  assert.equal(entry.origin, 'dev_aaaa1111');
  assert.equal(entry.updatedAt, entry.timestamp);
  markShared(a, [entry], [], NOW);
  a.lastSync = { at: NOW, added: 1, updated: 0, duplicates: 2, sharedAt: NOW };
  assert.equal(saveSyncState(a, storage), true);
  const loaded = loadSyncState(storage);
  assert.equal(loaded.deviceId, 'dev_aaaa1111');
  assert.equal(loaded.seqCounter, 1);
  assert.equal(loaded.shared[entry.id], entry.updatedAt);
  assert.equal(loaded.lastSync.added, 1);
  assert.equal(unsyncedEntries(history, loaded).length, 0);
});

test('legacy entries migrate with updatedAt fallback and sync intact', () => {
  const migrated = migrate({
    settings: { dia: 4, targetBg: 5.5 },
    history: [
      { id: 'old1', type: 'dose', timestamp: at(14, 11, 0), units: 5, bg: 8, carbs: 50, window: 'Lunch' },
      { id: 'old2', type: 'dose', timestamp: at(14, 10, 0), units: 3, bg: 9, carbs: 30, deleted: true, deletedAt: at(14, 10, 30) }
    ]
  });
  assert.equal(migrated.history.find((e) => e.id === 'old1').updatedAt, at(14, 11, 0));
  assert.equal(migrated.history.find((e) => e.id === 'old2').updatedAt, at(14, 10, 30));
  // Legacy log can full-share and merge without duplicates.
  const a = device('dev_aaaa1111');
  const built = buildSyncShareMessage(migrated.history, SETTINGS, a, { now: NOW, full: true });
  const b = device('dev_bbbb2222');
  const first = importInto([], b, built.text);
  assert.equal(first.plan.added, 2);
  assert.equal(importInto(first.history, b, built.text).plan.added, 0);
});

test('reminder decision queues behind guidance/prompt, shows otherwise', () => {
  assert.equal(shareReminderAction({ entryType: 'dose' }), 'show');
  assert.equal(shareReminderAction({ entryType: 'ketone', guidanceOpen: true }), 'queue');
  assert.equal(shareReminderAction({ entryType: 'ketone-declined', promptOpen: true }), 'queue');
  assert.equal(shareReminderAction({ entryType: 'other' }), 'none');
});

test('family sync UI is wired: preview, merge, settings review, reminder', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /id="syncStatus"/);
  assert.match(html, /id="sharedImportText"/);
  assert.match(html, /id="syncPreview"/);
  assert.match(html, /id="syncMergeBtn"[^>]*>OK — merge log and settings</);
  assert.match(html, /id="syncSettingsList"/);
  assert.match(html, /id="syncSettingsAcceptAll"/);
  assert.match(html, /id="syncSettingsAcceptNone"/);
  assert.match(html, /id="shareReminder"/);
  assert.match(html, /Share update/);
  assert.match(html, /Not now/);
  assert.match(html, /never duplicated/);
  assert.match(ui, /planSyncMerge/);
  assert.match(ui, /queueShareReminder\(entry\)/);
  assert.match(ui, /markShared\(syncState/);
  // No WhatsApp deep link carrying personal data, no server sync.
  assert.doesNotMatch(ui + html, /wa\.me|api\.whatsapp\.com|whatsapp:\/\//);
});
