'use strict';
const assert=require('node:assert/strict'), {readFileSync}=require('node:fs'),{JSDOM}=require('jsdom');
async function run(){
 const dom=new JSDOM('<main></main>',{runScripts:'outside-only',url:'https://crm.example.test'});
 const w=dom.window,d=w.document,c={id:'s1',nombre:'Ficticia <1>',servicio:'retiro_desempleo',asesorId:'advisor'};
 let settings={enabled:true,batch:true};
 const calls=[];
 Object.assign(w,{sesionActiva:{id:'advisor',rol:'advisor'},CA_ORG_ID:'cya',store:{clientes:[c]},
  syncVersions:{clients:{s1:'version-original'}},syncDiff:()=>[],confirm:()=>true,
  supabaseClient:{async rpc(name,args){
   calls.push([name,args]);if(name==='crm_historical_contract_settings')return {data:settings};
   return {data:args.p_items.map(x=>({id:x.id,closed:false,updated_at:'nueva-version'}))};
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
   shell.innerHTML=api.section(c);
   shell.querySelector('button').click();
   const dialog=d.querySelector('dialog'), form=dialog.querySelector('form'), submit=form.querySelector('[type=submit]');
   assert.equal(submit.disabled,true);assert.match(dialog.textContent,/Ficticia <1>/);
   dialog.querySelector('[data-hc-check]').click();
   assert.equal(submit.disabled,false);
   const date=dialog.querySelector('[data-hc-date]');
   const closeDate=dialog.querySelector('[data-hc-close-date]');
   date.value='30/02/2020';date.dispatchEvent(new w.Event('input'));
   form.dispatchEvent(new w.Event('submit',{cancelable:true}));
   assert.match(form.textContent,/Revisa la fecha/);assert.equal(calls.length,1);
   date.value='15/06/2020';date.dispatchEvent(new w.Event('input'));
   closeDate.value='20/07/2020';closeDate.dispatchEvent(new w.Event('input'));
   form.dispatchEvent(new w.Event('submit',{cancelable:true}));
   await new Promise(resolve=>w.setTimeout(resolve,0));
   assert.equal(calls[1][0],'crm_confirm_historical_contracts');assert.equal(calls[1][1].p_batch,false);
   assert.equal(calls[1][1].p_items[0].date,'2020-06-15');assert.equal(calls[1][1].p_items[0].expected,'version-original');assert.equal(calls[1][1].p_items[0].closedDate,'2020-07-20');
   assert.match(form.textContent,/Confirmados: 1/);
   api.clear();
   w.sesionActiva={id:'op',rol:'admin'};await api.load();
   assert.equal(api.controls(),'','Ops admins must never see batch even with a stale flag');
   w.sesionActiva.rol='tech_admin';assert.match(api.controls(),/Ocultar herramienta/);
   const make=(id,month,extras={})=>({...c,id,nombre:id,fechaRegistro:'2026-01-01',fechaSolicitudManual:'2026-'+month+'-18',...extras});
   const nov=Array.from({length:51},(_,i)=>make('Noviembre '+i,'11'));
   const oct=make('Álvaro Octubre','10'),manual=make('Ya histórico','11',{contratoHistorico:{fuente:'manual'}}),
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
     search=batch.querySelector('[data-hc-search]'),count=batch.querySelector('[data-hc-count]');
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
   desktop().forEach(b=>b.click());
   assert.equal(desktop().filter(b=>b.checked).length,50);assert.match(count.textContent,/50 seleccionados/);
   assert.equal(picker.disabled,true);assert.match(batch.querySelector('[role=status]').textContent,/límite es de 50/);
   assert.equal(rows.querySelectorAll('.cya-hc-mobile [data-hc-check]:checked').length,50);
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
   assert.equal(calls.filter(([name])=>name==='crm_confirm_historical_contracts').length,1,'Opening, filtering and selecting alone never submits a batch');
   picker.value='2026-10';picker.dispatchEvent(new w.Event('change'));
   desktop().forEach(b=>b.click());
   batch.querySelector('[data-hc-close-month]').value='2026-10';
   const exact=rows.querySelector('tbody [data-hc-close-date]');
   exact.value='15/10/2026';exact.dispatchEvent(new w.Event('input',{bubbles:true}));
   batch.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
   await new Promise(resolve=>w.setTimeout(resolve,0));
   const sent=calls.at(-1)[1];
   assert.equal(sent.p_batch,true);
   assert.equal(sent.p_items[0].closedDate,'2026-10-15');assert.equal(sent.p_items[0].closedMonth,null);
   assert.equal(sent.p_items[1].closedDate,null);assert.equal(sent.p_items[1].closedMonth,'2026-10');
   api.clear();
   settings={enabled:false,batch:false};await api.load();assert.equal(api.controls(),'');
   assert.match(api.section({...c,contratoHistorico:{fuente:'manual',fechaGeneracion:null}}),/No disponible/);
   console.log('PASS CRM DOM: date optional and validated, advisor scoping, explicit confirmation, monthly batch, date grouping, role and disabled rollout');
 }finally{w.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
