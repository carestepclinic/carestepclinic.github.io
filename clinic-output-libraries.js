/* Optional output tools must never block login or clinical editing. */
(function(g){'use strict';
 const definitions={zip:{name:'JSZip',url:'jszip-3.10.1.min.js?v=3.10.1',label:'ZIP'},pdf:{name:'html2pdf',url:'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js',label:'PDF·이미지'},qr:{name:'QRCode',url:'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',label:'QR'}};
 const pending=new Map();
 function ensure(kind){
  const spec=definitions[kind];if(!spec)return Promise.reject(Error('지원하지 않는 출력 기능입니다.'));
  if(typeof g[spec.name]==='function')return Promise.resolve(g[spec.name]);
  if(pending.has(kind))return pending.get(kind);
  const work=new Promise((resolve,reject)=>{
   const script=document.createElement('script');let timer,done=false;
   const finish=ok=>{if(done)return;done=true;clearTimeout(timer);script.onload=script.onerror=null;
    if(ok&&typeof g[spec.name]==='function')resolve(g[spec.name]);
    else{script.remove();reject(Error(spec.label+' 기능을 불러오지 못했습니다. 입력은 유지됩니다. 잠시 후 다시 시도해주세요.'));}
   };
   script.async=true;script.src=spec.url;script.onload=()=>finish(true);script.onerror=()=>finish(false);
   timer=setTimeout(()=>finish(false),15000);document.head.appendChild(script);
  });
  pending.set(kind,work);work.then(()=>{if(pending.get(kind)===work)pending.delete(kind);},()=>{if(pending.get(kind)===work)pending.delete(kind);});return work;
 }
 g.CarestepOutputLibraries={ensure};
})(window);
