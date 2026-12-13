'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=n=>fs.readFileSync(path.join(__dirname,'..',n),'utf8');
const settle=async fn=>{
 const until=Date.now()+2000;
 while(!fn()){if(Date.now()>until)throw Error('Config status did not settle');await new Promise(r=>setTimeout(r,5));}
};
async function run(){
 const dom=new JSDOM('<main></main>',{url:'http://localhost/app',runScripts:'outside-only'});
 const w=dom.window, panel=w.document.querySelector('main'), calls=[];
 let late;
 try{
  w.sesionActiva={id:'first'};
  w.CA_ORG_ID='synthetic';
  w.supabaseClient={functions:{invoke(name,{body}){
   assert.equal(name,'manage-lead-integration');
   const viewer=w.sesionActiva.id;
   calls.push({viewer,action:body.action});
   if(viewer==='first')return new Promise(resolve=>late=resolve);
   return Promise.resolve({data:{integration:{enabled:true,config:{sheetUrl:'https://docs.google.com/spreadsheets/d/synthetic-second',sheetName:'Second'}}}});
  }}};
  w.leadsVistaActual=()=>[];w.clientesVistaActual=()=>[];
  w.navigate=function(page){
   if(page==='rendimiento')panel.innerHTML=w.renderAdvertisingPerformance();
   if(page==='cuenta')panel.innerHTML='<div class="account-sections"></div>';
  };
  w.renderPage=w.navigate;
  for(const file of ['app-advertising-metrics.js','app-advertising-performance.js','app-meta-leads-settings.js'])w.eval(read(file));
  w.cyaAdvertisingOpenSettings();
  await settle(()=>calls.length===1);
  assert.equal(calls[0].action,'status');
  w.sesionActiva={id:'second'};
  w.cyaAdvertisingOpenSettings();
  await settle(()=>w.document.getElementById('cya-meta-sheet-name')?.value==='Second');
  late({data:{integration:{enabled:true,config:{sheetUrl:'https://docs.google.com/spreadsheets/d/synthetic-first',sheetName:'First'}}}});
  await new Promise(r=>setTimeout(r,10));
  assert.equal(w.document.getElementById('cya-meta-sheet-name').value,'Second');
  assert.equal(panel.querySelector('[data-cya-meta-settings-host] #cya-meta-settings-card')!==null,true);
  w.navigate('cuenta');
  await settle(()=>panel.querySelector('.account-sections #cya-meta-settings-card')!==null);
  assert.equal(panel.querySelectorAll('#cya-meta-settings-card').length,1);
  assert.equal(panel.querySelector('#cya-meta-sheet-name').value,'Second');
  assert.deepEqual(calls,[{viewer:'first',action:'status'},{viewer:'second',action:'status'},{viewer:'second',action:'status'}],
   'Changing surfaces refreshes status but does not rotate, synchronize, or toggle Meta');
  console.log('PASS: shared Meta configuration, no connection changes, late response isolation, and legacy shortcut');
 }finally{w.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
