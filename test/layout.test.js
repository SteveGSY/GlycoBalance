import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// Stephen, 15 Dec 2026 (v4.38.0 on iPhone): "the bottom buttons are
// misaligned and the app is too close to the top of the screen as the
// time etc cuts it off". viewport-fit=cover + black-translucent draws
// under the status bar; on phones the nav is at the bottom, so the
// container/header must carry the top safe-area inset itself.
test('phone container clears the status bar with safe-area insets', () => {
  assert.match(html, /viewport-fit=cover/);
  const phone = css.slice(css.indexOf('17. v4.38.1 phone layout'));
  assert.match(phone, /\.container \{[^}]*padding-top: calc\(12px \+ env\(safe-area-inset-top\)\)/s);
  assert.match(phone, /\.container \{[^}]*padding-left: max\(14px, env\(safe-area-inset-left\)\)/s);
  assert.match(phone, /\.container \{[^}]*padding-right: max\(14px, env\(safe-area-inset-right\)\)/s);
  assert.match(phone, /\.container \{[^}]*padding-bottom: calc\(104px \+ env\(safe-area-inset-bottom\)\)/s);
  // Bottom tab bar itself keeps the home-indicator inset.
  assert.match(css, /\.top-nav \{[^}]*padding-bottom: env\(safe-area-inset-bottom\)/s);
});

test('bottom tab buttons share icon and label baselines', () => {
  // Six equal columns content cannot widen.
  assert.match(css, /\.nav-inner \{ grid-template-columns: repeat\(6, minmax\(0, 1fr\)\); align-items: stretch; \}/);
  // Fixed icon row + label row, centred, full height.
  assert.match(css, /\.nav-btn \{[^}]*display: grid;[^}]*grid-template-rows: 20px auto;[^}]*align-content: center;[^}]*justify-items: center;[^}]*height: 100%;/s);
  assert.match(css, /\.nav-btn svg \{ display: block; width: 20px; height: 20px;/);
  assert.match(css, /\.nav-label \{[^}]*display: block;[^}]*line-height: 1\.15;[^}]*white-space: nowrap;/s);
  // Every tab label is wrapped so the baseline rule applies to all six.
  const labels = [...html.matchAll(/<span class="nav-label">(\w+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Calc', 'Data', 'Insights', 'Log', 'Sync', 'Settings']);
  // Phone size: same structure, 19px icon row, 56px minimum target.
  const phone = css.slice(css.indexOf('17. v4.38.1 phone layout'));
  assert.match(phone, /\.nav-btn \{[^}]*grid-template-rows: 19px auto;[^}]*min-height: 56px;/s);
});

test('no floating dose bar; calc padding normal', () => {
  const phone = css.slice(css.indexOf('17. v4.38.1 phone layout'));
  assert.doesNotMatch(phone, /\.sticky-dose/);
  assert.match(phone, /#view-calc \{ padding-bottom: 16px; \}/);
});

test('dark tab halo: selected pill has no inset highlight strip', () => {
  // The halo fix is the last word on selected-pill shadow: none, in
  // both themes (accent-ink is white in light, near-black in dark).
  const halo = css.slice(css.indexOf('v4.40.1 dark-mode tab halo fix'));
  assert.match(halo, /\.nav-btn\[aria-selected="true"\] \{ box-shadow: none; \}/);
  assert.match(halo, /\.nav-inner \{ padding: 8px 6px 6px; \}/);
  // Selected vs unselected share geometry: 1px border in both states
  // (transparent when unselected), same fixed rows from the test above.
  assert.match(css, /\.nav-btn \{[^}]*border: 1px solid transparent;/s);
});

test('double-tap zoom off, pinch zoom kept (v4.41.3)', () => {
  assert.match(css, /body, button, input, select, textarea, a, label, \[role="tab"\] \{\s*touch-action: manipulation;/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale/);
});

test('sync action at top of Sync page when set up (v4.41.3)', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /id="cloudTopAction" hidden>[\s\S]*?id="cloudSyncNowBtn"/);
  assert.ok(html.indexOf('cloudTopAction') < html.indexOf('cloudInvitePanel'));
  assert.match(ui, /insertBefore\(cloudCard, chooser\)/);
  assert.match(ui, /chooser\.hidden = true/);
  assert.match(ui, /topAction\.hidden = !cloudState\.enabled/);
});

