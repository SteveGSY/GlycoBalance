# Pipsteady — steady days together

Live app: https://stevegsy.github.io/Pipsteady/ · Source: https://github.com/SteveGSY/Pipsteady · Privacy: https://stevegsy.github.io/Pipsteady/privacy.html · [About](about.html) · [Safety](SAFETY.md) · [Security](SECURITY.md)

UK insulin bolus calculator (mmol/L). Offline-first PWA: local by
default, with no Pipsteady account and no Pipsteady server, so
there is no server cost and the app is independent of an internet
connection when used as an installed PWA. Optional family cloud sync
(off unless switched on) stores one passphrase-encrypted file in the
family's own Google Drive; see Family cloud sync below and
[privacy.html](privacy.html). Settings, dose history,
quick-carb presets and family-sync bookkeeping live in this browser's
local storage on this phone. Calculating, logging, checking what is
unsynced and merging an imported sync message all work fully
offline. The only step that needs a connection is sending the sync
message itself (e.g. WhatsApp); until then, unsynced entries simply
wait safely on the device. To move data to another phone wholesale,
export a JSON backup (Settings → Data) and import it there.

## How safe is your data?

Plain and simple: your family's health data belongs to your family.

- **No Pipsteady server.** There is no Pipsteady account and nowhere
  for us to keep your data. We cannot see it.
- **Your phone first.** Settings, log and glucose history live on
  the phone and work offline.
- **Family sync is locked.** If switched on, the file sits in the
  family owner's own Google Drive, encrypted with the family
  passphrase before they leave the phone. Google cannot read it.
- **Only the sync file.** Google permission (`drive.file`) covers
  only files Pipsteady created or the user picks. Pipsteady cannot
  browse the rest of anyone's Drive.
- **Dexcom stays protected.** The login stays on the phone. In
  family sync it only travels encrypted inside the locked file,
  never in backups or exports.
- **No tracking, no adverts, no selling.** Nothing about users is
  collected, profiled or sold.
- **You can delete it.** Disconnect sync, unshare or delete the
  Drive files, or clear all data in Settings (PIN in Child mode; adult phones only if opted in).

UK GDPR in plain English (not legal advice): with no server or
account, Stephen does not receive or see user health data; families
control data on their phones and in their own Drive. Health data is
special category data, sharing is by consent (switch on sync or tap
Share) and can be withdrawn by disconnecting, unsharing or clearing
all data. Rights to access, export and delete are exercised directly
in the app and Drive. Retention: phone until deleted (glucose
history 90 days), Drive files until the owner deletes or unshares
them. Google stores only encrypted files; Dexcom handles its own
account; complaints can go to the ICO (ico.org.uk).

Full detail: [privacy.html](privacy.html), also shown in the app on
the Sync tab and in Settings → About & disclaimer.

