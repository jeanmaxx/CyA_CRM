/* Read-only, session-bound access to the private advertising history. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CyaAdvertisingHistory=api;
})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const s=x=>String(x??'').trim();
const acct=x=>s(x).replace(/^act_/i,'');
const fixedDate=/^\d{4}-\d{2}-\d{2}$/;
const ymd=x=>{
 if(!fixedDate.test(x))return false;
 const d=new Date(x+'T00:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===x;
};
const accountColumns='organization_id,advisor_id,platform,account_id,currency,reporting_timezone';
const dayColumns='organization_id,platform,account_id,campaign_id,report_date,campaign_name,spend,leads,source';
const adColumns=dayColumns+',ad_id,ad_name';
const evidenceColumns='organization_id,platform,account_id,campaign_id,report_date,ad_id,external_lead_id';
const textId=x=>typeof x==='string'&&/^[0-9]{1,40}$/.test(x);
const spendUnits=x=>{
 const m=s(x).match(/^([0-9]{1,14})(?:\.([0-9]{1,4}))?$/);
 if(!m)throw issue('history_scope');
 return BigInt(m[1])*10000n+BigInt((m[2]||'').padEnd(4,'0'));
};
const metaId=x=>typeof x==='string'&&/^(?:l:)?[0-9]{1,40}$/i.test(x)?x.replace(/^l:/i,''):'';
function projectCrm(rows,view){
 const {organizationId,advisorId}=view;
 const scoped=e=>s(e?.asesorId??e?.advisorId)===advisorId&&
    (!s(e?.organizationId??e?.organization_id)||s(e?.organizationId??e?.organization_id)===organizationId);
 const lead=e=>{
  const m=e?.metaLead??e?.origenMeta;
  return {id:e?.id,organizationId,advisorId,estado:e?.estado,fechaRegistro:e?.fechaRegistro,fechaInicio:e?.fechaInicio,
   metaAds:e?.metaAds===true,fuenteContacto:e?.fuenteContacto,
   ...(m?{metaLead:{externalId:metaId(m.externalId??m.external_id),createdTime:m.createdTime,
    campaignId:m.campaignId??m.campaign_id,adId:m.adId??m.ad_id,accountId:m.accountId??m.account_id}}:{})};
 };
 return {includeClientBreakdown:true,
  isClosed:c=>c.archivado===true&&!c.descartado&&!c.devueltoAProspectos,
  isActive:c=>c.archivado!==true&&!c.descartado&&!c.devueltoAProspectos,
  leads:(rows?.leads||[]).filter(scoped).map(lead),
  clients:(rows?.clients||[]).filter(scoped).map(c=>({
   id:c.id,organizationId,advisorId,archivado:c.archivado===true,descartado:c.descartado===true,
   devueltoAProspectos:c.devueltoAProspectos===true,origenLeadId:c.origenLeadId,prospectoId:c.prospectoId,origenProspectoId:c.origenProspectoId,
   ...(c.prospectoOrigen&&typeof c.prospectoOrigen==='object'?{
    prospectoOrigen:{...lead(c.prospectoOrigen),
     organizationId:c.prospectoOrigen.organizationId??c.prospectoOrigen.organization_id??organizationId,
     advisorId:c.prospectoOrigen.asesorId??c.prospectoOrigen.advisorId??advisorId}
    }:{})
  }))};
}
const permittedPorts=new Set(['localhost','127.0.0.1','[::1]']);
const isLoopback=hostname=>permittedPorts.has(hostname);
const issue=code=>Object.assign(Error(code),{code});
const validWindow=(from,to)=>ymd(from)&&ymd(to)&&from<=to&&(Date.parse(to)-Date.parse(from))/86400000<93;

async function readPages(makeQuery,limit,signal){
 const step=200,rows=[];
 let total;
 for(let start=0;;start+=step){
  if(signal?.aborted)throw issue('aborted');
  let query=makeQuery().range(start,start+step-1);
  if(signal&&typeof query.abortSignal==='function')query=query.abortSignal(signal);
  const r=await query;
  if(signal?.aborted)throw issue('aborted');
  if(r?.error||!Array.isArray(r?.data)||!Number.isInteger(r?.count)||r.count<0)throw issue('history_unavailable');
  if(r.count>limit)throw issue('too_many_rows');
  if(total!==undefined&&r.count!==total)throw issue('history_changed');
  total=r.count;
  if(r.data.length!==Math.min(step,Math.max(0,total-start)))throw issue('history_incomplete');
  rows.push(...r.data);
  if(rows.length===total)return rows;
 }
}

async function probePilot({client,view,signal}={}){
 const organizationId=s(view?.organizationId),advisorId=s(view?.advisorId);
 if(!organizationId||!advisorId||!client?.auth?.getUser||!client.from)return null;
 const who=await client.auth.getUser();
 if(signal?.aborted)throw issue('aborted');
 if(who?.error||s(who?.data?.user?.id)!==advisorId)return null;
 const allowed=await readPages(()=>client.from('advertising_report_pilot')
  .select('organization_id,advisor_id,platform,account_id,period_from,period_to',{count:'exact'})
  .eq('organization_id',organizationId).eq('advisor_id',advisorId)
  .eq('platform','meta').eq('enabled',true).order('account_id'),1,signal);
 const row=allowed[0];
 if(!row)return null;
 if(row.organization_id!==organizationId||row.advisor_id!==advisorId||row.platform!=='meta'||
    !textId(row.account_id)||!validWindow(row.period_from,row.period_to))throw issue('history_scope');
 return {organizationId,advisorId,accountId:row.account_id,from:row.period_from,to:row.period_to};
}

async function load({client,view,from,to,accountId='',readVerifiedProof,readStoredProof=false,requirePilot=false,readCrmData,signal}={}){
 const organizationId=s(view?.organizationId),advisorId=s(view?.advisorId);
 if(!validWindow(from,to))throw issue('invalid_period');
 if(!organizationId||!advisorId||!client?.auth?.getUser||!client.from)throw issue('sign_in');
 if(requirePilot){
  const pilot=await probePilot({client,view,signal});
  if(!pilot||from<pilot.from||to>pilot.to||acct(accountId)!==pilot.accountId)throw issue('pilot_not_authorized');
 }
 const who=await client.auth.getUser();
 if(signal?.aborted)throw issue('aborted');
 if(who?.error||s(who?.data?.user?.id)!==advisorId)throw issue('sign_in');
 const accounts=await readPages(()=>client.from('advertising_accounts').select(accountColumns,{count:'exact'})
  .eq('organization_id',organizationId).eq('advisor_id',advisorId).eq('platform','meta').order('account_id'),50,signal);
 if(accounts.some(a=>s(a.organization_id)!==organizationId||s(a.advisor_id)!==advisorId||a.platform!=='meta'||
    !/^\d{1,40}$/.test(s(a.account_id))||!/^[A-Z]{3}$/.test(a.currency)||!s(a.reporting_timezone))||
    new Set(accounts.map(a=>a.account_id)).size!==accounts.length)throw issue('history_scope');
 const options=accounts.map(a=>({id:a.account_id,currency:a.currency}));
 const picked=accountId?accounts.find(a=>a.account_id===acct(accountId)):accounts.length===1?accounts[0]:null;
 if(!picked)return {accounts:options,snapshot:null};
 const account={organizationId,advisorId,accountId:picked.account_id,currency:picked.currency,timeZone:picked.reporting_timezone};
 try{new Intl.DateTimeFormat('es',{timeZone:account.timeZone});}catch{throw issue('history_scope');}
 const dailyRows=await readPages(()=>client.from('advertising_campaign_daily').select(dayColumns,{count:'exact'})
  .eq('organization_id',organizationId).eq('account_id',account.accountId).eq('platform','meta')
  .gte('report_date',from).lte('report_date',to).order('report_date').order('campaign_id'),10000,signal);
 const seen=new Set();
 for(const row of dailyRows){
  const rowKey=JSON.stringify([row.campaign_id,row.report_date]);
  if(s(row.organization_id)!==organizationId||s(row.account_id)!==account.accountId||row.platform!=='meta'||
     !/^\d{1,40}$/.test(s(row.campaign_id))||!ymd(row.report_date)||row.report_date<from||row.report_date>to||
     !['meta_api','windsor'].includes(row.source)||seen.has(rowKey))throw issue('history_scope');
  seen.add(rowKey);
 }
 const snapshot={account,dailyRows,allowRegisteredSpend:true};
 if(readStoredProof){
  const query=(name,fields)=>client.from(name).select(fields,{count:'exact'}).eq('organization_id',organizationId)
   .eq('account_id',account.accountId).eq('platform','meta').gte('report_date',from).lte('report_date',to).order('report_date');
  const [adRows,evidence]=await Promise.all([
   readPages(()=>query('advertising_ad_daily',adColumns).order('campaign_id').order('ad_id'),10000,signal),
   readPages(()=>query('advertising_meta_evidence',evidenceColumns).order('external_lead_id'),15000,signal)
  ]);
  const keys=new Set(),unique=new Set(),spent=new Map(), campaignSpend=new Map(
   dailyRows.map(r=>[JSON.stringify([r.campaign_id,r.report_date]),spendUnits(r.spend)]));

  const key=r=>JSON.stringify([r.report_date,r.campaign_id,r.ad_id]);
  const same=r=>r.organization_id===organizationId&&r.platform==='meta'&&r.account_id===account.accountId&&
     textId(r.campaign_id)&&textId(r.ad_id)&&ymd(r.report_date)&&r.report_date>=from&&r.report_date<=to;
  for(const r of adRows){
   if(!same(r)||!['meta_api','windsor'].includes(r.source)||keys.has(key(r))||!seen.has(JSON.stringify([r.campaign_id,r.report_date])))
    throw issue('history_scope');
   keys.add(key(r));
   const group=JSON.stringify([r.campaign_id,r.report_date]);
   spent.set(group,(spent.get(group)||0n)+spendUnits(r.spend));
  }
  if([...spent].some(([group,cost])=>cost>campaignSpend.get(group)))throw issue('history_changed');
  for(const r of evidence){
   if(!same(r)||!textId(r.external_lead_id)||unique.has(r.external_lead_id)||!keys.has(key(r)))throw issue('proof_scope');
   unique.add(r.external_lead_id);
  }
  snapshot.dailyRows=dailyRows.concat(adRows);
  snapshot.providerLeads=evidence.map(r=>({organizationId,advisorId,accountId:account.accountId,
    externalId:r.external_lead_id,campaignId:r.campaign_id,adId:r.ad_id,reportingDate:r.report_date}));
  if(typeof readCrmData==='function')Object.assign(snapshot,projectCrm(await readCrmData({organizationId,advisorId,from,to}),{organizationId,advisorId}));
  if(signal?.aborted)throw issue('aborted');
  // An imported ID can prove a specific link, not full financial coverage.
  // Paid, ROI and certified costs require a separately approved source.
  return {accounts:options,snapshot};
 }
 if(typeof readVerifiedProof==='function'){
  // This hook is not backed by any production importer. The isolated tests
  // supply explicitly scoped data. It cannot replace the SQL campaign totals.
  const claim={organizationId,advisorId,accountId:account.accountId,currency:account.currency,timeZone:account.timeZone,from,to};
  const p=await readVerifiedProof({scope:{...claim},signal});
  if(signal?.aborted)throw issue('aborted');
  if(p){
   if(!Object.keys(claim).every(k=>p.scope?.[k]===claim[k]))throw issue('proof_scope');
   const adRows=p.adRows||[];
   if(!Array.isArray(adRows)||adRows.some(r=>s(r.organization_id??r.organizationId)!==organizationId||
      acct(r.account_id??r.accountId)!==account.accountId||!/^\d{1,40}$/.test(s(r.ad_id??r.adId))||
      !ymd(s(r.report_date??r.date))||s(r.report_date??r.date)<from||s(r.report_date??r.date)>to||
      (r.currency&&r.currency!==account.currency)))throw issue('proof_scope');
   snapshot.dailyRows=dailyRows.concat(adRows);
   for(const k of ['leads','clients','providerLeads','coverages']){
    if(p[k]!=null&&!Array.isArray(p[k]))throw issue('proof_scope');
    snapshot[k]=p[k]||[];
   }
   if(typeof p.commission==='function')snapshot.commission=p.commission;
   if(typeof p.isPaid==='function')snapshot.isPaid=p.isPaid;
  }
 }
 return {accounts:options,snapshot};
}

return {load,probePilot,validWindow,isLoopback,projectCrm};
});
