/* Expediente híbrido de clientes, etapa 3. No cambia reglas de negocio. */
(function(){
'use strict';
if(window.__cyaHybridClientInstalled)return;
window.__cyaHybridClientInstalled=true;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const field=(v,empty='Pendiente')=>String(v??'').trim()||empty;
const items=[
['contratos','Contratos','▤','pd-contratos'],['identidad','Identidad y contacto','♙','pd-contacto'],
['previsional','Información previsional','▣','pd-datos'],['afore','AFORE','▦','pd-cita-afore'],
['banco','Banco','▥','pd-datos'],['finanzas','Finanzas','▤','pd-finanzas'],
['comisiones','Comisiones','♧',null],['notas','Notas','▧',null],['historial','Historial','◷','pd-historial']
];
const getClient=()=>typeof store==='undefined'?null:(store.clientes||[]).find(c=>String(c.id)===String(typeof perfilClienteActivo==='undefined'?'':perfilClienteActivo));
const getAdvisor=c=>typeof store==='undefined'?null:(store.asesores||[]).find(a=>String(a.id)===String(c.asesorId));
const getCollaborator=c=>typeof store==='undefined'?null:(store.colaboradores||[]).find(a=>String(a.id)===String(c.colaboradorId));

const canAccessClient=c=>{
 if(!c)return false;
 if(typeof sesionActiva==='undefined')return true; // isolated regression harnesses
 if(!sesionActiva?.id)return false;
 if(typeof isAdmin==='function'&&isAdmin())return true;
 return String(c.asesorId||'')===String(sesionActiva.id);
};

const signed=c=>c.contratoFirmado===true||c.etapasOperativasV2?.firmado?.done===true||['contrato_firmado','dado_alta','afore_actualizada','solicitud_realizada','deposito_recibido','honorarios_recibidos','concluido'].includes(c.etapa);
const order=c=>signed(c)?[...items.slice(1,6),items[6],items[0],items[7],items[8]]:items;
const format=d=>{if(!d)return 'Por confirmar';const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));return m?m[3]+'/'+m[2]+'/'+m[1]:String(d)};
const plusBusiness=(d)=>{
 const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d||''));if(!m)return '';
 let x=new Date(Date.UTC(+m[1],+m[2]-1,+m[3])),n=0;
 while(n<2){x.setUTCDate(x.getUTCDate()+1);if(x.getUTCDay()!==0&&x.getUTCDay()!==6)n++;}
 return x.toISOString().slice(0,10);
};
const summary=(c,id)=>{
 switch(id){
 case 'contratos':return 'Documentos y firmas';
 case 'identidad':return 'Datos personales';
 case 'previsional':return 'NSS · IMSS · Semanas';
 case 'afore':return field(c.afore,'AFORE')+' · Citas y trámites';
 case 'banco':return 'Cuenta y CLABE';
 case 'finanzas':return 'Retiros y cobros';
 case 'comisiones':return 'Asesor y colaborador';
 case 'notas':return 'Seguimiento y pendientes';
 case 'historial':return 'Movimientos registrados';
 }return '';
};
// Read-only header for the next operational step. The milestone engine remains
// canonical; Agenda and its existing SLA may add an urgency color and a link.
// Never manufacture a priority or overwrite dates, stages or financial fields.
const NEXT_LABELS={contrato:'Contrato',firmas:'Firmas',firmado:'Firmado',alta:'Alta',app:'AFORE móvil',banco_n4:'Banco N4',cita:'Cita AFORE',documentos:'Documentos',expediente:'Expediente actualizado',solicitud:'Solicitud',deposito:'Depósito',honorarios:'Honorarios'};
const STEP_EVENT_RULES={contrato:['flujo_generar_contrato'],firmas:['flujo_enviar_firma'],firmado:['flujo_confirmar_firma'],alta:['flujo_confirmar_alta'],app:['flujo_afore_movil'],banco_n4:['flujo_banco_n4'],cita:['cita_afore'],documentos:['flujo_documentos'],expediente:['flujo_expediente'],solicitud:['flujo_solicitud'],deposito:['flujo_deposito'],honorarios:['flujo_honorarios']};
const clientNextAction=c=>{
 const stages=c.servicio==='retiro_desempleo'?window.__cyaClientActivitiesV2?.statuses?.(c)||[]:[];
 const next=stages.find(st=>st.state==='future')||stages.find(st=>st.state==='skipped');
 const pending=(typeof store!=='undefined'&&Array.isArray(store.agenda)?store.agenda:[])
  .filter(ev=>String(ev.clienteId||'')===String(c.id)&&!ev.completado&&!ev.cancelarRecordatorio&&ev.fecha)
  .sort((a,b)=>String(a.fecha||'')+' '+String(a.hora||'23:59')>String(b.fecha||'')+' '+String(b.hora||'23:59')?1:-1);
 const matched=next?pending.find(ev=>(STEP_EVENT_RULES[next.id]||[]).includes(ev.regla)):null;
 const event=matched||pending[0]||null;
 const label=matched||!event?next?NEXT_LABELS[next.id]||next.short:'Sin acción pendiente'
  :String(event.titulo||'Seguimiento').trim();
 let tone='neutral',priorityText=event?'Pendiente en Agenda':'Sin prioridad registrada';
 if(event){
  let sla=null;
  if(typeof agendaPrioritariaDashboard==='function'){
   try{sla=agendaPrioritariaDashboard().find(ev=>String(ev.id)===String(event.id))?.seguimientoContrato||null;}catch(_){}
  }
  if(sla?.clave==='en_tiempo'){tone='low';priorityText='EN TIEMPO';}
  else if(sla?.clave==='pendiente'){tone='medium';priorityText='PENDIENTE';}
  else if(sla?.clave==='vencido'){tone='high';priorityText='VENCIDO';}
  else if(['alta','media','baja'].includes(String(event.prioridad||'').toLowerCase())){
   tone={alta:'high',media:'medium',baja:'low'}[String(event.prioridad).toLowerCase()];
   priorityText='PRIORIDAD '+String(event.prioridad).toUpperCase();
  }else{
   // Generic Agenda events do not store a priority; reflect due-date urgency,
   // never present it as a manually assigned priority.
   const date=String(event.fecha||'').slice(0,10),now=new Date();
   const local=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
   if(/^\d{4}-\d{2}-\d{2}$/.test(date)){
    tone=date<local?'high':date===local?'medium':'low';
    priorityText=date<local?'VENCIDO':date===local?'PARA HOY':'PROGRAMADO';
   }
  }
 }
 return {label,tone,priorityText,eventId:event?.id||'',event};
};
const stageTitle=c=>{
 const labels={generando_contrato:'Generando contrato',contrato_firmas:'Contrato en firmas',contrato_firmado:'Contrato firmado',dado_alta:'Dado de alta',afore_actualizada:'AFORE actualizada',solicitud_realizada:'Solicitud realizada',deposito_recibido:'Depósito recibido',honorarios_recibidos:'Honorarios recibidos',concluido:'Concluido'};
 return labels[c.etapa]||(typeof STAGES_RETIRO!=='undefined'?STAGES_RETIRO.find(x=>x.id===c.etapa)?.label:'')||field(c.etapa,'Por confirmar');
};
// Native profile warnings are the source of truth; surface only unresolved
// warnings in the same horizontal strip as the four approved status cards.
const pendingProfileAlerts=body=>{
 if(!body)return [];
 const warnings=[...body.children].filter(el=>
  el.matches('.alerta-firma,.alerta-afore-urgente,.alerta-afore-warning')&&
  !el.classList.contains('alerta-verde')&&!el.classList.contains('alerta-green'));
 const rows=warnings.map(el=>{
  const raw=String(el.textContent||'').replace(/\s+/g,' ').trim().replace(/^[✓✔⚠!\s]+/,'');
  const resolved=/^(contrato firmado|cita confirmada|completad[oa]|realizad[oa]|recibid[oa]|pagad[oa])/i.test(raw);
  const level=el.classList.contains('alerta-roja')||el.classList.contains('alerta-afore-urgente')?'high':'medium';
  el.classList.add('cya-client-native-alert');
  return {text:raw,level,resolved};
 }).filter(a=>a.text&&!a.resolved);
 // Do not hide additional warnings. When there are more than two, keep their
 // full descriptions accessible via title and the merged second alert.
 if(rows.length<=2)return rows;
 return [rows[0],{text:rows.slice(1).map(x=>x.text).join(' · '),level:rows.slice(1).some(x=>x.level==='high')?'high':'medium',more:rows.length-1}];
};
const summaryCards=(c,pending=[])=>{
 const next=clientNextAction(c);
 const solicitud=c.fechaSolicitudManual||c.fechaRetiroEstimada||'';
 const cobro=c.fechaCobroProbable||plusBusiness(c.fechaSolicitudRealizada||c.etapasOperativasV2?.solicitud?.fecha||solicitud);
 const card=(id,title,value)=>'<div class="cya-client-summary-card" data-cya-summary="'+id+'"><small>'+title+'</small><strong>'+esc(value)+'</strong></div>';
 const alerts=pending.slice(0,2).map(a=>
  '<div class="cya-client-pending-alert is-'+(a.level==='high'?'high':'medium')+'" role="status" title="'+esc(a.text)+'">'+
  '<span class="cya-client-pending-symbol" aria-hidden="true">⚠</span><span class="cya-client-alert-text">'+esc(a.text)+'</span></div>'
 ).join('');
 return '<div class="cya-client-summary-grid has-'+Math.min(pending.length,2)+'-alerts" aria-label="Resumen y avisos pendientes del cliente">'+
  card('stage','ETAPA ACTUAL',stageTitle(c))+
  '<'+(next.eventId?'button':'div')+' class="cya-client-summary-card cya-client-next is-'+next.tone+'"'+(next.eventId?' type="button" data-cya-next-event="'+esc(next.eventId)+'" title="Abrir el evento pendiente en Agenda"':'')+'>'+
  '<small>ACCIÓN SIGUIENTE</small><strong>'+esc(next.label)+'</strong><span class="cya-client-next-priority">'+esc(next.priorityText)+'</span></'+(next.eventId?'button':'div')+'>'+
  card('request','SOLICITUD PROBABLE',format(solicitud))+
  card('collection','COBRO PROBABLE',format(cobro))+
  alerts+'</div>';
};