Pipsteady was created by Stephen Vaudin, built with help from Muse (Meta's personal AI assistant).

Optional period, exercise and sick-day modes are private to one phone: profiles, tags and notes are never shared, synced or backed up. Alternative ratios/targets are blank until the user enters clinician-agreed values; the app never suggests values or changes a dose automatically.

## Copyright and trademarks

© 2026 Stephen Vaudin. Pipsteady, Pip the balance-line character
and the Pipsteady artwork are Stephen Vaudin's. All rights
reserved. Free for personal and family use; see [LICENSE](LICENSE).
Third-party names and trademarks belong to their owners; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Pipsteady is
unofficial and is not affiliated with or endorsed by Dexcom, the
NHS, Google, WhatsApp or Glooko. Not an NHS app.

The balance-line identity (v4.51–v4.53): paper and ink-teal with one mint accent, a glucose dot that settles on the balance band, and the dose as a big ink poster. Amber/red are reserved for warnings and out-of-range states; safety wording and dose maths are unchanged by the look.

## Disclaimer

Pipsteady is for guidance and information only. It is not a
medical device and does not provide medical advice, diagnosis or
treatment. Every calculation is only an estimate based on the
settings and values entered. Always check all settings and every
dosage yourself before acting. Follow the plan agreed with your
diabetes team, and seek medical advice promptly if you are unwell
or unsure. In an emergency, call 999.

You are responsible for decisions you make using this app, and you
use it entirely at your own risk. To the fullest extent permitted
by law, the author of Pipsteady and the app itself accept no
responsibility or liability for any decision, action, loss, injury
or other outcome arising from its use. Nothing in this disclaimer
removes any liability that cannot lawfully be excluded.

The app shows this disclaimer during first-use setup, once to
existing users when they upgrade to v4.30.0, and permanently in
Settings → About & disclaimer, with a short reminder on the
Calculator. Acknowledgement is stored only on the device — it is
never exported in backups or family shares, and importing settings
from a family share does not count as acknowledgement. This
disclaimer is general information, not legal advice; a disclaimer
cannot remove legal duties or liability that the law does not allow
to be excluded.

![Calculator](docs/calculator-dark.png)

## What it does

- Simple top-5 (v4.83.0): big **+ Log** button always in reach;
  **Today** quick-view card (time in range, hypos, last dose, latest
  glucose, insulin on board); **Favourite meals** (the meal buttons, rename in Settings) and
  **Repeat last meal** set carbs in one tap; **clinic report** in the Log tab
  (7/14/30 days) to print, save as PDF or copy — nothing is sent
  anywhere. Dose maths unchanged.

- Easier Settings + safety PIN (v4.57.0): Settings
  home menu with grouped rows, current-value summaries, search and
  section screens (Frequent top, Delete data bottom); Pip can be
  switched on in Adult mode (default off, child always on, per phone);
  delete/clear/reset/disconnect/forget/backup-import needs a fresh
  PIN or biometric check in Child mode; parent/adult phones need no
  PIN unless adult PIN protection is switched on. A plain consequence
  confirm still follows.
- Warmer, less-medical look (v4.56.0): sunrise paper / warm dark,
  time-of-day greeting with the meal being balanced, rounder cards,
  pill Log dose and Calc meal tiles. Meal icons are chosen in
  Settings only (18 food/drink icons, custom meals included), then
  show on Calc tiles and in the log; they persist and travel in
  family cloud/message settings behind the tick-box review (update
  family phones first — older versions may reject new settings;
  older shares still import with default icons). Child mode is
  brighter with bigger icons, checking steps and Pip, the animated
  balance-line character (bob/blink/wave/settle, tap wiggle,
  reduced-motion aware). For low/high/ketone Pip turns softer red,
  waves both arms and says “Hey — you need to tell a grown-up”, with
  an optional grown-up tap-to-call contact that stays on that phone
  only (never synced/shared/backed up) and is visible on serious
  screens by design. High routine steps Pip down a checklist
  (tell a grown-up, check dose together/no extra insulin, water,
  ketone check if prompted over 14, wait/check again) and can start
  a persistent 15-minute check-again reminder (also from a high dose
  log), with tap-only Pip voice (Settings toggle, never autoplay).
  Outside-the-app reminders cannot be guaranteed by a no-server web
  app when closed, especially iOS: opt-in notifications/service
  worker are best-effort, Add to Calendar (.ics alarm) is primary
  for high/hypo rechecks — the app cannot directly
  create a Clock alarm/timer. In the hypo card Pip sips a glucose drink
  beside the big “I took my 15g fast carbs” button. Safety screens,
  dose maths and parent PIN are unchanged.
- Tidy, professional layout at phone widths: values stay with their
  units, "a · b · c" lines wrap as whole segments, headings balance
  instead of leaving orphan words, and paired button rows stack rather
  than cramp on narrow screens. The quick-carbs **Clear glucose +
  carbs** button clears blood glucose, carbohydrates and the
  adjusted-dose override together, returning the calculator to
  neutral (ketone card hidden, that reading's ketone/stacking state
  reset) without moving focus back into an input or popping the keyboard up.

- Recommended dose is one clean summary card: meal window and its time
  range on top, the dose as the single dominant number in the centre,
  aligned meal/correction/insulin-on-board breakdown rows underneath, and
  the ratios used as one quiet line — each fact shown once.
- Meal + correction bolus with insulin on board (linear decay over your
  configured insulin-action time), time-of-day ratio slots or a 24-hour
  flat ratio, and rounding to your pen/pump dose step. The insulin-on-board
  card shows how long until it has all finished (and the clock time), and
  a collapsible per-dose timing list: each active dose's units logged,
  time logged, remaining units, how long it has been active and how long
  it has left. Deleted and fully expired doses are not listed.
- Safety guardrails: hard input limits, a hypo state that refuses to
  calculate, a below-target warning, an over-target banner (with a
  check-ketones prompt above 14 mmol/L), and any recommendation above 30 U
  capped and flagged. mmol/L throughout — there is no mg/dL conversion
  anywhere to get wrong.
- Insulin-stacking check before a dose is logged (both Log dose
  buttons, actual-dose override included; the recommended-dose
  calculation itself is unchanged). Two parts:
  - Stacking warning: if insulin on board is at or above your
    stacking-warning level (Settings → Clinical; default 2 U, can be
    set from 0.5 U to 10 U, "Always — any insulin on board", or Off),
    logging first shows a full-screen confirmation: insulin on board,
    how long active doses have left and when they finish, time since
    the last dose, the dose about to be logged and the total active
    after logging, with "Insulin is still active from earlier doses.
    Adding more now can stack and cause low glucose. Only continue if
    this is part of your agreed plan." "Cancel — don't log" (the safe,
    primary button) logs nothing; "I understand — log dose anyway"
    logs exactly once. Below the level — e.g. a meal dose with little
    insulin left — it logs normally with no prompt. The
    insulin-on-board card shows "Stacking warning level reached" in
    amber whenever the level is reached, so the prompt is no surprise.
    First-use setup leaves the default (2 U) and mentions it; change
    it in Settings to a level agreed with your diabetes team.
  - Hard cap: if insulin on board plus the dose to log would exceed
    30 U total active insulin, logging is blocked outright — there is
    no override — with a full-screen explanation showing insulin on
    board, the new dose, the total, and when active insulin will have
    fallen enough for the dose to fit (or, if the dose alone is over
    30 U, that waiting will not make it fit). The 30 U figure is the
    app's existing safety cap: before v4.26 it capped and flagged the
    *recommendation* only, and an actual-dose override of up to 50 U
    could still be logged; it now also caps total active insulin,
    because stacking past the cap is exactly the risk this check
    exists to stop. The hard cap applies even if the stacking warning
    is set to Off.
  Order of checks when logging: forced ketone check first (over
  14 mmol/L, never bypassed), then the duplicate-dose guard, then the
  stacking check. The stacking prompt sits below ketone guidance and
  never covers it, and the family share reminder still only appears
  after a dose has actually logged. Deleted and fully expired doses
  never trigger the check. Honest limit: this is a prompt, not
  protection — it cannot prevent a hypo, it only knows about doses
  logged in this app, and insulin on board is a linear-decay estimate
  over your configured action time, not a measurement. Follow your
  diabetes team's plan.
