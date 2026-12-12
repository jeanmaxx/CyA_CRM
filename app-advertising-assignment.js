/* Scoped prospect assignment dialog. No copy of the expediente is created. */
(function(w){
'use strict';
let active=null;
function close(){
 const a=active;active=null;
 if(a){a.node.close?.();a.node.remove();a.resolve(false);}
}
function element(tag,value){const x=document.createElement(tag);if(value)x.textContent=value;return x;}
function open({title,participant,assignedName,search,save,still}){
 close();
 if(!still()||typeof document.createElement('dialog').showModal!=='function')return Promise.resolve(false);
 return new Promise(resolve=>{
  const dlg=document.createElement('dialog');dlg.className='card aw-assignment';dlg.dataset.awAssignment='';dlg.setAttribute('aria-labelledby','aw-assignment-title');
  dlg.innerHTML='<form><h2 id="aw-assignment-title"></h2><p>Busca un prospecto de esta campaña y periodo. Solo cambia su colaborador; el expediente y su origen se conservan.</p>'+
   '<div class="aw-controls"><label>Nombre del prospecto<input type="search" class="form-input" maxlength="80" placeholder="Escribe al menos dos letras" required></label><button type="button" class="btn" data-search>Buscar</button></div>'+
   '<label>Expediente<select class="form-input" name="record" disabled required><option value="">Primero busca un nombre</option></select></label>'+
   '<p role="status"></p><div class="aw-controls"><button type="button" class="btn" data-cancel>Cancelar</button><button type="submit" class="btn btn-primary" disabled>Confirmar asignación</button></div></form>';
  const form=dlg.querySelector('form'), input=dlg.querySelector('input'), select=dlg.querySelector('select'), status=dlg.querySelector('[role=status]'),
   find=dlg.querySelector('[data-search]'),cancel=dlg.querySelector('[data-cancel]'),confirm=dlg.querySelector('[type=submit]');
  dlg.querySelector('h2').textContent=title;
  let serial=0, busy=false, candidates=[];
  const current=()=>active?.node===dlg&&still();
  active={node:dlg,resolve};
  const put=(v,t)=>{const x=element('option',t);x.value=v;select.append(x);};
  const invalidate=()=>{serial++;candidates=[];select.replaceChildren();put('','Selecciona un expediente');select.disabled=confirm.disabled=true;};
  async function request(){
   if(busy||!current())return;
   const q=input.value.trim();invalidate();const seq=serial;
   if(q.length<2){status.textContent='Escribe al menos dos letras.';return;}
   status.textContent='Buscando expedientes de este periodo…';
   try{
    const results=await search(q);if(!current()||seq!==serial)return;
    candidates=Array.isArray(results)?results:[];
    for(let i=0;i<candidates.length;i++){
     const r=candidates[i],other=assignedName(r.collaborator);
     put(String(i),[r.name||'Prospecto',r.stage,other].filter(Boolean).join(' · '));
    }
    select.disabled=!candidates.length;
    status.textContent=candidates.length?'Selecciona la ficha que quieres asignar.':'No encontré prospectos activos con ese nombre en la campaña y fechas elegidas.';
   }catch{if(current()&&seq===serial)status.textContent='No se pudo consultar la lista. Intenta de nuevo.';}
  }
  input.addEventListener('input',()=>{if(!busy){invalidate();status.textContent='';}});
  input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void request();}});
  find.addEventListener('click',request);cancel.addEventListener('click',()=>{if(!busy)close();});
  dlg.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close();});
  select.addEventListener('change',()=>{
   const item=select.value!==''?candidates[Number(select.value)]:null;
   confirm.disabled=!item||(item.collaborator??null)===(participant??null);
   if(item)status.textContent=confirm.disabled?'El expediente ya está asignado a esta persona.':'';
  });
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||!current()||confirm.disabled||select.value==='')return;
   const item=candidates[Number(select.value)];if(!item)return;
   busy=true;for(const el of [input,select,find,cancel,confirm])el.disabled=true;
   status.textContent='Guardando asignación…';
   try{
    const receipt=await save(item);
    if(!current())return;
    if(!receipt||receipt.id!==item.id||!receipt.version)throw Error('No se confirmó el cambio.');
    active=null;dlg.close?.();dlg.remove();resolve(true);
   }catch(err){
    if(current()){
     status.textContent=err?.display||'No se confirmó la asignación. Vuelve a buscar el expediente.';
     invalidate();
    }
   }finally{if(current()){busy=false;input.disabled=find.disabled=cancel.disabled=false;}}
  });
  document.body.append(dlg);dlg.showModal();
 });
}
w.CyaAdvertisingAssignment={open,clear:close};
})(window);
