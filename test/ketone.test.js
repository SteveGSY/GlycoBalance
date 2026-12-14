import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KETONE_MAX,
  NHS_KETONE_URL,
  ketoneBand,
  ketoneGuidance,
  shouldShowKetoneLog,
  validateKetoneInput
} from '../src/ketone.js';
import { calculateBolus, computeIOB, isRecentDuplicateDose, summarize } from '../src/calc.js';
import { buildExport, defaultState, migrate } from '../src/state.js';

const settings = {
  targetBg: 5.5,
  dia: 4,
  roundStep: 0.05,
  scheduleMode: '24h',
  flatIcr: 10,
  flatIsf: 2.5,
  slots: []
};

test('ketone bands follow NHS boundaries without gaps', () => {
  assert.equal(ketoneBand(0), 'normal');
  assert.equal(ketoneBand(0.5), 'normal');
  assert.equal(ketoneBand(0.6), 'slightly-high');
  assert.equal(ketoneBand(1.5), 'slightly-high');
  assert.equal(ketoneBand(1.55), 'risk');
  assert.equal(ketoneBand(1.6), 'risk');
  assert.equal(ketoneBand(3.0), 'risk');
  assert.equal(ketoneBand(3.1), 'emergency');
  assert.equal(ketoneBand(KETONE_MAX), 'emergency');
  assert.equal(ketoneBand(-0.1), null);
  assert.equal(ketoneBand(10.1), null);
  assert.equal(ketoneBand('x'), null);
});

test('guidance wording per band, symptoms override, no dose instructions', () => {
  const now = new Date('2026-12-14T10:00:00').getTime();

  const normal = ketoneGuidance(0.4, now);
  assert.match(normal.title, /Ketones 0\.4 mmol\/L — normal/);
  assert.match(normal.body, /Under 0\.6 mmol\/L is the normal range/);

  const slight = ketoneGuidance(1.0, now);
  assert.match(slight.title, /slightly high/);
  assert.match(slight.body, /Test again in 2 hours \(by 12:00\)/);
  assert.match(slight.body, /sugar-free fluids/i);
  assert.match(slight.body, /NHS 111/);
  assert.equal(slight.retestAt, now + 2 * 3600 * 1000);

  const risk = ketoneGuidance(2.0, now);
  assert.equal(risk.urgent, true);
  assert.match(risk.title, /at risk of DKA/);
  assert.match(risk.body, /diabetes care team for advice now, or get help from NHS 111/);
  assert.match(risk.body, /even if you do not feel unwell/);

  const emergency = ketoneGuidance(3.5, now);
  assert.equal(emergency.urgent, true);
  assert.match(emergency.title, /high, get urgent help now/);
  assert.match(emergency.body, /Call 999 or go to A&E now/);
  assert.match(emergency.body, /Do not drive yourself/);

  for (const g of [normal, slight, risk, emergency]) {
    assert.match(g.body, /get urgent medical help if you feel unwell/i);
    assert.match(g.body, /vomiting/);
    assert.match(g.body, /fruity-smelling breath/);
    assert.match(g.body, /follow the plan agreed with your own diabetes care team/);
    assert.match(g.body, /These levels are a guide/);
    assert.doesNotMatch(g.body, /\b\d+(\.\d+)?\s*U\b/, 'no insulin dose instructions');
    assert.doesNotMatch(g.body, /you have (diabetic ketoacidosis|DKA)/i, 'no diagnosis');
  }
  assert.match(NHS_KETONE_URL, /^https:\/\/www\.nhs\.uk\/conditions\/diabetic-ketoacidosis\/$/);
});

test('ketone log only shows when the app requests a check (glucose over 14)', () => {
  assert.equal(shouldShowKetoneLog(14.0, 'high'), false);
  assert.equal(shouldShowKetoneLog(14.1, 'high'), true);
  assert.equal(shouldShowKetoneLog(15, 'high'), true);
  assert.equal(shouldShowKetoneLog(9, 'high'), false);
  assert.equal(shouldShowKetoneLog(null, 'meal-only'), false);
  assert.equal(shouldShowKetoneLog(99, 'blocked'), false);
  assert.equal(shouldShowKetoneLog(15, 'blocked'), false);
  assert.equal(shouldShowKetoneLog(undefined, 'high'), false);
});

