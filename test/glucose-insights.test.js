import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agpProfile,
  dawnRise,
  dailyOverlay,
  dayBars,
  hourlyStats,
  hypoEpisodeDetails,
  insulinCarbSummary,
  mealRatioGuidance,
  percentile,
  postMealRise,
  selfLevelCheck,
  timeBlockStats,
  weekdayHourHeatmap,
  weekdayWeekendStats,
  weeklyTrend
} from '../src/glucose-insights.js';

// mmol -> stored mg/dL (app converts back with x0.0555)
const mgdl = (mmol) => Math.round(mmol / 0.0555);
const reading = (date, mmol) => ({ timestamp: date.getTime(), mgdl: mgdl(mmol) });
const at = (y, mo, d, h, mi = 0) => new Date(y, mo, d, h, mi);

function dayOfReadings(date, mmolForMinute, stepMinutes = 5) {
  const rows = [];
  for (let minute = 0; minute < 24 * 60; minute += stepMinutes) {
    const t = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, minute);
    rows.push(reading(t, mmolForMinute(minute)));
  }
  return rows;
}

test('percentile interpolates and handles sparse input', () => {
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([7], 90), 7);
  assert.equal(percentile([1, 2, 3, 4, 5], 50), 3);
  assert.ok(Math.abs(percentile([1, 2, 3, 4, 5], 10) - 1.4) < 1e-9);
  assert.equal(percentile([5, 1, 3], 100), 5);
  assert.equal(percentile([5, 1, 3], 0), 1);
});

test('AGP profile bins by time of day with percentile bands', () => {
  const rows = [];
  // 4 days, constant per day at different levels, hourly readings.
  [5, 6, 7, 8].forEach((level, i) => {
    rows.push(...dayOfReadings(at(2026, 11, 1 + i, 0), () => level, 60));
  });
  const bins = agpProfile(rows);
  assert.equal(bins.length, 48);
  const midday = bins[24];
  assert.equal(midday.count, 4);
  assert.ok(Math.abs(midday.median - 6.5) < 0.15);
  assert.ok(midday.p10 < midday.p25 && midday.p25 < midday.median);
  assert.ok(midday.median < midday.p75 && midday.p75 < midday.p90);
  // Too few readings in a bin -> null shape, not invented.
  const sparse = agpProfile([reading(at(2026, 11, 1, 12), 7)]);
  assert.equal(sparse[24].count, 1);
  assert.equal(sparse[24].median, null);
});

test('time blocks and hourly stats split the day correctly', () => {
  const rows = [
    ...dayOfReadings(at(2026, 11, 2, 0), (m) => (m < 360 ? 3.5 : 12), 30)
  ];
  const blocks = timeBlockStats(rows);
  const overnight = blocks.find((b) => b.id === 'overnight');
  const evening = blocks.find((b) => b.id === 'evening');
  assert.equal(Math.round(overnight.stats.belowPercent), 100);
  assert.equal(Math.round(evening.stats.abovePercent), 100);
  const hours = hourlyStats(rows);
  assert.equal(hours.length, 24);
  assert.equal(Math.round(hours[3].stats.belowPercent), 100);
  assert.equal(Math.round(hours[15].stats.abovePercent), 100);
});

test('dawn rise needs enough nights and measures the change', () => {
  const rows = [];
  for (let i = 0; i < 4; i += 1) {
    rows.push(...dayOfReadings(at(2026, 11, 1 + i, 0), (m) => (m < 360 ? 6 : 8), 5));
  }
  const dawn = dawnRise(rows);
  assert.equal(dawn.nights, 4);
  assert.ok(Math.abs(dawn.rise - 2) < 0.2);
  assert.equal(dawn.nightsWithRise, 4);
  assert.equal(dawnRise(rows.slice(0, 100)), null);
});

test('weekday vs weekend and weekly trend group by local calendar', () => {
  const rows = [];
  // Mon 7 Dec 2026 .. Sun 20 Dec 2026, weekends higher.
  for (let d = 7; d <= 20; d += 1) {
    const date = at(2026, 11, d, 0);
    const weekend = [0, 6].includes(date.getDay());
    rows.push(...dayOfReadings(date, () => (weekend ? 11 : 7), 30));
  }
  const split = weekdayWeekendStats(rows);
  assert.ok(split.weekend.meanMmol > split.weekday.meanMmol + 3);
  const weeks = weeklyTrend(rows);
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].weekStart.getDay(), 1); // Monday
  assert.ok(weeks[0].stats.inRangePercent > 50);
});