test('settings home menu rows, search, no sideways scroll (v4.57.0)', () => {
  assert.match(html, /id="settingsMenu"/);
  assert.match(html, /id="settingsSearch"/);
  assert.match(html, /id="settingsBackBtn"/);
  assert.match(css, /\.settings-menu-row \{/);
  assert.doesNotMatch(html, /data-settings-jump/);
  const order = [...html.matchAll(/data-settings-open="([^"]+)"/g)].map(m => m[1]);
  assert.equal(order[0], 'settings-ratios'); // Frequent first
  assert.equal(order.at(-1), 'settings-danger'); // danger bottom
  assert.ok(order.length >= 10);
});

test('invite card / Change passphrase spacing, no touching (v4.42.1)', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(css, /#cloudInvitePanel \{ margin-bottom: 16px; \}/);
  assert.match(css, /#cloudOnPanel > \.grid-2 \{ margin-top: 14px; \}/);
  assert.match(css, /#view-sync \.grid-2 \{ gap: 12px; \}/);
  assert.match(css, /#cloudChangePassBtn, #cloudDisconnectBtn \{ min-height: 52px; \}/);
});

test('discreet return-to-top button (v4.42.1)', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(html, /id="backToTopBtn" class="back-to-top" aria-label="Return to top"[^>]*hidden/);
  assert.match(css, /\.back-to-top \{[^}]*width: 44px;[^}]*height: 44px;[^}]*border-radius: 50%/s);
  assert.match(css, /bottom: calc\(92px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /\.back-to-top\[hidden\] \{ display: none; \}/);
  assert.match(ui, /window\.scrollY < 600/);
  assert.match(ui, /scrollTo\(\{ top: 0, behavior: reduce \? 'auto' : 'smooth' \}\)/);
  assert.match(ui, /addEventListener\('scroll', updateBackToTop, \{ passive: true \}\)/);
});

test('balance-line identity: monochrome tabs, mint/ink selected (v4.51.0)', () => {
  const identity = css.slice(css.indexOf('18. Balance-line identity'));
  assert.match(identity, /--paper: #f6f3ec;/);
  assert.match(identity, /--ink: #0b2e2a;/);
  assert.match(identity, /--mint: #19e3a2;/);
  // No rainbow tab icons: every tab inherits the monochrome ink colour.
  assert.match(identity, /#tab-calc svg, #tab-data svg, #tab-insights svg,/);
  assert.match(identity, /color: currentColor;/);
  assert.doesNotMatch(identity, /--tab-calc: #/);
  // Selected pill is mint/ink (dark) and ink/mint (light), shadow-free.
  assert.match(identity, /\.nav-btn\[aria-selected="true"\] \{[^}]*background: var\(--mint\);[^}]*color: var\(--ink\);[^}]*box-shadow: none;/s);
  assert.match(identity, /:root\[data-theme="light"\] \.nav-btn\[aria-selected="true"\] \{[^}]*background: var\(--ink\);[^}]*color: var\(--mint\);/s);
  // Royal blue retired as brand/high colour in the identity layer.
  assert.doesNotMatch(identity, /#2563eb|#38bdf8|#0369a1/);
  assert.match(identity, /--status-high-bg: #c2410c;/);
  // Wordmark + balance line in the header markup.
  assert.match(html, /class="wordmark" aria-hidden="true">pip<strong>steady<\/strong>/);
  assert.match(html, /class="balance-line" aria-hidden="true"><span class="balance-line-dot">/);
  assert.doesNotMatch(html, />GB</);
});

test('invite instructions as numbered steps (v4.42.3)', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /Three steps:/);
  assert.match(html, /<ol class="invite-steps">/);
  assert.equal((html.match(/class="invite-step"/g) || []).length >= 2, true);
  assert.match(html, /Share the one sync file/);
  assert.match(html, /Send the invite/);
  assert.match(html, /Tell them the passphrase/);
  assert.match(html, /id="cloudInviteStep1Done" hidden>✓ Done/);
  // Email under step 1, QR under step 2, passphrase note step 3.
  assert.ok(html.indexOf('Share the one sync file') < html.indexOf('cloudInviteEmail'));
  assert.ok(html.indexOf('cloudInviteEmail') < html.indexOf('Send the invite'));
  assert.ok(html.indexOf('Send the invite') < html.indexOf('cloudInviteQr'));
  assert.ok(html.indexOf('cloudInviteQr') < html.indexOf('Tell them the passphrase'));
  assert.match(css, /\.invite-step-num \{[^}]*border-radius: 50%/s);
  assert.match(css, /\.invite-step\.is-done \.invite-step-num/);
  assert.match(ui, /inviteStep1Done = true/);
});

test('bottom tab pill stays inside screen edge (v4.47.1)', () => {
  const fix = css.slice(css.indexOf('v4.47.1 bottom tab edge'));
  assert.match(fix, /\.top-nav \{[^}]*box-sizing: border-box;[^}]*max-width: 100vw;[^}]*overflow: hidden;/s);
  assert.match(fix, /\.nav-btn \{[^}]*width: 100%;[^}]*min-width: 0;[^}]*max-width: 100%;[^}]*overflow: hidden;/s);
  assert.match(fix, /\.nav-label \{[^}]*max-width: 100%;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/s);
  assert.match(fix, /padding-left: max\(8px, env\(safe-area-inset-left\)\)/);
  assert.match(fix, /padding-right: max\(8px, env\(safe-area-inset-right\)\)/);
  assert.match(fix, /html\[data-text-size="extra-large"\] \.nav-label \{[^}]*overflow-wrap: anywhere;/s);
  // Geometry: six equal columns fit 360/390/430 with 8px bar padding
  // each side + 2px inner padding + 2px gaps; Settings label fits.
  for (const w of [360, 390, 430]) {
    const col = (w - 16 - 4 - 10) / 6;
    assert.ok(col > 50, `${w}px column ${col}`);
  }
});

