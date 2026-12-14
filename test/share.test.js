import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLogSummary } from '../src/share.js';

// Fixed local "now": 14 Dec 2026, 12:00.
const NOW = new Date(2026, 11, 14, 12, 0).getTime();
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime();

const dose = {
  id: 'd1', type: 'dose', timestamp: at(14, 9, 30), units: 6, bg: 9, carbs: 60, window: 'Breakfast'
};
const ketone = { id: 'k1', type: 'ketone', timestamp: at(14, 8, 15), ketones: 1.8, bg: 15.2, band: 'risk' };
const declined = { id: 'x1', type: 'ketone-declined', timestamp: at(13, 21, 5), bg: 16.4 };
const deletedDose = {
  id: 'd2', type: 'dose', timestamp: at(13, 12, 0), units: 4.5, bg: 7.1, carbs: 45, deleted: true, deletedAt: at(13, 12, 5)
};

test('summary formats dose, ketone, decline and deleted entries, newest first', () => {
  const { text, count, truncated } = buildLogSummary([declined, deletedDose, dose, ketone], { now: NOW });
  assert.equal(count, 4);
  assert.equal(truncated, 0);
  assert.match(text, /^GlycoBalance log — last 7 days \(7 Dec 2026 to 14 Dec 2026\)/);
  assert.match(text, /4 entries, newest first/);
  assert.match(text, /14 Dec 09:30 — 6\.00 U · glucose 9\.0 mmol\/L · 60 g carbs · \(Breakfast\)/);
  assert.match(text, /14 Dec 08:15 — Ketones 1\.8 mmol\/L · glucose 15\.2 mmol\/L/);
  assert.match(text, /13 Dec 12:00 — 4\.50 U · glucose 7\.1 mmol\/L · 45 g carbs \[Deleted\]/);
  assert.match(text, /13 Dec 21:05 — Ketone check declined · glucose 16\.4 mmol\/L/);
  assert.match(text, /do not count as active insulin/);
  assert.match(text, /does not import automatically anywhere/);
  // Newest first ordering.
  assert.ok(text.indexOf('09:30') < text.indexOf('08:15'));
  assert.ok(text.indexOf('08:15') < text.indexOf('21:05'));
});

test('entries older than the range (or in the future) are excluded', () => {
  const old = { ...dose, id: 'old', timestamp: at(6, 9, 30) };
  const future = { ...dose, id: 'future', timestamp: at(15, 9, 30) };
  const { text, count } = buildLogSummary([old, future, dose], { now: NOW });
  assert.equal(count, 1);
  assert.match(text, /1 entry, newest first/);
});

test('empty log (or nothing in range) returns no text to share', () => {
  assert.deepEqual(buildLogSummary([], { now: NOW }), { text: null, count: 0, truncated: 0 });
  assert.equal(buildLogSummary(null, { now: NOW }).text, null);
  const oldOnly = [{ ...dose, timestamp: at(1, 9, 0) }];
  assert.equal(buildLogSummary(oldOnly, { now: NOW }).text, null);
});

test('summary never leaks settings or other state fields', () => {
  const hostile = {
    ...dose,
    settings: { targetBg: 5.5, flatIcr: 10 },
    sync: { passcode: 'secret-passcode' },
    note: 'private note'
  };
  const { text } = buildLogSummary([hostile], { now: NOW });
  assert.doesNotMatch(text, /secret-passcode|targetBg|flatIcr|private note|settings|sync/);
});

test('long logs are capped with an honest truncation note', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({
    id: `d${i}`,
    type: 'dose',
    timestamp: NOW - i * 30 * 60 * 1000,
    units: 5,
    bg: 8,
    carbs: 50,
    window: 'Breakfast'
  }));
  const { text, count, truncated } = buildLogSummary(many, { now: NOW, maxLength: 1000 });
  assert.equal(count, 200);
  assert.ok(truncated > 0);
  assert.ok(text.length <= 1000, `text was ${text.length} chars`);
  assert.match(text, /older entries in this range not shown \(message length limit\)/);
  // The newest entry survives truncation.
  assert.match(text, /14 Dec 12:00/);
});

test('share UI is wired in the logbook with not-auto-imported wording', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /id="shareSummaryBtn"[^>]*>Share readable summary only</);
  assert.match(html, /id="shareFamilyBtn"[^>]*>Share update for family</);
  assert.match(html, /id="shareFullBtn"[^>]*>Share full log</);
  assert.match(html, /id="shareBackupBtn"[^>]*>Share backup file</);
  assert.match(
    html,
    /A backup file only imports if someone manually imports it in GlycoBalance — sending it on WhatsApp does not import it automatically\./
  );
  assert.match(html, /Sharing sends your health data to whoever you pick/);
  assert.match(ui, /navigator\.share/);
  assert.match(ui, /navigator\.canShare/);
  assert.match(ui, /AbortError/);
  // No WhatsApp deep link carrying personal data, no third-party service.
  assert.doesNotMatch(ui + html, /wa\.me|api\.whatsapp\.com|whatsapp:\/\//);
});
