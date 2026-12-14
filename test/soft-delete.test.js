import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateBolus, computeIOB, isRecentDuplicateDose, summarize } from '../src/calc.js';
import {
  buildExport,
  defaultState,
  mergeHistoryEntries,
  migrate,
  restoreHistoryEntry,
  softDeleteHistoryEntry
} from '../src/state.js';
import {
  clearKetoneRequirementForEntry,
  ketoneCheckRequired,
  satisfyKetoneCheck
} from '../src/ketone.js';

const settings = { dia: 4, targetBg: 5.5, roundStep: 0.05, scheduleMode: '24h', flatIcr: 10, flatIsf: 2.5 };
const now = new Date('2026-12-14T12:00:00').getTime();
const hourAgo = now - 3600 * 1000;

test('deleted dose does not count as active insulin inside the DIA window; restore brings it back', () => {
  const dose = { id: 'd1', type: 'dose', timestamp: hourAgo, units: 8, bg: 9, carbs: 60 };
  // 1 h into a 4 h action time: 8 * (1 - 1/4) = 6 U on board.
  assert.equal(computeIOB([dose], settings, now), 6);

  const deleted = softDeleteHistoryEntry([dose], 'd1', now);
  assert.equal(deleted[0].deleted, true);
  assert.equal(deleted[0].deletedAt, now);
  assert.equal(computeIOB(deleted, settings, now), 0);
  // The recommendation rises by the full IOB that was removed.
  const withDeleted = calculateBolus({ bg: 9, carbs: 60, history: deleted }, settings, new Date(now));
  const withLive = calculateBolus({ bg: 9, carbs: 60, history: [dose] }, settings, new Date(now));
  assert.equal(withDeleted.iob, 0);
  assert.equal(Number((withDeleted.total - withLive.total).toFixed(2)), 6);

  const restored = restoreHistoryEntry(deleted, 'd1');
  assert.equal('deleted' in restored[0], false);
  assert.equal('deletedAt' in restored[0], false);
  assert.equal(computeIOB(restored, settings, now), 6);
});

test('deleted entries are excluded from stats and the duplicate guard', () => {
  const history = [
    { id: 'live', type: 'dose', timestamp: hourAgo, units: 5, bg: 8, carbs: 50 },
    { id: 'gone', type: 'dose', timestamp: hourAgo, units: 7, bg: 8, carbs: 50, deleted: true, deletedAt: now },
    { id: 'ket', type: 'ketone', timestamp: hourAgo, ketones: 1.0, bg: 15, deleted: true, deletedAt: now }
  ];
  assert.deepEqual(summarize(history, new Date(now)), { count: 1, today: 5, week: 5, total: 5 });
  // An identical dose moments after a deleted one is not a double-tap.
  const candidate = { timestamp: hourAgo + 1000, units: 7, bg: 8, carbs: 50 };
  assert.equal(isRecentDuplicateDose(history, candidate), false);
  assert.equal(isRecentDuplicateDose(history, { ...candidate, units: 5 }), true);
});

test('migrate keeps a real deleted flag, strips hostile values, old data loads live', () => {
  const state = migrate({
    history: [
      { id: 'a', type: 'dose', timestamp: hourAgo, units: 4, deleted: true, deletedAt: now },
      { id: 'b', type: 'dose', timestamp: hourAgo, units: 4, deleted: 'true', deletedAt: now },
      { id: 'c', type: 'dose', timestamp: hourAgo, units: 4, deleted: 1 },
      { id: 'd', type: 'ketone', timestamp: hourAgo, ketones: 0.4, bg: 15, deleted: true, deletedAt: 'junk' },
      { id: 'e', type: 'dose', timestamp: hourAgo, units: 4 }
    ]
  });
  const byId = Object.fromEntries(state.history.map((h) => [h.id, h]));
  assert.equal(byId.a.deleted, true);
  assert.equal(byId.a.deletedAt, now);
  assert.equal('deleted' in byId.b, false);
  assert.equal('deleted' in byId.c, false);
  assert.equal(byId.d.deleted, true);
  assert.equal(byId.d.deletedAt, null);
  assert.equal('deleted' in byId.e, false);
  // Only the live doses count: b + c + e, 3 h of action left each.
  assert.equal(computeIOB(state.history, settings, now), 9);
});

