import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  DISCLAIMER_PARAGRAPHS,
  DISCLAIMER_SHORT,
  needsDisclaimerAcknowledgement
} from '../src/disclaimer.js';
import { buildLogSummary } from '../src/share.js';
import {
  buildExport,
  defaultInstallState,
  defaultState,
  loadInstallState,
  normalizeInstallState,
  saveInstallState
} from '../src/state.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('disclaimer wording covers guidance-only, checking and responsibility', () => {
  const text = DISCLAIMER_PARAGRAPHS.join(' ');
  assert.match(text, /guidance and information only/);
  assert.match(text, /not a medical device/);
  assert.match(text, /does not provide medical advice, diagnosis or treatment/);
  assert.match(text, /only an estimate based on the settings and values entered/);
  assert.match(text, /check all settings and every dosage yourself/);
  assert.match(text, /plan agreed with your diabetes team/);
  assert.match(text, /call 999/);
  assert.match(text, /entirely at your own risk/);
  assert.match(text, /accept no responsibility or liability/);
  // Honest limit: no claim to dissolve liability the law protects.
  assert.match(text, /fullest extent permitted by law/);
  assert.match(text, /Nothing in this disclaimer removes any liability that cannot lawfully be excluded/);
  assert.match(DISCLAIMER_SHORT, /Guidance only — not a medical device/);
});

test('acknowledgement needed once, until a valid timestamp is stored', () => {
  assert.equal(needsDisclaimerAcknowledgement({}), true);
  assert.equal(needsDisclaimerAcknowledgement({ disclaimerAcknowledgedAt: null }), true);
  assert.equal(needsDisclaimerAcknowledgement({ disclaimerAcknowledgedAt: 'x' }), true);
  assert.equal(needsDisclaimerAcknowledgement({ disclaimerAcknowledgedAt: 123 }), false);
  assert.equal(defaultInstallState().disclaimerAcknowledgedAt, null);
  assert.equal(
    normalizeInstallState({ disclaimerAcknowledgedAt: 456 }).disclaimerAcknowledgedAt,
    456
  );
  assert.equal(
    normalizeInstallState({ disclaimerAcknowledgedAt: 'x' }).disclaimerAcknowledgedAt,
    null
  );
});

test('acknowledgement persists locally and never travels in a backup', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  const flags = { ...defaultInstallState(), disclaimerAcknowledgedAt: 789 };
  assert.equal(saveInstallState(flags, storage), true);
  assert.equal(loadInstallState(storage).disclaimerAcknowledgedAt, 789);
  const exported = JSON.stringify(buildExport(defaultState()));
  assert.doesNotMatch(exported, /disclaimerAcknowledgedAt/);
});

test('placements: setup, one-time upgrade overlay, Settings, calculator footer', () => {
  // First use: full text in setup, single combined tick.
  assert.match(html, /id="setupOverlay"[\s\S]*js-disclaimer-text[\s\S]*id="setupConfirm"/);
  assert.match(html, /I understand and accept the disclaimer above/);
  assert.match(ui, /markDisclaimerAcknowledged\(\);\n  saveSettingsConfirmed\(\);\n  state\.settings = settings;/);
  // Existing users: overlay with tick-gated I understand button.
  assert.match(html, /id="disclaimerOverlay"/);
  assert.match(html, /id="disclaimerAcceptBtn" disabled>I understand</);
  assert.match(ui, /maybeShowDisclaimer\(\)/);
  assert.match(ui, /accept\.disabled = !event\.target\.checked/);
  // Queued behind urgent ketone guidance, flushed when it hides.
  assert.match(ui, /guidanceIsOpen\(\) \|\|\n    ketonePromptIsOpen\(\)/);
  assert.match(ui, /flushPendingDisclaimer\(\);/);
  // Permanent Settings home + calculator footer to it.
  assert.match(html, /About &amp; disclaimer/);
  assert.match(html, /id="disclaimerFooterBtn"/);
  assert.match(html, /Guidance only — not a medical device\. Always check all settings and every dosage yourself\./);
  assert.match(ui, /\$\('aboutDisclaimerCard'\)\?\.scrollIntoView/);
  // Imported settings never count as acknowledgement.
  assert.match(ui, /Imported settings never count as disclaimer acknowledgement/);
  // Clear-all resets the flag via default install state.
  assert.match(ui, /installState = defaultInstallState\(\);/);
  assert.match(sw, /disclaimer\.js/);
});

test('README carries the disclaimer and its honest legal limit', () => {
  assert.match(readme, /## Disclaimer/);
  assert.match(readme, /not a\nmedical device/);
  assert.match(readme, /cannot remove legal duties or liability that the law does not allow/);
  assert.match(readme, /not legal advice/);
});

test('share summary footer carries the one-line guidance note', () => {
  const now = Date.now();
  const summary = buildLogSummary(
    [{ id: 'a', type: 'dose', timestamp: now, units: 5, bg: 7, carbs: 50 }],
    { now }
  );
  assert.match(summary.text, /Guidance only — not a medical device/);
});
