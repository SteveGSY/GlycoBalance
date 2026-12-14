/**
 * Passcode recovery, client side.
 *
 * A recovery code is a one-time secret the server generates. It is shown to
 * the user exactly once, when they set recovery up, and only its hash is
 * stored. The user keeps the code (password manager, printed note) and, if
 * they forget their passcode, exchanges it for a new one.
 *
 * Nothing here talks to the network: it only formats, checks and compares
 * codes, so it can be unit tested without a server.
 */

// Crockford-style alphabet: no I, L, O, U — nothing that is misread or
// mistyped when copied off a screen by hand.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GROUP = 5;
const GROUPS = 4; // 20 characters ≈ 100 bits

/** Turn bytes into a grouped code, e.g. "7K2QM-4XP9A-…". */
export function formatCode(bytes) {
  let out = '';
  for (let i = 0; i < GROUPS * GROUP; i++) {
    if (i > 0 && i % GROUP === 0) out += '-';
    out += ALPHABET[bytes[i % bytes.length] % ALPHABET.length];
  }
  return out;
}

/**
 * Normalise what the user typed: upper case, no spaces or dashes, and the
 * usual lookalikes mapped back (O→0, I/L→1) so a hand-copied code still works.
 */
export function normalizeCode(input) {
  return String(input || '')
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/U/g, 'V');
}

/** True when the input looks like a complete recovery code. */
export function isWellFormedCode(input) {
  const clean = normalizeCode(input);
  return clean.length === GROUPS * GROUP && [...clean].every((c) => ALPHABET.includes(c));
}

/** Group a normalised code for display: "7K2QM-4XP9A-…". */
export function groupCode(input) {
  const clean = normalizeCode(input);
  return clean.match(new RegExp(`.{1,${GROUP}}`, 'g'))?.join('-') ?? '';
}

/** A short hint so the user can tell which code they are looking at. */
export function codeHint(code) {
  const clean = normalizeCode(code);
  if (clean.length < 6) return '';
  return `${groupCode(clean).slice(0, GROUP)}…${groupCode(clean).slice(-3)}`;
}

/** Very rough strength estimate for a passcode, 0–4, for a strength bar. */
export function passcodeStrength(passcode) {
  const value = String(passcode || '');
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score++;
  if (value.length >= 12) score++;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value)) score++;
  if (value.length < 8) score = Math.min(score, 1);
  return Math.min(score, 4);
}

export const STRENGTH_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];

/** Validate a new passcode before it is sent. Returns an error or null. */
export function validateNewPasscode(passcode) {
  const value = String(passcode || '');
  if (value.length < 10) return 'Use at least 10 characters.';
  if (/^\d+$/.test(value)) return 'Use more than just numbers.';
  if (/^(.)\1+$/.test(value)) return 'That is a single repeated character.';
  return null;
}

/** Validate an email before it is sent. Returns an error or null. */
export function validateEmail(email) {
  const value = String(email || '').trim();
  if (!value) return 'Enter an email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'That does not look like an email address.';
  if (value.length > 254) return 'That email address is too long.';
  return null;
}

/** Never show the full address back to the user; mask it like a bank would. */
export function maskEmail(email) {
  const value = String(email || '').trim();
  const at = value.lastIndexOf('@');
  if (at < 1) return value;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}${'•'.repeat(Math.max(2, local.length - head.length))}@${domain}`;
}
