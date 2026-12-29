function renderPipeline(){
  const _clVista=cyaResumenCartera().activos;
  const retiro=_clVista.filter(c=>c.servicio==='retiro_desempleo');
  const otros=_clVista.filter(c=>c.servicio!=='retiro_desempleo');
  const pensiones=otros.filter(c=>c.servicio==='asesoria_pension');
  const correcciones=otros.filter(c=>c.servicio==='correccion_imss');
  const restantes=otros.filter(c=>!['asesoria_pension','correccion_imss'].includes(c.servicio));

  // Todas las etapas permanecen visibles; cada columna desplaza internamente después de 3 tarjetas.
  const fila1=STAGES_RETIRO.slice(0,5);
  const fila2=STAGES_RETIRO.slice(5);

  function renderKanbanCol(st,clientes,servicio){
    const cards=clientes.filter(c=>c.etapa===st.id);
    return `<div class="kanban-col">
      <div class="kanban-col-header">
        <div class="kanban-col-title">${st.label}</div>
        <div class="kanban-count">${cards.length}</div>
      </div>
      <div class="kanban-cards">
        ${cards.length===0
          ?'<div style="font-size:11px;color:var(--text-muted);text-align:center;padding:10px 0">—</div>'
          :cards.map(c=>`<div class="kanban-card" role="button" tabindex="0" onclick="openPerfil('${c.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openPerfil('${c.id}');}">
            <div class="kanban-card-name">${c.nombre}</div>
            <div class="kanban-card-info">${c.telefono||'—'}</div>
            ${servicio==='retiro_desempleo'&&c.montoAfore?`<div class="kanban-card-info">AFORE: $${Number(c.montoAfore).toLocaleString('es-MX')}</div>`:''}
            <div class="kanban-card-date">${fmtDate(c.fechaRegistro)}</div>
          </div>`).join('')}
      </div>
    </div>`;
  }

  function renderServicioPipeline(titulo,servicio,clientes){
    const etapas=stagesFor(servicio);
    return `<div class="pipeline-service-block">
      <div class="pipeline-service-header"><div>${titulo}</div><span class="chip chip-gray">${clientes.length} cliente${clientes.length!==1?'s':''}</span></div>
      <div class="pipeline-scroll-wrap" tabindex="0" aria-label="Etapas de ${titulo}. Desliza horizontalmente para recorrerlas."><div class="pipeline-service-grid" style="--pipeline-cols:${etapas.length};">${etapas.map(st=>renderKanbanCol(st,clientes,servicio)).join('')}</div></div>
    </div>`;
  }

  return `
  <div class="module-toolbar pipeline-toolbar">
    <div><div class="section-title">Pipeline</div><div class="section-sub" style="margin-bottom:0;">Retiro por desempleo — ${retiro.length} cliente${retiro.length!==1?'s':''} activos</div></div>
    <div class="module-view-selector pipeline-view-selector">${getSelectorVistaHTML(true)}</div>
  </div>

  <div class="mobile-scroll-hint" aria-hidden="true">Desliza para recorrer las etapas →</div>
  <!-- FILA 1 -->
  <div class="pipeline-scroll-wrap" tabindex="0" aria-label="Primeras etapas del pipeline. Desliza horizontalmente para recorrerlas.">
    <div class="pipeline-grid pipeline-grid-primary">
      ${fila1.map(st=>renderKanbanCol(st,retiro,'retiro_desempleo')).join('')}
    </div>
  </div>
  <!-- FILA 2 -->
  <div class="pipeline-scroll-wrap" tabindex="0" aria-label="Etapas finales del pipeline. Desliza horizontalmente para recorrerlas.">
    <div class="pipeline-grid pipeline-grid-secondary">
      ${fila2.map(st=>renderKanbanCol(st,retiro,'retiro_desempleo')).join('')}
    </div>
  </div>

  <div class="archivados-section" style="margin-top:20px;">
    <div class="archivados-header" onclick="toggleOtrosServiciosPipeline()">
      <span>${otrosServiciosPipelineAbierto?'▾':'▸'} OTROS SERVICIOS</span>
      <span style="font-size:10px;color:var(--text-muted);">${otros.length} cliente${otros.length!==1?'s':''}</span>
    </div>
    <div style="padding:0 14px 14px;${otrosServiciosPipelineAbierto?'':'display:none;'}">
      ${renderServicioPipeline('Pensiones','asesoria_pension',pensiones)}
      ${renderServicioPipeline('Corrección ante IMSS','correccion_imss',correcciones)}
      ${restantes.length?`<div style="margin-top:16px;"><div style="font-size:13px;font-weight:600;margin-bottom:8px;">Otros</div><div class="card" style="overflow:hidden;"><div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Servicio</th><th>Etapa</th><th>Teléfono</th></tr></thead><tbody>${restantes.map(c=>`<tr><td><span class="td-link" onclick="openPerfil('${c.id}')">${c.nombre}</span></td><td><span class="chip chip-gray">${getSvcLabel(c.servicio)}</span></td><td><span class="stage-badge stage-1">${stageLabel(c.etapa,c.servicio)}</span></td><td class="td-muted">${c.telefono||'—'}</td></tr>`).join('')}</tbody></table></div></div></div>`:''}
    </div>
  </div>
  <div class="module-export pipeline-export">
    <button class="btn" onclick="exportarClientesPorEtapa()">⬇ Exportar pipeline</button>
  </div>`;
}

