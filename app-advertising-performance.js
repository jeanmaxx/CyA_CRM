/* Read-only advertising workspace. No changes to Meta integration. */
(function(){
'use strict';
let tab='Resumen',from='',to='',campaign='',reportGroup='ad',reportMode='conversion',visibleReport=null;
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
window.cyaAdvertisingFilter=function(key,value){if(key==='from')from=value;if(key==='to')to=value;if(key==='campaign')campaign=value;refresh();};
window.cyaAdvertisingTab=function(value){if(['Resumen','Campañas','Conversión','Finanzas','Reportes','Configuración'].includes(value)){tab=value;refresh();}};
// The existing CRM has not connected a verified source yet. An authorized
// read-side adapter can supply a snapshot for this render, never via a global cache.
window.renderAdvertisingPerformance=function(snapshot=null){
 visibleReport=null;
 const view=currentView(), advisor=view.advisorId;
 if(!advisor||!window.CyaAdvertisingMetrics)return '<div class="card">Inicia sesión para consultar tus resultados personales.</div>';
 if(!to){const d=new Date();to=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
 if(!from)from=to.slice(0,7)+'-01';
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
 if(tab==='Resumen')body=cards([['Prospectos Meta en CRM (preliminar)',m.crmLeads],['Vínculos a cliente (sin conciliar)',m.converted],['Inversión Meta','Pendiente de conexión'],['Comisiones atribuidas','Pendiente de conciliación']]);
 if(tab==='Campañas')body='<div class="card" style="padding:16px"><strong>Campañas identificadas en el CRM</strong>'+[...campaigns].map(([k,v])=>'<p>'+esc(v)+' · '+esc(k)+'</p>').join('')+'<p>La inversión por campaña requiere conectar el histórico privado.</p></div>';
 if(tab==='Conversión')body=cards([['En seguimiento',m.followup],['Descartados',m.discarded],['Convertidos',m.converted],['Vínculos ambiguos',m.ambiguous],['Convertidos sin vínculo',m.unlinkedConverted]])+'<div class="card" style="padding:16px;margin-top:12px">'+Object.entries(m.causes).map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join('')+'</div>';
 const build=(group,includeFinances)=>window.CyaAdvertisingMetrics.buildReport({snapshot,view,from,to,campaignId:campaign,group,includeFinances});
 if(tab==='Finanzas'){
  const finances=build('campaign',true);
  body=(finances?.rows.length?reportTable(finances,['campaign','investment','collected','pending','afterAds',
    'advertisingRoiPercent','totalKnownCosts','netAfterDirectCosts']):
    cards([['Inversión verificada',noData],['Comisiones cobradas atribuidas',noData],['Comisiones pendientes',noData],
      ['Saldo después de publicidad',noData],['Retorno publicitario',noData],['Ganancia neta después de costos directos',noData]]))+
   '<p>Las comisiones pendientes no son ganancia. El saldo descuenta la inversión de lo ya cobrado; la ganancia neta requiere conocer también los demás costos directos.</p>';
 }
 if(tab==='Reportes'){
  const report=build(reportGroup,reportMode==='finance');
  if(report?.rows.length)visibleReport={view,report};
  body='<div class="card" style="padding:16px;display:grid;gap:12px"><strong>Generar reporte</strong>'+
   '<div style="display:flex;flex-wrap:wrap;gap:12px"><label>Desglose <select class="form-input" onchange="cyaAdvertisingReportOption(\'group\',this.value)">'+
   '<option value="ad" '+(reportGroup==='ad'?'selected':'')+'>Por anuncio</option><option value="campaign" '+
   (reportGroup==='campaign'?'selected':'')+'>Por campaña</option></select></label>'+
   '<label>Contenido <select class="form-input" onchange="cyaAdvertisingReportOption(\'mode\',this.value)">'+
   '<option value="conversion" '+(reportMode==='conversion'?'selected':'')+'>Inversión, leads y conversión</option>'+
   '<option value="finance" '+(reportMode==='finance'?'selected':'')+'>Incluir ganancias y comisiones</option></select></label></div>'+
   '<p>El reporte usa cifras agrupadas y no incluye expedientes ni datos de contacto. El retorno solo se muestra con datos verificados.</p>'+
   (report?.rows.length?reportTable(report):'<p>No hay cifras verificadas para generar un reporte de este periodo.</p>')+
   '<div><button type="button" class="btn btn-primary" onclick="cyaAdvertisingDownload()" '+
   (visibleReport?'':'disabled')+'>Exportar CSV</button></div></div>';
 }
 if(tab==='Configuración')body='<div class="card" style="padding:16px"><strong>Integración Meta Ads existente</strong><p>La configuración permanece en Mi cuenta para evitar afectar la conexión activa.</p><button class="btn btn-primary" onclick="navigate(\'cuenta\')">Abrir Mi cuenta</button></div>';
 }catch(e){body='<div class="card" style="padding:16px">No se pudo calcular el periodo seleccionado. Verifica las fechas.</div>';}
 return '<section style="display:grid;gap:14px"><div class="section-title">Rendimiento publicitario · Mi vista</div><div style="display:flex;flex-wrap:wrap;gap:6px">'+nav+'</div><div class="card" style="padding:12px;display:flex;flex-wrap:wrap;gap:12px"><label>Desde <input class="form-input" type="date" value="'+esc(from)+'" onchange="cyaAdvertisingFilter(\'from\',this.value)"></label><label>Hasta <input class="form-input" type="date" value="'+esc(to)+'" onchange="cyaAdvertisingFilter(\'to\',this.value)"></label><label>Campaña <select class="form-input" onchange="cyaAdvertisingFilter(\'campaign\',this.value)">'+opts+'</select></label></div><p style="color:var(--text-muted)">Resumen del CRM preliminar. Las ganancias y los reportes usan únicamente cifras del cruce verificable.</p>'+body+'</section>';
};
})();
