'use strict';
// Reusable fixture for an isolated Supabase Auth + PostgREST harness only.
// Callbacks must be bound to local, disposable services and fictional users.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,'supabase','migrations',f),'utf8');
const literal=x=>"'"+String(x).replaceAll("'","''")+"'";
async function runStage2RoleMatrix({apiUrl,authUrl,sql,request,service,users}){
 for(const addr of [apiUrl,authUrl])assert(['localhost','127.0.0.1','[::1]'].includes(new URL(addr).hostname),'The role matrix may not run against a hosted database.');
 const {advisorA:personal,advisorB:peer,advisorC:foreign,director:technical,inactive,noProfile}=users;
 const org=personal.org, other=foreign.org;
 const initial=read('001_initial_schema.sql');
 const models=['leads','clients','collaborators'].map(n=>{
  const d=initial.match(new RegExp(`create table if not exists public\\.${n} \\([\\s\\S]*?\\n\\);`))?.[0];assert(d);return d;
 });
 const access=read('20260909051417_technical_admin_workflow_contracts.sql')
  .match(/create or replace function public\.can_access_advisor[\s\S]*?grant execute on function public\.can_access_advisor\(uuid\) to authenticated;/)?.[0];
 const updated=initial.match(/create or replace function public\.set_updated_at\(\)[\s\S]*?\$\$;/)?.[0];
 const currentRole=read('20260919030104_platform_billing_and_effective_suspension.sql')
  .match(/create or replace function public\.current_app_role\(\)[\s\S]*?\$function\$;/)?.[0];
 const entitlement=read('20260919043106_enforce_plan_module_entitlements.sql');
 const existingRolePolicies=entitlement.slice(entitlement.indexOf('drop policy if exists leads_select'),entitlement.indexOf('drop policy if exists agenda_select'));
 const modules=entitlement.slice(0,entitlement.indexOf('drop policy if exists leads_select'));
 assert(currentRole&&access&&updated&&existingRolePolicies.includes('clients_select')&&modules.includes('get_my_tenant_entitlements'));
 sql(models.join('\n')+'\n'+currentRole+'\n'+access+'\n'+updated+`
   alter table public.profiles drop constraint profiles_role_check;
   alter table public.profiles add constraint profiles_role_check check(role in ('admin','advisor','tech_admin'));
   alter table public.profiles add column given_names text,add column surnames text;
   update public.profiles set role='tech_admin' where id=${literal(technical.uid)};
   alter table public.platform_tenants add column plan_id text,add column modules_override jsonb,add column seat_limit int;
   create table public.crm_plans(id text primary key,name text,user_limit int,modules text[]);
   insert into public.crm_plans values('synthetic','Synthetic plan',50,array['prospects','clients']);
   update public.platform_tenants set plan_id='synthetic';
   grant select,insert,update,delete on public.leads,public.clients to authenticated;
   alter table public.leads enable row level security;alter table public.clients enable row level security;
   create trigger touch_lead before update on public.leads for each row execute function public.set_updated_at();
   create trigger touch_client before update on public.clients for each row execute function public.set_updated_at();
 `+'\n'+modules+'\n'+existingRolePolicies+'\n'+read('20261026171500_fix_crm_save_conflict_sqlstate.sql'));
 const staff=[];
 for(let i=0;i<4;i++){
  const email='synthetic-operations-'+randomBytes(6).toString('hex')+'@example.com',password=randomBytes(24).toString('hex')+'Ab!';
  const auth=await request('/auth/v1/admin/users',{key:service,jwt:service,method:'POST',data:{email,password,email_confirm:true}});
  assert([200,201].includes(auth.status));
  const uid=auth.body.id;
  sql(`insert into public.profiles(id,organization_id,full_name,active,role) values(${literal(uid)},${literal(org)},'Synthetic operator',true,'admin');`);
  const session=await request('/auth/v1/token?grant_type=password',{method:'POST',data:{email,password}});
  assert.equal(session.status,200);assert.equal(session.body.user.id,uid);staff.push({uid,org,jwt:session.body.access_token});
 }
 for(const [u,label] of [[personal,'own'],[peer,'peer'],[foreign,'foreign']]){
  sql(`insert into public.leads(organization_id,id,advisor_id,name,status) values(${literal(u.org)},${literal('lead-'+label)},${literal(u.uid)},'Synthetic lead','new');
   insert into public.clients(organization_id,id,advisor_id,name,stage) values(${literal(u.org)},${literal('client-'+label)},${literal(u.uid)},'Synthetic client','inicio');`);
 }
 sql(read('20261205085015_commercial_advisor_directory.sql')+'\n'+read('20261205085920_commercial_capture_audit.sql')+'\n'+
   read('20261205083930_advertising_single_owner_pilot.sql')+`
   insert into public.advertising_report_pilot(organization_id,advisor_id,account_id,period_from,period_to,enabled)
    values(${literal(org)},${literal(personal.uid)},${literal(personal.acc)},'2026-12-01','2026-12-01',true);
   notify pgrst,'reload schema';`);
 const query=(table,who,params='?select=id&order=id')=>request('/rest/v1/'+table+params,{jwt:who?.jwt});
 const verified=async(table,who,expected,params)=>{
  const r=await query(table,who,params);assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual(r.body,expected);
 };
 // Wait once for the first post-migration schema cache refresh.
 for(let i=0;i<12;i++){const r=await query('commercial_advisors',technical);if(r.status===200)break;
  if(i===11)throw Error('Local Data API did not refresh');await new Promise(r=>setTimeout(r,40));}
 const paper=await request('/rest/v1/commercial_advisors',{jwt:staff[0].jwt,method:'POST',
  data:{full_name:'Synthetic commercial without login',municipality:'Synthetic municipality',state_name:'Synthetic state'}});
 assert.equal(paper.status,201,JSON.stringify(paper.body));const unlinked=paper.body[0];
 assert.equal(unlinked.profile_id,null);assert.equal(unlinked.created_by,staff[0].uid);
 const made=await request('/rest/v1/rpc/crm_save_changes',{jwt:staff[0].jwt,method:'POST',data:{operations:[{
  table:'clients',id:'client-unlinked',expected:null,row:{id:'client-unlinked',organization_id:org,name:'Synthetic row',stage:'inicio',
    advisor_id:null,collaborator_id:null,payload:{asesorComercialId:unlinked.id}}
 }]}});
 assert.equal(made.status,200,JSON.stringify(made.body));
 await verified('leads',personal,[{id:'lead-own'}]);
 await verified('clients',personal,[{id:'client-own'}]);
 await verified('commercial_advisors',personal,[{id:personal.uid}]);
 await verified('crm_capture_audit',personal,[]);
 await verified('clients',foreign,[{id:'client-foreign'}]);
 await verified('crm_capture_audit',foreign,[]);
 await verified('clients',inactive,[]);await verified('leads',noProfile,[]);
 for(const who of [technical,...staff]){
  await verified('leads',who,[{id:'lead-own'},{id:'lead-peer'}]);
  await verified('clients',who,[{id:'client-own'},{id:'client-peer'},{id:'client-unlinked'}]);
  await verified('crm_capture_audit',who,[{action:'created',actor_profile_id:staff[0].uid}], '?select=action,actor_profile_id');
  await verified('advertising_report_pilot',who,[],'?select=account_id');
  await verified('advertising_campaign_daily',who,[],'?select=account_id');
 }
 await verified('advertising_report_pilot',personal,[{account_id:personal.acc}],'?select=account_id');
 await verified('advertising_campaign_daily',personal,[{account_id:personal.acc}],'?select=account_id');
 const forbidden=await request('/rest/v1/commercial_advisors',{jwt:personal.jwt,method:'POST',data:{full_name:'Synthetic not permitted'}});
 assert.equal(forbidden.status,403);
 const immutable=await request('/rest/v1/crm_capture_audit?record_id=eq.client-unlinked',{jwt:technical.jwt,method:'PATCH',data:{action:'edited'}});
 assert([403,405].includes(immutable.status));
 const noSession=await query('crm_capture_audit',null);
 assert([401,403,404].includes(noSession.status));
 equalPrivilege();
 function equalPrivilege(){
  const paths=sql(`select column_name from information_schema.columns where table_schema='public' and table_name='crm_capture_audit' and column_name in ('curp','phone','email','payload','notes');`);
  assert(!/\b(curp|phone|email|payload|notes)\b/.test(paths));
 }
 console.log('PASS: signed sessions for five administrators and personal advisor; own CRM, private ads, commercial directory, immutable audit, inactive and cross-tenant denials');
}
module.exports={runStage2RoleMatrix};
