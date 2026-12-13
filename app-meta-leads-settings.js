/* Single per-advisor Meta Leads settings card, available in advertising and Mi cuenta. */
(function installMetaLeadSettings(){
  if(window.__cyaMetaLeadSettingsInstalled)return;
  window.__cyaMetaLeadSettingsInstalled=true;

  const user=()=>typeof sesionActiva!=='undefined'?sesionActiva:null;
  const hostNode=()=>user()?.id&&typeof document!=='undefined'?document.querySelector('[data-cya-meta-settings-host], .account-sections'):null;
  const selection=()=>{
    const actor=user(),host=hostNode();
    if(!actor?.id||!host)return {owner:'',target:'',delegated:false,shortcut:false,label:''};
    const embedded=host.matches('[data-cya-meta-settings-host]');
    const chosen=embedded?host.dataset.advisorId:'';
    const target=chosen||String(actor.id);
    const delegated=target!==String(actor.id);
    const shortcut=!embedded&&(actor.rol==='tech_admin'||window.CyaAdvertisingWorkspaceBridge?.hasSettings?.());
    if(delegated&&actor.rol!=='tech_admin')return {owner:'',target:'',delegated:false,shortcut:false,label:''};
    const org=typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:'';
    return {owner:[org,actor.id,actor.rol||'',target,embedded?'advertising':shortcut?'shortcut':'account'].join(':'),
      target,delegated,shortcut,label:embedded&&chosen?(host.dataset.advisorLabel||'Asesor seleccionado'):'Mi cuenta'};
  };
  const makeState=scope=>({...scope,loading:false,loaded:false,integration:null,revealed:null,manualSyncKey:null,error:'',busy:false});
  let state=makeState(selection());
  const sessionState=()=>{
    const key=selection();
    if(key.owner!==state.owner)state=makeState(key);
    return state;
  };
  const stillCurrent=initial=>initial===sessionState()&&Boolean(initial.owner);
  const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  async function invoke(body,owner=sessionState()){
    if(!owner.owner||owner.shortcut)throw new Error('Selecciona un asesor en Rendimiento publicitario');
    if(owner.delegated){
      body={...body,target_advisor_id:owner.target,
        expected_integration_id:owner.integration?.id??null,expected_updated_at:owner.integration?.updated_at??null};
    }
    if(typeof supabaseClient==='undefined'||!supabaseClient)throw new Error('Supabase no está disponible');
    const {data,error}=await supabaseClient.functions.invoke('manage-lead-integration',{body});
    if(error){let msg=error.message||'No se pudo gestionar la integración';try{if(error.context){const detail=await error.context.json();msg=detail?.error||msg;}}catch(_){}throw new Error(msg);}
    if(data?.error)throw new Error(data.error);
    if(owner.delegated&&data?.target_advisor_id!==owner.target)throw new Error('No se confirmó el perfil. No se mostrarán claves ni otros datos.');
    return data;
  }

  async function refreshStatus(force=false){
    const owner=sessionState();
    if(!owner.owner||owner.shortcut||owner.busy||owner.loading||(!force&&owner.loaded))return;
    owner.loading=true;owner.error='';renderCard(true);
    try{const data=await invoke({action:'status'},owner);if(stillCurrent(owner)){owner.integration=data.integration||null;owner.loaded=true;}}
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
    if(state.shortcut)return '<section class="card cya-meta-settings-card" id="cya-meta-settings-card"><div class="cya-meta-settings-body"><strong>Leads Meta Ads</strong><p>La conexión se administra en Rendimiento publicitario → Configuración.</p><button class="btn" type="button" onclick="window.cyaAdvertisingOpenSettings?.()">Abrir Configuración publicitaria</button></div></section>';
    const i=state.integration;const cfg=i?.config||{};const manualReady=Boolean(cfg.manualSyncConfigured);
    const lock=state.loading||state.busy||!state.loaded||state.error?'disabled':'';
    const refreshLock=state.loading||state.busy?'disabled':'';
    return `<section class="card cya-meta-settings-card" id="cya-meta-settings-card">
      <div class="cya-meta-settings-head"><div><strong>Leads Meta Ads</strong><span>Google Sheets → CRM · ${safe(state.label)}</span></div><span class="cya-meta-settings-status ${i?.enabled?'is-on':''}">${safe(statusText())}</span></div>
      <div class="cya-meta-settings-body">
        <p>Vincula la hoja que recibe tus formularios de Meta. Los prospectos nuevos se asignarán a <strong>${safe(state.label==='Mi cuenta'?'tu usuario':state.label)}</strong> y la fuente quedará como <strong>Meta Ads</strong>.</p>
        <div class="form-row"><div class="form-group"><label class="form-label">URL de Google Sheets</label><input class="form-input" id="cya-meta-sheet-url" value="${safe(cfg.sheetUrl||'')}" placeholder="https://docs.google.com/spreadsheets/d/..."></div><div class="form-group"><label class="form-label">Nombre de la pestaña (opcional)</label><input class="form-input" id="cya-meta-sheet-name" value="${safe(cfg.sheetName||'')}" placeholder="Hoja 1"></div></div>
        ${state.error?`<div class="cya-meta-settings-error">${safe(state.error)}</div>`:''}
        ${i?`<div class="cya-meta-settings-meta"><span>Último lead: <strong>${safe(i.last_received_at?(typeof fmtDateTime==='function'?fmtDateTime(i.last_received_at):i.last_received_at):'Aún no recibido')}</strong></span>${i.last_error?`<span>Último error: ${safe(i.last_error)}</span>`:''}</div>`:''}
        ${state.revealed?`<div class="cya-meta-secret"><strong>Datos para Google Apps Script</strong><label>CRM_ENDPOINT<input readonly value="${safe(state.revealed.endpoint)}" onclick="this.select()"></label><label>CRM_INTEGRATION_TOKEN<input readonly value="${safe(state.revealed.token)}" onclick="this.select()"></label><small>Guarda estos dos valores en Propiedades del script. El token solo se muestra al generarlo o renovarlo.</small></div>`:''}
        <div class="cya-meta-settings-actions">
          <button class="btn btn-primary" type="button" onclick="cyaMetaCrearORotar()" ${lock}>${i?'Renovar clave':'Crear integración'}</button>
          ${i?`<button class="btn" type="button" onclick="cyaMetaSaveConnection()" ${lock}>Guardar conexión sin renovar clave</button><button class="btn" type="button" onclick="cyaMetaToggle()" ${lock}>${i.enabled?'Desactivar':'Activar'}</button>`:''}
          <button class="btn" type="button" onclick="cyaMetaRefrescar()" ${refreshLock}>Actualizar estado</button>
          <button class="btn cya-meta-new-location" type="button" onclick="window.cyaAdvertisingOpenSettings?.()">Abrir en Rendimiento publicitario</button>
        </div>

        ${i?`<div class="cya-meta-manual-sync">
          <div class="cya-meta-manual-head"><div><strong>Sincronización manual</strong><span>Botón directo desde Prospectos, sin esperar al ciclo de 30 minutos.</span></div><span class="cya-meta-settings-status ${manualReady?'is-on':''}">${manualReady?'Lista':'Pendiente'}</span></div>
          <div class="form-group"><label class="form-label">URL de aplicación web de Apps Script</label><input class="form-input" id="cya-meta-manual-url" value="${safe(cfg.manualSyncUrl||'')}" placeholder="https://script.google.com/macros/s/.../exec"></div>
          ${state.manualSyncKey?`<div class="cya-meta-secret"><strong>Clave para la sincronización manual</strong><label>CRM_MANUAL_SYNC_KEY<input readonly value="${safe(state.manualSyncKey)}" onclick="this.select()"></label><small>Copia esta clave en Propiedades del script con el nombre exacto <strong>CRM_MANUAL_SYNC_KEY</strong>. Después despliega el proyecto como Aplicación web y pega arriba la URL terminada en /exec.</small></div>`:''}
          <div class="cya-meta-settings-actions">
            <button class="btn" type="button" onclick="cyaMetaPrepararSyncManual()" ${lock}>${manualReady?'Renovar clave manual':'Preparar sincronización manual'}</button>
            <button class="btn btn-primary" type="button" onclick="cyaMetaGuardarSyncUrl()" ${lock}>Guardar URL</button>
          </div>
          <small class="cya-meta-manual-note">Configuración única: el Apps Script debe incluir el complemento <code>manual-sync-webapp-addon.js</code> del repositorio y estar implementado como aplicación web ejecutada por ti. El sincronizador automático de 30 minutos permanece igual.</small>
        </div>`:''}
      </div>
    </section>`;
  }

  function renderCard(force=false){
    const host=hostNode();if(!host)return;
    const owner=sessionState();
    const old=document.getElementById('cya-meta-settings-card');
    const sameCard=old?.dataset.owner===owner.owner&&old?.parentElement===host;
    if(sameCard&&!force)return;
    const focusedId=sameCard?document.activeElement?.id||'':'';
    const edited=id=>{
      const el=sameCard?document.getElementById(id):null;
      return el&&el.value!==el.defaultValue?el.value:undefined;
    };
    const liveUrl=edited('cya-meta-sheet-url');
    const liveName=edited('cya-meta-sheet-name');
    const liveManualUrl=edited('cya-meta-manual-url');
    const tmp=document.createElement('div');tmp.innerHTML=html();const next=tmp.firstElementChild;
    next.dataset.owner=owner.owner;
    if(sameCard)old.replaceWith(next);else{old?.remove();host.appendChild(next);}
    if(liveUrl!==undefined){const el=document.getElementById('cya-meta-sheet-url');if(el)el.value=liveUrl;}
    if(liveName!==undefined){const el=document.getElementById('cya-meta-sheet-name');if(el)el.value=liveName;}
    if(liveManualUrl!==undefined){const el=document.getElementById('cya-meta-manual-url');if(el)el.value=liveManualUrl;}
    if(focusedId){const el=document.getElementById(focusedId);if(el){el.focus();try{const n=el.value?.length||0;el.setSelectionRange(n,n);}catch(_){}}}
  }

  const elValue=id=>String(document.getElementById(id)?.value||'').trim();
  const sheetValues=()=>({sheet_url:elValue('cya-meta-sheet-url'),sheet_name:elValue('cya-meta-sheet-name')});
  const canWrite=owner=>owner.owner&&hostNode()&&owner.loaded&&!owner.loading&&!owner.error&&!owner.busy&&!owner.shortcut;
  async function change(owner,body,onSuccess,message){
    if(!canWrite(owner))return;
    owner.busy=true;
    if(body.action==='create_or_rotate')owner.revealed=null;
    if(body.action==='prepare_manual_sync')owner.manualSyncKey=null;
    renderCard(true);
    try{
      const d=await invoke(body,owner);
      if(!stillCurrent(owner))return;
      if(d.integration)owner.integration=d.integration;
      onSuccess?.(d);
      if(message)showToast?.(message,'success');
    }catch(error){
      if(stillCurrent(owner)){owner.error=error.message||String(error);showToast?.(owner.error,'warn');}
    }finally{if(stillCurrent(owner)){owner.busy=false;renderCard(true);}}
  }
  const validSheet=v=>/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+(?:[/?#][^\s]*)?$/.test(v);
  window.cyaMetaCrearORotar=async function(){
    const owner=sessionState(),values=sheetValues();if(!canWrite(owner))return;
    if(!validSheet(values.sheet_url))return showToast?.('Revisa el enlace de Google Sheets','warn');
    if(owner.integration&&!window.confirm('Renovar la clave de '+owner.label+' detendrá la sincronización de la clave anterior. ¿Continuar?'))return;
    return change(owner,{action:'create_or_rotate',label:'Meta Ads',...values},d=>{
      owner.revealed={endpoint:d.endpoint,token:d.token};
    },'Integración preparada. Copia los datos al Apps Script.');
  };
  window.cyaMetaSaveConnection=async function(){
    const owner=sessionState(),values=sheetValues();if(!canWrite(owner)||!owner.integration)return;
    if(!validSheet(values.sheet_url))return showToast?.('Revisa el enlace de Google Sheets','warn');
    return change(owner,{action:'set_sheet_config',...values},null,'Conexión guardada sin cambiar la clave.');
  };
  window.cyaMetaToggle=async function(){
    const owner=sessionState();if(!canWrite(owner)||!owner.integration)return;
    const enabled=Boolean(owner.integration.enabled);
    return change(owner,{action:enabled?'disable':'enable'},d=>{owner.revealed=null;owner.integration.enabled=d.enabled;},
      enabled?'Integración desactivada':'Integración activada');
  };
  window.cyaMetaRefrescar=()=>refreshStatus(true);
  window.cyaMetaPrepararSyncManual=async function(){
    const owner=sessionState();if(!canWrite(owner)||!owner.integration)return;
    if(owner.integration.config?.manualSyncConfigured&&!window.confirm('¿Renovar la clave de sincronización manual de '+owner.label+'?'))return;
    return change(owner,{action:'prepare_manual_sync'},d=>{owner.manualSyncKey=d.manual_sync_key||null;},
      'Clave manual generada. Cópiala a Propiedades del script.');
  };
  window.cyaMetaGuardarSyncUrl=async function(){
    const owner=sessionState();if(!canWrite(owner)||!owner.integration)return;
    const manual_sync_url=elValue('cya-meta-manual-url');
    if(manual_sync_url&&!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/.test(manual_sync_url))return showToast?.('La URL debe ser de Apps Script y terminar en /exec','warn');
    return change(owner,{action:'set_manual_sync_url',manual_sync_url},null,'URL de sincronización guardada.');
  };

  const style=document.createElement('style');style.id='cya-meta-settings-styles';style.textContent=`
    .cya-meta-settings-card{overflow:hidden}.cya-meta-settings-head,.cya-meta-manual-head{display:flex;justify-content:space-between;align-items:center;gap:16px}.cya-meta-settings-head{padding:15px 17px;border-bottom:1px solid var(--border)}.cya-meta-settings-head strong,.cya-meta-manual-head strong{display:block;font-family:var(--font-display);font-size:14px}.cya-meta-settings-head span:not(.cya-meta-settings-status),.cya-meta-manual-head span:not(.cya-meta-settings-status){display:block;font-size:10px;color:var(--text-muted);margin-top:2px}.cya-meta-settings-status{font-size:9px;font-weight:700;padding:5px 8px;border-radius:999px;background:var(--bg-secondary);color:var(--text-muted);border:1px solid var(--border);white-space:nowrap}.cya-meta-settings-status.is-on{color:var(--success);border-color:rgba(16,185,129,.35);background:rgba(16,185,129,.08)}.cya-meta-settings-body{padding:18px}.cya-meta-settings-body>p{font-size:11px;line-height:1.5;color:var(--text-muted);margin:0 0 14px}.cya-meta-settings-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:14px}.cya-meta-settings-meta{display:flex;flex-direction:column;gap:4px;padding:10px 12px;background:var(--bg-secondary);border-radius:var(--radius-sm);font-size:10px;color:var(--text-muted)}.cya-meta-secret{display:grid;gap:8px;margin-top:12px;padding:12px;border:1px solid rgba(24,119,242,.35);background:rgba(24,119,242,.06);border-radius:var(--radius-sm)}.cya-meta-secret>strong{font-size:11px;color:#60a5fa}.cya-meta-secret label{font-size:9px;color:var(--text-muted)}.cya-meta-secret input{display:block;width:100%;margin-top:3px;background:var(--bg-primary);border:1px solid var(--border);color:var(--text-primary);padding:7px;border-radius:4px;font:inherit}.cya-meta-secret small{font-size:9px;color:var(--text-muted);line-height:1.4}.cya-meta-settings-error{padding:9px 10px;border-left:3px solid var(--warning);background:rgba(245,158,11,.06);font-size:10px;color:var(--warning);border-radius:4px}.cya-meta-manual-sync{margin-top:18px;padding-top:17px;border-top:1px solid var(--border)}.cya-meta-manual-sync>.form-group{margin-top:13px}.cya-meta-manual-note{display:block;margin-top:12px;font-size:9px;line-height:1.45;color:var(--text-muted)}.cya-meta-manual-note code{color:var(--accent-blue)}
    body:not([data-cya-advertising-pilot]) .cya-meta-new-location,[data-cya-meta-settings-host] .cya-meta-new-location{display:none}
    @media(max-width:700px){.cya-meta-settings-head,.cya-meta-manual-head{align-items:flex-start}.cya-meta-settings-body .form-row{grid-template-columns:1fr}.cya-meta-settings-actions .btn{flex:1}}
  `;document.head.appendChild(style);

  function mount(){
    const host=hostNode(),owner=sessionState();
    if(host&&owner.owner){
      const card=document.getElementById('cya-meta-settings-card');
      if(!card||card.dataset.owner!==owner.owner||card.parentElement!==host){renderCard(false);refreshStatus();}
    }else{
      // Forget any revealed token on exit from configuration. Normal settings
      // are re-read on session change; never backfill another advisor's inputs.
      state.revealed=null;state.manualSyncKey=null;
    }
  }
  new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});
  mount();
})();

/* Load Meta outcome/report enhancements from the same feature chain. */
(function loadMetaLeadOutcomesFromSettings(){
  if(window.__cyaMetaLeadOutcomesLoaderStarted)return;
  window.__cyaMetaLeadOutcomesLoaderStarted=true;
  const script=document.createElement('script');
  script.src='/app-meta-lead-outcomes.js?v=20261116-cuestionario1';
  script.async=false;
  script.dataset.cyaMetaLeadOutcomes='1';
  document.head.appendChild(script);
})();

/* Add the on-demand Meta sync button beside Reporte Meta Ads. */
(function loadMetaLeadManualSyncFromSettings(){
  if(window.__cyaMetaLeadManualSyncLoaderStarted)return;
  window.__cyaMetaLeadManualSyncLoaderStarted=true;
  const script=document.createElement('script');
  script.src='/app-meta-leads-manual-sync.js?v=20261029-manual1';
  script.async=false;
  script.dataset.cyaMetaLeadManualSync='1';
  document.head.appendChild(script);
})();
