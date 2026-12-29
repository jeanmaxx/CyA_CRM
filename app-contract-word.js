/* Native Word template: every saved version includes its immutable DOCX and captured fields. */
const CONTRACT_TEMPLATE_VERSION='retiro-contrato-pagare-v3';
const CONTRACT_UNKNOWN_TEMPLATE_VERSION='retiro-contrato-pagare-sin-importe-v1';
const CONTRACT_CYA_ORG='ca000000-0000-4000-8000-000000000001';
const DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const WORD_NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
let wordContractCurrent=null;
let privateContractTemplate=null;
let privateContractUnknownTemplate=null;
function cyaContractUnknownAvailable(){
  return typeof CA_ORG_ID!=='undefined'&&CA_ORG_ID===CONTRACT_CYA_ORG&&
    privateContractUnknownTemplate?.organization_id===CA_ORG_ID&&
    privateContractUnknownTemplate?.active===true&&Boolean(privateContractUnknownTemplate.content_base64);
}
let wordGenerationBusy=false;
const renderContratosAnterior=renderContratos;
const generarContratoAnterior=generarContrato;
const imprimirContratoAnterior=imprimirContrato;
const guardarContratoAnterior=guardarContratoHistorial;
const verVersionContratoAnterior=verVersionContrato;
const onContratoClienteAnterior=onContratoClienteChange;
const onContratoServicioAnterior=onContratoServicioChange;
const actualizarFechaPagareAnterior=actualizarFechaPagare;

const CYA_CONTRACT_STANDARD=Object.freeze({withdrawal:35193,fee:10000,external:5000,noteMax:15000,pct:30});
// This is a contract-creation default, not the eligibility reference or the editable signing date.
const CYA_CONTRACT_DECEMBER=Object.freeze({since:'2026-12-18',withdrawal:37200,fee:10000,commission:4000,collaboratorPct:50});
function cyaContractDecemberRate(c,createdAt=new Date()){
  if(typeof CA_ORG_ID==='undefined'||CA_ORG_ID!=='ca000000-0000-4000-8000-000000000001'||
     c?.servicio!=='retiro_desempleo'||c.archivado||c.descartado||c.devueltoAProspectos)return null;
  // Do not seed figures on a previously issued or signed contract when reopened.
  if(c.contratoFirmado===true||c.fechaFirmaContrato||c.contratoGenerado||
     (Array.isArray(c.historialContratos)&&c.historialContratos.length))return null;
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(createdAt);
  return date>=CYA_CONTRACT_DECEMBER.since?CYA_CONTRACT_DECEMBER:null;
}
// Older automatic registrations may still carry November's standard amounts.
 // Offer the current standard only for an unissued first contract with no recorded
 // financial edit, verified quotation, or customized split. Never write on selection.