- Forced ketone check over 14 mmol/L: the log-ketones card appears only
  while glucose is over 14 and disappears again at or below 14 — there is
  no other way to open it. A dose cannot be logged for a reading over 14
  (any carbs, dose override included) until
  ketones are logged for that exact reading or the check is explicitly
  declined via "I understand — I don't want to do a ketone test".
  Attempting to log opens a full-screen prompt where ketones can be
  entered and logged, the check declined, or backed out of ("Not now",
  nothing recorded, dose still unlogged). Declining is itself saved in
  the logbook ("Ketone check declined", with the glucose; it never
  affects insulin on board or dose statistics). Changing the glucose
  value resets the requirement — a new reading over 14 needs its own
  check or decline — and undoing or deleting the ketone log or decline
  reinstates it (restoring a deleted one satisfies it again if the same
  glucose reading is still on screen). After logging ketones the guidance screen still shows;
  the dose is never logged automatically behind it, so Log dose is
  tapped again after acknowledging the guidance (same after declining).
  Typing glucose never interrupts; enforcement is only on logging a dose.
  A logged ketone reading is saved in
  the logbook (it never affects insulin on board or dose calculations) and
  shows guidance based on NHS blood-ketone bands: under 0.6 mmol/L normal;
  0.6–1.5 slightly high, test again in 2 hours; over 1.5–3.0 at risk of
  DKA, speak to your diabetes care team or NHS 111; over 3.0 high, call 999
  or go to A&E and do not drive yourself. The guidance fills the whole
  screen in the band colour and stays until acknowledged, with tap-to-call
  buttons for NHS 111 / 999 on the urgent bands, so it cannot be missed or
  scrolled past. Symptoms override the band at any
  level, levels are a guide, and your own care team's plan comes first. See
  [NHS guidance on diabetic ketoacidosis](https://www.nhs.uk/conditions/diabetic-ketoacidosis/).
- Dose logbook with today / 7-day summaries, an undo option after logging,
  and a guard against double-tap double-logging. Deleting a logbook entry
  (dose, ketone reading or ketone decline) is a soft delete: the entry
  stays visible in the logbook, greyed and struck through with a Deleted
  badge and the time it was deleted, and it stops counting towards
  active insulin (insulin on board) and dose statistics straight away,
  even inside the insulin-action window. Restore brings it back and it
  counts again. A deleted entry can be removed for good with the
  separate "Delete permanently" button on it, and clear-all wipes
  everything including deleted entries. Deleted entries are included in
  backups; on import, deleted beats live for the same entry whichever
  side it came from, so an older backup can never resurrect a deleted
  dose into insulin on board. Undo straight after logging is different:
  it removes the just-logged entry entirely.
- Phone-friendly calculator: glucose/carbs steppers, a big Log dose button in the dose card, and a live refresh every 30 seconds as insulin on board decays.
  The bolus calculation shows the meal window in force in large text in
  the recommended-dose panel — e.g. "Lunch", "Tea" or "Supper" with its
  time range and the carb ratio, correction factor and target the dose
  was calculated with — and names it in the dose card too.
  All-day (24-hour flat) mode shows "All day"; if no meal window covers
  the current time it says so and names the fallback window being used.
  The label follows window boundaries and settings changes on the live
  refresh.
  Out-of-range clinical settings are rejected with an explanation when
  saving (never silently clamped), and time-slot gaps are warned about.
- Quick-carb presets, light/dark themes, installable and fully usable
  offline. The first time the app is ever opened in a browser it shows
  how to install it as an app on that phone (iPhone/iPad: Safari →
  Share → Add to Home Screen; Android: Install button when Chrome
  offers it, otherwise menu → Install app; desktop: install icon/menu
  where available). If it is already running installed, no install
  guidance is shown. Setup, Sync and Settings say which copy is in
  use: on iPhone/iPad, Safari and the Home Screen app keep separate
  settings, log, Google sign-in and Dexcom login. Syncing works in
  the browser; installing is optional if the app copy is preferred.
  Browser setup/sign-in does not carry into the app.
  Removing and re-adding the Home Screen app can delete that copy's
  local data and ask for Google sign-in again; that is normal iOS
  behaviour. Install guidance is shown once, with a one-time Sync
  notice in a browser copy and no monthly reminder; dismissing it is
  remembered in that browser copy. If it keeps appearing in another
  browser or after clearing site data, installing Pipsteady and
  opening the app stops it. Settings → Install as an app always has
  the steps for the current device.
- Four tabs — Calculator, Logbook, Sync, Settings. Every fresh
  opening starts at the top of the Calculator, never restored to a
  previous tab or scroll position (a message shared into the app
  still opens the Sync merge preview). Returning to the foreground
  also returns to the Calculator top unless a dose entry, overlay
  or merge preview is in progress, which is preserved as left.
  The Logbook tab
  is the log alone (statistics and entries, easy to see) with one
  slim reminder line at the top: "Remember to sync" with the
  number of entries not yet shared when any are waiting, or a calm
  "Log is synced" state with the last sync/share time. Tapping it
  opens the Sync tab, which holds all family-sync, share and
  import controls.
- Family cloud sync (Sync tab, optional, off by default): family
  phones sync automatically through one encrypted file in Google
  Drive — log, settings and glucose history together — encrypted on the phone
  with a family passphrase (AES-GCM-256, PBKDF2-SHA256) so Google
  cannot read it. Each person signs in with their own Google
  account; the app asks only for the drive.file permission (files it
  created or the user picked). The first phone sets up, then invites
  family from the Sync tab: share the one sync file with their Google
  account by email in-app (edit or view-only, confirmed first), then
  send the invite link or show the QR code (generated on-device with
  the vendored MIT-licensed qrcode-generator by Kazuhiko Arase,
  `src/vendor/qrcode.mjs`). The link carries only the one Drive file
  ID in its fragment — never the passphrase or health data — and
  joining pre-navigates Google's picker to exactly that file for
  one Select tap, then passphrase and merge preview. An invite code
  can be pasted inside the installed app instead of tapping a link.
  Other phones can also Join and pick the one shared file manually. Log entries then
  merge automatically on app open, after logging, when a connection
  returns, or via Sync now; settings changes from another phone wait
  for tick-box review, never applied silently. View-only sharing
  receives updates without uploading. The Dexcom login is always
  part of cloud sync when connected on the main account, encrypted
  inside the cloud file only with explicit opt-in (off by default); joined phones receive it
  automatically and cannot change, unlink or overwrite it — only
  the main account (the Google account owning the sync file, on
  any of its devices) can unlink Dexcom, removing the cloud copy
  on the next sync. The header pill on the first page shows family
  sync state at a glance and opens Sync when tapped. The
  passphrase is never uploaded; a derived key is remembered on each
  phone and Disconnect wipes it. Sync is on-open, not instant push.
  Forgotten passphrase: there is no back door and nobody can unlock
  the old cloud copy without it. Sync → “Forgot passphrase? Reset
  family sync” (adult PIN first) starts the cloud copy again from a
  phone that has the log and settings, under a new passphrase;
  nothing on any phone is deleted. The owner re-locks the same
  shared file so sharing stays in place, and every other family
  phone disconnects and joins again with the new passphrase.
- Family sync by message (Sync tab): the same continuous log on
  family phones — for example a parent tracking a child who takes
  insulin — synchronised by message, with no server. "Share update
  for family" sends only entries not yet shared from this phone
  (plus deletions/updates, so they propagate), as a WhatsApp-ready
  message: a readable summary on top and a compact importable block
  underneath. Fastest import: on iPhone, copy the whole message in
  WhatsApp, open Pipsteady → Sync tab and tap "Paste from
  clipboard" — the merge preview opens straight away. On Android,
  share the message to the installed Pipsteady app (Web Share
  Target) and the preview opens; the shared text is stripped from
  the URL immediately so it does not linger in history. iOS Safari
  does not support PWA share targets, so iPhone uses the clipboard
  route. The app cannot intercept WhatsApp messages — they are
  end-to-end encrypted and apps are sandboxed — and it only reads
  the clipboard on that explicit tap, never automatically. Check
  the merge preview (new / updated-deleted / already-present
  counts, date range, shared time) and tap Merge; health data is
  never merged automatically. Entries merge into the one
  main logbook — active insulin, statistics and the logbook all
  reflect the merged log. After every dose/ketone/decline log a
  non-blocking reminder offers "Share update" / "Not now" (queued
  behind ketone guidance, never covering it). Entries are marked
  shared only when the share sheet completes without cancellation;
  that detection is best-effort (the Web Share API resolving means
  an app was chosen, not that WhatsApp definitely sent it), and a
  cancelled share leaves entries unsynced for the next update.
  "Share full log" sends the whole history — for a first sync or
  when family may be missing earlier entries; if it cannot fit one
  message the app says so and points to the backup file rather than
  truncating sync data. The Family sync card on the Sync tab shows last synced
  (when, how many added/updated/already present) and how many
  entries are not yet shared from this phone. Sharing sends health
  data to whoever is picked in the share sheet, so check the
  recipient. WhatsApp does not import anything automatically —
  pasting, previewing and merging is the sync step.
  - Checking algorithm: every entry has a stable unique ID
    (device-scoped for entries created since v4.17), so the same
    entry is never duplicated — importing the same message twice
    adds nothing the second time, and two phones can sync both
    ways and converge on the same log. Each entry carries an
    updated-at time (creation, soft-delete and restore all stamp
    it); on merge the newer version wins, deleted beats live on a
    tie, and permanent deletions travel as tombstones so an older
    share cannot resurrect them. New entries carry a per-device
    sequence number: if an update arrives but earlier entries from
    that device are missing here, the preview warns "this looks
    like an update, not a full log" and suggests asking for a full
    sync share. Each message carries a manifest (sender device,
    full/update, entry counts, latest entry time, hash of entry
    IDs) and a checksum; a truncated or damaged message fails its
    integrity check and merges nothing.
  - Settings: ALL settings travel in every share — target glucose,
    insulin-action time (DIA), dose rounding step, schedule mode,
    24-hour flat ICR/ISF, the stacking-warning level, every time slot
    (name, times, ICR, ISF) and quick-carb presets. (There are no credentials in settings;
    the light/dark theme is excluded as a per-device appearance
    choice, and the 30 U dose cap is a fixed safety limit, not a
    setting.) Settings never apply silently: the import preview
    lists every difference old -> new ("Breakfast carb ratio (ICR):
    10 -> 12 g per unit"), each with a tick box, ALL TICKED to
    start, so the OK button ("OK — merge log and settings") imports
    entries and settings in one tap; unticking a setting (or
    "Accept none") keeps the recipient's value for it, and
    "Accept all" re-ticks everything. Unchanged settings are
    counted ("12 settings already match"). Changing settings
    locally marks them unsynced (a last-shared settings hash is
    tracked), so the next share update includes them even with no
    new entries; the Logbook reminder and Sync status say when
    settings are waiting to be shared. Shares from older app
    versions still import: a v1 share (no settings block) imports
    entries only and the preview says so, and a v2 share (settings
    without the stacking-warning level) imports its settings without
    changing the recipient's stacking level. The reverse is not true:
    a share from v4.26+ (settings including the stacking-warning
    level) needs Pipsteady v4.26 or newer on the receiving phone —
    an older app cannot read the new block, so family should update
    first (the app checks for updates itself).
  - Known limits of message-based sync: it is only as current as
    the last message actually sent and merged — there is no live
    connection, so a dose logged on one phone is invisible on
    another until someone shares and the other merges. If both
    phones edit/delete the same entry before syncing, the newer
    updated-at wins and the older change is lost. Entries created
    before v4.17 have no sequence number, so gap detection for
    them relies on the empty-log/total-count check. A permanently
    deleted entry only propagates if a share happens after the
    deletion (its tombstone travels then). Very large logs may
    exceed one message for a full share — use the backup file.
- Sharing a readable summary / backup file (Sync tab):
  "Share readable summary only" sends plain text of the last 7 days
  with no sync data; it does not import automatically anywhere.
  "Share backup file" shares the JSON backup as a file through the
  share sheet when supported (otherwise it downloads). A backup
  file only imports if someone manually imports it in Pipsteady.
- Data management: export a JSON backup, import with merge-not-replace
  (logbook entries merge by id; settings are replaced), clear-all behind a
  confirmation. Imported data is validated the same way as stored data:
  history units are capped, duplicate ids are dropped, and an invalid
  dose step is rejected rather than trusted.

## What changed from the single-file version

### Bugs fixed
| # | Problem in v3 (`index.html`) | Fix |
|---|---|---|
| 1 | `.btn-danger` CSS rule was corrupted — its `padding`/`border-radius`/`cursor` declarations had been merged into `.badge-uk`, so every Delete/Remove button rendered with a stray dark pill behind it | Rule restored in `css/app.css` |
| 2 | A glucose of `999` and 5000 g of carbs produced **897.40 U** with no warning | `LIMITS` in `src/calc.js` reject out-of-range input, and any recommendation above 30 U is capped and flagged |
| 3 | History rows were built with `innerHTML` and an inline `onclick="deleteEntry('${id}')"`; an imported entry with a crafted `id` or `window` string executed script | All rendering uses `createElement`/`textContent`; delete uses a listener, not a string |
| 4 | Imported settings were merged without re-validating, so a bad backup could set `icr: 0` (divide by zero → `Infinity` U) | `normalizeSlots()`/`migrate()` clamp every field on load, on import and on save |
| 5 | `localStorage.setItem` threw in private mode / when full and killed the click handler | `saveState()` returns `false` and the UI shows "Could not save" |
| 6 | Deleting a slot/entry used `window.confirm` (blocking, unstyleable) and the delete flow was unguarded | `<dialog>` confirmation, with what exactly is being removed |
| 7 | Overlapping time slots were accepted silently; the first match won with no warning | `findOverlappingSlots()` warns under the editor |
| 8 | Empty `settings.slots` after a bad import made `resolveActiveSlot` fall back to a slot with `undefined` ICR | Always ≥ 1 normalised slot |
| 9 | Refresh timers re-rendered settings while the user was typing in them | Settings render only on tab entry; leaving the tab auto-saves |
| 10 | Every reload re-wrote the "actual dose" field, overwriting a value the user had typed | The suggested dose only replaces an untouched field |
| 11 | Entering carbs before glucose crashed the alert banner, leaving a stale recommendation | Meal-only and below-target are their own statuses, with banner wording in `src/alert.js` |
| 12 | Service worker: none (the manifest was a data-URI, so no install prompt, no offline) | Real `manifest.json`, icons, and a versioned `sw.js` |
| 13 | Manifest was inline `data:` — Chrome/Edge never offer "Install app" | `manifest.json` + 192/512 icons |
| 14 | 30+ form controls (slot name/start/end/ICR/ISF, carb presets) had no accessible name | Every control labelled, `aria-label` on repeated rows |

### Professional polish
- **Prominent card titles and frosted glass** — every card title is
  large, bold and accent-marked so cards can be found at a glance
  while scanning. Cards are frosted glass (translucent surface,
  backdrop blur, fine light border, soft shadow) over a gentle tinted
  backdrop, in both themes. Safety surfaces — the status banner, the
  dose card in a status state and ketone guidance — stay solid
  saturated colours; glass never dilutes them. Browsers without
  backdrop-filter, and users who prefer reduced transparency, get
  solid surfaces with the same titles and contrast.
- **Light and dark themes** — follows the OS, with a manual toggle that persists.
- **Design tokens** in one place (`css/app.css`), proper focus rings, `prefers-reduced-motion`, print styles.
- **Icon tab bar** with `role="tablist"`, arrow-key navigation and `aria-selected`.
- **Safety note** on the calculator, a hypo state that refuses to calculate, and inline field errors with `aria-invalid`.
- **Logbook summary** (today / 7 days / count) and empty states.
- **Deep links** (`#calc`, `#log`, `#settings`).

## Structure
```
index.html          markup only
css/app.css         design tokens + styles
src/calc.js         pure maths: IOB, bolus, slots, rounding   (no DOM)
src/alert.js        banner wording for each result status    (no DOM)
src/ketone.js       NHS ketone bands + guidance wording      (no DOM)
src/share.js        plain-text log summary for sharing       (no DOM)
src/familyshare.js  family sync messages + merge checking    (no DOM)
src/install.js      install guidance, reminder + update logic (no DOM)
src/setup.js        first-use setup detection + validation (no DOM)
src/disclaimer.js   disclaimer wording + acknowledgement logic (no DOM)
src/launch.js       launch/resume tab + scroll decisions     (no DOM)
src/dexcom.js       optional Dexcom Share glucose fetch      (no DOM)
src/glucose-data.js glucose history, statistics, chart maths (no DOM)
src/glucose-insights.js AGP/pattern analysis for Insights tab (no DOM)
src/glooko-import.js Glooko CSV/zip import parsing           (no DOM)
version.json        static version marker for the update check
src/state.js        defaults, migration, localStorage, sync state (no DOM)
src/ui.js           the only module that touches the DOM
test/*.test.js      unit tests (node --test)
src/version.js      app version shown in the header
sw.js               offline shell, network-first for app code
```

## Run
```bash
npm test          # unit tests
npm run serve     # http://localhost:8080
```

There are no dependencies to install and nothing to build: it is a plain
static site with no external services, fonts or CDN assets. Host the
folder anywhere that serves static files (or open it from a local
server), and install it from the browser for offline use. Once
installed/loaded, calculating, logging, sync-state tracking and
merge-importing work with no internet connection at all; only
sending a sync message (WhatsApp etc.) needs connectivity, and
unsynced entries wait locally until then. There is no server to run
or pay for.

Optional Dexcom Share glucose (Settings → Dexcom glucose): after a
successful login it is always kept logged in on that phone (the
persistent checkmark is set and cannot be unticked), under its own
storage key. Settings then shows “✓ Logged in and syncing”, the
account and last reading/status, with Change account and Disconnect
— the username/password fields are not left behind. Disconnect (or
Clear all data) wipes the login. It is never in backups or exports;
family message shares include it only if that separate option is on,
and family cloud sync always includes it encrypted when connected. "Get from Dexcom" on the
Calculator pre-fills glucose with trend and reading age, warns when
the reading is over 15 minutes old, and never logs a dose by itself.
It needs an internet connection; manual entry always works offline.
Dexcom Share is an unofficial interface and may change or stop
working without notice. Typing a manual finger-prick glucose compares
it with the latest Dexcom reading (fresh cached reading first, one
debounced fetch only when needed): difference in mmol/L and percent,
Dexcom time/age/trend, and a rough 5–15 minute sensor-lag verdict —
Close enough, Difference explained by lag, or Bigger than lag
explains. The manual reading always overrides Dexcom for the dose;
a bigger-than-lag difference prompts checking for a typo/wrong
entry, washing hands and repeating the finger-prick, and confirming
the manual number before a dose log, after which manual still wins.
Logged checks keep the comparison note in the log entry, sync with
family sync. Get from Dexcom alone is
taken as-is with no comparison forced; editing that value switches
to manual and compares against the original Dexcom reading.
Optionally (off by default), family shares
can include the login encrypted with a family passphrase
(AES-GCM + PBKDF2-SHA256, 210,000 iterations, random salt/IV): the
passphrase is asked for at share and import time and never stored,
the encrypted block sits after the sync block so older versions
still import the log and ignore it, and backups/exports never
include the login in any form.

The Data tab charts the last 24 hours from Dexcom Share (3/6/12/24h
views, insulin/carbs markers from the logbook) with Glooko-style
statistics: time in/below/above range, average, estimated HbA1c
(GMI, from average glucose — an estimate, never used in dose
maths), variability and sensor-active percentage. Readings are
saved on the phone only for 90 days, under their own storage key,
never in family shares, backups or exports (logged finger-prick
comparison notes are part of the log and do sync); Disconnect keeps the
history, Clear all data wipes it. A Glooko CSV export (web app →
Export to CSV → 90 days → zip) can be imported on the Data tab to
populate history: CGM readings join the chart history, fingerprick
readings are kept separate from CGM statistics, and insulin/carbs
become chart markers only — never dose-logbook entries, so active
insulin cannot double-count. Glooko timestamps carry no timezone
and are read as the phone's local time.

The Glucose Insights tab adds Glooko-style pattern reports over
7/14/30/90 days of the same on-phone history: headline statistics,
an AGP daily profile (median with 25–75% and 10–90% bands),
evidence-backed pattern notes (time-of-day blocks, hypo/high-prone
hours, early-morning rise, weekday/weekend, observed post-meal
rise), day-by-day stacked bars, a daily overlay chart, a
weekday-by-hour heatmap, hypo episode list, weekly trend, and
insulin/carbs summaries with logbook and imported sources kept
separate. A “How are your meal ratios working?” card gives each
meal ratio a plain verdict from logged meals (working well, often
still high at 2 hours, often low afterwards, mixed, or no clear
pattern), the numbers behind it, and a cautious suggestion to
discuss. It never gives a new ratio number, always says to check
with the diabetes team before changing any ratio, and never
changes settings or dose calculations.

## First-use setup
The first time the app is ever used on a device — nothing stored at
all — it asks for insulin ratios before calculating or logging a
dose. Existing users upgrading (saved state, history, a previous
first-run, or a family sync) are never forced through it; setup is
recorded silently for them.

- **All day — same ratios all day**: one carb ratio (ICR, grams per
  unit) and one correction factor (ISF, mmol/L lowered per unit);
  meal times are skipped entirely.
- **Meal times — different ratios through the day**: the app walks
  through each meal one at a time (Breakfast, Lunch, Evening meal,
  Supper / night), prefilled with the app's current default meal
  times and values. Each meal's name, start/end times, carb ratio
  and correction factor are confirmed or changed before moving to
  the next meal; meal times can be added or removed.
- Both paths then ask for target glucose, insulin action time, and
  meal carb values (the quick-carb presets, editable).
- Values shown are examples to replace with the ratios agreed with
  your diabetes team, and finishing requires ticking a confirmation
  that they are your own values. Invalid values are rejected with an
  explanation, never silently clamped. Everything can be changed
  later in Settings, including switching between all-day and
  meal-times without losing the other set of values.
- A new or re-added copy can restore instead of entering ratios
  again: join family cloud sync, import a family share, or import a
  backup. Accepting the restored clinical settings completes setup
  even for legacy cloud/share payloads; rejecting a clinical setting
  keeps setup owed. A non-sensitive setup-complete flag now travels
  in sync payloads, and cloud uploads never overwrite a completed
  flag with a fresh copy's incomplete one. Restored settings never
  count as disclaimer acknowledgement — a genuinely new copy still
  acknowledges the disclaimer separately. Google/Dexcom sign-in
  cannot move between Safari and the Home Screen app; signing in
  again in the copy being used is normal, although Dexcom can be
  restored from encrypted family cloud sync or an encrypted share.
- Family passphrase and parent PIN boxes are masked non-credential
  fields (discs via `-webkit-text-security` where supported, with a
  Show/Hide passphrase toggle), so iPhone should not ask to save them
  as website passwords. The Dexcom password field remains a proper
  current-password field while logging in.
- Setup comes before the install welcome; the two never stack, and
  neither covers ketone guidance.

## Installing and updates
First open in a browser shows install guidance once for that phone
(see above), and Sync shows its browser-copy notice once; there is
no monthly reminder. Installing is optional — the calculator and
syncing work in the browser — but the installed app is full-screen
and reliably offline. Browser and installed-app storage and
sign-ins are separate, so set up/sign in in the copy that will be
used. If the message keeps appearing in another browser or after
clearing site data, install Pipsteady and open the app to stop it.

App code (HTML/JS/CSS) is network-first with a cache fallback, so an online
load always runs the newest version as one consistent set, and the cache
only serves offline. The running version is shown in the header
(e.g. `v4.36.1`). The app also checks for a newer version itself: on
load, when it returns to the foreground, and every 15 minutes while
open, it fetches the static `version.json` from the same site that
served it (no server, no cost, nothing sent). The address is resolved
from the app's own code location and cache-busted, so it works
whether the page was opened with or without a trailing slash and no
cache can answer with a stale version. The service worker treats
`version.json` as network-only so it can never be served stale;
offline, automatic checks simply stay silent. If a newer version
exists, a banner offers "Update now" (checks the service worker, then
reloads); "Not now" snoozes the banner for a day, and the banner never
covers ketone guidance — it waits until that is dismissed.
Settings → App updates shows the current version and when it last
checked, and its "Check for updates" button always reports the result
— up to date, update available (with an Update now button), or
couldn't check while offline — even if the banner was snoozed. If an update ever
seems stuck, close the app fully and reopen it while online; as a last
resort, clear the site's cached data (export a backup first — clearing
site data can delete local history).

## Data compatibility
Existing data under `glycobalance_state_v3` / `_v2` is migrated on first load:
v2 `timeSlots` + `icr` maps become slot objects, malformed history rows are
dropped rather than crashing the page, and quick-carb presets are normalised.

Data and backups from the older account-based version also load: any legacy
account block is stripped during migration (and scrubbed from local storage
on start-up), so no old credentials are retained, exported or re-saved.
Settings, history and presets carry over as normal.

Because everything is local, clearing browser data deletes the app's data
with it — export a backup first if you might want it back.

## Safety
This is an arithmetic helper, not medical advice or a medical device. It does
not replace a clinician's dosing plan, a pump's own calculator or CGM alarms.
Always confirm doses with your diabetes team, and never take insulin for a hypo.


## Roadmap

LibreLinkUp support is planned later, after Dexcom is polished. Not in the app yet.
