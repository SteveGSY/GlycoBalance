import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBolus, doseSafetyGate, readingFreshness, MAX_READING_AGE_MS } from '../src/calc.js';
const NOW = new Date('2026-12-16T12:00:00');
const settings = { targetBg:5.5, dia:4, scheduleMode:'24h', flatIcr:10, flatIsf:2.5, slots:[{id:'s',name:'Day',start:'00:00',end:'00:00',icr:10,isf:2.5}] };
test('freshness boundaries LIVE/STALE/UNKNOWN/FUTURE', () => {
  assert.equal(readingFreshness(NOW.getTime()-MAX_READING_AGE_MS, NOW.getTime()).state,'LIVE');
  assert.equal(readingFreshness(NOW.getTime()-MAX_READING_AGE_MS-1, NOW.getTime()).state,'STALE');
  assert.equal(readingFreshness(null, NOW.getTime()).state,'UNKNOWN');
  assert.equal(readingFreshness(NOW.getTime()+10*60000, NOW.getTime()).state,'FUTURE');
});
test('stale Dexcom suppresses recommendation, fresh/manual unchanged maths', () => {
  const stale = calculateBolus({bg:10,carbs:60,glucoseSource:'dexcom',glucoseTimestamp:NOW.getTime()-20*60000}, settings, NOW);
  assert.equal(stale.status,'blocked'); assert.equal(stale.total,0); assert.equal(stale.safety.safeToDisplay,false);
  const fresh = calculateBolus({bg:10,carbs:60,glucoseSource:'dexcom',glucoseTimestamp:NOW.getTime()-60000}, settings, NOW);
  const manual = calculateBolus({bg:10,carbs:60,glucoseSource:'manual'}, settings, NOW);
  assert.equal(fresh.total, manual.total); assert.ok(fresh.total>0);
});
test('implausible settings and future dose fail closed; sync behind confirms', () => {
  assert.equal(doseSafetyGate({bg:10,carbs:0},{...settings,targetBg:99},NOW).action,'block');
  assert.equal(doseSafetyGate({bg:10,carbs:0,history:[{units:2,timestamp:NOW.getTime()+3600000}]},settings,NOW).action,'block');
  assert.equal(doseSafetyGate({bg:10,carbs:0,syncEnabled:true,syncPending:true},settings,NOW).action,'confirm');
  assert.equal(doseSafetyGate({bg:'abc',carbs:0},settings,NOW).action,'block');
});
