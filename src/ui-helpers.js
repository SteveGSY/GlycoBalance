/**
 * Pure UI helpers for the v4.38.0 review edits: dose-log availability,
 * sync reminder/timestamp wording, log search + today summary, theme
 * and text-size preferences, install-button state, Google sign-in
 * wording, example (not your data) preview charts, example-settings
 * detection and the What's-new changelog.
 *
 * No DOM and no dose maths here — calculateBolus in calc.js remains
 * the only place a dose is worked out. These helpers only decide how
 * an already-calculated result is presented.
 */

import { dexcomComparisonFromEntry, dexcomComparisonNote } from './dexcom-accuracy.js';

const finite = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/* ------------------------------------------------- warm greeting/progress */

/**
 * Time-of-day greeting plus the meal currently being balanced.
 * No name is invented: Pipsteady has no name setting. Child mode
 * gets the same facts in warmer, simpler words. Safety states are
 * never softened by this helper — it only greets.
 */
export function warmGreeting({ date = new Date(), mealName = '', ageMode = 'adult' } = {}) {
  const hour = date instanceof Date && Number.isFinite(date.getHours()) ? date.getHours() : 12;
  const night = hour < 5 || hour >= 23;
  const part = night ? 'Night' : hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
  const meal = String(mealName || '').trim();
  // At night, do not greet a manually chosen breakfast as though it
  // were morning. The dose window itself is still named on its card.
  const balance = meal && !night && !/same ratios all day/i.test(meal)
    ? `Let's balance ${meal.toLowerCase()}.`
    : "Let's find your balance.";
  return ageMode === 'child'
    ? { title: night ? 'Still up!' : `${part}!`, sub: `${balance} Pip is with you, one step at a time.` }
    : { title: part, sub: balance };
}

/**
 * Gentle child progress: checking steps only. It never rewards a
 * glucose value or a dose, and hypo/high/ketone states get no
 * celebration wording from here.
 */
export function childProgress({ hasGlucose = false, hasCarbs = false, status = '' } = {}) {
  const steps = [
    { id: 'glucose', label: 'Glucose', done: Boolean(hasGlucose) },
    { id: 'carbs', label: 'Food carbs', done: Boolean(hasCarbs) },
    { id: 'check', label: 'Check with a grown-up', done: Boolean(hasGlucose && hasCarbs) }
  ];
  const serious = ['hypo', 'high', 'ketone'].includes(status);
  const message = serious
    ? 'Pip needs a grown-up.'
    : status === 'in-range' && hasGlucose
    ? 'Pip is steady and smiling. In target. Great checking!'
    : hasGlucose && hasCarbs
      ? 'Nearly there. Pip says check the dose with a grown-up.'
      : hasGlucose || hasCarbs
        ? 'Good start. One more box to fill.'
        : 'Start with glucose or food carbs.';
  return { steps, message, celebrate: status === 'in-range' && Boolean(hasGlucose) };
}

/* ------------------------------------------------------- dose logging */

/**
 * Whether the Log dose buttons may be used, and what the hero/sticky
 * dose areas should say. A blank calculator must never show a fake
 * "0.00 U" dose: it says what to enter instead, and logging stays
 * disabled until there is a valid dose (the calculated suggestion, or
 * an adjusted dose the user typed themselves).
 */
export function doseLogState({
  status = 'neutral',
  total = 0,
  actualUnits = null,
  hasGlucose = false,
  hasCarbs = false,
  maxUnits = 50
} = {}) {
  const actual = finite(actualUnits);
  const calculated = finite(total) ?? 0;
  const noInputs = !hasGlucose && !hasCarbs;

  if (status === 'hypo') {
    return {
      canLog: false,
      heroText: 'Treat the low first',
      stickyText: 'Treat the low first',
      reason: 'Logging is disabled while glucose is low — treat the hypo first.',
      empty: true
    };
  }
  if (status === 'blocked') {
    return {
      canLog: false,
      heroText: 'Check your inputs',
      stickyText: 'Check your inputs',
      reason: 'Logging is disabled until the highlighted inputs are fixed.',
      empty: true
    };
  }
  if (calculated > 0) {
    // Default: log the recommended Give dose. An adjusted dose is
    // optional (behind Adjust insulin dose + warning); blank means
    // recommended, a valid adjusted figure replaces it.
    const text = `${calculated.toFixed(2)} U`;
    if (actual === null) {
      return { canLog: true, heroText: text, stickyText: text, reason: '', empty: false, adjusted: false };
    }
    if (actual > 0 && actual <= maxUnits) {
      return {
        canLog: true, heroText: text, stickyText: text, reason: '', empty: false,
        adjusted: Math.abs(actual - calculated) > 0.001
      };
    }
    return {
      canLog: false,
      heroText: text,
      stickyText: text,
      reason: `Adjusted dose must be between 0 and ${maxUnits} U — or tap Use recommended dose.`,
      empty: false,
      adjusted: true
    };
  }
  if (noInputs) {
    return {
      canLog: false,
      heroText: 'No dose yet',
      stickyText: 'No dose yet',
      reason: 'Use the glucose and carbs boxes above — then you can log the dose.',
      empty: true
    };
  }
  return {
    canLog: false,
    heroText: 'No dose to log',
    stickyText: 'No dose to log',
    reason: 'No dose is calculated from these inputs. Check glucose and carbs.',
    empty: true
  };
}

/**
 * Dose-card presentation (Stephen): until glucose or carbs are
 * entered, the breakdown/ratio clutter stays hidden and the card
 * shows entered-so-far chips instead of dash rows that look like
 * fields to fill in. Once anything is entered, the breakdown
 * reveals and the chips state exactly what the dose is based on.
 */
export function doseCardState({ glucose = null, carbs = null } = {}) {
  const g = finite(glucose);
  const c = finite(carbs);
  const hasGlucose = g !== null;
  const hasCarbs = c !== null;
  return {
    hasGlucose,
    hasCarbs,
    showBreakdown: hasGlucose || hasCarbs,
    glucoseChip: hasGlucose ? `Glucose ${g.toFixed(1)} mmol/L` : 'Glucose: nothing entered yet',
    carbsChip: hasCarbs ? `Carbs ${Number.isInteger(c) ? c : c.toFixed(1)} g` : 'Carbs: nothing entered yet',
    summary: hasGlucose || hasCarbs
      ? [hasGlucose ? `Glucose ${g.toFixed(1)}` : null,
         hasCarbs ? `Carbs ${Number.isInteger(c) ? c : c.toFixed(1)}g` : null]
          .filter(Boolean).join(' · ')
      : ''
  };
}

/* ------------------------------------------------------------ syncing */

