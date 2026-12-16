/**
 * Finger-prick versus Dexcom comparison.
 *
 * A manually entered glucose always remains the value used for the
 * dose. This module only describes how the nearest Dexcom reading
 * compared at that moment, so the log can build an accuracy history
 * over time. It never changes a dose and never judges whether a
 * sensor is medically "good" or "bad".
 */

export const DEXCOM_CHECK_STALE_MS = 15 * 60 * 1000;
export const DEXCOM_LARGE_DIFFERENCE_MMOL = 2.2;
export const DEXCOM_LARGE_DIFFERENCE_PERCENT = 20;
export const DEXCOM_LAG_MINUTES = Object.freeze({ min: 2, typical: 4, max: 6 });
// Dexcom 20/20 reliable range: finger-prick at/above 3.9 mmol/L
// (70 mg/dL), sensor within 20%; below 3.9, sensor within
// 1.1 mmol/L (20 mg/dL).
export function dexcomReliableRange(manualMmol) {
  const manual = plausibleGlucose(manualMmol);
  if (manual === null) return null;
  const allowance = manual >= 3.9 ? round(manual * 0.2, 2) : 1.1;
  return {
    min: round(Math.max(0, manual - allowance), 1),
    max: round(manual + allowance, 1),
    allowance,
    basis: manual >= 3.9 ? '20%' : '1.1 mmol/L'
  };
}

const finite = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const round = (value, places) => Number(value.toFixed(places));
const plausibleGlucose = (value) => {
  const n = finite(value);
  return n !== null && n >= 1 && n <= 40 ? round(n, 1) : null;
};
const cleanTrend = (value) =>
  typeof value === 'string' && value.trim()
    ? value.trim().replace(/[\u0000-\u001f<>]/g, '').slice(0, 40)
    : 'trend unknown';

/**
 * Rough trend rates implied by Dexcom arrows, in mmol/L per minute.
 * These are deliberately broad: Dexcom Share gives an arrow, not an
 * exact rate, so any lag adjustment is an estimate, never a precise
 * correction and never used for the dose.
 */
export function trendRateEstimate(trendLabel) {
  const text = String(trendLabel || '').toLowerCase();
  if (text.includes('rising fast')) return { min: 0.17, typical: 0.2, max: 0.25, label: 'rising fast' };
  if (text.includes('rising slowly')) return { min: 0.06, typical: 0.08, max: 0.11, label: 'rising slowly' };
  if (text.includes('rising')) return { min: 0.11, typical: 0.14, max: 0.17, label: 'rising' };
  if (text.includes('falling fast')) return { min: -0.25, typical: -0.2, max: -0.17, label: 'falling fast' };
  if (text.includes('falling slowly')) return { min: -0.11, typical: -0.08, max: -0.06, label: 'falling slowly' };
  if (text.includes('falling')) return { min: -0.17, typical: -0.14, max: -0.11, label: 'falling' };
  if (text.includes('steady')) return { min: -0.06, typical: 0, max: 0.06, label: 'steady' };
  return null;
}

function lagEstimate(manualMmol, dexcomMmol, ageMinutes, trendLabel) {
  const rate = trendRateEstimate(trendLabel);
  if (!rate) return null;
  // The sensor value is already behind blood by about 4 min on average,
  // and it is also ageMinutes old when compared. Moving it forward
  // by trend × (age + lag) gives only a rough "where Dexcom might
  // be expected to sit" range.
  const expectedAt = (ratePerMinute, lagMinutes) =>
    dexcomMmol + ratePerMinute * (ageMinutes + lagMinutes);
  const expectedValues = [
    expectedAt(rate.min, DEXCOM_LAG_MINUTES.min),
    expectedAt(rate.min, DEXCOM_LAG_MINUTES.max),
    expectedAt(rate.max, DEXCOM_LAG_MINUTES.min),
    expectedAt(rate.max, DEXCOM_LAG_MINUTES.max)
  ];
  const expectedTypical = expectedAt(rate.typical, DEXCOM_LAG_MINUTES.typical);
  const residual = manualMmol - expectedTypical;
  const residualValues = expectedValues.map((value) => manualMmol - value);
  return {
    lagMinutes: { ...DEXCOM_LAG_MINUTES },
    trend: rate.label,
    // Rounded to the nearest 0.5: the arrow and lag do not justify
    // pretending this is accurate to 0.1 mmol/L.
    expectedDexcomMmol: Math.round(expectedTypical * 2) / 2,
    expectedRangeMmol: [
      Math.round(Math.min(...expectedValues) * 2) / 2,
      Math.round(Math.max(...expectedValues) * 2) / 2
    ],
    residualMmol: round(residual, 1),
    residualRangeMmol: [
      round(Math.min(...residualValues), 1),
      round(Math.max(...residualValues), 1)
    ]
  };
}

