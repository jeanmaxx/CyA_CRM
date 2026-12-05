/* Historical contract registration: native CRM, no generated document or financial write. */
(function(w){
 'use strict';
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
   if(c.contratoHistorico?.fuente==='manual'){
     const stamp=c.contratoHistorico;
     const when=stamp.fechaGeneracion?stamp.fechaGeneracion.split('-').reverse().join('/'):'No disponible';
     return '<section class="profile-contract-status"><div><strong>Contrato histórico manual confirmado</strong><p>Fecha de generación: '+esc(when)+'</p><p>No se generó un PDF nuevo ni se confirmó la firma.</p></div></section>';
   }
   if(!config()?.enabled||!eligible(c))return '';
   return '<section class="profile-contract-status"><div><strong>Contrato generado fuera del CRM</strong><p>Confírmalo sin generar un documento nuevo ni registrar otro pago.</p></div>'+
     '<button type="button" class="btn" data-hc-client="'+esc(c.id)+'">Confirmar contrato histórico</button></section>';
 }
 function controls(){
   if(!config()?.enabled||!admin())return '';
   const choices=(config().batch?'<button type="button" class="btn" data-hc-batch>Regularizar contratos por lote</button>':'')+
     (technical()?'<button type="button" class="btn" data-hc-toggle>'+ (config().batch?'Ocultar herramienta por lote':'Habilitar herramienta por lote')+'</button>':'');
   return choices?'<section class="card" style="padding:12px;margin:0 0 12px;display:flex;gap:8px;flex-wrap:wrap">'+choices+'</section>':'';
 }
 async function toggle(button){
   if(!config()?.enabled||!technical()||waiting)return;
   const next=!config().batch, who=scope();
   if(!w.confirm(next?'¿Habilitar la herramienta por lote para Administración? No modifica ningún expediente.':'¿Ocultar la herramienta por lote? Los contratos confirmados se conservan.'))return;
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
 function open(batch,id){
   if(dialog||!config()?.enabled||batch&&(!admin()||!config().batch))return;
   if(dirty()){toast('Guarda y sincroniza tus otros cambios antes de regularizar un contrato.');return;}
   const clients=(store.clientes||[]).filter(c=>eligible(c)&&authorized(c)&&version(c.id)&&(batch||String(c.id)===id));
   if(!clients.length){toast('No hay expedientes disponibles para esta confirmación.');return;}
   const who=scope(), expected=new Map(clients.map(c=>[String(c.id),version(c.id)]));
   const dlg=w.document.createElement('dialog');if(typeof dlg.showModal!=='function'){toast('El navegador no admite esta ventana.');return;}
   dialog=dlg;dlg.className='card';
   dlg.style.cssText='width:min(660px,calc(100% - 28px));max-height:90vh;overflow:auto;color:var(--text-primary);background:var(--bg-card);border:1px solid var(--border);padding:18px';
   dlg.setAttribute('aria-labelledby','hc-title');
   dlg.innerHTML='<form style="display:grid;gap:10px"><strong id="hc-title" class="section-title">'+(batch?'Contratos históricos por lote':'Contrato histórico manual')+
     '</strong><p>Selecciona solo documentos cuya existencia comprobaste. No se marcará firma ni se registrará otro pago. Si todo lo demás está confirmado, el expediente irá a Clientes atendidos.</p>'+
     (batch?'<label class="form-label">Buscar por nombre <input class="form-input" type="search" autocomplete="off" data-hc-search></label>':'')+
     '<div style="max-height:46vh;overflow:auto" data-hc-rows></div><p data-hc-count></p><p role="status"></p>'+
     '<div><button class="btn" type="button" data-hc-cancel>Cancelar</button> <button class="btn btn-primary" type="submit" disabled>Confirmar selección</button></div></form>';
   const form=dlg.querySelector('form'), area=dlg.querySelector('[data-hc-rows]'), count=dlg.querySelector('[data-hc-count]'),
     status=dlg.querySelector('[role=status]'), submit=form.querySelector('[type=submit]'), cancel=form.querySelector('[data-hc-cancel]');
   const selected=new Set(),dates=new Map();
   const mxDate=s=>{
     if(!s)return null;
     const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
     if(!m)return false;
     const iso=[m[3],m[2],m[1]].join('-'), parsed=new Date(iso+'T12:00:00Z');
     const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
     return !Number.isNaN(+parsed)&&parsed.toISOString().slice(0,10)===iso&&iso>= '1900-01-01'&&iso<=today?iso:false;
   };
   area.innerHTML=clients.map((c,i)=>'<section class="card" data-hc-row="'+i+'" style="padding:10px;margin:6px 0">'+
     '<label><input type="checkbox" data-hc-check> '+esc(c.nombre||'Expediente sin nombre')+
     ' · '+esc(c.archivado?'Atendido':'Activo')+'</label>'+
     '<label class="form-label" style="display:block;margin-top:6px">Fecha de generación (opcional) <input class="form-input" type="text" placeholder="dd/mm/aaaa" inputmode="numeric" maxlength="10" data-hc-date aria-label="Fecha de generación '+esc(c.nombre)+'"></label></section>').join('');
   const refresh=()=>{count.textContent=selected.size+' seleccionado'+(selected.size===1?'':'s')+(batch?' · Máximo 50 por lote':'');submit.disabled=waiting||!selected.size||selected.size>50;};
   for(const row of area.children){
     const c=clients[Number(row.dataset.hcRow)], k=String(c.id);
     const check=row.querySelector('[data-hc-check]'),date=row.querySelector('[data-hc-date]');
     check.onchange=()=>{if(check.checked)selected.add(k);else selected.delete(k);refresh();};
     date.oninput=()=>dates.set(k,date.value);
   }
   const search=dlg.querySelector('[data-hc-search]');
   if(search)search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const row of area.children)row.hidden=!String(clients[Number(row.dataset.hcRow)].nombre||'').toLowerCase().includes(q);};
   cancel.onclick=close;
   dlg.addEventListener('cancel',e=>{e.preventDefault();if(!waiting)close();});
   form.onsubmit=async e=>{
     e.preventDefault();
     if(waiting||!selected.size||selected.size>50||scope()!==who||!config()?.enabled)return;
     const ids=[...selected];
     if(dirty()||ids.some(k=>expected.get(k)!==version(k))){status.textContent='Hay cambios pendientes o una versión nueva. No se aplicó nada.';return;}
     const converted=ids.map(k=>mxDate(dates.get(k)));
     if(converted.includes(false)){status.textContent='Revisa la fecha de generación: usa dd/mm/aaaa y no indiques una fecha futura.';return;}
     if(!w.confirm('¿Confirmas que existen '+ids.length+' contrato(s) manual(es)? La confirmación quedará en el historial.'))return;
     waiting=true;refresh();cancel.disabled=true;status.textContent='Guardando…';
     try{
       const r=await supabaseClient.rpc('crm_confirm_historical_contracts',{p_batch:batch,p_items:ids.map((k,i)=>({id:k,expected:expected.get(k),date:converted[i]}))});
       if(scope()!==who)return;
       if(r.error)throw r.error;
       if(!Array.isArray(r.data)||r.data.length!==ids.length||new Set(r.data.map(x=>x.id)).size!==ids.length||
         r.data.some(x=>!ids.includes(x.id)||typeof x.closed!=='boolean'||!x.updated_at))throw Error('receipt');
       const moved=r.data.filter(x=>x.closed).length;
       status.textContent='Confirmados: '+ids.length+' · Pasaron a Clientes atendidos: '+moved+'.';
       cancel.textContent='Recargar CRM';cancel.onclick=()=>w.location.reload();
       area.hidden=true;count.hidden=true;submit.hidden=true;if(search)search.parentElement.hidden=true;
       dlg.addEventListener('cancel',e=>{e.preventDefault();w.location.reload();},{once:true});
     }catch(err){status.textContent=err?.code==='PT409'?'Un expediente cambió. No se aplicó la selección. Recarga antes de volver a intentar.':
       'No pude verificar el guardado. Recarga el CRM antes de repetirlo.';submit.hidden=true;}
     finally{waiting=false;cancel.disabled=false;}
   };
   w.document.body.append(dlg);refresh();dlg.showModal();
 }
 w.document.addEventListener('click',e=>{
   const b=e.target.closest?.('[data-hc-client],[data-hc-batch],[data-hc-toggle]');if(!b)return;
   if(b.hasAttribute('data-hc-client'))open(false,b.dataset.hcClient);
   else if(b.hasAttribute('data-hc-batch'))open(true);
   else void toggle(b);
 });
 w.CyaHistoricalContracts={load,clear,section,controls};
})(window);