let currentId='',selected='',building=false,previousSigned=null;
function header(c){
 const modal=$('modal-perfil'),copy=modal?.querySelector('.profile-header-copy');if(!copy)return;
 $('perfil-title').textContent='Expediente del cliente';
 // Compact identity line: use the same existing client name and metadata, no
 // independent edit form or duplicate CURP action.
 $('cya-hybrid-copy-curp')?.remove();
 let identity=$('cya-hybrid-client-identity');
 if(!identity){identity=document.createElement('div');identity.id='cya-hybrid-client-identity';identity.className='cya-hybrid-client-identity';copy.insertBefore(identity,$('perfil-sub'));}
 let name=$('cya-hybrid-client-name');
 if(!name){name=document.createElement('strong');name.id='cya-hybrid-client-name';identity.appendChild(name);}
 name.textContent=c.nombre||'Cliente';
 let meta=$('cya-hybrid-client-meta');
 if(!meta){meta=document.createElement('div');meta.id='cya-hybrid-client-meta';meta.className='cya-hybrid-client-meta';}
 if(meta.parentElement!==identity)identity.appendChild(meta);
 meta.innerHTML='<span>'+esc(getAdvisor(c)?.nombre||c.asesorNombre||'Asesor asignado')+'</span><span>'+esc(getCollaborator(c)?.nombre||'Cliente directo')+'</span><span>'+esc(c.fuenteContacto||(typeof FUENTES!=='undefined'?FUENTES[c.fuente]:c.fuente)||'Origen pendiente')+'</span>';
 $('perfil-sub').innerHTML=esc([c.curp||'CURP pendiente',c.telefono||''].filter(Boolean).join(' · '))+
   ' <span class="cya-client-register-label">REGISTRO</span> <strong>'+esc(format(c.fechaRegistro||c.fechaInicio||c.createdAt||''))+'</strong>';
 // The two probable dates now live in the 4-card summary, not repeated beside the header.
 $('cya-hybrid-client-dates')?.remove();
 let agenda=$('cya-hybrid-client-agenda');
 if(!agenda){
  agenda=document.createElement('button');agenda.id='cya-hybrid-client-agenda';agenda.type='button';agenda.className='btn';
  agenda.textContent='Agenda';agenda.title='Crear un evento en Agenda vinculado a este cliente';
  const actions=modal.querySelector('.profile-header-actions');
  actions?.insertBefore(agenda,actions.querySelector('.profile-close'));
 }
 agenda.onclick=()=>{
  if(editorActive&&!confirmSwitch())return;
  if(typeof window.openModalAgenda!=='function')return;
  if(editorActive)stopInlineEditor();
  if(typeof window.closeModal==='function')window.closeModal('modal-perfil');
  window.openModalAgenda(null);
  if(typeof window.selAgCliente==='function')window.selAgCliente(c.id,c.nombre||'');
 };
 let menu=$('cya-hybrid-client-admin');
 if(!menu){
  menu=document.createElement('details');menu.id='cya-hybrid-client-admin';
  menu.innerHTML='<summary aria-label="Administración del expediente" title="Administración del expediente"><svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-1.91 1.91-.06-.06A1.65 1.65 0 0 0 16 18.4l-.12.07a1.65 1.65 0 0 0-.88 1.46V20h-3v-.07a1.65 1.65 0 0 0-.88-1.46l-.12-.07a1.65 1.65 0 0 0-1.82.33l-.06.06-1.91-1.91.06-.06A1.65 1.65 0 0 0 7.6 15l-.07-.12A1.65 1.65 0 0 0 6.07 14H6v-3h.07a1.65 1.65 0 0 0 1.46-.88L7.6 10a1.65 1.65 0 0 0-.33-1.82l-.06-.06 1.91-1.91.06.06A1.65 1.65 0 0 0 11 6.6l.12-.07A1.65 1.65 0 0 0 12 5.07V5h3v.07a1.65 1.65 0 0 0 .88 1.46l.12.07a1.65 1.65 0 0 0 1.82-.33l.06-.06 1.91 1.91-.06.06A1.65 1.65 0 0 0 19.4 10l.07.12a1.65 1.65 0 0 0 1.46.88H21v3h-.07a1.65 1.65 0 0 0-1.46.88l-.07.12z"/></svg></summary><div class="cya-hybrid-client-menu"><div id="cya-hybrid-return"></div><button class="btn" id="cya-hybrid-advisor" type="button">Cambiar asesor</button><div id="cya-hybrid-discard"></div><button class="btn cya-hybrid-danger" disabled type="button" title="Pendiente de validación de permisos y dependencias">Eliminar definitivamente</button></div>';
  const actions=modal.querySelector('.profile-header-actions');
  actions?.insertBefore(menu,actions.querySelector('.profile-close'));
 }
 const r=$('perfil-regresar-prospecto-btn'),d=$('perfil-descartar-btn');
 if(r&&!$('cya-hybrid-return').contains(r))$('cya-hybrid-return').appendChild(r);
 if(d&&!$('cya-hybrid-discard').contains(d))$('cya-hybrid-discard').appendChild(d);
 $('cya-hybrid-advisor').onclick=()=>{
  menu.open=false;
  if(typeof sesionActiva!=='undefined'&&['admin','tech_admin'].includes(String(sesionActiva?.rol||''))){
   if(editorActive&&!confirmSwitch())return;
   identityShowAdvisor=true;selected='identidad';selection(c);
   const owner=$('fc-asesor');if(owner){owner.closest('.form-group').hidden=false;owner.focus();}
  }
  else if(typeof window.cyaAbrirSolicitudCambioAsesor==='function')window.cyaAbrirSolicitudCambioAsesor(c.id);
  else $('perfil-edit-btn')?.click();
 };
}

