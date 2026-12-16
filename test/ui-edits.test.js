import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CHANGELOG,
  doseCardState,
  doseLogState,
  exampleChartSvg,
  filterLogEntries,
  formatSyncTimestamp,
  googleSignInMessage,
  installButtonState,
  lastSyncLine,
  loadTextSize,
  logTodaySummary,
  normalizeTextSize,
  normalizeThemePref,
  saveTextSize,
  settingsLookLikeExamples,
  sharingInUse,
  syncReminderText,
  whatsNewText
} from '../src/ui-helpers.js';
import { DEFAULT_SLOTS } from '../src/calc.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('index.html');
const ui = read('src/ui.js');
const css = read('css/app.css');
const privacy = read('privacy.html');

test('edit 3: blank calculator shows no fake 0.00 U and logging is disabled with a reason', () => {
  const blank = doseLogState({ status: 'neutral', total: 0 });
  assert.equal(blank.canLog, false);
  assert.equal(blank.heroText, 'No dose yet');
  assert.equal(blank.stickyText, 'No dose yet');
  assert.match(blank.reason, /then you can log the dose/);
  assert.doesNotMatch(html, /id="totalCell">0\.00 U/);
  assert.doesNotMatch(html, /id="stickyDose"[^>]*>0\.00 U/);
  assert.match(html, /id="logDoseBtn" aria-disabled="true" aria-describedby="logDoseReason"/);
  assert.doesNotMatch(html, /stickyLogBtn/);
  assert.match(ui, /btn\.setAttribute\('aria-disabled', String\(guardActive \|\| !logState\.canLog\)\)/);
});

test('edit 3: valid calculated or typed dose enables logging; hypo/blocked never do', () => {
  assert.equal(doseLogState({ status: 'in-range', total: 4.5, actualUnits: 4.5, hasGlucose: true, hasCarbs: true }).canLog, true);
  assert.equal(doseLogState({ status: 'meal-only', total: 0, actualUnits: 2, hasCarbs: true }).canLog, false);
  // Default logs recommended; blank adjusted field is fine (v4.47.1).
  assert.equal(doseLogState({ status: 'in-range', total: 4.5, actualUnits: null, hasGlucose: true, hasCarbs: true }).canLog, true);
  assert.equal(doseLogState({ status: 'in-range', total: 4.5, actualUnits: 4, hasGlucose: true, hasCarbs: true }).adjusted, true);
  assert.equal(doseLogState({ status: 'in-range', total: 4.5, actualUnits: 99, hasGlucose: true, hasCarbs: true }).canLog, false);
  assert.equal(doseLogState({ status: 'hypo', total: 0, actualUnits: 2, hasGlucose: true }).canLog, false);
  assert.equal(doseLogState({ status: 'blocked', total: 0, actualUnits: 2, hasGlucose: true }).canLog, false);
  assert.equal(doseLogState({ status: 'in-range', total: 0, hasGlucose: true, hasCarbs: true }).heroText, 'No dose to log');
});

test('edit 1/13: tab switch scrolls to top; bottom tab bar on phones, top nav on desktop', () => {
  assert.match(ui, /history\.replaceState\(null, '', '#' \+ tab\);\n  window\.scrollTo\(0, 0\);/);
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*\.top-nav \{[^}]*position: fixed;[^}]*bottom: 0;/);
  assert.match(css, /padding-bottom: env\(safe-area-inset-bottom\)/);
  assert.doesNotMatch(css, /\.sticky-dose/);
  // Labels kept for all six tabs.
  for (const label of ['Calc', 'Data', 'Insights', 'Log', 'Sync', 'Settings']) {
    assert.match(html, new RegExp(`<span class=\"nav-label\">${label}</span>`));
  }
});

