-- Daily campaign observations; no campaign data, credentials, or live import.
begin;

-- Enforce that a registered account belongs to a profile in the same organization.
create unique index profiles_org_id_advertising_uidx on public.profiles (organization_id, id);

create table public.advertising_accounts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  advisor_id uuid,
  platform text not null check (platform = 'meta'),
  account_id text not null check (account_id ~ '^[0-9]{1,40}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reporting_timezone text not null check (reporting_timezone <> '' and length(reporting_timezone) <= 64),
  created_at timestamptz not null default now(),
  primary key (organization_id, platform, account_id),
  unique (platform, account_id),
  foreign key (organization_id, advisor_id) references public.profiles(organization_id, id)
    on delete set null (advisor_id)
);
create index advertising_accounts_owner_idx on public.advertising_accounts(organization_id, advisor_id);

create table public.advertising_campaign_daily (
  organization_id uuid not null,
  platform text not null,
  account_id text not null,
  campaign_id text not null check (campaign_id ~ '^[0-9]{1,40}$'),
  report_date date not null check (isfinite(report_date)),
  campaign_name text check (length(campaign_name) <= 300),
  spend numeric(18,4) not null check (spend >= 0 and spend < 100000000000000),
  impressions bigint check (impressions >= 0),
  clicks bigint check (clicks >= 0),
  leads bigint check (leads >= 0),
  source text not null check (source in ('meta_api', 'windsor')),
  observed_at timestamptz not null check (isfinite(observed_at)),
  synced_at timestamptz not null default now(),
  primary key (organization_id, platform, account_id, report_date, campaign_id),
  foreign key (organization_id, platform, account_id)
    references public.advertising_accounts(organization_id, platform, account_id) on delete cascade
);

alter table public.advertising_accounts enable row level security;
alter table public.advertising_campaign_daily enable row level security;

revoke all on public.advertising_accounts, public.advertising_campaign_daily
  from public, anon, authenticated, service_role;
-- SECURITY INVOKER checks an active profile when the server imports a row.
-- Depend only on these three columns, not on automatic Data API grants.
grant select (id, organization_id, active) on public.profiles to service_role;

grant select on public.advertising_accounts, public.advertising_campaign_daily to authenticated;
grant select, insert on public.advertising_accounts, public.advertising_campaign_daily to service_role;
grant update (campaign_name, spend, impressions, clicks, leads, source, observed_at, synced_at)
  on public.advertising_campaign_daily to service_role;

-- No directory/admin read override: even an administrative session sees only
-- the ad account explicitly tied to its own active CRM profile.
create policy advertising_account_owner_read on public.advertising_accounts
  for select to authenticated
  using (organization_id = (select public.current_org_id()) and advisor_id = (select auth.uid()));

create policy advertising_campaign_owner_read on public.advertising_campaign_daily
  for select to authenticated
  using (
    organization_id = (select public.current_org_id())
    and exists (
      select 1
      from public.advertising_accounts a
      where a.organization_id = advertising_campaign_daily.organization_id
        and a.platform = advertising_campaign_daily.platform
        and a.account_id = advertising_campaign_daily.account_id
        and a.advisor_id = (select auth.uid())
    )
  );

-- Future trusted connector supplies a snapshot. Do not import into unregistered
-- accounts, change ownership, double-count a day, or apply older snapshots.
create function public.upsert_advertising_campaign_day(
  p_organization_id uuid,
  p_platform text,
  p_account_id text,
  p_campaign_id text,
  p_report_date date,
  p_currency text,
  p_campaign_name text,
  p_spend numeric,
  p_impressions bigint,
  p_clicks bigint,
  p_leads bigint,
  p_source text,
  p_observed_at timestamptz
) returns boolean
language plpgsql security invoker
set search_path = ''
as $function$
begin
  if not exists (
    select 1
    from public.advertising_accounts a
    join public.profiles p on p.id = a.advisor_id and p.organization_id = a.organization_id
    where a.organization_id = p_organization_id
      and a.platform = p_platform
      and a.account_id = p_account_id
      and a.currency = p_currency
      and p.active
  ) then
    raise exception 'Advertising account is not registered for an active advisor and currency' using errcode = '22023';
  end if;

  insert into public.advertising_campaign_daily as d (
    organization_id, platform, account_id, campaign_id, report_date, campaign_name,
    spend, impressions, clicks, leads, source, observed_at
  ) values (
    p_organization_id, p_platform, p_account_id, p_campaign_id, p_report_date, p_campaign_name,
    p_spend, p_impressions, p_clicks, p_leads, p_source, p_observed_at
  )
  on conflict (organization_id, platform, account_id, report_date, campaign_id)
  do update set campaign_name = excluded.campaign_name, spend = excluded.spend,
    impressions = excluded.impressions, clicks = excluded.clicks, leads = excluded.leads,
    source = excluded.source, observed_at = excluded.observed_at, synced_at = now()
  where excluded.observed_at > d.observed_at;

  return found;
end;
$function$;

revoke all on function public.upsert_advertising_campaign_day(uuid,text,text,text,date,text,text,numeric,bigint,bigint,bigint,text,timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.upsert_advertising_campaign_day(uuid,text,text,text,date,text,text,numeric,bigint,bigint,bigint,text,timestamptz)
  to service_role;

commit;
