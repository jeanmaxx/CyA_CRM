begin;
create table private.historical_contract_settings(
 organization_id uuid primary key references public.organizations(id),
 enabled boolean not null default false, batch_enabled boolean not null default false
);
revoke all on private.historical_contract_settings from public,anon,authenticated,service_role;
insert into private.historical_contract_settings(organization_id)
 select id from public.organizations where slug='casillas-asociados';
create function public.crm_historical_contract_settings() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('enabled',s.enabled,'batch',s.enabled and s.batch_enabled
    and public.current_app_role() in ('admin','tech_admin')) from private.historical_contract_settings s
    where s.organization_id=public.current_org_id() and auth.uid() is not null),
    '{"enabled":false,"batch":false}'::jsonb);
$$;
create function public.crm_set_historical_contract_batch(p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'')<>'tech_admin' or p_enabled is null then
   raise exception 'Solo Administración técnica puede configurar el lote' using errcode='42501';
 end if;
 update private.historical_contract_settings set batch_enabled=p_enabled
 where organization_id=public.current_org_id() and enabled;
 if not found then raise exception 'La regularización no está activa' using errcode='42501'; end if;
 return p_enabled;
end;
$$;

-- Old UI builds can omit the field but can't invent, erase, or overwrite evidence.
create function private.guard_historical_contract_stamp() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if new.payload ? 'contratoHistorico' then raise exception 'Usa la confirmación histórica' using errcode='42501'; end if;
 elsif (new.payload->'contratoHistorico') is distinct from (old.payload->'contratoHistorico')
   and coalesce(current_setting('crm.historical_contract_write',true),'')<>'1' then
   if new.payload ? 'contratoHistorico' then raise exception 'Usa la confirmación histórica' using errcode='42501'; end if;
   new.payload:=new.payload||jsonb_build_object('contratoHistorico',old.payload->'contratoHistorico');
 end if;
 return new;
end;
$$;
revoke all on function private.guard_historical_contract_stamp() from public,anon,authenticated,service_role;
create trigger guard_historical_contract_stamp before insert or update on public.clients
 for each row execute function private.guard_historical_contract_stamp();

