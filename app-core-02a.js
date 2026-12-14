// ==================== RENDER ====================
function renderPage(page){
  if(((['configuracion','servicios'].includes(page)&&!isTechnicalAdmin())||(page==='asesores'&&!isAdmin()))) page='cuenta';
  const el=document.getElementById('main-content');
  if(page==='dashboard')        el.innerHTML=renderDashboard();
  else if(page==='leads')       el.innerHTML=renderLeads();
  else if(page==='clientes')    el.innerHTML=renderClientes();
  else if(page==='pipeline')    el.innerHTML=renderPipeline();
  else if(page==='configuracion') el.innerHTML=renderConfiguracion();
  else if(page==='finanzas')    el.innerHTML=renderFinanzas();
  else if(page==='rendimiento') el.innerHTML=typeof renderAdvertisingPerformance==='function'?renderAdvertisingPerformance():renderComingSoon(page);
  else if(page==='servicios')   el.innerHTML=renderServicios();
  else if(page==='contratos')   el.innerHTML=renderContratos();
  else if(page==='agenda')      el.innerHTML=renderAgenda();
  else if(page==='plantillas')  el.innerHTML=renderPlantillas();
  else if(page==='asesores')    el.innerHTML=window.CyaCommercialDirectory?.renderWorkspace(renderAsesores)??renderAsesores();
  else if(page==='colaboradores') el.innerHTML=renderColaboradores();
  else                          el.innerHTML=renderComingSoon(page);
  if(page==='cuenta') el.innerHTML=renderMiCuenta();
  if(page==='agenda')     setTimeout(renderCalMini,50);
  if(page==='dashboard')  setTimeout(initCharts,50);
}

// ---- DASHBOARD ----
let dashboardVistaElegibilidad='grafica';
let dashboardVistaDescarte='lista';
let dashboardAgendaAbierta=true;
let dashboardAccionesAbiertas=true;

function toggleDashboardCard(tipo){
  if(tipo==='elegibilidad') dashboardVistaElegibilidad=dashboardVistaElegibilidad==='lista'?'grafica':'lista';
  if(tipo==='descarte') dashboardVistaDescarte=dashboardVistaDescarte==='lista'?'grafica':'lista';
  renderPage('dashboard');
}

function toggleDashboardPanel(tipo){
  if(tipo==='agenda') dashboardAgendaAbierta=!dashboardAgendaAbierta;
  if(tipo==='acciones') dashboardAccionesAbiertas=!dashboardAccionesAbiertas;
  renderPage('dashboard');
}

function agendaPrioritariaDashboard(){
  const hoy=new Date();hoy.setHours(0,0,0,0);
  const fin=new Date(hoy);fin.setDate(fin.getDate()+6);
  const hoyISO=fechaISOLocal(hoy),finISO=fechaISOLocal(fin);
  return eventosVistaActual().filter(e=>{
    if(e.completado||e.cancelarRecordatorio||!/^\d{4}-\d{2}-\d{2}$/.test(e.fecha||'')) return false;
    return e.fecha<=finISO;
  }).sort((a,b)=>`${a.fecha} ${a.hora||'23:59'}`.localeCompare(`${b.fecha} ${b.hora||'23:59'}`)).map(e=>({
    ...e,vencido:e.fecha<hoyISO,hoy:e.fecha===hoyISO,
  }));
}

function renderDashboardAgendaPrioritaria(){
  const eventos=agendaPrioritariaDashboard();
  const vencidos=eventos.filter(e=>e.vencido).length;
  const TIPO_LABELS={llamada:'Llamada',whatsapp:'WhatsApp',meet:'Meet',cita:'Cita',recordatorio:'Recordatorio',vencimiento:'Vencimiento',otro:'Otro'};
  const TIPO_COLORS={llamada:'#3b82f6',whatsapp:'#25d366',meet:'#8b5cf6',cita:'#0ea5e9',recordatorio:'#10b981',vencimiento:'#ef4444',otro:'#64748b'};
  return `<section class="card dashboard-priority-card dashboard-agenda-card">
    <div class="card-header dashboard-priority-header" role="button" tabindex="0" aria-expanded="${dashboardAgendaAbierta}" onclick="toggleDashboardPanel('agenda')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleDashboardPanel('agenda');}">
      <div class="dashboard-priority-title">
        <span class="dashboard-collapse-icon">${dashboardAgendaAbierta?'▾':'▸'}</span>
        <div><div class="card-title">Agenda prioritaria</div><div class="dashboard-priority-sub">Vencidos y próximos 7 días naturales</div></div>
        <span class="chip ${vencidos?'chip-red':'chip-blue'}">${eventos.length}</span>
      </div>
      <button class="btn dashboard-panel-link" onclick="event.stopPropagation();navigate('agenda',document.querySelector('[data-page=agenda]'))">Ver agenda completa</button>
    </div>
    ${dashboardAgendaAbierta?`<div class="card-body dashboard-priority-body">
      ${eventos.length?`<div class="dashboard-priority-scroll">${eventos.map(e=>{
        const cliente=e.clienteId?(store.clientes||[]).find(c=>c.id===e.clienteId):null;
        const etiqueta=e.vencido?'Vencido':e.hoy?'Hoy':fmtDate(e.fecha);
        return `<div class="dashboard-agenda-row ${e.vencido?'dashboard-row-danger':''}">
          <div class="dashboard-event-date ${e.vencido?'is-overdue':e.hoy?'is-today':''}">${etiqueta}</div>
          <div class="dashboard-event-marker" style="background:${TIPO_COLORS[e.tipo]||TIPO_COLORS.otro}"></div>
          <div class="dashboard-event-copy">
            <div class="dashboard-event-title">${escapeHTMLBasico(e.titulo)}</div>
            <div class="dashboard-event-meta">${escapeHTMLBasico(TIPO_LABELS[e.tipo]||e.tipo||'Evento')}${e.hora?' · '+escapeHTMLBasico(e.hora):''}${cliente?.nombre?' · '+escapeHTMLBasico(cliente.nombre):''}</div>
          </div>
          <button class="btn dashboard-agenda-action" onclick="event.stopPropagation();${window.__cyaAforeFollowup?.eventDue(e)?`cyaAbrirSeguimientoAfore('${e.clienteId}')`:`completarEvento('${e.id}')`}">${window.__cyaAforeFollowup?.eventDue(e)?'¿El cliente asistió a su cita?':escapeHTMLBasico(botonEventoAgenda(e))}</button>
        </div>`;
      }).join('')}</div>`:`<div class="dashboard-priority-empty">✓ No tienes actividades vencidas ni pendientes para el resto de esta semana.</div>`}
    </div>`:''}
  </section>`;
}