/* Reuse the native client-edit form IN PLACE. No parallel save code or data model. */
const inlineCategories=new Set(['identidad','previsional','afore','banco','comisiones','notas']);
const inlineFields={
 identidad:['fc-nombre','fc-telefono','fc-email','fc-ciudad','fc-curp','fc-nss','fc-domicilio','fc-asesor'],
 previsional:['fc-rfc','el-semanas','el-imss','el-retiro','el-fecha'],
 afore:['fc-afore','fc-fecha-biometrica','fc-hora-afore','fc-sucursal-afore','fc-fecha-solicitud-manual'],
 banco:['fc-banco','fc-nivel-bbva','fc-clabe'],
 comisiones:['fc-colaborador','fc-col-pct','fc-col-comision','fc-honorarios','fc-comision'],
 notas:['fc-notas','fc-prox-tipo','fc-prox-fecha','fc-prox-hora','fc-prox-nota']
};
let editorHome=null,editorActive=false,editorSection='',identityShowAdvisor=false;
let identityPlaces=[],identityCurpRow=null,identityCurpControl=null,identityCurpLabelHTML='';
let previsionalNssPlace=null;
let aforeFieldPlaces=[];
let bankFieldPlaces=[];

/* One in-memory edit session across all nine client cards. Never commit a
   partial draft on navigation; the cloud-backed native save remains canonical. */
