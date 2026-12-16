/**
 * Top-5 simple/informative helpers (Stephen, 16 Dec 2026):
 * today strip + quick view, repeat/favourite meals, clinic report.
 * Pure helpers; favourite meals are phone-only (own storage key,
 * never in state/shares/backups/sync). Dose maths untouched.
 */
export const FAVOURITE_MEALS_KEY = 'glycobalance_favourite_meals_v1';
const DAY = 86400000;
const finite = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const live = (h) => (Array.isArray(h) ? h : []).filter((e) => e && e.deleted !== true && finite(e.timestamp) > 0);
const mmolOf = (r) => {
  if (!r) return null;
  if (finite(r.mmol) !== null) return Number(r.mmol);
  if (finite(r.mgdl) !== null) return Number(r.mgdl) * 0.0555;
  return null;
};
const tsOf = (r) => Array.isArray(r) ? Number(r[0]) * 60000 : finite(r?.timestamp);
const normReadings = (rows) => (Array.isArray(rows) ? rows : [])
  .map((r) => ({ timestamp: tsOf(r), mmol: Array.isArray(r) ? Number(r[1]) * 0.0555 : mmolOf(r) }))
  .filter((r) => r.timestamp > 0 && r.mmol >= 1 && r.mmol <= 33)
  .sort((a, b) => a.timestamp - b.timestamp);

