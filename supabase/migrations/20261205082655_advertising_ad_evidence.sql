-- Draft only. Extends the private campaign history with ad observations
-- and a minimal provider-ID bridge. Does not connect a source or load data.
begin;

-- Meta ad identities cannot move between accounts or campaigns on retry.
create table public.advertising_ad_identities (
  organization_id uuid not null,
  platform text not null check (platform = 'meta'),
  account_id text not null,
  campaign_id text not null check (campaign_id ~ '^[0-9]{1,40}$'),
  ad_id text not null check (ad_id ~ '^[0-9]{1,40}$'),
  primary key (platform, ad_id),
  unique (organization_id, platform, account_id, campaign_id, ad_id),
  foreign key (organization_id, platform, account_id)
    references public.advertising_accounts(organization_id, platform, account_id) on delete cascade
);
alter table public.advertising_ad_identities enable row level security;
revoke all on public.advertising_ad_identities from public, anon, authenticated, service_role;
grant select, insert on public.advertising_ad_identities to service_role;

create table public.advertising_ad_daily (
  organization_id uuid not null,
  platform text not null check (platform = 'meta'),
  account_id text not null,
  report_date date not null check (isfinite(report_date)),
  campaign_id text not null,
  ad_id text not null check (ad_id ~ '^[0-9]{1,40}$'),
  campaign_name text check (length(campaign_name) <= 300),
  ad_name text check (length(ad_name) <= 300),
  spend numeric(18,4) not null check (spend >= 0 and spend < 100000000000000),
  leads bigint check (leads >= 0),
  source text not null check (source in ('windsor','meta_api')),
  observed_at timestamptz not null check (isfinite(observed_at)),
  primary key (organization_id, platform, account_id, report_date, campaign_id, ad_id),
  foreign key (organization_id, platform, account_id, report_date, campaign_id)
    references public.advertising_campaign_daily(organization_id, platform, account_id, report_date, campaign_id)
    on delete cascade,
  foreign key (organization_id, platform, account_id, campaign_id, ad_id)
    references public.advertising_ad_identities(organization_id, platform, account_id, campaign_id, ad_id)
    on delete cascade
);

create table public.advertising_meta_evidence (
  organization_id uuid not null,
  platform text not null check (platform = 'meta'),
  account_id text not null,
  report_date date not null,
  campaign_id text not null,
  ad_id text not null,
  external_lead_id text not null check (external_lead_id ~ '^[0-9]{1,40}$'),
  source text not null check (source in ('meta_sheet','meta_leads')),
  created_at timestamptz not null default now(),
  primary key (platform, external_lead_id),
  foreign key (organization_id, platform, account_id, report_date, campaign_id, ad_id)
    references public.advertising_ad_daily(organization_id, platform, account_id, report_date, campaign_id, ad_id)
    on delete cascade
);
create index advertising_meta_evidence_scope_idx on public.advertising_meta_evidence
  (organization_id, platform, account_id, report_date, external_lead_id);

alter table public.advertising_ad_daily enable row level security;
alter table public.advertising_meta_evidence enable row level security;
revoke all on public.advertising_ad_daily, public.advertising_meta_evidence from public, anon, authenticated, service_role;
grant select on public.advertising_ad_daily, public.advertising_meta_evidence to authenticated;
grant select, insert on public.advertising_ad_daily, public.advertising_meta_evidence to service_role;
grant update (campaign_name, ad_name, spend, leads, source, observed_at) on public.advertising_ad_daily to service_role;

create policy advertising_ad_owner_read on public.advertising_ad_daily for select to authenticated
using (organization_id = (select public.current_org_id()) and exists (
  select 1 from public.advertising_accounts a where a.organization_id = advertising_ad_daily.organization_id
    and a.platform = advertising_ad_daily.platform and a.account_id = advertising_ad_daily.account_id
    and a.advisor_id = (select auth.uid())
));
create policy advertising_evidence_owner_read on public.advertising_meta_evidence for select to authenticated
using (organization_id = (select public.current_org_id()) and exists (
  select 1 from public.advertising_accounts a where a.organization_id = advertising_meta_evidence.organization_id
    and a.platform = advertising_meta_evidence.platform and a.account_id = advertising_meta_evidence.account_id
    and a.advisor_id = (select auth.uid())
));

