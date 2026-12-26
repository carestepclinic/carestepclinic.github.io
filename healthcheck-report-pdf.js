/* Render the already paginated report locally, without opening the system print dialog. */
(()=>{
 'use strict';
 const svgNamespace='http://www.w3.org/2000/svg';
 const cssPixelsPerMm=96/25.4,pointsPerMm=72/25.4;
 const sheetWidth=210*cssPixelsPerMm,sheetHeight=297*cssPixelsPerMm;
 const pdfWidth=210*pointsPerMm,pdfHeight=297*pointsPerMm;
 const outputStyle=`
  body{margin:0!important;background:#fff!important}
  #report-pages{margin:0!important;width:auto!important;height:auto!important}
  #report-pages .pagedjs_pages{transform:none!important;zoom:1!important}
  .pagedjs_page{margin:0!important;box-shadow:none!important}
  [data-original-view]{outline:none!important}
  .pagedjs_margin-content[data-pdf-page-label]::after{content:attr(data-pdf-page-label)!important}
 `;

 function dataUrl(blob){
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(reader.error);
   reader.readAsDataURL(blob);
  });
 }

 function captureLinks(sheets){
  const targets=new Map();
  for(const [index,sheet] of sheets.entries()){
   const box=sheet.getBoundingClientRect();
   for(const node of sheet.querySelectorAll('[id]')){
    if(!targets.has(node.id))targets.set(node.id,{index,top:(node.getBoundingClientRect().top-box.top)/box.height});
   }
  }
  return sheets.map(sheet=>{
   const box=sheet.getBoundingClientRect();
   const links=[];
   for(const link of sheet.querySelectorAll('a[href^="#"]')){
    const target=targets.get(link.getAttribute('href').slice(1));
    if(!target)continue;
    for(const rect of link.getClientRects()){
     const left=Math.max(0,(rect.left-box.left)/box.width),right=Math.min(1,(rect.right-box.left)/box.width);
     const top=Math.max(0,(rect.top-box.top)/box.height),bottom=Math.min(1,(rect.bottom-box.top)/box.height);
     if(left<right&&top<bottom)links.push({target,rect:[left*pdfWidth,(1-bottom)*pdfHeight,right*pdfWidth,(1-top)*pdfHeight]});
    }
   }
   return links;
  });
 }

 async function inlineImages(sheet,cache){
  for(const image of sheet.querySelectorAll('img[src]')){
   if(image.hidden){image.remove();continue;}
   const url=image.src;
   if(!url.startsWith('data:image/')){
    if(!cache.has(url))cache.set(url,fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(15000)}).then(response=>{
     if(!response.ok)throw Error('PDF에 넣을 사진을 불러오지 못했습니다.');
     return response.blob();
    }).then(blob=>{
     if(!/^image\/(?:png|jpeg|webp|gif|avif)$/i.test(blob.type))throw Error('PDF에 넣을 사진 형식을 확인할 수 없습니다.');
     return dataUrl(blob);
    }));
    image.src=await cache.get(url);
   }
   image.removeAttribute('srcset');
  }
 }

 async function renderSheet(sheet,index,total,css,images,monochrome){
  await inlineImages(sheet,images);
  const totalLabel=sheet.querySelector('.pagedjs_margin-bottom-right .pagedjs_margin-content');
  if(totalLabel)totalLabel.dataset.pdfPageLabel=(index+1)+' / '+total;
  const svg=document.createElementNS(svgNamespace,'svg');
  svg.setAttribute('width',String(Math.round(sheetWidth*2)));
  svg.setAttribute('height',String(Math.round(sheetHeight*2)));
  svg.setAttribute('viewBox','0 0 '+sheetWidth+' '+sheetHeight);
  const foreign=document.createElementNS(svgNamespace,'foreignObject');
  foreign.setAttribute('width',String(sheetWidth));foreign.setAttribute('height',String(sheetHeight));svg.append(foreign);
  const body=document.createElement('body'),style=document.createElement('style'),container=document.createElement('div');
  body.dataset.reportReady='true';style.textContent=css;container.id='report-pages';container.className='report-pages';
  const wrapper=document.createElement('div');wrapper.className='pagedjs_pages';
  wrapper.style.setProperty('--pagedjs-page-count',String(total));
  wrapper.append(sheet);container.append(wrapper);body.append(style,container);foreign.append(body);

  // SVG image rendering uses the browser's own HTML layout and the embedded report font.
  const image=new Image();
  image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  try{
   const context=canvas.getContext('2d');
   if(!context)throw Error('이 브라우저에서 PDF 페이지를 그릴 수 없습니다.');
   context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);
   if(monochrome)context.filter='grayscale(1)';
   context.drawImage(image,0,0);
   const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
   if(!pixels.some((value,index)=>index%4!==3&&value<235))throw Error('PDF 페이지가 비어 있어 다운로드를 중단했습니다.');
   const jpeg=!!sheet.querySelector('figure img');
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,jpeg?'image/jpeg':'image/png',0.96));
   if(!blob)throw Error('PDF 페이지를 저장할 수 없습니다.');
   return {bytes:await blob.arrayBuffer(),jpeg};
  }finally{canvas.width=0;canvas.height=0;}
 }

 async function create(P,{pages,fontUrl,title,monochrome,current,progress}){
  const sheets=[...pages.querySelectorAll('.pagedjs_page')];
  if(!sheets.length)throw Error('보고서 페이지가 준비되지 않았습니다.');
  const links=captureLinks(sheets);
  const copies=sheets.map(sheet=>{
   const copy=sheet.cloneNode(true);
   copy.querySelectorAll('[data-report-card-title]').forEach(button=>button.remove());
   return copy;
  });
  const styles=[...document.styleSheets].flatMap(sheet=>[...sheet.cssRules].map(rule=>rule.cssText)).join('\n');
  const fontResponse=await fetch(fontUrl,{credentials:'same-origin',signal:AbortSignal.timeout(15000)});
  if(!fontResponse.ok)throw Error('PDF 글꼴을 불러오지 못했습니다.');
  const font=await dataUrl(new Blob([await fontResponse.arrayBuffer()],{type:'font/woff2'}));
  const css=styles.replaceAll(fontUrl,font)+outputStyle;
  const pdf=await P.PDFDocument.create();
  pdf.setTitle(title);pdf.setCreator('CARESTEP CLINIC');pdf.setLanguage('ko-KR');
  const pdfPages=copies.map(()=>pdf.addPage([pdfWidth,pdfHeight])),images=new Map();
  for(const [index,sheet] of copies.entries()){
   if(!current())throw Error('보고서 구성이 바뀌었습니다. 최신 미리보기를 확인하고 다시 다운로드해주세요.');
   progress(index+1,copies.length);
   const {bytes,jpeg}=await renderSheet(sheet,index,copies.length,css,images,monochrome);
   const image=jpeg?await pdf.embedJpg(bytes):await pdf.embedPng(bytes);
   pdfPages[index].drawImage(image,{x:0,y:0,width:pdfWidth,height:pdfHeight});
  }
  for(const [index,annotations] of links.entries()){
   if(!annotations.length)continue;
   pdfPages[index].node.set(P.PDFName.of('Annots'),pdf.context.obj(annotations.map(({target,rect})=>pdf.context.register(pdf.context.obj({
    Type:'Annot',Subtype:'Link',Rect:rect,Border:[0,0,0],
    Dest:[pdfPages[target.index].ref,'XYZ',0,Math.max(0,Math.min(1,1-target.top))*pdfHeight,null]
   })))));
  }
  return await pdf.save();
 }

 window.CarestepHealthcheckPDF={create};
})();
