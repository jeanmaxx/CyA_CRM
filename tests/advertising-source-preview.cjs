'use strict';
const assert=require('node:assert/strict');
(async()=>{
 const {simulateAdvertisingSources,projectMetaColumns}=await import('../supabase/functions/_shared/advertising-source-preview.mjs');
 const scope={organizationId:'10000000-0000-4000-8000-000000000001',advisorId:'20000000-0000-4000-8000-000000000001',
  accountId:'101',currency:'MXN',timeZone:'America/Mexico_City',from:'2026-12-01',to:'2026-12-02'};
 const one={account_id:'101',account_currency:'MXN',campaign_id:'201',date:'2026-12-01',spend:100.25,actions_lead:20};
 const days=[one,{...one,date:'2026-12-02',spend:10}];
 const ads=[{...one,ad_id:'301',spend:40.25},{...one,ad_id:'302',spend:60},{...days[1],ad_id:'301'}];
 const p=projectMetaColumns({ids:[['l:9000000000000000','2026-12-02T03:00:00Z','ag:301'],
  ['l:9000000000000001','2026-12-02T08:00:00Z','ag:301']],campaigns:[['c:201'],['c:201']],organic:[[false],['false']]});
 const b={rows:p.rows,totalRows:p.totalRows};
 const obs='2026-12-04T18:00:00Z';
 const wrap=r=>({rows:r,totalRows:r.length});
 const run=(over={})=>simulateAdvertisingSources({scope,observedAt:obs,readWindsor:async q=>{
  assert.equal(q.accountId,'101');assert.equal(q.connector,'facebook');assert.equal(q.from,scope.from);
  assert.equal(q.fields.includes('ad_id'),q.group==='ad');
  return q.group==='ad'?wrap(ads):wrap(days);
 },readMetaSheet:async q=>{
  assert.deepEqual(q.columns,['id','created_time','ad_id','campaign_id','is_organic']);
  assert.deepEqual(Object.keys(q).sort(),['columns','from','to']);return b;
 },...over});
 const finished=await run();
 assert.deepEqual(finished,{dryRun:true,from:scope.from,to:scope.to,currency:'MXN',campaignDays:2,matchedCampaignDays:2,adDays:3,ads:2,campaignSpend:'110.2500',
  adSpend:'110.2500',reportedMetaResults:40,unknownResults:0,relevantSheetRows:2,matchedExternalLeads:2,duplicateSheets:0,problems:{},
  readyForTechnicalReview:true,normalizedAds:3,normalizedEvidence:2});
 const withSets=await run({verifyAdSets:true,readWindsor:async q=>q.group==='ad'?wrap(ads):
  q.group==='adset'?wrap(days.map(x=>({...x,adset_id:'700'}))):wrap(days)});
 assert.equal(withSets.adSets,1);assert.equal(withSets.adSetDays,2);
 assert.equal(withSets.adSetSpend,finished.campaignSpend);
 assert.equal(withSets.matchedAdSetCampaignDays,2);
 assert.doesNotMatch(JSON.stringify(finished),/9000000000000000|p_ads|p_evidence/);
 const mismatch=await run({readWindsor:async q=>q.group==='ad'?wrap(ads.map((r,i)=>i===0?{...r,spend:40.24}:r)):wrap(days)});
 assert.equal(mismatch.readyForTechnicalReview,false);
 assert.equal(mismatch.problems.campaign_day_spend_difference,1);
 assert(!('normalizedEvidence' in mismatch));
 const negative=await run({readMetaSheet:async()=>wrap([...p.rows,{...p.rows[0],ad_id:'ag:302'}])});
 assert.equal(negative.problems.conflicting_sheet_identity,1);
 const moved=await run({readMetaSheet:async()=>wrap([{...p.rows[0],created_time:'2026-12-02T08:00:00Z',ad_id:'ag:302'}])});
 assert.equal(moved.problems.sheet_ad_day_not_verified,1);
 const wrong=await run({readWindsor:async q=>q.group==='ad'?wrap(ads.map(a=>({...a,account_id:'999'}))):wrap(days)});
 assert.equal(wrong.problems.ad_scope,3);
 await assert.rejects(()=>run({readWindsor:async()=>({rows:[],totalRows:7})}),/incomplete/);
 await assert.rejects(()=>run({scope:{...scope,timeZone:null}}),/Invalid preview scope/);
 assert.throws(()=>projectMetaColumns({ids:[['id','date','ad','phone']],campaigns:[['c:201']],organic:[[false]]}),/align/);
 console.log('PASS: read-only source preview, day-by-day spend, exact paid lead IDs, and aggregate-only output');
})().catch(e=>{console.error(e);process.exitCode=1;});
