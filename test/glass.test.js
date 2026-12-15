import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const glass = css.slice(css.indexOf('/* 14. Prominent card titles'), css.indexOf('18. Balance-line identity'));

test('glass: card titles are prominent with an accent bar', () => {
  assert.ok(glass.length > 0, 'glass section exists');
  // Large, bold, full-strength ink, sentence case — not tiny muted caps.
  assert.match(glass, /\.card-title \{[^}]*font-size: 1\.14rem;/s);
  assert.match(glass, /\.card-title \{[^}]*font-weight: 850;/s);
  assert.match(glass, /\.card-title \{[^}]*text-transform: none;/s);
  assert.match(glass, /\.card-title \{[^}]*color: var\(--text\);/s);
  // Accent bar + hairline divider, title left, action button right.
  assert.match(glass, /\.card-title::before \{[^}]*width: 5px;/s);
  assert.match(glass, /\.card-title::before \{[^}]*background: var\(--title-accent\);/s);
  assert.match(glass, /\.card-title \{[^}]*border-bottom: 1px solid var\(--glass-border\);/s);
  assert.match(glass, /\.card-title > button \{ margin-left: auto;/);
  // Insulin-on-board heading matches the card titles.
  assert.match(glass, /\.iob-label \{[^}]*font-size: 1\.14rem;/s);
  assert.match(glass, /\.iob-label \{[^}]*border-left: 5px solid var\(--accent\);/s);
});

test('glass: frosted cards over a tinted backdrop, both themes', () => {
  assert.match(glass, /--glass-hi: rgba\(30, 41, 59, 0\.78\);/);
  assert.match(glass, /--glass-hi: rgba\(255, 255, 255, 0\.82\);/);
  assert.match(glass, /\.card \{[^}]*linear-gradient\(150deg, var\(--glass-hi\), var\(--glass-lo\)\)/s);
  assert.match(glass, /\.card \{[^}]*backdrop-filter: blur\(20px\) saturate\(160%\);/s);
  assert.match(glass, /\.card \{[^}]*-webkit-backdrop-filter: blur\(20px\) saturate\(160%\);/s);
  assert.match(glass, /\.card \{[^}]*inset 0 1px 0 var\(--glass-highlight\)/s);
  // Floating bars share the glass treatment.
  assert.match(glass, /\.undo-bar, \.share-reminder/);
});

test('glass: safety surfaces stay solid, warning cards keep identity', () => {
  // No glass/translucency rules target the saturated safety surfaces.
  assert.doesNotMatch(glass, /\.alert-banner[^{]*\{[^}]*backdrop-filter/s);
  assert.doesNotMatch(glass, /\.dose-hero\.(in-range|below-target|high|hypo|ketone)[^{]*\{[^}]*(backdrop-filter|background)/s);
  assert.doesNotMatch(glass, /\.ketone-guidance[^{]*\{[^}]*backdrop-filter/s);
  // Ketone and stacking-warning cards keep their coloured borders.
  assert.match(glass, /\.ketone-card \{ border: 3px solid var\(--status-ketone-edge\); \}/);
  assert.match(glass, /\.iob-card\.is-stacking-warning \{/);
  assert.match(glass, /\.share-reminder \{ border: 2px solid var\(--accent\); \}/);
});

test('glass: solid fallbacks for no backdrop-filter and reduced transparency', () => {
  assert.match(glass, /@supports not \(\(backdrop-filter: blur\(1px\)\)/);
  assert.match(glass, /@media \(prefers-reduced-transparency: reduce\)/);
  assert.match(
    glass,
    /@media \(prefers-reduced-transparency: reduce\) \{[\s\S]*?background: var\(--surface-solid\);[\s\S]*?backdrop-filter: none;/
  );
  assert.match(glass, /@media print \{[\s\S]*?backdrop-filter: none;/);
});
