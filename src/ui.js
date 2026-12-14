/**
 * UI layer: the only module that touches the DOM.
 * All arithmetic lives in calc.js, all persistence in state.js.
 */

import {
  LIMITS,
  calculateBolus,
  findOverlappingSlots,
  findSlotGaps,
  isRecentDuplicateDose,
  minutesToTime,
  newSlotWindow,
  normalizeSlots,
  num,
  stepInputValue,
  summarize,
  validateClinicalSettings
} from './calc.js';
import { alertForResult } from './alert.js';
import {
  KETONE_BAND_LABELS,
  KETONE_MAX,
  ketoneGuidance,
  shouldShowKetoneLog,
  validateKetoneInput
} from './ketone.js';
import { APP_VERSION } from './version.js';
import {
  DEFAULT_QUICK_CARBS,
  buildExport,
  loadState,
  loadTheme,
  normalizeQuickCarbs,
  removeHistoryEntry,
  saveState,
  saveTheme
} from './state.js';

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
let toastTimer = null;
let deferredInstall = null;
let lastSuggestion = '';
let lastToast = { message: '', kind: 'info' };
let currentTab = 'calc';
let undoTimer = null;
let lastLoggedId = null;
let logGuardUntil = 0;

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

const TABS = ['calc', 'log', 'settings'];

function switchTab(tab) {
  if (!TABS.includes(tab)) tab = 'calc';
  // Leaving Settings auto-saves — but invalid clinical settings are
  // rejected with an explanation and the user stays on Settings to fix
  // them, rather than the values being silently clamped or lost.
  if (currentTab === 'settings' && tab !== 'settings' && settingsDirty()) {
    if (!saveSettings()) {
      history.replaceState(null, '', '#settings');
      $('tab-settings')?.focus();
      return;
    }
  }
  currentTab = tab;
  const sticky = $('stickyDoseBar');
  if (sticky) sticky.hidden = tab !== 'calc';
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
  const input = $(
    id === 'bgError'
      ? 'bgInput'
      : id === 'carbsError'
        ? 'carbsInput'
        : id === 'ketoneError'
          ? 'ketoneInput'
          : 'actualDoseInput'
  );
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function renderAlert(result) {
  const banner = $('alertBanner');
  if (!banner) return;
  const bg = num($('bgInput').value);
  const { cls, title, sub } = alertForResult(result, bg, state.settings.dia);
  banner.className = 'alert-banner' + (cls ? ' ' + cls : '');
  // Hero dose panel and sticky bar carry the same status colour, so the
  // status stays visible when the banner is scrolled off screen.
  const hero = $('doseHero');
  if (hero) hero.className = 'dose-hero' + (cls ? ' ' + cls : '');
  const sticky = $('stickyDoseBar');
  if (sticky) sticky.className = 'sticky-dose' + (cls ? ' ' + cls : '');
  setText('alertTitle', title);
  setText('alertSub', sub);
  renderKetoneCard(bg, result.status);
}

/**
 * The ketone log exists only while the app is asking for a ketone check
 * (glucose over 14 mmol/L). Otherwise it is hidden AND its controls are
 * disabled, so it is never visible, focusable or usable as an option.
 * Guidance already shown after logging is a separate full-screen
 * overlay and stays until acknowledged, so urgent advice never
 * vanishes when inputs change.
 */
function renderKetoneCard(bg, status) {
  const card = $('ketoneCard');
  if (!card) return;
  const show = shouldShowKetoneLog(bg, status);
  card.hidden = !show;
  for (const id of ['ketoneInput', 'ketoneStepDown', 'ketoneStepUp', 'logKetoneBtn']) {
    const node = $(id);
    if (!node) continue;
    // The log button also stays disabled during its double-tap guard.
    node.disabled = !show || (id === 'logKetoneBtn' && Date.now() < ketoneGuardUntil);
  }
  if (!show) {
    $('ketoneInput').value = '';
    showFieldError('ketoneError', '');
  }
}

let guidanceEscapeDismisses = true;
let guidanceReturnFocus = null;

function guidanceIsOpen() {
  const panel = $('ketoneGuidance');
  return Boolean(panel && !panel.hidden);
}

/**
 * Full-screen guidance overlay. While it is open the app behind it is
 * inert and the page cannot scroll, focus is trapped inside, and the
 * only ways out are the acknowledgement button (worded per band), the
 * tap-to-call link on urgent bands, or Undo this log. Escape dismisses
 * only the non-urgent bands — urgent guidance must be acknowledged
 * explicitly, never closed by an accidental key press.
 */
function showKetoneGuidance(entry) {
  const guidance = ketoneGuidance(entry.ketones, entry.timestamp);
  const panel = $('ketoneGuidance');
  if (!guidance || !panel) return;
  guidanceEscapeDismisses = guidance.escapeDismisses;
  guidanceReturnFocus = document.activeElement;
  panel.className = 'ketone-guidance ' + guidance.cls;
  setText('ketoneGuidanceTitle', guidance.title);
  setText('ketoneGuidanceBody', guidance.body);
  const retest = $('ketoneGuidanceRetest');
  if (retest) {
    retest.hidden = !guidance.retestLabel;
    retest.textContent = guidance.retestLabel || '';
  }
  const call = $('ketoneGuidanceCall');
  if (call) {
    call.hidden = !guidance.call;
    if (guidance.call) {
      call.href = guidance.call.href;
      call.textContent = guidance.call.label;
    }
  }
  setText('ketoneGuidanceDismiss', guidance.actionLabel);
  panel.hidden = false;
  document.documentElement.classList.add('guidance-open');
  document.body.classList.add('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #stickyDoseBar, #confirmDialog'
  )) {
    node.inert = true;
  }
  $('ketoneGuidanceTitle')?.focus({ preventScroll: true });
}

