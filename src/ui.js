/**
 * UI layer: the only module that touches the DOM.
 * All arithmetic lives in calc.js, all persistence in state.js.
 */

import {
  LIMITS,
  calculateBolus,
  findOverlappingSlots,
  normalizeSlots,
  num,
  resolveActiveSlot,
  summarize,
  timeToMinutes
} from './calc.js';
import {
  DEFAULT_QUICK_CARBS,
  loadState,
  loadTheme,
  normalizeQuickCarbs,
  saveState,
  saveTheme
} from './state.js';
import { mergeResponse, recoveryStatus, resetWithRecovery, setupRecovery, sync } from './sync.js';
import { defaultEndpoint, detectHost, probeServer } from './host.js';
import {
  STRENGTH_LABELS,
  groupCode,
  isWellFormedCode,
  passcodeStrength,
  validateEmail,
  validateNewPasscode
} from './recovery.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, children = []) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const child of [].concat(children)) {
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
};

let state = loadState();
let draftSlots = [];
let draftCarbs = [];
let syncing = false;
let syncTimer = null;
let toastTimer = null;
let deferredInstall = null;
let lastSuggestion = '';
let lastToast = { message: '', kind: 'info' };

/* ------------------------------------------------------------------ toast */

function toast(message, kind = 'info') {
  const node = $('toast');
  if (!node) return;
  lastToast = { message, kind };
  node.textContent = message;
  node.className = 'toast show' + (kind === 'error' ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.className = 'toast';
  }, 3000);
}

/** Re-show the most recent message (used after the toast has faded). */
function refreshToast() {
  if (lastToast.message) toast(lastToast.message, lastToast.kind);
}

function confirmAction({ title, body, okLabel = 'Confirm' }) {
  const dialog = $('confirmDialog');
  if (!dialog || typeof dialog.showModal !== 'function') {
    return Promise.resolve(window.confirm(body));
  }
  $('confirmTitle').textContent = title;
  $('confirmBody').textContent = body;
  $('confirmOk').textContent = okLabel;
  return new Promise((resolve) => {
    const done = (value) => {
      dialog.close();
      $('confirmOk').removeEventListener('click', onOk);
      $('confirmCancel').removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancel);
      resolve(value);
    };
    const onOk = () => done(true);
    const onCancel = (e) => {
      e.preventDefault();
      done(false);
    };
    $('confirmOk').addEventListener('click', onOk);
    $('confirmCancel').addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
  });
}

/* ----------------------------------------------------------------- theme */

function applyTheme(theme) {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  const btn = $('themeToggle');
  if (btn) {
    const dark = theme
      ? theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  }
}

function cycleTheme() {
  const current = document.documentElement.dataset.theme || null;
  const isDark = current
    ? current === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  const next = isDark ? 'light' : 'dark';
  applyTheme(next);
  saveTheme(next);
}

/* ------------------------------------------------------------------- tabs */

const TABS = ['calc', 'log', 'settings', 'sync'];

function switchTab(tab) {
  if (!TABS.includes(tab)) tab = 'calc';
  for (const name of TABS) {
    const view = $('view-' + name);
    const btn = $('tab-' + name);
    const active = name === tab;
    if (view) view.hidden = !active;
    if (btn) {
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    }
  }
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);

  if (tab === 'calc') recalculate();
  if (tab === 'log') renderHistory();
  if (tab === 'settings') renderSettings();
  if (tab === 'sync') {
    renderSyncForm();
    refreshRecoveryStatus();
  }
}

function bindTabs() {
  const buttons = TABS.map((t) => $('tab-' + t));
  buttons.forEach((btn, i) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      next.focus();
      switchTab(next.dataset.tab);
    });
  });
}

/* -------------------------------------------------------------- calculator */

function setText(id, text) {
  const node = $(id);
  if (node) node.textContent = text;
}

