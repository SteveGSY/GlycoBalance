import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { LIMITS, checkAttempt, clientIp, recordFailure, recordSuccess } from "../../src/ratelimit.js";

// One limiter store per warm function instance (see src/ratelimit.js).
const attempts = new Map();
const now = () => Date.now();

// PBKDF2 with a fixed application salt: a plain SHA-256 lets anyone with a
// copy of the database brute-force short passcodes in seconds.
function hashPasscode(username, passcode) {
  const normalizedUser = String(username || "").toLowerCase().trim();
  return crypto
    .pbkdf2Sync(String(passcode || ""), `glycobalance:${normalizedUser}`, 120000, 32, "sha256")
    .toString("hex");
}

// Verifies against either the current PBKDF2 hash or a legacy SHA-256 hash,
// so existing accounts keep working and are upgraded on their next sync.
function verifyPasscode(storedHash, username, passcode) {
  const normalizedUser = String(username || "").toLowerCase().trim();
  const sha256 = crypto
    .createHash("sha256")
    .update(normalizedUser + ":" + String(passcode || ""))
    .digest("hex");
  if (storedHash === hashPasscode(username, passcode)) return { ok: true, legacy: false };
  if (storedHash === sha256) return { ok: true, legacy: true };
  return { ok: false, legacy: false };
}

// Only the app's own origins may call the sync endpoint cross-origin.
// The site's own origin needs no entry here: a same-origin request is not a
// CORS request. These are extra origins (a custom domain, local dev).
const ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || "https://glycobal.netlify.app")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .concat(["http://localhost:8080", "http://localhost:8888", "http://127.0.0.1:8080"])
);

