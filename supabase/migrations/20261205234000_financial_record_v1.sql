-- Existing client amounts stay in the client payload. No automatic data migration.
-- Revenue references remain separate from agreed amounts and never post a payment.
create table private.crm_financial_record_rollout(
 organization_id uuid primary key references public.organizations(id), enabled boolean not null default false
);
revoke all on private.crm_financial_record_rollout from public,anon,authenticated,service_role;
insert into private.crm_financial_record_rollout(organization_id)
 select id from public.organizations where slug='casillas-asociados';
create or replace function public.crm_financial_record_enabled()
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
   and coalesce(public.current_app_role() in ('advisor','admin','tech_admin'),false)
   and exists(select 1 from private.crm_financial_record_rollout f where f.organization_id=public.current_org_id() and f.enabled);
$$;

create or replace function public.crm_update_client_financial_record(
  p_id text,p_expected timestamptz,p_changes jsonb,p_reason text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  org uuid:=public.current_org_id(); actor uuid:=auth.uid(); app_role text:=public.current_app_role();
  c public.clients%rowtype; p jsonb; next_payload jsonb; change record;
  prior jsonb:='{}'; updated jsonb:='{}'; saved jsonb; val numeric; split_text text; unified_split boolean;
  reason text:=btrim(coalesce(p_reason,''));
begin
  if not coalesce(public.crm_financial_record_enabled(),false) then
    raise exception 'Registro financiero no disponible' using errcode='42501';
  end if;
  if nullif(btrim(p_id),'') is null or p_expected is null or jsonb_typeof(p_changes) is distinct from 'object' or p_changes='{}'::jsonb
    or length(reason)<5 or length(reason)>300 then
    raise exception 'Indica los cambios y un motivo de 5 a 300 caracteres' using errcode='22023';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended(org::text||'clients'||p_id,0)) then
    raise sqlstate 'PT409' using message='Expediente ocupado. Recarga antes de confirmar.';
  end if;
  select * into c from public.clients where organization_id=org and id=p_id for update;
  if not found or (app_role='advisor' and c.advisor_id is distinct from actor) then
    raise exception 'Expediente no disponible para esta cuenta' using errcode='42501';
  end if;
  if c.updated_at is distinct from p_expected then
    raise sqlstate 'PT409' using message='El expediente cambió. Recarga antes de confirmar.';
  end if;
  p:=coalesce(c.payload,'{}'); next_payload:=p;
  if c.archived or c.discarded or p->'devueltoAProspectos'='true'::jsonb or
     lower(btrim(translate(coalesce(p->>'estadoPago',''),'ÁÉÍÓÚáéíóú','AEIOUaeiou'))) ~
       '^(cobrado|pagado|liquidado|pago recibido|recibido)( +(total|completo|confirmado))?$' then
    raise exception 'El expediente está cerrado, inconcluso o cobrado. No se permite sobrescribir sus importes.' using errcode='42501';
  end if;
  for change in select key,value from jsonb_each(p_changes) loop
    if change.key not in ('montoRetiro','honorarios','comision','colPct','maximoReferencia')
       or jsonb_typeof(change.value)<>'number' then
      raise exception 'Campo o importe no permitido' using errcode='22023';
    end if;
    val:=(change.value#>>'{}')::numeric;
    if val<0 or val>999999999.99 or val<>round(val,2)
      or (change.key='colPct' and (c.collaborator_id is null or val>100)) then
      raise exception 'Importe o porcentaje fuera del rango permitido' using errcode='22023';
    end if;
    if p->>change.key is distinct from val::text or (change.key='montoRetiro' and p->>'montoAfore' is distinct from val::text) then
      prior:=prior||jsonb_build_object(change.key,p->change.key);
      updated:=updated||jsonb_build_object(change.key,val);
      if change.key='montoRetiro' then
        prior:=prior||jsonb_build_object('montoAfore',p->'montoAfore');
        updated:=updated||jsonb_build_object('montoAfore',val);
      end if;
      if change.key='comision' then
        prior:=prior||jsonb_build_object('comisionManual',p->'comisionManual');
        updated:=updated||jsonb_build_object('comisionManual',true);
      end if;
    end if;
  end loop;
  if updated='{}'::jsonb then
    return jsonb_build_object('changed',false,'id',c.id,'updated_at',c.updated_at);
  end if;
  -- Freeze the known collaborator percentage for this explicit edit, so the
  -- portal and CRM use the same split even if the collaborator's defaults change.
  unified_split:=(updated?'comision' or updated?'colPct' or coalesce(p->'finanzasUnificadasV1'='true'::jsonb,false));
  if unified_split and c.collaborator_id is not null and not (updated?'colPct')
     and coalesce(p->>'colPct','') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then
    select col.payload->>'pctComision' into split_text
      from public.collaborators col where col.organization_id=org and col.id=c.collaborator_id;
    val:=50;
    if split_text ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then
      if split_text::numeric between 0 and 100 then val:=split_text::numeric; end if;
    end if;
    prior:=prior||jsonb_build_object('colPct',p->'colPct');
    updated:=updated||jsonb_build_object('colPct',val);
  end if;
  next_payload:=p||updated||jsonb_build_object('finanzasConfiguradas',true,'finanzasUnificadasV1',unified_split,
    'historial',(case when jsonb_typeof(p->'historial')='array' then p->'historial' else '[]'::jsonb end)||
      jsonb_build_array(jsonb_build_object(
        'tipo','finanzas','texto','Registro financiero actualizado: '||reason,
        'fecha',statement_timestamp(),'usuarioId',actor,'origen','registro_financiero',
        'finanzas',jsonb_build_object('anterior',prior,'nuevo',updated,'motivo',reason))));
  perform set_config('crm.financial_record_reason',reason,true);
  saved:=public.crm_save_changes(jsonb_build_array(jsonb_build_object(
    'table','clients','id',c.id,'expected',p_expected,'row',to_jsonb(c)||jsonb_build_object('payload',next_payload))));
  perform set_config('crm.financial_record_reason','',true);
  if nullif(saved->0->>'updated_at','') is null then raise exception 'No se verificó el guardado' using errcode='55000'; end if;
  return jsonb_build_object('changed',true,'id',c.id,'updated_at',saved->0->'updated_at','payload',next_payload);
end;
$$;

revoke all on function public.crm_update_client_financial_record(text,timestamptz,jsonb,text),
  public.crm_financial_record_enabled() from public,anon,authenticated,service_role;
grant execute on function public.crm_update_client_financial_record(text,timestamptz,jsonb,text),
  public.crm_financial_record_enabled() to authenticated;

-- A previously recorded payment cannot be converted back to an editable draft by an old client.
-- Trusted internal corrections use a separate expressly authorized process.
create or replace function private.crm_protect_paid_client_amounts()
returns trigger language plpgsql security invoker set search_path='' as $$
declare k text; before_pay text; after_pay text;
  pattern text:='^(cobrado|pagado|liquidado|pago recibido|recibido)( +(total|completo|confirmado))?$';
begin
  if auth.uid() is null or not coalesce(public.crm_financial_record_enabled(),false) then return new; end if;
  before_pay:=lower(btrim(translate(coalesce(old.payload->>'estadoPago',''),'ÁÉÍÓÚáéíóú','AEIOUaeiou')));
  if before_pay !~ pattern then return new; end if;
  after_pay:=lower(btrim(translate(coalesce(new.payload->>'estadoPago',''),'ÁÉÍÓÚáéíóú','AEIOUaeiou')));
  if after_pay !~ pattern then raise exception 'Un pago confirmado no puede volverse pendiente por edición ordinaria.' using errcode='42501'; end if;
  foreach k in array array['montoAfore','montoRetiro','honorarios','comision','colPct','honorariosCalc','comisionCalc','comisionManual','finanzasUnificadasV1']
  loop
    if nullif(old.payload->>k,'') is distinct from nullif(new.payload->>k,'') then
      raise exception 'Los importes de un pago confirmado requieren una corrección financiera explícita.' using errcode='42501';
    end if;
  end loop;
  if old.collaborator_id is distinct from new.collaborator_id then
    raise exception 'El reparto de un pago confirmado no se puede cambiar por edición ordinaria.' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function private.crm_protect_paid_client_amounts() from public,anon,authenticated,service_role;
create trigger crm_protect_paid_client_amounts before update on public.clients
 for each row execute function private.crm_protect_paid_client_amounts();

-- Separate immutable audit entries do not rely on client-supplied history.
create table public.crm_client_financial_audit(
 id bigint generated always as identity primary key,
 organization_id uuid not null references public.organizations(id),
 client_id text not null, actor_id uuid not null, happened_at timestamptz not null default statement_timestamp(),
 earlier jsonb not null, afterwards jsonb not null, reason text not null
);
create index crm_financial_audit_client_idx on public.crm_client_financial_audit(organization_id,client_id,happened_at desc);
alter table public.crm_client_financial_audit enable row level security;
revoke all on public.crm_client_financial_audit from public,anon,authenticated,service_role;
grant select on public.crm_client_financial_audit to authenticated;
create policy crm_financial_audit_scoped_read on public.crm_client_financial_audit
 for select to authenticated using(
   organization_id=public.current_org_id()
   and exists(select 1 from public.clients c where c.organization_id=crm_client_financial_audit.organization_id
        and c.id=crm_client_financial_audit.client_id
        and (public.current_app_role() in ('admin','tech_admin') or c.advisor_id=auth.uid()))
 );
create or replace function private.crm_record_client_financial_audit()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); k text; before_values jsonb:='{}'; after_values jsonb:='{}';
 p jsonb:=new.payload; old_p jsonb:=old.payload;
 reason text:=nullif(left(btrim(current_setting('crm.financial_record_reason',true)),300),'');
