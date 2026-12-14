'use strict';
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const read=f=>readFileSync(join(__dirname,'..','supabase','migrations',f),'utf8');
const initial=read('001_initial_schema.sql');
const tech=read('20260909051417_technical_admin_workflow_contracts.sql');
const resolver=read('20260919030104_platform_billing_and_effective_suspension.sql');
const migration=read('20261205151000_internal_account_provisioning.sql');
const org='ca000000-0000-4000-8000-000000000001';
const other='ca000000-0000-4000-8000-000000000002';
const uid=n=>'51000000-0000-4000-8000-00000000000'+n;
async function run(){
 const db=await PGlite.create();
 let checks=0;
 const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
 const fails=async fn=>{await assert.rejects(fn,{code:'42501'});checks++;};
 const rows=async (sql,params)=> (await db.query(sql,params)).rows;
 const as=async(role,id,fn)=>{
  await rows("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[id||'',role]);
  await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}
 };
 const addAuth=(n,metadata={})=>rows("insert into auth.users values ($1,$2,$3)",[uid(n),`u${n}@example.invalid`,metadata]);
 try {
  await db.exec(`
   create role authenticated;create role anon;create role service_role bypassrls;
   create schema auth;grant usage on schema auth to authenticated,service_role;
   create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
   create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function auth.role() returns text language sql stable as
    $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
  `);
  for(const tab of ['organizations','profiles'])await db.exec(initial.match(new RegExp(`create table if not exists public\\.${tab} \\([\\s\\S]*?\\n\\);`))[0]);
  await db.exec(`
   alter table public.profiles drop constraint profiles_role_check;
   alter table public.profiles add constraint profiles_role_check check(role in ('admin','advisor','tech_admin'));
   alter table public.profiles add column given_names text,add column surnames text,add column birth_date date;
   alter table public.profiles enable row level security;
   create table public.platform_tenants(organization_id uuid primary key,status text);
   grant all on public.profiles to authenticated,service_role;
  `);
  for(const name of ['current_org_id','current_app_role'])await db.exec(resolver.match(new RegExp(`create or replace function public\\.${name}\\(\\)[\\s\\S]*?\\$function\\$;`))[0]);
  await db.exec(initial.match(/create policy profiles_select on public.profiles[\s\S]*?;/)[0]);
  await db.exec(tech.slice(tech.indexOf('drop policy if exists profiles_update'),tech.indexOf('-- Server-authored')));
  await db.exec(read('20260919031031_multi_tenant_internal_user_bootstrap.sql'));
  await db.exec(initial.match(/create trigger on_auth_user_created[\s\S]*?;/)[0]);
  await db.exec(`insert into public.organizations(id,name,slug) values ('${org}','Synthetic One','test-one'),('${other}','Synthetic Two','test-two');`);
  for(const n of [1,2,3,4])await addAuth(n);
  eq(await rows('select id from public.profiles order by id'),[1,2,3,4].map(n=>({id:uid(n)})));
  await rows("update public.profiles set role=case when id=$1 then 'tech_admin' else 'admin' end where id in ($1,$2)",[uid(1),uid(2)]);
  await rows('update public.profiles set organization_id=$1 where id=$2',[other,uid(4)]);
  const before=await rows('select * from public.profiles order by id');
  await db.exec(migration);
  eq(await rows('select * from public.profiles order by id'),before);
  for(const [n,metadata] of [[5,{}],[6,{portal:'collaborator'}],[7,{portal:'platform'}],[8,{portal:'internal'}]])await addAuth(n,metadata);
  eq(await rows('select * from public.profiles order by id'),before);
  await as('authenticated',uid(5),async()=>eq(await rows('select id from public.profiles'),[]));
  for(const [n,role] of [[1,'tech_admin'],[2,'admin'],[3,'advisor']])await as('authenticated',uid(n),async()=>{
   for(const patch of ["role='tech_admin'","active=false","email='other@example.invalid'"])await fails(()=>rows(`update public.profiles set ${patch} where id=$1`,[uid(n)]));
   await fails(()=>rows("insert into public.profiles(id,organization_id,full_name) values($1,$2,'Unauthorized')",[uid(5),org]));
   await fails(()=>rows("delete from public.profiles where id=$1",[uid(3)]));
   eq(await rows("update public.profiles set photo_path='test.jpg' where id=$1 returning photo_path",[uid(n)]),[{photo_path:'test.jpg'}]);
   eq(await rows("update public.profiles set photo_path='not-visible.jpg' where id=$1 returning id",[uid(4)]),[]);
   if(role!=='tech_admin')await fails(()=>rows("update public.profiles set full_name='Unauthorized' where id=$1",[uid(n)]));
  });
  await as('authenticated',uid(1),async()=>{
   eq(await rows("update public.profiles set city='Synthetic City' where id=$1 returning city",[uid(3)]),[{city:'Synthetic City'}]);
  });
  await as('service_role',null,async()=>{
   eq(await rows("insert into public.profiles(id,organization_id,full_name) values ($1,$2,'Authorized') returning active",[uid(8),org]),[{active:true}]);
   eq(await rows("update public.profiles set active=false where id=$1 returning active",[uid(8)]),[{active:false}]);
  });
  await as('authenticated',uid(8),async()=>eq(await rows('select id from public.profiles'),[]));
  console.log(`PASS: membership requires trusted provisioning; no existing account changes; self photo and technical metadata preserved (${checks} SQL checks)`);
 }finally{await db.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
