'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const read=f=>readFileSync(join(__dirname,'..','supabase','migrations',f),'utf8');
const DDL=read('001_initial_schema.sql');
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const users=['admin','advisor','technical','foreign'].map((_,n)=>`20000000-0000-4000-8000-00000000000${n+1}`);
const [admin,advisor,other,foreign]=users;
async function run(){
 const db=await PGlite.create();
 let proofs=0;
 const equal=(a,b,m)=>{assert.deepEqual(a,b,m);proofs++;};
 const deny=async(f,code)=>{await assert.rejects(f,{code});proofs++;};
 const rows=async(q,args)=>(await db.query(q,args)).rows;
 async function as(user,f,role='authenticated'){
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);
  await db.exec('set role '+role);
  try{return await f();}finally{await db.exec('reset role');}
 }
 const setup=async ()=>{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to authenticated;
  `);
  for(const n of ['organizations','profiles','collaborators','leads','clients','agenda_events']){
   const block=DDL.match(new RegExp(`create table if not exists public\\.${n} \\([\\s\\S]*?\\n\\);`))?.[0];
   assert(block);await db.exec(block);
  }
  await db.exec(`alter table public.profiles add column given_names text,add column surnames text; create table public.platform_tenants(organization_id uuid primary key,status text); alter table public.profiles drop constraint profiles_role_check; alter table public.profiles add check(role in ('advisor','admin','tech_admin'));`);
  const roleSource=read('20260919030104_platform_billing_and_effective_suspension.sql');
  for(const n of ['current_org_id','current_app_role']){
   const block=roleSource.match(new RegExp(`create or replace function public\\.${n}\\(\\)[\\s\\S]*?\\$function\\$;`))?.[0];
   assert(block);await db.exec(block);
  }
  const acl=read('20260909051417_technical_admin_workflow_contracts.sql').match(/create or replace function public\.can_access_advisor[\s\S]*?grant execute on function public\.can_access_advisor\(uuid\) to authenticated;/)?.[0];
  const updated=DDL.match(/create or replace function public\.set_updated_at\(\)[\s\S]*?\$\$;/)?.[0];
  const idx=read('20261205070357_advertising_private_history.sql').match(/create unique index profiles_org_id_advertising_uidx[^;]+;/)?.[0];
  assert(acl&&updated&&idx);await db.exec(acl+'\n'+updated+'\n'+idx);
  for(const table of ['leads','clients','agenda_events']){
   await db.exec(`alter table public.${table} enable row level security;
      grant select,insert,update,delete on public.${table} to authenticated;
      create policy synthetic_owner on public.${table} for all to authenticated
       using(organization_id=public.current_org_id() and public.can_access_advisor(advisor_id))
       with check(organization_id=public.current_org_id() and public.can_access_advisor(advisor_id));
      create trigger touch_updated before update on public.${table} for each row execute function public.set_updated_at();`);
  }
  await db.query("insert into public.organizations(id,name,slug) values($1,'One','casillas-asociados'),($2,'Two','synthetic-two')",[A,B]);
  for(const [i,id] of users.entries()){
   await db.query('insert into auth.users values($1)',[id]);
   await db.query('insert into public.profiles(id,organization_id,role,full_name) values($1,$2,$3,$4)',[id,i===3?B:A,i===0||i===3?'admin':i===2?'tech_admin':'advisor','Synthetic '+i]);
  }
  await db.query("insert into public.leads(organization_id,id,advisor_id,name,status) values($1,'historical',$2,'Synthetic historical','new')",[A,advisor]);
  await db.query("insert into public.collaborators(organization_id,id,advisor_id,name,active) values($1,'col-advisor',$2,'Synthetic collaborator',true),($1,'col-other',$3,'Synthetic collaborator',true)",[A,advisor,other]);
  await db.exec(read('20261026171500_fix_crm_save_conflict_sqlstate.sql'));
  await db.exec(read('20261205085015_commercial_advisor_directory.sql'));
  const previous=await rows('select id,advisor_id,payload,updated_at from public.leads');
  await db.exec(read('20261205085920_commercial_capture_audit.sql'));
  equal(await rows('select id,advisor_id,payload,updated_at from public.leads'),previous,'No write to history');
  equal(await rows('select id from public.crm_capture_audit'),[]);
 };
 const rpc=async (items,batch=false)=>(await rows('select public.crm_confirm_historical_contracts($1::jsonb,$2) as result',[JSON.stringify(items),batch]))[0].result;
 const cfg=async ()=>(await rows('select public.crm_historical_contract_settings() as cfg'))[0].cfg;
 const tune=async (flag)=>(await rows('select public.crm_set_historical_contract_batch($1) as result',[flag]))[0].result;
 const p={estadoPago:'Pago recibido',honorarios:8130,comision:2170,fechaPago:'2025-02-03',
  fechaAltaAfore:'2025-01-03',aforeMovil:'si',cuentaNivel4:'si',fechaBiometrica:'2025-02-01',
  docs:{curp:true,csf:true,acta:true},colPct:33,otro:'intacto'};
 const make=async (id,details={},org=A,owner=advisor)=>await rows(
  "insert into public.clients(organization_id,id,advisor_id,name,service_id,stage,payload) values($1,$2,$3,'Ficticio','retiro_desempleo','honorarios_recibidos',$4)",
  [org,id,owner,{...p,...details}]);
 const fetchRow=async(id)=>(await rows('select * from public.clients where id=$1',[id]))[0];
 const item=async(id,date=null)=>({id,date,expected:(await fetchRow(id)).updated_at});
 try{
  await setup();
  await db.exec('create schema if not exists private');
  await db.exec(read('20261205194000_commercial_stage2_rollout.sql'));
  await db.exec(read('20261205220000_historical_contracts.sql'));
  await db.exec(read('20261205231200_historical_contract_closure_dates.sql'));
  await db.exec(read('20261205231900_historical_contract_default_request_date.sql'));
  await db.exec(read('20261207181000_historical_contract_individual.sql'));
  await make('full');await make('unpaid',{estadoPago:'Pago parcial'});
  await make('incomplete',{etapasOperativasV2:{documentos:{checks:{csf:false}}}});
  await make('generated',{historialContratos:[{id:'existing'}]});
  await make('dated');await make('preserve',{fechaCierre:'2025-02-18'});await make('month-only');await make('zzz-rollback');await make('aaa-rollback');
  await make('foreign',{},B,foreign);await make('other-owner',{},A,other);
  const items=Object.fromEntries(await Promise.all(['full','unpaid','incomplete','generated','dated','preserve','month-only','aaa-rollback','zzz-rollback','foreign','other-owner'].map(async id=>[id,await item(id)])));
  await as(advisor,async()=>{equal(await cfg(),{enabled:false,batch:false});await deny(()=>rpc([items.full]),'42501');});
  await db.exec('update private.historical_contract_settings set enabled=true');
  await as(advisor,async()=>{
   equal(await cfg(),{enabled:true,batch:false});
   await deny(()=>rpc([items['other-owner']]),'42501');
   await deny(()=>rpc([items.full],true),'42501');
   await deny(()=>rpc([items.full,items.unpaid]),'22023');
   const [receipt]=await rpc([items.full]);equal([receipt.id,receipt.closed],['full',true]);
   const call=await fetchRow('full');
   equal(call.archived,true);equal(call.payload.fechaCierre,undefined);equal(call.payload.mesConclusionHistorica,undefined);equal(call.payload.contratoHistorico.fechaGeneracion,null);
   equal(call.payload.contratoHistorico.registradaPor,advisor);
   equal(call.payload.historialContratos,undefined);equal(call.payload.contratoFirmado,undefined);
   for(const [k,v] of Object.entries(p))equal(call.payload[k],v,'unchanged business data: '+k);
   await deny(()=>rpc([{...items.full,expected:receipt.updated_at}]),'22023');
   equal((await rpc([items.unpaid]))[0].closed,false);
   equal((await rpc([items.incomplete]))[0].closed,false);
   equal((await fetchRow('unpaid')).payload.estadoPago,'Pago parcial');
   await deny(()=>rpc([items.generated]),'22023');
   await deny(()=>rpc([{...items.dated,date:'2999-01-01'}]),'22023');
   await deny(()=>rpc([{...items.dated,closedDate:'2025-02-30'}]),'22023');
   await deny(()=>rpc([{...items.dated,closedMonth:'2999-01'}]),'22023');
   const d=(await rpc([{...items.dated,date:'2020-06-15',closedDate:'2020-07-15'}]))[0];
   equal((await fetchRow('dated')).payload.contratoHistorico.fechaGeneracion,'2020-06-15');equal(d.closed,true);
   equal((await fetchRow('dated')).payload.fechaCierre,'2020-07-15');
   equal((await rpc([{...items.preserve,closedMonth:'2020-02'}]))[0].closed,true);
   equal((await fetchRow('preserve')).payload.fechaCierre,'2025-02-18');
   equal((await rpc([{...items['month-only'],closedMonth:'2020-03'}]))[0].closed,true);
   equal((await fetchRow('month-only')).payload.mesConclusionHistorica,'2020-03');
   equal((await fetchRow('month-only')).payload.fechaCierre,undefined);
   await deny(()=>rows("update public.clients set payload=jsonb_set(payload,'{contratoHistorico,fuente}','\"inventado\"') where id='full'"),'42501');
   await rows("update public.clients set payload=payload-'contratoHistorico' where id='full'");
   equal((await fetchRow('full')).payload.contratoHistorico.fuente,'manual');
  });
  await as(admin,async()=>{
   await deny(()=>tune(true),'42501');
   await deny(()=>rpc([items['aaa-rollback']],true),'42501');
   await deny(()=>rpc([items.foreign]),'42501');
  });
  await as(other,async()=>{equal(await tune(true),true);equal(await cfg(),{enabled:true,batch:true});});
  await as(admin,async()=>{
    equal(await cfg(),{enabled:true,batch:false});
    await deny(()=>rpc([items['aaa-rollback']],true),'42501');
  });
  await as(other,async()=>{
    await deny(()=>rpc([items['aaa-rollback'],{...items['zzz-rollback'],expected:'2001-01-01T00:00:00Z'}],true),'PT409');
    equal((await fetchRow('aaa-rollback')).payload.contratoHistorico,undefined);
    const r=await rpc([items['aaa-rollback'],items['zzz-rollback']],true);
    equal(r.map(x=>[x.id,x.closed]),[['aaa-rollback',true],['zzz-rollback',true]]);
  });
  await as(other,async()=>{equal(await tune(false),false);});
  await as(admin,async()=>{equal(await cfg(),{enabled:true,batch:false});});
  const marchBatch=read('20261205231201_repair_cya_march_historical_closures.sql');
  await db.exec(marchBatch);
  await db.exec(`insert into public.clients(organization_id,id,advisor_id,name,service_id,stage,archived,payload)
      select '${A}','repair-'||i,'${advisor}','Synthetic','retiro_desempleo','honorarios_recibidos',true,
      '{"fechaCierre":"2026-12-05","fechaSolicitudManual":"2026-03-19","honorarios":7000,"historial":[{"accion":"Confirmado en diciembre"}]}'::jsonb
      from generate_series(1,16) i;`);
  await db.exec(`select set_config('crm.historical_contract_write','1',false);
      update public.clients set payload=payload||'{"contratoHistorico":{"fuente":"manual","registradaEn":"2026-12-05T23:00:00+00:00"}}'::jsonb
      where id like 'repair-%';
      select set_config('crm.historical_contract_write','',false);`);
  const prev=(await fetchRow('repair-1')).payload;
  await db.exec(marchBatch);
  const corrected=(await fetchRow('repair-1')).payload;
  equal(corrected.fechaCierre,undefined);equal(corrected.mesConclusionHistorica,'2026-03');
  equal(corrected.contratoHistorico,prev.contratoHistorico);
  equal(corrected.historial.slice(0,-1),prev.historial);
  equal(corrected.honorarios,prev.honorarios);
  equal((await rows("select count(*)::int as n from public.clients where payload->>'mesConclusionHistorica'='2026-03'"))[0].n,16);
  await db.exec(marchBatch);
  equal((await fetchRow('repair-1')).payload.historial.length,2);
  for(const [id,data,expected,override] of [
    ['request-manual',{fechaSolicitudManual:'2020-04-10',fechaSolicitudRealizada:'2020-04-12'},'2020-04-10',{}],
    ['request-real',{fechaSolicitudRealizada:'2020-04-12T00:00:00Z'},'2020-04-12',{}],
    ['request-override',{fechaSolicitudManual:'2020-04-10'},'2020-04-18',{closedDate:'2020-04-18'}],
    ['request-estimate-only',{fechaRetiroEstimada:'2020-04-10'},undefined,{}],
    ['request-invalid',{fechaSolicitudManual:'2020-04-31'},undefined,{}],
    ['request-future',{fechaSolicitudRealizada:'2999-01-10'},undefined,{}],
  ]){
    await make(id,data);
    const input={...await item(id),...override};
    equal((await as(advisor,()=>rpc([input])))[0].closed,true);
    const result=(await fetchRow(id)).payload;
    equal(result.fechaCierre,expected);
    equal(result.fechaSolicitudManual,data.fechaSolicitudManual);
    equal(result.fechaSolicitudRealizada,data.fechaSolicitudRealizada);
  }
  await make('individual-crm',{fechaSolicitudManual:'2020-04-10'});
  await make('individual-manual',{estadoPago:'Pendiente'});
  const inCRM=await item('individual-crm'),manual=await item('individual-manual');
  await as(other,()=>tune(true));
  await as(other,()=>deny(()=>rpc([{...inCRM,source:'crm'}],true),'22023'));
  await as(advisor,async()=>{
    await deny(()=>rpc([{...inCRM,source:'other'}]),'22023');
    await deny(()=>rpc([{...inCRM,note:'a'.repeat(801)}]),'22023');
    await deny(()=>rpc([{...inCRM,note:{extra:true}}]),'22023');
    const [confirmed]=await rpc([{...inCRM,source:'crm',note:' Solo se cotejó el documento. '}]);
    equal(confirmed.confirmation.fuente,'crm');
    equal(confirmed.confirmation.fechaGeneracion,null);
    equal(confirmed.confirmation.nota,'Solo se cotejó el documento.');
    equal(confirmed.confirmation.registradaPor,advisor);
    equal(confirmed.closed,true);equal(confirmed.fechaCierre,'2020-04-10');
    assert.match(confirmed.entry.texto,/Contrato generado en CRM confirmado.*cotejó/);
    const result=(await fetchRow('individual-crm')).payload;
    equal(result.historialContratos,undefined);equal(result.contratoFirmado,undefined);
    equal(result.estadoPago,p.estadoPago);equal(result.historial.at(-1),confirmed.entry);
    const [outside]=await rpc([{...manual,source:'manual',date:'2020-03-08',note:'Conservado en papel'}]);
    equal(outside.confirmation.fechaGeneracion,'2020-03-08');equal(outside.closed,false);equal(outside.fechaCierre,null);
  });
  const aprilBatch=read('20261205231901_repair_cya_april_historical_closures.sql');
  await db.exec(aprilBatch);
  await db.exec(`insert into public.clients(organization_id,id,advisor_id,name,service_id,stage,archived,payload)
    select '${A}','april-'||i,'${advisor}','Synthetic','retiro_desempleo','honorarios_recibidos',true,
      jsonb_build_object('fechaRetiroEstimada','2026-04-21','fechaSolicitudManual',case when i<=23 then '2026-04-19' else null end)
      from generate_series(1,25) i;
      select set_config('crm.historical_contract_write','1',false);
      update public.clients set payload=payload||'{"contratoHistorico":{"fuente":"manual","registradaEn":"2026-12-05T23:11:45+00:00"}}'::jsonb
      where id like 'april-%';
      select set_config('crm.historical_contract_write','',false);`);
  await db.exec(aprilBatch);
  equal((await rows("select count(*)::int as n from public.clients where payload->>'fechaCierre'='2026-04-19'"))[0].n,23);
  equal((await fetchRow('april-25')).payload.fechaCierre,undefined);
  equal((await fetchRow('april-1')).payload.contratoHistorico.registradaEn,'2026-12-05T23:11:45+00:00');
  await db.exec(aprilBatch);
  equal((await fetchRow('april-1')).payload.historial.length,1);
  console.log('PASS real PostgreSQL historical contract transaction: '+proofs+' assertions');
 }finally{await db.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
