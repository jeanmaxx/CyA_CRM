/* Stage 6: verified amounts, stable V1 issue labels and a non-issuing V2 preview. */
(function(w){
 'use strict';
 let configuredActor='',configuredTenant='',dialog=null;
 const actor=()=>typeof sesionActiva!=='undefined'?sesionActiva:null;
 const clear=()=>{configuredActor='';configuredTenant='';dialog?.remove();dialog=null;};
 function configure(slug){clear();configuredTenant=String(slug||'');configuredActor=String(actor()?.id||'');}
 const enabled=()=>configuredTenant==='casillas-asociados'&&Boolean(configuredActor)&&configuredActor===String(actor()?.id||'');
 const canPreview=()=>enabled()&&actor()?.rol==='tech_admin';
 const rate=0.30, capCents=1000000, minCents=1, maxCents=99999999999;
 const fees=Object.freeze({externalReview:5000,penaltyReview:4000});
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const mxn=n=>n===null?'Por confirmar':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n);
 function cents(raw,{zero=false}={}){
   if(raw==null||typeof raw==='boolean')return null;
   const s=String(raw).trim();
   if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(s))return null;
   const [a,b='']=s.split('.'),n=Number(a)*100+Number((b+'00').slice(0,2));
   return Number.isSafeInteger(n)&&n>=(zero?0:minCents)&&n<=maxCents?n:null;
 }
 function calculate(raw,{verified=false,manual=null,split={empresa:50,asesor:25,colaborador:25}}={}){
   const base=verified===true?cents(raw):null;
   if(base===null)return {ready:false,withdrawal:null,fee:null,net:null,distribution:null};
   const override=manual==null||String(manual).trim()===''?null:cents(manual,{zero:true});
   if(manual!=null&&String(manual).trim()!==''&&(override===null||override>base))return {ready:false,error:'Revisa los honorarios manuales: deben estar entre cero y el monto de retiro.'};
   const shares=['empresa','asesor','colaborador'].map(k=>cents(split[k],{zero:true}));
   if(shares.some(n=>n===null||n>10000)||shares.reduce((sum,n)=>sum+n,0)!==10000)
     return {ready:false,error:'Los tres porcentajes del reparto deben sumar 100%.'};
   const automaticFee=Math.min(capCents,Math.round(base*30/100)),amount=override??automaticFee;
   const advisor=Math.floor(amount*shares[1]/10000),collab=Math.floor(amount*shares[2]/10000);
   return {ready:true,withdrawal:base/100,fee:amount/100,automatic:automaticFee/100,net:(base-amount)/100,
     distribution:{empresa:(amount-advisor-collab)/100,asesor:advisor/100,colaborador:collab/100},manual:override!==null};
 }
 function confirmed(saved){
   const x=cents(saved?.retiroPorConfirmar??saved?.retiroEstimado);
   return saved?.retiroVerificado===true&&x!==null&&x===cents(saved?.retiroMontoVerificado);
 }
 function validIssue(value){return Number.isSafeInteger(value)&&value>0&&value<=999999;}
 function nextIssue(history){
   return (Array.isArray(history)?history:[]).reduce((max,h,i)=>Math.max(max,validIssue(h?.issueNumber)?h.issueNumber:i+1),0)+1;
 }
 function identityForNew(history){
   return enabled()?{documentVersion:'V1',issueNumber:nextIssue(history)}:{};
 }
 function historyLabel(entry,history){
   if(!enabled()||!entry)return '';
   const list=Array.isArray(history)?history:[],pos=list.findIndex(x=>x===entry||x?.id&&x.id===entry.id);
   const tagged=/^V[1-9][0-9]?$/.test(String(entry.documentVersion||''))?entry.documentVersion+' comercial':'';
   const plantilla=String(entry.templateVersion||'').match(/(?:^|-)v([0-9]{1,3})$/i)?.[1];
   const version=[tagged,plantilla?'Plantilla v'+plantilla:''].filter(Boolean).join(' · ')||'Contrato anterior';
   const n=validIssue(entry.issueNumber)?entry.issueNumber:pos>=0?pos+1:null;
   return n===null?version:version+' · Emisión '+String(n).padStart(3,'0');
 }
 function previewButton(){
   return canPreview()?'<div class="card" style="margin:0 0 12px;padding:12px"><strong>V2 · Borrador jurídico</strong> '+
     '<button type="button" class="btn" data-cya-v2-preview>Simular contrato porcentual</button><p class="section-sub" style="margin:6px 0 0">Solo para revisión. No emite documentos ni cambia expedientes.</p></div>':'';
 }
 function openPreview(){
   if(!canPreview()||dialog)return;
   const d=w.document.createElement('dialog');if(typeof d.showModal!=='function')return;
   dialog=d;d.className='card';d.style.cssText='width:min(720px,calc(100% - 24px));padding:18px;max-height:90vh;overflow:auto;background:var(--bg-card);color:var(--text-primary);border:1px solid var(--border)';
   d.setAttribute('aria-labelledby','cya-v2-title');
   const field=(name,label,value='',max=999999999.99)=>'<label class="form-group"><span class="form-label">'+esc(label)+'</span><input class="form-input" type="number" min="0" max="'+max+'" step="0.01" data-v2-'+name+' value="'+esc(value)+'"></label>';
   d.innerHTML='<h2 class="section-title" id="cya-v2-title">V2 · Honorarios porcentuales</h2>'+
     '<p class="section-sub"><strong>Borrador para revisión jurídica. No válido para firma.</strong> Usa importes ficticios, sin capturar datos personales.</p>'+
     '<div class="form-row">'+field('base','Importe de retiro del ejemplo')+field('manual','Honorarios manuales (opcional)')+'</div>'+
     '<div class="form-row">'+field('empresa','Empresa (%)',50,100)+field('asesor','Asesor (%)',25,100)+field('colaborador','Colaborador (%)',25,100)+'</div>'+
     '<div role="status" class="info-rows" data-v2-summary></div>'+
     '<h3 class="card-title">Puntos reservados para el licenciado</h3><p>Propuesta: hasta '+mxn(fees.externalReview)+' solo si existe incumplimiento y se requiere gestión externa, sujeto a aprobación. Penalización propuesta: '+mxn(fees.penaltyReview)+'. No se suman al neto, no se registran como deuda ni se incorporan al pagaré sin validación.</p>'+
     '<p>Para el pagaré se revisará un importe fijo determinado, separado de cualquier cargo eventual. El trámite oficial ante la AFORE es gratuito; los honorarios corresponden a la asesoría privada.</p>'+
     '<button class="btn" type="button" data-v2-close>Cerrar borrador</button>';
   const close=()=>{d.remove();if(dialog===d)dialog=null;};
   d.querySelector('[data-v2-close]').onclick=close;d.addEventListener('cancel',e=>{e.preventDefault();close();});
   const read=k=>d.querySelector('[data-v2-'+k+']').value;
   const render=()=>{
     const result=calculate(read('base'),{verified:true,manual:read('manual'),
       split:{empresa:read('empresa'),asesor:read('asesor'),colaborador:read('colaborador')}});
     const body=d.querySelector('[data-v2-summary]');
     body.replaceChildren();
     const p=w.document.createElement('p');
     p.textContent=result.error||(!result.ready?'Por confirmar. Ingresa un importe de ejemplo para calcular; no hay una cifra predeterminada.':
       'Honorarios: '+mxn(result.fee)+' · Neto de retiro estimado: '+mxn(result.net)+
       ' · Empresa: '+mxn(result.distribution.empresa)+' · Asesor: '+mxn(result.distribution.asesor)+' · Colaborador: '+mxn(result.distribution.colaborador)+'.');
     body.append(p);
   };
   d.addEventListener('input',render);render();w.document.body.append(d);d.showModal();
 }
 w.document.addEventListener('click',e=>{if(e.target.closest?.('[data-cya-v2-preview]'))openPreview();});
 w.CyaContractStage6={configure,clear,enabled,canPreview,rate,cap:capCents/100,fees,cents,calculate,confirmed,nextIssue,identityForNew,historyLabel,previewButton,openPreview};
})(window);
