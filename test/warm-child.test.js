import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MEAL_ICONS, normalizeMealIcon, normalizeSlots } from '../src/calc.js';
import { childProgress, warmGreeting } from '../src/ui-helpers.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('warm greeting uses time and meal, invents no name', () => {
  assert.deepEqual(
    warmGreeting({ date: new Date(2026, 11, 15, 9), mealName: 'Breakfast' }),
    { title: 'Morning', sub: "Let's balance breakfast." }
  );
  assert.equal(warmGreeting({ date: new Date(2026, 11, 15, 13), mealName: 'Lunch' }).title, 'Afternoon');
  assert.equal(warmGreeting({ date: new Date(2026, 11, 15, 19), mealName: 'Evening meal', ageMode: 'child' }).sub,
    "Let's balance evening meal. Pip is with you, one step at a time.");
  assert.deepEqual(
    warmGreeting({ date: new Date(2026, 11, 16, 1, 46), mealName: 'Breakfast', ageMode: 'child' }),
    { title: 'Still up!', sub: "Let's find your balance. Pip is with you, one step at a time." }
  );
  assert.equal(warmGreeting({ date: new Date(2026, 11, 16, 23, 30), mealName: 'Supper / night' }).title, 'Night');
});

test('child progress celebrates steady checking only, never hypo/high/ketone', () => {
  assert.equal(childProgress({ hasGlucose: true, status: 'in-range' }).celebrate, true);
  for (const status of ['hypo', 'high', 'ketone', 'below-target', 'blocked']) {
    const progress = childProgress({ hasGlucose: true, hasCarbs: true, status });
    assert.equal(progress.celebrate, false, status);
    assert.doesNotMatch(progress.message, /well done|great|celebrat|reward|points/i);
  }
  assert.deepEqual(
    childProgress({ hasGlucose: true }).steps.map((s) => s.done),
    [true, false, false]
  );
});

test('meal icons default by meal and hostile icons are repaired', () => {
  assert.equal(MEAL_ICONS.length, 18);
  assert.equal(normalizeMealIcon('🍕', { name: 'Lunch' }), '🍕');
  assert.equal(normalizeMealIcon('<script>', { name: 'Lunch' }), '🥪');
  assert.equal(normalizeSlots([{ id: 'x', name: 'School snack', icon: '🍌' }])[0].icon, '🍌');
});

