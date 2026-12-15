/**
 * Optional encrypted Google Drive family sync.
 *
 * Off unless a family turns it on. Two small encrypted files in
 * Google Drive (log/settings, and glucose history) are the transport;
 * there is no GlycoBalance server and no client secret. Google sign-in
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
export const CLOUD_MAIN_FILE_NAME = 'GlycoBalance family sync';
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
    app: 'GlycoBalance',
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
  if (envelope.v !== 1 || envelope.app !== 'GlycoBalance') return null;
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
      'That file is not a GlycoBalance family sync file. Pick the file named ' +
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
    pendingSettings: null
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
      at: finite(raw.pendingSettings.at) || null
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
    includeDexcom: raw.includeDexcom === true,
    removeDexcom: raw.removeDexcom === true,
    canEdit: raw.canEdit !== false,
    pending: raw.pending === true,
    lastSyncedAt: finite(raw.lastSyncedAt),
    lastRevision: Number.isInteger(raw.lastRevision) && raw.lastRevision >= 0 ? raw.lastRevision : 0,
    settingsBaseHash: cleanHash(raw.settingsBaseHash),
    settingsRejectedHash: cleanHash(raw.settingsRejectedHash),
    settingsRejectedLocalHash: cleanHash(raw.settingsRejectedLocalHash),
    pendingSettings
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

/** Google access token: memory only, never persisted. */
export class CloudToken {
  constructor() {
    this.value = null;
    this.expiresAt = 0;
  }
  set(value, expiresInSeconds, now = Date.now()) {
    this.value = typeof value === 'string' && value ? value : null;
    const secs = finite(expiresInSeconds) ?? 3600;
    this.expiresAt = this.value ? now + Math.max(0, secs - 60) * 1000 : 0;
    return this.value;
  }
  get(now = Date.now()) {
    return this.value && now < this.expiresAt ? this.value : null;
  }
  clear() {
    this.value = null;
    this.expiresAt = 0;
  }
}

/* ------------------------------------------------------------------ status */

