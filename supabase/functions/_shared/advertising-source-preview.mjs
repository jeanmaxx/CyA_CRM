// Read-side preview only. It has no database client, credentials, or writer.
import {buildAdvertisingAdBatch} from './advertising-ad-import.mjs';

const common=['account_id','account_currency','campaign','campaign_id','date','spend','actions_lead'];
const metaColumns=['id','created_time','ad_id','campaign_id','is_organic'];
const uid=x=>typeof x==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const numeric=x=>typeof x==='string'&&/^[0-9]{1,40}$/.test(x);
const isoDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const key=(...xs)=>JSON.stringify(xs);
const dateTime=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i;
const amount=x=>{
 const m=String(x??'').match(/^([0-9]{1,14})(?:\.([0-9]{1,4}))?$/);
 return m?BigInt(m[1])*10000n+BigInt((m[2]||'').padEnd(4,'0')):null;
};
const units=x=>{
 const a=x.toString().padStart(5,'0');
 return a.slice(0,-4)+'.'+a.slice(-4);
};
function rows(result,label,max){
 if(!Array.isArray(result?.rows)||result.totalRows!==result.rows.length||result.rows.length>max)
  throw Error(label+' incomplete or oversized');
 return result.rows;
}
function scopeFor(view){
 const accountId=typeof view?.accountId==='string'?view.accountId.replace(/^act_/i,''):'';
 if(!uid(view?.organizationId)||!uid(view?.advisorId)||!numeric(accountId)||!/^[A-Z]{3}$/.test(view?.currency)||
   !isoDay(view?.from)||!isoDay(view?.to)||view.from>view.to||(Date.parse(view.to)-Date.parse(view.from))/86400000>=93||
   typeof view?.timeZone!=='string'||!view.timeZone.trim())throw Error('Invalid preview scope');
 new Intl.DateTimeFormat('en',{timeZone:view.timeZone});
 return {organizationId:view.organizationId,advisorId:view.advisorId,accountId,currency:view.currency,
   timeZone:view.timeZone,from:view.from,to:view.to};
}
// Google Sheets callers can project only these columns from disjoint ranges.
// Returns a bounded read result; no name, CURP, phone or answers are read.
export function projectMetaColumns({ids,campaigns,organic}={}){
 if(![ids,campaigns,organic].every(Array.isArray)||ids.length>15000||campaigns.length>ids.length||organic.length>ids.length)
  throw Error('Meta worksheet ranges do not align');
 const out=ids.map((row,i)=>{
  if(!Array.isArray(row)||row.length>3||(campaigns[i]&&(!Array.isArray(campaigns[i])||campaigns[i].length>1))||
     (organic[i]&&(!Array.isArray(organic[i])||organic[i].length>1)))throw Error('Meta worksheet columns do not align');
  return {id:row[0],created_time:row[1],ad_id:row[2],campaign_id:campaigns[i]?.[0],is_organic:organic[i]?.[0]};
 }).filter(x=>x.id||x.created_time);
 return {rows:out,totalRows:out.length};
}

