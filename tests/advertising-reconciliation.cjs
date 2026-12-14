'use strict';
const assert=require('node:assert/strict');
const {reconcile,buildReport,reportCsv}=require('../app-advertising-metrics.js');
const account={organizationId:'org-a',advisorId:'advisor-a',accountId:'101',currency:'MXN',timeZone:'America/Mexico_City'};
const base={account,from:'2026-12-01',to:'2026-12-03',commission:c=>c.amount,isPaid:c=>c.paid,isClosed:c=>c.closed};
const period={from:'2026-12-01',to:'2026-12-01'};
const lead=(id,extra={})=>({id,organizationId:'org-a',asesorId:'advisor-a',metaLead:{
  externalId:id,campaignName:'Duplicated display name',createdTime:'2026-12-01'
},...extra});
const evidence=(id,extra={})=>({externalId:id,organizationId:'org-a',advisorId:'advisor-a',
  accountId:'act_101',campaignId:'201',createdTime:'2026-12-02T04:30:00Z',...extra});
const client=(id,origin,extra={})=>({id,organizationId:'org-a',asesorId:'advisor-a',origenLeadId:origin,
  amount:3000,paid:true,closed:true,...extra});
const day=(extra={})=>({organization_id:'org-a',platform:'meta',account_id:'101',campaign_id:'201',
  report_date:'2026-12-01',spend:'100.50',leads:3,...extra});
const run=opts=>reconcile({...base,...opts});
const reason=(r,kind,id)=>r.review.find(x=>x.kind===kind&&x.id===id)?.reason;

const inputs={
  leads:[lead('paid'),lead('pending'),lead('missing-amount'),lead('archive',{estado:'archivado'}),lead('tracking')],
  providerLeads:[evidence('paid'),evidence('paid'),evidence('pending'),evidence('missing-amount'),evidence('archive'),evidence('tracking',{campaignId:'202'})],
  clients:[client('paid-c','paid'),client('paid-c','paid'),client('pending-c','pending',{paid:false,closed:false,amount:1200}),
    client('unknown-c','missing-amount',{amount:null}),client('no-origin',null,{amount:99000})],
  dailyRows:[day(),day(),day({report_date:'2026-12-02',spend:0,leads:null}),day({campaign_id:'202',spend:50,leads:0}),
    day({account_id:'102',spend:800}),day({organization_id:'org-b',spend:500})]
};
const before=JSON.stringify(inputs);
const ok=run(inputs);
assert.equal(JSON.stringify(inputs),before,'No input mutation');
assert.deepEqual(ok.review,[]);
assert.equal(ok.totals.crmLeads,5);
assert.equal(ok.totals.converted,3);
assert.equal(ok.totals.closed,2);
assert.equal(ok.totals.discarded,1);
assert.equal(ok.totals.followup,1);
assert.equal(ok.totals.collected,3000);
assert.equal(ok.totals.pending,1200);
assert.equal(ok.totals.unknownCommission,1);
assert.equal(ok.totals.spend,150.5);
assert.equal(ok.totals.platformLeads,3);
assert.equal(ok.totals.observedSpendDays,2);
assert.equal(ok.totals.daysWithoutSpend,1);
assert.equal(ok.totals.daysWithUnknownPlatformLeads,1);
assert.equal(ok.totals.conversionRate,60);
assert.equal(ok.byCampaign[1].platformLeads,0);
assert.equal(run({...inputs,...period,campaignId:'201'}).totals.crmLeads,4,'Official timezone determines the capture day');
assert.equal(run({...inputs,from:'2026-12-02',to:'2026-12-02'}).totals.crmLeads,0);
assert.equal(run({dailyRows:[]}).totals.spend,null,'Missing spend cannot be reported as zero');
assert.equal(run({dailyRows:[day({leads:null})]}).totals.platformLeads,null);
assert.equal(run({dailyRows:[day(),day({spend:200})]}).totals.spend,null);
assert.equal(run({dailyRows:[day(),day({spend:200})]}).totals.invalidSpendRows,1);
assert.equal(run({dailyRows:[day({currency:'USD'})]}).totals.invalidSpendRows,1);
assert.equal(run({dailyRows:[day({leads:'1.2'})]}).totals.platformLeads,null);
assert.equal(run({dailyRows:[day({spend:true})]}).totals.spend,null);
assert.throws(()=>run({from:'2026-02-30'}),/reporting dates/);
assert.throws(()=>run({account:{...account,organizationId:null}}),/account scope/);

