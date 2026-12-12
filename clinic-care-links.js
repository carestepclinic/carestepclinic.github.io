/* Patient-scoped care transitions. No messages, signatures or prescriptions are submitted. */
(function(g){'use strict';
 const text=v=>String(v??'').trim(),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const local=v=>v&&Number.isFinite(Date.parse(v))?new Date(Date.parse(v)+32400000).toISOString().slice(0,16):'';
 const C=()=>g.ClinicConnections;
 const source=c=>({kind:c.kind,id:c.id,...(c.issueId?{issueId:c.issueId}:{}),...(c.kind==='bookings'?{date:c.date}:{})});
 const key=c=>'clinical-recheck:'+c.kind+':'+c.id+(c.kind==='bookings'?':'+c.date:'')+(c.issueId?':issue:'+c.issueId:'');
 const finished=p=>p?.status==='completed'||p?.internalTasks?.some(t=>t.stageDay===0&&t.status==='completed');
 function candidates(c){if(c.kind!=='healthcheck'||!g.HealthcheckRecord)return [];return g.HealthcheckRecord.managementConfirmed(c.record).filter(x=>x.id&&['priority','followup','care'].includes(x.status)).map(x=>({...c,issueId:x.id,title:x.title,issue:x,followupDate:'',followup:[x.finding,x.action,x.timing&&'권고 시점: '+x.timing,x.tests&&'예정 검사: '+x.tests].filter(Boolean).join('\n')}));}
 function taskPayload(c,p,values,enabled=true){
  if(!c.patient?.id||p&&p.patientId!==c.patient.id)throw Error('업무의 환자 연결을 확인해주세요.');
  if(finished(p))throw Error('완료된 업무는 변경하지 않습니다.');
  if(p&&p.status!=='active'&&p.status!=='draft')throw Error('중단·취소된 업무는 후속관리에서 확인해주세요.');
  if((p?.disabledInternalTasks||[]).some(t=>t.stageDay===0))throw Error('중단된 업무는 후속관리에서 확인해주세요.');const existing=p?.internalTasks||[];if(existing.some(t=>t.stageDay!==0))throw Error('여러 단계가 있는 업무는 후속관리에서 변경해주세요.');
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(values.dueAt)||!Number.isFinite(Date.parse(values.dueAt+':00+09:00')))throw Error('예정일과 시간을 직접 선택해주세요.');
  const title=text(values.title);if(!title||title.length>160)throw Error('업무 내용을 160자 이내로 입력해주세요.');
  return {patientId:c.patient.id,startDate:values.dueAt.slice(0,10),stageDays:[0],status:'active',expectedRevision:p?.revision||0,internalTasks:[{day:0,title,dueAt:new Date(values.dueAt+':00+09:00').toISOString(),assigneeUserId:values.assigneeUserId||'',enabled}]};
 }
 async function task(c,request){try{const p=(await request('/followup/cases/'+encodeURIComponent(key(c)))).case;if(!p||p.patientId!==c.patient.id||p.caseKey!==key(c))throw Error('업무의 환자·원본 연결을 확인해주세요.');return p;}catch(e){if(Number(e.status||e.statusCode)===404)return null;throw e;}}
 const managementDrafts=new Map();
 const oldTask=p=>p?.internalTasks?.find(t=>t.stageDay===0)||p?.disabledInternalTasks?.find(t=>t.stageDay===0);
 async function ensureIssueContext(c){if(c.issueId&&!g.HealthcheckRecord)await g.ClinicLazyModules?.ensure('healthcheck');return issueContext(c);}
 function issueContext(c){if(!c.issueId)return c;const row=candidates(c).find(x=>x.issueId===c.issueId);if(!row)throw Error('관리 항목의 최신 소견과 수의사 확인 상태를 다시 확인해주세요.');return row;}
 async function start(ref,title,allowUnregisteredWard=false){if(ref.dirty){C().notice('작성 중인 내용을 저장한 뒤 연결해주세요.');return null;}const d=C().modal(title),s=C().session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='저장된 기록 확인 중…';try{const c=await C().fresh(ref,s.request);if(c.id!==ref.id||!c.patient.id&&!(allowUnregisteredWard&&c.kind==='ward')||ref.patientId&&ref.patientId!==c.patient.id)throw Error('등록 환자 연결을 확인해주세요.');out.textContent='';return {d,s,body,out,c};}catch(e){if(s.valid()){out.textContent=e.message;const b=document.createElement('button');b.textContent='닫기';b.onclick=C().close;body.append(b);}return null;}}
 async function management(ref){const v=await start(ref,'관리 항목별 재검 업무');if(!v)return;const {s,body,out,c}=v;if(!s.a.can('followup.manage')){out.textContent='후속관리 업무 권한이 필요합니다.';return;}const rows=candidates(c);if(!rows.length){out.textContent='수의사가 확인한 관리 항목이 없습니다. 건강검진에서 먼저 확인해주세요.';return;}
  body.innerHTML='<p>'+esc(c.patient.name)+' · 선택한 항목만 업무로 등록합니다. 권고 시점은 참고하고 실제 날짜를 지정하세요.</p><div class="cx-care-actions"><button data-all>등록 가능한 항목 전체 선택</button><button data-none>전체 해제</button></div><form><div class="cx-care-list"></div><button type="submit">선택한 업무 저장</button></form>';
  const form=body.querySelector('form'),list=body.querySelector('.cx-care-list');let roster=[];try{roster=(await s.request('/members')).members||[];}catch(e){out.textContent=e.message;return;}
  let busy=false;const entries=[];const draftKey=row=>s.a.identity()+':management:'+key(row);const remember=()=>{for(const e of entries)if(!e.locked)managementDrafts.set(draftKey(e.row),{values:readCard(e),picked:e.card.querySelector('[data-pick]').checked});};
  for(let offset=0;offset<rows.length;offset+=4){await Promise.all(rows.slice(offset,offset+4).map(async row=>{const card=document.createElement('article');card.className='cx-care-card';list.append(card);let prior=null,err='';try{prior=await task(row,s.request);}catch(e){err=e.message;}if(!s.valid())return;const old=oldTask(prior),locked=!!err||finished(prior)||!!prior&&!['active','draft'].includes(prior.status)||old?.enabled===false||!!prior?.disabledInternalTasks?.some(x=>x.stageDay===0);const entry={row,prior,card,locked};entries.push(entry);
    card.innerHTML='<label class="cx-check"><input type="checkbox" data-pick '+(locked?'disabled':'')+'><b>'+esc(row.title)+'</b></label><p>'+esc(err|| (finished(prior)?'완료된 업무 · 이력 유지':old?.enabled===false?'중단된 업무 · 후속관리에서 확인':prior?'등록된 업무 · 선택하면 일정·담당자 변경':'새 업무'))+'</p><details><summary>관리 내용 참고</summary><p class="cx-care-prose">'+esc(row.followup||'상세 기록 참고')+'</p></details><div class="cx-care-grid"><label>업무 내용<input data-title maxlength="160" value="'+esc(old?.title||row.title)+'" '+(locked?'disabled':'')+'></label><label>예정일·시간<input data-due type="datetime-local" value="'+esc(local(old?.dueAt))+'" '+(locked?'disabled':'')+'></label><label>담당자<select data-staff '+(locked?'disabled':'')+'><option value="">미배정</option>'+roster.filter(m=>m.status==='active'||m.userId===old?.assigneeUserId).map(m=>'<option value="'+esc(m.userId)+'" '+(m.userId===old?.assigneeUserId?'selected':'')+'>'+esc(m.displayName||m.email)+'</option>').join('')+'</select></label></div><button type="button" data-single '+(locked?'disabled':'')+'>이 항목의 업무·예약 열기</button><span data-result role="status"></span>';
    const kept=managementDrafts.get(draftKey(row));if(kept&&!locked){for(const [name,selector]of [['title','[data-title]'],['dueAt','[data-due]'],['assigneeUserId','[data-staff]']])card.querySelector(selector).value=kept.values[name]||'';card.querySelector('[data-pick]').checked=kept.picked;}card.oninput=remember;card.onchange=remember;card.querySelector('[data-single]').onclick=()=>{if(busy)return;remember();const values=readCard(entry);C().recheckDrafts.set(C().recheckKey(row),{values});C().recheck(row);};
  }));if(!s.valid())return;}
  function readCard(e){return {title:e.card.querySelector('[data-title]').value,dueAt:e.card.querySelector('[data-due]').value,assigneeUserId:e.card.querySelector('[data-staff]').value};}
  body.querySelector('[data-all]').onclick=()=>entries.filter(x=>!x.locked).forEach(x=>x.card.querySelector('[data-pick]').checked=true);body.querySelector('[data-none]').onclick=()=>entries.forEach(x=>x.card.querySelector('[data-pick]').checked=false);
  form.onsubmit=async e=>{e.preventDefault();if(busy||!s.valid())return;remember();const chosen=entries.filter(x=>x.card.querySelector('[data-pick]').checked&&!x.locked);if(!chosen.length){out.textContent='등록할 항목을 선택해주세요.';return;}try{chosen.forEach(x=>taskPayload(x.row,x.prior,readCard(x)));}catch(e){out.textContent=e.message;return;}busy=true;const disabled=[...body.querySelectorAll('button,input,select')].map(el=>[el,el.disabled]);disabled.forEach(([el])=>el.disabled=true);let count=0;
   try{const current=await C().fresh(c,s.request);if(current.patient.id!==c.patient.id)throw Error('환자 연결이 변경되었습니다.');const valid=candidates(current);for(const e of chosen){const match=valid.find(x=>x.issueId===e.row.issueId);if(!match||JSON.stringify(match.issue)!==JSON.stringify(e.row.issue))throw Error('관리 소견이 변경되었습니다. 저장하지 않은 항목은 다시 확인해주세요.');const values=readCard(e),payload=taskPayload(e.row,e.prior,values);try{const saved=(await s.request('/followup/cases/'+encodeURIComponent(key(e.row)),{method:'PUT',body:JSON.stringify(payload)})).case;if(!saved||saved.caseKey!==key(e.row)||saved.patientId!==c.patient.id)throw Error('저장 결과 확인 필요');e.prior=saved;managementDrafts.delete(draftKey(e.row));e.card.querySelector('[data-pick]').checked=false;e.card.querySelector('[data-result]').textContent='저장 완료';count++;}catch(err){e.locked=true;e.card.querySelector('[data-result]').textContent='저장 상태 확인 필요 · 창을 다시 열어 확인해주세요.';throw err;}}
    out.textContent=count+'개 업무를 저장했습니다. 오늘 진료·후속관리에서 확인할 수 있습니다.';g.ClinicFollowupTasks?.load?.();
   }catch(e){if(s.valid())out.textContent=count+'개 저장 완료 · '+e.message;}finally{busy=false;if(s.valid()){disabled.forEach(([el,value])=>el.disabled=value);entries.filter(x=>x.locked).forEach(x=>x.card.querySelectorAll('input,select,button').forEach(el=>el.disabled=true));}}
  };
 }
 async function preparation(ref){const v=await start(ref,'수술 준비 · 동의서·예약');if(!v)return;const {s,body,out,c}=v;body.innerHTML='<p>'+esc(c.patient.name)+' · '+esc(c.date)+' · '+esc(c.title)+'</p><p>같은 환자의 자료입니다. 날짜와 진료명을 확인하세요. 서명·의료진 확인 상태는 자동 변경하지 않습니다.</p>';const linked=c.source.body.connectionEpisode?.members||[];
  for(const kind of ['consents','bookings']){const box=document.createElement('section');box.innerHTML='<h3>'+(kind==='consents'?'진료 동의서':'수술실·장비 예약')+'</h3><div class="cx-records"></div>';body.append(box);const host=box.querySelector('div');if(!s.a.can(kind==='consents'?'records.read':'operations.read')){host.textContent='조회 권한이 없습니다.';continue;}try{let rows;if(kind==='bookings'){const result=await s.request('/practice/support/bookings?day='+encodeURIComponent(c.date));if(result.truncated)throw Error('일정이 많습니다. 전체 예약에서 확인해주세요.');rows=(result.items||[]).filter(x=>x.body?.patientId===c.patient.id).map(x=>C().context(kind,x));for(const link of linked.filter(x=>x.kind==='bookings'&&!rows.some(r=>r.id===x.id))){try{const result=await s.request('/practice/support/bookings/'+encodeURIComponent(link.id));if(result.item?.body?.patientId===c.patient.id)rows.push(C().context(kind,result.item));}catch(e){throw Error('묶음 예약 조회 실패 · '+e.message);}}}else rows=await C().related(c,kind,s.request);if(!s.valid())return;const relevant=rows.filter(r=>r.date===c.date||linked.some(x=>x.kind===kind&&x.id===r.id));if(!relevant.length)host.textContent='같은 날짜·진료 묶음의 기록 없음 · 관련 기록에서 다른 날짜도 확인하세요.';for(const r of relevant){const b=document.createElement('button');b.type='button';b.className='cx-care-record';const state=kind==='consents'?({signed:'서명 완료',draft:'서명 전',void:'철회'}[r.status]||'상태 확인'):({cancelled:'예약 취소',booked:'예약됨'}[r.status]||'상태 확인');b.textContent=[r.date,r.plannedAt?.slice(11),r.title,state,...(r.source?.body?.resources||[]).map(x=>x.name),...(r.source?.body?.staffNames||[])].filter(Boolean).join(' · ');b.onclick=async()=>{try{if(await s.a.navigate(kind,r,r.id)!==false)C().close();}catch(e){if(s.valid())out.textContent=e.message;}};host.append(b);}}catch(e){host.textContent='조회 실패 · '+e.message;}}
  const again=document.createElement('button');again.textContent='최신 상태 다시 확인';again.onclick=()=>preparation(ref);body.append(again);void g.ClinicContinuity?.tests(v);
 }
 async function discharge(ref){
  const v=await start(ref,'퇴원 준비 · 안내·복약·재검',true);
  if(!v)return;
  const {s,body,out,c}=v;
  if(c.kind!=='ward'||c.source.kind!=='admission'){out.textContent='입원 기록에서 열어주세요.';return;}
  const fields=[['instructions','퇴원 안내문'],['medications','퇴원 복약표'],['recheck','재검 업무·예약']];
  const values=data=>Object.fromEntries([...fields.map(([name])=>[name,data?.[name]||'pending']),['note',data?.note||'']]);
  const draftKey=JSON.stringify([s.a.identity(),c.id,c.patient.id]);
  const original=c.source.body.dischargePreparation,stored=dischargeDrafts.get(draftKey);
  let baseline=values(original),saving=false,needsReload=false,conflicts=[],attempt=stored?.attempt;
  const canEdit=()=>c.status!=='closed'&&C().canCreate(s.a,'ward');
  body.innerHTML='<p><b>'+esc(c.patient.name)+'</b> · '+esc(c.title)+'</p>'+
   '<form class="cx-handoff-form"><div class="cx-care-list">'+fields.map(([name,label])=>'<section class="cx-care-card"><div class="cx-discharge-row"><h3>'+esc(label)+'</h3><label>준비 상태<select name="'+name+'"><option value="pending">확인 필요</option><option value="ready">준비 확인함</option><option value="notNeeded">해당 없음</option></select></label></div><div data-discharge-resource="'+name+'"></div></section>').join('')+'</div>'+
   '<label>인계 메모<textarea name="note" maxlength="1000" rows="3"></textarea></label><p data-discharge-checked></p>'+
   '<div data-discharge-compare></div><div class="cx-actions"><button type="submit">퇴원 준비 확인 저장</button><button type="button" data-discharge-refresh hidden>최신 상태 다시 확인</button><button type="button" data-discharge-dismiss>입원기록으로 돌아가기</button></div></form>';
  const form=body.querySelector('form'),submit=form.querySelector('[type=submit]'),reload=form.querySelector('[data-discharge-refresh]'),compare=form.querySelector('[data-discharge-compare]');
  const note=form.elements.note,inputs=[...fields.map(([name])=>form.elements[name]),note],labels=Object.fromEntries([...fields,['note','인계 메모']]);
  const read=()=>Object.fromEntries(inputs.map(input=>[input.name,input.value]));
  function fill(data){for(const input of inputs)input.value=data[input.name];}
  function remember(){
   const current=read();
   if(inputs.some(input=>current[input.name]!==baseline[input.name]))dischargeDrafts.set(draftKey,{baseline,values:current,attempt,conflicts});
   else dischargeDrafts.delete(draftKey);
  }
  function controls(){
   const editable=canEdit();
   for(const input of inputs)input.disabled=!editable||saving;
   submit.disabled=!editable||saving||needsReload||!!conflicts.length;
   reload.hidden=!needsReload;reload.disabled=saving;
  }
  function checked(record){
   form.querySelector('[data-discharge-checked]').textContent=record?.checkedAt?'마지막 준비 확인 · '+local(record.checkedAt).replace('T',' '):'아직 준비 확인을 저장하지 않았습니다.';
  }
  function compareWith(latest,previous,localDraft,unresolved=conflicts){
   const fresh=values(latest),merged={...fresh};
   conflicts=[];
   for(const [name,value] of Object.entries(localDraft)){
    if(value===previous[name])continue;
    merged[name]=value;
    if((fresh[name]!==previous[name]||unresolved.includes(name))&&fresh[name]!==value)conflicts.push(name);
   }
   baseline=fresh;fill(merged);checked(latest);
   compare.replaceChildren();
   if(conflicts.length){
    const meanings={pending:'확인 필요',ready:'준비 확인함',notNeeded:'해당 없음'};
    const label=(k,value)=>k==='note'?value||'미입력':meanings[value]||value;
    compare.innerHTML='<section class="cx-care-card"><h3>다른 직원이 저장한 준비 내용</h3>'+conflicts.map(name=>'<div><b>'+esc(labels[name])+'</b><div class="cx-care-grid"><div><small>현재 저장</small><pre>'+esc(label(name,fresh[name]))+'</pre></div><div><small>내 작성</small><pre>'+esc(label(name,merged[name]))+'</pre></div></div></div>').join('')+'<button type="button" data-keep-discharge>작성 내용으로 계속</button></section>';
    compare.querySelector('button').onclick=()=>{conflicts=[];compare.replaceChildren();remember();controls();};
   }
   controls();
  }
  if(stored)compareWith(original,stored.baseline,stored.values,stored.conflicts||[]);else {fill(baseline);checked(original);}
  controls();
  form.addEventListener('input',e=>{if(inputs.includes(e.target))remember();});
  form.querySelector('[data-discharge-dismiss]').onclick=()=>{if(!saving){remember();C().close();}};
  const dischargeReturn=v.dischargeReturn={identity:s.a.identity(),ref:{kind:'ward',id:c.id,patientId:c.patient.id}};
  v.openResource=(slot)=>{
   remember();
   const context={...c,dischargeReturn};
   return slot==='recheck'?C().recheck(context):C().materials(context,slot==='medications'?3:1);
  };
  if(g.ClinicContinuity)void g.ClinicContinuity.documents(v);
  async function latest(){
   const fresh=await C().fresh(c,s.request);
   if(fresh.id!==c.id||fresh.patient.id!==c.patient.id||fresh.source.kind!=='admission')throw Error('같은 환자의 입원기록을 확인해주세요.');
   c.revision=fresh.revision;c.status=fresh.status;c.source=fresh.source;
   return fresh.source.body.dischargePreparation;
  }
  reload.onclick=async()=>{
   if(saving||!s.valid())return;
   const saved=read();saving=true;controls();
   try{
    const fresh=await latest();needsReload=false;compareWith(fresh,baseline,saved);
    const confirmed=attempt&&c.revision>attempt.revision&&fresh?.checkedAt&&inputs.every(input=>saved[input.name]===baseline[input.name]);
    if(confirmed)attempt=null;
    remember();
    out.textContent=confirmed?'퇴원 준비 상태가 저장된 것을 확인했습니다.':'최신 퇴원 준비 상태를 불러왔습니다.';
    if(g.ClinicContinuity)void g.ClinicContinuity.documents(v);
   }catch(e){if(s.valid())out.textContent=e.message||'최신 상태를 불러오지 못했습니다.';}
   finally{if(s.valid()){saving=false;controls();}}
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   if(saving||needsReload||conflicts.length||!canEdit()||!s.valid())return;
   const localDraft=read();saving=true;controls();
   try{
    const fresh=await latest();
    compareWith(fresh,baseline,localDraft);remember();
    if(conflicts.length||!canEdit()){out.textContent=conflicts.length?'변경된 준비 내용을 먼저 확인해주세요.':'종료된 입원기록입니다.';return;}
    const data=read();
    const signature=JSON.stringify([c.revision,data]);
    if(attempt?.signature!==signature)attempt={signature,revision:c.revision,key:crypto.randomUUID()};
    remember();
    const saved=await s.request('/practice/clinical/cases/'+encodeURIComponent(c.id)+'/events',{method:'POST',body:JSON.stringify({revision:c.revision,requestKey:attempt.key,kind:'connection.discharge',data})});
    if(!Number.isInteger(saved?.revision)||saved.revision<=c.revision)throw Error('저장 결과를 확인하지 못했습니다.');
    c.revision=saved.revision;baseline=data;attempt=null;remember();
    checked({checkedAt:new Date().toISOString()});
    out.textContent='퇴원 준비 상태를 저장했습니다. 퇴원 처리는 입원 관리에서 진행하세요.';
   }catch(e){if(s.valid()){needsReload=true;remember();out.textContent=e.message+' · 입력은 유지됩니다.';}}
   finally{if(s.valid()){saving=false;controls();}}
  };
 }
 const dischargeDrafts=new Map();
 function bookingComparison(booking,p){const t=oldTask(p);if(!t)return {state:'missing',label:'연결된 재검 업무가 아직 등록되지 않았습니다.'};if(finished(p))return {state:'complete',label:'재검 업무 완료 · 완료 이력은 유지됩니다.'};if(p.status!=='active'||t.enabled===false||(p.disabledInternalTasks||[]).some(x=>x.stageDay===0))return {state:'inactive',label:'중단·취소된 재검 업무 · 후속관리에서 확인하세요.'};if(booking.status==='cancelled')return {state:'cancelled',label:'예약 취소 · 재검 업무는 별도로 남아 있습니다.'};if(Date.parse(t.dueAt)!==Date.parse(booking.startAt))return {state:'different',label:'예약과 재검 업무의 날짜·시간이 다릅니다.'};return {state:'same',label:'예약과 재검 업무의 날짜·시간이 같습니다.'};}
 async function bookingReview(host,booking){if(!booking?.body?.recheckSource||!booking.id||!host)return;const a=C().adapter(),identity=a.identity(),valid=()=>host.isConnected&&a.ready()&&a.identity()===identity;const request=async(p,o)=>{if(!valid())throw Error('화면이 변경되었습니다.');const r=await a.request(p,o);if(!valid())throw Error('화면이 변경되었습니다.');return r;};host.classList.add('cx-booking-review');host.textContent='연결된 재검 업무 확인 중…';if(!a.can('followup.manage')||!a.can('records.read')){host.textContent='재검 업무 확인 권한이 필요합니다.';return;}
  try{const ref=booking.body.recheckSource,origin=ref.kind==='bookings'?C().context('bookings',(await request('/practice/support/bookings/'+encodeURIComponent(ref.id))).item):await C().fresh(ref,request);if(origin.patient.id!==booking.body.patientId)throw Error('예약과 업무의 환자가 다릅니다.');const c={...origin,...ref},prior=await task(c,request),state=bookingComparison(booking,prior),t=oldTask(prior);host.innerHTML='<b>연결된 재검 업무</b><p>'+esc(state.label)+'</p>'+(t?'<p>'+esc(t.title)+' · '+esc(local(t.dueAt).replace('T',' '))+'<br>예약: '+esc(local(booking.startAt).replace('T',' '))+'</p>':'');
   if(['different','cancelled'].includes(state.state)){const apply=document.createElement('button');apply.type='button';apply.textContent=state.state==='cancelled'?'재검 업무도 중단':'업무를 예약 시간에 맞추기';host.append(apply);apply.onclick=async()=>{if(!valid())return;apply.disabled=true;try{const latest=(await request('/practice/support/bookings/'+encodeURIComponent(booking.id))).item;if(!latest||latest.revision!==booking.revision||latest.body.patientId!==c.patient.id||JSON.stringify(latest.body.recheckSource)!==JSON.stringify(ref))throw Error('예약이 변경되었습니다. 예약을 다시 열어주세요.');if(state.state==='cancelled'&&!g.confirm('예약은 취소되었습니다. 연결된 재검 업무도 중단할까요? 완료 기록과 보호자 알림은 변경하지 않습니다.')){apply.disabled=false;return;}const payload=taskPayload(c,prior,{title:t.title,dueAt:state.state==='cancelled'?local(t.dueAt):local(booking.startAt),assigneeUserId:t.assigneeUserId},state.state!=='cancelled');await request('/followup/cases/'+encodeURIComponent(key(c)),{method:'PUT',body:JSON.stringify(payload)});g.ClinicFollowupTasks?.load?.();await bookingReview(host,latest);}catch(e){if(valid()){const msg=document.createElement('p');msg.textContent=e.message+' · 예약과 업무를 다시 조회해주세요.';host.append(msg);}}};}
   if(state.state==='missing'&&booking.status!=='cancelled'){const b=document.createElement('button');b.type='button';b.textContent='이 예약으로 재검 업무 준비';b.onclick=()=>{C().recheckDrafts.set(C().recheckKey(c),{values:{title:booking.body.title,dueAt:local(booking.startAt),assigneeUserId:''},bookingId:booking.id});C().recheck(c);};host.append(b);}
  }catch(e){if(valid()){host.textContent=e.message+' · 업무 조회 실패';const b=document.createElement('button');b.type='button';b.textContent='다시 확인';b.onclick=()=>bookingReview(host,booking);host.append(b);}}
 }
 const api={source,key,candidates,taskPayload,task,issueContext,ensureIssueContext,management,preparation,discharge,bookingComparison,bookingReview};if(typeof module==='object'&&module.exports)module.exports=api;else g.ClinicCareLinks=api;
})(typeof window==='undefined'?globalThis:window);
