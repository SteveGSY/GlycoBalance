# GlycoBalance v4

UK insulin bolus calculator (mmol/L). Offline-first PWA with an optional
Netlify + Postgres sync backend.

![Calculator](docs/calculator-dark.png)

## What changed from the single-file version

### Bugs fixed
| # | Problem in v3 (`index.html`) | Fix |
|---|---|---|
| 1 | `.btn-danger` CSS rule was corrupted — its `padding`/`border-radius`/`cursor` declarations had been merged into `.badge-uk`, so every Delete/Remove button rendered with a stray dark pill behind it | Rule restored in `css/app.css` |
| 2 | A glucose of `999` and 5000 g of carbs produced **897.40 U** with no warning | `LIMITS` in `src/calc.js` reject out-of-range input, and any recommendation above 30 U is capped and flagged |
| 3 | History rows were built with `innerHTML` and an inline `onclick="deleteEntry('${id}')"`; a synced entry with a crafted `id` or `window` string executed script | All rendering uses `createElement`/`textContent`; delete uses a listener, not a string |
| 4 | `syncNow()` merged `data.settings` without re-validating, so a bad server payload could set `icr: 0` (divide by zero → `Infinity` U) | `normalizeSlots()`/`migrate()` clamp every field on load, on sync and on save |
| 5 | `localStorage.setItem` threw in private mode / when full and killed the click handler | `saveState()` returns `false` and the UI shows "Could not save" |
| 6 | Deleting a slot/entry used `window.confirm` (blocking, unstyleable) and the delete flow was unguarded | `<dialog>` confirmation, with what exactly is being removed |
| 7 | Overlapping or gapped time slots were accepted silently; the first match won with no warning | `findOverlappingSlots()` warns under the editor |
| 8 | Empty `settings.slots` after a bad sync made `resolveActiveSlot` fall back to a slot with `undefined` ICR | Always ≥ 1 normalised slot |
| 9 | `state.settings.settingsUpdatedAt = Date.now() + 5` (clock skew hack) could beat a genuinely newer remote save | Plain `Date.now()`; server wins only when strictly newer |
| 10 | Refresh timers called `forceRefreshIOB()` which re-rendered settings while the user was typing in them | Settings render only on tab entry; leaving the tab auto-saves |
| 11 | Every reload re-wrote the "actual dose" field, overwriting a value the user had typed | The suggested dose only replaces an untouched field |
| 12 | Sync sent `quickFoods` but never read them back; the response field was ignored | `mergeResponse()` handles `quickFoods` |
| 13 | `fetch` had no timeout — a hung request left the badge on "Syncing…" forever | 15 s `AbortController` timeout with a clear message |
| 14 | Service worker: none (the manifest was a data-URI, so no install prompt, no offline) | Real `manifest.json`, icons, and a versioned `sw.js` |
| 15 | Manifest was inline `data:` — Chrome/Edge never offer "Install app" | `manifest.json` + 192/512 icons |
| 16 | 30+ form controls (slot name/start/end/ICR/ISF, carb presets) had no accessible name | Every control labelled, `aria-label` on repeated rows |

### Professional polish
- **Light and dark themes** — follows the OS, with a manual toggle that persists.
- **Design tokens** in one place (`css/app.css`), proper focus rings, `prefers-reduced-motion`, print styles.
- **Icon tab bar** with `role="tablist"`, arrow-key navigation and `aria-selected`.
- **Safety note** on the calculator, a hypo state that refuses to calculate, and inline field errors with `aria-invalid`.
- **Logbook summary** (today / 7 days / count), empty states, relative timestamps.
- **Data management**: export a JSON backup, import with merge-not-replace, clear-all behind a confirmation.
- **Deep links** (`#calc`, `#log`, `#settings`, `#sync`).
- **Sync** moved behind an "Advanced" disclosure; errors are readable sentences.

