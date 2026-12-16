import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildDexcomComparison,
  comparisonBandText,
  dexcomAccuracySummary,
  dexcomComparisonNote,
  normalizeDexcomComparison,
  trendRateEstimate
} from '../src/dexcom-accuracy.js';
import { buildExport, defaultState, defaultSyncState, migrate } from '../src/state.js';
import { buildSyncShareMessage, parseSyncShareMessage } from '../src/familyshare.js';
import { buildLogSummary } from '../src/share.js';
import { filterLogEntries } from '../src/ui-helpers.js';

const NOW = new Date(2026, 11, 15, 21, 53).getTime();
const reading = (mmol, trendLabel = 'steady →', ageMinutes = 3) => ({
  mmol,
  timestamp: NOW - ageMinutes * 60000,
  trendLabel
});
const check = (manual, dexcom, trend = 'steady →', age = 3) =>
  buildDexcomComparison({ manualMmol: manual, reading: reading(dexcom, trend, age), checkedAt: NOW });

test('accuracy: manual vs Dexcom difference, percent, time and age', () => {
  const result = check(8.0, 7.2, 'rising slowly ↗', 4);
  assert.equal(result.manualMmol, 8.0);
  assert.equal(result.dexcomMmol, 7.2);
  assert.equal(result.differenceMmol, -0.8);
  assert.equal(result.differencePercent, -10);
  assert.equal(result.ageMinutes, 4);
  assert.equal(result.verdict, 'close-enough');
  assert.match(dexcomComparisonNote(result), /Finger-prick 8\.0 mmol\/L used for dose/);
  assert.match(dexcomComparisonNote(result), /Dexcom 7\.2 mmol\/L at \d{2}:\d{2} \(4 min ago, rising slowly ↗\)/);
  assert.match(dexcomComparisonNote(result), /Dexcom lower by 0\.8 mmol\/L \(-10%\)/);
});

test('accuracy: rough lag estimate explains fast rise/fall, no false precision', () => {
  const rising = check(10.0, 7.0, 'rising ↑');
  assert.equal(rising.largeDifference, true);
  assert.equal(rising.verdict, 'lag-explains');
  assert.equal(rising.checkSensor, false);
  assert.equal(comparisonBandText(rising), 'Lag may explain — compare when steady');
  assert.equal(rising.lag.expectedDexcomMmol % 0.5, 0);
  assert.deepEqual(rising.lag.lagMinutes, { min: 2, typical: 4, max: 6 });

  const falling = check(4.0, 7.0, 'falling ↓');
  assert.equal(falling.verdict, 'lag-explains');
  assert.equal(falling.checkSensor, false);
  assert.ok(trendRateEstimate('rising fast ↑↑').typical > trendRateEstimate('rising ↑').typical);
  assert.equal(trendRateEstimate('trend unknown'), null);
});

test('accuracy: bigger than lag explains prompts check sensor; stale is not judged', () => {
  const large = check(10.0, 7.0, 'steady →');
  assert.equal(large.verdict, 'bigger-than-lag');
  assert.equal(large.checkSensor, true);
  assert.equal(comparisonBandText(large), 'Outside 20/20 range — check sensor');

  const percentLarge = check(3.5, 5.0, 'steady →');
  assert.ok(percentLarge.absoluteDifferencePercent > 20);
  assert.equal(percentLarge.checkSensor, true);

  const stale = check(10.0, 7.0, 'steady →', 20);
  assert.equal(stale.stale, true);
  assert.equal(stale.verdict, 'too-old');
  assert.equal(stale.checkSensor, false);
  assert.match(dexcomComparisonNote(stale), /too old to judge accuracy/);
});

