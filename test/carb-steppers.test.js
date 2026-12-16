import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS, stepInputValue } from '../src/calc.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const step = (amount) => ({ step: Math.abs(amount), min: LIMITS.carbs.min, max: LIMITS.carbs.max, blankStart: 0, decimals: 0 });

test('carb steppers offer minus and plus 1g, 5g and 10g', () => {
  for (const amount of [-10, -5, -1, 1, 5, 10]) {
    assert.match(html, new RegExp(`data-carb-step="${amount}"`));
  }
  assert.match(html, /id="carbsInput" class="carbs-input"/);
  assert.match(html, /id="quickCarbsRow"/);
  assert.match(ui, /querySelectorAll\('\[data-carb-step\]'\)/);
  assert.match(css, /\.carbs-steppers\{display:grid;grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(css, /\.carbs-step-btn\{[^}]*min-height:44px/);
});

test('carb steppers clamp at zero and the maximum', () => {
  assert.equal(stepInputValue('', 1, step(1)), 1);
  assert.equal(stepInputValue('', 1, step(5)), 5);
  assert.equal(stepInputValue('', 1, step(10)), 10);
  assert.equal(stepInputValue('3', -1, step(10)), 0);
  assert.equal(stepInputValue('0', -1, step(1)), 0);
  assert.equal(stepInputValue('495', 1, step(10)), 500);
});
