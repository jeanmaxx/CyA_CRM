const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const code=fs.readFileSync('app-prospect-share-eligibility.js','utf8');
const css=fs.readFileSync('app-prospect-share-eligibility.css','utf8');
assert(css.includes('grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)'),'Compact desktop popup is two columns');
assert(code.includes("BRAND_LOGO_URL='/assets/brand/cya-logo-dark.svg'"),'Use original C&A institutional logo asset');
assert(code.includes('ctx.drawImage(logo'),'PNG must contain the actual C&A logo');
assert(code.includes('CASILLAS & ASOCIADOS · CONSULTORÍA'),'Institutional title on exported PNG');
assert(code.includes('NETO ESTIMADO A RECIBIR'),'Commercial headline exists');
assert(!code.includes("['Máximo de referencia',money(d.maximum)]"),'Do not repeat maximum reference');
assert(css.includes('.cya-share-featured'),'Preview has two featured financial metrics');

const mk=(id,value)=>'<input id="'+id+'" value="'+value+'">';
const dom=new JSDOM('<div class="modal-overlay open" id="modal-lead">'+
 mk('lead-nombre','LEOBARDO NIETO CERVANTES')+mk('lead-servicio','retiro_desempleo')+
 mk('lead-colaborador','col1')+mk('lead-tel','4425550101')+mk('lead-com-empresa','PARTENZA SA DE CV')+
 mk('lead-com-sbc','160.98')+mk('lead-com-retiro','35193')+
 mk('lead-com-periodo','2026')+mk('lead-com-source','aforemovil')+'<input id="lead-com-verificado" type="checkbox" checked>'+mk('lead-el-semanas','164')+
 mk('lead-el-cotiza','No')+mk('lead-el-retiro','No')+'</div>',{
 url:'https://crm.example.invalid/',runScripts:'outside-only'
});
const w=dom.window,d=w.document;
w.editingLeadId='l1';
w.store={leads:[{id:'l1',nombre:'LEOBARDO NIETO CERVANTES',colaboradorId:'col1'}],
 colaboradores:[{id:'col1',nombre:'Colaborador de prueba',telefono:'4421234567'}]};
w.cyaMetaQualification=()=>({tone:'green'});
let url='',opens=0;
w.open=(u)=>{opens++;url=u;return {opener:w}};
w.eval(fs.readFileSync('app-contract-stage6.js','utf8'));
w.eval(fs.readFileSync('app-eligibility-reference.js','utf8'));
w.eval(code);
const share=w.__cyaShareEligibility;
assert(share);
const info=share.snapshot();
assert.equal(info.reference,4829.4);
assert.equal(info.fee,10000);
assert.equal(info.net,25193);
assert.equal(info.ratio.toFixed(2),'5.22');
assert.equal(info.phone,'524421234567');
assert.equal(info.clientPhone,'524425550101');
share.open();
assert.equal(d.getElementById('cya-share-eligibility-dialog').hidden,false);
assert.equal(d.getElementById('cya-share-person').textContent,'LEOBARDO NIETO CERVANTES');
assert.match(d.getElementById('cya-share-ratio').textContent,/5.22 veces/);
assert.equal(d.getElementById('cya-share-net').textContent,'$25,193.00','Net estimated highlighted in share preview');
assert.equal(d.getElementById('cya-share-finance-stats').children.length,2,'Only withdrawal and fees remain as secondary values');
assert(d.querySelector('.cya-share-brand-logo').getAttribute('src').includes('cya-logo-dark.svg'));

assert.equal(d.getElementById('cya-share-recipient-kind').value,'cliente');
assert.equal(d.getElementById('cya-share-phone').value,'524425550101');
assert.match(d.getElementById('cya-share-text').value,/¡Hola, Leobardo!/);
assert.match(d.getElementById('cya-share-text').value,/5.22 veces/);
const select=d.getElementById('cya-share-recipient-kind');
select.value='colaborador';select.dispatchEvent(new w.Event('change',{bubbles:true}));
assert.equal(d.getElementById('cya-share-phone').value,'524421234567');
assert.match(d.getElementById('cya-share-text').value,/tu cliente/);
assert(!d.getElementById('cya-share-text').value.includes('5.22 veces más'),'Comparison must not overpromise');
d.getElementById('cya-share-text').value='Texto personalizado';
d.getElementById('cya-share-whatsapp').click();
assert.equal(opens,1);
assert(url.startsWith('https://wa.me/524421234567?text='));
assert.equal(decodeURIComponent(url.split('?text=')[1]),'Texto personalizado');
d.getElementById('cya-share-phone').value='123';
d.getElementById('cya-share-whatsapp').click();
assert.equal(opens,1,'Invalid recipient never opens WhatsApp');
d.getElementById('cya-share-phone').value='';
d.getElementById('cya-share-whatsapp').click();
assert.equal(opens,2,'Without collaborator phone, allow WhatsApp recipient picker');
select.value='cliente';select.dispatchEvent(new w.Event('change',{bubbles:true}));
assert.equal(d.getElementById('cya-share-phone').value,'524425550101');
assert.match(d.getElementById('cya-share-text').value,/¡Hola, Leobardo!/);
d.getElementById('cya-share-whatsapp').click();
assert.equal(opens,3,'Cliente directly opens its registered phone');
assert(url.startsWith('https://wa.me/524425550101?text='));
select.value='colaborador';select.dispatchEvent(new w.Event('change',{bubbles:true}));
assert.equal(d.getElementById('cya-share-text').value,'Texto personalizado','Each recipient retains its edited message');
d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
assert.equal(d.getElementById('cya-share-eligibility-dialog').hidden,true);
assert.equal(d.getElementById('modal-lead').classList.contains('open'),true,'Closing share popup never closes parent dossier');
d.getElementById('lead-com-sbc').value='200';
share.open();
assert.equal(d.getElementById('cya-share-ratio').textContent,'4.20 veces','Popup reads current unsaved form, not stale storage');
assert.equal(d.getElementById('lead-com-sbc').value,'200','Share does not mutate source form');
share.close();
w.store.colaboradores[0].telefonoWhatsapp='4427654321';
share.open();
select.value='colaborador';select.dispatchEvent(new w.Event('change',{bubbles:true}));
assert.equal(d.getElementById('cya-share-phone').value,'524427654321','Canonical saved collaborator WhatsApp takes priority');
d.getElementById('cya-share-whatsapp').click();
assert(url.startsWith('https://wa.me/524427654321?text='),'Direct share uses collaborator WhatsApp stored in profile');

