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

async function load({client,view,from,to,accountId='',readVerifiedProof,signal}={}){
 const organizationId=s(view?.organizationId),advisorId=s(view?.advisorId);
 if(!validWindow(from,to))throw issue('invalid_period');
 if(!organizationId||!advisorId||!client?.auth?.getUser||!client.from)throw issue('sign_in');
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

return {load,validWindow,isLoopback};
});
