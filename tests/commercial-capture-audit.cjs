'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const read=f=>readFileSync(join(__dirname,'..','supabase','migrations',f),'utf8');
const DDL=read('001_initial_schema.sql');
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const users=['admin','advisor','otherAdvisor','foreign'].map((_,n)=>`20000000-0000-4000-8000-00000000000${n+1}`);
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
  await db.exec('alter table public.profiles add column given_names text,add column surnames text; create table public.platform_tenants(organization_id uuid primary key,status text);');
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
  await db.query("insert into public.organizations(id,name,slug) values($1,'One','synthetic-one'),($2,'Two','synthetic-two')",[A,B]);
  for(const [i,id] of users.entries()){
   await db.query('insert into auth.users values($1)',[id]);
   await db.query('insert into public.profiles(id,organization_id,role,full_name) values($1,$2,$3,$4)',[id,i===3?B:A,i===0||i===3?'admin':'advisor','Synthetic '+i]);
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
 const save=async (...operations)=>(await rows('select public.crm_save_changes($1::jsonb) as response',[JSON.stringify(operations)]))[0].response;
 const make=(table,id,{scope=A,directory,account=null,c=null,payload={},name='Synthetic row',expected=null}={})=>{
  const p={asesorId:account,colaboradorId:c,...payload};
  if(directory)p.asesorComercialId=directory;
  return {table,id,expected,row:{id,organization_id:scope,advisor_id:account,legacy_advisor_id:null,collaborator_id:c,
    name,...(table==='leads'?{status:'new'}:{stage:'inicio'}),payload:p}};
 };
 const fetchRow=async(t,id)=> (await rows('select * from public.'+t+' where id=$1',[id]))[0];
 const audit=async id=>rows('select action,actor_profile_id,previous_commercial_advisor_id,commercial_advisor_id from public.crm_capture_audit where record_id=$1 order by happened_at',[id]);
 const reassign=(type,id,to,c,version)=>rows('select public.crm_reassign_commercial_record($1,$2,$3,$4,$5)',[type,id,to,c,version]);
 let noLogin,foreignDirectory,known;
 try{
  await setup();
  await as(admin,async()=>{
   [noLogin]=await rows("insert into public.commercial_advisors(full_name) values('Synthetic no sign-in') returning id,profile_id");
   equal(noLogin.profile_id,null);
   await save(make('leads','unlinked',{directory:noLogin.id,payload:{phone:'DO-NOT-AUDIT',actor_profile_id:foreign}}));
   const created=await fetchRow('leads','unlinked');
   equal([created.commercial_advisor_id,created.advisor_id,created.payload.asesorId],[noLogin.id,null,null]);
   equal(await audit('unlinked'),[{action:'created',actor_profile_id:admin,previous_commercial_advisor_id:null,commercial_advisor_id:noLogin.id}]);
   const identical=make('leads','unlinked',{directory:noLogin.id,payload:created.payload,expected:created.updated_at});
   await save(identical);
   equal((await audit('unlinked')).length,1,'Retry cannot duplicate audit');
   await save(make('leads','unlinked',{directory:noLogin.id,payload:{...created.payload,note:'Edited synthetic'},expected:created.updated_at}));
   equal((await audit('unlinked')).map(x=>x.action),['created','edited']);
   const encoded=JSON.stringify(await rows("select * from public.crm_capture_audit where record_id='unlinked'"));
   equal(/DO-NOT-AUDIT|Edited synthetic/.test(encoded),false,'No contact or notes in audit');
   await deny(()=>rows("update public.crm_capture_audit set action='edited'"),'42501');
   await deny(()=>save(make('leads','invalid-collab',{directory:noLogin.id,c:'col-advisor'})),'22023');
   const current=await fetchRow('leads','unlinked');
   await save(make('clients','conversion',{directory:noLogin.id,payload:{origenLeadId:'unlinked'}}),
     {table:'leads',id:'unlinked',expected:current.updated_at,row:null});
   equal((await fetchRow('leads','unlinked')),undefined);
   const dst=await fetchRow('clients','conversion');
   equal([dst.commercial_advisor_id,dst.advisor_id,dst.payload.origenLeadId],[noLogin.id,null,'unlinked']);
   await rows(`insert into public.agenda_events(organization_id,id,client_id,title,event_type,event_date,payload) values($1,'event-one','conversion','Test','test','2026-12-05','{"keep":true}'),($1,'event-unrelated','other','Test','test','2026-12-05','{}')`,[A]);
   await deny(()=>reassign('clients','conversion',advisor,'col-advisor','2020-01-01'),'PT409');
   equal((await rows("select advisor_id from public.agenda_events where id='event-one'"))[0].advisor_id,null);
   await deny(()=>reassign('clients','conversion',advisor,'col-other',dst.updated_at),'22023');
   equal((await rows("select advisor_id from public.agenda_events where id='event-one'"))[0].advisor_id,null);
   await reassign('clients','conversion',advisor,'col-advisor',dst.updated_at);
   const updated=await fetchRow('clients','conversion');
   await save(make('clients','paid-protected',{directory:advisor,account:advisor,payload:{estadoPago:'Pago recibido',comision:3150,honorarios:9000}}));
   const paid=await fetchRow('clients','paid-protected');
   await deny(()=>reassign('clients','paid-protected',noLogin.id,null,paid.updated_at),'55000');
   equal((await fetchRow('clients','paid-protected')).payload.comision,3150);
   equal(await rows("select id,advisor_id,payload from public.agenda_events order by id"),[
     {id:'event-one',advisor_id:advisor,payload:{keep:true,asesorId:advisor}},{id:'event-unrelated',advisor_id:null,payload:{}}
   ]);
   equal([updated.commercial_advisor_id,updated.advisor_id,updated.collaborator_id],[advisor,advisor,'col-advisor']);
   equal((await audit('conversion')).map(e=>[e.action,e.actor_profile_id,e.previous_commercial_advisor_id,e.commercial_advisor_id]),
    [['created',admin,null,noLogin.id],['reassigned',admin,noLogin.id,advisor]]);
   await save(make('leads','linked',{directory:advisor,account:advisor,c:'col-advisor'}));
   known=await fetchRow('leads','linked');
  });
  await as(advisor,async()=>{
   equal((await fetchRow('clients','conversion')).advisor_id,advisor);
   await deny(()=>reassign('clients','conversion',noLogin.id,null,new Date().toISOString()),'42501');
   await deny(()=>save(make('leads','forbidden',{directory:noLogin.id})),'42501');
   await deny(()=>save(make('leads','linked',{directory:other,account:other,expected:known.updated_at})),'42501');
   await save(make('leads','linked',{directory:advisor,account:advisor,c:'col-advisor',payload:{update:true},expected:known.updated_at}));
   equal(await rows('select id from public.crm_capture_audit'),[],'Advisors cannot inspect the administration log');
  });
  await as(foreign,async()=>{
   equal(await fetchRow('clients','conversion'),undefined);
   [foreignDirectory]=await rows("insert into public.commercial_advisors(full_name) values('Other org advisor') returning id");
   await deny(()=>save(make('clients','wrong-org',{scope:B,directory:noLogin.id})),'42501');
  });
  await as(admin,async()=>{
   await deny(()=>save(make('clients','wrong-org2',{directory:foreignDirectory.id})),'42501');
   await deny(()=>save(make('leads','valid-rollback',{directory:noLogin.id}),make('clients','invalid-rollback',{directory:noLogin.id,c:'col-other'})),'22023');
   equal(await fetchRow('leads','valid-rollback'),undefined);
   equal(await audit('valid-rollback'),[],'A failed transactional save also rolls back audit');
   await save(make('leads','owner-hidden',{directory:noLogin.id}));
   await deny(()=>save(make('clients','wrong-conversion',{directory:advisor,account:advisor,payload:{origenLeadId:'owner-hidden'}})),'22023');
   equal((await audit('linked')).at(-1).actor_profile_id,advisor);
  });
  await as(other,async()=>{equal(await fetchRow('leads','owner-hidden'),undefined);});
  await as(null,async()=>{await deny(()=>rows('select id from public.crm_capture_audit'),'42501');},'anon');
  await rows("update public.organizations set slug='casillas-asociados' where id=$1",[A]);
  await db.exec('create schema if not exists private');
  await db.exec(read('20261205194000_commercial_stage2_rollout.sql'));
  const enabled=async ()=>(await rows('select public.crm_commercial_stage2_enabled() as enabled'))[0].enabled;
  await as(admin,async()=>{
   equal(await enabled(),false);
   equal(await rows('select id from public.commercial_advisors'),[]);
   await deny(()=>save(make('leads','paused-write',{directory:noLogin.id})),'55000');
   await deny(()=>save(make('clients','paused-conversion',{payload:{origenLeadId:'owner-hidden'}})),'55000');
   await save(make('leads','normal-while-paused',{account:advisor}));
   equal((await fetchRow('leads','normal-while-paused')).advisor_id,advisor);
  });
  await rows('update private.commercial_stage2_rollout set enabled=true where organization_id=$1',[A]);
  const newAccount='20000000-0000-4000-8000-000000000008';
  await rows('insert into auth.users values($1)',[newAccount]);
  await rows("insert into public.profiles(id,organization_id,role,full_name) values($1,$2,'advisor','New trusted user')",[newAccount,A]);
  await as(foreign,async()=>{equal(await enabled(),false);equal(await rows('select id from public.commercial_advisors'),[]);});
  await as(admin,async()=>{
   equal(await enabled(),true);
   equal((await rows('select id,profile_id from public.commercial_advisors where id=$1',[newAccount]))[0],{id:newAccount,profile_id:newAccount});
   equal(await audit('normal-while-paused'),[]);
   const lead=await fetchRow('leads','normal-while-paused');
   await reassign('leads',lead.id,noLogin.id,null,lead.updated_at);
   equal((await fetchRow('leads',lead.id)).commercial_advisor_id,noLogin.id);
  });
  await db.exec("create function public.current_module_allowed(text) returns boolean language sql stable as $f$ select current_setting('quick_test.modules',true) is distinct from 'off' and $1='prospects' $f$;");
  await db.exec(read('20261207020000_crm_quick_capture_leads.sql'));
  const batch=(directory,items)=>rows('select * from public.crm_quick_capture_leads($1,$2::jsonb)',[directory,JSON.stringify(items)]);
  const sample=(n,over={})=>({curp:'XAXX01010'+n+'HNERXX09',nombre:'Persona Ficticia '+n,telefono:'442000010'+n,...over});
  await as(advisor,()=>deny(()=>batch(advisor,[sample(1)]),'42501'));
  await as(foreign,()=>deny(()=>batch(advisor,[sample(1)]),'42501'));
  await as(null,()=>deny(()=>batch(advisor,[sample(1)]),'42501'),'anon');
  await as(admin,async()=>{
   await deny(()=>batch(foreignDirectory.id,[sample(1)]),'22023');
   await deny(()=>batch(advisor,Array.from({length:51},()=>sample(1))),'22023');
   await deny(()=>batch(advisor,[sample(1),sample(2,{colaboradorId:'col-other'})]),'22023');
   equal(await rows("select id from public.leads where curp in ('XAXX010101HNERXX09','XAXX010102HNERXX09')"),[],'Rollback even after first insert');
   await deny(()=>batch(advisor,[sample(1),sample(1)]),'PT409');
   await rows("insert into public.clients(organization_id,id,name,curp,stage) values($1,'old-curp','Ficticio','XAXX010105HNERXX09','inicio')",[A]);
   await deny(()=>batch(advisor,[sample(5)]),'PT409');
   const inserted=await batch(advisor,[sample(1,{colaboradorId:'col-advisor',afore:'Coppel',banco:'BANORTE',nss:'00000001001'}),
      sample(2,{ciudad:'Querétaro',domicilio:'Av. Ficticia 10',estado:'aprobado',asesorId:other})]);
   equal(inserted.length,2);
   equal(inserted.map(r=>r.record_payload.asesorId),[advisor,advisor]);
   equal(inserted.map(r=>r.record_payload.estado),['reconsulta','reconsulta']);
   equal(inserted.map(r=>r.record_payload.colaboradorId),['col-advisor',null]);
   equal(inserted[0].record_payload.afore,'Coppel');
   equal(inserted[1].record_payload.domicilio,'Av. Ficticia 10');
   equal((await audit(inserted[0].record_id))[0].actor_profile_id,admin);
   await deny(()=>batch(advisor,[sample(1)]),'PT409');
   await rows("select set_config('quick_test.modules','off',false)");
   await deny(()=>batch(advisor,[sample(3)]),'42501');
   await rows("select set_config('quick_test.modules','on',false)");
  });
  await db.exec(read('20261207033000_crm_quick_capture_own_portfolio.sql'));
  await as(advisor,async()=>{
   await deny(()=>batch(other,[sample(3)]),'42501');
   await deny(()=>batch(advisor,[sample(3)]),'42501');
   await deny(()=>batch(null,[sample(3,{colaboradorId:'col-other'})]),'22023');
   const [saved]=await batch(null,[sample(3,{colaboradorId:'col-advisor',asesorId:other})]);
   equal(saved.record_payload.asesorId,advisor);
   equal(saved.record_payload.colaboradorId,'col-advisor');
   equal((await fetchRow('leads',saved.record_id)).advisor_id,advisor);
  });
  await as(other,async()=>{
   equal((await rows("select id from public.leads where curp='XAXX010103HNERXX09'")).length,0);
   await assert.rejects(()=>batch(null,[sample(3)]),{code:'PT409',message:/consulta con Administración/});
  });
  await as(admin,async()=>{
   await deny(()=>batch(null,[sample(4)]),'22023');
   const [saved]=await batch(other,[sample(4)]);
   equal(saved.record_payload.asesorId,other);
   equal((await audit(saved.record_id))[0].actor_profile_id,admin);
  });
  await db.exec(read('20261207040000_crm_manual_renapo_quick_capture.sql'));
  await as(advisor,async()=>{
   await deny(()=>batch(null,[sample(6,{renapoManualConfirmado:'true'})]),'22023');
   await deny(()=>batch(null,[sample(6,{renapoManualConfirmado:true}),sample(7)]),'22023');
   await deny(()=>batch(null,[sample(6,{telefono:'',renapoManualConfirmado:true})]),'22023');
   await deny(()=>batch(other,[sample(6,{renapoManualConfirmado:true})]),'42501');
   const [saved]=await batch(null,[sample(6,{nombre:'María Peña',renapoManualConfirmado:true,
      fechaNombreVerificado:'2000-01-01',origenNombreVerificado:'RENAPO_AUTOMATICO',nombrePendienteValidacion:true})]);
   equal(saved.record_payload.nombre,'María Peña');
   equal(saved.record_payload.nombreVerificado,true);
   equal(saved.record_payload.origenNombreVerificado,'RENAPO_MANUAL');
   equal(saved.record_payload.nombrePendienteValidacion,false);
   assert.notEqual(saved.record_payload.fechaNombreVerificado,'2000-01-01');
   await deny(()=>batch(null,[sample(6,{nombre:'Otro Nombre',renapoManualConfirmado:true})]),'PT409');
   const [normal]=await batch(null,[sample(7,{nombreVerificado:true,origenNombreVerificado:'RENAPO_MANUAL'})]);
   equal(normal.record_payload.nombreVerificado,undefined);
   equal(normal.record_payload.origenNombreVerificado,undefined);
  });
  // Install the same transactional trigger as live leads. The previous
  // routine wrote directly to leads and could not pass this table guard.
  await db.exec(`create function auth.role() returns text language sql stable as
    $$select current_setting('role',true)$$;`);
  const transactionalGuard=read('20260909224224_require_transactional_saves.sql')
    .match(/create function private\.require_transactional_save\(\)[\s\S]*?revoke all on function private\.require_transactional_save\(\) from public;/)?.[0];
  assert(transactionalGuard);
  await db.exec(transactionalGuard);
  await db.exec('create trigger require_transactional_save before insert or update or delete on public.leads for each row execute function private.require_transactional_save()');
  await as(admin,()=>deny(()=>batch(other,[sample(8)]),'55000'));
  equal(await rows("select id from public.leads where curp='XAXX010108HNERXX09'"),[]);
  await db.exec(read('20261207204500_quick_capture_transactional_writer.sql'));
  await db.exec(read('20261210210000_quick_capture_initial_nss.sql'));
  await as(admin,async()=>{
   await db.transaction(async tx=>{
    const saveQuick=await tx.query('select * from public.crm_quick_capture_leads($1,$2::jsonb)',
      [other,JSON.stringify([sample(8),sample(9,{colaboradorId:'col-other'})])]);
    const stored=saveQuick.rows;
    equal(stored.map(r=>r.record_payload.estado),['semanas','semanas']);
    equal((await tx.query('select status from public.leads where id=any($1::text[])',[stored.map(r=>r.record_id)])).rows.map(r=>r.status),['semanas','semanas']);
    equal(stored.map(r=>r.record_payload.curp),[sample(8).curp,sample(9).curp]);
    equal(stored.map(r=>r.record_payload.asesorId),[other,other]);
    assert(stored.every(r=>r.record_updated_at));
    equal((await tx.query("select coalesce(current_setting('crm.transactional_save',true),'') as marker")).rows[0].marker,'');
   });
   await deny(()=>rows("insert into public.leads(organization_id,id,advisor_id,name,status) values($1,'blocked-direct',$2,'Synthetic direct','new')",[A,advisor]),'55000');
   await deny(()=>batch(other,[sample(0),sample(8)]),'PT409');
   equal(await rows('select id from public.leads where curp=$1',[sample(0).curp]),[]);
   const registered=(await rows('select id from public.leads where curp=$1',[sample(8).curp]))[0];
   equal((await audit(registered.id))[0].actor_profile_id,admin);
  });
  await as(advisor,async()=>{
   await deny(()=>batch(other,[sample(0)]),'42501');
   const [record]=await batch(null,[sample(0,{nombre:'María Pérez',renapoManualConfirmado:true})]);
   equal(record.record_payload.asesorId,advisor);
   equal(record.record_payload.origenNombreVerificado,'RENAPO_MANUAL');
   equal(record.record_payload.estado,'semanas');
  });
  const migrations=join(__dirname,'..','supabase','migrations');
  const selectorMigration=require('node:fs').readdirSync(migrations).find(f=>f.endsWith('_advisor_edit_own_prospect_collaborator.sql'));
  await db.exec(process.env.CYA_SELECTOR_MIGRATION?readFileSync(process.env.CYA_SELECTOR_MIGRATION,'utf8'):read(selectorMigration));
  await as(advisor,async()=>{
   const statusSource={fuenteContacto:'Meta Ads',metaLead:{adId:'synthetic-ad'}};
   for(const stage of ['semanas','aprobado']){
    const id='collaborator-'+stage;
    const edit=(c,expected)=>{const op=make('leads',id,{directory:advisor,account:advisor,c,expected,payload:{...statusSource,estado:stage}});op.row.status=stage;return op;};
    await save(edit(null,null));
    let previous=await fetchRow('leads',id);
    await deny(()=>save(edit('col-other',previous.updated_at)),'22023');
    await save(edit('col-advisor',previous.updated_at));
    previous=await fetchRow('leads',id);
    equal([previous.collaborator_id,previous.advisor_id,previous.commercial_advisor_id,previous.status,previous.payload.metaLead.adId],['col-advisor',advisor,advisor,stage,'synthetic-ad']);
    await save(edit(null,previous.updated_at));
    const saved=await fetchRow('leads',id);
    equal([saved.collaborator_id,saved.payload.colaboradorId,saved.payload.fuenteContacto],[null,null,'Meta Ads']);
   }
   const client=await fetchRow('clients','conversion');
   await deny(()=>save(make('clients','conversion',{directory:advisor,account:advisor,c:null,expected:client.updated_at})),'42501');
   const own=await fetchRow('leads','linked');
   await deny(()=>save(make('leads','linked',{directory:other,account:other,expected:own.updated_at})),'42501');
  });
  await as(other,async()=>{
   equal(await fetchRow('leads','collaborator-semanas'),undefined);
  });
  console.log(`PASS: actual transactional CRM save, unlinked owner, actor audit, rollback and role isolation (${proofs} checks)`);
 }finally{await db.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