let clientDraftId='',clientBaseline=null,clientDraft=null,clientProfileBaseline=null,clientClosePending=false;
const clientTouched=new Set();
const clientEditableIds=new Set(Object.values(inlineFields).flat());
// Only actual editable controls count. Native initialization and asynchronous UI
// normalization (e.g. bank selects) must not masquerade as user edits.
function trackClientEdit(event){
 const el=event.target;
 if(!el?.closest||!$('modal-perfil')?.classList.contains('open')||!$('cya-hybrid-client-root'))return;
 if(editorActive&&el.closest('#modal-cliente')){
  const doc=el.closest('.doc-check[data-doc]');
  if(event.type==='click'){if(doc)clientTouched.add('doc:'+doc.dataset.doc);return;}
  const id=el.id==='cya-last-withdrawal-mx'?'el-fecha':el.id;
  if(clientEditableIds.has(id))clientTouched.add(id);
 }else if(event.type!=='click'&&el.id&&el.closest('#pd-finanzas,#pd-contratos'))clientTouched.add('profile:'+el.id);
}
for(const type of ['input','change','click'])document.addEventListener(type,trackClientEdit,true);
function clientChangedKeys(baseline,current,profile=false){
 return Object.keys(baseline||{}).filter(key=>key.startsWith('profile:')===profile&&clientTouched.has(key)&&Object.prototype.hasOwnProperty.call(current,key)&&current[key]!==baseline[key]);
}
function readClientFields(){
 const values={};
 $('modal-cliente')?.querySelectorAll('input[id],select[id],textarea[id]').forEach(el=>{
  if(el.id==='cya-last-withdrawal-mx')return; // native el-fecha is canonical
  values[el.id]=el.type==='checkbox'||el.type==='radio'?el.checked:el.value;
 });
 // Also protect unsaved contract dates and financial fields in their cards.
 $('modal-perfil')?.querySelectorAll('#pd-finanzas input[id],#pd-finanzas select[id],#pd-contratos input[id],#pd-contratos select[id]').forEach(el=>{
  values['profile:'+el.id]=el.type==='checkbox'?el.checked:el.value;
 });
 $('modal-cliente')?.querySelectorAll('.doc-check[data-doc]').forEach(el=>{
  values['doc:'+el.dataset.doc]=el.classList.contains('checked');
 });
 return values;
}
function readClientProfileValues(){
 return Object.fromEntries(Object.entries(readClientFields()).filter(([id])=>id.startsWith('profile:')));
}
function profileHasPending(){
 if(!clientProfileBaseline)return false;
 const now=readClientProfileValues();
 return clientChangedKeys(clientProfileBaseline,now,true).length>0;
}
function stageClientDraft(){if(editorActive)clientDraft=readClientFields();}
function restoreClientDraft(){
 if(!clientDraft)return;
 for(const [id,value] of Object.entries(clientDraft)){
  if(id.startsWith('doc:')){
   const el=[...$('modal-cliente').querySelectorAll('.doc-check[data-doc]')].find(x=>x.dataset.doc===id.slice(4));
   if(el)el.classList.toggle('checked',!!value);
   continue;
  }
  const el=$(id);
  if(!el||!$('modal-cliente').contains(el))continue;
  if(el.type==='checkbox'||el.type==='radio')el.checked=!!value;
  else el.value=value;
 }
}
function clientIsDirty(){
 const current=editorActive?readClientFields():clientDraft||clientBaseline||{};
 const formDirty=clientChangedKeys(clientBaseline,current).length>0;
 return formDirty||profileHasPending();
}
window.cyaClientHistoricalHasDraft=clientIsDirty;
function clearClientDraft(){
 clientBaseline=null;clientDraft=null;clientDraftId='';clientProfileBaseline=null;clientTouched.clear();
 if(typeof clienteFormDirty!=='undefined')clienteFormDirty=false;
}
function clientCloseDialog(){
 let dlg=$('cya-client-unsaved-dialog');if(dlg)return dlg;
 dlg=document.createElement('div');
 dlg.id='cya-client-unsaved-dialog';
 dlg.className='cya-prospect-unsaved-dialog';
 dlg.hidden=true;
 dlg.innerHTML='<div class="cya-prospect-unsaved-box" role="alertdialog" aria-modal="true" aria-labelledby="cya-client-unsaved-title">'+
  '<h3 id="cya-client-unsaved-title">Hay cambios sin guardar</h3><p>¿Deseas guardar los cambios antes de cerrar el expediente?</p>'+
  '<div class="cya-prospect-unsaved-actions"><button class="btn" type="button" data-client-stay>Seguir editando</button>'+
  '<button class="btn" type="button" data-client-discard>Descartar cambios</button>'+
  '<button class="btn btn-primary" type="button" data-client-save>Guardar</button></div></div>';
 document.body.appendChild(dlg);
 dlg.querySelector('[data-client-stay]').onclick=()=>{dlg.hidden=true;};
 dlg.querySelector('[data-client-discard]').onclick=()=>{
  dlg.hidden=true;clearClientDraft();stopInlineEditor();
  window.closeModal?.('modal-perfil');
 };
 dlg.querySelector('[data-client-save]').onclick=async()=>{
  if(clientClosePending)return;
  clientClosePending=true;
  const btn=dlg.querySelector('[data-client-save]');
  btn.disabled=true;btn.textContent='Guardando…';
  try{
   const snapshot=editorActive?readClientFields():clientDraft||clientBaseline||{};
   const nativeChanges=clientChangedKeys(clientBaseline,snapshot);
   const profileNow=readClientProfileValues();
   const profileChanges=clientChangedKeys(clientProfileBaseline,profileNow,true);
   let ok=false;
   if(profileChanges.length){
    const financeOnly=profileChanges.every(k=>k.startsWith('profile:fin-'));
    if(financeOnly&&!nativeChanges.length&&typeof window.guardarFinanzas==='function'){
     // Original finance persistence confirms cloud success before closing.
     ok=await window.guardarFinanzas(getClient().id);
    }else{
     dlg.hidden=true;
     if(typeof showToast==='function')showToast('Guarda primero Finanzas o las fechas de Contratos con su botón específico; el expediente permanece abierto.','warn');
     return;
    }
   }else{
    if(!editorActive){selected='identidad';selection(getClient());}
    ok=await window.guardarCliente?.();
   }
   if(ok===true){
    dlg.hidden=true;clearClientDraft();stopInlineEditor();
    window.closeModal?.('modal-perfil');
   }else if(typeof showToast==='function')
    showToast('No se guardaron los cambios; el expediente sigue abierto.','warn');
  }catch(err){
   console.error('No se pudo guardar el expediente del cliente',err);
   if(typeof showToast==='function')showToast('Error de guardado. El expediente permanece abierto.','warn');
  }finally{clientClosePending=false;btn.disabled=false;btn.textContent='Guardar';}
 };
 return dlg;
}
function requestClientClose(){
 if(clientClosePending||!$('modal-perfil')?.classList.contains('open'))return;
 stageClientDraft();
 if(!clientIsDirty()){
  clearClientDraft();stopInlineEditor();window.closeModal?.('modal-perfil');return;
 }
 const dlg=clientCloseDialog();dlg.hidden=false;
 dlg.querySelector('[data-client-save]').focus();
}

