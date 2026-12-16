/**
 * Dexcom Share (unofficial) — optional online glucose fetch.
 *
 * The login is remembered on this device only, under its own
 * localStorage key. It is deliberately NOT part of app state or
 * settings, so family-sync shares, settings sync, backups and
 * exports can never include it. Manual glucose entry keeps working
 * offline; this is only a pre-fill helper and never logs a dose.
 *
 * One attempt per user tap, no retry loops: repeated failed logins
 * can lock the Dexcom account.
 */

export const DEXCOM_STORAGE_KEY = 'glycobalance_dexcom_v1';
export const DEXCOM_APP_ID = 'd89443d2-327c-4a6f-89e5-496bbb0317db';
export const DEXCOM_BASES = Object.freeze({
  ous: 'https://shareous1.dexcom.com/ShareWebServices/Services',
  us: 'https://share2.dexcom.com/ShareWebServices/Services'
});
export const DEXCOM_STALE_MS = 15 * 60 * 1000;

const TREND_LABELS = {
  None: 'no trend',
  DoubleUp: 'rising fast ↑↑',
  SingleUp: 'rising ↑',
  FortyFiveUp: 'rising slowly ↗',
  Flat: 'steady →',
  FortyFiveDown: 'falling slowly ↘',
  SingleDown: 'falling ↓',
  DoubleDown: 'falling fast ↓↓',
  NotComputable: 'trend not computable',
  NonComputable: 'trend not computable',
  RateOutOfRange: 'changing too fast to compute'
};

// Older Share responses encode the trend as a number.
const TREND_BY_CODE = [
  'None', 'DoubleUp', 'SingleUp', 'FortyFiveUp', 'Flat',
  'FortyFiveDown', 'SingleDown', 'DoubleDown', 'NotComputable',
  'RateOutOfRange'
];

export function normalizeDexcomRegion(region) {
  return region === 'us' ? 'us' : 'ous';
}

export function dexcomBase(region) {
  return DEXCOM_BASES[normalizeDexcomRegion(region)];
}

/** Account/session IDs arrive as a quoted string or an object. */
export function cleanDexcomId(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'string') return parsed;
    if (parsed && typeof parsed === 'object') {
      return String(
        parsed.accountId || parsed.AccountId ||
        parsed.sessionId || parsed.SessionId || ''
      );
    }
  } catch {
    // Plain text below.
  }
  return raw.replace(/^"+|"+$/g, '');
}

