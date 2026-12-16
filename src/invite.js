/**
 * Family invite link / QR code for cloud sync joining.
 *
 * An invite carries ONLY the one Google Drive sync file ID. It never carries the family passphrase, any
 * health data, or any Google token: the link on its own opens
 * nothing. The receiver still needs (1) the file shared to their
 * own Google account in Drive, (2) one tap in Google's file picker
 * to grant Pipsteady access to exactly that file, and (3) the
 * family passphrase, shared separately.
 *
 * The IDs ride in the URL fragment (#invite=...), which browsers
 * never send to the server, so they stay out of GitHub Pages logs.
 * The same payload is the paste-in invite code for someone already
 * inside the installed app (where a tapped link would open the
 * browser copy instead, with separate storage on iPhone).
 *
 * QR codes are generated on-device with the vendored MIT-licensed
 * qrcode-generator (src/vendor/qrcode.mjs, Kazuhiko Arase). No
 * third-party QR service ever sees the invite.
 */

import qrcode from './vendor/qrcode.mjs';

export const INVITE_CODE_PREFIX = 'GBINV1.';
export const INVITE_FRAGMENT_KEY = 'invite';

const FILE_ID_RE = /^[A-Za-z0-9_-]{8,200}$/;

export function isInviteFileId(value) {
  return typeof value === 'string' && FILE_ID_RE.test(value);
}