// Relocate the seven NATIVE form controls: no duplicate inputs, no parallel
// save model and no mutation of clients. Each original location is restored on
// section change/close so the rest of the CRM still sees its original form.
function restoreIdentityFields(){
 if(identityCurpRow&&identityCurpControl){
  identityCurpRow.parentNode?.insertBefore(identityCurpControl,identityCurpRow);
  identityCurpRow.remove();
 }
 identityCurpRow=null;identityCurpControl=null;
 for(const entry of identityPlaces){
  if(entry.label&&entry.html!==null)entry.label.innerHTML=entry.html;
  if(entry.anchor?.parentNode){entry.anchor.parentNode.insertBefore(entry.group,entry.anchor);entry.anchor.remove();}
 }
 identityPlaces=[];
 $('cya-client-identity-grid')?.remove();
 $('modal-cliente')?.classList.remove('cya-client-identity-active');
}
async function copyCurrentIdentityCurp(button){
 const input=$('fc-curp'),curp=String(input?.value||'').trim();
 if(!curp){if(typeof showToast==='function')showToast('No hay CURP para copiar','warn');return;}
 let copied=false;
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(curp);copied=true;}}catch(_){}
 if(!copied){
  try{
   input.focus();input.select();
   copied=Boolean(document.execCommand?.('copy'));
   input.setSelectionRange?.(curp.length,curp.length);
  }catch(_){}
 }
 if(copied){
  button.setAttribute('aria-label','CURP copiada');
  button.classList.add('copied');
  if(typeof showToast==='function')showToast('CURP copiada','success');
 }else if(typeof showToast==='function')showToast('No se pudo copiar la CURP','warn');
}
function setupIdentityFields(section){
 if(section!=='identidad')return;
 const modal=$('modal-cliente'),body=modal?.querySelector('.modal-body');
 if(!body)return;
 const layouts=[
  [{id:'fc-nombre'}, {id:'fc-curp',label:'CURP'}, {id:'fc-nss',label:'NSS'}, {id:'fc-telefono'}],
  [{id:'fc-email'}, {id:'fc-domicilio'}, {id:'fc-ciudad',label:'Ciudad / municipio'}]
 ];
 // Isolated tests or older native forms may not have every input. In that case
 // keep the existing editor unchanged instead of risking partial relocation.
 if(!layouts.every(row=>row.every(spec=>$(spec.id)?.closest('.form-group'))))return;
 restoreIdentityFields();
 const layout=document.createElement('div');
 layout.className='cya-client-identity-grid';layout.id='cya-client-identity-grid';
 // Insert before relocating the six groups: detached elements must stay in
 // the document so every native validator and getElementById continues working.
 body.insertBefore(layout,body.firstChild);
 for(let rowIndex=0;rowIndex<layouts.length;rowIndex++){
  const row=document.createElement('div');row.className='cya-client-identity-row row-'+(rowIndex+1);
  for(const spec of layouts[rowIndex]){
   const group=$(spec.id).closest('.form-group'),anchor=document.createComment('restore-'+spec.id);
   group.parentNode.insertBefore(anchor,group);
   const label=group.querySelector('.form-label'),html=label?.innerHTML??null;
   identityPlaces.push({group,anchor,label,html});
   group.hidden=false;
   if(spec.label&&label)label.textContent=spec.label;
   row.appendChild(group);
  }
  layout.appendChild(row);
 }
 const caption=document.createElement('p');caption.className='cya-client-identity-caption';
 caption.textContent='Datos personales organizados en dos filas, sin repetir la información del encabezado.';
 layout.appendChild(caption);
 if(identityShowAdvisor){
  const owner=$('fc-asesor'),group=owner?.closest('.form-group');
  if(group){
   const anchor=document.createComment('restore-fc-asesor');
   group.parentNode.insertBefore(anchor,group);
   identityPlaces.push({group,anchor,label:null,html:null});
   group.hidden=false;
   const row=document.createElement('div');row.className='cya-client-identity-row cya-client-identity-advisor';row.appendChild(group);
   layout.appendChild(row);
  }
 }
 // CURP input retains its native indicator and validation. The copy button
 // reads the complete live 18-character value, including unsaved edits.
 const curp=$('fc-curp'),control=curp.closest('.nss-wrap')||curp;
 const ctrl=document.createElement('div');ctrl.className='cya-client-identity-curp-control';
 control.parentNode.insertBefore(ctrl,control);ctrl.appendChild(control);
 const copy=document.createElement('button');copy.type='button';copy.id='cya-client-copy-curp';
 copy.className='cya-client-copy-curp';copy.title='Copiar CURP completa';
 copy.setAttribute('aria-label','Copiar CURP completa');
 copy.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
 copy.addEventListener('click',()=>copyCurrentIdentityCurp(copy));
 ctrl.appendChild(copy);
 identityCurpRow=ctrl;identityCurpControl=control;
 modal.classList.add('cya-client-identity-active');
}

/* One original NSS control is relocated next to eligibility fields only while
   the previsional panel is open. Its DOM anchor restores the original form. */
