CREATE OR REPLACE FUNCTION public.enforce_commercial_capture_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     and coalesce(current_setting('crm.explicit_commercial_reassign',true),'')<>'1'
     and not coalesce(
       tg_table_name='leads' and not assign_changed
       and public.current_app_role()='advisor'
       and actor=old_access and actor=new.advisor_id and actor=target.profile_id
       and target.active
       and new.organization_id=old.organization_id
       and new.legacy_advisor_id is not distinct from old.legacy_advisor_id,
       false
     ) then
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
end $function$;
