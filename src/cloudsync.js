/**
 * Optional encrypted Google Drive family sync.
 *
 * Off unless a family turns it on. One encrypted file in Google
 * Drive (log, settings and glucose history together) is the transport;
 * there is no Pipsteady server and no client secret. Google sign-in
 * uses Google Identity Services with the drive.file scope only, so the
 * app can touch only files it created or the user picked.
 *
 * Encryption: a master secret is derived from the family passphrase
 * with PBKDF2-SHA256 (210,000 iterations) and a per-family salt. The
 * derived secret — never the passphrase — is remembered on each phone
 * (Stephen's decision), so sync can happen without typing. Every
 * upload re-encrypts with AES-GCM-256 using a fresh random salt and
 * IV. Google only ever sees the scrambled envelope.
 *
 * Merge rules reuse the family-share logic: entries union/dedupe by
 * ID, tombstones honoured, settings differences are never applied
 * silently — they wait for tick-box review. Upload is
 * download-merge-write with a revision check and retry.
 */

import {
  buildFullSyncPayload,
  canonicalSharedSettings,
  planSyncMerge,
  sharedSettingsHash,
  validateSyncPayload
} from './familyshare.js';
import { mergeReadings, pruneReadings } from './glucose-data.js';
import { normalizeDexcomRegion } from './dexcom.js';
import { APP_VERSION } from './version.js';

export const CLOUD_STORAGE_KEY = 'glycobalance_cloudsync_v1';
export const GOOGLE_CLIENT_ID =
  '572472712197-c1igm3g5i61k79b3e0v8h74qgbonennd.apps.googleusercontent.com';
export const GOOGLE_API_KEY = 'AIzaSyA7MIh6ryxfvP9iavE1WxxemXTnZB4fz-s';
export const GOOGLE_APP_ID = '572472712197';
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const CLOUD_MAIN_FILE_NAME = 'Pipsteady family sync';
export const CLOUD_LEGACY_MAIN_FILE_NAME = 'GlycoBalance family sync';
export const CLOUD_MAIN_FILE_NAMES = [CLOUD_MAIN_FILE_NAME, CLOUD_LEGACY_MAIN_FILE_NAME];
// Older families have a second glucose file. It is read and dual-written
// during migration so older phones keep working, but new families and
// new invites only ever share/pick the one main file above.
export const CLOUD_GLUCOSE_FILE_NAME = 'GlycoBalance glucose history';
export const CLOUD_PASSPHRASE_MIN = 10;
export const CLOUD_KDF_ITERATIONS = 210000;
const MAX_CLOUD_ENTRIES = 20000;
const MAX_ENVELOPE_CHARS = 8 * 1024 * 1024;

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/* ------------------------------------------------------------- base64url */

export function b64urlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text)) {
    throw new Error('bad encoding');
  }
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function requireCrypto(cryptoImpl) {
  if (!cryptoImpl || !cryptoImpl.subtle || typeof cryptoImpl.getRandomValues !== 'function') {
    throw new Error('This browser cannot encrypt family sync data.');
  }
  return cryptoImpl;
}

/* -------------------------------------------------------------- passphrase */

export function passphraseStrength(passphrase) {
  const text = typeof passphrase === 'string' ? passphrase : '';
  if (text.length < CLOUD_PASSPHRASE_MIN) {
    return {
      ok: false,
      label: `Use at least ${CLOUD_PASSPHRASE_MIN} characters — a short phrase is better than one word.`
    };
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9\s]/].filter((re) => re.test(text)).length;
  if (text.length >= 20 || (words >= 4 && text.length >= 16)) {
    return { ok: true, label: 'Strong passphrase.' };
  }
  if (text.length >= 14 || words >= 3 || variety >= 3) {
    return { ok: true, label: 'Good passphrase. A longer phrase is even better.' };
  }
  return { ok: true, label: 'Acceptable, but a longer phrase (three or four words) is safer.' };
}

/** Derive the remembered master secret from passphrase + family salt. */
export async function deriveMasterSecret(passphrase, familySalt, cryptoImpl = globalThis.crypto) {
  const crypto = requireCrypto(cryptoImpl);
  const salt = typeof familySalt === 'string' ? b64urlDecode(familySalt) : familySalt;
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(String(passphrase || '')), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: CLOUD_KDF_ITERATIONS },
    material,
    256
  );
  return new Uint8Array(bits);
}

export function newFamilySalt(cryptoImpl = globalThis.crypto) {
  return b64urlEncode(requireCrypto(cryptoImpl).getRandomValues(new Uint8Array(16)));
}

async function uploadKey(masterSecret, salt, iterations, crypto) {
  const material = await crypto.subtle.importKey('raw', masterSecret, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt one cloud file. Fresh random salt and IV every upload.
 * The envelope is all Google sees; the family salt in it is not a
 * secret — it lets a joining phone derive the master secret from
 * the passphrase the family gives it.
 */
export async function encryptCloudEnvelope(
  { kind, plaintext, masterSecret, familySalt, deviceId, revision = 0, now = Date.now() },
  cryptoImpl = globalThis.crypto
) {
  const crypto = requireCrypto(cryptoImpl);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await uploadKey(masterSecret, salt, CLOUD_KDF_ITERATIONS, crypto);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(plaintext))
  );
  return {
    v: 1,
    app: 'GlycoBalance', // legacy envelope id for compatibility
    appVersion: APP_VERSION,
    kind,
    at: now,
    dev: String(deviceId || 'unknown').slice(0, 64),
    rev: Number.isInteger(revision) ? revision : 0,
    kdf: 'PBKDF2-SHA256',
    iterations: CLOUD_KDF_ITERATIONS,
    familySalt,
    salt: b64urlEncode(salt),
    iv: b64urlEncode(iv),
    ciphertext: b64urlEncode(new Uint8Array(ciphertext))
  };
}

/** Shape-check an untrusted envelope before decryption. */
export function validateCloudEnvelope(envelope, expectedKind = null) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return null;
  if (envelope.v !== 1 || (envelope.app !== 'GlycoBalance' && envelope.app !== 'Pipsteady')) return null;
  if (envelope.kind !== 'main' && envelope.kind !== 'glucose') return null;
  if (expectedKind && envelope.kind !== expectedKind) return null;
  if (envelope.kdf !== 'PBKDF2-SHA256') return null;
  if (!Number.isInteger(envelope.iterations) ||
      envelope.iterations < 100000 || envelope.iterations > 2000000) return null;
  if (!Number.isInteger(envelope.at) || envelope.at <= 0) return null;
  try {
    if (b64urlDecode(envelope.familySalt).length !== 16) return null;
    if (b64urlDecode(envelope.salt).length !== 16) return null;
    if (b64urlDecode(envelope.iv).length !== 12) return null;
    const ct = b64urlDecode(envelope.ciphertext);
    if (ct.length < 32 || ct.length > MAX_ENVELOPE_CHARS) return null;
  } catch {
    return null;
  }
  return envelope;
}

export function parseCloudEnvelopeText(text, expectedKind = null) {
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_ENVELOPE_CHARS) {
    throw new Error('That cloud sync file could not be read. Nothing was changed on this phone.');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That cloud sync file could not be read. Nothing was changed on this phone.');
  }
  const valid = validateCloudEnvelope(parsed, expectedKind);
  if (!valid) {
    throw new Error(
      'That file is not a Pipsteady family sync file. Pick the file named ' +
      `“${expectedKind === 'glucose' ? CLOUD_GLUCOSE_FILE_NAME : CLOUD_MAIN_FILE_NAME}”.`
    );
  }
  return valid;
}

/** Decrypt an envelope; a wrong passphrase fails cleanly. */
export async function decryptCloudEnvelope(envelope, masterSecret, cryptoImpl = globalThis.crypto) {
  const valid = validateCloudEnvelope(envelope);
  if (!valid) throw new Error('That cloud sync file is damaged. Nothing was changed on this phone.');
  const crypto = requireCrypto(cryptoImpl);
  const key = await uploadKey(masterSecret, b64urlDecode(valid.salt), valid.iterations, crypto);
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64urlDecode(valid.iv) },
      key,
      b64urlDecode(valid.ciphertext)
    );
  } catch {
    throw new Error(
      'That passphrase did not unlock the family sync file. Check it and try again — nothing was merged.'
    );
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch {
    throw new Error('That cloud sync file is damaged. Nothing was changed on this phone.');
  }
}

/* ------------------------------------------------------------ local state */

export function defaultCloudState() {
  return {
    v: 1,
    enabled: false,
    role: null,
    mainFileId: null,
    glucoseFileId: null,
    familySalt: null,
    masterKey: null,
    includeDexcom: false,
    removeDexcom: false,
    canEdit: true,
    pending: false,
    lastSyncedAt: null,
    lastRevision: 0,
    settingsBaseHash: null,
    settingsRejectedHash: null,
    settingsRejectedLocalHash: null,
    pendingSettings: null,
    accountHint: null
  };
}

const cleanHash = (v) => (typeof v === 'string' && /^[0-9a-f]{8}$/.test(v) ? v : null);
const cleanFileId = (v) =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{8,200}$/.test(v) ? v : null;

