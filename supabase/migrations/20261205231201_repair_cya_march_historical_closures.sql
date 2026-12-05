-- The proprietor confirmed March 2026 as the month, but there is no verified day.
-- The December stamp stays intact. Match the exact batch and touch no other rows.
do $repair$
declare targets integer; changed integer;
begin
 with matches as materialized (
   select c.organization_id,c.id
   from public.clients c join public.organizations o on o.id=c.organization_id
   where o.slug='casillas-asociados' and c.archived and not c.discarded
     and c.service_id='retiro_desempleo' and c.payload->>'fechaCierre'='2026-12-05'
     and nullif(c.payload->>'mesConclusionHistorica','') is null
     and left(coalesce(nullif(c.payload->>'fechaSolicitudManual',''),c.payload->>'fechaSolicitudRealizada'),7)='2026-03'
     and c.payload#>>'{contratoHistorico,fuente}'='manual'
     and date_trunc('second',(c.payload#>>'{contratoHistorico,registradaEn}')::timestamptz)=timestamptz '2026-12-05 23:00:00+00'
   order by c.id for update of c
 ), updated as (
   update public.clients c
      set payload=(c.payload-'fechaCierre')||jsonb_build_object(
        'mesConclusionHistorica','2026-03',
        'historial',(case when jsonb_typeof(c.payload->'historial')='array' then c.payload->'historial' else '[]'::jsonb end)
          ||jsonb_build_array(jsonb_build_object(
            'tipo','contrato','texto','Conclusión histórica corregida a marzo de 2026 (día sin confirmar). Se conservó la confirmación del contrato en diciembre.',
            'fecha',statement_timestamp(),'origen','ajuste_historico_autorizado')))
    from matches m where m.organization_id=c.organization_id and m.id=c.id
      and (select count(*) from matches)=16 returning 1
 ) select (select count(*) from matches),(select count(*) from updated) into targets,changed;
 -- A fresh environment has no matching batch; a partial production match must never be applied.
 if targets<>0 and (targets<>16 or changed<>16) then
   raise exception 'El lote de marzo no coincide con los 16 expedientes aprobados';
 end if;
end
$repair$;
