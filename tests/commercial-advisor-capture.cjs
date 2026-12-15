'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const {JSDOM}=require('jsdom');
const {resolveCapture,adaptDirectory}=require('../app-commercial-advisors.js');
const ORG='test-org', OUT='other-org';
const A='20000000-0000-4000-8000-000000000001',B='20000000-0000-4000-8000-000000000002',U='20000000-0000-4000-8000-000000000003';
const AD='10000000-0000-4000-8000-000000000001',BD='10000000-0000-4000-8000-000000000002';
const entries=[
 {id:AD,organization_id:ORG,profile_id:A,full_name:'Asesora <A>',municipality:'Municipio A',state_name:'Estado A',active:true},
 {id:BD,organization_id:ORG,profile_id:B,full_name:'Asesor B',municipality:null,state_name:null,active:true},
 {id:U,organization_id:ORG,profile_id:null,full_name:'Ficha sin cuenta',municipality:'Otro lugar',state_name:null,active:true}
];
const directory=adaptDirectory(entries,ORG);
const profiles=[{id:A,activo:true},{id:B,activo:true}];
const collaborators=[{id:'col-a',asesorId:A,nombre:'Apoyo A',activo:true},{id:'col-b',asesorId:B,nombre:'Apoyo B',activo:true},
 {id:'col-old',asesorId:B,nombre:'Apoyo anterior',activo:false},{id:'wrong-org',asesorId:B,organization_id:OUT,activo:true}];
const base={actor:{id:'test-owner',rol:'admin'},organizationId:ORG,directory,profiles,collaborators};
assert.equal(resolveCapture(base).code,'choose_advisor');
assert.deepEqual(resolveCapture({...base,selection:U}),{ok:true,advisorId:null,commercialAdvisorId:U,advisorName:'Ficha sin cuenta',collaboratorId:null});
assert.equal(resolveCapture({...base,selection:BD,collaboratorId:'col-a'}).code,'wrong_collaborator');
assert.deepEqual(resolveCapture({...base,selection:BD}),{ok:true,advisorId:B,commercialAdvisorId:BD,advisorName:'Asesor B',collaboratorId:null});
assert.equal(resolveCapture({...base,selection:BD,collaboratorId:'wrong-org'}).code,'wrong_collaborator');
assert.equal(resolveCapture({...base,selection:BD,collaboratorId:'col-old'}).code,'wrong_collaborator');
assert.equal(resolveCapture({...base,selection:BD,profiles:[{id:B,activo:false}]}).code,'unavailable_profile');
assert.equal(resolveCapture({...base,selection:BD,actor:{id:A,rol:'asesor'}}).advisorId,A);
assert.equal(resolveCapture({...base,actor:{id:A,rol:'asesor'},record:{asesorId:B}}).code,'not_owner');
assert.equal(resolveCapture({...base,expectsOrigin:true,selection:AD}).code,'missing_origin');
for(const key of ['record','origin'])assert.deepEqual(resolveCapture({...base,selection:AD,collaboratorId:'col-a',[key]:{asesorId:B,colaboradorId:'col-old'}}),
 {ok:true,advisorId:B,collaboratorId:'col-old',locked:true});
assert.throws(()=>adaptDirectory([...entries,{...entries[0],organization_id:OUT}],ORG),/alcance/);