function comparisonFields(manualMmol, dexcomMmol, dexcomAt, checkedAt, trendLabel, calibrated = false) {
  const differenceMmol = round(dexcomMmol - manualMmol, 1);
  const absoluteDifferenceMmol = round(Math.abs(differenceMmol), 1);
  const differencePercent = round((differenceMmol / manualMmol) * 100, 1);
  const absoluteDifferencePercent = round(Math.abs(differencePercent), 1);
  const ageMs = Math.max(0, checkedAt - dexcomAt);
  const stale = ageMs > DEXCOM_CHECK_STALE_MS;
  const ageMinutes = round(ageMs / 60000, 1);
  const lag = lagEstimate(manualMmol, dexcomMmol, ageMinutes, trendLabel);
  const reliableRange = dexcomReliableRange(manualMmol);
  const withinReliableRange = Boolean(reliableRange) &&
    absoluteDifferenceMmol <= reliableRange.allowance + 0.001;
  const steadyArrow = Boolean(lag) && lag.trend === 'steady';
  // Lag can only explain a gap when glucose is moving: rising means
  // Dexcom trails below blood, falling means it trails above. A
  // steady arrow is the fair comparison — judge it on 20/20 alone.
  const lagDirectionMatches = Boolean(lag) && !steadyArrow &&
    ((lag.trend.includes('rising') && differenceMmol < 0) ||
     (lag.trend.includes('falling') && differenceMmol > 0));
  const lagExplains = lagDirectionMatches &&
    Math.abs(lag.residualMmol) < absoluteDifferenceMmol;
  const verdict = stale
    ? 'too-old'
    : withinReliableRange
      ? 'close-enough'
      : lagExplains
        ? 'lag-explains'
        : 'bigger-than-lag';
  return {
    manualMmol,
    dexcomMmol,
    dexcomAt,
    checkedAt,
    ageMinutes,
    differenceMmol,
    absoluteDifferenceMmol,
    differencePercent,
    absoluteDifferencePercent,
    trendLabel: cleanTrend(trendLabel),
    stale,
    reliableRange,
    withinReliableRange,
    steadyArrow,
    // Outside the 20/20 reliable range (before any lag allowance).
    largeDifference: !stale && !withinReliableRange,
    lag,
    verdict,
    checkSensor: verdict === 'bigger-than-lag',
    calibrated: calibrated === true
  };
}

/**
 * Build a comparison from a manual value and a Dexcom reading shaped
 * like dexcom.js readings ({mmol, timestamp, trendLabel}). Returns
 * null for implausible/missing values rather than guessing.
 */
export function buildDexcomComparison({
  manualMmol,
  reading,
  checkedAt = Date.now(),
  calibrated = false
} = {}) {
  const manual = plausibleGlucose(manualMmol);
  const dexcom = plausibleGlucose(reading && reading.mmol);
  const dexcomAt = finite(reading && reading.timestamp);
  const checked = finite(checkedAt);
  if (manual === null || dexcom === null || dexcomAt === null || dexcomAt <= 0 ||
      checked === null || checked <= 0 || dexcomAt > checked + 5 * 60 * 1000) {
    return null;
  }
  return comparisonFields(
    manual,
    dexcom,
    Math.round(dexcomAt),
    Math.round(checked),
    reading.trendLabel,
    calibrated
  );
}