export function cloudStatusText(cloudState, { online = true, signedIn = false, busy = false, error = null } = {}) {
  if (!cloudState || !cloudState.enabled) {
    return { tone: 'off', text: 'Family cloud sync is off. Nothing leaves this phone.' };
  }
  if (busy) return { tone: 'busy', text: 'Syncing with Google Drive…' };
  if (error) return { tone: 'error', text: error };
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
  if (!signedIn) {
    return { tone: 'pending', text: 'Sign in again to sync. Your log on this phone is safe.' };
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
 * family-share validation/merge rules. The Dexcom login is present
 * only when the sender explicitly opted in (or an existing cloud
 * copy is being preserved — see syncCloudOnce).
 */
export function buildCloudMainPlaintext(local, { now = Date.now(), dexcomLogin = null, glucoseFileId = null } = {}) {
  const built = buildFullSyncPayload(local.history, local.settings, local.syncState, {
    now,
    quickCarbs: local.quickCarbs
  });
  return {
    plaintext: {
      v: 1,
      kind: 'main',
      at: now,
      dev: local.syncState.deviceId,
      share: built.payload,
      dexcom: cleanDexcomForCloud(dexcomLogin),
      glucoseFileId: cleanFileId(glucoseFileId)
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
    glucoseFileId: cleanFileId(plaintext.glucoseFileId)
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
 * Minimal Drive REST client (drive.file scope). fetch and the token
 * are injected so the whole sync engine is testable with a mock.
 *
 * Browser notes (v4.37.2): Google's Drive endpoints answer CORS
 * preflights for this origin, including the upload host, so a thrown
 * fetch is a network/browser failure, not a CORS refusal we can see.
 * To keep every request as plain as possible, file creation is two
 * ordinary JSON requests (create metadata, then media upload) rather
 * than one multipart/related request, which is the most exotic
 * request shape here and the hardest for mobile Safari to swallow.
 * Network failures retry once; every failure carries a diagnostic
 * detail naming the step so a screenshot pinpoints where it broke.
 */
export class DriveClient {
  constructor({ fetchImpl = globalThis.fetch, getToken, timeoutMs = 30000, retryDelayMs = 800 }) {
    this.fetchImpl = fetchImpl;
    this.getToken = getToken;
    this.timeoutMs = timeoutMs;
    this.retryDelayMs = retryDelayMs;
  }

  async request(url, options = {}, step = 'drive') {
    const token = this.getToken ? this.getToken() : null;
    if (!token) {
      throw new CloudDriveError(
        'Google sign-in did not finish, so Drive was not contacted. Tap Sync now and sign in again.',
        'auth', `${step}: no token`);
    }
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt && this.retryDelayMs) {
        await new Promise((r) => setTimeout(r, this.retryDelayMs));
      }
      let response;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller && this.timeoutMs
        ? setTimeout(() => controller.abort(), this.timeoutMs) : null;
      try {
        response = await this.fetchImpl(url, {
          ...options,
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {}),
          headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) }
        });
      } catch (error) {
        lastError = error;
        continue; // one retry for a transient network/browser failure
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (response.ok) return response;
      let googleReason = '';
      try {
        const body = await response.clone().json();
        googleReason = cleanDetail(body?.error?.status || body?.error?.errors?.[0]?.reason || '') || '';
      } catch { /* body not JSON */ }
      const detail = `${step}: HTTP ${response.status}${googleReason ? ` ${googleReason}` : ''}`;
      if (response.status === 401) {
        throw new CloudDriveError(
          'Google sign-in expired. Tap Sync now and sign in again — your log on this phone is safe.',
          'auth', detail);
      }
      if (response.status === 404) {
        throw new CloudDriveError(
          'The family sync file was not found in Google Drive. It may have been deleted or unshared.',
          'not-found', detail);
      }
      if (response.status === 403) {
        throw new CloudDriveError(
          'Google Drive refused access to the family sync file. Check the file is still shared with this Google account.',
          'forbidden', detail);
      }
      throw new CloudDriveError(
        `Google Drive sync failed (HTTP ${response.status}). Changes stay queued on this phone.`,
        'http', detail);
    }
    const timedOut = lastError && lastError.name === 'AbortError';
    throw new CloudDriveError(
      timedOut
        ? 'Google Drive took too long to answer. Changes stay queued on this phone — try again on a better connection.'
        : 'Could not reach Google Drive. Changes stay queued on this phone. ' +
          'If this keeps happening, check the connection, turn off any content blocker/VPN for this site, and try again.',
      timedOut ? 'timeout' : 'offline',
      `${step}: ${cleanDetail(lastError?.name || 'network error') || 'network error'} after 2 attempts`);
  }

  async getMeta(fileId) {
    const fields = encodeURIComponent('id,name,headRevisionId,modifiedTime,capabilities(canEdit)');
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=${fields}`,
      {}, 'check file');
    const meta = await response.json();
    return {
      id: meta.id,
      name: meta.name || '',
      headRevisionId: meta.headRevisionId || null,
      modifiedTime: meta.modifiedTime || null,
      canEdit: !meta.capabilities || meta.capabilities.canEdit !== false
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

  async updateFile(fileId, text) {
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
}

/* ------------------------------------------------------------ sync engine */

function localSettingsHash(local) {
  return sharedSettingsHash(local.settings, local.quickCarbs);
}

/**
 * One download-merge-write pass over both files.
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
    const envelope = parseCloudEnvelopeText(await drive.downloadText(cloudState.mainFileId), 'main');
    const incoming = validateCloudMainPlaintext(
      await decryptCloudEnvelope(envelope, masterSecret, cryptoImpl),
      { now }
    );
    // Note: incoming.glucoseFileId is not adopted automatically —
    // drive.file access to that file comes from picking it, so the
    // join flow asks for both files and a Pick button covers the rest.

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
        at: incoming.share.sharedAt
      };
    } else if (cloudState.pendingSettings &&
               cloudState.pendingSettings.hash === incoming.share.settingsHash &&
               decision.action === 'none') {
      cloudState.pendingSettings = null;
    }

    const mergedLocal = {
      ...local,
      history: plan.merged,
      syncState: { ...local.syncState, tombstones: plan.tombstones }
    };
    summary = {
      added: plan.added,
      updated: plan.updated,
      duplicates: plan.duplicates,
      settingsPending: Boolean(cloudState.pendingSettings),
      dexcomLogin: incoming.dexcom,
      viewOnly: !meta.canEdit,
      glucoseError: null,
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
    const uploadLocal = decision.upload === 'incoming'
      ? {
          ...mergedLocal,
          settings: incoming.share.settings,
          quickCarbs: incoming.share.settings.quickCarbs
        }
      : mergedLocal;
    // Dexcom login: include only on explicit opt-in. An existing
    // cloud copy is preserved by phones that never opted in, so they
    // cannot wipe it; turning the toggle off sets removeDexcom.
    let dexcomForUpload = null;
    if (cloudState.includeDexcom && local.dexcomLogin) dexcomForUpload = local.dexcomLogin;
    else if (!cloudState.removeDexcom && incoming.dexcom) dexcomForUpload = incoming.dexcom;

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
    await drive.updateFile(cloudState.mainFileId, JSON.stringify(nextEnvelope));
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

  // Glucose history file: same download-merge-write, best-effort —
  // a glucose failure never undoes a successful log sync.
  if (cloudState.glucoseFileId) {
    try {
      await syncGlucoseFile({ drive, cloudState, getLocal, applyLocal, masterSecret, now, cryptoImpl });
    } catch (error) {
      summary.glucoseError = error && error.message ? error.message : 'Glucose history sync failed.';
      summary.glucoseErrorDetail = error && error.detail ? `${error.code || 'error'} · ${error.detail}` : null;
      cloudState.pending = true;
      cloudState.lastSyncedAt = now;
      return summary;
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
    await drive.updateFile(cloudState.glucoseFileId, JSON.stringify(nextEnvelope));
    return;
  }
}

/**
 * Create the two encrypted files for a first phone. Returns the new
 * cloud state (caller persists it). The glucose file is created
 * first so the main file can carry its ID for joining phones.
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
  drive, passphrase, local, includeDexcom = false,
  resume = null, onProgress = null,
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
  if (!resume && typeof drive.findFilesByName === 'function') {
    const tryUnlock = async (fileId, kind) => {
      try {
        const envelope = parseCloudEnvelopeText(await drive.downloadText(fileId), kind);
        const candidate = await deriveMasterSecret(passphrase, envelope.familySalt, cryptoImpl);
        await decryptCloudEnvelope(envelope, candidate, cryptoImpl);
        return { envelope, masterSecret: candidate };
      } catch { return null; }
    };
    const existingMain = await drive.findFilesByName(CLOUD_MAIN_FILE_NAME);
    if (existingMain.length) {
      const unlocked = await tryUnlock(existingMain[0].id, 'main');
      if (!unlocked) {
        throw new Error(
          'Family sync files already exist in this Google Drive, but that passphrase ' +
          'did not unlock them. Use Join family cloud sync instead, or set up with the ' +
          'original family passphrase. Nothing was overwritten.');
      }
      progress.familySalt = unlocked.envelope.familySalt;
      masterSecret = unlocked.masterSecret;
      progress.mainFileId = existingMain[0].id;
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
        if (unlocked || !progress.mainFileId) {
          progress.glucoseFileId = existingGlucose[0].id;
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
    if (resume && typeof drive.findFilesByName === 'function') {
      const found = await drive.findFilesByName(name);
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

  const glucoseEnvelope = await encryptCloudEnvelope(
    {
      kind: 'glucose',
      plaintext: buildCloudGlucosePlaintext(local.glucose, { now, deviceId: local.syncState.deviceId }),
      masterSecret,
      familySalt: progress.familySalt,
      deviceId: local.syncState.deviceId,
      revision: 1,
      now
    },
    cryptoImpl
  );
  const glucoseFile = await putFile(
    CLOUD_GLUCOSE_FILE_NAME, JSON.stringify(glucoseEnvelope), 'glucoseFileId');
  const built = buildCloudMainPlaintext(local, {
    now,
    dexcomLogin: includeDexcom ? local.dexcomLogin : null,
    glucoseFileId: glucoseFile.id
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
  return normalizeCloudState({
    enabled: true,
    role: 'owner',
    mainFileId: mainFile.id,
    glucoseFileId: glucoseFile.id,
    familySalt: progress.familySalt,
    masterKey: b64urlEncode(masterSecret),
    includeDexcom: includeDexcom === true,
    canEdit: true,
    pending: false,
    lastSyncedAt: now,
    lastRevision: 1,
    settingsBaseHash: built.settingsHash
  });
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

export function joinedCloudState({ mainFileId, glucoseFileId, envelope, masterSecret, canEdit, settingsBaseHash, now = Date.now() }) {
  return normalizeCloudState({
    enabled: true,
    role: 'member',
    mainFileId,
    glucoseFileId: glucoseFileId || null,
    familySalt: envelope.familySalt,
    masterKey: b64urlEncode(masterSecret),
    includeDexcom: false,
    canEdit: canEdit !== false,
    pending: true,
    lastSyncedAt: null,
    lastRevision: Number.isInteger(envelope.rev) ? envelope.rev : 0,
    settingsBaseHash: settingsBaseHash || null
  });
}

/** Drive share-page link for owner guidance. */
export function driveFileLink(fileId) {
  return cleanFileId(fileId)
    ? `https://drive.google.com/file/d/${fileId}/view`
    : 'https://drive.google.com/';
}
