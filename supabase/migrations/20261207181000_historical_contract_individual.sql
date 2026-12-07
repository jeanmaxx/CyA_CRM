-- Individual confirmation records the document origin and optional notes without generating a document.
create or replace function public.crm_confirm_historical_contracts(p_items jsonb,p_batch boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 org uuid:=public.current_org_id(); actor uuid:=auth.uid(); role_name text:=public.current_app_role();
 cfg jsonb:=public.crm_historical_contract_settings();
 item jsonb; c public.clients%rowtype; p jsonb; m jsonb; portal jsonb; docs jsonb; d jsonb; patch jsonb;
 source text; note text; stamp jsonb; entry jsonb; receipt jsonb;
 raw_date text; dt date; close_text text; close_date date; close_month text; request_text text; expected timestamptz; saved jsonb; results jsonb:='[]';
 local_today date:=(now() at time zone 'America/Mexico_City')::date;
 i integer; move_to_attended boolean;
begin
 if actor is null or org is null or coalesce(role_name,'') not in ('advisor','admin','tech_admin')
   or cfg->'enabled'<>'true'::jsonb or p_batch is null
   or (p_batch and (role_name<>'tech_admin' or cfg->'batch'<>'true'::jsonb)) then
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
   source:=coalesce(item->>'source','manual');
   note:=coalesce(btrim(item->>'note'),'');
   if source not in ('manual','crm') or (p_batch and (source<>'manual' or note<>'')) or length(note)>800
     or (item->'note' is not null and jsonb_typeof(item->'note') not in ('string','null')) then
     raise exception 'Origen o notas de confirmación inválidos' using errcode='22023';
   end if;
   raw_date:=nullif(btrim(item->>'date'),'');dt:=null;
   if raw_date is not null then
     if raw_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Fecha de generación inválida' using errcode='22023'; end if;
     dt:=raw_date::date;
     if dt>local_today or dt<'1900-01-01'::date then raise exception 'Fecha de generación fuera de rango' using errcode='22023'; end if;
   end if;
   -- The date of the contract's historical stamp and the date of closing are independent.
   close_text:=nullif(btrim(item->>'closedDate'),''); close_date:=null;
   close_month:=nullif(btrim(item->>'closedMonth'),'');
   if close_text is not null then
     if close_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
       raise exception 'Fecha de conclusión inválida' using errcode='22023';
     end if;
     begin
       close_date:=close_text::date;
     exception when invalid_datetime_format or datetime_field_overflow then
       raise exception 'Fecha de conclusión inválida' using errcode='22023';
     end;
     if close_date<date '1900-01-01' or close_date>local_today then
       raise exception 'Fecha de conclusión fuera de rango' using errcode='22023';
     end if;
   end if;
   if close_month is not null and (close_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or close_month<'1900-01' or close_month>to_char(local_today,'YYYY-MM') or close_date is not null) then
     raise exception 'Mes de conclusión inválido' using errcode='22023';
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
   stamp:=jsonb_build_object('fuente',source,'fechaGeneracion',dt,'registradaEn',statement_timestamp(),'registradaPor',actor);
   if note<>'' then stamp:=stamp||jsonb_build_object('nota',note); end if;
   entry:=jsonb_build_object('tipo','contrato','texto',
     (case when source='crm' then 'Contrato generado en CRM confirmado (histórico)' else 'Contrato histórico manual confirmado' end)||
     (case when move_to_attended then ' · trasladado a Clientes atendidos' else '' end)||
     (case when note<>'' then ' · '||note else '' end),
     'fecha',statement_timestamp(),'usuarioId',actor);
   p:=p||jsonb_build_object('contratoHistorico',stamp,
      'historial',(case when jsonb_typeof(p->'historial')='array' then p->'historial' else '[]' end)||jsonb_build_array(entry));
   patch:=to_jsonb(c);
   if move_to_attended then
     p:=p||jsonb_build_object('archivado',true,'etapa','honorarios_recibidos');
     patch:=patch||jsonb_build_object('archived',true,'stage','honorarios_recibidos');
   end if;
   -- Preserve existing conclusions. An explicit date/month wins over the request-date default.
   if (move_to_attended or c.archived) and nullif(btrim(p->>'fechaCierre'),'') is null
       and nullif(btrim(p->>'mesConclusionHistorica'),'') is null then
     if close_date is not null then
       p:=p||jsonb_build_object('fechaCierre',close_date);
     elsif close_month is not null then
       p:=p||jsonb_build_object('mesConclusionHistorica',close_month);
     else
       request_text:=coalesce(nullif(btrim(p->>'fechaSolicitudManual'),''),nullif(btrim(p->>'fechaSolicitudRealizada'),''));
       if request_text ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])($|T)' then
         begin
           close_date:=left(request_text,10)::date;
         exception when invalid_datetime_format or datetime_field_overflow then
           close_date:=null;
         end;
         if close_date between date '1900-01-01' and local_today then
           p:=p||jsonb_build_object('fechaCierre',close_date);
         end if;
       end if;
     end if;
   end if;
   patch:=patch||jsonb_build_object('payload',p);
   perform set_config('crm.historical_contract_write','1',true);
   saved:=public.crm_save_changes(jsonb_build_array(jsonb_build_object('table','clients','id',c.id,'expected',expected,'row',patch)));
   perform set_config('crm.historical_contract_write','',true);
   if saved->0->>'updated_at' is null then raise exception 'No se confirmó el guardado' using errcode='55000'; end if;
   receipt:=jsonb_build_object('id',c.id,'closed',move_to_attended,'updated_at',saved->0->>'updated_at');
   if not p_batch and item ? 'source' then
     receipt:=receipt||jsonb_build_object('confirmation',stamp,'entry',entry,'fechaCierre',p->'fechaCierre');
   end if;
   results:=results||jsonb_build_array(receipt);
 end loop;
 return results;
end;
$$;
