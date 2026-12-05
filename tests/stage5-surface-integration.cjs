'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const code=f=>fs.readFileSync(f,'utf8');
async function test(){
 const dom=new JSDOM(code('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''),{
   url:'https://crm.example.invalid/',runScripts:'dangerously',pretendToBeVisual:true});
 const w=dom.window,d=w.document,run=s=>vm.runInContext(s,dom.getInternalVMContext());
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLElement.prototype.scrollTo=function(){};w.scrollTo=()=>{};
 w.Chart=function(){this.destroy=()=>{};};
 w.__cyaRecoveredCRMRefinementsInstalled=true;
 try{
  for(const f of ['01','02a','02b','03','04','05','06','07'])run(code('app-core-'+f+'.js').replace('\ninitResponsiveShell();','\n'));
  run(code('tests/fixtures.js').replace('__ROLE__','admin').replace("actualizarSidebarSesion();updateRolUI();navigate('clientes');",''));
  for(const f of ['app-workflow.js','app-prospect-workflow.js','app-contract-word.js','app-operations.js','app-client-financial-record.js'])run(code(f));
  run(`
   supabaseClient.rpc=async()=>({data:true});
   var syncVersions={clients:{stage5:'v1'}},syncFlight=null,syncDiff=()=>[];
   cloudSyncNow=async()=>true;
   const fixtureFinancial={id:'stage5',nombre:'Expediente financiero sintético',telefono:'0000000000',
     servicio:'retiro_desempleo',etapa:'solicitud_realizada',asesorId:sesionActiva.id,fechaRegistro:'2026-04-02',
     montoAfore:31000,montoRetiro:31000,honorarios:0,honorariosCalc:9999,
     comision:2400,comisionManual:true,comisionCalc:1234,maximoReferencia:36500,
     fechaRetiroEstimada:'2026-12-21',estadoPago:'Pendiente'};
   store.clientes=[fixtureFinancial];vistaActual='director';
  `);
  await run("window.CyaClientFinancialRecord.load()");
  run("navigate('finanzas')");
  const finder=d.querySelector('#main-content [data-cya-financial-finder]');
  const link=finder?.querySelector('[data-cya-financial-record]');
  assert.equal(link?.dataset.cyaFinancialRecord,'stage5','Edit entry exists directly inside Finance');
  const query=finder.querySelector('[data-cya-financial-query]');
  query.value='SINTETICO';query.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(link.parentElement.hidden,false);
  query.value='no coincide';query.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(link.parentElement.hidden,true);
  run("openPerfil('stage5')");
  assert.equal(d.querySelector('#fin-hon-stage5').value,'0','Manual zero is rendered, not replaced with $9,999');
  assert.equal(d.querySelector('#fin-hon-stage5').readOnly,true);
  assert.match(d.querySelector('#pd-finanzas').textContent,/Máximo de referencia/);
  assert.equal(d.querySelector('#pd-finanzas [data-cya-financial-record]').dataset.cyaFinancialRecord,'stage5');
  d.querySelector('#fin-hon-stage5').value='8888';
  await run("guardarFinanzas('stage5')");
  assert.equal(run("fixtureFinancial.honorarios"),0,'Metadata save never copies a stale form amount');
  run("navigate('contratos'); selectedClienteId='stage5'; onContratoClienteChange()");
  assert.equal(d.querySelector('#ct-monto').value,'31000');
  assert.equal(d.querySelector('#ct-honorarios').value,'0');
  run("fixtureFinancial.estadoPago='Cobrado';openPerfil('stage5')");
  assert.equal(d.querySelector('#pd-finanzas [data-cya-financial-record]'),null);
  assert.equal(d.querySelector('#fin-estado-stage5').disabled,true);
  console.log('PASS stage 5 native surfaces: Finance, client comparison, new contract values and immutable paid controls');
 }finally{dom.window.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
