import test from 'node:test';import assert from 'node:assert/strict';
import{freshness,recentEvents,carerSummary,ageLabel,failClosedCheck}from'../src/family-view.js';
const now=Date.UTC(2026,11,16,12);
test('freshness flags stale reading and pending sync',()=>{
 const f=freshness({latestReadingAt:now-20*60000,lastSyncedAt:now-5*60000,syncEnabled:true,syncPending:true,now});
 assert.equal(f.reading.level,'stale');assert.match(f.reading.text,/finger-prick/);
 assert.equal(f.sync.level,'pending');});
test('freshness fresh and off states',()=>{
 assert.equal(freshness({latestReadingAt:now-60000,syncEnabled:false,now}).reading.level,'fresh');
 assert.equal(freshness({now}).sync.level,'off');assert.equal(ageLabel(now,now),'just now');});
test('recent events and carer summary',()=>{
 const e=recentEvents([{type:'dose',timestamp:now-3600000,units:2,bg:12},{type:'hypo-treatment',timestamp:now-7200000},{type:'ketone',timestamp:now-1000,deleted:true}],now);
 assert.equal(e.hypoTreatments24h,1);assert.equal(e.highReadings24h,1);assert.equal(e.ketoneChecks24h,0);
 const s=carerSummary({latestGlucose:{mmol:6.2},iob:1.5,events:e,fresh:freshness({latestReadingAt:now,syncEnabled:true,lastSyncedAt:now,now})});
 assert.match(s,/read-only/);assert.match(s,/999/);assert.match(s,/does not change doses/);});

test('fail closed stale dexcom, confirm stale sync',()=>{
 assert.equal(failClosedCheck({glucoseSource:'dexcom',dexcomAt:now-16*60000,now}).action,'block');
 assert.equal(failClosedCheck({glucoseSource:'manual',dexcomAt:now-9999999,now}).action,'ok');
 assert.equal(failClosedCheck({syncEnabled:true,syncPending:true,now}).action,'confirm');
 assert.equal(failClosedCheck({syncEnabled:true,lastSyncedAt:now,now}).action,'ok');});
