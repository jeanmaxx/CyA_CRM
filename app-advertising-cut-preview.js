/* Immutable pilot renderer. No writes or provider calls. */
(function(w){
'use strict';
let ctx=null, instance=null, loading=0, metrics=null;
const teamOpen=new Map();
const repaint=()=>{if(typeof currentPage!=='undefined'&&currentPage==='rendimiento'&&typeof renderPage==='function')renderPage('rendimiento');};
const buttons=['data-aw-save','data-aw-add-funding','data-aw-settings','data-aw-refresh','data-aw-edit'];
function clear(){loading++;instance?.clear();instance=null;ctx=null;metrics=null;teamOpen.clear();}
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
  metrics=cut.metrics;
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
const labelText=(value,fallback='')=>typeof value==='string'&&value.trim()?value.trim():fallback;
function node(tag,text,cls){
 const item=document.createElement(tag);if(text)item.textContent=text;if(cls)item.className=cls;return item;
}
function roster(){
 const current=typeof sesionActiva!=='undefined'?sesionActiva:null;
 if(!ctx||current?.id!==ctx.actorId)return {owner:'Asesor responsable',entries:[]};
 const owner=labelText(current.nombre,'Asesor responsable');
 const list=typeof store!=='undefined'&&Array.isArray(store?.colaboradores)?store.colaboradores:[];
 const seen=new Set();
 const entries=list.filter(c=>c&&String(c.asesorId)===String(ctx.actorId)&&c.activo!==false&&c.id!=null&&
  labelText(c.nombre)&&!seen.has(String(c.id))&&seen.add(String(c.id))).map(c=>labelText(c.nombre));
 entries.sort((a,b)=>a.localeCompare(b,'es-MX'));
 return {owner,entries};
}
function renderPilotFinances(host,tab){
 const profit=tab==='Rentabilidad',{owner,entries}=roster();
 const amount=Number.isSafeInteger(metrics?.meta_cents)&&metrics.meta_cents>=0?
  new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(metrics.meta_cents/100):'No disponible';
 const primary=node('section',null,'card aw-card aw-pilot-finance');
 primary.append(node('h2',profit?'Inversión y rentabilidad':'Responsable de la inversión'));
 const cards=node('div',null,'aw-kpis');
 for(const [label,value] of [['Asesor responsable',owner],['Gasto de Meta atribuido',amount],
  [profit?'Ganancia real':'Aportaciones del equipo',profit?'No calculada':'No verificadas']]){
  const card=node('article',null,'card aw-kpi');card.append(node('span',label),node('strong',value));cards.append(card);
 }
 primary.append(cards,node('p',profit?'El gasto de Meta se atribuye inicialmente al asesor responsable. Las aportaciones verificadas reducirán su parte cuando se habilite el registro.':'El gasto mostrado es el gasto reportado por Meta, no un registro de aportación. El piloto no permite capturar pagos ni costos de gestión.'));
 host.append(primary);
 const team=node('details',null,'card aw-card');team.dataset.awPilotTeam=tab;team.open=teamOpen.get(tab)===true;
 team.append(node('summary',entries.length?'Equipo de asesores y colaboradores ('+entries.length+')':'Equipo de asesores y colaboradores'));
 if(entries.length){
  const scroll=node('div',null,'aw-scroll'),t=node('table',null,'table'),head=node('thead'),r=node('tr'),body=node('tbody');
  for(const name of ['Asesor o colaborador',profit?'Aportación aplicada al gasto':'Estado de aportación']){const th=node('th',name);th.scope='col';r.append(th);}
  head.append(r);t.append(head,body);
  for(const name of entries){const row=node('tr');row.append(node('td',name),node('td','Sin aporte verificado en este corte'));body.append(row);}
  scroll.append(t);team.append(scroll);
 }else team.append(node('p','No hay colaboradores activos asignados en esta cuenta.'));
 host.append(team);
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
  if(finance){host.querySelectorAll('.aw-kpis,.aw-card').forEach(x=>x.remove());renderPilotFinances(host,tab);}
  p.textContent=finance?'No se estimaron comisiones ni se registraron aportaciones a partir de este corte cerrado.':
    'Piloto de solo lectura. El corte cerrado no cambia y no modifica prospectos, clientes ni anuncios.';
  host.append(p);
 }
 return box.innerHTML;
}
for(const k of ['click','change','submit'])document.addEventListener(k,e=>instance?.onEvent(e));
document.addEventListener('toggle',e=>{const tab=e.target?.dataset?.awPilotTeam;if(ctx&&tab)teamOpen.set(tab,e.target.open);},true);
w.CyaAdvertisingCutPreview={enter,clear,render};
})(window);
