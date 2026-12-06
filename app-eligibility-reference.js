/* Operational estimates. Never a balance, entitlement or client financial record. */
(function(w){
 'use strict';
 const transition='2026-12-18'; // 2027-02-01 minus 45 calendar days.
 const validDate=raw=>{
  const s=String(raw||'').slice(0,10),d=new Date(s+'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:'';
 };
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
 function reference(signedDate,asOf=today()){
  const date=validDate(signedDate)||validDate(asOf)||today(),next=date>=transition;
  return {date,period:next?'2027':'2026',amount:next?37193:35193,provisional:next,signed:Boolean(validDate(signedDate))};
 }
 function modeFor(saved,weeks,confirmed){
  if(saved.sinSaldoAforeConfirmado===true)return 'pending';
  if(confirmed)return ['aforemovil','afore'].includes(saved.fuenteRetiro)?saved.fuenteRetiro:'afore';
  if(saved.fuenteRetiro==='aforemovil'||saved.fuenteRetiro==='afore')return saved.fuenteRetiro;
  return Number(weeks)>=105?'reference':'pending';
 }
 function read(doc=w.document){
  const field=id=>doc.getElementById(id);
  const stage=w.CyaContractStage6,mode=field('lead-com-source')?.value;
  const pending=field('lead-com-pending')?.checked===true;
  const source=['afore','aforemovil'].includes(mode)?mode:null;
  const captured=!pending&&!!source&&field('lead-com-verificado')?.checked===true;
  const indicative=!pending&&mode==='reference'&&Number(field('lead-el-semanas')?.value)>=105;
  const raw=field('lead-com-retiro')?.value;
  const calc=stage?.calculate(raw,{verified:captured||indicative,
   manual:field('lead-com-honorarios')?.dataset.manual?field('lead-com-honorarios').value:null});
  return {pending,source,captured,indicative,calc,raw,input:stage?.cents(raw)??null};
 }
 w.CyaEligibilityReference={reference,modeFor,read};
})(window);
