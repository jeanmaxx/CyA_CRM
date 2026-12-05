-- Stage 2 draft: commercial ownership remains distinct from access ownership.
-- No historic rows are backfilled and the active visibility policies are kept.
begin;

alter table public.leads add column commercial_advisor_id uuid,
  add constraint leads_commercial_advisor_fk foreign key(organization_id,commercial_advisor_id)
  references public.commercial_advisors(organization_id,id);
alter table public.clients add column commercial_advisor_id uuid,
  add constraint clients_commercial_advisor_fk foreign key(organization_id,commercial_advisor_id)
  references public.commercial_advisors(organization_id,id);
create index leads_commercial_advisor_idx on public.leads(organization_id,commercial_advisor_id);
create index clients_commercial_advisor_idx on public.clients(organization_id,commercial_advisor_id);

create table public.crm_capture_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  record_type text not null check(record_type in ('leads','clients')),
  record_id text not null,
  action text not null check(action in ('created','edited','reassigned')),
  actor_profile_id uuid,
  previous_commercial_advisor_id uuid,
  commercial_advisor_id uuid,
  previous_access_profile_id uuid,
  access_profile_id uuid,
  happened_at timestamptz not null default statement_timestamp()
);
create index crm_capture_audit_by_record on public.crm_capture_audit(organization_id,record_type,record_id,happened_at);
alter table public.crm_capture_audit enable row level security;
revoke all on public.crm_capture_audit from public, anon, authenticated, service_role;
grant select on public.crm_capture_audit to authenticated;
create policy crm_capture_audit_admin_read on public.crm_capture_audit for select to authenticated
  using(organization_id=(select public.current_org_id()) and (select public.current_app_role()) in ('admin','tech_admin'));

create function public.enforce_commercial_capture_identity() returns trigger
language plpgsql security definer set search_path='' as $commercial$
declare
   target public.commercial_advisors%rowtype;
   from_payload text;
   commercial_id uuid;
   actor uuid:=auth.uid();
   administrative boolean;
   assign_changed boolean;
   old_id uuid;
   old_access uuid;
   old_collaborator text;
   proven_conversion boolean:=false;
