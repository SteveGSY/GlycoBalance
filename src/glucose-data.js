/**
 * Glucose history for the Data tab: local storage, statistics and
 * chart geometry. Pure helpers, no DOM.
 *
 * Readings live on this device only, under their own localStorage
 * key — never in app state, so family shares, backups and exports
 * can never include them. Stored compactly as [epochMinute, mgdl]
 * pairs, deduped by minute, pruned to 90 days.
 */

export const GLUCOSE_STORAGE_KEY = 'glycobalance_glucose_v1';
export const GLUCOSE_RETENTION_DAYS = 90;
export const GLUCOSE_GAP_MS = 20 * 60 * 1000;
export const TARGET_LOW_MMOL = 3.9;
export const TARGET_HIGH_MMOL = 10.0;
export const VERY_LOW_MMOL = 3.0;
export const VERY_HIGH_MMOL = 13.9;

const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;

export function mgdlToMmolValue(mgdl) {
  const value = Number(mgdl);
  return Number.isFinite(value) ? value * 0.0555 : null;
}

/**
 * Normalise readings from any shape we produce — {timestamp, mgdl}
 * objects or stored [epochMinute, mgdl] pairs — into a sorted,
 * deduped [{timestamp, mgdl, mmol}] list. Dedupe is by minute; the
 * last copy of a minute wins. Implausible values are dropped.
 */
export function normalizeReadings(rows) {
  const byMinute = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    let timestamp;
    let mgdl;
    if (Array.isArray(row)) {
      timestamp = Number(row[0]) * MINUTE;
      mgdl = Number(row[1]);
    } else if (row && typeof row === 'object') {
      timestamp = Number(row.timestamp);
      mgdl = Number(row.mgdl);
    } else {
      continue;
    }
    if (!Number.isFinite(timestamp) || timestamp <= 0) continue;
    if (!Number.isFinite(mgdl) || mgdl < 20 || mgdl > 600) continue;
    const minute = Math.round(timestamp / MINUTE);
    byMinute.set(minute, {
      timestamp: minute * MINUTE,
      mgdl: Math.round(mgdl),
      mmol: mgdlToMmolValue(Math.round(mgdl))
    });
  }
  return [...byMinute.values()].sort((a, b) => a.timestamp - b.timestamp);
}

/** Drop readings older than the retention window (and far-future ones). */
export function pruneReadings(readings, now = Date.now(), retentionDays = GLUCOSE_RETENTION_DAYS) {
  const cutoff = now - retentionDays * DAY;
  const futureLimit = now + 15 * MINUTE;
  return normalizeReadings(readings).filter(
    (r) => r.timestamp >= cutoff && r.timestamp <= futureLimit
  );
}

/** Merge freshly fetched readings into stored history, deduped + pruned. */
export function mergeReadings(existing, incoming, now = Date.now()) {
  return pruneReadings([...(existing || []), ...(incoming || [])], now);
}

export function readingsInWindow(readings, start, end) {
  return normalizeReadings(readings).filter(
    (r) => r.timestamp >= start && r.timestamp <= end
  );
}

/* --------------------------------------------------------- storage */

export function normalizeMarkers(rows) {
  const byKey = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    let timestamp, units, carbs, source;
    if (Array.isArray(row)) {
      timestamp = Number(row[0]) * MINUTE;
      units = Number(row[1]) || 0;
      carbs = Number(row[2]) || 0;
      source = row[3] === 1 ? 'glooko' : 'imported';
    } else if (row && typeof row === 'object') {
      timestamp = Number(row.timestamp);
      units = Number(row.units) || 0;
      carbs = Number(row.carbs) || 0;
      source = typeof row.source === 'string' ? row.source : 'imported';
    } else continue;
    if (!Number.isFinite(timestamp) || timestamp <= 0) continue;
    if (!(units > 0) && !(carbs > 0)) continue;
    if (units > 100 || carbs > 1000) continue;
    const minute = Math.round(timestamp / MINUTE);
    const marker = {
      id: `imported_${minute}_${units}_${carbs}`,
      timestamp: minute * MINUTE,
      units: Number(units.toFixed(2)),
      carbs: Math.round(carbs),
      source,
      imported: true
    };
    byKey.set(`${minute}|${marker.units}|${marker.carbs}`, marker);
  }
  return [...byKey.values()].sort((a, b) => a.timestamp - b.timestamp);
}

export function mergeMarkers(existing, incoming, now = Date.now()) {
  const cutoff = now - GLUCOSE_RETENTION_DAYS * DAY;
  return normalizeMarkers([...(existing || []), ...(incoming || [])])
    .filter((m) => m.timestamp >= cutoff && m.timestamp <= now + 15 * MINUTE);
}

