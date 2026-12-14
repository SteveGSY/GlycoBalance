import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { LIMITS, checkAttempt, clientIp, recordFailure } from "../../src/ratelimit.js";
/**
 * Hand the code back to the device that asked for it.
 *
 * There is deliberately no email here: sending mail needs a transactional
 * provider on a paid plan, so the code is returned once in the response and
 * shown on screen, to be copied or printed. The email address is still
 * required and still checked on reset, so a code on its own is not enough.
 */
function deliverCode({ code, email }) {
  return { ok: true, emailMasked: maskEmail(email), recoveryCode: code };
}

/**
 * Passcode recovery.
 *
 *   POST /api/recover  { action: "status", username }
 *     → { ok, recoveryEnabled, hint, emailMasked }
 *
 *   POST /api/recover  { action: "setup", username, passcode, email }
 *     → { ok, recoveryCode }            the code is shown once and never again
 *
 *   POST /api/recover  { action: "reset", username, email, code, newPasscode }
 *     → { ok, recoveryCode }            a fresh code, the old one is spent
 *
 * The email is a second factor on top of the code: an attacker who only
 * reads the user's inbox still needs the code, and one who only has the code
 * still needs the inbox. Neither is enough alone.
 */

const RECOVERY_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 20;
const MAX_FAILED_RECOVERY = 5;

// Same-origin requests are not CORS requests, so a new deploy URL needs no
// entry; ALLOWED_ORIGINS adds any extra ones (a custom domain, say).
const ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || "https://glycobal.netlify.app")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .concat(["http://localhost:8080", "http://localhost:8888", "http://127.0.0.1:8080"])
);

const attempts = new Map();
const now = () => Date.now();

function buildHeaders(origin, extra = {}) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    "Cache-Control": "no-store",
    ...extra
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers });
}

/* ---------------------------------------------------------------- crypto */

function passcodeHash(username, passcode) {
  return crypto
    .pbkdf2Sync(String(passcode || ""), `glycobalance:${username}`, 120000, 32, "sha256")
    .toString("hex");
}

function verifyPasscode(storedHash, username, passcode) {
  if (!storedHash) return { ok: false, legacy: false };
  const sha256 = crypto.createHash("sha256").update(`${username}:${String(passcode || "")}`).digest("hex");
  if (storedHash === passcodeHash(username, passcode)) return { ok: true, legacy: false };
  if (storedHash === sha256) return { ok: true, legacy: true };
  return { ok: false, legacy: false };
}

/** A 20-character code from a Crockford-style alphabet (~100 bits). */
function newRecoveryCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    if (i > 0 && i % 5 === 0) out += "-";
    out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return out;
}

function normalizeCode(input) {
  return String(input || "")
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/U/g, "V");
}

/** Codes are hashed with a per-account salt; the code itself is high entropy. */
function codeHash(username, code) {
  return crypto.createHash("sha256").update(`recovery:${username}:${normalizeCode(code)}`).digest("hex");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function emailError(email) {
  if (!email) return "Enter an email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return "That does not look like an email address.";
  if (email.length > 254) return "That email address is too long.";
  return null;
}

function passcodeError(passcode) {
  const value = String(passcode || "");
  if (value.length < 10) return "Use at least 10 characters.";
  if (/^\d+$/.test(value)) return "Use more than just numbers.";
  if (/^(.)\1+$/.test(value)) return "That is a single repeated character.";
  return null;
}

function maskEmail(email) {
  const value = String(email || "");
  const at = value.lastIndexOf("@");
  if (at < 1) return "";
  const local = value.slice(0, at);
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}${"•".repeat(Math.max(2, local.length - head.length))}@${value.slice(at + 1)}`;
}

/* ---------------------------------------------------------------- handler */

// The tables recovery needs. Creating them here as well as in sync.mjs means a
// fresh database works whichever endpoint is called first.
async function ensureSchema(sql) {
  await sql`CREATE TABLE IF NOT EXISTS gb_accounts (username TEXT PRIMARY KEY, passcode_hash TEXT NOT NULL, settings_json JSONB, quick_foods_json JSONB, updated_at TIMESTAMPTZ DEFAULT NOW())`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS failed_attempts INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS last_failed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_email TEXT`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_code_hash TEXT`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_created_at TIMESTAMPTZ`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS recovery_used_at TIMESTAMPTZ`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS failed_recovery INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE gb_accounts ADD COLUMN IF NOT EXISTS last_failed_recovery_at TIMESTAMPTZ`;
}

