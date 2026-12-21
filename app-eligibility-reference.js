/* Operational estimates. Never a balance, entitlement or client financial record. */
(function(w){
 'use strict';
 const transition='2026-12-18'; // 2027-02-01 minus 45 calendar days.
 const cyaOrg='ca000000-0000-4000-8000-000000000001';
 const isCya=()=>typeof CA_ORG_ID!=='undefined'&&CA_ORG_ID===cyaOrg;
 const validDate=raw=>{
  const s=String(raw||'').slice(0,10),d=new Date(s+'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:'';
 };
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
 function reference(signedDate,asOf=today()){
  const signed=validDate(signedDate),date=signed||validDate(asOf)||today(),next=date>=transition;
  // Only quotes for unsigned CyA prospects use the new operational figure.
  // Previously signed references and other organizations retain their original schedule.
  return {date,period:next?'2027':'2026',amount:next?(!signed&&isCya()?37200:37193):35193,provisional:next,signed:Boolean(signed)};
 }
 function eligibility(lead,doc=w.document){
  const field=id=>doc.getElementById(id);
  const get=(id,key)=>String(field(id)?.value??lead?.elegibilidad?.[key]??'').trim();
  const weeks=get('lead-el-semanas','semanas'),imss=get('lead-el-cotiza','cotizaImss').toLowerCase();
  const previous=get('lead-el-retiro','retiro5').toLowerCase();
  const rawDate=get('lead-el-fecha-retiro','fechaRetiro');
  const date=validDate(rawDate)||(typeof fechaMXaISO==='function'?fechaMXaISO(rawDate):'')||'';
  const known=weeks!==''&&Number.isInteger(Number(weeks))&&Number(weeks)>=0;
  const under=known&&Number(weeks)<105;
  const q=lead?w.cyaMetaQualification?.(lead):null;
  const init=typeof evaluarCriteriosIniciales==='function'?evaluarCriteriosIniciales('retiro_desempleo',
    {semanas:weeks,cotizaImss:imss,retiro5:previous,fechaRetiro:date}):null;
  if(imss==='si'||init?.alertas?.some(a=>a.tono==='rojo')||
    (q?.tone==='red'&&q.reason!=='Cotización declarada insuficiente')||lead?.causaArchivo==='Retiro por desempleo reciente')
   return 'red';
  const favorable=imss==='no'&&(init?.cumple===true||previous==='no'&&!date||typeof evaluarCriteriosIniciales==='function'&&under&&
    evaluarCriteriosIniciales('retiro_desempleo',{semanas:'105',cotizaImss:imss,retiro5:previous,fechaRetiro:date}).cumple);
  if(under&&(favorable||q?.needsBalanceReview&&imss!=='si'&&previous!=='si'))return 'yellow';
  if(!under&&previous!=='si'&&(
      init?.cumple===true||known&&favorable||q?.tone==='green'&&!q.needsBalanceReview||
      known&&lead?.estado==='aprobado'))return 'green';
  if(!under&&init?.cumple===true)return 'green';
  return 'neutral';
 }
 function modeFor(saved,tone,confirmed){
  if(saved.sinSaldoAforeConfirmado===true)return 'pending';
  if(confirmed)return ['aforemovil','afore'].includes(saved.fuenteRetiro)?saved.fuenteRetiro:'afore';
  if(saved.fuenteRetiro==='aforemovil'||saved.fuenteRetiro==='afore')return saved.fuenteRetiro;
  return tone==='green'?'reference':'afore';
 }
 function breakdown(doc=w.document){
  const stage=w.CyaContractStage6;
  const part=id=>stage?.cents(doc.getElementById(id)?.value,{zero:true})??null;
  const savings=part('lead-com-afore-retiro'),social=part('lead-com-afore-csv');
  const candidate=savings===null||social===null?null:(savings+social)/100;
  return {savings,social,total:stage?.cents(candidate)??null};
 }
 function comparison(commercial,reference){
  const estimate=commercial?.calc;
  const referenceCents=Math.round(reference*100);
  if(!estimate?.ready||!Number.isFinite(referenceCents)||referenceCents<=0)return null;
  const withdrawalCents=Math.round(estimate.withdrawal*100);
  if((commercial.captured||commercial.derived)&&withdrawalCents>0&&withdrawalCents<referenceCents){
   const value=estimate.net/estimate.withdrawal;
   return {kind:'share',value,label:'NETO DEL RETIRO ESTIMADO',
    text:new Intl.NumberFormat('es-MX',{style:'percent',maximumFractionDigits:2}).format(value),
    basis:'Del retiro estimado, después de honorarios.'};
  }
  const value=estimate.net/(referenceCents/100);
  return {kind:'salary',value,label:'COMPARACIÓN NETA',text:value.toFixed(2)+' veces',
   basis:'Frente a la referencia de 30 días del SBC.'};
 }
 function read(doc=w.document,lead){
  const field=id=>doc.getElementById(id);
  const stage=w.CyaContractStage6,mode=field('lead-com-source')?.value;
  const pending=field('lead-com-pending')?.checked===true;
  const source=['afore','aforemovil'].includes(mode)?mode:null;
  const tone=eligibility(lead,doc);
  const amount=field('lead-com-retiro'),parts=breakdown(doc);
  const fromBreakdown=source==='aforemovil'&&amount?.dataset.breakdown==='1';
  const using=!pending&&tone!=='red'&&field('lead-com-verificado')?.checked===true;
  const captured=using&&!!source&&!fromBreakdown;
  const derived=using&&fromBreakdown&&parts.total!==null;
  const indicative=!pending&&mode==='reference'&&tone==='green';
  const raw=indicative&&isCya()?String(reference(lead?.fechaFirmaContrato||lead?.fechaFirma).amount):
   fromBreakdown?(parts.total===null?'':String(parts.total/100)):amount?.value;
  const calc=stage?.calculate(raw,{verified:captured||indicative||derived,
   manual:field('lead-com-honorarios')?.dataset.manual?field('lead-com-honorarios').value:null});
  return {pending,source,captured,indicative,derived,fromBreakdown,parts,tone,calc,raw,input:stage?.cents(raw)??null};
 }
 w.CyaEligibilityReference={reference,eligibility,modeFor,breakdown,comparison,read};
})(window);
