/**
 * Glooko CSV export import: zip reading, CSV parsing and preview
 * counts. Pure helpers, no DOM, no external libraries.
 *
 * A Glooko export is a zip of CSVs (cgm_data_*.csv, bg_data_*.csv,
 * Insulin data/bolus_data_*.csv, carbs files...). Every file starts
 * with a name/date-range line, then language-specific column
 * headers, so files are identified by filename and columns by
 * position/keywords. Timestamps are local wall-clock time with no
 * timezone attached, so they are read as this phone's local time.
 * Insulin/carbs become separate imported chart markers — they are
 * never merged into the dose logbook (duplicate/active-insulin risk).
 */

import {
  GLUCOSE_RETENTION_DAYS,
  mergeMarkers,
  normalizeMarkers,
  normalizeReadings
} from './glucose-data.js';

const DAY = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------ CSV */

/** Robust CSV parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** Parse a Glooko timestamp as local wall-clock time. */
export function parseGlookoTimestamp(text) {
  const raw = String(text ?? '').trim();
  let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
  }
  m = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime();
  }
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function numeric(text) {
  if (text === null || text === undefined) return null;
  const cleaned = String(text).trim().replace(/\s/g, '').replace(',', '.');
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function detectUnit(headerRow, values) {
  const header = (headerRow || []).join(' ').toLowerCase();
  if (/mmol/.test(header)) return 'mmol/L';
  if (/mg\s*\/?\s*dl|mg\.dl/.test(header)) return 'mg/dL';
  const sorted = values.filter((v) => v !== null).sort((a, b) => a - b);
  if (!sorted.length) return 'mg/dL';
  const median = sorted[Math.floor(sorted.length / 2)];
  return median <= 35 ? 'mmol/L' : 'mg/dL';
}

function toMgdl(value, unit) {
  return unit === 'mmol/L' ? Math.round(value / 0.0555) : Math.round(value);
}

function classifyFile(name) {
  const base = String(name || '').split(/[\\/]/).pop().toLowerCase();
  if (/^cgm_data(_\d+)?\.csv$/.test(base)) return 'cgm';
  if (/^bg_data(_\d+)?\.csv$/.test(base)) return 'smbg';
  if (/bolus_data(_\d+)?\.csv$/.test(base)) return 'bolus';
  if (/manual.*insulin.*\.csv$/.test(base)) return 'manual-insulin';
  if (/(carbs|food).*\.csv$/.test(base)) return 'carbs';
  return 'other';
}

function dataRows(rows) {
  // Skip the name/date-range line when present, then the header row.
  if (!rows.length) return { header: [], rows: [] };
  let start = 0;
  const first = rows[0].join(',');
  if (/:/.test(first) && /\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4}/.test(first) &&
      parseGlookoTimestamp(rows[0][0]) === null) {
    start = 1;
  }
  const header = rows[start] || [];
  return { header, rows: rows.slice(start + 1) };
}

function parseGlucoseFile(rows) {
  const { header, rows: data } = dataRows(rows);
  const rawValues = data.map((r) => numeric(r[1]));
  const unit = detectUnit(header, rawValues);
  const readings = [];
  data.forEach((r, i) => {
    const timestamp = parseGlookoTimestamp(r[0]);
    const value = rawValues[i];
    if (timestamp === null || value === null || value <= 0) return;
    readings.push({ timestamp, mgdl: toMgdl(value, unit) });
  });
  return { readings: normalizeReadings(readings), unit };
}

function findColumn(header, patterns, fallback) {
  const lower = header.map((h) => String(h).toLowerCase());
  for (const pattern of patterns) {
    const idx = lower.findIndex((h) => pattern.test(h));
    if (idx >= 0) return idx;
  }
  return fallback;
}

