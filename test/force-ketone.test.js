import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clearKetoneRequirementForEntry,
  ketoneCheckPrompt,
  ketoneCheckRequired,
  satisfyKetoneCheck,
  syncKetoneRequirement
} from '../src/ketone.js';
import { calculateBolus, computeIOB, isRecentDuplicateDose, summarize } from '../src/calc.js';
import { buildExport, defaultState, migrate } from '../src/state.js';

const settings = {
  targetBg: 5.5,
  dia: 4,
  roundStep: 0.05,
  scheduleMode: '24h',
  flatIcr: 10,
  flatIsf: 2.5,
  slots: []
};

test('dose logging is forced to a ketone check only over 14', () => {
  assert.equal(ketoneCheckRequired(14.0, 'high', null), false);
  assert.equal(ketoneCheckRequired(14.1, 'high', null), true);
  assert.equal(ketoneCheckRequired(15, 'high', null), true);
  assert.equal(ketoneCheckRequired(9, 'high', null), false);
  assert.equal(ketoneCheckRequired(null, 'meal-only', null), false);
  assert.equal(ketoneCheckRequired(3.5, 'hypo', null), false);
  assert.equal(ketoneCheckRequired(99, 'blocked', null), false);
  assert.equal(ketoneCheckRequired(15, 'blocked', null), false);
});

test('logging ketones or declining satisfies that exact reading only', () => {
  const byKetone = satisfyKetoneCheck(15, 'high', 'k1', 'ketone');
  assert.deepEqual(byKetone, { bg: 15, entryId: 'k1', kind: 'ketone' });
  assert.equal(ketoneCheckRequired(15, 'high', byKetone), false);
  // Same value typed with more precision is the same reading.
  assert.equal(ketoneCheckRequired(15.04, 'high', byKetone), false);

  const byDecline = satisfyKetoneCheck(15.2, 'high', 'd1', 'ketone-declined');
  assert.equal(ketoneCheckRequired(15.2, 'high', byDecline), false);

  // Cannot satisfy when no check is being requested, or with junk.
  assert.equal(satisfyKetoneCheck(14, 'high', 'k1', 'ketone'), null);
  assert.equal(satisfyKetoneCheck(15, 'high', '', 'ketone'), null);
  assert.equal(satisfyKetoneCheck(15, 'high', 'k1', 'dose'), null);
  assert.equal(ketoneCheckRequired(15, 'high', { bg: 15, entryId: 'x', kind: 'dose' }), true);
});

test('requirement resets on any glucose change and clears at/below 14', () => {
  const req = satisfyKetoneCheck(15, 'high', 'k1', 'ketone');
  assert.equal(syncKetoneRequirement(req, 15, 'high'), req, 'same reading keeps it');
  assert.equal(syncKetoneRequirement(req, 16, 'high'), null, 'new reading over 14 resets');
  assert.equal(ketoneCheckRequired(16, 'high', syncKetoneRequirement(req, 16, 'high')), true);
  assert.equal(syncKetoneRequirement(req, 14, 'high'), null);
  assert.equal(syncKetoneRequirement(req, 9, 'high'), null);
  assert.equal(syncKetoneRequirement(req, null, 'meal-only'), null);
  assert.equal(syncKetoneRequirement(req, 99, 'blocked'), null);
  assert.equal(syncKetoneRequirement(null, 15, 'high'), null);
});

test('undo/delete of the satisfying entry reinstates the requirement', () => {
  const req = satisfyKetoneCheck(15, 'high', 'k1', 'ketone');
  assert.equal(clearKetoneRequirementForEntry(req, 'other'), req);
  const cleared = clearKetoneRequirementForEntry(req, 'k1');
  assert.equal(cleared, null);
  assert.equal(ketoneCheckRequired(15, 'high', cleared), true);

  const declined = satisfyKetoneCheck(15, 'high', 'd1', 'ketone-declined');
  assert.equal(clearKetoneRequirementForEntry(declined, 'd1'), null);
  assert.equal(clearKetoneRequirementForEntry(null, 'd1'), null);
});

test('prompt wording: honest decline option, symptoms, no dose instructions', () => {
  const prompt = ketoneCheckPrompt(15.2);
  assert.match(prompt.title, /Check ketones — glucose 15\.2 mmol\/L/);
  assert.match(prompt.body, /over 14 mmol\/L/);
  assert.match(prompt.body, /not dropping, has stayed high/);
  assert.match(prompt.body, /cannot be logged until you log a ketone reading/);
  assert.match(prompt.body, /Without a ketone result the app cannot show you ketone guidance/);
  assert.match(prompt.body, /vomiting/);
  assert.match(prompt.body, /stomach pain/);
  assert.match(prompt.body, /breathing more deeply or rapidly/);
  assert.match(prompt.body, /fruity-smelling breath/);
  assert.match(prompt.body, /confused or drowsy/);
  assert.equal(prompt.declineLabel, "I understand — I don't want to do a ketone test");
  assert.equal(prompt.logLabel, 'Log ketones');
  assert.doesNotMatch(prompt.body, /\b\d+(\.\d+)?\s*U\b/, 'no insulin dose instructions');
});

