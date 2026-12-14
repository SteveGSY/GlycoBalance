import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_SETTINGS,
  MAX_MESSAGE,
  answerDoseMessage,
  formatDoseReply,
  helpText,
  parseDoseMessage
} from '../src/telegram.js';

/* ------------------------------------------------------------ parseDoseMessage */

test('"9.0 60" is glucose then carbs', () => {
  assert.deepEqual(parseDoseMessage('9.0 60'), { bg: 9, carbs: 60 });
});

test('a single number is a correction-only reading', () => {
  assert.deepEqual(parseDoseMessage('5.2'), { bg: 5.2, carbs: null });
});

test('labels, slashes and commas are tolerated', () => {
  assert.deepEqual(parseDoseMessage('bg 9.0, carbs 60g'), { bg: 9, carbs: 60 });
  assert.deepEqual(parseDoseMessage('9.0/60'), { bg: 9, carbs: 60 });
  // A comma inside a number is a decimal point: 8,5 means 8.5 mmol/L.
  assert.deepEqual(parseDoseMessage('  8,5 45 '), { bg: 8.5, carbs: 45 });
});

test('empty or wordless messages get a readable error', () => {
  assert.match(parseDoseMessage('').error, /two numbers/i);
  assert.match(parseDoseMessage('hello').error, /could not find a number/i);
});

test('three numbers is rejected rather than guessed at', () => {
  assert.match(parseDoseMessage('9 60 4').error, /two numbers only/i);
});

test('out-of-range glucose is refused, not clamped', () => {
  assert.match(parseDoseMessage('0.5 60').error, /between 1 and 40/);
  assert.match(parseDoseMessage('55 60').error, /between 1 and 40/);
});

test('out-of-range carbs are refused', () => {
  assert.match(parseDoseMessage('9 900').error, /between 0 and 500/);
});

/* ------------------------------------------------------------- answers */

const NOW = new Date('2026-06-01T08:00:00Z'); // 09:00 BST — breakfast

test('a meal reading gives the same maths as the app', () => {
  // 60 g at ICR 10 = 6 U; (9.0 - 5.5) / 2.5 = 1.4 U; 7.4 U rounded to the
  // 0.5 U step is 7.5 U — the same rounding the app applies.
  const reply = answerDoseMessage('9.0 60', DEMO_SETTINGS, NOW);
  assert.match(reply, /7\.50 U/);
  assert.match(reply, /Meal bolus\s+6\.00 U/);
  assert.match(reply, /Correction\s+1\.40 U/);
});

test('a hypo reading refuses to suggest a dose', () => {
  const reply = answerDoseMessage('3.2 40', DEMO_SETTINGS, NOW);
  assert.match(reply, /below 3\.9/);
  assert.match(reply, /Do not bolus/);
  assert.doesNotMatch(reply, /Suggested bolus/);
});

test('a reading at target with no carbs suggests nothing', () => {
  const reply = answerDoseMessage('5.5', DEMO_SETTINGS, NOW);
  assert.match(reply, /0 U/);
});

test('an implausible dose is capped, and says so', () => {
  const settings = { ...DEMO_SETTINGS, slots: [{ id: 's', name: 'All day', start: '00:00', end: '00:00', icr: 1, isf: 0.2 }] };
  const reply = answerDoseMessage('20 500', settings, NOW);
  assert.match(reply, /30\.00 U/);
  assert.match(reply, /Capped at 30 U/);
});

test('every answer carries the disclaimer', () => {
  for (const text of ['9.0 60', '5.5', '3.2']) {
    assert.match(answerDoseMessage(text, DEMO_SETTINGS, NOW), /Not medical advice/);
  }
});

test('a blocked result lists the problem instead of a number', () => {
  const result = formatDoseReply(
    { status: 'blocked', errors: { bg: 'Enter a glucose between 1 and 40 mmol/L' }, slot: { name: 'Lunch' } },
    { bg: 99, carbs: null }
  );
  assert.match(result, /cannot calculate/);
  assert.match(result, /between 1 and 40/);
});

test('no reply can exceed the Telegram limit', () => {
  assert.ok(answerDoseMessage('9.0 60', DEMO_SETTINGS, NOW).length < MAX_MESSAGE);
});

test('help text explains the format and the defaults', () => {
  const help = helpText();
  assert.match(help, /9\.0 60/);
  assert.match(help, /ICR 10, ISF 2\.5/);
});
