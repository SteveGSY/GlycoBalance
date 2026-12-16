import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { googleSignInErrorInfo, cloudStatusText } from '../src/cloudsync.js';
import { familySyncStatusText, exampleChartSvg } from '../src/ui-helpers.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const privacy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');

test('background sync never popup: blocked silent attempt is calm signin-needed', () => {
  const info = googleSignInErrorInfo('popup_failed_to_open', { interactive: false });
  assert.equal(info.code, 'signin-needed');
  assert.match(info.message, /tap Sync now to sign in again/);
  const interactive = googleSignInErrorInfo('popup_failed_to_open', { interactive: true });
  assert.equal(interactive.code, 'signin-popup-blocked');
  // ui guard: plain background request rejects before any GIS call;
  // only explicit silent renewal may attempt prompt '' and its
  // blocked failure maps to calm signin-needed above.
  assert.match(ui, /Background\/automatic sync NEVER opens a sign-in window/);
  assert.match(ui, /if \(!interactive && !silentRenewal\) \{[\s\S]*interaction_required/);
});

test('expired token calm state in status + header pill, error deduped', () => {
  const view = cloudStatusText({ enabled: true, pending: true },
    { signedIn: false, signInNeeded: true });
  assert.equal(view.tone, 'pending');
  assert.match(view.text, /tap Sync now to sign in again/);
  const pill = familySyncStatusText({ cloudEnabled: true, cloudSignInNeeded: true, cloudPending: true });
  assert.equal(pill.tone, 'pending');
  assert.match(pill.text, /tap Sync now to sign in again/);
  // status line never repeats the banner error text
  const err = cloudStatusText({ enabled: true }, { error: 'SOME LONG ERROR TEXT' });
  assert.doesNotMatch(err.text, /SOME LONG ERROR/);
  assert.match(ui, /same error again: shown once/);
});

test('25 review edits present', () => {
  assert.match(html, /settingsExampleStrip/);
  assert.match(html, /example-field-tag/);
  assert.match(html, /safety-compact/);
  assert.doesNotMatch(html, /dataEmptyImportBtn/);
  assert.match(html, /Recommended/);
  assert.match(html, /nobody in the family has set this up yet/);
  assert.match(html, /already have a Pipsteady Google sync account/);
  assert.match(html, /cloudTestWrap" hidden/);
  assert.match(html, /btn-danger-outline" id="clearBtn"/);
  assert.ok(html.indexOf('resetCarbsBtn') > html.indexOf('addCarbsBtn'));
  assert.match(html, /placeholder="—" autocomplete="off" aria-describedby="doseError adjustDoseWarning"/);
  assert.match(privacy, /How safe is your data\?/);
  assert.match(privacy, /glycobalance_theme/);
  assert.doesNotMatch(html, /id="appVersion"/);
  assert.match(html, /id="aboutVersion"/);
  assert.match(css, /\.settings-menu-row \{/);
  assert.match(css, /chip-active/);
  assert.match(css, /privacy-row \{ min-height: 48px/);
  assert.match(css, /extra-large.*nav-label/s);
  assert.match(css, /meal-window-range \{ display: block; width: 100%; \}/);
  assert.match(css, /targets-grid, \.grid-3 \{ grid-template-columns: repeat\(2/);
  assert.match(css, /\.nav-btn \{ transition: none; \}/);
  assert.match(css, /alert-banner\.below-target \{[^}]*background: #2a1a05/s);
  assert.match(css, /example-label \{ opacity: 0\.55/);
  assert.match(exampleChartSvg(), /text-anchor="end" class="example-axis">3\.9/);
  assert.match(css, /\.btn-primary \{ background: var\(--accent\)/);
  assert.match(css, /card-title::before \{ display: none; \}/);
  assert.match(css, /seg-btn\[aria-pressed="true"\]/);
  assert.match(css, /button:disabled[\s\S]*grayscale/);
  assert.match(css, /checkbox.*:disabled/);
  assert.match(css, /body::before[\s\S]*safe-area-inset-top/); // status scrim
});

test('sign-in needed shows prominent Sign in & sync card, dismiss reveals it', () => {
  assert.match(html, /cloudSignInCard/);
  assert.match(html, /Sign in &amp; sync now/);
  assert.match(html, /Your log is safe on this phone. It will sync straight after/);
  assert.match(ui, /cloudSignInSyncBtn.*runCloudSync\(\{ interactive: true/s);
  assert.match(ui, /Dismissing must never dead-end/);
  assert.match(css, /signin-sync-btn \{ width: 100%; min-height: 54px/);
});

import { updateFlowPlan } from '../src/ui-helpers.js';
test('update flow states', () => {
  assert.deepEqual(updateFlowPlan({ cloudEnabled: false }),
    { label: 'Update now', syncFirst: false, warnQueued: false });
  const on = updateFlowPlan({ cloudEnabled: true, online: true });
  assert.equal(on.label, 'Update & sync');
  assert.equal(on.syncFirst, true);
  const off = updateFlowPlan({ cloudEnabled: true, online: false });
  assert.equal(off.warnQueued, true);
  assert.match(off.note, /queued safely/);
  assert.match(ui, /glycobalance_post_update_sync/);
  assert.match(ui, /Syncing, then updating/);
});