function fechaEntradaEtapaDadoAlta(cliente){
  if(cliente.fechaAltaAfore) return cliente.fechaAltaAfore;
  const historial=[...(cliente.historial||[])].reverse();
  const entrada=historial.find(h=>h.tipo==='etapa'&&/dado de alta/i.test(h.texto||''));
  return entrada?.fecha||null;
}

function obtenerSiguienteAccion(cliente,referencia=new Date()){
  if(!cliente||cliente.descartado||cliente.archivado||cliente.devueltoAProspectos||cliente.servicio!=='retiro_desempleo') return null;
  const base={clienteId:cliente.id,etapa:cliente.etapa,nombre:cliente.nombre||'Cliente'};
  if(cliente.etapa==='contrato_firmado') return {...base,clave:'dar_alta',grupo:'Dar de alta a',boton:'Marcar dado de alta',tipo:'avanzar',tono:'normal',detalle:'Contrato firmado'};
  if(cliente.etapa==='dado_alta'){
    if(!cliente.fechaBiometrica){
      if(!fechaEntradaEtapaDadoAlta(cliente))return {...base,clave:'confirmar_alta',grupo:'Confirmar fecha de alta de',boton:'Confirmar fecha de alta',tipo:'abrir',tono:'normal',detalle:'Fecha real pendiente'};
      const dias=diasTranscurridosDesde(fechaEntradaEtapaDadoAlta(cliente),referencia);
      const tono=dias>=25?'rojo':dias>=15?'naranja':'normal';
      return {...base,clave:'solicitar_cita',grupo:'Solicitar cita en AFORE a',boton:'Registrar cita',tipo:'cita',tono,dias,detalle:`${dias} día${dias!==1?'s':''} desde el alta`};
    }
    const seguimiento=window.__cyaAforeFollowup;
    if(seguimiento?.updated(cliente))return {...base,clave:'solicitar_retiro',grupo:'Solicitar retiro a',boton:'Abrir expediente',tipo:'abrir',tono:'normal',detalle:'Expediente AFORE actualizado'};
    const confirmar=seguimiento?.due(cliente,referencia)??(cliente.fechaBiometrica<=fechaISOLocal(referencia));
    if(!confirmar)return {...base,clave:'cita_programada',grupo:'Dar seguimiento a cita AFORE de',boton:'Abrir AFORE',tipo:'abrir_afore',tono:'normal',detalle:`Cita: ${fmtDate(cliente.fechaBiometrica)} · ${cliente.horaBiometrica||'Hora pendiente'}`};
    const retraso=diasTranscurridosDesde(cliente.fechaBiometrica,referencia);
    return {...base,clave:'confirmar_afore',grupo:'¿El cliente asistió a su cita AFORE?',boton:'Confirmar asistencia',tipo:'abrir_afore',tono:retraso>0?'naranja':'normal',detalle:'¿El cliente asistió a su cita?'};
  }
  if(cliente.etapa==='afore_actualizada') return {...base,clave:'solicitar_retiro',grupo:'Solicitar retiro a',boton:'Marcar solicitud realizada',tipo:'avanzar',tono:'normal',detalle:'AFORE actualizada'};
  if(cliente.etapa==='solicitud_realizada') return {...base,clave:'revisar_deposito',grupo:'Revisar depósito de',boton:'Confirmar depósito',tipo:'avanzar',tono:'normal',detalle:'Solicitud realizada'};
  if(cliente.etapa==='deposito_recibido') return {...base,clave:'cobrar_honorarios',grupo:'Cobrar honorarios a',boton:'Confirmar honorarios',tipo:'avanzar',tono:'normal',detalle:'Depósito recibido'};
  return null;
}

function accionDashboardPospuestaHoy(cliente,accion){
  const usuario=sesionActiva?.id||'local';
  const registro=cliente?.accionesDashboardPospuestas?.[usuario];
  return Boolean(registro&&registro.fecha===fechaISOLocal(new Date())&&registro.clave===accion.clave&&registro.etapa===cliente.etapa);
}

function accionesSiguientesDashboard(){
  return (clientesVistaActual()||[]).map(c=>({cliente:c,accion:obtenerSiguienteAccion(c)})).filter(x=>x.accion&&!x.accion.prioritariaAgenda);
}