test('edit 2: sync reminder hidden until sharing/cloud is in use; saved vs shared distinguished', () => {
  assert.equal(sharingInUse({}), false);
  assert.equal(sharingInUse({ cloudEnabled: true }), true);
  assert.equal(sharingInUse({ lastShareAt: 123 }), true);
  assert.equal(sharingInUse({ sharedCount: 2 }), true);
  assert.match(syncReminderText({ pending: 2 }).text, /Saved on this phone · not shared yet — 2 entries/);
  assert.match(syncReminderText({ pending: 0 }).text, /Saved on this phone and shared/);
  assert.match(html, /id="logSyncReminder" hidden/);
  assert.match(ui, /reminderBar\.hidden = !inUse/);
  assert.match(ui, /if \(!sharingInUse\(/); // post-log share reminder gated too
});

test('edit 5/6: flat dose window explained with Settings link; Dexcom states explained', () => {
  assert.match(html, /Meal time: Auto/);
  assert.match(html, /id="slotFlatSettingsBtn"/);
  assert.match(ui, /sel\.hidden = true/);
  assert.match(html, /id="dexcomShareReason">Connect Dexcom first/);
  assert.match(html, /id="dexcomFetchBtn">Connect Dexcom in Settings</);
  assert.match(ui, /jumpToSettingsSection\('settings-dexcom'\)/);
});

test('edit 7/17: empty states are one card with next step and a labelled EXAMPLE chart', () => {
  for (const kind of ['data', 'insights']) {
    const svg = exampleChartSvg(kind);
    assert.match(svg, /EXAMPLE/);
    assert.match(svg, /not your data/);
  }
  assert.match(ui, /if \(statsCard\) statsCard\.hidden = !hasData/);
  assert.match(ui, /detailCards\.forEach\(\(card\) => \{ card\.hidden = true; \}\)/);
  assert.match(ui, /Go to the calculator/);
  assert.match(html, /id="insightsEmptyBtn">Go to the Data tab</);
  assert.doesNotMatch(html, /dataEmptyImportBtn/); // duplicate Glooko button removed v4.41
});

test('edit 8: sync chooser, expanders, first/another phone, privacy row, test-button slot', () => {
  assert.match(html, /Google — automatic/);
  assert.match(html, /WhatsApp — send it yourself/);
  assert.match(html, /<summary>How automatic sync works<\/summary>/);
  assert.match(html, /Do you already have a Pipsteady Google sync account\?/);
  assert.match(html, /Yes — I already have an account/);
  assert.match(html, /No — set up a new family sync/);
  assert.match(html, /Yes — sign in and restore my Pipsteady/);
  assert.match(html, /class="privacy-row" href="privacy\.html"/);
  assert.match(html, /id="cloudTestBtn"/);
  assert.match(html, />Test Google connection</);
  // WhatsApp/cloud IDs preserved for the parallel integration.
  for (const id of ['cloudSetupBtn', 'cloudJoinBtn', 'cloudSyncNowBtn', 'shareFamilyBtn',
    'shareFullBtn', 'pasteClipboardBtn', 'importSharedBtn', 'syncMergeBtn']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
});

test('edit 9: settings jump links, clinical first, danger zone, confirms, units, hidden file chooser', () => {
  assert.ok(html.indexOf('id="settings-clinical"') < html.indexOf('id="settings-ratios"'));
  assert.ok(html.indexOf('data-settings-open="settings-clinical"') > -1);
  assert.match(html, /id="settings-danger"[\s\S]*id="clearBtn"/);
  assert.ok(html.indexOf('id="settings-data"') < html.indexOf('id="clearBtn"'));
  assert.match(html, /Reset presets to defaults/);
  assert.match(ui, /title: 'Reset presets to defaults\?'/);
  assert.match(ui, /title: 'Remove this preset\?'/);
  assert.match(css, /\.preset-remove \{ width: 100%; min-height: 52px;/);
  assert.match(html, /Main Dexcom account warning/);
  assert.ok(html.indexOf('Main Dexcom account warning') < html.indexOf('id="dexcomRegion"'));
  assert.match(html, /id="dexcomPassword" name="dexcom-password" autocomplete="current-password"/);
  assert.match(html, /id="importFile" accept="application\/json,\.json" hidden/);
  assert.match(html, /Carb ratio \(ICR\) — 1 U per … g carbs/);
  assert.match(html, /Correction ratio \(ISF\) — 1 U lowers … mmol\/L/);
});

test('edit 10: consistent Carb ratio (ICR) / Correction ratio (ISF) and this phone wording', () => {
  for (const src of [html, ui, read('src/calc.js'), read('src/setup.js'), read('src/familyshare.js')]) {
    assert.doesNotMatch(src, /correction factor/i);
  }
  assert.doesNotMatch(html, /on this device/);
  assert.doesNotMatch(privacy, /on your device/);
  assert.match(html, /This device only · family sync off/);
});

test('edit 11: cancelled Google sign-in wording is distinct from expired session', () => {
  assert.match(googleSignInMessage('popup_closed'), /was cancelled/);
  assert.match(googleSignInMessage('access_denied'), /was cancelled/);
  assert.match(googleSignInMessage('expired'), /session has expired/);
  assert.doesNotMatch(googleSignInMessage('popup_closed'), /expired/);
  assert.match(ui, /googleSignInErrorInfo\(/);
  assert.match(readFileSync(new URL('../src/cloudsync.js', import.meta.url), 'utf8'), /signin-cancelled/);
});

test('edit 12: privacy hierarchy, last updated + version, back links top and bottom', () => {
  assert.match(privacy, /<h2 class="privacy-title">Privacy<\/h2>/);
  assert.match(privacy, /Last updated 16 December 2026 · Pipsteady v4\.68.1/);
  assert.equal((privacy.match(/Back to Pipsteady/g) || []).length, 2);
  assert.match(privacy, /<h3>What stays on your phone<\/h3>/);
  assert.match(privacy, /created by Stephen Vaudin/);
});

test('edit 14/18: theme match-system default and larger text persist in localStorage', () => {
  assert.equal(normalizeThemePref(null), 'system');
  assert.equal(normalizeThemePref('dark'), 'dark');
  assert.equal(normalizeTextSize('huge'), 'standard');
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  assert.equal(loadTextSize(storage), 'standard');
  saveTextSize('large', storage);
  assert.equal(loadTextSize(storage), 'large');
  saveTextSize('standard', storage);
  assert.equal(loadTextSize(storage), 'standard');
  assert.match(html, /data-theme-pref="system" aria-pressed="true">Match my phone/);
  assert.match(html, /data-text-size="extra-large"/);
  assert.match(css, /html\[data-text-size="extra-large"\] \{ font-size: 125%; \}/);
  assert.match(css, /#451a03/); // dark yellow-banner ground
});

test('edit 15: last synced/shared timestamps with plain never, on Sync and Log', () => {
  assert.equal(lastSyncLine('Last synced (cloud)', null), 'Last synced (cloud): never');
  const at = new Date(2026, 11, 15, 19, 49).getTime();
  assert.equal(formatSyncTimestamp(at), '15 Dec, 19:49');
  assert.equal(lastSyncLine('Last shared (message)', at), 'Last shared (message): 15 Dec, 19:49');
  for (const id of ['syncTimestamps', 'logSyncTimes', 'cloudLastSynced', 'messageLastShared']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  // Persistence already existed and is preserved: markShared + cloud lastSyncedAt.
  assert.match(ui, /markShared\(syncState, built\.included/);
  assert.match(read('src/cloudsync.js'), /lastSyncedAt = now/);
});

test('edit 16: log search/filter by text, date and dose; today summary', () => {
  const day = new Date(2026, 11, 15, 8, 0).getTime();
  const history = [
    { id: 'a', type: 'dose', timestamp: day, units: 4.5, bg: 6.5, carbs: 45, window: 'Breakfast' },
    { id: 'b', type: 'dose', timestamp: day + 3600000, units: 12, bg: 11, carbs: 60, window: 'Lunch' },
    { id: 'c', type: 'ketone', timestamp: day + 7200000, ketones: 0.4, bg: 15 },
    { id: 'd', type: 'dose', timestamp: day - 86400000, units: 3, carbs: 30, window: 'Breakfast' },
    { id: 'e', type: 'dose', timestamp: day + 1000, units: 9, carbs: 99, deleted: true }
  ];
  assert.deepEqual(filterLogEntries(history, { query: 'breakfast' }).map((e) => e.id), ['a', 'd']);
  assert.deepEqual(filterLogEntries(history, { query: 'ketones' }).map((e) => e.id), ['c']);
  assert.deepEqual(filterLogEntries(history, { date: '2026-12-15' }).map((e) => e.id), ['a', 'b', 'c', 'e']);
  assert.deepEqual(filterLogEntries(history, { doseBand: 'over10' }).map((e) => e.id), ['b']);
  assert.deepEqual(filterLogEntries(history, { doseBand: '1to5' }).map((e) => e.id), ['a', 'd']);
  assert.deepEqual(logTodaySummary(history, day + 1000), { doses: 2, units: 16.5, carbs: 105 });
  for (const id of ['logSearchText', 'logSearchDate', 'logSearchDose', 'logSearchClearBtn']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(ui, /'Doses today'/);
  assert.match(ui, /'Carbs today'/);
});

test('edit 19: one-tap Install only with a real prompt; iOS gets instructions', () => {
  assert.equal(installButtonState({ canPrompt: true, platform: 'android' }).showInstallButton, true);
  assert.equal(installButtonState({ canPrompt: true, platform: 'ios' }).showInstallButton, false);
  assert.equal(installButtonState({ canPrompt: false, platform: 'android' }).showInstructions, true);
  assert.equal(installButtonState({ canPrompt: true, standalone: true }).showInstallButton, false);
  assert.match(html, /id="installNowBtn" hidden>Install Pipsteady</);
  assert.match(ui, /beforeinstallprompt/);
  assert.match(ui, /no one-tap install button on iOS/);
});

test('edit 20: changelog structure with v4.38.0 entry shown in the update banner', () => {
  assert.equal(CHANGELOG[0].version, '4.82.0');
  assert.match(CHANGELOG[0].summary, /no longer takes over Sync/);
  assert.equal(CHANGELOG[1].version, '4.81.1');
  assert.match(CHANGELOG[1].summary, /New Dexcom sensor fitted\./);
  assert.equal(CHANGELOG[2].version, '4.81.0');
  assert.match(CHANGELOG[2].summary, /already have a Pipsteady Google sync account/);
  assert.equal(CHANGELOG[3].version, '4.80.0');
  assert.match(CHANGELOG[3].summary, /no longer a dead end/);
  assert.match(CHANGELOG[4].summary, /PINs are now for Child mode only/);
  assert.equal(CHANGELOG[5].version, '4.78.0');
  assert.match(CHANGELOG[5].summary, /Ketone prompt is calmer/);
  assert.equal(CHANGELOG[6].version, '4.77.0');
  assert.match(CHANGELOG[6].summary, /much more compact/);
  assert.equal(CHANGELOG[7].version, '4.76.0');
  assert.match(CHANGELOG[7].summary, /clearly distinct/);
  assert.equal(CHANGELOG[8].version, '4.75.0');
  assert.match(CHANGELOG[8].summary, /level out by itself/);
  assert.equal(CHANGELOG[9].version, '4.74.0');
  assert.match(CHANGELOG[9].summary, /Every chart can now be scrubbed/);
  assert.equal(CHANGELOG[10].version, '4.73.0');
  assert.match(CHANGELOG[10].summary, /Settings is simpler/);
  assert.equal(CHANGELOG[11].version, '4.72.0');
  assert.match(CHANGELOG[11].summary, /Desktop Balance your meal is tidier/);
  assert.equal(CHANGELOG[12].version, '4.71.0');
  assert.match(CHANGELOG[12].summary, /Auto line/);
  assert.equal(CHANGELOG[13].version, '4.70.0');
  assert.match(CHANGELOG[13].summary, /centred webpage/);
  assert.equal(CHANGELOG[14].version, '4.69.0');
  assert.match(CHANGELOG[14].summary, /four short steps/);
  assert.equal(CHANGELOG[15].version, '4.68.1');
  assert.match(CHANGELOG[15].summary, /Light theme toned down again/);
  assert.equal(CHANGELOG[16].version, '4.68.0');
  assert.match(CHANGELOG[16].summary, /one encrypted file, not two/);
  assert.equal(CHANGELOG[17].version, '4.67.0');
  assert.match(CHANGELOG[17].summary, /exercise mode alongside period and sick-day modes/);
  assert.equal(CHANGELOG[18].version, '4.66.0');
  assert.match(CHANGELOG[18].summary, /period and sick-day modes/);
  assert.equal(CHANGELOG[19].version, '4.65.0');
  assert.match(CHANGELOG[19].summary, /target range, between two numbers/);
  assert.equal(CHANGELOG[20].version, '4.64.1');
  assert.match(CHANGELOG[20].summary, /Compact readable phone pass/);
  assert.equal(CHANGELOG[21].version, '4.64.0');
  assert.equal(CHANGELOG[22].version, '4.63.1');
  assert.match(CHANGELOG[22].summary, /Calc contrast and alignment/);
  assert.equal(CHANGELOG[23].version, '4.63.0');
  assert.equal(CHANGELOG[24].version, '4.62.3');
  assert.equal(CHANGELOG[25].version, '4.62.2');
  assert.match(CHANGELOG[25].summary, /Restore from family sync/);
  assert.equal(CHANGELOG[26].version, '4.62.1');
  assert.match(CHANGELOG[26].summary, /Reading tidy-up/);
  assert.equal(CHANGELOG[27].version, '4.62.0');
  assert.match(CHANGELOG[27].summary, /Polish pass on every page/);
  assert.equal(CHANGELOG[28].version, '4.61.3');
  assert.match(CHANGELOG[28].summary, /Quick carbs are smaller and tighter/);
  assert.equal(CHANGELOG[29].version, '4.61.2');
  assert.match(CHANGELOG[29].summary, /carbohydrates now sit directly under blood glucose/);
  assert.equal(CHANGELOG[30].version, '4.61.1');
  assert.match(CHANGELOG[30].summary, /Dose card tidy-up/);
  assert.equal(CHANGELOG[31].version, '4.61.0');
  assert.match(CHANGELOG[31].summary, /Get from Dexcom is bolder/);
  assert.equal(CHANGELOG[32].version, '4.60.0');
  assert.match(CHANGELOG[32].summary, /Pip the balance-line walker/);
  assert.equal(CHANGELOG[33].version, '4.59.0');
  assert.equal(CHANGELOG[34].version, '4.58.0');
  assert.equal(CHANGELOG[35].version, '4.57.0');
  assert.match(CHANGELOG[36].summary, /Warmer, less-medical look/);
  assert.match(CHANGELOG[37].summary, /Browser and Home Screen app copies/);
  assert.match(CHANGELOG[37].summary, /Logged in and syncing/);
  assert.equal(CHANGELOG[37].version, '4.55.0');
  assert.match(CHANGELOG[38].summary, /quietly checks sign-in/);
  assert.match(CHANGELOG[39].summary, /part 3/);
  assert.match(CHANGELOG[40].summary, /part 2/);
  assert.match(CHANGELOG[41].summary, /part 1/);
  assert.match(CHANGELOG[42].summary, /Finger-prick vs Dexcom accuracy/);
  assert.match(CHANGELOG[44].summary, /stays hidden until glucose is below 3\.9/);
  assert.match(CHANGELOG[45].summary, /fixed 15g/);
  assert.match(CHANGELOG[46].summary, /Adjust insulin dose/);
  assert.match(CHANGELOG[47].summary, /biometric parent unlock/);
  assert.match(CHANGELOG[48].summary, /Entered glucose and carbs/);
  assert.match(CHANGELOG[49].summary, /version now shows in small text/);
  assert.match(CHANGELOG[50].summary, /Tester tidy-up/);
  assert.match(CHANGELOG[51].summary, /Safer for children/);
  assert.match(CHANGELOG[52].summary, /Who uses this phone/);
  assert.match(CHANGELOG[53].summary, /Dose card is clearer/);
  assert.match(CHANGELOG[54].summary, /Invite instructions redesigned/);
  assert.match(CHANGELOG[55].summary, /Subtle colour accents/);
  assert.match(CHANGELOG[56].summary, /Change family passphrase/);
  assert.match(CHANGELOG[57].summary, /every app open/);
  assert.match(CHANGELOG[58].summary, /Double-tap zoom/);
  assert.match(CHANGELOG[59].summary, /Update & sync/);
  assert.match(CHANGELOG[60].summary, /Dark and light tidy-up/);
  assert.match(CHANGELOG[61].summary, /Dark-mode tab bar halo/);
  assert.match(CHANGELOG[62].summary, /Family invite/);
  assert.match(CHANGELOG[63].summary, /Joining family sync/);
  assert.match(CHANGELOG[64].summary, /Phone layout fix/);
  assert.match(whatsNewText('4.38.0'), /What's new in v4\.38\.0:/);
  assert.match(html, /id="updateWhatsNew"/);
  assert.match(ui, /setText\('updateWhatsNew', whatsNewText\(remoteVersion\)\)/);
  assert.match(read('sw.js'), /ui-helpers\.js/);
});

test('extras: selected vs focus, quick-carb helper, Data help above stats, observations note', () => {
  assert.match(css, /\.nav-btn\[aria-selected="true"\] \{[^}]*background: var\(--accent\);/);
  assert.match(css, /\.nav-btn:focus-visible \{[^}]*outline: 3px solid var\(--text\);/);
  assert.match(html, /tap to add to carbs above/);
  assert.ok(html.indexOf('id="dataStatsHelp"') < html.indexOf('id="dataStats"'));
  assert.match(html, /<strong class="lead-heading">Observations, not advice<\/strong>Patterns come/); assert.match(css, /\.lead-heading \{ display: block;/);
});

test('extras: example-settings banner until confirmed/edited; setup labels examples', () => {
  const defaults = {
    targetBg: 5.5, dia: 4, scheduleMode: 'slots',
    flatIcr: 10, flatIsf: 2.5, slots: DEFAULT_SLOTS.map((s) => ({ ...s }))
  };
  assert.equal(settingsLookLikeExamples(defaults, DEFAULT_SLOTS), true);
  assert.equal(settingsLookLikeExamples({ ...defaults, targetBg: 6 }, DEFAULT_SLOTS), false);
  assert.equal(settingsLookLikeExamples(
    { ...defaults, scheduleMode: '24h', flatIcr: 12 }, DEFAULT_SLOTS), false);
  assert.match(html, /id="exampleSettingsBanner" hidden/);
  assert.match(html, /example value/);
  assert.match(ui, /saveSettingsConfirmed\(\);\n  persist\(\);/);
});

test('foolproof: error toasts persist with dismiss; no phone-settings workaround advice', () => {
  assert.match(ui, /const persistent = kind === 'error';/);
  assert.match(html, /id="toastDismissBtn"/);
  for (const src of [html, ui, privacy]) {
    assert.doesNotMatch(src, /disable (your )?(VPN|content blocker|Private Relay)/i);
    assert.doesNotMatch(src, /turn off (your )?(VPN|content blocker|Private Relay)/i);
    assert.doesNotMatch(src, /Allow pop-ups/);
  }
  // Failure states: plain English + data safe + one next tap.
  assert.match(ui, /Nothing was changed and your log on this phone is safe\. Next tap:/);
  assert.match(ui, /Nothing was imported and your saved data on this phone is safe/);
  assert.match(ui, /Nothing was saved and manual glucose entry still works\. Next tap:/);
  assert.match(html, /id="setupProgress"/);
});



test('no floating dose bar; dose-card Log dose always answers taps', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /stickyDoseBar|stickyLogBtn/);
  assert.doesNotMatch(ui, /stickyLogBtn|stickyDoseBar/);
  assert.match(html, /class="btn-primary log-dose-btn" id="logDoseBtn" aria-disabled="true"/);
  assert.match(ui, /\$\('logDoseBtn'\)\.addEventListener\('click', \(\) => logDose\(\)\)/);
  assert.match(css, /\.log-dose-btn \{ min-height: 56px;/);
  assert.match(css, /touch-action: manipulation/);
});

test('dose card entered chips + hidden breakdown until data (v4.42.4)', () => {
  const empty = doseCardState({});
  assert.equal(empty.showBreakdown, false);
  assert.match(empty.glucoseChip, /nothing entered yet/);
  assert.match(empty.carbsChip, /nothing entered yet/);
  const partial = doseCardState({ glucose: 8.2 });
  assert.equal(partial.showBreakdown, true);
  assert.equal(partial.glucoseChip, 'Glucose 8.2 mmol/L');
  assert.match(partial.carbsChip, /nothing entered yet/);
  assert.equal(partial.summary, 'Glucose 8.2');
  const full = doseCardState({ glucose: 8.2, carbs: 45 });
  assert.equal(full.summary, 'Glucose 8.2 · Carbs 45g');
  assert.equal(full.carbsChip, 'Carbs 45 g');
  assert.match(html, /id="doseEnteredGlucose"/);
  assert.match(html, /id="doseBreakdown" aria-label="Bolus breakdown" hidden/);
  assert.match(html, /id="mealWindowDetail" hidden/);
  assert.match(ui, /breakdown\.hidden = !cardState\.showBreakdown/);
  assert.match(css, /\.dose-entered-chip\.is-missing/);
});

test('data safety explicit: Sync, Settings, privacy, README and GDPR plain English', () => {
  const privacy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const doc of [html, privacy, readme]) {
    assert.match(doc, /How safe is your data\?/);
    assert.match(doc, /No Pipsteady server/);
    assert.match(doc, /family owner/);
    assert.match(doc, /No tracking, no adverts, no selling/);
    assert.match(doc, /Dexcom/);
  }
  assert.match(html, /id="syncDataSafetyCard"/);
  assert.match(html, /Only the sync file/);
  assert.match(privacy, /UK GDPR in plain English/);
  assert.match(privacy, /special category/);
  assert.match(privacy, /consent/);
  assert.match(privacy, /Information Commissioner/);
  assert.match(privacy, /not legal advice/i);
  assert.match(readme, /drive\.file/);
  assert.match(readme, /ICO/);
  for (const doc of [html, privacy, readme]) {
    assert.match(doc, /© 2026 Stephen Vaudin/);
    assert.match(doc, /Pip the balance-line character/);
    assert.match(doc, /not affiliated with or endorsed by Dexcom/);
  }
});