test('balance band + dose poster (v4.52.0)', () => {
  const stage2 = css.slice(css.indexOf('19. Balance-line identity stage 2'));
  assert.match(html, /id="balanceBandDot" aria-label="Pip"/);
  assert.match(html, /In range 3\.9–10\.0/);
  assert.match(stage2, /\.balance-band-dot \{[^}]*transition: left 0\.45s/s);
  assert.match(stage2, /prefers-reduced-motion: reduce\) \{\s*\.balance-band-dot \{ transition: none; \}/);
  assert.match(stage2, /\.dose-hero \{[^}]*background: var\(--ink\);[^}]*border-top: 6px solid var\(--mint\);/s);
  assert.match(stage2, /\.dose-hero\.hypo \{ background: var\(--status-hypo-bg\);/);
  assert.match(stage2, /\.dose-hero\.ketone \{ background: var\(--status-ketone-bg\);/);
  assert.match(stage2, /\.dose-hero-value \{[^}]*font-family: var\(--mono\);/s);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /function renderBalanceBand\(bg, cls\)/);
  assert.match(ui, /Nothing on board/);
});

test('identity stage 3: coherent tabs, empty motif, desktop rail, icon (v4.53.0)', () => {
  const stage3 = css.slice(css.indexOf('20. Balance-line identity stage 3'));
  assert.match(stage3, /\.empty-state::before \{[^}]*background: var\(--mint\);/s);
  assert.match(stage3, /@media \(min-width: 1100px\)/);
  assert.match(stage3, /body::before \{[\s\S]*?background:[\s\S]*?var\(--ink\);/);
  assert.match(stage3, /\.container, \.nav-inner \{ margin-left: 300px;/);
  assert.doesNotMatch(stage3, /#a78bfa|#38bdf8|#2563eb/);
  const icon = readFileSync(new URL('../icons/icon.svg', import.meta.url), 'utf8');
  assert.match(icon, /fill="#0b2e2a"/);
  assert.match(icon, /fill="#19e3a2"/);
  assert.doesNotMatch(icon, /38bdf8|0284c7/);
});

test('no sideways shift: overflow-x clip, safe areas, Log tidy (v4.60.0)', () => {
  assert.match(css, /html, body \{ overflow-x: clip;/);
  assert.match(css, /padding-left: max\(var\(--space-4\), env\(safe-area-inset-left\)\)/);
  assert.match(css, /#view-settings \.card\[hidden\] \{ display: none !important; \}/);
  assert.match(css, /\.settings-back-btn \{ width: auto;/);
  assert.match(css, /#logStats \.stat \{[^}]*border-radius: 18px;/s);
  assert.match(css, /#view-log \.log-search \.grid-2 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /#view-log \.log-main \{[^}]*font-family: inherit;/s);
  assert.match(css, /#view-log \.log-actions \.btn-danger \{[^}]*min-height: 44px;/s);
  assert.match(html, /pip<strong>steady<\/strong>/);
  assert.match(html, /Steady days together/);
  assert.match(html, /Show Pip in Adult mode/);
});

test('Calc accent lines gone, Dexcom under reading and bolder (v4.61.0)', () => {
  const v = css.slice(css.indexOf('v4.61.0 Calc accent-line tidy'));
  assert.match(v, /#view-calc \.card \{ padding: 18px;/);
  assert.match(v, /\.iob-label, \.setup-subtitle \{ border-left: none;/);
  assert.match(v, /\.card-title::before[^}]*display: none;/s);
  assert.match(v, /\.dose-hero, \.dose-hero\.in-range[^}]*box-shadow: 0 14px 30px/s);
  assert.doesNotMatch(v, /inset 0 6px/);
  assert.match(v, /\.dexcom-fetch-btn \{[^}]*font-weight: 900;/s);
  // Button sits after the glucose input and before Meal time.
  const bg = html.indexOf('id="bgInput"');
  const dex = html.indexOf('id="dexcomFetchBtn"');
  const meal = html.indexOf('meal-time-field');
  assert.ok(bg < dex && dex < meal, 'Dexcom directly under reading, above meal tiles');
});

test('severity colours + Dexcom difference headline (v4.61.0)', () => {
  assert.match(css, /\.alert-banner\.high \{[^}]*--banner-bg: #f5b544;/s);
  assert.match(css, /balance-band\.high \.dot-body[^}]*fill: #ffb35c;/s);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /Within the 20\/20 reliable range/);
  assert.match(html, /id="dexcomLatest"/);
  assert.match(html, /id="dexcomCompareDismissBtn"/);
});

test('dose card tidy: even quick carbs, normal font, even entered boxes (v4.61.1)', () => {
  const v = css.slice(css.indexOf('v4.61.1 dose-card tidy'));
  assert.match(v, /\.quick-carbs \{[^}]*display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/s);
  assert.match(v, /\.quick-carbs \.chip \{[^}]*width: 100%;[^}]*min-height: 52px;[^}]*justify-content: center;/s);
  assert.match(v, /\.dose-hero-value \{[^}]*font-family: inherit;[^}]*text-align: center;/s);
  assert.match(v, /\.dose-breakdown dd \{[^}]*font-family: inherit;/s);
  assert.match(v, /\.dose-entered \{[^}]*display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/s);
  assert.match(v, /\.dose-entered-title \{[^}]*text-align: left;/s);
  assert.doesNotMatch(v, /font-family: var\(--mono\)/);
});

test('carbs under glucose, compact meal tiles (v4.61.2)', () => {
  const bg = html.indexOf('id="bgInput"');
  const carbs = html.indexOf('id="carbsInput"');
  const meal = html.indexOf('meal-time-field');
  const dose = html.indexOf('id="doseHero"');
  assert.ok(bg < carbs && carbs < meal && meal < dose, 'glucose, carbs, meal, dose order');
  const v = css.slice(css.indexOf('v4.61.2 Calc order'));
  assert.match(v, /\.meal-tile \{ min-height: 56px;/);
  assert.match(v, /\.meal-tile-icon \{ font-size: 1\.2rem;/);
});

test('Dexcom pulled on open and foreground, calm offline (v4.61.2)', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /async function pullDexcomOnOpen/);
  assert.match(ui, /pullDexcomOnOpen\('open'\)/);
  assert.match(ui, /pullDexcomOnOpen\('foreground'\)/);
  assert.match(ui, /could not check just now \(offline\?\)/);
});


test('compact quick carbs, customisable kept (v4.61.3)', () => {
  const v = css.slice(css.indexOf('v4.61.3 compact quick carbs'));
  assert.match(v, /\.quick-carbs \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);[^}]*gap: 6px;/s);
  assert.match(v, /\.quick-carbs \.chip \{[^}]*min-height: 44px;[^}]*padding: 6px 4px;[^}]*font-size: 0\.82rem;/s);
  assert.match(v, /html\[data-age-mode="child"\] \.quick-carbs \.chip \{ min-height: 52px;/);
  assert.match(v, /html\[data-text-size="extra-large"\] \.quick-carbs \{ grid-template-columns: repeat\(2,/);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /state\.quickCarbs\.filter/);
  assert.match(html, /id="quickCarbsEditor"/);
});

test('polish pass: consistent card padding every page (v4.62.0)', () => {
  const v = css.slice(css.indexOf('v4.62.0 polish pass'));
  assert.match(v, /\.card \{ padding: 18px; margin-bottom: 14px; \}/);
  assert.match(v, /#view-log \.card \{ padding: 18px; \}/);
  assert.match(v, /\.stat, \.slot-box, \.sync-setting-change \{ padding: 12px 14px; \}/);
  assert.match(v, /#view-log \.log-item \{ padding: 14px 12px; \}/);
  assert.match(v, /html\[data-age-mode="child"\] \.card \{ padding: 20px; \}/);
});

test('PIN fields are masked non-credentials; pages clear bottom menu', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  for (const id of ['pinInput','pinConfirmInput','parentPinInput','parentPinConfirmInput','setupPin','passphraseInput','passphraseConfirmInput']) {
    const tag = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] || '';
    assert.match(tag, /type="text"/, id);
    assert.match(tag, /masked-secret/, id);
    assert.match(tag, /autocomplete="off"/, id);
    assert.doesNotMatch(tag, /one-time-code|current-password|new-password/, id);
  }
  assert.doesNotMatch(html, /autocomplete="one-time-code"/);
  assert.match(css, /padding-bottom:calc\(92px \+ env\(safe-area-inset-bottom\)\)/);
});


test('v4.68.1 screenshot: muted light, flush tab bar, top safe, compact empty IOB', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  const v = css.slice(css.indexOf('v4.68.1 screenshot fixes'));
  assert.match(v, /--bg:#ddd0b2/);
  assert.match(v, /\.container\{padding-top:calc\(max\(env\(safe-area-inset-top\),44px\) \+ 12px\)/);
  assert.match(v, /\.top-nav\{bottom:0;padding-bottom:env\(safe-area-inset-bottom\)\}/);
  assert.match(v, /\.nav-inner\{padding:6px 6px 6px\}/);
  assert.doesNotMatch(v, /nav-inner\{[^}]*safe-area/);
  assert.match(v, /\.iob-card\.is-empty \.iob-chart/);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /classList\.toggle\('is-empty', breakdown\.doses\.length === 0\)/);
  assert.match(ui, /chart\.hidden = breakdown\.doses\.length === 0/);
});
