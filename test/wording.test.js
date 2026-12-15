import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AGE_MODE_KEY, exampleConfirmLabel, loadAgeMode, normalizeAgeMode,
  plainText, safetyLead, saveAgeMode
} from '../src/wording.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('age mode defaults adult, persists per phone', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadAgeMode(storage), 'adult');
  assert.equal(saveAgeMode('child', storage), 'child');
  assert.match(store.get(AGE_MODE_KEY), /"mode":"child"/);
  assert.equal(loadAgeMode(storage), 'child');
  assert.equal(normalizeAgeMode('nonsense'), 'adult');
});

test('child plain words, adult unchanged', () => {
  const adult = 'Meal bolus only, correction minus insulin on board. Stacking: family passphrase, merge queued. Hypo fix, Juice / tabs, preset, meal window, this device.';
  const child = plainText(adult, 'child');
  for (const phrase of ['meal insulin', 'extra insulin for high glucose', 'insulin still working',
    'insulin building up', 'family password', 'check before adding', 'waiting to sync',
    'Hypo treatment', 'glucose tablets', 'quick carb button', 'meal time', 'this phone']) {
    assert.ok(child.toLowerCase().includes(phrase.toLowerCase()), phrase);
  }
  assert.equal(plainText(adult, 'adult'), adult);
});

test('safety lead and example confirm tailored', () => {
  assert.equal(safetyLead('child'), 'Hey — you need to tell a grown-up. ');
  assert.equal(safetyLead('adult'), '');
  assert.match(exampleConfirmLabel('child'), /grown-up has checked/);
  assert.equal(exampleConfirmLabel('adult'), 'These are my settings');
});

test('age option in setup and Settings, not family-synced', () => {
  const html = read('index.html');
  assert.match(html, /Who uses this phone\?/);
  assert.match(html, /name="setupAgeMode"/);
  assert.match(html, /data-age-mode="child"/);
  assert.match(html, /does not sync to family phones/);
  const share = read('src/familyshare.js') + read('src/cloudsync.js');
  assert.ok(!share.includes('ageMode') && !share.includes(AGE_MODE_KEY));
  assert.match(read('sw.js'), /src\/wording\.js/);
});

test('regression: dataset keys are camelCase (hyphen throws, killed init v4.44)', () => {
  const src = read('src/wording.js');
  assert.ok(!src.includes('`${attr}Original`'));
  assert.match(src, /toUpperCase\(\)\) \+ 'Original'/);
});
