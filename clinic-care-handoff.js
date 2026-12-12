/* Explicit, patient-scoped handoffs using existing audited clinical events. */
(function(g){'use strict';
 const C=()=>g.ClinicConnections, drafts=new Map();
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const stamp=v=>v&&Number.isFinite(Date.parse(v))?new Date(Date.parse(v)+32400000).toISOString().slice(0,16).replace('T',' '):'확인일 미기록';
 const base='/practice/clinical/cases/';
 function same(item,c,kind){if(!item||(item.patient_id||'')!==c.patient.id||item.kind!==kind||item.body?.deleted)throw Error('같은 환자의 유효한 기록을 다시 선택해주세요.');return item;}
 function assertOpen(item){if(item.status==='closed')throw Error('종료된 기록에는 추가하지 않습니다. 진행 중인 기록을 선택해주세요.');}
 function append(old,blocks,max){const additions=blocks.filter(x=>x&&!String(old||'').includes(x)),note=[old,...additions].filter(Boolean).join('\n\n');if(note.length>max)throw Error('내용이 '+max+'자를 넘습니다. 선택 항목이나 추가 메모를 줄여주세요. 원문은 줄이지 않습니다.');return note;}
 function planPayload(c,blocks){const ward=c.kind==='ward',p=c.source.body[ward?'wardPlan':'anesthesiaSheet']||{},note=append(p.note||'',blocks,ward?2000:3000);if(note===(p.note||''))return null;
  if(ward)return {kind:'ward.plan',data:{checks:p.checks||{},note,fastUntil:p.fastUntil||'',reviewHours:p.reviewHours??4,limits:p.limits||{},pendingTests:p.pendingTests||'',nextReview:p.nextReview||''}};
  return {kind:'anesthesia.sheet',data:{...Object.fromEntries(['diagnosis','operation','surgeon','assistant1','assistant2','anesthetist','age','sex','breed','birthDate','tube','fluid','fluidRate','agent','oxygen','ventilation','reviewMinutes','device'].filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]])),note}};
 }
 function handoffParts(c,events){const b=c.source.body,sorted=[...events].sort((a,b)=>a.revision-b.revision),latest=new Map();for(const e of sorted)if(e.kind==='anesthesia.entry')latest.set(e.body.recordId,{...e.body,revision:e.revision});
  const rows=[...latest.values()].filter(r=>!r.voided),lastDrugs=new Map();for(const r of rows.filter(r=>r.marker==='medication').sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)))lastDrugs.set(r.administration?.name||r.note||r.recordId,r);
  const phase=sorted.filter(e=>e.kind==='phase'&&['recovery','closed'].includes(e.body.phase)&&e.body.note).at(-1);
  const parts=[];if(phase)parts.push({id:'recovery',title:'회복·최종 상태',text:phase.body.note});
  if(b.surgeryChecks?.note)parts.push({id:'precautions',title:'수술 전 확인·관찰 지시',text:b.surgeryChecks.note});if(b.anesthesiaSheet?.note)parts.push({id:'sheetNote',title:'마취기록 비고·연결 주의사항',text:b.anesthesiaSheet.note});
  for(const r of rows.filter(r=>['anesthesiaEnd','extubation'].includes(r.marker)))parts.push({id:r.recordId,title:r.marker==='extubation'?'발관 기록':'마취 종료 기록',text:stamp(r.observedAt)+(r.note?' · '+r.note:'')});
  for(const r of lastDrugs.values()){const a=r.administration;parts.push({id:r.recordId,title:'실제 투약 참고 · 마지막 기록',text:[stamp(r.observedAt),a?[a.name,a.amount,a.unit,a.route].filter(x=>x!==undefined&&x!=='').join(' '):r.note].filter(Boolean).join(' · ')});}
  for(const t of (b.tasks||[]).filter(t=>!['done','omitted','cancelled'].includes(t.status)))parts.push({id:t.id,title:'미완료 처치 · 재지시 여부 확인',text:[t.title,t.plannedAt&&stamp(t.plannedAt),t.instruction,t.status==='held'?'보류 상태':''].filter(Boolean).join(' · ')});
  return parts;
 }
 async function history(v){
  const rows=[],seen=new Set();
  let before='',revision=null;
  for(let i=0;i<100;i++){
   const r=await v.s.request(base+encodeURIComponent(v.c.id)+(before?'?before='+encodeURIComponent(before):''));
   const item=same(r.item,v.c,'surgery');
   if(item.id!==v.c.id||!Number.isInteger(item.revision)||!Array.isArray(r.events))throw Error('마취기록을 다시 확인해주세요.');
   if(revision!==null&&revision!==item.revision)throw Error('조회 중 마취기록이 바뀌었습니다. 최신 내용을 다시 불러와주세요.');
   revision=item.revision;
   rows.push(...r.events);
   if(!r.hasMoreEvents)return {context:C().context('surgery',item),events:rows};
   if(!r.next||seen.has(r.next))throw Error('마취 이력 조회를 완료하지 못했습니다.');
   seen.add(r.next);before=r.next;
  }
  throw Error('기록이 많아 인계를 준비하지 못했습니다. 원본을 확인해주세요.');
 }
 async function handoffSaveResult(v,attempt){
  const {wardId,payload}=attempt,revision=payload.revision+1;
  const r=await v.s.request(base+encodeURIComponent(wardId)+'?before='+(revision+1));
  const item=same(r.item,v.c,'admission');
  if(item.id!==wardId||!Number.isInteger(item.revision)||!Array.isArray(r.events))throw Error('인계한 입원기록을 다시 확인해주세요.');
  const saved=r.events.some(event=>event.kind==='handoff'&&event.revision===revision&&event.request_key===payload.requestKey);
  return {item,saved};
 }
 function handoffPartChanges(current,next){
  const byId=parts=>new Map(parts.map(part=>[part.id,part])),previous=byId(current),latest=byId(next);
  return [...new Set([...previous.keys(),...latest.keys()])].flatMap(id=>{
   const a=previous.get(id),b=latest.get(id);
   return a?.title===b?.title&&a?.text===b?.text?[]:[{label:b?.title||a.title,old:a?.text,next:b?.text}];
  });
 }
 function handoffChoiceRows(parts,selected){
  return parts.map((x,i)=>'<label class="cx-care-card"><span><input type="checkbox" data-part="'+i+'" '+(selected.includes(x.id)?'checked':'')+'>'+esc(x.title)+'</span><pre>'+esc(x.text)+'</pre></label>').join('');
 }
 function wardHandoffRoomName(item){
  return item?.room_id?item.body.admissionRoomName||item.body.location||'배정된 입원실':'방 미지정';
 }
 function button(host,label,run){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await run();}catch(e){let out=host.querySelector('[data-local-error]');if(!out){out=document.createElement('p');out.dataset.localError='';out.setAttribute('role','alert');host.append(out);}out.textContent=e.message;}finally{if(b.isConnected)b.disabled=false;}};host.append(b);return b;}
 async function start(ref,title,allowUnregisteredWard=false){if(ref.dirty){C().notice('작성 중인 내용을 저장한 뒤 연결해주세요.');return null;}const d=C().modal(title),s=C().session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');try{out.textContent='환자와 저장 기록 확인 중…';const c=await C().fresh(ref,s.request);if(c.id!==ref.id||!c.patient.id&&!(allowUnregisteredWard&&c.kind==='ward')||ref.patientId&&ref.patientId!==c.patient.id)throw Error('등록 환자를 연결해주세요.');if(!['ward','surgery'].includes(c.kind))throw Error('마취·입원 기록에서 열어주세요.');out.textContent='';return {d,s,body,out,c};}catch(e){if(s.valid())out.textContent=e.message;return null;}}
 function lock(v,form,on){form.inert=on;v.d.querySelector('[data-cx-close]').disabled=on;v.d.oncancel=e=>{e.preventDefault();if(!form.inert)C().close();};}
 async function reopen(v,c){try{if(await v.s.a.navigate(c.kind,c,c.id)!==false){C().close();v.s.a.notice('저장했습니다. 기존 처치·확인 상태는 유지됩니다.');}}catch(e){v.out.textContent='저장 완료 · 화면 갱신을 다시 시도해주세요.';button(v.body,'저장 기록 열기',()=>reopen(v,c));}}
 async function savedWard(v,draft){
  const {s,c}=v,path=base+encodeURIComponent(draft.savedWardId);
  const response=await s.request(path),item=same(response.item,c,'admission');
  if(item.id!==draft.savedWardId)throw Error('인계한 입원기록을 다시 확인해주세요.');
  return {path,item,response};
 }
 async function assignSavedRoom(v,draft,room){
  const {s}=v,{path,item,response}=await savedWard(v,draft);
  if(!s.valid())return null;
  assertOpen(item);
  if(item.room_id===room.id)return item;
  if(item.room_id)throw Error('이미 다른 입원실에 배정되었습니다.');
  if(response.canManage===false||response.canRecord===false||!C().canCreate(s.a,'ward'))throw Error('입원실 배정 권한을 확인해주세요.');
  const signature=JSON.stringify([item.id,item.revision,room.id,room.revision]);
  if(draft.roomAttempt?.signature!==signature)draft.roomAttempt={signature,payload:{revision:item.revision,requestKey:crypto.randomUUID(),kind:'room.assign',data:{roomId:room.id,roomRevision:room.revision}}};
  const result=await s.request(path+'/events',{method:'POST',body:JSON.stringify(draft.roomAttempt.payload)});
  if(result?.id!==item.id||result.revision!==item.revision+1)throw Error('입원실 배정 응답을 확인하지 못했습니다.');
  return s.valid()?item:null;
 }
 function finishHandoff(v,key,item){
  if(!v.s.valid()||!item)return;
  drafts.delete(key);
  return reopen(v,C().context('ward',item));
 }
 async function continueHandoffRoom(v,draft,key,warning='',preferred=draft.room||'',startNew){
  const {s,c,body,out}=v;
  out.textContent='인계는 저장했습니다.';
  body.innerHTML='<p><b>'+esc(c.patient.name)+'</b></p><form class="cx-handoff-form"><label>빈 입원실<select name="room"><option value="">입원실 선택</option></select></label><p role="status" data-room-only-status></p><div class="cx-actions"><button type="button" data-room-only-refresh>빈 입원실 다시 조회</button><button type="submit">입원실 배정 다시 시도</button><button type="button" data-room-only-finish>미배정으로 마치기</button></div></form>';
  const f=body.querySelector('form'),picker=f.elements.room,status=f.querySelector('[data-room-only-status]'),refresh=f.querySelector('[data-room-only-refresh]'),submit=f.querySelector('[type=submit]'),finish=f.querySelector('[data-room-only-finish]');
  const newAction=startNew?button(body,'새 인계 작성',startNew):null;
  let item=null,choices=[],roomReady=false,loading=false,saving=false,canAssign=false;
  lock(v,f,false);
  function controls(){
   picker.disabled=loading||saving||!roomReady||!canAssign;
   submit.disabled=picker.disabled||!picker.value;
   refresh.disabled=loading||saving;
   finish.disabled=loading||saving||!item;
   finish.textContent=item&&(item.room_id||item.status==='closed')?'입원기록 열기':'미배정으로 마치기';
   if(newAction)newAction.disabled=loading||saving;
  }
  async function loadRooms(next=picker.value||draft.room||'',problem=''){
   loading=true;roomReady=false;controls();
   status.textContent='최신 입원기록과 빈 방을 확인하는 중입니다.';
   try{
    const latest=await savedWard(v,draft);
    if(!s.valid())return;
    item=latest.item;
    if(item.status==='closed'||item.room_id){
     choices=[];canAssign=false;picker.replaceChildren(new Option('입원실 선택',''));
     status.textContent=item.status==='closed'?'이미 종료된 입원기록입니다.':'현재 입원실 · '+(item.body.admissionRoomName||item.body.location||'배정 완료');
     if(item.status!=='closed'&&item.room_id&&item.room_id===draft.roomAttempt?.payload.data.roomId){lock(v,f,false);await finishHandoff(v,key,item);}
     return;
    }
    canAssign=latest.response.canManage!==false&&latest.response.canRecord!==false&&C().canCreate(s.a,'ward');
    if(!canAssign){status.textContent='입원실 배정 권한이 필요합니다.';return;}
    const inventory=await s.request('/practice/clinical/rooms');
    if(!s.valid())return;
    choices=g.ClinicInpatients.availableRooms(inventory.items,item.body.species);
    picker.replaceChildren(new Option('입원실 선택',''),...choices.map(room=>new Option(room.name,room.id)));
    picker.value=choices.some(room=>room.id===next)?next:'';
    draft.room=picker.value;
    roomReady=true;
    status.textContent=next&&!picker.value?'선택한 입원실의 상태가 바뀌었습니다. 다른 방을 선택하거나 미배정으로 마칠 수 있습니다.':problem||(choices.length?'':'배정 가능한 빈 입원실이 없습니다.');
   }catch(e){
    if(s.valid())status.textContent=e.message||'최신 입원실을 확인하지 못했습니다. 다시 조회해주세요.';
   }finally{if(s.valid()){loading=false;controls();}}
  }
  picker.onchange=()=>{draft.room=picker.value;controls();};
  refresh.onclick=()=>void loadRooms();
  finish.onclick=async()=>{
   if(!s.valid()||loading||saving)return;
   saving=true;controls();lock(v,f,true);
   try{
    const latest=await savedWard(v,draft);
    if(s.valid()){lock(v,f,false);await finishHandoff(v,key,latest.item);}
   }catch(e){if(s.valid())status.textContent=e.message||'입원기록을 불러오지 못했습니다. 다시 시도해주세요.';}
   finally{if(s.valid()){saving=false;lock(v,f,false);controls();}}
  };
  f.onsubmit=async e=>{
   e.preventDefault();
   if(!s.valid()||loading||saving||!roomReady||!canAssign)return;
   const choice=choices.find(room=>room.id===picker.value);
   if(!choice)return;
   saving=true;controls();lock(v,f,true);
   try{
    const assigned=await assignSavedRoom(v,draft,choice);
    if(s.valid()&&assigned){lock(v,f,false);await finishHandoff(v,key,assigned);}
   }catch(error){if(s.valid())await loadRooms(choice.id,error.message);}
   finally{if(s.valid()){saving=false;lock(v,f,false);controls();}}
  };
  await loadRooms(preferred,warning);
 }
 async function savedWardLinks(v,wards){
  const {s,c}=v,found=[],sourceStarted=Date.parse(c.source.created_at);
  async function find(row){
   const path=base+encodeURIComponent(row.id),seen=new Set();
   let before='',revision=null;
   for(let i=0;i<100;i++){
    const r=await s.request(path+(before?'?before='+encodeURIComponent(before):'')),item=r.item;
    if(!item||item.id!==row.id||(item.patient_id||'')!==c.patient.id||item.kind!=='admission'||item.status==='closed'||item.body.deleted)return null;
    if(revision!==null&&item.revision!==revision)throw Error('입원기록이 변경되었습니다. 저장된 인계를 다시 확인해주세요.');
    revision=item.revision;
    const recent=item.body.lastHandoff;
    if(handoffOrigin(recent?.note)===c.id)return {item,at:recent.at};
    const events=r.events||[],match=events.find(e=>e.kind==='handoff'&&handoffOrigin(e.body?.note)===c.id);
    if(match)return {item,at:match.recorded_at||match.body.at};
    const oldest=Date.parse(events.at(-1)?.recorded_at);
    if(!r.hasMoreEvents||oldest<sourceStarted)return null;
    if(!r.next||seen.has(r.next))throw Error('저장된 인계 조회를 마치지 못했습니다. 다시 시도해주세요.');
    seen.add(r.next);before=r.next;
   }
   throw Error('인계 이력이 많습니다. 입원 보드에서 해당 입원기록을 확인해주세요.');
  }
  for(let i=0;i<wards.length;i+=4)found.push(...(await Promise.all(wards.slice(i,i+4).map(find))).filter(Boolean));
  return found;
 }
 function openSavedWardLink(v,ref,key,links){
  const {body,out}=v;
  const startNew=()=>{drafts.delete(key);return handoff(ref,true);};
  const open=link=>{
   if(!v.s.valid()||!link)return;
   const {item}=link;
   const draft={savedWardId:item.id,target:item.id};
   drafts.set(key,draft);
   return continueHandoffRoom(v,draft,key,'','',startNew);
  };
  if(links.length===1)return open(links[0]);
  out.textContent='이 마취기록에서 연결된 입원 인계가 여러 건 있습니다.';
  body.innerHTML='<label>이어갈 입원기록<select data-saved-ward-select><option value="">입원기록 선택</option></select></label>';
  const picker=body.querySelector('[data-saved-ward-select]');
  for(const {item,at} of links)picker.append(new Option([item.body.title||'입원',stamp(at||item.created_at),item.room_id?item.body.admissionRoomName||item.body.location||'배정 완료':'방 미지정'].join(' · '),item.id));
  const resume=button(body,'선택한 입원기록 이어가기',()=>open(links.find(({item})=>item.id===picker.value)));
  resume.disabled=true;picker.onchange=()=>{resume.disabled=!picker.value;};
  button(body,'새 인계 작성',startNew);
 }
 async function handoff(ref,newHandoff=false){
  const v=await start(ref,'마취 후 입원실 인계');if(!v)return;
  let {c,s,body,out}=v;
  try{
   if(c.kind!=='surgery')throw Error('마취기록에서 열어주세요.');
   if(!C().canCreate(s.a,'ward'))throw Error('입원기록 작성 권한이 필요합니다.');
   const key=s.a.identity()+':handoff:'+c.id,previousDraft=newHandoff?null:drafts.get(key);
   if(previousDraft?.savedWardId){await continueHandoffRoom(v,previousDraft,key);return;}
   const related=await C().related(c,'clinical',s.request),wards=related.filter(x=>x.kind==='ward'&&x.status!=='closed');
   if(!newHandoff&&!previousDraft){
    const saved=await savedWardLinks(v,wards);
    if(!s.valid())return;
    if(saved.length){await openSavedWardLink(v,ref,key,saved);return;}
   }
   const [source,members]=await Promise.all([history(v),s.request('/practice/clinical/members')]);
   if(!s.valid())return;
   c=v.c=source.context;
   let parts=handoffParts(c,source.events);
   const draft=previousDraft||{selected:[],note:'',target:wards.length===1?wards[0].id:'',recipient:'',room:''};
   drafts.set(key,draft);
   body.innerHTML='<p><b>'+esc(c.patient.name)+'</b> · '+esc(c.date+' · '+c.title)+'</p><p>실제 투약은 참고 기록으로만 인계합니다. 새 투약 일정은 별도로 지시해주세요.</p><form class="cx-handoff-form"><label>연결할 입원기록<select name="target"><option value="">선택해주세요</option>'+wards.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.date+' · '+x.title)+'</option>').join('')+'<option value="new">새 입원 등록</option></select></label><div data-handoff-room hidden><label>입원실 배정 · 선택<select name="room"><option value="">미배정으로 인계</option></select></label><p role="status" data-handoff-room-status></p><button type="button" data-handoff-room-reload hidden>빈 입원실 다시 조회</button></div><label>인수할 직원<select name="recipient"><option value="">선택해주세요</option>'+(members.members||[]).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name)+'</option>').join('')+'</select></label><details><summary>기존 입원 인계 내용 보기</summary><pre data-previous>입원기록을 선택해주세요.</pre></details><div class="cx-care-list">'+handoffChoiceRows(parts,draft.selected)+'</div><label>추가 인계·관찰 지시<textarea name="note" rows="3" maxlength="1800">'+esc(draft.note)+'</textarea></label><label class="cx-check"><input type="checkbox" name="reviewed">현재 상태와 투약 시각, 인계할 내용을 확인했습니다.</label><button type="submit">선택 내용 입원 인계 저장</button></form>';
   const f=body.querySelector('form'),picker=f.elements.room,roomGroup=f.querySelector('[data-handoff-room]'),roomStatus=f.querySelector('[data-handoff-room-status]'),roomReload=f.querySelector('[data-handoff-room-reload]');
   const partList=f.querySelector('.cx-care-list'),previous=f.querySelector('[data-previous]'),submit=f.querySelector('[type=submit]');
   const review=document.createElement('div');
   review.innerHTML='<div class="cx-actions"><button type="button" data-handoff-review-reload hidden>바뀐 기록 다시 불러오기</button><button type="button" data-handoff-save-check hidden>인계 저장 결과 확인</button></div><div data-handoff-changes></div>';
   f.before(review);
   const retry=review.querySelector('[data-handoff-review-reload]'),verify=review.querySelector('[data-handoff-save-check]'),changes=review.querySelector('[data-handoff-changes]');
   if(draft.createdId&&!Array.from(f.elements.target.options).some(option=>option.value===draft.createdId))f.elements.target.add(new Option('새로 등록한 입원기록',draft.createdId));
   f.elements.target.value=draft.target;f.elements.recipient.value=draft.recipient;
   let targetSeq=0,roomSeq=0,target=null,choices=[],refreshNeeded='',busy=false;
   function updateActions(){
    f.inert=busy||!!draft.uncertain;
    submit.disabled=busy||!!draft.uncertain||!!refreshNeeded||target?.status==='closed';
    retry.hidden=!refreshNeeded||!!draft.uncertain;
    verify.hidden=!draft.uncertain;
    retry.disabled=verify.disabled=busy;
   }
   function setBusy(on){
    busy=on;lock(v,f,on);updateActions();
    v.d.oncancel=e=>{e.preventDefault();if(!busy)C().close();};
   }
   function needReview(which){
    refreshNeeded=refreshNeeded&&refreshNeeded!==which?'both':which;
    f.elements.reviewed.checked=false;
    updateActions();
   }
   async function readTarget(id){
    const response=await s.request(base+encodeURIComponent(id)),item=same(response.item,c,'admission');
    if(item.id!==id||!Number.isInteger(item.revision))throw Error('선택한 입원기록을 다시 확인해주세요.');
    return {item,response};
   }
   function showAssigned(item){
    draft.room='';choices=[];roomGroup.hidden=false;picker.disabled=true;picker.replaceChildren(new Option(item.body.admissionRoomName||item.body.location||'기존 입원실 배정',''));
    roomStatus.textContent='현재 배정된 입원실을 유지합니다.';roomReload.hidden=true;
   }
   async function loadRooms(reset=false){
    const seq=++roomSeq,id=f.elements.target.value;
    roomGroup.hidden=!id;choices=[];
    if(!id||id!=='new'&&!target)return;
    if(target?.room_id){showAssigned(target);return;}
    picker.disabled=true;roomReload.hidden=true;
    picker.replaceChildren(new Option('미배정으로 인계',''));
    roomStatus.textContent='배정 가능한 입원실을 확인하는 중입니다.';
    try{
     const r=await s.request('/practice/clinical/rooms');
     if(!s.valid()||seq!==roomSeq||id!==f.elements.target.value)return;
     choices=g.ClinicInpatients.availableRooms(r.items,target?.body.species||c.patient.species);
     picker.append(...choices.map(room=>new Option(room.name,room.id)));
     if(choices.some(room=>room.id===draft.room))picker.value=draft.room;
     else if(draft.room){draft.room='';reset=true;}
     roomStatus.textContent=reset?'선택한 입원실의 상태가 바뀌었습니다. 다시 선택하거나 미배정으로 인계할 수 있습니다.':choices.length?'':'배정 가능한 빈 입원실이 없습니다.';
     roomReload.hidden=choices.length>0;picker.disabled=false;
    }catch(e){
     if(s.valid()&&seq===roomSeq){
      if(draft.room){picker.append(new Option('이전에 선택한 입원실 · 다시 조회 필요',draft.room));picker.value=draft.room;}
      roomStatus.textContent='입원실을 불러오지 못했습니다. 미배정으로 인계하거나 다시 조회할 수 있습니다.';roomReload.hidden=false;picker.disabled=false;
     }
    }
   }
   async function loadTarget(){
    const seq=++targetSeq;++roomSeq;target=null;choices=[];roomGroup.hidden=true;
    const id=f.elements.target.value;
    updateActions();
    if(!id||id==='new'){
     previous.textContent=id==='new'?'새 입원기록을 만들고 인계를 저장합니다.':'입원기록을 선택해주세요.';
     if(id==='new')void loadRooms();
     return;
    }
    previous.textContent='기존 인계 확인 중…';
    try{
     const {item}=await readTarget(id);assertOpen(item);
     if(!s.valid()||seq!==targetSeq)return;
     target=item;previous.textContent=target.body.lastHandoff?.note||'저장된 인계 없음';
     void loadRooms();
    }catch(e){if(s.valid()&&seq===targetSeq){previous.textContent=e.message;out.textContent=e.message;needReview('target');}}
   }
   f.oninput=e=>{
    if(draft.target!==f.elements.target.value){draft.target=f.elements.target.value;draft.room='';}
    if(e.target===picker)draft.room=picker.value;
    draft.recipient=f.elements.recipient.value;draft.note=f.elements.note.value;
    draft.selected=[...f.querySelectorAll('[data-part]:checked')].map(x=>parts[+x.dataset.part].id);
    if(e.target!==f.elements.reviewed)f.elements.reviewed.checked=false;
   };
   f.elements.target.onchange=()=>{
    if(refreshNeeded==='target'||refreshNeeded==='both')refreshNeeded=refreshNeeded==='both'?'source':'';
    changes.replaceChildren();out.textContent='';updateActions();
    void loadTarget();
   };
   roomReload.onclick=()=>void loadRooms();
   retry.onclick=async()=>{
    if(!s.valid()||busy||!refreshNeeded||draft.uncertain)return;
    const mode=refreshNeeded,id=f.elements.target.value,prior=target;
    const compareSource=mode!=='target',compareTarget=mode!=='source'&&id&&id!=='new';
    setBusy(true);out.textContent='최신 마취·입원기록 확인 중…';
    try{
     const [newSource,newTarget]=await Promise.all([compareSource?history(v):null,compareTarget?readTarget(id):null]);
     if(!s.valid())return;
     const differences=[];
     if(newSource){
      const latest=handoffParts(newSource.context,newSource.events);
      differences.push(...handoffPartChanges(parts,latest));
      parts=latest;c=v.c=newSource.context;
      draft.selected=draft.selected.filter(id=>parts.some(part=>part.id===id));
      partList.innerHTML=handoffChoiceRows(parts,draft.selected);
     }
     if(newTarget){
      target=newTarget.item;
      const latest=target.body.lastHandoff,before=prior?.body.lastHandoff,roomChanged=prior?.room_id!==target.room_id;
      const staff=id=>(members.members||[]).find(member=>member.id===id)?.display_name;
      if(before?.note!==latest?.note)differences.push({label:'기존 입원 인계',old:before?.note,next:latest?.note});
      if(before?.recipientId!==latest?.recipientId)differences.push({label:'기존 인계의 인수 직원',old:staff(before?.recipientId),next:staff(latest?.recipientId)});
      if(roomChanged)differences.push({label:'입원실',old:wardHandoffRoomName(prior),next:wardHandoffRoomName(target)});
      previous.textContent=latest?.note||'저장된 인계 없음';
      if(target.status==='closed'){++roomSeq;roomGroup.hidden=true;}
      else if(roomChanged||!prior)void loadRooms();
     }
     changes.innerHTML=differences.length?'<section class="cx-care-card" aria-label="변경된 인계 내용"><h3>변경된 내용</h3>'+differences.map(({label,old,next})=>'<div class="cx-care-card"><b>'+esc(label)+'</b><div class="cx-care-grid"><div><small>이전</small><pre>'+esc(old||'없음')+'</pre></div><div><small>최신</small><pre>'+esc(next||'없음')+'</pre></div></div></div>').join('')+'</section>':'';
     refreshNeeded='';
     f.elements.reviewed.checked=false;
     out.textContent=target?.status==='closed'?'입원기록이 종료되었습니다. 연결할 입원기록을 다시 선택해주세요.':differences.length?'변경된 내용을 확인하고 인계를 이어가세요.':'최신 기록을 불러왔습니다. 인계 내용을 확인해주세요.';
    }catch(e){if(s.valid())out.textContent=e.message||'최신 기록을 불러오지 못했습니다. 다시 시도해주세요.';}
    finally{if(s.valid()&&f.isConnected)setBusy(false);}
   };
   verify.onclick=async()=>{
    if(!s.valid()||busy||!draft.uncertain||!draft.attempt)return;
    setBusy(true);out.textContent='인계 저장 결과 확인 중…';
    try{
     const {item,saved}=await handoffSaveResult(v,draft.attempt);
     if(!s.valid())return;
     draft.uncertain=false;
     if(saved){
      draft.savedWardId=item.id;
      await continueHandoffRoom(v,draft,key);
      return;
     }
     if(!target||item.revision!==draft.attempt.payload.revision||item.status!==target.status)needReview('target');
     out.textContent=refreshNeeded?'저장된 인계를 찾지 못했습니다. 최신 입원기록을 확인한 뒤 다시 저장할 수 있습니다.':'저장된 인계를 찾지 못했습니다. 작성한 내용을 유지했으며 다시 저장할 수 있습니다.';
    }catch(e){if(s.valid())out.textContent=e.message||'인계 결과를 확인하지 못했습니다. 다시 시도해주세요.';}
    finally{if(s.valid()&&f.isConnected)setBusy(false);}
   };
   f.onsubmit=async e=>{
    e.preventDefault();if(f.inert||!s.valid()||refreshNeeded||target?.status==='closed')return;
    try{
     if(!f.elements.reviewed.checked)throw Error('인계 내용을 확인해주세요.');
     if(!f.elements.recipient.value)throw Error('인수할 직원을 선택해주세요.');
     const checked=parts.filter(x=>draft.selected.includes(x.id));
     if(!checked.length&&!f.elements.note.value.trim())throw Error('인계할 내용이나 추가 지시를 선택·입력해주세요.');
     const note=append('', ['[마취 인계 · '+c.date+' · '+c.id+' · v'+c.revision+']',...checked.map(x=>x.title+'\n'+x.text),f.elements.note.value.trim()],2000);
     const id=f.elements.target.value;
     if(!id||id!=='new'&&!target)throw Error('입원기록을 다시 선택해주세요.');
     if(draft.room&&!choices.some(room=>room.id===draft.room)&&target?.room_id!==draft.room)throw Error('선택한 입원실을 다시 확인해주세요. 미배정으로 인계하려면 입원실 선택을 해제해주세요.');
     const requestedRoom=choices.find(room=>room.id===picker.value);
     setBusy(true);
     const source=await C().fresh(c,s.request);
     if(!s.valid())return;
     same(source.source,c,'surgery');
     if(source.id!==c.id)throw Error('선택한 마취기록을 다시 확인해주세요.');
     if(source.revision!==c.revision){needReview('source');throw Error('마취기록이 변경되었습니다. 작성 내용을 유지한 채 최신 기록을 불러올 수 있습니다.');}
     if(id==='new'){
      const created=await s.request(base.slice(0,-1),{method:'POST',body:JSON.stringify({requestKey:'cs-handoff-admit-'+c.id,patientId:c.patient.id,kind:'admission',species:c.patient.species,title:'수술 후 입원'})});
      if(!s.valid())return;
      if(!created?.id)throw Error('새 입원기록의 응답을 확인하지 못했습니다. 입력을 유지한 채 다시 시도할 수 있습니다.');
      draft.target=created.id;draft.createdId=created.id;
      if(!Array.from(f.elements.target.options).some(option=>option.value===created.id))f.elements.target.add(new Option('새로 등록한 입원기록',created.id));
      f.elements.target.value=created.id;
      target=(await readTarget(created.id)).item;
     }
     const path=base+encodeURIComponent(target.id),{item:current,response}=await readTarget(target.id);
     if(!s.valid())return;
     if(current.status==='closed'){needReview('target');assertOpen(current);}
     if(response.canRecord===false||!C().canCreate(s.a,'ward'))throw Error('입원기록 작성 권한을 확인해주세요.');
     if(current.body.lastHandoff?.note!==note||current.body.lastHandoff?.recipientId!==f.elements.recipient.value){
      if(current.revision!==target.revision){needReview('target');throw Error('입원기록이 변경되었습니다. 작성 내용을 유지한 채 최신 인계를 불러올 수 있습니다.');}
      const data={note,recipientId:f.elements.recipient.value};
      const sourceLinks=checked.map(x=>({type:'surgery',id:c.id,field:x.id,revision:c.revision,block:x.title+'\n'+x.text}));
      const hash=JSON.stringify({id:current.id,data,sourceLinks});
      if(draft.attempt?.hash!==hash||draft.attempt.payload.revision!==current.revision)draft.attempt={hash,wardId:current.id,payload:{revision:current.revision,requestKey:crypto.randomUUID(),kind:'handoff',data,...(sourceLinks.length?{sourceLinks}:{})}};
      draft.uncertain=true;
      try{
       const result=await s.request(path+'/events',{method:'POST',body:JSON.stringify(draft.attempt.payload)});
       if(result?.id!==current.id||result.revision!==current.revision+1)throw Error('인계 저장 응답을 확인하지 못했습니다.');
       draft.uncertain=false;
      }catch(error){
       if(!s.valid())return;
       const code=Number(error.status||error.statusCode)||0;
       if(code>=400&&code<500&&code!==408){
        draft.uncertain=false;
        if(code===409)needReview('both');
        throw error;
       }
       throw Error('인계 저장 결과를 확인할 수 없습니다. 같은 창에서 저장 결과를 확인해주세요.');
      }
     }
     if(!s.valid())return;
     draft.savedWardId=current.id;
     if(!requestedRoom){setBusy(false);await finishHandoff(v,key,current);return;}
     try{
      const assigned=await assignSavedRoom(v,draft,requestedRoom);
      if(s.valid()){setBusy(false);await finishHandoff(v,key,assigned);}
     }catch(e){if(s.valid())await continueHandoffRoom(v,draft,key,e.message,requestedRoom.id);}
    }catch(err){
     if(!s.valid())return;
     out.textContent=err.message;
     if(!target&&draft.createdId)void loadTarget();
    }finally{
     if(s.valid()&&f.isConnected){
      setBusy(false);
      if(draft.uncertain)verify.focus();
      else if(refreshNeeded)retry.focus();
     }
    }
   };
   updateActions();
   if(draft.uncertain)out.textContent='이전에 요청한 인계의 저장 결과를 확인해주세요.';
   await loadTarget();
  }catch(e){if(s.valid()){out.textContent=e.message;button(body,'다시 확인',()=>handoff(ref));}}
 }
 function precautionRows(rx,intakes,pid){const rows=[],x=rx?.checks?.body;if(rx&&rx.patient?.id!==pid)throw Error('약물 확인사항의 환자가 다릅니다.');if(x){for(const [k,label,content]of [['allergy','알레르기·이상반응',x.allergyText],['medications','복용약·최근 중단약',x.medicationText]]){if(!content&&!['none','present'].includes(x[k]))continue;rows.push({id:'rx:'+k,source:'의료진 확인 기록',date:x.checkedAt||rx.checks.updated_at,revision:rx.checks.revision,label,text:content||({none:'확인 당시 해당 없음',present:'있음 · 상세 내용 재확인'})[x[k]],origin:rx.checks.id});}}
  for(const i of intakes?.items||[]){if(i.patient_id!==pid)continue;for(const [k,label]of [['allergies','알레르기·이상반응'],['medications','복용약']])if(i.body?.[k])rows.push({id:i.id+':'+k,source:'보호자 문진 · 현재 상태 확인 필요',date:i.created_at,revision:i.revision,label,text:i.body[k],origin:i.id});}return rows;
 }
 const block=r=>'['+r.source+' · '+stamp(r.date)+' · '+r.origin+' · v'+r.revision+']\n'+r.label+': '+r.text;
 async function precautions(ref){
  const v=await start(ref,ref.kind==='ward'?'환자 주의사항':'환자 주의사항 연결',true);
  if(!v)return;
  const {s,body,out}=v;
  let c=v.c;
  try{
   const ward=c.kind==='ward',slot=ward?'wardPlan':'anesthesiaSheet';
   same(c.source,c,ward?'admission':'surgery');assertOpen(c.source);
   if(!C().canCreate(s.a,c.kind))throw Error('기록 작성 권한이 필요합니다.');
   const key=s.a.identity()+':precautions:'+c.id,draft=drafts.get(key)||{selected:[],note:''};
   drafts.set(key,draft);
   body.innerHTML='<p><b>'+esc(c.patient.name)+'</b></p><section class="cx-care-card"><h3>현재 기록의 주의사항</h3><pre data-current-precautions></pre></section><form class="cx-handoff-form">'+
    (ward?'<label>주의사항 직접 입력<textarea name="directNote" maxlength="2000" rows="3" placeholder="추가로 기록할 주의사항">'+esc(draft.note||'')+'</textarea></label>':'')+
    '<section class="cx-care-card"><h3>문진·약물 확인사항 가져오기</h3><p role="status" data-precautions-status></p><div class="cx-care-list" data-precautions-source></div><label class="cx-check" data-precautions-confirm hidden><input type="checkbox" name="reviewed">선택한 내용과 현재 환자 상태를 대조했습니다.</label><button type="button" data-precautions-reload hidden>자료 다시 조회</button><div data-precautions-review></div></section>'+
    '<button type="submit" disabled>선택한 주의사항 추가</button></form>';
   const f=body.querySelector('form'),submit=f.querySelector('[type=submit]'),source=f.querySelector('[data-precautions-source]');
   const current=body.querySelector('[data-current-precautions]'),status=f.querySelector('[data-precautions-status]'),reload=f.querySelector('[data-precautions-reload]'),review=f.querySelector('[data-precautions-review]');
   let rows=[],loading=false;
   const note=()=>f.elements.directNote?.value.trim()||'';
   const chosen=()=>[...f.querySelectorAll('[data-risk]:checked:not(:disabled)')].map(x=>rows[+x.dataset.risk]);
   function update(){
    const selected=chosen().length;
    submit.disabled=!note()&&!selected;
    submit.textContent=note()?(selected?'주의사항 저장':'직접 입력 저장'):'선택한 주의사항 추가';
    f.querySelector('[data-precautions-confirm]').hidden=!f.querySelector('[data-risk]:not(:disabled)');
   }
   function showCurrent(){
    current.textContent=c.source.body[slot]?.note||'미입력';
    review.replaceChildren();
    if(c.patient.id&&(c.source.body.sourceLinks?.length||originId(c)||/\[(의료진 확인 기록|보호자 문진 · 현재 상태 확인 필요) · /.test(current.textContent))){
     button(review,'연결 원본 변경 확인',()=>reviewSources(ref));
    }
   }
   const rxRequest=()=>s.a.can('clinical.calculate')?s.request('/practice/rx/patients/'+encodeURIComponent(c.patient.id)):Promise.reject(Error('약물 확인사항 조회 권한이 없습니다.'));
   const intakeRequest=()=>s.request('/intakes?patientId='+encodeURIComponent(c.patient.id));
   async function loadSources(){
    if(loading||!s.valid())return;
    if(!c.patient.id){status.textContent='등록 환자와 연결하면 문진·약물 확인사항을 가져올 수 있습니다.';return;}
    loading=true;reload.hidden=true;status.textContent='문진·약물 확인사항을 확인하는 중입니다.';
    try{
     const results=await Promise.allSettled([rxRequest(),intakeRequest()]);
     if(!s.valid())return;
     const rx=results[0].status==='fulfilled'?results[0].value:null,intakes=results[1].status==='fulfilled'?results[1].value:null;
     rows=precautionRows(rx,intakes,c.patient.id);
     const previous=c.source.body[slot]?.note||'',links=c.source.body.sourceLinks||[];
     const linked=r=>previous.includes(block(r))||links.some(x=>x.destination==='precautions'&&x.id===r.origin&&x.field===r.id.split(':').at(-1))||previous.split('\n').some((line,i,lines)=>line.includes(' · '+r.origin+' · v')&&lines[i+1]?.startsWith(r.label+': '));
     source.innerHTML=rows.map((r,i)=>'<label class="cx-care-card"><span><input type="checkbox" data-risk="'+i+'" '+(linked(r)?'disabled':draft.selected.includes(r.id)?'checked':'')+'>'+esc(r.label)+'</span><small>'+esc(r.source+' · '+stamp(r.date))+(linked(r)?' · 이미 연결됨':'')+'</small><pre>'+esc(r.text)+'</pre></label>').join('');
     const failed=results.some(r=>r.status==='rejected');
     status.textContent=failed?'일부 자료를 확인하지 못했습니다.':rows.length?'현재 상태와 대조할 항목을 선택하세요.':'연결할 알레르기·복용약 자료가 없습니다.';
     for(const [i,result] of results.entries())if(result.status==='rejected'){
      const p=document.createElement('p');p.setAttribute('role','alert');
      p.textContent=(i?'보호자 문진':'의료진 약물 확인사항')+' 조회 실패 · '+result.reason.message;source.append(p);
     }
     reload.hidden=!failed;
     if(intakes?.next){const p=document.createElement('p');p.textContent='최근 문진 50건입니다. 이전 내용은 사전문진 목록에서 확인해주세요.';source.append(p);}
     f.elements.reviewed.checked=false;
    }catch(e){if(s.valid()){status.textContent=e.message||'가져올 자료를 확인하지 못했습니다.';reload.hidden=false;}}
    finally{if(s.valid()){loading=false;update();}}
   }
   reload.onclick=()=>void loadSources();
   f.oninput=e=>{
    draft.note=f.elements.directNote?.value||'';
    if(e.target.matches('[data-risk]')){draft.selected=chosen().map(x=>x.id);f.elements.reviewed.checked=false;}
    update();
   };
   f.onsubmit=async e=>{
    e.preventDefault();if(f.inert||!s.valid())return;
    const selected=chosen(),manual=note();
    if(!manual&&!selected.length)return;
    if(selected.length&&!f.elements.reviewed.checked){out.textContent='선택한 자료와 현재 환자 상태를 대조해주세요.';return;}
    lock(v,f,true);
    try{
     const [latest,rx,intakes]=await Promise.all([C().fresh(c,s.request),selected.some(x=>x.id.startsWith('rx:'))?rxRequest():null,selected.some(x=>!x.id.startsWith('rx:'))?intakeRequest():null]);
     if(!s.valid())return;
     same(latest.source,c,ward?'admission':'surgery');assertOpen(latest.source);
     if(latest.id!==c.id||!C().canCreate(s.a,c.kind))throw Error('선택한 기록과 작성 권한을 확인해주세요.');
     const updated=precautionRows(rx,intakes,c.patient.id);
     if(selected.some(r=>!updated.some(x=>x.id===r.id&&block(x)===block(r)))){
      reload.hidden=false;f.elements.reviewed.checked=false;
      throw Error('원본 정보가 변경되었습니다. 다시 조회해 비교해주세요.');
     }
     const event=planPayload(latest,[manual,...selected.map(block)]);
     if(!event){drafts.delete(key);await reopen(v,latest);return;}
     if(latest.revision!==c.revision){
      c=v.c=latest;showCurrent();await loadSources();
      throw Error('입원·마취기록이 바뀌었습니다. 최신 내용과 작성한 주의사항을 확인한 뒤 저장해주세요.');
     }
     if(selected.length)event.sourceLinks=selected.map(x=>({type:x.id.startsWith('rx:')?'rx':'intake',id:x.origin,field:x.id.split(':').at(-1),revision:x.revision,block:block(x)}));
     const hash=JSON.stringify([c.revision,event]);
     if(draft.attempt?.hash!==hash)draft.attempt={hash,payload:{...event,revision:c.revision,requestKey:crypto.randomUUID()}};
     const saved=await s.request(base+encodeURIComponent(c.id)+'/events',{method:'POST',body:JSON.stringify(draft.attempt.payload)});
     if(saved?.id!==c.id||saved.revision!==c.revision+1)throw Error('저장 결과를 확인하지 못했습니다. 작성한 내용이 유지됩니다.');
     drafts.delete(key);await reopen(v,latest);
    }catch(err){if(s.valid())out.textContent=err.message;}
    finally{if(s.valid()){lock(v,f,false);update();}}
   };
   showCurrent();update();await loadSources();
  }catch(e){if(s.valid()){out.textContent=e.message;button(body,'다시 확인',()=>precautions(ref));}}
 }
 function handoffOrigin(note){return /^\[마취 인계 · [^\n]+ · ([\w-]+) · v\d+\]/.exec(note||'')?.[1]||'';}
 function originId(c){return handoffOrigin(c.source?.body?.lastHandoff?.note);}
 async function openOrigin(ref){const v=await start(ref,'인계한 마취 원본');if(!v)return;try{const id=originId(v.c);if(!id)throw Error('연결된 마취 인계가 없습니다.');const source=await C().fresh({kind:'surgery',id},v.s.request);same(source.source,v.c,'surgery');v.body.innerHTML='<p>'+esc(source.patient.name+' · '+source.date+' · '+source.title)+'</p><p>원본의 최신 내용을 엽니다. 저장된 입원 인계는 그대로 유지됩니다.</p>';button(v.body,'마취기록 열기',()=>reopen(v,source));}catch(e){if(v.s.valid())v.out.textContent=e.message;}}
 const sourceBadgeCache=new Map();
 function updateSourceBadge(button,ref){
  const a=C().adapter(),key=[a.identity(),ref.id,ref.revision||0].join(':');button.dataset.sourceKey=key;
  if(!ref.linkedSources||ref.dirty)return;let cached=sourceBadgeCache.get(key);
  if(!cached||Date.now()-cached.at>60000){if(sourceBadgeCache.size>30)sourceBadgeCache.clear();cached={at:Date.now(),promise:a.request(base+encodeURIComponent(ref.id)+'/source-links').then(r=>{if(r.patientId!==ref.patientId||ref.revision&&r.revision!==ref.revision)throw Error('stale');return {count:r.links.filter(x=>x.changed&&!x.unavailable).length,incomplete:r.unresolved>0||r.links.some(x=>x.unavailable)};}).catch(()=>({incomplete:true,count:0}))};sourceBadgeCache.set(key,cached);}
  cached.promise.then(r=>{if(!a.ready()||[a.identity(),ref.id,ref.revision||0].join(':')!==key||button.dataset.sourceKey!==key||!button.isConnected)return;const text=r.count?'원본 변경 '+r.count+'개 · 확인':r.incomplete?'연결 원본 조회 확인 필요':'연결 원본 변경 확인';if(button.textContent!==text)button.textContent=text;button.dataset.changed=String(r.count>0||r.incomplete);});
 }

 function sourceSummary(item){const rows=(item?.body?.sourceLinks||[]).filter(x=>x.destination==='handoff'&&x.handoffAt===item.body.lastHandoff?.at&&x.appliedAt);if(!rows.length)return '';return '<details class="cx-source-addendum"><summary>선택 반영한 인계 변경 '+rows.length+'개</summary><small>최초 인계·인수 이력은 유지됩니다. 아래는 선택 반영한 최신 참고 내용입니다.</small>'+rows.map(x=>'<p><b>'+esc(x.label)+'</b> · '+esc(stamp(x.appliedAt))+'</p><pre>'+esc(x.displayText??'원본에서 삭제·해제됨 · 현재 상태 재확인 필요')+'</pre>').join('')+'</details>';}
 async function reviewSources(ref){const v=await start(ref,'연결 원본 변경 확인');if(!v)return;const {c,s,body,out}=v;
  try{out.textContent='가져온 항목의 원본 확인 중…';const result=await s.request(base+encodeURIComponent(c.id)+'/source-links');if(!s.valid())return;if(result.patientId!==c.patient.id||result.revision!==c.revision)throw Error('현재 기록이 변경되었습니다. 다시 열어 확인해주세요.');
   const changed=result.links.filter(x=>x.changed&&!x.unavailable),writable=C().canCreate(s.a,c.kind)&&c.status!=='closed';out.textContent=changed.length?'변경된 항목 '+changed.length+'개':result.unresolved||result.links.some(x=>x.unavailable)?'일부 원본을 확인하지 못했습니다.':result.links.length?'가져온 항목에 새로 확인할 변경이 없습니다.':'연결된 원본 항목이 없습니다.';
   body.innerHTML='<p>가져온 항목의 내용만 비교합니다. 처방·일정은 자동으로 바뀌지 않습니다.</p>'+(result.unresolved?'<p role="alert">이전 인계 중 원본 항목을 정확히 구분할 수 없는 내용이 있습니다. 인계한 마취 원본에서 확인해주세요.</p>':'')+result.links.filter(x=>x.unavailable).map(x=>'<p role="alert">'+esc(x.label)+' · '+esc(x.error)+'</p>').join('')+'<form class="cx-handoff-form">'+changed.map((x,i)=>'<section class="cx-care-card"><h3>'+esc(x.label)+'</h3><div class="cx-source-compare"><div><b>현재 기록</b><pre>'+esc(x.targetText??x.displayText??'원본에서 삭제·해제됨')+'</pre></div><div><b>원본의 현재 내용</b><pre>'+esc(x.currentText??'해당 정보가 삭제·해제되었습니다. 현재 상태를 다시 확인해주세요.')+'</pre></div></div>'+(!x.canApply?'<p>가져온 문구가 수정되었거나 이전 연결 범위를 확정할 수 없습니다. 현재 내용을 유지하거나 기록에서 직접 수정해주세요.</p>':'')+'<label>반영 방법<select data-source-choice="'+i+'" '+(!writable?'disabled':'')+'><option value="">선택해주세요</option><option value="keep">현재 내용 유지 · 이번 변경 확인</option><option value="apply" '+(!x.canApply?'disabled':'')+'>변경 내용 반영</option></select></label></section>').join('')+(changed.length&&writable?'<button type="submit" disabled>선택 항목 확인·저장</button>':'')+'</form><details><summary>연결·검토 내역 '+result.links.length+'개</summary>'+result.links.map(x=>'<section class="cx-care-card"><b>'+esc(x.label)+'</b><p>'+esc(x.reviewedAt?stamp(x.reviewedAt)+' · '+(x.decision==='apply'?'변경 반영':'현재 내용 유지'):'아직 변경 검토 이력 없음')+'</p><pre>'+esc(x.displayText??'원본에서 삭제·해제됨')+'</pre></section>').join('')+'</details>';
   if(result.unresolved&&originId(c))button(body,'인계한 마취 원본 보기',()=>openOrigin(c));if(result.links.some(x=>x.unavailable))button(body,'원본 다시 확인',()=>reviewSources(ref));
   const f=body.querySelector('form'),submit=f.querySelector('[type=submit]');if(!submit)return;f.onchange=()=>{submit.disabled=![...f.querySelectorAll('[data-source-choice]')].some(x=>x.value);};let attempt;
   f.onsubmit=async e=>{e.preventDefault();if(f.inert||!s.valid())return;try{const items=[...f.querySelectorAll('[data-source-choice]')].filter(x=>x.value).map(x=>({key:changed[+x.dataset.sourceChoice].key,expectedText:changed[+x.dataset.sourceChoice].currentText,mode:x.value}));if(!items.length)return;lock(v,f,true);const hash=JSON.stringify(items);if(attempt?.hash!==hash)attempt={hash,payload:{kind:'connection.source-review',revision:c.revision,requestKey:crypto.randomUUID(),data:{items}}};await s.request(base+encodeURIComponent(c.id)+'/events',{method:'POST',body:JSON.stringify(attempt.payload)});sourceBadgeCache.clear();await reopen(v,c);
    }catch(e){if(s.valid()){out.textContent=e.message;lock(v,f,false);button(body,'최신 내용 다시 비교',()=>reviewSources(ref));}}};
  }catch(e){if(s.valid()){out.textContent=e.message;button(body,'다시 확인',()=>reviewSources(ref));}}
 }

 const api={updateSourceBadge,reviewSources,sourceSummary,handoff,precautions,handoffParts,precautionRows,planPayload,append,originId,openOrigin};if(typeof module==='object'&&module.exports)module.exports=api;else g.ClinicCareHandoff=api;
})(typeof window==='undefined'?globalThis:window);
