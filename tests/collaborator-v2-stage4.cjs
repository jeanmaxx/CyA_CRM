const fs=require('node:fs');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('runtime/colaboradores.html','utf8');
const js=fs.readFileSync('colaborador/portal-v2-stage4.js','utf8');
const css=fs.readFileSync('colaborador/portal-v2-stage4.css','utf8');
const backend=fs.readFileSync('supabase/functions/collaborator-portal/index.ts','utf8');
for(const name of ['Cliente dado de alta','App AforeMóvil instalada','Revisión de cuenta bancaria nivel 4','Crear cita en AFORE','Expediente AFORE actualizado','Solicitud en aplicación','Recepción de depósito','Pago de honorarios'])
 assert.ok(js.includes(name),'Missing activity: '+name);
assert.match(html,/<script\b[^>]*\bsrc="\/colaborador\/portal-v2-stage4\.js\?v=[\w.-]+"[^>]*>/);
assert.match(html,/portal-v2-stage4\.css\?v=20261112-mx/);
assert.match(css,/position:sticky/);
assert.match(backend,/action==='complete_activity'/);
assert.match(backend,/!\['contrato','firmas','alta','app','banco','cita','documentos','expediente','solicitud','deposito','honorarios'\]\.includes\(key\)/);
assert.match(backend,/\.eq\('advisor_id',collaborator\.advisor_id\)/);
assert.match(backend,/\.eq\('updated_at',expected\)/);
assert.match(backend,/verifier==='jorge_casillas'/);
assert.match(backend,/verifier==='fernanda_massiel'/);
assert.match(backend,/verifier==='advisor'/);
assert.match(backend,/portalVerificaciones/);
assert.doesNotMatch(backend,/patch\.estadoPago\s*=/);
assert.match(js,/¿Quién verificó el pago\?/);
assert.match(js,/Notas \(opcional\)/);
assert.ok(js.includes("if((complete||key==='honorarios'&&c.activities?.honorarios?.verifiedExternally)&&!['banco','cita'].includes(key))"));
const dom=new JSDOM('<div id="page-content"></div>',{url:'https://example.test',runScripts:'outside-only'});
const w=dom.window;
w.state={page:'clientes',bootstrap:{clients:[{id:'a',name:'Cliente Prueba',curp:'CURP',serviceId:'retiro_desempleo',stage:'solicitud_realizada',progress:{done:{}},appointment:{},activities:{},aforeMovil:'si'},{id:'b',name:'Otro Servicio',serviceId:'asesoria_pension',stage:'dado_alta'}]}};
w.esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
w.navigate=()=>{};
w.portalAction=async()=>{throw Error('No calls expected');};
w.refreshDashboardOnly=async()=>{};
w.toast=()=>{};
w.eval(js);
w.navigate('clientes');
const table=w.document.querySelector('.ca-v2-table');
assert.ok(table);
assert.equal(table.querySelectorAll('thead th').length,13);
assert.equal(table.querySelectorAll('thead th')[1].textContent,'Contrato');
assert.equal(table.querySelectorAll('thead th')[2].textContent,'Firmas');
assert.equal(table.querySelectorAll('thead th')[3].textContent,'Firmado');
assert.equal(table.querySelectorAll('tbody tr').length,2);
assert.ok(table.querySelector('tbody tr:first-child .ca-v2-step.is-done'));
assert.equal(table.querySelectorAll('tbody tr:last-child .ca-v2-step').length,0,'Other services must not offer AFORE actions');
w.caV2OpenActivity('a','deposito');
assert.ok(w.document.getElementById('ca-v2-activity-form'));
assert.ok(w.document.getElementById('ca-v2-verifier'));
assert.equal(w.document.getElementById('ca-v2-verifier').options.length,4);
assert.ok(w.document.getElementById('ca-v2-verification-notes'));
w.caV2OpenActivity('a','honorarios');
assert.ok(w.document.getElementById('ca-v2-verifier'));
assert.equal(w.document.getElementById('ca-v2-verifier').options[2].textContent,'Jorge Casillas');
assert.equal(w.document.getElementById('ca-v2-verifier').options[3].textContent,'Fernanda Massiel');
w.caV2OpenActivity('a','app');
assert.match(w.document.getElementById('ca-v2-activity-content').textContent,/Actividad completada/);
w.caV2OpenActivity('a','banco');
assert.ok(w.document.getElementById('ca-v2-activity-form'));

const pendingWithDate={id:'pending-request',name:'Solicitud de prueba',serviceId:'retiro_desempleo',
 stage:'afore_actualizada',requestDate:'2026-12-22',activities:{}};
const cases=[
 [pendingWithDate,false,'A date from an older response is not a completed request'],
 [{...pendingWithDate,requestCompleted:false},false,'Planned/manual date'],
 [{...pendingWithDate,requestCompleted:true},true,'Real confirmed date without legacy stage advancement'],
 [{...pendingWithDate,activities:{solicitud:{done:true}}},true,'Canonical completion in older response'],
 [{...pendingWithDate,stage:'solicitud_realizada'},true,'Confirmed legacy stage'],
 [{...pendingWithDate,stage:'deposito_recibido'},true,'Later legacy stage'],
 [{...pendingWithDate,stage:'solicitud_rechazada'},false,'Rejection is not inferred as complete'],
];
for(const [fixture,expected,reason] of cases)
 assert.equal(w.caV2ActivityCompleted(fixture,'solicitud'),expected,reason);
w.caV2Dates={toMX:value=>value,bind:()=>{}};
w.state.bootstrap.clients.push(pendingWithDate);
w.navigate('clientes');
const requestControl=w.document.querySelector('button[aria-label^="Solicitud en aplicación de Solicitud de prueba:"]');
assert.equal(requestControl.textContent,'○');
assert.equal(requestControl.classList.contains('is-done'),false);
w.caV2OpenActivity(pendingWithDate.id,'solicitud');
assert.equal(w.document.getElementById('ca-v2-date').value,'','The form must not present an estimated date as the real date');
const edgeRequest=backend.match(/function requestCompleted\(stage:string,p:any\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(edgeRequest);
const computeRequest=new Function(edgeRequest.replace('stage:string,p:any','stage,p')+';return requestCompleted;')();
assert.equal(computeRequest('afore_actualizada',{fechaSolicitudManual:'2026-12-22'}),false);
assert.equal(computeRequest('afore_actualizada',{fechaSolicitudRealizada:'2026-12-22'}),true);
assert.equal(computeRequest('afore_actualizada',{etapasOperativasV2:{solicitud:{done:true}}}),true);
assert.equal(computeRequest('afore_actualizada',{portalActividades:{solicitud:{done:true}}}),true);
assert.equal(computeRequest('solicitud_rechazada',{}),false);
assert.equal(computeRequest('concluido',{}),true);
assert.match(backend,/9:requestCompleted\(stage,p\)/);
assert.match(backend,/requestCompleted:serviceId==='retiro_desempleo'&&requestCompleted\(row.stage,p\)/);

dom.window.close();
console.log('PASS: table, service isolation, official completed states, external verifier choices, financial state separation and form UI.');
