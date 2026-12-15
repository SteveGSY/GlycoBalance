/**
 * Optional biometric unlock for the parent PIN gate (WebAuthn platform
 * authenticator: Face ID / Touch ID / fingerprint where the phone
 * supports it). This is a local presence check only — there is no
 * GlycoBalance server to verify signatures, so the parent PIN always
 * remains set and available as fallback. Only the credential ID is
 * stored on this phone; no biometric data ever leaves the device or
 * is seen by GlycoBalance.
 */
export const BIOMETRIC_KEY = 'glycobalance_parent_biometric_v1';

const b64urlEncode = (bytes) => {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
const b64urlDecode = (text) => {
  const padded = text.replaceAll('-', '+').replaceAll('_', '/') +
    '='.repeat((4 - (text.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

export function loadBiometricCredential(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(BIOMETRIC_KEY);
    const rec = raw ? JSON.parse(raw) : null;
    return rec && typeof rec.credentialId === 'string' && rec.credentialId
      ? rec.credentialId : null;
  } catch { return null; }
}
export function hasBiometric(storage = globalThis.localStorage) {
  return loadBiometricCredential(storage) !== null;
}
export function clearBiometric(storage = globalThis.localStorage) {
  try { storage.removeItem(BIOMETRIC_KEY); } catch { /* ignore */ }
}

/** True only where a platform authenticator (Face ID etc.) exists. */
export async function biometricAvailable(
  publicKeyCredential = globalThis.PublicKeyCredential,
  credentials = globalThis.navigator?.credentials
) {
  try {
    if (!publicKeyCredential || !credentials?.create || !credentials?.get) return false;
    if (typeof publicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
    return await publicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

const challenge = () => crypto.getRandomValues(new Uint8Array(32));

/** Enrol this phone's biometric. Returns true on success. */
export async function enrolBiometric({
  credentials = globalThis.navigator?.credentials,
  storage = globalThis.localStorage,
  hostname = globalThis.location?.hostname
} = {}) {
  if (!credentials?.create) return false;
  try {
    const credential = await credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: 'GlycoBalance', ...(hostname ? { id: hostname } : {}) },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: 'parent', displayName: 'GlycoBalance parent'
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        timeout: 60000,
        attestation: 'none'
      }
    });
    if (!credential?.rawId) return false;
    storage.setItem(BIOMETRIC_KEY, JSON.stringify({
      credentialId: b64urlEncode(credential.rawId)
    }));
    return true;
  } catch { return false; }
}

/** Ask the phone to verify the parent. PIN remains the fallback. */
export async function unlockWithBiometric({
  credentials = globalThis.navigator?.credentials,
  storage = globalThis.localStorage
} = {}) {
  const credentialId = loadBiometricCredential(storage);
  if (!credentialId || !credentials?.get) return false;
  try {
    const assertion = await credentials.get({
      publicKey: {
        challenge: challenge(),
        allowCredentials: [{ type: 'public-key', id: b64urlDecode(credentialId) }],
        userVerification: 'required',
        timeout: 60000
      }
    });
    return Boolean(assertion);
  } catch { return false; }
}