test('accuracy: hostile metadata is recomputed or rejected', () => {
  const good = check(8, 6, 'steady →');
  const normalized = normalizeDexcomComparison({
    ...good,
    differenceMmol: 99,
    verdict: 'close-enough',
    checkSensor: false,
    trendLabel: '<script>steady →</script>'
  }, NOW);
  assert.equal(normalized.differenceMmol, -2);
  assert.equal(normalized.verdict, 'bigger-than-lag');
  assert.doesNotMatch(normalized.trendLabel, /[<>]/);
  assert.equal(normalizeDexcomComparison({ manualMmol: 99, dexcomMmol: 6, dexcomAt: NOW, checkedAt: NOW }, NOW), null);
  assert.equal(normalizeDexcomComparison(good, NOW - 2 * 86400000), null);
});

test('accuracy: summary averages, within bands, weekly trend, stale/deleted excluded', () => {
  const entry = (id, daysAgo, manual, dexcom, trend = 'steady →', age = 3, extra = {}) => {
    const timestamp = NOW - daysAgo * 86400000;
    return {
      id,
      type: 'dose',
      timestamp,
      units: 4,
      bg: manual,
      carbs: 40,
      dexcomCheck: buildDexcomComparison({
        manualMmol: manual,
        reading: { mmol: dexcom, timestamp: timestamp - age * 60000, trendLabel: trend },
        checkedAt: timestamp
      }),
      ...extra
    };
  };
  const history = [
    entry('a', 1, 8, 7.6),
    entry('b', 2, 10, 7),
    entry('c', 9, 6, 6.2),
    entry('stale', 1, 12, 6, 'steady →', 30),
    entry('deleted', 1, 12, 6, 'steady →', 3, { deleted: true }),
    // Same check attached to ketone + dose counts once.
    { ...entry('dup', 1, 8, 7.6), type: 'ketone', ketones: 0.4 }
  ];
  const summary = dexcomAccuracySummary(history, { end: NOW });
  assert.equal(summary.count, 3);
  assert.equal(summary.staleCount, 1);
  assert.equal(summary.largeCount, 1);
  assert.equal(summary.within08Percent, 67);
  assert.equal(summary.within15Percent, 67);
  assert.equal(summary.withinReliablePercent, 67);
  assert.ok(summary.weekly.length >= 2);
  assert.equal(summary.latest[0].entry.id, 'a');
});

test('accuracy: note survives state, backup, family sync and readable summary', () => {
  const comparison = check(10, 7, 'steady →');
  const state = defaultState();
  state.history = [{
    id: 'dose_1', type: 'dose', timestamp: NOW, updatedAt: NOW,
    seq: 1, origin: 'dev_test1234', units: 5, bg: 10, carbs: 50,
    window: 'Tea', dexcomCheck: comparison
  }, {
    id: 'hypo_1', type: 'hypo-treatment', timestamp: NOW - 3600000,
    updatedAt: NOW - 3600000, seq: 2, origin: 'dev_test1234',
    carbs: 15, bg: 3.5,
    dexcomCheck: buildDexcomComparison({
      manualMmol: 3.5,
      reading: { mmol: 3.8, timestamp: NOW - 3600000 - 2 * 60000, trendLabel: 'falling slowly ↘' },
      checkedAt: NOW - 3600000
    })
  }];
  const restored = migrate(JSON.parse(JSON.stringify(buildExport(state))));
  assert.equal(restored.history[0].dexcomCheck.verdict, 'bigger-than-lag');
  assert.equal(restored.history[1].dexcomCheck.manualMmol, 3.5);

  const syncState = { ...defaultSyncState(), deviceId: 'dev_test1234' };
  const built = buildSyncShareMessage(state.history, state.settings, syncState, {
    now: NOW, full: true, quickCarbs: state.quickCarbs
  });
  assert.ok(built.text);
  assert.match(built.text, /Finger-prick 10\.0 mmol\/L used for dose/);
  assert.match(built.text, /Hypo treatment 15g fast carbs/);
  const parsed = parseSyncShareMessage(built.text, { now: NOW });
  assert.equal(parsed.ok, true, parsed.error);
  const dose = parsed.share.entries.find((entry) => entry.id === 'dose_1');
  assert.equal(dose.dexcomCheck.dexcomMmol, 7);
  assert.equal(dose.dexcomCheck.checkSensor, true);
  const hypo = parsed.share.entries.find((entry) => entry.id === 'hypo_1');
  assert.equal(hypo.dexcomCheck.manualMmol, 3.5);

  const summary = buildLogSummary(state.history, { now: NOW });
  assert.match(summary.text, /Outside 20\/20 range/);
  assert.equal(filterLogEntries(state.history, { query: 'dexcom accuracy' }).length, 2);
});