// ---- PERFIL ----
function openPerfil(id){
  const c=store.clientes.find(x=>x.id===id);
  if(!c) return;
  const colaboradorFinanzas=colaboradorDeCliente(c);
  const esRetiro=c.servicio==='retiro_desempleo';
  const finanzasConfiguradas=c.finanzasConfiguradas===true;
  const financeApi=window.CyaClientFinancialRecord;
  const financeOn=financeApi?.enabled();
  const financialReadonly=financeOn?' readonly':'';
  const central=financeOn?financeApi.read(c):null;
  const finMontoValor=central?(central.montoRetiro??''):finanzasConfiguradas?(c.montoRetiro??c.montoAfore??''):(c.montoRetiro||c.montoAfore||(esRetiro?35190:''));
  const finHonorariosValor=central?(central.honorarios??''):finanzasConfiguradas?(c.honorarios??''):(c.honorarios||c.honorariosCalc||(esRetiro?(c.tarifaComisionesVersion==='2026-11'?calcComision(Number(c.montoAfore)||35193,c.servicio,c.asesorId,c).honorarios:8000):''));
  const finComisionValor=central?(central.comision??''):finanzasConfiguradas?(tieneMontoFinanciero(c.comision)?comisionEfectiva(c):''):(c.comision||c.comisionCalc||(esRetiro?(c.tarifaComisionesVersion==='2026-11'?calcComision(Number(c.montoAfore)||35193,c.servicio,c.asesorId,c).comision:comisionDefaultParaAsesor(c.asesorId)):''));
  const estadoPagoPerfil=estadoPagoEfectivo(c);
  perfilClienteActivo=id;
  perfilDirty=false;
  const stages=stagesFor(c.servicio);
  const si=stages.findIndex(s=>s.id===c.etapa);
  const docs=c.docs||{};
  const docList=docsFor(c.servicio);
  const docOk=docList.filter(d=>docs[d.id]).length;

  document.getElementById('perfil-title').textContent=c.nombre+(c.descartado?' [DESCARTADO]':'');
  document.getElementById('perfil-sub').textContent=`${getSvcLabel(c.servicio)} · ${FUENTES[c.fuente]||'—'} · Registrado ${fmtDate(c.fechaRegistro)}`;
  document.getElementById('perfil-edit-btn').onclick=()=>{ closeModal('modal-perfil'); editCliente(id); };
  // Ocultar botón descartar si ya está descartado o concluido
  const btnDesc=document.getElementById('perfil-descartar-btn');
  if(btnDesc) btnDesc.style.display=(c.descartado||c.etapa==='concluido')?'none':'';
  const btnRegresar=document.getElementById('perfil-regresar-prospecto-btn');
  if(btnRegresar) btnRegresar.style.display=(c.descartado||c.archivado||c.devueltoAProspectos)?'none':'';

  document.getElementById('perfil-body').innerHTML=`
    ${renderAlertasAFORE(c)}
    ${c.descartado?`<div class="alerta-firma alerta-roja" style="margin-bottom:12px;">🚫 DESCARTADO: ${c.causaDescarte||'—'}${c.fechaElegibleNuevo?' · Podría ser elegible: '+fmtDate(c.fechaElegibleNuevo):''}</div>`:''}
    <!-- ETAPAS CON CHECKBOXES -->
    <div class="profile-stage-wrap">
      <div class="profile-stage-track" tabindex="0" aria-label="Etapas del trámite. Desliza horizontalmente para recorrerlas.">
        ${stages.map((s,i)=>{
          const done=i<si; const active=i===si; const futuro=i>si;
          const color=done?'var(--success)':active?'var(--accent-blue)':'var(--border-strong)';
          const siguiente=futuro&&i===si+1;
          return `<div class="profile-stage-step ${done?'done':active?'active':siguiente?'next':'future'}" style="--stage-color:${color};" ${siguiente?'role="button" tabindex="0"':active?'aria-current="step"':''}
            onclick="${futuro&&i===si+1?`avanzarEtapa('${c.id}')`:''}"
            onkeydown="${siguiente?`if(event.key==='Enter'||event.key===' '){event.preventDefault();avanzarEtapa('${c.id}');}`:''}"
            title="${futuro&&i===si+1?'Click para avanzar a: '+s.label:''}">
            <div class="profile-stage-number">${done?'✓':i+1}</div>
            <div class="profile-stage-label">${s.short||s.label}</div>
          </div>`;
        }).join('')}
      </div>
      <div class="profile-stage-current">
        Etapa actual: <strong style="color:var(--accent-blue);">${stages[si]?.label||'—'}</strong>
        ${si<stages.length-1?`<span style="color:var(--text-muted);"> · Click en la siguiente etapa para avanzar</span>`:''}
      </div>
    </div>
    <!-- ALERTAS DE ESTADO -->
    ${(()=>{
      let alertas='';
      if(c.servicio==='retiro_desempleo'){
        if(!c.contratoFirmado){
          alertas+=`<div class="alerta-firma">Contrato pendiente de firma · seguimiento a cargo del asesor</div>`;
        } else {
          alertas+=`<div class="alerta-firma alerta-verde">✓ Contrato firmado el ${fmtDate(c.fechaFirmaContrato||'')}</div>`;
        }
        const docList=docsFor(c.servicio);
        const docs=c.docs||{};
        const docOkCount=docList.filter(d=>docs[d.id]).length;
        if(docOkCount < docList.length){
          const faltantes=docList.filter(d=>!docs[d.id]).map(d=>d.label);
          alertas+=`<div class="alerta-firma alerta-amarilla" style="align-items:flex-start;">⚠ <span><strong>Documentos pendientes:</strong> ${faltantes.join(', ')}</span></div>`;
        }
        if(!c.banco) alertas+=`<div class="alerta-firma alerta-amarilla">⚠ Falta cuenta bancaria completa</div>`;
        if(!c.fechaBiometrica&&!window.__cyaAforeFollowup?.updated(c)) alertas+=`<div class="alerta-firma alerta-amarilla">⚠ Falta cita de actualización de datos en AFORE</div>`;
      }
      return alertas;
    })()}

    <div class="profile-summary-grid">
      <div class="card" style="padding:12px;"><div class="kpi-label">Etapa</div><div style="font-size:14px;font-weight:600;color:var(--accent-blue);margin-top:4px;">${stageLabel(c.etapa,c.servicio)}</div></div>
      <div class="card" style="padding:12px;"><div class="kpi-label">Servicio</div><div style="margin-top:4px;font-size:13px;font-weight:600;">${getSvcLabel(c.servicio)}</div></div>
      <div class="card" style="padding:12px;"><div class="kpi-label">Documentos</div><div style="font-size:14px;font-weight:600;margin-top:4px;">${docOk}/${docList.length} <span style="font-size:11px;color:var(--text-muted)">recibidos</span></div><div class="progress-bar-wrap" style="margin-top:6px;"><div class="progress-bar" style="width:${docList.length>0?Math.round(docOk/docList.length*100):0}%;${docOk===docList.length&&docList.length>0?'background:var(--success)':''}"></div></div></div>
    </div>
    <div class="tabs profile-tabs" id="perfil-tabs" aria-label="Secciones del expediente">
      <div class="tab active" onclick="pTab('pd-contacto',this)">Contacto</div>
      <div class="tab" onclick="pTab('pd-datos',this)">Datos adicionales</div>
      <div class="tab" onclick="pTab('pd-docs',this)">Documentos</div>
      <div class="tab" onclick="pTab('pd-contratos',this)">Contratos y alta</div><div class="tab" onclick="pTab('pd-cita-afore',this)">Cita AFORE</div>
      <div class="tab" onclick="pTab('pd-historial',this)">Historial</div>
      <div class="tab" onclick="pTab('pd-finanzas',this)">Finanzas</div>
    </div>
    <!-- CONTACTO -->
    <div class="tab-panel active" id="pd-contacto">
      <div class="info-rows">
        ${[['Nombre',c.nombre],['Teléfono',c.telefono||'—'],['Correo',c.email||'—'],['Ciudad',c.ciudad||'—'],['Servicio',getSvcLabel(c.servicio)],['Fuente',FUENTES[c.fuente]||'—'],['Registro',fmtDate(c.fechaRegistro)]].map(([l,v])=>`<div class="info-row"><span class="ir-label">${l}</span><span class="ir-value">${v}</span></div>`).join('')}
        ${c.notas?`<div style="margin-top:12px;padding:12px;background:var(--bg-secondary);border-radius:var(--radius-sm);font-size:12px;color:var(--text-secondary);">${c.notas}</div>`:''}
      </div>
    </div>
    <!-- DATOS ADICIONALES -->
    <div class="tab-panel" id="pd-datos">
      <div class="info-rows">
        ${[['Registro',fmtDate(c.fechaRegistro)],['Dado de alta',fmtDate(c.fechaAltaAfore)],['AFORE',c.afore||'—'],['NSS',c.nss||'—'],['CURP',c.curp||'—'],['Domicilio',c.domicilio||'—'],['Banco',c.banco||'—'],['Nivel BBVA',esCuentaBBVA(c.banco)?(c.nivelCuentaBBVA?'Nivel '+c.nivelCuentaBBVA:'Sin especificar'):'—'],['Cita actualización AFORE',c.fechaBiometrica?fmtDate(c.fechaBiometrica):'—'],['Cantidad a retirar de AFORE',c.montoAfore?'$'+Number(c.montoAfore).toLocaleString('es-MX'):'—']].map(([l,v])=>`<div class="info-row"><span class="ir-label">${l}</span><span class="ir-value">${v}</span></div>`).join('')}
      </div>
    </div>
    <!-- DOCS -->
    <div class="tab-panel" id="pd-docs">
      <div class="docs-checklist">
        ${docList.map(d=>`<div class="doc-item">
          <div class="doc-check ${docs[d.id]?'checked':''}" onclick="toggleDoc('${c.id}','${d.id}',this)">${docs[d.id]?'✓':''}</div>
          <div class="doc-name">${d.label}</div>
          <div class="doc-status-text">${docs[d.id]?'Recibido':'Pendiente'}</div>
        </div>`).join('')}
        ${(c.docsExtra||[]).map(de=>`<div class="doc-item">
          <div class="doc-check ${docs['extra_'+de.replace(/\s/g,'_')]?'checked':''}" onclick="toggleDoc('${c.id}','extra_${de.replace(/\s/g,'_')}',this)">${docs['extra_'+de.replace(/\s/g,'_')]?'✓':''}</div>
          <div class="doc-name">${de} <span style="font-size:10px;color:var(--text-muted)">(adicional)</span></div>
          <div class="doc-status-text">${docs['extra_'+de.replace(/\s/g,'_')]?'Recibido':'Pendiente'}</div>
        </div>`).join('')}
      </div>
      <div class="profile-add-doc">
        <input class="form-input" id="extra-doc-perfil-${c.id}" placeholder="Agregar documento..." style="font-size:12px;">
        <button class="btn" onclick="addExtraDocPerfil('${c.id}')" style="font-size:12px;flex-shrink:0;">+ Agregar</button>
      </div>
    </div>
    <div class="tab-panel" id="pd-cita-afore">${fichaAforeHTML(c.afore)}<p>Cita: ${fmtDate(c.fechaBiometrica)} ${esc(c.horaBiometrica||'Hora por confirmar')}</p><p>${esc(c.sucursalAfore||'')}</p><button class="btn" onclick="editCliente('${c.id}');switchTab('tab-cita-afore',2)">Editar cita</button></div>
    <!-- CONTRATOS -->
    <div class="tab-panel" id="pd-contratos">
      ${window.CyaHistoricalContracts?.section(c)||''}
      <!-- Estado firma -->
      <div style="margin-bottom:16px;">
        <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px;">Estado del contrato</div>
        <div class="profile-contract-status">
          <div>
            <div style="font-size:13px;font-weight:600;">${c.contratoFirmado?'Contrato firmado':'Contrato pendiente de firma'}</div>
            <div style="font-size:10px;color:var(--text-muted);margin-top:3px;">El estado se actualiza al avanzar a la etapa 3 · Firmado</div>
          </div>
          ${c.contratoFirmado?`<span class="chip chip-green">✓ Firmado</span>`:`<span class="chip chip-red">✗ Pendiente</span>`}
        </div>
        <div class="form-row">${inputFecha('perfil-firma',c.fechaFirmaContrato,'Fecha real de firma')}${inputFecha('perfil-alta',c.fechaAltaAfore,'Fecha real de Dado de alta')}</div><p>Solicitud prevista: ${etiquetaSolicitudCliente(c)}</p><button class="btn btn-primary" onclick="guardarFechasContratoAlta('${c.id}')">Guardar fechas</button>

      </div>
      <hr class="divider">
      <!-- Historial de contratos generados -->
      <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px;">Historial de contratos generados</div>
      ${!(c.historialContratos||[]).length?
        `<div style="font-size:12px;color:var(--text-muted);padding:12px 0;">Sin contratos generados desde el sistema</div>`:
        (c.historialContratos||[]).slice().reverse().map(h=>`
        <div class="hist-contrato-item">
          <div class="hist-contrato-icon">▤</div>
          <div style="flex:1;">
            <div style="font-size:12px;font-weight:500;">${h.servicio||'—'}${window.CyaContractStage6?.enabled()?' · '+escapeHTMLBasico(window.CyaContractStage6.historyLabel(h,c.historialContratos)):''}</div>
            <div style="font-size:11px;color:var(--text-muted);">Generado el ${fmtDateTime(h.fecha)} · Por ${h.generadoPor||'—'}</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="chip chip-gray" style="font-size:10px;">${h.estado||'Generado'}</span>
            ${(h.htmlSnapshot||h.docxPath)?`<button class="btn" style="font-size:10px;padding:3px 8px;" onclick="verVersionContrato('${c.id}','${h.id}')">Ver</button>`:''}
          </div>
        </div>`).join('')}
      <div style="margin-top:12px;">
        <button class="btn" onclick="closeModal('modal-perfil');navigate('contratos',document.querySelector('[data-page=contratos]'));setTimeout(()=>preseleccionarCliente('${c.id}'),150);" style="font-size:12px;">
          + Generar nuevo contrato
        </button>
      </div>
    </div>

    <!-- HISTORIAL -->
    <div class="tab-panel" id="pd-historial">
      <div class="timeline">
        ${!(c.historial||[]).length?'<div style="font-size:12px;color:var(--text-muted)">Sin actividad registrada</div>':
          [...(c.historial||[])].reverse().map(h=>`<div class="tl-item"><div class="tl-dot ${h.tipo==='etapa'?'tl-dot-blue':h.tipo==='doc'?'tl-dot-green':'tl-dot-gray'}"></div><div class="tl-date">${fmtFechaHistorial(h.fecha)}</div><div class="tl-text">${escapeHTMLBasico(h.texto||'')}${financeOn?(financeApi.history(h)||''):''}</div></div>`).join('')}
      </div>
    </div>
    <!-- FINANZAS -->
    <div class="tab-panel" id="pd-finanzas">
      ${financeOn?`<div class="profile-finance-auto"><div class="section-title">Comparación comercial y registro financiero</div>${financeApi.summary(c)}${financeApi.launcher(c)}${financeApi.blocked(c)?'<p class="section-sub">Expediente cerrado, inconcluso o cobrado: importes protegidos.</p>':''}</div>`:esRetiro&&c.montoAfore?`
      <div class="profile-finance-auto">
        <div style="font-size:11px;color:var(--accent-blue);font-weight:600;margin-bottom:8px;">CÁLCULO AUTOMÁTICO — Monto AFORE: $${Number(c.montoAfore).toLocaleString('es-MX')}</div>
        <div class="profile-finance-auto-grid">
          <div><div style="font-size:10px;color:var(--text-muted)">Honorarios empresa</div><div style="font-size:14px;font-weight:600;">$${Number(c.honorariosCalc||0).toLocaleString('es-MX')}</div></div>
          <div><div style="font-size:10px;color:var(--text-muted)">Comisión automática de referencia</div><div style="font-size:14px;font-weight:600;color:var(--warning);">${formatoMoneda(c.comisionCalc||0)}</div></div>
          <div><div style="font-size:10px;color:var(--text-muted)">Retiro est.</div><div style="font-size:13px;font-weight:600;">${fmtDate(c.fechaRetiroEstimada)}</div></div>
        </div>
      </div>`:''}
      <div class="info-rows" style="margin-bottom:14px;">
        <div class="info-row"><span class="ir-label">Cantidad a retirar de AFORE</span><span class="ir-value">${central?financeApi.money(central.montoRetiro):(c.montoRetiro||c.montoAfore)?'$'+Number(c.montoRetiro||c.montoAfore).toLocaleString('es-MX'):'— (pendiente)'}</span></div>
        <div class="info-row"><span class="ir-label">Honorarios empresa</span><span class="ir-value">${central?financeApi.money(central.honorarios)+(central.honorariosReferencia?' (referencia)':''):c.honorarios?'$'+Number(c.honorarios).toLocaleString('es-MX'):'—'}</span></div>
        <div class="info-row"><span class="ir-label">Comisión aplicada</span><span class="ir-value" style="color:var(--success);font-size:15px;">${comisionEfectiva(c)>0?formatoMoneda(comisionEfectiva(c))+(tieneMontoFinanciero(c.comision)?'':' (estimada)'):'—'}</span></div>
        ${colaboradorFinanzas&&comisionEfectiva(c)>0?`<div class="info-row"><span class="ir-label">Distribución de comisión</span><span class="ir-value">Asesor ${formatoMoneda(comisionDelAsesor(c,colaboradorFinanzas))} · ${escapeHTMLBasico(colaboradorFinanzas.nombre)} ${formatoMoneda(comisionDelColaborador(c,colaboradorFinanzas))}</span></div>`:''}
        <div class="info-row"><span class="ir-label">Estado de pago</span><span class="ir-value" style="${estadoPagoPerfil==='Cobrado'?'color:var(--success)':estadoPagoPerfil==='Pendiente'?'color:var(--warning)':''}">${estadoPagoPerfil||'—'}</span></div>
      </div>
      <hr class="divider">
      <div style="font-size:11px;color:var(--text-muted);font-weight:600;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:12px;">Editar / confirmar datos de cobro</div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">Cantidad a retirar de AFORE</label><input class="form-input" id="fin-monto-${c.id}"${financialReadonly} value="${finMontoValor}" type="number" style="font-size:12px;"></div>
        <div class="form-group"><label class="form-label">Honorarios <span style="color:var(--text-muted);font-weight:400">${financeOn?'(editar en Registro financiero)':'(editable)'}</span></label><input class="form-input" id="fin-hon-${c.id}"${financialReadonly} value="${finHonorariosValor}" type="number" style="font-size:12px;"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">${colaboradorFinanzas?'Comisión total a repartir':'Comisión'} <span style="color:var(--text-muted);font-weight:400">(editable)</span></label><input class="form-input" id="fin-com-${c.id}"${financialReadonly} value="${finComisionValor}" type="number" style="font-size:12px;"></div>
        <div class="form-group"><label class="form-label">Fecha retiro estimada <span style="color:var(--text-muted);font-weight:400">(editable)</span></label><input class="form-input input-fecha-mx" id="fin-fecha-${c.id}" value="${fechaISOaMX(c.fechaRetiroEstimada||'')}" type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" autocomplete="off" oninput="mascaraFechaMX(this)" onblur="validarVisualFechaMX(this)" style="font-size:12px;"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">Estado de pago</label>
          <select class="form-select" id="fin-estado-${c.id}"${financeOn&&financeApi.paid(c)?' disabled':''} style="font-size:12px;">
            <option value="">— Seleccionar —</option>
            ${['Pendiente','Cobrado','Pagará con pagaré'].map(o=>`<option value="${o}" ${estadoPagoPerfil===o?'selected':''}>${o}</option>`).join('')}
          </select>
        </div>
      </div>
      <button class="btn btn-primary profile-finance-save" onclick="guardarFinanzas('${c.id}')" style="font-size:12px;">Guardar datos de cobro</button>
    </div>
  `;
  document.getElementById('modal-perfil').classList.add('open');
}

