/* Recovery guard for collaborator drafts created before portal/profile saves were separated. */
(function installCollaboratorDraftRecovery(){
  if(window.__cyaCollaboratorDraftRecoveryLoaded)return;
  window.__cyaCollaboratorDraftRecoveryLoaded=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    if(typeof syncInitialize!=='function'||typeof syncDiff!=='function'||typeof syncJournal!=='function'){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(window.__cyaCollaboratorDraftRecoveryInstalled)return;
    window.__cyaCollaboratorDraftRecoveryInstalled=true;

    const baseInitialize=syncInitialize;
    syncInitialize=function(userId){
      const result=baseInitialize.apply(this,arguments);
      try{
        const baseline=syncBaseline?.collaborators||{};
        let repaired=false;
        for(const col of (store?.colaboradores||[])){
          const knownOwner=Boolean(col?.asesorId&&(store?.asesores||[]).some(a=>a.id===col.asesorId));
          if(knownOwner)continue;
          const saved=baseline[col.id];
          const owner=saved?.advisor_id||saved?.payload?.asesorId||null;
          if(owner&&(store?.asesores||[]).some(a=>a.id===owner)){
            col.asesorId=owner;
            repaired=true;
          }
        }
        if(repaired)syncJournal(syncDiff());
      }catch(error){console.warn('Collaborator draft recovery skipped',error);}
      return result;
    };
  },10);
})();

/* Load the CURP + client eligibility enhancement only after the final operational
   wrappers are installed. This keeps the deployment additive and avoids changing
   the numeric tab indexes used by the existing client workflow. */
(function loadCurpClientEligibilitySafely(){
  if(window.__cyaCurpClientEligibilityLoaderStarted)return;
  window.__cyaCurpClientEligibilityLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const workflowReady=
      typeof openModalCliente==='function'&&
      typeof editCliente==='function'&&
      typeof openPerfil==='function'&&
      typeof sincronizarCitaAfore==='function'&&
      typeof renderElegContainer==='function';
    if(!workflowReady){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(document.querySelector('script[data-cya-curp-client-eligibility]'))return;
    const script=document.createElement('script');
    script.src='/app-curp-client-eligibility.js?v=20261207-curp-compartida';
    script.async=false;
    script.dataset.cyaCurpClientEligibility='1';
    document.head.appendChild(script);
  },25);
})();

/* Load client ownership controls after the eligibility wrapper is active, so both
   additive modules keep their behavior without replacing the core CRM files. */
(function loadClientAdvisorOwnershipSafely(){
  if(window.__cyaClientAdvisorOwnershipLoaderStarted)return;
  window.__cyaClientAdvisorOwnershipLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const ready=
      window.__cyaCurpClientEligibilityInstalled===true&&
      typeof openModalCliente==='function'&&
      typeof editCliente==='function'&&
      typeof guardarCliente==='function'&&
      typeof openPerfil==='function'&&
      typeof renderBuscadorProspectos==='function'&&
      typeof irAProspecto==='function'&&
      typeof filtrarClientes==='function';
    if(!ready){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(document.querySelector('script[data-cya-client-advisor]'))return;
    const script=document.createElement('script');
    script.src='/app-client-advisor.js?v=20261205-stage2-preview';
    script.async=false;
    script.dataset.cyaClientAdvisor='1';
    document.head.appendChild(script);
  },25);
})();

/* Advisor transfer requests depend on the ownership module above. Advisors only
   request; administrators remain the only users who can actually change ownership. */
(function loadClientAdvisorRequestsSafely(){
  if(window.__cyaClientAdvisorRequestsLoaderStarted)return;
  window.__cyaClientAdvisorRequestsLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const ready=
      window.__cyaClientAdvisorOwnershipInstalled===true&&
      typeof openPerfil==='function'&&
      typeof renderDashboard==='function'&&
      typeof cloudSyncNow==='function';
    if(!ready){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(document.querySelector('script[data-cya-client-advisor-requests]'))return;
    const script=document.createElement('script');
    script.src='/app-client-advisor-requests.js?v=20260919-routing1';
    script.async=false;
    script.dataset.cyaClientAdvisorRequests='1';
    document.head.appendChild(script);
  },25);
})();

/* The database intentionally rejects direct table writes. This final layer replaces
   the request module's persistence actions with the CRM transactional sync path. */
