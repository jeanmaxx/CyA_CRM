const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// Simulación local: prueba ambos contextos sin clientes reales ni conexión a WhatsApp.
const fields={};
function field(id){
  const classes=new Set(id==='modal-perfil'?['open']:[]);
  return {id,value:'',dataset:{},innerHTML:'',textContent:'',style:{},
    classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v)},
    addEventListener(){},setAttribute(){},querySelectorAll(){return [];},insertAdjacentElement(_where,el){fields[el.id]=el;}};
}
for(const id of ['modal-perfil','lead-tel','lead-nombre','cya-wa-main-buttons',
  'cya-wa-reject-buttons','cya-wa-reject-label','cya-wa-block-list','cya-wa-center-person'])fields[id]=field(id);
fields['lead-tel'].value='5551234567';
fields['lead-nombre'].value='PROSPECTO DEMO';
const document={
  getElementById:id=>fields[id]||null,
  querySelectorAll:()=>[],querySelector:()=>null,
  createElement:()=>field(''),
  addEventListener(){},
  documentElement:{},
  body:{appendChild:el=>{fields[el.id]=el;}},
  head:{appendChild:el=>{fields[el.id]=el;}}
};
const now=new Date();
const alta=new Date(now.getFullYear(),now.getMonth(),now.getDate()-20);
const toISO=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const store={
  plantillas:[],
  leads:[{id:'lead-1',nombre:'Prospecto Demo',telefono:'5551234567',estado:'semanas'}],
  clientes:[{id:'client-1',nombre:'CLIENTE DE PRUEBA',telefono:'4421234567',fechaAltaAfore:toISO(alta),servicio:'retiro_desempleo',etapa:'dado_alta'}]
};
const opened=[],closed=[],persisted=[];
const window={
  open:url=>{opened.push(url);return {opener:null};}
};
const scope=vm.createContext({
  window,document,store,navigator:{clipboard:{writeText:async()=>{}}},
  MutationObserver:class{observe(){}},requestAnimationFrame:()=>{},
  setInterval:()=>1,clearInterval:()=>{},setTimeout:()=>1,
  sesionActiva:{nombre:'Asesor Demo'},
  asesorNombreCompleto:()=> 'Asesor Demo',
  showToast:()=>{},saveStore:()=>persisted.push(true),
  closeModal:id=>closed.push(id),navigate:()=>{},
  escapeHTMLBasico:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
});
vm.runInContext("let editingLeadId='lead-1'; let perfilClienteActivo='client-1';",scope);
vm.runInContext(fs.readFileSync('app-whatsapp-message-center.js','utf8'),scope);
assert.equal(typeof window.cyaAbrirWhatsAppCliente,'function');
assert.equal(typeof window.cyaAbrirCentroMensajesWhatsApp,'function');
assert.equal(store.plantillas.filter(p=>p.id==='pl_wa_alta_15_1').length,1);
assert.match(fs.readFileSync('app/index.html','utf8'),/id="perfil-whatsapp-btn"[^>]*onclick="cyaAbrirWhatsAppCliente\(\)"/);
window.cyaAbrirWhatsAppCliente();
assert.equal(window.cyaTipoContactoWhatsApp(),'client');
assert.match(fields['cya-wa-center-person'].textContent,/Cliente: CLIENTE DE PRUEBA/);
assert.match(fields['cya-wa-reject-buttons'].innerHTML,/Seguimiento alta/);
assert.match(fields['cya-wa-main-buttons'].innerHTML,/Finalización/);
assert.match(fields['cya-wa-main-buttons'].innerHTML,/Bienvenida/);
assert.match(fields['cya-wa-reject-buttons'].innerHTML,/IMSS activo/);
assert.equal((fields['cya-wa-main-buttons'].innerHTML.match(/data-cya-wa-group=/g)||[]).length,7,'Seven follow-up categories including Aprobado Corto');
assert.equal((fields['cya-wa-reject-buttons'].innerHTML.match(/data-cya-wa-group=/g)||[]).length,6,'Six future/nonviable categories');
assert.match(fields['cya-wa-block-list'].innerHTML,/Han transcurrido 20 días/);
assert.match(fields['cya-wa-block-list'].innerHTML,/¡Hola, Cliente!/);
const textArea=fields['cya-wa-block-list'].innerHTML.match(/id="cya-wa-text-0"[^>]*>([\s\S]*?)<\/textarea>/);
assert(textArea,'No se generó el mensaje editable');
fields['cya-wa-text-0']=field('cya-wa-text-0');
fields['cya-wa-text-0'].value=textArea[1].replace(/&amp;/g,'&').replace(/&#39;/g,"'");
window.cyaAbrirBloqueWhatsApp(0);
assert.match(opened[0],/^https:\/\/wa.me\/524421234567\?text=/);
assert.match(decodeURIComponent(opened[0]),/¡Hola, Cliente!/);
assert.doesNotMatch(decodeURIComponent(opened[0]),/Prospecto Demo/);
window.cyaCerrarCentroMensajesWhatsApp();
window.cyaAbrirWhatsAppCliente('finalizacion');
assert.equal((fields['cya-wa-block-list'].innerHTML.match(/data-cya-wa-part="/g)||[]).length,3,'Multiple messages must be selectable tabs, not stacked textareas');
assert.equal((fields['cya-wa-block-list'].innerHTML.match(/<textarea/g)||[]).length,1,'One editable message at a time');
window.cyaEditarPlantillaWhatsAppSeleccionada();
assert.equal(closed.at(-1),'modal-perfil','Editar plantilla debe cerrar expediente, no prospecto');
window.cyaAbrirCentroMensajesWhatsApp('revision');
assert.equal(window.cyaTipoContactoWhatsApp(),'lead');
assert.match(fields['cya-wa-center-person'].textContent,/Prospecto: Prospecto Demo/);
assert.doesNotMatch(fields['cya-wa-main-buttons'].innerHTML,/15 días después del alta/);
assert.match(fields['cya-wa-block-list'].innerHTML,/Prospecto/);
window.cyaCerrarCentroMensajesWhatsApp();
store.clientes[0].fechaAltaAfore=toISO(now);
window.cyaAbrirWhatsAppCliente();
assert.match(fields['cya-wa-block-list'].innerHTML,/faltan 15 días/);
window.cyaCerrarCentroMensajesWhatsApp();
const fourteen=new Date(now.getFullYear(),now.getMonth(),now.getDate()-14);
store.clientes[0].fechaAltaAfore=toISO(fourteen);
window.cyaAbrirWhatsAppCliente();
assert.match(fields['cya-wa-block-list'].innerHTML,/falta 1 día/);
window.cyaCerrarCentroMensajesWhatsApp();
const fifteen=new Date(now.getFullYear(),now.getMonth(),now.getDate()-15);
store.clientes[0].fechaAltaAfore=toISO(fifteen);
window.cyaAbrirWhatsAppCliente();
assert.match(fields['cya-wa-block-list'].innerHTML,/Han transcurrido 15 días/);
assert.doesNotMatch(fields['cya-wa-block-list'].innerHTML,/falta 1 día/);
window.cyaCerrarCentroMensajesWhatsApp();
store.clientes[0].fechaAltaAfore='';
window.cyaAbrirWhatsAppCliente();
assert.match(fields['cya-wa-block-list'].innerHTML,/No hay una fecha de alta válida/);
// Phase 5: the 12-step operational deposit can recommend finalization even when
// the legacy stage has not been advanced. This is a suggestion only: no payment
// or commission field is mutated and sending remains manual.
window.cyaCerrarCentroMensajesWhatsApp();
store.clientes[0].fechaAltaAfore=toISO(alta);
store.clientes[0].etapa='dado_alta';
store.clientes[0].estadoPago='Pendiente';
store.clientes[0].etapasOperativasV2={deposito:{done:true,fecha:toISO(now)}};
window.cyaAbrirWhatsAppCliente();
assert.match(fields['cya-wa-block-list'].innerHTML,/Finalización \(1\/3\)/);
assert.equal(store.clientes[0].estadoPago,'Pendiente','WhatsApp cannot collect fees');
window.cyaCerrarCentroMensajesWhatsApp();
store.clientes[0].etapasOperativasV2={honorarios:{done:true,verifiedExternally:true}};
window.cyaAbrirWhatsAppCliente();
assert.match(fields['cya-wa-block-list'].innerHTML,/Han transcurrido 20 días/,'External fee verification is not paid status');
window.cyaCerrarCentroMensajesWhatsApp();
// The archived reason, not a guessed date, selects the default editable message.
const archiveLead=store.leads[0];
const openedBeforeArchive=opened.length;
const activeArchiveTemplate=()=>fields['cya-wa-block-list'].innerHTML.match(/data-cya-wa-part="(\d+)" aria-pressed="true"/)?.[1];
Object.assign(archiveLead,{estado:'archivado',causaArchivoId:'retiro_5_cuestionario',causaArchivo:'Retiro menor a 5 años · Cuestionario'});
const unverified=JSON.stringify(archiveLead);
assert.equal(window.cyaAbrirWhatsAppArchivado(archiveLead.id,'retiro_5'),true);
assert.equal(activeArchiveTemplate(),'1','Questionnaire archive selects the self-reported template first');
assert.match(fields['cya-wa-block-list'].innerHTML,/Según tus respuestas, por ahora no cumples el requisito/);
assert.match(fields['cya-wa-block-list'].innerHTML,/Si no recuerdas la fecha exacta, avísanos/);
assert.equal(JSON.stringify(archiveLead),unverified,'Opening WhatsApp does not change the unverified record');
window.cyaSeleccionarMensajeWhatsApp(0);
assert.equal(activeArchiveTemplate(),'0','The standard template remains manually selectable');
window.cyaCerrarCentroMensajesWhatsApp();
Object.assign(archiveLead,{causaArchivoId:'retiro_menos_5',causaArchivo:'Retiró hace menos de 5 años',fechaUltimoRetiro:'2025-02-12'});
assert.equal(window.cyaAbrirWhatsAppArchivado(archiveLead.id,'retiro_5'),true);
assert.equal(activeArchiveTemplate(),'0','Verified withdrawal keeps its usual template');
const questionnaire=store.plantillas.find(tpl=>tpl.id==='pl_wa_retiro_5_cuestionario');
questionnaire.texto='Texto personalizado: por favor, confirma cuándo retiraste.';
Object.assign(archiveLead,{causaArchivoId:'retiro_5_cuestionario',causaArchivo:'Retiro menor a 5 años · Cuestionario'});
delete archiveLead.fechaUltimoRetiro;
assert.equal(window.cyaAbrirWhatsAppArchivado(archiveLead.id,'retiro_5'),true);
assert.match(fields['cya-wa-block-list'].innerHTML,/Texto personalizado/,'Saved edits to the questionnaire template are preserved');
assert.equal(opened.length,openedBeforeArchive,'Opening archived message previews never opens WhatsApp or sends a message');
window.cyaCerrarCentroMensajesWhatsApp();
assert.equal(store.plantillas.some(t=>t.id==='pl_wa_aprobados_sin_cierre_1'),false,'Never seed a CyA follow-up for other tenants');
assert.match(fields['cya-wa-main-buttons'].innerHTML,/data-cya-wa-group="aprobado_corto"/);
scope.CA_ORG_ID='ca000000-0000-4000-8000-000000000001';
Object.assign(archiveLead,{estado:'archivado',causaArchivoId:'imss_activo',causaArchivo:'Tiene IMSS activo'});
const beforeImss=JSON.stringify(archiveLead);
window.cyaAbrirWhatsAppArchivado(archiveLead.id,'imss_activo');
assert.equal(activeArchiveTemplate(),'1','IMSS archive opens questionnaire by default');
assert.match(fields['cya-wa-block-list'].innerHTML,/en el cuestionario nos comentaste/);
window.cyaSeleccionarMensajeWhatsApp(0);
assert.equal(activeArchiveTemplate(),'0','Verified message remains selectable');
window.cyaAbrirWhatsAppProspectoPorId(archiveLead.id,'imss_activo');
assert.equal(activeArchiveTemplate(),'1','Direct prospect message opens questionnaire too');
assert.equal(JSON.stringify(archiveLead),beforeImss);
assert.equal(opened.length,openedBeforeArchive);
window.cyaCerrarCentroMensajesWhatsApp();
const approved={id:'approved-demo',nombre:'Prueba Aprobada',telefono:'5551234567',estado:'aprobado'};
store.leads.push(approved);
const short=store.plantillas.find(t=>t.id==='pl_wa_aprobado_corto_1');
short.texto='Texto corto personalizado para {{NOMBRE}}';
window.cyaAbrirWhatsAppProspectoPorId(approved.id);
assert.match(fields['cya-wa-main-buttons'].innerHTML,/data-cya-wa-group="aprobados_sin_cierre">Aprobados sin cierre/);
assert.doesNotMatch(fields['cya-wa-main-buttons'].innerHTML,/data-cya-wa-group="aprobado_corto"/);
assert.match(fields['cya-wa-block-list'].innerHTML,/Aprobado corto.*Aprobado largo 1.*Aprobado largo 2/);
assert.match(fields['cya-wa-block-list'].innerHTML,/Texto corto personalizado para Prueba/);
window.cyaSeleccionarMensajeWhatsApp(1);
assert.match(fields['cya-wa-block-list'].innerHTML,/Gestión del monto máximo/);
window.cyaSeleccionarMensajeWhatsApp(2);
assert.match(fields['cya-wa-block-list'].innerHTML,/Respaldo legal/);
window.cyaAbrirWhatsAppProspectoPorId(approved.id,'aprobados_sin_cierre');
assert.match(fields['cya-wa-block-list'].innerHTML,/¿Le interesa continuar con nosotros\?/);
assert.match(fields['cya-wa-block-list'].innerHTML,/Asesor Demo/);
assert.equal(approved.estado,'aprobado','Preview does not archive the prospect');
assert.equal(opened.length,openedBeforeArchive,'Preview does not contact the prospect');
assert.equal(store.plantillas.filter(t=>t.id==='pl_wa_aprobados_sin_cierre_1').length,1);
assert.equal(short.texto,'Texto corto personalizado para {{NOMBRE}}','Approved short was not overwritten');
const waSource=fs.readFileSync('app-whatsapp-message-center.js','utf8');
assert.match(waSource,/class="cya-wa-nav"/,'navigation is grouped in the wide top area');
assert.match(waSource,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/,'Six category buttons per desktop row');
assert.match(waSource,/width:min\(1280px,calc\(100vw - 32px\)\)/,'Approved maximum modal width');
assert.match(waSource,/cya-wa-footer-copy/,'Icon-only copy in footer');
assert.match(waSource,/__cyaWhatsAppSindosIntegrated=true/,'SINDOS is integrated without a second legacy button');
assert.match(waSource,/aria-pressed=/,'selected group is accessible');
assert.doesNotMatch(waSource,/<div class="cya-wa-helper">/,'permanent explanatory block removed');
console.log('WhatsApp clientes: teléfono, 15 días, 12 actividades, finanzas separadas y navegación compacta OK');