## Structure
```
index.html          markup only
css/app.css         design tokens + styles
src/calc.js         pure maths: IOB, bolus, slots, rounding   (no DOM)
src/state.js        defaults, migration, localStorage          (no DOM)
src/sync.js         network client, merge rules                (no DOM)
src/ui.js           the only module that touches the DOM
test/*.test.js      29 unit tests (node --test)
sw.js               offline shell, network-first for navigations
```

## Run
```bash
npm test          # 29 unit tests
npm run serve     # http://localhost:8080
```

## Data compatibility
Existing data under `glycobalance_state_v3` / `_v2` is migrated on first load:
v2 `timeSlots` + `icr` maps become slot objects, malformed history rows are
dropped rather than crashing the page, and quick-carb presets are normalised.

## Where it runs, and what works there

The app checks at start-up where it is hosted, and whether that host has a
server, before offering sync (`src/host.js`):

| Host | Calculator, logbook, offline, install | Cloud sync | Passcode recovery |
|---|---|---|---|
| Netlify (static + functions) | yes | yes | yes |
| GitHub Pages | yes | **no** — a notice replaces the sync form | no |
| Local (`npm start`, `file://`) | yes | no, unless the endpoint is set to a live API | no |

The check is a `POST {action:"health"}` to the sync endpoint. A JSON answer
means functions are running; the host's own HTML 404/405 means static files
only, and the sync and recovery UI is hidden rather than left to fail. On
GitHub Pages the endpoint defaults to the deployed API, so a Pages copy can
still sync if that API is up and its `ALLOWED_ORIGINS` (or the `*.github.io`
rule in `sync.mjs`) allows it.

Live: **https://glycobal.netlify.app** (everything) and
**https://stevegsy.github.io/GlycoBalance/** (calculator only).

## Telegram bot (optional)

`netlify/functions/telegram.mjs` answers Telegram messages with a bolus, using
the same `calculateBolus` as the app — the 30 U cap, the hypo refusal and the
rounding all apply. `src/telegram.js` holds the parsing and wording, with 15
unit tests; the function itself does no maths.

Set it up once:

1. Message **@BotFather** in Telegram → `/newbot` → note the token.
2. `netlify env:set TELEGRAM_TOKEN 123456:ABC...`
3. `netlify env:set TELEGRAM_SECRET <a long random string>`
4. Deploy, then point Telegram at the webhook:
   `curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<site>/api/telegram&secret_token=<SECRET>"`

Then message the bot:

| You send | It replies |
|---|---|
| `9.0 60` | 7.50 U, with the meal/correction split |
| `5.2` | correction only |
| `3.2 40` | a hypo warning, and no dose at all |
| `/help` | the format and the defaults |

**Limits, stated plainly:** it uses one shared default profile (ICR 10, ISF 2.5,
target 5.5 mmol/L) and stores nothing — no account, no history, no insulin on
board. It is a calculator in a chat window, not a personal dose record. For
that, the web app's sync is the right place.

The endpoint always answers `200`, even when the send fails, so Telegram does
not replay the same update; failures are in the function's logs.

## The database creates itself

There is no migration step to run. The first `health` call (which the app makes
at start-up) runs `ensureSchema()`: it creates `gb_accounts` and `gb_dose_logs`
and adds any missing columns with `ADD COLUMN IF NOT EXISTS`. So deploying this
repo to a **new Netlify site** gives that site a working database on first
load, with nothing to do by hand. The tables are per site, so a new site starts
empty.

## Host it from your own GitHub repo

The app is already static, so a new repo works as-is:

1. Push this folder to a repo (it is a plain static site; nothing to compile).
2. In Netlify: **Add new site → Import an existing project → GitHub**, pick the repo.
3. Build command: leave **empty**. Publish directory: **`.`** (the repo root).
   `netlify.toml` supplies the functions directory, the `/api/*` routes and the headers.
