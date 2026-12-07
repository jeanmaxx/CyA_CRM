/* Historical contract registration: native CRM, no generated document or financial write. */
(function(w){
 'use strict';
 const MAX_BATCH=50;
 let options=null, key='',dialog=null,waiting=false;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const actor=()=>typeof sesionActiva!=='undefined'?sesionActiva:null;
 const scope=()=>actor()?.id&&typeof CA_ORG_ID!=='undefined'?CA_ORG_ID+':'+actor().id:'';
 const config=()=>scope()&&scope()===key?options:null;
 const admin=()=>['admin','tech_admin'].includes(actor()?.rol);
 const technical=()=>actor()?.rol==='tech_admin';
 const eligible=c=>c?.servicio==='retiro_desempleo'&&!c.descartado&&!c.devueltoAProspectos&&!c.contratoHistorico&&!(c.historialContratos||[]).length;
 const authorized=c=>Boolean(actor()?.id&&(admin()||c?.asesorId===actor().id));
 const toast=(s,k='warn')=>{if(typeof showToast==='function')showToast(s,k);};
 const inFlight=()=>typeof syncFlight!=='undefined'&&Boolean(syncFlight);
 const dirty=()=>inFlight()||typeof syncDiff!=='function'||syncDiff().length>0||w.cyaClientHistoricalHasDraft?.();
 const version=id=>typeof syncVersions!=='undefined'?syncVersions.clients?.[id]:null;
 const close=()=>{dialog?.remove();dialog=null;};
 const clear=()=>{options=null;key='';waiting=false;close();};
 async function load(){
   const check=scope();if(!check)return;clear();key=check;
   try{
     const r=await supabaseClient.rpc('crm_historical_contract_settings');
     if(scope()===check&&key===check&&!r.error&&r.data?.enabled===true)
       options={enabled:true,batch:r.data.batch===true};
   }catch(_){ /* Older release or feature disabled. */ }
 }
 function section(c){
   if(!authorized(c))return '';
   const stamp=c.contratoHistorico;
   if(['manual','crm'].includes(stamp?.fuente)){
     const when=stamp.fechaGeneracion?stamp.fechaGeneracion.split('-').reverse().join('/'):'No disponible';
     const label=stamp.fuente==='manual'?'Contrato generado manualmente':'Contrato generado en CRM';
     return '<section class="cya-hc-stamped"><strong>✓ '+label+'</strong><small>Fecha de generación: '+esc(when)+'</small>'+
       (stamp.nota?'<p>'+esc(stamp.nota)+'</p>':'')+'</section>';
   }
   if(!config()?.enabled||!eligible(c))return '';
   return individualFields(true,c.id,version(c.id));
 }
 const contractLabel={crm:'Contrato generado en CRM',manual:'Contrato generado manualmente'};
 function individualFields(inline,id,expected,name){
   const fields=(inline?['manual']:['crm','manual']).map(source=>
     '<div class="cya-hc-option"><label><input type="checkbox" data-hc-source="'+source+'"> '+contractLabel[source]+'</label>'+
     '<input class="form-input" type="text" data-hc-generation="'+source+'" placeholder="dd/mm/aaaa" inputmode="numeric" maxlength="10" disabled '+
     'aria-label="Fecha opcional: '+contractLabel[source]+'" title="Fecha de generación (opcional)"'+(inline?' hidden':'')+'></div>').join('');
   return '<form class="cya-hc-simple'+(inline?' is-inline':'')+'"'+' data-hc-version="'+esc(expected)+'"'+(inline?' data-hc-inline="'+esc(id)+'"':'')+'>'+
     (inline?'':'<header><h2 id="hc-title" class="section-title">Confirmar contrato</h2><p>'+esc(name||'Expediente sin nombre')+' · Selecciona solo si el contrato ya existe.</p></header>')+fields+
     '<div class="cya-hc-simple-details"'+(inline?' hidden':'')+'><label class="form-label">Notas (opcional)<textarea class="form-textarea" data-hc-note rows="2" maxlength="800"></textarea></label>'+
     '<p role="status" class="cya-hc-simple-status"></p><div class="cya-hc-actions"><button class="btn btn-primary" type="submit" disabled>Guardar</button>'+
     (inline?'':'<button class="btn" type="button" data-hc-simple-cancel>Cancelar</button>')+'</div></div></form>';
 }
 function parseDate(value,today){
   const str=String(value||'').trim();
   if(!str)return null;
   const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
   if(!m)return false;
   const iso=[m[3],m[2],m[1]].join('-'), parsed=new Date(iso+'T12:00:00Z');
   return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===iso&&iso>='1900-01-01'&&iso<=today?iso:false;
 }
 function openActivity(c){
   if(!config()?.enabled||!eligible(c)||!authorized(c))return false;
   if(dialog||waiting)return true;
   if(dirty()||!version(c.id)){toast('Guarda y sincroniza tus cambios antes de confirmar el contrato.');return true;}
   const dlg=w.document.createElement('dialog');
   if(typeof dlg.showModal!=='function'){toast('El navegador no admite esta ventana.');return true;}
   dialog=dlg;dlg.className='card cya-hc-individual';
   dlg.setAttribute('aria-labelledby','hc-title');
   dlg.innerHTML=individualFields(false,c.id,version(c.id),c.nombre);
   dlg.querySelector('[data-hc-simple-cancel]').onclick=()=>{if(!waiting)close();};
   dlg.addEventListener('cancel',e=>{e.preventDefault();if(!waiting)close();});
   dlg.querySelector('form').onsubmit=e=>{e.preventDefault();void saveIndividual(e.currentTarget,c.id);};
   w.document.body.append(dlg);dlg.showModal();
   return true;
 }
 function updateChoice(form,choice){
   const inline=form.hasAttribute('data-hc-inline');
   for(const box of form.querySelectorAll('[data-hc-source]')){
     if(box!==choice&&choice.checked)box.checked=false;
     const date=form.querySelector('[data-hc-generation="'+box.dataset.hcSource+'"]');
     date.disabled=!box.checked;if(inline)date.hidden=!box.checked;
   }
   const checked=!!form.querySelector('[data-hc-source]:checked');
   if(inline)form.querySelector('.cya-hc-simple-details').hidden=!checked;
   form.querySelector('[type=submit]').disabled=!checked;
   form.querySelector('[role=status]').textContent='';
 }
 function applyConfirmation(c,receipt,stamp){
   if(typeof syncBaseline==='undefined'||!syncBaseline.clients?.[c.id]||typeof cloudClientRows!=='function')return false;
   const entry=receipt.entry;
   if(!entry||entry.tipo!=='contrato'||typeof entry.fecha!=='string'||typeof entry.texto!=='string')return false;
   const closure=receipt.fechaCierre;
   if(closure!=null&&typeof closure!=='string')return false;
   const next={...c,contratoHistorico:stamp,historial:[...(Array.isArray(c.historial)?c.historial:[]),entry]};
   if(closure!=null)next.fechaCierre=closure;
   if(receipt.closed){next.archivado=true;next.etapa='honorarios_recibidos';}
   const index=store.clientes.indexOf(c);
   if(index<0)return false;
   store.clientes[index]=next;
   let row;
   try{row=cloudClientRows().find(r=>r.id===c.id);}
   catch(_){store.clientes[index]=c;return false;}
   if(!row){store.clientes[index]=c;return false;}
   syncBaseline.clients[c.id]=row;
   syncVersions.clients[c.id]=receipt.updated_at;
   return true;
 }
 async function saveIndividual(form,id){
   if(waiting||!config()?.enabled||form.dataset.hcFinished)return;
   const source=form.querySelector('[data-hc-source]:checked')?.dataset.hcSource;
   const c=(store.clientes||[]).find(row=>String(row.id)===String(id));
   const status=form.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
   const expected=form.dataset.hcVersion,who=scope();
   if(expected&&version(id)!==expected){status.textContent='El expediente cambió. Vuelve a abrir la confirmación.';return;}
   if(!Object.hasOwn(contractLabel,source)||!eligible(c)||!authorized(c)||!expected||dirty()){
     status.textContent='Guarda y sincroniza tus cambios antes de confirmar el contrato.';return;
   }
   const date=parseDate(form.querySelector('[data-hc-generation="'+source+'"]').value,todayInMexico());
   if(date===false){status.textContent='Revisa la fecha: usa dd/mm/aaaa y no indiques una fecha futura.';return;}
   const note=form.querySelector('[data-hc-note]').value.trim();
   const controls=[...form.querySelectorAll('input,textarea,button')].filter(el=>!el.disabled);
   waiting=true;controls.forEach(el=>el.disabled=true);status.textContent='Guardando…';
   try{
     const r=await supabaseClient.rpc('crm_confirm_historical_contracts',{p_batch:false,p_items:[{id:String(id),expected,date,source,note}]});
     if(scope()!==who)return;
     if(r.error)throw r.error;
     const receipt=r.data?.[0],stamp=receipt?.confirmation;
     if(r.data?.length!==1||receipt.id!==String(id)||!receipt.updated_at||typeof receipt.closed!=='boolean'||
       stamp?.fuente!==source||stamp.fechaGeneracion!==date||(stamp.nota??'')!==note)throw Error('receipt');
     if(dirty()||version(id)!==expected||!applyConfirmation(c,receipt,stamp)){
       status.textContent='Contrato guardado. Recarga el CRM después de guardar cualquier otro cambio.';
       form.dataset.hcFinished='1';submit.hidden=true;return;
     }
     if(form.hasAttribute('data-hc-inline'))form.outerHTML=section(store.clientes.find(row=>String(row.id)===String(id)));
     else close();
     if(typeof renderPage==='function'&&typeof currentPage!=='undefined'&&currentPage==='clientes')renderPage(currentPage);
     toast(receipt.closed?'Contrato confirmado · cliente atendido':'Contrato confirmado','success');
   }catch(err){
     status.textContent=err?.code==='PT409'?'El expediente cambió. Recarga el CRM antes de intentar de nuevo.':
       'No se pudo verificar el guardado. Recarga el CRM antes de repetirlo.';
     form.dataset.hcFinished='1';submit.hidden=true;
   }finally{if(scope()===who){waiting=false;controls.forEach(el=>el.disabled=false);}}
 }
 function controls(){
   if(!config()?.enabled||!technical())return '';
   const choices=(config().batch?'<button type="button" class="btn" data-hc-batch>Regularizar contratos por lote</button>':'')+
     (technical()?'<button type="button" class="btn" data-hc-toggle>'+ (config().batch?'Ocultar herramienta por lote':'Habilitar herramienta por lote')+'</button>':'');
   return choices?'<section class="card" style="padding:12px;margin:0 0 12px;display:flex;gap:8px;flex-wrap:wrap">'+choices+'</section>':'';
 }
 async function toggle(button){
   if(!config()?.enabled||!technical()||waiting)return;
   const next=!config().batch, who=scope();
   if(!w.confirm(next?'¿Habilitar la herramienta por lote solo para Administración técnica? No modifica ningún expediente.':'¿Ocultar la herramienta por lote? Los contratos confirmados se conservan.'))return;
   waiting=true;button.disabled=true;
   try{
      const r=await supabaseClient.rpc('crm_set_historical_contract_batch',{p_enabled:next});
      if(scope()!==who)return;
      if(r.error||r.data!==next)throw Error('state');
      options.batch=next;
      if(typeof renderPage==='function')renderPage('contratos');
   }catch(_){if(scope()===who)toast('No se pudo confirmar la configuración.');}
   finally{waiting=false;if(button.isConnected)button.disabled=false;}
 }
 const todayInMexico=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 function inferredClosureLabel(c,today){
   const iso=/^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec((String(c?.fechaSolicitudManual||'').trim()||String(c?.fechaSolicitudRealizada||'').trim()))?.[1];
   if(!iso||iso<'1900-01-01'||iso>today)return '';
   const date=new Date(iso+'T12:00:00Z');
   return Number.isFinite(+date)&&date.toISOString().slice(0,10)===iso?iso.split('-').reverse().join('/'):'';
 }
 function showReceiptDetails(area,receipt,clients){
   const byId=new Map(clients.map(c=>[String(c.id),c]));
   const stillActive=[],alreadyAttended=[];
   for(const result of receipt){
     if(result.closed)continue;
     const c=byId.get(String(result.id));
     if(!c)continue;
     (c.archivado?alreadyAttended:stillActive).push(c);
   }
   area.replaceChildren();area.inert=false;
   const group=(title,items,where,detail)=>{
     if(!items.length)return;
     const section=w.document.createElement('section');
     section.className='card cya-hc-empty';
     const heading=w.document.createElement('h3');heading.className='card-title';
     heading.textContent=title+' ('+items.length+')';
     const hint=w.document.createElement('p');hint.className='section-sub';hint.textContent=where;
     const list=w.document.createElement('ul');
     for(const c of items){
       const li=w.document.createElement('li');
       li.textContent=String(c.nombre||'Expediente sin nombre')+(detail?detail(c):'');
       list.append(li);
     }
     section.append(heading,hint,list);area.append(section);
   };
   group('Siguen activos',stillActive,'Búscalos en Clientes. El contrato quedó confirmado, pero no se cerró el trámite.',c=>{
     const raw=String(c.estadoPago||'').trim();
     const label=typeof stageLabel==='function'?String(stageLabel(c.etapa,c.servicio)||''):'';
     return (label?' · Etapa: '+label:'')+' · Pago: '+(raw||'sin confirmar');
   });
   group('Ya estaban atendidos',alreadyAttended,'Búscalos en Clientes atendidos. Se confirmó el contrato sin volver a cerrar el expediente.');
   area.hidden=!area.childElementCount;
 }
 function openBatch(){
   if(dialog||waiting||!config()?.enabled||!technical()||!config().batch)return;
   if(dirty()){toast('Guarda y sincroniza tus otros cambios antes de regularizar un contrato.');return;}
   const base=cyaRegistrosUnicos(store.clientes||[]);
   const clients=base.filter(c=>eligible(c)&&authorized(c)&&version(c.id));
   if(!base.length){toast('No hay expedientes disponibles para esta confirmación.');return;}
   const who=scope(), expected=new Map(clients.map(c=>[String(c.id),version(c.id)]));
   const dlg=w.document.createElement('dialog');if(typeof dlg.showModal!=='function'){toast('El navegador no admite esta ventana.');return;}
   dialog=dlg;dlg.className='card cya-hc-batch';
   dlg.setAttribute('aria-labelledby','hc-title');
   dlg.innerHTML='<form class="cya-hc-form"><header class="cya-hc-header"><h2 id="hc-title" class="section-title">Clientes por mes · Contratos históricos</h2><p>Confirma solo documentos que existen. No se marca firma ni se registra un pago. Si el expediente está completo, pasará a Atendidos con su fecha de conclusión. Si no tiene una, se usará la fecha de solicitud registrada, salvo que indiques otra.</p></header>'+
     '<div class="filter-bar client-filter-bar cya-hc-filters"><label class="form-label">Mes <select class="form-input" data-hc-month></select></label>'+
       '<label class="form-label">Buscar por nombre <input class="form-input" type="search" autocomplete="off" data-hc-search></label>'+
       '<div><label class="cya-hc-pending"><input type="checkbox" checked data-hc-pending> Solo pendientes</label>'+
       '<label class="cya-hc-pending"><input type="checkbox" data-hc-select-visible disabled> Seleccionar todos los visibles</label></div>'+
       '<label class="form-label cya-hc-close-period">Cambiar mes de conclusión del lote (opcional) <input class="form-input" type="month" min="1900-01" data-hc-close-month>'+
       '<small>Si lo dejas vacío, se usará la fecha de solicitud registrada, no una estimación. No reemplaza conclusiones registradas ni una fecha exacta indicada por expediente.</small></label></div>'+
     '<div class="cya-hc-rows" data-hc-rows></div><footer class="cya-hc-footer"><div><p data-hc-count aria-live="polite"></p><p role="status"></p></div>'+
     '<div class="cya-hc-actions">'+'<button class="btn" type="button" data-hc-clear hidden>Vaciar selección</button> '+
     '<button class="btn" type="button" data-hc-cancel>Cancelar</button> <button class="btn btn-primary" type="submit" disabled>Confirmar selección</button></div></footer></form>';
   const form=dlg.querySelector('form'), area=dlg.querySelector('[data-hc-rows]'), count=dlg.querySelector('[data-hc-count]'),
     status=dlg.querySelector('[role=status]'), submit=form.querySelector('[type=submit]'), cancel=form.querySelector('[data-hc-cancel]'),
     month=dlg.querySelector('[data-hc-month]'), clearSelection=dlg.querySelector('[data-hc-clear]'),
     master=dlg.querySelector('[data-hc-select-visible]');
   const today=todayInMexico(), selected=new Set(),dates=new Map(),closing=new Map(),closeMonth=dlg.querySelector('[data-hc-close-month]');
   // Both desktop rows and mobile cards render the same expedientes.
   const visibleChoices=()=>[...new Set(Array.from(area.querySelectorAll('[data-hc-check]'),b=>Number(b.dataset.hcCheck)))];
   let outsideFilter=0;
   const refresh=()=>{
     const visible=master?visibleChoices():[], chosen=visible.filter(i=>selected.has(String(clients[i].id))).length;
     outsideFilter=master?selected.size-chosen:0;
     if(master){
       master.checked=visible.length>0&&chosen===visible.length;
       master.indeterminate=chosen>0&&chosen<visible.length;
       master.disabled=waiting||!visible.length;
     }
     count.textContent=selected.size+' seleccionado'+(selected.size===1?'':'s')+' · Máximo '+MAX_BATCH+' por tanda'+
       (outsideFilter?' · '+outsideFilter+' fuera del filtro':'');
     submit.disabled=waiting||!selected.size||selected.size>MAX_BATCH;
     if(month){
       month.disabled=waiting||!!selected.size;
       month.title=selected.size?'Confirma o vacía tu selección antes de cambiar de mes':'';
       clearSelection.hidden=!selected.size;
       clearSelection.disabled=waiting;
     }
   };
   const mxDate=s=>parseDate(s,today);
   monthlyReview(base,clients,{dlg,area,selected,dates,closing,refresh,status,today,master,visibleChoices,scopeKey:who});
   cancel.onclick=close;
   dlg.addEventListener('cancel',e=>{e.preventDefault();if(!waiting)close();});
   form.onsubmit=async e=>{
     e.preventDefault();
     if(waiting||!selected.size||selected.size>MAX_BATCH||scope()!==who||!config()?.enabled||!technical()||!config().batch)return;
     const ids=[...selected];
     if(dirty()||ids.some(k=>expected.get(k)!==version(k))){status.textContent='Hay cambios pendientes o una versión nueva. No se aplicó nada.';return;}
     const converted=ids.map(k=>mxDate(dates.get(k)));
     if(converted.includes(false)){status.textContent='Revisa la fecha de generación: usa dd/mm/aaaa y no indiques una fecha futura.';return;}
     const closures=ids.map(k=>mxDate(closing.get(k))), period=closeMonth?.value||null;
     const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit'}).format(new Date());
     if(closures.includes(false)||period&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||period<'1900-01'||period>today)){
       status.textContent='Revisa la fecha o el mes de conclusión. Indica solo fechas reales, no futuras.';return;
     }
     if(!w.confirm('¿Confirmas que existen '+ids.length+' contrato(s) manual(es)? La confirmación quedará en el historial.'+
       (outsideFilter?' La selección incluye '+outsideFilter+' fuera del filtro actual.':'')))return;
     waiting=true;refresh();area.inert=true;cancel.disabled=true;status.textContent='Guardando…';
     try{
       const r=await supabaseClient.rpc('crm_confirm_historical_contracts',{p_batch:true,p_items:ids.map((k,i)=>({id:k,expected:expected.get(k),date:converted[i],closedDate:closures[i],closedMonth:closures[i]?null:period}))});
       if(scope()!==who)return;
       if(r.error)throw r.error;
       if(!Array.isArray(r.data)||r.data.length!==ids.length||new Set(r.data.map(x=>x.id)).size!==ids.length||
         r.data.some(x=>!ids.includes(x.id)||typeof x.closed!=='boolean'||!x.updated_at))throw Error('receipt');
       const moved=r.data.filter(x=>x.closed).length;
       status.textContent='Contratos confirmados: '+ids.length+' · Nuevos en Clientes atendidos: '+moved+'.';
       showReceiptDetails(area,r.data,clients);
       cancel.textContent='Recargar CRM';cancel.onclick=()=>w.location.reload();
       count.hidden=true;submit.hidden=true;if(month){dlg.querySelector('.cya-hc-filters').hidden=true;clearSelection.hidden=true;}
       dlg.addEventListener('cancel',e=>{e.preventDefault();w.location.reload();},{once:true});
     }catch(err){status.textContent=err?.code==='PT409'?'Un expediente cambió. No se aplicó la selección. Recarga antes de volver a intentar.':
       'No pude verificar el guardado. Recarga el CRM antes de repetirlo.';submit.hidden=true;}
     finally{waiting=false;cancel.disabled=false;}
   };
   w.document.body.append(dlg);refresh();dlg.showModal();
 }
 function monthlyReview(base, clients, {dlg,area,selected,dates,closing,refresh,status,today,master,visibleChoices,scopeKey}){
   const cartera=cyaResumenCartera(base), active=new Map(cyaMonthGroups(cartera.activos)),
     attended=new Map(cyaMonthGroups(cartera.atendidos,true));
   const months=[...new Set([...active.keys(),...attended.keys()])].sort((a,b)=>a==='unknown'?1:b==='unknown'?-1:b.localeCompare(a));
   const indexes=new Map(clients.map((c,i)=>[String(c.id),i]));
   const month=dlg.querySelector('[data-hc-month]'), search=dlg.querySelector('[data-hc-search]'),
     only=dlg.querySelector('[data-hc-pending]'), clear=dlg.querySelector('[data-hc-clear]'),
     storage='cya-historical-month:'+scopeKey;
   const inMonth=key=>[...(active.get(key)||[]),...(attended.get(key)||[])];
   const reviewable=c=>indexes.has(String(c.id));
   month.innerHTML=months.map(k=>{
     const pending=inMonth(k).filter(reviewable).length;
     return '<option value="'+esc(k)+'">'+(k==='unknown'?'Sin fecha':cyaClientMonthLabel(k))+' · '+pending+' pendiente'+(pending===1?'':'s')+'</option>';
   }).join('');
   let saved='';
   try{saved=w.sessionStorage.getItem(storage);}catch(_){}
   month.value=months.includes(saved)?saved:months.find(k=>inMonth(k).some(reviewable))||months[0]||'';
   const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
   const review=c=>{
     const k=String(c.id),i=indexes.get(k);
     if(i===undefined)return '<span class="td-muted">'+(c.contratoHistorico?'Histórico confirmado':
       c.historialContratos?.length?'Generado en CRM':c.servicio!=='retiro_desempleo'?'No aplica':'Sin sincronizar')+'</span>';
     const hasClosure=!!cyaClientClosureMonth(c), defaultDay=inferredClosureLabel(c,today);
     return '<label class="cya-hc-select"><input type="checkbox" data-hc-check="'+i+'"'+(selected.has(k)?' checked':'')+
       ' aria-label="Seleccionar contrato de '+esc(c.nombre||'Cliente')+'"><span>Pendiente</span></label>'+
       '<input class="form-input cya-hc-date" type="text" placeholder="dd/mm/aaaa" inputmode="numeric" maxlength="10" data-hc-date="'+i+'" value="'+esc(dates.get(k))+
       '" aria-label="Fecha de generación opcional de '+esc(c.nombre||'Cliente')+'" title="Fecha de generación del contrato (opcional)"'+(selected.has(k)?'':' hidden')+'>'+
       (hasClosure?'<small class="cya-client-closure">'+esc(cyaClientClosureLabel(c))+'</small>':
        '<input class="form-input cya-hc-date" type="text" placeholder="'+esc(defaultDay||'Conclusión dd/mm/aaaa')+'" inputmode="numeric" maxlength="10" data-hc-close-date="'+i+'" value="'+esc(closing.get(k))+
        '" aria-label="Fecha real de conclusión de '+esc(c.nombre||'Cliente')+'" title="Cambiar la fecha de conclusión (opcional)"'+(selected.has(k)?'':' hidden')+'>'+
        (defaultDay?'<small class="cya-client-closure">Por defecto: '+esc(defaultDay)+'</small>':'<small class="cya-client-closure">Sin solicitud registrada</small>'));
   };
   const render=()=>{
     const k=month.value,q=normalize(search.value).trim();
     const groups=[[false,active.get(k)||[]],[true,attended.get(k)||[]]];
     area.innerHTML=groups.map(([done,list])=>{
       const rows=list.filter(c=>(!only.checked||reviewable(c))&&(!q||normalize(c.nombre).includes(q)));
       if(!rows.length)return '';
       const title=done?'Clientes atendidos':'Clientes activos';
       const basis=done?'Mes de conclusión':'Mes de solicitud';
       return '<section class="card clients-list-card cya-hc-month-group"><h3 class="cya-hc-group-title">'+title+' <span class="td-muted">· '+basis+' · '+rows.length+'</span></h3>'+
         '<div class="table-wrap clients-table-wrap cya-hc-desktop" role="region" aria-label="'+title+'" tabindex="0"><table><thead><tr><th class="cya-client-date-col">Registro</th><th class="cya-client-name-col">Nombre</th>'+
         cyaClientesEtapasEncabezados()+'<th class="cya-client-request-col">Solicitud</th><th class="cya-hc-review-head">Contrato histórico</th></tr></thead><tbody>'+
         renderClientesRows(rows,review,done)+'</tbody></table></div><div class="cya-hc-mobile">'+renderClientesCards(rows,review,done)+'</div></section>';
     }).join('')||'<p class="cya-hc-empty">No hay '+(only.checked?'contratos pendientes':'clientes')+' que coincidan con estos filtros.</p>';
     refresh();
   };
   month.onchange=()=>{
     if(selected.size)return;
     dates.clear();closing.clear();dlg.querySelector('[data-hc-close-month]').value='';status.textContent='';
     try{w.sessionStorage.setItem(storage,month.value);}catch(_){}
     render();
   };
   search.oninput=only.onchange=render;
   clear.onclick=()=>{selected.clear();dates.clear();closing.clear();dlg.querySelector('[data-hc-close-month]').value='';status.textContent='';render();};
   const keyFor=i=>String(clients[i].id);
   const setChecked=(i,value)=>{
     const k=keyFor(i);
     if(value)selected.add(k);else selected.delete(k);
     for(const box of area.querySelectorAll('[data-hc-check="'+i+'"]'))box.checked=value;
     for(const field of area.querySelectorAll('[data-hc-date="'+i+'"],[data-hc-close-date="'+i+'"]'))field.hidden=!value;
   };
   master.onchange=()=>{
     if(waiting)return;
     const visible=visibleChoices();
     if(!master.checked){
       for(const i of visible)setChecked(i,false);
       status.textContent='';
     }else{
       for(const i of visible)if(selected.size<MAX_BATCH&&!selected.has(keyFor(i)))setChecked(i,true);
       const remaining=visible.filter(i=>!selected.has(keyFor(i))).length;
       status.textContent=remaining?'Límite de '+MAX_BATCH+' por tanda. '+(remaining===1?'Quedó 1 expediente visible sin seleccionar.':'Quedaron '+remaining+' expedientes visibles sin seleccionar.'):'';
     }
     refresh();
   };
   area.addEventListener('change',e=>{
     const box=e.target;
     if(waiting||!box.matches('[data-hc-check]'))return;
     const i=Number(box.dataset.hcCheck);
     if(box.checked&&selected.size>=MAX_BATCH&&!selected.has(keyFor(i))){
       box.checked=false;status.textContent='El límite es de '+MAX_BATCH+' expedientes por tanda.';return;
     }
     setChecked(i,box.checked);status.textContent='';refresh();
   });
   area.addEventListener('input',e=>{
     if(waiting||!e.target.matches('[data-hc-date],[data-hc-close-date]'))return;
     const isClosure=e.target.hasAttribute('data-hc-close-date'), attr=isClosure?'data-hc-close-date':'data-hc-date',
       i=e.target.getAttribute(attr),k=String(clients[Number(i)].id);
     (isClosure?closing:dates).set(k,e.target.value);
     for(const field of area.querySelectorAll('['+attr+'="'+i+'"]'))if(field!==e.target)field.value=e.target.value;
   });
   render();
 }
 w.document.addEventListener('change',e=>{
   const choice=e.target.closest?.('.cya-hc-simple [data-hc-source]');
   if(choice&&!waiting)updateChoice(choice.form,choice);
 });
 w.document.addEventListener('submit',e=>{
   if(!e.target.matches?.('[data-hc-inline]'))return;
   e.preventDefault();void saveIndividual(e.target,e.target.dataset.hcInline);
 });
 w.document.addEventListener('click',e=>{
   const b=e.target.closest?.('[data-hc-batch],[data-hc-toggle]');if(!b)return;
   if(b.hasAttribute('data-hc-batch'))openBatch();
   else void toggle(b);
 });
 w.CyaHistoricalContracts={load,clear,section,controls,openActivity};
})(window);
