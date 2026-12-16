import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { logbookSyncReminder } from '../src/familyshare.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

function section(id) {
  const start = html.indexOf(`<section id="${id}"`);
  assert.notEqual(start, -1, `${id} section exists`);
  const end = html.indexOf('</section>', start);
  return html.slice(start, end);
}

test('logbook sync reminder shows unsynced count when entries are waiting', () => {
  assert.deepEqual(logbookSyncReminder({ pending: 3 }), {
    tone: 'pending',
    text: 'Remember to sync — 3 entries not yet shared'
  });
  assert.deepEqual(logbookSyncReminder({ pending: 1, lastActivityLabel: 'last synced/shared 14 Dec 11:00' }), {
    tone: 'pending',
    text: 'Remember to sync — 1 entry not yet shared'
  });
});

test('logbook sync reminder is calm when everything is shared', () => {
  assert.deepEqual(
    logbookSyncReminder({ pending: 0, lastActivityLabel: 'last synced/shared 14 Dec 11:00' }),
    { tone: 'synced', text: 'Log is synced · last synced/shared 14 Dec 11:00' }
  );
  assert.deepEqual(logbookSyncReminder({ pending: 0 }), {
    tone: 'synced',
    text: 'Remember to sync — share updates with family from the Sync tab'
  });
  // Hostile counts never produce a nonsense reminder.
  for (const pending of [-2, NaN, Infinity, '3', null, undefined]) {
    assert.equal(logbookSyncReminder({ pending }).tone, 'synced');
  }
});

test('six tabs in order: Calc, Data, Insights, Log, Sync, Settings', () => {
  const tabs = [...html.matchAll(/class="nav-btn" role="tab" data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['calc', 'data', 'insights', 'log', 'sync', 'settings']);
  for (const name of tabs) {
    assert.match(html, new RegExp(`id="tab-${name}"`));
    assert.match(html, new RegExp(`aria-controls="view-${name}"`));
    assert.match(html, new RegExp(`<section id="view-${name}" class="view" role="tabpanel" aria-labelledby="tab-${name}"`));
  }
  assert.match(ui, /const TABS = \['calc', 'data', 'insights', 'log', 'sync', 'settings'\];/);
  // Tab bar fits six short labels across; targets stay 52px tall.
  assert.match(css, /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\);/);
  assert.match(css, /\.nav-btn \{[^}]*min-height: 52px;/s);
});

test('logbook tab is the log alone with the sync reminder on top', () => {
  const log = section('view-log');
  assert.ok(log.indexOf('id="logSyncReminder"') < log.indexOf('id="logStats"'));
  assert.ok(log.indexOf('id="logSyncReminder"') < log.indexOf('id="historyList"'));
  assert.match(log, /Remember to sync/);
  for (const syncId of [
    'syncStatus', 'shareFamilyBtn', 'shareFullBtn', 'shareSummaryBtn', 'shareBackupBtn',
    'sharedImportText', 'pasteClipboardBtn', 'importSharedBtn', 'syncPreview'
  ]) {
    assert.ok(!log.includes(`id="${syncId}"`), `${syncId} not cluttering the logbook`);
  }
});

test('sync tab holds all share/import controls with their original IDs', () => {
  const sync = section('view-sync');
  for (const syncId of [
    'syncStatus', 'shareFamilyBtn', 'shareFullBtn', 'shareSummaryBtn', 'shareBackupBtn',
    'sharedImportText', 'sharedImportError', 'pasteClipboardBtn', 'importSharedBtn',
    'syncPreview', 'syncPreviewTitle', 'syncPreviewBody', 'syncPreviewGap',
    'syncSettingsReview', 'syncSettingsSummary', 'syncSettingsList',
    'syncSettingsAcceptAll', 'syncSettingsAcceptNone', 'syncMergeBtn', 'syncCancelBtn'
  ]) {
    assert.ok(sync.includes(`id="${syncId}"`), `${syncId} on Sync tab`);
    assert.equal(html.split(`id="${syncId}"`).length - 1, 1, `${syncId} appears once`);
  }
});