export function loadGlucoseHistory(storage = globalThis.localStorage) {
  const empty = { readings: [], smbg: [], markers: [], lastFetch: null };
  try {
    const raw = storage && storage.getItem(GLUCOSE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      readings: pruneReadings(parsed.readings),
      smbg: pruneReadings(parsed.smbg),
      markers: mergeMarkers(parsed.markers, []),
      lastFetch: Number.isFinite(parsed.lastFetch) ? parsed.lastFetch : null
    };
  } catch {
    return empty;
  }
}

function serialize(readings, lastFetch, extras = {}) {
  return JSON.stringify({
    v: 1,
    lastFetch: lastFetch ?? null,
    readings: readings.map((r) => [Math.round(r.timestamp / MINUTE), r.mgdl]),
    smbg: (extras.smbg || []).map((r) => [Math.round(r.timestamp / MINUTE), r.mgdl]),
    markers: (extras.markers || []).map((m) => [
      Math.round(m.timestamp / MINUTE), m.units, m.carbs, m.source === 'glooko' ? 1 : 0
    ])
  });
}

/**
 * Save history, shrinking the retention window if the phone's
 * storage quota refuses (90 → 30 → 7 days) rather than failing.
 * Returns {ok, readings, retentionDays} with what actually saved.
 */
export function saveGlucoseHistory(readings, lastFetch, storage = globalThis.localStorage, now = Date.now(), extras = {}) {
  if (!storage) return { ok: false, readings: normalizeReadings(readings), retentionDays: 0 };
  for (const days of [GLUCOSE_RETENTION_DAYS, 30, 7]) {
    const pruned = pruneReadings(readings, now, days);
    try {
      storage.setItem(GLUCOSE_STORAGE_KEY, serialize(pruned, lastFetch, {
        smbg: pruneReadings(extras.smbg || [], now, days),
        markers: mergeMarkers(extras.markers || [], [], now)
      }));
      return { ok: true, readings: pruned, retentionDays: days };
    } catch {
      // Quota or private-mode refusal: try a shorter history.
    }
  }
  return { ok: false, readings: pruneReadings(readings, now), retentionDays: 0 };
}

export function clearGlucoseHistory(storage = globalThis.localStorage) {
  try {
    if (storage) storage.removeItem(GLUCOSE_STORAGE_KEY);
  } catch {
    // In-memory copy is dropped by the caller.
  }
}

/* -------------------------------------------------------- statistics */

export function rangeClass(mmol) {
  if (!Number.isFinite(mmol)) return 'unknown';
  if (mmol < VERY_LOW_MMOL) return 'very-low';
  if (mmol < TARGET_LOW_MMOL) return 'low';
  if (mmol <= TARGET_HIGH_MMOL) return 'in-range';
  if (mmol <= VERY_HIGH_MMOL) return 'high';
  return 'very-high';
}

/**
 * Glooko-style summary statistics for a set of readings.
 * Percentages are of readings (5-minute CGM cadence ≈ time).
 * Returns null when there is nothing to summarise.
 */
export function glucoseStats(readings, { start = null, end = null } = {}) {
  const rows = normalizeReadings(readings);
  if (!rows.length) return null;
  const values = rows.map((r) => r.mgdl);
  const count = rows.length;
  const mean = values.reduce((a, b) => a + b, 0) / count;
  const sorted = [...values].sort((a, b) => a - b);
  const median = count % 2
    ? sorted[(count - 1) / 2]
    : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / count;
  const sd = Math.sqrt(variance);
  const pct = (n) => (n / count) * 100;
  const inRange = rows.filter((r) => r.mmol >= TARGET_LOW_MMOL && r.mmol <= TARGET_HIGH_MMOL).length;
  const below = rows.filter((r) => r.mmol < TARGET_LOW_MMOL).length;
  const veryLow = rows.filter((r) => r.mmol < VERY_LOW_MMOL).length;
  const above = rows.filter((r) => r.mmol > TARGET_HIGH_MMOL).length;
  const veryHigh = rows.filter((r) => r.mmol > VERY_HIGH_MMOL).length;
  const gmiPercent = 3.31 + 0.02392 * mean;
  // Sensor active: readings present vs 5-minute slots in the window.
  let activePercent = null;
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    const expected = Math.floor((end - start) / (5 * MINUTE)) + 1;
    activePercent = Math.min(100, (count / expected) * 100);
  }
  return {
    count,
    firstAt: rows[0].timestamp,
    lastAt: rows[count - 1].timestamp,
    meanMgdl: mean,
    meanMmol: mgdlToMmolValue(mean),
    medianMmol: mgdlToMmolValue(median),
    sdMmol: mgdlToMmolValue(sd),
    cvPercent: mean > 0 ? (sd / mean) * 100 : null,
    gmiPercent,
    gmiMmolMol: 12.71 + 4.70587 * mgdlToMmolValue(mean),
    inRangePercent: pct(inRange),
    belowPercent: pct(below),
    veryLowPercent: pct(veryLow),
    abovePercent: pct(above),
    veryHighPercent: pct(veryHigh),
    activePercent,
    lowestMmol: mgdlToMmolValue(sorted[0]),
    highestMmol: mgdlToMmolValue(sorted[count - 1])
  };
}