function renderSlotOptions() {
  const sel = $('slotSelect');
  if (!sel) return;
  const previous = sel.value || 'auto';
  sel.replaceChildren();

  if (state.settings.scheduleMode === '24h') {
    sel.append(el('option', { value: '24h', textContent: '24-hour flat' }));
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  sel.append(el('option', { value: 'auto', textContent: 'Auto' }));
  for (const slot of state.settings.slots) {
    sel.append(
      el('option', {
        value: slot.id,
        textContent: slot.name,
        title: `${slot.name} · ${slot.start}–${slot.end}`
      })
    );
  }
  sel.value = [...sel.options].some((o) => o.value === previous) ? previous : 'auto';
}

function renderQuickCarbs() {
  const row = $('quickCarbsRow');
  if (!row) return;
  row.replaceChildren();

  for (const preset of state.quickCarbs) {
    const btn = el('button', { type: 'button', className: 'chip' });
    btn.textContent = `+ ${preset.label} (${preset.carbs} g)`;
    btn.addEventListener('click', () => {
      const input = $('carbsInput');
      const current = num(input.value) ?? 0;
      input.value = String(Math.min(LIMITS.carbs.max, current + preset.carbs));
      recalculate();
    });
    row.append(btn);
  }
  const clear = el('button', { type: 'button', className: 'chip', textContent: 'Clear' });
  clear.addEventListener('click', () => {
    $('carbsInput').value = '';
    recalculate();
  });
  row.append(clear);
}

function showFieldError(id, message) {
  setText(id, message || '');
  const input = $(id === 'bgError' ? 'bgInput' : id === 'carbsError' ? 'carbsInput' : 'actualDoseInput');
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function renderAlert(result) {
  const banner = $('alertBanner');
  if (!banner) return;
  const bg = num($('bgInput').value);

  let cls = '';
  let title = 'Enter glucose and carbs';
  let sub = `Target ${result.targetBg.toFixed(1)} mmol/L · ${Number(state.settings.dia).toFixed(1)} h insulin action`;

  if (result.status === 'blocked') {
    cls = '';
    title = 'Check your inputs';
    sub = result.errors.bg || result.errors.carbs;
  } else if (result.status === 'hypo') {
    cls = 'hypo';
    title = `Low glucose — ${bg.toFixed(1)} mmol/L`;
    sub = 'Treat with 15–20 g fast carbs, re-test in 15 minutes. No bolus is calculated while you are low.';
  } else if (result.status === 'high') {
    cls = 'high';
    title = `Above target — ${bg.toFixed(1)} mmol/L`;
    sub = `Correction included, working toward ${result.targetBg.toFixed(1)} mmol/L, minus insulin on board.`;
  } else if (result.status === 'in-range') {
    cls = 'in-range';
    title = `In target — ${bg.toFixed(1)} mmol/L`;
    sub = `Meal bolus only · target ${result.targetBg.toFixed(1)} mmol/L`;
  }
  banner.className = 'alert-banner' + (cls ? ' ' + cls : '');
  setText('alertTitle', title);
  setText('alertSub', sub);
}

function recalculate() {
  const result = calculateBolus(
    {
      bg: $('bgInput')?.value,
      carbs: $('carbsInput')?.value,
      slotId: $('slotSelect')?.value,
      history: state.history
    },
    state.settings,
    new Date()
  );

  renderAlert(result);
  setText('targetBgLabel', result.targetBg.toFixed(1));
  setText('diaLabel', Number(state.settings.dia).toFixed(1));
  setText('activeWindowBadge', result.slot.name);
  setText('icrUsed', `1 U : ${result.icr} g`);
  setText('isfUsed', `1 U : ${result.isf} mmol/L`);
  setText('mealUnitsCell', `${result.mealUnits.toFixed(2)} U`);
  setText('correctionUnitsCell', `${result.correctionUnits > 0 ? '+' : ''}${result.correctionUnits.toFixed(2)} U`);
  setText('iobCell', `−${result.iob.toFixed(2)} U`);
  setText('totalCell', `${result.total.toFixed(2)} U`);

  showFieldError('bgError', result.errors.bg);
  showFieldError('carbsError', result.errors.carbs);
  setText('calcWarning', result.warnings.join(' '));

  // The recommended dose is only written into the dose field while the user has
  // not typed over it, so their own figure is never silently replaced.
  const actual = $('actualDoseInput');
  const suggestion =
    result.status === 'blocked' || result.status === 'hypo' || result.total <= 0
      ? ''
      : result.total.toFixed(2);
  if (actual && actual.value === lastSuggestion) {
    actual.value = suggestion;
    lastSuggestion = suggestion;
  }
  updateIOBDisplay();
  return result;
}

function updateIOBDisplay() {
  const now = new Date();
  const iob = calculateBolus(
    { bg: null, carbs: 0, slotId: 'auto', history: state.history },
    state.settings,
    now
  ).iob;
  setText('iobDisplay', iob.toFixed(2));
  setText(
    'iobMeta',
    `Updated ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${Number(state.settings.dia).toFixed(1)} h action`
  );
  setText('liveClock', now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
}

function logDose() {
  const result = recalculate();
  const units = num($('actualDoseInput').value);

  if (units === null || units <= 0 || units > LIMITS.units.max) {
    showFieldError('doseError', `Enter a dose between 0 and ${LIMITS.units.max} U`);
    return;
  }
  showFieldError('doseError', '');
  if (result.status === 'hypo') {
    toast('Not logged — treat the low first', 'error');
    return;
  }

  const bg = num($('bgInput').value);
  const carbs = num($('carbsInput').value);
  const now = Date.now();

  state.history.unshift({
    id: `dose_${now}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: now,
    units: Number(units.toFixed(2)),
    bg: bg === null ? null : Number(bg.toFixed(1)),
    carbs: carbs === null ? 0 : carbs,
    window: result.slot.name
  });

  persist();
  renderHistory();
  recalculate();
  toast(`Logged ${units.toFixed(2)} U`);
  queueSync();
}

async function deleteEntry(id) {
  const entry = state.history.find((h) => h.id === id);
  if (!entry) return;
  const ok = await confirmAction({
    title: 'Delete this dose?',
    body: `${entry.units.toFixed(2)} U logged at ${new Date(entry.timestamp).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    })}. This also removes it from your synced devices.`,
    okLabel: 'Delete'
  });
  if (!ok) return;

  state.history = state.history.filter((h) => h.id !== id);
  if (!state.deletedIds.includes(id)) state.deletedIds.push(id);
  persist();
  renderHistory();
  recalculate();
  toast('Dose deleted');
  queueSync();
}

/* ---------------------------------------------------------------- logbook */

function renderHistory() {
  const list = $('historyList');
  if (!list) return;
  list.replaceChildren();

  const stats = summarize(state.history);
  const statsRow = $('logStats');
  if (statsRow) {
    statsRow.replaceChildren();
    for (const [label, value] of [
      ['Today', `${stats.today.toFixed(2)} U`],
      ['7 days', `${stats.week.toFixed(2)} U`],
      ['Doses', String(stats.count)]
    ]) {
      statsRow.append(
        el('div', { className: 'stat' }, [
          el('div', { className: 'stat-label', textContent: label }),
          el('div', { className: 'stat-value', textContent: value })
        ])
      );
    }
  }

  if (!state.history.length) {
    list.append(el('p', { className: 'empty-state', textContent: 'No doses logged yet.' }));
    return;
  }

  for (const item of state.history) {
    const when = new Date(item.timestamp);
    const details = [
      when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    ];
    if (item.bg !== null) details.push(`BG ${item.bg.toFixed(1)} mmol/L`);
    if (item.carbs > 0) details.push(`${item.carbs} g carbs`);

    const main = el('div', { className: 'log-main' }, [`${item.units.toFixed(2)} U `]);
    if (item.window) main.append(el('span', { className: 'log-window', textContent: `(${item.window})` }));

    const del = el('button', { type: 'button', className: 'btn-danger', textContent: 'Delete' });
    del.setAttribute('aria-label', `Delete ${item.units.toFixed(2)} unit dose from ${details[0]}`);
    del.addEventListener('click', () => deleteEntry(item.id));

    list.append(
      el('div', { className: 'log-item' }, [
        el('div', {}, [main, el('div', { className: 'log-sub', textContent: details.join(' · ') })]),
        del
      ])
    );
  }
}

/* --------------------------------------------------------------- settings */

function renderSettings() {
  $('setTargetBg').value = String(state.settings.targetBg);
  $('setDia').value = String(state.settings.dia);
  $('setRoundStep').value = String(state.settings.roundStep);
  $('flatIcr').value = String(state.settings.flatIcr);
  $('flatIsf').value = String(state.settings.flatIsf);

  draftSlots = state.settings.slots.map((s) => ({ ...s }));
  renderSlotsEditor();
  setScheduleMode(state.settings.scheduleMode);

  draftCarbs = state.quickCarbs.map((q) => ({ ...q }));
  renderCarbsEditor();
}

function setScheduleMode(mode) {
  const flat = mode === '24h';
  $('modeBtnSlots').setAttribute('aria-pressed', String(!flat));
  $('modeBtn24h').setAttribute('aria-pressed', String(flat));
  $('panelSlots').hidden = flat;
  $('panel24h').hidden = !flat;
}

function syncSlotsFromInputs() {
  const cards = document.querySelectorAll('#slotsEditorList .slot-box');
  if (!cards.length) return;
  draftSlots = [...cards].map((card, i) => ({
    id: card.dataset.slotId || `slot_${i}`,
    name: card.querySelector('.js-slot-name').value.trim() || `Slot ${i + 1}`,
    start: card.querySelector('.js-slot-start').value || '00:00',
    end: card.querySelector('.js-slot-end').value || '00:00',
    icr: num(card.querySelector('.js-slot-icr').value) ?? 10,
    isf: num(card.querySelector('.js-slot-isf').value) ?? 2.5
  }));
}

function renderSlotsEditor() {
  const container = $('slotsEditorList');
  if (!container) return;
  container.replaceChildren();

  draftSlots.forEach((slot, i) => {
    const nameInput = el('input', {
      type: 'text',
      className: 'slot-name-input js-slot-name',
      value: slot.name,
      placeholder: 'e.g. Breakfast'
    });
    nameInput.setAttribute('aria-label', `Slot ${i + 1} name`);

    const field = (label, input) =>
      el('div', { className: 'field' }, [el('label', { textContent: label }), input]);
    const numberInput = (cls, value, attrs, label) => {
      const input = el('input', { type: 'number', className: cls, value: String(value), inputmode: 'decimal', ...attrs });
      input.setAttribute('aria-label', label);
      return input;
    };

    const timeInput = (cls, value, label) => {
      const input = el('input', { type: 'time', className: cls, value });
      input.setAttribute('aria-label', label);
      return input;
    };

    const top = el('div', { className: 'slot-top' }, [nameInput]);
    if (draftSlots.length > 1) {
      const remove = el('button', { type: 'button', className: 'btn-danger', textContent: 'Remove' });
      remove.addEventListener('click', () => removeSlot(i));
      top.append(remove);
    } else {
      top.append(el('span', { className: 'muted', style: 'font-size:0.72rem;white-space:nowrap;', textContent: 'Min 1 slot' }));
    }

    container.append(
      el('div', { className: 'slot-box', 'data-slot-id': slot.id }, [
        top,
        el('div', { className: 'grid-2' }, [
          field('Start', timeInput('js-slot-start', slot.start, `Slot ${i + 1} start time`)),
          field('End', timeInput('js-slot-end', slot.end, `Slot ${i + 1} end time`))
        ]),
        el('div', { className: 'grid-2' }, [
          field('ICR — 1 U per … g', numberInput('js-slot-icr', slot.icr, { step: '0.5', min: '1', max: '50' }, `Slot ${i + 1} carb ratio`)),
          field('ISF — 1 U lowers …', numberInput('js-slot-isf', slot.isf, { step: '0.1', min: '0.2', max: '15' }, `Slot ${i + 1} correction factor`))
        ])
      ])
    );
  });
  warnOverlaps();
}

function warnOverlaps() {
  syncSlotsFromInputs();
  const overlapping = findOverlappingSlots(draftSlots);
  const warning = $('slotWarning');
  if (!warning) return;
  warning.textContent = overlapping.length
    ? `Slots ${overlapping.map((i) => i + 1).join(', ')} overlap an earlier slot — the earliest one wins.`
    : '';
}

function addSlot() {
  syncSlotsFromInputs();
  const last = draftSlots[draftSlots.length - 1];
  draftSlots.push({
    id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Slot ${draftSlots.length + 1}`,
    start: last ? last.end : '08:00',
    end: last ? last.end : '12:00',
    icr: last ? last.icr : 10,
    isf: last ? last.isf : 2.5
  });
  renderSlotsEditor();
}

async function removeSlot(index) {
  syncSlotsFromInputs();
  if (draftSlots.length <= 1) {
    toast('Keep at least one slot, or use 24-hour flat', 'error');
    return;
  }
  const ok = await confirmAction({
    title: 'Remove this slot?',
    body: `"${draftSlots[index].name}" will be removed. Save settings to apply it.`,
    okLabel: 'Remove'
  });
  if (!ok) return;
  draftSlots.splice(index, 1);
  renderSlotsEditor();
}

function syncCarbsFromInputs() {
  const rows = document.querySelectorAll('#quickCarbsEditor .slot-box');
  if (!rows.length) return;
  draftCarbs = [...rows].map((row, i) => ({
    label: row.querySelector('.js-carb-label').value.trim() || `Preset ${i + 1}`,
    carbs: num(row.querySelector('.js-carb-value').value) ?? 15
  }));
}

function renderCarbsEditor() {
  const container = $('quickCarbsEditor');
  if (!container) return;
  container.replaceChildren();

  draftCarbs.forEach((preset, i) => {
    const label = el('input', { type: 'text', className: 'js-carb-label', value: preset.label, placeholder: 'Label' });
    label.setAttribute('aria-label', `Preset ${i + 1} label`);
    const value = el('input', { type: 'number', className: 'js-carb-value', value: String(preset.carbs), step: '1', min: '1', max: '300', inputmode: 'numeric' });
    value.setAttribute('aria-label', `Preset ${i + 1} grams of carbs`);
    const remove = el('button', { type: 'button', className: 'btn-danger', textContent: 'Remove' });
    remove.addEventListener('click', () => {
      syncCarbsFromInputs();
      draftCarbs.splice(i, 1);
      if (!draftCarbs.length) draftCarbs = DEFAULT_QUICK_CARBS.map((q) => ({ ...q }));
      renderCarbsEditor();
    });

    container.append(
      el('div', { className: 'slot-box' }, [
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field' }, [el('label', { textContent: 'Label' }), label]),
          el('div', { className: 'field' }, [
            el('label', { textContent: 'Carbs (g)' }),
            el('div', { style: 'display:flex;gap:6px;align-items:center;' }, [value, remove])
          ])
        ])
      ])
    );
  });
}