async function runTest(){
 const markup=fs.readFileSync('app/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
 const dom=new JSDOM(markup,{url:'http://localhost/app/',runScripts:'dangerously',pretendToBeVisual:true});
 const w=dom.window,d=w.document, run=js=>vm.runInContext(js,dom.getInternalVMContext());
 const by=id=>d.getElementById(id);
 const val=(id,value)=>{assert(by(id),id+' must exist');by(id).value=value;};
 const select=(id,value)=>{val(id,value);by(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
 const settle=async fn=>{for(let i=0;i<50;i++){if(fn())return;await new Promise(r=>setTimeout(r,8));}throw Error('The capture did not settle');};
 let writes=[], dbRows=entries.map(x=>({...x}));
 try{
  w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
  w.confirm=()=>true;w.alert=()=>{};w.scrollTo=()=>{};
  w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLElement.prototype.scrollTo=function(){};
  w.Chart=function(){this.destroy=()=>{};};
  w.CA_CLOUD_CONFIG={commercialDirectoryPreview:true};
  for(const n of ['01','02a','02b','03','04','05','06','07'])run(fs.readFileSync('app-core-'+n+'.js','utf8').replace('\ninitResponsiveShell();','\n'));
  run(fs.readFileSync('tests/fixtures.js','utf8').replace('__ROLE__','admin').replace("actualizarSidebarSesion();updateRolUI();navigate('clientes');",''));
  w.syntheticProfiles=profiles.map(a=>({...a,nombre:a.id===A?'Asesora A':'Asesor B',rol:'asesor'}));
  w.syntheticCollaborators=collaborators;
  w.fakeFrom=(table)=>{
   if(table==='crm_capture_audit')return {
    select(){return this;},eq(k,v){assert.equal(k,'organization_id');assert.equal(v,ORG);return this;},
    order(){return this;},limit(n){assert.equal(n,50);return this;},
    then(ok,bad){return Promise.resolve({data:[{organization_id:ORG,record_type:'clients',record_id:'synthetic-log',action:'reassigned',actor_profile_id:'test-owner',happened_at:'2026-12-01T18:15:00Z'}]}).then(ok,bad);}
   };
   assert.equal(table,'commercial_advisors');
   const filters={};let patch=null,action='read';
   const builder={
    select(){return this;},eq(k,v){filters[k]=v;return this;},order(){return this;},limit(){return this;},
    insert(p){patch=p;action='insert';return this;},update(p){patch=p;action='update';return this;},
    async single(){
     assert.deepEqual(Object.keys(patch).sort(),['active','full_name','municipality','state_name']);
     writes.push({action,patch,filters});
     if(action==='insert'){const item={id:'20000000-0000-4000-8000-000000000007',organization_id:ORG,profile_id:null,...patch};
      dbRows.push(item);return {data:item};}
     assert.equal(filters.organization_id,ORG);
     const item=dbRows.find(x=>x.id===filters.id);Object.assign(item,patch);return {data:item};
    },
    then(ok,bad){assert.equal(filters.organization_id,ORG);return Promise.resolve({data:dbRows,count:dbRows.length}).then(ok,bad);}
   };
   return builder;
  };
  run("store.asesores.push(...window.syntheticProfiles);store.colaboradores=window.syntheticCollaborators;supabaseClient.from=window.fakeFrom;vistaActual='director';");
  for(const file of ['app-workflow.js','app-prospect-workflow.js','app-contract-word.js','app-operations.js','app-commercial-advisors.js','app-client-advisor.js'])run(fs.readFileSync(file,'utf8'));
  run("currentPage='asesores';renderPage('asesores')");
  assert.match(by('main-content').textContent,/Gestión del equipo y rendimiento/);
  w.CyaCommercialDirectory.tabs('directory');
  await settle(()=>d.querySelector('#main-content article'));
  let view=by('main-content');
  assert.match(view.textContent,/Directorio comercial/);assert.doesNotMatch(view.textContent,/Usuarios con acceso/);
  assert.match(view.textContent,/Ficha sin cuenta/);assert(view.textContent.includes('Asesora <A>'));
  w.CyaCommercialDirectory.edit('new');
  let form=view.querySelector('form');form.elements.full_name.value='Asesora nueva';
  form.elements.municipality.value='Municipio de prueba';form.elements.state_name.value='Estado de prueba';
  assert.equal(await w.CyaCommercialDirectory.save(form),true);
  assert.equal(writes.length,1);
  assert.equal(dbRows.at(-1).profile_id,null);
  w.CyaCommercialDirectory.edit(U);form=view.querySelector('form');form.elements.municipality.value='Municipio revisado';
  assert.equal(await w.CyaCommercialDirectory.save(form),true);
  assert.equal(dbRows.find(x=>x.id===U).municipality,'Municipio revisado');
  w.CyaCommercialDirectory.tabs('accounts');
  assert.match(view.textContent,/Directorio comercial/);
  assert.doesNotMatch(view.textContent,/Ir a Personal/);
  run('openModalAsesor()');
  assert.equal(by('modal-asesor').classList.contains('open'),false);
  run("sesionActiva.rol='tech_admin';renderPage('asesores')");
  await settle(()=>view.querySelector('article'));
  assert.match(view.textContent,/Usuarios con acceso/);
  w.CyaCommercialDirectory.tabs('accounts');
  assert.match(view.textContent,/Ir a Personal/);
  assert.doesNotMatch(view.textContent,/Gestión del equipo y rendimiento/);
  w.CyaCommercialDirectory.tabs('performance');
  assert.match(view.textContent,/Gestión del equipo y rendimiento/);
  w.CyaCommercialDirectory.tabs('directory');
  run('openModalAsesor()');
  assert.equal(by('modal-asesor').classList.contains('open'),true);
  run("closeModal('modal-asesor');sesionActiva.rol='admin';renderPage('asesores')");
  await settle(()=>view.querySelector('article'));
  assert.doesNotMatch(view.textContent,/Ir a Personal/);
  w.CyaCommercialDirectory.tabs('audit');
  await settle(()=>view.textContent.includes('synthetic-log'));
  assert.match(view.textContent,/Reasignado/);assert.match(view.textContent,/Emmanuel Prueba/);
  const savedBefore=run('store.leads.length');
  run('openModalLead()');val('lead-nombre','PROSPECTO FICTICIO');
  assert.equal(by('lead-asesor').value,'');
  assert.match([...by('lead-asesor').options].find(x=>x.value===AD).textContent,/Municipio A, Estado A/);
  await run('guardarLead()');
  assert.equal(run('store.leads.length'),savedBefore,'Director cannot save without choosing advisor');
  select('lead-asesor',AD);assert.deepEqual([...by('lead-colaborador').options].map(x=>x.value),['','col-a']);
  val('lead-colaborador','col-a');
  select('lead-asesor',BD);
  assert.equal(by('lead-colaborador').value,'');assert.match(by('lead-colaborador').options[0].textContent,/Sin colaborador/);
  await run('guardarLead()');
  assert.equal(run("store.leads.at(-1).asesorId"),B);
  assert.equal(run("store.leads.at(-1).colaboradorId"),null);
  assert.equal(run("store.leads.at(-1).asesorComercialId"),BD);
  run('openModalLead()');val('lead-nombre','NUEVO SIN CUENTA FICTICIO');
  select('lead-asesor',U);
  assert.equal(by('lead-colaborador').value,'');
  await run('guardarLead()');
  assert.equal(run('store.leads.at(-1).asesorId'),null);
  assert.equal(run('store.leads.at(-1).asesorComercialId'),U);
  const noAccountLead=run('store.leads.at(-1).id');
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  w.reassignmentCalls=[];
  run("let syncFlight=null;let syncVersions={leads:{'test-lead':'2026-12-05T15:00:00Z'}};function syncDiff(){return [];}supabaseClient.rpc=(name,args)=>{window.reassignmentCalls.push({name,args});return Promise.resolve({error:{code:'PT409'}});};");
  run("openModalLead('test-lead')");
  by('commercial-lead-assignment').querySelector('button').click();
  await settle(()=>d.querySelector('dialog[open] select')?.disabled===false);
  const dialog=d.querySelector('dialog[open]');
  const to=dialog.querySelector('select[name=advisor]');
  to.value=BD;to.dispatchEvent(new w.Event('change'));
  dialog.querySelector('select[name=collab]').value='none';
  dialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await settle(()=>dialog.textContent.includes('El expediente cambió'));
  assert.equal(w.reassignmentCalls.length,1);
  assert.equal(w.reassignmentCalls[0].name,'crm_reassign_commercial_record');
  assert.equal(w.reassignmentCalls[0].args.p_record,'test-lead');
  assert.equal(w.reassignmentCalls[0].args.p_commercial_advisor,BD);
  assert.equal(w.reassignmentCalls[0].args.p_expected,'2026-12-05T15:00:00Z');
  assert.equal(w.reassignmentCalls[0].args.p_collaborator,null);
  dialog.querySelector('[type=button]').click();
  assert.equal(d.querySelector('dialog[open]'),null);

  assert.equal(by('lead-asesor'),null);
  assert.equal(by('lead-colaborador').disabled,true);
  await run('guardarLead()');
  assert.equal(run("store.leads.find(x=>x.id==='test-lead').asesorId"),'test-owner');
  // Native client open/save includes the pre-existing advisor wrapper.
  const clientsBefore=run('store.clientes.length');
  run('openModalCliente()');val('fc-nombre','CLIENTE NUEVO FICTICIO');val('fc-telefono','5550000123');
  val('fc-servicio','retiro_desempleo');run('onServicioChange()');
  await run('guardarCliente()');
  assert.equal(run('store.clientes.length'),clientsBefore);
  assert.equal(d.querySelectorAll('#fc-asesor').length,1);
  select('fc-asesor',BD);select('fc-colaborador','col-b');
  await run('guardarCliente()');
  assert.equal(run('store.clientes.at(-1).asesorId'),B);
  assert.equal(run('store.clientes.at(-1).colaboradorId'),'col-b');
  run("store.leads.find(o=>o.id==='test-lead').asesorId=window.syntheticProfiles[1].id;store.leads.find(o=>o.id==='test-lead').colaboradorId='col-old';openModalCliente('test-lead')");
  val('fc-nombre','CONVERSION FICTICIA');val('fc-telefono','5550000124');val('fc-servicio','retiro_desempleo');run('onServicioChange()');
  assert.equal(by('fc-asesor'),null);assert.equal(by('fc-colaborador').value,'col-old');
  await run('guardarCliente()');
  assert.equal(run('store.clientes.at(-1).asesorId'),B);
  assert.equal(run('store.clientes.at(-1).colaboradorId'),'col-old');
  assert.equal(run('store.clientes.at(-1).origenLeadId'),'test-lead');
  assert.equal(run("store.leads.some(x=>x.id==='test-lead')"),false);
  run('openModalCliente('+JSON.stringify(noAccountLead)+')');val('fc-nombre','CONVERSIÓN SIN CUENTA');
  val('fc-telefono','5550000989');val('fc-servicio','retiro_desempleo');run('onServicioChange()');
  await run('guardarCliente()');
  assert.equal(run('store.clientes.at(-1).asesorId'),null);
  assert.equal(run('store.clientes.at(-1).asesorComercialId'),U);
  assert.equal(run('store.clientes.at(-1).asesorNombre'),'Ficha sin cuenta');
  run("sesionActiva={...store.asesores.find(a=>a.id===window.syntheticProfiles[0].id)}; openModalLead()");
  assert.equal(by('lead-asesor'),null);
  assert.deepEqual([...by('lead-colaborador').options].map(x=>x.value),['','col-a']);
  val('lead-nombre','CAPTURA PROPIA FICTICIA');await run('guardarLead()');
  assert.equal(run("store.leads.at(-1).asesorId"),A);
  const ownLead=run('store.leads.at(-1).id');
  for(const stage of ['semanas','aprobado']){
   run('store.leads.find(l=>l.id==='+JSON.stringify(ownLead)+').estado='+JSON.stringify(stage)+';openModalLead('+JSON.stringify(ownLead)+')');
   assert.equal(by('lead-colaborador').disabled,false);
   assert.deepEqual([...by('lead-colaborador').options].map(x=>x.value),['','col-a']);
   select('lead-colaborador','col-a');
   assert.equal(await run('guardarLead()'),true);
   assert.equal(run('store.leads.at(-1).colaboradorId'),'col-a');
   run('openModalLead('+JSON.stringify(ownLead)+')');
   assert.equal(by('lead-colaborador').value,'col-a');
   select('lead-colaborador','');
   assert.equal(await run('guardarLead()'),true);
   assert.equal(run('store.leads.at(-1).colaboradorId'),null);
   assert.equal(run('store.leads.at(-1).asesorId'),A);
   assert.equal(run('store.leads.at(-1).estado'),stage);
  }
  assert.equal(resolveCapture({...base,actor:{id:A,rol:'asesor'},editProspectCollaborator:true,record:{asesorId:A},collaboratorId:'col-b'}).code,'wrong_collaborator');
  assert.equal(resolveCapture({...base,actor:{id:B,rol:'asesor'},editProspectCollaborator:true,record:{asesorId:B},collaboratorId:'col-old'}).code,'wrong_collaborator');
  const remote=new JSDOM('<main></main>',{url:'https://crm.example.invalid',runScripts:'outside-only'});
  try{
   remote.window.CA_CLOUD_CONFIG={commercialDirectoryPreview:true};
   remote.window.eval(fs.readFileSync('app-commercial-advisors.js','utf8'));
   assert.equal(remote.window.CyaCommercialDirectory.enabled(),false);
   remote.window.eval('window.cloudCommercialStage2Enabled=true');
   assert.equal(remote.window.CyaCommercialDirectory.enabled(),true);
  }finally{remote.window.close();}
  console.log('PASS: separate directory form, mandatory advisor in administrative capture, scoped collaborator, real prospect/client save, preserved conversion and disabled hosted preview');
 }finally{dom.window.close();}
}
runTest().catch(e=>{console.error(e);process.exitCode=1;});