/**
 * Sharing counts as "in use" only once cloud sync is on or a share /
 * merge has actually happened. Before that, "Remember to sync"
 * reminders stay hidden — there is nobody to sync with yet.
 */
export function sharingInUse({
  cloudEnabled = false,
  lastShareAt = null,
  lastSyncAt = null,
  sharedCount = 0
} = {}) {
  return Boolean(
    cloudEnabled ||
    finite(lastShareAt) > 0 ||
    finite(lastSyncAt) > 0 ||
    (finite(sharedCount) ?? 0) > 0
  );
}

/**
 * Log reminder wording. Saved-here and not-shared-yet are kept
 * distinct: the log is always saved on this phone first; sharing is
 * the separate step that may still be owed.
 */
export function syncReminderText({
  pending = 0,
  settingsPending = false,
  cloudEnabled = false,
  lastActivityLabel = null
} = {}) {
  const count = Math.max(0, Math.floor(finite(pending) ?? 0));
  if (cloudEnabled) {
    return count > 0 || settingsPending
      ? {
          tone: 'pending',
          text: 'Saved on this phone · automatic sync is on — changes upload when connected'
        }
      : {
          tone: 'synced',
          text: `Saved on this phone and synced${lastActivityLabel ? ` · ${lastActivityLabel}` : ''}`
        };
  }
  if (count > 0) {
    return {
      tone: 'pending',
      text:
        `Saved on this phone · not shared yet — ${count} ` +
        `${count === 1 ? 'entry' : 'entries'} to share` +
        (settingsPending ? ', settings changed' : '')
    };
  }
  if (settingsPending) {
    return {
      tone: 'pending',
      text: 'Saved on this phone · settings changed, not shared yet'
    };
  }
  return {
    tone: 'synced',
    text: `Saved on this phone and shared${lastActivityLabel ? ` · ${lastActivityLabel}` : ''}`
  };
}

/** Compact "just now / 5 min ago / 15 Dec, 19:49" for the header pill. */
export function relativeSyncLabel(timestamp, now = Date.now()) {
  const at = finite(timestamp);
  if (at === null || at <= 0) return null;
  const diff = Math.max(0, now - at);
  if (diff < 60000) return 'just now';
  if (diff < 3600000) {
    const mins = Math.floor(diff / 60000);
    return `${mins} min ago`;
  }
  return formatSyncTimestamp(at);
}

/**
 * Header (first-page) family-sync status. One compact line that
 * answers "is this synced to family?" at a glance, from cloud state
 * first and WhatsApp sharing second. Tones: synced (green), pending
 * (amber), error (red), off (grey). Tapping the pill opens Sync.
 */
