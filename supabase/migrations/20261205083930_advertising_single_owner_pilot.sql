-- Separate, reversible release gate. No account, data or pilot is enabled here.
begin;
create table public.advertising_report_pilot (
  organization_id uuid not null,
  advisor_id uuid not null,
  platform text not null default 'meta' check (platform='meta'),
  account_id text not null,
  period_from date not null,
  period_to date not null,
  enabled boolean not null default false,
  primary key(organization_id,advisor_id),
  check (isfinite(period_from) and isfinite(period_to) and period_to>=period_from and period_to-period_from<93),
  foreign key(organization_id,advisor_id) references public.profiles(organization_id,id) on delete cascade,
  foreign key(organization_id,platform,account_id)
    references public.advertising_accounts(organization_id,platform,account_id) on delete cascade
);
alter table public.advertising_report_pilot enable row level security;
revoke all on public.advertising_report_pilot from public,anon,authenticated,service_role;
grant select on public.advertising_report_pilot to authenticated;
create policy read_own_enabled_advertising_pilot on public.advertising_report_pilot for select to authenticated
  using (enabled and organization_id=(select public.current_org_id()) and advisor_id=(select auth.uid()));

-- These restrictions are ANDed with, not substituted for, existing
-- account/tenant ownership. Turning the pilot off removes API access.
create policy advertising_accounts_pilot_gate on public.advertising_accounts as restrictive for select to authenticated
using (exists(select 1 from public.advertising_report_pilot p where p.organization_id=advertising_accounts.organization_id
  and p.platform=advertising_accounts.platform and p.account_id=advertising_accounts.account_id));
create policy advertising_campaign_pilot_gate on public.advertising_campaign_daily as restrictive for select to authenticated
using (exists(select 1 from public.advertising_report_pilot p where p.organization_id=advertising_campaign_daily.organization_id
  and p.platform=advertising_campaign_daily.platform and p.account_id=advertising_campaign_daily.account_id
  and advertising_campaign_daily.report_date between p.period_from and p.period_to));
create policy advertising_ad_pilot_gate on public.advertising_ad_daily as restrictive for select to authenticated
using (exists(select 1 from public.advertising_report_pilot p where p.organization_id=advertising_ad_daily.organization_id
  and p.platform=advertising_ad_daily.platform and p.account_id=advertising_ad_daily.account_id
  and advertising_ad_daily.report_date between p.period_from and p.period_to));
create policy advertising_evidence_pilot_gate on public.advertising_meta_evidence as restrictive for select to authenticated
using (exists(select 1 from public.advertising_report_pilot p where p.organization_id=advertising_meta_evidence.organization_id
  and p.platform=advertising_meta_evidence.platform and p.account_id=advertising_meta_evidence.account_id
  and advertising_meta_evidence.report_date between p.period_from and p.period_to));
commit;