function parseBolusFile(rows) {
  const { header, rows: data } = dataRows(rows);
  // Positional fallback matches the known layout: timestamp, type,
  // glucose input, carb intake (g), carb ratio, insulin delivered.
  const carbsIdx = findColumn(header, [/carb.*(intake|input|amount)|kohlenhydrataufnahme/], 3);
  const unitsIdx = findColumn(header, [/delivered|abgegeben/], 5);
  const markers = [];
  for (const r of data) {
    const timestamp = parseGlookoTimestamp(r[0]);
    if (timestamp === null) continue;
    const carbs = numeric(r[carbsIdx]) || 0;
    const units = numeric(r[unitsIdx]) || 0;
    if (units > 0 || carbs > 0) {
      markers.push({ timestamp, units, carbs, source: 'glooko' });
    }
  }
  return normalizeMarkers(markers);
}

function parseCarbsFile(rows) {
  const { header, rows: data } = dataRows(rows);
  const carbsIdx = findColumn(header, [/carb|kohlenhydrat/], 1);
  const markers = [];
  for (const r of data) {
    const timestamp = parseGlookoTimestamp(r[0]);
    const carbs = numeric(r[carbsIdx]) || 0;
    if (timestamp !== null && carbs > 0) {
      markers.push({ timestamp, units: 0, carbs, source: 'glooko' });
    }
  }
  return normalizeMarkers(markers);
}

function parseManualInsulinFile(rows) {
  const { header, rows: data } = dataRows(rows);
  const unitsIdx = findColumn(header, [/insulin|units|dose|einheiten/], 1);
  const markers = [];
  for (const r of data) {
    const timestamp = parseGlookoTimestamp(r[0]);
    const units = numeric(r[unitsIdx]) || 0;
    if (timestamp !== null && units > 0) {
      markers.push({ timestamp, units, carbs: 0, source: 'glooko' });
    }
  }
  return normalizeMarkers(markers);
}

/**
 * Parse a set of Glooko export files [{name, text}] into readings,
 * SMBG readings and imported insulin/carbs markers, with a per-file
 * summary for the import preview.
 */
export function parseGlookoFiles(files) {
  const result = {
    readings: [],
    smbg: [],
    markers: [],
    files: [],
    units: new Set(),
    ignoredFiles: 0
  };
  const allReadings = [];
  const allSmbg = [];
  const allMarkers = [];
  for (const file of Array.isArray(files) ? files : []) {
    const kind = classifyFile(file && file.name);
    const name = String((file && file.name) || 'file');
    if (kind === 'other') {
      result.ignoredFiles += 1;
      result.files.push({ name, kind, count: 0 });
      continue;
    }
    const rows = parseCsv(file.text);
    if (kind === 'cgm' || kind === 'smbg') {
      const { readings, unit } = parseGlucoseFile(rows);
      if (readings.length) result.units.add(unit);
      (kind === 'cgm' ? allReadings : allSmbg).push(...readings);
      result.files.push({ name, kind, count: readings.length, unit });
    } else {
      const markers = kind === 'bolus'
        ? parseBolusFile(rows)
        : kind === 'carbs'
          ? parseCarbsFile(rows)
          : parseManualInsulinFile(rows);
      allMarkers.push(...markers);
      result.files.push({ name, kind, count: markers.length });
    }
  }
  result.readings = normalizeReadings(allReadings);
  result.smbg = normalizeReadings(allSmbg);
  result.markers = normalizeMarkers(allMarkers);
  result.units = [...result.units];
  return result;
}

/**
 * Preview counts against existing history: what is new, what is a
 * duplicate, and what falls outside the 90-day retention cap.
 */