function saveSettings() {
  syncSlotsFromInputs();
  syncCarbsFromInputs();

  const target = num($('setTargetBg').value);
  const dia = num($('setDia').value);
  if (target === null || target < LIMITS.targetBg.min || target > LIMITS.targetBg.max) {
    toast(`Target glucose must be ${LIMITS.targetBg.min}–${LIMITS.targetBg.max} mmol/L`, 'error');
    return false;
  }
  if (dia === null || dia < LIMITS.dia.min || dia > LIMITS.dia.max) {
    toast(`Insulin action must be ${LIMITS.dia.min}–${LIMITS.dia.max} hours`, 'error');
    return false;
  }

  state.settings = {
    ...state.settings,
    targetBg: target,
    dia,
    roundStep: num($('setRoundStep').value) ?? 0.05,
    scheduleMode: $('panel24h').hidden ? 'slots' : '24h',
    flatIcr: num($('flatIcr').value) ?? 10,
    flatIsf: num($('flatIsf').value) ?? 2.5,
    slots: normalizeSlots(draftSlots),
    settingsUpdatedAt: Date.now()
  };
  state.quickCarbs = normalizeQuickCarbs(draftCarbs);

  persist();
  renderSlotOptions();
  renderQuickCarbs();
  recalculate();
  toast('Settings saved');
  queueSync();
  return true;
}

