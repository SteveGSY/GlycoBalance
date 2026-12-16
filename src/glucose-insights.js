/**
 * Glucose Insights: pattern analysis over stored CGM history.
 * Pure helpers, no DOM, no dose maths, no medical advice — these
 * describe observed patterns with counts so the UI can show the
 * evidence behind every statement.
 *
 * All times are local wall-clock (the phone's timezone), matching
 * the Data tab. Readings are normalised/deduped by glucose-data.js.
 */

import {
  TARGET_HIGH_MMOL,
  TARGET_LOW_MMOL,
  VERY_LOW_MMOL,
  dailySummaries,
  glucoseStats,
  markersInWindow,
  normalizeReadings
} from './glucose-data.js';

const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;

export function percentile(values, p) {
  const sorted = [...(values || [])]
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const rank = (Math.min(100, Math.max(0, p)) / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

function minuteOfDay(timestamp) {
  const d = new Date(timestamp);
  return d.getHours() * 60 + d.getMinutes();
}

function localDate(timestamp) {
  const d = new Date(timestamp);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * AGP-style profile: for each time-of-day bin (30 minutes by
 * default), the median and 10/25/75/90th percentiles across days.
 * Bins with too few readings return null percentiles so the chart
 * can leave a gap instead of inventing a shape.
 */
export function agpProfile(readings, { binMinutes = 30, minCount = 3 } = {}) {
  const binCount = Math.round((24 * 60) / binMinutes);
  const bins = Array.from({ length: binCount }, () => []);
  for (const row of normalizeReadings(readings)) {
    const idx = Math.min(binCount - 1, Math.floor(minuteOfDay(row.timestamp) / binMinutes));
    bins[idx].push(row.mmol);
  }
  return bins.map((values, i) => {
    const enough = values.length >= minCount;
    return {
      startMinute: i * binMinutes,
      endMinute: (i + 1) * binMinutes,
      count: values.length,
      p10: enough ? percentile(values, 10) : null,
      p25: enough ? percentile(values, 25) : null,
      median: enough ? percentile(values, 50) : null,
      p75: enough ? percentile(values, 75) : null,
      p90: enough ? percentile(values, 90) : null,
      mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
    };
  });
}

export const TIME_BLOCKS = [
  { id: 'overnight', label: 'Overnight', detail: 'midnight–6am', from: 0, to: 6 },
  { id: 'morning', label: 'Morning', detail: '6am–midday', from: 6, to: 12 },
  { id: 'afternoon', label: 'Afternoon', detail: 'midday–6pm', from: 12, to: 18 },
  { id: 'evening', label: 'Evening', detail: '6pm–midnight', from: 18, to: 24 }
];

export function timeBlockStats(readings) {
  const rows = normalizeReadings(readings);
  return TIME_BLOCKS.map((block) => {
    const inBlock = rows.filter((r) => {
      const h = new Date(r.timestamp).getHours();
      return h >= block.from && h < block.to;
    });
    return { ...block, stats: inBlock.length ? glucoseStats(inBlock) : null };
  });
}

/** Per-hour-of-day summary, for most hypo/high-prone times. */
export function hourlyStats(readings) {
  const rows = normalizeReadings(readings);
  return Array.from({ length: 24 }, (_, hour) => {
    const inHour = rows.filter((r) => new Date(r.timestamp).getHours() === hour);
    return { hour, stats: inHour.length ? glucoseStats(inHour) : null };
  });
}

/**
 * Dawn rise: per night, mean glucose 02:30–03:30 vs 06:30–07:30
 * local. Only nights with at least 6 readings in each window count;
 * returns null until at least 3 such nights exist.
 */
export function dawnRise(readings, { minNights = 3, minPerWindow = 6 } = {}) {
  const byDate = new Map();
  for (const row of normalizeReadings(readings)) {
    const key = localDate(row.timestamp).getTime();
    if (!byDate.has(key)) byDate.set(key, { early: [], late: [] });
    const minute = minuteOfDay(row.timestamp);
    const bucket = byDate.get(key);
    if (minute >= 150 && minute < 210) bucket.early.push(row.mmol);
    if (minute >= 390 && minute < 450) bucket.late.push(row.mmol);
  }
  const nights = [];
  for (const bucket of byDate.values()) {
    if (bucket.early.length >= minPerWindow && bucket.late.length >= minPerWindow) {
      const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
      nights.push({ early: mean(bucket.early), late: mean(bucket.late) });
    }
  }
  if (nights.length < minNights) return null;
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const earlyMean = mean(nights.map((n) => n.early));
  const lateMean = mean(nights.map((n) => n.late));
  return {
    nights: nights.length,
    earlyMean,
    lateMean,
    rise: lateMean - earlyMean,
    nightsWithRise: nights.filter((n) => n.late - n.early >= 1).length
  };
}

export function weekdayWeekendStats(readings) {
  const rows = normalizeReadings(readings);
  const weekday = rows.filter((r) => {
    const day = new Date(r.timestamp).getDay();
    return day >= 1 && day <= 5;
  });
  const weekend = rows.filter((r) => {
    const day = new Date(r.timestamp).getDay();
    return day === 0 || day === 6;
  });
  return {
    weekday: weekday.length ? glucoseStats(weekday) : null,
    weekend: weekend.length ? glucoseStats(weekend) : null
  };
}

/**
 * Daily overlay traces: one faint line per calendar day, points as
 * minute-of-day + mmol, split where data gaps exceed 20 minutes.
 * Capped to the most recent maxDays days that have data.
 */
export function dailyOverlay(readings, { maxDays = 14 } = {}) {
  const byDate = new Map();
  for (const row of normalizeReadings(readings)) {
    const date = localDate(row.timestamp);
    const key = date.getTime();
    if (!byDate.has(key)) byDate.set(key, { date, rows: [] });
    byDate.get(key).rows.push(row);
  }
  const days = [...byDate.values()].sort((a, b) => a.date - b.date).slice(-maxDays);
  return days.map(({ date, rows }) => {
    const segments = [];
    let current = [];
    for (const row of rows) {
      const prev = current[current.length - 1];
      if (prev && row.timestamp - prev.timestamp > 20 * MINUTE) {
        segments.push(current);
        current = [];
      }
      current.push({ timestamp: row.timestamp, minute: minuteOfDay(row.timestamp), mmol: row.mmol });
    }
    if (current.length) segments.push(current);
    return { date, count: rows.length, segments };
  });
}

/** Day-by-day stacked-bar data (most recent maxDays days). */
export function dayBars(readings, { maxDays = 14 } = {}) {
  return dailySummaries(readings).slice(-maxDays);
}

/**
 * Low-glucose episodes with the Insights definition: readings below
 * 3.9 mmol/L, where a brief recovery (next low within 15 minutes
 * of the previous low) counts as the same episode. Duration runs
 * from the first low reading to 5 minutes after the last.
 */
export function hypoEpisodeDetails(readings) {
  const lows = normalizeReadings(readings).filter((r) => r.mmol < TARGET_LOW_MMOL);
  const episodes = [];
  let current = null;
  for (const row of lows) {
    if (current && row.timestamp - current.lastLowAt <= 15 * MINUTE) {
      current.lastLowAt = row.timestamp;
      current.count += 1;
      current.lowestMmol = Math.min(current.lowestMmol, row.mmol);
    } else {
      if (current) episodes.push(current);
      current = {
        startAt: row.timestamp,
        lastLowAt: row.timestamp,
        count: 1,
        lowestMmol: row.mmol
      };
    }
  }
  if (current) episodes.push(current);
  return episodes.map((e) => ({
    ...e,
    endAt: e.lastLowAt + 5 * MINUTE,
    durationMinutes: Math.round((e.lastLowAt + 5 * MINUTE - e.startAt) / MINUTE),
    veryLow: e.lowestMmol < VERY_LOW_MMOL
  }));
}

/** Calendar-week (Monday start, local) trend rows, oldest first. */
export function weeklyTrend(readings, { maxWeeks = 13 } = {}) {
  const byWeek = new Map();
  for (const row of normalizeReadings(readings)) {
    const date = localDate(row.timestamp);
    const monday = new Date(date);
    monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const key = monday.getTime();
    if (!byWeek.has(key)) byWeek.set(key, { weekStart: monday, rows: [], dates: new Set() });
    const bucket = byWeek.get(key);
    bucket.rows.push(row);
    bucket.dates.add(date.getTime());
  }
  return [...byWeek.values()]
    .sort((a, b) => a.weekStart - b.weekStart)
    .slice(-maxWeeks)
    .map((bucket) => ({
      weekStart: bucket.weekStart,
      daysWithData: bucket.dates.size,
      stats: glucoseStats(bucket.rows)
    }))
    .filter((w) => w.stats && w.stats.count >= 72);
}

/**
 * Observed post-meal rise from carb events: baseline is the reading
 * closest to the carb time (within 15 min before to 10 min after),
 * peak is the highest reading 30–180 minutes after. Events closer
 * than 60 minutes to the previous counted event are skipped so one
 * meal is not count insulin twiceed. Returns null with fewer than 3 meals.
 */
export function postMealRise(readings, carbEvents, { minCarbs = 10, minMeals = 3 } = {}) {
  const rows = normalizeReadings(readings);
  if (!rows.length) return null;
  const events = (Array.isArray(carbEvents) ? carbEvents : [])
    .filter((e) => e && Number.isFinite(e.timestamp) && Number(e.carbs) >= minCarbs)
    .sort((a, b) => a.timestamp - b.timestamp);
  const meals = [];
  let lastCountedAt = -Infinity;
  for (const event of events) {
    if (event.timestamp - lastCountedAt < 60 * MINUTE) continue;
    let baseline = null;
    let peak = null;
    let atTwoHours = null;
    for (const row of rows) {
      const offset = row.timestamp - event.timestamp;
      if (offset >= -15 * MINUTE && offset <= 10 * MINUTE) {
        if (!baseline || Math.abs(offset) < Math.abs(baseline.timestamp - event.timestamp)) {
          baseline = row;
        }
      } else if (offset >= 30 * MINUTE && offset <= 180 * MINUTE) {
        if (!peak || row.mmol > peak.mmol) peak = row;
        if (offset >= 105 * MINUTE && offset <= 135 * MINUTE) {
          if (!atTwoHours ||
              Math.abs(offset - 120 * MINUTE) < Math.abs(atTwoHours.timestamp - event.timestamp - 120 * MINUTE)) {
            atTwoHours = row;
          }
        }
      }
    }
    if (!baseline || !peak) continue;
    lastCountedAt = event.timestamp;
    meals.push({
      timestamp: event.timestamp,
      carbs: Number(event.carbs),
      baselineMmol: baseline.mmol,
      peakMmol: peak.mmol,
      rise: peak.mmol - baseline.mmol,
      twoHourMmol: atTwoHours ? atTwoHours.mmol : null
    });
  }
  if (meals.length < minMeals) return null;
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const twoHour = meals.filter((m) => m.twoHourMmol !== null);
  return {
    meals: meals.length,
    meanCarbs: mean(meals.map((m) => m.carbs)),
    meanBaselineMmol: mean(meals.map((m) => m.baselineMmol)),
    meanPeakMmol: mean(meals.map((m) => m.peakMmol)),
    meanRise: mean(meals.map((m) => m.rise)),
    medianRise: percentile(meals.map((m) => m.rise), 50),
    peakAbovePercent: (meals.filter((m) => m.peakMmol > TARGET_HIGH_MMOL).length / meals.length) * 100,
    meanTwoHourMmol: twoHour.length ? mean(twoHour.map((m) => m.twoHourMmol)) : null,
    twoHourCount: twoHour.length
  };
}

/**
 * Insulin/carbs totals per day for one source. Log entries and
 * imported markers are summarised separately by the caller so the
 * sources stay labelled; imported insulin never joins the dose log.
 * The history model stores one combined units figure per dose, so
 * no meal/correction split is claimed.
 */
export function insulinCarbSummary(events, start, end) {
  const rows = (Array.isArray(events) ? events : []).filter(
    (e) => e && Number.isFinite(e.timestamp) && e.timestamp >= start && e.timestamp <= end &&
      (Number(e.units) > 0 || Number(e.carbs) > 0)
  );
  if (!rows.length) return null;
  const days = Math.max(1, (end - start) / DAY);
  const boluses = rows.filter((e) => Number(e.units) > 0);
  const carbEntries = rows.filter((e) => Number(e.carbs) > 0);
  const totalUnits = boluses.reduce((sum, e) => sum + Number(e.units), 0);
  const totalCarbs = carbEntries.reduce((sum, e) => sum + Number(e.carbs), 0);
  return {
    entries: rows.length,
    days,
    totalUnits,
    totalCarbs,
    unitsPerDay: totalUnits / days,
    carbsPerDay: totalCarbs / days,
    bolusesPerDay: boluses.length / days,
    carbEntriesPerDay: carbEntries.length / days
  };
}

export function logEventsInWindow(history, start, end) {
  return markersInWindow(history, start, end);
}

/**
 * Weekday × hour heatmap cells (Monday first): mean glucose and
 * % in range per cell, null where there is too little data.
 */
export function weekdayHourHeatmap(readings, { minCount = 6 } = {}) {
  const cells = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => []));
  for (const row of normalizeReadings(readings)) {
    const d = new Date(row.timestamp);
    const weekday = (d.getDay() + 6) % 7; // Monday = 0
    cells[weekday][d.getHours()].push(row.mmol);
  }
  return cells.map((hours, weekday) =>
    hours.map((values, hour) => {
      if (values.length < minCount) {
        return { weekday, hour, count: values.length, meanMmol: null, inRangePercent: null };
      }
      const inRange = values.filter(
        (v) => v >= TARGET_LOW_MMOL && v <= TARGET_HIGH_MMOL
      ).length;
      return {
        weekday,
        hour,
        count: values.length,
        meanMmol: values.reduce((a, b) => a + b, 0) / values.length,
        inRangePercent: (inRange / values.length) * 100
      };
    })
  );
}

/**
 * Meal-ratio pattern guidance, by logged meal window. It explains
 * how each ratio looks to be working and gives a cautious suggestion
 * to discuss (never a new ratio number, never a settings change).
 * Every suggestion must be checked with the diabetes team first:
 * ratio, timing, carb counting and activity can all look alike.
 * Needs at least five comparable meals in a window.
 */
export function mealRatioGuidance(readings, carbEvents, { minMeals = 5 } = {}) {
  const rows = normalizeReadings(readings);
  const groups = new Map();
  const events = (Array.isArray(carbEvents) ? carbEvents : [])
    .filter((e) => e && Number.isFinite(e.timestamp) && Number(e.carbs) >= 10)
    .sort((a, b) => a.timestamp - b.timestamp);
  let lastCountedAt = -Infinity;
  for (const event of events) {
    if (event.timestamp - lastCountedAt < 60 * MINUTE) continue;
    let baseline = null, peak = null, atTwoHours = null, lowestAfter = null;
    for (const row of rows) {
      const offset = row.timestamp - event.timestamp;
      if (offset >= -15 * MINUTE && offset <= 10 * MINUTE) {
        if (!baseline || Math.abs(offset) < Math.abs(baseline.timestamp - event.timestamp)) baseline = row;
      } else if (offset >= 30 * MINUTE && offset <= 240 * MINUTE) {
        if (offset <= 180 * MINUTE && (!peak || row.mmol > peak.mmol)) peak = row;
        if (!lowestAfter || row.mmol < lowestAfter.mmol) lowestAfter = row;
        if (offset >= 105 * MINUTE && offset <= 135 * MINUTE &&
            (!atTwoHours || Math.abs(offset - 120 * MINUTE) < Math.abs(atTwoHours.timestamp - event.timestamp - 120 * MINUTE))) atTwoHours = row;
      }
    }
    if (!baseline || !peak || !atTwoHours) continue;
    lastCountedAt = event.timestamp;
    const label = typeof event.window === 'string' && event.window.trim() ? event.window.trim() : 'Meals';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push({ baseline: baseline.mmol, peak: peak.mmol,
      twoHour: atTwoHours.mmol, lowAfter: lowestAfter ? lowestAfter.mmol : null, carbs: Number(event.carbs) });
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const out = [];
  for (const [label, meals] of groups) {
    if (meals.length < minMeals) continue;
    const highTwo = meals.filter((m) => m.twoHour > TARGET_HIGH_MMOL).length;
    const lowAfter = meals.filter((m) => m.lowAfter !== null && m.lowAfter < TARGET_LOW_MMOL).length;
    const inRangeTwo = meals.filter((m) => m.twoHour >= TARGET_LOW_MMOL && m.twoHour <= TARGET_HIGH_MMOL).length;
    const highPct = Math.round((highTwo / meals.length) * 100);
    const lowPct = Math.round((lowAfter / meals.length) * 100);
    const inRangePct = Math.round((inRangeTwo / meals.length) * 100);
    let flag = 'no-clear-pattern';
    if (lowPct >= 30 && highPct >= 40) flag = 'mixed';
    else if (lowPct >= 30) flag = 'often-low-after';
    else if (highPct >= 50) flag = 'often-high-at-two-hours';
    else if (inRangePct >= 60 && lowPct < 20) flag = 'working-well';
    const verdict = {
      'working-well': 'Looks to be working well',
      'often-high-at-two-hours': 'Often still high 2 hours after eating',
      'often-low-after': 'Often low within 4 hours after eating',
      mixed: 'Mixed: highs at 2 hours and later lows',
      'no-clear-pattern': 'No clear pattern yet'
    }[flag];
    const suggestion = {
      'working-well': 'Suggestion: no change looks needed from this pattern. Keep logging and check with your diabetes team at your usual review.',
      'often-high-at-two-hours': 'Suggestion to discuss: this ratio may be giving too little insulin for these meals, or the dose may need to go in earlier, or carbs may be underestimated. Ask your diabetes team whether a small ratio or timing change is right. Do not change it on this alone.',
      'often-low-after': 'Suggestion to discuss: this ratio may be giving too much insulin for these meals, or activity after eating may be pulling glucose down. Ask your diabetes team whether a small ratio or timing change is right. Do not change it on this alone.',
      mixed: 'Suggestion to discuss: highs then lows can mean timing, carb counting, activity or the ratio itself. Show this pattern to your diabetes team before changing anything.',
      'no-clear-pattern': 'Suggestion: keep logging similar meals. There is not a repeated pattern here that points one way. Check with your diabetes team if you are worried.'
    }[flag];
    out.push({ label, meals: meals.length, meanCarbs: mean(meals.map((m) => m.carbs)),
      meanBaselineMmol: mean(meals.map((m) => m.baseline)),
      meanPeakMmol: mean(meals.map((m) => m.peak)),
      meanRiseMmol: mean(meals.map((m) => m.peak - m.baseline)),
      meanTwoHourMmol: mean(meals.map((m) => m.twoHour)),
      highAtTwoHoursPercent: highPct, lowAfterPercent: lowPct,
      inRangeAtTwoHoursPercent: inRangePct, flag, verdict, suggestion,
      confidence: meals.length >= 10 ? 'stronger pattern' : 'early pattern' });
  }
  return out.sort((a, b) => b.meals - a.meals);
}

/**
 * Could glucose self-level from what is already logged? Observation
 * for the dose confirmation only. It never changes dose maths and
 * never blocks logging. Fresh Dexcom trend plus recent insulin or
 * carbs are required; stale/unknown trend returns null.
 */
export function selfLevelCheck({ bg, dexcom, history = [], iobUnits = 0, now = Date.now() } = {}) {
  if (!Number.isFinite(bg) || bg > 14 || !dexcom || !Number.isFinite(dexcom.timestamp)) return null;
  // Dexcom readings arrive about every 5 minutes and sensor lag
  // averages about 4 minutes, so only a fresh trend is used.
  if (now - dexcom.timestamp > 10 * MINUTE || dexcom.timestamp > now + 5 * MINUTE) return null;
  const trend = String(dexcom.trendLabel || '');
  const falling = /falling/.test(trend), rising = /rising/.test(trend);
  const slow = /slowly/.test(trend);
  if (!falling && !rising) return null;
  const recent = (Array.isArray(history) ? history : []).filter((h) =>
    h && h.deleted !== true && Number.isFinite(h.timestamp) && h.timestamp <= now);
  const recentDose = recent.filter((h) => h.type === 'dose' && Number(h.units) > 0 &&
    now - h.timestamp <= 3 * 60 * MINUTE).sort((a,b)=>b.timestamp-a.timestamp)[0];
  const recentCarbs = recent.filter((h) => (h.type === 'dose' || h.type === 'hypo-treatment') &&
    Number(h.carbs) >= 10 && now - h.timestamp <= 60 * MINUTE).sort((a,b)=>b.timestamp-a.timestamp)[0];
  const mins = (ts) => Math.max(1, Math.round((now - ts) / MINUTE));
  const caution = ' Trend arrows can change and sensor readings lag behind blood glucose, so this is not a prediction. ' +
    'Follow your own plan from your diabetes team, recheck in about 15 minutes, and finger-prick if how you feel does not match. ' +
    'This does not change the calculated dose.';
  // NHS trend-arrow guidance: rapid falls may keep dropping, so a
  // correction can stack on insulin still active. A slow fall needs
  // more insulin on board (or a dose in the last 2 hours) to flag.
  const doseWithin2h = recentDose && now - recentDose.timestamp <= 2 * 60 * MINUTE;
  if (bg > TARGET_HIGH_MMOL && falling &&
      (slow ? (iobUnits >= 1 || doseWithin2h) : (iobUnits >= 0.5 || recentDose))) {
    return { kind: 'falling-with-insulin-active',
      text: `Dexcom is ${trend} and insulin is still active` +
        (iobUnits >= 0.5 ? ` (${iobUnits.toFixed(2)} U on board)` : '') +
        (recentDose ? `; last dose ${Number(recentDose.units).toFixed(2)} U was ${mins(recentDose.timestamp)} minutes ago` : '') +
        '. Glucose may keep coming down as that insulin works, so check this is not doubling up (insulin stacking) before giving more.' + caution };
  }
  if (bg < 5.5 && rising && recentCarbs) {
    return { kind: 'rising-after-carbs',
      text: `Dexcom is ${trend} after ${Number(recentCarbs.carbs)} g carbs logged ${mins(recentCarbs.timestamp)} minutes ago. ` +
        'Glucose may keep rising as those carbs are absorbed. Recheck before dosing for it.' + caution };
  }
  if (bg >= TARGET_LOW_MMOL && bg <= TARGET_HIGH_MMOL && falling && !slow && iobUnits >= 1) {
    return { kind: 'in-range-falling-insulin-active',
      text: `Dexcom is ${trend}, glucose is in range, and ${iobUnits.toFixed(2)} U insulin is still active. ` +
        'It may keep falling from insulin already given, so check before adding more.' + caution };
  }
  return null;
}