export function glookoImportPreview(parsed, existing, now = Date.now()) {
  const cutoff = now - GLUCOSE_RETENTION_DAYS * DAY;
  const existingMinutes = new Set(
    normalizeReadings(existing && existing.readings).map((r) => Math.round(r.timestamp / 60000))
  );
  const existingSmbgMinutes = new Set(
    normalizeReadings(existing && existing.smbg).map((r) => Math.round(r.timestamp / 60000))
  );
  const existingMarkerKeys = new Set(
    normalizeMarkers(existing && existing.markers)
      .map((m) => `${Math.round(m.timestamp / 60000)}|${m.units}|${m.carbs}`)
  );
  const countNew = (rows, seen) => rows.filter((r) => !seen.has(Math.round(r.timestamp / 60000))).length;
  const withinCap = (rows) => rows.filter((r) => r.timestamp >= cutoff);
  const readings = parsed.readings || [];
  const smbg = parsed.smbg || [];
  const markers = parsed.markers || [];
  const all = [...readings, ...smbg, ...markers];
  return {
    files: parsed.files || [],
    ignoredFiles: parsed.ignoredFiles || 0,
    units: parsed.units || [],
    timezoneNote: 'Glooko timestamps have no timezone; they are read as this phone\u2019s local time.',
    readingsTotal: readings.length,
    readingsNew: countNew(withinCap(readings), existingMinutes),
    readingsDuplicate: readings.length - countNew(readings, existingMinutes),
    smbgTotal: smbg.length,
    smbgNew: countNew(withinCap(smbg), existingSmbgMinutes),
    markersTotal: markers.length,
    markersNew: markers.filter((m) =>
      m.timestamp >= cutoff &&
      !existingMarkerKeys.has(`${Math.round(m.timestamp / 60000)}|${m.units}|${m.carbs}`)
    ).length,
    outsideCap: all.filter((r) => r.timestamp < cutoff).length,
    retentionDays: GLUCOSE_RETENTION_DAYS,
    firstAt: all.length ? Math.min(...all.map((r) => r.timestamp)) : null,
    lastAt: all.length ? Math.max(...all.map((r) => r.timestamp)) : null
  };
}

/** Merge a confirmed import into stored history. */
export function applyGlookoImport(existing, parsed, now = Date.now()) {
  const cutoff = now - GLUCOSE_RETENTION_DAYS * DAY;
  const keep = (rows) => (rows || []).filter((r) => r.timestamp >= cutoff);
  return {
    readings: normalizeReadings([...(existing.readings || []), ...keep(parsed.readings)])
      .filter((r) => r.timestamp >= cutoff),
    smbg: normalizeReadings([...(existing.smbg || []), ...keep(parsed.smbg)])
      .filter((r) => r.timestamp >= cutoff),
    markers: mergeMarkers(existing.markers || [], keep(parsed.markers), now)
  };
}

/* ------------------------------------------------------------ zip */

/**
 * Minimal zip reader: central directory, stored + deflate entries
 * (via DecompressionStream). Returns [{name, text}] for CSV files.
 */
export async function readZipCsvFiles(buffer, DecompressionStreamImpl = globalThis.DecompressionStream) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Find End Of Central Directory record.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65536; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That file is not a readable zip. Unzip it and select the CSV files instead.');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const files = [];
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;
    if (!/\.csv$/i.test(name) || name.endsWith('/')) continue;
    // Local header: skip its name/extra to reach the data.
    if (view.getUint32(localOffset, true) !== 0x04034b50) continue;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    let text;
    if (method === 0) {
      text = decoder.decode(compressed);
    } else if (method === 8) {
      if (typeof DecompressionStreamImpl !== 'function') {
        throw new Error('This browser cannot unzip that file. Unzip it and select the CSV files instead.');
      }
      const stream = new Blob([compressed]).stream()
        .pipeThrough(new DecompressionStreamImpl('deflate-raw'));
      text = await new Response(stream).text();
    } else {
      throw new Error('That zip uses a compression this browser cannot read. Unzip it and select the CSV files instead.');
    }
    files.push({ name, text });
  }
  if (!files.length) {
    throw new Error('No CSV files were found in that zip. Check it is the Glooko export, or unzip it and select the CSV files.');
  }
  return files;
}
