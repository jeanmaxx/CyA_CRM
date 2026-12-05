/* Pure advertising reporting helpers. No network, credentials or writes. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CyaAdvertisingMetrics=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const str=v=>String(v??'').trim();
  const id=v=>str(v);
  const number=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
  const round=v=>Math.round(v*100)/100;
  const meta=e=>e.metaLead||e.origenMeta||{};
  const isMeta=e=>e.metaAds===true||Boolean(e.metaLead||e.origenMeta)||str(e.fuenteContacto||e.fuente||e.origen?.fuente).toLowerCase()==='meta ads';
  const date=v=>/^\d{4}-\d{2}-\d{2}/.test(str(v))?str(v).slice(0,10):'';
  const inRange=(v,from,to)=>Boolean(date(v))&&(!from||date(v)>=from)&&(!to||date(v)<=to);
  const distinct=(rows,key)=>{const m=new Map();for(const r of rows||[]){const k=key(r);if(k&&!m.has(k))m.set(k,r);}return [...m.values()];};
  function summarize({leads=[],clients=[],spendRows=[],advisorId,from,to,campaignId='',accountId='',currency='MXN',commission,isPaid,isClosed}={}){
    // Scope is mandatory, including for administrative callers: aggregate accounts separately.
    if(!id(advisorId))throw new Error('Advisor scope required');
    if(![commission,isPaid,isClosed].every(f=>typeof f==='function'))throw new Error('Canonical finance and closure callbacks required');
    if(!from||!to||!inRange(from,from,to)||!inRange(to,from,to))throw new Error('Valid reporting dates required');
    const owns=e=>id(e.asesorId)===id(advisorId);
    const campaign=e=>id(meta(e).campaignId||meta(e).campaign_id);
    const selected=e=>!campaignId||campaign(e)===id(campaignId);
    const scopedLeads=distinct(leads.filter(e=>owns(e)&&isMeta(e)),e=>id(e.id));
    const cohort=distinct(scopedLeads.filter(e=>selected(e)&&inRange(meta(e).createdTime||e.fechaRegistro||e.fechaInicio,from,to)),e=>id(meta(e).externalId)||id(e.id));
    const clientRows=distinct(clients.filter(owns),e=>id(e.id));
    const originMap=new Map();
    for(const c of clientRows){
      const origin=id(c.origenLeadId||c.prospectoId||c.origenProspectoId);
      if(origin){const list=originMap.get(origin)||[];list.push(c);originMap.set(origin,list);}
    }
    const converted=new Set(),causes=Object.create(null);let discarded=0,followup=0,ambiguous=0,unlinkedConverted=0;
    for(const l of cohort){
      const matches=originMap.get(id(l.id))||[];
      if(matches.length===1){converted.add(matches[0]);continue;}
      if(matches.length>1){ambiguous++;continue;}
      if(str(l.estado).toLowerCase()==='convertido'){unlinkedConverted++;continue;}
      if(l.estado==='archivado'){discarded++;const k=str(l.causaArchivo)||'Sin motivo';causes[k]=(causes[k]||0)+1;}
      else followup++;
    }
    let collected=0,pending=0,unknownCommission=0,closed=0;
    for(const c of converted){const n=number(commission(c));if(isClosed(c))closed++;if(n===null){unknownCommission++;continue;}if(isPaid(c))collected+=n;else pending+=n;}
    // One row per account/campaign/day. Reject conflicting duplicates, do not double count.
    const daily=new Map();let invalidSpend=0;
    for(const r of spendRows){
      if(id(r.advisorId)!==id(advisorId)||id(r.accountId)!==id(accountId)||!accountId||!inRange(r.date,from,to)||campaignId&&id(r.campaignId)!==id(campaignId))continue;
      if(!id(r.campaignId)||r.currency!==currency||number(r.spend)===null||number(r.leads)===null){invalidSpend++;continue;}
      const key=[r.accountId,r.campaignId,date(r.date)].join('|');
      if(daily.has(key)){const old=daily.get(key);if(!old||Number(old.spend)!==Number(r.spend)||Number(old.leads)!==Number(r.leads)){daily.set(key,null);invalidSpend++;}}
      else daily.set(key,r);
    }
    const valid=[...daily.values()].filter(Boolean);
    const spend=valid.length?round(valid.reduce((s,r)=>s+Number(r.spend),0)):null;
    const platformLeads=valid.length?valid.reduce((s,r)=>s+Number(r.leads),0):null;
    return {crmLeads:cohort.length,converted:converted.size,discarded,followup,ambiguous,unlinkedConverted,causes,closed,collected:round(collected),pending:round(pending),unknownCommission,spend,platformLeads,invalidSpend,spendDays:new Set(valid.map(r=>date(r.date))).size,cpl:spend!==null&&platformLeads>0?round(spend/platformLeads):null,conversionRate:cohort.length?round(converted.size/cohort.length*100):null};
  }
  return {summarize};
});