export function normalizeFavouriteMeals(list) {
  const seen = new Set(); const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const carbs = Math.round(finite(item?.carbs) ?? 0);
    const label = String(item?.label || '').trim().slice(0, 40);
    if (!label || carbs <= 0 || carbs > 500) continue;
    const key = `${label.toLowerCase()}|${carbs}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push({ label, carbs });
    if (out.length >= 8) break;
  }
  return out;
}
export function loadFavouriteMeals(storage = globalThis.localStorage) {
  try { return normalizeFavouriteMeals(JSON.parse(storage?.getItem(FAVOURITE_MEALS_KEY) || '[]')); }
  catch { return []; }
}
export function saveFavouriteMeals(list, storage = globalThis.localStorage) {
  const clean = normalizeFavouriteMeals(list);
  try { storage?.setItem(FAVOURITE_MEALS_KEY, JSON.stringify(clean)); } catch { /* phone-only nicety */ }
  return clean;
}
export function clearFavouriteMeals(storage = globalThis.localStorage) {
  try { storage?.removeItem(FAVOURITE_MEALS_KEY); } catch { /* ignore */ }
}
export function addFavouriteMeal(list, label, carbs) {
  return normalizeFavouriteMeals([{ label, carbs }, ...normalizeFavouriteMeals(list)]);
}

/** Most recent logged meal with carbs — for one-tap repeat. */
export function repeatLastMeal(history) {
  const dose = live(history)
    .filter((e) => (e.type === 'dose' || !e.type) && finite(e.carbs) > 0)
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  if (!dose) return null;
  return { label: String(dose.window || 'Last meal').slice(0, 40), carbs: Math.round(dose.carbs), timestamp: dose.timestamp };
}

function hypoEpisodeCount(readings) {
  let count = 0; let inLow = false; let lastLowAt = 0;
  for (const r of readings) {
    if (r.mmol < 3.9) {
      if (!inLow || r.timestamp - lastLowAt > 15 * 60000) count += 1;
      inLow = true; lastLowAt = r.timestamp;
    } else if (r.timestamp - lastLowAt > 15 * 60000) inLow = false;
  }
  return count;
}

/** Today strip / quick-view card data. Readings may be empty. */
export function todayStrip({ history = [], readings = [], iob = 0, now = Date.now() } = {}) {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const entries = live(history).filter((e) => e.timestamp >= start && e.timestamp < start + DAY);
  const doses = entries.filter((e) => e.type === 'dose' || !e.type);
  const rows = normReadings(readings).filter((r) => r.timestamp >= start && r.timestamp <= now);
  const allRows = normReadings(readings).filter((r) => r.timestamp <= now);
  const latest = allRows[allRows.length - 1] || null;
  const treatments = entries.filter((e) => e.type === 'hypo-treatment').length;
  const lastDose = [...live(history)].filter((e) => e.type === 'dose' || !e.type)
    .sort((a, b) => b.timestamp - a.timestamp)[0] || null;
  return {
    inRangePercent: rows.length ? Math.round((rows.filter((r) => r.mmol >= 3.9 && r.mmol <= 10).length / rows.length) * 100) : null,
    readingsToday: rows.length,
    hyposToday: rows.length ? hypoEpisodeCount(rows) : treatments,
    hypoTreatmentsToday: treatments,
    dosesToday: doses.length,
    unitsToday: Number(doses.reduce((s, e) => s + (finite(e.units) || 0), 0).toFixed(2)),
    carbsToday: Math.round(doses.reduce((s, e) => s + (finite(e.carbs) || 0), 0)),
    iob: Number((finite(iob) || 0).toFixed(2)),
    latestGlucose: latest ? { mmol: Number(latest.mmol.toFixed(1)), timestamp: latest.timestamp } : null,
    lastDose: lastDose ? {
      units: finite(lastDose.units), carbs: Math.round(finite(lastDose.carbs) || 0),
      timestamp: lastDose.timestamp, window: String(lastDose.window || '')
    } : null
  };
}

const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtTime = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Plain-text clinic report (print / save as PDF / copy). */
export function clinicReport({ history = [], readings = [], settings = {}, days = 14, now = Date.now() } = {}) {
  const span = [7, 14, 30].includes(days) ? days : 14;
  const start = now - span * DAY;
  const entries = live(history).filter((e) => e.timestamp >= start && e.timestamp <= now)
    .sort((a, b) => b.timestamp - a.timestamp);
  const doses = entries.filter((e) => e.type === 'dose' || !e.type);
  const rows = normReadings(readings).filter((r) => r.timestamp >= start && r.timestamp <= now);
  const lines = [
    'Pipsteady clinic report',
    `${fmtDate(start)} to ${fmtDate(now)} (${span} days)`,
    'Guidance only — not a medical device or medical advice.',
    ''
  ];
  if (rows.length) {
    const pct = (n) => Math.round((n / rows.length) * 100);
    const avg = rows.reduce((s, r) => s + r.mmol, 0) / rows.length;
    const gmi = 3.31 + 0.02392 * (avg / 0.0555);
    lines.push(
      `Sensor readings: ${rows.length}`,
      `Time in range 3.9–10.0 mmol/L: ${pct(rows.filter((r) => r.mmol >= 3.9 && r.mmol <= 10).length)}%`,
      `Below 3.9: ${pct(rows.filter((r) => r.mmol < 3.9).length)}% · Above 10.0: ${pct(rows.filter((r) => r.mmol > 10).length)}%`,
      `Average glucose: ${avg.toFixed(1)} mmol/L · Estimated HbA1c (GMI): ${gmi.toFixed(1)}% (estimate, not a lab result)`,
      `Low episodes (below 3.9): ${hypoEpisodeCount(rows)}`, ''
    );
  } else lines.push('Sensor readings: none saved in this period.', '');
  const units = doses.reduce((s, e) => s + (finite(e.units) || 0), 0);
  const carbs = doses.reduce((s, e) => s + (finite(e.carbs) || 0), 0);
  lines.push(
    `Doses logged: ${doses.length} (${(doses.length / span).toFixed(1)} a day)`,
    `Insulin logged: ${units.toFixed(1)} U (${(units / span).toFixed(1)} U a day)`,
    `Carbs logged: ${Math.round(carbs)} g (${Math.round(carbs / span)} g a day)`,
    `Hypo treatments: ${entries.filter((e) => e.type === 'hypo-treatment').length}`,
    `Ketone checks: ${entries.filter((e) => e.type === 'ketone').length}`,
    ''
  );
  const slots = Array.isArray(settings.slots) ? settings.slots : [];
  if (slots.length) {
    lines.push('Meal settings in the app:');
    for (const s of slots) lines.push(`- ${s.name || 'Meal'}: 1 U per ${s.icr} g carbs · correction 1 U per ${s.isf} mmol/L`);
    lines.push('');
  }
  if (finite(settings.targetBg) !== null) lines.push(`Target glucose: ${Number(settings.targetBg).toFixed(1)} mmol/L · Insulin action: ${Number(settings.dia || 4).toFixed(1)} h`, '');
  lines.push('Recent log (newest first):');
  if (!entries.length) lines.push('Nothing logged in this period.');
  for (const e of entries.slice(0, 60)) {
    const when = `${fmtDate(e.timestamp)} ${fmtTime(e.timestamp)}`;
    if (e.type === 'ketone') lines.push(`${when} · Ketones ${Number(e.ketones).toFixed(1)} mmol/L`);
    else if (e.type === 'hypo-treatment') lines.push(`${when} · Hypo treatment ${Math.round(finite(e.carbs) || 15)} g fast carbs`);
    else if (e.type === 'sensor-change') lines.push(`${when} · New Dexcom sensor fitted.`);
    else if (e.type === 'ketone-declined') lines.push(`${when} · Ketone check declined`);
    else lines.push(`${when} · ${e.window || 'Dose'} · ${finite(e.units)?.toFixed(2)} U · ${Math.round(finite(e.carbs) || 0)} g carbs${finite(e.bg) !== null ? ` · glucose ${Number(e.bg).toFixed(1)} mmol/L` : ''}`);
  }
  return lines.join('\n');
}