begin
   if tg_table_schema<>'public' or tg_table_name not in ('leads','clients') then
     raise exception 'Unexpected commercial capture target' using errcode='42501';
   end if;
   if tg_op='UPDATE' then
     old_id:=old.commercial_advisor_id;old_access:=old.advisor_id;old_collaborator:=old.collaborator_id;
   end if;
   from_payload:=nullif(btrim(new.payload->>'asesorComercialId'),'');
   if from_payload is not null and from_payload !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
     raise exception 'Identidad comercial inválida' using errcode='22023';
   end if;
   if from_payload is not null and new.commercial_advisor_id is not null
     and new.commercial_advisor_id is distinct from old_id
     and from_payload::uuid is distinct from new.commercial_advisor_id then
     raise exception 'Identidades comerciales inconsistentes' using errcode='22023';
   end if;
   commercial_id:=coalesce(from_payload::uuid,new.commercial_advisor_id,old_id);
   if commercial_id is null then return new; end if; -- CRM history and non-pilot channels
   if actor is not null and public.current_org_id() is distinct from new.organization_id then
     raise exception 'Organización no autorizada para la captura' using errcode='42501';
   end if;
   administrative:=coalesce(public.current_app_role() in ('admin','tech_admin'),false);
   select * into target from public.commercial_advisors a where a.organization_id=new.organization_id and a.id=commercial_id;
   if not found then raise exception 'Asesor comercial no disponible' using errcode='42501';end if;
   assign_changed:=tg_op='INSERT' or commercial_id is distinct from old_id;
   if tg_op='INSERT' and tg_table_name='clients' and nullif(btrim(new.payload->>'origenLeadId'),'') is not null then
     select exists(select 1 from public.leads l where l.organization_id=new.organization_id
       and l.id=new.payload->>'origenLeadId' and l.collaborator_id is not distinct from new.collaborator_id
       and (l.commercial_advisor_id=target.id or (l.commercial_advisor_id is null and target.profile_id is not null
             and l.advisor_id=target.profile_id))) into proven_conversion;
     if not proven_conversion then raise exception 'La conversión debe conservar su asignación de origen' using errcode='22023';end if;
   end if;
   if actor is not null and not administrative and (target.profile_id is distinct from actor or
     (tg_op='UPDATE' and old_id is not null and assign_changed)) then
     raise exception 'No puedes cambiar el asesor comercial de este expediente' using errcode='42501';
   end if;
   if tg_op='UPDATE' and (assign_changed or new.collaborator_id is distinct from old_collaborator)
     and coalesce(current_setting('crm.explicit_commercial_reassign',true),'')<>'1' then
     raise exception 'Usa la reasignación del expediente para cambiar su responsable o colaborador' using errcode='42501';
   end if;
   if actor is null and assign_changed then
     raise exception 'Se requiere una cuenta autenticada para asignar un asesor comercial' using errcode='42501';
   end if;
   if assign_changed and not proven_conversion and (not target.active or (target.profile_id is not null and not exists(
      select 1 from public.profiles p where p.organization_id=new.organization_id and p.id=target.profile_id and p.active
   ))) then
     raise exception 'El asesor está inactivo' using errcode='22023';
   end if;
   -- A profile retirement may clear the access UUID by referential action.
   -- It does not retire the stable commercial identity or attach the actor.
   if tg_op='UPDATE' and not assign_changed and target.profile_id is not null and new.advisor_id is null and old_access=target.profile_id then
     if not exists(select 1 from public.profiles p where p.organization_id=new.organization_id and p.id=target.profile_id) then
       target.profile_id:=null;
     end if;
   end if;
   if not assign_changed and new.advisor_id is distinct from old_access and new.advisor_id is distinct from target.profile_id then
     raise exception 'Una edición no puede cambiar el acceso al expediente' using errcode='42501';
   end if;
   if (assign_changed or new.collaborator_id is distinct from old_collaborator) and not proven_conversion then
     if new.collaborator_id is not null and not exists(
       select 1 from public.collaborators c where c.organization_id=new.organization_id
       and c.id=new.collaborator_id and c.active and c.advisor_id=target.profile_id
     ) then raise exception 'El colaborador no corresponde al asesor' using errcode='22023';end if;
   end if;
   new.commercial_advisor_id:=target.id;
   new.advisor_id:=target.profile_id;
   new.legacy_advisor_id:=null;
   new.payload:=coalesce(new.payload,'{}'::jsonb)||jsonb_build_object(
      'asesorComercialId',target.id,'asesorId',target.profile_id,'asesorNombre',target.full_name,
      'colaboradorId',new.collaborator_id
   );
   return new;
end $commercial$;
revoke all on function public.enforce_commercial_capture_identity() from public,anon,authenticated,service_role;

create function public.record_crm_capture_audit() returns trigger
language plpgsql security definer set search_path='' as $audit$
declare
   action_name text;
   old_commercial uuid;
   old_access uuid;
begin
   if tg_table_schema<>'public' or tg_table_name not in ('leads','clients') then
     raise exception 'Unexpected CRM audit target' using errcode='42501';
   end if;
   if tg_op='INSERT' then action_name:='created';
   else
     if to_jsonb(old)-'updated_at'=to_jsonb(new)-'updated_at' then return new;end if;
     old_commercial:=old.commercial_advisor_id;old_access:=old.advisor_id;
     action_name:=case when (old.commercial_advisor_id,old.advisor_id,old.legacy_advisor_id) is distinct from
       (new.commercial_advisor_id,new.advisor_id,new.legacy_advisor_id) then 'reassigned' else 'edited' end;
   end if;
   insert into public.crm_capture_audit(organization_id,record_type,record_id,action,actor_profile_id,
      previous_commercial_advisor_id,commercial_advisor_id,previous_access_profile_id,access_profile_id)
   values(new.organization_id,tg_table_name,new.id,action_name,auth.uid(),old_commercial,new.commercial_advisor_id,old_access,new.advisor_id);
   return new;
end $audit$;
revoke all on function public.record_crm_capture_audit() from public,anon,authenticated,service_role;

