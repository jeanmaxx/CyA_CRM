-- Route manual quick captures to NSS review. Keep the same transactional writer and permissions.
create or replace function public.crm_quick_capture_leads(p_advisor uuid, p_rows jsonb)
returns table(record_id text, record_payload jsonb, record_updated_at timestamptz)
language plpgsql security definer set search_path='' as $fn$
declare
  org uuid := public.current_org_id();
  actor_id uuid := auth.uid();
  actor_role text := public.current_app_role();
  assigned_profile uuid;
  is_admin boolean := coalesce(actor_role in ('admin','tech_admin'),false);
  advisor public.commercial_advisors%rowtype;
  entry jsonb;
  seen text[] := '{}';
  row_idx int := 0;
  n text; tel text; c text; nss text; collab text; city text; address text; pension text; bank text;
  at_time timestamptz := statement_timestamp();
  lid text;
  manual_renapo boolean;
  operations jsonb := '[]'::jsonb;
  receipt jsonb;
  created_ids text[] := '{}';
  lead_payload jsonb;
  previous_context text;
begin
  if actor_id is null or org is null
    or not coalesce(actor_role in ('admin','tech_admin','advisor'),false)
    or not coalesce(public.current_module_allowed('prospects'),false)
    or not public.crm_commercial_stage2_enabled() then
    raise exception 'La captura rápida no está disponible para esta cuenta.' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'El lote no es válido.' using errcode='22023';
  end if;
  if jsonb_array_length(p_rows) not between 1 and 50 or octet_length(p_rows::text)>120000 then
    raise exception 'Captura de 1 a 50 prospectos.' using errcode='22023';
  end if;
  if is_admin then
    select a.* into advisor from public.commercial_advisors a
      where a.id=p_advisor and a.organization_id=org and a.active;
    if not found then raise exception 'Selecciona un asesor comercial activo.' using errcode='22023'; end if;
    assigned_profile := advisor.profile_id;
  else
    if p_advisor is not null then
      raise exception 'Un asesor solo puede capturar en su propia cartera.' using errcode='42501';
    end if;
    assigned_profile := actor_id;
    select a.* into advisor from public.commercial_advisors a
      where a.profile_id=actor_id and a.organization_id=org and a.active;
    -- A legacy advisor without a commercial record still uses the same access identity.
  end if;
  -- Serialize concurrent batches in the same organization.
  perform pg_advisory_xact_lock(hashtextextended('crm_quick_capture_leads:'||org::text,0));
  for entry in select x.value from jsonb_array_elements(p_rows) x
  loop
    row_idx := row_idx+1;
    n := coalesce(btrim(entry->>'nombre'),'');
    tel := coalesce(entry->>'telefono','');
    c := upper(coalesce(entry->>'curp',''));
    nss := coalesce(entry->>'nss','');
    city := coalesce(btrim(entry->>'ciudad'),'');
    address := coalesce(btrim(entry->>'domicilio'),'');
    pension := coalesce(btrim(entry->>'afore'),'');
    bank := coalesce(btrim(entry->>'banco'),'');
    collab := nullif(btrim(entry->>'colaboradorId'),'');
    manual_renapo := coalesce(entry->'renapoManualConfirmado'='true'::jsonb,false);
    if (entry ? 'renapoManualConfirmado' and jsonb_typeof(entry->'renapoManualConfirmado')<>'boolean')
      or (manual_renapo and jsonb_array_length(p_rows)<>1) then
      raise exception 'Guarda un solo prospecto para confirmar el nombre consultado en RENAPO.' using errcode='22023';
    end if;
    if jsonb_typeof(entry) is distinct from 'object' or length(n) not between 3 and 140
      or n ~ '[<>[:cntrl:]]'
      or c !~ '^[A-Z][AEIOUX][A-Z]{2}[0-9]{6}[HM][A-Z]{5}[A-Z0-9][0-9]$'
      or tel !~ '^[0-9]{10}$' or (nss<>'' and nss !~ '^[0-9]{11}$')
      or length(city)>100 or length(address)>220 or length(pension)>65 or length(bank)>65
      or concat(city,address,pension,bank) ~ '[<>[:cntrl:]]'
      or length(collab)>200 then
      raise exception 'Renglón %: revisa los datos de captura.',row_idx using errcode='22023';
    end if;
    if c=any(seen) or exists(select 1 from public.leads l where l.organization_id=org and upper(btrim(l.curp))=c)
      or exists(select 1 from public.clients cl where cl.organization_id=org and upper(btrim(cl.curp))=c) then
      if not is_admin then
        raise exception 'Renglón %: no se puede registrar esta CURP. Revísala o consulta con Administración.',row_idx using errcode='PT409';
      end if;
      raise exception 'Renglón %: esta CURP ya está en el lote o registrada en el CRM.',row_idx using errcode='PT409';
    end if;
    if collab is not null and not exists(select 1 from public.collaborators col
      where col.organization_id=org and col.id=collab and col.active and col.advisor_id=assigned_profile) then
      raise exception 'Renglón %: el colaborador no corresponde al asesor.',row_idx using errcode='22023';
    end if;
    seen := array_append(seen,c);
    lid := 'lead_'||gen_random_uuid()::text;
    created_ids := array_append(created_ids,lid);
    lead_payload := jsonb_build_object('id',lid,'nombre',n,'telefono',tel,'curp',c,'servicio','retiro_desempleo',
      'estado','semanas','nss',nss,'ciudad',city,'domicilio',address,'afore',pension,'banco',bank,
      'asesorId',assigned_profile,'asesorComercialId',advisor.id,'colaboradorId',collab,
      'notas','','elegibilidad','{}'::jsonb,'fechaInicio',at_time,'fechaCaptura',at_time)
       || case when manual_renapo then jsonb_build_object('nombreVerificado',true,'nombrePendienteValidacion',false,
              'fechaNombreVerificado',at_time,'origenNombreVerificado','RENAPO_MANUAL') else '{}'::jsonb end;
    operations := operations || jsonb_build_array(jsonb_build_object('table','leads','id',lid,'expected',null,
      'row',jsonb_build_object('organization_id',org,'id',lid,'advisor_id',assigned_profile,
      'commercial_advisor_id',advisor.id,'collaborator_id',collab,'name',n,'phone',tel,'curp',c,
      'service_id','retiro_desempleo','status','semanas','payload',lead_payload,'created_at',at_time)));
  end loop;

  -- Use the same transactional writer as the complete form. The live table
  -- rejects direct inserts; its guards, audit and notification triggers stay enabled.
  previous_context := current_setting('crm.transactional_save',true);
  receipt := public.crm_save_changes(operations);
  perform set_config('crm.transactional_save',coalesce(previous_context,''),true);
  if jsonb_array_length(receipt) is distinct from row_idx then
    raise exception 'No se confirmó la captura completa.' using errcode='55000';
  end if;
  return query
    select l.id,l.payload,l.updated_at from unnest(created_ids) with ordinality x(id,input_order)
      join public.leads l on l.organization_id=org and l.id=x.id
      order by x.input_order;
end
$fn$;
revoke all on function public.crm_quick_capture_leads(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.crm_quick_capture_leads(uuid,jsonb) to authenticated;