/**
 * Validate/recompute comparison metadata from storage, a backup or a
 * family share. Derived values are never trusted from the file.
 * `entryTimestamp` is used when older data has no checkedAt.
 */
export function normalizeDexcomComparison(raw, entryTimestamp = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const manual = plausibleGlucose(raw.manualMmol);
  const dexcom = plausibleGlucose(raw.dexcomMmol);
  const dexcomAt = finite(raw.dexcomAt);
  const checkedAt = finite(raw.checkedAt) ?? finite(entryTimestamp);
  if (manual === null || dexcom === null || dexcomAt === null || dexcomAt <= 0 ||
      checkedAt === null || checkedAt <= 0 || dexcomAt > checkedAt + 5 * 60 * 1000) {
    return null;
  }
  // A comparison belongs to the log entry made at about the same
  // time. Reject metadata copied onto an unrelated old/new entry.
  if (finite(entryTimestamp) !== null &&
      Math.abs(entryTimestamp - checkedAt) > 24 * 60 * 60 * 1000) return null;
  return comparisonFields(
    manual,
    dexcom,
    Math.round(dexcomAt),
    Math.round(checkedAt),
    raw.trendLabel,
    raw.calibrated === true
  );
}

export function dexcomComparisonFromEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  return normalizeDexcomComparison(entry.dexcomCheck, entry.timestamp);
}

export function comparisonBand(comparison) {
  const check = normalizeDexcomComparison(comparison, comparison && comparison.checkedAt);
  if (!check) return 'unavailable';
  if (check.stale) return 'stale';
  if (check.verdict === 'bigger-than-lag') return 'large';
  if (check.verdict === 'lag-explains') return 'lag-explains';
  if (check.withinReliableRange) return 'close';
  return 'different';
}

export function comparisonBandText(comparison) {
  switch (comparisonBand(comparison)) {
    case 'close': return 'Within 20/20 reliable range';
    case 'different': return 'Outside 20/20 reliable range';
    case 'lag-explains': return 'Lag may explain — compare when steady';
    case 'large': return 'Outside 20/20 range — check sensor';
    case 'stale': return 'Dexcom reading too old to judge accuracy';
    default: return 'Dexcom check unavailable';
  }
}

const timeText = (timestamp) => new Date(timestamp).toLocaleTimeString('en-GB', {
  hour: '2-digit', minute: '2-digit'
});
const dateTimeText = (timestamp) => new Date(timestamp).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});
export function ageMinutesText(ageMinutes) {
  const mins = Math.round(finite(ageMinutes) ?? 0);
  if (mins <= 0) return 'just now';
  return `${mins} min ago`;
}
const signed = (value, places = 1) =>
  `${value > 0 ? '+' : ''}${value.toFixed(places)}`;