-- A single transaction. Campaign-day rows must already be registered by the
-- campaign importer. Evidence cannot create or reassign an ad/account/day.
create function public.import_advertising_ad_evidence_batch(
  p_organization_id uuid, p_advisor_id uuid, p_account_id text, p_currency text,
  p_ads jsonb, p_evidence jsonb
) returns jsonb
language plpgsql security invoker
set search_path = ''
as $function$
declare
  j jsonb;
  prior public.advertising_ad_daily%rowtype;
  proof public.advertising_meta_evidence%rowtype;
  d date;
  c text;
  ad text;
  ext text;
  stamp timestamptz;
  charge numeric(18,4);
  nleads bigint;
  ads_changed integer := 0;
  evidence_added integer := 0;
begin
  if p_ads is null or p_evidence is null or pg_catalog.jsonb_typeof(p_ads) <> 'array'
      or pg_catalog.jsonb_typeof(p_evidence) <> 'array' then
    raise exception 'Advertising batches require arrays' using errcode='22023';
  end if;
  if pg_catalog.jsonb_array_length(p_ads) > 1000 or pg_catalog.jsonb_array_length(p_evidence) > 1000 then
    raise exception 'Advertising batch exceeds the row limit' using errcode='22023';
  end if;
  -- Serialize batches for one registered account to keep retry semantics stable.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(coalesce(p_account_id,''),94206));
  if not exists (
    select 1 from public.advertising_accounts a
    join public.profiles p on p.organization_id=a.organization_id and p.id=a.advisor_id
    where a.organization_id=p_organization_id and a.platform='meta' and a.account_id=p_account_id
      and a.advisor_id=p_advisor_id and p.active and a.currency=p_currency
  ) then
    raise exception 'Advertising account, advisor or currency is not registered' using errcode='22023';
  end if;

  for j in select value from pg_catalog.jsonb_array_elements(p_ads) loop
    if pg_catalog.jsonb_typeof(j) <> 'object'
      or j - array['report_date','campaign_id','ad_id','campaign_name','ad_name','spend','leads','source','observed_at'] <> '{}'::jsonb
      or pg_catalog.jsonb_typeof(j->'campaign_id') is distinct from 'string'
      or pg_catalog.jsonb_typeof(j->'ad_id') is distinct from 'string'
      or not coalesce(j->>'campaign_id' ~ '^[0-9]{1,40}$',false)
      or not coalesce(j->>'ad_id' ~ '^[0-9]{1,40}$',false)
      or not coalesce(j->>'spend' ~ '^[0-9]{1,14}(\.[0-9]{1,4})?$',false)
      or (j->>'leads' is not null and j->>'leads' !~ '^[0-9]{1,18}$')
      or not coalesce(j->>'report_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false)
      or not coalesce(j->>'observed_at' ~ 'T.*(Z|[+-][0-9]{2}:?[0-9]{2})$',false)
      or not coalesce(j->>'source' in ('meta_api','windsor'),false) then
      raise exception 'Invalid or unexpected fields in an advertising observation' using errcode='22023';
    end if;
    d := (j->>'report_date')::date; c := j->>'campaign_id'; ad := j->>'ad_id';
    stamp := (j->>'observed_at')::timestamptz;
    charge := (j->>'spend')::numeric; nleads := (j->>'leads')::bigint;
    insert into public.advertising_ad_identities(organization_id,platform,account_id,campaign_id,ad_id)
    values(p_organization_id,'meta',p_account_id,c,ad)
    on conflict(platform,ad_id) do nothing;
    if not exists (
      select 1 from public.advertising_ad_identities i
      where i.platform='meta' and i.ad_id=ad and i.organization_id=p_organization_id and i.account_id=p_account_id and i.campaign_id=c
    ) then
      raise exception 'An ad does not belong to the supplied account or campaign' using errcode='23505';
    end if;
    insert into public.advertising_ad_daily as current_row
      (organization_id,platform,account_id,report_date,campaign_id,ad_id,campaign_name,ad_name,spend,leads,source,observed_at)
    values (p_organization_id,'meta',p_account_id,d,c,ad,j->>'campaign_name',j->>'ad_name',charge,nleads,j->>'source',stamp)
    on conflict (organization_id,platform,account_id,report_date,campaign_id,ad_id)
    do update set campaign_name=excluded.campaign_name,ad_name=excluded.ad_name,spend=excluded.spend,
      leads=excluded.leads,source=excluded.source,observed_at=excluded.observed_at
    where excluded.observed_at>current_row.observed_at;
    if found then
      ads_changed := ads_changed+1;
    else
      select * into strict prior from public.advertising_ad_daily a
      where a.organization_id=p_organization_id and a.platform='meta' and a.account_id=p_account_id
        and a.report_date=d and a.campaign_id=c and a.ad_id=ad;
      if stamp=prior.observed_at and row(prior.spend,prior.leads,prior.source,prior.campaign_name,prior.ad_name)
            is distinct from row(charge,nleads,j->>'source',j->>'campaign_name',j->>'ad_name') then
        raise exception 'Conflicting advertising observation at the same instant' using errcode='23505';
      end if;
    end if;
  end loop;

  -- Partial ad batches are allowed, but never invent a split above the
  -- recorded campaign total. Do not infer that a smaller sum is complete.
  if exists (
    select 1
    from (select distinct value->>'campaign_id' as campaign_id, (value->>'report_date')::date as report_date
          from pg_catalog.jsonb_array_elements(p_ads)) touched
    join public.advertising_campaign_daily g on g.organization_id=p_organization_id
      and g.platform='meta' and g.account_id=p_account_id and g.campaign_id=touched.campaign_id and g.report_date=touched.report_date
    where g.spend < (select sum(a.spend) from public.advertising_ad_daily a
      where a.organization_id=g.organization_id and a.platform=g.platform and a.account_id=g.account_id
        and a.campaign_id=g.campaign_id and a.report_date=g.report_date)
  ) then
    raise exception 'Ad spend exceeds the recorded campaign total' using errcode='22023';
  end if;
  for j in select value from pg_catalog.jsonb_array_elements(p_evidence) loop
    if pg_catalog.jsonb_typeof(j) <> 'object'
      or j - array['external_lead_id','report_date','campaign_id','ad_id','source'] <> '{}'::jsonb
      or pg_catalog.jsonb_typeof(j->'external_lead_id') is distinct from 'string'
      or pg_catalog.jsonb_typeof(j->'campaign_id') is distinct from 'string'
      or pg_catalog.jsonb_typeof(j->'ad_id') is distinct from 'string'
      or not coalesce(j->>'external_lead_id' ~ '^[0-9]{1,40}$',false)
      or not coalesce(j->>'campaign_id' ~ '^[0-9]{1,40}$',false)
      or not coalesce(j->>'ad_id' ~ '^[0-9]{1,40}$',false)
      or not coalesce(j->>'report_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false)
      or not coalesce(j->>'source' in ('meta_sheet','meta_leads'),false) then
      raise exception 'Invalid or unexpected fields in advertising lead evidence' using errcode='22023';
    end if;
    d := (j->>'report_date')::date; c := j->>'campaign_id'; ad := j->>'ad_id'; ext := j->>'external_lead_id';
    insert into public.advertising_meta_evidence (organization_id,platform,account_id,report_date,campaign_id,ad_id,external_lead_id,source)
    values (p_organization_id,'meta',p_account_id,d,c,ad,ext,j->>'source')
    on conflict (platform,external_lead_id) do nothing;
    if found then
      evidence_added := evidence_added+1;
    else
      select * into strict proof from public.advertising_meta_evidence e where e.platform='meta' and e.external_lead_id=ext;
      if row(proof.organization_id,proof.account_id,proof.report_date,proof.campaign_id,proof.ad_id)
            is distinct from row(p_organization_id,p_account_id,d,c,ad) then
        raise exception 'Advertising evidence contradicts its existing attribution' using errcode='23505';
      end if;
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('ads_changed',ads_changed,'evidence_added',evidence_added);
end;
$function$;
revoke all on function public.import_advertising_ad_evidence_batch(uuid,uuid,text,text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.import_advertising_ad_evidence_batch(uuid,uuid,text,text,jsonb,jsonb) to service_role;

commit;