function cyaContractLegacyAutomaticRate(c,record,createdAt=new Date()){
  const rule=cyaContractDecemberRate(c,createdAt);
  if(!rule||!record||c.etapa!=='generando_contrato'||c.finanzasUnificadasV1||c.comisionManual!==false||
     c.tarifaComisionesVersion!=='2026-11'||c.contratoGenerado||c.contratoFirmado||
     record.cobrado||record.montoRetiro!==CYA_CONTRACT_STANDARD.withdrawal||
     record.honorarios!==CYA_CONTRACT_STANDARD.fee||record.comision!==5000||
     Number(c.honorariosCalc)!==10000||Number(c.comisionCalc)!==5000||
     tieneMontoFinanciero(c.maximoReferencia))return null;
  if(!Array.isArray(c.historial)||!c.historial.length||
     c.historial.some(h=>!['registro','fecha'].includes(h?.tipo)))return null;
  const quote=c.prospectoOrigen?.simulacionComercial;
  if(quote&&(quote.retiroVerificado===true||quote.sinSaldoAforeConfirmado===true||
     tieneMontoFinanciero(quote.retiroMontoVerificado)||tieneMontoFinanciero(quote.retiroEstimado)))return null;
  if(c.colaboradorId&&(record.colPct!==40||(tieneMontoFinanciero(c.colComision)&&Number(c.colComision)!==2000)))return null;
  if(!c.colaboradorId&&tieneMontoFinanciero(c.colComision)&&Number(c.colComision)!==0)return null;
  return rule;
}
let cyaContractSyncBusy=false;
function cyaContractAmountNumber(id){const value=document.getElementById(id)?.value;return value===''||value==null?NaN:Number(value);}
function cyaContractMode(){return getVal('ct-honorarios-modo')||'fijo';}
function cyaContractCalculatedFee(){
  const amount=cyaContractAmountNumber('ct-monto'),pct=cyaContractAmountNumber('ct-honorarios-porcentaje');
  if(!Number.isFinite(amount)||amount<0||!Number.isFinite(pct)||pct<0||pct>100||
     Math.abs(pct*100-Math.round(pct*100))>0.000001)return null;
  return Math.min(CYA_CONTRACT_STANDARD.fee,Math.round(amount*pct)/100);
}
function cyaContractSync(source){
  if(cyaContractSyncBusy)return;
  cyaContractSyncBusy=true;
  try{
    const mode=cyaContractMode(), rate=document.getElementById('ct-honorarios-porcentaje'),
      modeInput=document.getElementById('ct-honorarios-modo'),honor=document.getElementById('ct-honorarios'),
      amount=document.getElementById('ct-monto'),pagare=document.getElementById('ct-pagare-monto'),
      client=store.clientes.find(c=>c.id===selectedClienteId),shared=window.CyaClientFinancialRecord,
      sharedActive=shared?.enabled(), editable=client&&(!sharedActive||(shared.allowed(client)&&!shared.blocked(client)));
    if(source==='modo'&&mode==='fijo'&&honor&&Object.hasOwn(honor.dataset,'fixedFee'))honor.value=honor.dataset.fixedFee;
    if(source==='honorarios'&&mode==='fijo'&&honor)honor.dataset.fixedFee=honor.value;
    if(honor&&mode==='porcentaje'){
      const computed=cyaContractCalculatedFee();
      honor.value=computed===null?'':computed.toFixed(2);
    }
    if(rate)rate.disabled=!editable||mode!=='porcentaje';
    if(modeInput)modeInput.disabled=!editable||getVal('ct-servicio')!=='retiro_desempleo';
    if(honor&&(modeInput||sharedActive))honor.readOnly=!editable||mode!=='fijo';
    if(amount&&(modeInput||sharedActive))amount.readOnly=!editable||mode==='pendiente';
    const fee=cyaContractAmountNumber('ct-honorarios');
    if(pagare&&(modeInput||sharedActive))pagare.value=mode!=='pendiente'&&Number.isFinite(fee)?
      (Math.round((fee+CYA_CONTRACT_STANDARD.external)*100)/100).toFixed(2):(mode==='pendiente'?'':pagare.value);
    if(modeInput){
      for(const el of document.querySelectorAll('[data-contract-amount]'))el.hidden=mode==='pendiente';
      const wrap=document.getElementById('ct-contract-rate');if(wrap)wrap.hidden=mode!=='porcentaje';
      const pending=document.getElementById('ct-contract-pending');if(pending)pending.hidden=mode!=='pendiente';
      const hint=document.getElementById('ct-contract-cap');
      if(hint)hint.hidden=mode!=='porcentaje';
      const generate=document.getElementById('ct-generate');
      if(generate)generate.disabled=!client||(mode==='pendiente'&&(!editable||!cyaContractUnknownAvailable()))||
        (mode==='porcentaje'&&cyaContractCalculatedFee()===null);
    }
    if(typeof invalidarContratoActual==='function')invalidarContratoActual();
  }finally{cyaContractSyncBusy=false;}
}
function cyaContractInitAmounts(c){
  const mode=document.getElementById('ct-honorarios-modo'),honor=document.getElementById('ct-honorarios');
  if(mode)mode.value='fijo';
  setVal('ct-honorarios-porcentaje',CYA_CONTRACT_STANDARD.pct);
  if(c.servicio==='retiro_desempleo'){
    const shared=window.CyaClientFinancialRecord;
    const standard=shared?.enabled()?shared.read(c):null;
    const defaults=cyaContractDecemberRate(c)||CYA_CONTRACT_STANDARD;
    if(!shared?.enabled()||shared.allowed(c)&&!shared.blocked(c)){
      if(cyaContractLegacyAutomaticRate(c,standard))setVal('ct-monto',defaults.withdrawal);
      else if(!Number.isFinite(cyaContractAmountNumber('ct-monto')))setVal('ct-monto',standard?.montoRetiro??defaults.withdrawal);
      if(!Number.isFinite(cyaContractAmountNumber('ct-honorarios')))setVal('ct-honorarios',standard?.honorarios??defaults.fee);
    }
  }
  if(honor)honor.dataset.fixedFee=honor.value;
  cyaContractSync('monto');
}
function cyaContractValidateMode(){
  if(cyaContractMode()!=='pendiente'&&document.getElementById('ct-honorarios-modo')&&getVal('ct-servicio')==='retiro_desempleo'&&
     cyaContractAmountNumber('ct-honorarios')>CYA_CONTRACT_STANDARD.fee)throw Error('Los honorarios no pueden superar $10,000 con la cobranza externa de $5,000.');
  if(cyaContractMode()==='pendiente'){
    const client=store.clientes.find(c=>c.id===selectedClienteId),shared=window.CyaClientFinancialRecord;
    if(!cyaContractUnknownAvailable()||getVal('ct-servicio')!=='retiro_desempleo'||client?.servicio!=='retiro_desempleo')
      throw Error('No está disponible el contrato sin cantidad definida.');
    if(shared?.enabled()&&(!shared.allowed(client)||shared.blocked(client)))throw Error('El expediente está en solo lectura.');
    return;
  }
  if(cyaContractMode()==='porcentaje'&&cyaContractCalculatedFee()===null)throw Error('Indica el retiro y un porcentaje válido de 0 a 100 con hasta dos decimales.');
}
function cyaContractFinancialDraft(){
  if(cyaContractMode()==='pendiente')return null; // Do not seed, reset, or save estimated financial figures.
  const shared=window.CyaClientFinancialRecord,c=store.clientes.find(item=>item.id===selectedClienteId);
  if(!c||!shared?.enabled()||!shared.allowed(c)||shared.blocked(c))return null;
  const f=shared.read(c),draft={};
  for(const [key,id] of [['montoRetiro','ct-monto'],['honorarios','ct-honorarios']]){
    const field=document.getElementById(id);
    if(!field||field.validity?.badInput)throw Error('Revisa el retiro y los honorarios.');
    const raw=field.value.trim();
    if(raw===''&&f[key]===null)continue;
    const value=shared.parseChange(key,raw);
    if(value!==f[key])draft[key]=value;
  }
  const rule=cyaContractMode()==='fijo'&&getVal('ct-servicio')==='retiro_desempleo'?cyaContractDecemberRate(c):null;
  // A flat collaborator amount from the old workflow is a saved override, too.
  const flatSaved=tieneMontoFinanciero(c.colComision);
  const fee=draft.honorarios??f.honorarios;
  const legacyAutomatic=Boolean(rule&&cyaContractLegacyAutomaticRate(c,f)&&
    (draft.montoRetiro??f.montoRetiro)===rule.withdrawal&&fee===rule.fee);
  const includeSplit=Boolean(rule&&(!flatSaved||legacyAutomatic));
  if(legacyAutomatic){
    draft.comision=rule.commission;
    if(c.colaboradorId)draft.colPct=rule.collaboratorPct;
  }else if(includeSplit&&f.comision===null&&fee!==null&&fee>=rule.commission){
    draft.comision=rule.commission;
    if(c.colaboradorId&&!tieneMontoFinanciero(c.colPct))draft.colPct=rule.collaboratorPct;
  }
  return {c,draft,includeSplit,defaultReason:legacyAutomatic?'Actualización de importes anteriores a la referencia vigente desde el 18/12/2026.':''};
}
function cyaContractSaveAmounts(){
  try{
    cyaContractValidateMode();
    const pending=cyaContractFinancialDraft();
    if(!pending||(!Object.keys(pending.draft).length&&!pending.includeSplit)){showToast('No hay cambios de importe que guardar','info');return;}
    const {c,draft,includeSplit,defaultReason}=pending, target=document.getElementById('ct-monto');
    window.CyaClientFinancialRecord.open(c.id,{draft,includeSplit,defaultReason,confirmOnly:cyaContractMode()==='porcentaje',onApplied:(next)=>{
      if(selectedClienteId!==next.id||!target?.isConnected)return;
      const f=window.CyaClientFinancialRecord.read(next);
      setVal('ct-monto',f.montoRetiro??'');setVal('ct-honorarios',f.honorarios??'');
      const honor=document.getElementById('ct-honorarios');
      if(honor&&cyaContractMode()==='fijo')honor.dataset.fixedFee=honor.value;
      cyaContractSync('monto');
    }});
  }catch(err){showToast(err.message,'warn');}
}
function cyaContractFinancialControls(c){
  const shared=window.CyaClientFinancialRecord;
  const target=document.getElementById('ct-contract-financial');
  if(!target||!c||!shared?.enabled())return;
  const editable=shared.allowed(c)&&!shared.blocked(c);
  for(const [id,kind] of [['ct-monto','monto'],['ct-honorarios','honorarios']]){
    const el=document.getElementById(id);
    if(!el)continue;
    el.readOnly=!editable;el.min='0';el.step='.01';el.max='999999999.99';
    el.oninput=()=>cyaContractSync(kind);
  }
  target.innerHTML=editable?
    '<p class="form-helper">'+(cyaContractLegacyAutomaticRate(c,shared.read(c))?
      'Referencia vigente sugerida para el primer contrato: $37,200. Revisa y guarda los importes antes de generar.':
      'Edita aquí el retiro y los honorarios. Guarda los cambios antes de generar el contrato.')+'</p><button type="button" class="btn">Guardar importes</button>':
    '<p class="form-helper">Importes del expediente en solo lectura.</p>';
  const button=target.querySelector('button');if(button)button.onclick=cyaContractSaveAmounts;
  cyaContractSync('monto');
}
onContratoServicioChange=function(){
  const c=store.clientes.find(item=>item.id===selectedClienteId),shared=window.CyaClientFinancialRecord;
  const fee=c&&shared?.enabled()?getVal('ct-honorarios'):null;
  const result=onContratoServicioAnterior();
  if(fee!==null)setVal('ct-honorarios',fee);
  if(getVal('ct-servicio')!=='retiro_desempleo'&&document.getElementById('ct-honorarios-modo'))setVal('ct-honorarios-modo','fijo');
  if(document.getElementById('ct-honorarios-modo'))cyaContractSync('monto');
  else invalidarContratoActual();
  return result;
};
renderContratos=function(){
  wordContractCurrent=null;
  if(!privateContractTemplate?.content_base64)return renderContratosAnterior();
  selectedClienteId=null;
  const options=store.servicios.filter(s=>s.activo!==false).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.nombre)+'</option>').join('');
  return `<section class="cya-contract-workspace">
    <header class="cya-contract-title"><h2 class="section-title">Contratos</h2><p class="section-sub">Genera contratos y pagarés con los datos del cliente</p></header>
    ${window.CyaHistoricalContracts?.controls()||''}${window.CyaContractStage6?.previewButton()||''}
    <div class="cya-contract-top">
      <section class="card cya-contract-card" aria-labelledby="ct-document-heading">
        <div class="card-header"><h3 class="card-title" id="ct-document-heading">Datos del documento</h3></div>
        <div class="card-body cya-contract-document">
          <div class="form-group"><label class="form-label" for="ct-servicio">Tipo de servicio</label><select class="form-select" id="ct-servicio" onchange="onContratoServicioChange()"><option value="">Seleccionar</option>${options}</select></div>
          <div class="form-group"><label class="form-label" for="ct-fecha">Fecha del contrato</label><input class="form-input" id="ct-fecha" type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" oninput="mascaraFechaMX(this);actualizarFechaPagare()" value="${esc(fechaISOaMX(fechaISOLocal(new Date())))}"></div>
          <div class="form-group" data-contract-amount><label class="form-label" for="ct-monto">Monto de retiro</label><input class="form-input" id="ct-monto" type="number" min="0" step="0.01" inputmode="decimal" oninput="cyaContractSync('monto')" readonly></div>
          <div class="form-group"><label class="form-label" for="ct-honorarios-modo">Forma de cobro</label><select class="form-select" id="ct-honorarios-modo" onchange="cyaContractSync('modo')" disabled><option value="fijo">Cantidad fija</option><option value="porcentaje">Porcentaje del retiro</option><option value="pendiente">Sin cantidad definida</option></select></div>
          <div class="form-group" id="ct-contract-rate" hidden><label class="form-label" for="ct-honorarios-porcentaje">Porcentaje (%)</label><input class="form-input" id="ct-honorarios-porcentaje" type="number" inputmode="decimal" min="0" max="100" step="0.01" value="30" oninput="cyaContractSync('porcentaje')" disabled></div>
          <div class="form-group" data-contract-amount><label class="form-label" for="ct-honorarios">Honorarios</label><input class="form-input" id="ct-honorarios" type="number" min="0" step="0.01" inputmode="decimal" oninput="cyaContractSync('honorarios')" readonly></div>
          <div class="form-group"><label class="form-label" for="ct-pagare-fecha">Vence el pagaré</label><input class="form-input" id="ct-pagare-fecha" type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" oninput="mascaraFechaMX(this)"></div>
          <div class="form-group" data-contract-amount><label class="form-label" for="ct-pagare-monto">Monto del pagaré</label><input class="form-input" id="ct-pagare-monto" type="number" readonly></div>
          <p id="ct-contract-cap" class="form-helper cya-contract-span" hidden>Honorarios con tope de $10,000. El contrato consigna el importe calculado.</p>
          <p id="ct-contract-pending" class="form-helper cya-contract-span" role="status" hidden>${cyaContractUnknownAvailable()?'Honorarios del 30% de lo recuperado. Se genera el contrato y el pagaré sin registrar un retiro estimado.':'La plantilla de esta modalidad no está disponible.'}</p>
          <div id="ct-contract-financial" class="cya-contract-span" data-contract-amount></div>
        </div>
      </section>
      <section class="card cya-contract-card" id="ct-word-fields" aria-labelledby="ct-data-heading">
        <div class="card-header"><h3 class="card-title" id="ct-data-heading">Datos del contrato</h3></div>
        <div class="card-body cya-contract-data">
          <div class="contract-subsection cya-contract-span">Cliente</div>
          <div class="form-group"><label class="form-label" for="ct-cliente-input">Nombre del cliente</label><div class="autocomplete-wrap">
            <input class="form-input" id="ct-cliente-input" placeholder="Escribe para buscar y selecciona al cliente" autocomplete="off" aria-controls="ct-cliente-list" oninput="cyaContractSearch(this.value)">
            <div class="autocomplete-list" id="ct-cliente-list"></div></div></div>
          ${contractTextField('ct-word-domicilio','Domicilio del cliente','')}
          <div class="contract-subsection cya-contract-span">Empresa</div>
          ${contractTextField('ct-word-representante','Representante de la empresa','')}
          <div id="ct-office-slot"></div>
          <input type="hidden" id="ct-word-empresa-dom"><input type="hidden" id="ct-word-ciudad">
          <div class="cya-contract-actions cya-contract-span"><button type="button" id="ct-generate" class="btn btn-primary" onclick="generarContrato()" disabled>Generar contrato</button></div>
        </div>
      </section>
    </div>
    <section class="card cya-contract-preview" aria-labelledby="ct-visor-title">
      <div class="card-header"><h3 class="card-title" id="ct-visor-title">Vista previa</h3><div id="ct-acciones-bar" class="cya-contract-actions" style="display:none">
        <span id="ct-guardado-badge" class="form-helper" style="display:none">Guardado en historial</span>
        <button type="button" class="btn" id="btn-word" onclick="descargarContratoWord()" style="display:none">Descargar Word</button>
        <button type="button" class="btn" id="btn-contract-download" onclick="descargarContratoPDF()" style="display:none">Descargar PDF</button>
        <button type="button" class="btn" id="btn-contract-share" onclick="descargarContratoPDF(true)" style="display:none">Compartir PDF</button>
        <button type="button" class="btn" id="btn-imprimir" onclick="imprimirContrato()" style="display:none">Imprimir / PDF</button>
        <button type="button" class="btn btn-primary" id="btn-guardar-historial" onclick="guardarContratoHistorial()" style="display:none">Guardar en historial</button>
      </div></div><div id="ct-visor"><p class="form-helper">Selecciona un cliente para preparar el contrato.</p></div>
    </section>
  </section>`;
};
function contractTextField(id,label,value,wide=false){return `<div class="form-group ${wide?'wide':''}"><label class="form-label" for="${id}">${label}</label><input class="form-input" id="${id}" value="${esc(value)}"></div>`;}
function cyaContractSearch(q){
  selectedClienteId=null;
  for(const id of ['ct-monto','ct-honorarios','ct-pagare-monto','ct-word-domicilio','ct-word-representante','ct-word-empresa-dom','ct-word-ciudad'])setVal(id,'');
  setVal('ct-honorarios-modo','fijo');
  document.getElementById('ct-office-slot')?.replaceChildren();
  document.getElementById('ct-contract-financial')?.replaceChildren();
  cyaContractSync('monto');
  const list=document.getElementById('ct-cliente-list');if(!list)return;
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const term=norm(q);
  list.replaceChildren();list.classList.remove('open');
  if(term.length<2)return;
  for(const c of store.clientes.filter(c=>norm(c.nombre).includes(term)).slice(0,8)){
    const option=document.createElement('button');option.type='button';option.className='autocomplete-item';
    const name=document.createElement('span');name.textContent=c.nombre;
    const service=document.createElement('small');service.className='autocomplete-item-sub';service.textContent=[getSvcLabel(c.servicio),c.ciudad].filter(Boolean).join(' · ');
    option.append(name,service);option.onclick=()=>seleccionarClienteAuto(c.id,c.nombre);list.append(option);
  }
  if(list.childElementCount)list.classList.add('open');
}
onContratoClienteChange=function(){
  if(!document.getElementById('ct-word-fields')){
    onContratoClienteAnterior();
    cyaContractFinancialControls(store.clientes.find(c=>c.id===selectedClienteId));
    return;
  }
  const c=store.clientes.find(c=>c.id===selectedClienteId);if(!c)return;
  const cfg={...(privateContractTemplate?.defaults||{}),...store.configuracion};
  const shared=window.CyaClientFinancialRecord;
  const record=shared?.enabled()?shared.read(c):null;
  setVal('ct-cliente-input',c.nombre);
  setVal('ct-servicio',c.servicio);
  setVal('ct-word-domicilio',c.domicilio);
  setVal('ct-word-representante',cfg.empresa_representante||privateContractTemplate?.defaults?.empresa_representante||'');
  setVal('ct-word-empresa-dom',cfg.empresa_domicilio||'');
  setVal('ct-word-ciudad',cfg.ciudad_contrato||'');
  setVal('ct-monto',record?record.montoRetiro:c.montoAfore);
  setVal('ct-honorarios',record?record.honorarios:c.honorarios);
  setVal('ct-fecha',fechaISOaMX(c.fechaFirmaContrato||fechaISOLocal(new Date())));
  actualizarFechaPagare();
  cyaContractInitAmounts(c);
  if(record)cyaContractFinancialControls(c);
  invalidarContratoActual();
};
actualizarFechaPagare=function(){
  if(!document.getElementById('ct-word-fields'))return actualizarFechaPagareAnterior();
  const fecha=fechaMXaISO(getVal('ct-fecha'));
  setVal('ct-pagare-fecha',fecha?fechaISOaMX(sumarDiasISO(fecha,60)):'');
  invalidarContratoActual();
};
function invalidarContratoActual(){
  wordContractCurrent=null;
  const badge=document.getElementById('ct-guardado-badge');if(badge)badge.style.display='none';
  cyaCurrentShare=null;
  for(const id of ['btn-word','btn-imprimir','btn-guardar-historial','btn-contract-download','btn-contract-share']){const btn=document.getElementById(id);if(btn)btn.style.display='none';}
  const title=document.getElementById('ct-visor-title');if(title)title.textContent='Vista previa';
  const visor=document.getElementById('ct-visor');if(visor){visor.classList.remove('contract-word-host');visor.innerHTML='<p class="form-helper">Pulsa Generar contrato para preparar la versión con los datos actuales.</p>';}
}
function numeroALetrasEntero(n){
  const small=['CERO','UNO','DOS','TRES','CUATRO','CINCO','SEIS','SIETE','OCHO','NUEVE','DIEZ','ONCE','DOCE','TRECE','CATORCE','QUINCE','DIECISÉIS','DIECISIETE','DIECIOCHO','DIECINUEVE','VEINTE','VEINTIUNO','VEINTIDÓS','VEINTITRÉS','VEINTICUATRO','VEINTICINCO','VEINTISÉIS','VEINTISIETE','VEINTIOCHO','VEINTINUEVE'];
  if(n<30)return small[n];
  if(n<100)return ['','','','TREINTA','CUARENTA','CINCUENTA','SESENTA','SETENTA','OCHENTA','NOVENTA'][Math.floor(n/10)]+(n%10?' Y '+small[n%10]:'');
  if(n===100)return 'CIEN';
  if(n<1000)return ['','CIENTO','DOSCIENTOS','TRESCIENTOS','CUATROCIENTOS','QUINIENTOS','SEISCIENTOS','SETECIENTOS','OCHOCIENTOS','NOVECIENTOS'][Math.floor(n/100)]+(n%100?' '+numeroALetrasEntero(n%100):'');
  if(n<1000000)return (n<2000?'MIL':apocoparNumero(numeroALetrasEntero(Math.floor(n/1000)))+' MIL')+(n%1000?' '+numeroALetrasEntero(n%1000):'');
  return (n<2000000?'UN MILLÓN':apocoparNumero(numeroALetrasEntero(Math.floor(n/1000000)))+' MILLONES')+(n%1000000?' '+numeroALetrasEntero(n%1000000):'');
}
function apocoparNumero(text){return text.replace(/VEINTIUNO$/,'VEINTIÚN').replace(/UNO$/,'UN');}
function dineroEnLetras(value){const cents=Math.round(Number(value)*100);const pesos=Math.floor(cents/100);return apocoparNumero(numeroALetrasEntero(pesos))+(pesos&&pesos%1000000===0?' DE':'')+(pesos===1?' PESO ':' PESOS ')+String(cents%100).padStart(2,'0')+'/100 M.N.';}
function fechaContratoLarga(iso){const d=parseFechaFlexible(iso);if(!d)return '';return `${String(d.getDate()).padStart(2,'0')} DE ${['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'][d.getMonth()]} DE ${d.getFullYear()}`;}
function textoNormalizadoContrato(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
function estadoOficinaContrato(){
  const texto=textoNormalizadoContrato([getVal('ct-word-ciudad'),getVal('ct-word-empresa-dom')].join(' '));
  if(/\b(hidalgo|hgo\.?)(\b|$)/.test(texto))return 'Hidalgo';
  if(/\b(queretaro|qro\.?)(\b|$)/.test(texto))return 'Querétaro';
  return 'Querétaro';
}
function datosContratoWord(){
  const fecha=leerFechaMX('ct-fecha');const vence=leerFechaMX('ct-pagare-fecha');
  if(!fecha||!vence||vence<fecha)throw new Error('Revisa la fecha de firma y el vencimiento del pagaré');
  const c=store.clientes.find(item=>item.id===selectedClienteId);
  if(!c)throw new Error('Selecciona al cliente en el buscador');
  cyaContractValidateMode();
  const vars={CLIENTE_NOMBRE:String(c.nombre||'').trim().toUpperCase(),CLIENTE_DOMICILIO:getVal('ct-word-domicilio').trim().toUpperCase(),EMPRESA_REPRESENTANTE:getVal('ct-word-representante').trim().toUpperCase(),EMPRESA_DOMICILIO:getVal('ct-word-empresa-dom').trim(),CIUDAD_CONTRATO:getVal('ct-word-ciudad').trim(),ESTADO_OFICINA:estadoOficinaContrato(),FECHA_CONTRATO:fechaContratoLarga(fecha),PAGARE_VENCIMIENTO:fechaContratoLarga(vence)};
  for(const v of Object.values(vars))if(!v)throw new Error('Completa nombre, domicilios, representante, lugar y fechas del documento');
  if(cyaContractMode()==='pendiente'){
    vars.FORMA_COBRO='Sin cantidad definida';
    vars.PORCENTAJE_HONORARIOS='30%';
    return vars;
  }
  const withdrawal=cyaContractAmountNumber('ct-monto');
  if(c&&window.CyaClientFinancialRecord?.enabled()){
    const f=window.CyaClientFinancialRecord.read(c);
    if(f.montoRetiro===null||f.honorarios===null||Math.abs(withdrawal-f.montoRetiro)>.009||
       Math.abs(cyaContractAmountNumber('ct-honorarios')-f.honorarios)>.009)
      throw new Error('Completa o actualiza los importes en el registro financiero antes de emitir el contrato.');
  }
  if(!Number.isFinite(withdrawal)||withdrawal<0)throw new Error('Indica un monto de retiro válido');
  const selectedMode=document.getElementById('ct-honorarios-modo')?.value;
  if(selectedMode==='porcentaje'){
    const pct=cyaContractAmountNumber('ct-honorarios-porcentaje');
    if(!Number.isFinite(pct)||pct<0||pct>100)throw new Error('El porcentaje de honorarios debe estar entre 0 y 100');
  }
  const raw={MONTO_RETIRO:withdrawal,HONORARIOS:cyaContractAmountNumber('ct-honorarios'),
    PAGARE_MONTO:cyaContractAmountNumber('ct-pagare-monto'),SALDO_MINIMO:withdrawal,PAGARE_COBRANZA:CYA_CONTRACT_STANDARD.external};
  if(Object.values(raw).some(n=>!Number.isFinite(n)||n<0||n>999999999))throw new Error('Revisa los importes del documento');
  if(raw.PAGARE_MONTO>CYA_CONTRACT_STANDARD.noteMax)throw new Error('El pagaré no puede superar $15,000. Revisa los honorarios.');
  if(Math.abs(raw.PAGARE_MONTO-raw.HONORARIOS-raw.PAGARE_COBRANZA)>0.009)throw new Error('El monto del pagaré debe coincidir con honorarios más cobranza externa');
  for(const [key,n] of Object.entries(raw)){
    vars[key]=n.toLocaleString('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:2,maximumFractionDigits:2});
    vars[key+'_LETRAS']=dineroEnLetras(n);
  }
  vars.FORMA_COBRO=selectedMode==='porcentaje'?'Porcentaje del retiro':'Cantidad fija';
  vars.PORCENTAJE_HONORARIOS=selectedMode==='porcentaje'?getVal('ct-honorarios-porcentaje')+'%':'';
  return vars;
}
function escapeXML(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
function wordDirectChild(parent,localName){return Array.from(parent?.childNodes||[]).find(n=>n.nodeType===1&&n.namespaceURI===WORD_NS&&n.localName===localName)||null;}
function wordEnsureChild(parent,localName,first=false){
  let el=wordDirectChild(parent,localName);if(el)return el;
  el=parent.ownerDocument.createElementNS(WORD_NS,'w:'+localName);
  if(first&&parent.firstChild)parent.insertBefore(el,parent.firstChild);else parent.appendChild(el);
  return el;
}
function wordSetVal(el,value){el.setAttributeNS(WORD_NS,'w:val',String(value));}
function reemplazarCodigoCivilContrato(xml,estado){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)return xml;
  const patron=/C[oó]digo Civil del Estado de (?:Quer[eé]taro|Hidalgo)/i;
  for(const p of Array.from(doc.getElementsByTagNameNS(WORD_NS,'p'))){
    const texts=Array.from(p.getElementsByTagNameNS(WORD_NS,'t'));if(!texts.length)continue;
    const completo=texts.map(t=>t.textContent||'').join('');const match=patron.exec(completo);if(!match)continue;
    const start=match.index,end=start+match[0].length;let cursor=0,insertado=false;
    for(const t of texts){
      const original=t.textContent||'',next=cursor+original.length;
      if(next<=start||cursor>=end){cursor=next;continue;}
      const left=start>cursor?original.slice(0,start-cursor):'';const right=end<next?original.slice(end-cursor):'';
      if(!insertado){t.textContent=left+'Código Civil del Estado de '+estado+(end<next?right:'');insertado=true;}
      else t.textContent=end<next?right:'';
      cursor=next;
    }
    break;
  }
  return new XMLSerializer().serializeToString(doc);
}
function ajustarMaquetacionContratoWord(xml){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)return xml;
  for(const p of Array.from(doc.getElementsByTagNameNS(WORD_NS,'p'))){
    const text=(p.textContent||'').replace(/\s+/g,' ').trim();if(!text)continue;
    const firma=/LA EMPRESA|EL CONTRATANTE DEL SERVICIO|FIRMA/i.test(text);
    const pPr=wordEnsureChild(p,'pPr',true);const spacing=wordEnsureChild(pPr,'spacing');
    wordSetVal(spacing,'line',firma?360:300);wordSetVal(spacing,'lineRule','auto');
    wordSetVal(spacing,'after',firma?180:80);if(firma)wordSetVal(spacing,'before',360);
    for(const r of Array.from(p.getElementsByTagNameNS(WORD_NS,'r'))){
      if(!(r.textContent||'').trim())continue;
      const rPr=wordEnsureChild(r,'rPr',true);
      for(const tag of ['sz','szCs']){
        const size=wordEnsureChild(rPr,tag);const current=Number(size.getAttributeNS(WORD_NS,'val')||size.getAttribute('w:val')||0);
        if(!current||current<24)wordSetVal(size,24);
      }
    }
  }
  return new XMLSerializer().serializeToString(doc);
}
function documentarCalculoPorcentual(xml,vars){
  if(!vars.PORCENTAJE_HONORARIOS)return xml;
  const rate=String(vars.PORCENTAJE_HONORARIOS);
  if(!/^\d{1,3}(?:\.\d{1,2})?%$/.test(rate)||Number(rate.slice(0,-1))>100)throw Error('Porcentaje de honorarios inválido');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('No se pudo leer la plantilla de honorarios');
  const matches=[...doc.getElementsByTagNameNS(WORD_NS,'p')].filter(p=>
    /segunda[^a-z]*los honorarios y forma de pago/i.test(p.textContent||'')&&p.textContent.includes('{{HONORARIOS_LETRAS}}'));
  if(matches.length!==1)throw Error('La plantilla vigente no admite documentar el porcentaje. No se emitió el contrato.');
  const nodes=[...matches[0].getElementsByTagNameNS(WORD_NS,'t')];
  const match=nodes.find(t=>t.textContent.includes('{{HONORARIOS_LETRAS}})'));
  if(!match)throw Error('No se encontró el importe en la cláusula de honorarios. No se emitió el contrato.');
  // Describe how the fixed amount was calculated; do not replace the
  // contractual amount or apply a new variable obligation to the pagaré.
  match.textContent=match.textContent.replace('{{HONORARIOS_LETRAS}})',
    '{{HONORARIOS_LETRAS}}), calculada al '+rate+' del monto de retiro indicado, con tope de $10,000.00,');
  return new XMLSerializer().serializeToString(doc);
}
async function crearDocxContrato(vars,templateBytes){
  const unknown=vars.FORMA_COBRO==='Sin cantidad definida';
  if(unknown&&!cyaContractUnknownAvailable())throw Error('No está disponible el contrato sin cantidad definida.');
  if(!templateBytes){
    const template=unknown?privateContractUnknownTemplate:privateContractTemplate;
    if(!template?.content_base64)throw Error('La plantilla Word no está disponible en esta sesión');
    templateBytes=Uint8Array.from(atob(template.content_base64),c=>c.charCodeAt(0));
  }
  const zip=await JSZip.loadAsync(templateBytes);
  for(const name of Object.keys(zip.files).filter(n=>/^word\/(document|header\d+|footer\d+)\.xml$/.test(n))){
    let xml=await zip.file(name).async('string');
    if(!unknown&&name==='word/document.xml')xml=documentarCalculoPorcentual(xml,vars);
    let filled=xml.replace(/\{\{([A-Z_]+)\}\}/g,(_,key)=>{if(vars[key]===undefined)throw new Error('Falta el campo '+key);return escapeXML(vars[key]);});
    if(!unknown&&name==='word/document.xml'){
      filled=reemplazarCodigoCivilContrato(filled,vars.ESTADO_OFICINA);
      filled=ajustarMaquetacionContratoWord(filled);
    }
    if(!unknown&&/^word\/header\d+\.xml$/.test(name)&&vars.EMPRESA_DOMICILIO){
      const logo=filled.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/)?.[0];
      if(logo&&logo.includes('<w:drawing>')){
        const table='<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2600"/><w:gridCol w:w="6760"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="2600" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'+logo+'</w:tc><w:tc><w:tcPr><w:tcW w:w="6760" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>'+escapeXML(vars.EMPRESA_DOMICILIO)+'</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:pPr><w:spacing w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
        filled=filled.replace(/(<w:hdr\b[^>]*>)[\s\S]*<\/w:hdr>/,'$1'+table+'</w:hdr>');
      }
    }
    if(!unknown&&/^word\/footer\d+\.xml$/.test(name))filled=filled.replace(/(<w:ftr\b[^>]*>)[\s\S]*<\/w:ftr>/,'$1<w:p/></w:ftr>');
    zip.file(name,filled);
  }
  return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
}
async function renderWordBytes(bytes,el){
  el.innerHTML='';el.classList.add('contract-word-host');
  await docx.renderAsync(bytes,el,el,{className:'docx',inWrapper:true,breakPages:true,ignoreLastRenderedPageBreak:true,useBase64URL:true,renderHeaders:true,renderFooters:true,renderFootnotes:true});
}
generarContrato=async function(){
  if(wordGenerationBusy)return;
  try{
    cyaContractValidateMode();
    const pending=cyaContractFinancialDraft();
    if(pending&&Object.keys(pending.draft).length){cyaContractSaveAmounts();return;}
  }catch(err){showToast(err.message,'warn');return;}
  if(getVal('ct-servicio')!=='retiro_desempleo'||!privateContractTemplate?.content_base64){return generarContratoAnterior();}
  const clienteId=selectedClienteId;const c=store.clientes.find(c=>c.id===clienteId);if(!c)return showToast('Selecciona un cliente','warn');
  cyaContractSync('monto');
  wordGenerationBusy=true;
  const fields=[...document.querySelectorAll('input[id^="ct-"],select[id^="ct-"],textarea[id^="ct-"]')].map(el=>({el,disabled:el.disabled}));
  fields.forEach(({el})=>el.disabled=true);
  try{
    const vars=datosContratoWord();const bytes=await crearDocxContrato(vars);
    wordContractCurrent={id:crypto.randomUUID(),clienteId,vars,bytes,saved:false,templateVersion:vars.FORMA_COBRO==='Sin cantidad definida'?CONTRACT_UNKNOWN_TEMPLATE_VERSION:CONTRACT_TEMPLATE_VERSION};
    try{await renderWordBytes(bytes,document.getElementById('ct-visor'));}catch(previewError){document.getElementById('ct-visor').textContent='Vista previa no disponible. Puedes descargar el Word. '+previewError.message;}
    document.getElementById('ct-visor-title').textContent='Contrato y pagaré · Word';
    for(const id of ['ct-acciones-bar','btn-imprimir','btn-word'])document.getElementById(id).style.display='';
    await guardarContratoHistorial();
  }catch(e){if(wordContractCurrent&&!wordContractCurrent.saved){const btn=document.getElementById('btn-guardar-historial');if(btn)btn.style.display='';}showToast(e.message||'No se pudo generar el documento','warn');}finally{wordGenerationBusy=false;fields.forEach(({el,disabled})=>el.disabled=disabled);}
};
guardarContratoHistorial=async function(){
  const version=wordContractCurrent;if(!version)return guardarContratoAnterior();if(version.saved)return;
  const c=store.clientes.find(c=>c.id===version.clienteId);if(!c)throw new Error('El expediente ya no está disponible');
  const path=`${CA_ORG_ID}/${c.id}/${version.id}.docx`;
  if(!version.uploaded){const {error}=await supabaseClient.storage.from('crm-contracts').upload(path,new Blob([version.bytes],{type:DOCX_MIME}),{contentType:DOCX_MIME,upsert:false});if(error)throw error;version.uploaded=true;}
  const prior=(c.historialContratos||[]).find(h=>h.id===version.id);
  const entry=prior||{...window.CyaContractStage6?.identityForNew(c.historialContratos),id:version.id,fecha:new Date().toISOString(),servicio:getSvcLabel('retiro_desempleo'),generadoPor:sesionActiva?.nombre||'',generadoPorId:sesionActiva?.id,estado:'Generado',docxPath:path,templateVersion:version.templateVersion,campos:{...version.vars}};
  c.historialContratos||=[];
  if(!c.historialContratos.some(h=>h.id===entry.id)){c.historialContratos.push(entry);addHist(c,'contrato','Contrato y pagaré generados · '+(window.CyaContractStage6?.historyLabel(entry,c.historialContratos)||('versión '+version.id.slice(0,8))));}
  try{await cloudSyncNow({throwOnError:true});version.saved=true;if(version===wordContractCurrent){for(const id of ['btn-contract-download','btn-contract-share']){const btn=document.getElementById(id);if(btn)btn.style.display='';}}version.issueNumber=entry.issueNumber;version.documentVersion=entry.documentVersion;const b=document.getElementById('ct-guardado-badge');if(b){b.style.display='';b.textContent='✓ Versión guardada en historial';}const btn=document.getElementById('btn-guardar-historial');if(btn)btn.style.display='none';}
  catch(e){const b=document.getElementById('btn-guardar-historial');if(b)b.style.display='';throw new Error('El documento se generó, pero el historial está pendiente de guardar. Pulsa Guardar en historial.');}
};
function descargarBytesWord(bytes,nombre){const url=URL.createObjectURL(new Blob([bytes],{type:DOCX_MIME}));const a=document.createElement('a');a.href=url;a.download=nombre;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
let cyaDirectPdfBusy=false,cyaCurrentShare=null;
async function descargarContratoPDF(share=false){
  const version=wordContractCurrent,api=window.CyaContractDownload;
  if(cyaDirectPdfBusy||!version?.saved)return;
  if(!api)return showToast('Recarga el CRM para abrir el PDF.','warn');
  const id=version.clienteId,owner=sesionActiva?.id,org=typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:null;
  if(!owner||!org||id!==selectedClienteId)return;
  const current=()=>wordContractCurrent===version&&sesionActiva?.id===owner&&CA_ORG_ID===org&&selectedClienteId===id;
  const button=document.getElementById(share?'btn-contract-share':'btn-contract-download');
  cyaDirectPdfBusy=true;
  if(button){button.disabled=true;button.textContent='Preparando PDF…';}
  try{
    if(!cyaCurrentShare?.current())cyaCurrentShare=null;
    const name=api.fileName(version.vars.CLIENTE_NOMBRE);
    const blob=(share&&cyaCurrentShare?.blob)||(await api.render(version.bytes)).blob;
    if(!current())return;
    const result=await cyaTransferContract(blob,name,current,{share,api});
    if(current()){
      cyaCurrentShare=result==='retry'?{blob,current}:null;
      cyaContractTransferNotice(result);
    }
  }catch(_){
    if(current())showToast('No se pudo preparar el PDF. El Word original sigue disponible.','warn');
  }finally{
    cyaDirectPdfBusy=false;
    if(button?.isConnected){button.disabled=false;button.textContent=share?'Compartir PDF':'Descargar PDF';}
  }
}
async function descargarContratoWord(){if(!wordContractCurrent)return;try{await guardarContratoHistorial();descargarBytesWord(wordContractCurrent.bytes,'Contrato-y-pagare-'+(wordContractCurrent.documentVersion&&wordContractCurrent.issueNumber?wordContractCurrent.documentVersion+'-emision-'+String(wordContractCurrent.issueNumber).padStart(3,'0')+'-':'')+wordContractCurrent.id.slice(0,8)+'.docx');}catch(e){showToast(e.message,'warn');}}
async function descargarVersionWord(clienteId,id){
  const entry=store.clientes.find(c=>c.id===clienteId)?.historialContratos?.find(h=>h.id===id);if(!entry?.docxPath)return;
  const {data,error}=await supabaseClient.storage.from('crm-contracts').download(entry.docxPath);if(error)return showToast('No se pudo descargar esta versión: '+error.message,'warn');
  descargarBytesWord(new Uint8Array(await data.arrayBuffer()),'Contrato-y-pagare-'+id.slice(0,8)+'.docx');
}
// The exact saved Word bytes back the preview and both downloads.
let cyaHistoryViewSequence=0;
function cyaContractMobile(){
  const cap=window.Capacitor;
  const native=Boolean(cap&&(cap.isNativePlatform?.()||cap.getPlatform?.()==='android'))
    ||new URLSearchParams(location.search).get('native')?.startsWith('android');
  return {native,mobile:native&&(cap?.registerPlugin?.('CyaMobile')||cap?.Plugins?.CyaMobile)};
}
async function cyaTransferContract(blob,name,stillOpen,{share=false,api}={}){
  if(!stillOpen())return 'cancelled';
  const {native,mobile}=cyaContractMobile();
  if(share&&typeof navigator.share==='function'&&typeof File==='function'){
    const files=[new File([blob],name,{type:blob.type})];
    if(navigator.canShare?.({files})){
      if(navigator.userActivation?.isActive===false)return 'retry';
      try{await navigator.share({files});return 'opened';}
      catch(e){if(e.name==='AbortError')return 'cancelled';if(!native)return 'shareUnavailable';}
    }
  }
  if(native){
    const method=share?'shareContractPdf':'saveBase64File';
    if(typeof mobile?.[method]!=='function')return share?'shareUnavailable':'nativeError';
    try{
      const dataUrl=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;
        reader.readAsDataURL(blob);
      });
      if(!stillOpen())return 'cancelled';
      let result;
      try{
        const args={dataUrl,fileName:name,mimeType:blob.type};
        const info=!share&&typeof mobile.getPlatformInfo==='function'?await mobile.getPlatformInfo().catch(()=>null):null;
        if(!stillOpen())return 'cancelled';
        if(info?.sdk<29&&mobile.saveContractAs)result=await mobile.saveContractAs(args);
        else result=await mobile[method](args);
      }
      catch(e){
        if(share||!mobile.saveContractAs||!stillOpen())throw e;
        result=await mobile.saveContractAs({dataUrl,fileName:name,mimeType:blob.type});
      }
      if(result?.cancelled)return 'cancelled';
      if(share?result?.opened:result?.saved)return share?'opened':'saved';
    }catch(_){/* Android DownloadManager cannot open a WebView blob: URL. */}
    return share?'shareUnavailable':'nativeError';
  }
  if(share)return 'shareUnavailable';
  if(api)api.save(blob,name);
  else descargarBytesWord(blob,name);
  return 'download';
}
function cyaContractTransferNotice(result){
  if(result==='retry')showToast('PDF preparado. Toca Compartir PDF de nuevo y elige WhatsApp.','success');
  if(result==='saved')showToast('Archivo guardado en el teléfono.','success');
  if(result==='download')showToast('Descarga solicitada. Revisa Descargas.','success');
  if(result==='nativeError')showToast('La app no pudo guardar el archivo. Actualiza la app o abre el CRM en Chrome.','warn');
  if(result==='shareUnavailable')showToast('No se pudo abrir Compartir. Descarga el PDF y adjúntalo desde WhatsApp.','warn');
}
verVersionContrato=async function(clienteId,id){
  const request=++cyaHistoryViewSequence;
  const c=store.clientes.find(c=>c.id===clienteId);
  const entry=c?.historialContratos?.find(h=>h.id===id);
  if(!entry?.docxPath)return verVersionContratoAnterior(clienteId,id);
  const owner=sesionActiva?.id,org=typeof CA_ORG_ID!=='undefined'?CA_ORG_ID:null;
  if(!owner||!org)return;
  const current=()=>request===cyaHistoryViewSequence&&sesionActiva?.id===owner&&CA_ORG_ID===org;
  const modal=document.getElementById('modal-visor'),body=document.getElementById('visor-contrato-body');
  if(!modal||!body)return;
  document.getElementById('visor-contrato-titulo').textContent='Contrato y pagaré — '+fmtDateTime(entry.fecha);
  body.textContent='Cargando la versión guardada…';
  modal.classList.add('open');
  const visible=()=>current()&&modal.classList.contains('open');
  try{
    const {data,error}=await supabaseClient.storage.from('crm-contracts').download(entry.docxPath);
    if(error)throw error;
    const bytes=new Uint8Array(await data.arrayBuffer());
    if(!visible())return;
    body.innerHTML='<div class="contract-word-actions"><button type="button" class="btn btn-primary" id="cya-history-pdf-download">Descargar PDF</button><button type="button" class="btn" id="cya-history-word-download">Descargar Word</button><button type="button" class="btn" id="cya-history-pdf-share">Compartir PDF</button></div><div id="history-word-preview"></div>';
    const pdf=body.querySelector('#cya-history-pdf-download'),word=body.querySelector('#cya-history-word-download'),preview=body.querySelector('#history-word-preview');
    const stillOpen=()=>visible()&&pdf.isConnected;
    const share=body.querySelector('#cya-history-pdf-share');
    word.onclick=async()=>{
      if(word.disabled||!stillOpen())return;
      word.disabled=true;
      try{
        const result=await cyaTransferContract(new Blob([bytes],{type:DOCX_MIME}),'Contrato-y-pagare-'+String(id).slice(0,8)+'.docx',stillOpen);
        if(stillOpen())cyaContractTransferNotice(result);
      }finally{word.disabled=false;}
    };
    const clientName=String(entry.campos?.CLIENTE_NOMBRE||'').trim()||c.nombre;
    let preparedShare=null;
    const transfer=async shouldShare=>{
      if(pdf.disabled||!stillOpen())return;
      const api=window.CyaContractDownload,button=shouldShare?share:pdf;
      if(!api)return showToast('Recarga el CRM para abrir el PDF. También puedes descargar el Word original.','warn');
      pdf.disabled=share.disabled=true;button.textContent='Preparando PDF…';
      try{
        const name=api.fileName(clientName);
        const blob=(shouldShare&&preparedShare)||(await api.render(bytes)).blob;
        if(!stillOpen())return;
        const result=await cyaTransferContract(blob,name,stillOpen,{share:shouldShare,api});
        if(stillOpen()){
          preparedShare=result==='retry'?blob:null;
          cyaContractTransferNotice(result);
        }
      }catch(_){
        if(stillOpen())showToast('No se pudo preparar esta versión en PDF. El Word original sigue disponible.','warn');
      }finally{
        pdf.disabled=share.disabled=false;button.textContent=shouldShare?'Compartir PDF':'Descargar PDF';
      }
    };
    pdf.onclick=()=>transfer(false);
    share.onclick=()=>transfer(true);
    try{await renderWordBytes(bytes,preview);}
    catch(_){if(stillOpen())preview.textContent='La vista previa no está disponible. Puedes descargar la versión guardada.';}
  }catch(e){
    if(visible()){body.textContent='No se pudo abrir el documento guardado.';showToast('No se pudo abrir la versión: '+e.message,'warn');}
  }
};
// DOCX sections use min-height, so text + signatures + bottom padding can
// exceed Letter and spill a visually empty fragment onto another physical page.
function prepararEstilosImpresionContrato(d){
  const style=d.createElement('style');style.id='crm-contract-print-fix';
  style.textContent='@page{size:letter;margin:0}html,body{margin:0!important;padding:0!important;background:#fff!important}body>.docx-wrapper{display:block!important;padding:0!important;background:#fff!important}body>.docx-wrapper>section.docx{box-sizing:border-box!important;margin:0 auto!important;box-shadow:none!important;overflow:visible!important;break-before:auto!important;page-break-before:auto!important;break-after:auto!important;page-break-after:auto!important}body>.docx-wrapper>section.docx+section.docx{break-before:page!important;page-break-before:always!important}';
  d.head.appendChild(style);
}
function ajustarPaginasImpresionContrato(d){
  const letterHeight=11*96,letterWidth=8.5*96;
  for(const page of d.querySelectorAll('body>.docx-wrapper>section.docx')){
    // Measure only after fonts and images finish loading. Scale the whole page
    // together, preserving headers, signatures, tables and every line of text.
    const height=Math.max(page.getBoundingClientRect().height,page.scrollHeight);
    const width=Math.max(page.getBoundingClientRect().width,page.scrollWidth);
    const scale=Math.min(1,(letterHeight-1)/height,letterWidth/width);
    page.style.zoom=String(scale);
  }
}

