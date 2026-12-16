import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import {
  GLUCOSE_STORAGE_KEY,
  bestWorstDays,
  chartGeometry,
  chartSegments,
  clearGlucoseHistory,
  glucoseStats,
  gmiReliability,
  hypoEpisodes,
  loadGlucoseHistory,
  logbookAverages,
  logbookGlucoseEstimate,
  markersInWindow,
  mergeMarkers,
  mergeReadings,
  normalizeReadings,
  overnightStats,
  rangeClass,
  saveGlucoseHistory
} from '../src/glucose-data.js';
import { fetchGlucoseHistory, parseGlucoseReadings } from '../src/dexcom.js';
import {
  applyGlookoImport,
  glookoImportPreview,
  parseCsv,
  parseGlookoFiles,
  parseGlookoTimestamp,
  readZipCsvFiles
} from '../src/glooko-import.js';
import { buildExport, defaultState } from '../src/state.js';

const NOW = new Date(2026, 11, 15, 18, 0).getTime();
const MIN = 60000;

function memoryStorage(failAfterBytes = Infinity) {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > failAfterBytes) throw new Error('quota');
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
    map
  };
}

function series(start, mgdlList, stepMin = 5) {
  return mgdlList.map((mgdl, i) => ({ timestamp: start + i * stepMin * MIN, mgdl }));
}

test('readings normalise, dedupe by minute, sort and drop implausible', () => {
  const rows = normalizeReadings([
    { timestamp: NOW, mgdl: 120 },
    { timestamp: NOW - 5 * MIN, mgdl: 110 },
    { timestamp: NOW + 20000, mgdl: 130 },
    { timestamp: NOW - 10 * MIN, mgdl: 5 },
    [Math.round((NOW - 15 * MIN) / MIN), 100],
    null,
    { timestamp: 'x', mgdl: 100 }
  ]);
  assert.deepEqual(rows.map((r) => r.mgdl), [100, 110, 130]);
  assert.equal(rows[2].mmol.toFixed(1), '7.2');
});

test('merge prunes to 90 days and dedupes against Dexcom history', () => {
  const existing = series(NOW - 10 * MIN, [100, 110, 120]);
  const incoming = [
    { timestamp: NOW - 5 * MIN, mgdl: 115 },
    { timestamp: NOW + 5 * MIN, mgdl: 125 },
    { timestamp: NOW - 100 * 24 * 3600000, mgdl: 90 }
  ];
  const merged = mergeReadings(existing, incoming, NOW);
  assert.deepEqual(merged.map((r) => r.mgdl), [100, 115, 120, 125]);
});

test('history storage: own key, compact, quota shrink, clear wipes', () => {
  const storage = memoryStorage();
  const readings = series(NOW - 60 * MIN, Array.from({ length: 13 }, () => 120));
  const saved = saveGlucoseHistory(readings, NOW, storage, NOW, {
    smbg: [{ timestamp: NOW, mgdl: 110 }],
    markers: [{ timestamp: NOW, units: 5, carbs: 50, source: 'glooko' }]
  });
  assert.equal(saved.ok, true);
  assert.deepEqual([...storage.map.keys()], [GLUCOSE_STORAGE_KEY]);
  const loaded = loadGlucoseHistory(storage);
  assert.equal(loaded.readings.length, 13);
  assert.equal(loaded.smbg.length, 1);
  assert.equal(loaded.markers.length, 1);
  assert.equal(loaded.lastFetch, NOW);
  clearGlucoseHistory(storage);
  assert.deepEqual(loadGlucoseHistory(storage).readings, []);

  // Quota: a tiny limit forces retention shrink instead of throwing.
  const tight = memoryStorage(400);
  const many = series(NOW - 60 * 24 * 3600000, Array.from({ length: 500 }, () => 120), 60);
  const shrunk = saveGlucoseHistory(many, NOW, tight, NOW);
  assert.ok(shrunk.retentionDays <= 30);
});

