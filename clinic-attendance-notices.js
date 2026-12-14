(function(g){'use strict';
 g.ClinicAttendanceNotices={mount(a){
  let scope='',items=[],pending=null,reading=false,message='',ticket=0,last=0,stopped=false,section=null,expanded=null,painted='',emitted='';const keys=new Map();
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function identity(){const key=a.identity()||'';if(key!==scope){scope=key;items=[];pending=null;reading=false;message='';last=0;ticket++;keys.clear();expanded=null;section?.remove();section=null;painted='';}return key;}
  function emit(){const signature=JSON.stringify([scope,items,pending,message]);if(signature===emitted)return;emitted=signature;
   const list=section?.parentElement,scroll=list?.scrollTop,active=document.activeElement,focused=section?.contains(active)?active:null,id=focused?.dataset.attNotice,refreshFocus=focused?.hasAttribute('data-notice-refresh'),summaryFocus=focused?.tagName==='SUMMARY';
   a.onChange?.();
   if(id)section?.querySelectorAll('[data-att-notice]').forEach(x=>{if(x.dataset.attNotice===id&&!x.disabled)x.focus({preventScroll:true});});else if(refreshFocus)section?.querySelector('[data-notice-refresh]')?.focus({preventScroll:true});else if(summaryFocus)section?.querySelector('summary')?.focus({preventScroll:true});
   if(list&&scroll!==undefined)list.scrollTop=scroll;
  }
  async function refresh(force=true){const key=identity();if(stopped||!key||reading||pending||(!force&&Date.now()-last<60000))return;const t=++ticket;reading=true;try{const r=await a.request('/attendance?settings=notices');if(identity()!==key||ticket!==t)return;items=r.items||[];message='';last=Date.now();}catch(e){if(identity()===key&&ticket===t)message=e.message||'근태 알림을 불러오지 못했습니다.';}finally{if(identity()===key&&ticket===t){reading=false;emit();}}}
  async function visit(id){
   const key=identity(),item=items.find(x=>x.id===id);
   if(!key||pending||!item)return;
   pending=id;ticket++;reading=false;message='';emit();
   let opened=false;
   const loadFailure=item.date+' 근태 기록을 불러오지 못했습니다. 같은 알림을 눌러 다시 열 수 있습니다.';
   try{
    const navigation=a.navigate(item.date,()=>{if(identity()===key)void visit(id);});
    if(navigation===false)return;
    opened=await navigation===true;
    if(identity()!==key)return;
    if(!opened){message=loadFailure;return;}
    if(!item.read){
     if(!keys.has(id))keys.set(id,crypto.randomUUID());
     await a.request('/attendance',{method:'POST',body:JSON.stringify({action:'notice.read',id,requestKey:keys.get(id)})});
     if(identity()!==key)return;
     const current=items.find(x=>x.id===id);
     if(current)current.read=true;
     keys.delete(id);
    }
   }catch(e){
    if(identity()===key)message=opened?(e.message||'알림 확인 상태를 저장하지 못했습니다. 다시 눌러주세요.'):loadFailure;
   }finally{if(identity()===key){pending=null;emit();}}
  }
  function render(list){identity();if(!list)return;if(!scope){list.querySelector('[data-attendance-notices]')?.remove();return;}const signature=JSON.stringify([scope,items,pending,message]);if(section&&painted===signature){if(section.parentElement!==list)list.append(section);return;}expanded=section?.querySelector('details')?.open??expanded;section?.remove();section=document.createElement('section');painted=signature;section.className='att-attendance-notices';section.dataset.attendanceNotices='';section.innerHTML='<b>내 근태 알림</b><small>최근 90일 · 최대 200건 · 날짜를 눌러 확인</small>'+(message?'<p role="status">'+esc(message)+'</p>':'')+'<button type="button" data-notice-refresh '+(pending?'disabled':'')+'>'+'근태 알림 새로고침'+'</button>'+(items.length?'<details '+((expanded??items.some(x=>!x.read))?'open':'')+'><summary>'+items.filter(x=>!x.read).length+'건 미확인 · 전체 '+items.length+'건</summary>'+items.map(x=>'<button class="care-notification-item" type="button" data-att-notice="'+esc(x.id)+'" '+(pending?'disabled':'')+'><b>'+(x.read?'확인함 · ':'미확인 · ')+esc(x.label)+'</b><small>'+esc(x.date)+(x.dates.length>1?' 외 '+(x.dates.length-1)+'일':'')+'</small></button>').join('')+'</details>':'<p>새 근태 알림이 없습니다.</p>');list.append(section);section.querySelector('[data-notice-refresh]').onclick=()=>void refresh();section.querySelectorAll('[data-att-notice]').forEach(b=>b.onclick=()=>void visit(b.dataset.attNotice));}
  function wake(){identity();emit();if(!document.hidden)void refresh(false);}
  const timer=setInterval(wake,60000);g.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);
  return {refresh,render,unread(){identity();return items.filter(x=>!x.read).length;},sync:wake,destroy(){stopped=true;ticket++;clearInterval(timer);g.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake);items=[];}};
 }};
})(window);