create trigger crm_commercial_lead_identity before insert or update on public.leads
  for each row execute function public.enforce_commercial_capture_identity();
create trigger crm_commercial_client_identity before insert or update on public.clients
  for each row execute function public.enforce_commercial_capture_identity();
create trigger crm_commercial_lead_audit after insert or update on public.leads
  for each row execute function public.record_crm_capture_audit();
create trigger crm_commercial_client_audit after insert or update on public.clients
  for each row execute function public.record_crm_capture_audit();

-- Reassignment is explicit and uses the existing optimistic/transactional save.
-- A client does not receive permission to write the audit table.
create function public.crm_reassign_commercial_record(
  p_type text,p_record text,p_commercial_advisor uuid,p_collaborator text,p_expected timestamptz
) returns jsonb language plpgsql security invoker set search_path='' as $reassign$
declare
   scoped_org uuid:=public.current_org_id();
   prior jsonb;
   payload jsonb;
   receipt jsonb;
   saved_owner uuid;
begin
  if auth.uid() is null or scoped_org is null or coalesce(public.current_app_role(),'') not in ('admin','tech_admin') then
    raise exception 'La reasignación requiere administración' using errcode='42501';
  end if;
  if p_type is null or p_type not in ('leads','clients') or p_commercial_advisor is null or
     nullif(btrim(p_record),'') is null or p_expected is null then
    raise exception 'Datos de reasignación incompletos' using errcode='22023';
  end if;
  execute format('select to_jsonb(r) from public.%I r where r.organization_id=$1 and r.id=$2',p_type)
    into prior using scoped_org,p_record;
  if prior is null then raise sqlstate 'PT409' using message='Expediente no disponible';end if;
  if (prior->>'updated_at')::timestamptz is distinct from p_expected then
    raise sqlstate 'PT409' using message='El expediente cambió; recarga antes de reasignar';
  end if;
  if p_type='clients' and lower(btrim(coalesce(prior->'payload'->>'estadoPago',''))) in ('cobrado','pago recibido','pagado','recibido') then
    raise exception 'El expediente tiene un pago confirmado; no se puede cambiar su atribución histórica' using errcode='55000';
  end if;
  payload:=coalesce(prior->'payload','{}'::jsonb)||jsonb_build_object(
    'asesorComercialId',p_commercial_advisor,'colaboradorId',nullif(btrim(p_collaborator),''),'crmReasignacionComercial',true);
  -- Force a logical change even if this record was originally written with the
  -- same value in its JSON but never linked to its relational directory row.
  if prior->'payload'=payload and prior->>'commercial_advisor_id' is distinct from p_commercial_advisor::text then
    raise exception 'El vínculo anterior requiere verificación' using errcode='22023';
  end if;
  prior:=prior||jsonb_build_object('commercial_advisor_id',p_commercial_advisor,
    'collaborator_id',nullif(btrim(p_collaborator),''),'payload',payload);
  perform set_config('crm.explicit_commercial_reassign','1',true);
  receipt:=public.crm_save_changes(jsonb_build_array(jsonb_build_object('table',p_type,'id',p_record,'expected',p_expected,'row',prior)));
  execute format('select r.advisor_id from public.%I r where r.organization_id=$1 and r.id=$2',p_type)
    into saved_owner using scoped_org,p_record;
  -- Use the persisted owner, not values supplied by the browser. Events are
  -- updated in the same transaction, so a failure also rolls back the record.
  update public.agenda_events e
     set advisor_id=saved_owner,legacy_advisor_id=null,
         payload=coalesce(e.payload,'{}'::jsonb)||jsonb_build_object('asesorId',saved_owner)
   where e.organization_id=scoped_org
     and ((p_type='clients' and e.client_id=p_record) or (p_type='leads' and e.lead_id=p_record and e.client_id is null))
     and (e.advisor_id is distinct from saved_owner or e.legacy_advisor_id is not null);
  perform set_config('crm.explicit_commercial_reassign','',true);
  return receipt;
end $reassign$;
revoke all on function public.crm_reassign_commercial_record(text,text,uuid,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.crm_reassign_commercial_record(text,text,uuid,text,timestamptz) to authenticated;

commit;
