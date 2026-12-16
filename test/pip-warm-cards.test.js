import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../index.html');
const css = read('../css/app.css');

test('balance-line Pip: antenna bobble on band, high steps and hypo Pip', () => {
  assert.equal((html.match(/pip-antenna-bobble/g) || []).length, 3);
  assert.match(html, /hypo-dot-svg[\s\S]*?pip-antenna-bobble/);
  assert.match(css, /\.pip-antenna-bobble \{ fill: #ffd166/);
});

test('normal/in-range Pip: relaxed arms-down pose, gentle sway, no hello wave', () => {
  assert.match(css, /balance-band:not\(\.hypo\):not\(\.high\):not\(\.ketone\) \.dot-arm-left[\s\S]*?pip-arm-relaxed-left/);
  assert.match(css, /balance-band:not\(\.hypo\):not\(\.high\):not\(\.ketone\) \.dot-arm-right[\s\S]*?pip-arm-relaxed-right/);
  // relaxed sway stays small — arms never raise in range
  assert.match(css, /@keyframes pip-arm-relaxed-left \{ from \{ transform: rotate\(-5deg\); \} to \{ transform: rotate\(7deg\); \} \}/);
});

test('high Pip: both arms up animated waving, adult and child', () => {
  assert.match(css, /html\[data-dot="on"\] \.balance-band\.high \.dot-arm-left[\s\S]*?rotate\(138deg\)[\s\S]*?dot-wave-attention-left/);
  assert.match(css, /html\[data-dot="on"\] \.balance-band\.high \.dot-arm-right[\s\S]*?rotate\(-138deg\)[\s\S]*?dot-wave-attention-right/);
  assert.match(css, /html\[data-age-mode="child"\] \.balance-band\.high \.dot-arm-left/);
  // high-routine steps Pip waves too
  assert.match(css, /\.dot-steps-dot \.dot-arm-left \{ transform: rotate\(138deg\)/);
});

test('reduced motion: Pip still, serious arms stay up', () => {
  const block = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(block, /\.pip-antenna/);
  assert.match(block, /animation: none !important/);
  assert.match(block, /balance-band\.high \.dot-arm-left[\s\S]*?rotate\(138deg\)/);
});

test('warmer cards every screen: peach/mint/lavender gradients, rounder', () => {
  for (const v of ['--card-peach', '--card-mint', '--card-lavender']) {
    assert.match(css, new RegExp(v + ': linear-gradient'));
  }
  assert.match(css, /#view-calc \.card \{ background: var\(--card-peach\); \}/);
  assert.match(css, /#view-data \.card \{ background: var\(--card-mint\); \}/);
  assert.match(css, /#view-insights \.card \{ background: var\(--card-lavender\); \}/);
  assert.match(css, /#view-sync \.card \{ background: var\(--card-mint\); \}/);
  assert.match(css, /#view-settings \.card \{ background: var\(--card-lavender\); \}/);
  assert.match(css, /\.card \{[^}]*border-radius: 28px/);
  // dark variants exist (default :root block before light media query)
  assert.match(css, /--card-peach: linear-gradient\(145deg, #3a2a1e/);
});

import { appContextGuidance } from '../src/install.js';

test('Sync browser warning: big card first, plain Home Screen steps, app copy exempt', () => {
  const ios = appContextGuidance({ standalone: false, platform: 'ios' });
  assert.match(ios.syncWarning.title, /Stop — add Pipsteady to your Home Screen first/);
  assert.match(ios.syncWarning.steps.join(' '), /Share button/);
  assert.match(ios.syncWarning.steps.join(' '), /Add to Home Screen/);
  assert.match(ios.syncWarning.steps.join(' '), /Sign in and set up sync there — not here in Safari/);
  assert.match(ios.syncWarning.note, /separate settings, log and sign-ins/);
  const android = appContextGuidance({ standalone: false, platform: 'android' });
  assert.match(android.syncWarning.steps.join(' '), /Install app/);
  assert.equal(appContextGuidance({ standalone: true, platform: 'ios' }).syncWarning, null);
  // card sits at the top of Sync, before the chooser and any sign-in button
  const syncStart = html.indexOf('id="view-sync"');
  const warningAt = html.indexOf('id="syncBrowserWarning"', syncStart);
  assert.ok(warningAt > syncStart);
  assert.ok(warningAt < html.indexOf('id="syncChooserCard"', syncStart));
  assert.ok(warningAt < html.indexOf('id="cloudSignInSyncBtn"', syncStart));
  assert.match(css, /\.sync-browser-warning-title \{[^}]*font-size: 1\.55rem/);
});

test('browser tick-box gate: sign-in disabled until understood, Android install prompt', () => {
  assert.match(html, /id="syncBrowserUnderstand"/);
  assert.match(html, /I understand this browser copy is separate/);
  assert.match(html, /id="syncBrowserInstallBtn" hidden>Install Pipsteady/);
  const ui = read('../src/ui.js');
  assert.match(ui, /BROWSER_GATED_SIGNIN_BUTTONS/);
  for (const id of ['cloudSignInSyncBtn', 'cloudSetupBtn', 'cloudJoinBtn', 'cloudInviteJoinBtn']) {
    assert.match(ui, new RegExp(`'${id}'`));
  }
  assert.match(ui, /const gated = !isInstalledApp\(\) && !browserSyncAcknowledged/);
  assert.match(ui, /browserSyncAcknowledged = tick\.checked/);
  assert.match(ui, /installBtn\.hidden = !\(deferredInstall && !isInstalledApp\(\)\)/);
  // gate re-applied at end of cloud render so busy-loop cannot re-enable
  assert.match(ui, /renderInvitePanel\(\);\n  applyBrowserSyncGate\(\);/);
});

test('no blue box around whole screens after delete/dialog focus, any tab', () => {
  assert.match(css, /\.view:focus, \.view:focus-visible,[\s\S]*?outline: none !important/);
  assert.match(css, /section\[role="tabpanel"\]:focus/);
  assert.match(css, /button:focus:not\(:focus-visible\)/);
  assert.match(css, /button:focus-visible, a:focus-visible,[\s\S]*?outline: 3px solid color-mix\(in srgb, var\(--mint\)/);
  const ui = read('../src/ui.js');
  assert.equal((ui.match(/document\.activeElement\?\.blur\?\.\(\);/g) || []).length, 2);
});
