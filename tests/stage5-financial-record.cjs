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
 const rpc=async(id,expected,changes,reason='Acuerdo documentado')=>
  (await rows('select public.crm_update_client_financial_record($1,$2,$3,$4) as result',[id,expected,JSON.stringify(changes),reason]))[0].result;
 const p={montoAfore:35000,montoRetiro:35000,honorarios:10000,comision:5000,comisionCalc:5000,honorariosCalc:10000,
    estadoPago:'Pendiente',colPct:40,fechaSolicitudManual:'2026-04-21',
    historialContratos:[{id:'immutable-doc',honorarios:10000}],historial:[{tipo:'registro',texto:'original'}]};
 const make=async (id,details={},org=A,owner=advisor)=>await rows(
  "insert into public.clients(organization_id,id,advisor_id,name,service_id,stage,collaborator_id,payload) values($1,$2,$3,'Ficticio','retiro_desempleo','solicitud_realizada',$4,$5)",
  [org,id,owner,org===A?'col-advisor':null,{...p,...details}]);
 const fetchRow=async(id)=>(await rows('select * from public.clients where id=$1',[id]))[0];
 try{
  await setup();await db.exec('create schema if not exists private;grant select on public.organizations to authenticated;');
  await db.exec(read('20261205220000_historical_contracts.sql'));
  await db.exec(read('20261205231200_historical_contract_closure_dates.sql'));
  await db.exec(read('20261205231900_historical_contract_default_request_date.sql'));
  await db.exec(read('20261205234000_financial_record_v1.sql'));
  await make('pending');
  await as(advisor,async()=>equal((await rows('select public.crm_financial_record_enabled() as enabled'))[0].enabled,false));
  await db.exec('update private.crm_financial_record_rollout set enabled=true');
  await make('paid',{estadoPago:'Pago recibido total'});
  await make('other',{},A,other);await make('foreign',{},B,foreign);
  await db.exec(read('20261206182000_financial_write_integrity.sql'));
  const [pending,paid,otherClient,foreignClient]=await Promise.all(['pending','paid','other','foreign'].map(fetchRow));
  await as(null,()=>deny(()=>rpc('pending',pending.updated_at,{honorarios:8500}),'42501'),'anon');
  await as(foreign,()=>deny(()=>rpc('foreign',foreignClient.updated_at,{honorarios:8500}),'42501'));
  await as(advisor,async()=>{
   await deny(()=>rpc('paid',paid.updated_at,{honorarios:8500}),'42501');
   await deny(()=>rpc('other',otherClient.updated_at,{honorarios:8500}),'42501');
   await deny(()=>rpc('pending',pending.updated_at,{estadoPago:0}),'22023');
   await deny(()=>rpc('pending',pending.updated_at,{colPct:101}),'22023');
   await deny(()=>rpc('pending',pending.updated_at,{honorarios:0.031}),'22023');
   await deny(()=>rpc('pending',pending.updated_at,{honorarios:8500},''),'22023');
   const res=await rpc('pending',pending.updated_at,{montoRetiro:32200.05,honorarios:8500,comision:4000,colPct:0,maximoReferencia:37000});
   equal(res.changed,true);equal(res.id,'pending');equal(res.payload.montoAfore,32200.05);
   equal(res.payload.montoRetiro,32200.05);equal(res.payload.honorarios,8500);equal(res.payload.comision,4000);
   equal(res.payload.colPct,0);equal(res.payload.comisionManual,true);equal(res.payload.finanzasUnificadasV1,true);equal(res.payload.estadoPago,'Pendiente');
   equal(res.payload.honorariosCalc,10000);equal(res.payload.historialContratos,p.historialContratos);
   equal(res.payload.historial.at(-1).finanzas.anterior.honorarios,10000);
   equal(res.payload.historial.at(-1).finanzas.nuevo.honorarios,8500);
   equal(res.payload.historial.at(-1).usuarioId,advisor);
   const [audit]=await rows("select actor_id,earlier,afterwards,reason from public.crm_client_financial_audit where client_id='pending'");
   equal(audit.actor_id,advisor);equal(audit.earlier.honorarios,10000);equal(audit.afterwards.honorarios,8500);
   equal(audit.reason,'Acuerdo documentado');
   await deny(()=>rows("update public.crm_client_financial_audit set reason='manipulado'"),'42501');
   await deny(()=>rpc('pending',pending.updated_at,{honorarios:9000}),'PT409');
   await deny(()=>rows("update public.clients set payload=payload||'{\"honorarios\":0}'::jsonb where id='paid'"),'42501');
   await deny(()=>rows("update public.clients set payload=payload||'{\"estadoPago\":\"Pendiente\"}'::jsonb where id='paid'"),'42501');
   await rows("update public.clients set payload=payload||'{\"notas\":\"Sí se puede cambiar\"}'::jsonb where id='paid'");
  });
  await as(admin,async()=>{equal((await rpc('other',otherClient.updated_at,{honorarios:8200})).payload.honorarios,8200);});
  await as(other,async()=>{const c=await fetchRow('other');equal((await rpc('other',c.updated_at,{honorarios:0})).payload.honorarios,0);});
  await as(foreign,async()=>equal((await rows("select * from public.crm_client_financial_audit")).length,0));
  await as(advisor,async()=>equal((await rows("select * from public.crm_client_financial_audit where client_id='other'")).length,0));
  equal((await fetchRow('paid')).payload.honorarios,10000);
  equal((await fetchRow('paid')).payload.estadoPago,'Pago recibido total');
  // Normal application workflows with the same live migrations on synthetic data.
  const write=async (id, changes)=>{
   const c=await fetchRow(id);
   const row={...c,payload:{...c.payload,...changes}};
   await rows('select public.crm_save_changes($1::jsonb)',[JSON.stringify([{table:'clients',id,expected:c.updated_at,row}])]);
   return (await fetchRow(id)).payload;
  };
  await make('automatic',{honorarios:'',comision:'',estadoPago:'',colPct:0});
  await as(advisor,async()=>{
   const initial=await write('automatic',{honorarios:8700,comision:4350,colPct:100/3,estadoPago:'Pendiente'});
   equal(initial.honorarios,8700,'Automatic initial values remain accepted');
   equal(initial.comision,4350);
   equal(initial.colPct,100/3,'Preserve precision used by fixed-share legacy conversions');
   equal((await write('automatic',{estadoPago:'Pagará con pagaré'})).estadoPago,'Pagará con pagaré');
   equal((await write('automatic',{notas:'Edición operativa con importes existentes'})).honorarios,8700);
   const locked=await fetchRow('automatic');
   const manual=await rpc('automatic',locked.updated_at,{honorarios:8200,comision:4100,colPct:0});
   equal(manual.payload.honorarios,8200);equal(manual.payload.comision,4100);equal(manual.payload.colPct,0);
   const cash=await write('automatic',{estadoPago:'Cobrado'});
   equal(cash.estadoPago,'Cobrado');equal(cash.honorarios,8200);equal(cash.comision,4100);
   const [policy]=await rows("select has_function_privilege('anon','public.crm_save_changes(jsonb)','EXECUTE') anon, has_function_privilege('authenticated','public.crm_save_changes(jsonb)','EXECUTE') authenticated");
   equal(policy,{anon:false,authenticated:true});
  });
  // Stage 7: these are real production migrations together, run only on synthetic rows.
  await db.exec('update private.historical_contract_settings set enabled=true,batch_enabled=true');
  const legacyReady={historialContratos:[],fechaAltaAfore:'2026-03-05',fechaBiometrica:'2026-03-20',
    aforeMovil:'si',cuentaNivel4:'si',docs:{curp:true,acta:true,csf:true}};
  await make('mixed-due',legacyReady);
  await make('mixed-paid',legacyReady);
  await rows("update public.clients set stage='honorarios_recibidos' where id in ('mixed-due','mixed-paid')");
  const crossVersion=(await fetchRow('mixed-paid')).updated_at;
  await as(advisor,async()=>{
   const applied=await rpc('mixed-paid',crossVersion,{honorarios:7500,comision:3100},'Prueba de acuerdo previo al cobro');
   equal(applied.payload.estadoPago,'Pendiente','Finance does not collect an actual payment');
   await rows("update public.clients set payload=payload||'{\"estadoPago\":\"Cobrado\"}'::jsonb where id='mixed-paid'");
  });
  const entries=await Promise.all(['mixed-due','mixed-paid'].map(async id=>({id,expected:(await fetchRow(id)).updated_at,date:null})));
  const receipts=await as(other,async()=>(await rows('select public.crm_confirm_historical_contracts($1::jsonb,true) receipt',[JSON.stringify(entries)]))[0].receipt);
  equal(receipts.map(x=>[x.id,x.closed]),[['mixed-due',false],['mixed-paid',true]],'Paid complete closes; unpaid stays active in the same batch');
  const due=await fetchRow('mixed-due'), closed=await fetchRow('mixed-paid');
  equal(due.archived,false);equal(due.payload.estadoPago,'Pendiente');equal(due.payload.fechaCierre,undefined);
  equal(due.payload.contratoHistorico.fuente,'manual');
  equal(closed.archived,true);equal(closed.payload.fechaCierre,'2026-04-21');
  equal(closed.payload.honorarios,7500);equal(closed.payload.comision,3100);
  equal(closed.payload.estadoPago,'Cobrado');equal(closed.payload.historialContratos,[]);
  equal((await rows("select count(*)::int n from public.crm_client_financial_audit where client_id='mixed-paid'"))[0].n,2,'Historical confirmation never books another payment');
  console.log('PASS PostgreSQL: financial record and cross-stage historical closure: '+proofs+' assertions');
 }finally{await db.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
