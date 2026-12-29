/* Internal follow-up schedule and task controls. No external calendar requests. */
(function(){
 'use strict';
 let draftContext='',draftSchedule='',draftDates=new WeakMap(),draftKey='',draftInitial='',draftSource='',draft=[],items=[],legacyPlans=[],scope='',loading=false,error='',requestId=0,busy=new Set();
 const esc=v=>escapeHtml(String(v??''));
 const identity=()=>JSON.stringify([clinicReadScope(),saasSessionMeta?.id]);
 const canManage=()=>saasMode==='auth'&&!!saasMe&&saasPermission('followup.manage',saasMe.role==='owner');
 const kst=v=>new Date(Date.parse(v)+32400000).toISOString().slice(0,16);
 const utc=v=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'+09:00'))?new Date(v+'+09:00').toISOString():'';
 // Load the roster at the point of use, independently of the operations board.
 let memberState={key:'',rows:[],ready:false,loading:false,error:'',loadedAt:0,pending:null};
 function currentMembers(){const key=identity();if(memberState.key!==key){memberState={key,rows:[],ready:false,loading:false,error:'',loadedAt:0,pending:null};followupTeamMembers=[];}return memberState;}
 function memberOptions(selected=''){
  const people=new Map(currentMembers().rows.map(x=>[x.userId,x]));if(selected&&!people.has(selected))people.set(selected,{userId:selected,displayName:'기존 담당자 · 목록 확인 필요'});
  return '<option value="">담당자 미배정</option>'+[...people.values()].map(x=>`<option value="${esc(x.userId)}" ${x.userId===selected?'selected':''}>${esc(x.displayName||x.email||'병원 직원')}</option>`).join('');
 }
 function refreshMemberControls(){
  const state=currentMembers();
  document.querySelectorAll('[data-internal-day] select[data-field="assigneeUserId"],#internalTaskAssignee').forEach(el=>{const selected=el.value;if(el.dataset.memberBaseDisabled===undefined)el.dataset.memberBaseDisabled=String(el.disabled);el.innerHTML=memberOptions(selected);el.disabled=state.loading||el.dataset.memberBaseDisabled==='true';});
  refreshBulkAssignment();
  document.querySelectorAll('[data-internal-team-status]').forEach(el=>{el.innerHTML=`<span role="status">${state.loading?'직원 목록 확인 중…':state.error?'직원 목록을 불러오지 못했습니다. 기존 배정은 유지됩니다.':state.ready&&!state.rows.length?'배정 가능한 활성 직원이 없습니다.':''}</span><button type="button" class="btn btn-secondary" data-internal-team-refresh ${state.loading?'disabled':''}>${state.error?'직원 목록 다시 불러오기':'직원 목록 새로고침'}</button>`;el.querySelector('button').onclick=()=>void ensureMembers(true);});
 }
 function ensureMembers(force=false){
  const state=currentMembers();if(saasMode!=='auth'||!saasToken||!saasMe)return Promise.resolve();if(state.pending)return state.pending;
  if(!force&&(state.error||state.ready&&Date.now()-state.loadedAt<60000)){refreshMemberControls();return Promise.resolve();}
  state.loading=true;state.error='';refreshMemberControls();
  const task=(async()=>{try{
   const d=await saasRequest('/saas/members',{method:'GET'});if(identity()!==state.key||state!==memberState)return;
   if(!Array.isArray(d.members))throw Error('직원 목록 형식 오류');
   state.rows=[...new Map(d.members.filter(x=>x.status==='active'&&String(x.userId||'').trim()).map(x=>[String(x.userId),{userId:String(x.userId),displayName:String(x.displayName||''),email:String(x.email||''),role:String(x.role||'staff')}])).values()];
   state.ready=true;state.loadedAt=Date.now();followupTeamMembers=state.rows;
  }catch(e){if(identity()===state.key&&state===memberState)state.error=e.message||'직원 조회 실패';}
  finally{if(identity()===state.key&&state===memberState){state.loading=false;state.pending=null;refreshMemberControls();render();}}
  })();state.pending=task;return task;
 }
 function automaticDueAt(day){
  const base=new Date(String(caseInfo.dischargeDate)+'T00:00:00Z');base.setUTCDate(base.getUTCDate()+day);
  return Number.isFinite(base.getTime())?utc(base.toISOString().slice(0,10)+'T'+(followupSettings().time||'10:00')):'';
 }
 function plan(){
  const days=followupSelectedStages(),context=JSON.stringify([identity(),followupCaseNonce,window.crmCurrentPatient?.()?.patientId,activePatientJourney?.id,activePatientJourney?.version,days]),schedule=JSON.stringify([caseInfo.dischargeDate,followupSettings().time||'10:00']),key=JSON.stringify([context,schedule]);
  const source=serverFollowupState?.caseKey===followupCaseNonce&&serverFollowupState?.journeyId===activePatientJourney?.id?String(serverFollowupState.revision||1):'';
  let hydrate=false;if(key===draftKey&&!draftSource&&source){if(JSON.stringify(draft)===draftInitial&&!draft.some(row=>draftDates.get(row)?.touched))hydrate=true;else draftSource=source;}
  if(context===draftContext&&!hydrate){
   if(schedule!==draftSchedule){const untouched=JSON.stringify(draft)===draftInitial;
    for(const row of draft){const meta=draftDates.get(row);if(!meta?.automatic||row.status==='completed')continue;if(row.dueAt!==meta.value){meta.automatic=false;continue;}row.dueAt=automaticDueAt(row.day);meta.value=row.dueAt;}
    if(untouched)draftInitial=JSON.stringify(draft);draftSource=source||draftSource;
   }
   draftKey=key;draftSchedule=schedule;return draft;
  }
  draftContext=context;draftSchedule=schedule;draftKey=key;draftSource=source;draftDates=new WeakMap();
  draft=days.map(day=>{const old=source?[...(serverFollowupState.internalTasks||[]),...(serverFollowupState.disabledInternalTasks||[])].find(x=>x.stageDay===day):null;
   const row={day,title:old?.title||activeJourneyStage(day)?.focus||activeJourneyStage(day)?.title||('D+'+day+' 상태 확인'),dueAt:old?.dueAt||automaticDueAt(day),assigneeUserId:old?.assigneeUserId||'',enabled:old?old.status!=='canceled':true,status:old?.status||'scheduled'};
   draftDates.set(row,{automatic:!old?.dueAt,value:row.dueAt,touched:false});return row;
  });draftInitial=JSON.stringify(draft);return draft;
 }
 function hasDraftChanges(){const current=JSON.stringify([identity(),followupCaseNonce,window.crmCurrentPatient?.()?.patientId,activePatientJourney?.id,activePatientJourney?.version,followupSelectedStages()]);return current===draftContext&&(!!draftSource||JSON.stringify(draft)!==draftInitial||draft.some(row=>draftDates.get(row)?.touched));}
 function valid(){try{return plan().length>0&&plan().every(x=>x.enabled===false||x.title.trim()&&x.dueAt&&Number.isFinite(Date.parse(x.dueAt)));}catch{return false;}}
 function payload(){if(!valid())throw Error('업무 날짜와 내용을 확인해주세요.');return plan().map(({day,title,dueAt,assigneeUserId,enabled})=>({day,title,dueAt,assigneeUserId,enabled:enabled!==false}));}
 function bulkAssignable(){return plan().filter(x=>x.enabled!==false&&x.status!=='completed'&&!x.assigneeUserId);}
 function refreshBulkAssignment(){
  const box=document.querySelector('[data-internal-bulk]');if(!box)return;const state=currentMembers(),select=box.querySelector('select'),button=box.querySelector('button'),selected=select.value,count=bulkAssignable().length;
  select.innerHTML='<option value="">담당자 선택</option>'+state.rows.map(x=>'<option value="'+esc(x.userId)+'">'+esc(x.displayName||x.email||'병원 직원')+'</option>').join('');select.value=selected;
  const locked=!canManage()||followupGuideNavigationBusy||readFollowupGuideState().completionAttempted;select.disabled=locked||state.loading||!!state.error||!count;button.disabled=select.disabled||!select.value;
  box.querySelector('[data-bulk-count]').textContent='미배정 업무 '+count+'건';
 }
 function renderPlan(mount){
  if(!mount)return;const rows=plan();
  mount.innerHTML=`<div class="internal-followup-head"><h4>원내 업무 확인</h4><span>${rows.filter(x=>x.enabled!==false).length}건 활성 · 한국 시간</span></div><p>필요한 원내 업무만 켜세요. HOME·문자 일정은 변경되지 않습니다. 최종 저장 시 적용됩니다.</p>${serverFollowupState?.calendar?.provider&&!serverFollowupState?.internalTasks?'<p role="status">기존 외부 일정은 유지됩니다. 내부 일정으로 저장한 이후에는 외부 캘린더를 자동 변경하지 않습니다.</p>':''}<div class="internal-followup-head" data-internal-team-status></div><div class="internal-followup-columns" aria-hidden="true"><span></span><span>업무</span><span>예정일·시간</span><span>담당자</span></div><div class="internal-followup-plan">${rows.map(x=>`<div class="internal-followup-edit" data-internal-day="${x.day}"><label class="internal-day-toggle"><input type="checkbox" data-task-enabled aria-label="D+${x.day} 원내 업무 활성" ${x.enabled!==false?'checked':''} ${x.status==='completed'?'disabled':''}><b>D+${x.day}</b></label><label><span class="internal-field-label">업무</span><input data-field="title" maxlength="160" value="${esc(x.title)}" ${x.status==='completed'||x.enabled===false?'disabled':''}></label><label><span class="internal-field-label">예정일·시간</span><input type="datetime-local" max="9999-12-31T23:59" data-field="dueAt" value="${x.dueAt?kst(x.dueAt):''}" ${x.status==='completed'||x.enabled===false?'disabled':''}></label><label><span class="internal-field-label">담당자</span><select data-field="assigneeUserId" ${x.status==='completed'||x.enabled===false?'disabled':''}>${memberOptions(x.assigneeUserId)}</select></label>${x.status==='completed'?'<span>완료 · 기존 기록 유지</span>':''}</div>`).join('')}</div>`;
  if(canManage()){const key=draftKey,box=document.createElement('div');box.className='internal-followup-bulk';box.dataset.internalBulk='';box.innerHTML='<span data-bulk-count></span><label>같은 담당자 지정<select aria-label="미배정 업무 담당자"></select></label><button type="button" class="btn btn-secondary">미배정 업무에 적용</button><span role="status" data-bulk-result></span>';mount.querySelector('[data-internal-team-status]').after(box);
   box.querySelector('select').onchange=refreshBulkAssignment;box.querySelector('button').onclick=()=>{const member=box.querySelector('select').value,rows=bulkAssignable(),state=currentMembers();if(key!==draftKey||!canManage()||followupGuideNavigationBusy||readFollowupGuideState().completionAttempted||state.loading||state.error||!state.rows.some(x=>x.userId===member))return;for(const row of rows){row.assigneeUserId=member;const select=mount.querySelector('[data-internal-day="'+row.day+'"] [data-field="assigneeUserId"]');if(select)select.value=member;}refreshBulkAssignment();box.querySelector('[data-bulk-result]').textContent=rows.length+'건 적용 · 최종 저장 시 반영';};}
  mount.querySelectorAll('[data-task-enabled]').forEach(el=>el.addEventListener('change',()=>{const row=draft.find(x=>x.day===Number(el.closest('[data-internal-day]').dataset.internalDay));if(row.status==='completed')return;row.enabled=el.checked;renderPlan(mount);renderFollowupGuide();}));
  mount.querySelectorAll('[data-field]').forEach(el=>el.addEventListener(el.tagName==='SELECT'?'change':'input',()=>{const row=draft.find(x=>x.day===Number(el.closest('[data-internal-day]').dataset.internalDay));if(el.dataset.field==='dueAt')draftDates.set(row,{automatic:false,value:utc(el.value),touched:true});row[el.dataset.field]=el.dataset.field==='dueAt'?utc(el.value):el.value;const next=document.getElementById('followupGuideNext');if(next)next.disabled=!valid();refreshBulkAssignment();}));
  refreshMemberControls();void ensureMembers();
 }
 async function load(){
  const key=identity();if(loading&&scope===key)return;const id=++requestId;if(scope!==key){scope=key;items=[];legacyPlans=[];}if(saasMode!=='auth'||!saasMe||!followupAllowed(false)){items=[];legacyPlans=[];loading=false;render();return;}loading=true;error='';render();void ensureMembers();
  try{const d=await saasRequest('/saas/followup/tasks');if(identity()!==key||requestId!==id)return;if(!Array.isArray(d.items))throw Error('업무 조회 형식을 확인하지 못했습니다.');items=d.items;legacyPlans=d.legacyPlans||[];error=d.legacyTruncated?'이전 계획 50건까지 표시했습니다. 전환 후 새로고침하면 다음 계획을 확인할 수 있습니다.':d.truncated?'600건까지 표시했습니다. 오늘 업무에서 기간을 좁혀 확인하세요.':'';}
  catch(e){if(identity()===key&&requestId===id)error=e.message||'업무를 불러오지 못했습니다.';}
  finally{if(identity()===key&&requestId===id){loading=false;render();updateDailyWorkflowIndicators();if(analyticsSnapshot()&&!analyticsLoading)void loadAnalytics(false);}}
 }
 const label=x=>({completed:'완료',held:'보류',scheduled:'예정',overdue:'지연'})[x.operationalStatus||x.status]||'예정';
 function watchDialog(dialog,key){const timer=setInterval(()=>{if(key!==identity()){dialog.close();dialog.remove();}},500);dialog.addEventListener('close',()=>clearInterval(timer),{once:true});}
 function buttons(x){return `${x.status!=='completed'?`<button type="button" class="btn btn-primary" data-internal-complete="${esc(x.id)}">완료</button>`:''}<button type="button" class="btn btn-secondary" data-internal-open="${esc(x.id)}">${x.status==='completed'?'완료 기록':'상세·보류'}</button>`;}
 const isOpen=x=>!['completed','cancelled','canceled'].includes(x.status);
 const isOverdue=x=>isOpen(x)&&x.operationalStatus==='overdue';
 function render(){
  const mount=document.getElementById('internalFollowupBoard');if(!mount)return;if(scope!==identity()){items=[];legacyPlans=[];error='';}
  const visible=items.filter(x=>x.status!=='completed').sort((a,b)=>Number(isOverdue(b))-Number(isOverdue(a))),done=items.filter(x=>x.status==='completed');
  const rows=xs=>xs.map(x=>`<article class="internal-followup-row"><div><b>${esc(x.patientName)} · ${esc(x.title)}</b><span>${esc(kst(x.dueAt).replace('T',' '))} · ${window.ClinicWorkflowState?.badge('task',x.status==='completed'?'completed':x.status==='held'?'held':x.operationalStatus||x.status)||esc(label(x))}${x.assigneeUserId?' · '+esc(followupMemberById(x.assigneeUserId)?.displayName||'담당자 지정됨'):''}</span></div>${buttons(x)}</article>`).join('');
  mount.innerHTML=`<div class="internal-followup-head"><h3 tabindex="-1">후속관리 업무</h3><button type="button" class="btn btn-secondary" data-internal-refresh ${loading?'disabled':''}>새로고침</button></div>${error?`<p role="alert">${esc(error)}</p>`:''}${loading?'<p role="status">업무 확인 중…</p>':''}<p>최근 30일~앞으로 90일의 업무</p>${rows(visible)}${!loading&&!error&&!visible.length?'<p>예정된 업무가 없습니다.</p>':''}${legacyPlans.length?`<details><summary>이전 계획 내부 업무로 전환 · ${legacyPlans.length}건</summary><p>기존 외부 일정은 삭제되지 않습니다. 완료된 업무를 확인한 뒤 전환하세요.</p>${legacyPlans.map(x=>`<article class="internal-followup-row"><div><b>${esc(x.patientName)} · ${esc(x.title)}</b><span>${esc(x.startDate)} 시작</span></div><button class="btn btn-secondary" data-internal-adopt="${esc(x.caseKey)}">확인 후 전환</button></article>`).join('')}</details>`:''}${done.length?`<details><summary>완료 ${done.length}건</summary>${rows(done)}</details>`:''}`;
  mount.querySelector('[data-internal-refresh]').onclick=load;mount.querySelectorAll('[data-internal-adopt]').forEach(b=>b.onclick=()=>adopt(legacyPlans.find(x=>x.caseKey===b.dataset.internalAdopt)));bind(mount,items);
 }
 function bind(mount,rows){mount.querySelectorAll('[data-internal-complete]').forEach(b=>{b.onclick=()=>quickComplete(rows.find(x=>x.id===b.dataset.internalComplete),b);});mount.querySelectorAll('[data-internal-open]').forEach(b=>{b.onclick=()=>open(rows.find(x=>x.id===b.dataset.internalOpen));});}
 async function quickComplete(item,button){if(!item||busy.has(item.id))return;if(!canManage()){toast('업무 관리 권한이 필요합니다. 원장님에게 직원 권한 설정을 확인해주세요.');return;}const key=identity(),old=button.textContent;busy.add(item.id);button.disabled=true;button.textContent='저장 중…';try{await saasRequest('/saas/followup/cases/'+encodeURIComponent(item.caseKey)+'/tasks/'+item.stageDay,{method:'PATCH',body:JSON.stringify({action:'complete',expectedRevision:item.caseRevision})});if(key!==identity())return;toast('업무를 완료했습니다.');await Promise.allSettled([load(),loadFollowupScheduleBoard(false)]);document.querySelector('#crmPatientWorkspace [data-workspace-refresh]')?.click();}catch(e){if(key===identity())toast((e.message||'저장 결과를 확인하지 못했습니다.')+' 새로고침 후 확인해주세요.');}finally{busy.delete(item.id);button.disabled=false;button.textContent=old;}}
 async function open(item){
  if(!item)return;if(!canManage()){toast('업무 관리 권한이 필요합니다.');return;}const key=identity();document.getElementById('internalTaskDialog')?.remove();const dialog=document.createElement('dialog');dialog.id='internalTaskDialog';dialog.className='internal-task-dialog';
  dialog.innerHTML=`<form method="dialog"><div class="internal-followup-head"><h3>${esc(item.title)}</h3><button class="btn btn-secondary" value="close">닫기</button></div></form><p>${esc(item.patientName)} · D+${item.stageDay} · ${esc(label(item))}</p><label>담당자<select id="internalTaskAssignee">${memberOptions(item.assigneeUserId||'')}</select></label><div class="internal-followup-head" data-internal-team-status></div><label>메모<textarea id="internalTaskNote" maxlength="1500">${esc(item.note||'')}</textarea></label><label>재연락 날짜·시간 · 한국 시간<input id="internalTaskDate" type="datetime-local" max="9999-12-31T23:59" value="${kst(new Date(Math.max(Date.now()+3600000,Date.parse(item.dueAt))).toISOString())}"></label><div class="internal-task-actions"><button class="btn btn-primary" data-task-action="complete">완료</button><button class="btn btn-secondary" data-task-action="hold">보류</button><button class="btn btn-secondary" data-task-action="reschedule">재연락 예약</button>${item.status==='completed'||item.status==='held'?'<button class="btn btn-secondary" data-task-action="reopen">다시 열기</button>':''}</div><p role="alert" id="internalTaskError"></p>`;
  if(window.ClinicConnections){const source=window.ClinicConnections.taskSource(item.caseKey);if(source){const button=document.createElement('button');button.type='button';button.className='btn btn-secondary';button.textContent='원본 진료기록 열기';button.onclick=async()=>{const ok=await window.CarestepPractice.connection(source.kind,{date:source.date||item.dueDate,patient:{id:item.patientId}},source.id);if(ok!==false)dialog.close();};dialog.querySelector('.internal-task-actions').before(button);}}if(window.ClinicContinuity&&window.ClinicConnections?.adapter()?.can('records.read')){const b=document.createElement('button');b.type='button';b.className='btn btn-secondary';b.textContent='재진 기록 작성·연결';const initialTime=dialog.querySelector('[type=datetime-local]').value;b.onclick=()=>{const values={note:dialog.querySelector('textarea').value,assignee:dialog.querySelector('select').value};if(values.note!==(item.note||'')||values.assignee!==(item.assigneeUserId||'')||dialog.querySelector('[type=datetime-local]').value!==initialTime){dialog.querySelector('[role=alert]').textContent='수정한 업무 메모·담당자·날짜를 먼저 저장해주세요.';return;}dialog.close();void window.ClinicContinuity.revisit(item);};dialog.querySelector('.internal-task-actions').before(b);}document.body.append(dialog);dialog.showModal();refreshMemberControls();void ensureMembers();watchDialog(dialog,key);dialog.addEventListener('close',()=>dialog.remove());
  dialog.querySelectorAll('[data-task-action]').forEach(btn=>btn.onclick=async()=>{
   if(busy.has(item.id)||key!==identity())return;const action=btn.dataset.taskAction,body={action,expectedRevision:item.caseRevision,note:dialog.querySelector('textarea').value,assigneeUserId:dialog.querySelector('select').value};if(action==='reschedule'){body.dueAt=utc(dialog.querySelector('input').value);if(!body.dueAt||Date.parse(body.dueAt)<=Date.now()){dialog.querySelector('[role=alert]').textContent='재연락 시간을 이후 시각으로 입력해주세요.';return;}}
   busy.add(item.id);dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
   try{await saasRequest('/saas/followup/cases/'+encodeURIComponent(item.caseKey)+'/tasks/'+item.stageDay,{method:'PATCH',body:JSON.stringify(body)});if(key!==identity())return;dialog.close();toast('업무를 저장했습니다.');await Promise.allSettled([load(),loadFollowupScheduleBoard(false)]);document.querySelector('#crmPatientWorkspace [data-workspace-refresh]')?.click();}
   catch(e){if(key===identity())dialog.querySelector('[role=alert]').textContent=(e.message||'저장 결과를 확인하지 못했습니다.')+' 최신 업무를 다시 확인해주세요.';}
   finally{busy.delete(item.id);dialog.querySelectorAll('button').forEach(b=>b.disabled=false);}
  });
 }
 function enhance(mount,rows){if(!mount)return;for(const el of mount.querySelectorAll('[data-work-id]')){const item=rows.find(x=>x.id===el.dataset.workId&&x.sourceType==='internal');if(item){const actions=el.querySelector('.work-first-actions');actions.innerHTML=buttons(item);bind(actions,[item]);}}}
 async function adopt(plan){
  if(!plan||!canManage())return;const key=identity();try{const d=await saasRequest('/saas/followup/cases/'+encodeURIComponent(plan.caseKey));if(key!==identity())return;const c=d.case;if(!c||c.patientId!==plan.patientId||c.internalTasks)throw Error('계획이 변경되었습니다. 새로고침해주세요.');
  const dialog=document.createElement('dialog');dialog.className='internal-task-dialog';dialog.innerHTML=`<form method="dialog"><div class="internal-followup-head"><h3>${esc(plan.patientName)} · 내부 업무로 전환</h3><button class="btn btn-secondary">닫기</button></div></form><p>이미 완료된 업무만 체크하세요. 기존 외부 일정은 유지되며, 전환 후에는 CARESTEP에서 처리합니다.</p>${c.stageDays.map(day=>`<label><span><input type="checkbox" data-adopt-day="${day}" style="width:auto"> D+${day} 업무 완료</span></label>`).join('')}<button class="btn btn-primary" data-adopt-save>확인한 상태로 전환</button><p role="alert"></p>`;document.body.append(dialog);dialog.showModal();watchDialog(dialog,key);dialog.onclose=()=>dialog.remove();dialog.querySelector('[data-adopt-save]').onclick=async()=>{if(key!==identity())return;const button=dialog.querySelector('[data-adopt-save]');button.disabled=true;try{const internalTasks=c.stageDays.map(day=>{const date=new Date(c.startDate+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+day);return {day,title:`D+${day} ${plan.title}`,dueAt:new Date(date.toISOString().slice(0,10)+'T10:00:00+09:00').toISOString(),assigneeUserId:'',initialStatus:dialog.querySelector(`[data-adopt-day="${day}"]`).checked?'completed':'scheduled'};});await saasRequest('/saas/followup/cases/'+encodeURIComponent(c.caseKey),{method:'PUT',body:JSON.stringify({patientId:c.patientId,startDate:c.startDate,stageDays:c.stageDays,status:'active',journeyId:c.journeyId,journeyVersion:c.journeyVersion,templateId:c.templateId,expectedRevision:c.revision,internalTasks})});if(key===identity()){dialog.close();await load();}}catch(e){dialog.querySelector('[role=alert]').textContent=(e.message||'전환 결과를 확인하지 못했습니다.')+' 창을 닫고 새로고침해주세요.';}};
  }catch(e){toast(e.message||'계획을 확인하지 못했습니다.');}
 }
 function mount(){const operation=document.getElementById('followupOperationShell');if(operation&&!document.getElementById('internalFollowupBoard')){const section=document.createElement('section');section.id='internalFollowupBoard';section.className='internal-followup-board';operation.prepend(section);void load();void loadFollowupTeamMembers().then(()=>{if(followupGuideStep===3)renderPlan(document.getElementById('guideCalendarIntro'));});}}
 let analytics=null,analyticsKey='',analyticsError='',analyticsLoading=false,analyticsRequest=0;
 const analyticsIdentity=()=>JSON.stringify([identity(),followupAnalyticsPeriodDays()]);
 function analyticsSnapshot(){return analyticsKey===analyticsIdentity()?analytics:null;}
 function renderAnalytics(){
  const mount=document.getElementById('internalFollowupAnalytics');if(!mount)return;
  const allowed=saasMode==='auth'&&!!saasMe&&followupAnalyticsAllowed(false),data=analyticsSnapshot();
  const exportButton=document.getElementById('exportFollowupAnalytics');if(exportButton)exportButton.disabled=!allowed||!data||analyticsLoading||!!analyticsError;
  if(!allowed){mount.innerHTML='<p>운영 분석을 사용할 수 있는 병원 계정으로 로그인해주세요.</p>';return;}
  if(analyticsKey!==analyticsIdentity()){mount.innerHTML='<p>통계 새로고침을 눌러 처리 현황을 확인하세요.</p>';return;}
  if(analyticsLoading||analyticsError||!data){mount.innerHTML=`<p ${analyticsError?'role="alert"':''}>${esc(analyticsError||(analyticsLoading?'처리 현황 확인 중…':'통계 새로고침을 눌러주세요.'))}</p>`;return;}
  const t=data.totals,percent=t.total?Math.round(t.completed/t.total*100):0;
  const table=(title,rows,key)=>`<div class="analytics-card"><h4>${title}</h4>${rows.length?`<table><thead><tr><th scope="col">구분</th><th scope="col">전체</th><th scope="col">예정</th><th scope="col">완료</th><th scope="col">보류</th><th scope="col">지연</th></tr></thead><tbody>${rows.map(x=>`<tr><th scope="row">${esc(key(x))}</th>${['total','scheduled','completed','held','overdue'].map(k=>`<td>${Number(x[k])||0}</td>`).join('')}</tr>`).join('')}</tbody></table>`:'<p>집계할 업무가 없습니다.</p>'}</div>`;
  mount.innerHTML=`<p>${esc(data.from)} ~ ${esc(data.to)} · 한국 시간 · 예정일 기준</p><div class="followup-analytics-kpis">${[['전체',t.total],['예정',t.scheduled],['완료',t.completed],['보류',t.held],['지연',t.overdue],['완료율',percent+'%']].map(([k,v])=>`<div class="analytics-kpi"><span>${k}</span><b>${v}</b></div>`).join('')}</div><div class="followup-analytics-grid">${table('단계별 처리',data.stages,x=>'D+'+x.stageDay)}${table('담당자별 처리',data.staff,x=>x.assigneeUserId?(followupMemberById(x.assigneeUserId)?.displayName||'기존 담당자'):'미배정')}</div>`;
 }
 async function loadAnalytics(showToast=true){
  const key=analyticsIdentity();if(analyticsLoading&&analyticsKey===key)return;if(saasMode!=='auth'||!saasMe||!followupAnalyticsAllowed(showToast)){analytics=null;analyticsKey='';renderAnalytics();return;}
  const request=++analyticsRequest;analyticsKey=key;analytics=null;analyticsError='';analyticsLoading=true;renderAnalytics();
  try{const days=followupAnalyticsPeriodDays(),d=await saasRequest('/saas/followup/tasks?view=analytics&days='+days);if(key!==analyticsIdentity()||request!==analyticsRequest)return;
   if(d?.ok!==true||!d.totals||!Array.isArray(d.stages)||!Array.isArray(d.staff))throw Error('통계 응답을 확인하지 못했습니다.');analytics=d;await loadFollowupTeamMembers();if(key!==analyticsIdentity()||request!==analyticsRequest)return;if(showToast)toast('후속관리 업무 통계를 새로고침했습니다.');
  }catch(e){if(key===analyticsIdentity()&&request===analyticsRequest){analytics=null;analyticsError=e.message||'통계를 불러오지 못했습니다.';}}
  finally{if(request===analyticsRequest){analyticsLoading=false;renderAnalytics();}}
 }
 function analyticsCsv(){const d=analyticsSnapshot();if(!d||analyticsError||analyticsLoading)return '';const rows=[['기간',d.from,d.to],['구분','항목','전체','예정','완료','보류','지연']],add=(group,label,x)=>rows.push([group,label,...['total','scheduled','completed','held','overdue'].map(k=>Number(x[k])||0)]);add('요약','전체',d.totals);d.stages.forEach(x=>add('단계','D+'+x.stageDay,x));d.staff.forEach(x=>add('담당자',x.assigneeUserId?(followupMemberById(x.assigneeUserId)?.displayName||'기존 담당자'):'미배정',x));return '\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');}
 function exportAnalytics(){if(!followupAnalyticsAllowed(true))return;const content=analyticsCsv();if(!content){toast('먼저 통계를 새로고침해주세요.');return;}downloadTextFile('후속관리_업무집계.csv',content,'text/csv;charset=utf-8');}

 window.ClinicFollowupTasks={analyticsSnapshot,renderAnalytics,loadAnalytics,analyticsCsv,exportAnalytics,counts:()=>{const rows=scope===identity()?items.filter(isOpen):[];const today=new Date(Date.now()+32400000).toISOString().slice(0,10),attention=rows.filter(isOverdue).length;return {total:rows.length,today:rows.filter(x=>x.dueDate===today).length,attention,scheduled:rows.length-attention};},plan,hasDraftChanges,valid,payload,renderPlan,load,render,open,bind,buttons,enhance,mount};
})();