create function public.crm_confirm_historical_contracts(p_items jsonb,p_batch boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 org uuid:=public.current_org_id(); actor uuid:=auth.uid(); role_name text:=public.current_app_role();
 cfg jsonb:=public.crm_historical_contract_settings();
 item jsonb; c public.clients%rowtype; p jsonb; m jsonb; portal jsonb; docs jsonb; d jsonb; patch jsonb;
 raw_date text; dt date; expected timestamptz; saved jsonb; results jsonb:='[]';
 local_today date:=(now() at time zone 'America/Mexico_City')::date;
 i integer; move_to_attended boolean;
begin
 if actor is null or org is null or coalesce(role_name,'') not in ('advisor','admin','tech_admin')
   or cfg->'enabled'<>'true'::jsonb or p_batch is null
   or (p_batch and (role_name not in ('admin','tech_admin') or cfg->'batch'<>'true'::jsonb)) then
   raise exception 'No tienes permiso para regularizar estos contratos' using errcode='42501';
 end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Selecciona expedientes' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 1 and (case when p_batch then 50 else 1 end)
   or (select count(distinct x->>'id') from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then
   raise exception 'Selección inválida o repetida' using errcode='22023';
 end if;

 for item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
   expected:=(item->>'expected')::timestamptz;
   if expected is null or nullif(btrim(item->>'id'),'') is null then
     raise exception 'Se requiere el expediente y su versión' using errcode='22023';
   end if;
   if not pg_try_advisory_xact_lock(hashtextextended(org::text||'clients'||(item->>'id'),0)) then
     raise sqlstate 'PT409' using message='Expediente ocupado. Recarga antes de confirmar.';
   end if;
   select * into c from public.clients where organization_id=org and id=item->>'id' for update;
   if not found or (role_name='advisor' and c.advisor_id is distinct from actor) then
      raise exception 'Expediente no disponible' using errcode='42501';
   end if;
   if c.updated_at is distinct from expected then
      raise sqlstate 'PT409' using message='Un expediente cambió. No se aplicó la confirmación.';
   end if;
   p:=coalesce(c.payload,'{}');
   if c.discarded or p->'devueltoAProspectos'='true'::jsonb or c.service_id is distinct from 'retiro_desempleo'
     or p ? 'contratoHistorico'
     or (case when jsonb_typeof(p->'historialContratos')='array' then jsonb_array_length(p->'historialContratos')>0 else false end) then
      raise exception 'El expediente no admite otra confirmación histórica' using errcode='22023';
   end if;
   raw_date:=nullif(btrim(item->>'date'),'');dt:=null;
   if raw_date is not null then
     if raw_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Fecha de generación inválida' using errcode='22023'; end if;
     dt:=raw_date::date;
     if dt>local_today or dt<'1900-01-01'::date then raise exception 'Fecha de generación fuera de rango' using errcode='22023'; end if;
   end if;
   m:=p->'etapasOperativasV2';portal:=p->'portalActividades';docs:=p->'docs';d:=m#>'{documentos,checks}';
   i:=coalesce(array_position(array['generando_contrato','contrato_firmas','contrato_firmado','dado_alta','afore_actualizada',
     'solicitud_realizada','deposito_recibido','honorarios_recibidos','concluido'],c.stage),0);
   -- Same requirements as the current twelve-activity workflow. Do not infer
   -- optional steps or a payment merely from a later legacy stage.
   move_to_attended:=coalesce(not c.archived and
     lower(btrim(translate(coalesce(p->>'estadoPago',''),'ÁÉÍÓÚáéíóú','AEIOUaeiou'))) ~ '^(cobrado|pagado|liquidado|pago recibido|recibido)( +(total|completo|confirmado))?$'
     and (m#>>'{firmas,done}'='true' or portal#>>'{firmas,done}'='true' or p->'contratoFirmado'='true' or i>=3)
     and (m#>>'{firmado,done}'='true' or portal#>>'{firma,done}'='true' or p->'contratoFirmado'='true' or i>=3)
     and (m#>>'{alta,done}'='true' or portal#>>'{alta,done}'='true' or nullif(p->>'fechaAltaAfore','') is not null)
     and (m#>>'{app,done}'='true' or portal#>>'{app,done}'='true' or lower(p->>'aforeMovil')='si')
     and (m#>>'{banco_n4,done}'='true' or portal#>>'{banco,done}'='true' or lower(p->>'cuentaNivel4')='si' or p->>'nivelCuentaBBVA'='4')
     and (m#>>'{cita,done}'='true' or portal#>>'{cita,done}'='true' or nullif(p->>'fechaBiometrica','') is not null)
     and (case when jsonb_typeof(d->'curp')='boolean' then d->'curp'='true' else docs->'curp'='true' end)
     and (case when jsonb_typeof(d->'acta')='boolean' then d->'acta'='true' else docs->'acta'='true' end)
     and (case when jsonb_typeof(d->'csf')='boolean' then d->'csf'='true'
            else docs->'csf'='true' or docs->'constancia_fiscal'='true' or docs->'constanciaSituacionFiscal'='true' end)
     and (m#>>'{expediente,done}'='true' or portal#>>'{expediente,done}'='true' or i>=5)
     and (m#>>'{solicitud,done}'='true' or portal#>>'{solicitud,done}'='true' or i>=6 or nullif(p->>'fechaSolicitudRealizada','') is not null)
     and (m#>>'{deposito,done}'='true' or portal#>>'{deposito,done}'='true' or i>=7)
     and (m#>>'{honorarios,done}'='true' or portal#>>'{honorarios,done}'='true' or i>=8),false);
   p:=p||jsonb_build_object('contratoHistorico',jsonb_build_object(
      'fuente','manual','fechaGeneracion',dt,'registradaEn',statement_timestamp(),'registradaPor',actor),
      'historial',(case when jsonb_typeof(p->'historial')='array' then p->'historial' else '[]' end)||
      jsonb_build_array(jsonb_build_object('tipo','contrato','texto',
        'Contrato histórico manual confirmado'||case when move_to_attended then ' · trasladado a Clientes atendidos' else '' end,
        'fecha',statement_timestamp(),'usuarioId',actor)));
   patch:=to_jsonb(c);
   if move_to_attended then
     p:=p||jsonb_build_object('archivado',true,'etapa','honorarios_recibidos','fechaCierre',coalesce(nullif(p->>'fechaCierre',''),local_today::text));
     patch:=patch||jsonb_build_object('archived',true,'stage','honorarios_recibidos');
   end if;
   patch:=patch||jsonb_build_object('payload',p);
   perform set_config('crm.historical_contract_write','1',true);
   saved:=public.crm_save_changes(jsonb_build_array(jsonb_build_object('table','clients','id',c.id,'expected',expected,'row',patch)));
   perform set_config('crm.historical_contract_write','',true);
   if saved->0->>'updated_at' is null then raise exception 'No se confirmó el guardado' using errcode='55000'; end if;
   results:=results||jsonb_build_array(jsonb_build_object('id',c.id,'closed',move_to_attended,'updated_at',saved->0->>'updated_at'));
 end loop;
 return results;
end;
$$;
revoke all on function public.crm_historical_contract_settings(),public.crm_set_historical_contract_batch(boolean),
 public.crm_confirm_historical_contracts(jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.crm_historical_contract_settings(),public.crm_set_historical_contract_batch(boolean),
 public.crm_confirm_historical_contracts(jsonb,boolean) to authenticated;
commit;
