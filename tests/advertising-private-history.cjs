'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const {reconcile}=require('../app-advertising-metrics.js');

const migrations=path.join(__dirname,'..','supabase','migrations');
const read=name=>fs.readFileSync(path.join(migrations,name),'utf8');
const orgA='10000000-0000-4000-8000-000000000001';
const orgB='10000000-0000-4000-8000-000000000002';
const ids=Object.fromEntries(['alice','bob','another','inactive','admin','noProfile']
  .map((name,i)=>[name,`20000000-0000-4000-8000-00000000000${i+1}`]));
const migration=fs.readdirSync(migrations).filter(name=>/^\d+_advertising_private_history\.sql$/.test(name));
assert.equal(migration.length,1);

async function run(){
  // Actual PostgreSQL engine in memory. Supabase's gateway/Auth is represented
  // by isolated roles and an injected JWT subject; no sessions or data from prod.
  const db=await PGlite.create();
  try{
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated;
    `);
    const initial=read('001_initial_schema.sql');
    for(const name of ['organizations','profiles']){
      const ddl=initial.match(new RegExp(`create table if not exists public\\.${name} \\([\\s\\S]*?\\n\\);`));
      assert(ddl,`CRM schema missing: ${name}`);
      await db.exec(ddl[0]);
    }
    await db.exec(`
      create table public.platform_tenants (organization_id uuid primary key, status text);
      -- No profile grants here: the migration must provide its own minimum.
    `);
    const billing=read('20260919030104_platform_billing_and_effective_suspension.sql');
    const orgResolver=billing.match(/create or replace function public\.current_org_id\(\)[\s\S]*?\$function\$;/);
    assert(orgResolver,'CRM organization resolver not found');
    await db.exec(orgResolver[0]);
    await db.exec('revoke all on function public.current_org_id() from public; grant execute on function public.current_org_id() to authenticated;');
    await db.exec(read(migration[0]));
    await db.exec(read('20261205082655_advertising_ad_evidence.sql'));
    const profileGrants=(await db.query(`
      select r.role, a.attname as column_name
      from (values ('anon'),('authenticated'),('service_role')) as r(role)
      cross join pg_attribute a
      where a.attrelid='public.profiles'::regclass and a.attnum>0 and not a.attisdropped
        and has_column_privilege(r.role,a.attrelid,a.attnum,'SELECT')
      order by r.role,a.attname
    `)).rows;
    assert.deepEqual(profileGrants,['active','id','organization_id'].map(column_name=>({
      role:'service_role',column_name
    })),'The migration grants exactly three profile columns, only to the server role');

    await db.query("insert into public.organizations(id,name,slug) values ($1,'Test A','test-a'),($2,'Test B','test-b')",[orgA,orgB]);
    await db.query("insert into public.platform_tenants values ($1,'active'),($2,'active')",[orgA,orgB]);
    for(const [name,id] of Object.entries(ids)){
      await db.query('insert into auth.users values ($1)',[id]);
      if(name==='noProfile')continue;
      await db.query('insert into public.profiles(id,organization_id,full_name,active,role) values ($1,$2,$3,$4,$5)',
        [id,name==='another'?orgB:orgA,name,name!=='inactive',name==='admin'?'admin':'advisor']);
    }
    const as=async(role,subject,fn)=>{
      assert(['anon','authenticated','service_role'].includes(role));
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[subject||'']);
      await db.exec(`set role ${role}`);
      try{return await fn();}
      finally{await db.exec('reset role');}
    };
    const account=(org,advisor,id)=>db.query(
      "insert into public.advertising_accounts(organization_id,advisor_id,platform,account_id,currency,reporting_timezone) values ($1,$2,'meta',$3,'MXN','America/Mexico_City')",
      [org,advisor,id]);
    const snapshot=[
      orgA,'meta','101','201','2026-12-01','MXN','Campaign A','20.50',10,2,null,'meta_api','2026-12-02T12:00:00Z'
    ];
    const upsert=async(changes={})=>{
      const args=Object.assign([...snapshot],changes);
      const res=await db.query('select public.upsert_advertising_campaign_day($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) as changed',args);
      return res.rows[0].changed;
    };
    const deny=fn=>assert.rejects(fn,{code:'42501'});
    await as('service_role',null,async()=>{
      await deny(()=>db.query('select email from public.profiles'));
      await deny(()=>db.exec("update public.profiles set active=false where false"));
      await account(orgA,ids.alice,'101');
      await account(orgA,ids.bob,'102');
      await account(orgB,ids.another,'103');
      await account(orgA,ids.inactive,'104');
      await account(orgA,ids.admin,'105');
      await assert.rejects(()=>account(orgB,ids.alice,'106'),{code:'23503'});
      await assert.rejects(()=>account(orgB,ids.another,'101'),{code:'23505'});
      await deny(()=>db.exec("update public.advertising_accounts set advisor_id=null where account_id='101'"));
      assert.equal(await upsert(),true);
      assert.equal(await upsert(),false,'repeating an observation cannot duplicate it');
      assert.equal(await upsert({7:'999',12:'2026-12-02T11:00:00Z'}),false,'older data cannot overwrite a newer observation');
      const first=(await db.query("select spend::text,leads::text from public.advertising_campaign_daily where account_id='101'")).rows;
      assert.deepEqual(first,[{spend:'20.5000',leads:null}],'Mismatched or unavailable leads remain unknown, not zero');
      assert.equal(await upsert({7:'22.25',10:0,11:'windsor',12:'2026-12-02T13:00:00Z'}),true);
      assert.equal(await upsert({2:'102',3:'202',7:'31'}),true);
      assert.equal(await upsert({0:orgB,2:'103',3:'203',7:'42'}),true);
      assert.equal(await upsert({2:'105',3:'205'}),true);
      await assert.rejects(()=>upsert({2:'104'}),{code:'22023'});
      await assert.rejects(()=>upsert({2:'999'}),{code:'22023'});
      await assert.rejects(()=>upsert({0:orgB}),{code:'22023'});
      await assert.rejects(()=>upsert({5:'USD'}),{code:'22023'});
      await assert.rejects(()=>upsert({7:'NaN',12:'2026-12-02T14:00:00Z'}),{code:'23514'});
      await deny(()=>db.exec("update public.advertising_campaign_daily set account_id='102' where account_id='101'"));
    });
    const {buildAdvertisingAdBatch}=await import('../supabase/functions/_shared/advertising-ad-import.mjs');
    const scope={organizationId:orgA,advisorId:ids.alice,accountId:'101',currency:'MXN',
      timeZone:'America/Mexico_City',from:'2026-12-01',to:'2026-12-01'};
    const observedAt='2026-12-02T13:00:00Z';
    const rawAd={account_id:'act_101',account_currency:'MXN',campaign_id:'201',ad_id:'301',
      date:'2026-12-01',spend:'15.2500',actions_lead:1,campaign:'Synthetic campaign',ad_name:'Synthetic ad'};
    const rawEvidence={id:'l:9012345678901234',campaign_id:'c:201',ad_id:'ag:301',
      created_time:'2026-12-02T03:59:00Z',is_organic:'false',full_name:'STRIP_THIS',phone:'STRIP_THIS'};
    const build=(over={})=>buildAdvertisingAdBatch({scope,ads:[rawAd],evidence:[rawEvidence],observedAt,...over});
    const normalized=build({ads:[rawAd,{...rawAd,spend:15.25}],evidence:[rawEvidence,rawEvidence]});
    assert.equal(normalized.p_ads.length,1);
    assert.equal(normalized.p_evidence.length,1);
    assert.doesNotMatch(JSON.stringify(normalized),/STRIP_THIS|phone|full_name/);
    assert.throws(()=>build({evidence:[{...rawEvidence,id:Number(rawEvidence.id.slice(2))}]}),/strings/);
    assert.throws(()=>build({evidence:[{...rawEvidence,is_organic:true}]}),/No verified/);
    assert.throws(()=>build({evidence:[{...rawEvidence,created_time:'2026-12-02T07:00:00Z'}]}),/No verified/);
    assert.throws(()=>build({ads:[rawAd,{...rawAd,spend:10}]}),/Conflicting provider rows/);
    assert.throws(()=>build({ads:[{...rawAd,account_currency:'USD'}]}),/outside/);
    const apply=async(args=normalized)=>{
      const r=await db.query("select public.import_advertising_ad_evidence_batch($1,$2,$3,$4,$5::jsonb,$6::jsonb) as result",
        [args.p_organization_id,args.p_advisor_id,args.p_account_id,args.p_currency,JSON.stringify(args.p_ads),JSON.stringify(args.p_evidence)]);
      return r.rows[0].result;
    };
    const ad2={...normalized.p_ads[0],ad_id:'302',spend:'4'};
    await as('service_role',null,async()=>{
      assert.deepEqual(await apply(),{ads_changed:1,evidence_added:1});
      assert.deepEqual(await apply(),{ads_changed:0,evidence_added:0});
      assert.deepEqual(await apply({...normalized,p_ads:[{...normalized.p_ads[0],spend:'3',observed_at:'2026-12-02T12:00:00Z'}]}),
        {ads_changed:0,evidence_added:0});
      await assert.rejects(()=>apply({...normalized,p_ads:[{...normalized.p_ads[0],spend:'5'}]}),{code:'23505'});
      await assert.rejects(()=>apply({...normalized,p_ads:[ad2],p_evidence:[{...normalized.p_evidence[0],ad_id:'302'}]}),{code:'23505'});
      assert.equal((await db.query("select count(*)::int n from public.advertising_ad_daily")).rows[0].n,1,'Conflicting evidence rolls back its ad');
      await assert.rejects(()=>apply({...normalized,p_ads:[{...ad2,spend:'10'}],p_evidence:[]}),{code:'22023'});
      await assert.rejects(()=>apply({...normalized,p_advisor_id:ids.bob}),{code:'22023'});
      await assert.rejects(()=>apply({...normalized,p_currency:'USD'}),{code:'22023'});
      await assert.rejects(()=>apply({...normalized,p_ads:[],p_evidence:[{...normalized.p_evidence[0],external_lead_id:'902',ad_id:'777'}]}),{code:'23503'});
      await assert.rejects(()=>apply({...normalized,p_ads:[{...normalized.p_ads[0],phone:'no'}]}),{code:'22023'});
      await assert.rejects(()=>apply({...normalized,p_account_id:'102',p_advisor_id:ids.bob,
        p_ads:[{...normalized.p_ads[0],campaign_id:'202'}],p_evidence:[]}),{code:'23505'});
      assert.deepEqual(await apply({...normalized,p_ads:[ad2],p_evidence:[]}),{ads_changed:1,evidence_added:0});
      assert.deepEqual(await apply({...normalized,p_ads:[{...ad2,spend:'5',observed_at:'2026-12-02T14:00:00Z'}],p_evidence:[]}),
        {ads_changed:1,evidence_added:0});
    });
    await as('anon',null,async()=>{
      await deny(()=>apply());
      await deny(()=>db.query('select * from public.advertising_meta_evidence'));
    });
    for(const [who,adsCount,evidenceCount] of [[ids.alice,2,1],[ids.bob,0,0],[ids.another,0,0],[ids.admin,0,0]]){
      await as('authenticated',who,async()=>{
        assert.equal((await db.query('select ad_id from public.advertising_ad_daily')).rows.length,adsCount);
        assert.equal((await db.query('select external_lead_id from public.advertising_meta_evidence')).rows.length,evidenceCount);
        await deny(()=>apply());
        await deny(()=>db.query('select * from public.advertising_ad_identities'));
      });
    }
    await as('anon',null,async()=>{
      await deny(()=>db.query('select * from public.advertising_accounts'));
      await deny(()=>db.query('select * from public.advertising_campaign_daily'));
      await deny(()=>upsert());
    });
    const idsFrom=async table=>(await db.query(`select account_id from public.${table} order by account_id`)).rows.map(x=>x.account_id);
    const expectOwner=async (subject,expected)=>as('authenticated',subject,async()=>{
      assert.deepEqual(await idsFrom('advertising_accounts'),expected);
      assert.deepEqual(await idsFrom('advertising_campaign_daily'),expected);
    });
    await expectOwner(ids.alice,['101']);
    await expectOwner(ids.bob,['102']);
    await expectOwner(ids.another,['103']);
    await expectOwner(ids.admin,['105']);
    await expectOwner(ids.inactive,[]);
    await expectOwner(ids.noProfile,[]);
    await expectOwner(null,[]);
    await as('authenticated',ids.alice,async()=>{
      await deny(()=>account(orgA,ids.alice,'112'));
      await deny(()=>upsert());
      await deny(()=>db.exec("update public.advertising_campaign_daily set spend=0 where account_id='101'"));
      await deny(()=>db.exec("delete from public.advertising_campaign_daily where account_id='101'"));
      assert.deepEqual((await db.query('select spend::text,leads::text,source from public.advertising_campaign_daily')).rows,
        [{spend:'22.2500',leads:'0',source:'windsor'}],'Updated snapshot counted once, and zero leads is not unknown');
      const dailyRows=(await db.query('select organization_id,platform,account_id,campaign_id,report_date::text,spend::text,leads::text from public.advertising_campaign_daily')).rows;
      const accountScope={organizationId:orgA,advisorId:ids.alice,accountId:'101',currency:'MXN',timeZone:'America/Mexico_City'};
      const options={account:accountScope,from:'2026-12-01',to:'2026-12-01',dailyRows,
        leads:[{id:'l1',organizationId:orgA,asesorId:ids.alice,metaLead:{externalId:'demo1'}}],
        providerLeads:[{externalId:'demo1',organizationId:orgA,advisorId:ids.alice,accountId:'101',campaignId:'201',reportingDate:'2026-12-01'}],
        clients:[{id:'c1',origenLeadId:'l1',organizationId:orgA,asesorId:ids.alice,paid:true}],
        commission:()=>100,isPaid:c=>c.paid,isClosed:()=>true};
      const initial=reconcile(options);
      const output=reconcile({...options,coverage:{scope:initial.scope,spendComplete:true,attributionComplete:true,collectionsComplete:true,commissionCurrency:'MXN'}});
      assert.equal(output.totals.spend,22.25);
      assert.equal(output.totals.collected,100);
      assert.equal(output.profitability.afterAds,77.75,'Reconciliation works with the actual authorized SQL row projection');

    });
    await db.exec(read('20261205083930_advertising_single_owner_pilot.sql'));
    await expectOwner(ids.alice,[]);
    await expectOwner(ids.bob,[]);
    await db.query("insert into public.advertising_report_pilot(organization_id,advisor_id,account_id,period_from,period_to,enabled) values ($1,$2,'101','2026-12-01','2026-12-01',true)",[orgA,ids.alice]);
    await expectOwner(ids.alice,['101']);
    for(const user of [ids.bob,ids.admin,ids.another]){
      await expectOwner(user,[]);
      await as('authenticated',user,async()=>{
        assert.equal((await db.query('select * from public.advertising_report_pilot')).rows.length,0);
        assert.equal((await db.query('select * from public.advertising_ad_daily')).rows.length,0);
        assert.equal((await db.query('select * from public.advertising_meta_evidence')).rows.length,0);
      });
    }
    await as('authenticated',ids.alice,async()=>{
      assert.equal((await db.query('select account_id from public.advertising_report_pilot')).rows.length,1);
      assert.equal((await db.query('select ad_id from public.advertising_ad_daily')).rows.length,2);
      assert.equal((await db.query('select external_lead_id from public.advertising_meta_evidence')).rows.length,1);
      await deny(()=>db.exec("update public.advertising_report_pilot set enabled=false"));
    });
    await db.query("update public.advertising_report_pilot set enabled=false");
    await expectOwner(ids.alice,[]);
    await db.query("update public.platform_tenants set status='suspended' where organization_id=$1",[orgB]);
    await expectOwner(ids.another,[]);
    await db.query('delete from auth.users where id=$1',[ids.alice]);
    await expectOwner(ids.alice,[]);
    assert.deepEqual((await db.query("select advisor_id from public.advertising_accounts where account_id='101'")).rows,[{advisor_id:null}]);
    assert.deepEqual((await db.query("select account_id from public.advertising_campaign_daily where account_id='101'")).rows,[{account_id:'101'}],
      'Deleting a CRM profile revokes read access without destroying the historical observations');
    console.log('PASS: owned ads history, cross-tenant and admin isolation, blocked anonymous/browser writes, safe snapshot retries, account lifecycle and no live connections');
  }finally{await db.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