test('routing: reminder tap and share-target import open the Sync tab', () => {
  assert.match(ui, /\$\('logSyncReminder'\)\.addEventListener\('click', \(\) => switchTab\('sync'\)\);/);
  const shareTarget = ui.slice(ui.indexOf('function handleShareTargetOnLoad'));
  assert.match(shareTarget.slice(0, 900), /switchTab\('sync'\);/);
  assert.ok(!shareTarget.slice(0, 900).includes("switchTab('log')"));
  // Sticky dose bar remains Calculator-only; settings auto-save on
  // leave is untouched by the extra tab.
  assert.doesNotMatch(ui, /stickyDoseBar/);
  assert.match(ui, /currentTab === 'settings' && tab !== 'settings' && settingsDirty\(\)/);
  // Share message directions point at the Sync tab now.
  const family = readFileSync(new URL('../src/familyshare.js', import.meta.url), 'utf8');
  assert.match(family, /Sync tab → Import shared message/);
  assert.ok(!family.includes('Logbook → Import shared message'));
});

test('insights tab has period selector and report sections', () => {
  const insights = section('view-insights');
  for (const days of ['7', '14', '30', '90']) {
    assert.match(insights, new RegExp(`data-insights-days="${days}"`));
  }
  for (const id of [
    'insightsCoverage', 'insightsHeadline', 'insightsPatterns', 'insightsAgp',
    'insightsDayBars', 'insightsOverlay', 'insightsBlocks', 'insightsHeatmap',
    'insightsHypos', 'insightsWeekly', 'insightsInsulinCarbs'
  ]) {
    assert.ok(insights.includes(`id="${id}"`), `${id} on Insights tab`);
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `${id} appears once`);
  }
  assert.match(insights, /not medical advice/);
  assert.match(ui, /if \(tab === 'insights'\) \{[^}]*renderInsightsTab\(\);[^}]*maybeAutoRefreshData\('insights'\)/s);
  assert.match(ui, /from '.\/glucose-insights\.js';/);
});

test('insights tables cannot overflow their card on a narrow phone', () => {
  // Stephen reported the Patterns by time card overlapping at the left
  // edge: every cell was nowrap, so the table's minimum content width
  // exceeded the card. Fixed layout with column shares caps it.
  assert.match(css, /\.insights-table \{[^}]*table-layout: fixed;/s);
  assert.match(css, /\.insights-table \{[^}]*max-width: 100%;/s);
  assert.match(css, /\.insights-table--blocks td:nth-child\(1\) \{ width: 32%; \}/);
  assert.match(css, /\.insights-table--weekly td:nth-child\(1\) \{ width: 30%; \}/);
  assert.match(css, /\.insights-table \.insights-cell-label \{ white-space: normal;/);
  // Compact headers and unit-free numeric cells keep columns narrow;
  // units are explained in the note under each table instead.
  assert.match(ui, /\['Time', 'Average', 'In range', 'Below', 'Above'\]/);
  assert.match(ui, /\['Week from', 'In range', 'Average', 'Est. HbA1c', 'Days'\]/);
  assert.ok(!ui.includes("`${block.stats.meanMmol.toFixed(1)} mmol/L`"), 'no unit in block average cell');
  // Heatmap fits the card too: no minimum width forcing sideways scroll.
  assert.match(css, /\.insights-heatmap \{[^}]*table-layout: fixed;/s);
  assert.ok(!/\.insights-heatmap \{[^}]*min-width/s.test(css), 'heatmap has no min-width');
});

test('v4.74 scrub all charts, patterns key, shorter summary, sync order', () => {
  for (const id of ['dataChartReadout','insightsAgpReadout','insightsDayBarsReadout','insightsOverlayReadout','insightsHeatmapReadout','iobChartReadout'])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.match(ui, /attachGenericScrub\(container,'insightsAgpReadout'/);
  assert.match(ui, /attachGenericScrub\(container,'insightsOverlayReadout'/);
  assert.match(ui, /attachGenericScrub\(container,'insightsDayBarsReadout'[^)]*indicator:false/);
  // Data scrub dot is the .chart-scrub-dot, not the halo (first circle).
  assert.match(ui, /group\.querySelector\('\.chart-scrub-dot'\)/);
  assert.ok(!ui.includes('heatmap-scrub-line') && !ui.includes('heatmap-scrub-dot'));
  assert.match(ui, /attachGenericScrub\(chart,'iobChartReadout'/);
  assert.match(html, /Key:<\/strong>/);
  assert.match(html, /Low, under 3\.9/);
  assert.ok(!html.includes('dataAccuracyCard') && !html.includes('insightsAccuracyCard'));
  assert.ok(html.indexOf('syncChooserCard') < html.indexOf('syncDataSafetyCard'));
  assert.ok(html.indexOf('messageSyncCard') < html.indexOf('syncDataSafetyCard'));
  assert.match(html, /Data safety and disclaimer/);
});
