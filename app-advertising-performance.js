/* Read-only advertising workspace. No changes to Meta integration. */
(function(){
'use strict';
let tab='Resumen',from='',to='',campaign='';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>v===null?'No disponible':Number(v).toLocaleString('es-MX',{style:'currency',currency:'MXN'});
const fmt=v=>v===null?'No disponible':String(v);
const card=(label,value)=>'<div class="card" style="padding:16px;min-width:0"><div class="form-label">'+esc(label)+'</div><strong style="font-size:22px;overflow-wrap:anywhere">'+esc(value)+'</strong></div>';
const meta=l=>l.metaLead||l.origenMeta||{};
const cid=l=>String(meta(l).campaignId||meta(l).campaign_id||'');
const refresh=()=>renderPage('rendimiento');
window.cyaAdvertisingFilter=function(key,value){if(key==='from')from=value;if(key==='to')to=value;if(key==='campaign')campaign=value;refresh();};
window.cyaAdvertisingTab=function(value){if(['Resumen','Campañas','Conversión','Finanzas','Reportes','Configuración'].includes(value)){tab=value;refresh();}};
window.renderAdvertisingPerformance=function(){
 const advisor=typeof sesionActiva!=='undefined'?sesionActiva?.id:null;
 if(!advisor||!window.CyaAdvertisingMetrics)return '<div class="card">Inicia sesión para consultar tus resultados personales.</div>';
 if(!to){const d=new Date();to=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
 if(!from)from=to.slice(0,7)+'-01';
 const leads=(typeof leadsVistaActual==='function'?leadsVistaActual():[]).filter(l=>String(l.asesorId)===String(advisor));
 const clients=(typeof clientesVistaActual==='function'?clientesVistaActual():[]).filter(c=>String(c.asesorId)===String(advisor));
 const campaigns=new Map();for(const l of leads)if(cid(l))campaigns.set(cid(l),meta(l).campaignName||cid(l));
 const opts='<option value="">Todas las campañas</option>'+[...campaigns].map(([k,v])=>'<option value="'+esc(k)+'" '+(k===campaign?'selected':'')+'>'+esc(v)+'</option>').join('');
 const nav=['Resumen','Campañas','Conversión','Finanzas','Reportes','Configuración'].map(t=>'<button type="button" class="btn '+(tab===t?'btn-primary':'')+'" onclick="cyaAdvertisingTab(\''+t+'\')">'+t+'</button>').join('');
 let body='';
 try{
 const m=window.CyaAdvertisingMetrics.summarize({leads,clients,advisorId:advisor,from,to,campaignId:campaign,commission:c=>{if(c.colaboradorId){const col=typeof colaboradorDeCliente==='function'?colaboradorDeCliente(c):null;return col&&typeof comisionDelAsesor==='function'?comisionDelAsesor(c,col):null;}return typeof comisionEfectiva==='function'?comisionEfectiva(c):null;},isPaid:c=>typeof comisionEstaCobrada==='function'&&comisionEstaCobrada(c),isClosed:c=>!c.descartado&&!c.devueltoAProspectos&&['concluido','honorarios_recibidos'].includes(c.etapa)});
 const cards=(items)=>'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">'+items.map(x=>card(...x)).join('')+'</div>';
 if(tab==='Resumen')body=cards([['Prospectos CRM',m.crmLeads],['Convertidos vinculados',m.converted],['Conversión',m.conversionRate===null?'No disponible':m.conversionRate+'%'],['Inversión Meta',money(m.spend)],['Comisiones cobradas de la cohorte',money(m.collected)],['Trámites concluidos',m.closed]]);
 if(tab==='Campañas')body='<div class="card" style="padding:16px"><strong>Campañas identificadas en el CRM</strong>'+[...campaigns].map(([k,v])=>'<p>'+esc(v)+' · '+esc(k)+'</p>').join('')+'<p>La inversión por campaña requiere conectar el histórico privado.</p></div>';
 if(tab==='Conversión')body=cards([['En seguimiento',m.followup],['Descartados',m.discarded],['Convertidos',m.converted],['Vínculos ambiguos',m.ambiguous],['Convertidos sin vínculo',m.unlinkedConverted]])+'<div class="card" style="padding:16px;margin-top:12px">'+Object.entries(m.causes).map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join('')+'</div>';
 if(tab==='Finanzas')body=cards([['Comisiones cobradas de la cohorte',money(m.collected)],['Comisiones pendientes',money(m.pending)],['Comisiones sin determinar',m.unknownCommission],['Inversión',money(m.spend)]])+'<p>Resultados de clientes captados en el periodo, no flujo de caja por fecha de pago. Rentabilidad pendiente de conciliar inversión y cobertura.</p>';
 if(tab==='Reportes')body='<div class="card" style="padding:16px">El informe anonimizado y las exportaciones se habilitarán tras validar la conciliación.</div>';
 if(tab==='Configuración')body='<div class="card" style="padding:16px"><strong>Integración Meta Ads existente</strong><p>La configuración permanece en Mi cuenta para evitar afectar la conexión activa.</p><button class="btn btn-primary" onclick="navigate(\'cuenta\')">Abrir Mi cuenta</button></div>';
 }catch(e){body='<div class="card" style="padding:16px">No se pudo calcular el periodo seleccionado. Verifica las fechas.</div>';}
 return '<section style="display:grid;gap:14px"><div class="section-title">Rendimiento publicitario · Mi vista</div><div style="display:flex;flex-wrap:wrap;gap:6px">'+nav+'</div><div class="card" style="padding:12px;display:flex;flex-wrap:wrap;gap:12px"><label>Desde <input class="form-input" type="date" value="'+esc(from)+'" onchange="cyaAdvertisingFilter(\'from\',this.value)"></label><label>Hasta <input class="form-input" type="date" value="'+esc(to)+'" onchange="cyaAdvertisingFilter(\'to\',this.value)"></label><label>Campaña <select class="form-input" onchange="cyaAdvertisingFilter(\'campaign\',this.value)">'+opts+'</select></label></div><p style="color:var(--text-muted)">Vista preliminar: solo conversiones con vínculo explícito; histórico de gasto aún no conectado.</p>'+body+'</section>';
};
})();