/** One log-ready note. Manual is named first because it drove the dose. */
export function dexcomComparisonNote(comparison, { includeDate = false } = {}) {
  const check = normalizeDexcomComparison(comparison, comparison && comparison.checkedAt);
  if (!check) return '';
  const when = includeDate ? dateTimeText(check.dexcomAt) : timeText(check.dexcomAt);
  const direction = check.differenceMmol === 0
    ? 'same as finger-prick'
    : `Dexcom ${check.differenceMmol > 0 ? 'higher' : 'lower'} by ` +
      `${check.absoluteDifferenceMmol.toFixed(1)} mmol/L ` +
      `(${signed(check.differencePercent, 0)}%)`;
  return `Finger-prick ${check.manualMmol.toFixed(1)} mmol/L used for dose · ` +
    `Dexcom ${check.dexcomMmol.toFixed(1)} mmol/L at ${when} ` +
    `(${ageMinutesText(check.ageMinutes)}, ${check.trendLabel}) · ${direction}` +
    (check.stale
      ? ' · too old to judge accuracy'
      : ` · ${comparisonBandText(check)}`) +
    (!check.stale && check.reliableRange
      ? ` · reliable range ${check.reliableRange.min.toFixed(1)}–${check.reliableRange.max.toFixed(1)} mmol/L`
      : '');
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Accuracy history from log entries. Deleted entries and stale
 * Dexcom readings are counted separately and excluded from averages.
 * Weekly buckets are rolling 7-day periods ending at `end`, newest
 * first, so change over sensor wear/time can be seen without claiming
 * to know when a sensor was started.
 */
export function dexcomAccuracySummary(history, {
  start = null,
  end = Date.now()
} = {}) {
  const endMs = finite(end) ?? Date.now();
  const startMs = finite(start);
  const rows = (Array.isArray(history) ? history : [])
    .filter((entry) => entry && entry.deleted !== true &&
      finite(entry.timestamp) !== null && entry.timestamp <= endMs &&
      (startMs === null || entry.timestamp >= startMs))
    .map((entry) => ({ entry, check: dexcomComparisonFromEntry(entry) }))
    .filter((row) => row.check)
    .sort((a, b) => b.entry.timestamp - a.entry.timestamp)
    // The same finger-prick can be attached to a ketone entry and
    // then the dose entry; count that check once in accuracy stats.
    .filter((row, index, all) => all.findIndex((other) =>
      other.check.checkedAt === row.check.checkedAt &&
      other.check.manualMmol === row.check.manualMmol &&
      other.check.dexcomAt === row.check.dexcomAt) === index);
  const fresh = rows.filter((row) => !row.check.stale);
  const staleCount = rows.length - fresh.length;
  if (!fresh.length) {
    return {
      count: 0,
      totalChecks: rows.length,
      staleCount,
      meanDifferenceMmol: null,
      meanAbsoluteDifferenceMmol: null,
      medianAbsoluteDifferenceMmol: null,
      meanAbsoluteDifferencePercent: null,
      within08Percent: null,
      within15Percent: null,
      withinReliablePercent: null,
      largeCount: 0,
      latest: rows.slice(0, 8),
      weekly: []
    };
  }
  const checks = fresh.map((row) => row.check);
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const percent = (count) => round((count / checks.length) * 100, 0);
  const weekly = [];
  for (let offset = 0; offset < 13; offset += 1) {
    const bucketEnd = endMs - offset * 7 * 24 * 60 * 60 * 1000;
    const bucketStart = bucketEnd - 7 * 24 * 60 * 60 * 1000;
    if (startMs !== null && bucketEnd <= startMs) break;
    const bucket = fresh.filter((row) =>
      row.entry.timestamp > bucketStart && row.entry.timestamp <= bucketEnd &&
      (startMs === null || row.entry.timestamp >= startMs));
    if (!bucket.length) continue;
    weekly.push({
      start: Math.max(bucketStart, startMs ?? bucketStart),
      end: bucketEnd,
      count: bucket.length,
      meanDifferenceMmol: round(mean(bucket.map((row) => row.check.differenceMmol)), 2),
      meanAbsoluteDifferenceMmol: round(
        mean(bucket.map((row) => row.check.absoluteDifferenceMmol)), 2),
      largeCount: bucket.filter((row) => row.check.checkSensor).length
    });
  }
  return {
    count: checks.length,
    totalChecks: rows.length,
    staleCount,
    meanDifferenceMmol: round(mean(checks.map((check) => check.differenceMmol)), 2),
    meanAbsoluteDifferenceMmol: round(
      mean(checks.map((check) => check.absoluteDifferenceMmol)), 2),
    medianAbsoluteDifferenceMmol: round(
      median(checks.map((check) => check.absoluteDifferenceMmol)), 2),
    meanAbsoluteDifferencePercent: round(
      mean(checks.map((check) => check.absoluteDifferencePercent)), 1),
    within08Percent: percent(checks.filter(
      (check) => check.absoluteDifferenceMmol <= 0.8).length),
    within15Percent: percent(checks.filter(
      (check) => check.absoluteDifferencePercent <= 15).length),
    withinReliablePercent: percent(checks.filter(
      (check) => check.withinReliableRange).length),
    largeCount: checks.filter((check) => check.checkSensor).length,
    latest: rows.slice(0, 8),
    weekly
  };
}
