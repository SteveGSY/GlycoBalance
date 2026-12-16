import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

test('Clear clears blood glucose as well as carbs and the actual-dose override', () => {
  // The chip is labelled for what it now does, with a fuller aria-label.
  assert.match(ui, /textContent: 'Clear glucose \+ carbs'/);
  assert.match(ui, /aria-label', 'Clear blood glucose, carbohydrates and any adjusted dose'/);
  assert.match(ui, /clear\.addEventListener\('click', clearCalculatorInputs\)/);

  const start = ui.indexOf('function clearCalculatorInputs()');
  assert.notEqual(start, -1, 'clearCalculatorInputs exists');
  const body = ui.slice(start, ui.indexOf('\n}\n', start));
  // Glucose, carbs and actual dose all cleared — not carbs alone.
  assert.match(body, /\['bgInput', 'carbsInput', 'actualDoseInput'\]/);
  assert.match(body, /input\.value = ''/);
  assert.match(body, /resetDoseAdjustment\(\)/);
  for (const errorId of ['bgError', 'carbsError', 'doseError']) {
    assert.match(body, new RegExp(`showFieldError\\('${errorId}', ''\\)`));
  }
  // Recalculation returns the banner/hero to neutral, hides the ketone
  // card and re-syncs the forced-ketone requirement against blank
  // glucose. Clearing must not focus glucose/carbs or pop the keyboard
  // up; a still-focused cleared field is blurred instead.
  assert.match(body, /recalculate\(\)/);
  assert.doesNotMatch(body, /\.focus\(/);
  assert.match(body, /document\.activeElement\.blur\(\)/);
  // Nothing is logged, deleted or persisted by clearing.
  assert.doesNotMatch(body, /persist|history\.|logDose|deleteEntry/);
});

test('segmented text keeps value+unit segments unbreakable', () => {
  assert.match(ui, /function segmentedNodes\(text\)/);
  assert.match(ui, /String\(text\)\.split\(' · '\)/);
  assert.match(ui, /span\.className = 'seg'/);
  // Separator trails its segment, so no line starts with "·".
  assert.match(ui, /`\$\{part\} ·`/);
  for (const id of ['alertSub', 'mealWindowDetail', 'iobMeta']) {
    assert.match(ui, new RegExp(`setSegmentedText\\(\\s*'${id}'`), `${id} painted as segments`);
  }
  assert.match(css, /\.seg \{[^}]*display: inline-block;/s);
});

test('polish: values never split from units, headings balance', () => {
  assert.match(css, /text-wrap: balance;/);
  assert.match(css, /text-wrap: pretty;/);
  assert.match(
    css,
    /\.dose-breakdown dd,[\s\S]*?\.log-main, \.local-pill, #liveClock, \.badge-uk \{ white-space: nowrap; \}/
  );
  // Breakdown note sits on its own tidy line under the label.
  assert.match(css, /\.dose-breakdown-note \{[^}]*display: block;/s);
  // Buttons: balanced, centred, never hyphenated.
  assert.match(css, /\.btn-primary, \.btn-secondary[\s\S]*?hyphens: none;/);
});

test('polish: narrow phones stack cramped rows, stats stay three-across', () => {
  assert.match(css, /@media \(max-width: 430px\) \{[\s\S]*?\.grid-calc-inputs \{ grid-template-columns: 1fr; \}/);
  assert.match(css, /@media \(max-width: 430px\) \{[\s\S]*?#view-sync \.grid-2,[\s\S]*?grid-template-columns: 1fr;/);
  assert.match(css, /@media \(max-width: 430px\) \{[\s\S]*?\.undo-bar, \.share-reminder \{ flex-direction: column;/);
  assert.match(css, /@media \(max-width: 380px\) \{[\s\S]*?\.stat-row \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  // Targets card goes two-up before labels truncate.
  assert.match(css, /@media \(max-width: 460px\) \{[\s\S]*?\.targets-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  // Touch targets and tab bar are untouched by the polish.
  assert.match(css, /\.nav-btn \{[^}]*min-height: 52px;/s);
  assert.match(css, /\.stepper-btn \{[^}]*flex: 0 0 44px;/s);
});

test('polish: no inline styles left in the markup', () => {
  assert.doesNotMatch(html, / style="/);
  assert.match(css, /\.align-end \{ align-items: end; \}/);
  assert.match(css, /\.note-text \{/);
  assert.match(css, /\.grid-2 > \.btn-secondary, \.grid-2 > \.btn-primary \{ margin-top: 0;/);
});

test('header has no duplicate clock and status bubbles aligned rows', () => {
  assert.match(html, /brand-tagline-row[\s\S]*?Steady days together[\s\S]*?class="status-line"/);
  assert.doesNotMatch(html, /id="liveClock"/);
  assert.match(css, /\.status-line\{display:grid;justify-items:start/);
});

test('child steps readable grid and banner alignment in both themes', () => {
  assert.match(css, /html\[data-age-mode="child"\]\{--warm-tile:#3b3126;--warm-tile-ink:#fff7e8\}/);
  assert.match(css, /--warm-tile:#ffe3ae;--warm-tile-ink:#3d2c1a/);
  assert.match(css, /\.child-progress-steps\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.child-progress-steps li:last-child\{grid-column:1\/-1\}/);
  assert.match(css, /\.alert-banner\{display:grid;grid-template-columns:44px minmax\(0,1fr\);align-items:start/);
  assert.match(css, /\.example-settings-banner \.lead-heading\{color:inherit\}/);
});

test('professional principles: spacing, padding, hierarchy, touch', () => {
  assert.match(css, /\.container\{padding-left:20px;padding-right:20px\}/);
  assert.match(css, /@media\(max-width:430px\)\{\.container\{padding-left:16px/);
  assert.match(css, /\.card\{padding:20px;margin-bottom:16px;box-shadow:0 1px 2px/);
  assert.match(css, /\.card-title\{font-weight:700/);
  assert.match(css, /\.btn-primary,\.btn-secondary\{min-height:48px;font-weight:650\}/);
  assert.match(css, /\.btn-mini,\.chip,\.seg-btn\{min-height:44px\}/);
});
test('compact readable: Dexcom popup carries AA ink in system dark too', () => {
  assert.match(css, /\.dexcom-compare\{[^}]*background:#fff6e8;color:#332211/);
  assert.match(css, /@media\(prefers-color-scheme:dark\)\{\s*:root:not\(\[data-theme="light"\]\) \.dexcom-compare\{background:#2b2723;color:#fff3e2/);
  assert.match(css, /\.card\{padding:16px;margin-bottom:12px;border-radius:22px\}/);
  assert.match(css, /\.btn-primary,\.btn-secondary\{min-height:46px/);
});

test('small phones 320/360 have no-overflow compact safeguards', () => {
  assert.match(css, /html,body\{overflow-x:clip;max-width:100%\}/);
  assert.match(css, /@media\(max-width:380px\)\{[\s\S]*\.container\{padding-inline:12px\}/);
  assert.match(css, /@media\(max-width:340px\)\{[\s\S]*\.container\{padding-inline:10px\}/);
  assert.match(css, /input,select,textarea\{max-width:100%;font-size:16px\}/);
});
