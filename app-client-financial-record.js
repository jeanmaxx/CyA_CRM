/* Existing client amounts are authoritative. References are explicitly marked and not posted as payments. */
(function(w){
 'use strict';
 const value=x=>x===''||x==null||typeof x==='boolean'||(typeof x==='string'&&!x.trim())?null:
   (Number.isFinite(Number(x))?Math.round(Number(x)*100)/100:null);
 const amount=(preferred,fallback)=>value(preferred)??value(fallback);
 const money=x=>x===null?'—':Number(x).toLocaleString('es-MX',{style:'currency',currency:'MXN'});
 const paid=c=>/^(cobrado|pagado|liquidado|pago recibido|recibido)( +(total|completo|confirmado))?$/.test(
   String(c?.estadoPago||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
 const blocked=c=>!c||c.archivado||c.descartado||c.devueltoAProspectos||paid(c);
 const fields={
   montoRetiro:{label:'Retiro registrado',max:999999999.99},
   maximoReferencia:{label:'Máximo de referencia',max:999999999.99},
   honorarios:{label:'Honorarios',max:999999999.99},
   comision:{label:'Comisión total a repartir',max:999999999.99},
   colPct:{label:'Porcentaje del colaborador',max:100}
 };
 const read=c=>{
   const withdrawal=amount(c?.montoRetiro,c?.montoAfore), fee=amount(c?.honorarios,c?.honorariosCalc);
   const collaborator=typeof colaboradorDeCliente==='function'?colaboradorDeCliente(c):null;
   const commission=c&&(value(c.comision)!==null||value(c.comisionCalc)!==null)?
     (typeof comisionEfectiva==='function'?comisionEfectiva(c):amount(c.comision,c.comisionCalc)):null;
   const collaboratorShare=collaborator&&commission!==null&&typeof comisionDelColaborador==='function'?
     comisionDelColaborador(c,collaborator):null;
   return {
     montoRetiro:withdrawal,maximoReferencia:value(c?.maximoReferencia),
     honorarios:fee,honorariosReferencia:value(c?.honorarios)===null&&fee!==null,
     comision:commission,comisionReferencia:value(c?.comision)===null&&commission!==null,
     colPct:c?.colaboradorId?(value(c.colPct)??value(collaborator?.pctComision)??50):null,
     neto:withdrawal!==null&&fee!==null?value(withdrawal-fee):null,
     asesor:commission!==null?value(commission-(collaboratorShare??0)):null,colaborador:collaboratorShare,
     empresa:fee!==null&&commission!==null?value(fee-commission):null,
     cobrado:paid(c)
   };
 };
 function parseChange(key,text){
   const input=String(text??'').trim();
   if(!fields[key]||!/^\d{1,9}(?:\.\d{1,2})?$/.test(input))
     throw new Error('Indica un importe válido, con hasta dos decimales.');
   const v=Number(input);
   if(v>fields[key].max)throw new Error(fields[key].label+': valor fuera de rango.');
   return v;
 }
 const esc=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 let configKey='', enabledFlag=false, modal=null;
 const active=()=>typeof sesionActiva!=='undefined'?sesionActiva:null;
 const scope=()=>active()?.id&&typeof CA_ORG_ID!=='undefined'?CA_ORG_ID+':'+active().id:'';
 const enabled=()=>Boolean(scope()&&scope()===configKey&&enabledFlag);
 const allowed=c=>Boolean(enabled()&&active()?.id&&(['admin','tech_admin'].includes(active().rol)||String(c?.asesorId)===String(active().id)));
 const clear=()=>{configKey='';enabledFlag=false;modal?.remove();modal=null;};
 async function load(){
   clear();const next=scope();if(!next)return;configKey=next;
   try{const r=await supabaseClient.rpc('crm_financial_record_enabled');if(scope()===next&&configKey===next)enabledFlag=r.data===true&&!r.error;}catch(_){}
 }
 const launcher=(c,label='Editar importes')=>allowed(c)&&!blocked(c)
   ?'<button type="button" class="btn" data-cya-financial-record="'+esc(c.id)+'">'+esc(label)+'</button>':'';
 function finder(clients){
   if(!enabled())return '';
   const editable=clients.filter(c=>allowed(c)&&!blocked(c));
   if(!editable.length)return '';
   return '<details class="card" data-cya-financial-finder style="padding:12px;margin:0 0 12px">'+
     '<summary class="card-title">Editar importes por cliente</summary>'+
     '<label class="form-label">Buscar por nombre <input class="form-input" type="search" autocomplete="off" data-cya-financial-query></label>'+
     '<div role="list" style="max-height:240px;overflow:auto">'+[...editable].sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es'))
        .map(c=>'<div role="listitem" data-cya-financial-result>'+launcher(c,c.nombre||'Cliente')+'</div>').join('')+'</div>'+
     '<p role="status" data-cya-financial-empty hidden>No hay coincidencias.</p></details>';
 }
 function summary(c){
   const f=read(c);
   const date=String(c?.fechaFirmaContrato||'').slice(0,10);
   const ref=date&&window.CyaEligibilityReference?
     (c.referenciaOperativaRetiro?.date===date?c.referenciaOperativaRetiro:window.CyaEligibilityReference.reference(date)):null;
   return '<div class="info-rows"><div class="info-row"><span class="ir-label">Retiro / Honorarios / Neto estimado</span><span class="ir-value">'+
     esc([f.montoRetiro,f.honorarios,f.neto].map(money).join(' / '))+'</span></div>'+
     (ref?.signed?'<div class="info-row"><span class="ir-label">Referencia operativa de la firma'+(ref.provisional?' (provisional)':'')+'</span><span class="ir-value">'+esc(money(ref.amount))+' · No garantizada</span></div>':(f.maximoReferencia!==null?'<div class="info-row"><span class="ir-label">Máximo de referencia registrado</span><span class="ir-value">'+esc(money(f.maximoReferencia))+'</span></div>':''))+
     '<div class="info-row"><span class="ir-label">Empresa / Asesor / Colaborador</span><span class="ir-value">'+
     esc([f.empresa,f.asesor,f.colaborador].map(money).join(' / '))+'</span></div></div>';
 }
 function history(h){
   if(h?.origen!=='registro_financiero'||!h.finanzas?.nuevo)return '';
   const prior=h.finanzas.anterior||{};
   const actor=(store.asesores||[]).find(a=>String(a.id)===String(h.usuarioId));
   const change=Object.keys(fields).filter(k=>Object.hasOwn(h.finanzas.nuevo,k)).map(k=>{
     const display=x=>k==='colPct'?(value(x)===null?'—':String(value(x))+'%'):money(value(x));
     return '<li>'+esc(fields[k].label+': '+display(prior[k])+' → '+display(h.finanzas.nuevo[k]))+'</li>';
   }).join('');
   return '<ul>'+change+'</ul>'+(actor?.nombre?'<div class="td-muted">Por '+esc(actor.nombre)+'</div>':'');
 }
 const financialKeys=['montoAfore','montoRetiro','honorarios','comision','colPct','honorariosCalc','comisionCalc','comisionManual','finanzasConfiguradas','finanzasUnificadasV1','maximoReferencia'];
 function preserve(before,after){
   if(!before)return;
   for(const key of financialKeys)if(Object.hasOwn(before,key))after[key]=before[key];else delete after[key];
 }
 function offerQuotation(q){
   const withdrawal=value(q?.retiroEstimado),fee=value(q?.honorarios),max=value(q?.maximoReferencia);
   const target=w.document.getElementById('fc-monto')?.closest('.form-group');
   if(!target||withdrawal===null||withdrawal<=0||withdrawal>fields.montoRetiro.max||
      fee===null||fee<0||fee>fields.honorarios.max)return;
   w.document.getElementById('cya-financial-quotation')?.remove();
   const offer=w.document.createElement('div');offer.id='cya-financial-quotation';
   offer.innerHTML='<p class="form-helper">El prospecto tiene una comparación de '+esc(money(withdrawal))+' de retiro y '+esc(money(fee))+' de honorarios. No se copiará sin confirmación.</p>'+
     '<button class="btn" type="button">Usar importes de la comparación</button>';
   offer.querySelector('button').onclick=()=>{
     if(!w.confirm('¿Usar estos importes en el nuevo expediente? Se guardarán al confirmar el alta. No se registra un pago.'))return;
     setVal('fc-monto',withdrawal);
     const field=w.document.getElementById('fc-honorarios');
     if(field){field.dataset.cyaManual='1';field.value=String(fee);}
     if(max!==null&&max>=0&&max<=fields.maximoReferencia.max)offer.dataset.maxReference=String(max);
     offer.dispatchEvent(new w.Event('input',{bubbles:true}));
     if(typeof previewCalculo==='function')previewCalculo();
     offer.hidden=true;
   };
   target.insertAdjacentElement('afterend',offer);
 }
 function dirty(){
   return typeof syncDiff!=='function'||typeof syncFlight==='undefined'||Boolean(syncFlight)||syncDiff().length>0||
     Boolean(w.cyaClientHistoricalHasDraft?.());
 }
 function adoptContractReceipt(c,receipt,expected,changes){
   if(typeof syncBaseline==='undefined'||!syncBaseline.clients?.[c.id]||
      typeof cloudClientRows!=='function'||dirty()||syncVersions.clients?.[c.id]!==expected||
      !store.clientes.includes(c))return false;
   const p=receipt.payload;
   if(receipt.changed!==true)return false;
   if(!p||!Array.isArray(p.historial)||p.historial.at(-1)?.origen!=='registro_financiero'||
      Object.entries(changes).some(([k,v])=>value(p[k])!==v)||
      (Object.hasOwn(changes,'montoRetiro')&&value(p.montoAfore)!==changes.montoRetiro))return false;
   const next={...c,historial:p.historial};
   preserve(p,next);
   const index=store.clientes.indexOf(c);
   store.clientes[index]=next;
   let row;
   try{row=cloudClientRows().find(r=>r.id===c.id);}
   catch(_){store.clientes[index]=c;return false;}
   if(!row){store.clientes[index]=c;return false;}
   syncBaseline.clients[c.id]=cloudCleanObject(row);
   syncVersions.clients[c.id]=receipt.updated_at;
   return next;
 }
 function open(id,contract=null){
   if(modal)return;
   const c=store.clientes.find(item=>String(item.id)===String(id));
   if(!allowed(c)||blocked(c))return;
   if(dirty()){showToast('Guarda tus otros cambios antes de actualizar importes.','warn');return;}
   const expected=syncVersions.clients?.[id],who=scope();
   if(!expected){showToast('Recarga el expediente antes de editar sus importes.','warn');return;}
   const f=read(c),keys=contract?(contract.includeSplit
     ?['montoRetiro','honorarios','comision',...(c.colaboradorId?['colPct']:[])]
     :['montoRetiro','honorarios']):Object.keys(fields).filter(k=>k!=='colPct'||c.colaboradorId);
   const dlg=w.document.createElement('dialog');if(typeof dlg.showModal!=='function')return;
   modal=dlg;dlg.className='card';
   dlg.style.cssText='position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(690px,calc(100% - 24px));max-width:none;height:fit-content;padding:18px;max-height:90vh;max-height:90dvh;overflow:auto;background:var(--bg-card);color:var(--text-primary);border:1px solid var(--border)';
   dlg.setAttribute('aria-labelledby','cya-fr-title');
   dlg.innerHTML='<form><h2 class="section-title" id="cya-fr-title">Registro financiero · '+esc(c.nombre||'Cliente')+'</h2>'+summary(c)+
     '<p class="section-sub">Un cambio actualizará el expediente, la comparación, Finanzas, comisiones y los importes de documentos nuevos. No se modifica el historial de contratos ni se registra un pago.</p>'+
     '<div class="form-row" style="flex-wrap:wrap">'+keys.map(k=>'<label class="form-group"><span class="form-label">'+esc(fields[k].label)+
       ((k==='honorarios'&&f.honorariosReferencia)||(k==='comision'&&f.comisionReferencia)?' (referencia)':'')+
       '</span><input class="form-input" type="number" step="0.01" min="0" max="'+fields[k].max+'" data-financial-key="'+k+'"'+(contract?.confirmOnly?' readonly':'')+' value="'+esc(contract?.draft?.[k]??f[k])+'"></label>').join('')+'</div>'+
     '<label class="form-group"><span class="form-label">Motivo de la modificación</span><input class="form-input" data-reason minlength="5" maxlength="300" required></label>'+
     '<p role="status"></p><div class="btn-row"><button class="btn" type="button" data-cancel>Cancelar</button> <button class="btn btn-primary" type="submit">Revisar cambios</button></div></form>';
   // An automatic update already has a concrete audit reason; keep it editable.
   if(contract?.defaultReason)dlg.querySelector('[data-reason]').value=contract.defaultReason;
   const form=dlg.querySelector('form'),status=dlg.querySelector('[role=status]'),
     cancel=dlg.querySelector('[data-cancel]'),submit=dlg.querySelector('[type=submit]');
   let saving=false;const close=()=>{if(saving)return;dlg.remove();if(modal===dlg)modal=null;};
   cancel.onclick=close;dlg.addEventListener('cancel',e=>{e.preventDefault();close();});
   form.onsubmit=async e=>{
     e.preventDefault();if(saving||scope()!==who)return;
     if(dirty()||syncVersions.clients?.[id]!==expected){status.textContent='Hay otros cambios pendientes o el expediente cambió. Recarga antes de guardar.';return;}
     const reason=dlg.querySelector('[data-reason]').value.trim(), changes={};
     try{
       for(const input of dlg.querySelectorAll('[data-financial-key]')){
         const k=input.dataset.financialKey;
         if(input.value===String(f[k]??''))continue;
         changes[k]=parseChange(k,input.value);
       }
       if(contract?.includeSplit&&Object.hasOwn(changes,'comision')&&
          changes.comision>(changes.honorarios??f.honorarios??0))
         throw new Error('La comisión total no puede superar los honorarios del contrato.');
     }catch(err){status.textContent=err.message;return;}
     const edits=Object.entries(changes);if(!edits.length){status.textContent='No hay importes modificados.';return;}
     if(reason.length<5||reason.length>300){status.textContent='Indica un motivo de 5 a 300 caracteres.';return;}
     const preview=edits.map(([k,next])=>fields[k].label+': '+(k==='colPct'?[f[k]??'—',next].join('% → ')+'%':[money(f[k]),money(next)].join(' → '))).join('\n');
     if(!w.confirm('¿Guardar estos cambios en el registro financiero?\n\n'+preview+'\n\nNo se registrará otro pago.'))return;
     saving=true;submit.disabled=cancel.disabled=true;status.textContent='Guardando…';
     try{
       const r=await supabaseClient.rpc('crm_update_client_financial_record',{p_id:id,p_expected:expected,p_changes:changes,p_reason:reason});
       if(scope()!==who)return;
       if(r.error||r.data?.id!==id||!r.data.updated_at)throw Error(r.error?.message||'No se pudo verificar el cambio.');
       if(contract){
         const next=adoptContractReceipt(c,r.data,expected,changes);
         if(next){
           saving=false;close();contract.onApplied(next);
           showToast('Importes guardados. Puedes generar el contrato.','success');
           return;
         }
       }
       status.textContent='Guardado. Recarga el CRM para ver los importes actualizados en todas las vistas.';
       submit.hidden=true;cancel.textContent='Recargar CRM';cancel.onclick=()=>w.location.reload();
     }catch(err){status.textContent=err.message;}
     finally{saving=false;submit.disabled=cancel.disabled=false;}
   };
   w.document.body.append(dlg);dlg.showModal();
 }
 w.document.addEventListener('input',e=>{
   if(!e.target.matches?.('[data-cya-financial-query]'))return;
   const root=e.target.closest('[data-cya-financial-finder]'),norm=x=>String(x||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
   const term=norm(e.target.value);let hits=0;
   for(const row of root.querySelectorAll('[data-cya-financial-result]')){
     row.hidden=!norm(row.textContent).includes(term);if(!row.hidden)hits++;
   }
   root.querySelector('[data-cya-financial-empty]').hidden=hits!==0;
 });
 w.document.addEventListener('click',e=>{
   const button=e.target.closest?.('[data-cya-financial-record]');if(!button)return;
   e.preventDefault();e.stopPropagation();open(button.dataset.cyaFinancialRecord);
 },true);
 w.CyaClientFinancialRecord={fields,read,paid,blocked,parseChange,money,enabled,allowed,load,clear,launcher,finder,summary,history,preserve,offerQuotation,open};
})(window);