function hideKetoneGuidance() {
  const panel = $('ketoneGuidance');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.documentElement.classList.remove('guidance-open');
  document.body.classList.remove('guidance-open');
  for (const node of document.querySelectorAll(
    '.skip-link, .top-nav, #toast, #main, #undoBar, #stickyDoseBar, #confirmDialog'
  )) {
    node.inert = false;
  }
  // Dismissing never deletes the logbook entry. If the undo window was
  // paused while the overlay was open, it starts now.
  if (lastLoggedId) {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(hideUndo, 8000);
  }
  const back =
    guidanceReturnFocus && document.contains(guidanceReturnFocus) && !guidanceReturnFocus.disabled
      ? guidanceReturnFocus
      : $('bgInput');
  guidanceReturnFocus = null;
  back?.focus({ preventScroll: true });
}

function onGuidanceKeydown(event) {
  if (!guidanceIsOpen()) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (guidanceEscapeDismisses) hideKetoneGuidance();
    return;
  }
  if (event.key !== 'Tab') return;
  const panel = $('ketoneGuidance');
  const focusables = [...panel.querySelectorAll('a[href], button:not([disabled])')].filter(
    (node) => !node.hidden && node.getClientRects().length > 0
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === $('ketoneGuidanceTitle'))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

let ketoneGuardUntil = 0;

