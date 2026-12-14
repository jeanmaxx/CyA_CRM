'use strict';
const assert=require('node:assert/strict'), {readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
async function run(){
 const dom=new JSDOM('<main></main>',{runScripts:'outside-only',url:'https://crm.example.test'});
 const w=dom.window,d=w.document,c={id:'s1',nombre:'Ficticia <1>',servicio:'retiro_desempleo',asesorId:'advisor'};
 let settings={enabled:true,batch:true};
 const calls=[], prompts=[], toasts=[];
 Object.assign(w,{sesionActiva:{id:'advisor',rol:'advisor'},CA_ORG_ID:'cya',store:{clientes:[c]},
  isAdmin:()=>['admin','tech_admin'].includes(w.sesionActiva.rol),showToast:(message)=>toasts.push(message),
  syncVersions:{clients:{s1:'version-original'}},syncBaseline:{clients:{s1:{id:'s1'}}},
  cloudClientRows:()=>w.store.clientes.map(row=>({id:row.id,payload:row})),
  syncDiff:()=>[],confirm:message=>{prompts.push(message);return true;},
  supabaseClient:{async rpc(name,args){
   calls.push([name,args]);if(name==='crm_historical_contract_settings')return {data:settings};
   return {data:args.p_items.map(x=>({id:x.id,closed:x.id==='cierre-terminado',updated_at:'nueva-version',...(x.source?{
    confirmation:{fuente:x.source,fechaGeneracion:x.date,nota:x.note},entry:{tipo:'contrato',texto:'Confirmado · '+x.note,fecha:'2026-12-06'},fechaCierre:null}:{} )}))};
  }}});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const code=readFileSync('app-historical-contracts.js','utf8');
 const core7=readFileSync('app-core-07.js','utf8');
 w.eval(core7.slice(core7.indexOf('function cyaRegistrosUnicos'),core7.indexOf('function cyaProspectosSinConvertir')));
 w.eval(readFileSync('app-core-02a.js','utf8'));
 const workflow=readFileSync('app-workflow.js','utf8');
 const request=workflow.match(/^function fechaSolicitudCliente[^\n]+/m)[0];
 w.eval(request);
 Object.assign(w,{
   fmtDate:v=>v||'—',etiquetaSolicitudCliente:c=>w.fechaSolicitudCliente(c)||'—',
   escapeHTMLBasico:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
   __cyaClientActivitiesV2:{statuses:()=>[{id:'contrato',state:'done'}]}
 });
 w.eval(code);
 try{
   const api=w.CyaHistoricalContracts; await api.load();
   assert.equal(api.controls(),'','Advisors cannot see the batch even if settings were spoofed in the UI');
   const shell=d.querySelector('main');
   assert.equal(api.section({...c,asesorId:'someone-else'}),'');
   assert.equal(api.section({...c,historialContratos:[{id:'word'}]}),'');
   delete w.__cyaClientActivitiesV2;
   w.eval(readFileSync('app-client-activities-v2.js','utf8'));
   c.contratoFirmado=true;
   shell.innerHTML=w.cyaClientesEtapasCelda(c,['contrato','Contrato']);
   const milestone=shell.querySelector('button');
   assert.match(milestone.className,/is-skipped/);
   milestone.click();
   const dialog=d.querySelector('.cya-hc-individual'), form=dialog.querySelector('form'), submit=form.querySelector('[type=submit]');
   assert.equal(submit.disabled,true);
   assert.equal(form.querySelectorAll('[data-hc-source]').length,2);
   assert.equal(form.querySelector('[data-hc-close-date]'),null);
   const manualBox=form.querySelector('[data-hc-source="manual"]'), crm=form.querySelector('[data-hc-source="crm"]');
   const date=form.querySelector('[data-hc-generation="crm"]');
   manualBox.click();crm.click();
   assert.equal(manualBox.checked,false);assert.equal(crm.checked,true);
   assert.equal(submit.disabled,false);assert.equal(date.disabled,false);
   date.value='30/02/2020';
   submit.click();
   assert.match(form.textContent,/Revisa la fecha/);assert.equal(calls.length,1);
   date.value='15/06/2020';
   form.querySelector('[data-hc-note]').value=' Revisión <documento> ';
   w.syncVersions.clients.s1='changed';
   submit.click();assert.match(form.textContent,/expediente cambió/);assert.equal(calls.length,1);
   w.syncVersions.clients.s1='version-original';
   submit.click();
   await new Promise(resolve=>w.setTimeout(resolve,0));
   assert.equal(calls[1][0],'crm_confirm_historical_contracts');assert.equal(calls[1][1].p_batch,false);
   const first=calls[1][1].p_items[0];
   assert.equal(first.source,'crm');assert.equal(first.date,'2020-06-15');assert.equal(first.expected,'version-original');assert.equal(first.note,'Revisión <documento>');
   assert.equal(first.closedDate,undefined);assert.equal(prompts.length,0);
   assert.equal(d.querySelector('dialog'),null);
   assert.equal(w.__cyaClientActivitiesV2.flags(w.store.clientes[0]).contrato,true);
   assert.equal(w.syncVersions.clients.s1,'nueva-version');
   assert.match(api.section(w.store.clientes[0]),/Contrato generado en CRM/);
   assert.match(api.section(w.store.clientes[0]),/Revisión &lt;documento&gt;/);
   const dossier={...c,id:'single-inline',contratoFirmado:false};
   w.store.clientes.push(dossier);w.syncVersions.clients[dossier.id]='version-inline';w.syncBaseline.clients[dossier.id]={id:dossier.id};
   shell.innerHTML=api.section(dossier);
   const inline=shell.querySelector('[data-hc-inline]');
   assert.equal(inline.querySelectorAll('input[type=checkbox]').length,1);
   assert.equal(inline.querySelector('.cya-hc-simple-details').hidden,true);
   inline.querySelector('[data-hc-source="manual"]').click();
   assert.equal(inline.querySelector('.cya-hc-simple-details').hidden,false);
   inline.querySelector('[type=submit]').click();
   await new Promise(resolve=>w.setTimeout(resolve,0));
   assert.equal(calls[2][1].p_items[0].source,'manual');assert.equal(calls[2][1].p_items[0].date,null);
   assert.match(shell.textContent,/Contrato generado manualmente/);assert.match(shell.textContent,/No disponible/);
   assert.equal(w.store.clientes.find(x=>x.id===dossier.id).contratoFirmado,false);
   assert.equal(toasts.at(-1),'Contrato confirmado');
   api.clear();
   w.__cyaClientActivitiesV2={statuses:()=>[{id:'contrato',state:'done'}]};
   w.sesionActiva={id:'op',rol:'admin'};await api.load();
   assert.equal(api.controls(),'','Ops admins must never see batch even with a stale flag');
   w.sesionActiva.rol='tech_admin';assert.match(api.controls(),/Ocultar herramienta/);
   const make=(id,month,extras={})=>({...c,id,nombre:id,fechaRegistro:'2026-01-01',fechaSolicitudManual:'2026-'+month+'-18',...extras});
   const nov=Array.from({length:51},(_,i)=>make('Noviembre '+i,'11'));
   const oct=make('Álvaro Octubre','10',{etapa:'solicitud_realizada',estadoPago:'Pendiente'}),manual=make('Ya histórico','11',{contratoHistorico:{fuente:'manual'}}),
     generated=make('PDF existente','11',{historialContratos:[{id:'document'}]}),
     attended=make('Caso atendido','09',{archivado:true,fechaCierre:'2026-10-02'}),
     monthOnly=make('Atendido con mes','04',{archivado:true,mesConclusionHistorica:'2026-03'}),
     unknown=make('Sin solicitud','07',{fechaSolicitudManual:''}),
     incomplete=make('No listar','11',{descartado:true});
   w.store.clientes=[...nov,nov[0],oct,manual,generated,attended,monthOnly,unknown,incomplete];
   for(const c of w.store.clientes)w.syncVersions.clients[c.id]='real-version';
   shell.innerHTML=api.controls();shell.querySelector('[data-hc-batch]').click();
   const batch=d.querySelector('.cya-hc-batch'),picker=batch.querySelector('[data-hc-month]'),
     rows=batch.querySelector('[data-hc-rows]'),pending=batch.querySelector('[data-hc-pending]'),
     search=batch.querySelector('[data-hc-search]'),count=batch.querySelector('[data-hc-count]'),
     master=batch.querySelector('[data-hc-select-visible]');
   const desktop=()=>[...rows.querySelectorAll('tbody [data-hc-check]')];
   assert.equal(picker.value,'2026-11');assert.match(picker.textContent,/Noviembre 2026 · 51 pendientes/);
   assert.equal(desktop().length,51,'No duplicate rows and no stray months');
   assert.match(rows.textContent,/Por defecto: 18\/11\/2026/);
   assert.equal(rows.querySelectorAll('thead th').length,16);
   assert.equal(rows.querySelectorAll('[data-cya-activity],button[onclick]').length,0,'Preview cannot click milestones or edit records');
   assert.match(rows.querySelector('tbody [role=img]').getAttribute('aria-label'),/Contrato · Confirmado/);
   assert.equal(rows.querySelectorAll('.cya-hc-mobile [data-hc-check]').length,51);
   pending.click();assert.match(rows.textContent,/Histórico confirmado/);assert.match(rows.textContent,/Generado en CRM/);
   assert.doesNotMatch(rows.textContent,/No listar/);pending.click();
   assert.equal(master.checked,false); assert.equal(master.disabled,false);
   master.click();
   assert.equal(desktop().filter(b=>b.checked).length,50);assert.match(count.textContent,/50 seleccionados/);
   assert.equal(picker.disabled,true);assert.match(batch.querySelector('[role=status]').textContent,/Quedó 1 expediente visible/);
   assert.equal(master.checked,false);assert.equal(master.indeterminate,true);assert.equal(desktop().at(-1).checked,false);
   assert.equal(rows.querySelectorAll('.cya-hc-mobile [data-hc-check]:checked').length,50);
   desktop()[0].click();assert.equal(desktop().filter(b=>b.checked).length,49);
   assert.equal(rows.querySelector('.cya-hc-mobile [data-hc-check]').checked,false);
   desktop()[50].click();assert.equal(desktop().filter(b=>b.checked).length,50);
   search.value='Noviembre 50';search.dispatchEvent(new w.Event('input'));
   assert.equal(master.checked,true);assert.match(count.textContent,/49 fuera del filtro/);
   master.click();assert.equal(desktop()[0].checked,false);assert.match(count.textContent,/49 seleccionados/);
   master.click();assert.equal(desktop()[0].checked,true);assert.match(count.textContent,/50 seleccionados/);
   search.value='sin coincidencias';search.dispatchEvent(new w.Event('input'));
   assert.equal(master.disabled,true);assert.match(count.textContent,/50 fuera del filtro/);
   search.value='';search.dispatchEvent(new w.Event('input'));
   batch.querySelector('[data-hc-clear]').click();
   assert.equal(picker.disabled,false);assert.match(count.textContent,/0 seleccionados/);
   picker.value='2026-10';picker.dispatchEvent(new w.Event('change'));
   assert.equal(desktop().length,2);assert.match(rows.textContent,/Mes de solicitud/);assert.match(rows.textContent,/Mes de conclusión/);
   search.value='alvaro';search.dispatchEvent(new w.Event('input'));
   assert.equal(desktop().length,1);assert.match(rows.textContent,/Álvaro Octubre/);
   search.value='';search.dispatchEvent(new w.Event('input'));
   picker.value='2026-03';picker.dispatchEvent(new w.Event('change'));
   assert.match(rows.textContent,/Marzo 2026 · día sin confirmar/);
   picker.value='unknown';picker.dispatchEvent(new w.Event('change'));
   assert.equal(desktop().length,1);assert.match(rows.textContent,/Sin solicitud/);assert.match(rows.textContent,/Sin solicitud registrada/);
   assert.equal(calls.filter(([name])=>name==='crm_confirm_historical_contracts').length,2,'Opening, filtering and selecting alone never submits a batch');
   picker.value='2026-10';picker.dispatchEvent(new w.Event('change'));
   master.click();assert.equal(master.checked,true);assert.equal(master.indeterminate,false);
   desktop()[1].click();assert.equal(master.indeterminate,true);
   master.click();assert.equal(desktop().filter(b=>b.checked).length,2);
   batch.querySelector('[data-hc-close-month]').value='2026-10';
   const exact=rows.querySelector('tbody [data-hc-close-date]');
   exact.value='15/10/2026';exact.dispatchEvent(new w.Event('input',{bubbles:true}));
   search.value='alvaro';search.dispatchEvent(new w.Event('input'));
   batch.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
   await new Promise(resolve=>w.setTimeout(resolve,0));
   const sent=calls.at(-1)[1];
   assert.match(prompts.at(-1),/incluye 1 fuera del filtro/);
   assert.equal(sent.p_batch,true);
   assert.equal(sent.p_items[0].closedDate,'2026-10-15');assert.equal(sent.p_items[0].closedMonth,null);
   assert.equal(sent.p_items[1].closedDate,null);assert.equal(sent.p_items[1].closedMonth,'2026-10');
   api.clear();
   await api.load();
   const toClose=make('cierre-terminado','09',{nombre:'Caso recién cerrado'});
   const pendingClient=make('pago-pendiente','09',{nombre:'Activo con pago pendiente',etapa:'solicitud_realizada',estadoPago:'Pendiente'});
   const archivedClient=make('ya-atendido','09',{nombre:'Caso ya atendido',archivado:true,fechaCierre:'2026-09-15'});
   w.stageLabel=s=>s==='solicitud_realizada'?'Solicitud realizada':s;
   w.store.clientes=[toClose,pendingClient,archivedClient];
   for(const c of w.store.clientes)w.syncVersions.clients[c.id]='recent';
   shell.innerHTML=api.controls();shell.querySelector('[data-hc-batch]').click();
   const next=d.querySelector('.cya-hc-batch');
   next.querySelector('[data-hc-select-visible]').click();
   next.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
   await new Promise(resolve=>w.setTimeout(resolve,0));
   const details=next.querySelector('[data-hc-rows]').textContent;
   assert.match(next.querySelector('[role=status]').textContent,/Contratos confirmados: 3 · Nuevos en Clientes atendidos: 1/);
   assert.match(details,/Siguen activos \(1\)/);
   assert.match(details,/Activo con pago pendiente · Etapa: Solicitud realizada · Pago: Pendiente/);
   assert.match(details,/Ya estaban atendidos \(1\)/);
   assert.match(details,/Caso ya atendido/);assert.doesNotMatch(details,/Caso recién cerrado/);
   api.clear();
   settings={enabled:false,batch:false};await api.load();assert.equal(api.controls(),'');
   assert.match(api.section({...c,contratoHistorico:{fuente:'manual',fechaGeneracion:null}}),/No disponible/);
   console.log('PASS CRM DOM: date optional and validated, advisor scoping, explicit confirmation, monthly batch, date grouping, role and disabled rollout');
 }finally{w.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
