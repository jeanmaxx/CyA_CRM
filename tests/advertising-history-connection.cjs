'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {JSDOM}=require('jsdom');
const history=require('../app-advertising-history.js');
const repo=join(__dirname,'..');
const view=(u)=>({advisorId:u.uid,organizationId:u.org});
const period={from:'2026-12-01',to:'2026-12-01'};
const adsControlled='/rest/v1/';
const response=(data,status=200,count=data?.length)=>({status,body:data,count});
const source=(name)=>readFileSync(join(repo,name),'utf8');

// A minimal PostgREST query-builder transport for tests. The real Auth/REST
// harness uses this same path with signed sessions, exact counts and GET only.
function makeClient(user,transport,calls){
 return {
  auth:{getUser:async()=>{const result=await transport(user,'/auth/v1/user');return result.status===200?
   {data:{user:result.body},error:null}:{data:null,error:true};}},
  from(table){
   const q=new URLSearchParams();const order=[];
   let start=0,end=199;
   const chain={
    select(fields,options){assert.equal(options.count,'exact');q.set('select',fields);return chain;},
    eq(k,v){q.set(k,'eq.'+v);return chain;},gte(k,v){q.append(k,'gte.'+v);return chain;},lte(k,v){q.append(k,'lte.'+v);return chain;},
    order(k){order.push(k);return chain;},range(a,b){start=a;end=b;return chain;},
    abortSignal(){return chain;},
    then(resolve,reject){
     q.set('order',order.join(','));q.set('offset',String(start));q.set('limit',String(end-start+1));
     const route=adsControlled+table+'?'+q.toString();
     calls.push({uid:user.uid,route});
     return transport(user,route).then(result=>resolve(result.status===200||result.status===206?
      {data:result.body,count:result.count,error:null}:{data:null,count:null,error:true}),reject);
    }
   };
   return chain;
  }
 };
}
const waitFor=async condition=>{
 const end=Date.now()+5000;
 while(!condition()){
  if(Date.now()>end)throw Error('Report did not settle');
  await new Promise(resolve=>setTimeout(resolve,10));
 }
};
async function runConnectedUi({advisorA:A,advisorB:B,transport}){
 const calls=[];
 const wdoc=new JSDOM('<main id="root"></main>',{url:'http://127.0.0.1:8000/app/',runScripts:'outside-only'});
 const w=wdoc.window, el=w.document.getElementById('root');
 let actual=A,downloaded=null;
 try{
  w.CA_CLOUD_CONFIG={advertisingSandbox:true};
  w.sesionActiva={id:A.uid,organizationId:A.org};
  w.leadsVistaActual=()=>[];w.clientesVistaActual=()=>[];
  for(const script of ['app-advertising-metrics.js','app-advertising-history.js','app-advertising-performance.js'])w.eval(source(script));
  w.renderPage=()=>{el.innerHTML=w.renderAdvertisingPerformance();};
  w.Blob=class{constructor(parts){downloaded=parts[0];}};
  w.URL.createObjectURL=()=> 'blob:connected';
  w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){assert.match(this.download,/rendimiento/);};
  const setup=(u,proof)=>w.cyaAdvertisingConfigureSandbox(makeClient(u,transport,calls),proof);
  assert.equal(setup(A),true);
  w.cyaAdvertisingFilter('from',period.from);
  w.cyaAdvertisingFilter('to',period.to);
  w.cyaAdvertisingTab('Reportes');
  await waitFor(()=>/solo tiene cifras por campaña/.test(el.textContent));
  assert.equal(w.cyaAdvertisingDownload(),false,'No ad report is generated from campaign-level spend');
  w.cyaAdvertisingReportOption('group','campaign');
  await waitFor(()=>/Registrada; cobertura no certificada/.test(el.textContent));
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(downloaded,/"Synthetic campaign",1000,/);
  assert.doesNotMatch(downloaded,/Ganancia|Comisiones|1200|3000/);
  w.cyaAdvertisingReportOption('mode','finance');
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(downloaded,/Ganancia neta/);
  assert.match(downloaded,/"No disponible"/);
  assert.doesNotMatch(downloaded,/1200|3000/);
  const proof=async({scope})=>{
   assert.equal(scope.advisorId,actual.uid);
   if(actual!==A)return null;
   const target={organizationId:scope.organizationId,advisorId:scope.advisorId};
   return {scope,adRows:[{...target,accountId:scope.accountId,campaignId:'201',adId:'301',
      date:period.from,currency:'MXN',spend:1000,leads:2,campaignName:'Synthetic campaign',adName:'Synthetic ad'}],
    providerLeads:['demo-collected','demo-pending'].map(externalId=>({...target,externalId,accountId:scope.accountId,
      campaignId:'201',adId:'301',reportingDate:period.from})),
    clients:[['demo-collected',3000,true],['demo-pending',1200,false]].map(([externalId,amount,paid])=>({
      ...target,id:'client-'+externalId,origenLeadId:'origin-'+externalId,amount,paid,
      name:'Do not include this customer',prospectoOrigen:{id:'origin-'+externalId,metaLead:{externalId,createdTime:period.from}}
    })),
    coverages:['','301'].map(adId=>({scope:{...scope,campaignId:'201',...(adId?{adId}:{})},commissionCurrency:'MXN',
      spendComplete:true,attributionComplete:true,collectionsComplete:true})),
    commission:c=>c.amount,isPaid:c=>c.paid===true
   };
  };
  assert.equal(setup(A,proof),true);
  w.renderPage();
  await waitFor(()=>/Verificada/.test(el.textContent)&&/Comisiones cobradas/.test(el.textContent)&&!/Consultando histórico/.test(el.textContent));
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(downloaded,/,3000,1200,2000,200,/);
  assert.doesNotMatch(downloaded,/Ganancia.*Do not include|Do not include|demo-collected/);
  w.cyaAdvertisingReportOption('group','ad');
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(downloaded,/"Synthetic ad",1000,"Verificada",2,2,2,100,500/);
  w.cyaAdvertisingReportOption('mode','conversion');
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.doesNotMatch(downloaded,/Ganancia|Comisiones|3000|1200|2000/);
  assert.equal(w.cyaAdvertisingPresentation(true),true);
  assert(el.querySelector('[data-advertising-presentation]'),'Report has a presentation mode');
  assert.doesNotMatch(el.textContent,/Comisiones cobradas|Exportar CSV|Synthetic client/);
  assert.equal(w.cyaAdvertisingPresentation(false),true);
  assert.match(el.textContent,/Exportar CSV/);
  w.cyaAdvertisingTab('Finanzas');
  assert.match(el.textContent,/Ganancias reales/);
  assert.match(el.textContent,/pendientes no son ganancia/);
  w.cyaAdvertisingTab('Reportes');
  w.cyaAdvertisingReportOption('group','campaign');
  w.sesionActiva={id:B.uid,organizationId:B.org};actual=B;
  assert.equal(w.cyaAdvertisingDownload(),false,'A prior export cannot be triggered by another session');
  assert.equal(setup(B,proof),true);
  w.renderPage();
  await waitFor(()=>/Registrada; cobertura no certificada/.test(el.textContent));
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(downloaded,/,200,/);
  assert.doesNotMatch(downloaded,/,1000,|Synthetic ad|3000|1200/);
  w.cyaAdvertisingForget();w.sesionActiva=null;
  assert.equal(w.cyaAdvertisingDownload(),false);
  assert.doesNotMatch(el.textContent,/Synthetic campaign|200/);
  for(const a of calls){
   const u=a.uid===A.uid?A:B;
   const params=new URL(a.route,'http://localhost').searchParams;
   assert.equal(params.get('organization_id'),'eq.'+u.org);
   if(a.route.includes('advertising_accounts'))assert.equal(params.get('advisor_id'),'eq.'+u.uid);
   else{
    assert.equal(params.get('account_id'),'eq.'+u.acc);
    assert.equal(params.get('report_date'),'gte.'+period.from);
    assert.deepEqual(params.getAll('report_date'),['gte.'+period.from,'lte.'+period.to]);
   }
  }
 }finally{w.close();}
}
async function runStoredUi({advisorA:A,advisorB:B,transport}){
 const dom=new JSDOM('<main id="root"></main>',{url:'http://127.0.0.1:8000/app/',runScripts:'outside-only'});
 const w=dom.window,el=w.document.getElementById('root');
 const put=u=>{w.sesionActiva={id:u.uid,organizationId:u.org}};
 let exported;
 try{
  w.CA_CLOUD_CONFIG={advertisingSandbox:true,advertisingStoredEvidence:true};
  put(A);
  w.leadsVistaActual=()=>[];w.clientesVistaActual=()=>[];
  for(const file of ['app-advertising-metrics.js','app-advertising-history.js','app-advertising-performance.js'])w.eval(source(file));
  w.renderPage=()=>{el.innerHTML=w.renderAdvertisingPerformance();};
  w.Blob=class{constructor(parts){exported=parts[0];}};
  w.URL.createObjectURL=()=> 'blob:stored';
  w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){assert.match(this.download,/rendimiento-ad/);};
  const ownData=()=>({
   leads:[{id:'kept-record',asesorId:A.uid,nombre:'Private person',metaLead:{externalId:'l:9012345678901235',createdTime:'2026-12-01'}}],
   clients:[
    {id:'converted-record',asesorId:A.uid,origenLeadId:'gone-record',archivado:true,comision:999998,estadoPago:'Pagado',
     prospectoOrigen:{id:'gone-record',asesorId:A.uid,metaLead:{externalId:'l:9012345678901234',createdTime:'2026-12-01'}}},
    {id:'foreign-record',asesorId:B.uid,origenLeadId:'made-up',prospectoOrigen:{id:'made-up',metaLead:{externalId:'l:9012345678901234'}}}
   ]
  });
  assert.equal(w.cyaAdvertisingConfigureSandbox(makeClient(A,transport,[]),async()=>{throw Error('Persisted path cannot replace source');},ownData),true);
  w.cyaAdvertisingFilter('from',period.from);
  w.cyaAdvertisingFilter('to',period.to);
  w.cyaAdvertisingTab('Reportes');
  await waitFor(()=>/Synthetic imported ad/.test(el.textContent));
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(exported,/"Synthetic imported ad",350,"Registrada; cobertura no certificada",2,2,1,"No disponible",1,/);
  assert.match(exported,/Clientes atendidos/);
  assert.doesNotMatch(exported,/901234567|Private person|999998|Comisiones/);
  w.cyaAdvertisingReportOption('mode','finance');
  assert.equal(w.cyaAdvertisingDownload(),true);
  assert.match(exported,/Comisiones cobradas/);
  assert.doesNotMatch(exported,/999998|Private person/,'Stored evidence does not certify paid amounts');
  put(B);
  assert.equal(w.cyaAdvertisingDownload(),false);
  assert.equal(w.cyaAdvertisingConfigureSandbox(makeClient(B,transport,[]),null,ownData),true);
  w.renderPage();
  await waitFor(()=>/solo tiene cifras por campaña/.test(el.textContent));
  assert.doesNotMatch(el.textContent,/Synthetic imported ad/);
  assert.equal(w.cyaAdvertisingDownload(),false);
 }finally{w.close();}
}

