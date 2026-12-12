/* Immutable pilot renderer. No writes or provider calls. */
(function(w){
'use strict';
let ctx=null, instance=null, loading=0;
const repaint=()=>{if(typeof currentPage!=='undefined'&&currentPage==='rendimiento'&&typeof renderPage==='function')renderPage('rendimiento');};
const buttons=['data-aw-save','data-aw-add-funding','data-aw-settings','data-aw-refresh','data-aw-edit'];
function clear(){loading++;instance?.clear();instance=null;ctx=null;}
async function enter({client,view,signal,sameView}){
 clear();const run=loading;
 if(!client?.rpc||!client?.auth?.getUser||!view?.advisorId||!view.organizationId)return false;
 const active=()=>loading===run&&!signal?.aborted&&sameView();
 try{
  const u=await client.auth.getUser();if(!active()||u?.error||u?.data?.user?.id!==view.advisorId)return false;
  const r=await client.rpc('crm_read_advertising_pilot_cut');if(!active()||r.error||!r.data)return false;
  const cut=r.data;
  if(!/^\d{4}-\d\d-\d\d$/.test(cut.from)||!/^\d{4}-\d\d-\d\d$/.test(cut.to)||cut.from>cut.to||!cut.metrics||!Array.isArray(cut.ads))return false;
  ctx={organizationId:view.organizationId,actorId:view.advisorId,role:'advisor',client};
  instance=w.CyaAdvertisingWorkspaceUI.create({context:()=>active()?ctx:null,model:w.CyaAdvertisingWorkspaceModel,repaint,
   now:()=>cut.to,
   providers:{campaigns:()=>[{key:'corte',label:cut.label,from:cut.from,to:cut.to}],facts:()=>cut.metrics,
    adFacts:()=>cut.ads},
   data:{open:()=>({grant:async()=>{
    const v=await client.rpc('crm_read_advertising_pilot_cut');return {reporting_enabled:active()&&!v.error&&v.data?.id===cut.id};
   },movements:async()=>[],cuts:async()=>[{id:cut.id,period_from:cut.from,period_to:cut.to,captured_at:cut.capturedAt,metrics:cut.metrics}]})},
   print:()=>{document.body.classList.add('aw-printing');try{w.print();}finally{document.body.classList.remove('aw-printing');}}
  });
  return await instance.enter()&&active();
 }catch{if(active())clear();return false;}
}
function render(){
 if(!instance)return null;
 const box=document.createElement('div');box.innerHTML=instance.render();
 box.querySelectorAll(buttons.map(k=>'['+k+']').join(',')+',form[data-aw-form]').forEach(x=>x.remove());
 box.querySelectorAll('[name=from],[name=to]').forEach(x=>x.disabled=true);
 const host=box.querySelector('[data-aw-current]');
 const tab=box.querySelector('[data-aw-tab][aria-pressed=true]')?.dataset.awTab;
 if(host){
  const p=document.createElement('p');p.className='aw-pilot-note';
  const finance=tab==='Rentabilidad'||tab==='Aportaciones y costos';
  if(finance)host.querySelectorAll('.aw-kpis,.aw-card').forEach(x=>x.remove());
  p.textContent=finance?'El corte no incluye comisiones, aportaciones ni costos de gestión verificados. No se consideran iguales a cero.':
    'Piloto de solo lectura. El corte cerrado no cambia y no modifica prospectos, clientes ni anuncios.';
  host.append(p);
 }
 return box.innerHTML;
}
for(const k of ['click','change','submit'])document.addEventListener(k,e=>instance?.onEvent(e));
w.CyaAdvertisingCutPreview={enter,clear,render};
})(window);