test('daily overlay caps days and breaks segments on gaps', () => {
  const rows = [];
  for (let i = 0; i < 20; i += 1) {
    rows.push(...dayOfReadings(at(2026, 10, 1 + i, 0), () => 7, 60));
  }
  const overlay = dailyOverlay(rows, { maxDays: 14 });
  assert.equal(overlay.length, 14);
  assert.equal(overlay[13].date.getDate(), 20);
  const gappy = dailyOverlay([
    reading(at(2026, 11, 1, 8), 7),
    reading(at(2026, 11, 1, 8, 5), 7),
    reading(at(2026, 11, 1, 10), 8)
  ]);
  assert.equal(gappy[0].segments.length, 2);
});

test('day bars return per-day range percentages, most recent last', () => {
  const rows = [
    ...dayOfReadings(at(2026, 11, 1, 0), () => 7, 30),
    ...dayOfReadings(at(2026, 11, 2, 0), () => 12, 30)
  ];
  const bars = dayBars(rows, { maxDays: 14 });
  assert.equal(bars.length, 2);
  assert.equal(Math.round(bars[0].inRangePercent), 100);
  assert.equal(Math.round(bars[1].abovePercent), 100);
});

test('hypo episodes merge brief recoveries under 15 minutes only', () => {
  const rows = [
    reading(at(2026, 11, 1, 2, 0), 3.5),
    reading(at(2026, 11, 1, 2, 5), 3.2),
    reading(at(2026, 11, 1, 2, 10), 4.1), // brief recovery
    reading(at(2026, 11, 1, 2, 15), 2.8), // same episode, very low
    reading(at(2026, 11, 1, 2, 20), 4.5),
    reading(at(2026, 11, 1, 2, 45), 3.6), // 30 min after last low: new episode
    reading(at(2026, 11, 1, 2, 50), 3.7)
  ];
  const episodes = hypoEpisodeDetails(rows);
  assert.equal(episodes.length, 2);
  assert.equal(episodes[0].durationMinutes, 20);
  assert.equal(episodes[0].veryLow, true);
  assert.ok(episodes[0].lowestMmol < 3.0);
  assert.equal(episodes[1].durationMinutes, 10);
  assert.equal(episodes[1].veryLow, false);
  assert.deepEqual(hypoEpisodeDetails([]), []);
});

test('post-meal rise uses baseline and peak, dedupes close events', () => {
  const rows = [];
  const events = [];
  for (let i = 0; i < 4; i += 1) {
    const meal = at(2026, 11, 1 + i, 12, 0);
    events.push({ timestamp: meal.getTime(), carbs: 50 });
    // Duplicate carb entry 10 min later must not double-count.
    events.push({ timestamp: meal.getTime() + 10 * 60000, carbs: 50 });
    for (let offset = -15; offset <= 180; offset += 15) {
      const mmol = offset <= 0 ? 6 : offset <= 60 ? 6 + offset / 20 : 9;
      rows.push(reading(new Date(meal.getTime() + offset * 60000), mmol));
    }
  }
  const result = postMealRise(rows, events);
  assert.equal(result.meals, 4);
  assert.ok(Math.abs(result.meanRise - 3) < 0.3);
  assert.equal(Math.round(result.peakAbovePercent), 0);
  assert.ok(result.meanTwoHourMmol > 8.5);
  assert.equal(postMealRise(rows, events.slice(0, 1)), null);
  assert.equal(postMealRise([], events), null);
});

test('insulin/carb summary is per-source totals per day', () => {
  const start = at(2026, 11, 1, 0).getTime();
  const end = start + 7 * 86400000;
  const events = Array.from({ length: 21 }, (_, i) => ({
    timestamp: start + i * 8 * 3600000,
    units: 5,
    carbs: 40
  }));
  const summary = insulinCarbSummary(events, start, end);
  assert.equal(summary.entries, 21);
  assert.ok(Math.abs(summary.unitsPerDay - 15) < 0.01);
  assert.ok(Math.abs(summary.bolusesPerDay - 3) < 0.01);
  assert.ok(Math.abs(summary.carbsPerDay - 120) < 0.01);
  assert.equal(insulinCarbSummary([], start, end), null);
});

