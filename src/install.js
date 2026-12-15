/**
 * Install guidance, monthly install reminder and version-update
 * decisions. Pure: no DOM, no storage — ui.js gathers the signals
 * (user agent, display mode, timestamps) and paints what this returns,
 * state.js persists the flags.
 *
 * There is no server behind any of this: install state lives in local
 * storage on the device, and the version check fetches the static
 * version.json from the same origin that served the app.
 */

/** Offer install instructions again at most once every 30 days. */
export const INSTALL_REMINDER_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;

/** Dismissing the update banner snoozes it for a day. */
export const UPDATE_SNOOZE_MS = 24 * 60 * 60 * 1000;

/** How often an open app re-checks version.json. */
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

/**
 * True when running as an installed app: the standard
 * display-mode: standalone media query, or iOS Safari's legacy
 * navigator.standalone flag.
 */
export function isStandaloneDisplay({ displayModeStandalone = false, navigatorStandalone = false } = {}) {
  return displayModeStandalone === true || navigatorStandalone === true;
}

/**
 * Which install instructions to show. iPadOS Safari reports a Macintosh
 * user agent, so a touch-capable "Mac" is treated as iOS.
 * @returns {'ios'|'android'|'desktop'}
 */
export function detectInstallPlatform({ userAgent = '', maxTouchPoints = 0 } = {}) {
  const ua = String(userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Macintosh/i.test(ua) && Number(maxTouchPoints) > 1) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Platform-specific install steps. `canPrompt` means the browser gave
 * us a beforeinstallprompt event, so a real Install button can be
 * offered instead of menu steps.
 */
export function installInstructions(platform, { canPrompt = false } = {}) {
  if (platform === 'ios') {
    return {
      title: 'Install GlycoBalance on your Home Screen',
      steps: [
        'Open this page in Safari (installing only works from Safari on iPhone and iPad).',
        'Tap the Share button at the bottom of Safari.',
        'Scroll down and tap “Add to Home Screen”.',
        'Tap “Add” — GlycoBalance appears as an app on your Home Screen.'
      ],
      note: 'Then open GlycoBalance from its Home Screen icon. It runs full-screen and works offline.'
    };
  }
  if (platform === 'android') {
    return {
      title: 'Install GlycoBalance as an app',
      steps: canPrompt
        ? ['Tap the Install button below.', 'Confirm “Install” when Android asks.']
        : [
            'Tap the ⋮ menu in Chrome.',
            'Tap “Install app” (or “Add to Home screen”).',
            'Confirm “Install” — GlycoBalance appears as an app on your Home Screen.'
          ],
      note: 'Then open GlycoBalance from its Home Screen icon. It runs full-screen and works offline.'
    };
  }
  return {
    title: 'Install GlycoBalance as an app',
    steps: canPrompt
      ? ['Click the Install button below.', 'Confirm “Install” when the browser asks.']
      : [
          'Look for the install icon in the browser address bar, or open the browser menu.',
          'Choose “Install GlycoBalance” / “Install app” if offered.',
          'On a phone, open this page in Safari (iPhone) or Chrome (Android) and use “Add to Home Screen” / “Install app”.'
        ],
    note: 'It also works fine in the browser — installing just gives it its own icon, full-screen use and reliable offline access.'
  };
}

const validTime = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/**
 * First-ever open: show the install welcome unless the app is already
 * running installed (standalone) — then show nothing intrusive and
 * just record that first run has happened.
 */
export function shouldShowFirstRunInstall({ firstRunSeenAt = null, standalone = false } = {}) {
  if (standalone) return false;
  return validTime(firstRunSeenAt) === null;
}

/**
 * Monthly reminder: only when not installed, first run is over, and
 * at least 30 days have passed since the last reminder (the first-run
 * dismissal counts as that reminder, so lastRemindedAt falls back to
 * firstRunSeenAt).
 */
export function shouldShowInstallReminder({
  standalone = false,
  firstRunSeenAt = null,
  lastRemindedAt = null,
  now = Date.now()
} = {}) {
  if (standalone) return false;
  const firstRun = validTime(firstRunSeenAt);
  if (firstRun === null) return false; // first-run screen handles this
  const base = validTime(lastRemindedAt) ?? firstRun;
  const at = validTime(now);
  if (at === null) return false;
  return at - base >= INSTALL_REMINDER_INTERVAL_MS;
}

/** Parse "4.19.0" / "v4.19" into [4, 19, 0], or null if malformed. */
export function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

/** -1 / 0 / 1, or null when either version is malformed. */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(remoteVersion, currentVersion) {
  return compareVersions(remoteVersion, currentVersion) === 1;
}

/**
 * Build the update-check URL from the UI module's own URL.
 *
 * Resolving `../version.json` against `.../src/ui.js` lands beside
 * index.html whether the page was opened as `/GlycoBalance`,
 * `/GlycoBalance/`, `/GlycoBalance/index.html`, or with a hash/query.
 * Resolving plain `version.json` against the page URL does not: with
 * no trailing slash it points one directory too high and 404s.
 * The timestamp query also stops GitHub Pages/CDN or browser HTTP
 * caches answering with a stale copy; the service worker recognises
 * the pathname, so its network-only rule still applies.
 */
export function buildVersionCheckUrl(moduleUrl, now = Date.now()) {
  const url = new URL('../version.json', moduleUrl);
  const at = validTime(now);
  if (at !== null) url.searchParams.set('t', String(Math.trunc(at)));
  return url.href;
}

/**
 * The visible result of a manual "Check for updates" tap. Unlike the
 * automatic check, a manual check is never silent and ignores the
 * banner snooze: the user asked, so they always get an answer.
 */
export function manualUpdateCheckResult({
  currentVersion,
  remoteVersion = null,
  online = true,
  fetchFailed = false
} = {}) {
  if (!online) {
    return {
      state: 'offline',
      remoteVersion: null,
      message: "Couldn't check — you appear to be offline."
    };
  }
  if (fetchFailed || parseVersion(remoteVersion) === null) {
    return {
      state: 'error',
      remoteVersion: null,
      message: "Couldn't check for updates just now. Try again when you're online."
    };
  }
  if (isNewerVersion(remoteVersion, currentVersion)) {
    return {
      state: 'update-available',
      remoteVersion,
      message: `Update available (v${remoteVersion}).`
    };
  }
  return {
    state: 'up-to-date',
    remoteVersion,
    message: `You're up to date (v${currentVersion}).`
  };
}

/**
 * What to do with a version-check result:
 *  - 'none'    no newer version (or malformed response)
 *  - 'snoozed' newer version exists but the banner was dismissed
 *              within the snooze window
 *  - 'queue'   newer version, but urgent ketone guidance/prompt is
 *              open — show the banner only once it is dismissed
 *  - 'show'    show the update banner now
 *
 * A manual check (manual: true) bypasses the snooze — dismissing the
 * banner must not hide an update from someone who goes looking for it
 * in Settings — but it still queues behind urgent ketone guidance.
 */
export function updateBannerDecision({
  currentVersion,
  remoteVersion,
  snoozedUntil = null,
  now = Date.now(),
  guidanceOpen = false,
  manual = false
} = {}) {
  if (!isNewerVersion(remoteVersion, currentVersion)) return 'none';
  const snooze = validTime(snoozedUntil);
  const at = validTime(now);
  if (!manual && snooze !== null && at !== null && at < snooze) return 'snoozed';
  if (guidanceOpen) return 'queue';
  return 'show';
}


/**
 * Small clickable header update-status pill. It is always visible, so
 * an available update is never hidden by the banner snooze: checking,
 * up to date, update available (tap runs Update / Update & sync), or
 * a calm tap-to-retry state after an offline/failed check.
 */
export function updatePillState({ currentVersion, checking = false, lastCheck = null } = {}) {
  if (checking || lastCheck?.state === 'checking') {
    return { tone: 'pending', action: 'none', text: 'Checking for updates…' };
  }
  if (lastCheck?.state === 'update-available' && parseVersion(lastCheck.remoteVersion)) {
    return {
      tone: 'update',
      action: 'update',
      text: `Update available v${lastCheck.remoteVersion} — tap`
    };
  }
  if (lastCheck?.state === 'up-to-date') {
    return { tone: 'synced', action: 'check', text: `Up to date v${currentVersion}` };
  }
  if (lastCheck?.state === 'offline' || lastCheck?.state === 'error') {
    return { tone: 'pending', action: 'check', text: 'Update check failed — tap to retry' };
  }
  return { tone: 'pending', action: 'check', text: `v${currentVersion} · tap to check updates` };
}
