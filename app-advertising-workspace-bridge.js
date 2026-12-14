(function(){
'use strict';
let instance=null, flagRevision=0, metaColumn=true, finishedSession=0, explicitDeny=false;
const enabled=()=>Boolean(window.CyaAdvertisingWorkspaceUI&&window.CyaAdvertisingWorkspaceData&&window.CyaAdvertisingWorkspaceModel);
const ctx=()=>{
 const x=typeof sesionActiva!=='undefined'?sesionActiva:null;
 return {organizationId:String((typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:null)||x?.organizationId||''),
  actorId:String(x?.id||''),role:x?.rol||'',client:typeof supabaseClient!=='undefined'?supabaseClient:null};
};
const ownerName=id=>typeof store!=='undefined'?(store.asesores||[]).find(x=>x.id===id)?.nombre:'';
const catalogs=new Map();
const catalogKey=(c,target)=>[c.organizationId,c.actorId,c.role,target].join(':');
const campaignConfig=(target,key)=>catalogs.get(catalogKey(ctx(),target))?.find(x=>x.key===key);
async function campaigns(target){
 const c=ctx(),key=catalogKey(c,target);
 const {data,error}=await c.client.rpc('advertising_workspace_campaigns',{target_org:c.organizationId,target_advisor:target});
 if(error)throw error;
 if(key!==catalogKey(ctx(),target))return [];
 const rows=Array.isArray(data)?data:[];catalogs.set(key,rows);return rows;
}
function commissionFigures(data,target){
 const parts=data?.participants||{};
 if(typeof store==='undefined'||typeof comisionEfectiva!=='function'||typeof comisionEstaCobrada!=='function')return parts;
 const references=Array.isArray(data?.financial_refs)?data.financial_refs:[];
 const list=new Map(references.filter(x=>x?.id&&x.finance).map(x=>[x.id,{...x.finance,id:x.id,asesorId:target,
  colaboradorId:x.participant&&x.participant!=='principal'?x.participant:null}]));
 const lookup=id=>list.get(id);
 const amounts=c=>{
  if(typeof tieneMontoFinanciero!=='function'||(!tieneMontoFinanciero(c.comision)&&!tieneMontoFinanciero(c.comisionCalc)))return null;
  const cents=x=>Number.isFinite(x)&&x>=0?Math.round(x*100):null;
  const participant=String(c.colaboradorId||'principal'), paid=comisionEstaCobrada(c);
  if(participant==='principal')return {participant,paid,advisorCents:cents(comisionEfectiva(c))};
  const collaborator=(store.colaboradores||[]).find(x=>String(x.id)===participant&&String(x.asesorId)===target);
  if(!collaborator||typeof comisionDelAsesor!=='function'||typeof comisionDelColaborador!=='function')return null;
  return {participant,paid,advisorCents:cents(comisionDelAsesor(c,collaborator)),collaboratorCents:cents(comisionDelColaborador(c,collaborator))};
 };
 const result=window.CyaAdvertisingWorkspaceModel.rollupCommissions({refs:data.financial_refs,parts,lookup,amounts});
 return Object.fromEntries([...new Set([...Object.keys(parts),...Object.keys(result)])].map(id=>[id,{...parts[id],...result[id]}]));
}
const reads=new Map();
async function bundle({target,organizationId,campaign,from,to}){
 const c=ctx(), key=[catalogKey(c,target),campaign,from,to].join('|');
 if(reads.has(key))return reads.get(key);
 const params={target_org:organizationId,target_advisor:target,campaign,date_from:from,date_to:to};
 const task=(async()=>{
  const [baseline,live]=await Promise.all([
   c.client.rpc('advertising_workspace_closed_source',params),
   c.client.rpc('advertising_workspace_live_crm',params)
  ]);
  if(baseline.error)throw baseline.error;
  // Do not erase the closed provider metrics if the optional live CRM source is not yet available.
  if(live.error&&live.error.code!=='PGRST202'&&live.error.code!=='42883')throw live.error;
  const frozen=baseline.data, delta=live.data;
  const facts={...(frozen?.metrics||{}),partialCut:Boolean(frozen),verified_at:frozen?.captured_at||null};
  if(delta){
   // A live revision can change operational status, never provider spend or the original saved cut.
   for(const k of ['crm_leads','customers','approved','recontact','archived','review','crm_verified_at'])facts[k]=delta[k];
   if(frozen?.metrics?.sheet_leads==null)facts.sheet_leads=delta.sheet_leads;
   for(const k of ['docs_incompletos','no_contesta','aprobado_no_contesta','no_quiso','imss_activo','inconsistencias_curp_nss',
    'retiro_menos_5','retiro_5_cuestionario','sin_semanas','otros'])facts['archive_'+k]=delta['archive_'+k]??0;
   facts.participants=commissionFigures(delta,target);
  }
  const cfg=campaignConfig(target,campaign);
  const ads=Array.isArray(frozen?.ads)?frozen.ads.map((a,i)=>({...a,...delta?.per_ad?.[cfg?.adIds?.[i]]})):[];
  return {facts,ads};
 })();
 reads.set(key,task);
 task.finally(()=>{if(reads.get(key)===task)reads.delete(key);}).catch(()=>{});
 return task;
}
function displayError(message){const e=Error(message);e.display=message;return e;}
async function assignProspect({target,organizationId,campaign,from,to,participant,title,assignedName,still}){
 if(!window.CyaAdvertisingAssignment)return false;
 const ctxBefore=ctx(),params={target_org:organizationId,target_advisor:target,campaign,date_from:from,date_to:to};
 const active=()=>still()&&ctx().actorId===ctxBefore.actorId&&ctx().organizationId===ctxBefore.organizationId;
 return window.CyaAdvertisingAssignment.open({title,participant:participant==='principal'?null:participant,assignedName,still:active,
   async search(name){
    const r=await ctxBefore.client.rpc('advertising_workspace_find_assignable_leads',{...params,search_name:name});
    if(r.error)throw r.error;return r.data;
   },
   async save(item){
    if(!active())throw displayError('La sesión o el filtro cambió. Vuelve a abrir la asignación.');
    if(typeof syncDiff!=='function'||typeof syncFlight==='undefined'||syncFlight||syncDiff().some(op=>op.table==='leads'&&op.id===item.id))
      throw displayError('Hay un guardado en curso o cambios pendientes en este expediente. Guárdalos antes de asignarlo.');
    const {data,error}=await ctxBefore.client.rpc('advertising_workspace_assign_lead',{...params,lead_id:item.id,
     target_collaborator:participant==='principal'?null:participant,expected_version:item.version});
    if(error)throw displayError(error.code==='PT409'?'El prospecto cambió o ya se convirtió. Búscalo nuevamente.':
     error.code==='22023'?'El colaborador ya no pertenece al equipo activo.':'No se confirmó el cambio. Verifica el expediente e intenta de nuevo.');
    if(!active()||!data||data.id!==item.id||!data.version)return null;
    // Rebase just the assignment. Other local edits and stale-version checks stay intact.
    if(data.changed&&typeof syncBaseline!=='undefined'&&typeof syncVersions!=='undefined'&&typeof store!=='undefined'){
     const lead=(store.leads||[]).find(l=>l.id===item.id&&String(l.asesorId)===target);
     const baseline=syncBaseline.leads?.[item.id];
     if(lead&&baseline){
      lead.colaboradorId=data.collaborator??null;baseline.collaborator_id=data.collaborator??null;
      baseline.payload={...baseline.payload,colaboradorId:data.collaborator??null};
      syncVersions.leads||={};syncVersions.leads[item.id]=data.version;
      if(typeof syncJournal==='function'){try{syncJournal(syncDiff());}catch{ /* usual outbox will report a local error */ }}
     }
    }
    return data;
   }});
}
const open=()=>{
 if(!enabled())return null;
 if(!instance){
  instance=window.CyaAdvertisingWorkspaceUI.create({
   context:ctx,data:window.CyaAdvertisingWorkspaceData,model:window.CyaAdvertisingWorkspaceModel,
   repaint:()=>{if(typeof currentPage!=='undefined'&&currentPage==='rendimiento')renderPage('rendimiento');},
   providers:{
    campaigns,
    participants:id=>typeof store!=='undefined'?(store.colaboradores||[]).filter(x=>String(x.asesorId)===id&&x.activo!==false).map(x=>[String(x.id),x.nombre]):[],
    ownerName,
    facts:async args=>(await bundle(args)).facts,adFacts:async args=>(await bundle(args)).ads,
    assignProspect,
    requestedOwner:()=>typeof vistaActual!=='undefined'?vistaActual:'',
    selectOwner:(id)=>{if(ctx().role==='tech_admin'&&typeof vistaActual!=='undefined')vistaActual=id;}
   },
   print:()=>{document.body.classList.add('aw-printing');try{window.print();}finally{document.body.classList.remove('aw-printing');}}
  });
  for(const ev of ['click','change','submit','toggle'])document.addEventListener(ev,instance.onEvent,ev==='toggle');
 }
 return instance;
};
const flagsApi=id=>{const c=ctx();return window.CyaAdvertisingWorkspaceData.open({...c,advisorId:id});};
async function loadAdvisorFlags(id){
 const pane=document.getElementById('as-aw-access'),report=document.getElementById('as-aw-report'),origin=document.getElementById('as-aw-origin'),note=document.getElementById('as-aw-note'),role=document.getElementById('as-rol');
 if(!pane||!report||!origin||!note||!role)return;
 const rev=++flagRevision; report.checked=origin.checked=false;report.disabled=origin.disabled=true;note.textContent='';
 pane.hidden=!enabled()||ctx().role!=='tech_admin';if(pane.hidden)return;
 const visible=()=>{pane.style.display=role.value==='asesor'?'':'none';};
 role.removeEventListener('change',role._awVisible||(()=>{}));role._awVisible=visible;role.addEventListener('change',visible);visible();
 try{
  const flags=id&&/^[a-f0-9-]{36}$/i.test(id)?await flagsApi(id).grant():null;
  if(rev!==flagRevision)return;
  report.checked=Boolean(flags?.reporting_enabled);origin.checked=Boolean(flags?.meta_origin_visible);
  report.disabled=origin.disabled=false;
 }catch{if(rev===flagRevision)note.textContent='No se pudieron consultar los permisos; no se modificarán.';}
}
async function saveAdvisorFlags(id){
 if(!enabled()||ctx().role!=='tech_admin')return false;
 const pane=document.getElementById('as-aw-access'),r=document.getElementById('as-aw-report'),o=document.getElementById('as-aw-origin');
 if(!pane||pane.hidden||pane.style.display==='none'||!r||!o||r.disabled||o.disabled)return false;
 await flagsApi(id).setGrant({reportingEnabled:r.checked,metaOriginVisible:o.checked});return true;
}
window.CyaAdvertisingWorkspaceBridge={
 enabled,
 async enter(){
  if(!enabled())return false;
  const c=ctx(), run=++finishedSession;metaColumn=true;explicitDeny=false;
  const same=()=>finishedSession===run&&ctx().actorId===c.actorId&&ctx().organizationId===c.organizationId&&ctx().role===c.role;
  if(c.role==='asesor'||c.role==='advisor'){
   try{const p=await flagsApi(c.actorId).grant();if(same()&&p){metaColumn=Boolean(p.meta_origin_visible);explicitDeny=p.reporting_enabled===false;}}
   catch{if(same())metaColumn=true;}
  }
  if(!same())return false;
  if(typeof currentPage!=='undefined'&&currentPage==='leads'&&typeof renderPage==='function')renderPage('leads');
  return await open()?.enter()||false;
 },
 showMetaColumn(){return !enabled()||metaColumn;},
 deniesFallback(){return explicitDeny;},
 loadAdvisorFlags,saveAdvisorFlags,
 clear(){metaColumn=true;explicitDeny=false;flagRevision++;finishedSession++;catalogs.clear();reads.clear();window.CyaAdvertisingAssignment?.clear();instance?.clear();},
 render(){
  const w=open(); if(typeof vistaActual!=='undefined')w?.syncOwner(vistaActual);
  return w?.render()||'';
 },
 openSettings(){return open()?.openSettings()||false;},
 hasSettings(){return open()?.hasSettings()||false;},
 refreshLive(){
  if(document.visibilityState==='hidden'||typeof currentPage==='undefined'||currentPage!=='rendimiento')return;
  if(document.querySelector('[data-aw-assignment][open],[data-aw-current] form:focus-within,[data-aw-current] .aw-controls select:focus,[data-aw-current] .aw-controls input:focus'))return;
  return instance?.refreshLive();
 }
};
document.addEventListener('visibilitychange',()=>window.CyaAdvertisingWorkspaceBridge.refreshLive());
window.addEventListener('cya:crm-advertising-changed',()=>window.CyaAdvertisingWorkspaceBridge.refreshLive());
window.setInterval(()=>window.CyaAdvertisingWorkspaceBridge.refreshLive(),45000);
})();
