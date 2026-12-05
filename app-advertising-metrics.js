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
  // Reconcile an authorized account snapshot. Never infer attribution from
  // campaign names, phones, CURPs, timestamps alone, or search/display labels.
  function reconcile({account,from,to,campaignId='',adId='',leads=[],clients=[],providerLeads=[],dailyRows=[],coverage=null,directCosts=null,commission,isPaid,isClosed,isActive}={}){
    const org=id(account?.organizationId), advisor=id(account?.advisorId);
    const accountKey=v=>id(v).replace(/^act_/i,'');
    const activeAccount=accountKey(account?.accountId), currency=id(account?.currency);
    const filter=id(campaignId), targetAd=id(adId), timezone=id(account?.timeZone);
    if(targetAd&&!filter)throw Error('Campaign scope required for an ad');
    const calendar=v=>{
      const s=str(v);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return '';
      const d=new Date(s+'T00:00:00Z');
      return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:'';
    };
    if(!org||!advisor||!activeAccount||!timezone||!/^[A-Z]{3}$/.test(currency))throw Error('Authorized account scope required');
    if(!calendar(from)||!calendar(to)||from>to)throw Error('Valid reporting dates required');
    if(![commission,isPaid,isClosed].every(f=>typeof f==='function'))throw Error('Canonical finance and closure callbacks required');
    const formatter=new Intl.DateTimeFormat('en',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'});
    const reportingDay=v=>{
      const s=str(v);
      if(calendar(s))return s;
      if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)||!calendar(s.slice(0,10)))return '';
      const d=new Date(s);if(!Number.isFinite(+d))return '';
      const parts=Object.fromEntries(formatter.formatToParts(d).map(x=>[x.type,x.value]));
      return calendar(parts.year+'-'+parts.month+'-'+parts.day);
    };
    const inside=d=>Boolean(d)&&d>=from&&d<=to;
    const sameOrg=e=>id(e.organizationId??e.organization_id)===org;
    const sameAdvisor=e=>id(e.advisorId??e.asesorId??e.advisor_id)===advisor;
    const own=e=>sameOrg(e)&&sameAdvisor(e);
    const amount=v=>{
      if(!['string','number'].includes(typeof v)||!/^\d+(?:\.\d+)?$/.test(str(v)))return null;
      const n=Number(v);
      return Number.isFinite(n)&&n<=Number.MAX_SAFE_INTEGER/10000?n:null;
    };
    const count=v=>{const n=amount(v);return Number.isSafeInteger(n)?n:null;};
    const add=(groups,key,value)=>{const g=groups.get(key);if(g)g.push(value);else groups.set(key,[value]);};
    const distinctValues=values=>[...new Set(values)];
    const sameValues=rows=>distinctValues(rows.map(x=>JSON.stringify(x))).length===1;
    const metaExternal=e=>id(meta(e).externalId??meta(e).external_id);
    const evidenceByExternal=new Map(), invalidEvidence=new Set();
    for(const e of providerLeads){
      if(!own(e))continue;
      const ext=id(e.externalId), acct=accountKey(e.accountId), campaign=id(e.campaignId);
      const ad=targetAd?id(e.adId??e.ad_id):'';
      const day=calendar(e.reportingDate)||(!str(e.reportingDate)?reportingDay(e.createdTime):'');
      if(!ext)continue;
      if(acct&&campaign&&day&&(!targetAd||ad))add(evidenceByExternal,ext,{acct,campaign,day,ad});
      else invalidEvidence.add(ext);
    }

    // Normalize only fields used by reconciliation. Keep all scoped CRM leads
    // when detecting duplicate external records, even outside the selected dates.
    const crmGroups=new Map(), extToCrm=new Map();
    const review=new Map();
    function flag(kind,key,reason){
      const group=kind+':'+key;
      review.set(group,{kind,id:key,reason});
    }
    const snapshotGroups=new Map(), invalidSnapshots=new Set(), liveNonMeta=new Set();
    const normalize=(e,status)=>({
      ext:metaExternal(e),day:reportingDay(meta(e).createdTime??e.fechaRegistro??e.fechaInicio),
      acct:accountKey(meta(e).accountId??meta(e).account_id),
      campaign:id(meta(e).campaignId??meta(e).campaign_id),
      ad:targetAd?id(meta(e).adId??meta(e).ad_id):'',status
    });
    const originsOf=c=>distinctValues([c.origenLeadId,c.prospectoId,c.origenProspectoId,c.prospectoOrigen?.id].map(id).filter(Boolean)).sort();
    for(const e of leads){
      if(!own(e))continue;
      const key=id(e.id);
      if(!isMeta(e)){if(key)liveNonMeta.add(key);continue;}
      const row=normalize(e,str(e.estado).toLowerCase());
      if(!key){if(inside(row.day))flag('prospect','','missing_crm_id');continue;}
      add(crmGroups,key,row);
    }
    for(const c of clients){
      if(!own(c))continue;
      const saved=c.prospectoOrigen;
      if(!saved||typeof saved!=='object'||!isMeta(saved))continue;
      // Conversion embeds a copy under the client. Some older copies have
      // no organization field; explicit embedded scope must agree.
      const key=id(c.origenLeadId);
      const nestedOrgs=[saved.organizationId,saved.organization_id].filter(x=>x!=null);
      const nestedAdvisors=[saved.advisorId,saved.asesorId,saved.advisor_id].filter(x=>x!=null);
      if(!id(c.id)||!key||id(saved.id)!==key||originsOf(c).length!==1||
          nestedOrgs.some(x=>id(x)!==org)||nestedAdvisors.some(x=>id(x)!==advisor)){
        invalidSnapshots.add(c);
        continue;
      }
      add(snapshotGroups,key,normalize(saved,'convertido'));
    }
    for(const key of snapshotGroups.keys()){
      if(!crmGroups.has(key))crmGroups.set(key,[]);
    }
    for(const [key,entries] of crmGroups){
      for(const row of entries.concat(snapshotGroups.get(key)||[]))if(row.ext)add(extToCrm,row.ext,key);
    }
    const eligible=new Map(), campaigns=new Map();
    function createBucket(key){return {campaignId:key,crmLeads:0,converted:0,closed:0,active:0,discarded:0,followup:0,
      collected:0,pending:0,unknownCommission:0,spend:null,platformLeads:null,spendDates:new Set(),
      leadDates:new Set(),missingLeadDates:new Set(),invalidSpendRows:0};}
    function bucket(key){if(!campaigns.has(key))campaigns.set(key,createBucket(key));return campaigns.get(key);}
    for(const [key,entries] of crmGroups){
      const saved=snapshotGroups.get(key)||[], copies=entries.concat(saved);
      const allEvidence=copies.flatMap(x=>evidenceByExternal.get(x.ext)||[]);
      const currentEvidence=allEvidence.filter(x=>x.acct===activeAccount&&inside(x.day)&&(!filter||x.campaign===filter)&&(!targetAd||x.ad===targetAd));
      const candidate=copies.some(x=>inside(x.day)||!x.day)&&(!filter||copies.some(x=>!x.campaign||x.campaign===filter));
      const values=Object.fromEntries(['ext','day','acct','campaign','ad'].map(field=>
        [field,distinctValues(copies.map(row=>row[field]).filter(Boolean))]));
      if((entries.length&&!sameValues(entries))||(saved.length&&liveNonMeta.has(key))||
          Object.values(values).some(v=>v.length>1)){
        if(candidate||currentEvidence.length)flag('prospect',key,'conflicting_crm_record');
        continue;
      }
      const c={...Object.fromEntries(Object.entries(values).map(([field,v])=>[field,v[0]||''])),
        status:saved.length?'convertido':entries[0].status};
      if(!c.ext){if(candidate)flag('prospect',key,c.day?'missing_meta_lead_id':'missing_date_and_evidence');continue;}
      if(invalidEvidence.has(c.ext)){if(candidate||currentEvidence.length)flag('prospect',key,'incomplete_provider_evidence');continue;}
      if(!allEvidence.length){if(candidate)flag('prospect',key,c.day?'missing_provider_evidence':'missing_date_and_evidence');continue;}
      if(!currentEvidence.length)continue; // verified origin outside the selected account, campaign or time period
      if(!sameValues(allEvidence)){flag('prospect',key,'conflicting_provider_evidence');continue;}
      const origin=currentEvidence[0];
      if(distinctValues(extToCrm.get(c.ext)||[]).length!==1){flag('prospect',key,'duplicate_meta_lead');continue;}
      if((c.acct&&c.acct!==origin.acct)||(c.campaign&&c.campaign!==origin.campaign)||(c.ad&&c.ad!==origin.ad)){
        flag('prospect',key,'conflicting_campaign_or_account');continue;
      }
      eligible.set(key,{campaign:origin.campaign,status:c.status});
      bucket(origin.campaign).crmLeads++;
    }

    const clientGroups=new Map(), clientIdsByLead=new Map();
    const badLeadLinks=new Set();
    for(const c of clients){
      if(!own(c))continue;
      const key=id(c.id);
      const origins=originsOf(c);
      const invalidSnapshot=invalidSnapshots.has(c);
      if(invalidSnapshot){
        for(const origin of origins)if(eligible.has(origin))badLeadLinks.add(origin);
        const saved=c.prospectoOrigen;
        const savedDay=reportingDay(meta(saved).createdTime??saved.fechaRegistro??saved.fechaInicio);
        const savedCampaign=id(meta(saved).campaignId??meta(saved).campaign_id);
        if(origins.some(x=>eligible.has(x))||((!savedDay||inside(savedDay))&&(!filter||!savedCampaign||savedCampaign===filter))){
          flag('client',key,'unverified_conversion_snapshot');
        }
      }
      // A direct client cannot be attributed, but a conflicting copy of the
      // same CRM id without an origin must also block a claimed connection.
      if(!key){for(const origin of origins)if(eligible.has(origin))badLeadLinks.add(origin);continue;}
      const linked=origins.some(x=>eligible.has(x));
      const closed=linked&&!invalidSnapshot&&isClosed(c)===true;
      add(clientGroups,key,{origins,invalidSnapshot,amount:linked&&!invalidSnapshot?amount(commission(c)):null,
        paid:linked&&!invalidSnapshot&&isPaid(c)===true,closed,
        active:!closed&&linked&&!invalidSnapshot&&typeof isActive==='function'&&isActive(c)===true});
    }
    const cleanClients=new Map();
    for(const [key,entries] of clientGroups){
      const origins=distinctValues(entries.flatMap(x=>x.origins));
      const attributed=origins.filter(x=>eligible.has(x));
      if(!attributed.length){
        if(!review.has('client:'+key)&&origins.some(x=>review.has('prospect:'+x)))flag('client',key,'origin_not_verified');
        continue;
      }
      if(origins.length!==1||!sameValues(entries)||entries[0].invalidSnapshot){
        flag('client',key,'conflicting_client_link');
        for(const origin of attributed)badLeadLinks.add(origin);
        continue;
      }
      cleanClients.set(key,entries[0]);add(clientIdsByLead,origins[0],key);
    }
    for(const [key,origin] of eligible){
      const b=bucket(origin.campaign), matches=clientIdsByLead.get(key)||[];
      if(badLeadLinks.has(key)||matches.length>1){
        flag('prospect',key,'ambiguous_conversion');
        for(const c of matches)flag('client',c,'ambiguous_conversion');
      }else if(matches.length===1){
        const c=cleanClients.get(matches[0]);
        b.converted++;if(c.closed)b.closed++;if(c.active)b.active++;
        if(c.amount===null)b.unknownCommission++;
        else if(c.paid)b.collected+=c.amount;
        else b.pending+=c.amount;
      }else if(origin.status==='convertido')flag('prospect',key,'converted_without_client_link');
      else if(origin.status==='archivado')b.discarded++;
      else b.followup++;
    }

    const daily=new Map();
    for(const e of dailyRows){
      // SQL daily rows have no advisor/currency columns: the registered account
      // supplies them. If an adapter includes either, a mismatch is rejected.
      if(!sameOrg(e)||accountKey(e.accountId??e.account_id)!==activeAccount)continue;
      if((e.advisorId!=null||e.asesorId!=null||e.advisor_id!=null)&&!sameAdvisor(e))continue;
      if(e.platform&&e.platform!=='meta')continue;
      // Keep ad-level and campaign totals separate even when both are present.
      if(id(e.adId??e.ad_id)!==targetAd)continue;
      const key=id(e.campaignId??e.campaign_id), day=calendar(e.date??e.report_date);
      if(!key||!inside(day)||(filter&&filter!==key))continue;
      const spend=amount(e.spend), reported=count(e.leads);
      const dayKey=JSON.stringify([key,day]);
      add(daily,dayKey,{key,day,spend,reported,valid:!e.currency||e.currency===currency});
    }
    for(const rows of daily.values()){
      const r=rows[0], b=bucket(r.key);
      if(!sameValues(rows)||!r.valid||r.spend===null){b.invalidSpendRows++;continue;}
      b.spend=(b.spend??0)+r.spend;
      b.spendDates.add(r.day);
      if(r.reported===null)b.missingLeadDates.add(r.day);
      else{b.platformLeads=(b.platformLeads??0)+r.reported;b.leadDates.add(r.day);}
    }
    const totals=createBucket(filter);
    for(const b of campaigns.values()){
      for(const k of ['crmLeads','converted','closed','active','discarded','followup','collected','pending','unknownCommission','invalidSpendRows'])totals[k]+=b[k];
      for(const k of ['spend','platformLeads'])if(b[k]!==null)totals[k]=(totals[k]??0)+b[k];
      for(const k of ['spendDates','leadDates','missingLeadDates'])for(const d of b[k])totals[k].add(d);
    }
    const periodDays=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000+1;
    function output(b){
      const {spendDates,leadDates,missingLeadDates,...fields}=b;
      const daysWithoutSpend=periodDays-spendDates.size;
      return {...fields,spend:fields.spend===null?null:round(fields.spend),collected:round(fields.collected),pending:round(fields.pending),
        conversionRate:b.crmLeads?round(b.converted*100/b.crmLeads):null,
        observedSpendDays:spendDates.size,daysWithoutSpend,daysWithPlatformLeads:leadDates.size,
        daysWithUnknownPlatformLeads:missingLeadDates.size,
        // This is coverage of supplied records, not evidence of coverage
        // across every active campaign. Do not infer profitability from it.
        periodDays};
    }
    const scope={organizationId:org,advisorId:advisor,accountId:activeAccount,currency,timeZone:timezone,from,to,campaignId:filter,...(targetAd?{adId:targetAd}:{})};
    const summary=output(totals);
    // Missing rows are unknown, not zero. A verified read-side adapter must
    // explicitly attest to scope, completeness and matching currencies.
    const sameScope=coverage&&Object.keys(scope).every(k=>coverage.scope?.[k]===scope[k]);
    const blocked=[];
    if(!sameScope||coverage.spendComplete!==true||summary.spend===null||summary.daysWithoutSpend||summary.invalidSpendRows)blocked.push('spend_not_verified');
    if(!sameScope||coverage.attributionComplete!==true||review.size)blocked.push('attribution_not_verified');
    if(!sameScope||coverage.collectionsComplete!==true||summary.unknownCommission)blocked.push('collections_not_verified');
    if(!sameScope||coverage.commissionCurrency!==currency)blocked.push('currency_not_verified');
    const afterAds=blocked.length?null:round(summary.collected-summary.spend);
    const extra=sameScope&&coverage.directCostsComplete===true&&directCosts?.currency===currency?amount(directCosts.amount):null;
    const profitability={
      afterAds,
      advertisingRoiPercent:afterAds!==null&&summary.spend>0?round(afterAds*100/summary.spend):null,
      totalKnownCosts:afterAds!==null&&extra!==null?round(summary.spend+extra):null,
      netAfterDirectCosts:afterAds!==null&&extra!==null?round(afterAds-extra):null,
      blocked
    };
    return {scope,totals:summary,profitability,
      byCampaign:[...campaigns.values()].map(output).sort((a,b)=>a.campaignId.localeCompare(b.campaignId)),
      review:[...review.values()]};
  }
  // Aggregate-only output for the private screen and the shareable report.
  // Data comes from a caller scoped to an authorized account. No CRM identifiers
  // or names, review entries, raw records, or disabled financial fields leave it.
  function buildReport({snapshot,view,from,to,campaignId='',group='ad',includeFinances=false}={}){
    if(!['ad','campaign'].includes(group))throw Error('Unknown report grouping');
    const account=snapshot?.account;
    if(!view?.advisorId||!view?.organizationId||
        id(account?.advisorId)!==id(view.advisorId)||id(account?.organizationId)!==id(view.organizationId))return null;
    const accountId=v=>id(v).replace(/^act_/i,'');
    const selected=id(campaignId), active=accountId(account.accountId);
    const good=(e,strictAdvisor)=>id(e.organizationId??e.organization_id)===id(view.organizationId)&&
      accountId(e.accountId??e.account_id)===active&&
      (!strictAdvisor&&e.advisorId==null&&e.asesorId==null&&e.advisor_id==null||
        id(e.advisorId??e.asesorId??e.advisor_id)===id(view.advisorId))&&
      (!e.platform||e.platform==='meta')&&(!e.currency||e.currency===account.currency);
    const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:account.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
    const day=e=>{
      const explicit=id(e.date??e.report_date??e.reportingDate);
      if(explicit)return explicit;
      const t=id(e.createdTime);
      if(/^\d{4}-\d{2}-\d{2}$/.test(t))return t;
      const d=new Date(t);
      return /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(t)&&Number.isFinite(+d)?clock.format(d):'';
    };
    const within=e=>day(e)>=from&&day(e)<=to;
    const campaign=e=>id(e.campaignId??e.campaign_id);
    const ad=e=>id(e.adId??e.ad_id);
    const dailyRows=snapshot.dailyRows||[];
    const providerLeads=snapshot.providerLeads||[];
    const pairs=new Map();
    for(const e of [...dailyRows.filter(x=>good(x,false)),...providerLeads.filter(x=>good(x,true))]){
      const c=campaign(e), a=group==='ad'?ad(e):'';
      if(!within(e)||!c||(selected&&c!==selected)||(group==='ad'&&!a))continue;
      const key=JSON.stringify([c,a]);
      if(!pairs.has(key))pairs.set(key,{campaignId:c,adId:a,campaignName:'',adName:''});
      const label=pairs.get(key);
      label.campaignName ||= str(e.campaignName??e.campaign_name);
      label.adName ||= str(e.adName??e.ad_name);
    }
    const fromCoverage=snapshot.coverages||[];
    const val=[];
    for(const label of pairs.values()){
      const scoped=fromCoverage.filter(x=>id(x.scope?.campaignId)===label.campaignId&&id(x.scope?.adId)===label.adId&&
        id(x.scope?.organizationId)===id(view.organizationId)&&id(x.scope?.advisorId)===id(view.advisorId)&&
        x.scope?.accountId===active&&x.scope?.from===from&&x.scope?.to===to&&x.scope?.currency===account.currency&&x.scope?.timeZone===account.timeZone);
      const coverage=scoped.length===1?scoped[0]:null;
      const r=reconcile({account,from,to,campaignId:label.campaignId,adId:label.adId,
        leads:snapshot.leads,clients:snapshot.clients,providerLeads,dailyRows,coverage,
        ...(includeFinances&&typeof snapshot.commission==='function'&&typeof snapshot.isPaid==='function'?{
          commission:snapshot.commission,isPaid:snapshot.isPaid,directCosts:coverage?.directCosts
        }:{commission:()=>null,isPaid:()=>false}),
        isClosed:typeof snapshot.isClosed==='function'?snapshot.isClosed:()=>false,isActive:snapshot.isActive});
      const blocked=new Set(r.profitability.blocked);
      const spendReady=!blocked.has('spend_not_verified');
      const attributed=!blocked.has('attribution_not_verified');
      const moneyReady=includeFinances&&typeof snapshot.commission==='function'&&typeof snapshot.isPaid==='function'&&
        attributed&&!blocked.has('collections_not_verified')&&!blocked.has('currency_not_verified');
      const m=r.totals;
      const registered=snapshot.allowRegisteredSpend===true&&m.spend!==null&&!m.invalidSpendRows;
      const row={
        campaign:label.campaignName||'Campaña '+label.campaignId,
        ...(group==='ad'?{ad:label.adName||'Anuncio '+label.adId}:{}),
        investment:spendReady||registered?m.spend:null,
        ...(snapshot.allowRegisteredSpend===true?{investmentStatus:spendReady?'Verificada':registered?'Registrada; cobertura no certificada':'No disponible'}:{}),
        platformLeads:(spendReady||registered)&&!m.daysWithUnknownPlatformLeads?m.platformLeads:null,
        crmLeads:attributed||m.crmLeads>0?m.crmLeads:null,
        converted:attributed||m.converted>0?m.converted:null,
        conversionRate:attributed?m.conversionRate:null,
        costPerClient:spendReady&&attributed&&m.converted>0?round(m.spend/m.converted):null,
        ...(snapshot.includeClientBreakdown===true?{
          activeClients:attributed||m.active>0?m.active:null,
          attendedClients:attributed||m.closed>0?m.closed:null
        }:{}),
        attribution:attributed?'Verificada':'Parcial'
      };
      if(includeFinances)Object.assign(row,{
        collected:moneyReady?m.collected:null,pending:moneyReady?m.pending:null,
        afterAds:moneyReady?r.profitability.afterAds:null,
        advertisingRoiPercent:moneyReady?r.profitability.advertisingRoiPercent:null,
        totalKnownCosts:moneyReady?r.profitability.totalKnownCosts:null,
        netAfterDirectCosts:moneyReady?r.profitability.netAfterDirectCosts:null
      });
      val.push(row);
    }
    const rows=val.sort((a,b)=>a.campaign.localeCompare(b.campaign,'es')||str(a.ad).localeCompare(str(b.ad),'es'));
    return {from,to,currency:account.currency,group,includeFinances:includeFinances===true,
      ...(snapshot.allowRegisteredSpend===true?{showInvestmentStatus:true}:{}),
      ...(snapshot.includeClientBreakdown===true?{showClientBreakdown:true}:{}),rows};
  }
  function reportColumns(report){
    return [['campaign','Campaña'],...(report.group==='ad'?[['ad','Anuncio']]:[]),
      ['investment','Inversión ('+report.currency+')'],
      ...(report.showInvestmentStatus?[['investmentStatus','Cobertura de inversión']]:[]),['platformLeads','Resultados de Meta'],
      ['crmLeads','Prospectos CRM atribuidos'],['converted','Clientes generados'],
      ...(report.showClientBreakdown?[['activeClients','Clientes activos'],['attendedClients','Clientes atendidos']]:[]),['conversionRate','Conversión (%)'],
      ['costPerClient','Costo por cliente ('+report.currency+')'],['attribution','Atribución'],
      ...(report.includeFinances?[['collected','Comisiones cobradas ('+report.currency+')'],
        ['pending','Comisiones pendientes (no son ganancia)'],['afterAds','Saldo después de publicidad'],
        ['advertisingRoiPercent','Retorno publicitario (%)'],['totalKnownCosts','Costos directos totales verificados'],
        ['netAfterDirectCosts','Ganancia neta después de costos directos']]:[])];
  }
  function reportCsv(report){
    if(!report?.rows.length)return null;
    const columns=reportColumns(report);
    const cell=v=>{
      if(typeof v==='number'&&Number.isFinite(v))return String(v);
      const s=String(v??'No disponible');
      // Keep ad and campaign display names from becoming spreadsheet formulas.
      const safe=/^[\s\x00-\x1f\uFEFF]*[=+@-]|^[\t\r\n]/u.test(s)?"'"+s:s;
      return '"'+safe.replace(/"/g,'""')+'"';
    };
    const format=row=>row.map(cell).join(',');
    return '\uFEFF'+[format(['Desde','Hasta',...columns.map(x=>x[1])]),
      ...report.rows.map(r=>format([report.from,report.to,...columns.map(([key])=>r[key])]))].join('\r\n')+'\r\n';
  }
  return {summarize,reconcile,buildReport,reportColumns,reportCsv};
});