function rowAccount(u){return {organization_id:u.org,advisor_id:u.uid,platform:'meta',account_id:u.acc,currency:'MXN',reporting_timezone:'America/Mexico_City'};}
function rowDay(u,spend){return {organization_id:u.org,platform:'meta',account_id:u.acc,campaign_id:'201',report_date:period.from,campaign_name:'Synthetic campaign',spend,leads:2,source:'windsor'};}
async function test(){
 const A={uid:'advisor-a',org:'org-a',acc:'101'},B={uid:'advisor-b',org:'org-a',acc:'102'};
 const transport=async(u,route)=>{
  if(route==='/auth/v1/user')return response({id:u.uid},200,0);
  if(route.includes('advertising_accounts'))return response([rowAccount(u)]);
  return response([rowDay(u,u===A?1000:200)]);
 };
 await runConnectedUi({advisorA:A,advisorB:B,transport});
 const importedAd={...rowDay(A,350),ad_id:'301',ad_name:'Synthetic imported ad'};
 const storedTransport=async(u,route)=>{
  if(route.includes('advertising_ad_daily'))return response(u===A?[importedAd]:[]);
  if(route.includes('advertising_meta_evidence'))return response(u===A?['9012345678901234','9012345678901235'].map(external_lead_id=>({
    organization_id:A.org,platform:'meta',account_id:A.acc,campaign_id:'201',report_date:period.from,ad_id:'301',external_lead_id
  })):[]);
  return transport(u,route);
 };
 await runStoredUi({advisorA:A,advisorB:B,transport:storedTransport});
 const calls=[];
 const client=makeClient(A,transport,calls), options={client,view:view(A),...period};
 await assert.rejects(history.load({...options,view:view(B)}),{code:'sign_in'});
 await assert.rejects(history.load({...options,from:'2026-02-30'}),{code:'invalid_period'});
 assert.equal((await history.load({...options,accountId:'102'})).snapshot,null,'No fallback to another explicitly selected account');
 await assert.rejects(history.load({...options,client:makeClient(A,async(u,path)=>path.includes('campaign_daily')?response([rowDay(B,200)]):transport(u,path),[])}),{code:'history_scope'});
 await assert.rejects(history.load({...options,client:makeClient(A,async(u,path)=>path.includes('campaign_daily')?response([rowDay(A,1000)],200,2):transport(u,path),[])}),{code:'history_incomplete'});
 await assert.rejects(history.load({...options,readVerifiedProof:async({scope})=>({scope:{...scope,advisorId:B.uid}})}),{code:'proof_scope'});
 const excessive=makeClient(A,async(u,path)=>path.includes('advertising_ad_daily')?
  response([{...importedAd,spend:1001}]):storedTransport(u,path),[]);
 await assert.rejects(history.load({...options,client:excessive,readStoredProof:true}),{code:'history_changed'});
 const emptyProof=makeClient(A,async(u,path)=>path.includes('advertising_ad_daily')?response([]):storedTransport(u,path),[]);
 await assert.rejects(history.load({...options,client:emptyProof,readStoredProof:true}),{code:'proof_scope'});
 const stop=new AbortController();stop.abort();
 await assert.rejects(history.load({...options,signal:stop.signal}),{code:'aborted'});
 assert(history.isLoopback('127.0.0.1'));assert(!history.isLoopback('test.example.com'));
 const remote=new JSDOM('',{url:'https://example.org/app/',runScripts:'outside-only'});
 try{
  const w=remote.window; w.CA_CLOUD_CONFIG={advertisingSandbox:true};
  w.eval(source('app-advertising-history.js'));w.eval(source('app-advertising-performance.js'));
  assert.equal(w.cyaAdvertisingConfigureSandbox(client),false,'The test connector cannot be activated on a hosted CRM');
 }finally{remote.window.close();}
 const hosted=new JSDOM('<button data-page="rendimiento" style="display:none"></button><main></main>',{url:'https://example.org/app/',runScripts:'outside-only'});
 try{
  const w=hosted.window, main=w.document.querySelector('main'), nav=w.document.querySelector('button');
  w.leadsVistaActual=()=>[];w.clientesVistaActual=()=>[];
  for(const file of ['app-advertising-metrics.js','app-advertising-history.js','app-advertising-performance.js'])w.eval(source(file));
  w.renderPage=()=>{main.innerHTML=w.renderAdvertisingPerformance();};
  const activeTransport=async(u,path)=>{
   if(path.includes('advertising_report_pilot'))return response(u===A?[{...rowAccount(A),period_from:period.from,period_to:period.to}]:[]);
   return storedTransport(u,path);
  };
  w.sesionActiva={id:B.uid,organizationId:B.org};
  assert.equal(await w.cyaAdvertisingCheckPilot(makeClient(B,activeTransport,[])),false);
  assert.equal(nav.style.display,'none');
  assert.match(w.renderAdvertisingPerformance(),/no está habilitado/);
  w.sesionActiva={id:A.uid,organizationId:A.org};
  assert.equal(await w.cyaAdvertisingCheckPilot(makeClient(A,activeTransport,[])),true);
  assert.equal(nav.style.display,'');
  assert(w.document.body.hasAttribute('data-cya-advertising-pilot'));
  w.store={leads:[{id:'synthetic',asesorId:A.uid,metaLead:{externalId:'9012345678901235',createdTime:period.from}}],clientes:[]};
  w.cyaAdvertisingTab('Campañas');
  await waitFor(()=>/Synthetic campaign/.test(main.textContent)&&/Registrada/.test(main.textContent));
  assert.match(main.textContent,/Piloto/);
  w.cyaAdvertisingFilter('from','2026-11-30');
  assert.equal(main.querySelector('input[type=date]').value,period.from,'Outside date cannot expand authorization');
  w.cyaAdvertisingForget();
  assert.equal(nav.style.display,'none');
  assert.equal(w.cyaAdvertisingDownload(),false);
 }finally{hosted.window.close();}
 console.log('PASS: private-history connection, scope, unverified and verified exports, logout, and loopback-only gate');
}
module.exports={runConnectedUi,runStoredUi};
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1;});
