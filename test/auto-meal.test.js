import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { autoMealLine } from '../src/calc.js';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
test('Auto meal line names slot, times and carb ratio used', () => {
  assert.equal(autoMealLine({ slot:{name:'Breakfast',start:'06:00',end:'10:00',selection:'auto'}, icr:10, isf:2, targetBg:5.5 }),
    'Meal time: Auto — Breakfast (06:00–10:00) · Carb ratio 1 U per 10 g');
  assert.equal(autoMealLine({ slot:{id:'24h',name:'All day',selection:'all-day'}, icr:12, isf:2, targetBg:5.5 }),
    'Meal time: All day · Carb ratio 1 U per 12 g');
  assert.doesNotMatch(html, /id="mealTiles"/);
  assert.match(ui, /setText\('autoMealLine', autoMealLine\(result\)\)/);
  assert.match(ui, /Check this is the right meal time before dosing/);
  assert.match(ui, /sel\.value = flat \? '24h' : 'auto'/);
});
