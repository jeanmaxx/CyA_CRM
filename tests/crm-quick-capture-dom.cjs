'use strict';
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const doc=new JSDOM(fs.readFileSync('app/index.html','utf8'),{runScripts:'outside-only',url:'https://example.test'});
const w=doc.window,d=w.document,q=s=>d.querySelector(s);
const observers=[],NativeObserver=w.MutationObserver;
w.MutationObserver=class extends NativeObserver{constructor(callback){super(callback);observers.push(this);}};
w.requestAnimationFrame=callback=>w.setTimeout(()=>callback(0),0);
const css=d.createElement('style');css.textContent=fs.readFileSync('app-quick-capture.css','utf8');d.head.append(css);
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
const profile='20000000-0000-4000-8000-000000000002';
const id='20000000-0000-4000-8000-000000000003';
let writes=[],ren=0,notify='',fault=false,readDir=0,full=0;
Object.assign(w,{CA_ORG_ID:'test-org',cloudReady:true,sesionActiva:{id:'test-user',rol:'admin'},cloudHasModule:k=>k==='prospects',
 CyaCommercialDirectory:{enabled:()=>true},cloudKnownIds:{leads:new Set()},cloudCleanObject:x=>x,
 cloudLeadRows:()=>w.store.leads.map(r=>({id:r.id,payload:r})),syncBaseline:{},syncVersions:{},
 renderPage:()=>{ren++;},showToast:x=>{notify=x;},confirm:()=>true,openModalLead:()=>{full++;},
 store:{leads:[],colaboradores:[{id:'col1',asesorId:profile,nombre:'Colaborador de prueba'}]},
 supabaseClient:{from:()=>({select(){return this},eq(){return this},order(){return this},async limit(){readDir++;return {count:1,data:[{id,profile_id:profile,full_name:'Asesor de prueba'}]}}}),
 async rpc(name,params){writes.push({name,params});if(fault)return {error:{code:'PT409',message:'Renglón 2: esta CURP ya está registrada.'}};
 return {data:params.p_rows.map((r,i)=>({record_id:'test-'+i,record_updated_at:'1',record_payload:{...r,estado:'reconsulta',...(r.renapoManualConfirmado?{nombreVerificado:true,origenNombreVerificado:'RENAPO_MANUAL'}:{})}}))};}}
});
function change(node,value){node.value=value;node.dispatchEvent(new w.Event('change',{bubbles:true}));}
function set(row,key,value){row.querySelector('[data-field='+key+']').value=value;}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 try{
  w.eval(fs.readFileSync('app-quick-capture.js','utf8'));
  w.eval(fs.readFileSync('app-prospect-hybrid-v2.js','utf8'));
  for(const file of ['app-core-06.js','app-prospect-workflow.js']){
   const source=fs.readFileSync(file,'utf8');
   assert.match(source,/data-cya-open-quick onclick="window\.CyaQuickCapture\?\.enabled\(\)\?window\.CyaQuickCapture\.open\(\):openModalLead\(\)">\+ Nuevo prospecto/);
  }
  w.sesionActiva={id:profile,rol:'asesor',nombre:'Asesor Prueba'};
  assert(w.CyaQuickCapture.enabled());await w.CyaQuickCapture.open();
  assert(q('.cya-qc-dialog').open);assert.equal(q('#cya-qc-title').textContent,'Nuevo prospecto');
  assert.equal(q('#cya-qc-advisor').value,profile);assert(q('#cya-qc-advisor').disabled);
  assert.equal(readDir,0);assert(q('#cya-qc-collab option[value=col1]'));
  const ownRow=q('.cya-qc-row');set(ownRow,'curp','XEXX010101MNERXX08');set(ownRow,'nombre','Persona ficticia');set(ownRow,'telefono','4420000101');
  q('#cya-qc-save').click();await tick();assert.equal(writes[0].params.p_advisor,null);
  assert.equal(w.store.leads.length,1);w.store.leads=[];writes=[];ren=0;
  await w.CyaQuickCapture.open();q('#cya-qc-full').click();assert.equal(full,1);
  w.sesionActiva.rol='collaborator';assert(!w.CyaQuickCapture.enabled());await w.CyaQuickCapture.open();assert(!q('.cya-qc-dialog'));
  w.sesionActiva.rol='admin';await w.CyaQuickCapture.open();assert(q('.cya-qc-dialog').open);
  assert(q('.cya-qc-row .cya-qc-fields #cya-qc-advisor'));assert(!q('.cya-qc-row details').open);
  assert.equal(q('#cya-qc-save').textContent,'Guardar');
  change(q('#cya-qc-advisor'),id);change(q('#cya-qc-collab'),'col1');q('#cya-qc-add').click();
  const [a,b]=d.querySelectorAll('.cya-qc-row');
  const copied=[],opened=[];
  Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{async writeText(text){copied.push(text);}}});
  w.open=(url,target)=>{opened.push([url,target]);return {};};
  const legacy=q('#lead-curp');legacy.value='LEGACY-NOT-SELECTED';
  assert(!a.querySelector('.cya-curp-actions'),'Controls wait for the existing module');
  w.eval(fs.readFileSync('app-curp-client-eligibility.js','utf8'));
  assert(q('#lead-curp-actions .cya-curp-copy-icon'),'Original editor still gets the same controls');
  assert.equal(d.querySelectorAll('.cya-qc-curp-line .cya-curp-actions').length,2,'Late-loaded utility attaches once per row');
  const ctrl=(row,label)=>row.querySelector('[aria-label="'+label+'"]');
  set(a,'curp','XAXX010101HNERXX09');set(b,'curp','XEXX010101MNERXX08');
  ctrl(a,'Copiar CURP').click();await tick();
  assert.deepEqual(copied,['XAXX010101HNERXX09']);
  ctrl(b,'Verificar CURP en RENAPO').click();await tick();
  assert.deepEqual(copied,['XAXX010101HNERXX09','XEXX010101MNERXX08']);
  assert.deepEqual(opened,[['https://www.gob.mx/curp/','_blank']]);
  assert.match(q('#cya-qc-status').textContent,/Pégala en RENAPO/);
  assert.equal(legacy.value,'LEGACY-NOT-SELECTED');assert.equal(writes.length,0);
  w.navigator.clipboard.writeText=async()=>{throw new Error('unavailable');};
  d.execCommand=command=>{assert.equal(command,'copy');
   assert.equal(q('dialog[open] textarea').value,'XAXX010101HNERXX09');return true;};
  ctrl(a,'Copiar CURP').click();await tick();assert.match(q('#cya-qc-status').textContent,/portapapeles/);
  set(b,'curp','');ctrl(b,'Verificar CURP en RENAPO').click();await tick();
  assert.equal(opened.length,1);assert.match(q('#cya-qc-status').textContent,/Captura una CURP/);

  for(const r of [a,b]){set(r,'curp','XAXX010101HNERXX09');set(r,'nombre','Persona ficticia');set(r,'telefono','+52 442 000 0101');}
  q('#cya-qc-save').click();await tick();assert.equal(writes.length,0);assert.match(b.textContent,/CURP repetida/);
  set(b,'curp','XEXX010101MNERXX08');set(b,'afore','Coppel');change(b.querySelector('[data-colab]'),'__none');
  fault=true;q('#cya-qc-save').click();await tick();assert.equal(w.store.leads.length,0);assert(q('.cya-qc-dialog').open);assert.equal(b.querySelector('[data-field=afore]').value,'Coppel');
  fault=false;q('#cya-qc-save').click();await tick();
  assert.equal(writes[1].name,'crm_quick_capture_leads');assert.equal(writes[1].params.p_advisor,id);
  assert.deepEqual(Array.from(writes[1].params.p_rows,r=>r.colaboradorId),['col1',null]);assert.equal(writes[1].params.p_rows[0].telefono,'4420000101');
  assert.equal(w.store.leads.length,2);assert.equal(w.syncVersions.leads['test-1'],'1');assert.equal(ren,1);assert.match(notify,/2 prospectos guardados/);assert(!q('.cya-qc-dialog'));
  assert(writes[1].params.p_rows.every(r=>!Object.hasOwn(r,'renapoManualConfirmado')));
  w.store.leads=[];writes=[];ren=0;
  await w.CyaQuickCapture.open();
  change(q('#cya-qc-advisor'),id);change(q('#cya-qc-collab'),'col1');q('#cya-qc-add').click();
  const [first,second]=d.querySelectorAll('.cya-qc-row');
  let clip='Hola, mi CURP es xaxx010101hnerxx09. Gracias.';
  w.navigator.clipboard.readText=async()=>clip;
  ctrl(first,'Pegar CURP').click();await tick();
  assert.equal(first.querySelector('[data-field=curp]').value,'XAXX010101HNERXX09');assert.equal(writes.length,0);
  clip='XAXX010101HNERXX09 y XEXX010101MNERXX08';
  ctrl(second,'Pegar CURP').click();await tick();assert.equal(second.querySelector('[data-field=curp]').value,'');assert.match(q('#cya-qc-status').textContent,/más de una CURP/);
  clip='María José Peña';
  ctrl(first,'Pegar nombre de RENAPO').click();await tick();
  assert.equal(first.querySelector('[data-field=nombre]').value,'María José Peña');assert.equal(writes.length,0);
  assert.equal(d.activeElement,first.querySelector('[data-field=telefono]'));
  set(first,'telefono','4420000101');set(second,'nombre','Nombre por terminar');
  ctrl(first,'Pegar nombre de RENAPO').click();await tick();
  assert.equal(writes.length,1);assert.equal(writes[0].params.p_rows.length,1);
  assert.equal(writes[0].params.p_rows[0].renapoManualConfirmado,true);
  assert.equal(writes[0].params.p_rows[0].colaboradorId,'col1');
  assert.equal(w.store.leads[0].nombreVerificado,true);assert(q('dialog.cya-qc-dialog').open);
  assert(!first.isConnected);assert(second.isConnected);
  assert.match(q('#cya-qc-status').textContent,/Nombre verificado por ti/);
  assert.equal(second.querySelector('[data-field=nombre]').value,'Nombre por terminar');
  assert.equal(second.querySelector('#cya-qc-advisor').value,id);
  assert.equal(second.querySelector('#cya-qc-collab').value,'col1');
  w.navigator.clipboard.readText=async()=>{throw Error('Permission denied');};
  ctrl(second,'Pegar nombre de RENAPO').click();await tick();
  assert.equal(writes.length,1);assert.match(q('#cya-qc-status').textContent,/Ctrl\+V/);
  function backdrop(x=30,y=30,startX=x,startY=y){
   const popup=q('.cya-qc-dialog');
   popup.getBoundingClientRect=()=>({left:100,right:600,top:100,bottom:480});
   popup.dispatchEvent(new w.MouseEvent('pointerdown',{clientX:startX,clientY:startY,bubbles:true}));
   popup.dispatchEvent(new w.MouseEvent('click',{clientX:x,clientY:y,bubbles:true}));
  }
  backdrop(30,30,130,150);
  assert(!w.CyaProspectClosePrompt.isOpen(q('.cya-qc-dialog')),'Dragging out does not close');
  backdrop(130,150);
  assert(!w.CyaProspectClosePrompt.isOpen(q('.cya-qc-dialog')),'Clicks inside do not close');
  backdrop();
  const prompt=q('#cya-prospect-unsaved-dialog');
  assert.equal(prompt.parentElement,q('.cya-qc-dialog'),'Same confirmation is mounted over capture');
  assert.equal(prompt.hidden,false);
  assert(q('#cya-qc-form').inert);
  prompt.querySelector('[data-unsaved-stay]').click();
  assert(prompt.hidden);assert.equal(second.querySelector('[data-field=nombre]').value,'Nombre por terminar');
  assert(!q('#cya-qc-form').inert);
  backdrop();prompt.querySelector('[data-unsaved-save]').click();await tick();
  assert(q('.cya-qc-dialog').open,'Invalid draft stays open');
  assert.equal(writes.length,1);
  assert.match(second.textContent,/Revisa la CURP/);
  set(second,'curp','XEXX010101MNERXX08');set(second,'telefono','4420000102');
  backdrop();prompt.querySelector('[data-unsaved-save]').click();await tick();
  assert(!q('.cya-qc-dialog'));assert.equal(writes.length,2);
  assert(!Object.hasOwn(writes[1].params.p_rows[0],'renapoManualConfirmado'));
  await w.CyaQuickCapture.open();backdrop();
  assert(!q('.cya-qc-dialog'),'Clean capture closes without prompt');
  assert(prompt.hidden);
  await w.CyaQuickCapture.open();
  set(q('.cya-qc-row'),'nombre','Sin guardar');backdrop();
  prompt.querySelector('[data-unsaved-discard]').click();await tick();
  assert(!q('.cya-qc-dialog'));assert.equal(writes.length,2);
  const panel=q('#tab-datos-extra'),parent=panel.parentNode;
  const group=d.createElement('div');group.className='form-group';group.innerHTML='<input id="fc-afore" value="Coppel">';parent.append(group);
  const ids=['fc-curp','fc-nombre','fc-telefono','fc-nss','fc-ciudad','fc-domicilio','fc-afore','fc-banco','fc-colaborador','fc-honorarios','fc-servicio'];
  const homes=new Map(ids.map(id=>[id,q('#'+id).closest('.form-group').parentNode]));
  w.CyaClientCaptureDetails.open();const more=q('#tab-contacto details.cya-qc-client-extra');assert(more.open);
  assert.deepEqual([...q('.cya-qc-client-basics').querySelectorAll('input')].map(e=>e.id),['fc-curp','fc-nombre','fc-telefono']);
  for(const id of ['fc-nss','fc-ciudad','fc-domicilio','fc-afore','fc-banco'])assert(more.querySelector('#'+id));
  assert(!more.querySelector('#fc-honorarios'));assert.equal(q('#fc-afore').value,'Coppel');
  for(const id of ids)assert.equal(d.querySelectorAll('#'+id).length,1);
  assert(q('#modal-cliente').classList.contains('cya-qc-new-client'));
  assert.equal(w.getComputedStyle(q('#modal-tabs')).display,'none');
  assert(q('.cya-qc-client-service #fc-servicio'),'Required service is visible in compact entry');
  q('#fc-nombre').value='Cliente ficticio';
  q('#modal-cliente .cya-qc-full').click();
  assert(!q('#modal-cliente').classList.contains('cya-qc-new-client'));
  assert.notEqual(w.getComputedStyle(q('#modal-tabs')).display,'none');
  assert.equal(q('#fc-nombre').value,'Cliente ficticio','Full editor retains the same draft');
  assert.equal(panel.parentNode,parent);assert.equal(group.parentNode,parent);
  for(const id of ids)assert.equal(q('#'+id).closest('.form-group').parentNode,homes.get(id));
  assert(!q('#tab-contacto details.cya-qc-client-extra'));assert.equal(q('#fc-afore').value,'Coppel');
  // Open the same existing editor entry used by the imported Meta card.
  const metaLead={id:'meta_demo',nombre:'Nombre Meta',curp:'XAXX010101HNERXX09',estado:'semanas',servicio:'retiro_desempleo',metaLead:{answers:{}}};
  const normalLead={id:'manual_demo',nombre:'Persona Directa',curp:'XEXX010101MNERXX08',estado:'semanas',servicio:'retiro_desempleo'};
  w.store.leads=[metaLead,normalLead];w.store.plantillas=[];
  w.editingLeadId=null;w.getVal=id=>d.getElementById(id)?.value||'';w.saveStore=()=>{};
  let metaSync=0;
  w.cloudSyncNow=async()=>{metaSync++;};
  w.openModalLead=(id)=>{
   const lead=w.store.leads.find(l=>l.id===id);w.editingLeadId=id;
   q('#lead-nombre').value=lead.nombre;q('#lead-curp').value=lead.curp;
   q('#lead-servicio').replaceChildren(new w.Option('Retiro','retiro_desempleo'));q('#lead-estado').value=lead.estado;
   q('#modal-lead').classList.add('open');
  };
  w.eval(fs.readFileSync('app-meta-leads-workflow.js','utf8'));
  w.eval(fs.readFileSync('app-renapo-verification-fix.js','utf8'));
  w.openModalLead('meta_demo');await new Promise(r=>setTimeout(r,45));
  assert.equal(d.querySelectorAll('.cya-meta-paste-input').length,2);
  w.navigator.clipboard.readText=async()=>'María Peña';
  q('.cya-meta-paste-input [aria-label="Pegar nombre de RENAPO"]').click();await tick();
  assert.equal(metaLead.nombre,'MARÍA PEÑA');assert.equal(metaLead.origenNombreVerificado,'RENAPO_MANUAL');
  assert.equal(metaSync,1);assert.equal(metaLead.estado,'semanas');assert.equal(normalLead.nombre,'Persona Directa');
  w.navigator.clipboard.readText=async()=>'CURP copiada: XEXX010101MNERXX08.';
  q('.cya-meta-paste-input [aria-label="Pegar CURP"]').click();await tick();
  assert.equal(q('#lead-curp').value,normalLead.curp);assert.equal(metaLead.curp,'XAXX010101HNERXX09');assert.equal(metaSync,1);
  w.navigator.clipboard.readText=async()=>'Ana Ficticia';
  q('.cya-meta-paste-input [aria-label="Pegar nombre de RENAPO"]').click();await tick();
  assert.equal(metaLead.nombre,'MARÍA PEÑA','Do not verify a name against an unsaved CURP');
  assert.match(notify,/Guarda primero la CURP/);assert.equal(metaSync,1);
  w.openModalLead('manual_demo');await new Promise(r=>setTimeout(r,45));
  assert.equal(d.querySelectorAll('.cya-meta-paste-input').length,0);
  q('#modal-lead').classList.remove('open');
  console.log('PASS quick capture: admin scope, duplicate and error recovery, direct save, CRM sync baseline and open client details.');
 }finally{for(const observer of observers)observer.disconnect();await tick();w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