// Contract: Windsor readers return {rows,totalRows} from the provider count,
// not a page-local count. Sheet reader returns minimum fields from all tabs.
export async function simulateAdvertisingSources({scope:view,observedAt,readWindsor,readMetaSheet,verifyAdSets=false}={}){
 const scope=scopeFor(view);
 if(typeof readWindsor!=='function'||typeof readMetaSheet!=='function')throw Error('Read-only sources required');
 if(typeof observedAt!=='string'||!dateTime.test(observedAt)||!isoDay(observedAt.slice(0,10))||!Number.isFinite(Date.parse(observedAt)))
  throw Error('Invalid simulation timestamp');
 const bounds={connector:'facebook',accountId:scope.accountId,from:scope.from,to:scope.to};
 const [campaignRes,adRes,sheetRes,setRes]=await Promise.all([
  readWindsor({...bounds,group:'campaign',fields:[...common]}),
  readWindsor({...bounds,group:'ad',fields:[...common,'ad_id','ad_name']}),
  readMetaSheet({from:scope.from,to:scope.to,columns:[...metaColumns]}),
  verifyAdSets?readWindsor({...bounds,group:'adset',fields:[...common,'adset_id']}):null
 ]);
 const campaignRows=rows(campaignRes,'Campaign history',10000),adRows=rows(adRes,'Ad history',1000),sheetRows=rows(sheetRes,'Meta sheet',15000);
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:scope.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
 const inPeriod=d=>isoDay(d)&&d>=scope.from&&d<=scope.to;
 const problems={},add=k=>problems[k]=(problems[k]||0)+1;
 const byDay=new Map(),byAd=new Map(),identity=new Map(),leadMap=new Map();
 let campaignSpend=0n,adSpend=0n,reportedMetaResults=0,unknownResults=0;
 const valid=(r,ad)=>r?.account_id?.replace?.(/^act_/i,'')===scope.accountId&&r.account_currency===scope.currency&&
   numeric(r.campaign_id)&&inPeriod(r.date)&&(!ad||numeric(r.ad_id))&&amount(r.spend)!==null;
 for(const r of campaignRows){
  if(!valid(r,false)){add('campaign_scope');continue;}
  const id=key(r.date,r.campaign_id);
  if(byDay.has(id)){add('duplicate_campaign_day');continue;}
  const cost=amount(r.spend);
  byDay.set(id,{campaign:cost,ads:0n});campaignSpend+=cost;
  if(r.actions_lead!=null&&Number.isSafeInteger(Number(r.actions_lead))&&Number(r.actions_lead)>=0)
   reportedMetaResults+=Number(r.actions_lead);
  else unknownResults++;
 }
 for(const r of adRows){
  if(!valid(r,true)){add('ad_scope');continue;}
  const id=key(r.date,r.campaign_id,r.ad_id);
  if(byAd.has(id)){add('duplicate_ad_day');continue;}
  if(identity.has(r.ad_id)&&identity.get(r.ad_id)!==r.campaign_id){add('conflicting_ad_identity');continue;}
  identity.set(r.ad_id,r.campaign_id);
  const parent=byDay.get(key(r.date,r.campaign_id));
  if(!parent){add('ad_without_campaign_day');continue;}
  const cost=amount(r.spend);
  parent.ads+=cost;adSpend+=cost;
  byAd.set(id,r);
 }
 let matchedCampaignDays=0;
 for(const b of byDay.values()){
  if(b.campaign!==b.ads)add('campaign_day_spend_difference');
  else matchedCampaignDays++;
 }
 const adSetDetails={};
 if(verifyAdSets){
  const sets=rows(setRes,'Ad set history',10000), seen=new Set(), associations=new Map(), sums=new Map();
  let setSpend=0n,matchedSetDays=0;
  for(const r of sets){
   if(!valid(r,false)||!numeric(r.adset_id)){add('adset_scope');continue;}
   const exact=key(r.date,r.campaign_id,r.adset_id),parent=key(r.date,r.campaign_id);
   if(seen.has(exact)){add('duplicate_adset_day');continue;}
   if(!byDay.has(parent)){add('adset_without_campaign_day');continue;}
   if(associations.has(r.adset_id)&&associations.get(r.adset_id)!==r.campaign_id){add('conflicting_adset_identity');continue;}
   seen.add(exact);associations.set(r.adset_id,r.campaign_id);
   const cost=amount(r.spend);sums.set(parent,(sums.get(parent)||0n)+cost);setSpend+=cost;
  }
  for(const [parent,b] of byDay){
   if(b.campaign!==(sums.get(parent)||0n))add('adset_day_spend_difference');
   else matchedSetDays++;
  }
  Object.assign(adSetDetails,{adSets:associations.size,adSetDays:seen.size,adSetSpend:units(setSpend),matchedAdSetCampaignDays:matchedSetDays});
 }
 let relevantSheetRows=0,duplicateSheets=0;
 for(const x of sheetRows){
  const t=x?.created_time;
  if(typeof t!=='string'||!dateTime.test(t)||!isoDay(t.slice(0,10))||!Number.isFinite(Date.parse(t))){add('sheet_date_unreadable');continue;}
  const d=fmt.format(new Date(t));
  if(!inPeriod(d))continue;
  relevantSheetRows++;
  const strip=(v,p)=>typeof v==='string'?v.replace(new RegExp('^'+p+':','i'),''):'';
  const ext=strip(x.id,'l'),campaign=strip(x.campaign_id,'c'),ad=strip(x.ad_id,'ag');
  if(![false,'false'].includes(x.is_organic)||!numeric(ext)||!numeric(campaign)||!numeric(ad)){add('sheet_row_not_paid_or_invalid');continue;}
  const tuple=key(d,campaign,ad);
  if(!byAd.has(tuple)){add('sheet_ad_day_not_verified');continue;}
  const old=leadMap.get(ext);
  if(old){
   if(old.tuple!==tuple)add('conflicting_sheet_identity');else duplicateSheets++;
   continue;
  }
  leadMap.set(ext,{tuple,row:{id:ext,created_time:t,campaign_id:campaign,ad_id:ad,is_organic:false}});
 }
 if(!campaignRows.length||!adRows.length)add('advertising_history_empty');
 const summary={
  dryRun:true,from:scope.from,to:scope.to,currency:scope.currency,...adSetDetails,
  campaignDays:byDay.size,matchedCampaignDays,adDays:byAd.size,ads:identity.size,
  campaignSpend:units(campaignSpend),adSpend:units(adSpend),reportedMetaResults,unknownResults,
  relevantSheetRows,matchedExternalLeads:leadMap.size,duplicateSheets,problems,readyForTechnicalReview:false
 };
 // Normalize against the exact server import contract, but never return or
 // persist the payload. A separate approved process must authorize any writes.
 if(!Object.keys(problems).length){
  const preview=buildAdvertisingAdBatch({scope,observedAt,ads:[...byAd.values()],evidence:[...leadMap.values()].map(x=>x.row)});
  summary.normalizedAds=preview.p_ads.length;summary.normalizedEvidence=preview.p_evidence.length;
  summary.readyForTechnicalReview=true;
 }
 return summary;
}
