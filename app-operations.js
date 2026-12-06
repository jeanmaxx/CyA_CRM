/* Appointment, office and account workflow. */
function esCuentaBBVA(banco){return /\bbbva\b/i.test(banco||'');}
function actualizarNivelBBVA(){const el=document.getElementById('bbva-level-wrap');if(el)el.hidden=!esCuentaBBVA(getVal('fc-banco'));}
const prepareDatesPrevious=prepararFechasCliente;
prepararFechasCliente=function(c){
 for(const id of ['fc-fecha-alta','fc-afore'])document.getElementById(id)?.closest('.form-group')?.remove();
 prepareDatesPrevious(c);
 const tabs=document.getElementById('modal-tabs');
 if(!document.getElementById('tab-cita-afore')){
 tabs.insertAdjacentHTML('beforeend',`<div class="tab" onclick="switchTab('tab-cita-afore',2)">Cita AFORE</div><div class="tab" onclick="switchTab('tab-contratos-alta',3)">Contratos y alta</div>`);
 document.getElementById('tab-datos-extra').insertAdjacentHTML('afterend','<div class="tab-panel" id="tab-cita-afore"></div><div class="tab-panel" id="tab-contratos-alta"></div>');
 }
 const alta=document.getElementById('tab-contratos-alta'),cita=document.getElementById('tab-cita-afore');
 alta.append(document.getElementById('client-real-dates'));
 alta.append(document.getElementById('fc-fecha-alta').closest('.form-group'));
 cita.append(document.getElementById('fc-afore').closest('.form-group'));
 cita.append(document.getElementById('fc-fecha-biometrica').closest('.form-group'));
 alta.append(document.getElementById('fc-fecha-solicitud-manual').closest('.form-group'));
 document.getElementById('client-afore-fields')?.remove();
 document.getElementById('fc-fecha-solicitud-manual').previousElementSibling.textContent='Fecha real de solicitud de dinero AFORE';
 document.getElementById('fc-fecha-solicitud-manual').nextElementSibling.textContent='Se conserva por separado de la fecha prevista: alta + 45 días.';
 document.getElementById('fc-fecha-biometrica').nextElementSibling.textContent='La cita se guardará también en Agenda.';
 document.getElementById('afore-extra')?.remove();
 cita.insertAdjacentHTML('beforeend',`<div id="afore-extra"><div class="form-row"><div class="form-group"><label class="form-label">Hora de la cita</label><input class="form-input" id="fc-hora-afore" type="time" value="${esc(c?.horaBiometrica||'')}"></div>${contractTextField('fc-sucursal-afore','Sucursal o modalidad',c?.sucursalAfore||'')}</div><div id="afore-directory-preview"></div></div>`);
 window.CyaInstitutionCatalogs?.bind(document.getElementById('fc-afore'),'afore');
 window.CyaInstitutionCatalogs?.bind(document.getElementById('fc-banco'),'banco');
 document.getElementById('fc-afore').onchange=mostrarDirectorioAfore;mostrarDirectorioAfore();
 document.getElementById('fc-clabe').closest('.form-group').hidden=true;
 document.getElementById('bbva-level-wrap')?.remove();
 document.getElementById('fc-banco').closest('.form-row').insertAdjacentHTML('beforeend',`<div class="form-group" id="bbva-level-wrap"><label class="form-label">Nivel de cuenta BBVA</label><select class="form-select" id="fc-nivel-bbva"><option value="">Sin especificar</option>${['2','4'].map(n=>`<option value="${n}" ${String(c?.nivelCuentaBBVA)===n?'selected':''}>Nivel ${n}</option>`).join('')}</select></div>`);
 document.getElementById('fc-banco').addEventListener('input',actualizarNivelBBVA);actualizarNivelBBVA();
};
const DIRECTORIO_AFORE_BASE={"Azteca": {"web": "https://www.aforeazteca.com.mx/", "telefono": "55 3099 8031", "documentos": "Estar registrado y contar con expediente electrónico. Presentar el documento oficial que respalde el dato a modificar; los documentos dependen de la corrección solicitada. Confirmar al agendar.", "fuenteDocumentos": "https://www.aforeazteca.com.mx/tramites/modificacion-y-actualizacion-de-datos"}, "Banamex": {"web": "https://www.aforebanamex.com.mx/", "telefono": "55 2262 3673", "documentos": "Original de identificación vigente (INE o pasaporte), comprobante de domicilio de hasta 3 meses, constancia de situación fiscal, CURP impresa y número telefónico. Confirmar requisitos de la cita y del dato a actualizar.", "fuenteDocumentos": "https://www.banamex.com/afore/actualizar-datos-expediente-afore.html"}, "Inbursa": {"web": "https://www.inbursa.com/sites/gfi/home", "telefono": "55 5447 8000 / 800 909 0000", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}, "Invercap": {"web": "https://www.invercap.com.mx/", "telefono": "55 4747 8000", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}, "PensionISSSTE": {"web": "https://www.pensionissste.gob.mx/", "telefono": "55 5062 0555 / 800 400 1000 / 800 400 2000", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}, "Principal": {"web": "https://principal.com.mx/afore", "telefono": "81 8056 4624", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}, "Profuturo": {"web": "https://www.profuturo.mx/", "telefono": "55 5809 6555 / 800 715 5555", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}, "SURA": {"web": "https://afore.suramexico.com/afore/", "telefono": "443 310 8192", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}, "XXI Banorte": {"web": "https://www.xxi-banorte.com/", "telefono": "55 2000 1994", "documentos": "Referencia general: identificación oficial vigente y documento que acredite el dato que se corregirá (por ejemplo CURP, acta de nacimiento, RFC o domicilio). La lista particular debe confirmarse con la AFORE al agendar.", "fuenteDocumentos": "https://www.consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=6"}};
function fichaAfore(nombre){return store.configuracion.directorioAfore?.[nombre]||DIRECTORIO_AFORE_BASE[nombre]||{};}
function fichaAforeHTML(nombre){const a=fichaAfore(nombre);const url=/^https:\/\//.test(a.web||'')?a.web:'';return `<div class="card"><div class="card-body"><strong>${esc(nombre||'Selecciona una AFORE')}</strong><p>${url?`<a href="${esc(url)}" target="_blank" rel="noopener">Página oficial</a>`:'Página: pendiente de registrar'}</p><p>Teléfono: ${esc(a.telefono||'Pendiente de registrar')}</p><p style="white-space:pre-wrap">Documentos para actualización de expediente:<br>${esc(a.documentos||'Pendientes de verificar con la AFORE o sucursal.')}</p>${a.fuenteDocumentos?`<a href="${esc(a.fuenteDocumentos)}" target="_blank" rel="noopener">Consultar referencia documental</a>`:''}</div></div>`;}
function mostrarDirectorioAfore(){const el=document.getElementById('afore-directory-preview');if(el)el.innerHTML=fichaAforeHTML(getVal('fc-afore'));}
function sincronizarCitaAfore(c){
 store.agenda||=[];const id='ev_cita_afore_'+c.id;
 const previous=store.agenda.find(e=>e.id===id);
 // Replace old automatic reminders only; independently entered events are preserved.
 store.agenda=store.agenda.filter(e=>!(e.clienteId===c.id&&e.autoGenerado&&String(e.id).startsWith('ev_afore_')&&/biom[eé]trica/i.test(e.titulo||'')));
 if(!c.fechaBiometrica||c.descartado||c.archivado){if(previous)previous.cancelarRecordatorio=true;return;}
 const data={id,regla:'cita_afore',titulo:'Cita AFORE'+(c.afore?' '+c.afore:'')+' — '+c.nombre,tipo:'cita',fecha:c.fechaBiometrica,hora:c.horaBiometrica||null,notas:c.sucursalAfore||'',clienteId:c.id,asesorId:c.asesorId||null,autoGenerado:true,cancelarRecordatorio:false};
 if(previous){const moved=previous.fecha!==data.fecha||previous.hora!==data.hora;Object.assign(previous,data);if(moved)previous.completado=false;}
 else {const etapas=stagesFor(c.servicio);const actualizada=etapas.findIndex(s=>s.id==='afore_actualizada');store.agenda.push({...data,completado:actualizada>=0&&etapas.findIndex(s=>s.id===c.etapa)>=actualizada});}
}
const syncDatesPrevious=sincronizarFechasCliente;
sincronizarFechasCliente=function(c,anterior){syncDatesPrevious(c,anterior);sincronizarCitaAfore(c);sincronizarFlujoInicialCliente(c);if(!c.fechaAltaAfore){store.agenda.filter(e=>e.clienteId===c.id&&e.regla==='solicitud_45'&&!e.completado).forEach(e=>e.cancelarRecordatorio=true);}};
verificarAlertasAFOREDiarias=function(){for(const c of store.clientes||[])sincronizarCitaAfore(c);saveStore();};
fechaSolicitudCliente=function(c){
  if(c?.servicio!=='retiro_desempleo')return '';
  return c.fechaSolicitudManual||c.fechaSolicitudRealizada||c.fechaRetiroEstimada||(c.fechaAltaAfore?sumarDiasISO(c.fechaAltaAfore,45):'');
};
function etiquetaSolicitudCliente(c){
  if(c?.servicio!=='retiro_desempleo')return '—';
  const fecha=fechaSolicitudCliente(c);
  return fecha?fmtDate(fecha):'Confirmar fecha de alta';
}

const siguienteAccionPrevious=obtenerSiguienteAccion;
obtenerSiguienteAccion=function(cliente,referencia=new Date()){
 if(cliente?.servicio==='retiro_desempleo'&&!cliente.descartado&&!cliente.archivado&&!cliente.devueltoAProspectos){
  const base={clienteId:cliente.id,etapa:cliente.etapa,nombre:cliente.nombre||'Cliente',tipo:'avanzar',tono:'normal',prioritariaAgenda:true};
  if(cliente.etapa==='generando_contrato')return {...base,clave:'enviar_firma',grupo:'Enviar a firmas',boton:'Marcar enviado a firma',detalle:'Contrato por enviar'};
  if(cliente.etapa==='contrato_firmas')return {...base,clave:'confirmar_firma',grupo:'Confirmar contrato firmado',boton:'Confirmar firma',detalle:'Contrato enviado a firma'};
  if(cliente.etapa==='contrato_firmado')return {...base,clave:'confirmar_alta',grupo:'Confirmar alta',boton:'Confirmar alta',detalle:'Contrato firmado'};
 }
 return siguienteAccionPrevious(cliente,referencia);
};
function procesoPendienteCliente(c){return obtenerSiguienteAccion(c)?.boton||'Sin proceso pendiente';}
function datosFlujoInicial(c){return [
 {etapa:'generando_contrato',regla:'flujo_enviar_firma',titulo:'Enviar contrato a firma — '+c.nombre,boton:'Marcar enviado a firma'},
 {etapa:'contrato_firmas',regla:'flujo_confirmar_firma',titulo:'Confirmar contrato firmado — '+c.nombre,boton:'Confirmar firma'},
 {etapa:'contrato_firmado',regla:'flujo_confirmar_alta',titulo:'Confirmar alta — '+c.nombre,boton:'Confirmar alta'},
];}
function sincronizarFlujoInicialCliente(c){
 if(c.servicio!=='retiro_desempleo')return;
 store.agenda||=[];const stages=stagesFor(c.servicio),idx=stages.findIndex(s=>s.id===c.etapa);
 for(const [paso,def] of datosFlujoInicial(c).entries()){
  const id='ev_'+def.regla+'_'+c.id;let e=store.agenda.find(x=>x.id===id);
  if(c.archivado||c.descartado||c.devueltoAProspectos){if(e)e.cancelarRecordatorio=true;continue;}
  if(idx<paso)continue;
  if(idx>paso&&!e)continue;
  if(!e){e={id,regla:def.regla,titulo:def.titulo,tipo:'recordatorio',fecha:fechaISOLocal(new Date()),hora:'09:00',notas:'Seguimiento prioritario del inicio del trámite.',clienteId:c.id,asesorId:c.asesorId||null,autoGenerado:true,completado:false,cancelarRecordatorio:false};store.agenda.push(e);}
  e.titulo=def.titulo;e.asesorId=c.asesorId||e.asesorId||null;e.cancelarRecordatorio=false;
  const completo=idx>paso;
  if(completo&&!e.completado)e.completadoEn=new Date().toISOString();
  e.completado=completo;
 }
}
function botonEventoAgenda(e){return datosFlujoInicial({nombre:''}).find(x=>x.regla===e?.regla)?.boton||'✓ Hecho';}
const completarEventoPrevious=completarEvento;
completarEvento=async function(id){const e=store.agenda.find(x=>x.id===id);if(e?.regla?.startsWith('flujo_')&&e.clienteId)return avanzarEtapa(e.clienteId);return completarEventoPrevious(id);};
const repairPrevious=typeof cloudRepairOperationalOwnership==='function'?cloudRepairOperationalOwnership:()=>false;
cloudRepairOperationalOwnership=function(){const before=JSON.stringify(store.agenda);const changed=repairPrevious();for(const c of store.clientes||[])sincronizarFlujoInicialCliente(c);return changed||before!==JSON.stringify(store.agenda);};
async function guardarFechasContratoAlta(id){const c=store.clientes.find(c=>c.id===id);if(!c)return;const firma=leerFechaMX('perfil-firma'),alta=leerFechaMX('perfil-alta');if(firma===null||alta===null)return;if(firma>fechaISOLocal(new Date())||alta>fechaISOLocal(new Date()))return showToast('Las fechas reales no pueden estar en el futuro','warn');const old=cloudCleanObject(c);c.fechaFirmaContrato=firma;c.fechaAltaAfore=alta;sincronizarFechasCliente(c,old);try{await cloudSyncNow({throwOnError:true});showToast('Fechas guardadas en el historial','success');renderPage(currentPage);}catch(e){showToast('Fechas pendientes de guardar','warn');}}
function oficinasEmpresa(){const rows=store.configuracion.oficinas||[];if(rows.length)return rows;return [{id:'principal',nombre:'Oficina principal',domicilio:store.configuracion.empresa_domicilio||privateContractTemplate?.defaults?.empresa_domicilio||'',ciudad:store.configuracion.ciudad_contrato||privateContractTemplate?.defaults?.ciudad_contrato||''}];}
function oficinaElegida(){const o=oficinasEmpresa().find(o=>o.id===getVal('ct-oficina'));if(!o)return;setVal('ct-word-empresa-dom',o.domicilio);setVal('ct-word-ciudad',o.ciudad);const address=document.getElementById('ct-office-address');if(address)address.textContent=o.domicilio;invalidarContratoActual();}
const contractClientPrevious=onContratoClienteChange;
onContratoClienteChange=function(){contractClientPrevious();const slot=document.getElementById('ct-office-slot');if(!slot)return;const offices=oficinasEmpresa();slot.innerHTML=`<div class="form-group"><label class="form-label">Oficina para este contrato</label><select class="form-select" id="ct-oficina" onchange="oficinaElegida()">${offices.map(o=>`<option value="${esc(o.id)}">${esc(o.nombre)}</option>`).join('')}</select></div><div class="contract-office-address" id="ct-office-address"></div>`;const preferred=store.configuracion.oficinaPorAsesor?.[sesionActiva?.id];if(offices.some(o=>o.id===preferred))setVal('ct-oficina',preferred);oficinaElegida();};
const configPrevious=renderConfiguracion;
renderConfiguracion=function(){let html=configPrevious();const offices=oficinasEmpresa();html=html.replace('<button class="btn btn-primary" onclick="guardarConfigEmpresa()">',`<div class="form-group"><label class="form-label">Oficinas · una por línea: nombre | domicilio | ciudad</label><textarea class="form-textarea" id="cfg-oficinas" rows="5">${esc(offices.map(o=>[o.nombre,o.domicilio,o.ciudad].join(' | ')).join('\n'))}</textarea></div><button class="btn btn-primary" onclick="guardarConfigEmpresa()">`);return html+`<div class="card"><div class="card-header">Directorio AFORE</div><div class="card-body">${AFORE_OPTIONS.map((n,i)=>{const a=fichaAfore(n);return `<details><summary>${esc(n)}</summary>${contractTextField('dir-web-'+i,'Página web (https://)',a.web||'')}${contractTextField('dir-tel-'+i,'Teléfono',a.telefono||'')}<label class="form-label">Documentos para actualización de expediente</label><textarea class="form-textarea" id="dir-docs-${i}">${esc(a.documentos||'')}</textarea></details>`;}).join('')}<button class="btn btn-primary" onclick="guardarDirectorioAfore()">Guardar directorio</button></div></div>`;};
guardarConfigEmpresa=async function(){if(!isTechnicalAdmin())return;const rows=getVal('cfg-oficinas').split('\n').filter(s=>s.trim()).map(s=>s.split('|').map(v=>v.trim()));if(rows.some(r=>r.length!==3||r.some(v=>!v)))return showToast('Cada oficina requiere nombre | domicilio | ciudad','warn');const old=oficinasEmpresa();store.configuracion.oficinas=rows.map(([nombre,domicilio,ciudad])=>({id:old.find(o=>o.nombre===nombre)?.id||crypto.randomUUID(),nombre,domicilio,ciudad}));Object.assign(store.configuracion,{empresa_nombre:getVal('cfg-empresa-nombre'),empresa_representante:getVal('cfg-empresa-rep'),empresa_domicilio:getVal('cfg-empresa-dom'),ciudad_contrato:getVal('cfg-ciudad')});try{await cloudSyncNow({throwOnError:true});showToast('Oficinas guardadas','success');}catch(e){showToast('Cambios pendientes de guardar','warn');}};
async function guardarDirectorioAfore(){if(!isTechnicalAdmin())return;const entries={};for(const [i,n] of AFORE_OPTIONS.entries()){const web=getVal('dir-web-'+i).trim();if(web&&!/^https:\/\//.test(web))return showToast('Utiliza direcciones https://','warn');entries[n]={web,telefono:getVal('dir-tel-'+i),documentos:getVal('dir-docs-'+i)};}store.configuracion.directorioAfore=entries;try{await cloudSyncNow({throwOnError:true});showToast('Directorio guardado','success');}catch(e){showToast('Directorio pendiente de guardar','warn');}}

const exportarJSONAnterior=exportar;
const accountPrevious=renderMiCuenta;
renderMiCuenta=function(){setTimeout(cargarPanelRespaldos,0);return accountPrevious()+`<div class="card"><div class="card-header">Respaldos${isTechnicalAdmin()?' y recuperación':''}</div><div class="card-body"><p>Genera un archivo con los registros que tu cuenta tiene autorizados y sus documentos disponibles.</p><button class="btn btn-primary" id="backup-now" onclick="generarRespaldoCompleto()">Respaldar ahora</button><button class="btn" onclick="exportarJSONAnterior()">Descargar copia JSON</button><button class="btn" onclick="descargarCapturasPendientes()">Descargar capturas pendientes</button><div id="backup-panel"></div>${isTechnicalAdmin()?'<button class="btn" onclick="cargarPapelera()">Ver papelera de recuperación</button><div id="recovery-panel"></div>':''}</div></div>`;};
async function generarRespaldoCompleto(){const btn=document.getElementById('backup-now');if(btn)btn.disabled=true;try{await cloudSyncNow({throwOnError:true});const {data,error}=await supabaseClient.functions.invoke('crm-backup',{body:{}});if(error||data?.error)throw new Error(error?.message||data.error);const result=data.results?.[0];if(!result||result.status==='failed')throw new Error(result?.error||'No se confirmó el respaldo');showToast('Respaldo verificado y guardado. Ya puedes descargarlo.','success');await cargarPanelRespaldos();}catch(e){showToast('No se completó el respaldo: '+e.message,'warn');}finally{if(btn)btn.disabled=false;}}
exportar=generarRespaldoCompleto;
async function descargarRespaldo(path){const {data,error}=await supabaseClient.storage.from('crm-backups').download(path);if(error)return showToast('No se pudo descargar el respaldo: '+error.message,'warn');const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download='CRM-respaldo-'+path.split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
async function cargarPanelRespaldos(){const el=document.getElementById('backup-panel');if(!el)return;const {data,error}=await supabaseClient.from('backup_runs').select('*').order('started_at',{ascending:false}).limit(1000);if(error){el.textContent='No se pudo consultar el historial de respaldos.';return;}const runs=data||[];const names={complete:'Completado',external_pending:'Copia interna completa · Drive pendiente de conectar',external_failed:'Copia interna completa · falló Drive',failed:'Falló',running:'En proceso'};el.innerHTML=`<p>${isTechnicalAdmin()?'Respaldo diario programado a la 01:00, hora de Querétaro. La copia externa solo se confirma cuando Drive recibe el archivo.':''}</p>${runs.slice(0,15).map(r=>`<p>${esc(fmtDateTime(r.started_at))} · ${r.kind==='daily'?'Automático':'Manual'} · ${esc(names[r.status]||r.status)} ${r.path?`<button class="btn" data-path="${esc(r.path)}" onclick="descargarRespaldo(this.dataset.path)">Descargar ZIP</button>`:''}</p>`).join('')||'<p>Todavía no hay respaldos registrados.</p>'}${isTechnicalAdmin()?`<div class="table-wrap"><table><thead><tr><th>Asesor</th><th>Último respaldo manual registrado</th></tr></thead><tbody>${store.asesores.map(a=>{const latest=runs.find(r=>r.actor_id===a.id&&r.kind==='manual'&&r.status==='complete');return `<tr><td>${esc(a.nombre)}</td><td>${latest?esc(fmtDateTime(latest.started_at)):'Sin respaldo manual en el historial consultado'}</td></tr>`;}).join('')}</tbody></table></div>`:''}`;}
async function cargarPapelera(){if(!isTechnicalAdmin())return;const el=document.getElementById('recovery-panel');const {data,error}=await supabaseClient.from('recovery_records').select('id,table_name,record_id,snapshot,occurred_at,actor_id').eq('operation','DELETE').order('occurred_at',{ascending:false}).limit(100);if(error){el.textContent=error.message;return;}el.innerHTML=(data||[]).map(r=>`<p>${esc(r.snapshot.name||r.snapshot.title||r.record_id)} · ${esc(fmtDateTime(r.occurred_at))} · ${esc(store.asesores.find(a=>a.id===r.actor_id)?.nombre||'Sistema')} <button class="btn" onclick="restaurarRegistro('${r.id}')">Restaurar</button></p>`).join('')||'<p>Sin registros en la papelera.</p>';}
async function restaurarRegistro(id){if(!isTechnicalAdmin())return;try{await cloudSyncNow({throwOnError:true});const {data:r,error}=await supabaseClient.from('recovery_records').select('*').eq('id',id).single();if(error)throw error;if(!confirm('¿Restaurar '+(r.snapshot.name||r.snapshot.title||'este registro')+'? No se reemplazará un registro existente.'))return;const row={...r.snapshot};delete row.updated_at;const {error:saveError}=await supabaseClient.rpc('crm_save_changes',{operations:[{table:r.table_name,id:r.record_id,row,expected:null}]});if(saveError)throw saveError;await cloudLoadStore();syncInitialize(sesionActiva.id);showToast('Registro recuperado','success');await cargarPapelera();}catch(e){showToast('No se pudo recuperar: '+e.message,'warn');}}
