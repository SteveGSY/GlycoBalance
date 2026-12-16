/**
 * Plain-text log summary for sharing (e.g. via WhatsApp). Pure: no DOM,
 * so the wording is unit-tested in test/share.test.js. ui.js hands the
 * text to the Web Share API / clipboard.
 *
 * The summary is readable text for a person. It is NOT a backup and
 * does not import automatically anywhere — importing only ever happens
 * when someone manually imports a backup file in Pipsteady.
 *
 * Only whitelisted history fields are read (timestamp, type, units,
 * glucose, carbs, window, ketones, deleted flag and the finger-prick
 * versus Dexcom comparison note). Settings, ratios and anything else
 * in state can never leak into the shared text.
 */

import { dexcomComparisonFromEntry, dexcomComparisonNote } from './dexcom-accuracy.js';

export const SHARE_RANGE_DAYS = 7;
export const SHARE_MAX_LENGTH = 3500;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');

function formatDay(date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function formatWhen(timestamp) {
  const d = new Date(timestamp);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function formatEntry(entry) {
  const parts = [];
  if (entry.type === 'ketone') {
    const ketones = finite(entry.ketones);
    if (ketones === null) return null;
    parts.push(`Ketones ${ketones.toFixed(1)} mmol/L`);
    const bg = finite(entry.bg);
    if (bg !== null) parts.push(`glucose ${bg.toFixed(1)} mmol/L`);
  } else if (entry.type === 'ketone-declined') {
    parts.push('Ketone check declined');
    const bg = finite(entry.bg);
    if (bg !== null) parts.push(`glucose ${bg.toFixed(1)} mmol/L`);
  } else if (entry.type === 'hypo-treatment') {
    const carbs = finite(entry.carbs);
    parts.push(`Hypo treatment ${carbs === null ? 15 : Math.round(carbs)}g fast carbs`);
    const bg = finite(entry.bg);
    if (bg !== null) parts.push(`glucose ${bg.toFixed(1)} mmol/L`);
    parts.push('no insulin dose for this');
  } else if (entry.type === 'sensor-change') {
    parts.push('New Dexcom sensor fitted.');
  } else {
    const units = finite(entry.units);
    if (units === null || units <= 0) return null;
    parts.push(`${units.toFixed(2)} U`);
    const bg = finite(entry.bg);
    if (bg !== null) parts.push(`glucose ${bg.toFixed(1)} mmol/L`);
    const carbs = finite(entry.carbs);
    if (carbs !== null && carbs > 0) parts.push(`${Math.round(carbs)} g carbs`);
    if (typeof entry.window === 'string' && entry.window.trim()) {
      parts.push(`(${entry.window.trim().slice(0, 40)})`);
    }
  }
  const comparison = dexcomComparisonFromEntry(entry);
  if (comparison) parts.push(dexcomComparisonNote(comparison));
  // Deleted entries are included but clearly marked: a shared clinical
  // log should show what was removed, not silently rewrite history.
  const deleted = entry.deleted === true ? ' [Deleted]' : '';
  return `${formatWhen(entry.timestamp)} — ${parts.join(' · ')}${deleted}`;
}

/**
 * Build the shareable summary for the last `days` days.
 * @param {Array} history  logbook entries (any order)
 * @param {object} [options] { now = Date.now(), days = 7, maxLength = 3500,
 *   footer } — footer overrides the closing line (the family-share
 *   message in familyshare.js uses its own import instructions).
 * @returns {{text: string|null, count: number, truncated: number}}
 *   text is null when there is nothing in range to share.
 */
export function buildLogSummary(history, options = {}) {
  const now = finite(options.now) ?? Date.now();
  const days = finite(options.days) ?? SHARE_RANGE_DAYS;
  const maxLength = finite(options.maxLength) ?? SHARE_MAX_LENGTH;
  const from = now - days * 24 * 60 * 60 * 1000;

  const inRange = (Array.isArray(history) ? history : [])
    .filter((h) => h && finite(h.timestamp) !== null && h.timestamp >= from && h.timestamp <= now)
    .sort((a, b) => b.timestamp - a.timestamp);

  const lines = inRange.map(formatEntry).filter(Boolean);
  if (!lines.length) return { text: null, count: 0, truncated: 0 };

  const header =
    (typeof options.headerLabel === 'string' && options.headerLabel
      ? options.headerLabel
      : `Pipsteady log — last ${days} days (${formatDay(new Date(from))} to ${formatDay(new Date(now))})`) +
    `\n${lines.length} ${lines.length === 1 ? 'entry' : 'entries'}, newest first. ` +
    'Entries marked [Deleted] do not count as active insulin.';
  const footer =
    typeof options.footer === 'string'
      ? options.footer
      : 'Shared from Pipsteady. This is a readable summary for a person — ' +
        'it does not import automatically anywhere. Guidance only — not a ' +
        'medical device. Always check all settings and every dosage yourself.';

  // Cap the length for a chat message: keep the newest entries and say
  // plainly how many older ones were left out.
  let shown = lines;
  let truncated = 0;
  const assemble = (entries, omitted) =>
    [
      header,
      '',
      ...entries,
      ...(omitted > 0
        ? [`…and ${omitted} older ${omitted === 1 ? 'entry' : 'entries'} in this range not shown (message length limit).`]
        : []),
      '',
      footer
    ].join('\n');

  let text = assemble(shown, 0);
  while (text.length > maxLength && shown.length > 1) {
    shown = shown.slice(0, -1);
    truncated = lines.length - shown.length;
    text = assemble(shown, truncated);
  }
  if (text.length > maxLength) {
    // A single entry longer than the cap (should not happen with
    // whitelisted fields): hard-truncate rather than share over-long.
    text = `${text.slice(0, maxLength - 1)}…`;
  }

  return { text, count: lines.length, truncated };
}