/* ------------------------------------------------------------ chart */

/** Split readings into drawable segments; gaps over 20 min break the line. */
export function chartSegments(readings, gapMs = GLUCOSE_GAP_MS) {
  const rows = normalizeReadings(readings);
  const segments = [];
  let current = [];
  for (const row of rows) {
    const prev = current[current.length - 1];
    if (prev && row.timestamp - prev.timestamp > gapMs) {
      segments.push(current);
      current = [];
    }
    current.push(row);
  }
  if (current.length) segments.push(current);
  return segments;
}

/**
 * No-data gaps between readings (over 20 min). Gaps are shown as
 * gaps, never filled with invented readings; they sync naturally
 * because the synced history simply has no readings there.
 */
export function glucoseGaps(readings, gapMs = GLUCOSE_GAP_MS) {
  const rows = normalizeReadings(readings);
  const gaps = [];
  for (let i = 1; i < rows.length; i += 1) {
    const from = rows[i - 1].timestamp;
    const to = rows[i].timestamp;
    if (to - from > gapMs) gaps.push({ from, to, minutes: Math.round((to - from) / 60000) });
  }
  return gaps;
}

/**
 * Geometry for the hand-rolled SVG chart: scaled points per segment,
 * y-axis ticks and target-band position. Pure, so it is unit-tested;
 * the UI only turns this into SVG nodes.
 */
export function chartGeometry(readings, { start, end, width = 640, height = 300 } = {}) {
  const rows = readingsInWindow(readings, start, end);
  const pad = { left: 34, right: 10, top: 12, bottom: 24 };
  const plotW = Math.max(10, width - pad.left - pad.right);
  const plotH = Math.max(10, height - pad.top - pad.bottom);
  const maxMmol = rows.length ? Math.max(...rows.map((r) => r.mmol)) : 0;
  const yMin = 2;
  const yMax = Math.min(22, Math.max(12, Math.ceil(maxMmol + 1)));
  const x = (t) => pad.left + ((t - start) / Math.max(1, end - start)) * plotW;
  const y = (mmol) =>
    pad.top + plotH - ((Math.min(yMax, Math.max(yMin, mmol)) - yMin) / (yMax - yMin)) * plotH;
  const tickStep = yMax - yMin > 14 ? 4 : 2;
  const yTicks = [];
  for (let v = Math.ceil(yMin / tickStep) * tickStep; v <= yMax; v += tickStep) {
    yTicks.push({ value: v, y: y(v) });
  }
  const segments = chartSegments(rows).map((segment) =>
    segment.map((r) => ({
      x: x(r.timestamp),
      y: y(r.mmol),
      timestamp: r.timestamp,
      mmol: r.mmol,
      range: rangeClass(r.mmol)
    }))
  );
  return {
    width,
    height,
    pad,
    yMin,
    yMax,
    yTicks,
    targetBand: { top: y(TARGET_HIGH_MMOL), bottom: y(TARGET_LOW_MMOL) },
    hypoY: y(TARGET_LOW_MMOL),
    segments,
    xForTime: x,
    yForMmol: y,
    count: rows.length
  };
}

