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
   return {data:[{id:'s1',closed:false,updated_at:'nueva-version'}]};
  }}});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const code=readFileSync('app-historical-contracts.js','utf8');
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
   date.value='30/02/2020';date.dispatchEvent(new w.Event('input'));
   form.dispatchEvent(new w.Event('submit',{cancelable:true}));
   assert.match(form.textContent,/Revisa la fecha/);assert.equal(calls.length,1);
   date.value='15/06/2020';date.dispatchEvent(new w.Event('input'));
   form.dispatchEvent(new w.Event('submit',{cancelable:true}));
   await new Promise(resolve=>w.setTimeout(resolve,0));
   assert.equal(calls[1][0],'crm_confirm_historical_contracts');assert.equal(calls[1][1].p_batch,false);
   assert.equal(calls[1][1].p_items[0].date,'2020-06-15');assert.equal(calls[1][1].p_items[0].expected,'version-original');
   assert.match(form.textContent,/Confirmados: 1/);
   api.clear();
   w.sesionActiva={id:'op',rol:'admin'};await api.load();
   assert.match(api.controls(),/Regularizar contratos por lote/);assert.doesNotMatch(api.controls(),/Ocultar herramienta/);
   w.sesionActiva.rol='tech_admin';assert.match(api.controls(),/Ocultar herramienta/);
   settings={enabled:false,batch:false};await api.load();assert.equal(api.controls(),'');
   assert.match(api.section({...c,contratoHistorico:{fuente:'manual',fechaGeneracion:null}}),/No disponible/);
   console.log('PASS CRM DOM: date optional and validated, advisor scoping, explicit confirmation, batch role and disabled rollout');
 }finally{w.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
