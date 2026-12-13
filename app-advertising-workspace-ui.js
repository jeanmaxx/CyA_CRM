/* Staging UI: only installed behind advertisingWorkspaceV2; server grants remain authoritative. */
(function(root){
'use strict';
const names=['Resumen','Rentabilidad','Aportaciones y costos','Comparativas'];
const hc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>n==null?'No disponible':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n/100);
const num=n=>n==null?'No disponible':String(n);
const fmt=Object.freeze({meta_cents:['Gasto Meta',cash],meta_results:['Resultados Meta',num],sheet_leads:['Leads en Sheets',num],crm_leads:['Leads en CRM',num],customers:['Clientes',num],other_cents:['Costos del periodo',cash],contribution_cents:['Aportaciones recibidas',cash]});
const outcomes={approved:'Aprobados sin convertir',recontact:'Para recontactar',archived:'Archivados definitivos',review:'En revisión u otra etapa'};
const archiveCauses={"archive_docs_incompletos": "Documentación incompleta", "archive_no_contesta": "No contesta", "archive_aprobado_no_contesta": "Aprobado y no contesta", "archive_no_quiso": "No quiso continuar", "archive_imss_activo": "IMSS activo", "archive_inconsistencias_curp_nss": "Inconsistencias de CURP / NSS", "archive_retiro_menos_5": "Retiro anterior registrado", "archive_retiro_5_cuestionario": "Retiro menor a 5 años (cuestionario)", "archive_sin_semanas": "Semanas insuficientes", "archive_otros": "Otros o sin causa clasificada"};
const dateNow=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
const ownRole=r=>r==='asesor'||r==='advisor';
const actorKey='principal';
const formMoney=v=>{
 const s=String(v??'').trim().replace(',','.');
 if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))return null;
 const [a,b='']=s.split('.'),v2=Number(a)*100+Number(b.padEnd(2,'0'));
 return v2>0&&Number.isSafeInteger(v2)?v2:null;
};
function create({context,data,model,repaint,providers={},print=()=>root.print(),now=dateNow}){
 let st,serial=0;
 function fresh(c){return {org:c.organizationId,actor:c.actorId,role:c.role,status:'pending',tab:'Resumen',target:'',owners:[],campaigns:[],ledger:[],cuts:[],facts:{},msg:'',mode:'contribution',editId:'',left:'',right:'',benchmark:'',benchmarkFacts:null,ads:[],activeAds:[],summaryAd:'',compareAdA:'',compareAdB:'',chartMetric:'meta_cents',comparison:'idle',comparisonSeq:0};}
 const valid=x=>x?.organizationId&&x?.actorId&&(ownRole(x.role)||x.role==='tech_admin');
 const ctxNow=()=>context();
 const stable=s=>st===s&&valid(ctxNow())&&s.actor===ctxNow().actorId&&s.org===ctxNow().organizationId&&s.role===ctxNow().role;
 const client=s=>data.open({client:ctxNow().client,organizationId:s.org,advisorId:s.target,actorId:s.actor});
 const label=(s,id)=>Object.fromEntries(roster(s))[id]||'Participante no identificado';
 const roster=s=>[[actorKey,providers.ownerName?.(s.target)||'Asesor responsable'],...(providers.participants?.(s.target)||[])];
 const current=s=>s.campaigns.find(x=>x.key===s.campaign);
 const metrics=(s,finance)=>({meta_cents:s.facts.meta_cents??null,meta_results:s.facts.meta_results??null,sheet_leads:s.facts.sheet_leads??null,crm_leads:s.facts.crm_leads??null,customers:s.facts.customers??null,other_cents:finance.costsCents,contribution_cents:finance.contributionsCents,
  ...Object.fromEntries([...Object.keys(outcomes),...Object.keys(archiveCauses)].map(k=>[k,checked(s.facts[k])]))});
 const calc=s=>model.finances({from:s.from,to:s.to,spendCents:s.facts.meta_cents??null,entries:s.ledger,advisorKey:actorKey});
 async function enter(){
  const c=ctxNow();
  clear(); if(!valid(c)){repaint();return false;}
  const s=st=fresh(c);repaint();
  try{
   if(c.role==='tech_admin'){
    const r=await c.client.from('advertising_workspace_grants').select('advisor_id,reporting_enabled').eq('organization_id',c.organizationId).eq('reporting_enabled',true);
    if(r.error)throw r.error;
    s.owners=(r.data||[]).map(x=>x.advisor_id);
   }else{
    s.target=c.actorId;const x=await client(s).grant();s.owners=x?.reporting_enabled?[c.actorId]:[];
   }
   if(!stable(s))return false;
   if(!s.owners.length){s.status='denied';repaint();return false;}
   await chooseOwner(s.owners.find(value=>value===providers.requestedOwner?.())||s.owners[0]); return stable(s)&&s.status!=='denied'&&s.status!=='error';
  }catch{if(stable(s)){s.status='error';repaint();}return false;}
 }
 async function chooseOwner(target){
  const s=st;if(!stable(s)||!s.owners.includes(target))return;
  const req=++serial;
  s.target=target;s.status='pending';s.facts={};s.ads=[];s.activeAds=[];s.campaigns=[];s.ledger=[];s.cuts=[];s.saved=null;s.msg='';repaint();
  try{
   const list=await providers.campaigns?.(target)||[];
   if(!stable(s)||req!==serial)return;
   s.campaigns=list.filter(x=>/^[a-zA-Z0-9_:-]{1,80}$/.test(x.key));
   if(!s.campaigns.length){s.status='no_campaign';repaint();return;}
   await chooseCampaign(s.campaigns[0].key);
  }catch{if(stable(s)&&req===serial){s.status='error';repaint();}}
 }
 async function chooseCampaign(key){
  const s=st;if(!stable(s))return;const c=s.campaigns.find(x=>x.key===key);if(!c)return;
  s.campaign=key;s.from=c.from;s.to=c.to||c.observedTo||now();s.left='';s.right='';s.editId='';s.saved=null;s.summaryAd='';s.compareAdA='';s.compareAdB='';
  s.fundParticipant='';s.benchmark=s.campaigns.find(x=>x.key!==key)?.key||'';await refresh();
 }
 async function refresh(){
  const s=st;if(!stable(s)||!current(s))return;
  const ver=++serial, args={target:s.target,organizationId:s.org,campaign:s.campaign,from:s.from,to:s.to};
  s.status='pending';s.ledger=[];s.cuts=[];s.facts={};s.comparison='idle';s.benchmarkFacts=null;s.ads=[];repaint();
  try{
   const api=client(s);
   const [ledger,cuts,facts,ads]=await Promise.all([api.movements(s.campaign),api.cuts(s.campaign),providers.facts?.(args)??{},Promise.resolve(providers.adFacts?.(args)).catch(()=>[])]);
   // A change of user or selection discards any late response.
   if(!stable(s)||ver!==serial)return;
   const grant=await api.grant();
   if(!stable(s)||ver!==serial)return;
   if(!grant?.reporting_enabled){s.status='denied';repaint();return;}
   s.ledger=ledger;s.cuts=cuts;s.facts=facts??{};s.activeAds=Array.isArray(ads)?ads:[];s.status='ready';repaint();
   if(s.tab==='Comparativas')await loadComparison(s);
  }catch{if(stable(s)&&ver===serial){s.status='error';repaint();}}
 }
 async function refreshLive(){
  const s=st;if(!stable(s)||s.tab==='Configuración'||s.status!=='ready'||!current(s)||s.saving||s.saved||s.tab==='Aportaciones y costos'||s.liveLoading)return;
  const ver=serial,tab=s.tab, selected=current(s);
  const defaultRecent=selected&&!selected.to&&s.from===selected.from&&s.to===(selected.observedTo||now());
  s.liveLoading=true;
  try{
   const api=client(s), grant=await api.grant();
   if(!stable(s)||ver!==serial||s.tab!==tab||s.saved)return;
   if(!grant?.reporting_enabled){s.status='denied';s.facts={};s.activeAds=[];repaint();return;}
   const campaigns=await Promise.resolve(providers.campaigns?.(s.target)).catch(()=>null);
   if(!stable(s)||ver!==serial||s.tab!==tab||s.saved||s.saving)return;
   const latest=Array.isArray(campaigns)?campaigns.find(c=>c.key===s.campaign):null;
   const nextTo=defaultRecent&&latest?.observedTo&&latest.observedTo>s.to&&latest.observedTo<=now()?latest.observedTo:s.to;
   const args={target:s.target,organizationId:s.org,campaign:s.campaign,from:s.from,to:nextTo};
   const [facts,ads,ledger]=await Promise.all([providers.facts?.(args)??{},providers.adFacts?.(args)??[],api.movements(s.campaign)]);
   if(!stable(s)||ver!==serial||s.tab!==tab||s.saved||s.saving)return;
   if(latest)s.campaigns=campaigns;
   s.to=nextTo;s.facts=facts??{};s.activeAds=Array.isArray(ads)?ads:[];s.ledger=ledger;
   if(s.tab==='Comparativas')await loadComparison(s);else repaint();
  }catch{ /* background errors never overwrite the last visible verified cut */ }
  finally{s.liveLoading=false;}
 }
 function clear(){serial++;st=null;}
 function option(value,label2,selected){return '<option value="'+hc(value)+'" '+(value===selected?'selected':'')+'>'+hc(label2)+'</option>'}
 function select(name,v,pairs){return '<select class="form-input" name="'+name+'">'+pairs.map(([key,txt])=>option(key,txt,v)).join('')+'</select>'}
 function btn(text,attr,cls=''){return '<button class="btn '+cls+'" type="button" '+attr+'>'+hc(text)+'</button>'}
 function card(k,v){return '<article class="card aw-kpi"><span>'+hc(k)+'</span><strong>'+hc(v)+'</strong></article>'}
 function table(head,rows){return '<div class="aw-scroll"><table class="table"><thead><tr>'+head.map(x=>'<th scope="col">'+hc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(y=>'<td>'+y+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
 const wrap=(title,body)=>'<section class="card aw-card"><h2>'+hc(title)+'</h2>'+body+'</section>';
 const barPalette=['teal','blue','violet','gold','coral','grey'];
 function bars(rows,max,money=false){
  const show=money?cash:num;
  return '<div class="aw-chart" role="list">'+rows.map(([k,x],i)=>{const n=checked(x),p=n===null?0:Math.min(100,Math.round(n*10000/Math.max(1,max))/100);
   return '<div class="aw-chart-row" role="listitem"><span>'+hc(k)+'</span><span class="aw-track" aria-hidden="true"><i class="aw-tone-'+barPalette[i%barPalette.length]+'" style="width:'+p+'%"></i></span><strong>'+hc(show(n))+'</strong></div>';}).join('')+'</div>';
 }
 function outcomesPanel(m){
  const causes=Object.entries(archiveCauses).filter(([k])=>checked(m[k])>0).map(([k,v])=>[v,m[k]]);
  const crm=checked(m.crm_leads), sheet=checked(m.sheet_leads), clients=checked(m.customers);
  const conversion=crm>0&&clients!==null?new Intl.NumberFormat('es-MX',{style:'percent',maximumFractionDigits:1}).format(clients/crm):'No disponible';
  const rows=[['Convertidos a cliente',clients],...Object.entries(outcomes).map(([k,v])=>[v,checked(m[k])])];
  const tally=rows.every(([,n])=>n!==null)?rows.reduce((s,[,n])=>s+n,0):null;
  const reconciled=sheet!==null&&crm!==null&&sheet>=crm&&tally===crm&&m.partialCut===true;
  if(reconciled&&sheet>crm)rows.push(['Sin coincidencia en CRM',sheet-crm]);
  const den=reconciled?sheet:crm;
  return '<div class="aw-chart-grid">'+wrap('Destino de los leads',
   '<p>Conversión a cliente en el CRM: <strong>'+hc(conversion)+'</strong>'+(den===null?'':'. Base: '+hc(num(den))+(reconciled?' envíos de Sheets.':' leads del CRM.'))+'</p>'+bars(rows,den||Math.max(1,...rows.map(([,x])=>x??0))))+
   wrap('Motivos de archivo definitivo',causes.length?bars(causes,Math.max(...causes.map(([,v])=>v))):
    '<p>No hay un desglose verificado para el periodo.</p>')+'</div>';
 }
 function adsPanel(s){
  const list=s.activeAds, active=s.summaryAd;
  if(!list.length)return wrap('Anuncios','<p>No hay un desglose verificado por anuncio para este periodo.</p>');
  const shown=active?list.filter((_,i)=>String(i+1)===active):list;
  const rows=shown.map(x=>[hc(x.label),hc(cash(checked(x.meta_cents))),hc(num(checked(x.meta_results))),hc(num(checked(x.sheet_leads))),hc(num(checked(x.crm_leads))),hc(num(checked(x.customers)))]);
  return wrap('Anuncios del grupo','<div class="aw-controls"><label>Anuncio '+select('summaryAd',active,[['','Todos los anuncios'],...list.map((x,i)=>[String(i+1),x.label])])+'</label></div>'+
   table(['Anuncio','Gasto Meta','Resultados Meta','Sheets','CRM','Clientes'],rows));
 }
 function cuts(s,m){
  const rows=s.cuts.map(x=>[x.captured_at?hc(new Date(x.captured_at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})):'',hc(x.period_from+' a '+x.period_to),btn('Ver corte','data-aw-snapshot="'+hc(x.id)+'"')]);
  const dataSet=s.saved?.metrics??{...m,partialCut:s.facts.partialCut===true};
  return '<div class="aw-kpis">'+['meta_cents','meta_results','sheet_leads','crm_leads','customers'].map(k=>card(fmt[k][0],fmt[k][1](dataSet[k]))).join('')+'</div>'+
   outcomesPanel(dataSet)+(s.saved?'':adsPanel(s))+(s.saved?wrap('Corte guardado','<p>'+hc(s.saved.period_from+' a '+s.saved.period_to)+'</p>'+btn('Volver al periodo actual','data-aw-live')):'')+
   wrap('Historial de cortes','<p>Las cifras guardadas no se recalculan cuando cambia el CRM. Los datos faltantes no se convierten en cero.</p>'+btn('Guardar corte','data-aw-save','btn-primary')+table(['Revisión','Periodo',''],rows));
 }
 async function loadComparison(s){
  if(!stable(s)||s.status!=='ready')return;
  const ver=serial, seq=++s.comparisonSeq, base={target:s.target,organizationId:s.org},
   active={...base,campaign:s.campaign,from:s.from,to:s.to}, other=s.campaigns.find(x=>x.key===s.benchmark&&x.key!==s.campaign),
   benchmark=other&&{...base,campaign:other.key,from:other.from,to:other.to||other.observedTo||now()};
  const still=()=>stable(s)&&ver===serial&&seq===s.comparisonSeq;
  s.comparison='loading';s.benchmarkFacts=null;s.ads=[];repaint();
  const ads=async args=>(await providers.adFacts?.(args))||[];
  const [facts,activeAds,benchmarkAds]=await Promise.allSettled([
   benchmark?providers.facts?.(benchmark):null,ads(active),benchmark?ads(benchmark):[]
  ]);
  if(!still())return;
  try{
   const grant=await client(s).grant();if(!still())return;
   if(!grant?.reporting_enabled){s.status='denied';repaint();return;}
  }catch{if(still()){s.status='error';repaint();}return;}
  s.benchmarkFacts=facts.status==='fulfilled'?facts.value:null;
  s.ads=[[current(s).label,activeAds],[other?.label,benchmarkAds]].flatMap(([campaign,result])=>
   campaign&&result.status==='fulfilled'&&Array.isArray(result.value)?result.value.map(row=>({...row,campaign})):[]);
  s.comparison=[facts,activeAds,benchmarkAds].some(x=>x.status==='rejected')?'partial':'ready';repaint();
 }
 const checked=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 const comparisonFields={meta_cents:['Gasto Meta',cash],meta_results:['Resultados Meta',num],sheet_leads:['Leads en Sheets',num],crm_leads:['Leads en CRM',num],customers:['Clientes',num]};
 function compareAds(s){
  const get=(id)=>s.ads[Number(id)-1], a=get(s.compareAdA)||s.ads[0], b=get(s.compareAdB)||s.ads[1];
  if(!a)return '';
  const selection=s.ads.map((x,i)=>[String(i+1),x.campaign+' · '+x.label]);
  const k=Object.hasOwn(comparisonFields,s.chartMetric)?s.chartMetric:'meta_cents';
  const label=x=>x?x.campaign+' · '+x.label:'Sin segunda selección', series=[[label(a),checked(a?.[k])],[label(b),checked(b?.[k])]];
  return wrap('Comparar dos anuncios','<div class="aw-controls"><label>Primer anuncio'+select('compareAdA',s.compareAdA||'1',selection)+'</label>'+
   '<label>Segundo anuncio'+select('compareAdB',s.compareAdB||'2',selection)+'</label>'+
   '<label>Métrica'+select('chartMetric',k,Object.entries(comparisonFields).map(([key,v])=>[key,v[0]]))+'</label></div>'+
   bars(series,Math.max(1,...series.map(([,v])=>v??0)),k==='meta_cents')+
   table(['Indicador',label(a),label(b)],Object.entries(comparisonFields).map(([key,[n,f]])=>[hc(n),hc(f(checked(a?.[key]))),hc(f(checked(b?.[key])))])));
 }
 function campaignComparison(s,m){
  const other=s.campaigns.find(x=>x.key===s.benchmark&&x.key!==s.campaign), a=current(s), b=s.benchmarkFacts||{};
  const first=a.label, second=other?.label||'Otra campaña';
  const keys=['meta_cents','meta_results','sheet_leads','crm_leads','customers'];
  const chart=['crm_leads','customers'].map(k=>{
   const vals=[[first,checked(m[k])],[second,checked(b[k])]], max=Math.max(1,...vals.map(([,v])=>v??0));
   return '<div class="aw-meter"><strong>'+hc(fmt[k][0])+'</strong>'+vals.map(([n,v])=>'<div><span>'+hc(n)+'</span>'+
    (v===null?'': '<meter min="0" max="'+max+'" value="'+v+'" aria-label="'+hc(n+' · '+fmt[k][0])+'"></meter>')+
    '<b>'+hc(num(v))+'</b></div>').join('')+'</div>';
  }).join('');
  const compareFields='<div class="aw-controls"><label>Comparar con'+select('benchmark',s.benchmark,[['','Sin segunda campaña'],...s.campaigns.filter(x=>x.key!==s.campaign).map(x=>[x.key,x.label])])+'</label></div>';
  const periods='<p>'+hc(first+': '+s.from+' a '+s.to)+(other?'<br>'+hc(second+': '+other.from+' a '+(other.to||other.observedTo||now())):'')+'</p>';
  const messages={loading:'Consultando métricas de las campañas…',partial:'Una fuente no respondió. Los datos faltantes no se toman como cero.'};
  return wrap('Comparar campañas',compareFields+periods+'<p>Se muestran los periodos indicados. Si duran distinto, compara también el costo por lead.</p>'+
   (messages[s.comparison]?'<p role="status">'+hc(messages[s.comparison])+'</p>':'')+
   table(['Indicador',first,second],[...keys.map(k=>[hc(fmt[k][0]),hc(fmt[k][1](checked(m[k]))),hc(fmt[k][1](checked(b[k])))]),
    ['Costo por lead reportado',...[m,b].map(x=>hc(cash(checked(x.meta_cents)!==null&&checked(x.meta_results)>0?Math.round(x.meta_cents/x.meta_results):null)))]])+
   (other?'<div class="aw-bars">'+chart+'</div>':''))+
   wrap('Comparar anuncios',s.ads.length?table(['Campaña','Anuncio','Gasto Meta','Resultados Meta','Leads en CRM','Clientes'],s.ads.map(row=>
    [hc(row.campaign),hc(row.label),hc(cash(checked(row.meta_cents))),...['meta_results','crm_leads','customers'].map(k=>hc(num(checked(row[k]))))])):
    '<p>Aún no hay datos por anuncio para los periodos elegidos.</p>');
 }
 function compare(s,m){
  const entries=[['current','Periodo actual'],...s.cuts.map(c=>[c.id,c.period_from+' a '+c.period_to+' · '+new Date(c.captured_at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})])];
  const v=(id)=>id==='current'?m:s.cuts.find(c=>c.id===id)?.metrics||{};
  const one=v(s.left||'current'),two=v(s.right||'');
  return campaignComparison(s,m)+compareAds(s)+wrap('Comparar cortes guardados',
   '<div class="aw-controls"><label>Primera revisión'+select('left',s.left||'current',entries)+'</label><label>Segunda revisión'+select('right',s.right||'',[['','Seleccionar'],...entries])+'</label></div>'+
   table(['Indicador','Primera revisión','Segunda revisión'],Object.entries(fmt).map(([k,[n,f]])=>[hc(n),hc(f(one[k])),hc(f(two[k]))])))+
   wrap('Conciliación: Meta → Sheets → CRM','<div class="aw-kpis">'+['meta_results','sheet_leads','crm_leads'].map(k=>card(fmt[k][0],num(m[k]))).join('')+
   '</div><p>Meta cuenta resultados reportados. Sheets cuenta envíos identificados; CRM cuenta coincidencias. Una diferencia no equivale por sí sola a un prospecto perdido.</p>');
 }
 function finances(s,f){
  const by=s.facts.participants||{};
  const ids=new Set([...Object.keys(f.participants),...Object.keys(by),...roster(s).map(x=>x[0])]);
  const columns=['Asesor','Inversión','Otros costos','Asignados','Aprobados','Convertidos','Comisión generada','Comisión cobrada','Ganancia sobre lo cobrado'];
  const row=k=>{
   const a=f.participants[k]||{investedCents:f.spendCents===null?null:0,costCents:0,internalPendingCents:0},p=by[k]||{};
   const add=k!==actorKey&&roster(s).some(([id])=>id===k)?btn('+','data-aw-add-funding data-participant="'+hc(k)+'" aria-label="Registrar aportación de '+hc(label(s,k))+'"'):'';
   const assign=providers.assignProspect&&roster(s).some(([id])=>id===k)?btn('+','data-aw-assign data-participant="'+hc(k)+'" aria-label="Asignar prospecto a '+hc(label(s,k))+'"'):'';
   return [hc(label(s,k)),hc(cash(a.investedCents))+' '+add,hc(cash(a.costCents)),hc(num(p.assigned))+' '+assign,hc(num(p.approved)),hc(num(p.converted)),hc(cash(p.commissionCents)),hc(cash(p.collectedCommissionCents)),hc(cash(p.collectedCommissionCents==null||a.investedCents===null?null:p.collectedCommissionCents-a.investedCents-a.costCents))];
  };
  const collaborators=[...ids].filter(k=>k!==actorKey);
  const main=f.participants[actorKey]?.investedCents??null;
  const known=Object.values(by), cashOut=known.length&&known.every(x=>Number.isSafeInteger(x.collectedCommissionCents))?
   known.reduce((n,x)=>n+x.collectedCommissionCents,0):null;
  const cashExpected=known.length&&known.every(x=>Number.isSafeInteger(x.commissionCents))?
   known.reduce((n,x)=>n+x.commissionCents,0):null;
  const team=collaborators.length?'<details class="card aw-card" data-aw-team '+(s.teamOpen?'open':'')+'><summary>Equipo de asesores y colaboradores ('+collaborators.length+')</summary>'+table(columns,collaborators.map(row))+'</details>':'';
  return '<div class="aw-kpis">'+card('Gasto de Meta',cash(f.spendCents))+card('Aportaciones recibidas',cash(f.contributionsCents))+
   card('Parte del asesor responsable',cash(main))+card('Saldo por aplicar',cash(f.unappliedCents))+card('Gestión y otros costos',cash(f.costsCents))+card('Comisiones generadas',cash(cashExpected))+card('Comisiones cobradas',cash(cashOut))+card('Ganancia sobre lo cobrado',cash(cashOut===null||f.spendCents===null?null:cashOut-f.spendCents-f.costsCents))+'</div>'+
   wrap('Inversión y resultados',btn('+ Registrar aportación','data-aw-add-funding')+table(columns,[row(actorKey)])+
   '<p>La ganancia descuenta inversión y costos de las comisiones cobradas. Las comisiones generadas se muestran por separado. Las aportaciones prometidas no disminuyen la inversión del responsable.</p>')+team;
 }
 const kindNames={contribution:'Aportación a Meta',management:'Gestión publicitaria',other_cost:'Otro costo'};
 const field=(n,l,v='',type='text',extra='')=>'<label>'+hc(l)+'<input class="form-input" name="'+n+'" value="'+hc(v)+'" type="'+type+'" '+extra+'></label>';
 function funding(s,f){
  const e=s.ledger.find(x=>x.id===s.editId),k=e?.entry_kind||s.mode,isC=k==='contribution';
  const inside=date=>date&&date>=s.from&&date<=s.to;
  const list=s.ledger.filter(x=>x.entry_kind===k&&((x.coverage_start<=s.to&&x.coverage_end>=s.from)||inside(x.payment_date)));
  const parts=e?.splits||[];
  const rows=list.map(x=>[
   hc(x.coverage_start===x.coverage_end?x.coverage_start:x.coverage_start+' a '+x.coverage_end),
   hc(x.participant_key?label(s,x.participant_key):kindNames[x.entry_kind]),
   hc(cash(Number(x.cents))),hc(cash(isC?(x.payment_state==='paid'&&inside(x.payment_date)?Number(x.cents):0):
     model.coverageCents(Number(x.cents),x.coverage_start,x.coverage_end,s.from,s.to))),
   hc(x.payment_state==='paid'?'Recibido / pagado':'Pendiente'),
   hc([x.payment_date,x.payment_method==='cash'?'Efectivo':x.payment_method==='transfer'?'Transferencia':''].filter(Boolean).join(' · ')||'Sin confirmar'),
   btn('Ver / corregir','data-aw-edit="'+hc(x.id)+'"')]);
  const split=roster(s).map(([id,n])=>{let a=parts.find(p=>p.participant===id);return '<label class="aw-split"><span>'+hc(n)+'</span><input name="share" data-participant="'+hc(id)+'" inputmode="decimal" aria-label="Parte de '+hc(n)+'" value="'+(a?hc(a.cents/100):'')+'"><select aria-label="Estado de '+hc(n)+'"><option value="pending">Pendiente</option><option value="paid" '+(a?.status==='paid'?'selected':'')+'>Liquidado</option></select></label>';}).join('');
  return '<div class="aw-kpis">'+card('Costo del servicio en este periodo',cash(f.costsCents))+card('Pagado al proveedor',cash(f.paidToProviderCents))+card('Pendiente al proveedor',cash(f.pendingToProviderCents))+'</div><div class="aw-controls">'+Object.entries(kindNames).map(([v,l])=>btn(l,'data-aw-kind="'+v+'" '+(v===k?'aria-pressed="true"':''))).join('')+'</div>'+
   wrap('Movimientos',rows.length?table(['Periodo','Concepto','Importe','En este corte','Estado','Pago y método',''],rows):'<p>No hay movimientos registrados en el periodo.</p>')+
   '<form class="card aw-card aw-edit" data-aw-form><h2>'+hc(e?'Corregir movimiento':'Nuevo movimiento')+'</h2><div class="aw-controls">'+
   (isC?'<label>Colaborador'+select('participant',e?.participant_key||s.fundParticipant,roster(s).filter(x=>x[0]!==actorKey))+'</label>':'')+
   field('start',isC?'Fecha de aportación':'Inicio del servicio',e?.coverage_start||s.from,'date','required')+
   (isC?'':field('end','Fin del servicio',e?.coverage_end||s.to,'date','required')+'<label>Frecuencia'+select('frequency',e?.frequency,[['weekly','Semanal'],['monthly','Mensual'],['once','Única']])+'</label>')+
   field('amount','Importe MXN',e?Number(e.cents)/100:'','text','required inputmode="decimal"')+
   '<label>Estado del pago'+select('state',e?.payment_state,[['pending','Pendiente'],['paid','Recibido / pagado']])+'</label>'+
   field('paid','Fecha de pago',e?.payment_date,'date')+'<label>Método'+select('method',e?.payment_method,[['','Sin confirmar'],['cash','Efectivo'],['transfer','Transferencia']])+'</label>'+
   field('reference','Referencia',e?.reference,'text','maxlength="200"')+field('note','Observaciones',e?.note,'text','maxlength="500"')+'</div>'+
   (isC?'':'<details '+(parts.length?'open':'')+'><summary>Repartir entre asesores</summary><p>Deja en blanco a quien no participa. Lo que el equipo ya pagó al proveedor no liquida por sí mismo las partes internas.</p>'+split+
      btn('Dividir el importe entre los seleccionados','data-aw-equal')+'<p>Para seleccionar, escribe primero un importe provisional en las filas que participan.</p></details>')+
   (e?btn('Cancelar corrección','data-aw-new'):'')+'<button class="btn btn-primary" type="submit">Guardar movimiento</button></form>';
 }
 function render(){
  const s=st;if(!stable(s))return '<p>Rendimiento publicitario no disponible para esta cuenta.</p>';
  if(s.status==='denied')return '<p>Esta cuenta no tiene acceso a Rendimiento publicitario.</p>';
  const owner=s.role==='tech_admin'&&s.owners.length?'<label>Vista · Asesor '+select('owner',s.target,s.owners.map(x=>[x,providers.ownerName?.(x)||'Asesor autorizado']))+'</label>':'';
  const nav='<nav class="aw-controls" aria-label="Rendimiento publicitario">'+[...names,'Configuración'].map(n=>btn(n,'data-aw-tab="'+hc(n)+'" aria-pressed="'+(s.tab===n)+'"',s.tab===n?'btn-primary':'')).join('')+'</nav>';
  const title='<h1>Rendimiento publicitario</h1>';
  if(s.tab==='Configuración'&&s.owners.includes(s.target))
   return '<section data-aw-current class="aw-shell"><div class="aw-controls">'+title+owner+'</div>'+nav+
    '<div data-cya-meta-settings-host data-advisor-id="'+hc(s.target)+'" data-advisor-label="'+hc(providers.ownerName?.(s.target)||'Asesor responsable')+'"></div></section>';
  if(s.status!=='ready')return '<section data-aw-current class="aw-shell"><div class="aw-controls">'+title+owner+'</div>'+nav+'<p role="status">'+
   (s.status==='no_campaign'?'Aún no hay una campaña asignada. Puedes preparar la conexión en Configuración.':s.status==='error'?'No fue posible cargar los datos privados del reporte. Puedes abrir Configuración.':'Cargando datos privados…')+'</p></section>';
  const f=calc(s),m=metrics(s,f),c=current(s);
  const main=s.tab==='Resumen'?cuts(s,m):s.tab==='Rentabilidad'?finances(s,f):s.tab==='Comparativas'?compare(s,m):funding(s,f);
  const stamp=s.facts.verified_at&&new Date(s.facts.verified_at);
  const crmStamp=s.facts.crm_verified_at&&new Date(s.facts.crm_verified_at), dateTime=d=>hc(d.toLocaleString('es-MX',{timeZone:'America/Mexico_City'}));
  const refreshLabel=s.saved?'':(stamp&&Number.isFinite(+stamp)?'<p>Corte de fuentes publicitarias: '+dateTime(stamp)+'</p>':'')+
   (crmStamp&&Number.isFinite(+crmStamp)?'<p>Estados y comisiones del CRM consultados: '+dateTime(crmStamp)+'</p>':'');
  return '<section data-aw-current class="aw-shell">'+
   '<header class="aw-print"><img src="/assets/brand/cya-logo-light.jpg" alt="Casillas &amp; Asociados"><strong>'+hc(s.tab+' · '+c.label)+'</strong><span>'+hc((s.saved?.period_from||s.from)+' a '+(s.saved?.period_to||s.to))+'</span></header>'+
   '<div class="aw-controls"><h1>Rendimiento publicitario</h1>'+btn('Actualizar datos','data-aw-refresh')+btn('Exportar PDF','data-aw-print')+'</div>'+
   nav+
   '<div class="aw-controls">'+owner+'<label>Campaña '+select('campaign',s.campaign,s.campaigns.map(x=>[x.key,x.label]))+'</label>'+
   field('from','Desde',s.from,'date')+field('to','Hasta',s.to,'date')+'</div>'+
   (s.msg?'<p role="status">'+hc(s.msg)+'</p>':'')+refreshLabel+main+'</section>';
 }
 async function saveMove(form,s){
  const ver=serial;if(s.saving)return;
  const formBag=new root.FormData(form), x=k=>String(formBag.get(k)||'').trim();
  const amount=formMoney(x('amount')), paid=x('state')==='paid', isC=s.mode==='contribution', shares=[];
  if(!amount||!x('start')||paid&&!x('paid')||!isC&&(!x('end')||x('end')<x('start'))||isC&&!x('participant')){s.msg='Verifica los importes, el participante y las fechas.';repaint();return;}
  for(const input of form.querySelectorAll('[data-participant]')){
   if(!input.value.trim())continue;const cents=formMoney(input.value);
   if(cents===null){s.msg='Una parte del reparto no es válida.';repaint();return;}
   shares.push({participant:input.dataset.participant,cents,status:input.nextElementSibling.value});
  }
  if(shares.length&&shares.reduce((a,b)=>a+b.cents,0)!==amount){s.msg='Las partes tienen que sumar el importe del gasto.';repaint();return;}
  try{
   s.saving=true;
   await client(s).movement({campaign:s.campaign,kind:s.mode,id:s.editId||undefined,values:{participant_key:isC?x('participant'):null,cents:amount,coverage_start:x('start'),coverage_end:isC?x('start'):x('end'),frequency:isC?'once':x('frequency'),payment_state:x('state'),payment_date:paid?x('paid'):null,payment_method:x('method')||null,reference:x('reference')||null,note:x('note')||null,splits:shares}});
   if(!stable(s)||ver!==serial)return;
   s.msg='Movimiento guardado en el historial privado.';s.editId='';await refresh();
  }catch{if(stable(s)&&ver===serial){s.msg='No se confirmó el cambio.';repaint();}}finally{s.saving=false;}
 }
 function onEvent(e){
  const n=e.target.closest('[data-aw-current]'),s=st;if(!n||!stable(s))return;
  if(e.type==='toggle'&&e.target.matches('[data-aw-team]')){s.teamOpen=e.target.open;return;}
  const b=e.target.closest('button');
  if(e.type==='change'){
   if(e.target.name==='owner'){if(s.role!=='tech_admin'||!s.owners.includes(e.target.value))return;providers.selectOwner?.(e.target.value);return chooseOwner(e.target.value);}
   if(s.status!=='ready')return;
   if(e.target.name==='campaign')return chooseCampaign(e.target.value);
   if(['from','to'].includes(e.target.name)){
    const from=n.querySelector('[name="from"]').value,to=n.querySelector('[name="to"]').value,c=current(s);
    if(!from||!to||from>to||from<c.from||to>(c.to||now())){s.msg='Elige fechas dentro de la campaña.';repaint();return;}
    s.from=from;s.to=to;s.saved=null;return refresh();
   }
   if(e.target.name==='benchmark'){s.benchmark=e.target.value;return loadComparison(s);}
   if(['left','right','summaryAd','compareAdA','compareAdB','chartMetric'].includes(e.target.name)){s[e.target.name]=e.target.value;repaint();}
   return;
  }
  if(e.type==='click'&&b&&(names.includes(b.dataset.awTab)||b.dataset.awTab==='Configuración')){
   s.tab=b.dataset.awTab;s.saved=null;s.msg='';
   return s.tab==='Comparativas'&&s.status==='ready'&&s.comparison==='idle'?loadComparison(s):repaint();
  }
  if(s.status!=='ready'||s.tab==='Configuración')return;
  if(e.type==='submit'&&e.target.matches('[data-aw-form]')){e.preventDefault();return saveMove(e.target,s);}
  if(e.type!=='click'||!b)return;
  const d=b.dataset;
  if('awAssign'in d&&providers.assignProspect){
   const ver=serial,participant=d.participant;
   if(!roster(s).some(([id])=>id===participant))return;
   return providers.assignProspect({target:s.target,organizationId:s.org,campaign:s.campaign,from:s.from,to:s.to,participant,
    title:'Asignar a '+label(s,participant),assignedName:id=>label(s,id||actorKey),still:()=>stable(s)&&ver===serial}).then(ok=>{
      if(ok&&stable(s)&&ver===serial){s.msg='Asignación guardada en el expediente. Totales actualizados.';return refreshLive();}
   });
  }
  if('awAddFunding'in d){s.tab='Aportaciones y costos';s.mode='contribution';s.fundParticipant=d.participant||'';s.editId='';s.msg='';return repaint();}
  if('awPrint'in d){
   const ver=serial;
   return client(s).grant().then(g=>{
    if(stable(s)&&ver===serial){if(g?.reporting_enabled)print();else{s.status='denied';repaint();}}
   }).catch(()=>{if(stable(s)&&ver===serial){s.msg='No se pudo verificar el permiso para exportar.';repaint();}});
  }
  if('awRefresh'in d)return refresh();
  if(d.awKind&&kindNames[d.awKind]){s.editId='';s.mode=d.awKind;return repaint();}
  if(d.awEdit){const v=s.ledger.find(q=>q.id===d.awEdit);if(v){s.mode=v.entry_kind;s.editId=v.id;}return repaint();}
  if('awNew'in d){s.editId='';return repaint();}
  if('awEqual'in d){
   const form=b.closest('form'), amount=formMoney(form.elements.amount.value),p=[...form.querySelectorAll('[data-participant]')].filter(i=>i.value.trim());
   try{const split=model.exactSplit(amount,p.map(i=>i.dataset.participant));p.forEach((i,j)=>i.value=(split[j].cents/100).toFixed(2));}
   catch{root.alert?.('Selecciona al menos un asesor y captura el importe.');}return;
  }
  if(d.awSnapshot){s.saved=s.cuts.find(c=>c.id===d.awSnapshot);return repaint();}
  if('awLive'in d){s.saved=null;return repaint();}
  if('awSave'in d){
   const ver=serial;
   if(s.saved){s.msg='Este corte ya está guardado.';return repaint();}
   const f=calc(s),m=metrics(s,f);
   return client(s).saveCut({campaign:s.campaign,from:s.from,to:s.to,metrics:m}).then(()=>{
    if(stable(s)&&ver===serial){s.msg='Corte guardado.';return refresh();}
   }).catch(()=>{if(stable(s)&&ver===serial){s.msg='No se confirmó el guardado.';repaint();}});
  }
 }
 return {enter,render,clear,onEvent,refreshLive,
  hasSettings(){return stable(st)&&st.owners.includes(st.target);},
  openSettings(){if(!stable(st)||!st.owners.includes(st.target))return false;st.tab='Configuración';repaint();return true;},
  syncOwner(target){if(stable(st)&&st.role==='tech_admin'&&target!==st.target&&st.owners.includes(target))void chooseOwner(target);}
 };
}
const api={create,formMoney};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CyaAdvertisingWorkspaceUI=api;
})(typeof window==='object'?window:globalThis);