/** Insulin/carbs markers from the log for a chart window. */
export function markersInWindow(history, start, end) {
  return (Array.isArray(history) ? history : [])
    .filter((h) =>
      h && h.type === 'dose' && h.deleted !== true &&
      Number.isFinite(h.timestamp) && h.timestamp >= start && h.timestamp <= end &&
      (Number(h.units) > 0 || Number(h.carbs) > 0)
    )
    .map((h) => ({
      id: h.id,
      timestamp: h.timestamp,
      units: Number(h.units) > 0 ? Number(h.units) : 0,
      carbs: Number(h.carbs) > 0 ? Number(h.carbs) : 0,
      window: typeof h.window === 'string' ? h.window : ''
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

/* ------------------------------------------- informative summaries */

/** Low-glucose episodes: runs below 3.9, broken by recovery or a data gap. */
export function hypoEpisodes(readings) {
  const rows = normalizeReadings(readings);
  const episodes = [];
  let current = null;
  for (const row of rows) {
    const low = row.mmol < TARGET_LOW_MMOL;
    if (low && current && row.timestamp - current.lastAt <= GLUCOSE_GAP_MS) {
      current.lastAt = row.timestamp;
      current.count += 1;
      current.lowestMmol = Math.min(current.lowestMmol, row.mmol);
    } else if (low) {
      if (current) episodes.push(current);
      current = { startAt: row.timestamp, lastAt: row.timestamp, count: 1, lowestMmol: row.mmol };
    } else if (current) {
      episodes.push(current);
      current = null;
    }
  }
  if (current) episodes.push(current);
  return episodes.map((e) => ({
    ...e,
    minutes: e.count * 5
  }));
}

function localDayKey(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Per-calendar-day time in range, for best/worst day. */
export function dailySummaries(readings) {
  const byDay = new Map();
  for (const row of normalizeReadings(readings)) {
    const key = localDayKey(row.timestamp);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(row);
  }
  return [...byDay.entries()].map(([key, rows]) => {
    const stats = glucoseStats(rows);
    const [y, m, d] = key.split('-').map(Number);
    return { date: new Date(y, m, d), ...stats };
  }).sort((a, b) => a.date - b.date);
}

/** Best/worst day by time in range; needs at least ~6h of readings. */
export function bestWorstDays(readings, minReadings = 72) {
  const days = dailySummaries(readings).filter((d) => d.count >= minReadings);
  if (!days.length) return { best: null, worst: null, days: days.length };
  const sorted = [...days].sort((a, b) => b.inRangePercent - a.inRangePercent);
  return { best: sorted[0], worst: sorted[sorted.length - 1], days: days.length };
}

/** Overnight (00:00–06:00 local) statistics. */
export function overnightStats(readings) {
  const rows = normalizeReadings(readings).filter((r) => {
    const h = new Date(r.timestamp).getHours();
    return h >= 0 && h < 6;
  });
  return rows.length ? glucoseStats(rows) : null;
}

/** Insulin/carbs per day from the dose log over a window. */
export function logbookAverages(history, start, end) {
  const entries = markersInWindow(history, start, end);
  if (!entries.length) return null;
  const days = Math.max(1, (end - start) / DAY);
  const totalUnits = entries.reduce((sum, e) => sum + e.units, 0);
  const totalCarbs = entries.reduce((sum, e) => sum + e.carbs, 0);
  return {
    entries: entries.length,
    days,
    totalUnits,
    totalCarbs,
    unitsPerDay: totalUnits / days,
    carbsPerDay: totalCarbs / days
  };
}

/**
 * Rough HbA1c estimate from logged glucose values. Sparse logged
 * readings are biased (often pre-meal), so this is a secondary,
 * clearly-caveated figure next to the CGM GMI — never dose maths.
 */
export function logbookGlucoseEstimate(history, start, end) {
  const values = (Array.isArray(history) ? history : [])
    .filter((h) => h && h.deleted !== true && h.type === 'dose' &&
      Number.isFinite(h.timestamp) && h.timestamp >= start && h.timestamp <= end &&
      Number.isFinite(Number(h.bg)) && Number(h.bg) >= 1 && Number(h.bg) <= 35)
    .map((h) => Number(h.bg));
  if (values.length < 5) return null;
  const meanMmol = values.reduce((a, b) => a + b, 0) / values.length;
  const meanMgdl = meanMmol / 0.0555;
  return {
    count: values.length,
    meanMmol,
    gmiPercent: 3.31 + 0.02392 * meanMgdl,
    gmiMmolMol: 12.71 + 4.70587 * meanMmol
  };
}

/** Reliability wording for a GMI estimate. */
export function gmiReliability({ days = 0, activePercent = null } = {}) {
  if (days >= 14 && activePercent !== null && activePercent >= 70) {
    return { level: 'good', text: 'Based on at least 14 days with good sensor coverage — the most meaningful estimate.' };
  }
  if (days >= 7) {
    return { level: 'early', text: 'Early estimate — most meaningful with at least 14 days and 70% sensor active.' };
  }
  return { level: 'very-early', text: 'Very early estimate from little data — not comparable to a lab HbA1c yet. It settles as history builds.' };
}