/** Dexcom times look like Date(1731645818222) or Date(1731645818222-0500). */
export function parseDexcomTime(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).match(/Date\((\d+)/);
  if (match) return Number(match[1]);
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function mgdlToMmol(mgdl) {
  const value = Number(mgdl);
  return Number.isFinite(value) ? value * 0.0555 : null;
}

export function trendLabel(trend) {
  const key = typeof trend === 'number' || /^\d+$/.test(String(trend ?? ''))
    ? TREND_BY_CODE[Number(trend)]
    : trend;
  return TREND_LABELS[key] || 'trend unknown';
}

export function readingAgeMs(reading, now = Date.now()) {
  if (!reading || !Number.isFinite(reading.timestamp)) return null;
  return Math.max(0, now - reading.timestamp);
}

export function isStaleReading(reading, now = Date.now()) {
  const age = readingAgeMs(reading, now);
  return age !== null && age > DEXCOM_STALE_MS;
}

/**
 * Normalise a ReadPublisherLatestGlucoseValues payload (array, newest
 * first) into one reading, or null when there is nothing usable.
 */
export function parseLatestReading(payload, now = Date.now()) {
  const row = Array.isArray(payload) ? payload[0] : payload;
  if (!row || typeof row !== 'object') return null;
  const mgdl = Number(row.Value);
  const mmol = mgdlToMmol(mgdl);
  if (mmol === null || mgdl <= 0) return null;
  const timestamp = parseDexcomTime(row.WT ?? row.ST ?? row.DT);
  const reading = {
    mgdl,
    mmol,
    mmolText: mmol.toFixed(1),
    trend: row.Trend ?? null,
    trendLabel: trendLabel(row.Trend),
    timestamp
  };
  reading.ageMs = readingAgeMs(reading, now);
  reading.stale = isStaleReading(reading, now);
  return reading;
}

export function ageText(ageMs) {
  if (ageMs === null || ageMs === undefined) return 'time unknown';
  const mins = Math.round(ageMs / 60000);
  if (mins <= 0) return 'just now';
  return `${mins} min ago`;
}

/** One tidy line for the calculator, e.g. under the glucose field. */
export function dexcomStatusText(reading, now = Date.now()) {
  if (!reading) return '';
  const age = readingAgeMs(reading, now);
  const when = Number.isFinite(reading.timestamp)
    ? new Date(reading.timestamp).toLocaleTimeString('en-GB', {
        hour: '2-digit', minute: '2-digit'
      })
    : null;
  const parts = [
    `Dexcom ${reading.mmolText} mmol/L`,
    reading.trendLabel,
    when ? `${when} (${ageText(age)})` : ageText(age)
  ];
  const line = parts.join(' · ');
  return isStaleReading(reading, now)
    ? `${line} — over 15 minutes old, check before using`
    : line;
}

/* --------------------------------------------------- login storage */

function cleanLogin(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const account = typeof raw.account === 'string' ? raw.account.trim() : '';
  const password = typeof raw.password === 'string' ? raw.password : '';
  if (!account || !password) return null;
  return {
    account,
    password,
    region: normalizeDexcomRegion(raw.region),
    // Opt-in only, default off: include an encrypted copy of this
    // login in family shares. The family passphrase itself is never
    // stored anywhere — it is asked for at share/import time.
    shareLogin: raw.shareLogin === true
  };
}

export function loadDexcomLogin(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(DEXCOM_STORAGE_KEY);
    return raw ? cleanLogin(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveDexcomLogin(login, storage = globalThis.localStorage) {
  const clean = cleanLogin(login);
  if (!clean || !storage) return false;
  try {
    storage.setItem(DEXCOM_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearDexcomLogin(storage = globalThis.localStorage) {
  try {
    if (storage) storage.removeItem(DEXCOM_STORAGE_KEY);
  } catch {
    // Nothing else to do — the in-memory copy is dropped by the caller.
  }
}

/* -------------------------------------------------------- fetching */

async function postJson(fetchImpl, base, path, body) {
  let response;
  try {
    response = await fetchImpl(`${base}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error(
      'Could not reach Dexcom from this phone, so no glucose was fetched. ' +
      'Enter glucose manually, or tap Get from Dexcom again when you have a connection.'
    );
  }
  const text = await response.text();
  if (!response.ok) {
    // Never echo a response body that might carry account details
    // back into the UI or logs. Known refusal codes are only used
    // to classify the error: Dexcom can refuse a wrong password
    // with HTTP 500, not just 401/403.
    const refused = response.status === 401 || response.status === 403 ||
      /AccountPasswordInvalid|InvalidPassword|PasswordInvalid|AccountNotFound|InvalidAccount/i.test(text);
    const error = new Error(refused
      ? 'Dexcom would not accept that sign-in, so no glucose was fetched. ' +
        'Check your login details are correct: the publisher account ' +
        '(the main Dexcom account, not a follower), the password and the ' +
        'region in Settings → Dexcom, and that Share is on with a follower ' +
        'added. Wait a few minutes before trying again — repeated attempts ' +
        'can lock the account for 10–15 minutes. Manual glucose entry ' +
        'works as normal meanwhile.'
      : 'Dexcom had a problem at its end, so no glucose was fetched. ' +
        'Enter glucose manually, or tap Get from Dexcom again in a few minutes.');
    if (refused) error.code = 'dexcom-auth';
    throw error;
  }
  return text;
}

/** Sign in once and return {base, sessionId}. One attempt per step. */
async function dexcomSession(clean, fetchImpl) {
  const base = dexcomBase(clean.region);
  const accountId = cleanDexcomId(await postJson(
    fetchImpl, base, 'General/AuthenticatePublisherAccount',
    { accountName: clean.account, password: clean.password, applicationId: DEXCOM_APP_ID }
  ));
  if (!accountId) throw new Error('Dexcom signed in but sent no account details, so no glucose could be fetched.');
  const sessionId = cleanDexcomId(await postJson(
    fetchImpl, base, 'General/LoginPublisherAccountById',
    { accountId, password: clean.password, applicationId: DEXCOM_APP_ID }
  ));
  if (!sessionId) throw new Error('Dexcom signed in but did not start a session, so no glucose could be fetched.');
  return { base, sessionId };
}

async function fetchGlucosePayload(login, { minutes, maxCount }, fetchImpl) {
  const clean = cleanLogin(login);
  if (!clean) throw new Error('Dexcom is not connected on this phone yet.');
  if (typeof fetchImpl !== 'function') {
    throw new Error('Dexcom cannot be contacted from here just now.');
  }
  const { base, sessionId } = await dexcomSession(clean, fetchImpl);
  const text = await postJson(
    fetchImpl, base, 'Publisher/ReadPublisherLatestGlucoseValues',
    { sessionId, minutes, maxCount }
  );
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Dexcom sent a reply Pipsteady could not read, so no glucose was used.');
  }
}

const NO_GLUCOSE =
  'Dexcom accepted the login but sent no glucose yet. Check Share is ' +
  'on in the Dexcom app, a follower is added, and the sensor is uploading.';

/**
 * Sign in to Dexcom Share and fetch the latest reading.
 * Exactly one attempt at each step; throws a user-ready Error.
 */
export async function fetchLatestGlucose(login, fetchImpl = globalThis.fetch) {
  const payload = await fetchGlucosePayload(login, { minutes: 1440, maxCount: 1 }, fetchImpl);
  const reading = parseLatestReading(payload);
  if (!reading) throw new Error(NO_GLUCOSE);
  return reading;
}

/** Normalise a glucose payload into readings, oldest first. */
export function parseGlucoseReadings(payload, now = Date.now()) {
  const rows = Array.isArray(payload) ? payload : [];
  const readings = rows
    .map((row) => {
      if (!row || typeof row !== 'object') return null;
      const mgdl = Number(row.Value);
      const timestamp = parseDexcomTime(row.WT ?? row.ST ?? row.DT);
      if (!Number.isFinite(mgdl) || mgdl <= 0 || !Number.isFinite(timestamp)) return null;
      const mmol = mgdlToMmol(mgdl);
      return {
        timestamp,
        mgdl,
        mmol,
        mmolText: mmol.toFixed(1),
        trend: row.Trend ?? null,
        trendLabel: trendLabel(row.Trend)
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.timestamp - b.timestamp);
  const latest = readings.length ? readings[readings.length - 1] : null;
  if (latest) {
    latest.ageMs = readingAgeMs(latest, now);
    latest.stale = isStaleReading(latest, now);
  }
  return readings;
}

/**
 * Fetch up to 24 hours of readings (288 at 5-minute cadence) for
 * the Data tab. One attempt; throws a user-ready Error.
 */
export async function fetchGlucoseHistory(login, fetchImpl = globalThis.fetch) {
  const payload = await fetchGlucosePayload(
    login, { minutes: 1440, maxCount: 288 }, fetchImpl
  );
  const readings = parseGlucoseReadings(payload);
  if (!readings.length) throw new Error(NO_GLUCOSE);
  return readings;
}

/* --------------------------------- encrypted login in family shares */

/**
 * Optional, off by default: a family share may carry the Dexcom
 * login encrypted with a family passphrase (AES-GCM, key derived via
 * PBKDF2-SHA256 with a random salt; random IV per share). The
 * passphrase is never stored — the sender types it when sharing and
 * family type it when importing. Anyone with the message AND the
 * passphrase gets the full Dexcom account login, so the passphrase
 * must be shared separately from the message.
 *
 * The bundle travels as its own block AFTER the sync block, so older
 * app versions still import the log/settings and simply ignore it.
 * Backups/exports never include it.
 */
export const DEXCOM_PASSPHRASE_MIN = 10;
export const DEXCOM_KDF_ITERATIONS = 210000;
export const DEXCOM_SHARE_START = '--- GLYCOBALANCE DEXCOM LOGIN (ENCRYPTED) ---';
export const DEXCOM_SHARE_END = '--- END DEXCOM LOGIN ---';

const b64urlEncode = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64urlDecode = (text) => {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text)) {
    throw new Error('bad encoding');
  }
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
};

async function deriveShareKey(passphrase, salt, iterations, cryptoImpl) {
  const material = await cryptoImpl.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return cryptoImpl.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function requireCrypto(cryptoImpl) {
  if (!cryptoImpl || !cryptoImpl.subtle || typeof cryptoImpl.getRandomValues !== 'function') {
    throw new Error('This browser cannot encrypt the Dexcom login.');
  }
  return cryptoImpl;
}

/** Encrypt {account, password, region} for a family share. */
export async function encryptDexcomLogin(login, passphrase, cryptoImpl = globalThis.crypto) {
  const clean = cleanLogin(login);
  if (!clean) throw new Error('Dexcom is not connected on this phone yet.');
  if (typeof passphrase !== 'string' || passphrase.length < DEXCOM_PASSPHRASE_MIN) {
    throw new Error(
      `Choose a family passphrase of at least ${DEXCOM_PASSPHRASE_MIN} characters — a short phrase is better than one word.`
    );
  }
  const crypto = requireCrypto(cryptoImpl);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveShareKey(passphrase, salt, DEXCOM_KDF_ITERATIONS, crypto);
  const plaintext = new TextEncoder().encode(JSON.stringify({
    account: clean.account,
    password: clean.password,
    region: clean.region
  }));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: DEXCOM_KDF_ITERATIONS,
    salt: b64urlEncode(salt),
    iv: b64urlEncode(iv),
    ciphertext: b64urlEncode(new Uint8Array(ciphertext))
  };
}

/** Shape-check an untrusted bundle before attempting decryption. */
export function validateDexcomBundle(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) return null;
  const allowed = new Set(['v', 'kdf', 'iterations', 'salt', 'iv', 'ciphertext']);
  if (Object.keys(bundle).some((key) => !allowed.has(key))) return null;
  if (bundle.v !== 1 || bundle.kdf !== 'PBKDF2-SHA256') return null;
  if (!Number.isInteger(bundle.iterations) ||
      bundle.iterations < 100000 || bundle.iterations > 2000000) return null;
  try {
    if (b64urlDecode(bundle.salt).length !== 16) return null;
    if (b64urlDecode(bundle.iv).length !== 12) return null;
    const ct = b64urlDecode(bundle.ciphertext);
    if (ct.length < 32 || ct.length > 4096) return null;
  } catch {
    return null;
  }
  return bundle;
}

/** Decrypt a bundle; wrong passphrase fails cleanly (GCM auth tag). */
export async function decryptDexcomLogin(bundle, passphrase, cryptoImpl = globalThis.crypto) {
  const valid = validateDexcomBundle(bundle);
  if (!valid) throw new Error('That encrypted Dexcom login block is damaged.');
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new Error('Enter the family passphrase.');
  }
  const crypto = requireCrypto(cryptoImpl);
  const key = await deriveShareKey(
    passphrase, b64urlDecode(valid.salt), valid.iterations, crypto
  );
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64urlDecode(valid.iv) },
      key,
      b64urlDecode(valid.ciphertext)
    );
  } catch {
    throw new Error('That passphrase did not unlock the Dexcom login. Check it and try again, or skip the Dexcom part.');
  }
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch {
    throw new Error('That encrypted Dexcom login block is damaged.');
  }
  const login = cleanLogin(parsed);
  if (!login) throw new Error('That encrypted Dexcom login block is damaged.');
  // Receiving a login never switches on re-sharing it by itself.
  return { ...login, shareLogin: false };
}

/** The share-message block carrying only the ciphertext bundle. */
export function buildDexcomShareBlock(bundle) {
  const valid = validateDexcomBundle(bundle);
  if (!valid) throw new Error('That encrypted Dexcom login block is damaged.');
  const encoded = b64urlEncode(new TextEncoder().encode(JSON.stringify(valid)));
  const lines = [];
  for (let i = 0; i < encoded.length; i += 72) lines.push(encoded.slice(i, i + 72));
  return [
    'Dexcom login included (encrypted) — family need the passphrase, ' +
      'shared separately, to unlock it in Pipsteady.',
    DEXCOM_SHARE_START,
    ...lines,
    DEXCOM_SHARE_END
  ].join('\n');
}

/**
 * Find the encrypted-login block in a pasted share message.
 * Returns null when absent, {bundle} when present and well-formed,
 * or {error} when present but damaged. Older app versions ignore
 * this block entirely and still import the log.
 */
export function extractDexcomShareBlock(text) {
  if (typeof text !== 'string' || !text.includes(DEXCOM_SHARE_START)) return null;
  const starts = text.split(DEXCOM_SHARE_START).length - 1;
  const ends = text.split(DEXCOM_SHARE_END).length - 1;
  if (starts > 1 || ends !== 1) {
    return { error: 'That message contains a damaged encrypted Dexcom login block.' };
  }
  const start = text.indexOf(DEXCOM_SHARE_START) + DEXCOM_SHARE_START.length;
  const end = text.indexOf(DEXCOM_SHARE_END);
  if (end <= start) return { error: 'That message contains a damaged encrypted Dexcom login block.' };
  const encoded = text.slice(start, end).replace(/\s+/g, '');
  try {
    const bundle = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(b64urlDecode(encoded))
    );
    const valid = validateDexcomBundle(bundle);
    return valid
      ? { bundle: valid }
      : { error: 'That message contains a damaged encrypted Dexcom login block.' };
  } catch {
    return { error: 'That message contains a damaged encrypted Dexcom login block.' };
  }
}
