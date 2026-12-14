import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

test('ketone guidance is a full-screen modal overlay, not an in-page panel', () => {
  assert.match(html, /id="ketoneGuidance" role="alertdialog" aria-modal="true"/);
  assert.match(html, /aria-labelledby="ketoneGuidanceTitle"/);
  assert.match(html, /aria-describedby="ketoneGuidanceBody"/);
  // Overlay lives outside <main>, after the sticky dose bar, so it can
  // cover the whole app including nav and sticky bars.
  assert.ok(html.indexOf('id="ketoneGuidance"') > html.indexOf('</main>'));
  assert.ok(html.indexOf('id="ketoneGuidance"') > html.indexOf('id="stickyDoseBar"'));
  // Real tap-to-call anchor and big acknowledgement/undo actions.
  assert.match(html, /<a class="ketone-guidance-call" id="ketoneGuidanceCall" href="tel:999"/);
  assert.match(html, /id="ketoneGuidanceDismiss"/);
  assert.match(html, /id="ketoneGuidanceUndo">Undo this log</);
  assert.match(html, /id="ketoneGuidanceRetest"/);
  assert.match(html, /nhs\.uk\/conditions\/diabetic-ketoacidosis/);

  const overlay = css.match(/\.ketone-guidance \{[^}]+\}/)[0];
  assert.match(overlay, /position: fixed/);
  assert.match(overlay, /inset: 0/);
  assert.match(overlay, /height: 100dvh/);
  assert.match(overlay, /z-index: 4000/, 'above nav, sticky bar, undo bar, toast');
  assert.match(overlay, /safe-area-inset-top/);
  assert.match(overlay, /safe-area-inset-bottom/);
  assert.match(overlay, /grid-template-rows: auto minmax\(0, 1fr\) auto/, 'pinned head/footer');
  assert.match(css, /html\.guidance-open, body\.guidance-open \{[^}]*overflow: hidden/);
  assert.match(css, /\.ketone-guidance-scroll \{[^}]*overflow-y: auto/);
  assert.match(css, /\.ketone-guidance-body \{[^}]*font-size: 1\.12rem/);
  assert.match(css, /\.ketone-guidance-call,\n\.ketone-guidance-dismiss,\n\.ketone-guidance-undo \{[^}]*min-height: 60px/);
  // Entrance animation only when motion is welcome.
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.ketone-guidance/);
  // Band colours fill the screen from the AA-verified status tokens.
  for (const cls of ['ketone-normal', 'ketone-slightly-high', 'ketone-risk', 'ketone-emergency']) {
    assert.match(css, new RegExp(`\\.ketone-guidance\\.${cls} \\{`));
  }
});

test('overlay locks the app behind it, traps focus, and pauses undo', () => {
  assert.match(ui, /document\.body\.classList\.add\('guidance-open'\)/);
  assert.match(ui, /node\.inert = true/);
  assert.match(ui, /node\.inert = false/);
  assert.match(ui, /event\.key === 'Escape'/);
  assert.match(ui, /guidanceEscapeDismisses/);
  assert.match(ui, /event\.key !== 'Tab'/);
  assert.match(ui, /\$\('ketoneGuidanceUndo'\)\.addEventListener\('click', undoLog\)/);
  assert.match(ui, /if \(!guidanceIsOpen\(\)\) undoTimer = setTimeout\(hideUndo, 8000\)/);
  // Dismissal restores focus and never deletes the entry.
  assert.match(ui, /guidanceReturnFocus/);
});
