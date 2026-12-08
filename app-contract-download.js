/* Local PDF download from the immutable Word bytes. No document leaves the browser. */
(function(root){
 'use strict';
 const LETTER_W=612,LETTER_H=792,MAX_PAGES=20;
 let rendererFlight=null;
 function fileName(clientName){
   const clean=String(clientName||'').normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ')
     .replace(/\s+/gu,' ').trim().replace(/[. ]+$/g,'').toLocaleUpperCase('es-MX');
   if(!clean)throw new Error('El documento no tiene un nombre de cliente');
   return 'CONTRATO Y PAGARE DE '+Array.from(clean).slice(0,130).join('').trim()+'.pdf';
 }
 function pagesToPdf(images){
   if(!Array.isArray(images)||!images.length||images.length>MAX_PAGES)throw new Error('Número de páginas no válido');
   const parts=[],enc=new TextEncoder(),offsets=[0];
   let length=0;
   const add=x=>{const payload=typeof x==='string'?enc.encode(x):x; parts.push(payload);length+=payload.byteLength;};
   const begin=id=>{offsets[id]=length;add(id+' 0 obj\n');};
   const end=()=>add('\nendobj\n');
   add('%PDF-1.4\n');add(new Uint8Array([37,226,227,207,211,10]));
   begin(1);add('<< /Type /Catalog /Pages 2 0 R >>');end();
   const ids=images.map((_,i)=>3+i*3);
   begin(2);add('<< /Type /Pages /Count '+images.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>');end();
   for(let i=0;i<images.length;i++){
     const {width,height,bytes}=images[i],id=ids[i];
     if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
        !(bytes instanceof Uint8Array)||bytes.length<4||bytes[0]!==255||bytes[1]!==216)throw Error('No se pudo convertir una página a PDF');
     const scale=Math.min(.75/2,LETTER_W/width,LETTER_H/height);
     const w=width*scale,h=height*scale,x=(LETTER_W-w)/2,y=LETTER_H-h;
     const stream='q\n'+[w,0,0,h,x,y].map(n=>n.toFixed(4)).join(' ')+' cm\n/Im0 Do\nQ\n';
     begin(id);add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 '+
       (id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');end();
     begin(id+1);add('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+
       ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');
     add(bytes);add('\nendstream');end();
     begin(id+2);add('<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'endstream');end();
   }
   const xref=length;
   add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
   for(const offset of offsets.slice(1))add(String(offset).padStart(10,'0')+' 00000 n \n');
   add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
   return new Blob(parts,{type:'application/pdf'});
 }
 function renderer(){
   if(typeof root.html2canvas==='function')return Promise.resolve(root.html2canvas);
   if(!rendererFlight)rendererFlight=new Promise((resolve,reject)=>{
     const s=root.document.createElement('script');
     s.src='/vendor/html2canvas-1.4.1.min.js';
     s.onload=()=>typeof root.html2canvas==='function'?resolve(root.html2canvas):reject(Error('No se pudo cargar el generador local'));
     s.onerror=()=>reject(Error('No se pudo cargar el generador local'));
     root.document.head.append(s);
   }).catch(e=>{rendererFlight=null;throw e;});
   return rendererFlight;
 }
 function meaningful(page){
   const body=page.cloneNode(true);
   body.querySelectorAll('header,footer,[class*=header],[class*=footer]').forEach(e=>e.remove());
   return Boolean(body.textContent.trim()||body.querySelector('img,table,svg,canvas'));
 }
 function hasInk(canvas){
   const ctx=canvas.getContext('2d');
   if(!ctx)return false;
   const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
   let ink=0;
   for(let i=0;i<data.length;i+=16){
     if(data[i]<215||data[i+1]<215||data[i+2]<215){if(++ink>=40)return true;}
   }
   return false;
 }
 function normalizeDocxImage(src){
   const match=/^data:application\/octet-stream;base64,(.*)$/i.exec(src);
   if(!match)return src;
   const b64=match[1];
   const type=b64.startsWith('/9j/')?'jpeg':b64.startsWith('iVBORw0KGgo')?'png':
     b64.startsWith('R0lGOD')?'gif':b64.startsWith('Qk')?'bmp':
     /^UklGR.{7}XRUJQ/.test(b64)?'webp':null;
   if(!type)throw Error('No se reconoció una imagen de la plantilla. Usa Imprimir / PDF.');
   return 'data:image/'+type+';base64,'+b64;
 }
 async function render(bytes){
   const renderCanvas=await renderer();
   if(!(bytes instanceof Uint8Array)||!bytes.length||!root.docx?.renderAsync)throw Error('La versión Word no está disponible');
   const iframe=root.document.createElement('iframe');iframe.title='Conversión local de contrato';
   iframe.setAttribute('aria-hidden','true');iframe.tabIndex=-1;
   iframe.style.cssText='position:fixed;width:816px;height:1056px;left:-12000px;top:0;border:0;pointer-events:none';
   root.document.body.append(iframe);
   try{
     const d=iframe.contentDocument;
     await root.docx.renderAsync(bytes,d.body,d.head,{className:'docx',inWrapper:true,breakPages:true,
       ignoreLastRenderedPageBreak:true,useBase64URL:true,renderHeaders:true,renderFooters:true,renderFootnotes:true});
     const style=d.createElement('style');
     style.textContent='html,body{margin:0!important;padding:0!important;background:#fff!important}body>.docx-wrapper{display:block!important;padding:0!important;background:#fff!important}body>.docx-wrapper>section.docx{box-sizing:border-box!important;margin:0!important;box-shadow:none!important;overflow:visible!important;background:#fff!important}';
     d.head.append(style);
     const pages=[...d.querySelectorAll('body>.docx-wrapper>section.docx')];
     while(pages.length>1&&!meaningful(pages.at(-1)))pages.pop().remove();
     if(!pages.length||pages.length>MAX_PAGES||!pages.every(meaningful))throw Error('No se pudo verificar el contenido de las páginas');
     if(d.fonts?.ready)await d.fonts.ready;
     await Promise.all([...d.images].map(async img=>{
       const original=img.getAttribute('src')||'';
       const src=normalizeDocxImage(original);
       if(src!==original)img.src=src;
       await img.decode();
     }));
     const images=[];
     for(const page of pages){
       const rect=page.getBoundingClientRect(),width=Math.ceil(Math.max(rect.width,page.scrollWidth)),height=Math.ceil(Math.max(rect.height,page.scrollHeight));
       if(width<400||height<500||width>1800||height>2100)throw Error('Una página tiene dimensiones fuera del formato del contrato');
       const canvas=await renderCanvas(page,{scale:2,backgroundColor:'#fff',logging:false,useCORS:false,allowTaint:false,
         width,height,windowWidth:816,windowHeight:1056,
         onclone:(cloned)=>{cloned.documentElement.style.overflow='visible';}});
       if(!hasInk(canvas))throw Error('Una página salió vacía; usa Imprimir / PDF para esta versión');
       const {width:cw,height:ch}=canvas;
       const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.98));
       if(!blob)throw Error('No se pudo crear una página del PDF');
       images.push({width:cw,height:ch,bytes:new Uint8Array(await blob.arrayBuffer())});
       canvas.width=canvas.height=1;
     }
     return {blob:pagesToPdf(images),pageCount:images.length};
   }finally{iframe.remove();}
 }
 function save(blob,name){
   const href=root.URL.createObjectURL(blob),a=root.document.createElement('a');a.href=href;a.download=name;
   root.document.body.append(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(href),60000);
 }
 const api={fileName,pagesToPdf,render,save};
 if(root)root.CyaContractDownload=api;
 if(typeof module==='object'&&module.exports)module.exports={...api,normalizeDocxImage};
})(typeof window==='undefined'?null:window);
