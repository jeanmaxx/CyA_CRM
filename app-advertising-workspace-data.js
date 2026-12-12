/* Thin, session-bound adapter for the private workspace. Server RLS is authoritative. */
(function(root,factory){
 const api=factory(); if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CyaAdvertisingWorkspaceData=api;
})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const key=/^[a-zA-Z0-9_:-]{1,80}$/;
const fields={
 movements:'id,organization_id,advisor_id,campaign_key,entry_kind,participant_key,cents,coverage_start,coverage_end,frequency,payment_state,payment_date,payment_method,reference,note,splits,created_at,created_by',
 cuts:'id,organization_id,advisor_id,campaign_key,period_from,period_to,captured_at,captured_by,metrics',
 grants:'organization_id,advisor_id,reporting_enabled,meta_origin_visible',
 audit:'id,organization_id,advisor_id,movement_id,actor_id,happened_at,before_value,after_value'
};
const tables={movements:'advertising_workspace_movements',cuts:'advertising_workspace_cuts',grants:'advertising_workspace_grants',audit:'advertising_workspace_movement_audit'};
const allowedColumns=fields.movements.split(',').slice(4,-2);
const cutNames=['meta_cents','meta_results','sheet_leads','crm_leads','customers','other_cents','contribution_cents','approved','recontact','archived','review','archive_docs_incompletos','archive_no_contesta','archive_aprobado_no_contesta','archive_no_quiso','archive_imss_activo','archive_inconsistencias_curp_nss','archive_retiro_menos_5','archive_retiro_5_cuestionario','archive_sin_semanas','archive_otros'];
function need(ok,code){if(!ok)throw Object.assign(Error(code),{code});}
async function unwrap(p){const r=await p;if(r?.error)throw r.error;need(r?.data!==undefined,'bad_response');return r.data;}
function open({client,organizationId,advisorId,actorId}){
 need(client?.auth?.getUser&&client?.from&&[organizationId,advisorId,actorId].every(x=>uuid.test(x)),'invalid_context');
 const scope={organization_id:organizationId,advisor_id:advisorId};
 const scoped=(q)=>q.eq('organization_id',organizationId).eq('advisor_id',advisorId);
 async function requireSession(){
  const who=await client.auth.getUser();need(!who?.error&&who?.data?.user?.id===actorId,'session_changed');
 }
 async function page(table,sort,campaign='',movementId=''){
  if(campaign)need(key.test(campaign),'invalid_campaign');
  if(movementId)need(uuid.test(movementId),'invalid_movement');
  const size=200,maxRows=10000,data=[];
  await requireSession();
  for(let from=0;from<maxRows;from+=size){
   let q=scoped(client.from(tables[table]).select(fields[table])).order(sort,{ascending:false}).order('id',{ascending:false});
   if(campaign)q=q.eq('campaign_key',campaign);
   if(movementId)q=q.eq('movement_id',movementId);
   const rows=await unwrap(q.range(from,from+size-1));
   need(Array.isArray(rows)&&rows.every(x=>x.organization_id===organizationId&&x.advisor_id===advisorId),'scope_mismatch');
   data.push(...rows);
   if(rows.length<size){await requireSession();return data;}
  }
  throw Error('too_many_rows');
 }
 return {
  async grant(){await requireSession();return unwrap(scoped(client.from(tables.grants).select(fields.grants)).maybeSingle());},
  async setGrant({reportingEnabled,metaOriginVisible}){
   need(typeof reportingEnabled==='boolean'&&typeof metaOriginVisible==='boolean','invalid_grant');
   await requireSession();
   return unwrap(client.from(tables.grants).upsert({...scope,reporting_enabled:reportingEnabled,meta_origin_visible:metaOriginVisible},{onConflict:'organization_id,advisor_id'}).select(fields.grants).single());
  },
  movements:campaign=>page('movements','created_at',campaign),
  audit:movementId=>page('audit','happened_at','',movementId),
  cuts:campaign=>page('cuts','captured_at',campaign),
  async movement({campaign,kind,values,id}){
   need(key.test(campaign)&&['contribution','management','other_cost'].includes(kind),'invalid_movement');
   need(values&&Object.keys(values).every(k=>allowedColumns.includes(k)),'invalid_fields');
   if(id)need(uuid.test(id),'invalid_movement');
   await requireSession();
   const t=client.from(tables.movements);
   const q=id?scoped(t.update(values)).eq('id',id).eq('campaign_key',campaign).eq('entry_kind',kind):
     t.insert({...values,...scope,campaign_key:campaign,entry_kind:kind});
   return unwrap(q.select(fields.movements).single());
  },
  async saveCut({campaign,from,to,metrics}){
   need(key.test(campaign)&&/^\d{4}-\d\d-\d\d$/.test(from)&&/^\d{4}-\d\d-\d\d$/.test(to)&&from<=to,'invalid_cut');
   need(metrics&&Object.entries(metrics).every(([k,v])=>cutNames.includes(k)&&(v===null||Number.isSafeInteger(v)&&v>=0)),'invalid_metrics');
   await requireSession();
   return unwrap(client.from(tables.cuts).insert({...scope,campaign_key:campaign,period_from:from,period_to:to,metrics}).select(fields.cuts).single());
  }
 };
}
return {open};
});
