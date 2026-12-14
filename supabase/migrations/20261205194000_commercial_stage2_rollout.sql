-- Install disabled. The session-bound switch may only be changed by deployment tooling.
begin;
create table private.commercial_stage2_rollout(
 organization_id uuid primary key references public.organizations(id),
 enabled boolean not null default false
);
revoke all on private.commercial_stage2_rollout from public,anon,authenticated,service_role;
insert into private.commercial_stage2_rollout(organization_id)
 select id from public.organizations where slug='casillas-asociados';

create function public.crm_commercial_stage2_enabled() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select r.enabled from private.commercial_stage2_rollout r
  where r.organization_id=public.current_org_id() and auth.uid() is not null),false);
$$;
revoke all on function public.crm_commercial_stage2_enabled() from public,anon,authenticated,service_role;
grant execute on function public.crm_commercial_stage2_enabled() to authenticated;

create policy commercial_directory_rollout on public.commercial_advisors
 as restrictive for all to authenticated
 using ((select public.crm_commercial_stage2_enabled()))
 with check ((select public.crm_commercial_stage2_enabled()));
create policy commercial_audit_rollout on public.crm_capture_audit
 as restrictive for select to authenticated
 using ((select public.crm_commercial_stage2_enabled()));

create function private.limit_commercial_stage2_rollout() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 org uuid;
begin
 if tg_op='DELETE' then org:=old.organization_id; else org:=new.organization_id; end if;
 if coalesce((select r.enabled from private.commercial_stage2_rollout r where r.organization_id=org),false) then
   if tg_op='DELETE' then return old; end if;
   return new;
 end if;
 if tg_op<>'INSERT' and old.commercial_advisor_id is not null then
   raise exception 'El expediente comercial está en solo lectura mientras la etapa 2 está desactivada' using errcode='55000';
 end if;
 if tg_op='DELETE' then return old; end if;
 if new.commercial_advisor_id is not null or nullif(btrim(new.payload->>'asesorComercialId'),'') is not null
   or (tg_op='INSERT' and tg_table_name='clients' and nullif(btrim(new.payload->>'origenLeadId'),'') is not null
       and exists(select 1 from public.leads l where l.organization_id=org
         and l.id=new.payload->>'origenLeadId' and l.commercial_advisor_id is not null)) then
   raise exception 'La captura comercial está desactivada' using errcode='55000';
 end if;
 return new;
end;
$$;
revoke all on function private.limit_commercial_stage2_rollout() from public,anon,authenticated,service_role;
create trigger aaa_commercial_rollout_first before insert or update or delete on public.clients
 for each row execute function private.limit_commercial_stage2_rollout();
create trigger aaa_commercial_rollout_first before insert or update or delete on public.leads
 for each row execute function private.limit_commercial_stage2_rollout();

create function private.limit_commercial_capture_audit_rollout() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((select r.enabled from private.commercial_stage2_rollout r where r.organization_id=new.organization_id),false) then
   return null;
 end if;
 return new;
end;
$$;
revoke all on function private.limit_commercial_capture_audit_rollout() from public,anon,authenticated,service_role;
create trigger commercial_audit_rollout_first before insert on public.crm_capture_audit
 for each row execute function private.limit_commercial_capture_audit_rollout();

-- A newly provisioned advisor can be selected commercially without a separate
-- manual sync. This is one-way: a directory entry never creates an Auth user.
create function private.seed_new_advisor_directory_entry() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.role<>'advisor' or not exists (
   select 1 from private.commercial_stage2_rollout where organization_id=new.organization_id
 ) or exists(select 1 from public.commercial_advisors where id=new.id) then return new; end if;
 insert into public.commercial_advisors (id,organization_id,profile_id,full_name,active)
 values(new.id,new.organization_id,new.id,
   left(coalesce(nullif(btrim(new.full_name),''),'Nombre por verificar'),220),new.active)
 on conflict do nothing;
 return new;
end;
$$;
revoke all on function private.seed_new_advisor_directory_entry() from public,anon,authenticated,service_role;
create trigger seed_new_advisor_directory_entry after insert or update of role on public.profiles
 for each row execute function private.seed_new_advisor_directory_entry();

commit;
