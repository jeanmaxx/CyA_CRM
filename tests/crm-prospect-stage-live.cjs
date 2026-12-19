'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const dom=new JSDOM(fs.readFileSync('app/index.html','utf8'),{runScripts:'outside-only',url:'https://example.test/app/casillas-asociados/'});
const w=dom.window,d=w.document,q=s=>d.querySelector(s);
w.MutationObserver=class{observe(){}};
w.CSS={escape:s=>s};
const lead={id:'manual',nombre:'Prueba manual',fechaInicio:'2026-12-17',estado:'semanas',servicio:'retiro_desempleo'};
const meta={...lead,id:'meta',nombre:'Prueba Meta',metaLead:{answers:{}}};
let sync,requests=0,preview=0,navigate=0,mode='leads';
Object.assign(w,{store:{leads:[lead,meta],colaboradores:[],plantillas:[]},editingLeadId:null,
 currentPage:'leads',LEAD_ESTADOS:{pensiones:{label:'Pensiones',cls:'pensiones'},correccion_imss:{label:'Corrección ante IMSS',cls:'correccion-imss'},semanas:{label:'En revisión de semanas / NSS',cls:'semanas'},sindos:{label:'En revisión de SINDOs',cls:'sindos'},aprobado:{label:'Aprobado',cls:'aprobado'}},
 leadsVistaActual:()=>w.store.leads, procesarRecontactosLeads:()=>{},renderBuscadorProspectos:()=>'',getSelectorVistaHTML:()=>'',ordenarProspectos:a=>a,
 leadOrder:{},escapeLeadText:x=>x,getSvcLabel:()=>'',archivadosLeadsAbiertos:false,renderGrupoArchivados:()=>'',renderArchivadosPorCausa:()=>'',saveStore:()=>{},showToast:()=>{},
 getVal:id=>d.getElementById(id)?.value||'',
 cloudSyncNow:()=>{requests++;return new Promise(resolve=>{sync=resolve;});},
 cyaAbrirWhatsAppProspectoPorId:()=>{preview++;},
 openModalLead:id=>{
  w.editingLeadId=id;q('#lead-estado').value=w.store.leads.find(l=>l.id===id).estado;
  q('#lead-servicio').replaceChildren(new w.Option('Retiro','retiro_desempleo'));
  q('#modal-lead').classList.add('open');
 },
 renderPage:page=>{assert.equal(page,'leads');assert.equal(mode,'leads');navigate++;q('#main-content').innerHTML=w.renderLeads();}
});
const openFixture=w.openModalLead;
w.eval(fs.readFileSync('app-prospect-workflow.js','utf8'));
w.openModalLead=openFixture;
w.renderPage('leads');
w.eval(fs.readFileSync('app-meta-leads-workflow.js','utf8'));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const stage=id=>q(`[data-lead-id="${id}"]`)?.closest('.lead-col')?.dataset.cyaDropStage;
const clickStage=key=>q(`[data-cya-stage-select="${key}"]`).click();
const count=key=>q(`[data-cya-drop-stage="${key}"] .lead-col-header>span:nth-child(2)`).textContent;
(async()=>{
  await pause(150);
  assert.equal(stage('meta'),'meta');
  assert.equal(stage('manual'),'semanas');
  w.openModalLead('manual');await pause(40);
  q('#lead-notas').value='Borrador sin guardar';
  clickStage('sindos');await pause(330);
  assert.equal(requests,1);
  assert.equal(stage('manual'),'sindos','Card moves before network confirmation');
  assert.equal(count('semanas'),'0');assert.equal(count('sindos'),'1');
  assert.equal(q('#lead-notas').value,'Borrador sin guardar');
  assert(q('#modal-lead').classList.contains('open'));
  assert.equal(preview,0,'No preview before confirmed save');
  sync(true);await pause(20);assert.equal(preview,1);
  clickStage('aprobado');await pause(330);assert.equal(stage('manual'),'aprobado');
  sync(false);await pause(20);
  assert.equal(stage('manual'),'sindos','Failed sync puts card back');
  assert.equal(q('#lead-estado').value,'sindos');assert.equal(preview,1);
  w.openModalLead('meta');await pause(40);
  clickStage('semanas');await pause(330);
  assert.equal(stage('meta'),'semanas','Meta intake can move to its underlying NSS state');
  assert.equal(count('meta'),'0');assert.equal(count('semanas'),'1');
  assert.equal(meta.revisionSolicitada,undefined,'Selecting a stage never fabricates review sent');
  sync(false);await pause(20);
  assert.equal(stage('meta'),'meta');assert.equal(meta.metaEtapaAsignada,undefined);
  clickStage('semanas');await pause(330);
  sync(true);await pause(20);assert.equal(meta.metaEtapaAsignada,true);
  assert.equal(stage('meta'),'semanas');assert.equal(count('semanas'),'1');
  clickStage('sindos');await pause(330);
  const n=navigate;mode='clientes';w.currentPage=mode;q('#main-content').textContent='Clientes';
  q('#modal-lead').classList.remove('open');
  sync(false);await pause(20);assert.equal(navigate,n,'Do not repaint after navigation');
  assert.equal(q('#main-content').textContent,'Clientes');
  console.log('PASS stage buttons: immediate cards and counts, draft preservation, Meta intake and rollback.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>w.close());