share.close();
const DateOriginal=w.Date;
w.Date=class extends DateOriginal{constructor(...args){super(...(args.length?args:['2026-12-21T23:00:00Z']));}};
w.CA_ORG_ID='ca000000-0000-4000-8000-000000000001';
w.store.leads[0].fechaCaptura='2026-10-01';
d.getElementById('lead-com-source').value='reference';
d.getElementById('lead-com-verificado').checked=false;
share.open();
assert.equal(share.snapshot().amount,37200);
assert.equal(d.getElementById('cya-share-net').textContent,'$27,200.00');
assert.match(d.getElementById('cya-share-text').value,/27,200/);
assert.equal(d.getElementById('lead-com-retiro').value,'35193','Preview never modifies the form');
share.close();
d.getElementById('lead-com-source').value='afore';
d.getElementById('lead-com-verificado').checked=true;
share.open();
assert.equal(share.snapshot().amount,35193,'Confirmed manually consulted amount remains intact');
assert.equal(d.getElementById('cya-share-net').textContent,'$25,193.00');
assert.equal(opens,4,'Neither refreshed preview sends WhatsApp');
// Simulate the same data URL produced by the real canvas, and the APK's
// existing native bridge. No prospect data is saved or sent.
(async()=>{
 const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2S8AAAAASUVORK5CYII=';
 w.Image=class {constructor(){this.naturalWidth=170;this.naturalHeight=126;this.complete=true}};
 const drawn=[];
 w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},fillText(t){drawn.push(t)},measureText(t){return {width:t.length*10}},drawImage(){}});
 w.HTMLCanvasElement.prototype.toDataURL=(type)=>{assert.equal(type,'image/png');return dataUrl};
 const downloads=[],nativeCalls=[];
 w.HTMLAnchorElement.prototype.click=function(){downloads.push({name:this.download,href:this.href})};
 const feedback=d.getElementById('cya-share-feedback');
 const button=d.getElementById('cya-share-png');
 const fileName='CYA_Elegibilidad_LEOBARDO_NIETO_CERVANTES.png';
 let saveResult={saved:true,location:'Downloads/CyA CRM/'+fileName};
 w.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'android',registerPlugin(name){
  assert.equal(name,'CyaMobile');
  return {saveBase64File:async args=>{nativeCalls.push(args);return saveResult}};
 }};
 await share.downloadPNG();
 assert.equal(nativeCalls.length,1);assert.equal(nativeCalls[0].mimeType,'image/png');
 assert.equal(nativeCalls[0].fileName,fileName);assert.equal(nativeCalls[0].dataUrl,dataUrl);
 assert.match(feedback.textContent,/Ficha PNG guardada en Downloads/);
 assert.equal(downloads.length,0,'Webview never tries DownloadManager with data URL');
 assert.equal(button.disabled,false);

 // The exact follow-up card branch from the reported screenshot.
 share.close();
 d.getElementById('lead-el-retiro').value='si';
 w.store.leads[0].elegibilidad={retiro5:'si',fechaRetiro:'2022-01-03'};
 w.store.leads[0].fechaUltimoRetiro='2022-01-03';
 w.store.leads[0].fechaRecontacto='2027-01-03';
 share.open();assert.equal(share.snapshot().pendingRetiro5,true);
 await share.downloadPNG();assert.equal(nativeCalls.length,2);
 assert(drawn.includes('PRÓXIMA FECHA DE REVISIÓN'),'Follow-up branch draws the review card');
 assert.equal(downloads.length,0);assert.match(feedback.textContent,/Ficha PNG guardada/);

 saveResult={saved:false};w.console.error=()=>{};
 await share.downloadPNG();assert.match(feedback.textContent,/No se pudo guardar/);
 assert.equal(downloads.length,0);assert.equal(button.disabled,false);
 saveResult={cancelled:true};
 await share.downloadPNG();assert.match(feedback.textContent,/cancelada/);
 assert.equal(downloads.length,0);
 w.Capacitor={isNativePlatform:()=>true,registerPlugin:()=>({})};
 await share.downloadPNG();assert.match(feedback.textContent,/Actualiza la APK/);
 assert.equal(downloads.length,0);

 delete w.Capacitor;
 await share.downloadPNG();assert.deepEqual(downloads,[{name:fileName,href:dataUrl}]);
 assert.match(feedback.textContent,/Descarga del PNG solicitada/);
 assert.equal(opens,4,'Export never sends WhatsApp or opens another window');
 dom.window.close();
 console.log('PASS eligibility and follow-up PNG native save, failure/cancel, and browser download');
})().catch(error=>{console.error(error);process.exitCode=1});
console.log('PASS sharing eligibility snapshot, 30% fee cap, net, editable message, collaborator WhatsApp and parent close isolation');