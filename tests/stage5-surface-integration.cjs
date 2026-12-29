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
  run(code('tests/fixtures.js').replace("const CA_ORG_ID='test-org'","let CA_ORG_ID='test-org'").replace('__ROLE__','admin').replace("actualizarSidebarSesion();updateRolUI();navigate('clientes');",''));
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
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.confirm=()=>true;
  run(`
   var syncBaseline={clients:{stage5:{id:'stage5'}}};
   var cloudClientRows=()=>store.clientes.map(c=>({id:c.id,payload:c}));
   var cloudCleanObject=value=>JSON.parse(JSON.stringify(value));
   var rpcWrites=[];
   var rejectWrite=false;
   supabaseClient.rpc=async(name,args)=>{
     if(name==='crm_financial_record_enabled')return {data:true};
     rpcWrites.push(args);
     if(rejectWrite)return {error:{message:'El expediente cambió. Recarga antes de confirmar.'}};
     const c=store.clientes.find(item=>item.id===args.p_id);
     const payload={...c,...args.p_changes,montoAfore:args.p_changes.montoRetiro??c.montoAfore,
       finanzasConfiguradas:true,historial:[...(c.historial||[]),{origen:'registro_financiero',finanzas:{nuevo:args.p_changes}}]};
     return {data:{id:args.p_id,updated_at:'v2',changed:true,payload}};
   };
   sesionActiva.rol='asesor';
   fixtureFinancial.historialContratos=[{id:'immutable',campos:{HONORARIOS:'$1,000.00'}}];
   privateContractTemplate={content_base64:'fixture'};
   navigate('contratos'); seleccionarClienteAuto('stage5','Expediente financiero sintético');
  `);
  const retirement=d.querySelector('#ct-monto'),fee=d.querySelector('#ct-honorarios');
  assert.equal(retirement.readOnly,false);assert.equal(fee.readOnly,false);
  retirement.value='29800.50';retirement.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(d.querySelector('#ct-word-saldo'),null,'Withdrawal appears once');
  fee.value='7200';fee.dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(d.querySelector('#ct-pagare-monto').value,'12200.00');
  assert.equal(run("rpcWrites.length"),0,'Typing is a draft, not a write');
  await run("generarContrato()");
  const contractDialog=d.querySelector('dialog');
  assert.equal(contractDialog.querySelector('[data-financial-key=montoRetiro]').value,'29800.5');
  assert.equal(contractDialog.querySelector('[data-reason]').value,'','Manual changes still request a reason');
  assert.equal(contractDialog.querySelector('[data-financial-key=honorarios]').value,'7200');
  assert.equal(run("wordContractCurrent"),null,'Unsaved changes cannot be emitted as a contract');
  contractDialog.querySelector('[data-reason]').value='Honorarios y retiro confirmados con el cliente';
  run("rejectWrite=true");
  contractDialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await new Promise(r=>w.setTimeout(r,0));
  assert.match(contractDialog.textContent,/El expediente cambió/);
  assert.equal(run("fixtureFinancial.honorarios"),0);
  assert.equal(fee.value,'7200','A failed save keeps the draft');
  run("rejectWrite=false");
  contractDialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await new Promise(r=>w.setTimeout(r,0));
  assert.equal(d.querySelector('dialog'),null,'Saving does not reload the contract form');
  assert.equal(retirement.value,'29800.5');assert.equal(fee.value,'7200');
  assert.equal(run("JSON.stringify(rpcWrites.at(-1).p_changes)"),'{"montoRetiro":29800.5,"honorarios":7200}');
  assert.equal(run("rpcWrites.at(-1).p_expected"),'v1');
  assert.equal(run("syncVersions.clients.stage5"),'v2');
  assert.equal(run("syncBaseline.clients.stage5.payload.honorarios"),7200);
  assert.equal(run("store.clientes[0].montoAfore"),29800.5);
  assert.equal(run("store.clientes[0].estadoPago"),'Pendiente');
  assert.equal(run("store.clientes[0].comision"),2400);
  assert.equal(run("store.clientes[0].historialContratos[0].campos.HONORARIOS"),'$1,000.00');
  run("seleccionarClienteAuto('stage5','Expediente financiero sintético')");
  assert.equal(d.querySelector('#ct-honorarios').value,'7200');
  run("store.clientes[0].estadoPago='Cobrado'; seleccionarClienteAuto('stage5','Expediente financiero sintético')");
  assert.equal(d.querySelector('#ct-monto').readOnly,true);
  assert.equal(d.querySelector('#ct-honorarios').readOnly,true);
  assert.equal(d.querySelector('#ct-contract-financial button'),null);
  run("store.clientes[0].estadoPago='Pendiente'; store.clientes[0].asesorId='someone-else'; seleccionarClienteAuto('stage5','Expediente financiero sintético')");
  assert.equal(d.querySelector('#ct-honorarios').readOnly,true,'An advisor cannot edit someone else’s amounts');
  run("sesionActiva.rol='admin'; seleccionarClienteAuto('stage5','Expediente financiero sintético')");
  assert.equal(d.querySelector('#ct-honorarios').readOnly,false,'Operational administration can edit an authorized unpaid client');
  run("store.clientes[0].asesorId=sesionActiva.id; store.clientes[0].estadoPago='Cobrado';openPerfil('stage5')");
  assert.equal(d.querySelector('#pd-finanzas [data-cya-financial-record]'),null);
  assert.equal(d.querySelector('#fin-estado-stage5').disabled,true);
  // The rollout belongs only to CyA and uses creation time in Querétaro, not the document date.
  run(`
    CA_ORG_ID='ca000000-0000-4000-8000-000000000001';
    const baseRateFixture={servicio:'retiro_desempleo'};
  `);
  assert.equal(run("cyaContractDecemberRate(baseRateFixture,new Date('2026-12-18T05:59:59Z'))"),null);
  assert.equal(run("cyaContractDecemberRate(baseRateFixture,new Date('2026-12-18T06:00:00Z')).withdrawal"),37200);
  assert.equal(run("cyaContractDecemberRate({...baseRateFixture,fechaFirmaContrato:'2026-12-17'},new Date('2026-12-22'))"),null);
  assert.equal(run("cyaContractDecemberRate({...baseRateFixture,historialContratos:[{id:'issued'}]},new Date('2026-12-22'))"),null);
  assert.equal(run("cyaContractDecemberRate({servicio:'pension_imss'},new Date('2026-12-22'))"),null);
  run("CA_ORG_ID='test-org'");
  assert.equal(run("cyaContractDecemberRate(baseRateFixture,new Date('2026-12-22'))"),null);
  run(`
    CA_ORG_ID='ca000000-0000-4000-8000-000000000001';
    const NativeTestDate=Date;
    Date=class extends NativeTestDate {
       constructor(...args){super(...(args.length?args:['2026-12-18T06:00:00Z']));}
    };
    const decemberClient={...baseRateFixture,id:'december',nombre:'Persona ficticia nueva',
      asesorId:'otro-asesor',colaboradorId:'collaborator',etapa:'contrato'};
    store.clientes.push(decemberClient);
    syncVersions.clients.december='vDec';syncBaseline.clients.december={id:'december'};
    sesionActiva.rol='admin';
  `);
  await run("window.CyaClientFinancialRecord.load()");
  run("navigate('contratos'); seleccionarClienteAuto('december','Persona ficticia nueva'); setVal('ct-fecha','17/12/2026')");
  assert.equal(d.querySelector('#ct-monto').value,'37200');
  assert.equal(d.querySelector('#ct-honorarios').value,'10000');
  assert.equal(d.querySelector('#ct-pagare-monto').value,'15000.00');
  assert.equal(run("JSON.stringify(cyaContractFinancialDraft().draft)"),
    '{"montoRetiro":37200,"honorarios":10000,"comision":4000,"colPct":50}');
  assert.equal(run("rpcWrites.length"),2,'Prefill never writes to CRM');
  run("decemberClient.colaboradorId=null");
  assert.equal(run("JSON.stringify(cyaContractFinancialDraft().draft)"),
    '{"montoRetiro":37200,"honorarios":10000,"comision":4000}');
  run("decemberClient.colaboradorId='collaborator'; decemberClient.colPct=0");
  assert.equal(run("Object.hasOwn(cyaContractFinancialDraft().draft,'colPct')"),false);
  run("delete decemberClient.colPct; decemberClient.colComision=1200");
  assert.equal(run("Object.hasOwn(cyaContractFinancialDraft().draft,'comision')"),false,'Old flat split is kept');
  run("delete decemberClient.colComision; decemberClient.comision=4800");
  assert.equal(run("Object.hasOwn(cyaContractFinancialDraft().draft,'comision')"),false,'Saved commission is kept');
  run("delete decemberClient.comision; cyaContractSaveAmounts()");
  const decDialog=d.querySelector('dialog');
  assert.equal(decDialog.querySelector('[data-financial-key=comision]').value,'4000');
  assert.equal(decDialog.querySelector('[data-financial-key=colPct]').value,'50');
  decDialog.querySelector('[data-financial-key=comision]').value='4200';
  decDialog.querySelector('[data-financial-key=colPct]').value='45';
  decDialog.querySelector('[data-reason]').value='Ajuste manual aprobado para el contrato';
  decDialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await new Promise(r=>w.setTimeout(r,0));
  assert.equal(d.querySelector('dialog'),null);
  assert.equal(run("JSON.stringify(rpcWrites.at(-1).p_changes)"),
    '{"montoRetiro":37200,"honorarios":10000,"comision":4200,"colPct":45}');
  assert.equal(run("store.clientes.find(c=>c.id==='december').estadoPago"),undefined);
  assert.equal(run("Object.keys(cyaContractFinancialDraft().draft).length"),0);
  // Regression: a lead converted before the deployment is already in Clients,
  // with the old automatic reference and commission but has no issued contract.
  run(`
    const recontactClient={...baseRateFixture,id:'recontact-old',nombre:'Primer contrato de prueba',
      asesorId:sesionActiva.id,colaboradorId:'collaborator',etapa:'generando_contrato',
      montoAfore:35193,honorarios:10000,honorariosCalc:10000,comision:5000,comisionCalc:5000,
      colPct:40,colComision:2000,comisionManual:false,finanzasConfiguradas:true,
      tarifaComisionesVersion:'2026-11',estadoPago:'Pendiente',
      historial:[{tipo:'registro'},{tipo:'registro'},{tipo:'fecha'}],
      prospectoOrigen:{archivoTipo:'temporal',recontactar:true,simulacionComercial:{fuenteRetiro:'afore',retiroVerificado:false,sinSaldoAforeConfirmado:false}}};
    store.clientes.push(recontactClient);syncVersions.clients[recontactClient.id]='vOld';
    syncBaseline.clients[recontactClient.id]={id:recontactClient.id};
    openPerfil(recontactClient.id);
  `);
  const make=[...d.querySelectorAll('#modal-perfil button')].find(b=>/Generar nuevo contrato/.test(b.textContent));
  assert(make,'The actual client entry point exists');
  const writesBefore=run('rpcWrites.length');
  make.click();await new Promise(r=>w.setTimeout(r,220));
  assert.equal(d.querySelector('#ct-monto').value,'37200');
  assert.equal(d.querySelector('#ct-honorarios').value,'10000');
  assert.equal(run('recontactClient.montoAfore'),35193,'Selecting the client never writes');
  assert.equal(run('rpcWrites.length'),writesBefore);
  assert.equal(run("JSON.stringify(cyaContractFinancialDraft().draft)"),
    '{"montoRetiro":37200,"comision":4000,"colPct":50}');
  run("setVal('ct-monto',28000);cyaContractSync('monto')");
  assert.equal(run("JSON.stringify(cyaContractFinancialDraft().draft)"),'{"montoRetiro":28000}','Manual quote does not force commission');
  run("setVal('ct-monto',37200);cyaContractSync('monto')");
  await run("generarContrato()");
  const oldDlg=d.querySelector('dialog');
  assert.equal(oldDlg.querySelector('[data-financial-key=montoRetiro]').value,'37200');
  assert.equal(oldDlg.querySelector('[data-financial-key=comision]').value,'4000');
  assert.equal(oldDlg.querySelector('[data-financial-key=colPct]').value,'50');
  oldDlg.querySelector('[data-cancel]').click();
  assert.equal(run('rpcWrites.length'),writesBefore,'Cancel before save never writes');
  // Each protected scenario keeps the existing amount.
  for(const variant of [
    "{contratoFirmado:true}","{historialContratos:[{id:'issued'}]}","{comisionManual:true}",
    "{finanzasUnificadasV1:true}","{colComision:1500}","{estadoPago:'Cobrado'}",
    "{historial:[{tipo:'registro'},{tipo:'finanzas'}]}",
    "{prospectoOrigen:{simulacionComercial:{retiroVerificado:true,retiroMontoVerificado:35193}}}",
    "{prospectoOrigen:{simulacionComercial:{sinSaldoAforeConfirmado:true}}}",
    "{montoAfore:28000}"
  ]){
    run("store.clientes[store.clientes.length-1]={...recontactClient,..."+variant+"}; seleccionarClienteAuto('recontact-old','Primer contrato de prueba')");
    assert.equal(d.querySelector('#ct-monto').value,variant.includes('28000')?'28000':'35193',variant);
  }
  run("store.clientes[store.clientes.length-1]=recontactClient; seleccionarClienteAuto('recontact-old','Primer contrato de prueba'); cyaContractSaveAmounts()");
  const correctedDialog=d.querySelector('dialog');
  assert.equal(correctedDialog.style.position,'fixed');
  assert.equal(correctedDialog.style.margin,'auto');
  assert.match(correctedDialog.querySelector('[data-reason]').value,/referencia vigente desde el 18\/12\/2026/);
  assert.equal(correctedDialog.querySelector('[data-reason]').readOnly,false);
  correctedDialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await new Promise(r=>w.setTimeout(r,0));
  assert.equal(d.querySelector('dialog'),null);
  assert.equal(run("JSON.stringify(rpcWrites.at(-1).p_changes)"),'{"montoRetiro":37200,"comision":4000,"colPct":50}');
  assert.equal(run("store.clientes.find(c=>c.id==='recontact-old').montoAfore"),37200);
  assert.match(run('rpcWrites.at(-1).p_reason'),/referencia vigente desde el 18\/12\/2026/);
  assert.equal(run("Object.keys(cyaContractFinancialDraft().draft).length"),0);
  console.log('PASS stage 5 native surfaces: Finance, client comparison, new contract values and immutable paid controls');
 }finally{dom.window.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
