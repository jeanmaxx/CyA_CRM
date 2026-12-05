// Trusted server input only; not an Edge Function or a live connector.
const timeWithZone=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i;
const numeric=/^[0-9]{1,40}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const field=(x,max)=>typeof x==='string'&&x.length<=max?x:null;
function providerId(value,prefix){
 if(typeof value!=='string')throw Error('Provider IDs must be exact strings');
 const v=value.trim();
 const id=prefix?v.replace(new RegExp('^'+prefix+':','i'),''):v;
 if(!numeric.test(id))throw Error('Invalid provider ID');
 return id;
}
function sameFact(map,key,fact){
 if(map.has(key)&&JSON.stringify(map.get(key))!==JSON.stringify(fact))throw Error('Conflicting provider rows');
 map.set(key,fact);
}
function spent(v){
 const s=typeof v==='string'||typeof v==='number'?String(v):'';
 if(!/^[0-9]{1,14}(\.[0-9]{1,4})?$/.test(s))throw Error('Invalid provider spend');
 return s.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
}
function count(v){
 if(v===null||v===undefined)return null;
 const s=String(v);
 if(!/^[0-9]{1,15}$/.test(s)||!Number.isSafeInteger(Number(s)))throw Error('Invalid provider result count');
 return Number(s);
}
function instant(x){
 if(typeof x!=='string'||!timeWithZone.test(x)||!date(x.slice(0,10))||!Number.isFinite(Date.parse(x)))throw Error('Invalid observation timestamp');
 return new Date(x).toISOString();
}
const observationKey=(day,campaign,ad)=>JSON.stringify([day,campaign,ad]);

export function buildAdvertisingAdBatch({scope,ads,evidence,observedAt,source='windsor',proofSource='meta_sheet'}={}){
 if(!uuid.test(scope?.organizationId)||!uuid.test(scope?.advisorId)||!/^[A-Z]{3}$/.test(scope?.currency)||
    typeof scope?.timeZone!=='string'||!scope.timeZone.trim()||!date(scope?.from)||!date(scope?.to)||scope.from>scope.to||!Array.isArray(ads)||!Array.isArray(evidence)||
    ads.length>1000||evidence.length>1000)throw Error('Invalid import scope or batch');
 if(!['meta_api','windsor'].includes(source)||!['meta_sheet','meta_leads'].includes(proofSource))throw Error('Unrecognized source');
 const {currency,from,to}=scope, account=providerId(scope.accountId?.replace(/^act_/i,''));
 const stamp=instant(observedAt);
 const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:scope.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
 const inPeriod=d=>date(d)&&d>=from&&d<=to;
 const seenAds=new Map(),seenEvidence=new Map();
 for(const a of ads){
  const campaign_id=providerId(a.campaign_id,'c'),ad_id=providerId(a.ad_id,'ag'),report_date=a.date;
  if(typeof a.account_id!=='string'||providerId(a.account_id.replace(/^act_/i,''))!==account||
    a.account_currency!==currency||!inPeriod(report_date)||report_date>formatter.format(new Date(stamp)))throw Error('Observation outside the verified scope');
  const row={report_date,campaign_id,ad_id,campaign_name:field(a.campaign,300),ad_name:field(a.ad_name,300),
    spend:spent(a.spend),leads:count(a.actions_lead),source,observed_at:stamp};
  sameFact(seenAds,observationKey(report_date,campaign_id,ad_id),row);
 }
 for(const e of evidence){
  const external_lead_id=providerId(e.id??e.external_lead_id,'l'),
    campaign_id=providerId(e.campaign_id,'c'),ad_id=providerId(e.ad_id,'ag');
  const report_date=formatter.format(new Date(instant(e.created_time)));
  if(![false,'false'].includes(e.is_organic)||!inPeriod(report_date)||
     !seenAds.has(observationKey(report_date,campaign_id,ad_id)))throw Error('No verified paid ad for this lead and date');
  const row={external_lead_id,campaign_id,ad_id,report_date,source:proofSource};
  sameFact(seenEvidence,external_lead_id,row);
 }
 return {p_organization_id:scope.organizationId,p_advisor_id:scope.advisorId,p_account_id:account,p_currency:currency,
  p_ads:[...seenAds.values()],p_evidence:[...seenEvidence.values()]};
}