imprimirContrato=async function(){
  if(!wordContractCurrent)return imprimirContratoAnterior();
  try{
    await guardarContratoHistorial();
    const frame=document.createElement('iframe');frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';document.body.appendChild(frame);
    const d=frame.contentDocument;d.open();d.write('<!doctype html><html><head><meta charset="utf-8"><title>Contrato y pagaré</title></head><body></body></html>');d.close();
    await docx.renderAsync(wordContractCurrent.bytes,d.body,d.head,{className:'docx',inWrapper:true,breakPages:true,useBase64URL:true,renderHeaders:true,renderFooters:true,ignoreLastRenderedPageBreak:true});
    const wrapper=d.querySelector('body>.docx-wrapper');
    if(wrapper){
      const pages=[...wrapper.querySelectorAll(':scope > section.docx')];
      while(pages.length>1){
        const last=pages[pages.length-1];
        const bodyContent=last.cloneNode(true);
        bodyContent.querySelectorAll('header,footer,[class*=header],[class*=footer]').forEach(el=>el.remove());
        const meaningfulText=(bodyContent.textContent||'').replace(/\s+/g,'').length>0;
        const meaningfulContent=bodyContent.querySelector('img,table,svg,canvas,video,iframe,object,embed');
        if(meaningfulText||meaningfulContent)break;
        last.remove();pages.pop();
      }
    }
    prepararEstilosImpresionContrato(d);
    await d.fonts.ready;await Promise.all([...d.images].map(im=>im.complete?Promise.resolve():new Promise(resolve=>{im.onload=resolve;im.onerror=resolve;})));
    ajustarPaginasImpresionContrato(d);
    frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);
  }catch(e){showToast('No se pudo preparar la impresión: '+e.message,'warn');}
};