export function normalizeCloudState(raw) {
  const base = defaultCloudState();
  if (!raw || typeof raw !== 'object') return base;
  let masterKey = null;
  let familySalt = null;
  try {
    if (b64urlDecode(raw.masterKey).length === 32) masterKey = raw.masterKey;
  } catch { /* dropped */ }
  try {
    if (b64urlDecode(raw.familySalt).length === 16) familySalt = raw.familySalt;
  } catch { /* dropped */ }
  const mainFileId = cleanFileId(raw.mainFileId);
  const enabled = raw.enabled === true && Boolean(mainFileId && masterKey && familySalt);
  let pendingSettings = null;
  if (enabled && raw.pendingSettings && typeof raw.pendingSettings === 'object' &&
      raw.pendingSettings.settings && cleanHash(raw.pendingSettings.hash)) {
    // Re-canonicalise so a polluted store cannot smuggle fields in.
    const settings = canonicalSharedSettings(
      raw.pendingSettings.settings,
      raw.pendingSettings.settings.quickCarbs
    );
    pendingSettings = {
      settings,
      hash: cleanHash(raw.pendingSettings.hash),
      at: finite(raw.pendingSettings.at) || null,
      setupCompleted: typeof raw.pendingSettings.setupCompleted === 'boolean'
        ? raw.pendingSettings.setupCompleted
        : null
    };
  }
  return {
    v: 1,
    enabled,
    role: raw.role === 'owner' || raw.role === 'member' ? raw.role : null,
    mainFileId,
    glucoseFileId: cleanFileId(raw.glucoseFileId),
    familySalt,
    masterKey,
    // Dexcom login is always part of cloud sync when connected
    // (Stephen's decision, v4.40.0 — no tick box). Field kept for
    // stored-state compatibility; enabled sync forces it on.
    includeDexcom: enabled ? true : raw.includeDexcom === true,
    removeDexcom: raw.removeDexcom === true,
    canEdit: raw.canEdit !== false,
    pending: raw.pending === true,
    lastSyncedAt: finite(raw.lastSyncedAt),
    lastRevision: Number.isInteger(raw.lastRevision) && raw.lastRevision >= 0 ? raw.lastRevision : 0,
    settingsBaseHash: cleanHash(raw.settingsBaseHash),
    settingsRejectedHash: cleanHash(raw.settingsRejectedHash),
    settingsRejectedLocalHash: cleanHash(raw.settingsRejectedLocalHash),
    pendingSettings,
    accountHint: typeof raw.accountHint === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.accountHint) ? raw.accountHint : null
  };
}

export function loadCloudState(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(CLOUD_STORAGE_KEY);
    return normalizeCloudState(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultCloudState();
  }
}

export function saveCloudState(cloudState, storage = globalThis.localStorage) {
  try {
    storage.setItem(CLOUD_STORAGE_KEY, JSON.stringify(normalizeCloudState(cloudState)));
    return true;
  } catch {
    return false;
  }
}

/** Disconnect/forget: wipe key material and file IDs. Local data stays. */
export function clearCloudState(storage = globalThis.localStorage) {
  try {
    if (storage) storage.removeItem(CLOUD_STORAGE_KEY);
  } catch { /* in-memory copy dropped by caller */ }
  return defaultCloudState();
}

/* ------------------------------------------------------------- token state */

