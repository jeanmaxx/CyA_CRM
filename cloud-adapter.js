/* C&A CRM Suite — adaptador Supabase. La interfaz y reglas permanecen en index.html. */
let CA_ORG_ID = window.CA_CLOUD_CONFIG.organizationId;
const supabaseClient = window.supabase.createClient(
  window.CA_CLOUD_CONFIG.supabaseUrl,
  window.CA_CLOUD_CONFIG.supabasePublishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

const cloudDefaults = {
  configuracion: JSON.parse(JSON.stringify(store.configuracion || {})),
  servicios: SERVICIOS_DEFAULT.map(s => ({...s})),
};
let cloudReady = false;
let cloudCommercialStage2Enabled = false;
let cloudSyncTimer = null;
let cloudSyncRunning = false;
let cloudSyncPending = false;
let cloudLegacyAdvisors = [];
let cloudEntitlements = {plan_id:null,plan_name:'',seat_limit:null,modules:null,status:null};
const cloudPageModules = Object.freeze({
  dashboard:'dashboard',
  leads:'prospects',
  clientes:'clients',
  pipeline:'clients',
  contratos:'documents',
  plantillas:'documents',
  agenda:'agenda',
  finanzas:'finance',
  colaboradores:'collaborators',
});
const cloudTableModules = Object.freeze({
  leads:'prospects',
  clients:'clients',
  agenda_events:'agenda',
  collaborators:'collaborators',
  message_templates:'documents',
  contract_templates:'documents',
});
function cloudHasModule(moduleName){
  if(!moduleName || moduleName==='dashboard') return true;
  if(!Array.isArray(cloudEntitlements.modules)) return true;
  return cloudEntitlements.modules.includes(moduleName);
}
function cloudTableEnabled(table){
  return cloudHasModule(cloudTableModules[table] || null);
}
function cloudPageEnabled(page){
  return cloudHasModule(cloudPageModules[page] || null);
}
function cloudApplyModuleAccess(){
  document.querySelectorAll('.nav-item[data-page]').forEach(item=>{
    const page=item.getAttribute('data-page')||'';
    item.classList.toggle('cloud-module-disabled',!cloudPageEnabled(page));
    if(!cloudPageEnabled(page)) item.setAttribute('aria-disabled','true');
    else item.removeAttribute('aria-disabled');
  });
  if(!document.getElementById('cloud-module-access-style')){
    const style=document.createElement('style');
    style.id='cloud-module-access-style';
    style.textContent='.nav-item.cloud-module-disabled{display:none!important;}';
    document.head.appendChild(style);
  }
}
const cloudNavigateBase=navigate;
navigate=function(page,el){
  if(!cloudPageEnabled(page)){
    showToast('Este módulo no está incluido en el plan de tu organización.','warn');
    return;
  }
  return cloudNavigateBase.apply(this,arguments);
};
window.cloudHasModule=cloudHasModule;
window.cloudPageEnabled=cloudPageEnabled;
window.cloudApplyModuleAccess=cloudApplyModuleAccess;
const cloudKnownIds = {
  services: new Set(),
  collaborators: new Set(),
  leads: new Set(),
  clients: new Set(),
  agenda_events: new Set(),
  message_templates: new Set(),
};

function cloudIsUuid(value){
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');
}

function cloudCleanObject(value){
  return JSON.parse(JSON.stringify(value, (key, item) => item === undefined ? null : item));
}

function cloudDate(value){
  if(!value) return null;
  const match=String(value).match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function cloudTimestamp(value){
  if(!value) return new Date().toISOString();
  const date=new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

async function cloudSelect(table){
  const {data,error}=await supabaseClient.from(table).select('*');
  if(error) throw new Error(`${table}: ${error.message}`);
  return data || [];
}

const CLOUD_AVATAR_SIGNED_URL_TTL_SECONDS=86400;
const cloudAvatarRefreshInFlight=new Map();

async function cloudSignedAvatar(path){
  if(!path) return '';
  const {data,error}=await supabaseClient.storage.from('crm-avatars').createSignedUrl(path,CLOUD_AVATAR_SIGNED_URL_TTL_SECONDS);
  return error ? '' : (data?.signedUrl || '');
}

function cloudAvatarNormalizedUrl(value){
  try{return new URL(String(value||''),window.location.href).href;}catch(_){return String(value||'');}
}

function cloudAvatarFallback(img,advisor){
  if(!img)return;
  const parent=img.parentElement;
  if(!parent)return;
  const name=String(advisor?.nombre||img.getAttribute('alt')||'').replace(/^Foto de(?: perfil de)?\s*/i,'').trim();
  parent.textContent=typeof initials==='function'?initials(name||'?'):(name.slice(0,2).toUpperCase()||'?');
  parent.style.display='flex';
  parent.style.alignItems='center';
  parent.style.justifyContent='center';
}

async function cloudRefreshAdvisorAvatar(img,advisor){
  if(!img||!advisor?.fotoPath)return cloudAvatarFallback(img,advisor);
  if(img.dataset.cloudAvatarRefreshing==='1')return;
  const previousUrl=cloudAvatarNormalizedUrl(advisor.foto);
  const lastAttempt=Number(img.dataset.cloudAvatarRefreshAt||0);
  if(lastAttempt&&Date.now()-lastAttempt<5000)return cloudAvatarFallback(img,advisor);
  img.dataset.cloudAvatarRefreshing='1';
  img.dataset.cloudAvatarRefreshAt=String(Date.now());
  try{
    let request=cloudAvatarRefreshInFlight.get(advisor.fotoPath);
    if(!request){
      request=cloudSignedAvatar(advisor.fotoPath).finally(()=>cloudAvatarRefreshInFlight.delete(advisor.fotoPath));
      cloudAvatarRefreshInFlight.set(advisor.fotoPath,request);
    }
    const signedUrl=await request;
    if(!signedUrl)throw new Error('No se pudo renovar la URL firmada del avatar');
    advisor.foto=signedUrl;
    if(sesionActiva&&String(sesionActiva.id)===String(advisor.id))sesionActiva.foto=signedUrl;
    document.querySelectorAll('img').forEach(node=>{
      const nodeUrl=cloudAvatarNormalizedUrl(node.currentSrc||node.getAttribute('src')||node.src);
      if(nodeUrl===previousUrl){
        node.dataset.cloudAvatarRefreshing='0';
        node.dataset.cloudAvatarRefreshAt=String(Date.now());
        node.src=signedUrl;
      }
    });
  }catch(error){
    console.warn('No se pudo renovar el avatar',advisor?.id,error);
    cloudAvatarFallback(img,advisor);
  }finally{
    if(img?.dataset)img.dataset.cloudAvatarRefreshing='0';
  }
}

if(!window.__cyaCloudAvatarRefreshInstalled){
  window.__cyaCloudAvatarRefreshInstalled=true;
  document.addEventListener('error',event=>{
    const img=event.target;
    if(!(img instanceof HTMLImageElement))return;
    const failedUrl=cloudAvatarNormalizedUrl(img.currentSrc||img.getAttribute('src')||img.src);
    const advisor=(store.asesores||[]).find(item=>item?.foto&&cloudAvatarNormalizedUrl(item.foto)===failedUrl);
    if(advisor?.fotoPath)void cloudRefreshAdvisorAvatar(img,advisor);
  },true);
}

async function cloudLoadStore(){
  const [profiles,settings,services,collaborators,leads,clients,events,templates,contractTemplates]=await Promise.all([
    cloudSelect('profiles'),
    cloudSelect('app_settings'),
    cloudSelect('services'),
    cloudSelect('collaborators'),
    cloudSelect('leads'),
    cloudSelect('clients'),
    cloudSelect('agenda_events'),
    cloudSelect('message_templates'),
    cloudSelect('contract_templates'),
  ]);

  privateContractTemplate=contractTemplates.find(t=>t.version===CONTRACT_TEMPLATE_VERSION&&t.active)||null;
  privateContractUnknownTemplate=CA_ORG_ID===CONTRACT_CYA_ORG?contractTemplates.find(t=>
    t.organization_id===CA_ORG_ID&&t.version===CONTRACT_UNKNOWN_TEMPLATE_VERSION&&t.active)||null:null;
  const settingsPayload=cloudCleanObject(settings[0]?.payload || {});
  cloudLegacyAdvisors=(settingsPayload.__legacyAdvisors || []).map(a=>({...a,pin:''}));
  delete settingsPayload.__legacyAdvisors;

  let normalizedProfileNames=false;
  const cloudProfiles=await Promise.all(profiles.map(async p=>{
    const nombres=capitalizarNombre(p.given_names || String(p.full_name || '').trim().split(/\s+/)[0] || '');
    const apellidos=capitalizarNombre(p.surnames || String(p.full_name || '').trim().split(/\s+/).slice(1).join(' '));
    const nombre=[nombres,apellidos].filter(Boolean).join(' ') || capitalizarNombre(p.full_name);
    if(nombre!==String(p.full_name || '').trim() || nombres!==String(p.given_names || '').trim() || apellidos!==String(p.surnames || '').trim()) normalizedProfileNames=true;
    return {
      id:p.id,
      legacyId:p.legacy_id || '',
      nombre,nombres,apellidos,
      ciudad:p.city || '',
      rol:p.role === 'tech_admin' ? 'tech_admin' : p.role === 'admin' ? 'admin' : 'asesor',
      activo:p.active !== false,
      foto:await cloudSignedAvatar(p.photo_path),
      fotoPath:p.photo_path || '',
      email:p.email || '',
      fechaAlta:p.created_at,
      cloudUser:true,
    };
  }));

  const profileLegacyIds=new Set(cloudProfiles.flatMap(p=>[p.id,p.legacyId]).filter(Boolean));
  const legacyVisible=cloudLegacyAdvisors.filter(a=>!profileLegacyIds.has(a.id)).map(normalizarDatosAsesor);
  const advisorByLegacyId=new Map(cloudProfiles.filter(p=>p.legacyId).map(p=>[p.legacyId,p.id]));
  const resolvedAdvisorId=(advisorId,legacyAdvisorId)=>advisorId||advisorByLegacyId.get(legacyAdvisorId)||legacyAdvisorId||null;

  store={
    clientes:clients.map(r=>({
      ...cloudCleanObject(r.payload || {}),
      id:r.id,nombre:r.name,telefono:r.phone || '',curp:r.curp || '',
      servicio:r.service_id || '',etapa:r.stage,asesorId:resolvedAdvisorId(r.advisor_id,r.legacy_advisor_id),
      ...(r.commercial_advisor_id?{asesorComercialId:r.commercial_advisor_id}:{}),
      colaboradorId:r.collaborator_id || null,archivado:r.archived,descartado:r.discarded,
      fechaRegistro:(r.payload || {}).fechaRegistro || r.created_at,
      fechaCaptura:(r.payload || {}).fechaCaptura || r.created_at,
    })),
    leads:leads.map(r=>({
      ...cloudCleanObject(r.payload || {}),
      id:r.id,nombre:r.name,telefono:r.phone || '',curp:r.curp || '',
      servicio:r.service_id || '',estado:r.status,archivoTipo:r.archive_type || null,
      fechaCaptura:(r.payload || {}).fechaCaptura || r.created_at,
      fechaRecontacto:r.recontact_date || null,asesorId:resolvedAdvisorId(r.advisor_id,r.legacy_advisor_id),
      ...(r.commercial_advisor_id?{asesorComercialId:r.commercial_advisor_id}:{}),
      colaboradorId:r.collaborator_id || null,
    })),
    agenda:events.map(r=>({
      ...cloudCleanObject(r.payload || {}),
      id:r.id,titulo:r.title,tipo:r.event_type,fecha:r.event_date,
      hora:r.event_time ? String(r.event_time).slice(0,5) : '',completado:r.completed,
      clienteId:r.client_id || null,leadId:r.lead_id || null,
      asesorId:resolvedAdvisorId(r.advisor_id,r.legacy_advisor_id),
    })),
    servicios:(services.length ? services.map(r=>({...cloudCleanObject(r.payload || {}),id:r.id,nombre:r.id==='correccion_imss'?'Corrección ante IMSS':r.name,activo:r.active})) : cloudDefaults.servicios.map(s=>({...s}))),
    colaboradores:collaborators.map(r=>({...cloudCleanObject(r.payload || {}),id:r.id,nombre:r.name,activo:r.active,asesorId:resolvedAdvisorId(r.advisor_id,r.legacy_advisor_id)})),
    asesores:[...cloudProfiles,...legacyVisible],
    plantillas:(templates.length ? templates.map(r=>({...cloudCleanObject(r.payload || {}),id:r.id,nombre:r.name,tipo:r.template_type || (r.payload || {}).tipo || 'whatsapp'})) : PLANTILLAS_DEFAULT.map(p=>({...p}))),
    configuracion:{...cloudDefaults.configuracion,...settingsPayload},
  };

  cloudKnownIds.services=new Set(services.map(r=>r.id));
  cloudKnownIds.collaborators=new Set(collaborators.map(r=>r.id));
  cloudKnownIds.leads=new Set(leads.map(r=>r.id));
  cloudKnownIds.clients=new Set(clients.map(r=>r.id));
  cloudKnownIds.agenda_events=new Set(events.map(r=>r.id));
  cloudKnownIds.message_templates=new Set(templates.map(r=>r.id));

  return {needsSeed:!services.length || (cloudHasModule('documents')&&!templates.length),normalizedProfileNames};
}

function cloudServiceRows(){
  return (store.servicios || []).map(s=>({
    organization_id:CA_ORG_ID,id:s.id,name:s.nombre || s.id,active:s.activo !== false,
    payload:cloudCleanObject(s),
  }));
}

function cloudCollaboratorRows(){
  return (store.colaboradores || []).map(c=>({
    organization_id:CA_ORG_ID,id:c.id,name:c.nombre || c.id,active:c.activo !== false,
    advisor_id:cloudIsUuid(c.asesorId) ? c.asesorId : null,
    legacy_advisor_id:cloudIsUuid(c.asesorId) ? null : (c.asesorId || null),
    payload:cloudCleanObject(c),
  }));
}

function cloudLeadRows(){
  return (store.leads || []).map(l=>({
    organization_id:CA_ORG_ID,id:l.id,name:l.nombre || 'Sin nombre',phone:l.telefono || null,curp:l.curp || null,
    service_id:l.servicio || null,status:l.estado || 'semanas',archive_type:l.archivoTipo || null,
    recontact_date:cloudDate(l.fechaRecontacto),collaborator_id:l.colaboradorId || null,
    advisor_id:cloudIsUuid(l.asesorId) ? l.asesorId : null,
    legacy_advisor_id:cloudIsUuid(l.asesorId) ? null : (l.asesorId || null),
    payload:cloudCleanObject(l),created_at:cloudTimestamp(l.fechaInicio || l.fechaRegistro),
  }));
}

function cloudClientRows(){
  return (store.clientes || []).map(c=>({
    organization_id:CA_ORG_ID,id:c.id,name:c.nombre || 'Sin nombre',phone:c.telefono || null,curp:c.curp || null,
    service_id:c.servicio || null,stage:c.etapa || stagesFor(c.servicio)[0]?.id || 'inicio',
    archived:Boolean(c.archivado),discarded:Boolean(c.descartado),collaborator_id:c.colaboradorId || null,
    advisor_id:cloudIsUuid(c.asesorId) ? c.asesorId : null,
    legacy_advisor_id:cloudIsUuid(c.asesorId) ? null : (c.asesorId || null),
    payload:cloudCleanObject(c),created_at:cloudTimestamp(c.fechaCaptura||c.fechaRegistro),
  }));
}

function cloudEventRows(){
  return (store.agenda || []).map(e=>({
    organization_id:CA_ORG_ID,id:e.id,title:e.titulo || 'Evento',event_type:e.tipo || 'otro',
    event_date:cloudDate(e.fecha) || fechaISOLocal(new Date()),event_time:e.hora || null,completed:Boolean(e.completado),
    client_id:e.clienteId || null,lead_id:e.leadId || null,
    advisor_id:cloudIsUuid(e.asesorId) ? e.asesorId : null,
    legacy_advisor_id:cloudIsUuid(e.asesorId) ? null : (e.asesorId || null),
    payload:cloudCleanObject(e),
  }));
}

function cloudTemplateRows(){
  return (store.plantillas || PLANTILLAS_DEFAULT).map(p=>({
    organization_id:CA_ORG_ID,id:p.id,name:p.nombre || p.id,template_type:p.tipo || 'whatsapp',payload:cloudCleanObject(p),
  }));
}

async function cloudUpsertCollection(table,rows){
  const currentIds=new Set(rows.map(r=>r.id));
  const removed=[...(cloudKnownIds[table] || new Set())].filter(id=>!currentIds.has(id));
  if(rows.length){
    const {error}=await supabaseClient.from(table).upsert(rows,{onConflict:'organization_id,id'});
    if(error) throw new Error(`${table}: ${error.message}`);
  }
  return {table,currentIds,removed};
}

async function cloudDeleteRemovedCollection({table,currentIds,removed}){
  if(removed.length){
    const {error}=await supabaseClient.from(table).delete().eq('organization_id',CA_ORG_ID).in('id',removed);
    if(error) throw new Error(`${table} (eliminar): ${error.message}`);
  }
  cloudKnownIds[table]=currentIds;
}

async function cloudSyncProfiles(){
  const profiles=(store.asesores || []).filter(a=>cloudIsUuid(a.id) && isTechnicalAdmin());
  for(const a of profiles){
    const {error}=await supabaseClient.from('profiles').update({
      full_name:asesorNombreCompleto(a)||'Asesor',given_names:asesorNombres(a)||null,surnames:asesorApellidos(a)||null,
      city:a.ciudad || null,
    }).eq('id',a.id);
    if(error) throw new Error(`profiles: ${error.message}`);
  }
  cloudLegacyAdvisors=(store.asesores || []).filter(a=>!cloudIsUuid(a.id)).map(a=>({...cloudCleanObject(a),pin:''}));
}

async function cloudSyncNow(options={}){
  if(!cloudReady) return false;
  if(cloudSyncRunning){
    cloudSyncPending=true;
    if(!options.throwOnError) return true;
    while(cloudSyncRunning) await new Promise(resolve=>setTimeout(resolve,60));
    return cloudSyncNow(options);
  }
  cloudSyncRunning=true;
  try{
    await cloudSyncProfiles();
    // Primero se guardan todos los registros nuevos o modificados y solamente
    // después se ejecutan las eliminaciones. Así una conversión nunca elimina
    // el prospecto en la nube antes de haber guardado el nuevo cliente.
    const pendingDeletes=[];
    if(cloudTableEnabled('collaborators')) pendingDeletes.push(await cloudUpsertCollection('collaborators',cloudCollaboratorRows()));
    if(cloudTableEnabled('leads')) pendingDeletes.push(await cloudUpsertCollection('leads',cloudLeadRows()));
    if(cloudTableEnabled('clients')) pendingDeletes.push(await cloudUpsertCollection('clients',cloudClientRows()));
    if(cloudTableEnabled('agenda_events')) pendingDeletes.push(await cloudUpsertCollection('agenda_events',cloudEventRows()));
    if(cloudTableEnabled('message_templates')) pendingDeletes.push(await cloudUpsertCollection('message_templates',cloudTemplateRows()));
    if(isTechnicalAdmin()){
      pendingDeletes.push(await cloudUpsertCollection('services',cloudServiceRows()));
      const settingsPayload={...cloudCleanObject(store.configuracion || {}),__legacyAdvisors:cloudLegacyAdvisors};
      const {error}=await supabaseClient.from('app_settings').upsert({organization_id:CA_ORG_ID,payload:settingsPayload},{onConflict:'organization_id'});
      if(error) throw new Error(`app_settings: ${error.message}`);
    }
    for(const pendingDelete of pendingDeletes) await cloudDeleteRemovedCollection(pendingDelete);
    return true;
  }catch(error){
    console.error('Error al guardar en Supabase',error);
    showToast('No se pudo sincronizar: '+error.message,'warn');
    if(options.throwOnError) throw error;
    return false;
  }finally{
    cloudSyncRunning=false;
    if(cloudSyncPending){ cloudSyncPending=false; await cloudSyncNow(options); }
  }
}

function cloudQueueSync(){
  if(!cloudReady) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer=setTimeout(cloudSyncNow,250);
}

function cloudRepairOperationalOwnership(){
  let changed=false;
  for(const event of (store.agenda||[])){
    if(event.asesorId) continue;
    const client=event.clienteId?(store.clientes||[]).find(c=>c.id===event.clienteId):null;
    const lead=event.leadId?(store.leads||[]).find(l=>l.id===event.leadId):null;
    const ownerId=client?.asesorId||lead?.asesorId||null;
    if(ownerId){event.asesorId=ownerId;changed=true;}
  }
  for(const client of (store.clientes||[])){
    const agendaBefore=JSON.stringify(store.agenda);
    sincronizarCitaAfore(client);
    if(agendaBefore!==JSON.stringify(store.agenda))changed=true;
    if(!(window.CyaClientFinancialRecord?.enabled()&&window.CyaClientFinancialRecord.paid(client))&&conciliarComisionCompartida(client)) changed=true;
    if(!client.archivado&&!client.descartado&&comisionEfectiva(client)>0&&!String(client.estadoPago||'').trim()){
      client.estadoPago='Pendiente';
      changed=true;
    }
    if(client.servicio==='retiro_desempleo'&&client.contratoFirmado===true){
      const etapas=stagesFor(client.servicio);
      const indiceActual=etapas.findIndex(s=>s.id===client.etapa);
      const indiceFirma=etapas.findIndex(s=>s.id==='contrato_firmado');
      if(indiceActual>=0&&indiceFirma>=0&&indiceActual<indiceFirma){
        client.etapa='contrato_firmado';
        addHist(client,'etapa','Etapa conciliada automáticamente con el contrato firmado');
        changed=true;
      }
    }
    if(client.servicio!=='retiro_desempleo'||client.contratoFirmado!==true) continue;
    const before=(store.agenda||[]).length;
    agendarRecordatorio45(client);
    if((store.agenda||[]).length>before) changed=true;
  }
  return changed;
}

saveStore=function(){ cloudQueueSync(); };
supaGuardarCliente=async function(){ return cloudSyncNow({throwOnError:true}); };

function cloudSetLoginLoading(loading,text){
  const button=document.querySelector('#login-pin-wrap .btn-primary');
  if(button){ button.disabled=loading; button.textContent=loading?(text || 'Cargando...'):'Ingresar'; }
}

function cloudPrepareLogin(){
  const screen=document.getElementById('login-screen');
  const main=document.querySelector('.main');
  const sidebar=document.getElementById('main-sidebar');
  if(screen) screen.style.display='flex';
  if(main) main.style.display='none';
  if(sidebar) sidebar.style.display='none';
  const grid=document.getElementById('login-user-grid'); if(grid) grid.style.display='none';
  const wrap=document.getElementById('login-pin-wrap'); if(wrap) wrap.style.display='block';
  const generalSub=document.querySelector('.login-sub');
  if(generalSub){
    generalSub.style.display='block';
    const requestedTenant=String(window.CA_CLOUD_CONFIG?.tenantSlug||'').trim();
    const route=window.CA_CLOUD_CONFIG?.tenantRoute||null;
    const publicBrand=window.CA_TENANT_PUBLIC_BRAND;
    generalSub.textContent=requestedTenant||route?.source==='app-root'?`${publicBrand?.companyName||'ALVA CRM'} — Acceso seguro`:'Casillas & Asociados — Acceso seguro';
  }
  const title=document.getElementById('login-pin-title'); if(title) title.textContent='Bienvenido';
  const sub=document.getElementById('login-pin-sub'); if(sub) sub.textContent='Ingresa tu correo y contraseña';
  const req=document.getElementById('pwd-requisitos'); if(req) req.style.display='none';
  let email=document.getElementById('login-email-input');
  if(!email){
    email=document.createElement('input');
    email.id='login-email-input';email.type='email';email.className='form-input';email.placeholder='Correo electrónico';
    email.autocomplete='username';email.style.marginBottom='8px';
    const password=document.getElementById('login-password-input');
    password?.parentElement?.parentElement?.insertBefore(email,password.parentElement);
  }
  const password=document.getElementById('login-password-input');
  if(password){ password.value='';password.autocomplete='current-password';password.onkeydown=e=>{if(e.key==='Enter') cloudLogin();}; }
  const primary=document.querySelector('#login-pin-wrap .btn-primary'); if(primary) primary.onclick=cloudLogin;
  const back=wrap?.querySelector('.btn:not(.btn-primary)'); if(back) back.style.display='none';
  const error=document.getElementById('pin-login-error'); if(error) error.textContent='';
  cloudSetLoginLoading(false);
  setTimeout(()=>email?.focus(),100);
}

async function cloudLogin(){
  const email=(document.getElementById('login-email-input')?.value || '').trim();
  const password=document.getElementById('login-password-input')?.value || '';
  const errorBox=document.getElementById('pin-login-error'); if(errorBox) errorBox.textContent='';
  if(!email || !password){ if(errorBox) errorBox.textContent='Ingresa correo y contraseña'; return; }
  cloudSetLoginLoading(true,'Verificando...');
  const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
  if(error){
    cloudSetLoginLoading(false);
    if(errorBox) errorBox.textContent='Correo o contraseña incorrectos';
    return;
  }
  await cloudEnterSession(data.session);
}

async function cloudEnterSession(session){
  cloudSetLoginLoading(true,'Cargando información...');
  try{
    const {data:tenantAccess,error:tenantAccessError}=await supabaseClient.rpc('get_my_tenant_access');
    if(tenantAccessError) throw new Error('No se pudo validar el estado de la cuenta');
    const access=Array.isArray(tenantAccess)?tenantAccess[0]:tenantAccess;
    if(!access) throw new Error('Tu cuenta no está vinculada a una organización activa');
    if(access.allowed===false){
      const reason=String(access.suspension_reason||'').trim();
      const label=String(access.status||'suspendida')==='cancelled'?'cancelada':'suspendida';
      throw new Error(`El acceso de ${access.organization_name||'tu organización'} está ${label}.${reason?' Motivo: '+reason:''} Contacta a ALVA Soluciones Digitales.`);
    }
    if(access.organization_id) CA_ORG_ID=String(access.organization_id);
    const {data:entitlementRows,error:entitlementError}=await supabaseClient.rpc('get_my_tenant_entitlements');
    if(entitlementError) throw new Error('No se pudieron validar los módulos contratados');
    const entitlement=Array.isArray(entitlementRows)?entitlementRows[0]:entitlementRows;
    if(!entitlement) throw new Error('No se encontró la configuración del plan de esta organización');
    cloudEntitlements={
      plan_id:entitlement.plan_id||null,
      plan_name:entitlement.plan_name||'',
      seat_limit:entitlement.seat_limit??null,
      modules:Array.isArray(entitlement.modules)?entitlement.modules:[],
      status:entitlement.status||access.status||null,
    };
    window.CA_TENANT_ENTITLEMENTS=cloudEntitlements;
    const requestedTenant=String(window.CA_CLOUD_CONFIG?.tenantSlug||'').trim();
    const tenantRoute=window.CA_CLOUD_CONFIG?.tenantRoute||null;
    const {data:tenantOrg,error:tenantOrgError}=await supabaseClient.from('organizations').select('slug,name').eq('id',CA_ORG_ID).maybeSingle();
    if(tenantOrgError) throw new Error('No se pudo validar el enlace de acceso');
    const authenticatedSlug=String(tenantOrg?.slug||'').trim().toLowerCase();
    if(requestedTenant&&authenticatedSlug&&authenticatedSlug!==requestedTenant){
      throw new Error('Estas credenciales no corresponden a la organización de este enlace. Verifica la liga de acceso o usa la dirección general del CRM.');
    }
    if(authenticatedSlug&&tenantRoute&&['app-root','query'].includes(String(tenantRoute.source||''))){
      const canonical='/app/'+authenticatedSlug+'/';
      if(window.location.pathname!==canonical)window.history.replaceState({},'',canonical);
    }
    cloudCommercialStage2Enabled=false;
    if(authenticatedSlug==='casillas-asociados'){
      try{
        const flag=await supabaseClient.rpc('crm_commercial_stage2_enabled');
        cloudCommercialStage2Enabled=!flag.error&&flag.data===true;
      }catch(_){ /* Continue with the legacy workflow. */ }
    }
    const loadState=await cloudLoadStore();
    const profile=store.asesores.find(a=>a.id===session.user.id);
    if(!profile || profile.activo===false) throw new Error('El perfil no está activo');
    sesionActiva={...profile,email:session.user.email};
    cloudReady=true;
    syncInitialize(session.user.id);
    window.CyaContractStage6?.configure(authenticatedSlug);
    if(authenticatedSlug==='casillas-asociados'){
      await Promise.all([window.CyaHistoricalContracts?.load(),window.CyaClientFinancialRecord?.load()]);
    }
    const repairedOperationalData=cloudRepairOperationalOwnership();
    if((isAdmin()&&(loadState?.needsSeed||loadState?.normalizedProfileNames))||repairedOperationalData) await cloudSyncNow();
    const screen=document.getElementById('login-screen'); if(screen) screen.style.display='none';
    const main=document.querySelector('.main'); if(main) main.style.display='flex';
    const sidebar=document.getElementById('main-sidebar'); if(sidebar) sidebar.style.display='flex';
    currentPage='dashboard';
    actualizarSidebarSesion();updateRolUI();aplicarOrdenSidebar();cloudApplyModuleAccess();procesarRecontactosLeads();
    navigate('dashboard',document.querySelector('[data-page="dashboard"]'));
    window.cyaAdvertisingCheckPilot?.();
    iniciarRecordatorioEventos();initSidebarState();
  }catch(error){
    console.error(error);
    await supabaseClient.auth.signOut();
    cloudReady=false;
    cloudPrepareLogin();
    const errorBox=document.getElementById('pin-login-error'); if(errorBox) errorBox.textContent='No se pudo cargar el CRM: '+error.message;
  }finally{ cloudSetLoginLoading(false); }
}

mostrarLogin=cloudPrepareLogin;
verificarLoginPin=cloudLogin;
volverLoginGrid=cloudPrepareLogin;
cerrarSesion=async function(){
  cloudCommercialStage2Enabled=false;
  window.CyaCommercialDirectory?.forget();
  window.CyaHistoricalContracts?.clear();
  window.CyaClientFinancialRecord?.clear();
  window.CyaContractStage6?.clear();
  window.cyaAdvertisingForget?.();
  cloudReady=false;
  await supabaseClient.auth.signOut();
  CA_ORG_ID=window.CA_CLOUD_CONFIG.organizationId;
  cloudEntitlements={plan_id:null,plan_name:'',seat_limit:null,modules:null,status:null};
  window.CA_TENANT_ENTITLEMENTS=cloudEntitlements;
  sesionActiva=null;privateContractTemplate=null;privateContractUnknownTemplate=null;wordContractCurrent=null;
  store={clientes:[],servicios:[],agenda:[],asesores:[],colaboradores:[],leads:[],configuracion:{...cloudDefaults.configuracion}};
  cloudPrepareLogin();
};

guardarPinAdmin=async function(){
  const nuevo=document.getElementById('pin-nuevo')?.value || '';
  const confirmar=document.getElementById('pin-confirmar')?.value || '';
  const errorBox=document.getElementById('pin-config-error');
  if(!passwordValida(nuevo)){ if(errorBox){errorBox.textContent='Debe incluir 8 caracteres, mayúscula, minúscula, número y símbolo';errorBox.style.display='block';} return; }
  if(nuevo!==confirmar){ if(errorBox){errorBox.textContent='Las contraseñas no coinciden';errorBox.style.display='block';} return; }
  const {error}=await supabaseClient.auth.updateUser({password:nuevo});
  if(error){ if(errorBox){errorBox.textContent=error.message;errorBox.style.display='block';} return; }
  if(errorBox) errorBox.style.display='none';
  document.getElementById('pin-nuevo').value='';document.getElementById('pin-confirmar').value='';
  closePopup('popup-pin-config');showToast('Contraseña actualizada','success');
};

async function cloudInvokeAdvisor(body){
  const {data,error}=await supabaseClient.functions.invoke('manage-advisor',{body});
  if(error) throw new Error(data?.error || error.message || 'No se pudo ejecutar la gestión de asesores');
  if(data?.error) throw new Error(data.error);
  return data;
}

guardarAsesor=async function(){
  if(!isTechnicalAdmin() && !(technicalBootstrapMode&&canBootstrapTechnicalAdmin())) return showToast('Acceso reservado al administrador técnico','warn');
  const nombres=capitalizarNombre(getVal('as-nombres'));
  const apellidos=capitalizarNombre(getVal('as-apellidos'));
  const nombre=[nombres,apellidos].filter(Boolean).join(' ');
  const email=(getVal('as-email') || '').trim().toLowerCase();
  const password=getVal('as-pin');
  const password2=getVal('as-pin2');
  if(!nombres || !apellidos || !email){showToast('Nombres, apellidos y correo son obligatorios','warn');return;}
  if(!/^\S+@\S+\.\S+$/.test(email)){showToast('Ingresa un correo válido','warn');return;}
  const anterior=editingAsesorId?store.asesores.find(a=>a.id===editingAsesorId):null;
  const creandoCuenta=!anterior || !cloudIsUuid(anterior.id);
  if(creandoCuenta&&!password){showToast('Crea una contraseña temporal para el asesor','warn');return;}
  if(password&&!passwordValida(password)){showToast('La contraseña no cumple todos los requisitos','warn');return;}
  if(password&&password!==password2){showToast('Las contraseñas no coinciden','warn');return;}
  try{
    const result=await cloudInvokeAdvisor({
      action:technicalBootstrapMode?'bootstrap':'upsert',
      id:anterior&&cloudIsUuid(anterior.id)?anterior.id:null,
      legacyId:anterior&&!cloudIsUuid(anterior.id)?anterior.id:(anterior?.legacyId || null),
      fullName:nombre,email,password,city:getVal('as-ciudad'),
      role:technicalBootstrapMode?'tech_admin':getVal('as-rol')==='tech_admin'?'tech_admin':getVal('as-rol')==='admin'?'admin':'advisor',
      active:getVal('as-activo')!=='false',
    });
    const userId=result.userId;
    let adAccessWarning=false;
    if(getVal('as-rol')==='asesor'&&!technicalBootstrapMode){
      try{await window.CyaAdvertisingWorkspaceBridge?.saveAdvisorFlags(userId);}catch(_){adAccessWarning=true;}
    }
    let foto=anterior?.foto || '';
    let fotoPath=anterior?.fotoPath || '';
    if(asesorFotoTemp&&!technicalBootstrapMode){
      fotoPath=`${CA_ORG_ID}/${userId}/avatar.jpg`;
      await cloudUploadDataUrl('crm-avatars',fotoPath,asesorFotoTemp);
      const {error}=await supabaseClient.from('profiles').update({photo_path:fotoPath}).eq('id',userId);
      if(error) throw error;
      foto=await cloudSignedAvatar(fotoPath);
    }
    const asesor={
      id:userId,legacyId:anterior&&!cloudIsUuid(anterior.id)?anterior.id:(anterior?.legacyId || ''),
      nombre,nombres,apellidos,ciudad:getVal('as-ciudad'),email:result.email || email,
      rol:technicalBootstrapMode?'tech_admin':getVal('as-rol')==='tech_admin'?'tech_admin':getVal('as-rol')==='admin'?'admin':'asesor',activo:technicalBootstrapMode||getVal('as-activo')!=='false',
      foto,fotoPath,fechaAlta:anterior?.fechaAlta || new Date().toISOString(),cloudUser:true,
    };
    if(anterior){
      const oldId=anterior.id;
      for(const collection of [store.clientes,store.leads,store.agenda,store.colaboradores]){
        for(const item of (collection || [])) if(item.asesorId===oldId) item.asesorId=userId;
      }
      const index=store.asesores.findIndex(a=>a.id===oldId);if(index>=0) store.asesores[index]=asesor;
    }else store.asesores.push(asesor);
    if(sesionActiva?.id===userId){sesionActiva={...asesor};actualizarSidebarSesion();}
    await cloudSyncNow({throwOnError:true});
    closeModal('modal-asesor');technicalBootstrapMode=false;renderPage(isTechnicalAdmin()?'asesores':'cuenta');showToast(adAccessWarning?'Se guardó la cuenta, pero no los permisos de publicidad. Revisa la ficha.':anterior?'Asesor actualizado':'Asesor creado',adAccessWarning?'warn':'success');
  }catch(error){console.error(error);showToast('No se pudo guardar el asesor: '+error.message,'warn');}
};

eliminarAsesor=async function(){
  if(!isTechnicalAdmin()) return showToast('Acceso reservado al administrador técnico','warn');
  const asesor=store.asesores.find(a=>a.id===editingAsesorId);
  if(!asesor) return;
  if(asesor.id===sesionActiva?.id){showToast('No puedes eliminar tu propia cuenta','warn');return;}
  if(!confirm('¿Eliminar este asesor? Sus clientes quedarán sin asesor asignado.')) return;
  try{
    if(cloudIsUuid(asesor.id)) await cloudInvokeAdvisor({action:'delete',id:asesor.id});
    store.asesores=store.asesores.filter(a=>a.id!==asesor.id);
    for(const collection of [store.clientes,store.leads,store.agenda,store.colaboradores]){
      for(const item of (collection || [])) if(item.asesorId===asesor.id) item.asesorId=null;
    }
    await cloudSyncNow({throwOnError:true});
    closeModal('modal-asesor');technicalBootstrapMode=false;renderPage(isTechnicalAdmin()?'asesores':'cuenta');showToast('Asesor eliminado','info');
  }catch(error){console.error(error);showToast('No se pudo eliminar el asesor: '+error.message,'warn');}
};

async function cloudSha256(text){
  try{
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
  }catch(_){ return null; }
}

async function cloudUploadDataUrl(bucket,path,dataUrl){
  if(!String(dataUrl || '').startsWith('data:image/')) return null;
  const blob=await (await fetch(dataUrl)).blob();
  const {error}=await supabaseClient.storage.from(bucket).upload(path,blob,{upsert:true,contentType:blob.type || 'image/png'});
  if(error) throw error;
  return path;
}

guardarLogo=async function(){
  if(!logoTempBase64){closeModal('modal-logo');return;}
  try{
    const logoPath=`${CA_ORG_ID}/logo.png`;
    await cloudUploadDataUrl('crm-branding',logoPath,logoTempBase64);
    const {data}=supabaseClient.storage.from('crm-branding').getPublicUrl(logoPath);
    store.configuracion.logo_empresa=data.publicUrl+`?v=${Date.now()}`;
    await cloudSyncNow({throwOnError:true});
    actualizarLogoSidebar();closeModal('modal-logo');logoTempBase64='';showToast('Logo guardado','success');
  }catch(error){console.error(error);showToast('No se pudo guardar el logo: '+error.message,'warn');}
};

quitarLogo=async function(){
  store.configuracion.logo_empresa='';logoTempBase64='';
  try{await cloudSyncNow({throwOnError:true});actualizarLogoSidebar();closeModal('modal-logo');showToast('Logo eliminado','info');}
  catch(error){showToast('No se pudo actualizar el logo: '+error.message,'warn');}
};

toggleTheme=function(){
  const current=document.documentElement.getAttribute('data-theme');
  const next=current==='dark'?'light':'dark';
  localStorage.setItem('ca_crm_theme',next);applyTheme(next);
  if(isAdmin()){store.configuracion.tema=next;saveStore();}
  destroyCharts();if(currentPage==='dashboard') setTimeout(initCharts,50);
};

async function cloudImportBackup(data,sourceFilename,rawText){
  if(!isAdmin()) throw new Error('Solo un administrador puede importar el respaldo');
  if(!data || !Array.isArray(data.clientes) || !Array.isArray(data.leads || [])) throw new Error('El archivo no tiene el formato esperado');
  if((store.clientes || []).length || (store.leads || []).length) throw new Error('La nube ya contiene registros. La importación inicial fue bloqueada para evitar duplicados.');

  const {data:{user}}=await supabaseClient.auth.getUser();
  const hash=await cloudSha256(rawText);
  const {error:backupError}=await supabaseClient.from('legacy_imports').insert({
    organization_id:CA_ORG_ID,imported_by:user.id,source_filename:sourceFilename,sha256:hash,payload:data,
  });
  if(backupError) throw new Error('No se pudo preservar el respaldo original: '+backupError.message);

  const legacyAdvisors=(data.asesores || []).map(a=>({...cloudCleanObject(a),pin:''}));
  const legacyAdmin=legacyAdvisors.find(a=>a.rol==='admin') || legacyAdvisors[0] || null;
  const currentProfile=store.asesores.find(a=>a.id===user.id);
  if(legacyAdmin){
    const update={legacy_id:legacyAdmin.id || null,full_name:legacyAdmin.nombre || currentProfile.nombre,city:legacyAdmin.ciudad || currentProfile.ciudad || null};
    if(legacyAdmin.foto){
      const extension=legacyAdmin.foto.includes('image/png')?'png':'jpg';
      const avatarPath=`${CA_ORG_ID}/${user.id}/avatar.${extension}`;
      await cloudUploadDataUrl('crm-avatars',avatarPath,legacyAdmin.foto);
      update.photo_path=avatarPath;
    }
    const {error}=await supabaseClient.from('profiles').update(update).eq('id',user.id);
    if(error) throw new Error('No se pudo vincular el administrador: '+error.message);
  }

  const adminLegacyId=legacyAdmin?.id || null;
  const mapAdvisor=id=>id && id===adminLegacyId ? user.id : id;
  const sanitizeRecord=record=>({...cloudCleanObject(record),asesorId:mapAdvisor(record.asesorId)});
  const importedConfig={...cloudDefaults.configuracion,...cloudCleanObject(data.configuracion || {})};
  delete importedConfig.pin_admin;

  if(importedConfig.logo_empresa){
    const extension=importedConfig.logo_empresa.includes('image/svg')?'svg':importedConfig.logo_empresa.includes('image/jpeg')?'jpg':'png';
    const logoPath=`${CA_ORG_ID}/logo.${extension}`;
    await cloudUploadDataUrl('crm-branding',logoPath,importedConfig.logo_empresa);
    const {data:publicLogo}=supabaseClient.storage.from('crm-branding').getPublicUrl(logoPath);
    if(publicLogo?.publicUrl) importedConfig.logo_empresa=publicLogo.publicUrl;
  }

  cloudLegacyAdvisors=legacyAdvisors.filter(a=>a.id!==adminLegacyId);
  store.configuracion=importedConfig;
  store.servicios=(data.servicios || cloudDefaults.servicios).map(s=>cloudCleanObject(s));
  store.colaboradores=(data.colaboradores || []).map(sanitizeRecord);
  store.leads=(data.leads || []).map(sanitizeRecord);
  store.clientes=(data.clientes || []).map(sanitizeRecord);
  store.agenda=(data.agenda || []).map(sanitizeRecord);
  store.plantillas=(data.plantillas || PLANTILLAS_DEFAULT).map(p=>cloudCleanObject(p));
  store.asesores=[{...currentProfile,id:user.id,legacyId:adminLegacyId,nombre:legacyAdmin?.nombre || currentProfile.nombre,ciudad:legacyAdmin?.ciudad || currentProfile.ciudad,rol:'admin',activo:true},...cloudLegacyAdvisors];

  await cloudSyncNow({throwOnError:true});
  await cloudLoadStore();
  sesionActiva=store.asesores.find(a=>a.id===user.id);
}

procesarImport=function(input){
  const file=input.files?.[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=async event=>{
    try{
      const raw=String(event.target.result || '');
      const data=JSON.parse(raw);
      const mensaje=`¿Importar ${data.clientes?.length || 0} clientes, ${data.leads?.length || 0} prospectos y ${data.agenda?.length || 0} eventos a Supabase?`;
      if(!confirm(mensaje)){ input.value=''; return; }
      showToast('Importando respaldo; no cierres esta ventana...','info');
      await cloudImportBackup(data,file.name,raw);
      showToast('Respaldo importado correctamente','success');
      renderPage('dashboard');actualizarSidebarSesion();
    }catch(error){
      console.error(error);showToast('Importación detenida: '+error.message,'warn');
    }finally{ input.value=''; }
  };
  reader.readAsText(file);
};

async function initCloudApp(){
  loadNavOrder();
  applyTheme(localStorage.getItem('ca_crm_theme') || 'dark');
  const {data:{session},error}=await supabaseClient.auth.getSession();
  if(error) console.error(error);
  if(session) await cloudEnterSession(session);
  else cloudPrepareLogin();
}

window.addEventListener('beforeunload',()=>{ if(cloudReady) cloudQueueSync(); });
