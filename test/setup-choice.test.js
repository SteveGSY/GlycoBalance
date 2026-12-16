import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const ui=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../css/app.css',import.meta.url),'utf8');
test('setup is four short steps with one sharing choice',()=>{
  for(const n of [1,2,3,4]) assert.match(html,new RegExp(`data-setup-step="${n}"`));
  for(const id of ['setupShareGoogle','setupShareWhatsApp','setupSharePhone','setupGooglePanel','setupWhatsAppPanel','setupContinueBtn','setupBackBtn']) assert.ok(html.includes(`id="${id}"`),id);
  assert.match(html,/your Google account/);assert.match(html,/family passphrase/);assert.match(html,/No password is needed/);
  assert.match(ui,/Step \$\{setupStep\} of 4/);assert.match(ui,/Next tap: Joining phone/);assert.match(ui,/Next tap: Paste from clipboard/);
});
test('sync shows only chosen way, backup in deeper Settings',()=>{
  for(const id of ['syncChoiceCloud','syncChoiceMessage','syncChoicePhone','phoneOnlyCard','settings-sharing','settingsShareGoogleBtn','settingsShareWhatsAppBtn']) assert.ok(html.includes(`id="${id}"`),id);
  assert.match(ui,/cloudSyncCard'\)\.hidden = shareChoice !== 'google'/);
  assert.match(ui,/messageSyncCard'\)\.hidden = shareChoice !== 'whatsapp'/);
  assert.match(ui,/cloudState\.enabled \|\| pendingInvite\) shareChoice = 'google'/);
  assert.match(html,/Settings → Backup sharing/);assert.match(css,/credential-hint/);
});