test('declined entries never affect IOB, dose totals or duplicate guard', () => {
  const now = Date.now();
  const history = [
    { id: 'x1', type: 'ketone-declined', timestamp: now, bg: 15.2 },
    // Even a hostile declined row carrying units must be ignored.
    { id: 'x2', type: 'ketone-declined', timestamp: now, bg: 15.2, units: 20 }
  ];
  assert.equal(computeIOB(history, settings, now), 0);
  const result = calculateBolus({ bg: 15, carbs: 60, history }, settings, new Date(now));
  assert.equal(result.iob, 0);
  assert.equal(result.total, 9.8);
  assert.deepEqual(summarize(history, new Date(now)), { count: 0, today: 0, week: 0, total: 0 });
  assert.equal(
    isRecentDuplicateDose(history, { timestamp: now + 1000, units: 20, bg: 15.2, carbs: 0 }),
    false
  );
});

test('declined entries survive export/import; invalid ones are dropped', () => {
  const now = Date.now();
  const s = defaultState();
  s.history = [
    { id: 'x1', type: 'ketone-declined', timestamp: now, bg: 15.2 },
    { id: 'd1', type: 'dose', timestamp: now - 1000, units: 4, bg: 15.2, carbs: 60, window: '' }
  ];
  const restored = migrate(JSON.parse(JSON.stringify(buildExport(s))));
  assert.equal(restored.history.length, 2);
  const declined = restored.history.find((h) => h.type === 'ketone-declined');
  assert.equal(declined.bg, 15.2);
  assert.equal('units' in declined, false);
  assert.equal('ketones' in declined, false);

  const cleaned = migrate({
    history: [
      { id: 'x1', type: 'ketone-declined', timestamp: now, bg: 15.2, units: 20 },
      { id: 'x1', type: 'ketone-declined', timestamp: now - 1000, bg: 15.2 },
      { id: 'low', type: 'ketone-declined', timestamp: now, bg: 14 },
      { id: 'blank', type: 'ketone-declined', timestamp: now },
      { id: 'absurd', type: 'ketone-declined', timestamp: now, bg: 99 }
    ]
  });
  assert.equal(cleaned.history.length, 1, 'deduped, only valid over-14 decline kept');
  assert.equal('units' in cleaned.history[0], false, 'hostile units stripped');

  // Old backup with no ketone/decline entries still loads.
  const old = migrate({ history: [{ id: 'a', timestamp: now, units: 3, bg: 7, carbs: 40 }] });
  assert.equal(old.history.length, 1);
  assert.equal(old.history[0].type, 'dose');
});

test('forced prompt is a full-screen modal and dose logging is guarded', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

  assert.match(html, /id="ketonePrompt" role="alertdialog" aria-modal="true"/);
  assert.match(html, /aria-labelledby="ketonePromptTitle"/);
  assert.ok(html.indexOf('id="ketonePrompt"') > html.indexOf('</main>'));
  assert.match(html, /id="ketonePromptInput"/);
  assert.match(html, /id="ketonePromptLog">Log ketones</);
  assert.match(html, /id="ketonePromptDecline">I understand — I don’t want to do a ketone test</);
  assert.match(html, /id="ketonePromptBack">Not now — back to calculator</);
  assert.match(css, /\.ketone-prompt-field input \{/);
  assert.match(css, /\.log-item-ketone-declined \.log-main/);

  // Guard sits in the shared logDose handler, so both Log dose buttons
  // (main + sticky) are covered, and typing never opens the prompt.
  assert.match(ui, /ketoneCheckRequired\(bg, result\.status, ketoneRequirement, ketoneContext\(\)\)/);
  assert.match(ui, /showKetonePrompt\(bg\)/);
  assert.match(ui, /\$\('logDoseBtn'\)\.addEventListener\('click', \(\) => logDose\(\)\)/);
  assert.doesNotMatch(ui, /stickyLogBtn/);
  assert.match(ui, /syncKetoneRequirement\(ketoneRequirement, bg, status\)/);
  assert.match(ui, /satisfyKetoneCheck\(bg, result\.status, entry\.id, 'ketone'\)/);
  assert.match(ui, /satisfyKetoneCheck\(bg, result\.status, entry\.id, 'ketone-declined'\)/);
  assert.match(ui, /clearKetoneRequirementForEntry\(ketoneRequirement, entry\.id\)/);
  assert.match(ui, /type: 'ketone-declined'/);
  assert.match(ui, /Ketone check declined/);
  // Escape/back is "not now", never a decline.
  assert.match(ui, /Escape is "not now", never a decline/);
});

test('ketone prompt softens for falling or post-meal, stays for sustained/unwell', async () => {
  const { ketonePromptLevel } = await import('../src/ketone.js');
  const now = Date.now();
  assert.equal(ketonePromptLevel(15,'high',{now,trendLabel:'falling ↓',dexcomAt:now-5*60000}),'calm');
  assert.equal(ketonePromptLevel(15,'high',{now,history:[{type:'dose',carbs:60,timestamp:now-30*60000}]}),'calm');
  assert.equal(ketonePromptLevel(15,'high',{now,trendLabel:'steady →',dexcomAt:now}),'required');
  assert.equal(ketonePromptLevel(15,'high',{now,unwell:true,trendLabel:'falling ↓',dexcomAt:now}),'required');
  const readings=[0,40,80,115].map(m=>({mmol:15,timestamp:now-(115-m)*60000}));
  assert.equal(ketonePromptLevel(15,'high',{now,readings,trendLabel:'falling ↓',dexcomAt:now}),'required');
  assert.equal(ketoneCheckRequired(15,'high',null,{now,trendLabel:'falling ↓',dexcomAt:now}),false);
  assert.equal(ketonePromptLevel(14,'high',{now}),'none');
});
