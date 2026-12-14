'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {PGlite}=require('@electric-sql/pglite');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const ids=Array.from({length:7},(_,i)=>'00000000-0000-4000-a000-'+String(i+1).padStart(12,'0'));
const [actor,brenda,emma,director,outsider,org,otherOrg]=ids;
const sheet=n=>'https://docs.google.com/spreadsheets/d/synthetic-'+n+'/edit';
const settle=async fn=>{
 const until=Date.now()+4000;
 while(!fn()){if(Date.now()>until)throw Error('No se completó la vista');await new Promise(r=>setTimeout(r,5));}
};
async function ui(){
 const dom=new JSDOM('<main></main>',{url:'http://localhost/app',runScripts:'outside-only'});
 const w=dom.window,b=w.document.querySelector('main'),calls=[];
 let workspace,manager='tech_admin',late,started=false,view=brenda;
 w.sesionActiva={id:actor,rol:'tech_admin'};w.CA_ORG_ID=org;
 const lookup={ [brenda]:null, [emma]:{id:ids[4],updated_at:'ts',enabled:true,config:{sheetName:'Personal',sheetUrl:sheet('personal')}} };
 const client={from(){return {select(){return this},eq(){return this},then(resolve){return Promise.resolve({data:[{advisor_id:brenda},{advisor_id:emma}]}).then(resolve)}}},
 functions:{invoke(_,o){
  const {body}=o;calls.push(body);
  if(body.action==='status'&&body.target_advisor_id===brenda&&!started){started=true;return new Promise(resolve=>late=resolve);}
  if(body.action==='create_or_rotate')return Promise.resolve({data:{target_advisor_id:body.target_advisor_id,token:'synthetic-secret',endpoint:'https://example.invalid',integration:{id:ids[4],updated_at:'new-ts',enabled:true,config:{sheetName:body.sheet_name,sheetUrl:body.sheet_url}}}});
  return Promise.resolve({data:{target_advisor_id:body.target_advisor_id,integration:lookup[body.target_advisor_id]}});
 }}};
 w.showToast=()=>{};w.supabaseClient=client;w.eval(read('app-advertising-workspace-ui.js'));w.eval(read('app-meta-leads-settings.js'));
 workspace=w.CyaAdvertisingWorkspaceUI.create({context:()=>({actorId:actor,organizationId:org,role:manager,client}),
  data:{},model:{},providers:{campaigns:async()=>[],requestedOwner:()=>view,selectOwner:v=>{view=v},ownerName:v=>v===brenda?'Brenda Uribe':'Emmanuel'},
  repaint:()=>{b.innerHTML=workspace.render();}});
 for(const event of ['click','change'])w.document.addEventListener(event,workspace.onEvent);
 try{
  await workspace.enter();
  assert.match(b.textContent,/Aún no hay una campaña/);
  b.querySelector('[data-aw-tab="Configuración"]').click();
  await settle(()=>typeof late==='function');
  const switchTo=async value=>{const select=b.querySelector('select[name=owner]');select.value=value;select.dispatchEvent(new w.Event('change',{bubbles:true}));};
  assert.equal(b.querySelector('select[name=owner]').value,brenda);
  await switchTo(emma);
  await settle(()=>b.querySelector('#cya-meta-sheet-name')?.value==='Personal');
  late({data:{target_advisor_id:brenda,integration:null}});
  await new Promise(r=>setTimeout(r,10));
  assert.equal(b.querySelector('#cya-meta-sheet-name').value,'Personal');
  await switchTo(brenda);
  await settle(()=>b.querySelector('[onclick="cyaMetaCrearORotar()"]')?.disabled===false);
  b.querySelector('#cya-meta-sheet-url').value=sheet('institutional');
  b.querySelector('#cya-meta-sheet-name').value='V3';
  await w.cyaMetaCrearORotar();
  assert.match(b.innerHTML,/synthetic-secret/);
  assert.equal(calls.at(-1).target_advisor_id,brenda);
  assert.equal(calls.at(-1).expected_integration_id,null);
  await switchTo(emma);
  await settle(()=>b.querySelector('#cya-meta-sheet-name')?.value==='Personal');
  assert.doesNotMatch(b.innerHTML,/synthetic-secret/);
  assert.equal(calls.filter(c=>c.action!=='status').length,1);
  manager='admin';await workspace.enter();
  assert.equal(b.querySelector('[data-cya-meta-settings-host]'),null);
  assert.equal(b.querySelector('select[name=owner]'),null);
 }finally{w.close();}
}
async function db(){
 const pg=new PGlite();const hash='a'.repeat(64);
 try{
  await pg.exec(`create role anon;create role authenticated;create role service_role;
   create table public.profiles(id uuid primary key, organization_id uuid, full_name text, active bool, role text);
   create table public.advertising_workspace_grants(organization_id uuid,advisor_id uuid,reporting_enabled bool);
   create table public.lead_integrations(id uuid default gen_random_uuid() primary key,organization_id uuid,advisor_id uuid,provider text,label text,config jsonb,enabled bool,token_hash text,last_error text,last_received_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),unique(organization_id,advisor_id,provider));
   create table public.record_audit(organization_id uuid,record_type text,record_id text,actor_id uuid,actor_name text,changes jsonb);
   grant select,insert,update on all tables in schema public to service_role;
   insert into profiles values ('${actor}','${org}','Admin técnico',true,'tech_admin'),('${brenda}','${org}','Brenda',true,'advisor'),('${emma}','${org}','Asesor',true,'advisor'),('${director}','${org}','Director',true,'admin'),('${outsider}','${otherOrg}','Otro',true,'advisor');
   insert into advertising_workspace_grants values ('${org}','${brenda}',true),('${org}','${emma}',false),('${otherOrg}','${outsider}',true);`);
  await pg.exec(read('supabase/migrations/20261213064100_advertising_delegated_lead_settings.sql'));
  const call=(a,b,action='create_or_rotate',pId=null,pAt=null,config={sheetUrl:sheet('institutional'),sheetName:'V3',manualSyncSecret:'never-echo'})=>
   pg.query('select write_delegated_lead_settings($1,$2,$3,$4,$5,$6,$7,$8,$9) as result',[a,b,action,pId,pAt,'Meta Ads',config,true,hash]);
  await pg.exec('set role authenticated');
  await assert.rejects(()=>call(actor,brenda),/permission denied/);
  await pg.exec('set role service_role');
  for(const pair of [[director,brenda],[actor,outsider],[actor,emma],[brenda,emma],[actor,actor]])await assert.rejects(()=>call(...pair),/no autorizado/);
  const first=(await call(actor,brenda)).rows[0].result;
  assert.equal(first.config.sheetName,'V3');
  assert.doesNotMatch(JSON.stringify(first),/never-echo|token_hash/);
  await assert.rejects(()=>call(actor,brenda),/La conexión cambió/);
  const updated=(await call(actor,brenda,'set_sheet_config',first.id,first.updated_at,{sheetUrl:sheet('institutional'),sheetName:'V3 limpio'})).rows[0].result;
  assert.equal(updated.config.sheetName,'V3 limpio');
  assert.equal((await pg.query('select token_hash from lead_integrations where id=$1',[first.id])).rows[0].token_hash,hash);
  const audit=(await pg.query('select actor_id,changes from record_audit')).rows;
  assert.equal(audit.length,2);assert.equal(audit[0].actor_id,actor);assert.equal(audit[0].changes.advisor_id,brenda);
  assert.doesNotMatch(JSON.stringify(audit),/never-echo|token_hash/);
 }finally{await pg.close();}
}
Promise.all([ui(),db()]).then(()=>console.log('PASS: perfil elegido sin campañas, aislamiento de respuestas y claves, permisos SQL, guardado sin rotación y auditoría'))
 .catch(e=>{console.error(e);process.exitCode=1;});
