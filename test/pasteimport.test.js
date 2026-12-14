import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHARE_BLOCK_END,
  SHARE_BLOCK_START,
  clipboardImportAction,
  extractShareTargetText,
  hasSyncShareBlock,
  stripShareTargetParams
} from '../src/familyshare.js';

const message = `GlycoBalance sync update\n${SHARE_BLOCK_START}\nabc.def\n${SHARE_BLOCK_END}`;

test('clipboard action checks only when a share block is present', () => {
  assert.deepEqual(clipboardImportAction(message), { action: 'check', text: message });
  assert.equal(hasSyncShareBlock(message), true);
});

test('clipboard action rejects empty and non-GlycoBalance text, merging nothing', () => {
  for (const text of ['', '   ', null, undefined, 'hello from WhatsApp']) {
    const result = clipboardImportAction(text);
    assert.equal(result.action, 'error');
    assert.match(result.error, /clipboard|No GlycoBalance/);
  }
  assert.match(clipboardImportAction('hello').error, /Nothing was merged/);
});

test('share target text extraction combines title, text and url params', () => {
  const search = `?title=${encodeURIComponent('Sync')}&text=${encodeURIComponent(message)}`;
  assert.equal(extractShareTargetText(search), `Sync\n${message}`);
  assert.equal(extractShareTargetText(`?text=${encodeURIComponent(message)}`), message);
  assert.equal(extractShareTargetText('?other=1'), null);
  assert.equal(extractShareTargetText(''), null);
});

test('share target params are stripped, other params and hash preserved', () => {
  assert.equal(
    stripShareTargetParams(`/GlycoBalance/?text=${encodeURIComponent(message)}&title=x#log`),
    '/GlycoBalance/#log'
  );
  assert.equal(
    stripShareTargetParams('/GlycoBalance/?keep=1&text=secret&url=https%3A%2F%2Fx#calc'),
    '/GlycoBalance/?keep=1#calc'
  );
  assert.equal(stripShareTargetParams('/GlycoBalance/#log'), '/GlycoBalance/#log');
  assert.equal(stripShareTargetParams('/GlycoBalance/'), '/GlycoBalance/');
});

test('manifest declares a GET text share target within scope', () => {
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.share_target.action, '.');
  assert.equal(manifest.share_target.method, 'GET');
  assert.equal(manifest.share_target.params.text, 'text');
  assert.equal(manifest.scope, '.');
});

test('clipboard is only read on explicit tap and merge is never automatic', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const reads = ui.match(/await navigator\.clipboard\.readText\(\)/g) || [];
  assert.equal(reads.length, 1);
  assert.match(ui, /\$\('pasteClipboardBtn'\)\.addEventListener\('click', pasteFromClipboard\)/);
  // Share-target handler opens the preview via check, not the merge.
  const start = ui.indexOf('function handleShareTargetOnLoad');
  const handler = ui.slice(start, ui.indexOf('function mergePendingSync', start));
  assert.match(handler, /checkSharedMessage\(\)/);
  assert.doesNotMatch(handler, /mergePendingSync\(\)/);
});