test('warm child UI wiring keeps safety and parent gate intact', () => {
  const html = read('../index.html');
  const ui = read('../src/ui.js');
  const css = read('../css/app.css');
  assert.match(html, /id="warmGreeting"/);
  assert.match(html, /id="mealTiles" role="radiogroup"/);
  assert.match(html, /Icons are chosen in Settings/);
  assert.match(ui, /navigator\.vibrate/);
  assert.match(ui, /Great checking — all logged/);
  assert.match(css, /html\[data-age-mode="child"\] \.meal-tile-icon/);
  assert.match(html, /balance-dot-character/);
  assert.match(css, /balance-band\.hypo \.dot-mouth-concerned/);
  assert.match(css, /balance-band\.high \.dot-mouth-concerned/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(ui, /parentGateNeeded/);
});

import {
  applySharedSettings,
  buildSyncShareMessage,
  canonicalSharedSettings,
  diffSharedSettings,
  parseSyncShareMessage,
  shareHash,
  sharedSettingsHash
} from '../src/familyshare.js';
import { defaultState, defaultSyncState } from '../src/state.js';
import { setupRestoredBySyncedSettings } from '../src/setup.js';
import {
  clearGrownupContact,
  isSeriousDotState,
  loadGrownupContact,
  saveGrownupContact,
  validateGrownupContact,
  validateGrownupPhone
} from '../src/grownup-contact.js';

test('meal icons persist in canonical settings and hash changes with icon', () => {
  const base = defaultState();
  const changed = structuredClone(base.settings);
  changed.slots[1].icon = '🍕';
  assert.equal(canonicalSharedSettings(changed, base.quickCarbs).slots[1].icon, '🍕');
  assert.notEqual(
    sharedSettingsHash(base.settings, base.quickCarbs),
    sharedSettingsHash(changed, base.quickCarbs)
  );
});

test('meal icon diff is tickable; accept applies, reject keeps recipient icon', () => {
  const recipient = defaultState();
  const incomingSettings = structuredClone(recipient.settings);
  incomingSettings.slots[1].icon = '🍕';
  incomingSettings.slots.push({
    id: 'slot_party', name: 'Party tea', icon: '🧁',
    start: '15:00', end: '16:00', icr: 9, isf: 2.5
  });
  const incoming = canonicalSharedSettings(incomingSettings, recipient.quickCarbs);
  const diff = diffSharedSettings(recipient.settings, recipient.quickCarbs, incoming);
  assert.ok(diff.changes.some((c) => c.id === 'slot:slot_lunch:icon' && /Lunch icon: 🥪 → 🍕/.test(c.label)));
  assert.ok(diff.changes.some((c) => c.id === 'slot-added:slot_party' && /🧁/.test(c.label)));
  const accepted = applySharedSettings(recipient.settings, recipient.quickCarbs, incoming,
    diff.changes.map((c) => c.id));
  assert.equal(accepted.settings.slots.find((s) => s.id === 'slot_lunch').icon, '🍕');
  assert.equal(accepted.settings.slots.find((s) => s.id === 'slot_party').icon, '🧁');
  const rejected = applySharedSettings(recipient.settings, recipient.quickCarbs, incoming, []);
  assert.equal(rejected.settings.slots.find((s) => s.id === 'slot_lunch').icon, '🥪');
  // Rejecting only an icon never keeps first setup owed.
  assert.equal(setupRestoredBySyncedSettings({
    incomingSettings: incoming,
    changeIds: ['slot:slot_lunch:icon'],
    acceptedIds: []
  }), true);
});

function rewriteShareIcons(built, mutate) {
  const lines = built.text.split('\n');
  const start = lines.findIndex((l) => l.includes('GLYCOBALANCE SHARE'));
  const end = lines.findIndex((l) => l.includes('END GLYCOBALANCE SHARE'));
  const encoded = lines.slice(start + 1, end).join('').split('.')[0];
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  mutate(payload);
  const next = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return [
    ...lines.slice(0, start + 1),
    `${next}.${shareHash(next)}`,
    ...lines.slice(end)
  ].join('\n');
}

test('share payload: icons round-trip, legacy rows default, hostile icon rejected whole', () => {
  const sender = defaultState();
  sender.settings.slots[0].icon = '🍳';
  const sync = { ...defaultSyncState(), deviceId: 'dev_iconstest' };
  const now = Date.now();
  const built = buildSyncShareMessage([], sender.settings, sync, { now, quickCarbs: sender.quickCarbs });
  const parsed = parseSyncShareMessage(built.text, { now });
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.share.settings.slots[0].icon, '🍳');

  const legacy = rewriteShareIcons(built, (payload) => {
    payload.set[7] = payload.set[7].map((row) => row.slice(0, 6));
    const legacyCanonical = canonicalSharedSettings(sender.settings, sender.quickCarbs);
    legacyCanonical.slots = legacyCanonical.slots.map(({ icon, ...slot }) => slot);
    payload.setHash = shareHash(JSON.stringify(legacyCanonical));
  });
  const legacyParsed = parseSyncShareMessage(legacy, { now });
  assert.equal(legacyParsed.ok, true, legacyParsed.error);
  assert.equal(legacyParsed.share.settings.slots[0].icon, '☕');

  const hostile = rewriteShareIcons(built, (payload) => {
    payload.set[7][0][6] = '<script>';
  });
  const hostileParsed = parseSyncShareMessage(hostile, { now });
  assert.equal(hostileParsed.ok, false);
  assert.match(hostileParsed.error, /meal icon/);
});

test('grown-up contact validates UK/international and stays local only', () => {
  assert.deepEqual(validateGrownupPhone('07123 456789'), {
    ok: true, display: '07123 456789', dial: '+447123456789'
  });
  assert.equal(validateGrownupPhone('+1 (555) 010-1234').dial, '+15550101234');
  assert.equal(validateGrownupPhone('0044 20 7946 0958').dial, '+442079460958');
  for (const bad of ['', '12345', '07123 abc', '+0123', '071234567890']) {
    assert.equal(validateGrownupPhone(bad).ok, false, bad);
  }
  const checked = validateGrownupContact(' Mum ', '07123 456789');
  assert.equal(checked.ok, true);
  assert.equal(checked.contact.label, 'Mum');

  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  assert.equal(saveGrownupContact(checked.contact, storage).dial, '+447123456789');
  assert.equal(loadGrownupContact(storage).label, 'Mum');
  clearGrownupContact(storage);
  assert.equal(loadGrownupContact(storage), null);

  const ui = read('../src/ui.js');
  const share = read('../src/familyshare.js');
  const state = read('../src/state.js');
  assert.doesNotMatch(share, /grownup|Grownup|07123/);
  assert.doesNotMatch(state, /grownupContact/);
  assert.match(ui, /clearGrownupContact\(\)/);
  assert.match(ui, /grownupContactGate/);
});