// Solicitud rechazada is an alternative branch after Solicitud realizada, not a mandatory step for approved requests.
const SOLICITUD_RECHAZADA_STAGE={id:'solicitud_rechazada',label:'Solicitud rechazada',short:'7·Rechazada'};
function conEtapaSolicitudRechazada(callback){
  const existing=STAGES_RETIRO.findIndex(s=>s.id===SOLICITUD_RECHAZADA_STAGE.id);if(existing>=0)return callback();
  const solicitud=STAGES_RETIRO.findIndex(s=>s.id==='solicitud_realizada');const pos=solicitud>=0?solicitud+1:STAGES_RETIRO.length;
  STAGES_RETIRO.splice(pos,0,SOLICITUD_RECHAZADA_STAGE);try{return callback();}finally{STAGES_RETIRO.splice(pos,1);}
}
const stageLabelContratoV3=stageLabel;
stageLabel=function(etapa,svc){return etapa==='solicitud_rechazada'?'Solicitud rechazada':stageLabelContratoV3(etapa,svc);};
const stageClsContratoV3=stageCls;
stageCls=function(etapa,svc){return etapa==='solicitud_rechazada'?'stage-5':stageClsContratoV3(etapa,svc);};
const renderPipelineContratoV3=renderPipeline;
renderPipeline=function(){return conEtapaSolicitudRechazada(()=>renderPipelineContratoV3());};
const openPerfilContratoV3=openPerfil;
openPerfil=function(id){
  const c=store.clientes.find(x=>x.id===id);
  if(c?.servicio==='retiro_desempleo'&&c.etapa==='solicitud_rechazada')conEtapaSolicitudRechazada(()=>openPerfilContratoV3(id));else openPerfilContratoV3(id);
  if(c?.servicio==='retiro_desempleo'&&c.etapa==='solicitud_realizada'){
    const current=document.querySelector('#perfil-body .profile-stage-current');
    if(current&&!document.getElementById('btn-solicitud-rechazada'))current.insertAdjacentHTML('beforeend',` <button class="btn" id="btn-solicitud-rechazada" style="margin-left:10px;color:var(--danger);border-color:rgba(239,68,68,.45);" onclick="marcarSolicitudRechazada('${id}')">Solicitud rechazada</button>`);
  }
};
async function marcarSolicitudRechazada(id){
  const original=store.clientes.find(x=>x.id===id);if(!original||original.servicio!=='retiro_desempleo'||original.etapa!=='solicitud_realizada')return;
  if(!confirm('¿Marcar la solicitud de '+original.nombre+' como rechazada?'))return;
  const c=JSON.parse(JSON.stringify(original));c.etapa='solicitud_rechazada';c.fechaSolicitudRechazada=fechaISOLocal(new Date());c.solicitudRechazadaEn=new Date().toISOString();addHist(c,'etapa','Solicitud rechazada');
  const pos=store.clientes.indexOf(original);store.clientes[pos]=c;
  try{await cloudSyncNow({throwOnError:true});closeModal('modal-perfil');renderPage(currentPage);showToast('Etapa: Solicitud rechazada','warn');}
  catch(e){showToast('El cambio quedó pendiente de sincronizar.','warn');}
}
async function avanzarSolicitudRechazadaADeposito(id){
  const original=store.clientes.find(x=>x.id===id);if(!original)return;
  const c=JSON.parse(JSON.stringify(original));
  if(c.montoAfore&&!c.estadoPago){const calc=calcComision(Number(c.montoAfore),c.servicio,c.asesorId,c);if(!tieneMontoFinanciero(c.honorarios))c.honorarios=calc.honorarios;if(!tieneMontoFinanciero(c.comision))c.comision=calc.comision;c.comisionCalc=calc.comision;c.estadoPago='Pendiente';}
  c.etapa='deposito_recibido';addHist(c,'etapa','Avanzó a: Depósito recibido · solicitud previamente rechazada');
  const pos=store.clientes.indexOf(original);store.clientes[pos]=c;
  try{await cloudSyncNow({throwOnError:true});closeModal('modal-perfil');renderPage(currentPage);showToast('Etapa: Depósito recibido','success');}
  catch(e){showToast('Avance pendiente de guardar. Conservamos el cambio para reintentar.','warn');}
}
const avanzarEtapaContratoV3=avanzarEtapa;
avanzarEtapa=async function(id){const c=store.clientes.find(x=>x.id===id);if(c?.servicio==='retiro_desempleo'&&c.etapa==='solicitud_rechazada')return avanzarSolicitudRechazadaADeposito(id);return avanzarEtapaContratoV3(id);};
function asegurarCausaSolicitudRechazada(){
  const select=document.getElementById('descarte-causa');if(!select||select.querySelector('option[value="solicitud_rechazada"]'))return;
  const option=document.createElement('option');option.value='solicitud_rechazada';option.textContent='Solicitud rechazada';const otros=select.querySelector('option[value="otros"]');select.insertBefore(option,otros||null);
}
asegurarCausaSolicitudRechazada();
const abrirDescarteContratoV3=abrirDescarte;
abrirDescarte=function(id){asegurarCausaSolicitudRechazada();return abrirDescarteContratoV3(id);};
const confirmarDescarteContratoV3=confirmarDescarte;
confirmarDescarte=function(){
  if(getVal('descarte-causa')==='solicitud_rechazada'){setVal('descarte-causa','otros');setVal('descarte-otros-texto','Solicitud rechazada');}
  return confirmarDescarteContratoV3();
};

// Any edit invalidates the generated snapshot so a previous version cannot be exported by mistake.
document.addEventListener('input',event=>{if(event.target.id?.startsWith('ct-')&&wordContractCurrent)invalidarContratoActual();});
