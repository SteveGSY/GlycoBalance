/**
 * Install guidance, one-time install notice and version-update
 * decisions. Pure: no DOM, no storage — ui.js gathers the signals
 * (user agent, display mode, timestamps) and paints what this returns,
 * state.js persists the flags.
 *
 * There is no server behind any of this: install state lives in local
 * storage on the device, and the version check fetches the static
 * version.json from the same origin that served the app.
 */

/** Legacy reminder interval, retained for saved-state compatibility. */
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
 * Plain-English explanation of the copy the user is in right now.
 *
 * This matters most on iPhone/iPad: Safari and the Home Screen app
 * have separate local storage, so settings, log, Google sign-in and
 * Dexcom login do not carry from one copy to the other. Removing the
 * Home Screen app can also delete that copy's local data; re-adding
 * it and being asked to sign in again is normal iOS behaviour, not a
 * Pipsteady account being lost. Cloud/message restore can bring
 * settings and log back, but it cannot move a browser login into the
 * installed app (or the other way round).
 */
export function appContextGuidance({ standalone = false, platform = 'desktop' } = {}) {
  const ios = platform === 'ios';
  const browserName = ios ? 'Safari' : 'your web browser';
  const appName = ios ? 'Home Screen app' : 'installed app';
  const installPlace = platform === 'desktop' ? 'as an installed app' : 'to the Home Screen';
  const deviceName = platform === 'desktop' ? 'this computer' : 'this phone';
  if (standalone) {
    return {
      mode: 'app',
      title: `You are using the ${appName}`,
      setupText:
        `This ${appName} copy is separate from ${browserName}. If you remove it and add it again, ` +
        'sign in to Google again — that is normal. Restore above and you should not need to enter ratios again. ' +
        'Dexcom is restored only if its login is in family sync.',
      syncText:
        `This is the ${appName} copy. Its Google and Dexcom sign-ins are separate ` +
        `from ${browserName}, so signing in there does not sign in here. Removing ` +
        'and re-adding the app can delete this copy’s local data and make Google ' +
        'ask again. Joining family sync here restores settings and log from the ' +
        'encrypted cloud files; Dexcom comes back only if its login is in that sync.',
      syncWarning: null,
      settingsText:
        `Pipsteady is running as the ${appName} on ${deviceName} — full-screen and ` +
        `offline. This copy’s settings, log and sign-ins are separate from ${browserName}. ` +
        'Removing the app can delete this local copy; after re-adding it, Google may ' +
        'ask you to sign in again and family sync can restore settings and log. ' +
        'Dexcom may need reconnecting unless its login is in family cloud sync.'
    };
  }
  return {
    mode: 'browser',
    title: `You are using Pipsteady in ${browserName}`,
    setupText:
      `On ${deviceName} this is ${browserName}, not the ${appName}. They keep separate settings, log and sign-ins. ` +
      `You can set up and sync here in the browser. If you would rather use the ${appName}, add Pipsteady ${installPlace}, open that icon, then set up there instead.`, 
    syncText:
      `This is the ${browserName} copy, not the ${appName}. Syncing works here, ` +
      'but the copies keep separate settings, log, Google sign-in and Dexcom login. ' +
      'Signing in here will not sign in the app.',
    syncWarning: {
      title: ios
        ? 'Using Pipsteady in Safari'
        : 'Using Pipsteady in your browser',
      steps: ios
        ? [
            'Tap the Share button at the bottom of Safari.',
            'Tap “Add to Home Screen”, then “Add”.',
            'Open Pipsteady from the new Home Screen icon.',
            'Open Pipsteady from that icon if you want to use the app copy.'
          ]
        : platform === 'android'
          ? [
              'Tap the ⋮ menu in Chrome.',
              'Tap “Install app” (or “Add to Home screen”).',
              'Open Pipsteady from the new Home Screen icon.',
              'Open Pipsteady from that icon if you want to use the app copy.'
            ]
          : [
              'Install Pipsteady as an app from the browser menu, if offered.',
              'Open the installed Pipsteady app.',
              'Open Pipsteady from that icon if you want to use the app copy.'
            ],
      note:
        'Syncing works in this browser copy. It keeps separate settings, log and sign-ins ' +
        `from the ${appName}, so signing in here will not sign in the app. ` +
        'This message is shown once in this browser copy. If you keep seeing it — ' +
        'for example in a different browser or after clearing site data — install ' +
        `Pipsteady ${installPlace} and open it from there to stop seeing it.`
    },
    settingsText:
      `You are using Pipsteady in ${browserName}, not the ${appName}. Syncing works here. ` +
      'The two copies keep separate settings, log and sign-ins, so browser setup will not ' +
      `carry into the app. Add it ${installPlace} only if you want to use the app copy instead.`
  };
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
      title: 'Install Pipsteady on your Home Screen',
      steps: [
        'Open this page in Safari (installing only works from Safari on iPhone and iPad).',
        'Tap the Share button at the bottom of Safari.',
        'Scroll down and tap “Add to Home Screen”.',
        'Tap “Add” — Pipsteady appears as an app on your Home Screen.'
      ],
      note: 'Syncing works in Safari too. Safari and the Home Screen app keep separate settings, log and sign-ins, so browser setup does not carry over. This install message is shown once; if you keep seeing it in another browser or after clearing site data, install Pipsteady to the Home Screen and open it from there to stop seeing it.'
    };
  }
  if (platform === 'android') {
    return {
      title: 'Install Pipsteady as an app',
      steps: canPrompt
        ? ['Tap the Install button below.', 'Confirm “Install” when Android asks.']
        : [
            'Tap the ⋮ menu in Chrome.',
            'Tap “Install app” (or “Add to Home screen”).',
            'Confirm “Install” — Pipsteady appears as an app on your Home Screen.'
          ],
      note: 'Syncing works in the browser too. The browser and installed app keep separate settings, log and sign-ins. This install message is shown once; if you keep seeing it in another browser or after clearing site data, install Pipsteady and open the app to stop seeing it.'
    };
  }
  return {
    title: 'Install Pipsteady as an app',
    steps: canPrompt
      ? ['Click the Install button below.', 'Confirm “Install” when the browser asks.']
      : [
          'Look for the install icon in the browser address bar, or open the browser menu.',
          'Choose “Install Pipsteady” / “Install app” if offered.',
          'On a phone, open this page in Safari (iPhone) or Chrome (Android) and use “Add to Home Screen” / “Install app”.'
        ],
    note: 'It works fine in the browser, including syncing, but the browser and installed app keep separate settings, log and sign-ins. This install message is shown once; if you keep seeing it in another browser or after clearing site data, install Pipsteady and open the app to stop seeing it.'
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
 * Install guidance is shown once. The first-run screen and the
 * one-time Sync notice own that job; there is no monthly reminder
 * and no repeat bar after dismissal.
 */
export function shouldShowInstallReminder() {
  return false;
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
 * index.html whether the page was opened as `/Pipsteady`,
 * `/Pipsteady/`, `/Pipsteady/index.html`, or with a hash/query.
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
