import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BIOMETRIC_KEY, biometricAvailable, clearBiometric, enrolBiometric,
  hasBiometric, unlockWithBiometric
} from '../src/biometric.js';

const storage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
};

test('biometric hidden gracefully when unsupported', async () => {
  assert.equal(await biometricAvailable(undefined, undefined), false);
  assert.equal(await biometricAvailable(
    { isUserVerifyingPlatformAuthenticatorAvailable: async () => false },
    { create() {}, get() {} }), false);
  assert.equal(await biometricAvailable(
    { isUserVerifyingPlatformAuthenticatorAvailable: async () => true },
    { create() {}, get() {} }), true);
});

test('enrol stores only credential id; unlock verifies; clear wipes', async () => {
  const store = storage();
  const credentials = {
    create: async (opts) => {
      assert.equal(opts.publicKey.authenticatorSelection.authenticatorAttachment, 'platform');
      assert.equal(opts.publicKey.authenticatorSelection.userVerification, 'required');
      return { rawId: new Uint8Array([1, 2, 3, 4]).buffer };
    },
    get: async (opts) => {
      assert.equal(opts.publicKey.userVerification, 'required');
      assert.deepEqual([...new Uint8Array(opts.publicKey.allowCredentials[0].id)], [1, 2, 3, 4]);
      return { id: 'ok' };
    }
  };
  assert.equal(hasBiometric(store), false);
  assert.equal(await enrolBiometric({ credentials, storage: store, hostname: 'example.test' }), true);
  assert.equal(hasBiometric(store), true);
  assert.equal(await unlockWithBiometric({ credentials, storage: store }), true);
  clearBiometric(store);
  assert.equal(hasBiometric(store), false);
  assert.equal(store.getItem(BIOMETRIC_KEY), null);
});

test('biometric failure never throws and PIN fallback stays in UI', async () => {
  const store = storage();
  store.setItem(BIOMETRIC_KEY, JSON.stringify({ credentialId: 'AQIDBA' }));
  assert.equal(await unlockWithBiometric({
    credentials: { get: async () => { throw new Error('cancelled'); } }, storage: store
  }), false);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="pinBiometricBtn"/);
  assert.match(html, /id="parentBiometricBtn"/);
  assert.match(html, /PIN always works as a fallback/);
});
