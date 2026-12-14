import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STRENGTH_LABELS,
  codeHint,
  formatCode,
  groupCode,
  isWellFormedCode,
  maskEmail,
  normalizeCode,
  passcodeStrength,
  validateEmail,
  validateNewPasscode
} from '../src/recovery.js';

test('a generated code is grouped and readable', () => {
  const code = formatCode(new Uint8Array([7, 20, 2, 17, 12, 4, 24, 16, 9, 10]));
  assert.match(code, /^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/);
  assert.equal(code.length, 23);
});

test('the alphabet has no easily confused characters', () => {
  const code = formatCode(new Uint8Array(Array.from({ length: 64 }, (_, i) => i)));
  assert.doesNotMatch(code, /[ILOU]/);
});

test('typing the code with spaces, dashes or lower case still works', () => {
  const canonical = normalizeCode(formatCode(new Uint8Array([1, 2, 3, 4, 5])));
  for (const typed of [
    formatCode(new Uint8Array([1, 2, 3, 4, 5])).toLowerCase(),
    formatCode(new Uint8Array([1, 2, 3, 4, 5])).replace(/-/g, ' '),
    ` ${formatCode(new Uint8Array([1, 2, 3, 4, 5]))} `
  ]) {
    assert.equal(normalizeCode(typed), canonical);
  }
});

test('lookalike characters are mapped back', () => {
  assert.equal(normalizeCode('O0'), '00');
  assert.equal(normalizeCode('I1L'), '111');
  assert.equal(normalizeCode('u'), 'V');
});

test('only a complete code passes the format check', () => {
  const good = formatCode(new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1]));
  assert.equal(isWellFormedCode(good), true);
  assert.equal(isWellFormedCode(good.slice(0, 10)), false, 'too short');
  assert.equal(isWellFormedCode(good + 'A'), false, 'too long');
  assert.equal(isWellFormedCode('ABCDE-FGHJK-MNPQR-STVWX'), true, 'a dash is not part of the code');
  assert.equal(isWellFormedCode('!!!!!'), false);
});

test('groupCode formats for display', () => {
  assert.equal(groupCode('7k2qm4xp9a1b3cd5ef7h'), '7K2QM-4XP9A-1B3CD-5EF7H');
});

test('codeHint shows the start and the end only', () => {
  const hint = codeHint('7K2QM-4XP9A-1B3CD-5EF7H');
  assert.equal(hint, '7K2QM…F7H');
  assert.equal(codeHint('abc'), '');
});

test('passcode strength rises with length and variety', () => {
  assert.equal(passcodeStrength(''), 0);
  assert.ok(passcodeStrength('short') <= 1);
  assert.ok(passcodeStrength('longer passphrase here') >= 2);
  assert.equal(passcodeStrength('Abcdef12!@xyz'), 4);
  assert.equal(STRENGTH_LABELS.length, 5);
});

test('a new passcode must be long enough and not all digits', () => {
  assert.match(validateNewPasscode('short'), /at least 10/);
  assert.match(validateNewPasscode('1234567890'), /just numbers/);
  assert.match(validateNewPasscode('aaaaaaaaaaaa'), /repeated/);
  assert.equal(validateNewPasscode('correct horse battery'), null);
});

test('email validation catches the usual mistakes', () => {
  assert.match(validateEmail(''), /Enter an email/);
  assert.match(validateEmail('nope'), /does not look like/);
  assert.match(validateEmail('a@b'), /does not look like/);
  assert.match(validateEmail('a b@c.com'), /does not look like/);
  assert.equal(validateEmail('stephen@example.com'), null);
  assert.equal(validateEmail('first.last+tag@sub.example.co.uk'), null);
});

test('maskEmail hides the local part', () => {
  assert.equal(maskEmail('stephen@example.com'), 'st•••••@example.com');
  assert.equal(maskEmail('a@example.com'), 'a••@example.com');
  assert.equal(maskEmail('not-an-email'), 'not-an-email');
});