test('ketone input validation rejects blank, negative and absurd values', () => {
  assert.match(validateKetoneInput('').error, /Enter your blood ketone/);
  assert.match(validateKetoneInput('  ').error, /Enter your blood ketone/);
  assert.match(validateKetoneInput('-1').error, /between 0 and 10/);
  assert.match(validateKetoneInput('10.1').error, /between 0 and 10/);
  assert.match(validateKetoneInput('abc').error, /between 0 and 10/);
  assert.equal(validateKetoneInput('0').value, 0);
  assert.equal(validateKetoneInput('1.8').value, 1.8);
  assert.equal(validateKetoneInput('10').value, 10);
});

test('ketone entries never affect IOB, dose totals or duplicate guard', () => {
  const now = Date.now();
  const history = [
    { id: 'k1', type: 'ketone', timestamp: now, ketones: 2.0, band: 'risk', bg: 15.2 },
    // Even a hostile ketone row carrying units must be ignored by IOB.
    { id: 'k2', type: 'ketone', timestamp: now, ketones: 1.0, units: 20, bg: 15.2 }
  ];
  assert.equal(computeIOB(history, settings, now), 0);
  const result = calculateBolus({ bg: 15, carbs: 60, history }, settings, new Date(now));
  assert.equal(result.iob, 0);
  assert.equal(result.total, 9.8);
  assert.deepEqual(summarize(history, new Date(now)), { count: 0, today: 0, week: 0, total: 0 });
  assert.equal(
    isRecentDuplicateDose(history, { timestamp: now + 1000, units: 20, bg: 15.2, carbs: 0 }),
    false
  );
});

test('ketone entries survive export/import; old backups still import', () => {
  const now = Date.now();
  const s = defaultState();
  s.history = [
    { id: 'k1', type: 'ketone', timestamp: now, ketones: 1.8, band: 'risk', bg: 15.2 },
    { id: 'd1', type: 'dose', timestamp: now - 1000, units: 4, bg: 15.2, carbs: 60, window: '' }
  ];
  const backup = buildExport(s, '2026-12-14T00:00:00.000Z');
  const restored = migrate(JSON.parse(JSON.stringify(backup)));
  assert.equal(restored.history.length, 2);
  const ketone = restored.history.find((h) => h.type === 'ketone');
  assert.equal(ketone.ketones, 1.8);
  assert.equal(ketone.band, 'risk');
  assert.equal(ketone.bg, 15.2);
  assert.equal('units' in ketone, false);

  // Old backup with no ketone entries (and no entry types) still loads.
  const old = migrate({ history: [{ id: 'a', timestamp: now, units: 3, bg: 7, carbs: 40 }] });
  assert.equal(old.history.length, 1);
  assert.equal(old.history[0].type, 'dose');
});

test('migrate validates ketone entries and dedupes ids', () => {
  const now = Date.now();
  const s = migrate({
    history: [
      { id: 'k1', type: 'ketone', timestamp: now, ketones: 2.0, band: 'normal', bg: 15 },
      { id: 'k1', type: 'ketone', timestamp: now - 1000, ketones: 2.0, bg: 15 },
      { id: 'bad-high', type: 'ketone', timestamp: now, ketones: 99, bg: 15 },
      { id: 'bad-neg', type: 'ketone', timestamp: now, ketones: -1, bg: 15 },
      { id: 'bad-text', type: 'ketone', timestamp: now, ketones: 'x', bg: 15 }
    ]
  });
  assert.equal(s.history.length, 1);
  // Band recomputed from the value, not trusted from the file.
  assert.equal(s.history[0].band, 'risk');
});

test('guidance overlay actions per band: call links, acknowledgement, Escape', () => {
  const now = new Date('2026-12-14T10:00:00').getTime();

  const normal = ketoneGuidance(0.4, now);
  assert.equal(normal.call, null, 'no call button when normal');
  assert.equal(normal.actionLabel, "I've read this");
  assert.equal(normal.escapeDismisses, true);
  assert.equal(normal.retestLabel, null);

  const slight = ketoneGuidance(1.0, now);
  assert.equal(slight.call, null);
  assert.equal(slight.actionLabel, "I've read this");
  assert.equal(slight.escapeDismisses, true);
  assert.equal(slight.retestLabel, 'Test ketones again by 12:00');

  const risk = ketoneGuidance(2.0, now);
  assert.deepEqual(risk.call, { href: 'tel:111', label: 'Call NHS 111' });
  assert.match(risk.actionLabel, /contact my team \/ NHS 111/);
  assert.equal(risk.escapeDismisses, false, 'urgent guidance needs explicit acknowledgement');

  const emergency = ketoneGuidance(3.5, now);
  assert.deepEqual(emergency.call, { href: 'tel:999', label: 'Call 999 now' });
  assert.match(emergency.actionLabel, /getting urgent help now/);
  assert.equal(emergency.escapeDismisses, false);
});