function renderDashboardSiguientesAcciones(){
  const todas=accionesSiguientesDashboard();
  const visibles=todas.filter(x=>!accionDashboardPospuestaHoy(x.cliente,x.accion));
  const pospuestas=todas.length-visibles.length;
  const orden=['dar_alta','solicitar_cita','cita_programada','confirmar_afore','solicitar_retiro','revisar_deposito','cobrar_honorarios'];
  const grupos=orden.map(clave=>visibles.filter(x=>x.accion.clave===clave)).filter(g=>g.length);
  return `<section class="card dashboard-priority-card dashboard-actions-card">
    <div class="card-header dashboard-priority-header" role="button" tabindex="0" aria-expanded="${dashboardAccionesAbiertas}" onclick="toggleDashboardPanel('acciones')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleDashboardPanel('acciones');}">
      <div class="dashboard-priority-title">
        <span class="dashboard-collapse-icon">${dashboardAccionesAbiertas?'▾':'▸'}</span>
        <div><div class="card-title">Siguientes acciones</div><div class="dashboard-priority-sub">Pendientes derivados de la etapa actual de cada cliente</div></div>
        <span class="chip chip-blue">${visibles.length}</span>
      </div>
      ${pospuestas?`<span class="dashboard-snoozed-count">${pospuestas} pospuesta${pospuestas!==1?'s':''} por hoy</span>`:''}
    </div>
    ${dashboardAccionesAbiertas?`<div class="card-body dashboard-priority-body">
      ${grupos.length?`<div class="dashboard-actions-list">${grupos.map(grupo=>{
        const titulo=grupo[0].accion.grupo;
        return `<div class="dashboard-action-group">
          <div class="dashboard-action-group-title">${escapeHTMLBasico(titulo)} <span>${grupo.length}</span></div>
          ${grupo.map(({cliente,accion})=>`<div class="dashboard-action-row action-tone-${accion.tono}">
            <div class="dashboard-action-person">
              <button class="dashboard-person-link" onclick="openPerfil('${cliente.id}')">${escapeHTMLBasico(cliente.nombre)}</button>
              <span>${escapeHTMLBasico(accion.detalle)}</span>
            </div>
            <div class="dashboard-action-buttons">
              <button class="btn dashboard-snooze-btn" onclick="posponerAccionDashboard('${cliente.id}','${accion.clave}',event)">Posponer por hoy</button>
              <button class="btn btn-primary dashboard-do-btn" onclick="realizarAccionDashboard('${cliente.id}','${accion.clave}',event)">${escapeHTMLBasico(accion.boton)}</button>
            </div>
          </div>`).join('')}
        </div>`;
      }).join('')}</div>`:`<div class="dashboard-priority-empty">✓ No hay siguientes acciones pendientes${pospuestas?' visibles; las pendientes se pospusieron por hoy.':'.'}</div>`}
    </div>`:''}
  </section>`;
}

async function posponerAccionDashboard(clienteId,clave,event){
  event?.stopPropagation();
  const cliente=(store.clientes||[]).find(c=>c.id===clienteId);
  const accion=obtenerSiguienteAccion(cliente);
  if(!cliente||!accion||accion.clave!==clave) return renderPage('dashboard');
  const usuario=sesionActiva?.id||'local';
  const anterior=cliente.accionesDashboardPospuestas?.[usuario];
  cliente.accionesDashboardPospuestas={...(cliente.accionesDashboardPospuestas||{}),[usuario]:{clave,etapa:cliente.etapa,fecha:fechaISOLocal(new Date())}};
  try{
    await supaGuardarCliente(cliente);
    showToast('Acción pospuesta hasta mañana','info');
  }catch(error){
    if(anterior) cliente.accionesDashboardPospuestas[usuario]=anterior; else delete cliente.accionesDashboardPospuestas[usuario];
  }
  renderPage('dashboard');
}

async function realizarAccionDashboard(clienteId,clave,event){
  event?.stopPropagation();
  const cliente=(store.clientes||[]).find(c=>c.id===clienteId);
  const accion=obtenerSiguienteAccion(cliente);
  if(!cliente||!accion||accion.clave!==clave){ renderPage('dashboard'); return; }
  if(accion.tipo==='cita'){
    editCliente(clienteId);
    setTimeout(()=>{switchTab('tab-datos-extra',1);document.getElementById('fc-fecha-biometrica')?.focus();},30);
    return;
  }
  if(accion.tipo==='abrir_afore'){window.cyaAbrirSeguimientoAfore?.(clienteId);return;}
  if(accion.tipo==='abrir'){ openPerfil(clienteId); return; }
  await avanzarEtapa(clienteId);
}

