/* A4 page snapshots keep handwritten marks aligned across devices and printing. */
(function(g){'use strict';
 const W=794,H=1123,MAX=1100000,colors=['#163d3b','#a12e2e','#2563eb','#f4d35e'];
 const roundCoordinate=n=>Math.round(n*10000)/10000;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 function context(body){const x={...body};for(const k of ['annotations','signatures','confirmations'])delete x[k];return canonical(x);}
 async function sourceHash(body){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(context(body))))].map(x=>x.toString(16).padStart(2,'0')).join('');}
 function validate(v){
  if(v==null)return null;const fail=()=>{throw Error('동의서 필기 자료의 형식 또는 용량을 확인해주세요.');};
  if(v.version!==1||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>20||!Array.isArray(v.strokes)||v.strokes.length>600||!/^[a-f0-9]{64}$/.test(v.sourceHash||'')||JSON.stringify(v).length>MAX)fail();
  const num=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
  const pages=v.pages.map(p=>{if(!p||typeof p!=='object'||typeof p.image!=='string'||!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/=]+$/.test(p.image)||!Array.isArray(p.slots)||p.slots.length>8)fail();return {image:p.image,slots:p.slots.map(s=>{if(!s||typeof s!=='object'||!['doctor','guardian','date','status'].includes(s.kind)||!Array.isArray(s.rect)||s.rect.length!==4||!s.rect.every(num)||s.rect[2]<=0||s.rect[3]<=0||s.rect[0]+s.rect[2]>1.001||s.rect[1]+s.rect[3]>1.001)fail();return {kind:s.kind,rect:s.rect.map(n=>Math.round(n*10000)/10000)};})};});
  if(pages.flatMap(p=>p.slots).filter(s=>s.kind==='doctor').length!==1||pages.flatMap(p=>p.slots).filter(s=>s.kind==='guardian').length!==1)fail();
  let count=0;const strokes=v.strokes.map(s=>{if(!s||typeof s!=='object'||!Number.isInteger(s.page)||!pages[s.page]||!['pen','highlight'].includes(s.tool)||!colors.includes(s.color)||!Array.isArray(s.points)||s.points.length<1||s.points.length>1500)fail();count+=s.points.length;if(count>18000)fail();const points=s.points.map(p=>{if(!Array.isArray(p)||p.length!==2||!p.every(num))fail();return p.map(roundCoordinate);});return {page:s.page,tool:s.tool,color:s.color,points};});
  return {version:1,sourceHash:v.sourceHash,pages,strokes};
 }
 function inkSVG(strokes,page){return '<svg class="ci-ink" viewBox="0 0 '+W+' '+H+'" aria-hidden="true">'+strokes.filter(s=>s.page===page).map(s=>{const p=s.points.map(p=>(p[0]*W).toFixed(2)+','+(p[1]*H).toFixed(2)).join(' ');return s.points.length===1?'<circle cx="'+s.points[0][0]*W+'" cy="'+s.points[0][1]*H+'" r="'+(s.tool==='highlight'?7:1.5)+'" fill="'+s.color+'" opacity="'+(s.tool==='highlight'?.32:1)+'"/>':'<polyline points="'+p+'" fill="none" stroke="'+s.color+'" stroke-width="'+(s.tool==='highlight'?14:2.5)+'" opacity="'+(s.tool==='highlight'?.32:1)+'" stroke-linecap="round" stroke-linejoin="round"/>';}).join('')+'</svg>';}
 function slotHTML(s,d,svg){const [x,y,w,h]=s.rect,style='left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%;';let text='';if(s.kind==='doctor'||s.kind==='guardian')text=d.body.signatures?.[s.kind]?.length?svg(d.body.signatures[s.kind]):'<span>서명 전</span>';else if(s.kind==='date')text=d.signedAt?'동의 일시: '+new Date(d.signedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):'서명 완료 시 동의 일시가 기록됩니다.';else text=d.status==='signed'?'서명 완료':d.status==='void'?'철회·사용 중지':'서명 전 검토용';return '<div class="ci-slot ci-slot-'+s.kind+'" style="'+style+'">'+(s.kind==='doctor'||s.kind==='guardian'?text:esc(text))+'</div>';}
 function pagesHTML(d,svg=()=>'',editable=false){const a=validate(d.body.annotations);if(!a)return '';return a.pages.map((p,i)=>'<section class="ci-page su-a4-page" data-ink-page="'+i+'"><img class="ci-base" src="'+p.image+'" alt="'+esc('동의서 '+(i+1)+'쪽 · 본문과 필기')+'">'+inkSVG(a.strokes,i)+p.slots.map(s=>slotHTML(s,d,svg)).join('')+(editable?'<div class="ci-draw" data-ink-draw="'+i+'" aria-label="'+(i+1)+'쪽 필기 영역"></div>':'')+'</section>').join('');}
 function documentHTML(d,{svg,original=''}){return '<div class="ci-document">'+(d.status==='void'?'<p class="su-warning">철회·사용 중지 · '+esc(d.voidReason)+'</p>':'')+'<p class="ci-notice">'+(d.status==='draft'?'필기 포함 · 아래 내용을 확인한 뒤 서명해주세요.':'필기와 서명이 포함된 보관 원본')+'</p><div class="ci-saved-pages">'+pagesHTML(d,svg)+'</div>'+(original?'<details class="ci-text-copy"><summary>본문 텍스트 보기</summary>'+original+'</details>':'')+'</div>';}
 function pageBox(rect,parent){return [(rect.left-parent.left)/parent.width,(rect.top-parent.top)/parent.height,rect.width/parent.width,rect.height/parent.height].map(n=>Math.max(0,Math.min(1,n)));}
 async function rasterizer(){
  for(const [name,file] of [['html2canvas','html2canvas-1.4.1.min.js'],['pako','pako-deflate-2.1.0.min.js'],['UPNG','upng-2.1.0.js']])if(!g[name])await new Promise((resolve,reject)=>{let s=document.querySelector('script[data-consent-library="'+name+'"]');if(s){s.addEventListener('load',resolve,{once:true});s.addEventListener('error',reject,{once:true});return;}s=document.createElement('script');s.dataset.consentLibrary=name;s.src=new URL(file,document.querySelector('script[src*="consent-ink.js"]')?.src||document.baseURI).href;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error('필기 화면 준비 실패 · 다시 열어주세요.'));};document.head.append(s);});return g.html2canvas;
 }
 function compactPNG(canvas){const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),bytes=new Uint8Array(g.UPNG.encode([pixels.data.buffer],canvas.width,canvas.height,256));let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return 'data:image/png;base64,'+btoa(binary);}
 async function capture(d,html,identity,notice){
  const render=await rasterizer(),frame=document.createElement('iframe');frame.className='ci-capture';frame.setAttribute('aria-hidden','true');document.body.append(frame);const fd=frame.contentDocument;
  try{await new Promise((resolve,reject)=>{frame.onload=resolve;frame.onerror=reject;fd.open();fd.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="'+esc(document.querySelector('link[href*="clinic-support.css"]')?.href||new URL('clinic-support.css',document.baseURI).href)+'"></head><body class="su-print su-paged-print"></body></html>');fd.close();});if(fd.fonts)await fd.fonts.ready;g.ConsentPagination.paginate(fd,html,identity);if(fd.fonts)await fd.fonts.ready;
   const nodes=[...fd.querySelectorAll('.su-a4-page')];if(nodes.length>20)throw Error('필기 문서는 최대 20쪽입니다. 설명을 나누어 작성해주세요.');const pages=[];
   for(const [i,node]of nodes.entries()){
    notice.textContent=(i+1)+' / '+nodes.length+'쪽 필기 화면 준비 중…';const box=node.getBoundingClientRect(),slots=[];
    for(const el of node.querySelectorAll('[data-ink-signature],[data-ink-date],.su-status,.su-warning')){if(el.matches('.su-warning'))continue;const kind=el.dataset.inkSignature||(el.hasAttribute('data-ink-date')?'date':'status');slots.push({kind,rect:pageBox(el.getBoundingClientRect(),box)});el.style.visibility='hidden';}
    const canvas=await render(node,{scale:2,backgroundColor:'#ffffff',logging:false,useCORS:false,windowWidth:900,scrollX:0,scrollY:0});pages.push({image:compactPNG(canvas),slots});canvas.width=canvas.height=0;
    if(JSON.stringify(pages).length>MAX-120000)throw Error('필기 원본 용량이 큽니다. 설명을 나누어 작성한 뒤 다시 시도해주세요.');
   }
   return validate({version:1,sourceHash:await sourceHash(d.body),pages,strokes:[]});
  }finally{frame.remove();}
 }
 function blocked(point,slots){return slots.some(s=>{const [x,y,w,h]=s.rect;return point[0]>=x&&point[0]<=x+w&&point[1]>=y&&point[1]<=y+h;});}
 function hit(stroke,p,tolerance=.014){const x=p[0]*W,y=p[1]*H;return stroke.points.some((q,i)=>{const a=stroke.points[Math.max(0,i-1)],ax=a[0]*W,ay=a[1]*H,dx=q[0]*W-ax,dy=q[1]*H-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x-ax-t*dx,y-ay-t*dy)<W*tolerance;});}
 async function open({doc,html,identity,svg,save,onClose=()=>{}}){
  if(doc.status!=='draft'||doc.deleted)throw Error('서명 완료된 원본에는 필기할 수 없습니다.');
  const dialog=document.createElement('dialog');dialog.className='ci-editor';dialog.setAttribute('aria-label','동의서 본문 필기');dialog.innerHTML='<header><div><h2>동의서에 펜으로 표시</h2><p>필기 저장 후 수의사·보호자 서명을 받으세요. 서명란과 동의 일시는 필기에서 제외됩니다.</p></div><button type="button" data-ink-close>닫기</button></header><div class="ci-tools"><div role="group" aria-label="필기 도구">'+[['move','이동'],['pen','펜'],['highlight','형광펜'],['erase','지우개']].map(([k,t])=>'<button type="button" data-ink-tool="'+k+'" aria-pressed="'+(k==='move')+'">'+t+'</button>').join('')+'</div><label>펜 색상<select data-ink-color><option value="#163d3b">짙은 청록</option><option value="#a12e2e">빨강</option><option value="#2563eb">파랑</option></select></label><button type="button" data-ink-undo disabled>실행 취소</button><button type="button" data-ink-redo disabled>다시 실행</button><fieldset class="ci-touch"><legend>손가락 동작</legend><label><input type="checkbox" data-ink-touch disabled>손가락으로도 쓰기</label><span class="ci-touch-state" data-ink-touch-state aria-live="polite">문서 이동</span></fieldset><label>배율<select data-ink-zoom><option value="fit">화면에 맞춤</option><option value="1">100%</option><option value="1.25">125%</option></select></label></div><p class="ci-edit-status" role="status" data-ink-status>필기 화면 준비 중…</p><div class="ci-scroll"><div class="ci-pages"></div></div><footer><button type="button" data-ink-save disabled>필기 저장</button></footer>';
  document.body.append(dialog);dialog.showModal();const q=s=>dialog.querySelector(s),notice=q('[data-ink-status]'),saveButton=q('[data-ink-save]'),scroller=q('.ci-scroll'),host=q('.ci-pages');let value,savedStrokeCount,savedStrokes,history=[],future=[],active=null,pan=null,mode='move',changed=false,saving=false,closed=false;
  const toolButtons=[...dialog.querySelectorAll('[data-ink-tool]')],touch=q('[data-ink-touch]'),touchState=q('[data-ink-touch-state]');
  const syncInputMode=()=>{
   dialog.dataset.inkMode=mode;
   for(const button of toolButtons)button.setAttribute('aria-pressed',String(button.dataset.inkTool===mode));
   touch.disabled=saving||mode==='move';
   const fingerWrites=mode!=='move'&&touch.checked;
   touchState.dataset.action=fingerWrites?'write':'move';
   const label=fingerWrites?'필기':'문서 이동';
   if(touchState.textContent!==label)touchState.textContent=label;
  };
  for(const button of toolButtons)button.onclick=()=>{
   if(saving)return;
   mode=button.dataset.inkTool;syncInputMode();
   if(host.childElementCount&&!changed&&!value.strokes.length)update();
  };
  touch.onchange=syncInputMode;syncInputMode();
  const unload=e=>{if(changed){e.preventDefault();e.returnValue='';}};g.addEventListener('beforeunload',unload);
  const close=(force=false)=>{
   if(closed)return true;
   if(!force){
    if(saving)return false;
    finishStroke();
    if(changed&&!g.confirm('저장하지 않은 필기를 버리고 닫을까요?'))return false;
   }
   closed=true;g.removeEventListener('beforeunload',unload);resizeObserver?.disconnect();dialog.close();dialog.remove();onClose();return true;
  };let resizeObserver;
  q('[data-ink-close]').onclick=()=>close();dialog.oncancel=e=>{e.preventDefault();close();};
  const setEditNotice=(message,state)=>{
   notice.dataset.csState=state;
   notice.textContent=changed&&!saving
    ?message+' 저장하면 입력한 서명은 다시 입력하고, 체크한 확인 항목은 다시 선택해야 합니다.'
    :message;
  };
  const update=()=>{
   syncInputMode();q('[data-ink-undo]').disabled=!history.length||saving;q('[data-ink-redo]').disabled=!future.length||saving;saveButton.disabled=!changed||saving;
   setEditNotice(changed?'저장하지 않은 필기입니다.':value?.strokes.length?'저장된 필기 · 수정 후 다시 저장하세요.':mode==='move'?'필기할 도구를 선택하세요.':mode==='erase'?'지울 필기에 도구를 대세요.':'동의서 본문에 필기할 수 있습니다.',changed?'attention':'neutral');
  };
  const draw=page=>{const el=host.querySelector('[data-ink-page="'+page+'"]');if(el)el.querySelector('.ci-ink').outerHTML=inkSVG(value.strokes,page);};
  const push=()=>{history.push(structuredClone(value.strokes));if(history.length>30)history.shift();future=[];};
  const refreshChanges=()=>{
   changed=value.strokes.length!==savedStrokeCount||JSON.stringify(value.strokes,(_,v)=>typeof v==='number'?roundCoordinate(v):v)!==savedStrokes;
   update();
  };
  const eraseAt=(page,point)=>{
   const remaining=value.strokes.filter(s=>s.page!==page||!hit(s,point));
   if(remaining.length===value.strokes.length)return;
   if(!active.erased)push();
   active.erased=true;value.strokes=remaining;
   draw(page);refreshChanges();
  };
  const finishStroke=()=>{
   if(!active)return;
   const wasDrawing=!!active.stroke;
   active=null;
   if(wasDrawing)refreshChanges();
  };
  const zoom=()=>{const n=q('[data-ink-zoom]').value,scale=n==='fit'?Math.min(1,Math.max(.2,(scroller.clientWidth-24)/W)):Number(n);for(const p of host.querySelectorAll('.ci-page')){p.style.transform='scale('+scale+')';p.parentElement.style.width=W*scale+'px';p.parentElement.style.height=H*scale+'px';}};
  try{
   value=doc.body.annotations?validate(structuredClone(doc.body.annotations)):await capture(doc,html,identity,notice);if(closed)return;
   if(value.sourceHash!==await sourceHash(doc.body))throw Error('본문이 변경되어 저장된 필기를 적용할 수 없습니다. 내용을 확인해주세요.');
   savedStrokeCount=value.strokes.length;savedStrokes=JSON.stringify(value.strokes);
   host.innerHTML=pagesHTML({...doc,body:{...doc.body,annotations:value}},svg,true);for(const p of host.querySelectorAll('.ci-page')){const wrap=document.createElement('div');wrap.className='ci-sheet';p.before(wrap);wrap.append(p);}
   q('[data-ink-zoom]').onchange=zoom;resizeObserver=new ResizeObserver(zoom);resizeObserver.observe(scroller);zoom();
   for(const surface of host.querySelectorAll('[data-ink-draw]')){
    const page=Number(surface.dataset.inkDraw),pos=e=>{const r=surface.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];};
    surface.onpointerdown=e=>{
     if(saving||mode==='move'||active||pan||e.button!==0)return;
     surface.setPointerCapture(e.pointerId);
     if(e.pointerType==='touch'&&!touch.checked){pan={id:e.pointerId,y:e.clientY,x:e.clientX};return;}
     e.preventDefault();const point=pos(e);
     if(blocked(point,value.pages[page].slots))return;
     if(mode==='erase'){active={id:e.pointerId};eraseAt(page,point);return;}
     if(value.strokes.length>=600||value.strokes.reduce((n,s)=>n+s.points.length,0)>=16500){
      setEditNotice('필기 한도에 도달했습니다. 불필요한 필기를 지워주세요.','attention');return;
     }
     push();
     const stroke={page,tool:mode==='highlight'?'highlight':'pen',color:mode==='highlight'?'#f4d35e':q('[data-ink-color]').value,points:[point]};
     active={id:e.pointerId,stroke};value.strokes.push(stroke);draw(page);refreshChanges();
    };
    surface.onpointermove=e=>{
     if(pan?.id===e.pointerId){scroller.scrollTop+=pan.y-e.clientY;scroller.scrollLeft+=pan.x-e.clientX;pan={id:e.pointerId,y:e.clientY,x:e.clientX};return;}
     if(active?.id!==e.pointerId)return;
     e.preventDefault();const point=pos(e);
     if(blocked(point,value.pages[page].slots)){finishStroke();return;}
     if(!active.stroke){eraseAt(page,point);return;}
     const points=active.stroke.points,last=points.at(-1);
     if(points.length>=1500||Math.hypot((last[0]-point[0])*W,(last[1]-point[1])*H)<=1)return;
     points.push(point);draw(page);
     if(!changed)refreshChanges();
    };
    surface.onpointerup=surface.onpointercancel=surface.onlostpointercapture=e=>{if(active?.id===e.pointerId)finishStroke();if(pan?.id===e.pointerId)pan=null;};
   }
   q('[data-ink-undo]').onclick=()=>{if(!history.length||saving)return;active=null;future.push(value.strokes);value.strokes=history.pop();value.pages.forEach((_,i)=>draw(i));refreshChanges();};
   q('[data-ink-redo]').onclick=()=>{if(!future.length||saving)return;active=null;history.push(value.strokes);value.strokes=future.pop();value.pages.forEach((_,i)=>draw(i));refreshChanges();};
   saveButton.onclick=async()=>{
    finishStroke();
    if(saving||!changed)return;
    try{
     const clean=value.strokes.length?validate(value):null;
     saving=true;dialog.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);
     setEditNotice('필기 원본 저장 중…','current');
     await save(clean);changed=false;saving=false;close();
    }catch(e){
     saving=false;dialog.querySelectorAll('button,input,select').forEach(e=>e.disabled=false);
     update();setEditNotice('저장하지 못했습니다. 필기를 유지하고 있습니다. '+e.message,'error');
    }
   };update();
  }catch(e){notice.dataset.csState='error';notice.textContent=e.message;saveButton.disabled=true;}
  return {close,dispose:()=>close(true),isOpen:()=>!closed};
 }
 g.ConsentInk={capture,validate,context,sourceHash,inkSVG,pagesHTML,documentHTML,open,blocked,hit};if(typeof module==='object')module.exports=g.ConsentInk;
})(typeof window==='undefined'?globalThis:window);
