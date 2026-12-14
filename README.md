# GlycoBalance v4

UK insulin bolus calculator (mmol/L). Offline-first, **local-only** PWA:
there is no account, no server and no cloud copy. Settings, dose history
and quick-carb presets live in this browser's local storage on this device,
and nothing leaves the device. To move data to another device, export a
JSON backup (Settings → Data) and import it there.

![Calculator](docs/calculator-dark.png)

## What it does

- Meal + correction bolus with insulin on board (linear decay over your
  configured insulin-action time), time-of-day ratio slots or a 24-hour
  flat ratio, and rounding to your pen/pump dose step.
- Safety guardrails: hard input limits, a hypo state that refuses to
  calculate, a below-target warning, an over-target banner (with a
  check-ketones prompt above 14 mmol/L), and any recommendation above 30 U
  capped and flagged. mmol/L throughout — there is no mg/dL conversion
  anywhere to get wrong.
- Forced ketone check over 14 mmol/L: the log-ketones card appears only
  while glucose is over 14 and disappears again at or below 14 — there is
  no other way to open it. A dose cannot be logged for a reading over 14
  (either Log dose button, any carbs, dose override included) until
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
- Phone-friendly calculator: glucose/carbs steppers, a sticky recommended-
  dose bar, and a live refresh every 30 seconds as insulin on board decays.
  Out-of-range clinical settings are rejected with an explanation when
  saving (never silently clamped), and time-slot gaps are warned about.
- Quick-carb presets, light/dark themes, installable and fully usable
  offline.
- Sharing the log (Logbook → Share log summary / Share backup file):
  "Share log summary" opens the phone's share sheet with a readable
  plain-text summary of the last 7 days (doses, ketone readings and
  declines, newest first; deleted entries included but marked
  [Deleted]) so it can be sent on WhatsApp, Messages, Mail and so on.
  Where the share sheet is unavailable the summary is copied to the
  clipboard instead. The summary is text for a person to read — it
  does not import automatically anywhere. "Share backup file" shares
  the JSON backup as a file through the share sheet when supported
  (otherwise it downloads as before). A backup file only imports if
  someone manually imports it in GlycoBalance — sending it on WhatsApp
  does not import it automatically. Sharing sends health data to
  whoever is picked in the share sheet, so check the recipient.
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
src/state.js        defaults, migration, localStorage          (no DOM)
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
static site. Host the folder anywhere that serves static files (or open it
from a local server), and install it from the browser for offline use.

## Updates
App code (HTML/JS/CSS) is network-first with a cache fallback, so an online
load always runs the newest version as one consistent set, and the cache
only serves offline. The running version is shown in the header
(e.g. `v4.16.0`). If an update ever seems stuck, close the app fully and
reopen it while online; as a last resort, clear the site's cached data
(export a backup first — clearing site data can delete local history).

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
