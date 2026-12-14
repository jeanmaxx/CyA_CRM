'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const code=f=>fs.readFileSync(f,'utf8');
const dom=new JSDOM(code('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''),{url:'https://crm.example.invalid/',runScripts:'dangerously',pretendToBeVisual:true});
const w=dom.window,d=w.document,run=s=>vm.runInContext(s,dom.getInternalVMContext());
const equal=(expected,expression)=>assert.deepEqual(JSON.parse(run('JSON.stringify('+expression+')')),expected);
const chartData=[];
w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLElement.prototype.scrollTo=function(){};w.scrollTo=()=>{};
w.Chart=function(canvas,opts){this.destroy=()=>{};if(canvas.id)chartData.push([canvas.id,opts.data.datasets[0].data.reduce((a,b)=>a+b,0)]);};
w.__cyaRecoveredCRMRefinementsInstalled=true;
async function test(){
 for(const f of ['01','02a','02b','03','04','05','06','07'])run(code('app-core-'+f+'.js').replace('\ninitResponsiveShell();','\n'));
 run(code('tests/fixtures.js').replace('__ROLE__','admin').replace("actualizarSidebarSesion();updateRolUI();navigate('clientes');",''));
 for(const f of ['app-workflow.js','app-prospect-workflow.js','app-contract-word.js','app-operations.js','app-personnel-workspace.js'])run(code(f));
 run(`
  const owner=sesionActiva.id, sibling='adviser2', noAccess='sin-acceso';
  store.asesores.push({id:sibling,nombre:'Otra asesora',rol:'asesor',activo:true});
  const client=(id,props={})=>({id,nombre:id,servicio:'retiro_desempleo',etapa:'generando_contrato',asesorId:owner,
    tipoOrigen:'directo',fechaRegistro:'2026-11-01',...props});
  const shared=client('compartido',{colaboradorId:'col',colPct:25,comision:800,
    estadoPago:'Pendiente',fechaRetiroEstimada:'2026-12-18',origenLeadId:'converted-by-link'});
  store.colaboradores=[{id:'col',asesorId:owner,nombre:'Apoyo de prueba',pctComision:25,activo:true}];
  store.clientes=[
    client('activo-sin-firma',{curp:'MISMO-DATO'}),
    client('cerrado',{archivado:true,estadoPago:'Cobrado',comision:1000,curp:'MISMO-DATO'}),
    client('inconcluso-con-cobro',{descartado:true,archivado:true,estadoPago:'Cobrado',comision:900}),
    client('devuelto',{devueltoAProspectos:true}),
    client('etapa-final-pendiente',{etapa:'honorarios_recibidos',comision:400,colPct:25,colaboradorId:'col',estadoPago:'Pendiente'}),
    shared,{...shared},
    client('otra-cartera',{asesorId:sibling,servicio:'asesoria_pension'}),
    client('sin-login',{asesorId:null,asesorComercialId:noAccess}),
  ];
  store.leads=[
    {id:'prospecto',asesorId:owner,estado:'semanas'},
    {id:'prospecto',asesorId:owner,estado:'semanas'},
    {id:'converted-by-link',asesorId:owner,estado:'aprobado'},
    {id:'linked-by-marker',asesorId:owner,estado:'archivado',causaArchivoId:'convertido_cliente'},
    {id:'other-lead',asesorId:sibling,estado:'aprobado'},
  ];
  vistaActual='director';
 `);
 const counts=[['total',8],['activos',5],['atendidos',1],['inconclusos',2]];
 const metrics=()=>counts.map(([label])=>[label,Number(d.querySelector('[data-count="'+label+'"]').textContent)]);
 run("navigate('dashboard');initCharts()");
 assert.deepEqual(metrics(),counts);
 assert.match(d.querySelector('#main-content').textContent,/1 expediente\(s\) en etapa final/);
 assert.match(d.querySelector('#main-content').textContent,/Prospectos \(no incluidos en clientes\)/);
 assert.deepEqual(chartData.slice(-2),[['chart-fuentes',8],['chart-servicios',8]]);
 equal(['activo-sin-firma','etapa-final-pendiente','compartido','otra-cartera','sin-login'],'cyaResumenCartera().activos.map(c=>c.id)');
 equal(['prospecto','other-lead'],'cyaProspectosSinConvertir().map(l=>l.id)');
 run("navigate('clientes')");
 assert.match(d.querySelector('[data-cya-totales-clientes]').textContent,/8 clientes · 5 activos · 1 atendidos · 2 inconclusos/);
 assert.match(d.querySelector('.clients-discarded-section').textContent,/devuelto/);
 assert.equal(d.querySelectorAll('#tbody-cl .cya-client-row').length,5);
 run("document.getElementById('search-cl').value='compartido';filtrarClientes()");
 assert.equal(d.querySelectorAll('#tbody-cl .cya-client-row').length,1);
 run("navigate('finanzas')");
 const finance=d.querySelector('#main-content');
 assert.match(finance.textContent,/Total cobrado\s*\$1,000/);
 assert.match(finance.textContent,/Próximas comisiones estimadas\s*\$600/);
 assert.match(finance.textContent,/1 expediente\(s\) inconcluso\(s\) con comisión marcada/);
 assert.match(finance.querySelector('.comision-mes-total').textContent,/\$600/);
 await new Promise(r=>setTimeout(r,90));
 run("navigate('asesores');");
 if(!d.querySelector('.cya-advisor-table'))run('cyaToggleAdvisorMetrics()');
 assert.match(d.querySelector('#main-content').textContent,/Atendidos/);
 assert.match(d.querySelector('#main-content').textContent,/Inconclusos/);
 const advisorConversion=run("metricasConversion({asesorId:owner})");
 assert.equal(advisorConversion.clientes,6);
 assert.equal(advisorConversion.prospectosPendientes,1);
 run("navigate('dashboard');cambiarVista('adviser2')");
 assert.equal(metrics()[0][1],1);
 run("cambiarVista('propia')");
 assert.equal(metrics()[0][1],6);
 run("sesionActiva={id:sibling,rol:'asesor',nombre:'Otra asesora'};cambiarVista('director')");
 assert.equal(metrics()[0][1],1,'Non-admin cannot see director scope');
 assert.equal(d.querySelector('#selector-vista'),null);
 console.log('PASS stage 4: same scoped counts, unique expedientes, consistent charts, financial projection and role isolation');
}
test().then(()=>dom.window.close(),e=>{console.error(e);dom.window.close();process.exitCode=1;});
