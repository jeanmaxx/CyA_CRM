-- Stage 2: additive commercial directory. Do not change login roles,
-- assignment columns, RLS of existing tables, or access to the ads pilot.
begin;

create table public.commercial_advisors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  profile_id uuid unique,
  full_name text not null check (length(btrim(full_name)) between 1 and 220),
  given_names text check (given_names is null or length(btrim(given_names)) between 1 and 120),
  surnames text check (surnames is null or length(btrim(surnames)) between 1 and 140),
  municipality text check (municipality is null or length(btrim(municipality)) between 1 and 120),
  state_name text check (state_name is null or length(btrim(state_name)) between 1 and 100),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id,id),
  foreign key(organization_id,profile_id) references public.profiles(organization_id,id) on delete set null(profile_id)
);
create index commercial_advisors_scope_idx on public.commercial_advisors(organization_id,active);
create trigger commercial_advisors_updated_at before update on public.commercial_advisors
  for each row execute function public.set_updated_at();

-- Keep the current UUID for each seeded commercial identity. Include an
-- advisor with no records, and an administrative account only if it already
-- owns CRM work. An unlinked or missing legacy identity is never guessed.
with ownership as (
  select organization_id,advisor_id,legacy_advisor_id from public.leads
  union all select organization_id,advisor_id,legacy_advisor_id from public.clients
  union all select organization_id,advisor_id,legacy_advisor_id from public.collaborators
)
insert into public.commercial_advisors
  (id,organization_id,profile_id,full_name,given_names,surnames,active)
select p.id,p.organization_id,p.id,
  coalesce(nullif(btrim(p.full_name),''),nullif(btrim(concat_ws(' ',p.given_names,p.surnames)),''), 'Nombre por verificar'),
  case when length(btrim(p.given_names)) between 1 and 120 then btrim(p.given_names) end,
  case when length(btrim(p.surnames)) between 1 and 140 then btrim(p.surnames) end,
  p.active
from public.profiles p
where p.role='advisor' or exists (
  select 1 from ownership o where o.organization_id=p.organization_id and
  (o.advisor_id=p.id or (o.advisor_id is null and nullif(o.legacy_advisor_id,'')=nullif(p.legacy_id,'')))
);
-- A profile's city field is not reliable evidence of municipality/state.
-- Both commercial location fields intentionally remain unset for review.

alter table public.commercial_advisors enable row level security;
revoke all on public.commercial_advisors from public,anon,authenticated,service_role;
grant select on public.commercial_advisors to authenticated,service_role;
-- Administrators can maintain a commercial record, but cannot use this
-- directory to choose a profile, change a login role, or reassign a tenant.
grant insert(full_name,given_names,surnames,municipality,state_name,active) on public.commercial_advisors to authenticated;
grant update(full_name,given_names,surnames,municipality,state_name,active) on public.commercial_advisors to authenticated;

create policy commercial_directory_read on public.commercial_advisors for select to authenticated
using (organization_id=(select public.current_org_id()) and (
  profile_id=(select auth.uid()) or (select public.current_app_role()) in ('admin','tech_admin')
));
create policy commercial_directory_create_unlinked on public.commercial_advisors for insert to authenticated
with check (organization_id=(select public.current_org_id())
  and profile_id is null and created_by=(select auth.uid())
  and (select public.current_app_role()) in ('admin','tech_admin'));
create policy commercial_directory_edit on public.commercial_advisors for update to authenticated
using (organization_id=(select public.current_org_id()) and (select public.current_app_role()) in ('admin','tech_admin'))
with check (organization_id=(select public.current_org_id()) and (select public.current_app_role()) in ('admin','tech_admin'));

commit;
