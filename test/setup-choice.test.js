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
  assert.match(ui,/Step \$\{setupStep\} of 4/);assert.match(ui,/Next tap: Yes — sign in and restore/);assert.match(ui,/Next tap: Paste from clipboard/);
});
test('sync shows only chosen way, backup in deeper Settings',()=>{
  for(const id of ['syncChoiceCloud','syncChoiceMessage','syncChoicePhone','phoneOnlyCard','settings-sharing','settingsShareGoogleBtn','settingsShareWhatsAppBtn']) assert.ok(html.includes(`id="${id}"`),id);
  assert.match(ui,/cloudSyncCard'\)\.hidden = shareChoice !== 'google'/);
  assert.match(ui,/messageSyncCard'\)\.hidden = shareChoice !== 'whatsapp'/);
  assert.match(ui,/cloudState\.enabled \|\| pendingInvite\) shareChoice = 'google'/);
  assert.match(html,/Settings → Backup sharing/);assert.match(css,/credential-hint/);
});

test('setup step 3 cannot dead-end: defaults filled, errors on step, Continue pinned',()=>{
  for(const v of ['id="setupFlatIcr"','value="10"','value="2.5"','value="5.5"','value="4"','id="setupStep3Error"']) assert.ok(html.includes(v),v);
  assert.match(ui,/setText\('setupStep3Error', errors\.join/);
  assert.match(ui,/setupMealNextBtn'\)\?\.click\(\)/);
  assert.match(css,/\.setup-nav\{position:sticky;bottom:0/);
});

test('google setup asks existing account vs new family, only chosen route shows',()=>{
  for(const id of ['cloudAccountQuestion','cloudExistingChoiceBtn','cloudNewChoiceBtn','cloudExistingPanel','cloudNewPanel']) assert.ok(html.includes(`id="${id}"`),id);
  assert.match(html,/Do you already have a Pipsteady Google sync account\?/);
  assert.match(html,/new phone, or after deleting/);
  assert.match(html,/Yes — restore my existing account/);
  assert.match(ui,/cloudAccountChoice !== 'existing'/);
  assert.match(ui,/cloudAccountChoice !== 'new'/);
  assert.match(ui,/cloudAccountChoice = 'existing'/);
});

test('sensor change wording capitalised and punctuated',()=>{
  assert.match(ui,/New Dexcom sensor fitted\./);
  assert.doesNotMatch(ui,/new Dexcom sensor fitted/);
});

test('repeated dexcom refusals prompt login check and back off',()=>{
  assert.match(ui,/dexcomAuthFailures < 2/);
  assert.match(ui,/Dexcom keeps refusing the sign-in/);
  assert.match(ui,/dexcomAuthBackoffUntil = Date\.now\(\) \+ 15 \* 60 \* 1000/);
});
