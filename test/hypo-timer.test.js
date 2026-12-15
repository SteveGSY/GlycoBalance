import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HYPO_RECHECK_MS,
  HYPO_TREATMENT_CARBS_G,
  clearHypoTimer,
  createHypoTimer,
  formatHypoCountdown,
  hypoTimerState,
  loadHypoTimer,
  saveHypoTimer,
  shouldShowHypoBox
} from '../src/hypo-timer.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
function fakeStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key)
  };
}

test('fixed hypo treatment is 15g with a 15 minute recheck', () => {
  assert.equal(HYPO_TREATMENT_CARBS_G, 15);
  assert.equal(HYPO_RECHECK_MS, 15 * 60 * 1000);
  const timer = createHypoTimer(1000, 'entry-1');
  assert.deepEqual(timer, {
    startedAt: 1000,
    dueAt: 1000 + HYPO_RECHECK_MS,
    carbs: 15,
    entryId: 'entry-1',
    notified: false,
    acknowledged: false
  });
});

test('hypo timer persists across reload and expires to due', () => {
  const storage = fakeStorage();
  const timer = createHypoTimer(10_000, 'entry-2');
  saveHypoTimer(timer, storage);
  assert.deepEqual(loadHypoTimer(storage), timer);
  assert.equal(hypoTimerState(loadHypoTimer(storage), 10_000).status, 'counting');
  assert.equal(hypoTimerState(loadHypoTimer(storage), timer.dueAt - 1).remainingMs, 1);
  assert.equal(hypoTimerState(loadHypoTimer(storage), timer.dueAt).status, 'due');
  clearHypoTimer(storage);
  assert.equal(loadHypoTimer(storage), null);
});

test('countdown formatting is mm:ss and rounds up partial seconds', () => {
  assert.equal(formatHypoCountdown(15 * 60 * 1000), '15:00');
  assert.equal(formatHypoCountdown(61_001), '01:02');
  assert.equal(formatHypoCountdown(0), '00:00');
});

test('hypo box labels, repeat and recheck actions are present; log type stays separate', () => {
  const html = read('index.html');
  const ui = read('src/ui.js');
  assert.match(html, /Hypo treatment — 15g fast carbs/);
  assert.match(html, /I took 15g fast carbs/);
  assert.match(html, /Check glucose now/);
  assert.match(html, /Still low — I took another 15g/);
  assert.match(html, /Dismiss timer/);
  assert.match(ui, /type:'hypo-treatment'.*carbs:HYPO_TREATMENT_CARBS_G/s);
  assert.match(ui, /createHypoTimer\(now,entry\.id\)/);
  assert.doesNotMatch(html + ui, /10g fast carbs|another 10g/);
});

test('hypo box hidden until hypo glucose; timer keeps it visible', () => {
  assert.equal(shouldShowHypoBox(null), false);
  assert.equal(shouldShowHypoBox(''), false);
  assert.equal(shouldShowHypoBox(7.2), false);
  assert.equal(shouldShowHypoBox(4.0), false);
  assert.equal(shouldShowHypoBox(3.9), false); // 3.9 is in range
  assert.equal(shouldShowHypoBox(3.8), true);
  assert.equal(shouldShowHypoBox(3.5), true);
  // Countdown / recheck pending: stays even if field cleared or back in range.
  assert.equal(shouldShowHypoBox(null, 'counting'), true);
  assert.equal(shouldShowHypoBox(6.5, 'counting'), true);
  assert.equal(shouldShowHypoBox(null, 'due'), true);
  assert.equal(shouldShowHypoBox(6.5, 'due'), true);
  // Dismissed (none) + back in range hides again; still low re-shows.
  assert.equal(shouldShowHypoBox(6.5, 'none'), false);
  assert.equal(shouldShowHypoBox(3.6, 'none'), true);
});

test('hypo box starts hidden in HTML and CSS honours hidden', () => {
  const html = read('index.html');
  const css = read('css/app.css');
  const ui = read('src/ui.js');
  assert.match(html, /id="hypoBox"[^>]* hidden>/);
  assert.match(css, /\.hypo-box\[hidden\]\{display:none!important\}/);
  assert.match(ui, /shouldShowHypoBox\(num\(\$\('bgInput'\)\?\.value\), stateNow\.status\)/);
});