function restorePrevisionalNss(){
 if(!previsionalNssPlace)return;
 const {group,anchor}=previsionalNssPlace;
 if(anchor.parentNode){anchor.parentNode.insertBefore(group,anchor);anchor.remove();}
 group.classList.remove('cya-previsional-nss');
 previsionalNssPlace=null;
}
function setupPrevisionalNss(section){
 // NSS remains solely in Identity/Contact, with the same native field,
 // native validator, and persisted client value. No duplicate or relocation.
 if(section==='previsional')restorePrevisionalNss();
}
// AFORE's five native controls share one compact grid. The original nodes,
// not clones, retain Agenda hooks, input handlers and existing persistence.
function restoreAforeFields(){
 for(const {group,anchor} of aforeFieldPlaces){
  if(anchor.parentNode){anchor.parentNode.insertBefore(group,anchor);anchor.remove();}
 }
 aforeFieldPlaces=[];
 $('cya-afore-inline-fields')?.remove();
 $('cya-afore-followup-strip')?.remove();
 $('modal-cliente')?.classList.remove('cya-afore-inline-active');
}
function setupAforeFields(section){
 if(section!=='afore')return;
 const modal=$('modal-cliente'),body=modal?.querySelector('.modal-body');
 const ids=['fc-afore','fc-fecha-biometrica','fc-hora-afore','fc-sucursal-afore','fc-fecha-solicitud-manual'];
 if(!body||!ids.every(id=>$(id)?.closest('.form-group')))return;
 restoreAforeFields();
 const grid=document.createElement('div');grid.id='cya-afore-inline-fields';
 grid.className='cya-afore-inline-fields';
 body.insertBefore(grid,body.firstChild);
 for(const id of ids){
  const group=$(id).closest('.form-group');
  const anchor=document.createComment('restore-afore-'+id);
  group.parentNode.insertBefore(anchor,group);
  group.hidden=false;
  grid.appendChild(group);
  aforeFieldPlaces.push({group,anchor});
 }
 // The institution reference remains in its existing source panel and
 // continues to refresh from the selected AFORE. Never re-create its links.
 modal.classList.add('cya-afore-inline-active');
 window.__cyaAforeFollowup?.mount();
}
// Bank uses the same native inputs and validation; only move their form groups
// into a compact row. Restore the original DOM when leaving the section.
function restoreBankFields(){
 for(const {group,anchor} of bankFieldPlaces){
  if(anchor.parentNode){anchor.parentNode.insertBefore(group,anchor);anchor.remove();}
 }
 bankFieldPlaces=[];
 $('cya-bank-inline-fields')?.remove();
}
function setupBankFields(section){
 if(section!=='banco')return;
 const modal=$('modal-cliente'),body=modal?.querySelector('.modal-body');
 const ids=['fc-banco','fc-clabe','fc-nivel-bbva'];
 if(!body||!ids.every(id=>$(id)?.closest('.form-group')))return;
 restoreBankFields();
 const grid=document.createElement('div');grid.id='cya-bank-inline-fields';
 grid.className='cya-bank-inline-fields';
 body.insertBefore(grid,body.firstChild);
 for(const id of ids){
  const group=$(id).closest('.form-group'),anchor=document.createComment('restore-bank-'+id);
  group.parentNode.insertBefore(anchor,group);
  group.hidden=false;grid.appendChild(group);bankFieldPlaces.push({group,anchor});
 }
}
function stopInlineEditor(){
 const modal=$('modal-cliente');if(!modal||!editorActive)return;
 stageClientDraft();
 restoreBankFields();
 restoreAforeFields();
 restorePrevisionalNss();
 // Restore the original DOM placement of all seven fields before opening any other form.
 restoreIdentityFields();
 // Restore the native ISO date input before returning the original editor.
 const nativeDate=$('el-fecha');
 if(nativeDate?.dataset.cyaHybridDateHidden==='1'){nativeDate.hidden=false;delete nativeDate.dataset.cyaHybridDateHidden;}
 $('cya-last-withdrawal-mx')?.remove();
 modal.classList.remove('cya-hybrid-inline-editor','open');
 modal.removeAttribute('data-hybrid-section');
 modal.querySelectorAll('.form-group[hidden],.form-row[hidden],.tab-panel[hidden],details[hidden],.cya-next-action-heading[hidden]').forEach(el=>{el.hidden=false;});
 const cancel=modal.querySelector('.modal-footer .btn:not(.btn-primary)');
 if(cancel)cancel.setAttribute('onclick',"closeModal('modal-cliente')");
 if(editorHome&&modal.parentElement!==editorHome)editorHome.appendChild(modal);
 editorActive=false;editorSection='';window.__cyaHybridClientEditSection='';
}
function confirmSwitch(){return true; /* changes remain in the in-memory draft */}
function showEditorFields(section){
 const modal=$('modal-cliente');if(!modal)return;
 const allow=new Set(inlineFields[section]||[]);
 const groupIds=[...modal.querySelectorAll('.form-group')];
 for(const group of groupIds){
  const ids=[...group.querySelectorAll('input[id],select[id],textarea[id]')].map(el=>el.id);
  group.hidden=!ids.some(id=>allow.has(id));
 }
 // Row-level hiding makes the editor compact, but leaves source inputs in the
 // document so guardarCliente's existing validation and persistence work.
 for(const row of modal.querySelectorAll('.form-row')){
  const children=[...row.querySelectorAll('.form-group')];
  row.hidden=children.length>0&&!children.some(g=>!g.hidden);
 }
 modal.querySelectorAll('.tab-panel').forEach(panel=>{
  const visible=[...panel.querySelectorAll('.form-group')].some(g=>!g.hidden);
  panel.hidden=!visible;
 });
 // Hide orphan optional headers and non-form containers: only fields belonging
 // to the selected category should occupy vertical space.
 modal.querySelectorAll('details').forEach(details=>{
  const visible=[...details.querySelectorAll('.form-group')].some(g=>!g.hidden);
  details.hidden=!visible;
 });
 const nextAction=$('fc-prox-tipo')?.closest('.form-row')?.previousElementSibling;
 if(nextAction&&/pr[oó]xima acci[oó]n/i.test(nextAction.textContent||'')){nextAction.classList.add('cya-next-action-heading');nextAction.hidden=section!=='notas';}
 // Eligibility is generated dynamically by the original application.
 const eligibility=$('tab-elegibilidad');
 if(eligibility)eligibility.hidden=section!=='previsional';
}
// Display the last-withdrawal date in Mexican format while preserving the
// underlying ISO field required by eligibility calculations and persistence.
function setupMxLastWithdrawal(section){
 if(section!=='previsional')return;
 const native=$('el-fecha');
 if(!native||native.type!=='date')return;
 let proxy=$('cya-last-withdrawal-mx');
 if(!proxy){
  proxy=document.createElement('input');
  proxy.id='cya-last-withdrawal-mx';proxy.type='text';proxy.className='form-input input-fecha-mx';
  proxy.inputMode='numeric';proxy.maxLength=10;proxy.placeholder='dd/mm/aaaa';
  proxy.setAttribute('aria-label','Fecha del último retiro en formato día mes año');
  native.insertAdjacentElement('afterend',proxy);
  proxy.addEventListener('input',()=>{
   const text=String(proxy.value||'').trim(),m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
   let iso='';
   if(m){
    const date=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));
    if(date.getUTCFullYear()===+m[3]&&date.getUTCMonth()+1===+m[2]&&date.getUTCDate()===+m[1])
     iso=m[3]+'-'+m[2]+'-'+m[1];
   }
   native.value=iso;
   proxy.setCustomValidity(text&&!iso?'Fecha inválida. Usa dd/mm/aaaa':'');
   native.dispatchEvent(new Event('input',{bubbles:true}));
  });
 }
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(native.value||''));
 proxy.value=m?m[3]+'/'+m[2]+'/'+m[1]:'';
 proxy.setCustomValidity('');
 native.hidden=true;native.dataset.cyaHybridDateHidden='1';
}
function mountInlineEditor(c,section){
 const area=$('cya-hybrid-client-content'),editor=$('modal-cliente');
 if(!area||!editor||typeof window.editCliente!=='function'||!canAccessClient(c))return false;
 if(!editorHome)editorHome=editor.parentElement;
 // editCliente populates native form fields and retains its current validation,
 // advisor permissions and cloudSyncNow guarded save.
 window.editCliente(c.id);
 const fresh=clientDraftId!==String(c.id);
 if(fresh){clientDraftId=String(c.id);clientDraft=null;}
 else restoreClientDraft();
 area.appendChild(editor);
 editor.classList.add('cya-hybrid-inline-editor');
 editor.dataset.hybridSection=section;
 editorSection=section;
 window.__cyaHybridClientEditSection=section;
 editorActive=true;
 showEditorFields(section);
 setupMxLastWithdrawal(section);
 setupPrevisionalNss(section);
 setupAforeFields(section);
 setupBankFields(section);
 setupIdentityFields(section);
 if(fresh)clientBaseline=readClientFields();
 const originalCancel=editor.querySelector('.modal-footer .btn:not(.btn-primary)');
 if(originalCancel){originalCancel.dataset.cyaHybridCancel='1';originalCancel.onclick=()=>{
  requestClientClose();
 };}
 if(typeof clienteFormDirty!=='undefined')clienteFormDirty=false;
 return true;
}

