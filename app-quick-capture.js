/* Fast administrative prospect capture. It does not replace the full editor. */
(function(w){
'use strict';
const d=w.document, el=(s)=>d.getElementById(s);
const actor=()=>typeof sesionActiva!=='undefined'?sesionActiva:null;
const administrative=()=>['admin','tech_admin'].includes(actor()?.rol);
const enabled=()=>typeof cloudReady!=='undefined'&&cloudReady&&
 w.CyaCommercialDirectory?.enabled()&&typeof cloudHasModule==='function'&&cloudHasModule('prospects')&&
 Boolean(actor()?.id)&&['admin','tech_admin','asesor','advisor'].includes(actor().rol);
const token=()=>actor()?.id;
const keys={curp:['CURP',18],nombre:['Nombre completo',140],telefono:['Teléfono',20],
 nss:['NSS',11],ciudad:['Ciudad',100],domicilio:['Domicilio',220],afore:['AFORE',65],banco:['Banco',65]};
const curpShape=/^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/;
let dlg=null, saving=false, readingClipboard=false, advisor=null, collaborator=null, entries=null, status=null, counter=0, list=[], assignmentBaseline=[];
const pendingRenapo=new WeakMap();
const phoneDigits=value=>value.trim().replace(/\D/g,'').replace(/^52(?=\d{10}$)/,'');
const option=(v,k)=>new w.Option(v,k);
const pick=(target,items,chosen)=>{target.replaceChildren(...items.map(([k,v])=>option(v,k)));if(items.some(([k])=>k===chosen))target.value=chosen;};
function teams(){
 const profile=administrative()?list.find(a=>a.id===advisor.value)?.profileId:token();
 return profile?(store.colaboradores||[]).filter(c=>c.activo!==false&&c.asesorId===profile):[];
}
function populate(reset){
 const team=teams().map(c=>[c.id,c.nombre]);
 pick(collaborator,[['','Sin colaborador'],...team],reset?'':collaborator.value);
 for(const row of entries.children){
  const f=row.querySelector('[data-colab]');
  pick(f,[['','Usar el de arriba'],['__none','Sin colaborador'],...team],reset?'':f.value);
 }
}
function mountCurpActions(container){
 const shared=w.CyaProspectCurpActions;if(!shared)return;
 for(const line of container.querySelectorAll('.cya-qc-curp-line')){
  if(line.querySelector('.cya-curp-actions'))continue;
  const panel=line.closest('dialog');
  const name=line.closest('.cya-qc-row')?.querySelector('[data-field=nombre]');
  line.append(shared.createActions(line.querySelector('[data-field=curp]'),{
   compact:true,prepareNativeName:()=>{
    const owner=token(),org=CA_ORG_ID,previousName=name?.value;
    return (value,curp)=>{
    if(panel!==dlg||!panel.open||!line.isConnected||!name?.isConnected||saving||
       !enabled()||owner!==token()||org!==CA_ORG_ID||name.value!==previousName)return;
    const parsed=parsePaste('nombre',value);
    if(!parsed.ok){feedback(parsed.message);return;}
    name.value=parsed.value;
    name.dispatchEvent(new w.Event('input',{bubbles:true}));
    pendingRenapo.set(name.closest('.cya-qc-row'),{curp,name:name.value});
    feedback('Nombre verificado cargado desde RENAPO. Pulsa Guardar para registrar el prospecto.','success');
    };
   },notify:(message,kind)=>{
    const form=line.closest('dialog');
    if(!form?.open||!line.isConnected)return;
    const feedback=form.querySelector('#cya-qc-status');
    feedback.textContent=message;feedback.dataset.kind=kind;
   }
  }));
 }
}
function feedback(message,kind='warn'){
 status.textContent=message;status.dataset.kind=kind;
}
function returnToInput(input){
 input.focus();input.select();
}
async function pasteField(input){
 if(saving||readingClipboard||!enabled())return;
 const panel=dlg,owner=token(),org=CA_ORG_ID,k=input.dataset.field,card=input.closest('.cya-qc-row');
 const curpField=card.querySelector('[data-field=curp]'),previousCurp=curpField.value,previousText=input.value;
 let text;
 readingClipboard=true;
 try{
  if(!w.navigator.clipboard?.readText)throw new Error('Clipboard not available');
  text=await w.navigator.clipboard.readText();
 }catch{
  if(panel===dlg&&panel.open&&input.isConnected&&owner===token()&&org===CA_ORG_ID){
   feedback(k==='curp'?'Pega la CURP con Ctrl+V o el menú del teléfono.':'Pega con Ctrl+V o el menú del teléfono. El pegado normal no marca ni guarda la verificación.');
   returnToInput(input);
  }
  return;
 }finally{readingClipboard=false;}
 if(panel!==dlg||!panel.open||!input.isConnected||owner!==token()||org!==CA_ORG_ID||!enabled()||saving)return;
 if(input.value!==previousText||(k==='nombre'&&curpField.value!==previousCurp)){
  feedback('El renglón cambió mientras se abría el portapapeles. Vuelve a pulsar el botón.');return;
 }
 if(!text?.trim()){feedback('No hay texto en el portapapeles.');returnToInput(input);return;}
 const parsed=parsePaste(k,text);
 if(!parsed.ok){feedback(parsed.message);returnToInput(input);return;}
 if(k==='curp'){
  input.value=parsed.value;input.dispatchEvent(new w.Event('input',{bubbles:true}));issue(card,'');
  input.removeAttribute('aria-invalid');feedback('CURP pegada.','success');input.focus();
  return;
 }
 const name=parsed.value;
 input.value=name;input.dispatchEvent(new w.Event('input',{bubbles:true}));
 const curp=curpField.value.trim();
 if(curpShape.test(curp))pendingRenapo.set(card,{curp,name});
 const prepared=drafts(card,{quiet:true});
 if(!prepared){
  feedback('Nombre pegado. Completa los datos y pulsa Guardar.','neutral');
  if(!/^\d{10}$/.test(phoneDigits(card.querySelector('[data-field=telefono]').value)))card.querySelector('[data-field=telefono]').focus();
  return;
 }
 prepared.data[0].renapoManualConfirmado=true;
 await commit(prepared,card);
}
function parsePaste(k,text){
 if(!text?.trim())return {ok:false,message:'No hay texto en el portapapeles.'};
 if(k==='curp'){
  const upper=text.toUpperCase(),compact=upper.replace(/\s/g,'');
  const matches=curpShape.test(compact)?[compact]:
    [...new Set([...upper.matchAll(/(?:^|[^A-Z0-9Ñ])([A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[A-Z0-9]\d)(?![A-Z0-9Ñ])/g)].map(m=>m[1]))];
  return matches.length===1?{ok:true,value:matches[0]}:{ok:false,message:matches.length?'Hay más de una CURP. Copia solo la de este prospecto.':'No encontré una CURP completa en el texto copiado.'};
 }
 const name=text.normalize('NFC').trim().replace(/\s+/g,' ');
 if(name.length<3||name.length>keys.nombre[1]||!/^[\p{L}][\p{L}\p{M} .'’\-]*$/u.test(name)||!/\p{L}+ +\p{L}+/u.test(name)||/^nombre pendiente de validar$/i.test(name)){
  return {ok:false,message:'Copia solo el nombre completo tal como aparece en RENAPO.'};
 }
 return {ok:true,value:name};
}
function pasteControl(input,{kind=input.dataset.field,onPaste=()=>pasteField(input),plainName=false}={}){
 const curp=kind==='curp';
 const wrap=d.createElement('span');wrap.className='cya-qc-paste-input';
 const button=d.createElement('button');button.type='button';button.className='cya-qc-paste';
 button.setAttribute('aria-label',curp?'Pegar CURP':plainName?'Pegar nombre':'Pegar nombre de RENAPO');
 button.title=curp?'Pegar CURP':plainName?'Pegar nombre':'Pegar nombre de RENAPO y guardar este prospecto como verificado por ti';
 button.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H5v16h14V5h-3M8 12h8m-8 4h6"/></svg>';
 button.onclick=()=>void onPaste();wrap.append(input,button);return wrap;
}
function field(k){
 const [label,max]=keys[k], node=d.createElement(k==='curp'||k==='nombre'?'div':'label'),input=d.createElement('input');
 node.className='form-group';node.append(Object.assign(d.createElement('span'),{className:'form-label',id:'quick-label-'+counter+'-'+k,textContent:label+(['curp','nombre','telefono'].includes(k)?' *':'')}));
 input.className='form-input';input.setAttribute('aria-labelledby','quick-label-'+counter+'-'+k);input.dataset.field=k;input.id='quick-'+counter+'-'+k;input.maxLength=max;input.autocomplete='off';
 if(['telefono','nss'].includes(k))input.inputMode='numeric';
 if(k==='curp'){
  input.autocapitalize='characters';input.addEventListener('input',()=>{const next=input.value.toUpperCase().replace(/\s/g,'');if(input.value!==next)input.value=next;});
  const line=d.createElement('span');line.className='cya-qc-curp-line';line.append(pasteControl(input));node.append(line);
 }else node.append(k==='nombre'?pasteControl(input):input);
 if(k==='afore'||k==='banco')w.CyaInstitutionCatalogs?.bind(input,k==='afore'?'afore':'bank');
 return node;
}
function row(){
 const first=!entries.children.length;
 const card=d.createElement('article');card.className='cya-qc-row';counter++;
 const basic=d.createElement('div');basic.className='cya-qc-fields cya-qc-prospect-basics';
 for(const k of ['curp','nombre','telefono'])basic.append(field(k));
 const extras=d.createElement('details');extras.className='optional-data';
 extras.innerHTML='<summary>+ Datos</summary><div class="cya-qc-fields"></div>';
 extras.addEventListener('toggle',()=>{extras.querySelector('summary').textContent=extras.open?'− Datos':'+ Datos';});
 const expanded=extras.lastElementChild;
 for(const k of ['nss','ciudad','domicilio','afore','banco'])expanded.append(field(k));
 const label=d.createElement('label');label.className='form-group';
 label.innerHTML='<span class="form-label">Colaborador de este renglón</span><select class="form-select" data-colab></select>';expanded.append(label);
 if(first)basic.append(el('cya-qc-assignment'));
 const warn=d.createElement('p');warn.className='cya-qc-error';warn.id='cya-qc-error-'+counter;warn.hidden=true;warn.setAttribute('role','status');
 for(const f of card.querySelectorAll('input'))f.setAttribute('aria-describedby',warn.id);
 card.append(basic,extras,warn);
 card.addEventListener('input',event=>{
  const input=event.target,k=input.dataset.field;
  if(k==='curp'||k==='nombre'){
   const pending=pendingRenapo.get(card);
   if(pending&&input.value.trim()!==pending[k==='curp'?'curp':'name'])pendingRenapo.delete(card);
  }
  if(k==='telefono'&&input.getAttribute('aria-invalid')==='true'&&/^\d{10}$/.test(phoneDigits(input.value))){
   input.removeAttribute('aria-invalid');issue(card,'');
  }
 });
 if(!first){
  const remove=Object.assign(d.createElement('button'),{type:'button',className:'btn',textContent:'Quitar prospecto'});
  remove.onclick=()=>{removeSavedRow(card);el('cya-qc-add').focus();};
  card.append(remove);
 }
 entries.append(card);mountCurpActions(card);populate(false);el('cya-qc-add').disabled=entries.children.length>=50;
 return card;
}
function issue(card,msg,field){
 const err=card.querySelector('.cya-qc-error');err.textContent=msg;err.hidden=!msg;
 if(field)card.querySelector('[data-field='+field+']')?.setAttribute('aria-invalid','true');
}
function drafts(only=null,{quiet=false}={}){
 const seen=new Set(),data=[],cards=[];let bad=false;
 for(const card of only?[only]:entries.children){
  const inp=[...card.querySelectorAll('input[data-field]')];
  if(!quiet){issue(card,'');for(const f of inp)f.removeAttribute('aria-invalid');}
  const values=Object.fromEntries(inp.map(f=>[f.dataset.field,f.value.trim()]));
  const override=card.querySelector('[data-colab]').value;
  if(!Object.values(values).some(Boolean)&&!override)continue;
  values.telefono=phoneDigits(values.telefono);
  values.colaboradorId=override==='__none'?null:override||collaborator.value||null;
  let error='',field='';
  if(!curpShape.test(values.curp)) [error,field]=['Revisa la CURP (18 caracteres).','curp'];
  else if(seen.has(values.curp)||(only&&[...entries.children].some(row=>row!==only&&row.querySelector('[data-field=curp]').value.trim().toUpperCase()===values.curp))) [error,field]=['CURP repetida en esta captura.','curp'];
  else if(values.nombre.length<3) [error,field]=['Escribe el nombre completo.','nombre'];
  else if(!/^\d{10}$/.test(values.telefono)) [error,field]=['Escribe un teléfono de 10 dígitos.','telefono'];
  else if(values.nss&&!/^\d{11}$/.test(values.nss)) [error,field]=['El NSS debe tener 11 dígitos.','nss'];
  if(values.curp)seen.add(values.curp);
  if(error){if(!quiet)issue(card,error,field);bad=true;}else{data.push(values);cards.push(card);}
 }
 if(quiet&&(bad||!data.length||(administrative()&&!advisor.value)))return null;
 if(bad){feedback(only?'Completa este renglón y vuelve a pulsar Pegar nombre de RENAPO. Todavía no se guardó.':'Corrige los campos marcados. No se guardó ningún prospecto.');const invalid=(only||entries).querySelector('[aria-invalid=true]');const details=invalid?.closest('details');if(details)details.open=true;invalid?.focus();return null;}
 if(!data.length){status.textContent='Captura al menos un prospecto.';entries.querySelector('input')?.focus();return null;}
 if(administrative()&&!advisor.value){status.textContent='Selecciona al asesor responsable.';advisor.focus();return null;}
 if(!only){
  const verified=cards.findIndex((card,i)=>{
   const pending=pendingRenapo.get(card);
   return pending?.curp===data[i].curp&&pending.name===data[i].nombre;
  });
  if(verified>=0&&data.length===1)data[verified].renapoManualConfirmado=true;
  else if(verified>=0){
   feedback('Para conservar la verificación RENAPO, pulsa el icono de pegar nombre en el renglón verificado y luego guarda el resto.');
   cards[verified].querySelector('[aria-label="Pegar nombre de RENAPO"]')?.focus();
   return null;
  }
 }
 return {data,cards};
}
function accept(records){
 if(typeof syncBaseline==='undefined'||typeof syncVersions==='undefined')return false;
 const ids=new Set(records.map(r=>r.record_id));
 const fresh=records.filter(r=>!store.leads.some(l=>l.id===r.record_id));
 store.leads.push(...fresh.map(r=>({...r.record_payload,id:r.record_id})));
 const rows=cloudLeadRows().filter(r=>ids.has(r.id));
 syncBaseline.leads||={};syncVersions.leads||={};
 for(const record of fresh){
  const written=rows.find(r=>r.id===record.record_id);
  if(!written)continue;
  syncBaseline.leads[record.record_id]=cloudCleanObject(written);
  syncVersions.leads[record.record_id]=record.record_updated_at;
  cloudKnownIds.leads?.add(record.record_id);
 }
 return true;
}
function save(e){
 e.preventDefault();if(saving||readingClipboard||!enabled())return;
 delete status.dataset.kind;const prepared=drafts();if(prepared)void commit(prepared);
}
function removeSavedRow(card){
 const assignment=el('cya-qc-assignment');
 const wasFirst=card===entries.firstElementChild, next=card.nextElementSibling;
 if(wasFirst)el('cya-qc-fieldset').append(assignment);
 card.remove();
 if(!entries.children.length)row();
 else if(wasFirst)entries.firstElementChild.querySelector('.cya-qc-prospect-basics').append(assignment);
 el('cya-qc-add').disabled=entries.children.length>=50;
 return (next||entries.firstElementChild).querySelector('[data-field=curp]');
}
async function commit(prepared,only=null,onClosed=null){
 const owner=token(),org=CA_ORG_ID,panel=dlg,saveBtn=el('cya-qc-save'), controls=el('cya-qc-fieldset');
 let focusInput=null;
 controls.disabled=true;saving=true;saveBtn.disabled=true;feedback('Guardando…','neutral');
 try{
  const result=await supabaseClient.rpc('crm_quick_capture_leads',{p_advisor:administrative()?advisor.value:null,p_rows:prepared.data});
  if(!enabled()||owner!==token()||org!==CA_ORG_ID||dlg!==panel)return;
  if(result.error){
   const known=['22023','PT409','42501'].includes(result.error.code);
   const msg=known?result.error.message:'No se confirmó el guardado. Tu captura sigue aquí; revisa el CRM antes de reintentar.';
   const m=known&&msg.match(/^Renglón (\d+):/);
   if(m&&prepared.cards[Number(m[1])-1])issue(prepared.cards[Number(m[1])-1],msg);
   status.textContent=msg;return;
  }
  if(!Array.isArray(result.data)||result.data.length!==prepared.data.length||
      result.data.some(r=>!r.record_id||!r.record_payload||!r.record_updated_at)){
   status.textContent='El servidor respondió sin confirmar todos los renglones. Recarga antes de reintentar.';return;
  }
  const updated=accept(result.data),n=result.data.length;
  const destination=result.data.every(r=>r.record_payload.estado==='semanas')?' en Revisión de semanas / NSS':'';
  if(only){
   focusInput=removeSavedRow(only);assignmentBaseline=[advisor.value,collaborator.value];
   const verified=result.data[0].record_payload.nombreVerificado===true&&result.data[0].record_payload.origenNombreVerificado==='RENAPO_MANUAL';
   feedback(verified?'Prospecto guardado'+destination+'. Nombre verificado por ti en RENAPO.':'Prospecto guardado'+destination+', pero el servidor no confirmó la marca de RENAPO.',verified?'success':'warn');
  }else{
   dlg.close();showToast((n===1?'Prospecto guardado':n+' prospectos guardados')+destination,'success');
  }
  if(updated)renderPage('leads');
  if(!only)onClosed?.();
 }catch{
  if(dlg===panel&&owner===token())status.textContent='No se confirmó el guardado. Se conserva la captura. Revisa el CRM antes de reintentar.';
 }finally{
  saving=false;controls.disabled=false;saveBtn.disabled=administrative()&&!list.length;
  focusInput?.focus();
 }
}
function hasChanges(){
 return advisor.value!==assignmentBaseline[0]||collaborator.value!==assignmentBaseline[1]||
  [...entries.querySelectorAll('[data-field],[data-colab]')].some(f=>f.value.trim());
}
function requestClose(panel,onClosed=null){
 if(saving||readingClipboard||!panel.open||dlg!==panel)return;
 if(w.CyaProspectClosePrompt?.isOpen(panel))return;
 const close=()=>{panel.close();onClosed?.();};
 if(!hasChanges()){close();return;}
 const previous=d.activeElement;
 if(!w.CyaProspectClosePrompt?.open({
  host:panel,
  stay:()=>{if(previous?.isConnected&&panel.contains(previous))previous.focus();else entries.querySelector('input')?.focus();},
  discard:close,
  save:()=>{const prepared=drafts();if(prepared)void commit(prepared,null,onClosed);}
 })){
  feedback('Los cambios siguen aquí. Usa Guardar o vuelve a intentar cerrar.');
 }
}
function bindOutsideClose(panel){
 const outside=event=>{
  if(event.target!==panel)return false;
  const rect=panel.getBoundingClientRect();
  return event.clientX<rect.left||event.clientX>=rect.right||event.clientY<rect.top||event.clientY>=rect.bottom;
 };
 let pressedOutside=false;
 panel.addEventListener('pointerdown',event=>{pressedOutside=outside(event);});
 panel.addEventListener('pointercancel',()=>{pressedOutside=false;});
 panel.addEventListener('click',event=>{
  const close=pressedOutside&&outside(event);pressedOutside=false;
  if(close)requestClose(panel);
 });
}
async function open(){
 if(!enabled()||dlg)return;
 const owner=token(),org=CA_ORG_ID;
 dlg=d.createElement('dialog');dlg.className='modal cya-qc-dialog';dlg.setAttribute('aria-labelledby','cya-qc-title');
 dlg.innerHTML='<div class="modal-header"><div class="modal-title" id="cya-qc-title">Nuevo prospecto</div><button type="button" class="btn btn-icon" id="cya-qc-close" aria-label="Cerrar">✕</button></div>'+
 '<form id="cya-qc-form" novalidate><div class="modal-body"><fieldset id="cya-qc-fieldset"><div id="cya-qc-assignment" class="cya-qc-assignment"><label class="form-group"><span class="form-label">Asesor *</span><select class="form-select" id="cya-qc-advisor" required></select><small>Para todos los prospectos de esta captura.</small></label><label class="form-group"><span class="form-label">Colaborador (opcional)</span><select class="form-select" id="cya-qc-collab"></select></label></div><div id="cya-qc-rows"></div><button class="btn" id="cya-qc-add" type="button">+ Agregar otro prospecto</button></fieldset><p id="cya-qc-status" role="status" aria-live="polite"></p></div><div class="modal-footer"><button type="button" class="btn cya-qc-full" id="cya-qc-full">Formulario completo</button><button type="button" class="btn" id="cya-qc-cancel">Cancelar</button><button class="btn btn-primary" type="submit" id="cya-qc-save" disabled>Guardar</button></div></form>';
 d.body.append(dlg);const panel=dlg;
 advisor=el('cya-qc-advisor');collaborator=el('cya-qc-collab');entries=el('cya-qc-rows');status=el('cya-qc-status');list=[];
 status.textContent='El icono junto al nombre pega desde RENAPO y guarda solo ese renglón.';
 if(administrative())pick(advisor,[['','Cargando asesores…']],'');
 else{
  pick(advisor,[[token(),actor().nombre||actor().full_name||'Mi cuenta de asesor']],token());
  advisor.disabled=true;
  advisor.closest('label').querySelector('small').textContent='Tus prospectos se guardan en tu cartera.';
 }
 assignmentBaseline=[advisor.value,collaborator.value];
 advisor.addEventListener('change',()=>populate(true));
 el('cya-qc-add').onclick=()=>row().querySelector('input')?.focus();
 el('cya-qc-form').onsubmit=save;
 for(const id of ['cya-qc-close','cya-qc-cancel'])el(id).onclick=()=>requestClose(panel);
 el('cya-qc-full').onclick=()=>requestClose(panel,()=>w.openModalLead?.());
 bindOutsideClose(panel);
 panel.addEventListener('cancel',e=>{e.preventDefault();if(!w.CyaProspectClosePrompt?.stay(panel))requestClose(panel);});
 const finishCurpMount=()=>mountCurpActions(panel);
 w.addEventListener('cya-prospect-curp-actions-ready',finishCurpMount,{once:true});
 panel.addEventListener('close',()=>{w.CyaProspectClosePrompt?.stay(panel);w.removeEventListener('cya-prospect-curp-actions-ready',finishCurpMount);panel.remove();if(dlg===panel)dlg=null;if(!el('modal-lead')?.classList.contains('open'))d.querySelector('[data-cya-open-quick]')?.focus();},{once:true});
 row();panel.showModal();entries.querySelector('input')?.focus();
 if(!administrative()){el('cya-qc-save').disabled=false;return;}
 try{
  const res=await supabaseClient.from('commercial_advisors').select('id,profile_id,full_name',{count:'exact'})
   .eq('organization_id',org).eq('active',true).order('full_name').order('id').limit(1000);
  if(panel!==dlg||owner!==token()||org!==CA_ORG_ID||!enabled())return;
  if(res.error||!Array.isArray(res.data)||res.count!==res.data.length)throw Error();
  list=res.data.map(a=>({id:a.id,profileId:a.profile_id,name:a.full_name}));
  pick(advisor,[['','Selecciona un asesor'],...list.map(a=>[a.id,a.name])],'');
  assignmentBaseline=[advisor.value,collaborator.value];
  el('cya-qc-save').disabled=!list.length;
  if(!list.length)status.textContent='No hay asesores activos disponibles.';
 }catch{if(panel===dlg){pick(advisor,[['','Directorio no disponible']],'');assignmentBaseline=[advisor.value,collaborator.value];status.textContent='No se pudo consultar el directorio. Cierra y vuelve a abrir la captura.';}}
}
w.CyaCapturePaste={parse:parsePaste,wrap:pasteControl};
w.CyaQuickCapture={enabled,open};
})(window);

/* Rearrange only the manual new-client form; existing inputs keep their bindings. */
(function(w){
 'use strict';
 const d=w.document, by=id=>d.getElementById(id);
 let card=null,moved=[],rows=[],fullButton=null,baseline=null,hooks=[],closeSaving=false,pasting=false;
 const overlay=()=>by('modal-cliente');
 function clearGuard(){
  const host=overlay();if(host)w.CyaProspectClosePrompt?.stay(host);
  baseline=null;hooks.splice(0).forEach(stop=>stop());
 }
 function reset(keepGuard=false){
  if(!keepGuard)clearGuard();
  if(!card)return;
  for(const wrap of card.querySelectorAll('.cya-client-paste-input')){
   const input=wrap.querySelector('input');if(!input)continue;
   const line=wrap.closest('.cya-qc-curp-line');
   (line||wrap).replaceWith(input);
  }
  for(const {field,home} of moved){
   if(home.parentNode&&field.isConnected)home.replaceWith(field);
   else home.remove();
  }
  for(const row of rows)row.classList.remove('cya-qc-empty-row');
  card.remove();card=null;moved=[];rows=[];
  fullButton?.remove();fullButton=null;
  overlay()?.classList.remove('cya-qc-new-client');
 }
 function move(field,target){
  if(!field?.parentElement)return;
  const home=d.createComment('client capture field');
  const parent=field.parentElement;
  field.before(home);target.append(field);
  if(parent.classList.contains('form-row')&&!parent.children.length){
    parent.classList.add('cya-qc-empty-row');rows.push(parent);
  }
  moved.push({field,home});
 }
 function snapshot(host){
  const values=new Map();
  for(const node of host.querySelectorAll('input[id],select[id],textarea[id]')){
   if(node.disabled||node.readOnly)continue;
   values.set(node.id,node.type==='checkbox'||node.type==='radio'?node.checked:node.value);
  }
  values.set('$docs',[...host.querySelectorAll('.doc-check.checked[data-doc]')].map(el=>el.dataset.doc).sort().join('|'));
  values.set('$extra',typeof extraDocsModal!=='undefined'?JSON.stringify(extraDocsModal):'');
  return values;
 }
 function bindClose(host){
  baseline=snapshot(host);
  const lateFields=new Set();
  const active=()=>Boolean(baseline&&host.classList.contains('open'));
  const dirty=()=>[...snapshot(host)].some(([key,value])=>baseline.has(key)?baseline.get(key)!==value:lateFields.has(key)&&Boolean(value));
  const mark=e=>{if(active()&&e.target?.id&&!baseline.has(e.target.id))lateFields.add(e.target.id);};
  function close(){
   if(typeof clienteFormDirty!=='undefined')clienteFormDirty=false;
   if(typeof w.closeModal==='function')w.closeModal('modal-cliente');else host.classList.remove('open');
   reset();
  }
  function request(){
   if(!active()||closeSaving||pasting||w.CyaProspectClosePrompt?.isOpen(host))return;
   if(!dirty()){close();return;}
   const previous=d.activeElement;
   const prompt=w.CyaProspectClosePrompt?.open({
    host,inertSelector:':scope > .client-edit-modal',
    stay:()=>{if(previous?.isConnected&&host.contains(previous))previous.focus();},
    discard:close,
    save:async()=>{
     if(closeSaving||!active())return;
     closeSaving=true;
     try{
      const fn=w.cyaGuardarClienteYContinuar||w.guardarCliente;
      await fn?.();
      if(!host.classList.contains('open'))reset();
     }catch{
      if(typeof w.showToast==='function')w.showToast('No se pudo guardar. El formulario sigue abierto.','warn');
     }finally{closeSaving=false;}
    }
   });
   if(!prompt&&typeof w.showToast==='function')w.showToast('Tus cambios siguen aquí. Vuelve a intentar cerrar o pulsa Guardar.','warn');
  }
  let downOnBackdrop=false;
  const down=e=>{downOnBackdrop=e.target===host;};
  const cancelPointer=()=>{downOnBackdrop=false;};
  const click=e=>{
   if(!active())return;
   const outside=downOnBackdrop&&e.target===host;
   downOnBackdrop=false;
   const closeButton=e.target?.closest?.('.client-edit-modal .modal-header button[onclick*="closeModal"],.client-edit-modal .modal-footer button[onclick*="closeModal"]');
   if(!outside&&!closeButton)return;
   e.preventDefault();e.stopImmediatePropagation();request();
  };
  const key=e=>{
   if(e.key!=='Escape'||!active()||!host.contains(d.activeElement))return;
   e.preventDefault();e.stopImmediatePropagation();
   if(!w.CyaProspectClosePrompt?.stay(host))request();
  };
  for(const [node,type,fn,capture] of [[host,'pointerdown',down,true],[host,'pointercancel',cancelPointer,true],[host,'click',click,true],[host,'input',mark,true],[host,'change',mark,true],[d,'keydown',key,true]]){
   node.addEventListener(type,fn,capture);hooks.push(()=>node.removeEventListener(type,fn,capture));
  }
  const observer=new MutationObserver(()=>{
   if(!host.classList.contains('open'))reset();
  });
  observer.observe(host,{attributes:true,attributeFilter:['class']});hooks.push(()=>observer.disconnect());
 }
 async function pasteClient(input,kind){
  if(pasting||closeSaving||!input.isConnected)return;
  const session=card,previous=input.value;
  const valid=()=>Boolean(session&&session===card&&input.isConnected&&overlay()?.classList.contains('open')&&input.value===previous);
  pasting=true;
  try{
   const text=await w.navigator.clipboard.readText();
   if(!valid())return;
   const parsed=w.CyaCapturePaste.parse(kind,text);
   if(!parsed.ok){w.showToast?.(parsed.message,'warn');return;}
   input.value=parsed.value;input.dispatchEvent(new w.Event('input',{bubbles:true}));input.focus();
  }catch{
   if(valid()){w.showToast?.('No se pudo leer el portapapeles. Usa Ctrl+V o el menú del teléfono.','warn');input.focus();input.select();}
  }finally{pasting=false;}
 }
 function installIdentityTools(container){
  const put=()=>{
   if(!container.isConnected)return;
   for(const [id,kind] of [['fc-curp','curp'],['fc-nombre','nombre']]){
    const input=by(id);if(!input||!container.contains(input))continue;
    let wrap=input.closest('.cya-client-paste-input');
    if(!wrap){
     const anchor=d.createComment('client paste input');input.before(anchor);
     wrap=w.CyaCapturePaste.wrap(input,{kind,plainName:true,onPaste:()=>pasteClient(input,kind)});
     wrap.classList.add('cya-client-paste-input');anchor.replaceWith(wrap);
     if(kind==='curp'){
      const line=d.createElement('span');line.className='cya-qc-curp-line';wrap.before(line);line.append(wrap);
     }
    }
    if(kind==='curp'&&w.CyaProspectCurpActions&&!wrap.parentElement.querySelector('.cya-curp-actions')){
      wrap.parentElement.append(w.CyaProspectCurpActions.createActions(input,{compact:true}));
    }
   }
  };
  put();
  w.addEventListener('cya-prospect-curp-actions-ready',put,{once:true});hooks.push(()=>w.removeEventListener('cya-prospect-curp-actions-ready',put));
 }
 function open(){
  reset();
  if(!w.CyaCommercialDirectory?.enabled())return;
  const contact=by('tab-contacto'), first=by('fc-telefono')?.closest('.form-row');
  if(!contact||!first)return;
  card=d.createElement('section');card.className='cya-qc-row cya-qc-client-card';
  const basics=d.createElement('div'), assignment=d.createElement('div'), extras=d.createElement('details');
  basics.className='cya-qc-fields cya-qc-prospect-basics cya-qc-client-basics';assignment.className='cya-qc-assignment cya-qc-client-assignment';
  extras.className='optional-data cya-qc-client-extra';extras.open=true;
  const summary=Object.assign(d.createElement('summary'),{textContent:'− Datos'});
  const extraFields=Object.assign(d.createElement('div'),{className:'cya-qc-fields cya-qc-client-extra-fields'});
  extras.append(summary,extraFields);
  extras.addEventListener('toggle',()=>{summary.textContent=(extras.open?'−':'+')+' Datos';});
  card.append(basics,assignment,extras);first.before(card);
  for(const id of ['fc-curp','fc-nombre','fc-telefono'])move(by(id)?.closest('.form-group'),basics);
  const directory=by('commercial-client-assignment');
  if(directory&&by('fc-asesor'))move(directory,assignment);
  else{
   const label=d.createElement('label');label.className='form-group';
   label.innerHTML='<span class="form-label">Asesor</span><select class="form-select" disabled></select>';
   label.querySelector('select').append(new w.Option((typeof sesionActiva!=='undefined'&&sesionActiva?.nombre)||'Mi cuenta'));
   assignment.append(label);
   if(directory)move(directory,card.appendChild(Object.assign(d.createElement('div'),{hidden:true})));
  }
  move(by('fc-colaborador')?.closest('.form-group'),assignment);
  move(by('fc-servicio')?.closest('.form-group'),assignment);
  for(const id of ['fc-nss','fc-ciudad','fc-domicilio','fc-afore','fc-banco','bbva-level-wrap'])
   move(by(id)?.closest('.form-group'),extraFields);
  const host=overlay(),footer=host?.querySelector('.modal-footer');
  if(footer){
   fullButton=Object.assign(d.createElement('button'),{type:'button',className:'btn cya-qc-full',textContent:'Formulario completo'});
   fullButton.onclick=()=>{reset(true);by('modal-tabs')?.querySelector('.active')?.focus?.();};
   footer.prepend(fullButton);
  }
  host?.classList.add('cya-qc-new-client');
  if(host){bindClose(host);installIdentityTools(basics);}
 }
 w.CyaClientCaptureDetails={open,reset};
})(window);