(function loadAdvisorRequestTransactionalFix(){
  if(window.__cyaAdvisorRequestTransactionalFixLoaderStarted)return;
  window.__cyaAdvisorRequestTransactionalFixLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const ready=
      window.__cyaClientAdvisorRequestsInstalled===true&&
      typeof cyaEnviarSolicitudCambioAsesor==='function'&&
      typeof cyaResolverSolicitudCambioAsesor==='function'&&
      typeof cloudSyncNow==='function';
    if(!ready){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(document.querySelector('script[data-cya-advisor-request-transactional-fix]'))return;
    const script=document.createElement('script');
    script.src='/app-client-advisor-request-transactional-fix.js?v=20260919-routing1';
    script.async=false;
    script.dataset.cyaAdvisorRequestTransactionalFix='1';
    document.head.appendChild(script);
  },25);
})();

/* Meta/Google Sheets lead intake UX. */
(function loadMetaLeadsWorkflowSafely(){
  if(window.__cyaMetaLeadsWorkflowLoaderStarted)return;
  window.__cyaMetaLeadsWorkflowLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const ready=
      window.__cyaCurpClientEligibilityInstalled===true&&
      typeof openModalLead==='function'&&
      typeof guardarLead==='function'&&
      typeof cloudSyncNow==='function'&&
      typeof renderPage==='function';
    if(!ready){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(document.querySelector('script[data-cya-meta-leads-workflow]'))return;
    const script=document.createElement('script');
    script.src='/app-meta-leads-workflow.js?v=20261207-meta-cliente-compacto';
    script.async=false;
    script.dataset.cyaMetaLeadsWorkflow='1';
    document.head.appendChild(script);
  },25);
})();

/* Final visual/count correction for the Meta prospect board. */
(function loadMetaLeadsLayoutFixSafely(){
  if(window.__cyaMetaLeadsLayoutFixLoaderStarted)return;
  window.__cyaMetaLeadsLayoutFixLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    if(window.__cyaMetaLeadsWorkflowInstalled!==true){
      if(attempts>500)clearInterval(timer);
      return;
    }
    clearInterval(timer);
    if(document.querySelector('script[data-cya-meta-leads-layout-fix]'))return;
    const script=document.createElement('script');
    script.src='/app-meta-leads-layout-fix.js?v=20261027-meta3';
    script.async=false;
    script.dataset.cyaMetaLeadsLayoutFix='1';
    document.head.appendChild(script);
  },25);
})();

/* Carry known prospect fields into the client conversion form. */
(function loadMetaLeadClientPrefillSafely(){
  if(window.__cyaMetaLeadClientPrefillLoaderStarted)return;
  window.__cyaMetaLeadClientPrefillLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const ready=window.__cyaMetaLeadsWorkflowInstalled===true&&typeof openModalCliente==='function';
    if(!ready){if(attempts>500)clearInterval(timer);return;}
    clearInterval(timer);
    if(document.querySelector('script[data-cya-meta-client-prefill]'))return;
    const script=document.createElement('script');
    script.src='/app-meta-lead-client-prefill.js?v=20261113-elegibilidad-aprobada1';
    script.async=false;script.dataset.cyaMetaClientPrefill='1';document.head.appendChild(script);
  },25);
})();

/* Per-advisor Google Sheets / Meta Leads settings in Mi cuenta. */
(function loadMetaLeadSettingsSafely(){
  if(window.__cyaMetaLeadSettingsLoaderStarted)return;
  window.__cyaMetaLeadSettingsLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const hasSupabase=typeof supabaseClient!=='undefined'&&Boolean(supabaseClient);
    const ready=window.__cyaAccountWorkspaceInstalled===true&&hasSupabase&&typeof renderPage==='function';
    if(!ready){if(attempts>500)clearInterval(timer);return;}
    clearInterval(timer);
    if(document.querySelector('script[data-cya-meta-lead-settings]'))return;
    const script=document.createElement('script');
    script.src='/app-meta-leads-settings.js?v=20261205-stage1-pilot';
    script.async=false;script.dataset.cyaMetaLeadSettings='1';document.head.appendChild(script);
  },25);
})();

/* Keep manually entered prospect fields editable and stable while the Meta workflow refreshes modal UI. */
(function loadProspectManualFieldsFixSafely(){
  if(window.__cyaProspectManualFieldsFixLoaderStarted)return;
  window.__cyaProspectManualFieldsFixLoaderStarted=true;
  let attempts=0;
  const timer=setInterval(()=>{
    attempts++;
    const ready=window.__cyaMetaLeadsWorkflowInstalled===true&&typeof openModalLead==='function'&&typeof guardarLead==='function';
    if(!ready){if(attempts>500)clearInterval(timer);return;}
    clearInterval(timer);
    if(document.querySelector('script[data-cya-prospect-manual-fields-fix]'))return;
    const script=document.createElement('script');
    script.src='/app-prospect-manual-fields-fix.js?v=20261207-cliente-igual-prospecto';
    script.async=false;
    script.dataset.cyaProspectManualFieldsFix='1';
    document.head.appendChild(script);
  },25);
})();
