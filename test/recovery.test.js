import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installId, verifyRecoveryCode } from '../src/recovery.js';

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

async function makeCode({ device, purpose = 'pin-reset', exp = Date.now() + 3600000 }) {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const payload = { v: 1, purpose, device, exp, nonce: 'nonce-1234567890' };
  const part = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(part));
  return { code: `${part}.${Buffer.from(sig).toString('base64url')}`, pub };
}

test('recovery code: works once, bound to install, purpose and expiry', async () => {
  const storage = memStorage();
  const id = installId(storage);
  assert.equal(installId(storage), id);
  const { code, pub } = await makeCode({ device: id });
  const opts = { purpose: 'pin-reset', storage, publicKeyJwk: pub };
  assert.equal((await verifyRecoveryCode(code, opts)).ok, true);
  const again = await verifyRecoveryCode(code, opts);
  assert.equal(again.ok, false);
  assert.match(again.error, /already been used/);

  const wrongPurpose = await makeCode({ device: id, purpose: 'passphrase-reset' });
  const r2 = await verifyRecoveryCode(wrongPurpose.code,
    { purpose: 'pin-reset', storage: memStorage(), publicKeyJwk: wrongPurpose.pub });
  assert.equal(r2.ok, false);
  assert.match(r2.error, /different reset/);

  const otherPhone = await makeCode({ device: 'someone-elses-install' });
  const s3 = memStorage(); installId(s3);
  const r3 = await verifyRecoveryCode(otherPhone.code,
    { purpose: 'pin-reset', storage: s3, publicKeyJwk: otherPhone.pub });
  assert.equal(r3.ok, false);
  assert.match(r3.error, /different phone/);

  const expired = await makeCode({ device: id, exp: Date.now() - 1000 });
  const s4 = memStorage(); s4.setItem('glycobalance_install_id_v1', id);
  const r4 = await verifyRecoveryCode(expired.code,
    { purpose: 'pin-reset', storage: s4, publicKeyJwk: expired.pub });
  assert.equal(r4.ok, false);
  assert.match(r4.error, /expired/);

  const tampered = code.slice(0, -2) + (code.endsWith('AA') ? 'BB' : 'AA');
  const s5 = memStorage(); s5.setItem('glycobalance_install_id_v1', id);
  const r5 = await verifyRecoveryCode(tampered,
    { purpose: 'pin-reset', storage: s5, publicKeyJwk: pub });
  assert.equal(r5.ok, false);
});

test('PIN keypad confirms twice, no password field, recovery preserves data', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="pinKeypad"/);
  assert.doesNotMatch(html, /id="pinInput"|id="pinConfirmInput"/);
  assert.match(ui, /Enter the same PIN again/);
  assert.match(html, /Reset with Google sign-in/);
  assert.match(html, /Reset with family passphrase/);
  assert.match(html, /Reset with Dexcom password/);
  assert.match(html, /id="pinInstallId"/);
  assert.match(html, /id="syncInstallId"/);
  assert.match(ui, /The two PINs did not match/);
  assert.match(ui, /Your log and settings are untouched/);
  assert.match(ui, /verifyRecoveryCode\(\$\('pinRecoveryCode'\)\.value,\{purpose:'pin-reset'\}\)/);
  assert.match(ui, /purpose: 'passphrase-reset'/);
  assert.match(ui, /resetFamilySync\(\{ override: true \}\)/);
  // Private key must never ship in the app.
  assert.doesNotMatch(ui, /pipsteady-recovery-private-key/);
  const recovery = readFileSync(new URL('../src/recovery.js', import.meta.url), 'utf8');
  assert.match(recovery, /RECOVERY_PUBLIC_KEY_JWK/);
  assert.doesNotMatch(recovery, /"d":/);
});

test('PIN required only child or adult opt-in', async () => {
  const { pinRequired, setAdultPinOptIn } = await import('../src/parentlock.js');
  const store = new Map();
  const storage = { getItem:(k)=>store.get(k)??null, setItem:(k,v)=>store.set(k,v), removeItem:(k)=>store.delete(k) };
  assert.equal(pinRequired('adult', storage), false);
  assert.equal(pinRequired('child', storage), true);
  setAdultPinOptIn(true, storage);
  assert.equal(pinRequired('adult', storage), true);
  setAdultPinOptIn(false, storage);
  assert.equal(pinRequired('adult', storage), false);
});