begin
 if actor is null or new.organization_id is distinct from public.current_org_id()
   or not coalesce(public.crm_financial_record_enabled(),false) then return new; end if;
 foreach k in array array['montoAfore','montoRetiro','honorarios','comision','colPct','honorariosCalc','comisionCalc','maximoReferencia','estadoPago']
 loop
   if nullif(old_p->>k,'') is distinct from nullif(p->>k,'') then
     before_values:=before_values||jsonb_build_object(k,old_p->k);
     after_values:=after_values||jsonb_build_object(k,p->k);
   end if;
 end loop;
 if old.collaborator_id is distinct from new.collaborator_id then
   before_values:=before_values||jsonb_build_object('colaboradorId',old.collaborator_id);
   after_values:=after_values||jsonb_build_object('colaboradorId',new.collaborator_id);
 end if;
 if before_values<>'{}'::jsonb then
   insert into public.crm_client_financial_audit(organization_id,client_id,actor_id,earlier,afterwards,reason)
    values(new.organization_id,new.id,actor,before_values,after_values,coalesce(reason,'Actualización operativa del expediente'));
 end if;
 return new;
end;
$$;
revoke all on function private.crm_record_client_financial_audit() from public,anon,authenticated,service_role;
create trigger crm_record_client_financial_audit after update on public.clients
 for each row execute function private.crm_record_client_financial_audit();
