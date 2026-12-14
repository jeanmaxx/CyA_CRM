'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const code=fs.readFileSync('app-client-financial-record.js','utf8');
async function test(){
 const {window:w}=new JSDOM('<main></main>',{url:'https://crm.example.invalid',runScripts:'outside-only'});
 const d=w.document,c={id:'s1',nombre:'Prueba <segura>',asesorId:'advisor',montoAfore:34000,honorarios:10000,
   comision:4700,colaboradorId:'collab',colPct:40};
 try{
   const calls=[];let accept=false,dirty=false,flag=true,status='';
   Object.assign(w,{CA_ORG_ID:'org',sesionActiva:{id:'advisor',rol:'asesor'},store:{clientes:[c]},syncFlight:null,
     syncVersions:{clients:{s1:'version-original'}}, syncDiff:()=> dirty?[{}]:[],
     confirm:()=>accept,showToast:s=>{status=s;}, colaboradorDeCliente:x=>x.colaboradorId?{}:null,
     comisionEfectiva:x=>x.comision??x.comisionCalc,comisionDelColaborador:x=>x.comision*x.colPct/100,
     supabaseClient:{async rpc(name,args){
       calls.push([name,args]);if(name==='crm_financial_record_enabled')return {data:flag};
       return {data:{id:args.p_id,updated_at:'new-version',changed:true}};
     }}
   });
   w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
   w.eval(code);const api=w.CyaClientFinancialRecord;
   assert.equal(api.read(c).neto,24000);assert.equal(api.read(c).asesor,2820);assert.equal(api.read(c).empresa,5300);
   assert.equal(api.read({montoRetiro:0,montoAfore:34000,honorarios:0,honorariosCalc:8000}).montoRetiro,0);
   assert.equal(api.read({honorarios:0,honorariosCalc:8000}).honorarios,0);
   assert.equal(api.read({honorariosCalc:8000}).honorariosReferencia,true);
   assert.equal(api.read({montoAfore:34000}).neto,null);
   assert.equal(api.blocked({estadoPago:'PAgo Recibído completo'}),true);
   assert.equal(api.blocked({estadoPago:'Pago parcial'}),false);
   assert.throws(()=>api.parseChange('honorarios','1.009'));
   await api.load();assert.equal(api.enabled(),true);
   assert.equal(api.launcher({...c,asesorId:'other'}),'');
   assert.equal(api.launcher({...c,estadoPago:'Cobrado'}),'');
   const partial={montoRetiro:99,honorarios:0,comision:0};
   api.preserve(c,partial);assert.equal(partial.montoRetiro,undefined);assert.equal(partial.honorarios,c.honorarios);
   const main=d.querySelector('main');main.innerHTML=api.launcher(c);
   dirty=true;main.querySelector('button').click();assert.match(status,/otros cambios/);
   dirty=false;main.querySelector('button').click();const dlg=d.querySelector('dialog'),form=dlg.querySelector('form');
   assert.match(dlg.textContent,/Prueba <segura>/);
   dlg.querySelector('[data-financial-key=honorarios]').value='7500';
   dlg.querySelector('[data-reason]').value='Acuerdo aprobado para este cliente';
   form.dispatchEvent(new w.Event('submit',{cancelable:true}));
   assert.equal(calls.length,1,'No write on cancel');
   accept=true;form.dispatchEvent(new w.Event('submit',{cancelable:true}));
   await new Promise(r=>w.setTimeout(r,0));
   assert.equal(calls.length,2);assert.equal(calls[1][0],'crm_update_client_financial_record');
   assert.equal(calls[1][1].p_expected,'version-original');
   assert.equal(JSON.stringify(calls[1][1].p_changes),JSON.stringify({honorarios:7500}));
   assert.match(dlg.textContent,/Guardado/);
   flag=false;await api.load();assert.equal(api.launcher(c),'');assert.equal(d.querySelector('dialog'),null);
   console.log('PASS DOM stage 5: shared figures, scoped edit, payment lock, version, explicit confirmation');
 }finally{w.close();}
}
test().catch(err=>{console.error(err);process.exitCode=1;});