test('stats: time in/below/above, average, GMI, CV, active, extremes', () => {
  // 70, 60 (low), 100, 180 (10.0 in), 200 (high), 260 (very high), 50 (very low)
  const rows = series(NOW - 30 * MIN, [70, 60, 100, 180, 200, 260, 50]);
  const stats = glucoseStats(rows, { start: NOW - 30 * MIN, end: NOW });
  assert.equal(stats.count, 7);
  assert.equal(Math.round(stats.inRangePercent), 29);
  assert.equal(Math.round(stats.belowPercent), 43);
  assert.equal(Math.round(stats.veryLowPercent), 14);
  assert.equal(Math.round(stats.abovePercent), 29);
  assert.equal(Math.round(stats.veryHighPercent), 14);
  assert.equal(stats.lowestMmol.toFixed(1), '2.8');
  assert.equal(stats.highestMmol.toFixed(1), '14.4');
  assert.equal(stats.activePercent, 100);
  // GMI formulas (Bergenstal): % from mg/dL, mmol/mol from mmol/L.
  const meanMgdl = (70 + 60 + 100 + 180 + 200 + 260 + 50) / 7;
  assert.ok(Math.abs(stats.gmiPercent - (3.31 + 0.02392 * meanMgdl)) < 1e-9);
  assert.ok(Math.abs(stats.gmiMmolMol - (12.71 + 4.70587 * meanMgdl * 0.0555)) < 1e-9);
  assert.ok(stats.cvPercent > 0);
  assert.equal(glucoseStats([]), null);
  assert.equal(rangeClass(2.9), 'very-low');
  assert.equal(rangeClass(3.9), 'in-range');
  assert.equal(rangeClass(10.0), 'in-range');
  assert.equal(rangeClass(14), 'very-high');
});

test('GMI known values and reliability wording', () => {
  // Mean 154 mg/dL ≈ 8.5 mmol/L → GMI ≈ 7.0% / 53 mmol/mol.
  const stats = glucoseStats(series(NOW, Array.from({ length: 20 }, () => 154)));
  assert.equal(stats.gmiPercent.toFixed(1), '7.0');
  assert.equal(Math.round(stats.gmiMmolMol), 53);
  assert.equal(gmiReliability({ days: 14, activePercent: 80 }).level, 'good');
  assert.equal(gmiReliability({ days: 14, activePercent: 50 }).level, 'early');
  assert.equal(gmiReliability({ days: 1, activePercent: 100 }).level, 'very-early');
});

test('chart segments break on gaps; geometry scales and bands', () => {
  const rows = [
    ...series(NOW - 60 * MIN, [100, 110, 120]),
    ...series(NOW, [130, 140])
  ];
  const segments = chartSegments(rows);
  assert.equal(segments.length, 2);
  const geo = chartGeometry(rows, { start: NOW - 60 * MIN, end: NOW + 5 * MIN });
  assert.equal(geo.count, 5);
  assert.equal(geo.segments.length, 2);
  assert.ok(geo.targetBand.top < geo.targetBand.bottom);
  assert.equal(geo.hypoY, geo.targetBand.bottom);
  assert.ok(geo.yTicks.length >= 4);
  const first = geo.segments[0][0];
  assert.ok(first.x >= geo.pad.left && first.y > geo.pad.top);
});

test('markers exclude soft-deleted and non-dose entries', () => {
  const history = [
    { id: 'a', type: 'dose', timestamp: NOW - 3600000, units: 6, carbs: 60, window: 'Tea' },
    { id: 'b', type: 'dose', timestamp: NOW - 1800000, units: 2, carbs: 0, deleted: true },
    { id: 'c', type: 'ketone', timestamp: NOW - 900000, ketones: 0.4 },
    { id: 'd', type: 'dose', timestamp: NOW - 7200000, units: 4, carbs: 40 }
  ];
  const markers = markersInWindow(history, NOW - 3600000, NOW);
  assert.deepEqual(markers.map((m) => m.id), ['a']);
});

