/** Family view: freshness, parent dashboard, school/carer summary. Pure. */
const finite=(v)=>Number.isFinite(Number(v))?Number(v):null;
export function ageLabel(ts,now=Date.now()){if(!finite(ts))return'never';const m=Math.max(0,Math.round((now-ts)/60000));if(m<1)return'just now';if(m<60)return`${m} min ago`;const h=Math.floor(m/60);return h<24?`${h} h ${m%60} min ago`:`${Math.floor(h/24)} day(s) ago`;}
export function freshness({latestReadingAt=null,lastSyncedAt=null,syncEnabled=false,syncPending=false,now=Date.now()}={}){
 const readingAge=latestReadingAt?now-latestReadingAt:null;
 const reading=!latestReadingAt?{level:'none',text:'No glucose reading yet — connect Dexcom or enter a finger-prick.'}
  :readingAge<-5*60000?{level:'future',text:'Glucose reading is future-dated — check the phone clock / Dexcom before dosing.'}
  :readingAge<=15*60000?{level:'fresh',text:`Glucose reading is fresh (${ageLabel(latestReadingAt,now)}).`}
  :{level:'stale',text:`Glucose reading may be stale (${ageLabel(latestReadingAt,now)}). Check Dexcom / do a finger-prick before dosing.`};
 const sync=!syncEnabled?{level:'off',text:'Family sync is off on this device — this view may not include doses logged elsewhere.'}
  :syncPending?{level:'pending',text:'Family sync has changes waiting to send — another phone may not see the latest dose yet.'}
  :!lastSyncedAt?{level:'unknown',text:'Family sync is on, but no successful sync is recorded on this device yet.'}
  :now-lastSyncedAt>60*60000?{level:'stale',text:`Last family sync ${ageLabel(lastSyncedAt,now)} — check for newer doses before relying on this view.`}
  :{level:'fresh',text:`Family sync up to date (${ageLabel(lastSyncedAt,now)}).`};
 return{reading,sync};
}
export function recentEvents(history=[],now=Date.now()){
 const live=(Array.isArray(history)?history:[]).filter(e=>e&&e.deleted!==true&&finite(e.timestamp)>0&&e.timestamp<=now)
  .sort((a,b)=>b.timestamp-a.timestamp);
 const day=live.filter(e=>now-e.timestamp<86400000);
 return{
  lastDose:live.find(e=>e.type==='dose'||!e.type)||null,
  hypoTreatments24h:day.filter(e=>e.type==='hypo-treatment').length,
  ketoneChecks24h:day.filter(e=>e.type==='ketone').length,
  highReadings24h:day.filter(e=>(e.type==='dose'||!e.type)&&finite(e.bg)>10).length,
  recent:live.slice(0,5)
 };
}
export function carerSummary({latestGlucose=null,iob=0,events={},fresh=null}={}){
 const lines=['School / carer view (read-only summary — follow the child’s own care plan first).'];
 lines.push(latestGlucose?`Latest glucose: ${Number(latestGlucose.mmol).toFixed(1)} mmol/L.`:'Latest glucose: none recorded here.');
 if(fresh)lines.push(fresh.reading.text,fresh.sync.text);
 lines.push(`Insulin on board (logged): ${Number(iob||0).toFixed(2)} U.`);
 lines.push(`Last 24 hours here: ${events.hypoTreatments24h||0} hypo treatment(s), ${events.ketoneChecks24h||0} ketone check(s).`);
 lines.push('If low or unwell: follow the care plan, give fast carbs for a hypo, tell a grown-up / parent, and call 999 in an emergency.');
 lines.push('This summary does not change doses or settings and is not a replacement for Dexcom Follow or clinic advice.');
 return lines.join('\n');
}

export function failClosedCheck({glucoseSource=null,dexcomAt=null,syncEnabled=false,syncPending=false,lastSyncedAt=null,now=Date.now()}={}){
 if(glucoseSource==='dexcom'&&(!dexcomAt||now-dexcomAt>15*60000))
  return{action:'block',text:'Not logged — this glucose came from Dexcom and is over 15 minutes old (or its time is unknown). Get a fresh Dexcom reading or enter a finger-prick first.'};
 if(syncEnabled&&(syncPending||!lastSyncedAt||now-lastSyncedAt>60*60000))
  return{action:'confirm',text:'Family sync may be behind (changes waiting, or no sync in the last hour), so a dose logged on another phone might not show here yet. Check nobody else has just dosed.'};
 return{action:'ok',text:''};
}