4. Netlify provisions a **fresh, empty database** for the new site automatically
   (`@netlify/database` is in `package.json`), with the tables created on the
   first sync. Nothing is shared with `glycobal.netlify.app`.
5. Optional: set `ALLOWED_ORIGINS` to a comma-separated list of any *extra*
   origins allowed to call the API (a custom domain). The site's own origin is
   always allowed and needs no entry.

Notes:
- `netlify.toml` points `publish` at the repo root, so `node_modules/` and
  `docs/` are uploaded too unless Netlify ignores them. That is harmless; the
  `.gitignore` keeps `node_modules` out of the repo anyway.
- The sync data lives in the site's database. Moving to a new repo means new
  accounts, or re-syncing from a device that still has the data.
- Deploys on a Netlify account that is out of credits are blocked whatever the
  repo, so check the account's billing page first.

## Deploy (Netlify)

Live at **https://glycobal.netlify.app** (project `glycobal`).

```
netlify deploy --prod --dir . --functions netlify/functions
```

`netlify.toml` publishes the folder as-is, routes `/api/sync` to
`netlify/functions/sync.mjs`, and sets no-cache on `sw.js` and the HTML shell so
a deploy is never masked by a stale service worker or edge cache.

### Sync function hardening
- Passcodes now use **PBKDF2-SHA256** (120 000 iterations, per-user salt) instead
  of a single SHA-256. Existing SHA-256 hashes still verify and are upgraded on
  the account's next successful sync.
- CORS is limited to the app's own origins (`glycobal.netlify.app` and
  localhost dev ports) instead of `Access-Control-Allow-Origin: *`.
- **Passcode attempts are rate limited** (`src/ratelimit.js`, 9 unit tests):
  - 5 wrong passcodes on one account → `401` with the attempts left, then a
    15-minute lockout answering `429` with `Retry-After`. Even the correct
    passcode is refused while locked.
  - 20 failures from one caller address → 30-minute lockout, so one machine
    cannot spray thousands of usernames.
  - A correct passcode clears that account's failures.
  - Two layers: an in-memory bucket per warm function instance (fast, cheap) and
    a `failed_attempts` / `last_failed_at` counter on `gb_accounts` (survives
    cold starts and covers every instance). The table is created with
    `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, so existing databases upgrade on
    the next request.

  It is a speed bump, not a wall: a passcode should still be long, and PBKDF2
  is what makes each guess expensive.

## Passcode recovery

Set up once from **Sync → Passcode recovery**: the current passcode plus an
email address, and the server hands back a **20-character recovery code**
(`XXXXX-XXXXX-XXXXX-XXXXX`) shown exactly once, with Copy and Print. Only its
hash is stored.

There is deliberately **no email sending**. Transactional email needs a
provider (Resend, SendGrid) on a paid Netlify plan, so the code is shown on
screen instead. The email address is still required and still checked on reset,
so the code on its own is not enough to take an account.

If the passcode is forgotten, **Forgot your passcode?** asks for the username,
the email address and the code, then a new passcode. Both the email *and* the
code must be right: someone with only the code, or only the address, gets
nowhere. On success the old passcode stops working immediately, the used code
is spent (replaying it returns `409`), a fresh code is issued and shown once,
and this device is signed in with the new passcode.

Safety properties:
- Codes use an alphabet with no `I`, `L`, `O` or `U`; typing them in lower
  case, with spaces or dashes, or with `O`/`I`/`L` instead of `0`/`1` still works.
- Every wrong email/code pair gets the *same* message, so the endpoint cannot be
  used to discover accounts or to check a guess.
- Recovery attempts go through the same limiter (5 wrong, then a 15-minute
  `429`), so a code cannot be brute-forced.
- `Cache-Control: no-store` on every reply, and the recovery endpoint is its
  own function at `/api/recover`.

## Safety
This is an arithmetic helper, not medical advice or a medical device. It does
not replace a clinician's dosing plan, a pump's own calculator or CGM alarms.