// Contracts share the original native actions and date inputs. Move the
// existing elements into one visual row, preserving native onclick handlers.
function arrangeContractPanel(panel,c){
 if(!panel||panel.querySelector('.cya-contract-top-row'))return;
 const make=[...panel.querySelectorAll('button')].find(b=>/Generar nuevo contrato/i.test(b.textContent||''));
 const save=[...panel.querySelectorAll('button')].find(b=>/guardarFechasContratoAlta/.test(b.getAttribute('onclick')||''));
 const signature=panel.querySelector('#perfil-firma'),alta=panel.querySelector('#perfil-alta');
 const dateRow=signature?.closest('.form-row');
 const status=panel.querySelector('.profile-contract-status');
 const statusWrap=status?.parentElement;
 const predicted=[...(statusWrap?.children||[])].find(el=>el.tagName==='P'&&/Solicitud prevista/i.test(el.textContent||''));
 if(!make||!save||!dateRow||!signature||!alta||!predicted)return;
 const row=document.createElement('div');row.className='cya-contract-top-row';
 const buttonBox=make.parentElement;
 if(buttonBox&&buttonBox!==panel){
  buttonBox.style.margin='0';
  row.appendChild(buttonBox);
 }else row.appendChild(make);
 row.appendChild(dateRow);row.appendChild(predicted);row.appendChild(save);
 panel.insertBefore(row,panel.firstChild);
 if(statusWrap){
  statusWrap.classList.add('cya-contract-original-status');
  if(statusWrap.querySelector('.profile-contract-status')){
   statusWrap.hidden=true;
  }
 }
 const hr=panel.querySelector(':scope > hr.divider');
 if(hr)hr.classList.add('cya-contract-history-divider');
 const heading=[...panel.children].find(el=>el!==row&&/Historial de contratos generados/i.test(el.textContent||'')&&el.children.length===0);
 if(heading){
  heading.classList.add('cya-contract-history-heading');
  const statusLabel=document.createElement('span');statusLabel.textContent='ESTADO DEL CONTRATO';
  heading.appendChild(statusLabel);
 }
 const entries=[...panel.querySelectorAll('.hist-contrato-item')];
 entries.forEach((item,index)=>{
  item.classList.add('cya-contract-history-entry');
  const chips=item.querySelectorAll('.chip');
  const statusLabel=String(chips[0]?.textContent||'').trim();
  const signedPerRecord=/firmad[oa]/i.test(statusLabel);
  if(signedPerRecord)chips[0]?.classList.add('chip-green');
  // Only the most recent contract can inherit the signed stage of the
  // current dossier. Older generated versions retain their own status.
  if(index===0&&c?.contratoFirmado&&!signedPerRecord){
   const right=chips[0]?.parentElement;
   if(right){
    const signed=document.createElement('span');
    signed.className='chip chip-green cya-contract-signed-chip';
    signed.textContent='✓ Firmado';
    chips[0].insertAdjacentElement('afterend',signed);
   }
  }
 });
}

function selection(c){
 const root=$('cya-hybrid-client-root'),area=$('cya-hybrid-client-panel');
 if(!root||!area)return;
 root.querySelectorAll('[data-hybrid-client]').forEach(b=>{const yes=b.dataset.hybridClient===selected;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes));});
 if(!selected){if(editorActive)stopInlineEditor();area.hidden=true;identityShowAdvisor=false;return;}
 if(selected!=='identidad')identityShowAdvisor=false;
 area.hidden=false;
 const x=items.find(v=>v[0]===selected);
 if(editorActive)stopInlineEditor();
 const stash=$('cya-hybrid-client-legacy');
 if(stash){for(const old of [...area.querySelectorAll(':scope > .cya-hybrid-client-panel-content > .tab-panel')]){old.hidden=true;old.classList.remove('active');stash.appendChild(old);}}
 area.innerHTML='<div class="cya-hybrid-client-panel-head"><strong>'+esc(x[1])+'</strong><small>Datos del cliente</small></div><div class="cya-hybrid-client-panel-content" id="cya-hybrid-client-content"></div>';
 const box=$('cya-hybrid-client-content'),source=$(x[3]);
 if(inlineCategories.has(selected)&&mountInlineEditor(c,selected)){
  // The native AFORE editor already renders its reference information.
  // Never inject the legacy pd-cita-afore panel a second time.
  if(selected==='notas'){
   const entries=(c.historial||[]).filter(h=>/nota|observaci/i.test(String(h.tipo||'')+' '+String(h.texto||''))).slice(-8).reverse();
   if(entries.length){const log=document.createElement('div');log.className='cya-hybrid-notes-log';log.innerHTML='<strong>Notas anteriores</strong>'+entries.map(h=>'<p>'+esc(h.texto||'')+' <small>'+esc(format(h.fecha))+'</small></p>').join('');box.insertBefore(log,box.firstChild);}
  }
  return;
 }
 if(source){
  source.classList.add('active');source.hidden=false;box.appendChild(source);
  if(selected==='contratos')arrangeContractPanel(source,c);
  if(selected==='finanzas'){
   // Move ONLY native finance controls + native save button into a single
   // horizontal editor. Keep underlying calculations and saved summary intact.
   const rows=[...source.querySelectorAll(':scope > .form-row')].filter(row=>row.querySelector('[id^="fin-"]'));
   const save=source.querySelector('.profile-finance-save');
   if(rows.length===3&&save){
    const grid=document.createElement('div');
    grid.className='cya-client-finance-edit-grid';
    const title=[...source.children].find(el=>/Editar\s*\/\s*confirmar datos de cobro/i.test(el.textContent||'')&&!el.querySelector('input,select,button'));
    const auto=source.querySelector('.profile-finance-auto');
    if(title&&auto)auto.before(title);
    if(title)title.after(grid);else rows[0].before(grid);
    rows.forEach(row=>grid.appendChild(row));
    grid.appendChild(save);
   }
  }
  if(selected==='previsional'||selected==='banco'){
   source.querySelectorAll('.info-row').forEach(row=>{
    const label=String(row.querySelector('.ir-label')?.textContent||'').toLowerCase(),bank=/banco|nivel bbva|cuenta/.test(label);
    row.hidden=selected==='banco'?!bank:bank;
   });
  }
  if(selected==='afore'){const docs=$('pd-docs');if(docs){docs.hidden=false;docs.classList.add('active');box.appendChild(docs);}}
 }else if(selected==='comisiones'){
  const col=getCollaborator(c);
  box.innerHTML='<p>Asesor: '+esc(getAdvisor(c)?.nombre||c.asesorNombre||'Por confirmar')+'</p><p>Colaborador: '+esc(col?.nombre||'Cliente directo')+'</p><button type="button" class="btn" id="cya-hybrid-go-finance">Consultar y administrar en Finanzas</button>';
  $('cya-hybrid-go-finance').onclick=()=>{selected='finanzas';selection(c);};
 }else if(selected==='notas'){
  box.innerHTML='<p>'+esc(c.notas||'Sin observaciones')+'</p><button type="button" class="btn" id="cya-hybrid-edit-notes">Editar información del cliente</button>';
  $('cya-hybrid-edit-notes').onclick=()=>$('perfil-edit-btn')?.click();
 }
}
function build(){
 if(building||!$('modal-perfil')?.classList.contains('open'))return;
 const c=getClient(),body=$('perfil-body');if(!c||!body||!$('pd-contacto')||$('cya-hybrid-client-root'))return;
 if(!canAccessClient(c)){
  if(typeof showToast==='function')showToast('Este expediente no está asignado a tu cuenta','warn');
  if(typeof closeModal==='function')closeModal('modal-perfil');
  return;
 }
 building=true;
 try{
  if(String(c.id)!==currentId){clearClientDraft();currentId=String(c.id);selected=signed(c)?'identidad':'contratos';}
  if(signed(c)!==previousSigned){previousSigned=signed(c);}
  header(c);
  const tabs=$('perfil-tabs');if(tabs)tabs.hidden=true;
  const summaryGrid=body.querySelector('.profile-summary-grid');if(summaryGrid)summaryGrid.hidden=true;
  const root=document.createElement('section');root.id='cya-hybrid-client-root';
  const nativeAlerts=pendingProfileAlerts(body);
  root.innerHTML=summaryCards(c,nativeAlerts)+'<nav class="cya-hybrid-client-cards" aria-label="Tarjetas del expediente"></nav><div id="cya-hybrid-client-legacy" hidden></div><section class="cya-hybrid-client-panel" id="cya-hybrid-client-panel" hidden></section>';
  const stages=body.querySelector('.profile-stage-wrap');if(stages)stages.insertAdjacentElement('afterend',root);else body.prepend(root);
  const stash=$('cya-hybrid-client-legacy');
  for(const panel of [...body.querySelectorAll(':scope>.tab-panel')]){panel.hidden=true;panel.classList.remove('active');stash.appendChild(panel);}
  root.querySelector('.cya-hybrid-client-cards').innerHTML=order(c).map(x=>'<button class="cya-hybrid-client-card" type="button" data-hybrid-client="'+x[0]+'" aria-pressed="false"><strong>'+esc(x[2])+' &nbsp; '+esc(x[1])+'</strong><small>'+esc(summary(c,x[0]))+'</small></button>').join('');
  root.querySelector('.cya-hybrid-client-cards').addEventListener('click',e=>{const b=e.target.closest('[data-hybrid-client]');if(!b||!confirmSwitch())return;selected=selected===b.dataset.hybridClient?'':b.dataset.hybridClient;selection(c);});
  const nextButton=root.querySelector('[data-cya-next-event]');
  if(nextButton)nextButton.addEventListener('click',()=>{
   if(editorActive&&!confirmSwitch())return;
   if(typeof window.openModalAgenda!=='function')return;
   const eventId=nextButton.dataset.cyaNextEvent;
   if(!(store.agenda||[]).some(ev=>String(ev.id)===eventId&&!ev.completado))return;
   if(editorActive)stopInlineEditor();
   if(typeof window.closeModal==='function')window.closeModal('modal-perfil');
   window.openModalAgenda(eventId);
  });
  selection(c);
  if(!clientProfileBaseline)clientProfileBaseline=readClientProfileValues();
 }finally{building=false;}
}