const uncertain=run({
  leads:[lead('name-only'),lead('no-id',{metaAds:true,metaLead:null,fechaRegistro:base.from}),
    lead('duplicate'),lead('duplicate-other',{metaLead:{externalId:'duplicate',createdTime:base.from}}),
    lead('conflict'),lead('invalid'),lead('crm-conflict'),lead('crm-conflict',{estado:'archivado'}),
    lead('contradictory',{metaLead:{externalId:'contradictory',campaignId:'999',createdTime:base.from}}),
    lead('other-account'),lead('outside-period'),lead('no-client',{estado:'convertido'}),
    lead('two-clients'),lead('conflicting-origin'),lead('duplicate-client'),lead('direct-copy'),
    lead('foreign-org',{organizationId:'org-b'}),lead('foreign-advisor',{asesorId:'advisor-b'})],
  providerLeads:['duplicate','conflict','invalid','crm-conflict','contradictory','no-client','two-clients','conflicting-origin','duplicate-client','direct-copy','foreign-org','foreign-advisor']
    .map(id=>evidence(id)).concat([
      evidence('name-only',{organizationId:'org-b'}),
      evidence('name-only',{advisorId:'advisor-b'}),
      evidence('conflict',{accountId:'102',campaignId:'203'}),
      evidence('invalid',{reportingDate:'2026-02-30'}),
      evidence('other-account',{accountId:'102',campaignId:'203'}),
      evidence('outside-period',{reportingDate:'2026-11-30'})
    ]),
  clients:[client('unverified','name-only'),client('c1','two-clients'),client('c2','two-clients'),
    client('bad-origin','conflicting-origin',{prospectoId:'name-only'}),client('dup','duplicate-client'),client('dup','duplicate-client',{amount:40}),
    client('direct-conflict','direct-copy'),client('direct-conflict',null),
    client('foreign-c','no-client',{asesorId:'advisor-b'}),client('foreign-c2','no-client',{organizationId:'org-b'})],
  dailyRows:[day()]
});
assert.equal(uncertain.totals.crmLeads,5);
assert.equal(uncertain.totals.converted,0);
assert.equal(uncertain.totals.collected,0);
assert.equal(uncertain.totals.pending,0);
assert.equal(reason(uncertain,'prospect','name-only'),'missing_provider_evidence');
assert.equal(reason(uncertain,'prospect','no-id'),'missing_meta_lead_id');
assert.equal(reason(uncertain,'prospect','duplicate'),'duplicate_meta_lead');
assert.equal(reason(uncertain,'prospect','duplicate-other'),'duplicate_meta_lead');
assert.equal(reason(uncertain,'prospect','conflict'),'conflicting_provider_evidence');
assert.equal(reason(uncertain,'prospect','invalid'),'incomplete_provider_evidence');
assert.equal(reason(uncertain,'prospect','crm-conflict'),'conflicting_crm_record');
assert.equal(reason(uncertain,'prospect','contradictory'),'conflicting_campaign_or_account');
assert.equal(reason(uncertain,'prospect','no-client'),'converted_without_client_link');
assert.equal(reason(uncertain,'prospect','two-clients'),'ambiguous_conversion');
assert.equal(reason(uncertain,'client','unverified'),'origin_not_verified');
assert.equal(reason(uncertain,'client','bad-origin'),'conflicting_client_link');
assert.equal(reason(uncertain,'client','dup'),'conflicting_client_link');
assert.equal(reason(uncertain,'client','direct-conflict'),'conflicting_client_link');
for(const excluded of ['other-account','outside-period','foreign-org','foreign-advisor']){
  assert.equal(reason(uncertain,'prospect',excluded),undefined,'Do not surface evidence from out of scope');
}
const incomeInputs={...period,campaignId:'201',leads:[lead('paid'),lead('pending')],providerLeads:[evidence('paid'),evidence('pending')],
  clients:[client('paid-c','paid'),client('pending-c','pending',{paid:false,amount:1200})],dailyRows:[day({spend:1000})]};
