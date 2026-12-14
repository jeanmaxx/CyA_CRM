'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const code=f=>fs.readFileSync(f,'utf8');
const mk=(id,value)=>'<input id="'+id+'" value="'+value+'">';
const dom=new JSDOM('<div id="modal-lead" class="open">'+mk('lead-servicio','retiro_desempleo')+
 mk('lead-nombre','Ejemplo de prueba')+mk('lead-tel','4425550101')+mk('lead-com-retiro','35193')+
 mk('lead-com-afore-retiro','')+mk('lead-com-afore-csv','')+mk('lead-com-source','aforemovil')+mk('lead-el-cotiza','no')+mk('lead-el-semanas','54')+mk('lead-com-honorarios','9999')+mk('lead-com-sbc','200')+mk('lead-el-retiro','no')+
 '<input id="lead-com-verificado" type="checkbox"></div>',{url:'https://crm.example.invalid',runScripts:'outside-only'});
const w=dom.window,d=w.document;
async function tests(){
 let tone='green', opens=0, writes=0;
 Object.assign(w,{sesionActiva:{id:'tech',rol:'tech_admin'},editingLeadId:'p1',
   store:{leads:[{id:'p1',nombre:'Ejemplo de prueba'}],clientes:[]},
   supabaseClient:{rpc:()=>{writes++;throw Error('Draft must not write');}},
   open:()=>{opens++;return {}},cyaMetaQualification:()=>({tone})});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.eval(code('app-contract-stage6.js'));w.eval(code('app-eligibility-reference.js'));w.eval(code('app-prospect-share-eligibility.js'));
 const m=w.CyaContractStage6, share=w.__cyaShareEligibility;
 const plain=x=>JSON.parse(JSON.stringify(x));
 assert.equal(m.enabled(),false);
 m.configure('otro-inquilino');assert.equal(m.previewButton(),'');
 m.configure('casillas-asociados');assert.equal(m.enabled(),true);
 assert.equal(m.calculate('',{verified:true}).ready,false);
 assert.equal(m.calculate('35193',{verified:false}).fee,null);
 const examples=m.calculate('24000.00',{verified:true});
 assert.deepEqual(plain(examples.distribution),{empresa:3600,asesor:1800,colaborador:1800});
 assert.equal(examples.fee,7200);assert.equal(examples.net,16800);
 assert.equal(m.calculate('33333.32',{verified:true}).fee,10000);
 assert.equal(m.calculate('35193',{verified:true}).fee,10000);
 assert.equal(m.calculate('35193',{verified:true,manual:'8100'}).fee,8100);
 assert.equal(m.calculate('35193',{verified:true,manual:'0'}).fee,0);
 assert.equal(m.calculate('35193',{verified:true,manual:'36000'}).ready,false);
 assert.equal(m.calculate('35193',{verified:true,split:{empresa:50,asesor:25,colaborador:26}}).ready,false);
 assert.equal(m.confirmed({retiroEstimado:35193}),false);
 assert.equal(m.confirmed({retiroPorConfirmar:35193,retiroVerificado:true,retiroMontoVerificado:36000}),false);
 assert.equal(m.confirmed({retiroPorConfirmar:35193,retiroVerificado:true,retiroMontoVerificado:35193}),true);
 const previous=[{id:'a',templateVersion:'legacy-v3',htmlSnapshot:'immutable'},{id:'b',issueNumber:4,documentVersion:'V1'}];
 const previousBytes=JSON.stringify(previous);
 assert.equal(m.historyLabel(previous[0],previous),'Plantilla v3 · Emisión 001');
 assert.equal(m.historyLabel(previous[1],previous),'V1 comercial · Emisión 004');
 assert.deepEqual(plain(m.identityForNew(previous)),{documentVersion:'V1',issueNumber:5});
 assert.equal(JSON.stringify(previous),previousBytes);
 d.body.insertAdjacentHTML('beforeend',m.previewButton());d.querySelector('[data-cya-v2-preview]').click();
 const preview=d.querySelector('dialog');
 assert.match(preview.textContent,/No válido para firma/);
 assert.match(preview.querySelector('[data-v2-summary]').textContent,/Por confirmar/);
 const base=preview.querySelector('[data-v2-base]');
 base.value='24000';base.dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.match(preview.querySelector('[data-v2-summary]').textContent,/7,200/);
 assert.doesNotMatch(preview.querySelector('[data-v2-summary]').textContent,/5,000|4,000|12,200/);
 preview.querySelector('[data-v2-close]').click();
 assert.equal(writes,0);
 assert.equal(share.snapshot().amount,null,'An estimate prefilled by earlier code is not a verified amount');
 share.open();
 assert.equal(d.querySelector('#cya-share-verified-finances').hidden,true);
 assert.equal(d.querySelector('#cya-share-status').textContent,'Elegible para continuar');
 assert.match(d.querySelector('#cya-share-text').value,/verificaremos con tu AFORE cuánto puedes retirar/);
 assert.doesNotMatch(d.querySelector('#cya-share-text').value,/35,193|9,999|25,193/);
 const rendered=[];
 class InstantLogo{constructor(){this.naturalWidth=300;this.naturalHeight=150;this.complete=true;}set src(_url){this.onload?.();}}
 w.Image=InstantLogo;
 w.HTMLCanvasElement.prototype.getContext=()=>({
   fillRect(){},drawImage(){},fillText(text){rendered.push(text);},measureText(text){return {width:String(text).length*10};}
 });
 w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/png;base64,fake';
 w.HTMLAnchorElement.prototype.click=function(){};
 await share.downloadPNG();
 assert(rendered.some(s=>s.includes('MONTO POR CONFIRMAR')));
 assert(rendered.includes('30%'));
 assert(rendered.some(s=>s.includes('firma del contrato')));
 assert.equal(d.querySelector('#cya-share-condition-next').hidden,false);
 assert(!rendered.some(s=>/35,193|9,999|25,193/.test(s)),'Shared PNG never prints estimated amounts in a conditional case');
 assert.equal(opens,0,'Preview and PNG never open WhatsApp automatically');
 share.close();
 d.querySelector('#lead-com-verificado').checked=true;
 assert.equal(share.snapshot().fee,10000);
 assert.equal(share.snapshot().net,25193);
 d.getElementById('lead-com-retiro').dataset.breakdown='1';
 d.getElementById('lead-com-afore-retiro').value='3658.03';
 d.getElementById('lead-com-afore-csv').value='13317.08';
 assert.equal(share.snapshot().derived,true);
 assert.equal(share.snapshot().amount,16975.11);
 assert.equal(share.snapshot().net,11882.58);
 share.open();
 assert.match(d.querySelector('#cya-share-source').textContent,/desglose de AforeMóvil.*no monto garantizado/);
 assert.match(d.querySelector('#cya-share-text').value,/desglose de AforeMóvil/);
 assert.equal(d.querySelector('#cya-share-breakdown-title').textContent,'Así se integra tu estimado');
 assert.match(d.querySelector('#cya-share-breakdown-stats').textContent,/3,658.03.*13,317.08/);
 assert.match(d.querySelector('#cya-share-ratio').textContent,/veces/);
 share.close();
 d.getElementById('lead-com-sbc').value='334.35';
 d.getElementById('lead-com-afore-retiro').value='7791.23';
 d.getElementById('lead-com-afore-csv').value='1952.35';
 share.open();
 assert.equal(share.snapshot().comparison.kind,'share');
 assert.equal(share.snapshot().amount,9743.58);
 assert.equal(share.snapshot().net,6820.51);
 assert.equal(d.querySelector('#cya-share-ratio').textContent,'70%');
 assert.doesNotMatch(d.querySelector('#cya-share-work-stats').textContent,/10,030.50/);
 assert.match(d.querySelector('#cya-share-text').value,/70%.*del retiro estimado/);
 assert.doesNotMatch(d.querySelector('#cya-share-text').value,/30 días/);
 rendered.length=0;await share.downloadPNG();
 assert(rendered.includes('70%'));
 assert(rendered.includes('Así se integra tu estimado'));
 assert(rendered.includes('$7,791.23'));assert(rendered.includes('$1,952.35'));
 assert(!rendered.includes('$10,030.50'));
 share.close();
 delete d.getElementById('lead-com-retiro').dataset.breakdown;
 d.getElementById('lead-com-retiro').value='10030.50';
 share.open();
 assert.equal(share.snapshot().comparison.kind,'salary','Equality retains the usual comparison');
 assert.equal(d.querySelector('#cya-share-breakdown-title').textContent,'Desglose consultado en AforeMóvil');
 assert.match(d.querySelector('#cya-share-breakdown-stats').textContent,/7,791.23.*1,952.35/);
 share.close();
 d.getElementById('lead-com-afore-csv').value='';
 share.open();
 assert.equal(d.querySelector('#cya-share-breakdown').hidden,true,'Do not render a partial breakdown');
 share.close();
 tone='red';share.open();
 assert.equal(share.snapshot().amount,null);
 assert.match(d.querySelector('#cya-share-text').value,/respuestas proporcionadas/);
 share.close();
 tone='green';w.sesionActiva={id:'advisor',rol:'asesor'};m.configure('casillas-asociados');
 assert.equal(m.previewButton(),'');assert.equal(m.enabled(),true);
 const received=[];
 d.body.insertAdjacentHTML('beforeend',mk('fc-servicio','retiro_desempleo')+
 '<div id="test-client-elig"></div>');
 const form=()=>{d.querySelector('#test-client-elig').innerHTML='<input type="number" id="el-semanas">'+
   ['el-imss','el-retiro'].map(id=>'<select id="'+id+'"><option value=""></option><option value="si">Sí</option><option value="no">No</option></select>').join('')+
   '<input type="date" id="el-fecha">';};
 const core3=code('app-core-03.js'),pstart=core3.indexOf('function precargarPrevisionalDesdeProspecto('),pend=core3.indexOf('// Hook: cuando cambia el servicio',pstart);
 w.eval(core3.slice(pstart,pend));
 Object.assign(w,{CyaClientFinancialRecord:{enabled:()=>true,offerQuotation:q=>received.push(plain(q))},
  getVal:id=>d.getElementById(id)?.value||'',setVal:()=>{},closeModal:()=>{},openModalCliente:id=>{w.leadConversionPendienteId=id;},
  onServicioChange:form,checkElegibilidad:()=>{},stagesFor:()=>[{id:'generando_contrato'}],poblarSelectColaborador:()=>{}});
 const core6=code('app-core-06.js'),begin=core6.indexOf('function convertirLeadACliente(){'),end=core6.indexOf('function renderLeadElegibilidad',begin);
 w.eval(core6.slice(begin,end));
 w.store.leads[0].elegibilidad={semanas:80,cotizaImss:'',retiro5:''};
 const check=d.getElementById('lead-com-verificado'),amount=d.getElementById('lead-com-retiro'),fee=d.getElementById('lead-com-honorarios');
 check.checked=false;w.convertirLeadACliente();
 await new Promise(r=>w.setTimeout(r,120));
 assert.equal(received.length,0,'No copying an unverified amount to the client form');
 assert.equal(d.getElementById('el-semanas').value,'80');
 assert.equal(d.getElementById('el-imss').value,'');
 assert.equal(d.getElementById('el-retiro').value,'','Unknown is not a negative answer');
 w.leerElegibilidadActual=()=>({semanas:'106',cotizaImss:'no',retiro5:'si',fechaRetiro:'2021-10-05'});
 
 check.checked=true;amount.value='24000';fee.value='99999';fee.dataset.manual='1';w.convertirLeadACliente();
 await new Promise(r=>w.setTimeout(r,120));
 assert.equal(received.length,0,'No copying a verified basis with an invalid manual fee');
 assert.equal(d.getElementById('el-semanas').value,'106');
 assert.equal(d.getElementById('el-imss').value,'no');
 assert.equal(d.getElementById('el-retiro').value,'si');
 assert.equal(d.getElementById('el-fecha').value,'2021-10-05');
 assert.equal(w.store.leads[0].elegibilidad.porServicio.retiro_desempleo.cotizaImss,'no','Conversion snapshot carries live edits');
 d.getElementById('el-imss').value='si';
 w.precargarPrevisionalDesdeProspecto({cotizaImss:'no'});
 assert.equal(d.getElementById('el-imss').value,'si','Manual edits to the new client take precedence');
 
 delete fee.dataset.manual;w.convertirLeadACliente();
 await new Promise(r=>w.setTimeout(r,120));
 assert.deepEqual(received,[{retiroEstimado:24000,honorarios:7200}]);
 assert.equal(writes,0);
 console.log('PASS stage 6: verified basis, monetary caps and split, version labels, draft isolation, conditional card and messages');
}
tests().then(()=>w.close(),e=>{console.error(e);w.close();process.exitCode=1;});