test('deleted entries survive export/import round-trip and stay out of IOB', () => {
  const state = defaultState();
  state.history = softDeleteHistoryEntry(
    [{ id: 'd1', type: 'dose', timestamp: hourAgo, units: 8, bg: 9, carbs: 60 }],
    'd1',
    now
  );
  const exported = buildExport(state);
  assert.equal(exported.history[0].deleted, true);
  const reimported = migrate(JSON.parse(JSON.stringify(exported)));
  assert.equal(reimported.history[0].deleted, true);
  assert.equal(reimported.history[0].deletedAt, now);
  assert.equal(computeIOB(reimported.history, settings, now), 0);
});

test('import merge: deleted wins over live either way, never resurrects into IOB', () => {
  const live = { id: 'd1', type: 'dose', timestamp: hourAgo, units: 8 };
  const deleted = { ...live, deleted: true, deletedAt: now };
  const deletedLater = { ...live, deleted: true, deletedAt: now + 1000 };

  // Old live backup imported over a deleted entry: stays deleted.
  assert.equal(mergeHistoryEntries([deleted], [live])[0].deleted, true);
  // Backup where it was deleted imported over a live entry: deleted.
  assert.equal(mergeHistoryEntries([live], [deleted])[0].deleted, true);
  // Both deleted: newer deletedAt wins.
  assert.equal(mergeHistoryEntries([deleted], [deletedLater])[0].deletedAt, now + 1000);
  assert.equal(mergeHistoryEntries([deletedLater], [deleted])[0].deletedAt, now + 1000);
  // Both live: incoming wins (existing import behaviour).
  assert.equal(mergeHistoryEntries([live], [{ ...live, units: 9 }])[0].units, 9);
  assert.equal(computeIOB(mergeHistoryEntries([deleted], [live]), settings, now), 0);
});

test('duplicate ids within one file: deleted copy wins in migrate', () => {
  const state = migrate({
    history: [
      { id: 'dup', type: 'dose', timestamp: hourAgo, units: 8 },
      { id: 'dup', type: 'dose', timestamp: hourAgo, units: 8, deleted: true, deletedAt: now }
    ]
  });
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].deleted, true);
  assert.equal(computeIOB(state.history, settings, now), 0);
});

test('deleting the satisfying ketone entry reinstates the forced check; restoring satisfies again', () => {
  const entry = { id: 'k1', type: 'ketone', timestamp: hourAgo, ketones: 0.4, bg: 15.2 };
  let requirement = satisfyKetoneCheck(15.2, 'high', entry.id, 'ketone');
  assert.equal(ketoneCheckRequired(15.2, 'high', requirement), false);
  // Soft-delete in the logbook clears the requirement (ui.js wiring).
  requirement = clearKetoneRequirementForEntry(requirement, entry.id);
  assert.equal(ketoneCheckRequired(15.2, 'high', requirement), true);
  // Restore with the same glucose on screen satisfies it again.
  requirement = satisfyKetoneCheck(15.2, 'high', entry.id, 'ketone');
  assert.equal(ketoneCheckRequired(15.2, 'high', requirement), false);
});

test('logbook UI marks deleted entries and offers Restore (static wiring)', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(ui, /softDeleteHistoryEntry\(state\.history, id\)/);
  assert.match(ui, /restoreHistoryEntry\(state\.history, id\)/);
  assert.match(ui, /log-deleted-badge/);
  assert.match(ui, /'Deleted'/);
  assert.match(ui, /Delete permanently/);
  assert.match(ui, /stop counting towards active insulin/);
  assert.match(css, /\.log-item-deleted \.log-main/);
  assert.match(css, /line-through/);
});
