(function(g){
 'use strict';
 let generation=0,lastScope='',pending=null,pendingScope='',lastAttempt=0,expanded=false;
 const scope=()=>[saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id,JSON.stringify(saasMe?.permissions||{}),saasMe?.role].join(':');
 const allowed=()=>saasMode==='auth'&&!!saasMe&&['materials.read','records.read','patients.read'].every(k=>saasPermission(k,true));
 function node(tag,text,cls){const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el;}
 function button(text,fn){const el=node('button',text);el.type='button';el.onclick=fn;return el;}
 function clear(){generation++;lastScope='';pending=null;pendingScope='';lastAttempt=0;expanded=false;const root=document.getElementById('wardTodayRoot');if(root){root.replaceChildren();root.hidden=true;}}
 function refresh(options={}){
  if(!allowed()){clear();return Promise.resolve();}const key=scope();
  if(pendingScope===key&&pending)return pending;
  if(options.ifStale&&lastScope===key&&lastAttempt&&Date.now()-lastAttempt<60000)return Promise.resolve();
  lastAttempt=Date.now();pendingScope=key;const job=refreshNow().finally(()=>{if(pending===job)pending=null;});pending=job;return job;
 }
 async function refreshNow(){
  const root=document.getElementById('wardTodayRoot');if(!root)return;if(!allowed()){clear();return;}
  const token=++generation,key=scope(),current=()=>token===generation&&key===scope()&&allowed()&&root.isConnected;
  if(lastScope!==key){root.replaceChildren();expanded=false;}lastScope=key;root.hidden=false;root.className='pt';const previous=root.querySelector('.pt-today-ward');if(previous){previous.setAttribute('aria-busy','true');const status=previous.querySelector('[role=status]');if(status)status.textContent='최신 정보 확인 중 · 이전 조회 내용을 표시합니다.';}const card=node('section',null,'pt-card pt-today-ward'),head=node('div',null,'pt-today-ward-head'),title=node('h3','현재 진료 현황'),state=node('p','입원환자를 확인하는 중…','pt-help');state.setAttribute('role','status');const heading=node('div',null,'pt-today-ward-heading');heading.append(title);head.append(heading,button('새로고침',refresh));card.append(head,state);if(!previous)root.append(card);card.setAttribute('aria-busy','true');
  try{
   const rooms=saasRequest('/saas/practice/clinical/rooms').then(r=>Array.isArray(r?.items)?r.items:null,()=>null);
   const result=await saasRequest('/saas/practice/clinical/cases');if(!current())return;
   const list=node('div',null,'pt-today-ward-list');card.append(list);
   const open=id=>{if(key===scope()&&allowed())g.CarestepPractice?.wardPatient(id);};
   let roomsPending=true,roomItems=null;
   const admissions=()=>g.ClinicInpatients.admissions(result.items,roomItems||[]);
   const count=admissions().length;
   function paint(){
    const active=list.contains(document.activeElement)?document.activeElement.dataset.wardCase:'';
    const rows=admissions(),unassigned=rows.filter(({item,roomId})=>!roomId&&(Object.hasOwn(item,'room_id')||roomItems)).length;
    const dog=rows.filter(({item:c})=>(c.body?.species||c.patient?.species)==='dog').length;
    const cat=rows.filter(({item:c})=>(c.body?.species||c.patient?.species)==='cat').length;
    const summary=(result.hasMore?'조회된 입원 ':'입원 중 ')+count+'마리'+(count?' · 개 '+dog+' · 고양이 '+cat:'')+(unassigned?' · 방 미지정 '+unassigned+'마리':'');
    if(state.textContent!==summary)state.textContent=summary;
    rows.sort((a,b)=>Number(!!a.roomId)-Number(!!b.roomId)||a.roomName.localeCompare(b.roomName,'ko')||String(a.item.patient?.name||'').localeCompare(String(b.item.patient?.name||''),'ko'));
    list.replaceChildren();
    for(const {item:c,roomName} of rows.slice(0,expanded?count:6)){
     const line=button('',()=>open(c.id));line.className='pt-today-ward-patient';line.dataset.wardCase=c.id;
     const room=roomName||(Object.hasOwn(c,'room_id')||roomItems?'방 미지정':roomsPending?'병실 확인 중':'병실 확인 필요');
     const copy=node('span'),name=node('b',c.patient?.name||c.body?.quickPatient?.name||'환자명 확인 필요'),species={dog:'개',cat:'고양이'}[c.body?.species||c.patient?.species]||'동물종 미입력';
     copy.append(name,node('small',[species,Number(c.body?.weight)>0?c.body.weight+' kg':'',room].filter(Boolean).join(' · ')));
     line.append(copy,node('span','열기','pt-today-ward-open'));list.append(line);
    }
    if(!count)list.append(node('p',result.hasMore?'조회 범위에 입원환자가 없습니다. 전체 입원 현황은 보드에서 확인해주세요.':'현재 입원 중인 환자가 없습니다.','pt-help'));
    if(active)([...list.children].find(line=>line.dataset.wardCase===active)||more)?.focus({preventScroll:true});
   }
   const surgeries=(result.items||[]).filter(c=>c.kind==='surgery'&&c.status!=='closed'&&!c.body?.deleted);if(surgeries.length){const group=node('section',null,'cs-today-surgery');group.append(node('h4','진행·회복 중인 마취 '+surgeries.length+'건'));for(const c of surgeries.slice(0,4)){const b=button('',()=>{if(key===scope()&&allowed())g.CarestepPractice?.surgeryRecord(c.id,c.patient_id);});b.append(node('b',c.patient?.name||'환자명 확인'),node('small',c.body?.anesthesiaSheet?.operation||c.body?.title||'마취기록 열기'));group.append(b);}card.insertBefore(group,list);}
   const footer=node('div',null,'pt-today-ward-footer');
   const more=count>6?button('',()=>{expanded=!expanded;paint();moreLabel();}):null;
   function moreLabel(){if(!more)return;more.textContent=expanded?'간략히 보기':'환자 '+(count-6)+'마리 더 보기';more.setAttribute('aria-expanded',String(expanded));}
   if(more){moreLabel();footer.append(more);}
   card.classList.toggle('cs-today-ward-compact',count<=2);
   card.classList.toggle('cs-today-ward-empty',!count&&!surgeries.length&&!result.hasMore);
   footer.append(button('입원보드 열기',()=>open('')));card.append(footer);if(result.hasMore)card.append(node('p','진행 중 진료는 최근 조회 범위입니다. 전체 기록은 해당 목록에서 확인해주세요.','pt-help'));
   heading.append(node('small',g.ClinicOrganization.checkedTime(),'pt-today-ward-time'));
   paint();card.setAttribute('aria-busy','false');if(previous)previous.replaceWith(card);
   roomItems=await rooms;if(!current())return;roomsPending=false;
   if(count)paint();
  }catch(e){if(current()){const target=previous?.isConnected?previous:card,out=target.querySelector('[role=status]');if(out)out.textContent=target===previous?'갱신 실패 · 마지막 조회 내용을 표시합니다. 새로고침으로 다시 확인해주세요.':'진료 현황을 불러오지 못했습니다.';target.querySelectorAll('button').forEach(b=>b.disabled=false);target.setAttribute('aria-busy','false');if(target===card)card.append(button('다시 시도',refresh));}}
  finally{if(current())card.setAttribute('aria-busy','false');}
 }
 g.CarestepTodayWard={refresh,clear};
 document.getElementById('refreshWorkFirst')?.addEventListener('click',refresh);
})(window);