function pTab(id, el){
  document.querySelectorAll('#perfil-tabs .tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('#perfil-body .tab-panel').forEach(p=>p.classList.remove('active'));
  el.classList.add('active');
  document.getElementById(id).classList.add('active');
}

// ---- MODAL CLIENTE ----
function openModalCliente(origenLeadId=null){
  window.CyaClientCaptureDetails?.reset();
  leadConversionPendienteId=origenLeadId||null;
  editingId=null;
  extraDocsModal=[];
  clearModalCliente();
  // Poblar servicios desde store
  const sel=document.getElementById('fc-servicio');
  sel.innerHTML='<option value="">— Seleccionar —</option>'
    +store.servicios.filter(s=>s.activo!==false).map(s=>`<option value="${s.id}">${s.nombre}</option>`).join('');
  document.getElementById('modal-cliente-title').textContent='Nuevo cliente';
  switchTab('tab-contacto',0);
  document.getElementById('modal-cliente').classList.add('open');
  clienteFormDirty=false;
  activarSeguimientoFormularioCliente();
  const origin=leadConversionPendienteId?store.leads.find(l=>l.id===leadConversionPendienteId):null;
  window.CyaCommercialDirectory?.mountCapture('client',{origin,expectsOrigin:Boolean(leadConversionPendienteId)});
}

function editCliente(id){
  window.CyaClientCaptureDetails?.reset();
  const c=store.clientes.find(x=>x.id===id);
  if(!c) return;
  leadConversionPendienteId=null;
  editingId=id;
  extraDocsModal=[...(c.docsExtra||[])];
  document.getElementById('modal-cliente-title').textContent='Editar cliente';
  // Poblar servicios
  const sel=document.getElementById('fc-servicio');
  sel.innerHTML='<option value="">— Seleccionar —</option>'
    +store.servicios.filter(s=>s.activo!==false).map(s=>`<option value="${s.id}">${s.nombre}</option>`).join('');
  setVal('fc-nombre',c.nombre);setVal('fc-telefono',c.telefono);setVal('fc-email',c.email);
  setVal('fc-ciudad',c.ciudad);setVal('fc-servicio',c.servicio);setVal('fc-etapa',c.etapa);
  setVal('fc-fuente',c.fuente);setVal('fc-notas',c.notas);
  poblarSelectColaborador();
  setVal('fc-colaborador',c.colaboradorId||'');
  setVal('fc-col-pct',c.colPct||50);
  setVal('el-semanas',c.el_semanas);setVal('el-imss',c.el_imss);
  setVal('el-retiro',c.el_retiro);setVal('el-fecha',c.el_fecha);
  setVal('fc-nss',c.nss);setVal('fc-curp',c.curp);setVal('fc-rfc',c.rfc);
  setVal('fc-monto',c.montoAfore);setVal('fc-domicilio',c.domicilio);
  setVal('fc-banco',c.banco||'');setVal('fc-clabe',c.clabe||'');
  setFechaMX('fc-fecha-biometrica',c.fechaBiometrica||'');
  setFechaMX('fc-fecha-solicitud-manual',c.fechaSolicitudManual||'');
  setVal('fc-honorarios',c.honorarios||c.honorariosCalc||'');
  setVal('fc-comision',comisionEfectiva(c)||'');
  // Re-validar indicadores
  const nssEl=document.getElementById('fc-nss');
  if(nssEl&&nssEl.value) validateNSS(nssEl);
  const curpEl=document.getElementById('fc-curp');
  if(curpEl&&curpEl.value) validateAlphaNum(curpEl,'curp-indicator',18);
  const rfcEl=document.getElementById('fc-rfc');
  if(rfcEl&&rfcEl.value) validateAlphaNum(rfcEl,'rfc-indicator',13);
  onServicioChange(c.docs);
  setVal('fc-etapa',c.etapa);
  checkElegibilidad();
  switchTab('tab-contacto',0);
  document.getElementById('modal-cliente').classList.add('open');
  clienteFormDirty=false;
  activarSeguimientoFormularioCliente();
  window.CyaCommercialDirectory?.mountCapture('client',{record:c});
  if(window.CyaClientFinancialRecord?.enabled()){
    for(const key of ['fc-monto','fc-honorarios','fc-comision','fc-col-pct']){
      const field=document.getElementById(key);
      if(field)field.readOnly=true;
    }
    const oldBtn=document.getElementById('cya-financial-edit-client');
    oldBtn?.remove();
    document.getElementById('fc-honorarios')?.closest('.form-group')?.insertAdjacentHTML('afterend',
      '<span id="cya-financial-edit-client">'+window.CyaClientFinancialRecord.launcher(c)+'</span>');
  }
}

function clearModalCliente(){
  document.getElementById('cya-financial-edit-client')?.remove();
  document.getElementById('cya-financial-quotation')?.remove();
  if(window.CyaClientFinancialRecord?.enabled())for(const key of ['fc-monto','fc-honorarios','fc-comision','fc-col-pct']){
    const field=document.getElementById(key);
    if(field)field.readOnly=false;
  }
  ['fc-nombre','fc-telefono','fc-email','fc-ciudad','fc-nss','fc-curp','fc-rfc','fc-monto','fc-honorarios','fc-comision','fc-domicilio','fc-notas','el-semanas','el-fecha','fc-prox-fecha','fc-prox-nota','fc-prox-hora','fc-banco','fc-clabe','fc-col-pct','fc-fecha-biometrica','fc-fecha-solicitud-manual'].forEach(id=>setVal(id,''));
  for(const id of ['fc-honorarios','fc-comision','fc-col-comision']){
    const field=document.getElementById(id);if(field)delete field.dataset.cyaManual;
  }
  ['fc-servicio','fc-fuente','el-imss','el-retiro','fc-prox-tipo','fc-colaborador'].forEach(id=>setVal(id,''));
  setVal('fc-etapa','perfilamiento');
  setVal('fc-prox-hora','10:00');
  poblarSelectColaborador();
  document.getElementById('docs-checklist-container').innerHTML='<div style="font-size:12px;color:var(--text-muted);">Selecciona un servicio en la pestaña Contacto para ver los documentos requeridos.</div>';
  document.getElementById('el-result').classList.remove('show','er-eligible','er-not-eligible','er-pending','er-almost');
  const fechaWrap=document.getElementById('el-fecha-wrap');
  if(fechaWrap) fechaWrap.style.display='none';
  setVal('extra-doc-new','');
}

function actualizarDocsChecklist(svc, existingDocs){
  if(!svc) svc=document.getElementById('fc-servicio')?.value||'';
  const stages=stagesFor(svc);
  const etapaEl=document.getElementById('fc-etapa');
  const currentEtapa=etapaEl.value;
  etapaEl.innerHTML=stages.map(s=>`<option value="${s.id}">${s.label}</option>`).join('');
  if(currentEtapa&&stages.find(s=>s.id===currentEtapa)) etapaEl.value=currentEtapa;
  if(!svc){ document.getElementById('docs-checklist-container').innerHTML='<div style="font-size:12px;color:var(--text-muted);">Selecciona un servicio para ver los documentos requeridos.</div>'; return; }
  const docs=docsFor(svc);
  const ed=existingDocs||{};
  let html=`<div class="docs-checklist" id="modal-docs-list">
    ${docs.map(d=>`<div class="doc-item">
      <div class="doc-check ${ed[d.id]?'checked':''}" onclick="toggleModalDoc(this)" data-doc="${d.id}">${ed[d.id]?'✓':''}</div>
      <div class="doc-name">${d.label}</div>
    </div>`).join('')}
    ${extraDocsModal.map(de=>`<div class="doc-item">
      <div class="doc-check ${ed['extra_'+de.replace(/\s/g,'_')]?'checked':''}" onclick="toggleModalDoc(this)" data-doc="extra_${de.replace(/\s/g,'_')}">${ed['extra_'+de.replace(/\s/g,'_')]?'✓':''}</div>
      <div class="doc-name">${de} <span style="font-size:10px;color:var(--text-muted)">(adicional)</span></div>
    </div>`).join('')}
  </div>`;
  document.getElementById('docs-checklist-container').innerHTML=html;
}

function addExtraDocModal(){
  const input=document.getElementById('extra-doc-new');
  const val=input.value.trim();
  if(!val) return;
  extraDocsModal.push(val);
  input.value='';
  onServicioChange();
}

function toggleModalDoc(el){
  el.classList.toggle('checked');
  el.textContent=el.classList.contains('checked')?'✓':'';
}

function switchTab(id,idx){
  const tabs=document.querySelectorAll('#modal-tabs .tab');
  const panels=document.querySelectorAll('#modal-cliente .tab-panel');
  tabs.forEach((t,i)=>t.classList.toggle('active',i===idx));
  panels.forEach(p=>p.classList.toggle('active',p.id===id));
}

async function guardarCliente(){
  const nombre=(document.getElementById('fc-nombre').value||'').trim();
  const tel=(document.getElementById('fc-telefono').value||'').trim();
  const svc=document.getElementById('fc-servicio').value;
  if(!nombre){showToast('El nombre es obligatorio','warn');return;}
  if(!tel){showToast('El teléfono es obligatorio','warn');return;}
  if(!svc){showToast('Selecciona un servicio','warn');switchTab('tab-contacto',0);return;}
  // The hybrid UI displays Mexican dd/mm/aaaa, while el-fecha remains ISO.
  // Never silently overwrite a stored date if its visible proxy is invalid.
  if(window.__cyaHybridClientEditSection==='previsional'){
    const shown=document.getElementById('cya-last-withdrawal-mx');
    const native=document.getElementById('el-fecha');
    if(shown&&shown.value.trim()&&(!native?.value||!shown.checkValidity())){
      showToast('Fecha del último retiro inválida. Usa dd/mm/aaaa','warn');
      shown.focus();
      return;
    }
  }
  const docs={};
  document.querySelectorAll('#modal-docs-list .doc-check').forEach(el=>{ docs[el.dataset.doc]=el.classList.contains('checked'); });
  const oldCliente=editingId?store.clientes.find(c=>c.id===editingId):null;
  // Extra UI-level check for partial/hybrid editing; database RLS remains authoritative.
  // Never permit a scoped save to another advisor's client even if the editor was opened directly.
  if(oldCliente&&window.__cyaHybridClientEditSection&&typeof sesionActiva!=='undefined'){
    const adminActual=typeof isAdmin==='function'?isAdmin():['admin','tech_admin'].includes(String(sesionActiva?.rol||''));
    if(!sesionActiva?.id||(!adminActual&&String(oldCliente.asesorId||'')!==String(sesionActiva.id))){
      showToast('No tienes permiso para editar este expediente','warn');
      return;
    }
  }

  const leadOrigenConversion=!editingId&&leadConversionPendienteId?store.leads.find(l=>l.id===leadConversionPendienteId):null;
  const commercial=window.CyaCommercialDirectory?.selection('client',{
    record:oldCliente,origin:leadOrigenConversion,expectsOrigin:Boolean(leadConversionPendienteId||editingId&&!oldCliente)
  });
  if(commercial&&!commercial.ok){switchTab('tab-contacto',0);return false;}

  const montoFin=getVal('fc-monto').trim();
  const honorariosFin=getVal('fc-honorarios').trim();
  const comisionFin=getVal('fc-comision').trim();
  const fechaBiometrica=leerFechaMX('fc-fecha-biometrica');
  if(fechaBiometrica===null){switchTab('tab-cita-afore',2);return;}
  const fechaSolicitudManual=leerFechaMX('fc-fecha-solicitud-manual');
  if(fechaSolicitudManual===null){switchTab('tab-contratos-alta',3);return;}
  const fechasReales=leerFechasCliente();
  if(!fechasReales){switchTab('tab-contratos-alta',3);return;}
  let confirmacionFirma=null;let confirmacionAvance=null;
  const etapaDestino=getVal('fc-etapa');
  if(svc==='retiro_desempleo'&&!oldCliente?.contratoFirmado&&etapaDestino==='contrato_firmado'){
    confirmacionFirma=await confirmarFirmaCliente({nombre,fechaFirmaContrato:fechasReales.fechaFirmaContrato});
    if(!confirmacionFirma)return;
    fechasReales.fechaFirmaContrato=confirmacionFirma.fecha;
  }else if(svc==='retiro_desempleo'&&!oldCliente?.contratoFirmado&&['dado_alta','afore_actualizada','solicitud_realizada','deposito_recibido','honorarios_recibidos'].includes(etapaDestino)&&oldCliente?.etapa!==etapaDestino){
    confirmacionAvance=await confirmarFirmaCliente({nombre},false);if(!confirmacionAvance)return;
  }
  const asesorCalculoId=commercial?commercial.advisorId:(oldCliente?.asesorId||leadOrigenConversion?.asesorId||asesorDestinoVista());
  const nuevaTarifaContrato=!oldCliente&&typeof cyaContractDecemberRate==='function'?cyaContractDecemberRate({servicio:svc}):null;
  const esNuevoEstandar=!!nuevaTarifaContrato&&Number(montoFin)===nuevaTarifaContrato.withdrawal;
  const cliente={...JSON.parse(JSON.stringify(oldCliente||{})),
    ...fechasReales,afore:getVal('fc-afore'),
    nombre,telefono:tel,email:getVal('fc-email'),ciudad:getVal('fc-ciudad'),
    servicio:svc,etapa:stagesFor(svc).some(s=>s.id===getVal('fc-etapa'))?getVal('fc-etapa'):stagesFor(svc)[0].id,fuente:getVal('fc-fuente'),notas:getVal('fc-notas'),
    nss:getVal('fc-nss'),curp:getVal('fc-curp'),rfc:getVal('fc-rfc'),
    montoAfore:montoFin===''?'':Number(montoFin),domicilio:getVal('fc-domicilio'),
    el_semanas:getVal('el-semanas'),el_imss:getVal('el-imss'),
    el_retiro:getVal('el-retiro'),el_fecha:getVal('el-fecha'),
    elegible:'si',fechaSeguimiento:oldCliente?.fechaSeguimiento||null,
    docs,docsExtra:[...extraDocsModal],
    // Nuevos campos
    colaboradorId:commercial?commercial.collaboratorId:(getVal('fc-colaborador')||null),
    colPct:Number(getVal('fc-col-pct'))||50,
    banco:getVal('fc-banco')||'',
    clabe:oldCliente?.clabe||'',
    nivelCuentaBBVA:esCuentaBBVA(getVal('fc-banco'))?getVal('fc-nivel-bbva'):(oldCliente?.nivelCuentaBBVA||''),
    horaBiometrica:getVal('fc-hora-afore'),sucursalAfore:getVal('fc-sucursal-afore'),
    fechaBiometrica,
    fechaSolicitudManual,
    honorarios:honorariosFin===''?'':Number(honorariosFin),
    comision:comisionFin===''?'':Number(comisionFin),
    finanzasConfiguradas:editingId?true:[montoFin,honorariosFin,comisionFin].some(v=>v!==''),
    tarifaComisionesVersion:oldCliente?.tarifaComisionesVersion||(esNuevoEstandar?'2026-12':(!oldCliente&&svc==='retiro_desempleo'&&tarifaEquipoEmmanuel(asesorCalculoId)?'2026-11':undefined)),
  };
  // La nueva tarifa se asigna al crear el cliente; nunca se migra un expediente anterior.
  const calc=calcComision(Number(cliente.montoAfore)||0, cliente.servicio, asesorCalculoId,cliente);
  cliente.honorariosCalc=oldCliente&&cliente.tarifaComisionesVersion!=='2026-11'&&tieneMontoFinanciero(oldCliente.honorariosCalc)
    ? oldCliente.honorariosCalc:calc.honorarios;
  cliente.comisionCalc=oldCliente&&cliente.tarifaComisionesVersion!=='2026-11'&&tieneMontoFinanciero(oldCliente.comisionCalc)
    ? oldCliente.comisionCalc:calc.comision;
  cliente.comisionManual=comisionFin!==''&&(
    oldCliente?.comisionManual===true||
    Math.abs(Number(comisionFin)-Number(calc.comision||0))>0.009
  );
  if(comisionEfectiva(cliente)>0&&!String(cliente.estadoPago||'').trim()) cliente.estadoPago='Pendiente';
  if(confirmacionFirma) aplicarConfirmacionFirma(cliente,confirmacionFirma);
  if(confirmacionAvance)addHist(cliente,'contrato','Avance con firma pendiente confirmado por '+confirmacionAvance.usuario+(confirmacionAvance.nota?' · '+confirmacionAvance.nota:''));
  if(cliente.servicio==='retiro_desempleo'){
    const etapaIdx=stagesFor(cliente.servicio).findIndex(s=>s.id===cliente.etapa);
    if(etapaIdx>=3&&!cliente.fechaAltaAfore&&oldCliente?.etapa!==cliente.etapa) cliente.fechaAltaAfore=fechaISOLocal(new Date());
    if(cliente.etapa==='solicitud_realizada') cliente.fechaSolicitudRealizada=cliente.fechaSolicitudManual||oldCliente?.fechaSolicitudRealizada||fechaISOLocal(new Date());
  }

  // Hybrid client panel edits must never overwrite unrelated stored fields.
  // This is a narrow compatibility guard for the EXISTING guardarCliente route,
  // not a second write path. Its only effect is on verified inline edits.
  const cyaInlineSection=oldCliente&&window.__cyaHybridClientEditSection||'';
  const cyaInlineFields={
    identidad:['nombre','telefono','email','ciudad','curp','domicilio','fuente'],
    previsional:['nss','rfc','el_semanas','el_imss','el_retiro','el_fecha'],
    afore:['afore','fechaBiometrica','horaBiometrica','sucursalAfore','fechaSolicitudManual'],
    banco:['banco','clabe','nivelCuentaBBVA'],
    comisiones:['colaboradorId','colPct','honorarios','comision','comisionManual','finanzasConfiguradas'],
    notas:['notas']
  };
  const cyaIsScopedSave=Boolean(cyaInlineSection&&Object.prototype.hasOwnProperty.call(cyaInlineFields,cyaInlineSection));
  const cyaNextAction=cyaIsScopedSave&&cyaInlineSection==='notas'&&oldCliente?{
    tipo:getVal('fc-prox-tipo').trim(),
    fecha:getVal('fc-prox-fecha').trim(),
    hora:getVal('fc-prox-hora').trim()||'10:00',
    nota:getVal('fc-prox-nota').trim()
  }:null;
  if(cyaNextAction?.tipo){
    const dateOk=/^\d{4}-\d{2}-\d{2}$/.test(cyaNextAction.fecha);
    const timeOk=/^([01]\d|2[0-3]):[0-5]\d$/.test(cyaNextAction.hora);
    if(!dateOk||!timeOk){
      showToast('Para programar la próxima acción, indica fecha y hora válidas','warn');
      return;
    }
  }

  if(cyaIsScopedSave){
    // Reset all fields not owned by this section back to their stored value.
    // Preserve unknown legacy keys rather than assuming the current schema
    // exhaustively describes the customer's original record.
    const allowed=new Set(cyaInlineFields[cyaInlineSection]);
    const before=JSON.parse(JSON.stringify(oldCliente));
    for(const key of Object.keys(cliente)){
      if(allowed.has(key))continue;
      if(Object.prototype.hasOwnProperty.call(before,key))cliente[key]=before[key];
      else delete cliente[key];
    }
    // The native save path has historically reused old CLABE instead of taking
    // the input's value. Read it only for the explicitly selected bank panel.
    if(cyaInlineSection==='banco')cliente.clabe=getVal('fc-clabe')||'';
    if(cyaInlineSection==='notas'&&String(oldCliente.notas||'')!==String(cliente.notas||'')){
      addHist(cliente,'nota','Nota actualizada · Anterior: '+String(oldCliente.notas||'Sin nota').slice(0,1600)+' · Nueva: '+String(cliente.notas||'Sin nota').slice(0,1600));
    }
  }

  if(editingId){
    const idx=store.clientes.findIndex(c=>c.id===editingId);
    if(idx>=0){
      const old=store.clientes[idx];
      cliente.id=editingId;
      cliente.fechaRegistro=fechasReales.fechaRegistro;
      cliente.fechaCaptura=old.fechaCaptura||old.fechaRegistro;
      cliente.historial=cliente.historial||old.historial||[];
      cliente.montoRetiro=cliente.montoAfore;
      cliente.estadoPago=old.estadoPago||(comisionEfectiva(cliente)>0?'Pendiente':'');
      // Fecha retiro: si ya existe y fue editada manualmente, preservar; si no, calcular
      cliente.fechaRetiroEstimada=cyaIsScopedSave?old.fechaRetiroEstimada:(old.fechaRetiroEstimadaManual
        ? old.fechaRetiroEstimada
        : calcFechaRetiro(old.fechaRegistro||new Date().toISOString()));
      cliente.fechaRetiroEstimadaManual=old.fechaRetiroEstimadaManual||false;
      // Si etapa cambió a espera_45 y no estaba antes, autocompletar finanzas
      if(cliente.etapa==='espera_45'&&old.etapa!=='espera_45'&&cliente.montoAfore&&!old.estadoPago){
        if(!tieneMontoFinanciero(cliente.honorarios)) cliente.honorarios=calc.honorarios;
        if(!tieneMontoFinanciero(cliente.comision)) cliente.comision=calc.comision;
        cliente.estadoPago='Pendiente';
        addHist(cliente,'finanzas',`Cálculo automático: honorarios $${calc.honorarios.toLocaleString('es-MX')}, comisión $${calc.comision.toLocaleString('es-MX')}`);
      }
      if(window.CyaClientFinancialRecord?.enabled()){
        window.CyaClientFinancialRecord.preserve(old,cliente);
        if(window.CyaClientFinancialRecord.paid(old))cliente.colaboradorId=old.colaboradorId;
      }
      addHist(cliente,'edicion','Datos actualizados');
      store.clientes[idx]=cliente;

    }
  } else {
    cliente.id='c_'+Date.now();
    cliente.fechaRegistro=fechasReales.fechaRegistro;
    cliente.fechaCaptura=new Date().toISOString();
    cliente.historial=cliente.historial||[];
    cliente.asesorId=commercial?commercial.advisorId:(leadOrigenConversion?.asesorId||asesorDestinoVista());
    const idComercial=commercial?.commercialAdvisorId||leadOrigenConversion?.asesorComercialId;
    if(idComercial)cliente.asesorComercialId=idComercial;
    cliente.asesorNombre=commercial?.advisorName||leadOrigenConversion?.asesorNombre||
      (store.asesores.find(a=>a.id===cliente.asesorId)||(commercial&&!cliente.asesorId?{}:sesionActiva)||{}).nombre||'';

    cliente.fechaRetiroEstimada=calcFechaRetiro(cliente.fechaRegistro);
    cliente.fechaRetiroEstimadaManual=false;
    const acceptedReference=document.getElementById('cya-financial-quotation')?.dataset.maxReference;
    if(window.CyaClientFinancialRecord?.enabled()&&leadOrigenConversion&&acceptedReference!==undefined)
      cliente.maximoReferencia=Number(acceptedReference);
    cliente.origenProspecto=Boolean(leadOrigenConversion);
    if(leadOrigenConversion){
      cliente.origenLeadId=leadOrigenConversion.id;
      cliente.prospectoOrigen=JSON.parse(JSON.stringify(leadOrigenConversion));
      addHist(cliente,'registro','Prospecto convertido a cliente');
    }
    // Si se registra directo en espera_45 con monto, calcular
    if(cliente.etapa==='espera_45'&&cliente.montoAfore){
      if(!tieneMontoFinanciero(cliente.honorarios)) cliente.honorarios=calc.honorarios;
      if(!tieneMontoFinanciero(cliente.comision)) cliente.comision=calc.comision;
      cliente.estadoPago='Pendiente';
      addHist(cliente,'finanzas',`Cálculo automático: honorarios $${calc.honorarios.toLocaleString('es-MX')}, comisión $${calc.comision.toLocaleString('es-MX')}`);
    }
    addHist(cliente,'registro',leadOrigenConversion?'Cliente creado desde Prospectos':'Cliente directo registrado en el sistema');
    store.clientes.push(cliente);
    // Crear próxima acción en agenda si se especificó
    const proxTipo=getVal('fc-prox-tipo');
    const proxFecha=getVal('fc-prox-fecha');
    if(proxTipo&&proxFecha){
      if(!store.agenda) store.agenda=[];
      const proxNota=getVal('fc-prox-nota');
      const proxHora=getVal('fc-prox-hora')||'10:00';
      store.agenda.push({
        id:'ev_'+Date.now(),
        titulo:(proxNota||getSvcLabel(cliente.servicio)||'Seguimiento')+' — '+cliente.nombre,
        tipo:proxTipo, fecha:proxFecha, hora:proxHora,
        notas:proxNota, clienteId:cliente.id, completado:false,
        asesorId:cliente.asesorId||sesionActiva?.id||null,
      });
      addHist(cliente,'agenda','Próxima acción agendada: '+proxFecha);
    }
    if(leadOrigenConversion){
      // El expediente del prospecto ya quedó preservado dentro del cliente.
      // Sus eventos pasan al cliente antes de retirar el registro de Prospectos.
      (store.agenda||[]).forEach(evento=>{
        if(evento.leadId!==leadOrigenConversion.id) return;
        evento.clienteId=cliente.id;
        evento.leadId=null;
        evento.asesorId=cliente.asesorId||evento.asesorId||null;
      });
      store.leads=store.leads.filter(l=>l.id!==leadOrigenConversion.id);
      leadConversionPendienteId=null;
    }

  }
  // Native Agenda integration for the Notes inline editor. The client form already
  // saves the same four inputs when creating a new customer; this closes the
  // edit-mode gap without introducing a duplicate scheduling component.
  let cyaNewAgendaId=null;
  if(cyaNextAction?.tipo){
    if(!Array.isArray(store.agenda))store.agenda=[];
    const matches=store.agenda.some(ev=>
      String(ev.clienteId||'')===String(cliente.id)&&!ev.completado&&
      String(ev.tipo||'')===cyaNextAction.tipo&&
      String(ev.fecha||'')===cyaNextAction.fecha&&
      String(ev.hora||'')===cyaNextAction.hora&&
      String(ev.notas||'')===cyaNextAction.nota);
    if(!matches){
      cyaNewAgendaId='ev_'+Date.now()+'_cya';
      store.agenda.push({
        id:cyaNewAgendaId,
        titulo:(cyaNextAction.nota||'Seguimiento')+' — '+cliente.nombre,
        tipo:cyaNextAction.tipo,fecha:cyaNextAction.fecha,
        hora:cyaNextAction.hora,notas:cyaNextAction.nota,
        clienteId:cliente.id,asesorId:cliente.asesorId||sesionActiva?.id||null,
        completado:false
      });
      addHist(cliente,'agenda','Próxima acción programada: '+cyaNextAction.fecha+' '+cyaNextAction.hora);
    }
  }
  // Keep Agenda and appointment confirmation in sync with the native AFORE
  // date/time only; changes in unrelated client sections do not add events.
  window.__cyaAforeFollowup?.schedule(cliente,oldCliente);
  editingId=cliente.id; // A failed synchronization retries this same record.
  // No hidden-card edit is allowed to refresh estimated dates or agenda rules.
  // The dedicated contract/alta and full-editor flows keep the legacy behavior.
  if(!cyaIsScopedSave)sincronizarFechasCliente(cliente,oldCliente);
  try{await cloudSyncNow({throwOnError:true});}catch(e){if(cyaNewAgendaId)store.agenda=store.agenda.filter(ev=>ev.id!==cyaNewAgendaId);showToast('Los cambios están pendientes de guardar. Intenta nuevamente.','warn');return;}
  showToast(oldCliente?'Cliente actualizado':'Cliente agregado correctamente','success');
  clienteFormDirty=false;
  const keepInline=Boolean(oldCliente&&window.__cyaHybridClientEditSection&&document.getElementById('modal-perfil')?.classList.contains('open'));
  if(keepInline){
    // Refresh the background list after confirmed persistence without closing the dossier.
    if(currentPage==='clientes'){
      const search=document.getElementById('search-cl')?.value||'';
      const collaborator=document.getElementById('fil-colaborador')?.value||'';
      const attendedOpen=document.querySelector('.clients-attended-section')?.open||false;
      renderPage('clientes');
      const searchField=document.getElementById('search-cl'),collaboratorField=document.getElementById('fil-colaborador');
      if(searchField)searchField.value=search;
      if(collaboratorField)collaboratorField.value=collaborator;
      if(search||collaborator)filtrarClientes();
      const attended=document.querySelector('.clients-attended-section');if(attended)attended.open=attendedOpen;
    }
    document.dispatchEvent(new CustomEvent('cya:client-saved',{detail:{id:cliente.id}}));
  }else{
    closeModal('modal-cliente');
    renderPage(currentPage);
  }
  return true;
}

function eliminar(id){
  if(!confirm('¿Enviar este cliente a la papelera de recuperación?')) return;
  store.clientes=store.clientes.filter(c=>c.id!==id);
  saveStore();
  showToast('Cliente eliminado','info');
  renderPage(currentPage);
}