function logKetone() {
  if (Date.now() < ketoneGuardUntil) return;
  const bg = num($('bgInput').value);
  // Only log while the app is actually requesting a check.
  const result = recalculate();
  if (!shouldShowKetoneLog(bg, result.status)) return;

  const { value, error } = validateKetoneInput($('ketoneInput').value);
  if (error) {
    showFieldError('ketoneError', error);
    return;
  }
  showFieldError('ketoneError', '');

  const now = Date.now();
  const guidance = ketoneGuidance(value, now);
  const entry = {
    id: `ketone_${now}_${Math.random().toString(36).slice(2, 8)}`,
    type: 'ketone',
    timestamp: now,
    ketones: value,
    band: guidance.band,
    bg: bg === null ? null : Number(bg.toFixed(1))
  };

  ketoneGuardUntil = now + 2500;
  const btn = $('logKetoneBtn');
  if (btn) btn.disabled = true;
  setTimeout(() => {
    // Re-enable only if the card is still being shown.
    if (btn && !$('ketoneCard').hidden) btn.disabled = false;
  }, 2500);

  state.history.unshift(entry);
  persist();
  renderHistory();
  $('ketoneInput').value = '';
  showKetoneGuidance(entry);
  showUndo(entry, `Logged ketones ${value.toFixed(1)} mmol/L`);
  // Dose/IOB are unaffected by a ketone entry; recalculate to prove it
  // on screen and keep the sticky dose current.
  recalculate();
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
  setText('stickyDose', `${result.total.toFixed(2)} U`);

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

function setLogButtonsDisabled(disabled) {
  for (const id of ['logDoseBtn', 'stickyLogBtn']) {
    const btn = $(id);
    if (btn) btn.disabled = disabled;
  }
}

function hideUndo() {
  clearTimeout(undoTimer);
  lastLoggedId = null;
  const bar = $('undoBar');
  if (bar) bar.hidden = true;
}

function showUndo(entry, text) {
  lastLoggedId = entry.id;
  setText('undoText', text || `Logged ${entry.units.toFixed(2)} U`);
  const bar = $('undoBar');
  if (bar) bar.hidden = false;
  clearTimeout(undoTimer);
  // While the full-screen ketone guidance is open the undo bar is
  // behind it, so the 8-second window is paused: Undo is offered
  // inside the overlay instead, and the bar's timer starts when the
  // guidance is dismissed (see hideKetoneGuidance).
  if (!guidanceIsOpen()) undoTimer = setTimeout(hideUndo, 8000);
}

function undoLog() {
  if (!lastLoggedId) return;
  const entry = state.history.find((h) => h.id === lastLoggedId);
  state.history = removeHistoryEntry(state.history, lastLoggedId);
  hideUndo();
  // Undoing a ketone log also dismisses its guidance, since the reading
  // it was based on has been removed.
  if (entry && entry.type === 'ketone') hideKetoneGuidance();
  persist();
  renderHistory();
  recalculate();
  toast(entry && entry.type === 'ketone' ? 'Ketone log undone' : 'Dose log undone');
}

function logDose() {
  // Double-tap guard: buttons disable briefly, and an identical dose
  // logged moments ago is refused rather than double-counting IOB.
  if (Date.now() < logGuardUntil) return;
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
  const entry = {
    id: `dose_${now}_${Math.random().toString(36).slice(2, 8)}`,
    type: 'dose',
    timestamp: now,
    units: Number(units.toFixed(2)),
    bg: bg === null ? null : Number(bg.toFixed(1)),
    carbs: carbs === null ? 0 : carbs,
    window: result.slot.name
  };
  if (isRecentDuplicateDose(state.history, entry)) {
    toast('That dose was just logged', 'error');
    return;
  }

  logGuardUntil = now + 2500;
  setLogButtonsDisabled(true);
  setTimeout(() => setLogButtonsDisabled(false), 2500);

  state.history.unshift(entry);
  persist();
  renderHistory();

  // Clear the meal inputs so the same meal cannot be logged twice by
  // accident; the entry itself is in the logbook (and Undo is offered).
  $('bgInput').value = '';
  $('carbsInput').value = '';
  $('actualDoseInput').value = '';
  lastSuggestion = '';
  recalculate();
  showUndo(entry);
}

async function deleteEntry(id) {
  const entry = state.history.find((h) => h.id === id);
  if (!entry) return;
  const when = new Date(entry.timestamp).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
  const isKetone = entry.type === 'ketone';
  const ok = await confirmAction({
    title: isKetone ? 'Delete this ketone reading?' : 'Delete this dose?',
    body: isKetone
      ? `Ketones ${entry.ketones.toFixed(1)} mmol/L logged at ${when}.`
      : `${entry.units.toFixed(2)} U logged at ${when}.`,
    okLabel: 'Delete'
  });
  if (!ok) return;

  state.history = removeHistoryEntry(state.history, id);
  persist();
  renderHistory();
  recalculate();
  toast(entry.type === 'ketone' ? 'Ketone reading deleted' : 'Dose deleted');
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
    list.append(el('p', { className: 'empty-state', textContent: 'Nothing logged yet.' }));
    return;
  }

  for (const item of state.history) {
    const when = new Date(item.timestamp);
    const details = [
      when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    ];
    const isKetone = item.type === 'ketone';
    let main;
    if (isKetone) {
      if (item.bg !== null && item.bg !== undefined) {
        details.push(`glucose ${item.bg.toFixed(1)} mmol/L`);
      }
      if (item.band && KETONE_BAND_LABELS[item.band]) details.push(KETONE_BAND_LABELS[item.band]);
      main = el('div', { className: 'log-main' }, [`Ketones ${item.ketones.toFixed(1)} mmol/L`]);
    } else {
      if (item.bg !== null) details.push(`BG ${item.bg.toFixed(1)} mmol/L`);
      if (item.carbs > 0) details.push(`${item.carbs} g carbs`);
      main = el('div', { className: 'log-main' }, [`${item.units.toFixed(2)} U `]);
      if (item.window) main.append(el('span', { className: 'log-window', textContent: `(${item.window})` }));
    }

    const del = el('button', { type: 'button', className: 'btn-danger', textContent: 'Delete' });
    del.setAttribute(
      'aria-label',
      isKetone
        ? `Delete ketone reading ${item.ketones.toFixed(1)} mmol/L from ${details[0]}`
        : `Delete ${item.units.toFixed(2)} unit dose from ${details[0]}`
    );
    del.addEventListener('click', () => deleteEntry(item.id));

    list.append(
      el('div', { className: 'log-item' + (isKetone ? ' log-item-ketone' : '') }, [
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

function readSlotsFromInputs() {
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

    const card = el('div', { className: 'slot-box' }, [
      top,
      el('div', { className: 'grid-2' }, [
        field('Start', timeInput('js-slot-start', slot.start, `Slot ${i + 1} start time`)),
        field('End', timeInput('js-slot-end', slot.end, `Slot ${i + 1} end time`))
      ]),
      el('div', { className: 'grid-2' }, [
        field('ICR — 1 U per … g', numberInput('js-slot-icr', slot.icr, { step: '0.5', min: '1', max: '50' }, `Slot ${i + 1} carb ratio`)),
        field('ISF — 1 U lowers …', numberInput('js-slot-isf', slot.isf, { step: '0.1', min: '0.2', max: '15' }, `Slot ${i + 1} correction factor`))
      ])
    ]);
    // Object.assign cannot set data-* attributes, so set the id properly:
    // otherwise slot ids churn on every save and a manually chosen dose
    // window resets to Auto.
    card.dataset.slotId = slot.id;
    container.append(card);
  });
  warnSlotIssues();
}

function warnSlotIssues() {
  readSlotsFromInputs();
  const warning = $('slotWarning');
  if (!warning) return;
  const messages = [];
  const overlapping = findOverlappingSlots(draftSlots);
  if (overlapping.length) {
    messages.push(
      `Slots ${overlapping.map((i) => i + 1).join(', ')} overlap an earlier slot — the earliest one wins.`
    );
  }
  for (const gap of findSlotGaps(draftSlots)) {
    messages.push(
      `No slot covers ${minutesToTime(gap.start)}–${minutesToTime(gap.end)} — ` +
        'the first slot in the list will be used then. Add a slot or stretch one to cover it.'
    );
  }
  warning.textContent = messages.join(' ');
}

function addSlot() {
  readSlotsFromInputs();
  const last = draftSlots[draftSlots.length - 1];
  const window = newSlotWindow(last ? last.end : '08:00');
  draftSlots.push({
    id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Slot ${draftSlots.length + 1}`,
    start: window.start,
    end: window.end,
    icr: last ? last.icr : 10,
    isf: last ? last.isf : 2.5
  });
  renderSlotsEditor();
}

async function removeSlot(index) {
  readSlotsFromInputs();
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

function readCarbsFromInputs() {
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
      readCarbsFromInputs();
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
  readSlotsFromInputs();
  readCarbsFromInputs();

  const mode = $('panel24h').hidden ? 'slots' : '24h';
  const candidate = {
    targetBg: num($('setTargetBg').value),
    dia: num($('setDia').value),
    scheduleMode: mode,
    flatIcr: num($('flatIcr').value),
    flatIsf: num($('flatIsf').value),
    slots: draftSlots
  };
  // Reject and explain rather than silently clamp dose-critical numbers.
  // (migrate() still clamps old/imported data so it can load.)
  const errors = validateClinicalSettings(candidate);
  const errorBox = $('settingsError');
  if (errors.length) {
    const message = `Settings not saved: ${errors.map((e) => e.message).join('; ')}.`;
    if (errorBox) errorBox.textContent = message;
    toast(message, 'error');
    return false;
  }
  if (errorBox) errorBox.textContent = '';

  state.settings = {
    ...state.settings,
    targetBg: candidate.targetBg,
    dia: candidate.dia,
    roundStep: num($('setRoundStep').value) ?? 0.05,
    scheduleMode: mode,
    flatIcr: candidate.flatIcr ?? state.settings.flatIcr,
    flatIsf: candidate.flatIsf ?? state.settings.flatIsf,
    slots: normalizeSlots(draftSlots)
  };
  state.quickCarbs = normalizeQuickCarbs(draftCarbs);

  persist();
  renderSlotOptions();
  renderQuickCarbs();
  recalculate();
  toast('Settings saved');
  return true;
}

/* ------------------------------------------------------------------ data */

function persist() {
  if (!saveState(state)) {
    toast('Could not save — storage is full or blocked', 'error');
  }
}

function exportData() {
  const blob = new Blob([JSON.stringify(buildExport(state), null, 2)], {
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
  const incomingRows = Array.isArray(parsed?.history) ? parsed.history : [];
  const incomingDoses = incomingRows.filter((h) => h && h.type !== 'ketone').length;
  const incomingKetones = incomingRows.filter((h) => h && h.type === 'ketone').length;
  const incomingText =
    `${incomingDoses} dose${incomingDoses === 1 ? '' : 's'}` +
    (incomingKetones
      ? ` and ${incomingKetones} ketone reading${incomingKetones === 1 ? '' : 's'}`
      : '');
  const ok = await confirmAction({
    title: 'Import this backup?',
    body: `It holds ${incomingText}. Your logbook will be merged with what is already here; settings will be replaced.`,
    okLabel: 'Import'
  });
  if (!ok) return;

  const { migrate } = await import('./state.js');
  const next = migrate(parsed);
  const byId = new Map(state.history.map((h) => [h.id, h]));
  for (const h of next.history) byId.set(h.id, h);
  state.history = [...byId.values()].sort((a, b) => b.timestamp - a.timestamp);
  state.settings = next.settings;
  state.quickCarbs = next.quickCarbs;

  persist();
  renderSlotOptions();
  renderQuickCarbs();
  renderSettings();
  renderHistory();
  recalculate();
  toast('Backup imported');
}

async function clearAll() {
  const ok = await confirmAction({
    title: 'Clear everything on this device?',
    body: `${state.history.length} logbook entr${state.history.length === 1 ? 'y' : 'ies'} and all settings will be deleted. Export a backup first if you might want them back.`,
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
  readSlotsFromInputs();
  readCarbsFromInputs();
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

function stepField(inputId, direction, options) {
  const input = $(inputId);
  if (!input) return;
  input.value = String(stepInputValue(input.value, direction, options));
  recalculate();
}

function bindCalculator() {
  for (const id of ['bgInput', 'carbsInput']) {
    $(id).addEventListener('input', recalculate);
  }
  // Blank glucose steps from target; blank carbs step from 0.
  const bgStep = () => ({
    step: 0.1,
    min: LIMITS.bg.min,
    max: LIMITS.bg.max,
    blankStart: state.settings.targetBg,
    decimals: 1
  });
  const carbsStep = { step: 5, min: LIMITS.carbs.min, max: LIMITS.carbs.max, blankStart: 0, decimals: 0 };
  $('bgStepDown').addEventListener('click', () => stepField('bgInput', -1, bgStep()));
  $('bgStepUp').addEventListener('click', () => stepField('bgInput', 1, bgStep()));
  $('carbsStepDown').addEventListener('click', () => stepField('carbsInput', -1, carbsStep));
  $('carbsStepUp').addEventListener('click', () => stepField('carbsInput', 1, carbsStep));
  $('slotSelect').addEventListener('change', recalculate);
  const ketoneStep = { step: 0.1, min: 0, max: KETONE_MAX, blankStart: 0, decimals: 1 };
  $('ketoneStepDown').addEventListener('click', () => {
    const input = $('ketoneInput');
    input.value = String(stepInputValue(input.value, -1, ketoneStep));
    showFieldError('ketoneError', '');
  });
  $('ketoneStepUp').addEventListener('click', () => {
    const input = $('ketoneInput');
    input.value = String(stepInputValue(input.value, 1, ketoneStep));
    showFieldError('ketoneError', '');
  });
  $('ketoneInput').addEventListener('input', () => showFieldError('ketoneError', ''));
  $('logKetoneBtn').addEventListener('click', logKetone);
  $('ketoneGuidanceDismiss').addEventListener('click', hideKetoneGuidance);
  $('ketoneGuidanceUndo').addEventListener('click', undoLog);
  document.addEventListener('keydown', onGuidanceKeydown, true);
  $('logDoseBtn').addEventListener('click', logDose);
  $('stickyLogBtn').addEventListener('click', logDose);
  $('undoLogBtn').addEventListener('click', undoLog);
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
    readCarbsFromInputs();
    draftCarbs.push({ label: `Preset ${draftCarbs.length + 1}`, carbs: 15 });
    renderCarbsEditor();
  });
  $('resetCarbsBtn').addEventListener('click', () => {
    draftCarbs = DEFAULT_QUICK_CARBS.map((q) => ({ ...q }));
    renderCarbsEditor();
    toast('Defaults restored — remember to save');
  });
  $('slotsEditorList').addEventListener('input', warnSlotIssues);
  $('slotsEditorList').addEventListener('change', warnSlotIssues);
  $('exportBtn').addEventListener('click', exportData);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importData(file);
  });
  $('clearBtn').addEventListener('click', clearAll);
}

function bindPwa() {
  const versionEl = $('appVersion');
  if (versionEl) versionEl.textContent = `v${APP_VERSION}`;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // If a new service worker takes over mid-session, reload once so the
    // page never runs a mix of old and new code. Only when this page was
    // already controlled (i.e. it's an update, not first install).
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloading) {
        reloading = true;
        window.location.reload();
      }
    });
    window.addEventListener('load', () => {
      // updateViaCache: 'none' — always check the network for a new
      // sw.js instead of trusting the HTTP cache (which can delay
      // updates by up to a day).
      navigator.serviceWorker
        .register('sw.js', { updateViaCache: 'none' })
        .then((registration) => registration.update())
        .catch(() => {});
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
  // Re-save the migrated state straight away, so anything stripped on load
  // (e.g. a legacy account block from an older version) does not linger in
  // localStorage. Silent: a blocked store is reported on the next real save.
  saveState(state);
  applyTheme(loadTheme());
  $('themeToggle').addEventListener('click', cycleTheme);

  bindTabs();
  bindCalculator();
  bindSettings();
  bindPwa();

  renderSlotOptions();
  renderQuickCarbs();
  renderHistory();
  updateIOBDisplay();

  const initial = location.hash.slice(1);
  switchTab(TABS.includes(initial) ? initial : 'calc');

  window.addEventListener('hashchange', () => switchTab(location.hash.slice(1)));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      recalculate();
    }
  });
  // Live refresh: recalculate (not just the IOB clock) so the recommended
  // dose and active time slot stay current as IOB decays or a slot
  // boundary passes. recalculate() never rewrites glucose/carbs, and only
  // writes the actual-dose field while it is untouched, so typing is safe.
  setInterval(() => {
    if (document.visibilityState === 'visible' && currentTab === 'calc') recalculate();
  }, 30000);

}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