function buildHeaders(origin, extra = {}) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    ...extra
  };
  // A GitHub Pages copy of the app calls this API cross-origin. Those URLs are
  // github.io and cannot read the database, so they are allowed by pattern.
  const isPagesCopy = !!origin && /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin);
  if (origin && (ALLOWED_ORIGINS.has(origin) || isPagesCopy)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

// The tables this app needs. Created on demand so a brand-new site (or a new
// clone of the repo deployed somewhere else) gets a working database without
// anyone running a migration by hand.
async function ensureSchema(sql) {
  await sql`CREATE TABLE IF NOT EXISTS gb_accounts (username TEXT PRIMARY KEY, passcode_hash TEXT NOT NULL, settings_json JSONB, quick_foods_json JSONB, failed_attempts INT NOT NULL DEFAULT 0, last_failed_at TIMESTAMPTZ, updated_at TIMESTAMPTZ DEFAULT NOW())`;
  // Existing installs predate these columns; add them if they are missing.
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS failed_attempts INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS last_failed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_email TEXT`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_code_hash TEXT`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_created_at TIMESTAMPTZ`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_used_at TIMESTAMPTZ`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS failed_recovery INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS last_failed_recovery_at TIMESTAMPTZ`;
  await sql`CREATE TABLE IF NOT EXISTS gb_dose_logs (id TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES gb_accounts(username) ON DELETE CASCADE, payload_json JSONB NOT NULL, logged_ts BIGINT NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`;
}

/**
 * Health check: is this function running, and is its database reachable and
 * fully set up? The client asks this at start-up to decide whether to offer
 * sync, and it is what creates the schema on a fresh database.
 */
async function health(headers) {
  try {
    const db = getDatabase();
    await ensureSchema(db.sql);
    return new Response(
      JSON.stringify({ ok: true, server: "glycobalance-sync", database: "ready", schema: "ready" }),
      { status: 200, headers }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: `Sync server is up but its database is not ready: ${err?.message || "unknown error"}` }),
      { status: 503, headers }
    );
  }
}

export default async function handler(req) {
const headers = buildHeaders(req.headers.get("origin"));
if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed. Use POST." }), { status: 405, headers });

try {
let body;
try {
  body = await req.json();
} catch (_) {
  return new Response(JSON.stringify({ error: "Invalid JSON request body." }), { status: 400, headers });
}

if (body?.action === "health") return await health(headers);

const username = String(body?.username || "").trim().toLowerCase();
const passcode = String(body?.passcode || "");
if (!username || !passcode) {
  return new Response(JSON.stringify({ error: "Username and passcode are required." }), { status: 400, headers });
}

const ip = clientIp(req);
const attempt = { username, ip };
const verdict = checkAttempt(attempts, attempt);
if (!verdict.allowed) {
  const wait = `${Math.ceil(verdict.retryAfterSec / 60)} min`;
  return new Response(
    JSON.stringify({
      error: `Too many failed passcode attempts. Try again in ${wait}.`,
      retryAfter: verdict.retryAfterSec
    }),
    {
      status: 429,
      headers: buildHeaders(req.headers.get("origin"), { "Retry-After": String(verdict.retryAfterSec) })
    }
  );
}

const passHash = hashPasscode(username, passcode);
const db = getDatabase();
const sql = db.sql;

await ensureSchema(sql);

// The in-memory limiter resets whenever the function instance is recycled, so
// the account's failure count is also kept in the database: that survives a
// cold start and spreads across every instance Netlify runs.
const existing = await sql`SELECT username, passcode_hash, settings_json, quick_foods_json, failed_attempts, last_failed_at FROM gb_accounts WHERE username = ${username}`;
let account = existing[0];
let effectiveSettings = body.settings && typeof body.settings === "object" ? body.settings : {};

if (account) {
  const failed = Number(account.failed_attempts) || 0;
  const lastFailed = account.last_failed_at ? new Date(account.last_failed_at).getTime() : 0;
  const stillLocked = failed >= LIMITS.account.max && now() - lastFailed < LIMITS.account.lockoutMs;
  if (stillLocked) {
    const retryAfter = Math.ceil((lastFailed + LIMITS.account.lockoutMs - now()) / 1000);
    return new Response(
      JSON.stringify({
        error: `Too many failed passcode attempts. Try again in ${Math.ceil(retryAfter / 60)} min.`,
        retryAfter
      }),
      { status: 429, headers: buildHeaders(req.headers.get("origin"), { "Retry-After": String(retryAfter) }) }
    );
  }
}

if (!account) {
  await sql`INSERT INTO gb_accounts (username, passcode_hash, settings_json, quick_foods_json) VALUES (${username}, ${passHash}, ${JSON.stringify(effectiveSettings)}::jsonb, ${JSON.stringify(body.quickFoods || [])}::jsonb)`;
  account = { username, passcode_hash: passHash, settings_json: effectiveSettings, quick_foods_json: body.quickFoods || [] };
} else if (!verifyPasscode(account.passcode_hash, username, passcode).ok) {
  recordFailure(attempts, attempt);
  const row = await sql`UPDATE gb_accounts SET failed_attempts = failed_attempts + 1, last_failed_at = NOW() WHERE username = ${username} RETURNING failed_attempts`;
  const failures = Number(row[0]?.failed_attempts) || 0;
  const left = Math.max(0, LIMITS.account.max - failures);
  return new Response(
    JSON.stringify({
      error: left > 0
        ? `Incorrect passcode for this account. ${left} attempt${left === 1 ? "" : "s"} left before a temporary lockout.`
        : "Incorrect passcode. This account is locked for 15 minutes."
    }),
    { status: 401, headers }
  );
} else {
  recordSuccess(attempts, attempt);
  if (verifyPasscode(account.passcode_hash, username, passcode).legacy) {
    await sql`UPDATE gb_accounts SET passcode_hash = ${passHash} WHERE username = ${username}`;
  }
  if (Number(account.failed_attempts) > 0) {
    await sql`UPDATE gb_accounts SET failed_attempts = 0, last_failed_at = NULL WHERE username = ${username}`;
  }
  const dbSettings = (account.settings_json && typeof account.settings_json === "object") ? account.settings_json : {};
  const incomingTs = Number(effectiveSettings.settingsUpdatedAt) || 0;
  const dbTs = Number(dbSettings.settingsUpdatedAt) || 0;

  if (dbTs > incomingTs) {
    effectiveSettings = dbSettings;
  } else {
    effectiveSettings = { ...dbSettings, ...effectiveSettings, settingsUpdatedAt: incomingTs || Date.now() };
    await sql`UPDATE gb_accounts SET settings_json = ${JSON.stringify(effectiveSettings)}::jsonb, quick_foods_json = ${JSON.stringify(Array.isArray(body.quickFoods) ? body.quickFoods : (account.quick_foods_json || []))}::jsonb, updated_at = NOW() WHERE username = ${username}`;
  }
}

const deletedIds = Array.isArray(body.deletedIds) ? body.deletedIds : [];
for (const delId of deletedIds) {
  if (!delId) continue;
  await sql`DELETE FROM gb_dose_logs WHERE id = ${String(delId)} AND username = ${username}`;
}

const incomingHistory = Array.isArray(body.history) ? body.history : [];
for (const item of incomingHistory) {
  if (!item || !item.id) continue;
  if (deletedIds.includes(item.id)) continue;
  const loggedTs = Number(item.timestamp) || Date.now();
  await sql`INSERT INTO gb_dose_logs (id, username, payload_json, logged_ts, updated_at) VALUES (${String(item.id)}, ${username}, ${JSON.stringify(item)}::jsonb, ${loggedTs}, NOW()) ON CONFLICT (id) DO UPDATE SET payload_json = EXCLUDED.payload_json, logged_ts = EXCLUDED.logged_ts, updated_at = NOW() WHERE gb_dose_logs.username = ${username}`;
}

const rows = await sql`SELECT payload_json FROM gb_dose_logs WHERE username = ${username} ORDER BY logged_ts DESC LIMIT 500`;
return new Response(JSON.stringify({ ok: true, username, settings: effectiveSettings, quickFoods: account.quick_foods_json || body.quickFoods || [], history: rows.map(r => r.payload_json) }), { status: 200, headers });
} catch (err) {
return new Response(JSON.stringify({ error: err?.message || "Unexpected sync server error." }), { status: 500, headers });
}
}