const nativeOpenProfile=window.openPerfil;
if(typeof nativeOpenProfile==='function')window.openPerfil=function(...args){
 if(editorActive)stopInlineEditor();
 return nativeOpenProfile.apply(this,args);
};
document.addEventListener('cya:client-saved',event=>{
 if(clientDraftId!==String(event.detail?.id||''))return;
 clientBaseline=readClientFields();clientDraft=readClientFields();
 for(const key of [...clientTouched])if(!key.startsWith('profile:'))clientTouched.delete(key);
 if(typeof clienteFormDirty!=='undefined')clienteFormDirty=false;
 const c=getClient();if(c)header(c);
});
const nativeSave=window.guardarCliente;
if(typeof nativeSave==='function')window.guardarCliente=async function(...args){
 const wasInline=editorActive,priorSection=selected,wasId=currentId;
 if(wasInline)window.__cyaHybridClientEditSection=editorSection;
 const result=await nativeSave.apply(this,args);
 if(wasInline&&result!==true&&!$('modal-cliente')?.classList.contains('open')){
  stopInlineEditor();
  if($('modal-perfil')?.classList.contains('open')&&typeof window.openPerfil==='function'){
   window.openPerfil(wasId);
   selected=priorSection;
   // The existing openPerfil rebuilds the profile; its MutationObserver
   // reconstructs the nine cards and their selected native form.
  }
 }
 return result;
};
// Confirm pending edits before navigation and destructive actions.
for(const id of ['perfil-regresar-prospecto-btn','perfil-descartar-btn']){
 const action=$(id);
 if(action&&!action.dataset.cyaHybridDirtyGuard){
  action.dataset.cyaHybridDirtyGuard='1';
  action.addEventListener('click',event=>{
   if(clientIsDirty()){
    event.preventDefault();event.stopImmediatePropagation();requestClientClose();
   }else if(editorActive)stopInlineEditor();
  },true);
 }
}
// Close only on actual exit, not on navigation within a dossier.
document.addEventListener('click',event=>{
 const parent=$('modal-perfil');
 if(!parent?.classList.contains('open')||!$('cya-hybrid-client-root'))return;
 const outside=event.target===parent;
 const closeButton=Boolean(event.target?.closest?.('#modal-perfil .profile-close'));
 if(!outside&&!closeButton)return;
 event.preventDefault();event.stopImmediatePropagation();requestClientClose();
},true);
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||!$('modal-perfil')?.classList.contains('open')||!$('cya-hybrid-client-root'))return;
 if($('cya-client-unsaved-dialog')?.hidden===false){event.preventDefault();event.stopImmediatePropagation();$('cya-client-unsaved-dialog').hidden=true;return;}
 event.preventDefault();event.stopImmediatePropagation();requestClientClose();
},true);
// If the modal is closed by a different existing action, return editor to its
// original DOM position before any new-client flow is attempted.
const parentProfile=$('modal-perfil');
if(parentProfile)new MutationObserver(()=>{if(!parentProfile.classList.contains('open')){if(editorActive)stopInlineEditor();clearClientDraft();}}).observe(parentProfile,{attributes:true,attributeFilter:['class']});

const target=$('perfil-body');
if(target)new MutationObserver(()=>{if(!$('cya-hybrid-client-root')&&$('pd-contacto'))build();}).observe(target,{childList:true,subtree:false});
if($('modal-perfil')?.classList.contains('open'))build();
})();