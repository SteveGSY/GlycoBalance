#!/usr/bin/env node
// Stephen only: make a one-time Pipsteady recovery code.
// Usage: node tools/make-recovery-code.mjs <private-key.json> <install-id> <pin-reset|passphrase-reset> [hours-valid]
// The private key never leaves this computer. Send only the printed code.
import { readFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
const [keyPath, device, purpose, hoursRaw] = process.argv.slice(2);
if (!keyPath || !device || !['pin-reset', 'passphrase-reset'].includes(purpose)) {
  console.error('Usage: node tools/make-recovery-code.mjs <private-key.json> <install-id> <pin-reset|passphrase-reset> [hours-valid]');
  process.exit(1);
}
const hours = Math.min(168, Math.max(1, Number(hoursRaw) || 48));
const jwk = JSON.parse(readFileSync(keyPath, 'utf8'));
const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
const nonce = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
const payload = { v: 1, purpose, device, exp: Date.now() + hours * 3600000, nonce };
const part = Buffer.from(JSON.stringify(payload)).toString('base64url');
const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(part));
console.log(`${part}.${Buffer.from(sig).toString('base64url')}`);
console.error(`One-time ${purpose} code for install ${device}, valid ${hours}h. Send only the code above.`);