test('insights: hypo episodes, overnight, best/worst, logbook averages', () => {
  const day = new Date(2026, 11, 14, 0, 0).getTime();
  const rows = [
    ...series(day, [60, 55, 100, 110]),          // overnight hypo run
    ...series(day + 12 * 3600000, [200, 210]),   // daytime high
    ...series(day + 24 * 3600000, [65, 120])     // next day hypo
  ];
  const hypos = hypoEpisodes(rows);
  assert.equal(hypos.length, 2);
  assert.equal(hypos[0].minutes, 10);
  const overnight = overnightStats(rows);
  assert.ok(overnight.count >= 4);
  assert.ok(overnight.belowPercent > 0);

  const good = series(day, Array.from({ length: 100 }, () => 120));
  const bad = series(day + 24 * 3600000, Array.from({ length: 100 }, () => 220));
  const { best, worst } = bestWorstDays([...good, ...bad]);
  assert.equal(Math.round(best.inRangePercent), 100);
  assert.equal(Math.round(worst.inRangePercent), 0);

  const history = [
    { id: 'a', type: 'dose', timestamp: NOW - 3600000, units: 6, carbs: 60, bg: 8 },
    { id: 'b', type: 'dose', timestamp: NOW - 25 * 3600000, units: 4, carbs: 40, bg: 10 },
    { id: 'c', type: 'dose', timestamp: NOW - 49 * 3600000, units: 5, carbs: 50, bg: 9 },
    { id: 'd', type: 'dose', timestamp: NOW - 73 * 3600000, units: 5, carbs: 50, bg: 7 },
    { id: 'e', type: 'dose', timestamp: NOW - 97 * 3600000, units: 5, carbs: 50, bg: 8 },
    { id: 'f', type: 'dose', timestamp: NOW - 121 * 3600000, units: 5, carbs: 50, bg: 8 }
  ];
  const averages = logbookAverages(history, NOW - 7 * 86400000, NOW);
  assert.equal(averages.entries, 6);
  assert.ok(averages.unitsPerDay > 4 && averages.unitsPerDay < 4.4);
  const estimate = logbookGlucoseEstimate(history, NOW - 7 * 86400000, NOW);
  assert.equal(estimate.count, 6);
  assert.ok(estimate.gmiPercent > 6 && estimate.gmiPercent < 7.5);
});

test('dexcom history fetch asks for 1440 minutes / 288 readings once', async () => {
  const calls = [];
  const payload = [
    { WT: `Date(${NOW})`, Value: 126, Trend: 'Flat' },
    { WT: `Date(${NOW - 5 * MIN})`, Value: 120, Trend: 'FortyFiveUp' }
  ];
  const replies = ['"account-1"', '"session-1"', JSON.stringify(payload)];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return { ok: true, status: 200, text: async () => replies[calls.length - 1] };
  };
  const readings = await fetchGlucoseHistory(
    { account: 'a@example.com', password: 'pw', region: 'ous' }, fetchImpl
  );
  assert.equal(calls.length, 3);
  assert.equal(calls[2].body.minutes, 1440);
  assert.equal(calls[2].body.maxCount, 288);
  assert.deepEqual(readings.map((r) => r.mgdl), [120, 126]); // oldest first
  assert.equal(parseGlucoseReadings([]).length, 0);
});

/* ------------------------------------------------------- Glooko */

const CGM_MGDL = [
  'Name:Jane Doe,Date Range:2026-12-01 - 2026-12-15',
  'Timestamp,CGM Glucose Value (mg/dL),Serial Number',
  '2026-12-14 12:00:00,120,ABC123',
  '2026-12-14 12:05:00,126,ABC123',
  '2026-12-14 12:10:00,"132",ABC123'
].join('\r\n');

const CGM_MMOL = [
  'Name:Jane Doe,Date Range:2026-12-01 - 2026-12-15',
  'Timestamp,CGM Glucose Value (mmol/L),Serial Number',
  '2026-12-14 12:15:00,7.4,ABC123'
].join('\n');

const BG_CSV = [
  'Name:Jane Doe,Date Range:2026-12-01 - 2026-12-15',
  'Timestamp,Glucose Value (mmol/L),Manual,Serial Number',
  '2026-12-14 09:00:00,6.1,M,XYZ'
].join('\n');

const BOLUS_CSV = [
  'Name:Jane Doe,Date Range:2026-12-01 - 2026-12-15',
  'Timestamp,Insulin Type,BG Input (mg/dL),Carb Intake (g),Carb Ratio,Insulin Delivered (U),Serial Number',
  '2026-12-14 12:02:00,Normal,118,60,10,6.5,XYZ',
  '2026-12-14 18:02:00,Normal,0,0,,1.0,XYZ'
].join('\n');

test('glooko CSV: header line, mg/dL and mmol/L, split files, SMBG, bolus markers', () => {
  const parsed = parseGlookoFiles([
    { name: 'cgm_data_1.csv', text: CGM_MGDL },
    { name: 'cgm_data_2.csv', text: CGM_MMOL },
    { name: 'bg_data_1.csv', text: BG_CSV },
    { name: 'Insulin data/bolus_data_1.csv', text: BOLUS_CSV },
    { name: 'alarms_data_1.csv', text: 'Name:X,Date Range:2026-12-01 - 2026-12-15\nTimestamp,Alarm\n2026-12-14 10:00:00,Low' }
  ]);
  assert.equal(parsed.readings.length, 4);
  assert.deepEqual(parsed.readings.map((r) => r.mgdl), [120, 126, 132, 133]);
  assert.deepEqual(parsed.units.sort(), ['mg/dL', 'mmol/L']);
  assert.equal(parsed.smbg.length, 1);
  assert.equal(parsed.markers.length, 2);
  assert.equal(parsed.markers[0].units, 6.5);
  assert.equal(parsed.markers[0].carbs, 60);
  assert.equal(parsed.ignoredFiles, 1);
  // Local wall-clock parsing.
  const ts = parseGlookoTimestamp('2026-12-14 12:00:00');
  assert.equal(new Date(ts).getHours(), 12);
  assert.deepEqual(parseCsv('a,"b,c","d""e"\r\n1,2,3'), [['a', 'b,c', 'd"e'], ['1', '2', '3']]);
});

