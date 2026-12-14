/* Deterministic reporting primitives. No I/O, names, PII, or provider writes. */
(function(root,factory){
 const api=factory(); if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CyaAdvertisingWorkspaceModel=api;
})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const MS=86400000;
const positiveInt=x=>Number.isSafeInteger(x)&&x>0;
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const day=x=>{
 if(typeof x!=='string'||!/^\d{4}-\d\d-\d\d$/.test(x))throw Error('invalid_date');
 const d=new Date(x+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x)throw Error('invalid_date');return +d/MS;
};
const iso=x=>new Date(x*MS).toISOString().slice(0,10);
function campaignGroup({day:date,adId,personal=false,groups=[]}){
 if(!personal)return null;
 day(date);const a=String(adId??'').replace(/^ag:/,'');
 const matches=groups.filter(g=>date>=g.from&&(!g.to||date<=g.to)&&g.adIds.includes(a));
 return matches.length===1?matches[0].key:null;
}
function exactSplit(total,participants){
 if(!positiveInt(total)||!Array.isArray(participants)||!participants.length||total<participants.length||
    new Set(participants).size!==participants.length||participants.some(x=>typeof x!=='string'||!x))
  throw Error('invalid_split');
 const base=Math.floor(total/participants.length), remainder=total%participants.length;
 return participants.map((participant,i)=>({participant,cents:base+(i<remainder?1:0),status:'pending'}));
}
function coverageCents(cents,a,b,from,to){
 if(!natural(cents))throw Error('invalid_cents');
 const s=day(a),e=day(b),f=day(from),t=day(to);
 if(s>e||f>t)throw Error('invalid_period'); const lo=Math.max(f,s),hi=Math.min(t,e);
 if(lo>hi)return 0;
 const len=BigInt(e-s+1), amt=BigInt(cents);
 const cumulative=n=>(amt*BigInt(n)*2n+len)/(2n*len);
 return Number(cumulative(hi-s+1)-cumulative(lo-s));
}
function finances({from,to,spendCents,entries,advisorKey='principal'}){
 const f=day(from),t=day(to);
 if(f>t||spendCents!==null&&!natural(spendCents))throw Error('invalid_finances');
 let available=spendCents;
 const rows=new Map(), one=k=>{if(!rows.has(k))rows.set(k,{investedCents:0,contributedCents:0,costCents:0,internalPendingCents:0});return rows.get(k)};
 one(advisorKey);
 let contributions=0, applied=0, costs=0, paidToProvider=0, pendingToProvider=0;
 const list=[...(entries||[])].sort((a,b)=>String(a.payment_date??a.coverage_start).localeCompare(String(b.payment_date??b.coverage_start))||String(a.id).localeCompare(String(b.id)));
 for(const x of list){
  const amt=Number(x.cents);if(!positiveInt(amt))throw Error('invalid_entry');
  if(x.entry_kind==='contribution'){
   if(x.payment_state!=='paid'||!x.payment_date)continue;
   const when=day(x.payment_date);if(when<f||when>t)continue;
   const row=one(x.participant_key);contributions+=amt;row.contributedCents+=amt;
   if(available!==null){const take=Math.min(available,amt);row.investedCents+=take;available-=take;applied+=take;}
   continue;
  }
  if(!['management','other_cost'].includes(x.entry_kind))throw Error('invalid_entry');
  const inc=coverageCents(amt,x.coverage_start,x.coverage_end,from,to);
  costs+=inc;
  if(x.payment_state==='paid'&&x.payment_date){const when=day(x.payment_date);if(when>=f&&when<=t)paidToProvider+=amt;}
  else pendingToProvider+=inc;
  const split=x.splits?.length?x.splits:[{participant:advisorKey,cents:amt,status:'paid'}];
  if(split.reduce((a,b)=>a+Number(b.cents),0)!==amt||new Set(split.map(z=>z.participant)).size!==split.length)throw Error('invalid_split');
  // Prorate the cost once and allocate the exact rounded amount by cumulative shares.
  let weight=0,allocated=0;
  for(const y of split){
   if(!positiveInt(Number(y.cents))||!y.participant||!['paid','pending'].includes(y.status))throw Error('invalid_split');
   weight+=Number(y.cents);
   const upto=Number((BigInt(inc)*BigInt(weight)*2n+BigInt(amt))/(2n*BigInt(amt)));
   const part=upto-allocated;
   if(part){const row=one(y.participant);row.costCents+=part;if(y.status==='pending')row.internalPendingCents+=part;}
   allocated=upto;
  }
 }
 if(available===null)for(const row of rows.values())row.investedCents=null;
 else one(advisorKey).investedCents+=available;
 return {spendCents,contributionsCents:contributions,appliedCents:spendCents===null?null:applied,
  unappliedCents:spendCents===null?null:contributions-applied,costsCents:costs,paidToProviderCents:paidToProvider,
  pendingToProviderCents:pendingToProvider,participants:Object.fromEntries(rows)};
}
// The caller supplies only clients linked by the authorized cohort and amounts
// from the core CRM finance functions. Missing clients/amounts never become zero.
function rollupCommissions({refs,parts,lookup,amounts}){
 if(!Array.isArray(refs)||!parts||typeof lookup!=='function'||typeof amounts!=='function')return {};
 const totals=new Map(), seen=new Set();
 const bucket=id=>{if(!totals.has(id))totals.set(id,{generated:0,collected:0,missing:false});return totals.get(id);};
 const add=(id,n,paid)=>{const it=bucket(id);if(!natural(n)||typeof paid!=='boolean'){it.missing=true;return;}it.generated+=n;if(paid)it.collected+=n;};
 for(const ref of refs){
  if(!ref?.id||seen.has(ref.id)){for(const id of totals.keys())bucket(id).missing=true;return {};}
  seen.add(ref.id);
  const c=lookup(ref.id);
  const split=c?amounts(c):null;
  const participant=ref.participant||'principal';
  if(!split||split.participant!==participant||!natural(split.advisorCents)||
     (participant!=='principal'&&!natural(split.collaboratorCents))||typeof split.paid!=='boolean'){
   bucket('principal').missing=true;bucket(participant).missing=true;continue;
  }
  add('principal',split.advisorCents,split.paid);
  if(participant!=='principal')add(participant,split.collaboratorCents,split.paid);
 }
 const ids=new Set(['principal',...Object.keys(parts),...totals.keys()]);
 return Object.fromEntries([...ids].map(id=>{
  const x=bucket(id); return [id,{commissionCents:x.missing||!natural(x.generated)?null:x.generated,
   collectedCommissionCents:x.missing||!natural(x.collected)?null:x.collected}];
 }));
}
return {campaignGroup,exactSplit,coverageCents,finances,rollupCommissions,day,iso};
});
