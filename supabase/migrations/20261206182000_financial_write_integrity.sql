-- Reject newly invalid financial data without rewriting legacy rows or calculations.
-- Dedicated finance edits use the existing transactional adjustment and audit.
begin;
create function private.crm_check_client_financial_write()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
  before_payload jsonb:='{}'::jsonb;
  next_payload jsonb:=coalesce(new.payload,'{}'::jsonb);
  k text; old_value text; next_value text; doc_value jsonb; n numeric;
  prior_state text; new_state text;
  adjustment boolean;
  financial_role text;
  paid_pattern constant text:='^(cobrado|pagado|liquidado|pago recibido|recibido)( +(total|completo|confirmado))?$';
begin
  -- This rollout changes only signed-in C&A CRM staff. Internal service workflows
  -- are still subject to their own narrow contracts, not migrated by this change.
  if auth.uid() is null or not coalesce(public.crm_financial_record_enabled(),false) then return new; end if;
  financial_role:=public.current_app_role();
  if financial_role not in ('advisor','admin','tech_admin') or financial_role is null then
    raise exception 'Esta cuenta no puede registrar importes.' using errcode='42501';
  end if;
  if tg_op='UPDATE' then before_payload:=coalesce(old.payload,'{}'::jsonb); end if;
  adjustment:=length(btrim(coalesce(current_setting('crm.financial_record_reason',true),''))) between 5 and 300;

  foreach k in array array[
    'montoAfore','montoRetiro','honorarios','comision','honorariosCalc',
    'comisionCalc','colPct','colComision','maximoReferencia'
  ] loop
    old_value:=nullif(before_payload->>k,'');
    next_value:=nullif(next_payload->>k,'');
    doc_value:=next_payload->k;
    -- Do not reject an unrelated edit solely because it carries historic data.
    if doc_value is not distinct from before_payload->k then continue; end if;
    if next_value is not null then
      if jsonb_typeof(doc_value) not in ('string','number') or
         length(next_value)>45 or next_value !~ '^[0-9]+(\.[0-9]+)?$' then
        raise exception 'Importe o porcentaje inválido.' using errcode='22023';
      end if;
      n:=next_value::numeric;
      -- Legacy fixed shares can use a fractional effective percentage.
      if (k='colPct' and n>100) or
         (k<>'colPct' and (n>999999999.99 or round(n,2)<>n)) then
        raise exception 'Importe o porcentaje fuera del rango permitido.' using errcode='22023';
      end if;
    end if;
    if k in ('honorarios','comision','maximoReferencia') and old_value is not null
       and next_value is distinct from old_value and not adjustment then
      -- Initial automatic amounts remain allowed. Changes to established
      -- amounts must use the existing validated record, regardless of screen.
      if next_value is null or
         (case when length(old_value)<=45 and old_value ~ '^[0-9]+(\.[0-9]+)?$'
          then old_value::numeric is distinct from next_value::numeric else true end) then
        raise exception 'Usa Editar importes para cambiar importes ya registrados.' using errcode='42501';
      end if;
    end if;
  end loop;

  prior_state:=lower(btrim(translate(coalesce(before_payload->>'estadoPago',''),'ÁÉÍÓÚáéíóú','AEIOUaeiou')));
  new_state:=lower(btrim(translate(coalesce(next_payload->>'estadoPago',''),'ÁÉÍÓÚáéíóú','AEIOUaeiou')));
  if new_state is distinct from prior_state then
    if new_state not in ('','pendiente','pagara con pagare') and new_state !~ paid_pattern then
      raise exception 'Estado de cobro no reconocido.' using errcode='22023';
    end if;
    if new_state ~ paid_pattern and prior_state !~ paid_pattern
       and (tg_op='INSERT' or
            (nullif(before_payload->>'honorarios','') is distinct from nullif(next_payload->>'honorarios','')) or
            (nullif(before_payload->>'comision','') is distinct from nullif(next_payload->>'comision','')))
       then
      raise exception 'Guarda los importes antes de confirmar su cobro.' using errcode='22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.crm_check_client_financial_write() from public, anon, authenticated, service_role;
create trigger crm_check_client_financial_write before insert or update on public.clients
 for each row execute function private.crm_check_client_financial_write();

revoke execute on function public.crm_save_changes(jsonb) from public, anon;
grant execute on function public.crm_save_changes(jsonb) to authenticated;
commit;