/* ------------------------------------------------------------------ sync */

function setSyncBadge(status, label, detail = '') {
  const dot = $('syncDot');
  if (dot) dot.className = 'sync-dot ' + status;
  setText('syncStatusText', label);
  setText('syncError', detail);
}

/**
 * Is sync possible from here? Decided once at start-up by probing the API.
 * @type {{available:boolean, checked:boolean, reason:string}}
 */
let serverState = { available: false, checked: false, reason: '' };

/** Where this copy of the app is served from. */
const host = detectHost(typeof location !== 'undefined' ? location.href : '');

function renderSyncForm() {
  $('syncUsername').value = state.sync.username;
  $('syncPasscode').value = state.sync.passcode;
  $('syncEndpoint').value = state.sync.endpoint;
  renderHostNotice();

  // A static-only copy has no server: hide the sync and recovery UI entirely
  // rather than offering buttons that cannot work.
  const usable = serverState.available;
  for (const id of ['syncForm', 'recoveryCard', 'forgotBtn']) {
    const node = $(id);
    if (node) node.hidden = !usable;
  }
  if (!usable) {
    if ($('forgotCard')) $('forgotCard').hidden = true;
    setSyncBadge('off', 'Offline only', '');
    return;
  }
  setSyncBadge(
    state.sync.username ? 'online' : '',
    state.sync.username ? 'Signed in' : 'Saved on this device',
    ''
  );
}