test('glooko preview: dedupe, cap, counts; apply merges without logbook', () => {
  const parsed = parseGlookoFiles([
    { name: 'cgm_data_1.csv', text: CGM_MGDL },
    { name: 'Insulin data/bolus_data_1.csv', text: BOLUS_CSV }
  ]);
  const existing = {
    readings: [{ timestamp: new Date(2026, 11, 14, 12, 5).getTime(), mgdl: 126 }],
    smbg: [],
    markers: []
  };
  const preview = glookoImportPreview(parsed, existing, NOW);
  assert.equal(preview.readingsTotal, 3);
  assert.equal(preview.readingsNew, 2);
  assert.equal(preview.readingsDuplicate, 1);
  assert.equal(preview.markersNew, 2);
  assert.match(preview.timezoneNote, /local time/);
  const merged = applyGlookoImport(existing, parsed, NOW);
  assert.equal(merged.readings.length, 3);
  assert.equal(merged.markers.length, 2);
  // Imported markers dedupe on re-import.
  assert.equal(mergeMarkers(merged.markers, parsed.markers, NOW).length, 2);
});

function buildZip(entries) {
  // Minimal zip writer for tests: local headers + central directory.
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, text, deflate } of entries) {
    const nameBytes = Buffer.from(name);
    const raw = Buffer.from(text);
    const data = deflate ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    chunks.push(local, nameBytes, data);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(deflate ? 8 : 0, 10);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, eocd]);
}

test('zip reader: stored and deflated CSV entries', async () => {
  const zip = buildZip([
    { name: 'export_Jane Doe/cgm_data_1.csv', text: CGM_MGDL, deflate: true },
    { name: 'export_Jane Doe/Insulin data/bolus_data_1.csv', text: BOLUS_CSV, deflate: false },
    { name: 'export_Jane Doe/readme.txt', text: 'ignore me', deflate: false }
  ]);
  const files = await readZipCsvFiles(
    zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength)
  );
  assert.equal(files.length, 2);
  const parsed = parseGlookoFiles(files);
  assert.equal(parsed.readings.length, 3);
  assert.equal(parsed.markers.length, 2);
  await assert.rejects(() => readZipCsvFiles(new ArrayBuffer(10)), /not a readable zip/);
});

test('glucose history never appears in backup export', () => {
  const storage = memoryStorage();
  saveGlucoseHistory(series(NOW, [120, 130]), NOW, storage, NOW, {
    markers: [{ timestamp: NOW, units: 5, carbs: 50, source: 'glooko' }]
  });
  const backup = JSON.stringify(buildExport(defaultState()));
  assert.doesNotMatch(backup, /glycobalance_glucose|glooko/);
  assert.deepEqual([...storage.map.keys()], [GLUCOSE_STORAGE_KEY]);
});

test('data tab UI is wired: tab, chart, stats, import, clear-all', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  for (const id of [
    'tab-data', 'view-data', 'dataCurrent', 'dataChart', 'dataMarkers',
    'dataRefreshBtn', 'dataStats', 'dataInsights', 'glookoImportBtn',
    'glookoImportFile', 'glookoImportPreview'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }
  assert.match(html, /Import Glooko export/);
  assert.match(html, /What do these mean\?/);
  assert.match(html, /Estimated long-term glucose \(HbA1c\/GMI\)/);
  assert.match(ui, /const TABS = \['calc', 'data', 'insights', 'log', 'sync', 'settings'\];/);
  assert.match(ui, /maybeAutoRefreshData\('data'\)/);
  assert.match(ui, /maybeAutoRefreshData\('insights'\)/);
  assert.match(ui, /clearGlucoseHistory\(\);/);
  assert.match(css, /grid-template-columns: repeat\(6, 1fr\);/);
});