test('weekday-hour heatmap needs minimum data per cell', () => {
  const rows = [];
  // Two Mondays with hourly readings at 7; one Tuesday only.
  rows.push(...dayOfReadings(at(2026, 11, 7, 0), () => 7, 5));
  rows.push(...dayOfReadings(at(2026, 11, 14, 0), () => 7, 5));
  const heat = weekdayHourHeatmap(rows);
  assert.equal(heat.length, 7);
  assert.equal(heat[0].length, 24);
  assert.ok(Math.abs(heat[0][12].meanMmol - 7) < 0.1);
  assert.equal(Math.round(heat[0][12].inRangePercent), 100);
  assert.equal(heat[1][12].meanMmol, null);
});

test('90 days of readings analyse quickly and completely', () => {
  const rows = [];
  for (let i = 0; i < 90; i += 1) {
    rows.push(...dayOfReadings(at(2026, 8, 1 + i, 0), (m) => 7 + Math.sin(m / 120) * 2, 5));
  }
  assert.ok(rows.length > 25000);
  const started = Date.now();
  const bins = agpProfile(rows);
  const overlay = dailyOverlay(rows);
  const heat = weekdayHourHeatmap(rows);
  const weeks = weeklyTrend(rows);
  assert.ok(Date.now() - started < 5000);
  assert.ok(bins.every((b) => b.median !== null));
  assert.equal(overlay.length, 14);
  assert.ok(heat.flat().some((c) => c.meanMmol !== null));
  assert.ok(weeks.length >= 12);
});

test('meal ratio guidance flags repeated patterns, needs five meals', () => {
  const rows=[];const events=[];
  for(let d=1;d<=6;d++){const base=at(2026,0,d,8);events.push({timestamp:base.getTime(),carbs:50,window:'Breakfast'});
    rows.push(reading(base,6),reading(at(2026,0,d,9),12),reading(at(2026,0,d,10),11),reading(at(2026,0,d,11),8));}
  const guide=mealRatioGuidance(rows,events);
  assert.equal(guide.length,1);assert.equal(guide[0].flag,'often-high-at-two-hours');
  assert.equal(guide[0].highAtTwoHoursPercent,100);
  assert.equal(guide[0].inRangeAtTwoHoursPercent,0);
  assert.match(guide[0].verdict,/still high/);
  assert.match(guide[0].suggestion,/diabetes team/);
  assert.match(guide[0].suggestion,/Do not change it on this alone/);
  assert.equal(mealRatioGuidance(rows,events.slice(0,4)).length,0);
});

test('self-level check explains trend plus recent logs, stale gives none', () => {
  const now=at(2026,0,2,12).getTime();
  const falling=selfLevelCheck({bg:12,dexcom:{timestamp:now-5*60000,trendLabel:'falling ↓'},
    history:[{type:'dose',timestamp:now-60*60000,units:4}],iobUnits:2,now});
  assert.equal(falling.kind,'falling-with-insulin-active');
  assert.match(falling.text,/may keep coming down/);
  const rising=selfLevelCheck({bg:4.5,dexcom:{timestamp:now,trendLabel:'rising ↑'},
    history:[{type:'hypo-treatment',timestamp:now-15*60000,carbs:15}],now});
  assert.equal(rising.kind,'rising-after-carbs');
  assert.equal(selfLevelCheck({bg:12,dexcom:{timestamp:now-30*60000,trendLabel:'falling ↓'},iobUnits:2,now}),null);
  assert.match(falling.text,/not a prediction/);assert.match(falling.text,/diabetes team/);
  // Slow fall with little insulin on board does not flag; ketone range never flags.
  assert.equal(selfLevelCheck({bg:12,dexcom:{timestamp:now,trendLabel:'falling slowly ↘'},iobUnits:0.6,now}),null);
  assert.equal(selfLevelCheck({bg:15,dexcom:{timestamp:now,trendLabel:'falling fast ↓↓'},iobUnits:2,now}),null);
});

test('meal ratio guidance says working well when meals settle in range', () => {
  const rows=[];const events=[];
  for(let d=1;d<=6;d++){const base=at(2026,1,d,12);events.push({timestamp:base.getTime(),carbs:45,window:'Lunch'});
    rows.push(reading(base,6),reading(at(2026,1,d,13),9),reading(at(2026,1,d,14),7),reading(at(2026,1,d,15),6.5));}
  const guide=mealRatioGuidance(rows,events);
  assert.equal(guide[0].flag,'working-well');
  assert.match(guide[0].suggestion,/check with your diabetes team/i);
});
