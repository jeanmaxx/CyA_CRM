/* CONSAR AFORE factsheets; CNBV ICAP September 2026 and consumer banking report.
 * Values intentionally preserve CRM naming for existing AFORE directory entries. */
(function(w){
 'use strict';
 const afores=['Azteca','Banamex','Coppel','Inbursa','Invercap','PensionISSSTE','Principal','Profuturo','SURA','XXI Banorte'];
 const banks=('Actinver|Afirme|Banca Mifel|Banco Azteca|Banco Base|Banco Bineo|Banco del Bajío|Banco del Bienestar|'+
 'Banco Inmobiliario Mexicano|Banco Plata|Banco S3|BanCoppel|Banamex|Bancrea|Banfeliz|Banjercito|Banorte|'+
 'Banregio|Bansí|Bankaool|Bank of America|Bank of China|Barclays|BBVA México|BIAfirme|BNP Paribas México|'+
 'Citi México|Compartamos Banco|Consubanco|Covalto|Credit Suisse|Dondé Banco|Hey Banco|HSBC|ICBC|Inbursa|'+
 'Intercam Banco|Invex|J.P. Morgan|Kapital|KEB Hana México|Mizuho Bank|Monex|MUFG Bank|Multiva|Nubank|'+
 'Openbank|Pagatodo|Revolut Bank|Sabadell|Santander|Scotiabank|Shinhan|Ualá|Ve por Más|Volkswagen Bank').split('|');
 const aliases={Banamex:'Citibanamex Banco Nacional de México',BanCoppel:'Coppel',
  'BBVA México':'Bancomer',Nubank:'Nu México', 'Banco del Bajío':'BanBajío Banbajio',
  'Ve por Más':'Bx+ BXMAS',Covalto:'Credijusto',Kapital:'Banco Autofin',
  'Dondé Banco':'Fundación Dondé', 'XXI Banorte':'Siglo 21 Banorte XXI'};
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 function search(type,query){
  return (type==='afore'?afores:banks).filter(n=>norm([type==='afore'?'Afore':'',n,aliases[n]||''].join(' ')).includes(norm(query)))
   .sort((a,b)=>a.localeCompare(b,'es-MX'));
 }
 function bind(field,type){
  if(!field||field.dataset.cyaCatalog)return;
  field.dataset.cyaCatalog='1';
  const doc=field.ownerDocument,wrap=doc.createElement('div'),button=doc.createElement('button'),list=doc.createElement('div');
  wrap.className='cya-catalog-control';button.type='button';button.className='btn';
  button.textContent='▾';button.setAttribute('aria-label','Mostrar todas las opciones de '+(type==='afore'?'AFORE':'banco'));
  list.className='cya-catalog-options';list.id=field.id+'-options';list.hidden=true;
  for(const el of [button,field]){el.setAttribute('aria-controls',list.id);el.setAttribute('aria-expanded','false');}
  field.removeAttribute('list');field.setAttribute('autocomplete','off');
  field.before(wrap);wrap.append(field,button,list);
  const show=open=>{list.hidden=!open;for(const el of [button,field])el.setAttribute('aria-expanded',String(open));};
  const make=(query)=>{
   list.replaceChildren();
   for(const name of search(type,query)){
    const option=doc.createElement('button');option.type='button';option.textContent=type==='afore'&&!['PensionISSSTE','XXI Banorte'].includes(name)?'Afore '+name:name;
    option.addEventListener('click',()=>{
     field.value=type==='banco'?name.toUpperCase():name;
     field.dispatchEvent(new w.Event('input',{bubbles:true}));
     show(false);field.focus();
     field.dispatchEvent(new w.Event('change',{bubbles:true}));
    });
    list.append(option);
   }
   show(Boolean(list.childElementCount));
  };
  button.addEventListener('click',()=>{if(list.hidden)make('');else show(false);});
  field.addEventListener('input',()=>make(field.value));
  wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))show(false);});
  wrap.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();show(false);field.focus();}
   if(e.key==='ArrowDown'&&e.target===field){e.preventDefault();if(list.hidden)make(field.value);(list.firstElementChild||button).focus();}
  });
 }
 w.CyaInstitutionCatalogs={afores:Object.freeze(afores),banks:Object.freeze(banks),search,bind};
})(window);