/** Explain, in place, why sync is missing on this copy. */
function renderHostNotice() {
  const box = $('hostNotice');
  if (!box) return;
  if (serverState.available) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const title = $('hostNoticeTitle');
  const body = $('hostNoticeBody');
  if (title) {
    title.textContent =
      host.kind === 'pages'
        ? 'Cloud sync is not available on GitHub Pages'
        : host.kind === 'local'
          ? 'Cloud sync is not available in this local copy'
          : 'Cloud sync is not available here';
  }
  if (body) {
    body.textContent =
      host.kind === 'pages'
        ? 'This is a static copy of the app on GitHub Pages, which serves files only — there is no server to store your data, so sync and passcode recovery are switched off here. Everything else works, and your doses stay on this device.'
        : serverState.checked
          ? `${serverState.reason}. Sync and passcode recovery are switched off here; everything else works and your doses stay on this device.`
          : 'Checking where this copy is hosted…';
  }
}

function queueSync() {
  if (!state.sync.username || !state.sync.passcode) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => runSync(false), 1200);
}

async function runSync(manual) {
  if (syncing) return;
  if (!serverState.available) {
    if (manual) toast('Sync is not available on this copy of the app', 'error');
    return;
  }
  if (!state.sync.username || !state.sync.passcode) {
    if (manual) toast('Enter a username and passcode first', 'error');
    return;
  }
  syncing = true;
  setSyncBadge('syncing', 'Syncing…');

  const result = await sync(state);
  syncing = false;

  if (!result.ok) {
    setSyncBadge('error', 'Sync failed', result.error);
    if (manual) toast(result.error, 'error');
    return;
  }

  state = mergeResponse(state, result.data || {});
  if (Array.isArray(state.remoteQuickCarbs)) {
    state.quickCarbs = normalizeQuickCarbs(state.remoteQuickCarbs);
    delete state.remoteQuickCarbs;
  }
  state.sync.lastSyncTs = Date.now();
  persist();
  renderSlotOptions();
  renderQuickCarbs();
  renderHistory();
  recalculate();

  const at = new Date(state.sync.lastSyncTs).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  setSyncBadge('online', `Synced ${at}`);
  if (manual) toast('Sync complete');
}

