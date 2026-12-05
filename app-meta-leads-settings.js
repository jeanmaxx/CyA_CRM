/* Single per-advisor Meta Leads settings card, available in advertising and Mi cuenta. */
(function installMetaLeadSettings(){
  if(window.__cyaMetaLeadSettingsInstalled)return;
  window.__cyaMetaLeadSettingsInstalled=true;

  const sessionKey=()=>{
    const user=typeof sesionActiva!=='undefined'?sesionActiva:null;
    return user?.id?[String(typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:''),String(user.id)].join(':'):'';
  };
  const makeState=owner=>({owner,loading:false,loaded:false,integration:null,revealed:null,manualSyncKey:null,error:''});
  let state=makeState('');
  const sessionState=()=>{
    const key=sessionKey();
    if(key!==state.owner)state=makeState(key);
    return state;
  };
  const stillCurrent=initial=>initial===sessionState()&&Boolean(initial.owner);
  const hostNode=()=>sessionState().owner&&typeof document!=='undefined'?document.querySelector('[data-cya-meta-settings-host], .account-sections'):null;
  const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  async function invoke(body){
    if(typeof supabaseClient==='undefined'||!supabaseClient)throw new Error('Supabase no está disponible');
    const {data,error}=await supabaseClient.functions.invoke('manage-lead-integration',{body});
    if(error){let msg=error.message||'No se pudo gestionar la integración';try{if(error.context){const detail=await error.context.json();msg=detail?.error||msg;}}catch(_){}throw new Error(msg);}
    if(data?.error)throw new Error(data.error);
    return data;
  }

  async function refreshStatus(force=false){
    const owner=sessionState();
    if(!owner.owner||owner.loading||(!force&&owner.loaded))return;
    owner.loading=true;owner.error='';renderCard(true);
    try{const data=await invoke({action:'status'});if(stillCurrent(owner)){owner.integration=data.integration||null;owner.loaded=true;}}
    catch(error){if(stillCurrent(owner)){owner.error=error.message||String(error);owner.loaded=true;}}
    finally{if(stillCurrent(owner)){owner.loading=false;renderCard(true);}}
  }

  function statusText(){
    if(state.loading)return 'Consultando…';
    if(state.error)return 'No disponible';
    if(!state.integration)return 'Sin configurar';
    return state.integration.enabled?'Activa':'Desactivada';
  }

  function html(){
    const i=state.integration;const cfg=i?.config||{};const manualReady=Boolean(cfg.manualSyncConfigured);
    return `<section class="card cya-meta-settings-card" id="cya-meta-settings-card">
      <div class="cya-meta-settings-head"><div><strong>Leads Meta Ads</strong><span>Google Sheets → CRM · configuración personal</span></div><span class="cya-meta-settings-status ${i?.enabled?'is-on':''}">${safe(statusText())}</span></div>
      <div class="cya-meta-settings-body">
        <p>Vincula la hoja que recibe tus formularios de Meta. Los prospectos nuevos se asignarán a tu usuario y la fuente quedará como <strong>Meta Ads</strong>.</p>
        <div class="form-row"><div class="form-group"><label class="form-label">URL de Google Sheets</label><input class="form-input" id="cya-meta-sheet-url" value="${safe(cfg.sheetUrl||'')}" placeholder="https://docs.google.com/spreadsheets/d/..."></div><div class="form-group"><label class="form-label">Nombre de la pestaña (opcional)</label><input class="form-input" id="cya-meta-sheet-name" value="${safe(cfg.sheetName||'')}" placeholder="Hoja 1"></div></div>
        ${state.error?`<div class="cya-meta-settings-error">${safe(state.error)}</div>`:''}
        ${i?`<div class="cya-meta-settings-meta"><span>Último lead: <strong>${safe(i.last_received_at?(typeof fmtDateTime==='function'?fmtDateTime(i.last_received_at):i.last_received_at):'Aún no recibido')}</strong></span>${i.last_error?`<span>Último error: ${safe(i.last_error)}</span>`:''}</div>`:''}
        ${state.revealed?`<div class="cya-meta-secret"><strong>Datos para Google Apps Script</strong><label>CRM_ENDPOINT<input readonly value="${safe(state.revealed.endpoint)}" onclick="this.select()"></label><label>CRM_INTEGRATION_TOKEN<input readonly value="${safe(state.revealed.token)}" onclick="this.select()"></label><small>Guarda estos dos valores en Propiedades del script. El token solo se muestra al generarlo o renovarlo.</small></div>`:''}
        <div class="cya-meta-settings-actions">
          <button class="btn btn-primary" type="button" onclick="cyaMetaCrearORotar()">${i?'Renovar clave':'Crear integración'}</button>
          ${i?`<button class="btn" type="button" onclick="cyaMetaToggle()">${i.enabled?'Desactivar':'Activar'}</button>`:''}
          <button class="btn" type="button" onclick="cyaMetaRefrescar()">Actualizar estado</button>…6478 tokens truncated…new MutationObserver(removeLegacyRibbon);
  observer.observe(document.documentElement,{childList:true,subtree:true});
})();

// Load the organization-managed banners, messages and birthday personalization last,
// so its settings can safely override the static compatibility styles above.
(function loadDashboardCustomization(){
  if(document.querySelector('script[data-cya-dashboard-customization]'))return;
  const script=document.createElement('script');
  script.src='/app-dashboard-customization.js?v=20260919-routing1';
  script.async=false;
  script.dataset.cyaDashboardCustomization='1';
  document.head.appendChild(script);
})();

// Reorganize the technical administrator settings after the appearance module is ready.
(function loadTechnicalConfigWorkspace(){
  if(document.querySelector('script[data-cya-config-workspace]'))return;
  const script=document.createElement('script');
  script.src='/app-config-workspace.js?v=20260919-routing1';
  script.async=false;
  script.dataset.cyaConfigWorkspace='1';
  document.head.appendChild(script);
})();

// Personal administration and advisor performance are separate workspaces.
(function loadPersonnelWorkspace(){
  if(!document.querySelector('script[data-cya-personnel-styles]')){
    const styles=document.createElement('script');
    styles.src='/app-personnel-styles.js?v=20260919-routing1';
    styles.async=false;
    styles.dataset.cyaPersonnelStyles='1';
    document.head.appendChild(styles);
  }
  if(document.querySelector('script[data-cya-personnel-workspace]'))return;
  const script=document.createElement('script');
  script.src='/app-personnel-workspace.js?v=20260919-routing1';
  script.async=false;
  script.dataset.cyaPersonnelWorkspace='1';
  document.head.appendChild(script);
})();

// Collaborators follows the same global view selector as Dashboard, Prospectos and Clientes.
(function loadCollaboratorViewScope(){
  if(document.querySelector('script[data-cya-collaborator-view]'))return;
  const script=document.createElement('script');
  script.src='/app-collaborator-view.js?v=20261115-collab-whatsapp-f2';
  script.async=false;
  script.dataset.cyaCollaboratorView='1';
  document.head.appendChild(script);
})();

// Operational profile alerts: AFORE appointment remains required; bank alerts no longer imply
// that an account number or CLABE is required. The account level applies only to BBVA in the current model.
(function refineOperationalProfileAlerts(){
  if(window.__cyaOperationalProfileAlertsInstalled)return;
  window.__cyaOperationalProfileAlertsInstalled=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    if(typeof openPerfil!=='function'||typeof store==='undefined'){
      if(attempts>240)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    const openPerfilBase=openPerfil;
    openPerfil=function(id){
      const result=openPerfilBase.apply(this,arguments);
      const patch=()=>{
        const body=document.getElementById('perfil-body');
        const cliente=(store.clientes||[]).find(c=>c.id===id);
        if(!body||!cliente||cliente.servicio!=='retiro_desempleo')return;

        const alerts=[...body.querySelectorAll('.alerta-firma.alerta-amarilla')];
        let bankAlert=alerts.find(el=>/Falta cuenta bancaria completa|Falta capturar banco|Falta capturar nivel de cuenta BBVA/i.test(el.textContent||''));

        if(!cliente.banco){
          if(bankAlert) bankAlert.textContent='⚠ Falta capturar banco';
        }else if(typeof esCuentaBBVA==='function'&&esCuentaBBVA(cliente.banco)&&!cliente.nivelCuentaBBVA){
          if(!bankAlert){
            bankAlert=document.createElement('div');
            bankAlert.className='alerta-firma alerta-amarilla';
            const summary=body.querySelector('.profile-summary-grid');
            if(summary) body.insertBefore(bankAlert,summary);
            else body.appendChild(bankAlert);
          }
          bankAlert.textContent='⚠ Falta capturar nivel de cuenta BBVA';
        }else if(bankAlert){
          bankAlert.remove();
        }
      };
      patch();
      setTimeout(patch,0);
      return result;
    };
  },25);
})();

// Stage 1 client-profile and birthday visual refinements.
// Kept as a separate additive module so these layout changes are easy to validate or roll back.
(function loadClientProfileStage1(){
  if(document.querySelector('script[data-cya-client-profile-stage1]'))return;
  const script=document.createElement('script');
  script.src='/app-client-profile-stage1.js?v=20261030-stage1';
  script.async=false;
  script.dataset.cyaClientProfileStage1='1';
  document.head.appendChild(script);
})();