function renderDashboard(){
  const cartera=cyaResumenCartera();
  const clientesTotales=cartera.todos.length;
  const activos=cartera.activos.length, atendidos=cartera.atendidos.length, inconclusos=cartera.inconclusos.length;
  const leads=cyaProspectosSinConvertir();
  const pendientesCierre=cartera.activos.filter(c=>['concluido','honorarios_recibidos'].includes(c.etapa)).length;
  const enRevision=leads.filter(l=>l.estado==='semanas').length;
  const aprobados=leads.filter(l=>l.estado==='aprobado').length;

  const today=new Date();
  const dias=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  const meses=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

  return `
  <div class="dashboard-hero">
    <div>
      <div style="margin-bottom:4px;font-size:12px;color:var(--text-muted)">${dias[today.getDay()]}, ${fmtDate(fechaISOLocal(today))}</div>
      <div class="section-title dashboard-greeting">${escapeHTMLBasico(saludoDashboardActual(sesionActiva,today))}</div>
      <div class="section-sub" style="margin-bottom:0;">Resumen de la cartera seleccionada · Todo el historial.</div>
    </div>
    <div class="dashboard-view-selector">${getSelectorVistaHTML(true)}</div>
  </div>

  <div class="dashboard-priority-stack">
    ${renderDashboardAgendaPrioritaria()}
    ${renderDashboardSiguientesAcciones()}
  </div>

  <div class="kpi-grid dashboard-kpis" aria-label="Cartera de clientes">
    <div class="kpi-card kpi-accent-blue">
      <div class="kpi-label">Clientes totales</div>
      <div class="kpi-value" data-count="total">${clientesTotales}</div>
      <div class="kpi-sub">Activos + atendidos + inconclusos</div>
    </div>
    <div class="kpi-card kpi-accent-amber">
      <div class="kpi-label">Clientes activos</div>
      <div class="kpi-value" data-count="activos">${activos}</div>
      <div class="kpi-sub">En trámite o pendientes de cierre</div>
    </div>
    <div class="kpi-card kpi-accent-green">
      <div class="kpi-label">Clientes atendidos</div>
      <div class="kpi-value" data-count="atendidos">${atendidos}</div>
      <div class="kpi-sub">Expedientes cerrados</div>
    </div>
    <div class="kpi-card kpi-accent-red">
      <div class="kpi-label">Clientes inconclusos</div>
      <div class="kpi-value" data-count="inconclusos">${inconclusos}</div>
      <div class="kpi-sub">Descartados o devueltos a Prospectos</div>
    </div>
  </div>
  ${pendientesCierre?`<p class="form-helper" role="note">${pendientesCierre} expediente(s) en etapa final aún figuran como activos porque no están cerrados.</p>`:''}
  <div class="card" style="padding:12px;margin-bottom:16px">
    <strong>Prospectos (no incluidos en clientes)</strong>
    <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:6px;font-size:12px">
      <span>Total: <strong>${leads.length}</strong></span>
      <span>En revisión de semanas / NSS: <strong>${enRevision}</strong></span>
      <span>Aprobados sin convertir: <strong>${aprobados}</strong></span>
    </div>
  </div>

  <div class="dash-grid">
    <div class="card">
      <div class="card-header"><div class="card-title">Fuente de clientes</div></div>
      <div class="card-body">
        <div class="chart-wrap" style="gap:20px;">
          <div class="chart-donut-wrap"><canvas id="chart-fuentes"></canvas></div>
          <div class="chart-legend" id="legend-fuentes"></div>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Clientes por tipo de servicio</div></div>
      <div class="card-body" style="padding-right:8px;">
        <canvas id="chart-servicios" style="max-height:180px;"></canvas>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Etapas activas</div></div>
      <div class="card-body">
        ${renderStageDistribution()}
      </div>
    </div>
  </div>

  <div class="dash-grid-wide">
    <div class="card">
      <div class="card-header">
        <div class="card-title">Elegibilidad</div>
        <button class="btn" style="font-size:10px;padding:3px 8px;" onclick="toggleDashboardCard('elegibilidad')">${dashboardVistaElegibilidad==='lista'?'▥ Gráfica':'☷ Lista'}</button>
      </div>
      <div class="card-body">
        ${renderElegibilidadDist(dashboardVistaElegibilidad)}
      </div>
    </div>
    <div class="card">
      <div class="card-header">
        <div class="card-title">Causas de descarte</div>
        <button class="btn" style="font-size:10px;padding:3px 8px;" onclick="toggleDashboardCard('descarte')">${dashboardVistaDescarte==='lista'?'▥ Gráfica':'☷ Lista'}</button>
      </div>
      <div class="card-body">
        ${renderCausasDescarte(dashboardVistaDescarte)}
      </div>
    </div>
  </div>`;
}