test('Pip animation, serious red wave, hypo drink and Settings-only picker wiring', () => {
  const html = read('../index.html');
  const ui = read('../src/ui.js');
  const css = read('../css/app.css');
  assert.match(css, /@keyframes dot-bob/);
  assert.match(css, /@keyframes dot-blink/);
  assert.match(css, /@keyframes dot-wave-hello/);
  assert.match(css, /@keyframes dot-wiggle/);
  assert.match(css, /balance-band\.hypo \.dot-arm-left/);
  assert.match(css, /balance-band\.high \.dot-arm-right/);
  assert.match(css, /balance-band\.ketone \.dot-body \{ fill: #ef5350; \}/);
  assert.match(css, /dot-wave-attention-left/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*dot-arm-left[\s\S]*rotate\(138deg\)/);
  assert.match(html, /Hey — you need to tell a grown-up/);
  assert.match(html, /id="grownupCallBtn"/);
  assert.match(html, /Pip sipping a glucose drink to bring glucose up/);
  assert.match(html, /No insulin pen for a hypo/);
  assert.match(html, /id="hypoGrownupCallBtn"/);
  assert.match(ui, /I took my \$\{HYPO_TREATMENT_CARBS_G\}g fast carbs/);
  assert.match(css, /hypo-treat-btn[^}]*min-height: 64px/s);
  assert.match(ui, /bindDotTap/);
  assert.match(ui, /meal-icon-picker/);
  assert.match(ui, /Meal icon \(shown on Calc and in the log\)/);
  assert.doesNotMatch(html, /meal-icon-picker/);
  assert.equal(isSeriousDotState('hypo'), true);
  assert.equal(isSeriousDotState('high'), false); // amber, not serious
  assert.equal(isSeriousDotState('ketone'), true);
  assert.equal(isSeriousDotState('in-range'), false);
  for (const status of ['hypo', 'high', 'ketone']) {
    assert.match(childProgress({ hasGlucose: true, status }).message,
      /Pip needs a grown-up/);
  }
});

import {
  clearRecheckReminder,
  createRecheckReminder,
  loadDotVoiceEnabled,
  loadRecheckReminder,
  recheckReminderState,
  saveDotVoiceEnabled,
  saveRecheckReminder
} from '../src/recheck-reminder.js';
import { buildRecheckIcs, recheckIcsFilename } from '../src/calendar-reminder.js';

test('check-again reminder persists 15 minutes; Pip voice toggle stored local', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  const start = Date.UTC(2026, 11, 15, 23, 0, 0);
  const reminder = saveRecheckReminder(createRecheckReminder(start, 'dose-log'), storage);
  assert.equal(reminder.dueAt - reminder.startedAt, 15 * 60 * 1000);
  assert.equal(loadRecheckReminder(storage).source, 'dose-log');
  assert.equal(recheckReminderState(reminder, start + 60000).status, 'counting');
  assert.equal(recheckReminderState(reminder, start + 15 * 60000).status, 'due');
  clearRecheckReminder(storage);
  assert.equal(loadRecheckReminder(storage), null);

  assert.equal(loadDotVoiceEnabled(storage), true);
  saveDotVoiceEnabled(false, storage);
  assert.equal(loadDotVoiceEnabled(storage), false);
  saveDotVoiceEnabled(true, storage);
  assert.equal(loadDotVoiceEnabled(storage), true);
});

test('calendar recheck file has alarm, no health values; outside limit is honest', () => {
  const due = Date.UTC(2026, 11, 15, 23, 15, 0);
  const ics = buildRecheckIcs({ dueAt: due, kind: 'high', now: due - 900000 });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261215T231500Z/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.match(ics, /TRIGGER:-PT0M/);
  assert.match(ics, /No extra insulin/);
  assert.doesNotMatch(ics, /mmol|units|07123/);
  assert.equal(recheckIcsFilename('hypo'), 'pipsteady-hypo-recheck.ics');
  assert.equal(buildRecheckIcs({ dueAt: 'nope' }), null);

  const html = read('../index.html');
  const ui = read('../src/ui.js');
  const sw = read('../sw.js');
  assert.match(html, /Add 15-minute reminder/); assert.doesNotMatch(html, /shortcut|siri/i);
  assert.match(html, /Hear Pip/);
  assert.doesNotMatch(html, /id="recheckCalendarBtn"/);
  assert.match(ui, /addRecheckToCalendar\('high', recheckReminder.dueAt\)/); assert.match(ui, /utterance.pitch = 1.7/);
  assert.match(html, /Pip never speaks by itself/);
  assert.match(ui, /speechSynthesis/);
  assert.match(ui, /requestPermission/);
  assert.match(ui, /startRecheckReminder\('dose-log'\)/);
  assert.match(sw, /glycobalance-schedule-recheck/);
  assert.match(sw, /showNotification/);
  assert.doesNotMatch(ui, /guaranteed.*notification|notification.*guaranteed/i);
});

test('destructive PIN gate wiring: fresh PIN before delete/clear/reset/disconnect/import', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /async function requireDestructivePin/);
  assert.match(ui, /Set a PIN first/);
  assert.match(ui, /extendUnlock: false/);
  for (const action of [
    'Deleting a log entry',
    'Removing a meal time',
    'Removing a quick carb preset',
    'Resetting quick carb presets',
    'Disconnecting Dexcom',
    'Changing the saved Dexcom account',
    'Changing the family passphrase',
    'Disconnecting cloud sync',
    'Importing a backup',
    'Clearing all Pipsteady data',
    'Removing the grown-up call contact',
    'Changing the PIN'
  ]) {
    assert.match(ui, new RegExp(`requireDestructivePin\\('${action}`), action);
  }
});
