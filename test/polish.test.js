import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

test('Clear clears blood glucose as well as carbs and the actual-dose override', () => {
  // The chip is labelled for what it now does, with a fuller aria-label.
  assert.match(ui, /textContent: 'Clear glucose \+ carbs'/);
  assert.match(ui, /aria-label', 'Clear blood glucose, carbohydrates and dose actually taken'/);
  assert.match(ui, /clear\.addEventListener\('click', clearCalculatorInputs\)/);

  const start = ui.indexOf('function clearCalculatorInputs()');
  assert.notEqual(start, -1, 'clearCalculatorInputs exists');
  const body = ui.slice(start, ui.indexOf('\n}\n', start));
  // Glucose, carbs and actual dose all cleared — not carbs alone.
  assert.match(body, /\['bgInput', 'carbsInput', 'actualDoseInput'\]/);
  assert.match(body, /input\.value = ''/);
  assert.match(body, /lastSuggestion = ''/);
  for (const errorId of ['bgError', 'carbsError', 'doseError']) {
    assert.match(body, new RegExp(`showFieldError\\('${errorId}', ''\\)`));
  }
  // Recalculation returns the banner/hero to neutral, hides the ketone
  // card and re-syncs the forced-ketone requirement against blank
  // glucose; focus returns to the glucose field.
  assert.match(body, /recalculate\(\)/);
  assert.match(body, /\$\('bgInput'\)\?\.focus\(\{ preventScroll: true \}\)/);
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
    /\.dose-table td:last-child,[\s\S]*?\.log-main, \.local-pill, #liveClock, \.badge-uk \{ white-space: nowrap; \}/
  );
  // Breakdown ratio note sits on its own tidy line under the label.
  assert.match(css, /\.dose-table th \.muted \{[^}]*display: block;[^}]*white-space: nowrap;/s);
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
