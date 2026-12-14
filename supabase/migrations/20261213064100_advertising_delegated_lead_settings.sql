-- The edge function authenticates the caller. This write-only service RPC
-- rechecks the actor and target, then changes the integration and audits it atomically.
create or replace function public.write_delegated_lead_settings(
  p_actor uuid, p_target uuid, p_action text, p_expected_id uuid, p_expected_at timestamptz,
  p_label text, p_config jsonb, p_enabled boolean, p_token_hash text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_org uuid;
  v_actor_name text;
  v_old public.lead_integrations%rowtype;
  v_new public.lead_integrations%rowtype;
  v_exists boolean;
begin
  select organization_id, full_name into v_org, v_actor_name
  from public.profiles where id=p_actor and active and role='tech_admin';
  if v_org is null or p_actor=p_target or not exists(
    select 1 from public.profiles t
    join public.advertising_workspace_grants g on g.organization_id=t.organization_id and g.advisor_id=t.id
    where t.id=p_target and t.organization_id=v_org and t.active and t.role='advisor' and g.reporting_enabled
  ) then raise exception 'Perfil publicitario no autorizado' using errcode='42501'; end if;
  if p_action is null or p_action not in ('create_or_rotate','set_sheet_config','enable','disable','prepare_manual_sync','set_manual_sync_url')
    then raise exception 'Acción no permitida' using errcode='22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_org::text||':'||p_target::text||':meta-leads',0));
  select * into v_old from public.lead_integrations
   where organization_id=v_org and advisor_id=p_target and provider='google_sheets_meta' for update;
  v_exists := found;
  if v_old.id is distinct from p_expected_id or v_old.updated_at is distinct from p_expected_at
    then raise exception 'La conexión cambió. Actualiza la configuración e inténtalo de nuevo.' using errcode='40001'; end if;
  if p_action='create_or_rotate' and (p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$')
    then raise exception 'Clave inválida' using errcode='22023'; end if;
  if not v_exists then
    if p_action<>'create_or_rotate' then raise exception 'Aún no existe una integración' using errcode='22023'; end if;
    insert into public.lead_integrations(organization_id,advisor_id,provider,label,enabled,config,token_hash)
    values(v_org,p_target,'google_sheets_meta',p_label,true,p_config,p_token_hash) returning * into v_new;
  else
    update public.lead_integrations set
      label=case when p_action='create_or_rotate' then p_label else v_old.label end,
      enabled=case when p_action='create_or_rotate' then true when p_action in ('enable','disable') then p_enabled else v_old.enabled end,
      config=case when p_action in ('enable','disable') then v_old.config else p_config end,
      token_hash=case when p_action='create_or_rotate' then p_token_hash else v_old.token_hash end,
      updated_at=clock_timestamp(),last_error=null
    where id=v_old.id returning * into v_new;
  end if;
  insert into public.record_audit(organization_id,record_type,record_id,actor_id,actor_name,changes)
  values(v_org,'lead_integration',v_new.id::text,p_actor,v_actor_name,jsonb_build_object(
    'advisor_id',p_target, 'action',case when p_action='create_or_rotate' and v_exists then 'rotate_token'
      when p_action='create_or_rotate' then 'create_integration' else p_action end,
    'before',case when v_exists then jsonb_build_object('enabled',v_old.enabled,'sheet_id',substring(v_old.config->>'sheetUrl' from '/spreadsheets/d/([A-Za-z0-9_-]+)'),'sheet_name',v_old.config->>'sheetName') else null end,
    'after',jsonb_build_object('enabled',v_new.enabled,'sheet_id',substring(v_new.config->>'sheetUrl' from '/spreadsheets/d/([A-Za-z0-9_-]+)'),'sheet_name',v_new.config->>'sheetName')
  ));
  return jsonb_build_object('id',v_new.id,'provider',v_new.provider,'label',v_new.label,'enabled',v_new.enabled,
    'config',jsonb_build_object('sheetUrl',v_new.config->>'sheetUrl','sheetName',v_new.config->>'sheetName',
      'manualSyncUrl',v_new.config->>'manualSyncUrl','manualSyncConfigured',
      coalesce(v_new.config->>'manualSyncUrl','')<>'' and coalesce(v_new.config->>'manualSyncSecret','')<>''),
    'last_received_at',v_new.last_received_at,'last_error',v_new.last_error,'created_at',v_new.created_at,'updated_at',v_new.updated_at);
end;
$$;
revoke all on function public.write_delegated_lead_settings(uuid,uuid,text,uuid,timestamptz,text,jsonb,boolean,text) from public, anon, authenticated;
grant execute on function public.write_delegated_lead_settings(uuid,uuid,text,uuid,timestamptz,text,jsonb,boolean,text) to service_role;
