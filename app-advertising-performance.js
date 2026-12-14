/* Read-only advertising workspace. No changes to Meta integration. */
(function(){
'use strict';
let tab='Resumen',from='',to='',campaign='',reportGroup='ad',reportMode='conversion',visibleReport=null,presenting=false;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const card=(label,value)=>'<div class="card" style="padding:16px;min-width:0"><div class="form-label">'+esc(label)+'</div><strong style="font-size:22px;overflow-wrap:anywhere">'+esc(value)+'</strong></div>';
const meta=l=>l.metaLead||l.origenMeta||{};
const cid=l=>String(meta(l).campaignId||meta(l).campaign_id||'');
const refresh=()=>renderPage('rendimiento');
const currentView=()=>{
  const session=typeof sesionActiva!=='undefined'?sesionActiva:null;
  return {advisorId:String(session?.id||''),organizationId:String((typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:null)||session?.organizationId||'')};
};
const sameView=(a,b)=>a.advisorId===b.advisorId&&a.organizationId===b.organizationId;
const labelTab=t=>t==='Finanzas'?'Ganancias reales':t;
const noData='No disponible';
let closedCutActive=false, fullWorkspaceActive=false;
let selectedAccount='', sandbox=null, history=null, lastView=null, pilot=null, pilotProbe=null;
// The isolated connector is opt-in and restricted to a local test host.
// No production configuration supplies proof or turns on these REST reads.
const sandboxAllowed=()=>window.CA_CLOUD_CONFIG?.advertisingSandbox===true&&
  window.CyaAdvertisingHistory?.isLoopback(location.hostname);
const onHosted=()=>location.protocol==='https:'&&!window.CyaAdvertisingHistory?.isLoopback(location.hostname);
const myPilot=view=>pilot&&sameView(pilot,view)?pilot:null;
function showPilotNav(show){
 const n=document.querySelector('[data-page="rendimiento"]');
 if(n)n.style.display=show?'':'none';
 if(document.body)document.body.toggleAttribute('data-cya-advertising-pilot',show);
}
window.cyaAdvertisingCheckPilot=async function(clientOverride){
 const view=currentView(), client=clientOverride||(typeof supabaseClient!=='undefined'?supabaseClient:null);
 if(pilotProbe)pilotProbe.abort();pilotProbe=new AbortController();
 const request=pilotProbe;pilot=null;closedCutActive=false;fullWorkspaceActive=false;window.CyaAdvertisingWorkspaceBridge?.clear();window.CyaAdvertisingCutPreview?.clear();showPilotNav(false);
 if(!onHosted()||!view.advisorId||!window.CyaAdvertisingHistory||!client)return false;
 try{
  const full=await window.CyaAdvertisingWorkspaceBridge?.enter();
  if(pilotProbe!==request||request.signal.aborted||!sameView(view,currentView()))return false;
  if(window.CyaAdvertisingWorkspaceBridge?.deniesFallback?.())return false;
  if(full){fullWorkspaceActive=true;showPilotNav(true);if(typeof currentPage!=='undefined'&&currentPage==='rendimiento')refresh();return true;}
  const checked=await window.CyaAdvertisingCutPreview?.enter({client,view,signal:request.signal,
   sameView:()=>pilotProbe===request&&sameView(view,currentView())});
  if(pilotProbe!==request||request.signal.aborted||!sameView(view,currentView()))return false;
  if(checked){closedCutActive=true;showPilotNav(true); if(typeof currentPage!=='undefined'&&currentPage==='rendimiento')refresh();return true;}
  const active=await window.CyaAdvertisingHistory.probePilot({client,view,signal:request.signal});
  if(pilotProbe!==request||request.signal.aborted||!sameView(view,currentView())||!active)return false;
  clearHistory();lastView=view;pilot={...active,client};from=pilot.from;to=pilot.to;selectedAccount=pilot.accountId;
  campaign='';reportMode='conversion';presenting=false;showPilotNav(true);
  return true;
 }catch{return false;}
};
function clearHistory(){
 const old=history;history=null;visibleReport=null;
 if(old?.controller)old.controller.abort();
}
window.cyaAdvertisingForget=function(){
 fullWorkspaceActive=false;window.CyaAdvertisingWorkspaceBridge?.clear();closedCutActive=false;window.CyaAdvertisingCutPreview?.clear();
 clearHistory();lastView=null;selectedAccount='';campaign='';presenting=false;reportMode='conversion';
 if(pilotProbe)pilotProbe.abort();pilotProbe=null;pilot=null;showPilotNav(false);
 const panel=document.querySelector('[data-advertising-workspace]');
 if(panel)panel.textContent='Inicia sesión para consultar tus resultados personales.';
};
window.cyaAdvertisingConfigureSandbox=function(client,readVerifiedProof,readCrmData){
 if(!sandboxAllowed()||!client)return false;
 clearHistory();sandbox={client,readVerifiedProof,readCrmData};
 return true;
};
window.cyaAdvertisingReload=function(){clearHistory();refresh();};
function startHistory(view){
 const confirmed=myPilot(view);
 if((!sandboxAllowed()&&!confirmed)||!view.organizationId)return;
 const client=confirmed?.client||sandbox?.client||(typeof supabaseClient!=='undefined'?supabaseClient:null);
 if(!client)return;
 const key=JSON.stringify([view.advisorId,view.organizationId,from,to,selectedAccount]);
 if(history?.key===key)return;
 clearHistory();
 const state={key,status:'loading',controller:new AbortController(),result:null,error:null};
 history=state;
 window.CyaAdvertisingHistory.load({client,view,from,to,accountId:selectedAccount,
  readVerifiedProof:confirmed?undefined:sandbox?.readVerifiedProof,
  requirePilot:Boolean(confirmed),readStoredProof:Boolean(confirmed)||window.CA_CLOUD_CONFIG?.advertisingStoredEvidence===true,
  readCrmData:sandbox?.readCrmData||(()=>typeof store!=='undefined'?{leads:store.leads,clients:store.clientes}:null),
  signal:state.controller.signal}).then(result=>{
  if(history!==state||!sameView(view,currentView()))return;
  state.result=result;state.status='ready';
 }).catch(error=>{
  if(history!==state||!sameView(view,currentView()))return;
  state.error=error.code||'history_unavailable';state.status='error';
 }).finally(()=>{
  if(history===state&&sameView(view,currentView())&&document.querySelector('[data-advertising-workspace]')&&
    (typeof currentPage==='undefined'||currentPage==='rendimiento'))refresh();
 });
}
function historyPanel(){
 if(!history)return '';
 const accountChoices=history.result?.accounts||[];
 const selector=accountChoices.length>1?'<label>Cuenta publicitaria <select class="form-input" onchange="cyaAdvertisingFilter(\'account\',this.value)">'+
  '<option value="">Selecciona una cuenta</option>'+accountChoices.map(x=>'<option value="'+esc(x.id)+'" '+
  (x.id===selectedAccount?'selected':'')+'>Cuenta terminada en '+esc(x.id.slice(-4))+' · '+esc(x.currency)+'</option>').join('')+'</select></label>':'';
 const messages={invalid_period:'Elige un periodo válido de hasta 93 días.',too_many_rows:'Reduce el periodo para consultar menos filas.',
   sign_in:'La sesión ya no puede consultar el histórico. Inicia sesión nuevamente.',
   pilot_not_authorized:'La consulta queda fuera del piloto autorizado.'};
 const hint=history.status==='loading'?'Consultando histórico privado…':history.status==='error'?
   (messages[history.error]||'No se pudo consultar el histórico privado. Puedes reintentar.') :
   !accountChoices.length?'No hay una cuenta publicitaria disponible para tu sesión.' :
   !history.result?.snapshot?'Selecciona una cuenta para consultar sus cifras.':
   !history.result.snapshot.dailyRows.length?'No hay observaciones registradas para este periodo. No se interpretan como gasto cero.':'';
 return '<div class="card" style="padding:12px"><strong>Histórico privado · '+(myPilot(currentView())?'Piloto':'Pruebas')+'</strong>'+selector+
   (hint?'<p role="status">'+esc(hint)+'</p>':'')+
   (history.status==='error'?'<button type="button" class="btn" onclick="cyaAdvertisingReload()">Reintentar</button>':'')+'</div>';
}
function reportTable(report,keys){
 const columns=window.CyaAdvertisingMetrics.reportColumns(report).filter(([key])=>!keys||keys.includes(key));
 const display=(key,v)=>{
  if(v==null)return noData;
  if(typeof v!=='number')return v;
  if(['investment','costPerClient','collected','pending','afterAds','totalKnownCosts','netAfterDirectCosts'].includes(key))
   return new Intl.NumberFormat('es-MX',{style:'currency',currency:report.currency}).format(v);
  const text=new Intl.NumberFormat('es-MX',{maximumFractionDigits:2}).format(v);
  return text+(['conversionRate','advertisingRoiPercent'].includes(key)?'%':'');
 };
 return '<div style="overflow-x:auto;max-width:100%"><table class="table"><caption>'+
  esc(report.group==='ad'?'Resultados por anuncio':'Resultados por campaña')+'</caption><thead><tr>'+
  columns.map(([,name])=>'<th scope="col">'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'+
  report.rows.map(row=>'<tr>'+columns.map(([key])=>'<td>'+esc(display(key,row[key]))+'</td>').join('')+'</tr>').join('')+
  '</tbody></table></div>';
}
window.cyaAdvertisingReportOption=function(key,value){
 if(key==='group'&&['ad','campaign'].includes(value))reportGroup=value;
 if(key==='mode'&&['conversion','finance'].includes(value))reportMode=value;
 visibleReport=null;
 refresh();
};
window.cyaAdvertisingDownload=function(){
 const state=visibleReport;
 if(!state||tab!=='Reportes'||!sameView(state.view,currentView()))return false;
 const data=window.CyaAdvertisingMetrics.reportCsv(state.report);
 if(!data)return false;
 const blob=new Blob([data],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob), a=document.createElement('a');
 a.href=url;
 a.download='rendimiento-'+state.report.group+'-'+(state.report.includeFinances?'con-finanzas':'conversion')+
  '-'+state.report.from+'-'+state.report.to+'.csv';
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 return true;
};
window.cyaAdvertisingFilter=function(key,value){
 const allowed=myPilot(currentView());
 if(allowed&&((['from','to'].includes(key)&&(!value||value<allowed.from||value>allowed.to))||
    (key==='account'&&value!==allowed.accountId)))return;
 if(key==='from')from=value;
 if(key==='to')to=value;
 if(key==='campaign')campaign=value;
 if(key==='account'){selectedAccount=/^\d{1,40}$/.test(value)?value:'';campaign='';}
 visibleReport=null;
 refresh();
};
window.cyaAdvertisingTab=function(value){if(['Resumen','Campañas','Conversión','Finanzas','Reportes','Configuración'].includes(value)){presenting=false;tab=value;refresh();}};
window.cyaAdvertisingPresentation=function(open){
 if(open&&(!visibleReport||tab!=='Reportes'||!sameView(visibleReport.view,currentView())))return false;
 presenting=open===true;refresh();return true;
};
window.cyaAdvertisingOpenSettings=function(){
 if(onHosted()&&!myPilot(currentView()))return;
 presenting=false;tab='Configuración';navigate('rendimiento');
};
// The optional snapshot parameter also supports isolated rendering tests.
window.renderAdvertisingPerformance=function(snapshot=null){
 visibleReport=null;
 const view=currentView(), advisor=view.advisorId;
 if(lastView&&!sameView(lastView,view)){clearHistory();selectedAccount='';campaign='';presenting=false;reportMode='conversion';}
 lastView=view;
 if(!advisor||!window.CyaAdvertisingMetrics)return '<div class="card">Inicia sesión para consultar tus resultados personales.</div>';
 if(fullWorkspaceActive)return window.CyaAdvertisingWorkspaceBridge?.render()||'<p>Rendimiento publicitario no disponible.</p>';
 if(closedCutActive){const closed=window.CyaAdvertisingCutPreview?.render();if(closed)return closed;}
 const authorizedPilot=myPilot(view);
 if(onHosted()&&!authorizedPilot)return '<div class="card">Rendimiento publicitario todavía no está habilitado para esta cuenta.</div>';
 if(!to){const d=new Date();to=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
 if(!from)from=to.slice(0,7)+'-01';
 if(!snapshot&&['Campañas','Conversión','Finanzas','Reportes'].includes(tab)){
  startHistory(view);
  if(history?.status==='ready')snapshot=history.result?.snapshot;
 }
 const leads=(typeof leadsVistaActual==='function'?leadsVistaActual():[]).filter(l=>String(l.asesorId)===String(advisor));
 const clients=(typeof clientesVistaActual==='function'?clientesVistaActual():[]).filter(c=>String(c.asesorId)===String(advisor));
 const campaigns=new Map();for(const l of leads)if(cid(l))campaigns.set(cid(l),meta(l).campaignName||cid(l));
 const snapshotAccount=snapshot?.account;
 if(view.organizationId&&String(snapshotAccount?.organizationId)===view.organizationId&&String(snapshotAccount?.advisorId)===advisor){
  for(const row of snapshot.dailyRows||[]){
   const org=String(row.organization_id??row.organizationId??'');
   const accountId=String(row.account_id??row.accountId??'').replace(/^act_/i,'');
   const rowAdvisor=String(row.advisorId??row.advisor_id??row.asesorId??'');
   const key=String(row.campaign_id??row.campaignId??'');
   if(org===view.organizationId&&accountId===String(snapshotAccount.accountId).replace(/^act_/i,'')&&(!rowAdvisor||rowAdvisor===advisor)&&key)
    campaigns.set(key,row.campaign_name??row.campaignName??'Campaña '+key);
  }
 }
 const opts='<option value="">Todas las campañas</option>'+[...campaigns].map(([k,v])=>'<option value="'+esc(k)+'" '+(k===campaign?'selected':'')+'>'+esc(v)+'</option>').join('');
 const nav=['Resumen','Campañas','Conversión','Finanzas','Reportes','Configuración'].map(t=>'<button type="button" class="btn '+(tab===t?'btn-primary':'')+'" onclick="cyaAdvertisingTab(\''+t+'\')">'+labelTab(t)+'</button>').join('');
 let body='';
 try{
 const m=window.CyaAdvertisingMetrics.summarize({leads,clients,advisorId:advisor,from,to,campaignId:campaign,commission:()=>null,isPaid:()=>false,isClosed:c=>!c.descartado&&!c.devueltoAProspectos&&['concluido','honorarios_recibidos'].includes(c.etapa)});
 const cards=(items)=>'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">'+items.map(x=>card(...x)).join('')+'</div>';
 if(tab==='Resumen')body=cards([['Prospectos Meta en CRM (preliminar)',m.crmLeads],['Vínculos a cliente (sin conciliar)',m.converted],
  ['Inversión Meta',authorizedPilot?'Consultar Campañas':'Pendiente de conexión'],['Comisiones atribuidas','Pendiente de conciliación']]);
 if(tab==='Conversión')body=cards([['En seguimiento',m.followup],['Descartados',m.discarded],['Convertidos',m.converted],['Vínculos ambiguos',m.ambiguous],['Convertidos sin vínculo',m.unlinkedConverted]])+'<div class="card" style="padding:16px;margin-top:12px">'+Object.entries(m.causes).map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join('')+'</div>';
 const build=(group,includeFinances)=>window.CyaAdvertisingMetrics.buildReport({snapshot,view,from,to,campaignId:campaign,group,includeFinances});
 if(tab==='Conversión'&&snapshot?.providerLeads){
  const conversion=build('campaign',false);
  if(conversion?.rows.length)body=reportTable(conversion,['campaign','crmLeads','converted','activeClients','attendedClients','conversionRate','attribution'])+
   '<p>Un cliente puede no estar clasificado como activo o atendido si su trámite fue descartado o devuelto.</p>';
 }
 if(tab==='Campañas'){
  const campaignReport=build('campaign',false);
  body=campaignReport?.rows.length?reportTable(campaignReport):'<div class="card" style="padding:16px"><strong>Campañas identificadas en el CRM</strong>'+
   [...campaigns].map(([k,v])=>'<p>'+esc(v)+' · '+esc(k)+'</p>').join('')+
   '<p>No hay inversión recuperada del histórico privado para este periodo.</p></div>';
 }
 if(tab==='Finanzas'){
  const finances=build('campaign',true);
  body=(finances?.rows.length?reportTable(finances,['campaign','investment','investmentStatus','collected','pending','afterAds',
    'advertisingRoiPercent','totalKnownCosts','netAfterDirectCosts']):
    cards([['Inversión verificada',noData],['Comisiones cobradas atribuidas',noData],['Comisiones pendientes',noData],
      ['Saldo después de publicidad',noData],['Retorno publicitario',noData],['Ganancia neta después de costos directos',noData]]))+
   '<p>Son comisiones personales del asesor; no incluyen ingresos de la empresa. Las comisiones pendientes no son ganancia. El saldo descuenta la inversión de lo ya cobrado; la ganancia neta requiere conocer también los demás costos directos.</p>';
 }
 if(tab==='Reportes'){
  const report=build(reportGroup,reportMode==='finance');
  if(report?.rows.length)visibleReport={view,report};
  if(presenting&&visibleReport){
   return '<section data-advertising-workspace data-advertising-presentation style="display:grid;gap:14px">'+
    '<div class="section-title">Resultados de publicidad</div><p>'+esc(from+' a '+to+' · '+report.currency)+'</p>'+
    '<p>'+esc(report.includeFinances?'Incluye finanzas verificadas; las pendientes se muestran aparte.':'Vista sin comisiones ni ganancias.')+'</p>'+
    reportTable(report)+'<button class="btn" type="button" onclick="cyaAdvertisingPresentation(false)">Salir de presentación</button></section>';
  }
  body='<div class="card" style="padding:16px;display:grid;gap:12px"><strong>Generar reporte</strong>'+
   '<div style="display:flex;flex-wrap:wrap;gap:12px"><label>Desglose <select class="form-input" onchange="cyaAdvertisingReportOption(\'group\',this.value)">'+
   '<option value="ad" '+(reportGroup==='ad'?'selected':'')+'>Por anuncio</option><option value="campaign" '+
   (reportGroup==='campaign'?'selected':'')+'>Por campaña</option></select></label>'+
   '<label>Contenido <select class="form-input" onchange="cyaAdvertisingReportOption(\'mode\',this.value)">'+
   '<option value="conversion" '+(reportMode==='conversion'?'selected':'')+'>Inversión, leads y conversión</option>'+
   '<option value="finance" '+(reportMode==='finance'?'selected':'')+'>Incluir ganancias y comisiones</option></select></label></div>'+
   '<p>El reporte usa cifras agrupadas y no incluye expedientes ni datos de contacto. El retorno solo se muestra con datos verificados.</p>'+
   (report?.rows.length?reportTable(report):reportGroup==='ad'&&snapshot?.dailyRows?.length?
    '<p>El histórico disponible solo tiene cifras por campaña. Cambia el desglose para consultarlas; no se reparte el gasto entre anuncios.</p>':
    '<p>No hay cifras disponibles para generar un reporte de este periodo.</p>')+
   '<div><button type="button" class="btn btn-primary" onclick="cyaAdvertisingDownload()" '+
   (visibleReport?'':'disabled')+'>Exportar CSV</button> '+
   '<button type="button" class="btn" onclick="cyaAdvertisingPresentation(true)" '+(visibleReport?'':'disabled')+
   '>Modo presentación</button></div></div>';
 }
 if(tab==='Configuración')body='<div class="card" style="padding:16px"><strong>Integración Meta Ads</strong>'+
  '<p>Es la misma conexión personal de Mi cuenta. Abrir esta pestaña no renueva claves, modifica formularios ni cambia su recepción.</p>'+
  '<button class="btn" onclick="navigate(\'cuenta\')">Abrir también en Mi cuenta</button></div><div data-cya-meta-settings-host></div>';
 }catch(e){body='<div class="card" style="padding:16px">No se pudo calcular el periodo seleccionado. Verifica las fechas.</div>';}
 return '<section data-advertising-workspace style="display:grid;gap:14px"><div class="section-title">Rendimiento publicitario · Mi vista</div><div style="display:flex;flex-wrap:wrap;gap:6px">'+nav+'</div><div class="card" style="padding:12px;display:flex;flex-wrap:wrap;gap:12px"><label>Desde <input class="form-input" type="date" value="'+esc(from)+'" onchange="cyaAdvertisingFilter(\'from\',this.value)"></label><label>Hasta <input class="form-input" type="date" value="'+esc(to)+'" onchange="cyaAdvertisingFilter(\'to\',this.value)"></label><label>Campaña <select class="form-input" onchange="cyaAdvertisingFilter(\'campaign\',this.value)">'+opts+'</select></label></div><p style="color:var(--text-muted)">Resumen del CRM preliminar. Las ganancias y los reportes usan únicamente cifras del cruce verificable.</p>'+((sandboxAllowed()||authorizedPilot)&&['Campañas','Conversión','Finanzas','Reportes'].includes(tab)?historyPanel():'')+body+'</section>';
};
if(typeof cloudReady!=='undefined'&&cloudReady)window.cyaAdvertisingCheckPilot();
})();