function b64urlEncodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecodeText(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('bad encoding');
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Build the invite payload from the one synced file ID. Older invites may also carry a legacy glucose ID; it is parsed for compatibility but never put into new invites or the Picker.
 * Returns { mainFileId, glucoseFileId } or null when the main file
 * ID is missing/invalid (no invite can be made yet).
 */
export function makeInvite({ mainFileId, glucoseFileId } = {}) {
  if (!isInviteFileId(mainFileId)) return null;
  return {
    mainFileId,
    glucoseFileId: isInviteFileId(glucoseFileId) && glucoseFileId !== mainFileId
      ? glucoseFileId : null
  };
}

/** Paste-in invite code, e.g. GBINV1.eyJ2IjoxLC... */
export function encodeInviteCode(invite) {
  const clean = makeInvite(invite || {});
  if (!clean) return null;
  const payload = { v: 1, m: clean.mainFileId };
  return INVITE_CODE_PREFIX + b64urlEncodeText(JSON.stringify(payload));
}

/**
 * Full invite link. `baseUrl` is the app address without any
 * fragment (the app's own address). The
 * code goes in the fragment so it is never sent to the server.
 */
export function buildInviteLink(baseUrl, invite) {
  const code = encodeInviteCode(invite);
  if (!code || typeof baseUrl !== 'string' || !baseUrl) return null;
  const base = baseUrl.split('#')[0];
  return `${base}#${INVITE_FRAGMENT_KEY}=${code}`;
}

const MALFORMED =
  'That invite link or code could not be read. Nothing was changed. ' +
  'Check you copied the whole link, or ask family to send a fresh invite.';

/**
 * Parse anything a receiver might hand us: a full invite link, a
 * URL fragment, or the bare invite code (with stray whitespace or
 * line breaks from a message app). Returns
 * { ok: true, invite } or { ok: false, error } in plain English.
 * Extra fields in the payload are ignored — only the file ID (plus a legacy glucose ID in old invites)
 * are ever read, so a doctored invite cannot smuggle settings,
 * a passphrase, or anything else into the join.
 */
export function parseInviteInput(input) {
  if (typeof input !== 'string' || !input.trim()) {
    return { ok: false, error: MALFORMED };
  }
  let text = input.trim();
  // Full link or fragment: take the invite=... part.
  const fragmentMatch = text.match(/[#?&]invite=([^\s&#]+)/i);
  if (fragmentMatch) {
    try {
      text = decodeURIComponent(fragmentMatch[1]);
    } catch {
      text = fragmentMatch[1];
    }
  }
  // Message apps wrap long codes; whitespace inside is never part
  // of a real code.
  text = text.replace(/\s+/g, '');
  if (!text.startsWith(INVITE_CODE_PREFIX)) {
    return { ok: false, error: MALFORMED };
  }
  let payload;
  try {
    payload = JSON.parse(b64urlDecodeText(text.slice(INVITE_CODE_PREFIX.length)));
  } catch {
    return { ok: false, error: MALFORMED };
  }
  if (!payload || typeof payload !== 'object' || payload.v !== 1) {
    return { ok: false, error: MALFORMED };
  }
  const invite = makeInvite({ mainFileId: payload.m, glucoseFileId: payload.g });
  if (!invite) return { ok: false, error: MALFORMED };
  return { ok: true, invite };
}

/**
 * Invite carried by the current page fragment, if any.
 * Returns null when the fragment is a plain tab name or absent,
 * { ok: true, invite }, or { ok: false, error } for a broken
 * invite fragment (so the UI can explain instead of ignoring it).
 */
export function inviteFromHash(hash) {
  if (typeof hash !== 'string' || !hash.includes(`${INVITE_FRAGMENT_KEY}=`)) {
    return null;
  }
  return parseInviteInput(hash);
}

/**
 * What opening an invite should do on this device:
 * - 'join'            not synced yet: run the invite join flow
 * - 'already-joined'  already synced to these exact files: no-op
 * - 'different-family' already synced to other files: explain,
 *                      never silently switch families
 */
export function inviteJoinDecision({ invite, cloudState } = {}) {
  const clean = makeInvite(invite || {});
  if (!clean) return 'invalid';
  if (!cloudState || !cloudState.enabled || !cloudState.mainFileId) return 'join';
  return cloudState.mainFileId === clean.mainFileId
    ? 'already-joined' : 'different-family';
}

/**
 * Who may see/use Invite a family member: only a device already
 * joined as the file owner, with no incoming invite or join preview
 * still waiting to be accepted. Members, unknown roles and devices
 * that have not joined yet never see sharing controls (Stephen,
 * desktop, 16 Dec 2026: invite option appeared before accepting).
 */
export function canShowInvitePanel({ cloudState, pendingInvite = null, joinPreview = null } = {}) {
  return Boolean(cloudState && cloudState.enabled && cloudState.role === 'owner' &&
    cloudState.mainFileId && !pendingInvite && !joinPreview);
}

/**
 * Comma-separated file IDs for Google Picker DocsView.setFileIds,
 * which pre-navigates the picker to exactly this file. Files the
 * signed-in account cannot access are excluded by Google, which is
 * how "not shared to this account" shows up.
 */
export function invitePickerFileIds(invite) {
  const clean = makeInvite(invite || {});
  if (!clean) return '';
  return clean.mainFileId;
}

/**
 * Match picker results back to the invite by exact file ID (never
 * by name — names can collide). Returns the picked docs plus whether the one invited file was picked/shared. A legacy glucose doc is reported if present but is never required.
 */
export function identifyInvitedFiles(docs, invite) {
  const clean = makeInvite(invite || {});
  const list = Array.isArray(docs) ? docs.filter((d) => d && d.id) : [];
  if (!clean) return { main: null, glucose: null, missingMain: true, missingGlucose: false };
  const main = list.find((d) => d.id === clean.mainFileId) || null;
  const glucose = clean.glucoseFileId
    ? list.find((d) => d.id === clean.glucoseFileId) || null
    : null;
  return {
    main,
    glucose,
    missingMain: !main,
    missingGlucose: false
  };
}

/** Plain email check for the share-to-email box. */
export function validateInviteEmail(email) {
  const text = typeof email === 'string' ? email.trim() : '';
  if (!text) {
    return { ok: false, error: 'Type their Google account email address first.' };
  }
  if (text.length > 254 || /\s/.test(text) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text)) {
    return {
      ok: false,
      error: 'That does not look like an email address. Check it and try again — ' +
        'it must be the Google account they will sign in with.'
    };
  }
  return { ok: true, email: text };
}

/**
 * QR code for the invite link as a scalable SVG string, generated
 * entirely on this device. Error-correction level M keeps the code
 * readable from a phone screen or a printed page. Returns null if
 * the text cannot be encoded (the copy/share link still works).
 */
export function inviteQrSvg(text) {
  if (typeof text !== 'string' || !text) return null;
  try {
    // Type 0 = smallest version that fits, chosen by the library.
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({
      cellSize: 4,
      margin: 16,
      scalable: true,
      alt: 'QR code for the Pipsteady family invite link',
      title: 'Pipsteady family invite'
    });
  } catch {
    return null;
  }
}

/** Main family owner only: change/reset passphrase and sharing controls. */
export function canManageFamilySync(cloudState) {
  return Boolean(cloudState && cloudState.enabled && cloudState.role === 'owner' && cloudState.mainFileId);
}
