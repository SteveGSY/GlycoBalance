import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DEFAULT_SLOTS, calculateBolus } from '../src/calc.js';
import {
  buildSetupSettings,
  needsFirstSetup,
  setupDefaults,
  validateSetupMeal
} from '../src/setup.js';
import {
  DEFAULT_QUICK_CARBS,
  hasStoredState,
  normalizeInstallState
} from '../src/state.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

test('new-user detection: only a genuinely new device needs setup', () => {
  assert.equal(needsFirstSetup({}), true);
  // Existing users upgrading are never forced through setup.
  assert.equal(needsFirstSetup({ hadStoredState: true }), false);
  assert.equal(needsFirstSetup({ historyCount: 3 }), false);
  assert.equal(needsFirstSetup({ firstRunSeenAt: 123 }), false);
  // Synced/imported family phone counts as set up.
  assert.equal(needsFirstSetup({ lastSyncAt: 123 }), false);
  assert.equal(needsFirstSetup({ lastShareAt: 123 }), false);
  // Completed setup is never reshown.
  assert.equal(needsFirstSetup({ setupCompletedAt: 123 }), false);
});

test('hasStoredState sees current and legacy keys, nothing on a new device', () => {
  const storage = (map) => ({ getItem: (k) => map[k] ?? null });
  assert.equal(hasStoredState(storage({})), false);
  assert.equal(hasStoredState(storage({ glycobalance_state_v4: '{}' })), true);
  assert.equal(hasStoredState(storage({ glycobalance_state_v3: '{}' })), true);
  assert.equal(
    hasStoredState({
      getItem() {
        throw new Error('blocked');
      }
    }),
    false
  );
});

test('setup defaults are exactly the current app defaults', () => {
  const defaults = setupDefaults();
  assert.deepEqual(defaults.slots, DEFAULT_SLOTS.map((s) => ({ ...s })));
  assert.deepEqual(defaults.quickCarbs, DEFAULT_QUICK_CARBS.map((q) => ({ ...q })));
  assert.equal(defaults.flatIcr, 10);
  assert.equal(defaults.flatIsf, 2.5);
});

test('all-day setup saves flat mode and values, meal times skipped', () => {
  const { errors, settings, quickCarbs } = buildSetupSettings(
    {
      mode: 'all-day',
      targetBg: 6,
      dia: 5,
      flatIcr: 8,
      flatIsf: 3,
      slots: [],
      quickCarbs: [{ label: 'Main meal', carbs: 70 }],
      confirmed: true
    },
    { roundStep: 0.1, slots: DEFAULT_SLOTS }
  );
  assert.deepEqual(errors, []);
  assert.equal(settings.scheduleMode, '24h');
  assert.equal(settings.flatIcr, 8);
  assert.equal(settings.flatIsf, 3);
  assert.equal(settings.targetBg, 6);
  assert.equal(settings.dia, 5);
  assert.equal(settings.roundStep, 0.1);
  // Slot values are retained so switching to meal times later in
  // Settings does not lose them.
  assert.equal(settings.slots.length, DEFAULT_SLOTS.length);
  assert.deepEqual(quickCarbs, [{ label: 'Main meal', carbs: 70 }]);

  const result = calculateBolus(
    { bg: 9, carbs: 64, history: [] },
    settings,
    new Date('2026-12-14T08:00:00')
  );
  assert.equal(result.slot.name, 'Same ratios all day');
  assert.equal(result.mealUnits, 8);
});

test('meal-times setup saves each confirmed meal slot and ratios', () => {
  const slots = setupDefaults().slots.map((s, i) =>
    i === 0 ? { ...s, start: '06:30', end: '10:30', icr: 7, isf: 2 } : s
  );
  const { errors, settings } = buildSetupSettings(
    {
      mode: 'meal-times',
      targetBg: 5.5,
      dia: 4,
      flatIcr: 10,
      flatIsf: 2.5,
      slots,
      quickCarbs: setupDefaults().quickCarbs,
      confirmed: true
    },
    {}
  );
  assert.deepEqual(errors, []);
  assert.equal(settings.scheduleMode, 'slots');
  assert.equal(settings.slots[0].start, '06:30');
  assert.equal(settings.slots[0].icr, 7);
  assert.equal(settings.slots[0].isf, 2);
  assert.equal(settings.slots[3].icr, 12); // supper default kept

  const result = calculateBolus(
    { bg: 5.5, carbs: 70, history: [] },
    settings,
    new Date('2026-12-14T08:00:00')
  );
  assert.equal(result.slot.name, 'Breakfast');
  assert.equal(result.mealUnits, 10);
});

