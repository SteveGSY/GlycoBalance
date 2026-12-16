import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canShowInvitePanel, canManageFamilySync } from '../src/invite.js';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const owner = { enabled: true, role: 'owner', mainFileId: 'file1' };

test('invite panel only for joined owner with nothing pending', () => {
  assert.equal(canShowInvitePanel({ cloudState: owner }), true);
  assert.equal(canShowInvitePanel({ cloudState: { ...owner, role: 'member' } }), false);
  assert.equal(canShowInvitePanel({ cloudState: { ...owner, role: null } }), false);
  assert.equal(canShowInvitePanel({ cloudState: { ...owner, enabled: false } }), false);
  assert.equal(canShowInvitePanel({ cloudState: owner, pendingInvite: { mainFileId: 'x' } }), false);
  assert.equal(canShowInvitePanel({ cloudState: owner, joinPreview: {} }), false);
  assert.match(html, /id="cloudInvitePanel" hidden/);
  assert.match(ui, /canShowInvitePanel\(\{ cloudState, pendingInvite, joinPreview: cloudJoinPreview \}\)/);
});

test('credential flow is explained for joined, pending and fresh states', () => {
  assert.match(html, /id="cloudCredentialState"/);
  assert.match(ui, /Not joined yet\. An invite link does not log you in/);
  assert.match(ui, /Already joined on this device, so no credentials are asked/);
  assert.match(ui, /already signed in to Google/);
  assert.match(ui, /family passphrase is still needed in step 2/);
});

test('desktop is a centred webpage, phone keeps bottom menu', () => {
  const desktop = css.slice(css.indexOf('@media (min-width: 900px)'));
  assert.match(desktop, /body::before, body::after \{ content: none/);
  assert.match(desktop, /\.container, \.nav-inner \{ max-width: 1120px; \}/);
  assert.match(desktop, /\.nav-inner \{\s+max-width: 960px; margin-left: auto; margin-right: auto;/);
  assert.match(desktop, /\.nav-btn \{ flex-direction: row;/);
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*?\.top-nav \{\s+position: fixed; left: 0; right: 0; bottom: 0;/);
});

test('passphrase and sharing controls main owner only',()=>{
 assert.equal(canManageFamilySync(owner),true);
 assert.equal(canManageFamilySync({...owner,role:'member'}),false);
 assert.equal(canManageFamilySync({...owner,role:null}),false);
 assert.match(ui,/cloudChangePassBtn.*cloudResetPassBtn.*recoveryCodeDetails/s);
 assert.match(ui,/Only the main family owner can change the passphrase/);
 assert.match(ui,/Only the main family owner can reset the passphrase/);
});
