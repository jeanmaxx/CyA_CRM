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
const core=fs.readFileSync('app-core-06.js','utf8');
w.eval(core.slice(core.indexOf('function cyaPriorizarEntradaAprobado()'),core.indexOf('function eliminarLeadDefinitivo()')));
w.CA_ORG_ID='ca000000-0000-4000-8000-000000000001';
w.store.leads.push(
 {id:'legacy-approved',nombre:'Aprobación previa sin fecha',estado:'aprobado',fechaInicio:'2026-12-20'},
 {id:'recent-approved',nombre:'Aprobación previa con fecha',estado:'aprobado',fechaInicio:'2026-12-10',fechaEntradaAprobado:new Date(Date.now()-3600000).toISOString()}
);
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
  const approvedCol=()=>q('[data-cya-drop-stage="aprobado"]');
  const approvedIds=()=>[...approvedCol().querySelectorAll('[data-lead-id]')].map(node=>node.dataset.leadId);
  assert.deepEqual(approvedIds(),['recent-approved','legacy-approved']);
  assert.equal(approvedCol().querySelector('[data-sort="priority"]'),null);
  assert(approvedCol().querySelector('[data-sort="date"]'));
  assert(q('[data-cya-drop-stage="semanas"] [data-sort="priority"]'),'Other columns keep priority');
  Object.assign(w,{
    setVal:(id,value)=>{d.getElementById(id).value=value;},
    setFechaMX:()=>{},closeModal:()=>{},toggleLeadOtros:()=>{},
    fechaISOLocal:()=> '2026-12-21',sumarMesesISO:()=> '2030-01-01'
  });
  w.editingLeadId='recent-approved';
  w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'aprobado_no_contesta');
  assert.equal(w.store.leads.find(l=>l.id==='recent-approved').estado,'aprobado','Opening archive does not archive');
  q('#lead-causa-archivo').value='no_quiso';
  assert.equal(q('#lead-causa-archivo').value,'no_quiso','The preselected reason can be changed');
  w.editingLeadId='manual';
  w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'imss_activo','NSS review defaults to IMSS active');
  assert.equal(lead.estado,'semanas','Opening archive does not alter the record');
  lead.estado='sindos';w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'imss_activo','SINDOS review defaults to IMSS active');
  lead.estado='archivado';lead.causaArchivoId='no_contesta';w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'no_contesta','Previously archived cause remains unchanged');
  delete lead.causaArchivoId;lead.estado='semanas';
  // Exact Meta response shape reported by the advisor: unknown IMSS, recent
  // withdrawal, unknown weeks. Retain the questionnaire-specific reason.
  w.editingLeadId='meta';
  meta.metaLead.answers={imss_status_declared:'no_estoy_seguro_necesito_que_lo_revisen',
    previous_withdrawal_declared:'sí,_hace_menos_de_5_años.',weeks_declared:'no_estoy_seguro_prefiero_que_lo_revisen'};
  assert.equal(w.cyaMetaQualification(meta).recent,true);
  for(const stage of ['semanas','sindos']){
    meta.estado=stage;w.archivarLead();
    assert.equal(q('#lead-causa-archivo').value,'retiro_5_cuestionario');
    assert.equal(meta.estado,stage,'Opening the modal does not archive');
  }
  meta.elegibilidad={fechaRetiro:'2026-01-10'};w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'retiro_menos_5','Verified recent date still wins');
  delete meta.elegibilidad;meta.causaArchivoId='no_contesta';w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'no_contesta','Saved reason remains');
  delete meta.causaArchivoId;meta.metaLead.answers.imss_status_declared='opcion_b_si_estoy_cotizando';w.archivarLead();
  assert.equal(q('#lead-causa-archivo').value,'imss_activo','Active IMSS classification still wins if both are declared');
  meta.metaLead.answers={};meta.estado='semanas';w.editingLeadId='manual';
  w.CA_ORG_ID='other';w.archivarLead();
  assert.notEqual(q('#lead-causa-archivo').value,'imss_activo','Other organizations unchanged');
  w.CA_ORG_ID='ca000000-0000-4000-8000-000000000001';
  q('#modal-archivar-lead').classList.remove('open');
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
  assert(lead.fechaEntradaAprobado);
  assert.deepEqual(approvedIds(),['manual','recent-approved','legacy-approved']);
  sync(false);await pause(20);
  assert.equal(stage('manual'),'sindos','Failed sync puts card back');
  assert.equal(lead.fechaEntradaAprobado,undefined,'Failed sync restores the prior timestamp');
  assert.equal(q('#lead-estado').value,'sindos');assert.equal(preview,1);
  clickStage('aprobado');await pause(330);sync(true);await pause(20);
  const logged=lead.fechaEntradaAprobado;
  assert(logged);
  w.cyaRegistrarEntradaAprobado(lead,'aprobado');
  assert.equal(lead.fechaEntradaAprobado,logged,'Edits in approved do not reset the approval date');
  w.renderPage('leads');await pause(20);
  assert.equal(q('.aprobado [data-lead-id]').dataset.leadId,'manual','Initial render preserves the approval date ordering');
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