export const CLOUD_TOKEN_STORAGE_KEY = 'glycobalance_google_token_v1';
export const CLOUD_TOKEN_RENEW_BEFORE_MS = 10 * 60 * 1000;
export const CLOUD_DIAG_STORAGE_KEY = 'glycobalance_google_diag_v1';
/** Local-only sync diagnostic (never synced/shared): last token expiry + last silent renewal result. */
export function loadCloudDiag(storage = globalThis.localStorage) {
  try { const p = JSON.parse(storage?.getItem(CLOUD_DIAG_STORAGE_KEY) || 'null');
    return p && typeof p === 'object' ? { tokenExpiresAt: finite(p.tokenExpiresAt), lastSilentAt: finite(p.lastSilentAt), lastSilentOk: p.lastSilentOk === true, lastSilentCode: typeof p.lastSilentCode === 'string' ? p.lastSilentCode.slice(0,60) : null } : { tokenExpiresAt:null,lastSilentAt:null,lastSilentOk:false,lastSilentCode:null };
  } catch { return { tokenExpiresAt:null,lastSilentAt:null,lastSilentOk:false,lastSilentCode:null }; }
}
export function saveCloudDiag(diag, storage = globalThis.localStorage) {
  try { storage?.setItem(CLOUD_DIAG_STORAGE_KEY, JSON.stringify(diag)); } catch {}
}
export function clearCloudDiag(storage = globalThis.localStorage) { try { storage?.removeItem(CLOUD_DIAG_STORAGE_KEY); } catch {} }
export function cloudDiagText(diag, now = Date.now()) {
  if (!diag || (!diag.tokenExpiresAt && !diag.lastSilentAt)) return '';
  const fmt = (t) => new Date(t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  const parts = [];
  if (diag.tokenExpiresAt) parts.push(diag.tokenExpiresAt > now ? `Google sign-in pass valid until ${fmt(diag.tokenExpiresAt)}` : `Last Google sign-in pass expired ${fmt(diag.tokenExpiresAt)}`);
  if (diag.lastSilentAt) parts.push(diag.lastSilentOk ? `quiet re-sign-in worked ${fmt(diag.lastSilentAt)}` : `quiet re-sign-in did not work ${fmt(diag.lastSilentAt)}${diag.lastSilentCode ? ` (${diag.lastSilentCode})` : ''} — this phone may block it, one tap signs in`);
  return 'Sync check: ' + parts.join(' · ') + '.';
}

/**
 * Google access token. Short-lived (~1 hour) and limited to the
 * drive.file permission. When family cloud sync is enabled it is
 * kept in local storage on this device until it expires, so closing
 * and reopening the app (or updating it) within the hour syncs
 * again without another sign-in tap. It is never put in shares,
 * backups, exports, diagnostics or logs, and Disconnect / Clear
 * all data / expiry / a 401 wipe it. It is stored as-is: encrypting
 * it with a key also stored on the device would be obfuscation, not
 * real protection, so the honest safeguards are the narrow scope,
 * the short life and wiping it on disconnect.
 */
export class CloudToken {
  constructor(storage = globalThis.localStorage, { persist = false, now = Date.now() } = {}) {
    this.storage = storage || null;
    this.persist = Boolean(persist);
    this.value = null;
    this.expiresAt = 0;
    if (this.persist) this.load(now);
  }
  load(now = Date.now()) {
    try {
      const raw = this.storage ? this.storage.getItem(CLOUD_TOKEN_STORAGE_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed.value === 'string' && parsed.value &&
          finite(parsed.expiresAt) && parsed.expiresAt > now) {
        this.value = parsed.value;
        this.expiresAt = parsed.expiresAt;
      } else if (raw) {
        this.removeStored();
      }
    } catch {
      this.value = null;
      this.expiresAt = 0;
    }
    return this.get(now);
  }
  removeStored() {
    try {
      if (this.storage) this.storage.removeItem(CLOUD_TOKEN_STORAGE_KEY);
    } catch { /* storage blocked: in-memory state still applies */ }
  }
  store() {
    if (!this.persist) return;
    try {
      if (this.storage && this.value) {
        this.storage.setItem(CLOUD_TOKEN_STORAGE_KEY, JSON.stringify({
          value: this.value,
          expiresAt: this.expiresAt
        }));
      }
    } catch { /* storage full/blocked: token still works this session */ }
  }
  /** Only persist while cloud sync is enabled on this device. */
  setPersistEnabled(enabled) {
    this.persist = Boolean(enabled);
    if (this.persist) this.store();
    else this.removeStored();
  }
  set(value, expiresInSeconds, now = Date.now()) {
    this.value = typeof value === 'string' && value ? value : null;
    const secs = finite(expiresInSeconds) ?? 3600;
    this.expiresAt = this.value ? now + Math.max(0, secs - 30) * 1000 : 0;
    if (this.value) this.store();
    else this.removeStored();
    return this.value;
  }
  get(now = Date.now()) {
    if (this.value && now < this.expiresAt) return this.value;
    if (this.value) this.clear();
    return null;
  }
  clear() {
    this.value = null;
    this.expiresAt = 0;
    this.removeStored();
  }
}

/** Ms until proactive renewal should be attempted, or null. */
export function cloudTokenRenewalDelayMs(token, now = Date.now()) {
  if (!token || !token.get(now)) return null;
  return Math.max(0, token.expiresAt - CLOUD_TOKEN_RENEW_BEFORE_MS - now);
}

/* ------------------------------------------------------------------ status */

export function cloudStatusText(cloudState, { online = true, signedIn = false, busy = false, error = null, signInNeeded = false, checking = false } = {}) {
  if (!cloudState || !cloudState.enabled) {
    return { tone: 'off', text: 'Family cloud sync is off. Nothing leaves this phone.' };
  }
  if (busy) return { tone: 'busy', text: 'Syncing with Google Drive…' };
  if (checking && !signedIn) return { tone: 'pending', text: 'Family sync on · checking Google sign-in quietly…' };
  // Error detail lives once, in the persistent banner below; the
  // status line stays a short pointer so the same alarming text is
  // never shown twice (Stephen screenshot, 15 Dec 2026).
  if (error) return { tone: 'error', text: 'Sync needs attention — see the message below. Changes stay queued on this phone.' };
  if (cloudState.pendingSettings) {
    return {
      tone: 'pending',
      text: 'Settings changed on another phone — review them below. Log entries have merged.'
    };
  }
  if (!online) {
    return {
      tone: 'pending',
      text: cloudState.pending
        ? 'Waiting for connection — changes are queued on this phone.'
        : 'Offline. Sync will catch up when a connection returns.'
    };
  }
  if (signInNeeded || !signedIn) {
    return { tone: 'pending', text: 'Family sync on · tap Sync now to sign in again. Changes are queued safely on this phone.' };
  }
  if (cloudState.canEdit === false) {
    return {
      tone: 'pending',
      text: 'View-only access — this phone can receive family updates but cannot upload. Ask the file owner for edit access to upload.'
    };
  }
  if (cloudState.pending) {
    return { tone: 'pending', text: 'Changes waiting to sync — tap Sync now.' };
  }
  if (cloudState.lastSyncedAt) {
    const when = new Date(cloudState.lastSyncedAt);
    return {
      tone: 'synced',
      text: `Synced ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}`
    };
  }
  return { tone: 'pending', text: 'Set up, not synced yet — tap Sync now.' };
}

/* ---------------------------------------------------------- settings rule */

/**
 * Decide what an incoming cloud settings hash means. Settings are
 * never applied silently: a change from another phone becomes a
 * pending tick-box review, and uploads preserve the cloud settings
 * until the review is settled.
 */
export function decideCloudSettings({ localHash, incomingHash, baseHash, rejectedHash, rejectedLocalHash }) {
  if (!incomingHash || incomingHash === localHash) {
    return { action: 'none', upload: 'local', baseHash: incomingHash || baseHash, pending: false };
  }
  if (incomingHash === rejectedHash && localHash === rejectedLocalHash) {
    return { action: 'rejected', upload: 'incoming', baseHash, pending: false };
  }
  if (baseHash && incomingHash === baseHash) {
    // Cloud unchanged; this phone changed its settings — upload them.
    return { action: 'upload-local', upload: 'local', baseHash: localHash, pending: false };
  }
  // Another phone changed settings (or both did): review first.
  return { action: 'review', upload: 'incoming', baseHash, pending: true };
}

/* -------------------------------------------------------------- payloads */

function cleanDexcomForCloud(login) {
  if (!login || typeof login !== 'object') return null;
  const account = typeof login.account === 'string' ? login.account.trim() : '';
  const password = typeof login.password === 'string' ? login.password : '';
  if (!account || !password) return null;
  return { account, password, region: normalizeDexcomRegion(login.region) };
}

/**
 * Main-file plaintext. The share payload inside reuses the exact
 * family-share validation/merge rules. The Dexcom login is always
 * included when connected on the main account (encrypted); joined
 * phones preserve the cloud copy — see dexcomForCloudUpload.
 */
export function buildCloudMainPlaintext(local, { now = Date.now(), dexcomLogin = null, glucoseFileId = null } = {}) {
  const built = buildFullSyncPayload(local.history, local.settings, local.syncState, {
    now,
    quickCarbs: local.quickCarbs,
    setupCompleted: typeof local.setupCompleted === 'boolean'
      ? local.setupCompleted
      : Boolean(local.setupCompletedAt)
  });
  return {
    plaintext: {
      v: 1,
      kind: 'main',
      at: now,
      dev: local.syncState.deviceId,
      share: built.payload,
      dexcom: cleanDexcomForCloud(dexcomLogin),
      glucoseFileId: cleanFileId(glucoseFileId),
      glucose: buildCloudGlucosePlaintext(local.glucose, {
        now, deviceId: local.syncState.deviceId
      })
    },
    settingsHash: built.settingsHash
  };
}

export function validateCloudMainPlaintext(plaintext, { now = Date.now() } = {}) {
  if (!plaintext || typeof plaintext !== 'object' || plaintext.v !== 1 || plaintext.kind !== 'main') {
    throw new Error('That cloud sync file is damaged. Nothing was changed on this phone.');
  }
  const share = validateSyncPayload(plaintext.share, {
    now,
    maxAgeMs: null,
    maxEntries: MAX_CLOUD_ENTRIES
  });
  return {
    share,
    dexcom: cleanDexcomForCloud(plaintext.dexcom),
    glucoseFileId: cleanFileId(plaintext.glucoseFileId),
    glucose: plaintext.glucose
      ? validateCloudGlucosePlaintext(plaintext.glucose, { now })
      : null
  };
}

const compactReadings = (readings, now) =>
  pruneReadings(readings, now).map((r) => [Math.round(r.timestamp / 60000), r.mgdl]);

/**
 * Glucose-file plaintext: CGM + SMBG readings only. Imported
 * insulin/carbs markers stay local to each phone (they are chart
 * annotations, not logbook entries).
 */
export function buildCloudGlucosePlaintext(glucose, { now = Date.now(), deviceId = 'unknown' } = {}) {
  return {
    v: 1,
    kind: 'glucose',
    at: now,
    dev: String(deviceId).slice(0, 64),
    readings: compactReadings(glucose && glucose.readings, now),
    smbg: compactReadings(glucose && glucose.smbg, now)
  };
}

export function validateCloudGlucosePlaintext(plaintext, { now = Date.now() } = {}) {
  if (!plaintext || typeof plaintext !== 'object' || plaintext.v !== 1 || plaintext.kind !== 'glucose') {
    throw new Error('That glucose history file is damaged. Nothing was changed on this phone.');
  }
  const clean = (rows) => {
    if (!Array.isArray(rows) || rows.length > 40000) {
      throw new Error('That glucose history file is damaged. Nothing was changed on this phone.');
    }
    return pruneReadings(rows, now);
  };
  return { readings: clean(plaintext.readings), smbg: clean(plaintext.smbg) };
}

/** Merge glucose histories: dedupe by minute, 90-day cap. */
export function mergeCloudGlucose(local, incoming, now = Date.now()) {
  return {
    readings: mergeReadings(local && local.readings, incoming && incoming.readings, now),
    smbg: mergeReadings(local && local.smbg, incoming && incoming.smbg, now)
  };
}

/* ------------------------------------------------------------ Drive client */

export class CloudDriveError extends Error {
  constructor(message, code, detail = null) {
    super(message);
    this.code = code;
    // Small screenshot-safe diagnostic (step, HTTP status, browser
    // error name). Never contains tokens, passphrase or file content.
    this.detail = detail;
  }
}

const cleanDetail = (v) =>
  typeof v === 'string' ? v.replace(/[^A-Za-z0-9 _.:/-]/g, '').slice(0, 120) : null;

/**
 * Plain-English mapping for Google sign-in failures. Cancelled,
 * denied, popup-blocked, script-blocked and scope-missing are all
 * different problems and must not read the same. No message ever
 * tells the user to change phone/browser settings — sync must work
 * with Private Relay and default Safari settings as they are.
 */
export function googleSignInErrorInfo(kind, { interactive = true } = {}) {
  const type = typeof kind === 'string' && kind ? kind : 'unknown';
  const detail = `sign-in: ${cleanDetail(type) || 'unknown'}`;
  if (type === 'popup_closed' && interactive) {
    return {
      code: 'signin-cancelled',
      message: 'Google sign-in was closed before it finished, so nothing changed. Tap the button again when you are ready.',
      detail
    };
  }
  if (type === 'popup_closed' || type === 'interaction_required' ||
      type === 'login_required' || type === 'consent_required') {
    return {
      code: 'signin-needed',
      message: 'Google needs you to sign in again to sync. Tap Sync now and sign in — your log on this phone is safe.',
      detail
    };
  }
  if (type === 'popup_failed_to_open' && !interactive) {
    // Background/automatic sync must never try to open a sign-in
    // window: browsers block it without a tap, and that is not an
    // error. Calm sign-in-needed state; Sync now is the one tap.
    return {
      code: 'signin-needed',
      message: 'Family sync on · tap Sync now to sign in again. Changes are queued safely on this phone.',
      detail
    };
  }
  if (type === 'popup_failed_to_open') {
    return {
      code: 'signin-popup-blocked',
      message: 'The Google sign-in window could not open on this phone. Tap the button again — Pipsteady keeps Google sign-in ready on this tab so the window can open straight from your tap.',
      detail
    };
  }
  if (type === 'access_denied') {
    return {
      code: 'signin-denied',
      message: 'Google permission was not granted, so cloud sync cannot use Drive. Tap the button again and allow Pipsteady to use its own Drive files.',
      detail
    };
  }
  if (type === 'scope_missing') {
    return {
      code: 'signin-scope',
      message: 'Google sign-in finished but Drive permission was not granted. Tap the button again and allow Pipsteady to use its own Drive files.',
      detail
    };
  }
  if (type === 'script_load') {
    return {
      code: 'signin-load',
      message: 'Google sign-in could not load on this phone, so nothing changed. Tap the button again, or tap Test Google connection to see exactly which step fails.',
      detail
    };
  }
  if (type === 'no_token') {
    return {
      code: 'signin-no-token',
      message: 'Google sign-in finished without giving Pipsteady permission to use Drive. Tap the button and sign in again.',
      detail
    };
  }
  return {
    code: 'signin',
    message: 'Google sign-in did not finish, so nothing changed. Tap the button and try again.',
    detail
  };
}

/**
 * Did the token response actually grant the Drive scope? Google
 * returns the granted scopes in `scope`. A missing scope field is
 * treated as unknown (do not block); a present field without
 * drive.file means consent finished without Drive permission.
 */
export function tokenResponseGrantsDriveScope(response) {
  if (!response || typeof response.scope !== 'string' || !response.scope.trim()) return true;
  return response.scope.split(/\s+/).includes(GOOGLE_SCOPE);
}

/**
 * Minimal Drive REST client (drive.file scope). fetch, XHR and the
 * token are injected so the whole sync engine is testable with mocks.
 *
 * Browser notes: Google's Drive endpoints answer CORS preflights for
 * this origin, including the upload host, so a thrown fetch is a
 * network/browser failure, not a CORS refusal we can see. Requests
 * are kept as plain as the Dexcom fetch that already works on the
 * phone: method, Authorization/Content-Type headers, string body,
 * and a timeout signal — no explicit mode/credentials/cache options
 * for mobile Safari to trip over. File creation is two ordinary
 * JSON requests (create metadata, then media upload) rather than
 * one multipart/related request.
 *
 * If fetch throws (the failure Stephen hit: sign-in and passphrase
 * fine, then Drive unreachable), the request is retried once via
 * XMLHttpRequest — a different WebKit code path that sidesteps
 * fetch-specific quirks (abort signals, cache modes, service-worker
 * fetch handling). Every failure carries a diagnostic naming the
 * step, transport and upload size so a screenshot pinpoints it.
 * The API key is never sent to Drive: OAuth Bearer only. The key is
 * for the Picker (Join only) and plays no part in owner setup.
 */
export class DriveClient {
  constructor({ fetchImpl = globalThis.fetch, xhrImpl = null, getToken, timeoutMs = 30000, retryDelayMs = 800 }) {
    this.fetchImpl = fetchImpl;
    // xhrImpl: factory returning an XMLHttpRequest, or false to disable.
    this.xhrImpl = xhrImpl === false ? null
      : xhrImpl || (typeof XMLHttpRequest !== 'undefined' ? () => new XMLHttpRequest() : null);
    this.getToken = getToken;
    this.timeoutMs = timeoutMs;
    this.retryDelayMs = retryDelayMs;
    this.lastTransport = null;
  }

  fetchOnce(url, options, token) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller && this.timeoutMs
      ? setTimeout(() => controller.abort(), this.timeoutMs) : null;
    const promise = this.fetchImpl(url, {
      ...options,
      ...(controller ? { signal: controller.signal } : {}),
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) }
    });
    if (timer) promise.then(() => clearTimeout(timer), () => clearTimeout(timer));
    return promise;
  }

  xhrOnce(url, options, token) {
    return new Promise((resolve, reject) => {
      const xhr = this.xhrImpl();
      xhr.open(options.method || 'GET', url, true);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      for (const [name, value] of Object.entries(options.headers || {})) {
        xhr.setRequestHeader(name, value);
      }
      if (this.timeoutMs) xhr.timeout = this.timeoutMs;
      xhr.onload = () => {
        const text = xhr.responseText || '';
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          text: async () => text,
          json: async () => JSON.parse(text),
          clone() { return this; }
        });
      };
      xhr.onerror = () => {
        const error = new Error('Load failed');
        error.name = 'TypeError';
        reject(error);
      };
      xhr.ontimeout = () => {
        const error = new Error('The request timed out');
        error.name = 'TimeoutError';
        reject(error);
      };
      xhr.send(options.body ?? null);
    });
  }

  async request(url, options = {}, step = 'drive') {
    const token = this.getToken ? this.getToken() : null;
    if (!token) {
      throw new CloudDriveError(
        'Pipsteady is not signed in to Google yet, so Drive was not contacted and nothing was lost. Tap Sync now and sign in.',
        'auth-missing', `${step}: no token`);
    }
    const transports = this.xhrImpl ? ['fetch', 'xhr'] : ['fetch', 'fetch'];
    const bodyKb = typeof options.body === 'string' && options.body.length > 10240
      ? ` ${Math.round(options.body.length / 1024)}KB` : '';
    let lastError = null;
    for (let attempt = 0; attempt < transports.length; attempt++) {
      if (attempt && this.retryDelayMs) {
        await new Promise((r) => setTimeout(r, this.retryDelayMs));
      }
      let response;
      try {
        response = transports[attempt] === 'xhr'
          ? await this.xhrOnce(url, options, token)
          : await this.fetchOnce(url, options, token);
      } catch (error) {
        lastError = error;
        continue; // retry via the other transport
      }
      this.lastTransport = transports[attempt];
      if (response.ok) return response;
      // Transient Google-side failures retry once automatically
      // (via the other transport) before bothering the user.
      if (attempt === 0 && [429, 500, 502, 503, 504].includes(response.status)) continue;
      let googleReason = '';
      try {
        const body = await response.clone().json();
        googleReason = cleanDetail(
          body?.error?.errors?.[0]?.reason || body?.error?.status || '') || '';
      } catch { /* body not JSON */ }
      const detail = `${step}: HTTP ${response.status}${googleReason ? ` ${googleReason}` : ''}${bodyKb}`;
      if (response.status === 401) {
        throw new CloudDriveError(
          'Google sign-in expired. Tap Sync now and sign in again — your log on this phone is safe.',
          'auth-expired', detail);
      }
      if (response.status === 404) {
        throw new CloudDriveError(
          'The family sync file was not found in Google Drive. It may have been deleted or unshared.',
          'not-found', detail);
      }
      if (response.status === 403 || response.status === 429) {
        if (/insufficient|scope/i.test(googleReason)) {
          throw new CloudDriveError(
            'Google sign-in finished but Drive permission was not granted. Tap Sync now, sign in again, and allow Pipsteady to use its own Drive files.',
            'scope', detail);
        }
        if (/accessNotConfigured|SERVICE_DISABLED/i.test(googleReason)) {
          throw new CloudDriveError(
            'Google Drive is not switched on for Pipsteady yet, so Drive refused the request. Nothing was lost and changes stay queued on this phone. Tap Test Google connection to confirm — this needs fixing by the app owner, not on this phone.',
            'api-disabled', detail);
        }
        if (/storageQuota/i.test(googleReason)) {
          throw new CloudDriveError(
            'This Google Drive is full, so the sync file could not be saved. Free up Drive space, then tap Sync now.',
            'quota', detail);
        }
        if (/rateLimit|quota/i.test(googleReason) || response.status === 429) {
          throw new CloudDriveError(
            'Google Drive asked Pipsteady to slow down. Changes stay queued on this phone — tap Sync now again in a few minutes.',
            'rate-limit', detail);
        }
        throw new CloudDriveError(
          'Google Drive refused access to the family sync file, so nothing was changed. Check the file is still shared with this Google account, then tap Sync now.',
          'forbidden', detail);
      }
      throw new CloudDriveError(
        `Google Drive sync failed (HTTP ${response.status}). Changes stay queued on this phone — tap Sync now to try again.`,
        'http', detail);
    }
    const timedOut = lastError && (lastError.name === 'AbortError' || lastError.name === 'TimeoutError');
    throw new CloudDriveError(
      timedOut
        ? 'Google Drive took too long to answer. Changes stay queued on this phone — tap to try again, or tap Test Google connection to see exactly which step fails.'
        : 'Could not reach Google Drive from this phone. Changes stay queued here and nothing was lost. Tap to try again, or tap Test Google connection to see exactly which step fails.',
      timedOut ? 'timeout' : 'offline',
      `${step}: ${cleanDetail(lastError?.name || 'network error') || 'network error'} via ${transports.join('+')}${bodyKb}`);
  }

  async getMeta(fileId) {
    const fields = encodeURIComponent('id,name,headRevisionId,modifiedTime,ownedByMe,capabilities(canEdit,canShare)');
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=${fields}`,
      {}, 'check file');
    const meta = await response.json();
    return {
      id: meta.id,
      name: meta.name || '',
      headRevisionId: meta.headRevisionId || null,
      modifiedTime: meta.modifiedTime || null,
      canEdit: !meta.capabilities || meta.capabilities.canEdit !== false,
      // Main-account identification: the Google account that owns
      // the sync file. Same account on another device reports true.
      ownedByMe: typeof meta.ownedByMe === 'boolean' ? meta.ownedByMe : null,
      canShare: meta.capabilities ? meta.capabilities.canShare === true : null
    };
  }

  async downloadText(fileId) {
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      {}, 'download file');
    return response.text();
  }

  /** App-created files with this exact name (setup resume/adoption). */
  async findFilesByName(name) {
    const q = encodeURIComponent(`name = '${String(name).replace(/'/g, "")}' and trashed = false`);
    const fields = encodeURIComponent('files(id,name,modifiedTime)');
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&spaces=drive&pageSize=10`,
      {}, 'find sync files');
    const body = await response.json();
    return (body.files || []).filter((f) => f && f.id);
  }

  /** Tiny list for the connection test: does Drive answer at all? */
  async listTiny() {
    const fields = encodeURIComponent('files(id)');
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files?fields=${fields}&spaces=drive&pageSize=1`,
      {}, 'test list files');
    const body = await response.json();
    return (body.files || []).filter((f) => f && f.id).length;
  }

  /** Account/quota check. Email used only as local login hint. */
  async getAbout() {
    const fields = encodeURIComponent('user(emailAddress),storageQuota(limit,usage)');
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/about?fields=${fields}`,
      {}, 'test drive account');
    const body = await response.json();
    const limit = Number(body?.storageQuota?.limit);
    const usage = Number(body?.storageQuota?.usage);
    return {
      emailAddress: typeof body?.user?.emailAddress === 'string' ? body.user.emailAddress : null,
      usagePercent: Number.isFinite(limit) && limit > 0 && Number.isFinite(usage)
        ? Math.round((usage / limit) * 100) : null
    };
  }

  async deleteFile(fileId) {
    try {
      await this.request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
        { method: 'DELETE' }, 'delete test file');
      return true;
    } catch (error) {
      if (error && error.code === 'not-found') return true; // already gone
      throw error;
    }
  }

  async createFile(name, text) {
    // Two plain requests instead of multipart/related (see class note).
    const created = await this.request(
      'https://www.googleapis.com/drive/v3/files?fields=id,name,headRevisionId',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mimeType: 'application/json' })
      },
      'create file');
    const meta = await created.json();
    if (!meta || !meta.id) {
      throw new CloudDriveError(
        'Google Drive did not confirm the sync file was created. Tap to try again — files already created will be reused, not duplicated.',
        'http', 'create file: no file id in response');
    }
    try {
      const uploaded = await this.updateFile(meta.id, text);
      return { ...uploaded, name: uploaded.name || name };
    } catch (error) {
      // The empty file exists; hand its ID back so setup can resume
      // into it instead of creating a duplicate on retry.
      if (error && typeof error === 'object') error.fileId = meta.id;
      throw error;
    }
  }

  async updateFile(fileId, text, expectedHeadRevisionId = null) {
    // Narrow the check/write race: re-read revision immediately before
    // PATCH and fail as a conflict for download-merge-retry.
    if (expectedHeadRevisionId) {
      const before = await this.getMeta(fileId);
      if (before.headRevisionId && before.headRevisionId !== expectedHeadRevisionId) {
        const e = new Error('Family sync changed on another device.'); e.code='SYNC_CONFLICT'; throw e;
      }
    }
    const response = await this.request(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,headRevisionId`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: text
      },
      'upload file');
    const meta = await response.json();
    return { id: meta.id, name: meta.name || '', headRevisionId: meta.headRevisionId || null, canEdit: true };
  }

  /**
   * Share one sync file with a family member's Google account
   * (permissions.create, which the drive.file scope allows for
   * files the app created or the user picked). Role 'writer' lets
   * their phone upload its own logs; 'reader' is receive-only.
   * Google sends them a notification email unless told not to.
   * Only ever called after the owner confirms the exact email.
   */
  async shareFileWithEmail(fileId, email, { role = 'writer', sendNotificationEmail = true } = {}) {
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}` +
        `/permissions?sendNotificationEmail=${sendNotificationEmail ? 'true' : 'false'}&fields=id,role,emailAddress`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'user', role, emailAddress: email })
      },
      'share file');
    const permission = await response.json().catch(() => ({}));
    return {
      id: permission.id || null,
      role: permission.role || role,
      emailAddress: permission.emailAddress || email
    };
  }
}

/* ------------------------------------------------------ connection test */

export const CLOUD_TEST_FILE_NAME = 'GlycoBalance connection test (safe to delete)';

/**
 * Step-by-step Google connection diagnostic for the Sync card.
 * Needs no passphrase and works signed out: it loads Google
 * sign-in, asks for a token, then makes tiny Drive calls — list,
 * account, create a tiny test file, download it, delete it.
 * Cleanup is guaranteed: if a test file was created (even if a
 * later step fails), deletion is always attempted, and a failed
 * deletion says so plainly with the file name. Every step reports
 * a plain result plus a screenshot-safe diagnostic (step, HTTP
 * status/reason, transport, timing — never a token, email or
 * file ID). `onStep` receives the full step list after each step
 * so the UI can render progress that stays on screen.
 */
export async function runGoogleConnectionTest({ loadGis, requestToken, drive, onStep = null, now = Date.now() }) {
  const steps = [];
  const emit = (step) => {
    const existing = steps.findIndex((s) => s.id === step.id);
    if (existing >= 0) steps[existing] = step; else steps.push(step);
    if (onStep) onStep(steps.map((s) => ({ ...s })));
  };
  const via = () => (drive && drive.lastTransport ? ` via ${drive.lastTransport}` : '');
  const run = async (id, label, fn) => {
    const started = Date.now();
    emit({ id, label, status: 'running', detail: '' });
    try {
      const detail = await fn();
      const step = { id, label, status: 'ok', detail: `${detail} (${Date.now() - started}ms)` };
      emit(step);
      return step;
    } catch (error) {
      const info = error && error.message
        ? error : new Error('This step failed.');
      const step = {
        id, label, status: 'fail',
        detail: `${info.message}${info.detail ? ` [${info.code || 'error'} · ${info.detail}]` : ''}`
      };
      emit(step);
      return step;
    }
  };
  const skip = (id, label, why) => emit({ id, label, status: 'skip', detail: why });

  const gis = await run('gis', 'Load Google sign-in', async () => {
    await loadGis();
    return 'Google sign-in loaded on this phone';
  });
  let tokenOk = false;
  if (gis.status === 'ok') {
    const token = await run('token', 'Sign in and get Drive permission', async () => {
      const value = await requestToken();
      if (!value) {
        const info = googleSignInErrorInfo('no_token');
        const error = new Error(info.message);
        error.code = info.code;
        error.detail = info.detail;
        throw error;
      }
      return 'Signed in — Drive permission granted for Pipsteady files';
    });
    tokenOk = token.status === 'ok';
  } else {
    skip('token', 'Sign in and get Drive permission', 'Skipped — Google sign-in did not load');
  }
  if (!tokenOk) {
    skip('list', 'Ask Drive for a tiny file list', 'Skipped — no Drive permission yet');
    skip('about', 'Ask Drive about this account', 'Skipped — no Drive permission yet');
    skip('create', 'Create a tiny test file in Drive', 'Skipped — no Drive permission yet');
    skip('download', 'Download the test file back', 'Skipped — no test file was created');
    skip('delete', 'Delete the test file', 'Nothing to clean up — no test file was created');
    return { ok: false, steps };
  }

  await run('list', 'Ask Drive for a tiny file list', async () => {
    const count = await drive.listTiny();
    return `Drive answered${via()} — ${count} Pipsteady file${count === 1 ? '' : 's'} visible`;
  });
  await run('about', 'Ask Drive about this account', async () => {
    const about = await drive.getAbout();
    return about.usagePercent === null
      ? `Drive account answered${via()}`
      : `Drive account answered${via()} — storage ${about.usagePercent}% used`;
  });

  let testFileId = null;
  try {
    await run('create', 'Create a tiny test file in Drive', async () => {
      try {
        const created = await drive.createFile(
          CLOUD_TEST_FILE_NAME,
          JSON.stringify({ app: 'GlycoBalance', test: true, at: now }));
        testFileId = created.id;
      } catch (error) {
        // Metadata may have been created before the upload failed;
        // remember the ID so cleanup below still removes it.
        if (error && error.fileId) testFileId = error.fileId;
        throw error;
      }
      return `Test file created${via()}`;
    });
    if (testFileId) {
      await run('download', 'Download the test file back', async () => {
        const text = await drive.downloadText(testFileId);
        let parsed = null;
        try { parsed = JSON.parse(text); } catch { /* checked below */ }
        if (!parsed || (parsed.app !== 'GlycoBalance' && parsed.app !== 'Pipsteady') || parsed.test !== true) {
          throw new Error('The test file came back unreadable, so Drive download is not working properly.');
        }
        return `Test file downloaded and read back correctly${via()}`;
      });
    } else {
      skip('download', 'Download the test file back', 'Skipped — the test file was not created');
    }
  } finally {
    if (testFileId) {
      await run('delete', 'Delete the test file', async () => {
        try {
          await drive.deleteFile(testFileId);
        } catch (error) {
          throw new Error(
            `The test file could not be deleted. It is named “${CLOUD_TEST_FILE_NAME}” in Drive and is safe to delete there. (${error.message})`);
        }
        return 'Test file deleted — nothing left behind';
      });
    } else {
      skip('delete', 'Delete the test file', 'Nothing to clean up — no test file was created');
    }
  }
  return { ok: steps.every((s) => s.status === 'ok' || s.status === 'skip'), steps };
}

/* ------------------------------------------------- Dexcom ownership */

/**
 * Who may unlink/change the Dexcom login in cloud sync?
 * The main account is the Google account that owns the sync files
 * (the first phone that set family sync up; the same account on
 * another device is still the main account — Drive reports
 * ownedByMe and sync/join upgrade the stored role). Joined family
 * phones cannot unlink, remove or overwrite the cloud Dexcom copy.
 * Unknown role fails safe: no unlink until ownership is verified
 * by a sync. With cloud sync off there is no cloud copy, so local
 * disconnect is always allowed.
 */
export function cloudDexcomControl(cloudState) {
  if (!cloudState || !cloudState.enabled) {
    return { managed: false, isOwner: false, canUnlink: true, reason: null };
  }
  if (cloudState.role === 'owner') {
    return { managed: true, isOwner: true, canUnlink: true, reason: null };
  }
  if (cloudState.role === 'member') {
    return {
      managed: true, isOwner: false, canUnlink: false,
      reason: 'Only the main account can unlink Dexcom.'
    };
  }
  return {
    managed: true, isOwner: false, canUnlink: false,
    reason: 'Only the main account can unlink Dexcom. Tap Sync now so ' +
      'Pipsteady can check whether this is the main account, then try again.'
  };
}

/**
 * Which Dexcom login (if any) an upload carries. Owner phone: its
 * connected login always (forced inclusion), or nothing after an
 * explicit owner disconnect (removeDexcom with no local login).
 * Joined/unknown phones: the existing cloud copy is preserved
 * exactly — a joined phone can neither remove nor overwrite it,
 * whatever it has saved locally.
 */
export function dexcomForCloudUpload({ cloudState, localLogin, incomingLogin } = {}) {
  const control = cloudDexcomControl(cloudState);
  if (!control.isOwner) return incomingLogin || null;
  // Opt-in only (default off): owner login travels only if shareLogin true.
  // Turning it off / disconnecting removes existing cloud copy next sync.
  if (localLogin && localLogin.shareLogin === true) return localLogin;
  return null;
}

/* ------------------------------------------------------------ sync engine */

function localSettingsHash(local) {
  return sharedSettingsHash(local.settings, local.quickCarbs);
}

/**
 * One download-merge-write pass over the single sync file (plus legacy glucose dual-write when present).
 *
 * deps:
 *  drive        DriveClient (or mock with the same methods)
 *  cloudState   normalized cloud state (mutated; caller persists)
 *  getLocal()   -> {history, settings, quickCarbs, syncState,
 *                   glucose:{readings,smbg}, dexcomLogin}
 *  applyLocal(merged, info)  persist merged log/glucose; info carries
 *                   {added, updated, duplicates, dexcomLogin,
 *                    settingsPending}
 *  now, cryptoImpl for tests
 *
 * Entries merge automatically. Settings differences become
 * cloudState.pendingSettings for tick-box review and are preserved
 * in uploads until settled. A view-only file merges downloads only.
 */
export async function syncCloudOnce({ drive, cloudState, getLocal, applyLocal, now = Date.now(), cryptoImpl = globalThis.crypto }) {
  if (!cloudState.enabled) throw new Error('Family cloud sync is off.');
  const masterSecret = b64urlDecode(cloudState.masterKey);
  let summary = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const meta = await drive.getMeta(cloudState.mainFileId);
    cloudState.canEdit = meta.canEdit;
    // Main-account check from Drive itself: same Google account on
    // another device owns the file and is the main account there
    // too. Explicit non-ownership downgrades a stale owner role.
    if (meta.ownedByMe === true) cloudState.role = 'owner';
    else if (meta.ownedByMe === false) cloudState.role = 'member';
    const envelope = parseCloudEnvelopeText(await drive.downloadText(cloudState.mainFileId), 'main');
    const incoming = validateCloudMainPlaintext(
      await decryptCloudEnvelope(envelope, masterSecret, cryptoImpl),
      { now }
    );
    // Glucose now travels inside this one file. Older families may
    // also have a separate glucose file: read it once here and fold
    // it into the combined file below. It is dual-written afterwards
    // only so older app versions keep receiving glucose history.
    let legacyGlucose = null;
    let legacyGlucoseError = null;
    if (cloudState.glucoseFileId) {
      try {
        const legacyEnvelope = parseCloudEnvelopeText(
          await drive.downloadText(cloudState.glucoseFileId), 'glucose');
        legacyGlucose = validateCloudGlucosePlaintext(
          await decryptCloudEnvelope(legacyEnvelope, masterSecret, cryptoImpl),
          { now });
      } catch (error) {
        legacyGlucoseError = error;
      }
    }

    const local = getLocal();
    const plan = planSyncMerge(local.history, incoming.share, local.syncState.tombstones);
    const decision = decideCloudSettings({
      localHash: localSettingsHash(local),
      incomingHash: incoming.share.settingsHash,
      baseHash: cloudState.settingsBaseHash,
      rejectedHash: cloudState.settingsRejectedHash,
      rejectedLocalHash: cloudState.settingsRejectedLocalHash
    });
    if (decision.pending) {
      cloudState.pendingSettings = {
        settings: incoming.share.settings,
        hash: incoming.share.settingsHash,
        at: incoming.share.sharedAt,
        setupCompleted: incoming.share.setupCompleted
      };
    } else if (cloudState.pendingSettings &&
               cloudState.pendingSettings.hash === incoming.share.settingsHash &&
               decision.action === 'none') {
      cloudState.pendingSettings = null;
    }

    const mergedGlucose = mergeCloudGlucose(
      mergeCloudGlucose(local.glucose, incoming.glucose, now),
      legacyGlucose, now);
    const mergedLocal = {
      ...local,
      history: plan.merged,
      glucose: mergedGlucose,
      syncState: { ...local.syncState, tombstones: plan.tombstones }
    };
    summary = {
      added: plan.added,
      updated: plan.updated,
      duplicates: plan.duplicates,
      settingsPending: Boolean(cloudState.pendingSettings),
      setupCompleted: incoming.share.setupCompleted,
      dexcomLogin: cloudState.role === 'owner' &&
        cloudState.removeDexcom && !local.dexcomLogin
        ? null : incoming.dexcom,
      viewOnly: !meta.canEdit,
      glucoseError: legacyGlucoseError ? (legacyGlucoseError.message || 'Old glucose history could not be read.') : null,
      glucoseErrorDetail: legacyGlucoseError && legacyGlucoseError.detail ? `${legacyGlucoseError.code || 'error'} · ${legacyGlucoseError.detail}` : null,
      uploaded: false
    };
    applyLocal(mergedLocal, summary);

    if (!meta.canEdit) {
      // View-only: receive only. Local changes stay queued.
      cloudState.lastSyncedAt = now;
      return summary;
    }

    // Settings to write: local ones normally; the incoming ones while
    // a review is pending/rejected, so this phone cannot silently
    // overwrite another phone's ratio change.
    const uploadLocal = {
      ...(decision.upload === 'incoming'
        ? {
            ...mergedLocal,
            settings: incoming.share.settings,
            quickCarbs: incoming.share.settings.quickCarbs
          }
        : mergedLocal),
      // Setup-complete is monotonic for a family restore: a fresh
      // re-added copy must not overwrite true with its local false
      // while settings are awaiting review.
      setupCompleted: Boolean(local.setupCompleted || local.setupCompletedAt) ||
        incoming.share.setupCompleted === true
    };
    // Dexcom login is included only if owner opted in (shareLogin). A phone without it preserves the cloud
    // copy; only an explicit Dexcom disconnect on a phone
    // (removeDexcom, with no local login) removes it on next sync.
    const dexcomForUpload = dexcomForCloudUpload({
      cloudState, localLogin: local.dexcomLogin, incomingLogin: incoming.dexcom
    });

    const built = buildCloudMainPlaintext(uploadLocal, {
      now,
      dexcomLogin: dexcomForUpload,
      glucoseFileId: cloudState.glucoseFileId
    });
    const nextRevision = (cloudState.lastRevision || 0) + 1;
    const nextEnvelope = await encryptCloudEnvelope(
      {
        kind: 'main',
        plaintext: built.plaintext,
        masterSecret,
        familySalt: cloudState.familySalt,
        deviceId: local.syncState.deviceId,
        revision: nextRevision,
        now
      },
      cryptoImpl
    );

    // Revision check: if another phone wrote since our download,
    // start again from its newer file instead of clobbering it.
    const recheck = await drive.getMeta(cloudState.mainFileId);
    if (meta.headRevisionId && recheck.headRevisionId &&
        recheck.headRevisionId !== meta.headRevisionId && attempt < 2) {
      continue;
    }
    try { await drive.updateFile(cloudState.mainFileId, JSON.stringify(nextEnvelope), meta.headRevisionId); }
    catch (e) { if (e && e.code === 'SYNC_CONFLICT' && attempt < 2) continue; throw e; }
    // Post-write verify: if another device overwrote after us, merge again.
    try { const verify = parseCloudEnvelopeText(await drive.downloadText(cloudState.mainFileId), 'main');
      if ((verify.rev !== nextRevision || verify.dev !== local.syncState.deviceId) && attempt < 2) continue; } catch {}
    cloudState.lastRevision = nextRevision;
    cloudState.removeDexcom = false;
    if (!decision.pending && decision.action !== 'rejected') {
      cloudState.settingsBaseHash = decision.upload === 'local'
        ? localSettingsHash(local)
        : incoming.share.settingsHash;
    }
    summary.uploaded = true;
    break;
  }

  // Legacy glucose file dual-write for older phones, best-effort.
  // The combined file above is already complete, so a failure here
  // never undoes a successful sync and is not shown as an error.
  if (cloudState.glucoseFileId) {
    try {
      await syncGlucoseFile({ drive, cloudState, getLocal, applyLocal, masterSecret, now, cryptoImpl });
    } catch {
      // Combined file is authoritative now; retry dual-write next sync.
    }
  }

  cloudState.pending = summary.viewOnly ? cloudState.pending : false;
  cloudState.lastSyncedAt = now;
  return summary;
}

async function syncGlucoseFile({ drive, cloudState, getLocal, applyLocal, masterSecret, now, cryptoImpl }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const meta = await drive.getMeta(cloudState.glucoseFileId);
    const envelope = parseCloudEnvelopeText(
      await drive.downloadText(cloudState.glucoseFileId),
      'glucose'
    );
    const incoming = validateCloudGlucosePlaintext(
      await decryptCloudEnvelope(envelope, masterSecret, cryptoImpl),
      { now }
    );
    const local = getLocal();
    const mergedGlucose = mergeCloudGlucose(local.glucose, incoming, now);
    const mergedLocal = { ...local, glucose: mergedGlucose };
    applyLocal(mergedLocal, { glucoseOnly: true });
    if (!meta.canEdit) return;
    const plaintext = buildCloudGlucosePlaintext(mergedGlucose, {
      now,
      deviceId: local.syncState.deviceId
    });
    const nextEnvelope = await encryptCloudEnvelope(
      {
        kind: 'glucose',
        plaintext,
        masterSecret,
        familySalt: cloudState.familySalt,
        deviceId: local.syncState.deviceId,
        revision: (cloudState.lastRevision || 0) + 1,
        now
      },
      cryptoImpl
    );
    const recheck = await drive.getMeta(cloudState.glucoseFileId);
    if (meta.headRevisionId && recheck.headRevisionId &&
        recheck.headRevisionId !== meta.headRevisionId && attempt < 2) {
      continue;
    }
    try { await drive.updateFile(cloudState.glucoseFileId, JSON.stringify(nextEnvelope), meta.headRevisionId); }
    catch (e) { if (e && e.code === 'SYNC_CONFLICT' && attempt < 2) continue; throw e; }
    return;
  }
}

/**
 * Create the one encrypted sync file for a first phone. Returns the
 * new cloud state (caller persists it). Log, settings and glucose
 * history all live inside that single fixed-name file.
 *
 * Idempotent setup (v4.37.2): `resume` carries progress from a
 * previous attempt on this phone ({familySalt, glucoseFileId,
 * mainFileId}) and `onProgress` is called as each piece lands, so a
 * failure halfway resumes into the same files instead of orphaning
 * or duplicating them. When resuming without a file ID (the create
 * may have succeeded server-side while its response was lost), an
 * existing app-created file with the sync name is adopted and
 * overwritten. Adoption only happens on a resumed setup, never on a
 * fresh one, so a family member tapping Set up cannot silently take
 * over the family's files.
 */
export async function createCloudFiles({
  drive, passphrase, local,
  resume = null, onProgress = null, forceNewFiles = false,
  now = Date.now(), cryptoImpl = globalThis.crypto
}) {
  const strength = passphraseStrength(passphrase);
  if (!strength.ok) throw new Error(strength.label);
  const progress = {
    familySalt: resume && resume.familySalt ? resume.familySalt : newFamilySalt(cryptoImpl),
    glucoseFileId: resume && cleanFileId(resume.glucoseFileId),
    mainFileId: resume && cleanFileId(resume.mainFileId)
  };
  const report = () => { if (onProgress) onProgress({ ...progress }); };
  report();
  let masterSecret = await deriveMasterSecret(passphrase, progress.familySalt, cryptoImpl);

  // A previous setup attempt (e.g. v4.37.0, before progress was
  // saved on the phone) may have created a file server-side even
  // though the phone saw a network error. Before creating anything
  // on a fresh setup, look for existing sync files: adopt ones the
  // entered passphrase unlocks, and refuse to overwrite a main file
  // it cannot unlock (that is a working family sync — join it, or
  // use its original passphrase). A lone glucose file with no main
  // file is not a working sync, so it is reused rather than leaving
  // a same-named duplicate to confuse the Picker later.
  if (!resume && !forceNewFiles && typeof drive.findFilesByName === 'function') {
    const tryUnlock = async (fileId, kind) => {
      try {
        const envelope = parseCloudEnvelopeText(await drive.downloadText(fileId), kind);
        const candidate = await deriveMasterSecret(passphrase, envelope.familySalt, cryptoImpl);
        const plaintext = await decryptCloudEnvelope(envelope, candidate, cryptoImpl);
        return { envelope, masterSecret: candidate, plaintext };
      } catch { return null; }
    };
    const existingMain = newestFirst((await Promise.all(CLOUD_MAIN_FILE_NAMES.map((name) => drive.findFilesByName(name)))).flat());
    if (existingMain.length) {
      const unlocked = await tryUnlock(existingMain[0].id, 'main');
      if (!unlocked) {
        throw new Error(
          'A family sync file already exists in this Google Drive, but that passphrase ' +
          'did not unlock them. Use Join family cloud sync instead, or set up with the ' +
          'original family passphrase. Nothing was overwritten.');
      }
      progress.familySalt = unlocked.envelope.familySalt;
      masterSecret = unlocked.masterSecret;
      progress.mainFileId = existingMain[0].id;
      try {
        const prior = validateCloudMainPlaintext(unlocked.plaintext, { now });
        if (prior.glucose) local.glucose = mergeCloudGlucose(local.glucose, prior.glucose, now);
      } catch { /* local snapshot still creates a complete file */ }
      report();
    }
    if (!progress.glucoseFileId) {
      const existingGlucose = await drive.findFilesByName(CLOUD_GLUCOSE_FILE_NAME);
      if (existingGlucose.length) {
        const unlocked = await tryUnlock(existingGlucose[0].id, 'glucose');
        if (unlocked && !progress.mainFileId) {
          // Lone glucose file from a failed setup: adopt its salt so
          // the pair shares one passphrase derivation.
          progress.familySalt = unlocked.envelope.familySalt;
          masterSecret = unlocked.masterSecret;
        }
        if (unlocked) {
          progress.glucoseFileId = existingGlucose[0].id;
          try {
            const priorGlucose = validateCloudGlucosePlaintext(unlocked.plaintext, { now });
            local.glucose = mergeCloudGlucose(local.glucose, priorGlucose, now);
          } catch { /* ignore damaged legacy glucose */ }
          report();
        }
      }
    }
  }

  const putFile = async (name, text, key) => {
    if (progress[key]) {
      try {
        return await drive.updateFile(progress[key], text);
      } catch (error) {
        if (!error || error.code !== 'not-found') throw error;
        progress[key] = null; // file was deleted; recreate below
      }
    }
    if (resume && !forceNewFiles && typeof drive.findFilesByName === 'function') {
      const found = key === 'mainFileId'
        ? (await Promise.all(CLOUD_MAIN_FILE_NAMES.map((n) => drive.findFilesByName(n)))).flat()
        : await drive.findFilesByName(name);
      if (found.length) {
        const adopted = found.slice().sort((a, b) =>
          String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')))[0];
        progress[key] = adopted.id;
        report();
        return drive.updateFile(adopted.id, text);
      }
    }
    try {
      const created = await drive.createFile(name, text);
      progress[key] = created.id;
      report();
      return created;
    } catch (error) {
      if (error && cleanFileId(error.fileId)) {
        progress[key] = error.fileId;
        report();
      }
      throw error;
    }
  };

  const built = buildCloudMainPlaintext(local, {
    now,
    dexcomLogin: local.dexcomLogin && local.dexcomLogin.shareLogin===true ? local.dexcomLogin : null,
    glucoseFileId: progress.glucoseFileId
  });
  const mainEnvelope = await encryptCloudEnvelope(
    {
      kind: 'main',
      plaintext: built.plaintext,
      masterSecret,
      familySalt: progress.familySalt,
      deviceId: local.syncState.deviceId,
      revision: 1,
      now
    },
    cryptoImpl
  );
  const mainFile = await putFile(
    CLOUD_MAIN_FILE_NAME, JSON.stringify(mainEnvelope), 'mainFileId');
  // Migration only: if an older glucose file was adopted, keep it
  // updated for older phones. New families never create one.
  if (progress.glucoseFileId) {
    try {
      const glucoseEnvelope = await encryptCloudEnvelope({
        kind: 'glucose',
        plaintext: buildCloudGlucosePlaintext(local.glucose, { now, deviceId: local.syncState.deviceId }),
        masterSecret, familySalt: progress.familySalt,
        deviceId: local.syncState.deviceId, revision: 1, now
      }, cryptoImpl);
      await drive.updateFile(progress.glucoseFileId, JSON.stringify(glucoseEnvelope));
    } catch { /* combined file is complete without it */ }
  }
  return normalizeCloudState({
    enabled: true,
    role: 'owner',
    mainFileId: mainFile.id,
    glucoseFileId: progress.glucoseFileId,
    familySalt: progress.familySalt,
    masterKey: b64urlEncode(masterSecret),
    includeDexcom: true,
    canEdit: true,
    pending: false,
    lastSyncedAt: now,
    lastRevision: 1,
    settingsBaseHash: built.settingsHash
  });
}


/**
 * Forgotten-passphrase reset — deliberately NOT a back door.
 * Nobody can unlock the old cloud copy without the passphrase, and
 * Pipsteady has no server or master key to recover it with. The
 * safe recovery is to start the cloud copy again from a phone that
 * still holds the log and settings, under a NEW passphrase:
 *
 * - If this phone knows the file IDs and can edit them (the owner,
 *   or a family phone with edit access), the SAME files are
 *   re-encrypted from this phone's local snapshot. Sharing and
 *   invite links keep working; every other phone must disconnect
 *   and join again with the new passphrase. Authority to do this
 *   comes from the signed-in Google account's write access to the
 *   files, checked by Google — not from any secret in the app.
 * - Otherwise (view-only, or file IDs unknown) brand-new files are
 *   created in this Google account and this phone becomes the
 *   owner of the new family sync. The old files are left untouched
 *   for their owner to delete in Drive, and family must be invited
 *   to the new files.
 *
 * Local log, settings and glucose history are never touched: they
 * are the source the new cloud copy is built from.
 */
export async function resetCloudSyncFiles({
  drive, passphrase, local,
  mainFileId = null, glucoseFileId = null, canEdit = false, role = 'owner',
  now = Date.now(), cryptoImpl = globalThis.crypto
}) {
  const strength = passphraseStrength(passphrase);
  if (!strength.ok) throw new Error(strength.label);
  const cleanMain = cleanFileId(mainFileId);
  const cleanGlucose = cleanFileId(glucoseFileId);
  if (!canEdit || !cleanMain) {
    const state = await createCloudFiles({
      drive, passphrase, local, forceNewFiles: true, now, cryptoImpl
    });
    return { state, reusedFiles: false };
  }
  const familySalt = newFamilySalt(cryptoImpl);
  const masterSecret = await deriveMasterSecret(passphrase, familySalt, cryptoImpl);
  if (cleanGlucose) {
    const glucoseEnvelope = await encryptCloudEnvelope({
      kind: 'glucose',
      plaintext: buildCloudGlucosePlaintext(local.glucose, { now, deviceId: local.syncState.deviceId }),
      masterSecret, familySalt, deviceId: local.syncState.deviceId, revision: 1, now
    }, cryptoImpl);
    await drive.updateFile(cleanGlucose, JSON.stringify(glucoseEnvelope));
  }
  const built = buildCloudMainPlaintext(local, {
    now, dexcomLogin: local.dexcomLogin && local.dexcomLogin.shareLogin===true ? local.dexcomLogin : null, glucoseFileId: cleanGlucose
  });
  const mainEnvelope = await encryptCloudEnvelope({
    kind: 'main', plaintext: built.plaintext, masterSecret, familySalt,
    deviceId: local.syncState.deviceId, revision: 1, now
  }, cryptoImpl);
  await drive.updateFile(cleanMain, JSON.stringify(mainEnvelope));
  return {
    reusedFiles: true,
    state: normalizeCloudState({
      enabled: true, role: role === 'member' ? 'member' : 'owner', mainFileId: cleanMain,
      glucoseFileId: cleanGlucose, familySalt,
      masterKey: b64urlEncode(masterSecret), includeDexcom: true,
      canEdit: true, pending: false, lastSyncedAt: now, lastRevision: 1,
      settingsBaseHash: built.settingsHash
    })
  };
}

export const FORGOT_PASSPHRASE_GUIDANCE =
  'There is no back door and nobody can unlock the old cloud copy ' +
  'without the passphrase — that is what keeps it safe. Your log ' +
  'and settings are still on the family phones. The fix is a reset: ' +
  'on a phone that has the data, tap “Forgot passphrase? Reset ' +
  'family sync”, choose a new passphrase, and family phones join ' +
  'again with it. Nothing on any phone is deleted.';

/** Race a promise against a timeout; rejects with a plain error. */
export function withCloudTimeout(promise, ms, message, code = 'timeout') {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(message);
      error.code = code;
      error.detail = `timed out after ${Math.round(ms / 1000)}s`;
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const newestFirst = (files) => (files || [])
  .filter((f) => f && f.id)
  .slice()
  .sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));

/**
 * Look for existing Pipsteady sync files this Google account can
 * already let the app see (created by the app for this account, or
 * previously picked). drive.file cannot see files merely shared to
 * the account until they are picked once in the Picker — callers
 * must fall back to the Picker when this finds no main file.
 */
export async function findExistingCloudFiles(drive) {
  const mains = newestFirst((await Promise.all(CLOUD_MAIN_FILE_NAMES.map((name) => drive.findFilesByName(name)))).flat());
  const glucoses = newestFirst(await drive.findFilesByName(CLOUD_GLUCOSE_FILE_NAME));
  return {
    main: mains[0] || null,
    glucose: glucoses[0] || null,
    mains,
    glucoses,
    found: mains.length > 0
  };
}

/**
 * Steering decision after sign-in. Existing main file always wins:
 * join it, never silently create a second family. No visible main
 * file: Join intent goes to the Picker (shared files are invisible
 * until picked); Setup intent may create. Explicit start-new is
 * the only override, and the UI must warn before using it.
 */
export function decideCloudStart({ existing, intent, forceNew = false } = {}) {
  if (forceNew) return 'create-new';
  if (existing && existing.found) return 'join-found';
  return intent === 'join' ? 'picker-join' : 'create';
}

/**
 * Download and unlock a shared main file for the join preview.
 * Wrong passphrase throws before anything merges.
 */
export async function previewCloudJoin({ drive, mainFileId, passphrase, now = Date.now(), cryptoImpl = globalThis.crypto }) {
  const meta = await drive.getMeta(mainFileId);
  const envelope = parseCloudEnvelopeText(await drive.downloadText(mainFileId), 'main');
  const masterSecret = await deriveMasterSecret(passphrase, envelope.familySalt, cryptoImpl);
  const incoming = validateCloudMainPlaintext(
    await decryptCloudEnvelope(envelope, masterSecret, cryptoImpl),
    { now }
  );
  return { meta, envelope, masterSecret, incoming };
}

export function joinedCloudState({ mainFileId, glucoseFileId, envelope, masterSecret, canEdit, ownedByMe = null, settingsBaseHash, now = Date.now() }) {
  return normalizeCloudState({
    enabled: true,
    // Same Google account as the owner (e.g. Stephen's browser)
    // is the main account on this device too.
    role: ownedByMe === true ? 'owner' : 'member',
    mainFileId,
    glucoseFileId: glucoseFileId || null,
    familySalt: envelope.familySalt,
    masterKey: b64urlEncode(masterSecret),
    includeDexcom: true,
    canEdit: canEdit !== false,
    pending: true,
    lastSyncedAt: null,
    lastRevision: Number.isInteger(envelope.rev) ? envelope.rev : 0,
    settingsBaseHash: settingsBaseHash || null
  });
}

/**
 * Share the one sync file with one family member's Google account.
 * glucoseFileId is accepted for older callers but deliberately not
 * shared: everything a joining phone needs is in the main file.
 */
export async function shareCloudFilesWithEmail({ drive, mainFileId, glucoseFileId, email, role = 'writer' }) {
  const shared = [];
  const failed = [];
  const targets = [['main', mainFileId]].filter(([, id]) => cleanFileId(id));
  for (const [kind, fileId] of targets) {
    try {
      await drive.shareFileWithEmail(fileId, email, { role });
      shared.push(kind);
    } catch (error) {
      failed.push({ kind, error });
    }
  }
  return { shared, failed };
}

/** Drive share-page link for owner guidance. */
export function driveFileLink(fileId) {
  return cleanFileId(fileId)
    ? `https://drive.google.com/file/d/${fileId}/view`
    : 'https://drive.google.com/';
}
