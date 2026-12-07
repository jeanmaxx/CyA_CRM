'use strict';
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const doc=new JSDOM(fs.readFileSync('app/index.html','utf8'),{runScripts:'outside-only',url:'https://example.test'});
const w=doc.window,d=w.document,q=s=>d.querySelector(s);
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
const profile='20000000-0000-4000-8000-000000000002';
const id='20000000-0000-4000-8000-000000000003';
let writes=[],ren=0,notify='',fault=false;
Object.assign(w,{CA_ORG_ID:'test-org',cloudReady:true,sesionActiva:{id:'test-user',rol:'admin'},cloudHasModule:k=>k==='prospects',
 CyaCommercialDirectory:{enabled:()=>true},cloudKnownIds:{leads:new Set()},cloudCleanObject:x=>x,
 cloudLeadRows:()=>w.store.leads.map(r=>({id:r.id,payload:r})),syncBaseline:{},syncVersions:{},
 renderPage:()=>{ren++;},showToast:x=>{notify=x;},confirm:()=>true,
 store:{leads:[],colaboradores:[{id:'col1',asesorId:profile,nombre:'Colaborador de prueba'}]},
 supabaseClient:{from:()=>({select(){return this},eq(){return this},order(){return this},async limit(){return {count:1,data:[{id,profile_id:profile,full_name:'Asesor de prueba'}]}}}),
 async rpc(name,params){writes.push({name,params});if(fault)return {error:{code:'PT409',message:'Renglón 2: esta CURP ya está registrada.'}};
 return {data:params.p_rows.map((r,i)=>({record_id:'test-'+i,record_updated_at:'1',record_payload:{...r,estado:'reconsulta'}}))};}}
});
function change(node,value){node.value=value;node.dispatchEvent(new w.Event('change',{bubbles:true}));}
function set(row,key,value){row.querySelector('[data-field='+key+']').value=value;}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 try{
  w.eval(fs.readFileSync('app-quick-capture.js','utf8'));
  w.sesionActiva.rol='asesor';assert(!w.CyaQuickCapture.enabled());await w.CyaQuickCapture.open();assert(!q('.cya-qc-dialog'));
  w.sesionActiva.rol='admin';await w.CyaQuickCapture.open();assert(q('.cya-qc-dialog').open);
  assert(q('.cya-qc-row .cya-qc-fields #cya-qc-advisor'));assert(!q('.cya-qc-row details').open);
  assert.equal(q('#cya-qc-save').textContent,'Guardar');
  change(q('#cya-qc-advisor'),id);change(q('#cya-qc-collab'),'col1');q('#cya-qc-add').click();
  const [a,b]=d.querySelectorAll('.cya-qc-row');
  for(const r of [a,b]){set(r,'curp','XAXX010101HNERXX09');set(r,'nombre','Persona ficticia');set(r,'telefono','+52 442 000 0101');}
  q('#cya-qc-save').click();await tick();assert.equal(writes.length,0);assert.match(b.textContent,/CURP repetida/);
  set(b,'curp','XEXX010101MNERXX08');set(b,'afore','Coppel');change(b.querySelector('[data-colab]'),'__none');
  fault=true;q('#cya-qc-save').click();await tick();assert.equal(w.store.leads.length,0);assert(q('.cya-qc-dialog').open);assert.equal(b.querySelector('[data-field=afore]').value,'Coppel');
  fault=false;q('#cya-qc-save').click();await tick();
  assert.equal(writes[1].name,'crm_quick_capture_leads');assert.equal(writes[1].params.p_advisor,id);
  assert.deepEqual(Array.from(writes[1].params.p_rows,r=>r.colaboradorId),['col1',null]);assert.equal(writes[1].params.p_rows[0].telefono,'4420000101');
  assert.equal(w.store.leads.length,2);assert.equal(w.syncVersions.leads['test-1'],'1');assert.equal(ren,1);assert.match(notify,/2 prospectos guardados/);assert(!q('.cya-qc-dialog'));
  const panel=q('#tab-datos-extra'),parent=panel.parentNode;
  const group=d.createElement('div');group.className='form-group';group.innerHTML='<input id="fc-afore" value="Coppel">';parent.append(group);
  w.CyaClientCaptureDetails.open();assert(q('#tab-contacto details.cya-qc-client-extra').open);
  assert.equal(q('#tab-datos-extra'),panel);assert(q('#tab-contacto #fc-afore'));assert.equal(d.querySelectorAll('#fc-afore').length,1);
  w.CyaClientCaptureDetails.reset();assert.equal(panel.parentNode,parent);assert.equal(group.parentNode,parent);
  assert(!q('#tab-contacto details.cya-qc-client-extra'));assert.equal(q('#fc-afore').value,'Coppel');
  console.log('PASS quick capture: admin scope, duplicate and error recovery, direct save, CRM sync baseline and open client details.');
 }finally{w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
