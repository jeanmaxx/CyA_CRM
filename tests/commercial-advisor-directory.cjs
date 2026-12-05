'use strict';
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const A='10000000-0000-4000-8000-000000000001', B='10000000-0000-4000-8000-000000000002';
const ids=Object.fromEntries(['advisor','director','operations','legacy','foreign','inactive','tech'].map((x,i)=>[x,`20000000-0000-4000-8000-00000000000${i+1}`]));
const read=f=>readFileSync(join(__dirname,'..','supabase','migrations',f),'utf8');
const ddl=read('001_initial_schema.sql');
const resolver=read('20260919030104_platform_billing_and_effective_suspension.sql');
const history=read('20261205070357_advertising_private_history.sql');
const migration=read('20261205085015_commercial_advisor_directory.sql');
async function run(){
 const db=await PGlite.create();
 let checks=0;
 const check=(x,m)=>{assert(x,m);checks++;};
 const equal=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
 const fails=async(fn,code)=>{await assert.rejects(fn,{code});checks++;};
 const optional=async(role,uid,fn)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);
  await db.exec(`set role ${role}`);try{return await fn();}finally{await db.exec('reset role');}
 };
 const rows=async(q,params)=> (await db.query(q,params)).rows;
 try{
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
  `);
  for(const table of ['organizations','profiles']){
   const block=ddl.match(new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?\\n\\);`))?.[0];
   check(Boolean(block),'Production schema is available');
   await db.exec(block);
  }
  await db.exec(`
    alter table public.profiles drop constraint profiles_role_check;
    alter table public.profiles add constraint profiles_role_check check(role in ('admin','advisor','tech_admin'));
    alter table public.profiles add column given_names text,add column surnames text;
    create table public.platform_tenants(organization_id uuid primary key,status text);
    create table public.leads(organization_id uuid,id text,advisor_id uuid,legacy_advisor_id text,updated_at timestamptz default now());
    create table public.clients(like public.leads including all);
    create table public.collaborators(like public.leads including all);
  `);
  for(const name of ['current_org_id','current_app_role']){
   const f=resolver.match(new RegExp(`create or replace function public\\.${name}\\(\\)[\\s\\S]*?\\$function\\$;`))?.[0];
   check(Boolean(f),'Exact current role resolver');await db.exec(f);
  }
  const touch=ddl.match(/create or replace function public\.set_updated_at\(\)[\s\S]*?\$\$;/)?.[0];
  check(Boolean(touch));await db.exec(touch);
  const idx=history.match(/create unique index profiles_org_id_advertising_uidx[^;]+;/)?.[0];
  check(Boolean(idx));await db.exec(idx);
  await db.query("insert into public.organizations(id,name,slug) values ($1,'Synthetic A','test-stage2-a'),($2,'Synthetic B','test-stage2-b')",[A,B]);
  for(const [name,id] of Object.entries(ids)){
   await db.query("insert into auth.users values ($1)",[id]);
   const role=name==='tech'?'tech_admin':['director','operations','legacy'].includes(name)?'admin':'advisor';
   await db.query("insert into public.profiles(id,organization_id,full_name,given_names,surnames,city,legacy_id,role,active) values ($1,$2,$3,$4,$5,'Raw city data',$6,$7,$8)",
    [id,name==='foreign'?B:A,'Synthetic '+name,name==='advisor'?'Synthetic':null,name==='advisor'?'Advisor':null,name==='legacy'?'prior-legacy':null,role,name!=='inactive']);
  }
  await db.query("insert into public.leads(organization_id,id,advisor_id,legacy_advisor_id) values ($1,'registered',$2,null),($1,'legacy',null,'prior-legacy'),($3,'not-same-org',null,'prior-legacy')",[A,ids.operations,B]);
  await db.query("insert into public.clients(organization_id,id,advisor_id) values ($1,'client-a',$2),($3,'client-b',$4)",[A,ids.advisor,B,ids.foreign]);
  const before={leads:await rows('select * from public.leads order by id'),clients:await rows('select * from public.clients order by id'),
   profiles:await rows('select * from public.profiles order by id'),auth:await rows('select * from auth.users order by id')};
  await db.exec(migration);
  equal(await rows('select * from public.leads order by id'),before.leads,'No historical assignments or timestamps changed');
  equal(await rows('select * from public.clients order by id'),before.clients);
  equal(await rows('select * from public.profiles order by id'),before.profiles);
  equal(await rows('select * from auth.users order by id'),before.auth);
  const seeded=await rows('select id,profile_id,full_name,municipality,state_name,active from public.commercial_advisors order by id');
  equal(seeded.map(a=>a.id),[ids.advisor,ids.operations,ids.legacy,ids.foreign,ids.inactive]);
  check(seeded.every(a=>a.id===a.profile_id&&a.municipality===null&&a.state_name===null),'Existing UUIDs and distinct place fields');
  equal(seeded.find(a=>a.id===ids.inactive)?.active,false);
  await optional('anon',null,async()=>{await fails(()=>rows('select id from public.commercial_advisors'),'42501');});
  await optional('authenticated',ids.advisor,async()=>{
   equal(await rows('select id from public.commercial_advisors'),[{id:ids.advisor}]);
   await fails(()=>rows("insert into public.commercial_advisors(full_name) values ('Fake')"),'42501');
   equal(await rows("update public.commercial_advisors set municipality='No' returning id"),[]);
  });
  let unlinked;
  await optional('authenticated',ids.director,async()=>{
   equal(await rows('select id from public.commercial_advisors order by id'),[ids.advisor,ids.operations,ids.legacy,ids.inactive].map(id=>({id})));
   [unlinked]=await rows("insert into public.commercial_advisors(full_name,municipality,state_name) values ('Synthetic unlinked','Synthetic municipality','Synthetic state') returning id,profile_id,created_by,organization_id");
   equal([unlinked.organization_id,unlinked.profile_id,unlinked.created_by],[A,null,ids.director]);
   await fails(()=>rows("insert into public.commercial_advisors(full_name,profile_id) values ('No',$1)",[ids.director]),'42501');
   await fails(()=>rows("insert into public.commercial_advisors(full_name,organization_id) values ('No',$1)",[B]),'42501');
   await fails(()=>rows("update public.commercial_advisors set profile_id=$1 where id=$2",[ids.director,unlinked.id]),'42501');
   await fails(()=>rows("delete from public.commercial_advisors where id=$1",[unlinked.id]),'42501');
   equal(await rows("update public.commercial_advisors set active=false where id=$1 returning id",[ids.advisor]),[{id:ids.advisor}]);
   equal(await rows("update public.commercial_advisors set active=false where id=$1 returning id",[ids.foreign]),[]);
  });
  equal(await rows('select * from auth.users order by id'),before.auth,'No Auth user was created for the unlinked advisor');
  equal(await rows('select active,role from public.profiles where id=$1',[ids.advisor]),[{active:true,role:'advisor'}]);
  await optional('authenticated',ids.foreign,async()=>{equal(await rows('select id from public.commercial_advisors'),[{id:ids.foreign}]);});
  await optional('authenticated',ids.inactive,async()=>{equal(await rows('select id from public.commercial_advisors'),[]);});
  await optional('authenticated',ids.tech,async()=>{
   equal((await rows("select id from public.commercial_advisors where profile_id is null")).length,1);
  });
  await db.query('delete from auth.users where id=$1',[ids.advisor]);
  equal(await rows('select id,profile_id from public.commercial_advisors where id=$1',[ids.advisor]),[{id:ids.advisor,profile_id:null}]);
  await db.query("insert into public.platform_tenants values ($1,'suspended')",[A]);
  await optional('authenticated',ids.director,async()=>{equal(await rows('select id from public.commercial_advisors'),[]);});
  console.log(`PASS: commercial advisor directory, separate Auth, unlinked records and tenant isolation (${checks} checks)`);
 }finally{await db.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
