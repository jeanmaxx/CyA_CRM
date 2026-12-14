-- Backfill only the authorized April 2026 batch; confirmation stamps are independent.
do $repair$
declare targets integer; changed integer;
begin
 with matches as materialized (
   select c.organization_id,c.id,
     left(coalesce(nullif(btrim(c.payload->>'fechaSolicitudManual'),''),nullif(btrim(c.payload->>'fechaSolicitudRealizada'),'')),10)::date as conclusion
   from public.clients c join public.organizations o on o.id=c.organization_id
   where o.slug='casillas-asociados' and c.archived and not c.discarded
     and coalesce(c.payload->>'devueltoAProspectos','false')<>'true'
     and c.service_id='retiro_desempleo' and nullif(btrim(c.payload->>'fechaCierre'),'') is null
     and nullif(btrim(c.payload->>'mesConclusionHistorica'),'') is null
     and coalesce(nullif(btrim(c.payload->>'fechaSolicitudManual'),''),nullif(btrim(c.payload->>'fechaSolicitudRealizada'),''))
       ~ '^2026-04-(0[1-9]|[12][0-9]|30)($|T)'
     and c.payload#>>'{contratoHistorico,fuente}'='manual'
     and date_trunc('second',(c.payload#>>'{contratoHistorico,registradaEn}')::timestamptz)=timestamptz '2026-12-05 23:11:45+00'
   order by c.id for update of c
 ), updated as (
   update public.clients c
      set payload=c.payload||jsonb_build_object(
        'fechaCierre',m.conclusion,
        'historial',(case when jsonb_typeof(c.payload->'historial')='array' then c.payload->'historial' else '[]'::jsonb end)
          ||jsonb_build_array(jsonb_build_object(
            'tipo','contrato','texto','Conclusión histórica corregida con la fecha de solicitud ('||to_char(m.conclusion,'DD/MM/YYYY')||'). Se conservó la confirmación del contrato.' ,
            'fecha',statement_timestamp(),'origen','ajuste_historico_solicitud')))
    from matches m where m.organization_id=c.organization_id and m.id=c.id
      and (select count(*) from matches)=23 returning 1
 ) select (select count(*) from matches),(select count(*) from updated) into targets,changed;
 if targets<>0 and (targets<>23 or changed<>23) then
   raise exception 'El lote de abril no coincide con los 23 expedientes aprobados';
 end if;
end
$repair$;