function renderStageDistribution(){
  const cl=cyaResumenCartera().activos;
  if(!cl.length) return '<div style="font-size:12px;color:var(--text-muted)">Sin clientes activos</div>';
  const counts=new Map();
  for(const c of cl){
    const label=['honorarios_recibidos','concluido'].includes(c.etapa)
      ?'Pendientes de cierre':stageLabel(c.etapa,c.servicio);
    counts.set(label,(counts.get(label)||0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'es')).map(([label,count])=>`
    <div style="margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
        <span style="font-size:12px;color:var(--text-secondary)">${escapeHTMLBasico(label)}</span>
        <span style="font-size:12px;font-weight:600">${count}</span>
      </div>
      <div class="progress-bar-wrap"><div class="progress-bar" style="width:${Math.round(count/cl.length*100)}%"></div></div>
    </div>`
  ).join('');
}

function renderElegibilidadDist(modo='lista'){
  const leads=cyaProspectosSinConvertir();
  const items=[
    {label:'Pensiones',short:'Pensiones',val:leads.filter(l=>l.estado==='pensiones').length,color:'#7c3aed'},
    {label:'Corrección ante IMSS',short:'Corrección',val:leads.filter(l=>l.estado==='correccion_imss').length,color:'#0891b2'},
    {label:'En revisión de semanas / NSS',short:'Semanas',val:leads.filter(l=>l.estado==='semanas').length,color:'#d97706'},
    {label:'En revisión de SINDOs',short:'SINDOs',val:leads.filter(l=>l.estado==='sindos').length,color:'#2563eb'},
    {label:'Aprobados',short:'Aprobados',val:leads.filter(l=>l.estado==='aprobado').length,color:'#16a34a'},
    {label:'No elegibles por el momento',short:'No elegibles',val:leads.filter(l=>l.estado==='archivado'&&l.archivoTipo==='temporal').length,color:'#a78bfa'},
    {label:'Archivados definitivos',short:'Archivados',val:leads.filter(l=>l.estado==='archivado'&&l.archivoTipo!=='temporal').length,color:'#64748b'},
  ];
  if(modo==='grafica') return renderMiniChart(items);
  return items.map(i=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
      <div style="display:flex;align-items:center;gap:8px;">
        <div style="width:8px;height:8px;border-radius:50%;background:${i.color};flex-shrink:0;"></div>
        <span style="font-size:12px;color:var(--text-secondary)">${escapeHTMLBasico(i.label)}</span>
      </div>
      <span style="font-size:13px;font-weight:600;color:${i.color}">${i.val}</span>
    </div>
  `).join('');
}

function getCausasDescarteItems(){
  const registros=[];
  cyaProspectosSinConvertir().filter(l=>l.estado==='archivado'&&l.archivoTipo!=='temporal')
    .forEach(l=>registros.push(l.causaArchivo||'Sin causa especificada'));
  cyaResumenCartera().inconclusos.forEach(c=>registros.push(c.causaDescarte||(c.devueltoAProspectos?'Devuelto a Prospectos':'Sin causa especificada')));
  const conteo=Object.create(null);
  registros.forEach(causa=>{ conteo[causa]=(conteo[causa]||0)+1; });
  return Object.entries(conteo).sort((a,b)=>b[1]-a[1]).map(([causa,cantidad],i)=>({label:causa,short:causa.split(' ').slice(0,2).join(' '),val:cantidad,color:['#ef4444','#f97316','#f59e0b','#8b5cf6','#64748b'][i%5]}));
}

function renderCausasDescarte(modo='lista'){
  const items=getCausasDescarteItems();
  if(!items.length) return '<div style="font-size:12px;color:var(--text-muted)">Sin descartes registrados</div>';
  if(modo==='grafica') return renderMiniChart(items);
  const max=Math.max(...items.map(i=>i.val),1);
  return items.map(i=>`
    <div style="padding:7px 0;border-bottom:1px solid var(--border);">
      <div style="display:flex;justify-content:space-between;gap:10px;margin-bottom:5px;">
        <span style="font-size:12px;color:var(--text-secondary);">${escapeHTMLBasico(i.label)}</span>
        <span style="font-size:13px;font-weight:600;color:${i.color};">${i.val}</span>
      </div>
      <div class="progress-bar-wrap" style="margin:0;height:5px;"><div class="progress-bar" style="width:${Math.round(i.val/max*100)}%;height:5px;background:${i.color};"></div></div>
    </div>`).join('');
}

function renderMiniChart(items){
  if(!items.length) return '<div style="font-size:12px;color:var(--text-muted)">Sin datos registrados</div>';
  const max=Math.max(...items.map(i=>i.val),1);
  return `<div class="mini-chart">${items.map(i=>`<div class="mini-chart-col" title="${escapeHTMLBasico(i.label)}: ${i.val}"><div class="mini-chart-value">${i.val}</div><div class="mini-chart-bar" style="height:${Math.max(4,Math.round(i.val/max*120))}px;background:${i.color};"></div><div class="mini-chart-label">${escapeHTMLBasico(i.short||i.label)}</div></div>`).join('')}</div>`;
}

function renderDocsDist(){
  const cl=clientesVisibles();
  if(!cl.length) return '<div style="font-size:12px;color:var(--text-muted)">Sin datos aún</div>';
  const completos=cl.filter(c=>{ const d=c.docs||{}; const docs=docsFor(c.servicio); return docs.length>0&&docs.every(doc=>d[doc.id]); }).length;
  const incompletos=cl.filter(c=>{ const d=c.docs||{}; const docs=docsFor(c.servicio); return docs.some(doc=>!d[doc.id]); }).length;
  const sinDocs=cl.filter(c=>{ const d=c.docs||{}; return Object.keys(d).length===0; }).length;
  const pct=cl.length>0?Math.round(completos/cl.length*100):0;
  return `
    <div style="text-align:center;margin-bottom:16px;">
      <div style="font-family:var(--font-display);font-size:36px;font-weight:700;color:var(--success)">${pct}%</div>
      <div style="font-size:12px;color:var(--text-muted)">clientes con expediente completo</div>
    </div>
    <div class="progress-bar-wrap" style="height:10px;margin-bottom:16px;">
      <div class="progress-bar" style="width:${pct}%;background:var(--success);height:10px;"></div>
    </div>
    ${[{l:'Expediente completo',v:completos,c:'var(--success)'},{l:'Docs. incompletos',v:incompletos,c:'var(--warning)'},{l:'Sin documentos',v:sinDocs,c:'var(--text-muted)'}].map(i=>`
      <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border);">
        <span style="font-size:12px;color:var(--text-secondary)">${i.l}</span>
        <span style="font-size:13px;font-weight:600;color:${i.c}">${i.v}</span>
      </div>`).join('')}
  `;
}

function initCharts(){
  const cl=cyaResumenCartera().todos;
  const isDark=document.documentElement.getAttribute('data-theme')==='dark';
  const textColor=isDark?'#94a3b8':'#475569';

  // DONUT - Fuentes
  const fuenteCounts=Object.create(null);
  cl.forEach(c=>{ const f=c.fuente||'otro'; fuenteCounts[f]=(fuenteCounts[f]||0)+1; });
  const fuenteKeys=Object.keys(fuenteCounts);
  const fuenteVals=fuenteKeys.map(k=>fuenteCounts[k]);
  const fuenteColors=fuenteKeys.map((_,i)=>FUENTE_COLORS[i%FUENTE_COLORS.length]);
  const ctxF=document.getElementById('chart-fuentes');
  if(ctxF){
    if(fuenteKeys.length===0){
      ctxF.parentElement.innerHTML='<div style="font-size:12px;color:var(--text-muted);text-align:center;padding:20px 0;">Sin datos de fuente</div>';
    } else {
      chartInstances.fuentes=new Chart(ctxF,{
        type:'doughnut',
        data:{labels:fuenteKeys.map(k=>FUENTES[k]||k),datasets:[{data:fuenteVals,backgroundColor:fuenteColors,borderWidth:2,borderColor:isDark?'#1c2333':'#fff',hoverOffset:4}]},
        options:{responsive:true,maintainAspectRatio:true,cutout:'68%',plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>`${ctx.label}: ${ctx.parsed}`}}}}
      });
      const legend=document.getElementById('legend-fuentes');
      if(legend) legend.innerHTML=fuenteKeys.map((k,i)=>`
        <div class="legend-item">
          <div class="legend-dot" style="background:${fuenteColors[i]}"></div>
          <span class="legend-label">${escapeHTMLBasico(FUENTES[k]||k)}</span>
          <span class="legend-val">${fuenteVals[i]}</span>
        </div>`).join('');
    }
  }

  // BARRAS HORIZONTALES - Servicios
  const svcCounts=Object.create(null);
  cl.forEach(c=>{ const s=c.servicio||'otro'; svcCounts[s]=(svcCounts[s]||0)+1; });
  const svcKeys=Object.keys(svcCounts);
  const ctxS=document.getElementById('chart-servicios');
  if(ctxS){
    if(svcKeys.length===0){
      ctxS.parentElement.innerHTML='<div style="font-size:12px;color:var(--text-muted);padding:20px 0;">Sin datos de servicio</div>';
    } else {
      chartInstances.servicios=new Chart(ctxS,{
        type:'bar',
        data:{
          labels:svcKeys.map(k=>getSvcLabel(k)),
          datasets:[{data:svcKeys.map(k=>svcCounts[k]),backgroundColor:'rgba(59,130,246,0.7)',borderColor:'rgba(59,130,246,1)',borderWidth:1,borderRadius:4}]
        },
        options:{
          indexAxis:'y',responsive:true,maintainAspectRatio:true,
          plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>`${ctx.parsed.x} clientes`}}},
          scales:{
            x:{ticks:{color:textColor,font:{size:11},stepSize:1},grid:{color:isDark?'rgba(30,41,59,0.8)':'rgba(0,0,0,0.06)'},border:{color:'transparent'}},
            y:{ticks:{color:textColor,font:{size:11}},grid:{display:false},border:{color:'transparent'}}
          }
        }
      });
    }
  }
}

// ---- CLIENTES ----
function renderClientes(){
  const cartera=cyaResumenCartera(clientesVisibles());
  const base=cartera.todos;
  // El módulo de actividades concilia expedientes previamente completados.
  // Se difiere fuera del render para no modificar el arreglo al construir la tabla.
  if(typeof window!=='undefined'&&window.__cyaClientActivitiesV2?.reconcileCompleted){
    Promise.resolve().then(()=>window.__cyaClientActivitiesV2?.reconcileCompleted(base));
  }
  const {inconclusos:descartados,activos,atendidos}=cartera;
  const cl=activos;
  const alertas=alertasSeguimiento(activos);
  const misColabs=colaboradoresVistaActual().filter(c=>c.activo!==false);
  return `
  <div class="clients-toolbar">
    <div><div class="section-title">Clientes</div><div class="section-sub" style="margin-bottom:0;">Base de clientes y seguimiento de trámites</div></div>
    <div class="clients-view-selector">${getSelectorVistaHTML(true)}</div>
  </div>
  <p class="section-sub" style="margin:0 0 12px" data-cya-totales-clientes>Todo el historial: <strong>${base.length} clientes</strong> · ${activos.length} activos · ${atendidos.length} atendidos · ${descartados.length} inconclusos</p>
  <div class="filter-bar client-filter-bar">
    <div class="search-wrap">
      <span class="search-icon">⌕</span>
      <input placeholder="Buscar por nombre, teléfono, CURP o NSS..." oninput="filtrarClientes()" id="search-cl">
    </div>
    ${misColabs.length>0?`<select id="fil-colaborador" onchange="filtrarClientes()" style="font-size:12px;">
      <option value="">Todos los colaboradores</option>
      <option value="directo">Solo directos</option>
      ${misColabs.map(c=>`<option value="${c.id}">${c.nombre}</option>`).join('')}
    </select>`:''}
    <button class="btn" onclick="exportarClientesExcel()" title="Exportar" style="flex-shrink:0;">⬇ Excel</button>
    <button class="btn" onclick="exportarClientesPorEtapa()" title="Exportar por etapa" style="flex-shrink:0;">⬇ Por etapa</button>
  </div>
  <div class="card clients-list-card">
    <div class="table-wrap clients-table-wrap">
      <table>
        <thead><tr>
          <th class="cya-client-date-col" onclick="ordenarClientes('fechaRegistro')" style="cursor:pointer">Registro${flechaOrden('fechaRegistro')}</th>
          <th class="cya-client-name-col" onclick="ordenarClientes('nombre')" style="cursor:pointer">Nombre${flechaOrden('nombre')}</th>
          ${cyaClientesEtapasEncabezados()}
          <th class="cya-client-request-col" onclick="ordenarClientes('fechaSolicitud')" style="cursor:pointer">Solicitud${flechaOrden('fechaSolicitud')}</th>
        </tr></thead>
        <tbody id="tbody-cl">${cyaRenderClientMonths(aplicarOrden(cl))}</tbody>
      </table>
      ${cl.length===0?`
        <div class="empty-state">
          <div class="empty-icon">◎</div>
          <div class="empty-title">Sin clientes registrados</div>
          <div class="empty-sub">Agrega tu primer cliente para comenzar</div>
          <button class="btn btn-primary" onclick="openModalCliente()">+ Nuevo cliente</button>
        </div>`:''}
    </div>
    <div class="clients-mobile-list" id="clientes-mobile-list">${cyaRenderClientMonths(aplicarOrden(cl),false,true)}</div>
  </div>
  ${atendidos.length?`<details class="archivados-section clients-attended-section" style="margin-top:16px;width:100%;">
    <summary class="archivados-header cya-clients-attended-bar" style="cursor:pointer;">▸ CLIENTES ATENDIDOS (${atendidos.length})</summary>
    <div style="padding:0 14px 14px;">
      <div class="card clients-list-card" style="overflow:hidden;">
        <div class="table-wrap clients-table-wrap"><table>
          <thead><tr><th>Registro</th><th>Nombre</th>${cyaClientesEtapasEncabezados()}<th>Solicitud</th></tr></thead>
          <tbody>${cyaRenderClientMonths(aplicarOrden(atendidos),true)}</tbody>
        </table></div>
        <div class="clients-mobile-list">${cyaRenderClientMonths(aplicarOrden(atendidos),true,true)}</div>
      </div>
    </div>
  </details>`:''}
  ${descartados.length?`<details class="archivados-section clients-discarded-section" style="margin-top:12px;">
    <summary class="archivados-header" style="cursor:pointer;">CLIENTES INCONCLUSOS (${descartados.length})</summary>
    <div style="padding:0 14px 14px;">
      <div class="card clients-list-card" style="overflow:hidden;">
        <div class="table-wrap clients-table-wrap"><table>
          <thead><tr><th>Cliente</th><th>Causa</th><th>Fecha</th><th>Seguimiento</th></tr></thead>
          <tbody>${descartados.map(c=>`<tr>
            <td><span class="td-link" onclick="openPerfil('${c.id}')">${escapeHTMLBasico(c.nombre||'')}</span></td>
            <td style="font-size:12px;">${escapeHTMLBasico(c.causaDescarte||(c.devueltoAProspectos?'Devuelto a Prospectos':'—'))}</td>
            <td class="td-muted">${fmtDate(c.fechaDescarte)}</td>
            <td>${c.fechaElegibleNuevo?`<span class="chip chip-amber" style="font-size:10px;">Elegible ~${fmtDate(c.fechaElegibleNuevo)}</span>`:'—'}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>
    </div>
  </details>`:''}`;
}


/* Fila operativa acordada: fecha de alta, nombre, 12 hitos con título individual y solicitud.
 * El acceso al expediente está en el nombre. La acción de cada hito reutiliza
 * el delegado [data-cya-activity], con los permisos de la implementación original.
 */
const CYA_CLIENT_STAGE_LABELS=[
 ['contrato','Contrato'],['firmas','Firmas'],['firmado','Firmado'],['alta','ALTA'],
 ['app','AFORE Móvil'],['banco_n4','Banco N4'],['cita','Cita'],['documentos','Documentos'],
 ['expediente','Expediente actualizado'],['solicitud','Solicitud'],['deposito','Depósito'],['honorarios','Honorarios']
];
function cyaClientesEtapasEncabezados(){
 return CYA_CLIENT_STAGE_LABELS.map(([id,label])=>'<th class="cya-client-milestone-head" scope="col" title="'+label+'">'+label+'</th>').join('');
}
function cyaClientesEtapasCelda(c,step,readOnly=false){
 const id=step[0],label=step[1],real=typeof window!=='undefined'?window.__cyaClientActivitiesV2:null;
 const info=c.servicio==='retiro_desempleo'?real?.statuses?.(c)?.find(x=>x.id===id):null;
 const state=info?.state||'future',icon=state==='done'?'✓':state==='skipped'?'!':'·';
 if(c.servicio!=='retiro_desempleo')return '<td class="cya-client-milestone-cell"><span class="cya-stage-unavailable" aria-label="No aplica">—</span></td>';
 const text=label+' · '+(state==='done'?'Confirmado':state==='skipped'?'Pendiente anterior':'Sin confirmar');
 if(readOnly)return '<td class="cya-client-milestone-cell"><span class="cya-stage-cell is-'+state+'" role="img" aria-label="'+text+'" title="'+text+'">'+icon+'</span></td>';
 return '<td class="cya-client-milestone-cell"><button type="button" class="cya-stage-cell is-'+state+'" data-cya-activity="'+id+'" data-cya-client="'+escapeHTMLBasico(String(c.id))+'" aria-label="'+text+'" title="'+text+'">'+icon+'</button></td>';
}

/* Agrupación visual; no modifica expedientes ni fechas. */
const cyaClientMonthState = {};
function cyaClientClosureDate(c){
 const raw=String(c.fechaCierre||'');
 return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])(?:$|T)/.test(raw)?raw.slice(0,10):'';
}
function cyaClientClosureMonth(c){
 const exact=cyaClientClosureDate(c),month=String(c.mesConclusionHistorica||'');
 return exact?exact.slice(0,7):/^\d{4}-(0[1-9]|1[0-2])$/.test(month)?month:'';
}
function cyaClientClosureLabel(c){
 const date=cyaClientClosureDate(c),month=cyaClientClosureMonth(c);
 return 'Conclusión: '+(date?fmtDate(date):month?cyaClientMonthLabel(month)+' · día sin confirmar':'sin fecha confirmada');
}
function cyaMonthGroups(cl, attended=false){
 const groups=new Map();
 for(const c of cl){
  const raw=String((attended?c.fechaCierre:fechaSolicitudCliente(c))||'');
  const key=attended?(cyaClientClosureMonth(c)||'unknown'):/^\d{4}-(0[1-9]|1[0-2])-\d{2}(?:$|T)/.test(raw)?raw.slice(0,7):'unknown';
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(c);
 }
 if(attended)for(const items of groups.values()) items.sort((a,b)=>cyaClientClosureDate(b).localeCompare(cyaClientClosureDate(a)));
 return [...groups].sort(([a],[b])=>a==='unknown'?1:b==='unknown'?-1:b.localeCompare(a));
}
function cyaMonthClosed(key, attended){
 const id=(attended?'done-':'active-')+key;
 if(Object.prototype.hasOwnProperty.call(cyaClientMonthState,id))return cyaClientMonthState[id];
 try{const v=localStorage.getItem('cya-client-month-'+id);if(v!==null)return v==='1';}catch(e){}
 return attended;
}
function cyaToggleClientMonth(btn){
 const id=btn.dataset.clientMonth;
 const closed=btn.getAttribute('aria-expanded')==='true';
 cyaClientMonthState[id]=closed;
 try{localStorage.setItem('cya-client-month-'+id,closed?'1':'0');}catch(e){}
 document.querySelectorAll('[data-client-month="'+id+'"]').forEach(b=>{
  b.setAttribute('aria-expanded',String(!closed));
  b.querySelector('.cya-month-arrow').textContent=closed?'▸':'▾';
 });
 document.querySelectorAll('[data-client-month-body="'+id+'"]').forEach(el=>{el.hidden=closed;el.style.display=closed?'none':'';});
}
function cyaClientMonthLabel(key,attended=false){
 const names=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
 return key==='unknown'?(attended?'Sin fecha de conclusión':'Sin fecha de solicitud'):names[Number(key.slice(5))-1]+' '+key.slice(0,4);
}
function cyaRenderClientMonths(cl, attended=false, mobile=false){
 return cyaMonthGroups(cl,attended).map(([key,items])=>{
  const id=(attended?'done-':'active-')+key,closed=cyaMonthClosed(key,attended);
  const label=cyaClientMonthLabel(key,attended);
  const button='<button type="button" data-client-month="'+id+'" aria-expanded="'+!closed+'" onclick="cyaToggleClientMonth(this)" style="display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;background:transparent;border:0;color:inherit;font:inherit;font-size:11px;cursor:pointer;text-align:left;"><span class="cya-month-arrow" aria-hidden="true">'+(closed?'▸':'▾')+'</span><span style="text-transform:uppercase;font-weight:600;">'+label+'</span><span style="flex:1;border-top:1px solid currentColor;opacity:.15;"></span><span>'+items.length+(items.length===1?' cliente':' clientes')+'</span></button>';
  const attr=' data-client-month-body="'+id+'"'+(closed?' hidden style="display:none"':'');
  if(mobile)return '<div class="td-muted">'+button+'</div><div'+attr+'>'+renderClientesCards(items,null,attended)+'</div>';
  return '<tr class="td-muted"><td colspan="'+(CYA_CLIENT_STAGE_LABELS.length+3)+'" style="padding:0;border-bottom:1px solid rgba(128,128,128,.15);">'+button+'</td></tr>'+renderClientesRows(items,null,attended).replace(/<tr class="cya-client-row">/g,'<tr class="cya-client-row"'+attr+'>');
 }).join('');
}

function cyaClienteNombreHTML(c,readOnly){
 const name=escapeHTMLBasico(c.nombre||'Cliente');
 return readOnly?'<strong>'+name+'</strong>':'<button type="button" class="cya-client-open-name" onclick="openPerfil(\''+escapeHTMLBasico(String(c.id))+'\')" aria-label="Abrir expediente de '+name+'">'+name+'</button>';
}
function renderClientesRows(cl,review,attended=false){
 if(!cl.length)return '';
 return cl.map(c=>'<tr class="cya-client-row">'+
  '<td class="td-muted cya-client-date-col">'+fmtDate(c.fechaRegistro||c.fechaInicio||'')+(attended?'<small class="cya-client-closure">'+escapeHTMLBasico(cyaClientClosureLabel(c))+'</small>':'')+'</td>'+
  '<td class="cya-client-name-col">'+cyaClienteNombreHTML(c,!!review)+'</td>'+
  CYA_CLIENT_STAGE_LABELS.map(step=>cyaClientesEtapasCelda(c,step,!!review)).join('')+
  '<td class="td-muted cya-client-request-col">'+etiquetaSolicitudCliente(c)+'</td>'+
  (review?'<td class="cya-hc-review-cell">'+review(c)+'</td>':'')+'</tr>').join('');
}
function renderClientesCards(cl,review,attended=false){
 if(!cl.length)return '';
 return cl.map(c=>'<article class="client-mobile-card cya-client-mobile-slim">'+
 '<div class="client-mobile-head"><div class="client-mobile-identity">'+cyaClienteNombreHTML(c,!!review)+
 '<div class="client-mobile-phone">Registro: '+fmtDate(c.fechaRegistro||c.fechaInicio||'')+' · Solicitud: '+etiquetaSolicitudCliente(c)+'</div>'+(attended?'<div class="client-mobile-phone">'+escapeHTMLBasico(cyaClientClosureLabel(c))+'</div>':'')+'</div></div>'+
 '<div class="cya-client-mobile-steps" aria-label="Doce etapas del trámite">'+CYA_CLIENT_STAGE_LABELS.map(step=>'<div class="cya-client-mobile-step"><span>'+step[1]+'</span>'+cyaClientesEtapasCelda(c,step,!!review).replace(/^<td[^>]*>|<\/td>$/g,'')+'</div>').join('')+'</div>'+
 (review?'<div class="cya-hc-review-cell">'+review(c)+'</div>':'')+'</article>').join('');
}

function toggleAlertasClientes(el){
  const list=el?.nextElementSibling;
  if(!list) return;
  const abrir=list.hidden;
  list.hidden=!abrir;
  el.setAttribute('aria-expanded',String(abrir));
  const flecha=el.querySelector('.client-alerts-arrow');if(flecha) flecha.textContent=abrir?'▾':'▸';
}

function toggleDescartadosView(){
  const panel=document.getElementById('descartados-panel');
  if(panel) panel.style.display=panel.style.display==='none'?'block':'none';
}

function filtrarClientes(){
  const q=(document.getElementById('search-cl')?.value||'').toLowerCase();
  const colab=document.getElementById('fil-colaborador')?.value||'';
  const filtered=cyaResumenCartera(clientesVisibles()).activos.filter(c=>{
    return (!q||c.nombre.toLowerCase().includes(q)||(c.telefono||'').includes(q)||(c.curp||'').toLowerCase().includes(q)||(c.nss||'').includes(q))
      &&(!colab||(colab==='directo'?!c.colaboradorId:c.colaboradorId===colab));
  });
  const tb=document.getElementById('tbody-cl');
  if(tb) tb.innerHTML=cyaRenderClientMonths(aplicarOrden(filtered));
  const cards=document.getElementById('clientes-mobile-list');
  if(cards) cards.innerHTML=cyaRenderClientMonths(aplicarOrden(filtered),false,true);
}

function elegibleChip(e){
  if(e==='si') return '<span class="chip chip-green" style="font-size:10px;">✓ Elegible</span>';
  if(e==='no') return '<span class="chip chip-red" style="font-size:10px;">✗ No elegible</span>';
  if(e==='casi') return '<span class="chip chip-purple" style="font-size:10px;">⬡ Próximo</span>';
  if(e==='pendiente') return '<span class="chip chip-amber" style="font-size:10px;">⏳ Recontactar</span>';
  return '<span style="font-size:11px;color:var(--text-muted)">—</span>';
}

// ---- PIPELINE ----
let otrosServiciosPipelineAbierto=false;

function toggleOtrosServiciosPipeline(){
  otrosServiciosPipelineAbierto=!otrosServiciosPipelineAbierto;
  renderPage('pipeline');
}
