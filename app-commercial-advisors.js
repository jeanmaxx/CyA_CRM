/* Stage 2 commercial directory and capture preview. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CyaCommercialDirectory=api.install(root);
})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const str=x=>String(x??'').trim();
const advisor=r=>['asesor','advisor'].includes(r);
const admin=r=>['admin','tech_admin'].includes(r);
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const own=(r,org)=>!r?.organization_id&&!r?.organizationId||str(r.organization_id??r.organizationId)===org;
const uuid=s=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const fields='id,organization_id,profile_id,full_name,given_names,surnames,municipality,state_name,active';
const fail=(code,message)=>({ok:false,code,message});

function adaptDirectory(rows,organizationId){
 const seen=new Set(),profiles=new Set();
 return (rows||[]).map(r=>{
  const k=str(r?.id), org=str(r?.organization_id), profile=str(r?.profile_id);
  if(!uuid(k)||!organizationId||org!==organizationId||seen.has(k)||(profile&&(!uuid(profile)||profiles.has(profile)))||
     typeof r?.active!=='boolean'||!str(r.full_name))throw Error('El directorio no coincide con el alcance de la sesión.');
  seen.add(k);if(profile)profiles.add(profile);
  return {id:k,organizationId:org,profileId:profile||null,name:str(r.full_name),givenNames:str(r.given_names),
   surnames:str(r.surnames),municipality:str(r.municipality),stateName:str(r.state_name),active:r.active};
 });
}
function collaborate(collaborators,advisorId,org){
 return (collaborators||[]).filter(c=>own(c,org)&&str(c?.asesorId)===advisorId&&c.activo!==false&&str(c.id));
}
function resolveCapture({actor,organizationId,directory=[],profiles=[],collaborators=[],selection,collaboratorId,record,origin,expectsOrigin=false,editProspectCollaborator=false}={}){
 if(!str(actor?.id)||!organizationId)return fail('session','Inicia sesión antes de guardar.');
 const isAdmin=admin(actor.rol??actor.role);
 if(expectsOrigin&&!origin)return fail('missing_origin','No se encontró el prospecto de origen. No se guardaron cambios.');
 if(record||origin){
  const existing=record||origin, advisorId=str(existing.asesorId), commercialAdvisorId=str(existing.asesorComercialId);
  if((!advisorId&&!commercialAdvisorId)||!own(existing,organizationId))return fail('missing_owner','No se pudo verificar al asesor del expediente.');
  if(!isAdmin&&advisorId!==str(actor.id))return fail('not_owner','No puedes guardar expedientes de otro asesor.');
  const allowCollaborator=editProspectCollaborator&&Boolean(record)&&!origin&&advisor(actor.rol??actor.role)&&advisorId===str(actor.id);
  const currentCollaborator=str(existing.colaboradorId);
  const nextCollaborator=allowCollaborator?str(collaboratorId):currentCollaborator;
  if(nextCollaborator&&nextCollaborator!==currentCollaborator&&
     !collaborate(collaborators,advisorId,organizationId).some(c=>str(c.id)===nextCollaborator))
   return fail('wrong_collaborator','El colaborador no corresponde a tu equipo o ya no está activo.');
  return {ok:true,advisorId:advisorId||null,collaboratorId:nextCollaborator||null,locked:true,
   ...(commercialAdvisorId?{commercialAdvisorId,advisorName:existing.asesorNombre||undefined}:{})};
 }
 let advisorId=str(actor.id), commercialAdvisorId, advisorName;
 if(isAdmin){
  const chosen=directory.find(d=>d.id===str(selection)&&d.organizationId===organizationId);
  if(!chosen||!chosen.active)return fail('choose_advisor','Selecciona un asesor comercial activo.');
  if(chosen.profileId&&!profiles.some(p=>own(p,organizationId)&&str(p?.id)===chosen.profileId&&p.activo!==false))
   return fail('unavailable_profile','La cuenta vinculada a este asesor no está disponible.');
  advisorId=chosen.profileId;commercialAdvisorId=chosen.id;advisorName=chosen.name;
 }
 const c=str(collaboratorId);
 if(c&&(!advisorId||!collaborate(collaborators,advisorId,organizationId).some(p=>str(p.id)===c)))
  return fail('wrong_collaborator','El colaborador no corresponde al asesor seleccionado.');
 return {ok:true,advisorId,collaboratorId:c||null,...(commercialAdvisorId?{commercialAdvisorId,advisorName}:{})};
}

function install(w){
 let state=null,section='performance',draft=null, savePending=false,auditState=null,reassignDialog=null;
 const mounts={lead:null,client:null};
 const byId=id=>w.document.getElementById(id);
 const flag=()=>Boolean((typeof cloudCommercialStage2Enabled!=='undefined'&&cloudCommercialStage2Enabled) ||
   (w.CA_CLOUD_CONFIG?.commercialDirectoryPreview===true&&['localhost','127.0.0.1','[::1]'].includes(w.location.hostname)));
 const actor=()=>typeof sesionActiva!=='undefined'?sesionActiva:null;
 const organizationId=()=>str(typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:actor()?.organizationId);
 const actorKey=()=>flag()&&actor()?.id&&organizationId()?[organizationId(),actor().id,actor().rol??actor().role].join(':'):'';
 const isAdmin=()=>Boolean(actorKey()&&admin(actor()?.rol??actor()?.role));
 const canManageAccounts=()=>Boolean(actorKey()&&(actor()?.rol??actor()?.role)==='tech_admin');
 const database=()=>typeof supabaseClient!=='undefined'?supabaseClient:null;
 const crm=()=>typeof store!=='undefined'?store:{};
 const captureFields={client:{host:'commercial-client-assignment',select:'fc-asesor',collab:'fc-colaborador'},
                      lead:{host:'commercial-lead-assignment',select:'lead-asesor',collab:'lead-colaborador'}};
 const notify=(msg,kind='warn')=>{if(typeof showToast==='function')showToast(msg,kind);};
 function fresh(){
  const key=actorKey();
  if(!state||state.key!==key){state={key,phase:'idle',rows:[],error:''};draft=null;savePending=false;}
  return state;
 }
 function forget(){reassignDialog?.remove();reassignDialog=null;state=null;auditState=null;draft=null;savePending=false;section='performance';mounts.lead=null;mounts.client=null;}
 function rerender(){
  if(typeof currentPage!=='undefined'&&currentPage==='asesores'&&typeof renderPage==='function'&&isAdmin())renderPage('asesores');
 }
 async function load(force=false){
  const start=fresh();
  if(!isAdmin()||start.phase==='loading'||(!force&&['ready','error'].includes(start.phase)))return;
  const client=database(),org=organizationId();
  if(!client){start.phase='error';start.error='No hay conexión con el directorio.';return;}
  start.phase='loading';start.error='';
  try{
   const r=await client.from('commercial_advisors').select(fields,{count:'exact'}).eq('organization_id',org).order('full_name').order('id').limit(1000);
   if(r?.error||!Array.isArray(r?.data)||r.count!==r.data.length||r.count>1000)throw Error('No se pudo consultar el directorio.');
   const confirmed=adaptDirectory(r.data,org);
   if(start!==fresh())return;
   start.rows=confirmed;start.phase='ready';
  }catch(e){if(start===fresh()){start.phase='error';start.rows=[];start.error=e?.message||'Directorio no disponible.';}}
  if(start===fresh()){
   rerender();
   for(const kind of ['lead','client'])if(mounts[kind]?.key===start.key)renderCapture(kind,true);
  }
 }
 async function loadAudit(force=false){
  const key=actorKey(),org=organizationId(),db=database();
  if(!isAdmin()||!db)return;
  if(auditState?.key===key&&(auditState.phase==='loading'||!force))return;
  const current={key,phase:'loading',rows:[]};auditState=current;
  try{
   const result=await db.from('crm_capture_audit')
    .select('organization_id,record_type,record_id,action,actor_profile_id,happened_at')
    .eq('organization_id',org).order('happened_at',{ascending:false}).order('id',{ascending:false}).limit(50);
   if(auditState!==current||actorKey()!==key)return;
   if(result?.error||!Array.isArray(result?.data)||result.data.length>50||result.data.some(r=>r.organization_id!==org||
      !['leads','clients'].includes(r.record_type)||!['created','edited','reassigned'].includes(r.action)))
    throw Error('Bitácora no disponible');
   current.rows=result.data;current.phase='ready';
  }catch{if(auditState===current&&actorKey()===key)current.phase='error';}
  if(auditState===current&&actorKey()===key&&section==='audit')rerender();
 }
 function renderAudit(){
  const current=auditState?.key===actorKey()?auditState:null;
  const label={created:'Creado',edited:'Editado',reassigned:'Reasignado'};
  const rows=(current?.rows||[]).map(e=>{
   const person=e.actor_profile_id?(crm().asesores?.find(x=>str(x.id)===str(e.actor_profile_id))?.nombre||'Cuenta histórica'):'Sistema';
   const d=new Date(e.happened_at);
   const when=Number.isFinite(+d)?new Intl.DateTimeFormat('es-MX',{dateStyle:'short',timeStyle:'short'}).format(d):'Fecha no disponible';
   return '<tr><td>'+safe(when)+'</td><td>'+safe(e.record_type==='clients'?'Cliente':'Prospecto')+'</td><td>'+
     safe(e.record_id)+'</td><td>'+safe(label[e.action])+'</td><td>'+safe(person)+'</td></tr>';
  }).join('');
  const hint=current?.phase==='ready'?'No hay movimientos registrados.':current?.phase==='error'?'No se pudo consultar la bitácora.':'Consultando bitácora…';
  return '<section class="card" style="padding:12px"><div class="section-title">Bitácora de expedientes</div>'+
   '<p>Últimos 50 movimientos. No se guardan ni muestran datos de contacto.</p>'+
   (rows?'<div style="overflow:auto"><table class="table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Expediente</th><th>Acción</th><th>Cuenta</th></tr></thead><tbody>'+
     rows+'</tbody></table></div>':'<p role="status">'+safe(hint)+'</p>')+
   '<button class="btn" type="button" onclick="CyaCommercialDirectory.refreshAudit()">Actualizar</button></section>';
 }
 function renderWorkspace(legacy){
  if(!flag()||!isAdmin())return legacy();
  if(section==='accounts'&&!canManageAccounts())section='performance';
  const current=fresh();if(section==='directory'||section==='performance')void load();if(section==='audit')void loadAudit();
  const bar='<div class="card" style="display:flex;gap:8px;padding:10px;margin-bottom:14px;flex-wrap:wrap">'+
   '<button type="button" class="btn '+(section==='performance'?'btn-primary':'')+'" onclick="CyaCommercialDirectory.tabs(\'performance\')">Rendimiento</button>'+
   '<button type="button" class="btn '+(section==='directory'?'btn-primary':'')+'" onclick="CyaCommercialDirectory.tabs(\'directory\')">Directorio comercial</button>'+
   (canManageAccounts()?'<button type="button" class="btn '+(section==='accounts'?'btn-primary':'')+'" onclick="CyaCommercialDirectory.tabs(\'accounts\')">Usuarios con acceso</button>':'')+
   '<button type="button" class="btn '+(section==='audit'?'btn-primary':'')+'" onclick="CyaCommercialDirectory.tabs(\'audit\')">Bitácora</button></div>';
  if(section==='performance')return bar+legacy();
  if(section==='accounts')return bar+'<section class="card" style="padding:12px"><div class="section-title">Usuarios con acceso</div><p>Las altas, desactivaciones y cambios de credenciales se administran en Personal.</p><button class="btn btn-primary" type="button" onclick="navigate(\'personal\')">Ir a Personal</button></section>';
  if(section==='audit')return bar+renderAudit();
  const editor=draft?'<form class="card" style="padding:14px;display:grid;gap:9px" onsubmit="event.preventDefault();CyaCommercialDirectory.save(this)">'+
   '<label>Nombre completo <input class="form-input" name="full_name" maxlength="220" required value="'+safe(draft.name)+'"></label>'+
   '<label>Municipio <input class="form-input" name="municipality" maxlength="120" value="'+safe(draft.municipality)+'"></label>'+
   '<label>Estado <input class="form-input" name="state_name" maxlength="100" value="'+safe(draft.stateName)+'"></label>'+
   '<label><input name="active" type="checkbox" '+(draft.active?'checked':'')+'> Activo en el directorio</label>'+
   '<div><button class="btn btn-primary" type="submit" '+(savePending?'disabled':'')+'>Guardar ficha</button> '+
   '<button class="btn" type="button" onclick="CyaCommercialDirectory.edit(\'\')">Cancelar</button></div></form>':'';
  const cards=current.rows.map(d=>'<article class="card" style="padding:12px;display:grid;gap:6px;overflow-wrap:anywhere"><strong>'+safe(d.name)+'</strong>'+
   '<span>'+safe([d.municipality,d.stateName].filter(Boolean).join(', ')||'Ubicación por completar')+'</span>'+
   '<span>'+safe((d.profileId?'Con cuenta vinculada':'Sin cuenta')+' · '+(d.active?'Activo':'Inactivo'))+'</span>'+
   '<div><button type="button" class="btn" onclick="CyaCommercialDirectory.edit(\''+safe(d.id)+'\')">Editar ficha</button></div></article>').join('');
  const status=current.phase==='loading'?'Consultando directorio…':current.phase==='error'?current.error:
   !current.rows.length?'No hay fichas comerciales registradas.':'';
  return bar+'<section style="display:grid;gap:12px"><div class="section-title">Directorio comercial</div>'+
   '<p>Crear una ficha no crea un usuario ni habilita acceso al CRM.</p>'+
   '<div><button type="button" class="btn btn-primary" '+(current.phase!=='ready'?'disabled':'')+
   ' onclick="CyaCommercialDirectory.edit(\'new\')">+ Asesor sin cuenta</button></div>'+editor+
   (status?'<p role="status">'+safe(status)+'</p>':'')+
   (current.phase==='error'?'<button type="button" class="btn" onclick="CyaCommercialDirectory.reload()">Reintentar</button>':'')+
   '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,195px),1fr));gap:10px">'+cards+'</div></section>';
 }
 function tabs(value){if(!isAdmin()||!['performance','directory','accounts','audit'].includes(value)||(value==='accounts'&&!canManageAccounts()))return;section=value;draft=null;rerender();}
 function edit(id){
  const current=fresh();
  if(!isAdmin()||current.phase!=='ready')return;
  draft=id==='new'?{id:null,name:'',municipality:'',stateName:'',active:true}:current.rows.find(r=>r.id===id)||null;
  rerender();
 }
 async function save(form){
  const current=fresh();
  if(!isAdmin()||!draft||savePending||!database())return false;
  const f=new w.FormData(form),target=draft, patch={full_name:str(f.get('full_name')),
   municipality:str(f.get('municipality'))||null,state_name:str(f.get('state_name'))||null,active:f.get('active')==='on'};
  if(!patch.full_name||patch.full_name.length>220||String(patch.municipality||'').length>120||String(patch.state_name||'').length>100){
   notify('Revisa el nombre y la ubicación de la ficha.');return false;
  }
  savePending=true; const button=form.querySelector('button[type=submit]');if(button)button.disabled=true;
  try{
   const table=database().from('commercial_advisors');
   const write=target.id?table.update(patch).eq('organization_id',organizationId()).eq('id',target.id):table.insert(patch);
   const r=await write.select(fields).single();
   if(current!==fresh())return false;
   if(r?.error||!r?.data||target.id&&r.data.id!==target.id||!target.id&&r.data.profile_id)throw Error('No se pudo guardar la ficha.');
   adaptDirectory([r.data],organizationId());
   draft=null;notify('Ficha comercial guardada.','success');await load(true);return true;
  }catch(e){if(current===fresh())notify(e?.message||'No se pudo guardar la ficha.');return false;}
  finally{if(current===fresh()){savePending=false;if(button&&button.isConnected)button.disabled=false;}}
 }

 function values(kind){
  const p=captureFields[kind], m=mounts[kind];
  const current=fresh();
  if(!p||!m||m.key!==current.key)return {owner:'',locked:false};
  const locked=Boolean(m.record||m.origin||m.expectsOrigin);
  const chosen=current.rows.find(d=>d.id===str(byId(p.select)?.value)&&d.organizationId===organizationId()&&d.active);
  const owner=locked?str((m.record||m.origin)?.asesorId):isAdmin()?str(chosen?.profileId):str(actor()?.id);
  const canEditCollaborator=kind==='lead'&&Boolean(m.record)&&!m.origin&&
   advisor(actor()?.rol??actor()?.role)&&Boolean(owner)&&owner===str(actor()?.id)&&own(m.record,organizationId());
  return {owner,locked,canEditCollaborator,existing:m.record||m.origin};
 }
 function populateCollaborators(kind,{keep=false}={}){
  if(!flag())return false;
  const p=captureFields[kind],m=mounts[kind],sel=byId(p?.collab);
  if(!m||m.key!==fresh().key||!sel)return false;
  const {owner,locked,canEditCollaborator,existing}=values(kind), old=keep?(sel.value||''):'';
  const list=owner?collaborate(crm().colaboradores,owner,organizationId()):[];
  // Never rewrite a legacy collaborator on edit or conversion, even if inactive.
  const fixed=locked?str(existing?.colaboradorId):'';
  if(fixed&&!list.some(c=>str(c.id)===fixed))list.push({id:fixed,nombre:'Colaborador actual'});
  sel.innerHTML='<option value="">— Sin colaborador —</option>'+
   list.map(c=>'<option value="'+safe(c.id)+'">'+safe(c.nombre)+'</option>').join('');
  const editable=!locked||canEditCollaborator;
  sel.value=editable&&keep&&(!old||list.some(c=>str(c.id)===old))?old:fixed;
  sel.disabled=!editable||!owner;
  return true;
 }
 async function openReassignment(kind,record){
  const table=kind==='lead'?'leads':'clients';
  const key=actorKey(), id=str(record?.id), db=database();
  if(!isAdmin()||!id||!db||reassignDialog||typeof syncDiff!=='function'||typeof syncVersions==='undefined')return;
  if(syncFlight||syncDiff().length){notify('Guarda y sincroniza tus cambios pendientes antes de reasignar.');return;}
  const expected=syncVersions[table]?.[id];
  if(!expected){notify('Recarga el expediente para verificar su versión.');return;}
  const d=w.document.createElement('dialog');
  if(typeof d.showModal!=='function'){notify('Este navegador no puede abrir la reasignación.');return;}
  reassignDialog=d;d.className='card';
  d.style.cssText='width:min(460px,calc(100% - 28px));max-height:90vh;overflow:auto;color:var(--text-primary);background:var(--bg-card);border:1px solid var(--border);padding:18px';
  d.setAttribute('aria-labelledby','commercial-reassign-title');
  d.innerHTML='<form style="display:grid;gap:12px"><strong class="section-title" id="commercial-reassign-title">Reasignar expediente</strong>'+
   '<p>Cambia el responsable y los recordatorios. Si hay comisión pendiente, su atribución seguirá al nuevo responsable y colaborador. Los pagos confirmados quedan protegidos. Si editaste otros campos, cancela y guárdalos primero.</p>'+
   '<label class="form-label">Nuevo asesor <select class="form-select" name="advisor" required disabled><option value="">Cargando directorio…</option></select></label>'+
   '<label class="form-label">Colaborador <select class="form-select" name="collab" required><option value="">Elige una opción</option><option value="none">Sin colaborador</option></select></label>'+
   '<p role="status"></p><div><button type="button" class="btn">Cancelar</button> <button type="submit" class="btn btn-primary" disabled>Confirmar reasignación</button></div></form>';
  w.document.body.append(d);
  const form=d.querySelector('form'), a=form.elements.namedItem('advisor'),c=form.elements.namedItem('collab'),
   status=d.querySelector('[role=status]'),submit=d.querySelector('[type=submit]'),cancel=d.querySelector('[type=button]');
  let pending=false;const close=()=>{d.remove();if(reassignDialog===d)reassignDialog=null;};
  cancel.onclick=close;
  d.addEventListener('cancel',e=>{e.preventDefault();if(!pending)close();});
  d.showModal();
  if(fresh().phase!=='ready')await load(true);
  if(reassignDialog!==d||key!==actorKey())return;
  const current=fresh();
  if(current.phase!=='ready'){status.textContent='No se pudo consultar el directorio. Cierra e inténtalo de nuevo.';return;}
  const choices=current.rows.filter(r=>r.active&&(!r.profileId||crm().asesores?.some(p=>p.id===r.profileId&&p.activo!==false)));
  const options=(sel,items)=>sel.replaceChildren(...items.map(({id,label})=>new w.Option(label,id)));
  options(a,[{id:'',label:'Selecciona un asesor'},...choices.map(x=>({id:x.id,label:[x.name,x.municipality,x.stateName,!x.profileId?'Sin cuenta':''].filter(Boolean).join(' · ')}))]);
  a.disabled=false;
  a.onchange=()=>{
   const target=choices.find(x=>x.id===a.value);
   const linked=target?.profileId?collaborate(crm().colaboradores,target.profileId,organizationId()):[];
   options(c,[{id:'',label:'Elige una opción'},{id:'none',label:'Sin colaborador'},...linked.map(x=>({id:x.id,label:x.nombre}))]);
   submit.disabled=!target;
   status.textContent=target&&!target.profileId?'Los recordatorios quedarán visibles para administración.':'';
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   const target=choices.find(x=>x.id===a.value);
   if(pending||!target||!c.value||key!==actorKey()||!isAdmin())return;
   if(syncFlight||syncDiff().length||syncVersions[table]?.[id]!==expected){status.textContent='El expediente o la sincronización cambiaron. Cierra y recarga antes de reintentar.';return;}
   if(target.id===(record.asesorComercialId||record.asesorId)&&str(record.colaboradorId)===(c.value==='none'?'':c.value)){status.textContent='Selecciona un asesor o colaborador diferente.';return;}
   pending=true;cancel.disabled=true;submit.disabled=true;status.textContent='Guardando reasignación…';
   try{
    const result=await db.rpc('crm_reassign_commercial_record',{p_type:table,p_record:id,p_commercial_advisor:target.id,p_collaborator:c.value==='none'?null:c.value,p_expected:expected});
    if(result?.error)throw result.error;
    if(key!==actorKey()||reassignDialog!==d)return;
    if(!Array.isArray(result?.data)||!result.data.some(r=>r.table===table&&r.id===id&&r.updated_at)){
     status.textContent='No se pudo verificar el resultado. Recarga antes de volver a intentarlo.';cancel.disabled=false;return;
    }
    notify('Reasignación guardada. Actualizando el expediente…','success');
    // Keep the stale record out of the regular edit flow after a verified move.
    w.location.reload();
   }catch(err){
    if(key!==actorKey())return;
    status.textContent=err?.code==='PT409'?'El expediente cambió. Cierra y recarga antes de reintentar.':err?.code==='55000'&&/pago confirmado/i.test(err.message||'')?'Este expediente tiene un pago confirmado. Se conservó su atribución.':'No se confirmó la reasignación. Recarga antes de reintentar.';
    cancel.disabled=false;
   }
  };
 }
 function renderCapture(kind,keep=false){
  const m=mounts[kind],p=captureFields[kind],host=byId(p.host);
  if(!flag()||!host||!m||m.key!==fresh().key)return;
  const current=fresh(), selected=keep?str(byId(p.select)?.value):'';
  const {locked,existing}=values(kind);
  host.hidden=false;
  if(locked||!isAdmin()){
   const id=str(existing?.asesorId||(!locked&&actor()?.id));
   const recordName=existing?.asesorNombre||crm().asesores?.find(x=>str(x.id)===id)?.nombre||'Sin asesor verificado';
   host.innerHTML='<div class="form-helper">'+(locked?'Se conserva la asignación: ':'Asesor responsable: ')+safe(recordName)+'</div>';
   if(isAdmin()&&m.record){
    const button=w.document.createElement('button');button.type='button';button.className='btn';
    button.textContent='Reasignar expediente';button.onclick=()=>void openReassignment(kind,m.record);host.append(button);
   }
  }else{
   const list=current.rows.filter(d=>d.active);
   host.innerHTML='<label class="form-label" for="'+p.select+'">Asesor responsable <span>*</span></label>'+
   '<select class="form-select" required id="'+p.select+'" '+(current.phase!=='ready'?'disabled':'')+'>'+
   '<option value="">Selecciona un asesor</option>'+list.map(d=>'<option value="'+safe(d.id)+'">'+
   safe(d.name)+([d.municipality,d.stateName].filter(Boolean).length?
    ' · '+safe([d.municipality,d.stateName].filter(Boolean).join(', ')):'')+
   (d.profileId?'':' · Sin cuenta')+'</option>').join('')+'</select>'+
   '<div class="form-helper">'+safe(current.phase==='error'?'No se pudo consultar el directorio; no se usará una asignación automática.':
    current.phase==='loading'?'Consultando directorio…':'El asesor se elige al capturar; no se toma automáticamente de Vista Director.')+'</div>';
   const sel=byId(p.select);sel.value=list.some(d=>d.id===selected)?selected:'';
   sel.addEventListener('change',()=>{populateCollaborators(kind);if(kind==='client'){const c=byId(p.collab);c?.dispatchEvent(new w.Event('change'));if(typeof previewCalculo==='function')previewCalculo();}});
  }
  populateCollaborators(kind,{keep});
 }
 function mountCapture(kind,params={}){
  if(!flag()||!captureFields[kind])return;
  const current=fresh();
  mounts[kind]={key:current.key,...params};
  if(isAdmin()&&!params.record&&!params.origin&&!params.expectsOrigin)void load();
  renderCapture(kind);
 }
 function selection(kind,params={}){
  if(!flag())return null;
  const p=captureFields[kind], current=fresh();
  if(isAdmin()&&!params.record&&!params.origin&&!params.expectsOrigin&&current.phase!=='ready'){
   const err=fail('directory_unavailable','No se pudo verificar el directorio. No se aplicará una asignación automática.');
   notify(err.message);return err;
  }
  const r=resolveCapture({actor:actor(),organizationId:organizationId(),directory:current.rows,profiles:crm().asesores,
   collaborators:crm().colaboradores,selection:byId(p?.select)?.value,collaboratorId:byId(p?.collab)?.value,...params,editProspectCollaborator:kind==='lead'});
  if(!r.ok){notify(r.message);byId(p?.select)?.focus();}
  return r;
 }
 return {enabled:flag,renderWorkspace,tabs,edit,save,reload:()=>load(true),refreshAudit:()=>loadAudit(true),forget,mountCapture,populateCollaborators,selection,
   unlinkedForPerformance:()=>isAdmin()&&fresh().phase==='ready'?fresh().rows.filter(r=>!r.profileId).map(r=>({id:r.id,nombre:r.name,activo:r.active,sinCuenta:true})):[],
   selectedOwner:kind=>flag()?values(kind).owner:null};
}
return {resolveCapture,adaptDirectory,collaborate,install};
});