async function signIn() {
  state.sync.username = $('syncUsername').value.trim().toLowerCase();
  state.sync.passcode = $('syncPasscode').value;
  state.sync.endpoint = $('syncEndpoint').value.trim() || '/api/sync';
  if (!state.sync.username || !state.sync.passcode) {
    toast('Enter a username and passcode', 'error');
    return;
  }
  persist();
  await runSync(true);
}

/* ------------------------------------------------------------ recovery */

/** Show/hide the recovery setup form and the reset form. */
function renderRecoveryForm({ status } = {}) {
  const setup = $('recoverySetup');
  const stateEl = $('recoveryState');
  if (!setup || !stateEl) return;

  // Signed in either from stored state, or from what is typed in the form.
  const signedIn = Boolean(
    (state.sync.username && state.sync.passcode) ||
      ($('syncUsername').value.trim() && $('syncPasscode').value)
  );
  // Always leave the setup form reachable: it doubles as "replace my code".
  setup.hidden = !signedIn;

  if (!signedIn) {
    stateEl.textContent = 'Sign in above to set up recovery.';
    stateEl.className = 'recovery-state';
    return;
  }
  if (status === undefined) {
    stateEl.textContent = 'Checking whether recovery is set up…';
    stateEl.className = 'recovery-state';
    return;
  }
  if (status && status.recoveryEnabled) {
    stateEl.textContent = `Recovery is on for ${status.emailMasked}. Creating another code replaces the old one.`;
    stateEl.className = 'recovery-state on';
  } else {
    stateEl.textContent = 'Recovery is not set up yet.';
    stateEl.className = 'recovery-state off';
  }
}

/** Ask the server whether this account has recovery, without revealing accounts. */
async function refreshRecoveryStatus() {
  const stateEl = $('recoveryState');
  if (!stateEl) return;
  if (!state.sync.username) {
    renderRecoveryForm({ status: null });
    return;
  }
  renderRecoveryForm({ status: undefined });
  const result = await recoveryStatus(state.sync.username, state.sync.endpoint);
  if (!result.ok) {
    stateEl.textContent = result.error || 'Could not check recovery.';
    stateEl.className = 'recovery-state off';
    return;
  }
  renderRecoveryForm({ status: result.data });
}

/**
 * Show the one-time recovery code on screen, to copy or print.
 * @param {string} code
 */
function showRecoveryCode(code) {
  const box = $('recoveryCodeBox');
  const value = $('recoveryCodeValue');
  if (!box || !value) return;
  value.textContent = groupCode(code);
  box.hidden = false;
  $('recoveryCodeSaved').hidden = true;
  value.focus?.();
}

async function createRecovery() {
  const email = $('recoveryEmail').value.trim();
  const passcode = $('recoveryPasscode').value;
  const error = $('recoverySetupError');
  error.textContent = '';

  const badEmail = validateEmail(email);
  if (badEmail) {
    error.textContent = badEmail;
    $('recoveryEmail').setAttribute('aria-invalid', 'true');
    $('recoveryEmail').focus();
    return;
  }
  $('recoveryEmail').removeAttribute('aria-invalid');
  if (!passcode) {
    error.textContent = 'Enter your current passcode.';
    $('recoveryPasscode').focus();
    return;
  }

  const button = $('recoverySetupBtn');
  button.disabled = true;
  button.textContent = 'Creating…';
  const result = await setupRecovery(
    { username: state.sync.username, passcode, email },
    state.sync.endpoint
  );
  button.disabled = false;
  button.textContent = 'Create a recovery code';

  if (!result.ok) {
    error.textContent = result.error || 'Could not set up recovery.';
    return;
  }
  $('recoveryPasscode').value = '';
  showRecoveryCode(result.data.recoveryCode);
  renderRecoveryForm({ status: { recoveryEnabled: true, emailMasked: result.data.emailMasked } });
  toast('Recovery set up — copy the code now', 'info');
}