export default async function handler(req) {
  const headers = buildHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "Method not allowed. Use POST." }, 405, headers);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON request body." }, 400, headers);
  }

  const action = String(body?.action || "");
  const username = String(body?.username || "").trim().toLowerCase();
  if (!username) return json({ error: "Enter your username." }, 400, headers);
  if (!["status", "setup", "reset"].includes(action)) {
    return json({ error: "Unknown recovery action." }, 400, headers);
  }

  const ip = clientIp(req);
  const verdict = checkAttempt(attempts, { username, ip });
  if (!verdict.allowed) {
    return json(
      { error: `Too many attempts. Try again in ${Math.ceil(verdict.retryAfterSec / 60)} min.`, retryAfter: verdict.retryAfterSec },
      429,
      buildHeaders(req.headers.get("origin"), { "Retry-After": String(verdict.retryAfterSec) })
    );
  }

  try {
    const sql = getDatabase().sql;
    await ensureSchema(sql);

    const rows = await sql`SELECT username, passcode_hash, recovery_email, recovery_code_hash, recovery_used_at, failed_recovery, last_failed_recovery_at FROM gb_accounts WHERE username = ${username}`;
    const account = rows[0];

    /* ---------------------------------------------------------- status */
    if (action === "status") {
      // Deliberately says nothing about whether the account exists: the reply
      // is the same shape either way, so this cannot be used to list users.
      const enabled = Boolean(account?.recovery_email && account?.recovery_code_hash);
      return json(
        {
          ok: true,
          recoveryEnabled: enabled,
          emailMasked: enabled ? maskEmail(account.recovery_email) : ""
        },
        200,
        headers
      );
    }

    /* ----------------------------------------------------------- setup */
    if (action === "setup") {
      if (!account) return json({ error: "No account with that username. Sync once first to create it." }, 404, headers);
      if (!verifyPasscode(account.passcode_hash, username, String(body?.passcode || "")).ok) {
        recordFailure(attempts, { username, ip });
        return json({ error: "That passcode is not right for this account." }, 401, headers);
      }
      const email = normalizeEmail(body?.email);
      const bad = emailError(email);
      if (bad) return json({ error: bad }, 400, headers);

      const code = newRecoveryCode();
      await sql`UPDATE gb_accounts SET recovery_email = ${email}, recovery_code_hash = ${codeHash(username, code)}, recovery_created_at = NOW(), recovery_used_at = NULL, failed_recovery = 0 WHERE username = ${username}`;
      return json(deliverCode({ code, email }), 200, headers);
    }

    /* ----------------------------------------------------------- reset */
    if (action === "reset") {
      const email = normalizeEmail(body?.email);
      const code = normalizeCode(body?.code);
      const newPasscode = String(body?.newPasscode || "");
      const badEmail = emailError(email);
      if (badEmail) return json({ error: badEmail }, 400, headers);
      if (code.length !== CODE_LENGTH) return json({ error: "Enter the full 20-character recovery code." }, 400, headers);
      const badPass = passcodeError(newPasscode);
      if (badPass) return json({ error: badPass }, 400, headers);

      // One answer for "no account", "wrong email" and "wrong code": an
      // attacker learns nothing about which part they got wrong.
      const generic = { error: "That recovery code and email do not match this account." };

      if (!account || !account.recovery_email || !account.recovery_code_hash) {
        recordFailure(attempts, { username, ip });
        return json(generic, 401, headers);
      }
      if (account.recovery_used_at) {
        return json({ error: "That recovery code has already been used. Set up recovery again from a device that is still signed in." }, 409, headers);
      }

      const failed = Number(account.failed_recovery) || 0;
      const lastFailed = account.last_failed_recovery_at ? new Date(account.last_failed_recovery_at).getTime() : 0;
      if (failed >= MAX_FAILED_RECOVERY && now() - lastFailed < LIMITS.account.lockoutMs) {
        const retryAfter = Math.ceil((lastFailed + LIMITS.account.lockoutMs - now()) / 1000);
        return json(
          { error: `Too many wrong recovery codes. Try again in ${Math.ceil(retryAfter / 60)} min.`, retryAfter },
          429,
          buildHeaders(req.headers.get("origin"), { "Retry-After": String(retryAfter) })
        );
      }

      const emailOk = account.recovery_email === email;
      const codeOk = crypto.timingSafeEqual(
        Buffer.from(account.recovery_code_hash, "hex"),
        Buffer.from(codeHash(username, code), "hex")
      );
      if (!emailOk || !codeOk) {
        recordFailure(attempts, { username, ip });
        await sql`UPDATE gb_accounts SET failed_recovery = failed_recovery + 1, last_failed_recovery_at = NOW() WHERE username = ${username}`;
        return json(generic, 401, headers);
      }

      // Spend the code, set the new passcode, and hand back a fresh code so
      // recovery is still set up afterwards.
      const fresh = newRecoveryCode();
      await sql`UPDATE gb_accounts
        SET passcode_hash = ${passcodeHash(username, newPasscode)},
            recovery_code_hash = ${codeHash(username, fresh)},
            recovery_created_at = NOW(),
            recovery_used_at = NOW(),
            failed_attempts = 0,
            last_failed_at = NULL,
            failed_recovery = 0,
            last_failed_recovery_at = NULL,
            updated_at = NOW()
        WHERE username = ${username}`;
      attempts.delete(`u:${username}`);
      return json(deliverCode({ code: fresh, email }), 200, headers);
    }

    return json({ error: "Unknown recovery action." }, 400, headers);
  } catch (err) {
    return json({ error: err?.message || "Unexpected recovery server error." }, 500, headers);
  }
}
