/* Casillas & Asociados CRM — seguimiento operativo de doce actividades.
 * Compatible con las etapas heredadas; la fuente financiera y las fechas
 * existentes NO se sobrescriben desde estos indicadores.
 */
(function(){
 'use strict';
 if(window.__cyaClientActivitiesV2)return;
 const STEPS=Object.freeze([
  {id:'contrato',short:'Contrato',label:'Creando contrato',required:true},
  {id:'firmas',short:'Firmas',label:'Contrato en firmas',optional:true},
  {id:'firmado',short:'Firmado',label:'Contrato firmado',required:true},
  {id:'alta',short:'Alta',label:'Alta realizada',optional:true},
  {id:'app',short:'App',label:'App AforeMóvil instalada',optional:true},
  {id:'banco_n4',short:'Banco N4',label:'Cuenta bancaria nivel 4 verificada',optional:true},
  {id:'cita',short:'Cita',label:'Cita AFORE programada',optional:true},
  {id:'documentos',short:'Documentos',label:'Documentos integrados',optional:true},
  {id:'expediente',short:'Expediente',label:'Expediente AFORE actualizado',required:true},
  {id:'solicitud',short:'Solicitud',label:'Solicitud realizada',required:true},
  {id:'deposito',short:'Depósito',label:'Depósito realizado',required:true},
  {id:'honorarios',short:'Honorarios',label:'Honorarios liquidados',required:true},
 ]);
 const $=id=>document.getElementById(id);
 const esc=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const older=['generando_contrato','contrato_firmas','contrato_firmado','dado_alta','afore_actualizada','solicitud_realizada','deposito_recibido','honorarios_recibidos','concluido'];
 const legacyAt=(c,id)=>older.indexOf(c?.etapa)>=older.indexOf(id)&&older.indexOf(c?.etapa)>=0;
 const flag=(c,id)=>Boolean(c?.etapasOperativasV2?.[id]?.done||c?.portalActividades?.[id==='firmado'?'firma':id==='banco_n4'?'banco':id]?.done);
 const feeCollected=c=>{
  const status=String(c?.estadoPago||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  // A legacy workflow step or external verification never proves money was collected.
  // Reject negated/unfinished statuses such as "no recibido", "no cobrado" and "pendiente".
  if(!status||/\b(no|sin|pendiente|parcial|por cobrar|por pagar|sin confirmar|cancelado|rechazado)\b/.test(status))return false;
  return /^(cobrado|pagado|liquidado|pago recibido|recibido)(?:\s+(?:total|completo|confirmado))?$/.test(status);
 };
 const documents=c=>{
  const d=c?.etapasOperativasV2?.documentos?.checks||{},old=c?.docs||{};
  // An explicitly unchecked document must override a stale legacy checked
  // value. Otherwise "uncheck and save" appears to work but silently reverts.
  const check=(key,legacy)=>typeof d[key]==='boolean'?d[key]:Boolean(legacy);
  return {
   curp:check('curp',old.curp===true),
   csf:check('csf',old.csf===true||old.constancia_fiscal===true||old.constanciaSituacionFiscal===true),
   acta:check('acta',old.acta===true),
  };
 };
 const allDocuments=c=>Object.values(documents(c)).every(Boolean);
 const flags=c=>{
  const done={
   contrato:['manual','crm'].includes(c?.contratoHistorico?.fuente)||flag(c,'contrato')||Boolean((c?.historialContratos||[]).length),
   firmas:flag(c,'firmas')||Boolean(c?.contratoFirmado)||legacyAt(c,'contrato_firmado'),
   firmado:flag(c,'firmado')||Boolean(c?.contratoFirmado)||legacyAt(c,'contrato_firmado'),
   alta:flag(c,'alta')||Boolean(c?.fechaAltaAfore),
   app:flag(c,'app')||String(c?.aforeMovil||'').toLowerCase()==='si',
   banco_n4:flag(c,'banco_n4')||String(c?.cuentaNivel4||'').toLowerCase()==='si'||String(c?.nivelCuentaBBVA||'')==='4',
   cita:flag(c,'cita')||Boolean(c?.fechaBiometrica),
   documentos:allDocuments(c),
   expediente:flag(c,'expediente')||legacyAt(c,'afore_actualizada'),
   solicitud:flag(c,'solicitud')||Boolean(c?.fechaSolicitudRealizada)||legacyAt(c,'solicitud_realizada'),
   deposito:flag(c,'deposito')||legacyAt(c,'deposito_recibido'),
   honorarios:feeCollected(c)&&(flag(c,'honorarios')||legacyAt(c,'honorarios_recibidos'))
  };
  // Do not guess optional milestones from later legacy stages. They remain yellow.
  return done;
 };
 const fullyCompleted=c=>Boolean(c&&c.servicio==='retiro_desempleo'&&!c.descartado&&!c.devueltoAProspectos&&feeCollected(c)&&STEPS.every(step=>flags(c)[step.id]));
 const statuses=c=>{
  const f=flags(c);
  return STEPS.map((step,i)=>{
   const later=STEPS.slice(i+1).some(s=>f[s.id]);
   const independent=step.id==='cita'&&(c?.etapasOperativasV2?.cita?.modalidad==='sin_cita'||(c?.aforeSeguimiento?.estado==='actualizado'&&c?.aforeSeguimiento?.modalidad==='sin_cita'));
   return {...step,label:independent?'Expediente AFORE actualizado por cuenta propia':step.label,index:i+1,done:f[step.id],state:f[step.id]?'done':later?'skipped':'future'};
  });
 };
 const getClient=id=>typeof store==='undefined'?null:(store.clientes||[]).find(c=>String(c.id)===String(id));
 const authorized=(c,stepId='')=>{
  // Closed clients allow corrections by the owner/admin with a recorded reason.
  if(!c||c.servicio!=='retiro_desempleo'||c.descartado||c.devueltoAProspectos)return false;
  if(typeof sesionActiva==='undefined')return true; // test harness only
  if(!sesionActiva?.id)return false;
  if(typeof isAdmin==='function'&&isAdmin())return true;
  return String(c.asesorId||'')===String(sesionActiva.id);
 };
 const renderStep=(item,id,mini)=>{
  const icon=item.state==='done'?'✓':item.state==='skipped'?'!':String(item.index);
  const title=esc(item.label+' · '+(item.state==='done'?'Confirmado':item.state==='skipped'?'Pendiente anterior (omitido)':'Sin confirmar'));
  return '<button type="button" class="cya-operational-step is-'+item.state+(mini?' is-mini':'')+'" data-cya-activity="'+esc(item.id)+'" data-cya-client="'+esc(id)+'" aria-label="'+title+'" title="'+title+'"><span class="cya-operational-dot" aria-hidden="true">'+icon+'</span>'+(mini?'':'<span class="cya-operational-name">'+esc(item.short)+'</span>')+'</button>';
 };
 const render=(c,mini=false)=>{
  if(!c||c.servicio!=='retiro_desempleo')return '';
  return '<div class="cya-operational-track'+(mini?' is-compact':'')+'" role="group" aria-label="Seguimiento de doce actividades">'+statuses(c).map(item=>renderStep(item,c.id,mini)).join('')+'</div>';
 };
 const renderMini=c=>render(c,true);
 const renderFull=c=>render(c,false);
 const isoToday=()=>{
  if(typeof fechaISOLocal==='function')return fechaISOLocal(new Date());
  const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 };
 const readDate=(id)=>{
  const el=$(id);if(!el)return '';
  const v=String(el.value||'').trim();if(!v)return '';
  if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
  const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);if(!m)return null;
  const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));
  return d.getUTCDate()===+m[1]&&d.getUTCMonth()+1===+m[2]?m[3]+'-'+m[2]+'-'+m[1]:null;
 };
 let active=null;
 let saving=false;
 let reconciliationBusy=false;
 const reconciliationAttempted=new Set();
 // Conciliación de expedientes históricos que ya tenían las 12 marcas verdes
 // antes de habilitar el cierre automático. Nunca crea cobros ni hitos.
 function reconcileCompleted(clients){
  if(reconciliationBusy||saving||typeof cloudReady==='undefined'||!cloudReady||typeof cloudSyncNow!=='function')return;
  const eligible=(Array.isArray(clients)?clients:[]).filter(c=>!c.archivado&&!c.contratoHistorico&&authorized(c)&&fullyCompleted(c)&&!reconciliationAttempted.has(String(c.id)));
  if(!eligible.length)return;
  reconciliationBusy=true;
  const snapshots=eligible.map(c=>({c,etapa:c.etapa,archivado:c.archivado,fechaCierre:c.fechaCierre,historial:JSON.parse(JSON.stringify(c.historial||[]))}));
  for(const {c} of snapshots){
   reconciliationAttempted.add(String(c.id));
   c.etapa='honorarios_recibidos';
   c.archivado=true;
   const date=c.etapasOperativasV2?.honorarios?.fecha;
   c.fechaCierre=/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))&&date<=isoToday()?date:isoToday();
   if(typeof addHist==='function')addHist(c,'cierre','Cierre conciliado: 12 actividades confirmadas y honorarios previamente cobrados; sin nuevo movimiento financiero');
  }
  Promise.resolve().then(()=>cloudSyncNow({throwOnError:true})).then(()=>{
   reconciliationBusy=false;
   if(typeof renderPage==='function'&&typeof currentPage!=='undefined'&&currentPage==='clientes')renderPage('clientes');
  }).catch(()=>{
   for(const {c,etapa,archivado,fechaCierre,historial} of snapshots){c.etapa=etapa;c.archivado=archivado;c.fechaCierre=fechaCierre;c.historial=historial;}
   reconciliationBusy=false;
   if(typeof showToast==='function')showToast('No se pudo sincronizar el cierre de los expedientes completos. No se modificaron sus pagos; vuelve a intentar al recargar.','warn');
  });
 }

 const close=()=>{
  $('cya-operational-modal')?.remove();
  active=null;
 };
 function form(c,step){
  const record=c.etapasOperativasV2?.[step.id]||{},when=record.fecha||(step.id==='cita'&&c.aforeSeguimiento?.modalidad==='sin_cita'?c.fechaActualizacionAfore:null)||isoToday(),date=when.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const local=date?date[3]+'/'+date[2]+'/'+date[1]:'';
  const canEdit=authorized(c,step.id),done=flags(c)[step.id];
  const check=documents(c);
  const docs=step.id==='documentos'?'<fieldset class="cya-operational-docs"><legend>Documentos integrados</legend>'+
   [['curp','CURP'],['csf','Constancia de Situación Fiscal'],['acta','Acta de Nacimiento']].map(([key,label])=>'<label><input type="checkbox" id="cya-op-doc-'+key+'" '+(check[key]?'checked':'')+' '+(!canEdit?'disabled':'')+'> '+label+'</label>').join('')+
   '<small>Recordar INE vigente y comprobante de domicilio de máximo tres meses.</small></fieldset>':'';
  const independent=record.modalidad==='sin_cita'||(c.aforeSeguimiento?.modalidad==='sin_cita'&&c.aforeSeguimiento?.estado==='actualizado');
  // Sugerencias compartidas con el formulario de prospectos; se conserva la
  // posibilidad de capturar bancos adicionales sin perder valores existentes.
  const bankChoices=['BBVA','BANAMEX','SANTANDER','BANORTE','HSBC','SCOTIABANK','AZTECA','BAJÍO','INBURSA','OTRO'];
  const bankFields=step.id==='banco_n4'?'<label class="cya-operational-field">Banco del cliente<input class="form-input" id="cya-op-bank" list="cya-op-bank-options" autocomplete="off" maxlength="100" placeholder="Selecciona o escribe el banco" value="'+esc(c.banco||'')+'" '+(!canEdit?'disabled':'')+'></label><datalist id="cya-op-bank-options">'+bankChoices.map(bank=>'<option value="'+esc(bank)+'"></option>').join('')+'</datalist><p class="cya-operational-tip">Seleccionar el banco no verifica por sí solo el nivel 4. Al confirmar este paso declaras que el nivel 4 fue comprobado.</p>':'';
  const citaFields=step.id==='cita'?'<label class="cya-operational-field">Modalidad de actualización AFORE<select class="form-input" id="cya-op-cita-mode" '+(!canEdit?'disabled':'')+'><option value="programada" '+(!independent?'selected':'')+'>Cita programada por el asesor</option><option value="sin_cita" '+(independent?'selected':'')+'>El cliente actualizó por su cuenta (sin cita)</option></select></label>'+
   '<div id="cya-op-cita-scheduled" '+(independent?'hidden':'')+'><label class="cya-operational-field">Hora programada (HH:MM)<input class="form-input" id="cya-op-time" type="time" value="'+esc(c.horaBiometrica||'')+'" '+(!canEdit?'disabled':'')+'></label><label class="cya-operational-field">Sucursal o ubicación<input class="form-input" id="cya-op-branch" maxlength="180" value="'+esc(c.sucursalAfore||'')+'" '+(!canEdit?'disabled':'')+'></label></div>'+
   '<div id="cya-op-cita-independent" '+(!independent?'hidden':'')+'><p class="cya-operational-tip">Registra la fecha real de actualización. No se creará una cita en Agenda.</p><label class="cya-operational-field">Origen de la confirmación<select class="form-input" id="cya-op-cita-confirmation" '+(!canEdit?'disabled':'')+'><option value="cliente" '+((c.aforeSeguimiento?.confirmacion||'cliente')==='cliente'?'selected':'')+'>Confirmado por el cliente</option><option value="cya" '+(c.aforeSeguimiento?.confirmacion==='cya'?'selected':'')+'>Verificado por C&amp;A</option></select></label></div>':'';
  const detail=step.id==='cita'?'<p class="cya-operational-tip">Selecciona cita programada o actualización realizada por el cliente. Una cita programada no confirma asistencia.</p>':
   step.id==='banco_n4'?'':
   step.id==='honorarios'?'<p class="cya-operational-tip">Al confirmar el cobro se registrará en Finanzas con este mismo guardado. No significa que las comisiones a colaboradores se hayan pagado.</p>':
   step.id==='alta'?'<p class="cya-operational-tip">Registra el alta solo si fue confirmada. No se calcula automáticamente por hora de firma.</p>':'';
  return '<div class="cya-operational-overlay" id="cya-operational-modal"><div class="cya-operational-dialog" role="dialog" aria-modal="true" aria-labelledby="cya-operational-title">'+
   '<div class="cya-operational-header"><div><small>ACTIVIDAD '+step.index+' DE 12</small><h3 id="cya-operational-title">'+esc(step.label)+'</h3></div><button type="button" class="btn" data-op-close aria-label="Cerrar">✕</button></div>'+
   '<div class="cya-operational-body"><p>Estado: <strong>'+({done:'Confirmado',skipped:'Pendiente anterior',future:'Sin confirmar'}[step.state])+'</strong></p>'+(canEdit?(c.archivado?'<p class="cya-operational-tip">Corrección auditada de cliente atendido. Los cobros existentes se conservarán.</p>':''):'<p class="cya-operational-readonly" role="status">Solo lectura: expediente cerrado o sin permisos de edición.</p>')+detail+docs+
   '<label class="cya-operational-field">Fecha real o de confirmación (dd/mm/aaaa)<input class="form-input" id="cya-op-date" value="'+esc(local)+'" inputmode="numeric" placeholder="dd/mm/aaaa" '+(!canEdit?'disabled':'')+'></label>'+
   citaFields+bankFields+
   '<label class="cya-operational-field">Observaciones<textarea class="form-textarea" id="cya-op-note" rows="3" '+(!canEdit?'disabled':'')+'>'+esc(record.nota||'')+'</textarea></label>'+
   (done?'<p class="cya-operational-tip">Para corregir un paso confirmado debes indicar el motivo. La corrección quedará en el historial.</p>':'')+
   '</div><div class="cya-operational-actions">'+(canEdit?'<button type="button" class="btn btn-primary" data-op-save>'+(step.id==='documentos'?(done?'Corregir documentos':'Guardar documentos'):(done?'Corregir registro':'Confirmar actividad'))+'</button>':'')+'<button type="button" class="btn" data-op-close>Cancelar</button></div></div></div>';
 }
 function open(id,stepId){
  const c=getClient(id),status=statuses(c).find(x=>x.id===stepId);
  if(!c||!status)return false;
  close();
  if(stepId==='contrato'&&!status.done&&window.CyaHistoricalContracts?.openActivity(c))return true;
  active={id:c.id,stepId};
  const div=document.createElement('div');div.innerHTML=form(c,status);
  document.body.appendChild(div.firstChild);
  $('cya-operational-modal').addEventListener('click',e=>{if(e.target.id==='cya-operational-modal'||e.target.closest('[data-op-close]'))close();});
  $('cya-operational-modal').querySelector('[data-op-save]')?.addEventListener('click',()=>save(id,stepId));
  $('cya-op-cita-mode')?.addEventListener('change',e=>{
   const own=e.target.value==='sin_cita';
   if($('cya-op-cita-scheduled'))$('cya-op-cita-scheduled').hidden=own;
   if($('cya-op-cita-independent'))$('cya-op-cita-independent').hidden=!own;
  });
  return true;
 }
 const confirmed=(message)=>typeof window.confirm==='function'?window.confirm(message):false;
 const msg=(text,type='warn')=>{if(typeof showToast==='function')showToast(text,type);};
 function requiredDependencies(c,stepId){
  const done=flags(c);
  if(stepId==='solicitud'&&!done.expediente)
   return confirmed('¿Confirmas que el expediente AFORE ya está actualizado? También se registrará esta confirmación.');
  if(stepId==='deposito'&&!done.solicitud)
   return confirmed('¿Confirmas que la solicitud fue realmente presentada? Se registrará esta confirmación antes de marcar el depósito.');
  return true;
 }
 function save(id,stepId){
  if(saving)return msg('Ya hay una confirmación guardándose; revisa el resultado antes de repetirla');
  const c=getClient(id),step=statuses(c).find(s=>s.id===stepId);
  if(!step||!authorized(c,stepId))return msg('No tienes permiso para actualizar este seguimiento');
  const note=String($('cya-op-note')?.value||'').trim(),date=readDate('cya-op-date');
  if(!date||(stepId!=='cita'&&date>isoToday()))return msg('Registra una fecha válida en formato dd/mm/aaaa; las actividades realizadas no pueden tener fecha futura');
  if((step.done||c.archivado)&&note.length<3)return msg('Escribe un motivo o evidencia de la corrección de al menos tres caracteres');
  const docChecks={curp:Boolean($('cya-op-doc-curp')?.checked),csf:Boolean($('cya-op-doc-csf')?.checked),acta:Boolean($('cya-op-doc-acta')?.checked)};
  // Individual checks are saved, even when the checklist is incomplete.
  if((stepId==='firmado'||stepId==='firmas')&&!c.archivado&&!flags(c).contrato)return msg('Primero genera el contrato desde el expediente');
  if(stepId==='contrato'&&!c.archivado&&!flags(c).contrato)return msg('Primero genera el contrato desde Contratos');
  const selectedBank=String($('cya-op-bank')?.value||'').trim().toUpperCase();
  if(stepId==='banco_n4'&&!selectedBank)return msg('Selecciona o captura el banco del cliente para confirmar nivel 4');
  const citaMode=String($('cya-op-cita-mode')?.value||'programada');
  const citaTime=String($('cya-op-time')?.value||''),citaBranch=String($('cya-op-branch')?.value||'').trim();
  if(stepId==='cita'&&citaMode!=='programada'&&citaMode!=='sin_cita')return msg('Selecciona una modalidad de actualización válida');
  if(stepId==='cita'&&citaMode==='programada'&&!c.archivado&&(!/^([01]\d|2[0-3]):[0-5]\d$/.test(citaTime)||!citaBranch))return msg('Registra hora y sucursal de la cita AFORE');
  if(stepId==='firmado'&&typeof window.confirm==='function'&&!window.confirm('¿Confirmas que el contrato está firmado en la fecha registrada?'))return;
  if(stepId==='deposito'&&typeof window.confirm==='function'&&!window.confirm('¿Confirmas que el depósito fue recibido realmente por el cliente?'))return;
  if(stepId==='honorarios'){
   const amount=Number(c.honorarios||0);
   const depositMissing=!flags(c).deposito;
   const message=feeCollected(c)
    ?'El pago ya consta como cobrado en Finanzas. ¿Confirmas este hito?'
    :'¿Confirmas que recibiste el pago de honorarios'+(amount>0?' por $'+amount.toLocaleString('es-MX'):'')+'? Se guardará como Cobrado en Finanzas.';
   if(!confirmed(message+(depositMissing?'\nTambién confirmas que el cliente recibió el depósito.':'')+'\nNo registra comisiones de colaboradores como pagadas.'))return;
  }
  if(!requiredDependencies(c,stepId))return;
  const fieldsBefore={etapa:c.etapa,contratoFirmado:c.contratoFirmado,fechaFirmaContrato:c.fechaFirmaContrato,fechaAltaAfore:c.fechaAltaAfore,fechaSolicitudRealizada:c.fechaSolicitudRealizada,aforeMovil:c.aforeMovil,cuentaNivel4:c.cuentaNivel4,docs:JSON.parse(JSON.stringify(c.docs||{})),fechaBiometrica:c.fechaBiometrica,horaBiometrica:c.horaBiometrica,sucursalAfore:c.sucursalAfore,banco:c.banco,estadoPago:c.estadoPago,archivado:c.archivado,fechaCierre:c.fechaCierre};
  const previous=JSON.parse(JSON.stringify(c.etapasOperativasV2||{}));
  const history=JSON.parse(JSON.stringify(c.historial||[]));
  const aforeBefore={aforeSeguimiento:JSON.parse(JSON.stringify(c.aforeSeguimiento||null)),fechaActualizacionAfore:c.fechaActualizacionAfore};
  const agendaBefore=stepId==='cita'?JSON.parse(JSON.stringify(store.agenda||[])):null;
  const before=flags(c),now=new Date().toISOString();
  c.etapasOperativasV2={...previous};
  if(stepId==='solicitud'&&!before.expediente)c.etapasOperativasV2.expediente={done:true,fecha:null,nota:'Confirmado al registrar Solicitud; fecha real del expediente no disponible',actorId:typeof sesionActiva==='undefined'?null:sesionActiva?.id||null,registradaEn:now};
  if(stepId==='deposito'&&!before.solicitud)c.etapasOperativasV2.solicitud={done:true,fecha:null,nota:'Solicitud confirmada al registrar Depósito; fecha real no disponible',actorId:typeof sesionActiva==='undefined'?null:sesionActiva?.id||null,registradaEn:now};
  if(stepId==='honorarios'&&!before.deposito)c.etapasOperativasV2.deposito={done:true,fecha:null,nota:'Depósito confirmado al registrar Honorarios; fecha real no disponible',actorId:typeof sesionActiva==='undefined'?null:sesionActiva?.id||null,registradaEn:now};
  c.etapasOperativasV2[stepId]={done:stepId==='documentos'?Object.values(docChecks).every(Boolean):true,fecha:date,nota:note,actorId:typeof sesionActiva==='undefined'?null:sesionActiva?.id||null,registradaEn:now,...(stepId==='documentos'?{checks:docChecks}:{}),...(stepId==='cita'?{modalidad:citaMode}:{})};
  if(stepId==='firmado'&&!before.firmas)c.etapasOperativasV2.firmas={done:true,fecha:date,nota:'Completado automáticamente al confirmar firma',actorId:typeof sesionActiva==='undefined'?null:sesionActiva?.id||null,registradaEn:now};
  // Puente con el pipeline canónico: solo cuando se confirma una actividad
  // REAL y el estado anterior permite avanzar. Nunca modifica el pronóstico.
  const currentRank=older.indexOf(c.etapa);
  const advance=(target)=>{const index=older.indexOf(target);if(index>currentRank&&currentRank>=0)c.etapa=target;};
  if(stepId==='firmas'&&c.etapa==='generando_contrato')advance('contrato_firmas');
  if(stepId==='firmado'){
    c.contratoFirmado=true;c.fechaFirmaContrato=date;
    if(['generando_contrato','contrato_firmas'].includes(c.etapa))advance('contrato_firmado');
  }
  if(stepId==='alta'){
    c.fechaAltaAfore=date;
    if(c.etapa==='contrato_firmado')advance('dado_alta');
  }
  if(stepId==='app')c.aforeMovil='si';
  if(stepId==='banco_n4'){
   c.banco=selectedBank;
   c.cuentaNivel4='si';
   if(typeof addHist==='function')addHist(c,'banco','Banco '+selectedBank+' · Cuenta nivel 4 verificada · '+date);
  }
  if(stepId==='cita'){
   if(citaMode==='programada'){
    c.fechaBiometrica=date;
    if(citaTime)c.horaBiometrica=citaTime;
    if(citaBranch)c.sucursalAfore=citaBranch;
   }else{
    // Reutiliza el estado canónico de “Actualizado sin cita” del expediente AFORE.
    const confirmation=String($('cya-op-cita-confirmation')?.value||'cliente');
    c.aforeSeguimiento={...(c.aforeSeguimiento||{}),estado:'actualizado',modalidad:'sin_cita',fechaActualizacion:date,confirmacion:confirmation,registro:now,observaciones:note};
    c.fechaActualizacionAfore=date;
    c.etapasOperativasV2.expediente={done:true,fecha:date,fuente:'sin_cita',actorId:typeof sesionActiva==='undefined'?null:sesionActiva?.id||null,registradaEn:now,nota:'Actualización por cuenta propia'};
    if(c.etapa==='dado_alta')c.etapa='afore_actualizada';
    // Resolver solo una cita AFORE previa, sin crear una cita ficticia.
    for(const event of store.agenda||[]){
     if(String(event.clienteId)===String(c.id)&&event.regla==='cita_afore_actualizacion'&&!event.completado){event.completado=true;event.resultado='actualizado_sin_cita';}
    }
    if(typeof addHist==='function')addHist(c,'afore','Expediente AFORE actualizado por cuenta propia · '+date+' · '+(confirmation==='cya'?'Verificado por C&A':'Confirmado por el cliente'));
   }
  }
  if(stepId==='documentos')c.docs={...(c.docs||{}),...docChecks};
  if(stepId==='expediente'&&['contrato_firmado','dado_alta'].includes(c.etapa))advance('afore_actualizada');
  if(stepId==='solicitud'){
    c.fechaSolicitudRealizada=date;
    if(['contrato_firmado','dado_alta','afore_actualizada'].includes(c.etapa))advance('solicitud_realizada');
  }
  if(stepId==='deposito'&&['solicitud_realizada','afore_actualizada','dado_alta','contrato_firmado'].includes(c.etapa))advance('deposito_recibido');
  if(stepId==='honorarios'&&!feeCollected(c)){
   c.estadoPago='Cobrado';
   if(typeof addHist==='function')addHist(c,'finanzas','Cobro de honorarios confirmado desde seguimiento operativo · '+date+(note?' · '+note:''));
  }
  // Solo cerrar al existir cobro y las doce actividades verificadas.
  if(!c.archivado&&fullyCompleted(c)){
   c.etapa='honorarios_recibidos';
   c.archivado=true;
   c.fechaCierre=date;
   if(typeof addHist==='function')addHist(c,'cierre','Expediente concluido: doce actividades confirmadas y honorarios cobrados · '+date);
  }
  if(typeof addHist==='function')addHist(c,'actividad','Actividad '+step.label+(step.done?' corregida':' confirmada')+' · '+date+(note?' · '+note:''));
  // Nunca marcar comisiones a colaboradores como pagadas en este flujo.
  const saved=()=>{
   saving=false;
   close();
   if(typeof renderPage==='function'&&typeof currentPage!=='undefined')renderPage(currentPage);
   if(typeof openPerfil==='function'&&$('modal-perfil')?.classList.contains('open'))openPerfil(id);
   msg(c.archivado?'Actividad guardada · cliente atendido':stepId==='honorarios'?'Honorarios registrados en Finanzas; revisa pasos pendientes para cerrar':stepId==='documentos'?'Documentos guardados'+(Object.values(docChecks).every(Boolean)?' · expediente completo':' · aún faltan documentos'):'Actividad confirmada','success');
  };
  const rollback=()=>{
   Object.assign(c,fieldsBefore);
   c.etapasOperativasV2=previous;
   c.historial=history;
   c.aforeSeguimiento=aforeBefore.aforeSeguimiento;
   c.fechaActualizacionAfore=aforeBefore.fechaActualizacionAfore;
   if(agendaBefore)store.agenda=agendaBefore;
  };
  if(typeof cloudSyncNow!=='function'){rollback();return msg('No está disponible la sincronización; no se guardó la actividad');}
  saving=true;
  const submit=$('cya-operational-modal')?.querySelector('[data-op-save]');
  if(submit)submit.disabled=true;
  Promise.resolve().then(()=>cloudSyncNow({throwOnError:true})).then(saved).catch(()=>{
    saving=false;
    if(submit?.isConnected)submit.disabled=false;
    rollback();
    msg('No se pudo guardar. El registro anterior se conserva.');
  });
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest?.('[data-cya-activity][data-cya-client]');
  if(!button)return;
  e.stopPropagation();e.preventDefault();
  open(button.dataset.cyaClient,button.dataset.cyaActivity);
 },true);
 window.__cyaClientActivitiesV2={STEPS,statuses,flags,documents,fullyCompleted,reconcileCompleted,renderMini,renderFull,open,close};
 window.cyaRenderActivitiesMini=renderMini;
 window.cyaRenderActivitiesFull=renderFull;
})();