function openForgot() {
  $('forgotCard').hidden = false;
  $('resetUsername').value = state.sync.username || $('syncUsername').value.trim().toLowerCase();
  $('resetEmail').value = '';
  $('resetCode').value = '';
  $('resetPasscode').value = '';
  $('resetError').textContent = '';
  updateResetStrength();
  $('resetUsername').focus();
  $('forgotCard').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function closeForgot() {
  $('forgotCard').hidden = true;
}

function updateResetStrength() {
  const value = $('resetPasscode').value;
  const score = passcodeStrength(value);
  const bar = $('resetStrength');
  if (!bar) return;
  bar.className = 'strength-bar s' + score;
  bar.style.width = (score / 4) * 100 + '%';
  $('resetStrengthText').textContent = value ? STRENGTH_LABELS[score] : 'At least 10 characters.';
}

async function submitReset() {
  const username = $('resetUsername').value.trim().toLowerCase();
  const email = $('resetEmail').value.trim();
  const code = $('resetCode').value;
  const newPasscode = $('resetPasscode').value;
  const error = $('resetError');
  error.textContent = '';

  if (!username) {
    error.textContent = 'Enter your username.';
    $('resetUsername').focus();
    return;
  }
  const badEmail = validateEmail(email);
  if (badEmail) {
    error.textContent = badEmail;
    $('resetEmail').focus();
    return;
  }
  if (!isWellFormedCode(code)) {
    error.textContent = 'That recovery code is not the right length. It is 20 characters, usually written as four groups of five.';
    $('resetCode').focus();
    return;
  }
  const badPass = validateNewPasscode(newPasscode);
  if (badPass) {
    error.textContent = badPass;
    $('resetPasscode').focus();
    return;
  }

  const button = $('resetBtn');
  button.disabled = true;
  button.textContent = 'Setting…';
  const result = await resetWithRecovery(
    { username, email, code, newPasscode },
    state.sync.endpoint || '/api/sync'
  );
  button.disabled = false;
  button.textContent = 'Set new passcode';

  if (!result.ok) {
    error.textContent = result.error || 'Could not reset your passcode.';
    return;
  }

  // Sign in with the new passcode on this device.
  state.sync.username = username;
  state.sync.passcode = newPasscode;
  persist();
  $('syncUsername').value = username;
  $('syncPasscode').value = newPasscode;
  closeForgot();
  renderSyncForm();
  showRecoveryCode(result.data.recoveryCode);
  toast('Passcode changed — you are signed in', 'info');
  await runSync(true);
}

function signOut() {
  state.sync.username = '';
  state.sync.passcode = '';
  persist();
  renderSyncForm();
  toast('Signed out — data kept on this device');
}

/* ------------------------------------------------------------------ data */

function persist() {
  if (!saveState(state)) {
    toast('Could not save — storage is full or blocked', 'error');
  }
}

function exportData() {
  const blob = new Blob([JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: `glycobalance-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Backup exported');
}

async function importData(file) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    toast('That file is not valid JSON', 'error');
    return;
  }
  const incoming = (Array.isArray(parsed?.history) ? parsed.history : []).length;
  const ok = await confirmAction({
    title: 'Import this backup?',
    body: `It holds ${incoming} dose${incoming === 1 ? '' : 's'}. Your doses will be merged with what is already here; settings will be replaced.`,
    okLabel: 'Import'
  });
  if (!ok) return;

  const { migrate } = await import('./state.js');
  const next = migrate(parsed);
  const byId = new Map(state.history.map((h) => [h.id, h]));
  for (const h of next.history) byId.set(h.id, h);
  state.history = [...byId.values()].sort((a, b) => b.timestamp - a.timestamp);
  state.settings = { ...next.settings, settingsUpdatedAt: Date.now() };
  state.quickCarbs = next.quickCarbs;

  persist();
  renderSlotOptions();
  renderQuickCarbs();
  renderSettings();
  renderHistory();
  recalculate();
  toast('Backup imported');
  queueSync();
}

async function clearAll() {
  const ok = await confirmAction({
    title: 'Clear everything on this device?',
    body: `${state.history.length} dose${state.history.length === 1 ? '' : 's'} and all settings will be deleted. Export a backup first if you might want them back.`,
    okLabel: 'Delete all'
  });
  if (!ok) return;
  const { defaultState } = await import('./state.js');
  state = defaultState();
  persist();
  renderSlotOptions();
  renderQuickCarbs();
  renderSettings();
  renderHistory();
  recalculate();
  toast('All local data cleared');
}

/** True when the settings form differs from what is stored. */
function settingsDirty() {
  const snapshot = {
    targetBg: num($('setTargetBg').value),
    dia: num($('setDia').value),
    roundStep: num($('setRoundStep').value),
    flatIcr: num($('flatIcr').value),
    flatIsf: num($('flatIsf').value),
    mode: $('panel24h').hidden ? 'slots' : '24h'
  };
  const s = state.settings;
  return (
    snapshot.targetBg !== s.targetBg ||
    snapshot.dia !== s.dia ||
    snapshot.roundStep !== s.roundStep ||
    snapshot.flatIcr !== s.flatIcr ||
    snapshot.flatIsf !== s.flatIsf ||
    snapshot.mode !== s.scheduleMode ||
    JSON.stringify(draftSlots) !== JSON.stringify(s.slots) ||
    JSON.stringify(draftCarbs) !== JSON.stringify(state.quickCarbs)
  );
}

/* ------------------------------------------------------------------- init */

function bindCalculator() {
  for (const id of ['bgInput', 'carbsInput']) {
    $(id).addEventListener('input', recalculate);
  }
  $('slotSelect').addEventListener('change', recalculate);
  $('logDoseBtn').addEventListener('click', logDose);
  $('refreshIobBtn').addEventListener('click', () => {
    recalculate();
    toast('Insulin on board refreshed');
  });
}

function bindSettings() {
  $('modeBtnSlots').addEventListener('click', () => setScheduleMode('slots'));
  $('modeBtn24h').addEventListener('click', () => setScheduleMode('24h'));
  $('addSlotBtn').addEventListener('click', addSlot);
  $('addCarbsBtn').addEventListener('click', () => {
    syncCarbsFromInputs();
    draftCarbs.push({ label: `Preset ${draftCarbs.length + 1}`, carbs: 15 });
    renderCarbsEditor();
  });
  $('resetCarbsBtn').addEventListener('click', () => {
    draftCarbs = DEFAULT_QUICK_CARBS.map((q) => ({ ...q }));
    renderCarbsEditor();
    toast('Defaults restored — remember to save');
  });
  $('slotsEditorList').addEventListener('input', warnOverlaps);
  $('slotsEditorList').addEventListener('change', warnOverlaps);
  $('exportBtn').addEventListener('click', exportData);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importData(file);
  });
  $('clearBtn').addEventListener('click', clearAll);
}

function bindSync() {
  $('signInBtn').addEventListener('click', signIn);
  $('signOutBtn').addEventListener('click', signOut);
  $('syncNowBtn').addEventListener('click', () => runSync(true));
  $('forgotBtn').addEventListener('click', openForgot);
  $('forgotCancelBtn').addEventListener('click', closeForgot);
  $('recoverySetupBtn').addEventListener('click', createRecovery);
  $('resetBtn').addEventListener('click', submitReset);
  $('resetPasscode').addEventListener('input', updateResetStrength);
  // Typing a username/passcode should reveal the setup form without a reload.
  for (const id of ['syncUsername', 'syncPasscode']) {
    $(id).addEventListener('input', () => {
      if ($('recoverySetup').hidden) renderRecoveryForm({ status: null });
    });
  }
  $('resetCode').addEventListener('blur', () => {
    const value = $('resetCode').value;
    if (isWellFormedCode(value)) $('resetCode').value = groupCode(value);
  });
  $('copyCodeBtn').addEventListener('click', async () => {
    const text = $('recoveryCodeValue').textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast('Recovery code copied');
    } catch {
      toast('Could not copy — select the code and copy it by hand', 'error');
    }
  });
  $('printCodeBtn').addEventListener('click', () => window.print());
}

/**
 * Start-up check: where is this copy hosted, and does it have a sync server?
 * Runs once, before any sync is attempted. On a static-only host it switches
 * the sync and recovery UI off and says so, instead of failing every 2 minutes.
 */
async function checkServer() {
  renderHostNotice();
  const endpoint = state.sync.endpoint || defaultEndpoint(host.kind);
  serverState = await probeServer(globalThis.fetch, endpoint);

  // A static copy cannot sync at all; do not even try.
  if (!serverState.available && serverState.checked) {
    clearTimeout(syncTimer);
    renderSyncForm();
    return;
  }
  renderSyncForm();
  if (state.sync.username) refreshRecoveryStatus();
}

function bindPwa() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
  const bar = $('installBar');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (bar) bar.classList.add('show');
  });
  $('installBtn')?.addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    bar?.classList.remove('show');
  });
  window.addEventListener('appinstalled', () => bar?.classList.remove('show'));
}

function init() {
  applyTheme(loadTheme());
  $('themeToggle').addEventListener('click', cycleTheme);

  bindTabs();
  bindCalculator();
  bindSettings();
  bindSync();
  bindPwa();
  checkServer();

  renderSlotOptions();
  renderQuickCarbs();
  renderHistory();
  renderSyncForm();
  updateIOBDisplay();

  const initial = location.hash.slice(1);
  switchTab(TABS.includes(initial) ? initial : 'calc');

  window.addEventListener('hashchange', () => switchTab(location.hash.slice(1)));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      recalculate();
      if (state.sync.username && serverState.available) runSync(false);
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') updateIOBDisplay();
  }, 30000);
  setInterval(() => {
    if (state.sync.username && state.sync.passcode && serverState.available && document.visibilityState === 'visible') runSync(false);
  }, 120000);

  // Save settings when the user leaves the settings tab, so edits are not lost.
  // Registered after bindTabs() so it runs after the tab has switched, which is
  // what makes "the settings view is now hidden" mean "the user just left it".
  for (const tab of ['calc', 'log', 'sync']) {
    $('tab-' + tab).addEventListener('click', () => {
      if ($('view-settings').hidden) return;
      if (settingsDirty()) saveSettings();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