const withoutProof=run(incomeInputs);
assert.equal(withoutProof.profitability.afterAds,null,'Do not publish a profit figure before verifying coverage');
const coverage={scope:withoutProof.scope,spendComplete:true,attributionComplete:true,collectionsComplete:true,
  directCostsComplete:true,commissionCurrency:'MXN'};
const profit=run({...incomeInputs,coverage,directCosts:{currency:'MXN',amount:200}});
assert.deepEqual(profit.profitability,{afterAds:2000,advertisingRoiPercent:200,totalKnownCosts:1200,netAfterDirectCosts:1800,blocked:[]});
assert.equal(profit.totals.pending,1200,'Pending commissions are excluded from return');
assert.equal(run({...incomeInputs,coverage}).profitability.netAfterDirectCosts,null,'Unknown operating costs are not zero');
assert.equal(run({...incomeInputs,coverage,directCosts:{currency:'USD',amount:200}}).profitability.totalKnownCosts,null);
assert.equal(run({...incomeInputs,coverage:{...coverage,commissionCurrency:'USD'}}).profitability.afterAds,null);
assert.equal(run({...incomeInputs,coverage:{...coverage,scope:{...coverage.scope,campaignId:'202'}}}).profitability.afterAds,null);
assert.equal(run({...incomeInputs,coverage,dailyRows:[]}).profitability.afterAds,null);
assert.equal(run({...incomeInputs,coverage,leads:[...incomeInputs.leads,lead('unverified')]}).profitability.afterAds,null);
assert.equal(run({...incomeInputs,coverage,dailyRows:[day({spend:0})]}).profitability.advertisingRoiPercent,null);
assert.equal(run({...incomeInputs,coverage,dailyRows:[day({spend:5000})]}).profitability.afterAds,-2000);
// During actual CRM conversion the lead is removed from Prospectos. Its
// saved copy has the acquisition timestamp, not the client's creation date.
const saved=(id,extra={})=>({id,asesorId:'advisor-a',estado:'aprobado',metaLead:{...lead(id).metaLead,accountId:'101',campaignId:'201'},...extra});
const convertedClient=(id,extra={})=>client('client-'+id,id,{fechaRegistro:'2027-02-01',prospectoOrigen:saved(id),...extra});
const convertedInputs={...period,providerLeads:[evidence('moved'),evidence('waiting')],
  clients:[convertedClient('moved'),convertedClient('waiting',{paid:false,amount:1200})],dailyRows:[day({spend:1000})]};
const historical=run(convertedInputs);
assert.deepEqual(historical.review,[]);
assert.equal(historical.totals.crmLeads,2);
assert.equal(historical.totals.converted,2);
assert.equal(historical.totals.followup,0);
assert.equal(historical.totals.collected,3000);
assert.equal(historical.totals.pending,1200);
const historicalCoverage={...coverage,scope:historical.scope};
assert.equal(run({...convertedInputs,coverage:historicalCoverage}).profitability.afterAds,2000);
const overlapping=run({...convertedInputs,leads:[lead('moved',{estado:'convertido'})],
  clients:[...convertedInputs.clients,convertedClient('moved')]});
