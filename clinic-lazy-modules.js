/* Load optional screen definitions once; controllers and drafts stay in PracticeTools. */
(function(g){
 'use strict';
 const manifest=JSON.parse(document.getElementById('clinic-module-manifest')?.textContent||'{}');
 const loaded=new Set(),pending=new Map(),preloaded=new Map(),stylesPending=new Map(),stylesReady=new Set();
 const styles=group=>[...document.querySelectorAll('link[data-clinic-style~="'+group+'"]')];
 function loadStyle(link,warm=false,priority){
  // A prepared stylesheet can download before navigation without affecting the current view.
  if(!warm)link.removeAttribute('media');
  if(stylesReady.has(link))return Promise.resolve();
  if(priority==='high'){link.fetchPriority='high';preloadAsset(link.dataset.href,'style',priority);}
  if(stylesPending.has(link))return stylesPending.get(link);
  if(warm)link.media='not all';
  const task=new Promise((resolve,reject)=>{
   const finish=error=>{
    clearTimeout(timer);
    link.onload=link.onerror=null;
    if(error){link.removeAttribute('href');forgetPreload('style',link.dataset.href);reject(error);}
    else{stylesReady.add(link);resolve();}
   };
   const timer=setTimeout(()=>finish(Error('화면 스타일을 불러오는 시간이 초과되었습니다.')),20000);
   link.onload=()=>finish();
   link.onerror=()=>finish(Error('화면 스타일을 불러오지 못했습니다.'));
   link.href=link.dataset.href;
  });
  stylesPending.set(link,task);
  const clear=()=>stylesPending.delete(link);
  task.then(clear,clear);
  return task;
 }
 function preloadAsset(src,kind,priority){
  const key=kind+'|'+src,existing=preloaded.get(key);
  if(existing){if(priority==='high')existing.fetchPriority='high';return;}
  const link=document.createElement('link');link.rel='preload';link.as=kind;link.href=src;
  if(priority)link.fetchPriority=priority;
  preloaded.set(key,link);document.head.append(link);
 }
 function forgetPreload(kind,src){
  const key=kind+'|'+src;preloaded.get(key)?.remove();preloaded.delete(key);
 }
 function preload(group,priority){
  for(const src of manifest[group]||[])if(!loaded.has(src))preloadAsset(src,'script',priority);
 }
 function load(src){
  if(loaded.has(src))return Promise.resolve();
  if(pending.has(src))return pending.get(src);
  const task=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.dataset.clinicLazy='true';script.src=src;script.async=true;
   let settled=false;
   const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();forgetPreload('script',src);reject(error);}else{loaded.add(src);resolve();}};
   const timer=setTimeout(()=>finish(Error('화면 조회 시간이 초과되었습니다. 다시 시도해주세요.')),20000);
   script.onload=()=>finish();
   script.onerror=()=>finish(Error('화면 파일 조회 실패'));
   document.head.append(script);
  });
  pending.set(src,task);const clear=()=>{if(pending.get(src)===task)pending.delete(src);};task.then(clear,clear);return task;
 }
 // Fetch the selected screen's files together, but execute in dependency order.
 async function execute(group){preload(group);for(const src of manifest[group]||[])await load(src);}
 g.ClinicLazyModules={
  needs:group=>(manifest[group]||[]).some(src=>!loaded.has(src))||styles(group).some(link=>!stylesReady.has(link)||link.media==='not all'),
  prepare(group,{priority='low',executeScripts=false}={}){
   preload(group,priority);
   const work=styles(group).map(link=>loadStyle(link,true,priority));
   if(executeScripts)work.push(execute(group));
   return Promise.allSettled(work);
  },
  warmStyles(group){return Promise.allSettled(styles(group).map(link=>loadStyle(link,true)));},
  async ensure(group){await Promise.all([execute(group),...styles(group).map(link=>loadStyle(link))]);}
 };
 function watchRecordGuidance(){
  // Keep this list in sync with the editors enhanced by record-flow-guidance.js.
  const selectors='[data-record-start],[data-hc-editor],.nr.record-layout,.dn.record-layout,.sl form[data-record],.ae-inline,form.su-linear-form,form.su-surgery-form';
  let frame=0,loading=false,retry=null;
  const visibleEditor=()=>[...document.querySelectorAll(selectors)].find(editor=>
   !editor.closest('[hidden],[inert],dialog:not([open])')&&editor.getClientRects().length);
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(scan);};
  const observer=new MutationObserver(schedule);
  function scan(){
   frame=0;
   const editor=visibleEditor();
   if(retry&&!editor?.contains(retry)){retry.remove();retry=null;}
   if(editor&&!loading&&!retry)loadGuide();
  }
  async function loadGuide(){
   loading=true;
   retry?.remove();
   retry=null;
   try{
    await g.ClinicLazyModules.ensure('record-guidance');
    observer.disconnect();
    if(frame)cancelAnimationFrame(frame);
   }catch{
    const editor=visibleEditor();
    if(editor){
     retry=document.createElement('p');
     retry.setAttribute('role','status');
     retry.append('작성 안내를 불러오지 못했습니다. ');
     const button=document.createElement('button');
     button.type='button';
     button.textContent='작성 안내 다시 시도';
     button.onclick=loadGuide;
     retry.append(button);
     editor.prepend(retry);
    }
   }finally{loading=false;}
  }
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','inert','open','class']});
  schedule();
 }
 if(manifest['record-guidance']){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watchRecordGuidance,{once:true});
  else watchRecordGuidance();
 }
})(window);