test('each meal is validated individually before moving on', () => {
  assert.deepEqual(validateSetupMeal(DEFAULT_SLOTS[0], 0), []);
  assert.match(validateSetupMeal({ ...DEFAULT_SLOTS[0], icr: 0 }, 0).join(' '), /carb ratio/);
  assert.match(validateSetupMeal({ ...DEFAULT_SLOTS[0], icr: 99 }, 0).join(' '), /carb ratio/);
  assert.match(validateSetupMeal({ ...DEFAULT_SLOTS[0], isf: 0 }, 0).join(' '), /correction ratio/);
  assert.match(validateSetupMeal({ ...DEFAULT_SLOTS[0], start: '25:00' }, 0).join(' '), /valid start and end/);
  assert.match(
    validateSetupMeal({ ...DEFAULT_SLOTS[0], start: '08:00', end: '08:00' }, 0).join(' '),
    /same time/
  );
  assert.match(validateSetupMeal({ ...DEFAULT_SLOTS[0], name: ' ' }, 0).join(' '), /needs a name/);
});

test('setup rejects bad ratios, unconfirmed examples and bad quick carbs', () => {
  const base = {
    mode: 'all-day',
    targetBg: 5.5,
    dia: 4,
    flatIcr: 10,
    flatIsf: 2.5,
    slots: [],
    quickCarbs: [{ label: 'Snack', carbs: 30 }],
    confirmed: true
  };
  assert.match(buildSetupSettings({ ...base, flatIcr: 0 }).errors.join(' '), /Carb ratio/);
  assert.match(buildSetupSettings({ ...base, dia: 20 }).errors.join(' '), /Insulin action/);
  assert.match(buildSetupSettings({ ...base, confirmed: false }).errors.join(' '), /tick the confirmation/);
  assert.match(
    buildSetupSettings({ ...base, quickCarbs: [{ label: 'Snack', carbs: 0 }] }).errors.join(' '),
    /quick-carb value/
  );
  assert.equal(buildSetupSettings({ ...base, flatIcr: 0 }).settings, null);
});

test('setup completion flag persists in install state, malformed stripped', () => {
  assert.equal(normalizeInstallState({ setupCompletedAt: 123 }).setupCompletedAt, 123);
  assert.equal(normalizeInstallState({ setupCompletedAt: 'x' }).setupCompletedAt, null);
  assert.equal(normalizeInstallState(null).setupCompletedAt, null);
});

test('setup overlay markup: all-day choice, meal walk-through, confirm tick', () => {
  for (const id of [
    'setupOverlay',
    'setupModeAllDay',
    'setupModeMealTimes',
    'setupFlatIcr',
    'setupFlatIsf',
    'setupMealEditor',
    'setupMealNextBtn',
    'setupMealBackBtn',
    'setupTargetBg',
    'setupDia',
    'setupQuickCarbsList',
    'setupConfirm',
    'setupFinishBtn',
    'setupImportBtn'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /All day — same ratios all day/);
  assert.match(html, /Meal times — different ratios through the day/);
  assert.match(html, /agreed with your diabetes team/);
  assert.match(html, /Grey values are examples only/);
  assert.match(html, /go through each meal one at a time/);
  assert.match(html, /Already using Pipsteady\?/);
  assert.match(html, /Restore from family sync \/ share/);
  assert.ok(html.indexOf('id="setupImportBtn"') < html.indexOf('id="setupAgeAdult"'), 'restore/sync must be at top of setup, before setup questions');
  assert.ok(html.indexOf('setup-restore-card') < html.indexOf('setupContextTitle'), 'restore card must precede context/setup form');
});

test('setup wiring: detection before save, import completes, dose guard', () => {
  assert.match(ui, /const hadStoredStateAtLoad = hasStoredState\(\);\nlet state = loadState\(\);/);
  assert.match(ui, /setupPending = setupIsNeeded\(\)/);
  assert.match(ui, /setupSatisfiedByShare/);
  assert.match(ui, /async function logDose\(\{ stackingAcknowledged = false, givenConfirmed = false \} = \{\}\) \{\n  if \(setupPending\)/);
  // Setup first, install welcome after.
  assert.match(ui, /toast\('Setup saved[^']*'\);\n  \/\/ Setup first, install welcome after/);
});