assert.deepEqual(overlapping,historical,'Matching copies never add an extra lead or commission');
const complementary=run({...convertedInputs,leads:[lead('moved',{metaLead:{campaignId:'201',createdTime:base.from}})]});
assert.deepEqual(complementary,historical,'A compatible copy can provide missing metadata');
for(const metaLead of [
  {externalId:'waiting',createdTime:base.from},
  {...lead('moved').metaLead,campaignId:'999'},
  {...lead('moved').metaLead,accountId:'999'},
  {...lead('moved').metaLead,createdTime:'2026-12-02'}
]){
  const conflicting=run({...convertedInputs,leads:[lead('moved',{metaLead})],coverage:historicalCoverage});
  assert.equal(reason(conflicting,'prospect','moved'),'conflicting_crm_record');
  assert.equal(conflicting.totals.collected,0);
  assert.equal(conflicting.profitability.afterAds,null);
}
const liveNonMeta=run({...convertedInputs,leads:[lead('moved',{metaLead:null,fuente:'referido'})]});
assert.equal(reason(liveNonMeta,'prospect','moved'),'conflicting_crm_record');
const duplicateExternal=run({...convertedInputs,leads:[lead('other-crm-id',{metaLead:lead('moved').metaLead})]});
assert.equal(reason(duplicateExternal,'prospect','moved'),'duplicate_meta_lead');
assert.equal(reason(duplicateExternal,'prospect','other-crm-id'),'duplicate_meta_lead');
const duplicateConversions=run({...convertedInputs,clients:[...convertedInputs.clients,{...convertedClient('moved'),id:'another-client'}]});
assert.equal(reason(duplicateConversions,'prospect','moved'),'ambiguous_conversion');
assert.equal(duplicateConversions.totals.collected,0);
const contradictoryClients=run({...convertedInputs,clients:[...convertedInputs.clients,convertedClient('moved',{prospectoOrigen:null,paid:false})]});
assert.equal(reason(contradictoryClients,'client','client-moved'),'conflicting_client_link');
assert.equal(contradictoryClients.totals.collected,0);
const noEvidence=run({...convertedInputs,providerLeads:[],coverage:historicalCoverage});
assert.equal(reason(noEvidence,'prospect','moved'),'missing_provider_evidence');
assert.equal(noEvidence.totals.converted,0);
assert.equal(noEvidence.profitability.afterAds,null);
for(const extra of [{origenLeadId:null},{prospectoOrigen:saved('wrong')},{prospectoId:'other'},
  {prospectoOrigen:saved('moved',{organizationId:'foreign'})},{prospectoOrigen:saved('moved',{advisor_id:'another'})}]){
  const invalid=run({...convertedInputs,clients:[convertedClient('moved',extra)]});
  assert.equal(reason(invalid,'client','client-moved'),'unverified_conversion_snapshot');
  assert.equal(invalid.totals.crmLeads,0);
  assert.equal(invalid.totals.collected,0);
}
const invalidWithLive=run({...convertedInputs,leads:[lead('moved')],
  clients:[convertedClient('moved',{prospectoOrigen:saved('moved',{asesorId:'advisor-b'})})]});
