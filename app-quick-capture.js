/* Fast administrative prospect capture. It does not replace the full editor. */
(function(w){
'use strict';
const d=w.document, el=(s)=>d.getElementById(s);
const enabled=()=>typeof cloudReady!=='undefined'&&cloudReady&&
 w.CyaCommercialDirectory?.enabled()&&typeof cloudHasModule==='function'&&cloudHasModule('prospects')&&
 typeof sesionActiva!=='undefined'&&['admin','tech_admin'].includes(sesionActiva?.rol);
const token=()=>typeof sesionActiva!=='undefined'?sesionActiva?.id:null;
const keys={curp:['CURP',18],nombre:['Nombre completo',140],telefono:['Teléfono',20],
 nss:['NSS',11],ciudad:['Ciudad',100],domicilio:['Domicilio',220],afore:['AFORE',65],banco:['Banco',65]};
const curpShape=/^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/;
let dlg=null, saving=false, advisor=null, collaborator=null, entries=null, status=null, counter=0, list=[];
const option=(v,k)=>new w.Option(v,k);
const pick=(target,items,chosen)=>{target.replaceChildren(...items.map(([k,v])=>option(v,k)));if(items.some(([k])=>k===chosen))target.value=chosen;};
function teams(){
 const profile=list.find(a=>a.id===advisor.value)?.profileId;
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
function field(k){
 const [label,max]=keys[k], node=d.createElement('label'),input=d.createElement('input');
 node.className='form-group';node.append(Object.assign(d.createElement('span'),{className:'form-label',textContent:label+(['curp','nombre','telefono'].includes(k)?' *':'')}));
 input.className='form-input';input.dataset.field=k;input.id='quick-'+counter+'-'+k;input.maxLength=max;input.autocomplete='off';
 if(['telefono','nss'].includes(k))input.inputMode='numeric';
 if(k==='curp'){input.autocapitalize='characters';input.addEventListener('input',()=>{const next=input.value.toUpperCase().replace(/\s/g,'');if(input.value!==next)input.value=next;});}
 node.append(input);
 if(k==='afore'||k==='banco')w.CyaInstitutionCatalogs?.bind(input,k==='afore'?'afore':'bank');
 return node;
}
function row(){
 const first=!entries.children.length;
 const card=d.createElement('article');card.className='cya-qc-row';counter++;
 const basic=d.createElement('div');basic.className='cya-qc-fields';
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
 if(!first){
  const remove=Object.assign(d.createElement('button'),{type:'button',className:'btn',textContent:'Quitar prospecto'});
  remove.onclick=()=>{card.remove();el('cya-qc-add').disabled=false;el('cya-qc-add').focus();};
  card.append(remove);
 }
 entries.append(card);populate(false);el('cya-qc-add').disabled=entries.children.length>=50;
 return card;
}
function issue(card,msg,field){
 const err=card.querySelector('.cya-qc-error');err.textContent=msg;err.hidden=!msg;
 if(field)card.querySelector('[data-field='+field+']')?.setAttribute('aria-invalid','true');
}
function drafts(){
 const seen=new Set(),data=[],cards=[];let bad=false;
 for(const card of entries.children){
  issue(card,'');const inp=[...card.querySelectorAll('input[data-field]')];for(const f of inp)f.removeAttribute('aria-invalid');
  const values=Object.fromEntries(inp.map(f=>[f.dataset.field,f.value.trim()]));
  const override=card.querySelector('[data-colab]').value;
  if(!Object.values(values).some(Boolean)&&!override)continue;
  values.telefono=values.telefono.replace(/\D/g,'').replace(/^52(?=\d{10}$)/,'');
  values.colaboradorId=override==='__none'?null:override||collaborator.value||null;
  let error='',field='';
  if(!curpShape.test(values.curp)) [error,field]=['Revisa la CURP (18 caracteres).','curp'];
  else if(seen.has(values.curp)) [error,field]=['CURP repetida en esta captura.','curp'];
  else if(values.nombre.length<3) [error,field]=['Escribe el nombre completo.','nombre'];
  else if(!/^\d{10}$/.test(values.telefono)) [error,field]=['Escribe un teléfono de 10 dígitos.','telefono'];
  else if(values.nss&&!/^\d{11}$/.test(values.nss)) [error,field]=['El NSS debe tener 11 dígitos.','nss'];
  if(values.curp)seen.add(values.curp);
  if(error){issue(card,error,field);bad=true;}else{data.push(values);cards.push(card);}
 }
 if(bad){status.textContent='Corrige los campos marcados. No se guardó ningún prospecto.';const invalid=entries.querySelector('[aria-invalid=true]');const details=invalid?.closest('details');if(details)details.open=true;invalid?.focus();return null;}
 if(!data.length){status.textContent='Captura al menos un prospecto.';entries.querySelector('input')?.focus();return null;}
 if(!advisor.value){status.textContent='Selecciona al asesor responsable.';advisor.focus();return null;}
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
async function save(e){
 e.preventDefault();if(saving||!enabled())return;
 const prepared=drafts();if(!prepared)return;
 const owner=token(),org=CA_ORG_ID,panel=dlg,saveBtn=el('cya-qc-save'), controls=el('cya-qc-fieldset');
 controls.disabled=true;saving=true;saveBtn.disabled=true;status.textContent='Guardando…';
 try{
  const result=await supabaseClient.rpc('crm_quick_capture_leads',{p_advisor:advisor.value,p_rows:prepared.data});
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
  dlg.close();showToast(n===1?'Prospecto guardado en Nueva consulta':n+' prospectos guardados en Nueva consulta','success');
  if(updated)renderPage('leads');
 }catch{
  if(dlg===panel&&owner===token())status.textContent='No se confirmó el guardado. Se conserva la captura. Revisa el CRM antes de reintentar.';
 }finally{
  saving=false;controls.disabled=false;saveBtn.disabled=false;
 }
}
function closeAsk(){
 if(saving)return false;
 return ![...entries.querySelectorAll('[data-field]')].some(f=>f.value.trim())||
  w.confirm('¿Cerrar sin guardar la captura?');
}
async function open(){
 if(!enabled()||dlg)return;
 const owner=token(),org=CA_ORG_ID;
 dlg=d.createElement('dialog');dlg.className='modal cya-qc-dialog';dlg.setAttribute('aria-labelledby','cya-qc-title');
 dlg.innerHTML='<div class="modal-header"><div class="modal-title" id="cya-qc-title">Captura rápida de prospectos</div><button type="button" class="btn btn-icon" id="cya-qc-close" aria-label="Cerrar">✕</button></div>'+
 '<form id="cya-qc-form" novalidate><div class="modal-body"><fieldset id="cya-qc-fieldset"><div id="cya-qc-assignment" class="cya-qc-assignment"><label class="form-group"><span class="form-label">Asesor *</span><select class="form-select" id="cya-qc-advisor" required></select><small>Para todos los prospectos de esta captura.</small></label><label class="form-group"><span class="form-label">Colaborador (opcional)</span><select class="form-select" id="cya-qc-collab"></select></label></div><div id="cya-qc-rows"></div><button class="btn" id="cya-qc-add" type="button">+ Agregar otro prospecto</button></fieldset><p id="cya-qc-status" role="status" aria-live="polite"></p></div><div class="modal-footer"><button type="button" class="btn" id="cya-qc-cancel">Cancelar</button><button class="btn btn-primary" type="submit" id="cya-qc-save" disabled>Guardar</button></div></form>';
 d.body.append(dlg);const panel=dlg;
 advisor=el('cya-qc-advisor');collaborator=el('cya-qc-collab');entries=el('cya-qc-rows');status=el('cya-qc-status');list=[];
 pick(advisor,[['','Cargando asesores…']],'');
 advisor.addEventListener('change',()=>populate(true));
 el('cya-qc-add').onclick=()=>row().querySelector('input')?.focus();
 el('cya-qc-form').onsubmit=save;
 for(const id of ['cya-qc-close','cya-qc-cancel'])el(id).onclick=()=>{if(closeAsk())panel.close();};
 panel.addEventListener('cancel',e=>{if(!closeAsk())e.preventDefault();});
 panel.addEventListener('close',()=>{panel.remove();if(dlg===panel)dlg=null;d.querySelector('[data-cya-open-quick]')?.focus();},{once:true});
 row();panel.showModal();entries.querySelector('input')?.focus();
 try{
  const res=await supabaseClient.from('commercial_advisors').select('id,profile_id,full_name',{count:'exact'})
   .eq('organization_id',org).eq('active',true).order('full_name').order('id').limit(1000);
  if(panel!==dlg||owner!==token()||org!==CA_ORG_ID||!enabled())return;
  if(res.error||!Array.isArray(res.data)||res.count!==res.data.length)throw Error();
  list=res.data.map(a=>({id:a.id,profileId:a.profile_id,name:a.full_name}));
  pick(advisor,[['','Selecciona un asesor'],...list.map(a=>[a.id,a.name])],'');
  el('cya-qc-save').disabled=!list.length;
  if(!list.length)status.textContent='No hay asesores activos disponibles.';
 }catch{if(panel===dlg){pick(advisor,[['','Directorio no disponible']],'');status.textContent='No se pudo consultar el directorio. Cierra y vuelve a abrir la captura.';}}
}
w.CyaQuickCapture={enabled,open};
})(window);

/* Open the existing client fields inline for a manual new client only.
   No cloned inputs: the legacy editor and save handler keep the same IDs. */
(function(w){
 'use strict';
 const d=w.document, by=id=>d.getElementById(id);
 let group=null, panelHome=null, aforeHome=null, afore=null;
 function reset(){
  if(!group)return;
  if(panelHome?.parentNode){const panel=by('tab-datos-extra');if(panel)panelHome.replaceWith(panel);else panelHome.remove();}
  if(aforeHome?.parentNode&&afore?.isConnected)aforeHome.replaceWith(afore);
  else aforeHome?.remove();
  group.remove();
  by('modal-cliente')?.classList.remove('cya-qc-new-client');
  group=panelHome=aforeHome=afore=null;
 }
 function open(){
  reset();
  const contact=by('tab-contacto'), panel=by('tab-datos-extra');
  if(!contact||!panel||!panel.parentNode)return;
  group=d.createElement('details');group.className='optional-data cya-qc-client-extra';group.open=true;
  group.append(Object.assign(d.createElement('summary'),{textContent:'+ Datos adicionales'}));
  panelHome=d.createComment('client additional data home');panel.before(panelHome);
  group.append(panel);
  const after=by('fc-telefono')?.closest('.form-row');if(after)after.after(group);else contact.append(group);
  afore=by('fc-afore')?.closest('.form-group');
  if(afore){aforeHome=d.createComment('AFORE field home');afore.before(aforeHome);panel.prepend(afore);}
  by('modal-cliente')?.classList.add('cya-qc-new-client');
 }
 w.CyaClientCaptureDetails={open,reset};
})(window);
