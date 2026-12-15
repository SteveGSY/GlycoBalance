import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchPlan, resumePlan } from '../src/launch.js';

const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('plain launch starts on Calculator at the top with focus', () => {
  assert.deepEqual(launchPlan(), { tab: 'calc', scrollTop: true, focusTop: true });
  assert.deepEqual(launchPlan({ hasShareTarget: false }),
    { tab: 'calc', scrollTop: true, focusTop: true });
});

test('share-target launch still opens Sync preview', () => {
  assert.deepEqual(launchPlan({ hasShareTarget: true }),
    { tab: 'sync', scrollTop: true, focusTop: false });
});

test('resume resets only when nothing is in progress', () => {
  assert.deepEqual(resumePlan(), { reset: true, tab: 'calc', scrollTop: true });
  assert.equal(resumePlan({ hasTypedEntry: true }).reset, false);
  assert.equal(resumePlan({ overlayOpen: true }).reset, false);
  assert.equal(resumePlan({ previewPending: true }).reset, false);
});

test('launch ignores saved hash tab and disables scroll restoration', () => {
  assert.match(ui, /history\.scrollRestoration = 'manual'/);
  assert.match(ui, /window\.scrollTo\(0, 0\)/);
  assert.doesNotMatch(ui, /const initial = location\.hash/);
  assert.match(ui, /launchPlan\(/);
  assert.match(ui, /focusAppTop\(\)/);
});

test('app heading is the launch focus target, launch module is cached', () => {
  assert.match(html, /<h1 id="appTitle" tabindex="-1" aria-label="GlycoBalance">/);
  assert.match(sw, /\.\/src\/launch\.js/);
});