export function familySyncStatusText({
  cloudEnabled = false,
  cloudPending = false,
  cloudBusy = false,
  cloudError = false,
  cloudSignInNeeded = false,
  cloudChecking = false,
  online = true,
  lastSyncedAt = null,
  messagePending = 0,
  settingsPending = false,
  sharingUsed = false,
  lastShareAt = null,
  now = Date.now()
} = {}) {
  if (cloudEnabled) {
    if (cloudBusy) return { tone: 'pending', text: 'Family sync on · syncing…' };
    if (cloudChecking) return { tone: 'pending', text: 'Family sync on · checking sign-in…' };
    if (cloudError) {
      return { tone: 'error', text: 'Family sync on · needs attention — tap' };
    }
    if (cloudSignInNeeded) {
      return { tone: 'pending', text: 'Family sync on · tap Sync now to sign in again' };
    }
    if (cloudPending) {
      return {
        tone: 'pending',
        text: online
          ? 'Family sync on · waiting to sync'
          : 'Family sync on · waiting to sync (offline)'
      };
    }
    const when = relativeSyncLabel(lastSyncedAt, now);
    return when
      ? { tone: 'synced', text: `Family sync on · synced ${when}` }
      : { tone: 'pending', text: 'Family sync on · not synced yet' };
  }
  const count = Math.max(0, Math.floor(finite(messagePending) ?? 0));
  if (count > 0 || settingsPending) {
    return {
      tone: 'pending',
      text: count > 0
        ? `Not shared yet · ${count} ${count === 1 ? 'entry' : 'entries'} to share`
        : 'Not shared yet · settings changed'
    };
  }
  if (sharingUsed) {
    const when = relativeSyncLabel(lastShareAt, now);
    return {
      tone: 'synced',
      text: when ? `Shared with family · ${when}` : 'Shared with family'
    };
  }
  return { tone: 'off', text: 'This device only · family sync off' };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "15 Dec, 19:49" in local time, or null for no/invalid timestamp. */
export function formatSyncTimestamp(timestamp) {
  const at = finite(timestamp);
  if (at === null || at <= 0) return null;
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  const hh = String(when.getHours()).padStart(2, '0');
  const mm = String(when.getMinutes()).padStart(2, '0');
  return `${when.getDate()} ${MONTHS[when.getMonth()]}, ${hh}:${mm}`;
}

/** Plain "never" wording — no blank or dash where a time is expected. */
export function lastSyncLine(label, timestamp) {
  const formatted = formatSyncTimestamp(timestamp);
  return formatted ? `${label}: ${formatted}` : `${label}: never`;
}

/* ---------------------------------------------------------- log search */

function entrySearchText(entry) {
  const when = new Date(entry.timestamp);
  const bits = [
    entry.type || 'dose',
    entry.window || '',
    entry.deleted ? 'deleted' : '',
    entry.type === 'ketone' ? `ketones ${entry.ketones}` : '',
    entry.type === 'ketone-declined' ? 'ketone check declined' : '',
    finite(entry.units) !== null ? `${Number(entry.units).toFixed(2)} u units dose` : '',
    finite(entry.bg) !== null ? `bg glucose ${Number(entry.bg).toFixed(1)} mmol/l` : '',
    finite(entry.carbs) ? `${entry.carbs} g carbs` : '',
    entry.type === 'hypo-treatment' ? 'hypo treatment fast carbs' : '',
    dexcomComparisonFromEntry(entry)
      ? `dexcom accuracy finger-prick ${dexcomComparisonNote(dexcomComparisonFromEntry(entry))}`
      : '',
    Number.isNaN(when.getTime())
      ? ''
      : `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')} ` +
        `${when.getDate()} ${MONTHS[when.getMonth()]} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`
  ];
  return bits.join(' ').toLowerCase();
}

const DOSE_BANDS = {
  any: () => true,
  under1: (units) => units < 1,
  '1to5': (units) => units >= 1 && units <= 5,
  '5to10': (units) => units > 5 && units <= 10,
  over10: (units) => units > 10
};

/**
 * Filter log entries by free text, one calendar date
 * (YYYY-MM-DD, local) and/or dose band. Pure: input order preserved,
 * input array untouched.
 */
export function filterLogEntries(history, { query = '', date = '', doseBand = 'any' } = {}) {
  const rows = Array.isArray(history) ? history : [];
  const needle = String(query || '').trim().toLowerCase();
  const day = String(date || '').trim();
  const band = DOSE_BANDS[doseBand] || DOSE_BANDS.any;
  return rows.filter((entry) => {
    if (!entry || finite(entry.timestamp) === null) return false;
    if (needle && !entrySearchText(entry).includes(needle)) return false;
    if (day) {
      const when = new Date(entry.timestamp);
      const key =
        `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-` +
        `${String(when.getDate()).padStart(2, '0')}`;
      if (key !== day) return false;
    }
    if (doseBand && doseBand !== 'any') {
      const units = finite(entry.units);
      if (units === null || entry.type === 'ketone' || entry.type === 'ketone-declined') return false;
      if (!band(units)) return false;
    }
    return true;
  });
}

/** Today's doses, total units and carbs (deleted entries excluded). */
export function logTodaySummary(history, now = Date.now()) {
  const at = new Date(now);
  const start = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  const end = start + 24 * 60 * 60 * 1000;
  let doses = 0;
  let units = 0;
  let carbs = 0;
  for (const entry of Array.isArray(history) ? history : []) {
    if (!entry || entry.deleted === true) continue;
    const ts = finite(entry.timestamp);
    if (ts === null || ts < start || ts >= end) continue;
    if (entry.type === 'ketone' || entry.type === 'ketone-declined') continue;
    doses += 1;
    units += finite(entry.units) ?? 0;
    carbs += finite(entry.carbs) ?? 0;
  }
  return {
    doses,
    units: Number(units.toFixed(2)),
    carbs: Math.round(carbs)
  };
}

/* -------------------------------------------------- theme / text size */

export const THEME_PREFS = ['system', 'light', 'dark'];
export const TEXT_SIZES = ['standard', 'large', 'extra-large'];
export const TEXT_SIZE_KEY = 'glycobalance_text_size';
export const SETTINGS_CONFIRMED_KEY = 'glycobalance_settings_confirmed';

/** Stored theme: 'light'/'dark' pin it; anything else = match system. */
export function normalizeThemePref(value) {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function normalizeTextSize(value) {
  return TEXT_SIZES.includes(value) ? value : 'standard';
}

export function loadTextSize(storage = globalThis.localStorage) {
  try {
    return normalizeTextSize(storage && storage.getItem(TEXT_SIZE_KEY));
  } catch {
    return 'standard';
  }
}

export function saveTextSize(size, storage = globalThis.localStorage) {
  try {
    const normalized = normalizeTextSize(size);
    if (normalized === 'standard') storage.removeItem(TEXT_SIZE_KEY);
    else storage.setItem(TEXT_SIZE_KEY, normalized);
    return normalized;
  } catch {
    return normalizeTextSize(size);
  }
}

export function loadSettingsConfirmed(storage = globalThis.localStorage) {
  try {
    return Boolean(storage && storage.getItem(SETTINGS_CONFIRMED_KEY));
  } catch {
    return false;
  }
}

export function saveSettingsConfirmed(storage = globalThis.localStorage) {
  try {
    storage.setItem(SETTINGS_CONFIRMED_KEY, '1');
  } catch {
    /* the banner may show again; nothing else depends on it */
  }
}

/**
 * True while the clinical settings are still exactly the shipped
 * example values, so the calculator can warn that they may not be
 * the user's own until they are confirmed or edited.
 */
export function settingsLookLikeExamples(settings, defaultSlots = []) {
  if (!settings) return false;
  if (finite(settings.targetBg) !== 5.5 || finite(settings.dia) !== 4) return false;
  if ((finite(settings.targetLow) ?? 3.9) !== 3.9) return false;
  if ((finite(settings.targetHigh) ?? 10) !== 10) return false;
  if (settings.scheduleMode === '24h') {
    return finite(settings.flatIcr) === 10 && finite(settings.flatIsf) === 2.5;
  }
  const slots = Array.isArray(settings.slots) ? settings.slots : [];
  if (!defaultSlots.length || slots.length !== defaultSlots.length) return false;
  return slots.every((slot, i) => {
    const example = defaultSlots[i];
    return (
      slot.name === example.name &&
      slot.start === example.start &&
      slot.end === example.end &&
      finite(slot.icr) === example.icr &&
      finite(slot.isf) === example.isf
    );
  });
}

/* ------------------------------------------------------------- install */

/**
 * One-tap Install is offered only when the browser actually gave us
 * a beforeinstallprompt event and the app is not already installed.
 * iOS never fires that event, so it always gets instructions instead.
 */
export function installButtonState({ canPrompt = false, standalone = false, platform = 'desktop' } = {}) {
  if (standalone) return { showInstallButton: false, showInstructions: false, reason: 'installed' };
  if (canPrompt && platform !== 'ios') {
    return { showInstallButton: true, showInstructions: false, reason: 'prompt' };
  }
  return { showInstallButton: false, showInstructions: true, reason: 'instructions' };
}

/* ------------------------------------------------------ Google sign-in */

/**
 * Cancelled sign-in is not an expired session, and the wording must
 * say so plainly. Nothing here tells the user to change phone,
 * browser or network privacy settings — retrying is the only step.
 */
export function googleSignInMessage(kind) {
  switch (kind) {
    case 'popup_closed':
    case 'access_denied':
    case 'cancelled':
      return 'Google sign-in was cancelled, so nothing was changed. Tap Sync now and sign in when you are ready.';
    case 'expired':
    case 'invalid_grant':
      return 'Your Google sign-in session has expired. Tap Sync now and sign in again — your log on this phone is safe.';
    case 'popup_failed_to_open':
      return 'The Google sign-in window could not open. Tap Sync now to try again.';
    default:
      return 'Google sign-in did not finish. Tap Sync now and try again — your log on this phone is safe.';
  }
}

/* ----------------------------------------------------- example previews */

/**
 * Static sample chart for empty Data/Insights states. It is labelled
 * EXAMPLE in the drawing itself so it can never be mistaken for the
 * user's own readings, and it uses no stored data at all.
 */
export function exampleChartSvg(kind = 'data') {
  const title = kind === 'insights' ? 'Example daily profile' : 'Example glucose chart';
  return (
    `<svg viewBox="0 0 320 170" role="img" aria-label="${title} — example only, not your data">` +
    '<rect x="34" y="34" width="272" height="72" class="example-band"></rect>' +
    '<line x1="34" x2="306" y1="106" y2="106" class="example-hypo"></line>' +
    '<path d="M34 96 C70 60 96 118 128 78 C160 40 188 92 220 66 C252 42 282 74 306 58" class="example-line"></path>' +
    '<text x="30" y="24" class="example-label">EXAMPLE</text>' +
    '<text x="306" y="24" text-anchor="end" class="example-sub">not your data</text>' +
    '<text x="30" y="52" text-anchor="end" class="example-axis">10.0</text>' +
    '<text x="30" y="110" text-anchor="end" class="example-axis">3.9</text>' +
    '<text x="34" y="150" class="example-axis">00:00</text>' +
    '<text x="170" y="150" text-anchor="middle" class="example-axis">12:00</text>' +
    '<text x="306" y="150" text-anchor="end" class="example-axis">24:00</text>' +
    '</svg>'
  );
}

/* ------------------------------------------------------- update & sync */

/**
 * Stephen, 15 Dec 2026: "force user to sync after an update so the
 * update button does it all". Best version: when family cloud sync
 * is on, the update button signs in (popup allowed from that tap),
 * syncs, then updates. Sync failure/offline never traps the user
 * on the old version — update proceeds, changes stay queued, and
 * after reload the Sign in & sync card shows immediately.
 */
export function updateFlowPlan({ cloudEnabled = false, online = true } = {}) {
  if (!cloudEnabled) return { label: 'Update now', syncFirst: false, warnQueued: false };
  return {
    label: 'Update & sync',
    syncFirst: true,
    warnQueued: !online,
    note: online
      ? 'Signs in if needed, syncs family changes, then updates.'
      : 'Offline: updates now; family changes stay queued safely and sync after sign-in.'
  };
}

/* ------------------------------------------------------------ changelog */

/** What's-new entries, newest first. The update banner shows the
 * entry matching the version on offer (or the newest older entry). */
export const CHANGELOG = [
  {
    version: '4.89.2',
    summary: 'The Data glucose chart scrub indicator line and dot now show clearly on the selected reading while you drag, like the typical day pattern chart. The nearby insulin or carbs note underneath sits on its own line. Dose maths unchanged.'
  },
  {
    version: '4.89.1',
    summary: 'The Data glucose chart scrub now shows its indicator line and dot on the selected reading, like the typical day pattern chart. Day by day and patterns by time no longer show a scrub line or dot — tap or move across them for the readout underneath. Opening Data or Insights now refreshes Dexcom history first. Dose maths unchanged.'
  },
  {
    version: '4.89.0',
    summary: 'Every chart now scrubs with a line and dot following your finger or mouse: Data, typical day, day by day, daily overlay, patterns by time (heatmap), and insulin on board. Layout hierarchy and desktop calculator tidied, stricter browser security policy, and family sync retries safely if another phone writes at the same moment. Dose maths unchanged.'
  },
  {
    version: '4.88.0',
    summary: 'Safety first: stale or future-dated Dexcom glucose, implausible settings or a future-dated logged dose now suppress the dose suggestion instead of guessing — get a fresh reading or finger-prick. Family sync behind still warns to check nobody else has just dosed. Dose maths for valid fresh inputs unchanged.'
  },
  {
    version: '4.86.2',
    summary: 'The Data glucose chart now scrubs like Insights: a solid bar and dot follow your finger or mouse smoothly across the chart, with the time, glucose, trend and nearby insulin or carbs underneath. Dose maths unchanged.'
  },
  {
    version: '4.86.1',
    summary: 'The School / carer button now says what it is for: a read-only summary to show school or a carer, which cannot change doses. Dose maths unchanged.'
  },
  {
    version: '4.86.0',
    summary: 'Family view on Calc: clear fresh/stale glucose and family-sync status, last-24-hours hypo/ketone/high counts, and a read-only School / carer view. New About landing page plus Safety and Security notes. Dose maths unchanged.'
  },
  {
    version: '4.85.0',
    summary: 'Insights now has its own “How are your meal ratios working?” card. Each meal ratio gets a plain verdict (working well, often still high, often low after, mixed, or no clear pattern), the numbers behind it, and a cautious suggestion to discuss. It always says to check with your diabetes team before changing any ratio, and Pipsteady never changes ratios by itself. Sync, once already set up, is now simple points instead of long text. Dose maths unchanged.'
  },
  {
    version: '4.85.0',
    summary: 'Calc is tidier with less scrolling: the meal buttons are now your Favourite meals (rename them in Settings), the separate favourites section is gone, Repeat last meal sits in the same row, and the + Log button is smaller and hides on Calc where it is not needed. Dose maths unchanged.'
  },
  {
    version: '4.83.1',
    summary: 'Latest glucose and Last dose now sit neatly inside their boxes on phones and desktop, in both light and dark themes. Dose maths unchanged.'
  },
  {
    version: '4.83.0',
    summary:
      'Simpler and more informative: a big + Log button is always in reach, a Today quick-view card shows time in range, hypos, last dose and latest glucose, favourite meals and Repeat last meal set carbs in one tap, and the Log tab can make a clinic report to print or save as PDF. Favourite meals stay on this phone only. Dose maths unchanged.'
  },
  {
    version: '4.82.0',
    summary:
      'The Home Screen install message no longer takes over Sync in a browser. Syncing works in the browser copy, sign-in buttons are never switched off by the message, and the notice is shown once in that browser copy. If you keep seeing it in another browser or after clearing site data, install Pipsteady to the Home Screen and open it from there to stop seeing it. Dose maths unchanged.'
  },
  {
    version: '4.81.1',
    summary:
      'Sensor changes now read properly in the log and shares: “New Dexcom sensor fitted.” If Dexcom keeps refusing the sign-in, Pipsteady now prompts you to check your login details are correct and pauses automatic retries for 15 minutes so the account does not lock. Dose maths unchanged.'
  },
  {
    version: '4.81.0',
    summary:
      'Google Drive setup now asks first: do you already have a Pipsteady Google sync account? Yes restores your settings, log and Dexcom login from your existing account — made for a new phone or after deleting the app. No sets up a new family sync for the first time. Only the route you pick is shown, so nobody starts a second family by mistake. Dose maths unchanged.'
  },
  {
    version: '4.80.0',
    summary:
      'Setup step 3 is no longer a dead end: example insulin numbers are filled in ready to check or change, any problem is explained on that same step with the box highlighted, Continue stays pinned at the bottom, and in meal-times setup Continue moves through each meal. Dose maths unchanged.'
  },
  {
    version: '4.79.0',
    summary:
      'PINs are now for Child mode only. Parent and adult phones no longer need a PIN for Settings, Sync or deleting, unless adult PIN protection is switched on in Settings. When a PIN is needed, a tidy in-app number keypad replaces the text box, so iPhone password fill should not appear. Dose maths unchanged.'
  },
  {
    version: '4.78.0',
    summary:
      'Ketone prompt is calmer over 14 mmol/L: a falling or just-after-eating reading now gets a gentle optional check and does not block logging, with advice to recheck and check ketones if not dropping or still over 14 after about 2 hours. The full check stays when glucose is not dropping, has stayed high, or sick-day mode is on, and feeling unwell always means check now. Dose maths unchanged.'
  },
  {
    version: '4.77.0',
    summary:
      'Balance your meal is much more compact on desktop and phones: tighter spacing, slimmer meal-time line and dose card, and no repeated help lines. Same controls and touch targets. The self-levelling check wording was also checked against NHS and Dexcom trend guidance: fresh readings only, rapid falls flagged, no prediction promised. Dose maths unchanged.'
  },
  {
    version: '4.76.0',
    summary:
      'Patterns by time colours are now clearly distinct: red for low, green for good, blue for in range, orange for high, purple for very high, and striped grey for not enough data. The key matches the chart. Dose maths unchanged.'
  },
  {
    version: '4.75.0',
    summary:
      'Before a dose is logged, Pipsteady now explains when Dexcom trend and recent logs suggest glucose may level out by itself: falling with insulin still active, rising after recent carbs, or in range and falling with insulin on board. It is a check only, never blocks logging, and dose maths is unchanged.'
  },
  {
    version: '4.74.0',
    summary:
      'Every chart can now be scrubbed with a finger or mouse: Data, typical day, day by day, daily overlay, patterns by time and insulin on board all show the value at that point. Patterns by time has a clear colour key and tidier headings. Glucose summary is shorter. The finger-prick versus Dexcom accuracy cards are gone from Data and Insights; the comparison still shows on Calc and in the Log. Insights now checks meal patterns by meal time and flags repeated highs or lows worth discussing with your diabetes team; it never changes ratios. On Sync, sharing settings are at the top and data safety and disclaimer are below them. Dose maths unchanged.'
  },
  {
    version: '4.73.0',
    summary:
      'Settings is simpler and less cluttered. The duplicated Frequent list and the emoji icons are gone. Settings are now in plain groups, Insulin and meals, Glucose sensor, Look, child mode and safety, Sharing and backup, and About Pipsteady, with each row saying in plain words what it changes. Only the main family owner sees or can use passphrase change, passphrase reset and sharing controls; other family accounts do not. The Data glucose chart is interactive: drag a finger or mouse across it to see time, glucose, trend, nearby insulin or carbs, and no-data gaps. Desktop cards now sit on one centred grid with aligned edges on every tab. Dose maths unchanged.'
  },
  {
    version: '4.72.0',
    summary:
      'Desktop Balance your meal is tidier and shorter: glucose and carbs sit in two even bordered halves, inputs are capped instead of stretched, quick carbs fill their row with no empty cell, Clear is a quiet button, and Data, Insights, Sync and Settings use the desktop width two cards across. On phones the Auto meal line is shorter so it wraps to two lines at most. Dose maths unchanged.'
  },
  {
    version: '4.71.0',
    summary:
      'Calc home is simpler: meal-time selection icons are gone. One Auto line shows the meal time from your Settings, its times and the carb ratio used, and the check before logging a dose shows that same time slot and carb ratio. Change meal times and ratios in Settings. Dose maths unchanged.'
  },
  {
    version: '4.70.0',
    summary:
      'Desktop now looks like a proper centred webpage, with its own wider layout and top menu, while phones keep the compact bottom-menu layout. Invite a family member only shows once this device has joined as the file owner, never before an invite is accepted. Sync now explains clearly when no credentials are asked because this device already joined and remembers the passphrase key, or the browser was already signed in to Google, and that a fresh join still needs Google sign-in, the family passphrase and a preview check. Dose maths unchanged.'
  },
  {
    version: '4.69.0',
    summary:
      'Setup is now four short steps: sharing, who it is for, insulin numbers, then check and finish. Pick Google, WhatsApp or this phone only and only that way is shown; the other way stays as a backup in Settings. Google and passphrase boxes are clearly labelled, with one clear next tap and no dead ends. Dose maths unchanged.'
  },
  {
    version: '4.68.1',
    summary:
      'Light theme toned down again to deeper muted cream so it is easier on the eyes. The bottom menu now sits flush with only the phone safe area under it, the greeting clears the status bar, and the insulin on board card is compact when nothing is active. Dose maths unchanged.'
  },
  {
    version: '4.68.0',
    summary:
      'Google family sharing is simpler: one encrypted file, not two. Log, settings and glucose history now travel together in a single fixed-name file, Pipsteady family sync, so inviting family shares one file and joining picks one file. Older families keep working: the old separate glucose file is folded into the combined file on sync and kept updated for older phones during the changeover. Old invite links still work. Dose maths unchanged.'
  },
  {
    version: '4.67.0',
    summary:
      'Compact exercise mode alongside period and sick-day modes, private to this phone. Switch it on only if you want it, then turn it on for activity. Alternative target, range, carb ratio and correction boxes start blank, so usual settings apply until you enter values agreed with your diabetes team. Exercise mode shows hypo checks for before, during and after activity, including delayed lows, and tags log entries on this phone only. Tags and notes are never shared, synced or backed up. Dose maths unchanged.'
  },
  {
    version: '4.66.0',
    summary:
      'Optional period and sick-day modes, private to this phone. Switch each on only if you want it, then turn it on when it applies. Alternative target, range, carb ratio and correction ratio boxes start blank, so usual settings apply until you enter values agreed with your diabetes team. Pipsteady never suggests values, switches a mode on, or changes a dose by itself. Sick-day mode shows ketone, fluids and recheck checks and when to get urgent help. Log tags and notes for these modes stay on this phone only and are never shared, synced or backed up. Dose maths unchanged.'
  },
  {
    version: '4.65.0',
    summary:
      'Your target range, between two numbers. Dose settings now has Target range low and high, for example 4.5 to 7.5, instead of only the broad 3.9 to 10.0. The range sets the colours, wording and balance band; corrections still aim at the single target glucose, so dose maths is unchanged. Light theme is toned down to deeper warm cream so it is not so bright on the eyes, with readable contrast checked. Entering Settings asks for the PIN once; setting or changing a PIN asks twice so both entries match. Family phones should update before sharing settings with a target range. Dose maths unchanged.'
  },
  {
    version: '4.64.1',
    summary:
      'Compact readable phone pass. The Dexcom difference pop-up no longer shows pale text on horrible yellow when the phone theme is dark: every coloured surface carries readable dark or pale ink with strong contrast. Cards, headings and buttons are slimmer and less bulky, while touch targets stay at least 44px. Small 320px and 360px phones get tighter padding and no sideways overflow. Dose maths unchanged.'
  },
  {
    version: '4.64.0',
    summary:
      'Forgot the family passphrase? There is no back door, and nobody can unlock the old cloud copy without it. Sync now has a clear reset: from a phone that has the log and settings, choose a new passphrase and the cloud copy starts again from that phone. Nothing on any phone is deleted. The owner re-locks the same shared files so sharing stays in place; family phones disconnect and join again with the new passphrase. Mistyped or forgotten PIN? PIN setup now asks twice with a Show PIN option, and Forgot PIN resets it without losing log or settings after a grown-up check: Google sign-in, family passphrase, Dexcom password, or a one-time recovery code from Stephen that works once on that phone copy only. Dose maths unchanged.'
  },
  {
    version: '4.63.1',
    summary:
      'Calc contrast and alignment tidy-up from a phone screenshot. Child checking steps are now a tidy grid with readable text in light and dark, never white on cream. The status banner lines its icon and text up properly, with short sentences instead of dashes landing at the start of a line. After 11pm and before 5am Pip says Still up instead of Morning, and the duplicate clock has gone from the header because the phone already shows the time. Checked every tab in light and dark at phone width. Dose maths unchanged.'
  },
  {
    version: '4.63.0',
    summary:
      'How safe is your data? A plain-English checklist now sits at the top of the Sync tab, in Settings About, on the privacy page and in the README. No Pipsteady server, data on your phone first, family sync locked in the family owner Google Drive, only the sync files, Dexcom protected, no tracking or adverts or selling, delete controls explained, and UK GDPR in plain English on the privacy page. Joining family sync on another phone is clearer too: no Google search prefilter hiding shared files, the signed-in account is named, an empty No documents picker explains the account check, recovery buttons offer try again, a different Google account or an invite code, and a Stuck button closes the Google picker if Cancel does nothing. Dose maths unchanged.'
  },
  {
    version: '4.62.3',
    summary:
      'Header tidy-up: the clock now sits bigger beside Steady days together instead of squeezing in before the sync bubble, and the family sync and update bubbles stack in tidy left-aligned rows. Dose maths unchanged.'
  },
  {
    version: '4.62.2',
    summary:
      'First setup and reinstall setup now put Restore from family sync / share in a prominent card at the very top, before the setup questions, so it cannot be missed by scrolling. Restoring saved settings still skips ratio setup. Dose maths unchanged.'
  },
  {
    version: '4.62.1',
    summary:
      'Reading tidy-up: bold lead-ins such as Observations, not advice now sit on their own heading line with the paragraph underneath. Similar notes across Calc, Data, Insights, Sync and Settings were rewritten in short sentences, so dashes no longer land awkwardly at the start of a line. Dose maths unchanged.'
  },
  {
    version: '4.62.0',
    summary:
      'Polish pass on every page: text no longer sits right against the left edge of cards on Sync, Insights, Log, Data and Settings. Every card, nested panel, stat tile, table, chart and log row now has the same comfortable padding inside its rounded corners, headings and buttons line up consistently, and link rows use the warm app colour instead of stray blue. Checked in light and dark, narrow phones, child mode and extra-large text. Dose maths unchanged.'
  },
  {
    version: '4.61.3',
    summary:
      'Quick carbs are smaller and tighter on Calc — three compact boxes across instead of big two-column buttons, so they take much less room. They stay fully customisable in Settings, tap targets stay at least 44px, and child mode and extra-large text keep bigger two-across boxes. Dose maths unchanged.'
  },
  {
    version: '4.61.2',
    summary:
      'Calc order tidied: carbohydrates now sit directly under blood glucose, so the two numbers you type are together, and meal time is a compact strip of smaller tiles below instead of a big card overpowering the rest. Dexcom is pulled automatically every time the app opens or comes back to the front, so the reading and trend arrow under the glucose box stay current; if you are offline it fails calmly and never blocks manual entry. Dose maths unchanged.'
  },
  {
    version: '4.61.1',
    summary:
      'Dose card tidy-up: quick-carb buttons are now an even two-column grid with matching sizes, the big Give dose and breakdown use the normal readable app font instead of spaced mono numbers, and entered glucose/carbs sit as two even boxes. Text reads from the left, buttons and the dose stay centred, matching the warmer cards on the rest of the app. The Dexcom difference check is now a dismissible pop-up with a simple verdict using the Dexcom 20/20 reliable range (within 20% at or above 3.9 mmol/L, within 1.1 mmol/L below), about 4 minutes average sensor lag, and best compared when the arrow is steady; the latest Dexcom reading, arrow and age always show under the glucose box when connected. Insulin on board is a compact card at the top of Calc with a small chart of units fading over the action time to the gone time, and it is not sticky. Dose maths unchanged.'
  },
  {
    version: '4.61.0',
    summary:
      'Calc tidy-up: the stray green line at the corner of the Insulin on board box and the green edge over the dose card are gone, Calc cards have proper padding inside their rounded corners again, and Get from Dexcom is bolder and sits directly under the glucose reading box where you need it, and every manual reading now shows the difference from the latest Dexcom reading straight away. Severity is calmer and consistent: in range (3.9–10.0) stays mint with a gentle note even a bit over target, over 10.0 is amber, and serious red is only for hypo and over-14 ketone checks — banner, Pip and balance band always agree. Buttons are centred, text reads from the left, and the dose and Pip sit centred. Dose maths unchanged.'
  },
  {
    version: '4.60.0',
    summary:
      'Pip the balance-line walker: mint dot with a little antenna bobble, feet and cheeks, balancing on the steady line. In range Pip has a relaxed normal pose with arms down and a gentle sway; when high, and for serious low/high/ketone, both arms go up waving for attention, softer red and concerned — serious, never angry. In the hypo card Pip still sips a glucose drink. Warmer cards on every screen — soft peach, mint and lavender gradients, rounder corners, less medical — with safety banners, contrast and dose maths unchanged. Reduced-motion settings still turn Pip animation off. In the browser copy, Sync now starts with a big clear card telling you to add Pipsteady to the Home Screen first, with plain steps, before any sign-in, and sign-in buttons stay off until you tick that you understand the browser copy is separate (with an Install button on Android where available) — so nobody signs in in Safari and then has to do it all again in the app. The blue box that stayed around the Log screen after deleting an entry is gone — focus is a warm mint ring on controls only, never a box around a whole screen, on every tab.'
  },
  {
    version: '4.59.0',
    summary:
      'Pip is bigger and livelier, with a squeaky voice when you tap Hear Pip. The dose card edge and shadow line up properly. Adding a check-again reminder is now one tap — it adds the reminder straight away with no extra questions below. Child screens are easier to read: one clear heading, short lines, no repeated messages, and a tidier checklist. Dose maths unchanged.'
  },
  {
    version: '4.58.0',
    summary:
      'Pipsteady — steady days together. The app and its little balance-line character Pip have new names; your settings, log, sign-ins, family sync files, invite links and old family shares all keep working exactly as before, with nothing to set up again. The Log is tidier: stat tiles no longer clip, Date and Dose filters sit side by side without overlapping, log entries use normal readable text, and Delete buttons are a sensible size. Deleting hypo treatments, doses and ketone entries with the PIN works again in Adult and Child mode, the Show Pip in Adult mode switch works, Settings sections open at the top, and PIN boxes are marked as non-credential fields so iPhone should not ask to save them as website passwords. Dose maths unchanged.'
  },
  {
    version: '4.57.0',
    summary:
      'Easier Settings: a home menu with grouped rows (icon, plain summary with current values, chevron), Frequent at the top and Delete data at the bottom, search settings, and one section screen at a time with a back button — no sideways scrolling. Child parent-PIN gating is unchanged. Dot can now be switched on in Adult mode too (off by default for adults, always on for children, per phone, subtler expressions, serious low/high/ketone still clear). Every delete, clear, reset, disconnect, forget and backup-import action now needs a fresh PIN or biometric check first, adult and child — if no PIN is set, one must be set before anything can be deleted — followed by a plain confirm of the consequences. Dose maths unchanged.'
  },
  {
    version: '4.56.0',
    summary:
      'Warmer, less-medical look: sunrise paper in light mode and warm ink in dark mode, a time-of-day greeting with the meal you are balancing, rounder cards and pill Log dose, and meal tiles on Calc. Meal icons are chosen in Settings only (18 food and drink icons, including custom meals), then follow Calc and the log; they persist and travel in family cloud/message settings with the usual tick-box review — update family phones first, as older versions may reject the new settings. Child mode is brighter and friendlier, with bigger meal icons, simple checking steps, gentle tap feedback and steady encouragement only when glucose is in target or checking is complete. Dot, the little balance-line character, gently bobs, blinks, waves and settles, and wiggles when tapped; for low, high or ketone readings Dot turns softer red, waves both arms and says “Hey — you need to tell a grown-up”, with an optional grown-up tap-to-call contact kept on this phone only. In the hypo card Dot sips a glucose drink — fast carbs to bring glucose up, never an insulin pen — beside a big “I took my 15g fast carbs” button that logs the treatment and starts the countdown, with the grown-up contact still visible. When glucose is high, Dot is up on steps with a simple bring-it-back-down routine — tell a grown-up, check the dose together with no extra insulin, drink water, ketone check if the app asks over 14, wait and check again — and Dot steps down to the balance line as steps are ticked. A persistent 15-minute check-again reminder can start from the routine or a high dose log, with Dot voice only when the speaker is tapped (Settings toggle, never autoplay), vibration and notification only if already allowed, plus opt-in notifications. Outside the app there is no guarantee without a server — especially on iPhone — so Add reminder to Calendar (.ics alarm) is the reliable route for high and hypo rechecks; the app cannot directly create a Clock alarm/timer. Reduced-motion settings turn Dot animation off. Hypo, high and ketone safety screens stay prominent and are never gamified; dose maths and parent PIN are unchanged.'
  },
  {
    version: '4.55.0',
    summary:
      'Browser and Home Screen app copies are now explained plainly in setup, Sync and Settings: they keep separate settings, log and sign-ins, so add to the Home Screen first and set up/sign in there. Removing and re-adding the app can ask for Google sign-in again — that is normal — and joining family sync or importing a share/backup now restores settings without running ratio setup again when the restored clinical settings are accepted (the disclaimer is still acknowledged on a new copy). Dexcom stays logged in after connecting, shows a ticked persistent checkmark with “Logged in and syncing” and last reading/status, and hides the username/password fields until Change account. Family passphrase and parent PIN boxes are masked non-credential fields with Show/Hide for the passphrase, so iPhone should not ask to save them as website passwords.'
  },
  {
    version: '4.54.0',
    summary:
      'Google sync sign-in calmer: opening the app now quietly checks sign-in first (bubble says checking, not sign in again), retries quiet re-sign-in, remembers your Google account as a hint to skip account choice, renews earlier while open, and your first tap anywhere helps the quiet check. Tapping the sync bubble when sign-in is needed signs in and syncs in one go. Sync tab shows a plain sync check line. Google passes still last about an hour with no server, so after longer away one tap may still be needed.'
  },
  {
    version: '4.53.0',
    summary:
      'New balance-line look, part 3: Data, Insights, Log, Sync and Settings now match Calc, empty screens carry the balance line, the app icon is the line and dot, and wide screens get a proper brand side panel instead of empty space. Doses, safety wording and sync are unchanged.'
  },
  {
    version: '4.52.0',
    summary:
      'New balance-line look, part 2: the Calc page now shows your glucose as a dot settling on the balance band, the dose is a big ink poster with its working underneath, and inputs sit in tidy editorial rows. Steady, a bit high, nothing on board — plainer words, same safety wording and dose maths.'
  },
  {
    version: '4.51.0',
    summary:
      'New balance-line look, part 1: paper and ink-teal colours with one mint accent, lowercase glyco balance wordmark with the balance line and dot, and calm monochrome tabs. Nothing about doses, safety wording or sync has changed.'
  },
  {
    version: '4.50.0',
    summary:
      'Finger-prick vs Dexcom accuracy: typing a manual glucose compares it with Dexcom, ' +
      'with difference, Dexcom time/age and a rough 5–15 minute lag verdict — Close enough, ' +
      'Difference explained by lag, or Bigger than lag explains (check sensor). Your finger-prick ' +
      'always overrides Dexcom for the dose and logging is never blocked. Logged checks keep the ' +
      'note in the Log and build an accuracy history on Data and Insights. Get from Dexcom alone ' +
      'is taken as-is with no comparison forced; editing that value switches to manual and compares ' +
      'against the original Dexcom reading.'
  },
  {
    version: '4.49.0',
    summary:
      'Clear glucose + carbs now just clears the boxes, without jumping ' +
      'focus back in or popping the keyboard up. Opening sync is calmer: ' +
      'no sign-in window or status flicker on open. A new clickable update ' +
      'pill beside family sync shows Checking, Up to date, or Update ' +
      'available — tap it to check, or to update when one is ready.'
  },
  {
    version: '4.48.1',
    summary:
      'The hypo treatment box now stays hidden until glucose is below 3.9 mmol/L ' +
      '(a hypo), so it is not in the way the rest of the time. Once treatment is ' +
      'logged it stays showing for the 15-minute countdown and recheck prompt, ' +
      'then hides again after you dismiss it and glucose is back in range.'
  },
  {
    version: '4.48.0',
    summary:
      'New hypo treatment box: one tap logs a fixed 15g of fast carbs (never dosed for) ' +
      'and starts a 15-minute countdown to check glucose again. The timer stays if you ' +
      'switch tabs or reopen the app, then prompts you to recheck or repeat treatment if still low.'
  },
  {
    version: '4.47.1',
    summary:
      'Bottom tab buttons now stay inside the screen edge, including Settings. ' +
      'The dose-actually-taken box is gone: Log dose uses the recommended dose, ' +
      'with an Adjust insulin dose option and warning if you need to change it.'
  },
  {
    version: '4.47.0',
    summary:
      'Optional biometric parent unlock: in Child mode Settings and Sync can unlock with Face ID or fingerprint where the phone supports it. The parent PIN always works as a fallback, and biometric data never leaves the phone.'
  },
  {
    version: '4.46.0',
    summary:
      'Clearer dose card: it now says Entered glucose and carbs and No dose yet, so the summary does not look like more boxes to fill in. Settings sections are grouped as Doses, Display, Sharing and data, and About. Insights headings use plainer words first.'
  },
  {
    version: '4.45.2',
    summary:
      'The app version now shows in small text at the bottom of ' +
      'the home (Calc) page, so you can check it at a glance. ' +
      'Tap it for Settings About and updates.'
  },
  {
    version: '4.45.1',
    summary:
      'Tester tidy-up: one name for everything (meal time, Log, ' +
      'Same ratios all day, Match my phone, backup file), plain ' +
      'Data/Insights headings, finger-prick/sensor words, no ' +
      'mouse-wheel dose changes, clearer placeholders and layout.'
  },
  {
    version: '4.44.0',
    summary:
      'Safer for children: hypo treatment is separate and never ' +
      'dosed for, parent PIN gates Settings/Sync in Child mode, ' +
      'dose shows Give rounded to your pen/pump with worked-out ' +
      'dose smaller, date of birth offers adult wording at 13/18, ' +
      'and logging asks Have you given it?'
  },
  {
    version: '4.43.0',
    summary:
      'Who uses this phone? Choose Adult (18+) standard words or ' +
      'Child (under 18) plain simple words in setup or Settings. ' +
      'Child safety screens start with Tell a grown-up now. The ' +
      'choice stays on this phone and does not sync to family.'
  },
  {
    version: '4.42.4',
    summary:
      'Dose card is clearer: before you enter anything it shows ' +
      'simple Glucose/Carbs chips instead of dash rows that looked ' +
      'like fields to fill in. Once entered, the breakdown appears ' +
      'and the card states exactly what the dose is based on.'
  },
  {
    version: '4.42.3',
    summary:
      'Invite instructions redesigned: three clear numbered steps ' +
      'with the email, QR code and passphrase note each under its ' +
      'own step, and step 1 ticks when sharing succeeds.'
  },
  {
    version: '4.42.2',
    summary:
      'Subtle colour accents: each tab icon has its own soft colour, ' +
      'gentle tints on key cards and charts, and a fresher header. ' +
      'Status, selected and danger colours keep their exact meaning.'
  },
  {
    version: '4.42.1',
    summary:
      'Sync page spacing tidy: the Change family passphrase and ' +
      'Disconnect buttons no longer touch the invite card above ' +
      'them, with clear gaps through the whole Sync button stack. ' +
      'A discreet return-to-top button appears on long pages, ' +
      'especially Settings.'
  },
  {
    version: '4.42.0',
    summary:
      'Family sync now syncs at every app open, every return to the ' +
      'app, back online and after every update. Google sign-in is ' +
      'remembered on your phone until it expires (about an hour), so ' +
      'reopening the app syncs straight away instead of asking you ' +
      'to sign in again. After longer away, one tap on Sign in & ' +
      'sync now reconnects — no red errors.'
  },
  {
    version: '4.41.3',
    summary:
      'Double-tap zoom is off, so tapping buttons quickly no longer ' +
      'zooms the app in by accident. Pinch zoom still works if you ' +
      'want a closer look at a chart. When family sync is set up, ' +
      'Sync now sits at the top of the Sync page, and the Settings ' +
      'menu shows every section at once — no sideways scrolling.'
  },
  {
    version: '4.41.1',
    summary:
      'Update & sync: when family sync is on, the update button signs ' +
      'you in if needed, syncs, then updates — one tap does it all. If ' +
      'sync cannot finish, the update still happens and a clear Sign in ' +
      '& sync button is waiting after it.'
  },
  {
    version: '4.41.0',
    summary:
      'Dark and light tidy-up across every tab, plus calmer family sync: ' +
      'automatic sync never opens a sign-in window by itself — after an ' +
      'update it simply says tap Sync now to sign in again, with no red ' +
      'error. Example-settings warnings, clearer buttons and selected ' +
      'states, tidier empty screens and header.'
  },
  {
    version: '4.40.1',
    summary:
      'Dark-mode tab bar halo fixed: the selected tab pill no longer has ' +
      'the dark inset strip that made its top border look detached.'
  },
  {
    version: '4.40.0',
    summary:
      'Family invite link and QR code: share the sync files by email from ' +
      'inside the app, then send the invite or let family scan the QR code — ' +
      'joining shows exactly the family files for one Select tap. The header ' +
      'now shows family sync state at a glance. Dexcom login is always in ' +
      'encrypted cloud sync (no tick box), and only the main account can unlink it.'
  },
  {
    version: '4.39.0',
    summary:
      'Joining family sync is foolproof: Pipsteady checks for existing ' +
      'sync files after sign-in and joins those instead of starting new, ' +
      'and the Google file picker can no longer leave the app ghosted over. ' +
      'The floating dose bar is removed for a neater one-screen calculator; Log dose is big in the dose card and always answers a tap.'
  },
  {
    version: '4.38.1',
    summary:
      'Phone layout fix: the app header now sits clear of the iPhone ' +
      'status bar (time and battery), and the bottom tab buttons are ' +
      'evenly aligned.'
  },
  {
    version: '4.38.0',
    summary:
      'Sync fix, clearer sync choices and timestamps, bottom tab bar on phones, ' +
      'larger-text and theme options, log search with a today summary, tidy empty ' +
      'states with labelled example charts, and persistent error messages.'
  }
];

export function changelogEntryFor(version, changelog = CHANGELOG) {
  const wanted = String(version || '').replace(/^v/, '');
  return (
    changelog.find((entry) => entry.version === wanted) ||
    changelog[0] ||
    null
  );
}

export function whatsNewText(version, changelog = CHANGELOG) {
  const entry = changelogEntryFor(version, changelog);
  if (!entry) return '';
  return `What's new in v${entry.version}: ${entry.summary}`;
}