test('accuracy UI: source tracking, manual wins, confirm step, history cards', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  for (const id of ['dexcomCompare', 'dexcomCompareBadge', 'dexcomCompareMain',
    'dexcomCompareDetail', 'dexcomCompareWarning', 'dataAccuracy', 'insightsAccuracy']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /finger-prick always overrides Dexcom for the dose/);
  assert.match(html, /Get from Dexcom on its own does not create a check|Dexcom-only readings are taken as they are/);
  // Dexcom-filled: source dexcom, comparison reset, value taken as-is.
  assert.match(ui, /resetDexcomComparison\(\);\s*\n\s*glucoseSource = 'dexcom';\s*\n\s*\$\('bgInput'\)\.value = reading\.mmolText;/);
  // Editing away switches to manual and compares to original reading.
  assert.match(ui, /bgInput'\)\.addEventListener\('input'[\s\S]{0,160}clearDexcomBadge\(\);\s*\n\s*markManualGlucose\(\);/);
  assert.match(ui, /Keep lastDexcomReading: editing away from a Dexcom-filled value/);
  // Comparison fetch never writes bgInput.
  assert.match(ui, /Comparison only: never write the Dexcom value into bgInput/);
  // Large difference confirm-manual step before log, typo + wash/repeat.
  assert.match(ui, /Confirm finger-prick/);
  assert.match(ui, /no typo or wrong entry/);
  assert.match(ui, /Wash and dry hands and repeat the finger-prick/);
  assert.match(ui, /Manual is correct/);
  assert.match(ui, /Check number again/);
  assert.match(ui, /dexcomCheck\.checkSensor/);
  // Sensor checklist.
  assert.match(ui, /sensor site, expiry, trend arrow/);
  assert.match(ui, /Dexcom app status/);
  assert.match(ui, /Only calibrate if Dexcom guidance/);
  assert.match(ui, /Tell a grown-up/);
  // Log + accuracy history rendering.
  assert.match(ui, /log-dexcom-check/);
  assert.match(ui, /renderDataAccuracy\(\)/);
  assert.match(ui, /renderInsightsAccuracy\(start, end\)/);
  assert.match(css, /\.dexcom-compare\.is-large/);
  assert.match(css, /\.dexcom-compare\[hidden\]\{display:none!important\}/);
});

test('accuracy: Dexcom 20/20 reliable range, steady arrow fair comparison', () => {
  // Screenshot case: 8.7 finger-prick, 7.5 Dexcom steady = within 20%.
  const shot = check(8.7, 7.5, 'steady →', 4);
  assert.equal(shot.withinReliableRange, true);
  assert.equal(shot.steadyArrow, true);
  assert.equal(shot.verdict, 'close-enough');
  assert.deepEqual([shot.reliableRange.min, shot.reliableRange.max], [7.0, 10.4]);
  assert.equal(comparisonBandText(shot), 'Within 20/20 reliable range');
  // Below 3.9: within 1.1 mmol/L.
  assert.equal(check(3.5, 4.6, 'steady →').withinReliableRange, true);
  assert.equal(check(3.5, 4.7, 'steady →').withinReliableRange, false);
  assert.equal(check(3.5, 4.7, 'steady →').checkSensor, true);
  // At/above 3.9 boundary uses 20%.
  assert.equal(check(3.9, 4.6, 'steady →').withinReliableRange, true);
  assert.equal(check(3.9, 4.8, 'steady →').withinReliableRange, false);
});