assert.equal(invalidWithLive.totals.converted,0,'A contradictory embedded scope cannot be ignored when a live row exists');
assert.equal(reason(invalidWithLive,'client','client-moved'),'conflicting_client_link');
const foreign=run({...convertedInputs,clients:[convertedClient('moved',{organizationId:'org-b'}),convertedClient('moved',{asesorId:'advisor-b'})]});
assert.deepEqual(foreign.review,[]);
assert.equal(foreign.totals.crmLeads,0,'An out-of-scope client does not seed its embedded lead');
const outside=run({...convertedInputs,from:'2027-02-01',to:'2027-02-01'});
assert.equal(outside.totals.crmLeads,0,'Conversion date is not the acquisition date');
// The shareable report exposes aggregated conversion, never hidden financial
// data. For ad reports only ad-level spend and exact ad evidence count.
const reportView={organizationId:account.organizationId,advisorId:account.advisorId};
const verifiedScope=(adId,extra={})=>({
  scope:{...historical.scope,campaignId:'201',...(adId?{adId}:{})},
  spendComplete:true,attributionComplete:true,collectionsComplete:true,commissionCurrency:'MXN',...extra
});
const reportInput={
  account,leads:[lead('in-progress',{name:'Secret test prospect'})],
  clients:[convertedClient('moved',{amount:3000,name:'Secret test client'}),convertedClient('waiting',{amount:1200,paid:false}),convertedClient('foreign',{asesorId:'other',amount:999999})],
  providerLeads:[evidence('moved',{adId:'301'}),evidence('waiting',{adId:'302'}),evidence('in-progress',{adId:'301'})],
  dailyRows:[day({spend:1000,campaign_name:'Synthetic Campaign'}),day({ad_id:'301',spend:400,campaign_name:'Synthetic Campaign',ad_name:'=Test "301"'}),
    day({ad_id:'302',spend:600,campaign_name:'Synthetic Campaign',ad_name:'Short video'}),
    day({ad_id:'999',spend:99999,organization_id:'foreign',ad_name:'Foreign ad'})],
  coverages:[verifiedScope('',{directCostsComplete:true,directCosts:{amount:200,currency:'MXN'}}),verifiedScope('301'),verifiedScope('302')],
  commission:c=>c.amount,isPaid:c=>c.paid===true
};
const reportOptions={...period,snapshot:reportInput,view:reportView};
const share=buildReport({...reportOptions,snapshot:{...reportInput,commission:()=>{throw Error('must not read amounts for conversion-only');}}});
assert.equal(share.rows.length,2);
const [adOne,adTwo]=share.rows;
assert.deepEqual([adOne.investment,adOne.crmLeads,adOne.converted,adOne.conversionRate,adOne.costPerClient],[400,2,1,50,400]);
assert.deepEqual([adTwo.investment,adTwo.crmLeads,adTwo.converted,adTwo.conversionRate,adTwo.costPerClient],[600,1,1,100,600]);
for(const field of ['collected','pending','afterAds','advertisingRoiPercent','netAfterDirectCosts','totalKnownCosts']){
  assert.equal(Object.hasOwn(adOne,field),false,'Financial field cannot exist in a basic report');
}
const csv=reportCsv(share);
assert.match(csv,/Clientes generados/);
assert.match(csv,/"'=Test ""301"""/,'A campaign or ad label cannot inject a formula');
assert.doesNotMatch(csv,/Comisiones|Ganancia|Secret test|Foreign ad|99999|prospect-moved/);
const financeReport=buildReport({...reportOptions,group:'campaign',includeFinances:true});
assert.equal(financeReport.rows.length,1);
assert.deepEqual(financeReport.rows[0],{
  campaign:'Synthetic Campaign',investment:1000,platformLeads:3,crmLeads:3,converted:2,conversionRate:66.67,
  costPerClient:500,attribution:'Verificada',collected:3000,pending:1200,afterAds:2000,advertisingRoiPercent:200,
  totalKnownCosts:1200,netAfterDirectCosts:1800
});
assert.match(reportCsv(financeReport),/Comisiones pendientes \(no son ganancia\)/);
const adFinance=buildReport({...reportOptions,includeFinances:true});
assert.equal(adFinance.rows[0].afterAds,2600);
assert.equal(adFinance.rows[0].netAfterDirectCosts,null,'Do not spread campaign-level direct costs across ads');
assert.equal(adFinance.rows[1].pending,1200);
assert.equal(adFinance.rows[1].collected,0);
assert.equal(adFinance.rows[1].afterAds,-600,'With verified coverage, pending does not offset sunk ad spend');
const noAdSpend=buildReport({...reportOptions,snapshot:{...reportInput,dailyRows:[reportInput.dailyRows[0]]},includeFinances:true});
assert.equal(noAdSpend.rows.length,2);
assert.equal(noAdSpend.rows[0].investment,null,'Do not allocate campaign spend to an ad');
assert.equal(noAdSpend.rows[0].afterAds,null);
const adWithConflict=buildReport({...reportOptions,snapshot:{...reportInput,providerLeads:[...reportInput.providerLeads,evidence('moved',{adId:'301',accountId:'222'})]},includeFinances:true});
assert.equal(adWithConflict.rows[0].collected,null,'Conflicting evidence from another account blocks attribution');
assert.equal(adWithConflict.rows[0].conversionRate,null);
const noAdId=buildReport({...reportOptions,snapshot:{...reportInput,providerLeads:[evidence('moved'),...reportInput.providerLeads.slice(1)]},includeFinances:true});
assert.equal(noAdId.rows[0].collected,null,'Campaign-only evidence is not proof of an ad conversion');
assert.equal(buildReport({...reportOptions,view:{...reportView,advisorId:'stranger'}}),null);
assert.equal(buildReport({...reportOptions,view:{...reportView,organizationId:'stranger'}}),null);
// Until an authorized source is connected, Finance must not expose
// old provisional revenue or replace the unavailable values with zero.
const {JSDOM}=require('jsdom');
const fs=require('node:fs'), path=require('node:path');
const dom=new JSDOM('<main></main>',{runScripts:'outside-only'});
try{
  const w=dom.window;
  const root=w.document.querySelector('main');
  const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
  w.eval(read('app-advertising-metrics.js'));
  w.sesionActiva={id:'advisor-a',organizationId:'org-a'};
  w.leadsVistaActual=()=>[lead('paid')];
  w.clientesVistaActual=()=>[client('paid-c','paid')];
  let reportSource;
  w.renderPage=name=>{assert.equal(name,'rendimiento');root.innerHTML=w.renderAdvertisingPerformance(reportSource);};
  w.eval(read('app-advertising-performance.js'));
  w.cyaAdvertisingFilter('to',base.to);
  w.cyaAdvertisingFilter('from',base.from);
  w.cyaAdvertisingTab('Finanzas');
  assert.match(root.textContent,/Inversión verificadaNo disponible/);
  assert.match(root.textContent,/Comisiones cobradas atribuidasNo disponible/);
  assert.match(root.textContent,/Retorno publicitarioNo disponible/);
  assert.doesNotMatch(root.textContent,/3,000|\$0[.,]00/);
  w.cyaAdvertisingTab('Reportes');
  assert.match(root.textContent,/Inversión, leads y conversión/);
  assert.match(root.textContent,/Incluir ganancias y comisiones/);
  assert.equal(root.querySelector('button[onclick="cyaAdvertisingDownload()"]').disabled,true);
  assert.equal(w.cyaAdvertisingDownload(),false);
  reportSource=reportInput;
  w.cyaAdvertisingFilter('to',period.to);
  let downloaded;
  w.Blob=class{constructor(parts){downloaded=parts[0];}};
  w.URL.createObjectURL=()=> 'blob:report';
  w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){assert.match(this.download,/rendimiento/);};
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.doesNotMatch(downloaded,/Comisiones|Ganancia|Secret test/);
  assert.match(root.textContent,/Costo por cliente/);
  w.cyaAdvertisingReportOption('group','campaign');
  w.cyaAdvertisingReportOption('mode','finance');
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(downloaded,/Ganancia neta después de costos directos/);
  assert.match(downloaded,/1800/);
  w.sesionActiva={id:'someone-else',organizationId:'org-a'};
  assert.equal(w.cyaAdvertisingDownload(),false,'Switching viewers invalidates an existing report');
  w.sesionActiva={id:'advisor-a',organizationId:'org-a'};
  w.cyaAdvertisingTab('Finanzas');
  assert.match(root.textContent,/Ganancias reales/);
  assert.match(root.textContent,/Las comisiones pendientes no son ganancia/);
}finally{dom.window.close();}
console.log('PASS: provider-ID attribution, CRM links, collected/pending separation, timezone, coverage, unresolved cases and verified advertising ROI');
