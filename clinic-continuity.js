/* Patient-scoped return visits, reference tests and saved discharge documents. */
(function(g){'use strict';
 const documentDrafts=new Map();
 const dischargeDocumentDrafts=new Map();
 const C=()=>g.ClinicConnections, esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
 const taskMatch=(a,b)=>a?.caseKey===b?.caseKey&&a?.stageDay===b?.stageDay;
 function documentState(link,m){if(!m)return '연결 문서 확인 필요';if(!link?.deliveredRevision)return '작성됨 · 전달 미확인';return link.deliveredRevision===m.revision?'보호자 전달 확인됨':'전달 확인 후 문서 변경 · 재확인 필요';}
 function testSummary(c){const r=c.record||{};return (g.RecordHandoff?.labs(c)||[]).slice(0,8).map(x=>[x.name,x.value,x.unit].filter(v=>v!==undefined&&v!=='').join(' ')).join(' · ')||r.summary||r.findings||r.diagnosis||'원본에서 상세 검사 내용을 확인하세요.';}
 function button(host,label,run){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await run();}catch(e){const p=document.createElement('p');p.setAttribute('role','alert');p.textContent=e.message;host.append(p);}finally{if(b.isConnected)b.disabled=false;}};host.append(b);return b;}
 async function persist(v,data){if(!v.s.valid())throw Error('화면이 변경되었습니다.');const r=await v.s.request('/practice/clinical/cases/'+encodeURIComponent(v.c.id)+'/events',{method:'POST',body:JSON.stringify({revision:v.c.revision,requestKey:crypto.randomUUID(),kind:'connection.links',data})});v.c.revision=r.revision;const next=await C().fresh(v.c,v.s.request);if(next.patient.id!==v.c.patient.id)throw Error('환자 연결이 변경되었습니다.');v.c.revision=next.revision;v.c.source.body.careLinks=next.source.body.careLinks;return next;}
 const canLinkDocument=a=>a.can('materials.read')&&C().canCreate(a,'ward');
 const canSaveDocument=a=>canLinkDocument(a)&&(a.canApproveMaterials?.()??a.can('materials.edit'));
 const linkedDocument=(c,slot)=>c.source.body.careLinks?.documents?.[slot];
 const linkStamp=link=>JSON.stringify([link?.id,link?.revision,link?.deliveredRevision,link?.deliveredAt]);
 async function admissionDocuments(v){
  const {s,c}=v,r=await s.request('/practice/clinical/cases/'+encodeURIComponent(c.id)+'/care-materials');
  if(r.patientId!==c.patient.id||!Array.isArray(r.materials))throw Error('문서의 환자를 다시 확인해주세요.');
  return r;
 }
 async function currentAdmission(v){
  const {s,c}=v;
  v.guard?.();
  const r=await C().fresh(c,s.request);
  v.guard?.();
  if(r.id!==c.id||!c.patient.id||r.patient.id!==c.patient.id||r.source.kind!=='admission')throw Error('같은 환자의 입원기록을 확인해주세요.');
  return r;
 }
 async function linkDocument(v,m,slot,expected){
  const {s,c}=v;
  if(!canLinkDocument(s.a))throw Error('퇴원 문서 연결 권한을 확인해주세요.');
  const latest=await currentAdmission(v),link=linkedDocument(latest,slot);
  if(link?.id===m.id&&link.revision===m.revision)return;
  if(linkStamp(link)!==expected)throw Error('연결 문서나 전달 상태가 바뀌었습니다. 최신 문서 목록에서 다시 선택해주세요.');
  c.revision=latest.revision;c.source.body.careLinks=latest.source.body.careLinks;
  await persist(v,{action:'document',slot,materialId:m.id,materialRevision:m.revision});
 }
 async function saveAndLinkDischarge(v,draft,d,expected){
  const {s,c}=v;
  if(!s.valid()||!canSaveDocument(s.a))throw Error('안내문 저장 권한을 확인해주세요.');
  if(!draft.attempt){
   const latest=await currentAdmission(v);
   if(linkStamp(linkedDocument(latest,'instructions'))!==expected)throw Error('연결 문서나 전달 상태가 바뀌었습니다. 최신 문서 목록을 확인해주세요.');
   const before=await admissionDocuments(v);
   v.guard?.();
   const attempt={data:d,expected,before:new Set(before.materials.map(m=>m.id)),truncated:before.truncated};
   draft.attempt=attempt;
   try{
    const result=await s.request('/r61/materials',{method:'POST',body:JSON.stringify({...d,kind:'discharge',patientId:c.patient.id,audience:'guardian',approved:true,finalPublicReview:true})});
    if(!result?.id)throw Error('안내문 저장 응답을 확인하지 못했습니다.');
    attempt.id=result.id;
   }catch(e){
    const status=Number(e.status||e.statusCode);
    if(status>=400&&status<500&&status!==408){draft.attempt=null;throw e;}
    throw Error('안내문 저장 결과를 확인해주세요. 확인 중에는 문서를 다시 등록하지 않습니다.');
   }
  }
  const attempt=draft.attempt;
  if(!attempt.id){
   const latest=await admissionDocuments(v);
   const matches=latest.materials.filter(m=>!attempt.before.has(m.id)&&m.kind==='discharge'&&m.revision===1&&m.title===attempt.data.title&&m.text===attempt.data.text);
   if(attempt.truncated||latest.truncated||matches.length!==1)throw Error('저장 결과를 아직 확정하지 못했습니다. 저장 문서 목록을 확인하거나 다시 조회해주세요.');
   attempt.id=matches[0].id;
  }
  try{await linkDocument(v,{id:attempt.id,revision:1},'instructions',attempt.expected);}
  catch(e){throw Error('안내문은 저장했습니다. 입원기록 연결을 확인해주세요. '+e.message);}
 }
 function dischargeDocumentEditor(v,host,{source='manual',initial,refresh}={}){
  const {s,c,body}=v;
  if(!s.valid()||!c.patient.id||!canSaveDocument(s.a))return;
  const previous=body.querySelector('[data-discharge-editor]');
  if(previous){previous.scrollIntoView({block:'nearest'});return;}
  const key=JSON.stringify([s.a.identity(),c.patient.id,c.id,source]);
  const draft=dischargeDocumentDrafts.get(key)||{title:initial?.title||'퇴원 안내',text:initial?.text||'',attempt:null,expected:linkStamp(linkedDocument(c,'instructions'))};
  if(!draft.attempt)draft.expected=linkStamp(linkedDocument(c,'instructions'));
  dischargeDocumentDrafts.set(key,draft);
  const box=document.createElement('section');box.className='cx-care-editor';box.dataset.dischargeEditor='';
  box.innerHTML='<h3>퇴원 안내문 작성</h3><p>등록·연결 후 보호자 전달은 별도로 확인합니다.</p><label>제목<input maxlength="120" required></label><label>본문<textarea rows="9" maxlength="20000" required></textarea></label>'+
   (source==='manual'?'<details data-discharge-templates><summary>병원 공통 서식 불러오기</summary><div></div></details>':'')+
   '<label class="cx-check"><input type="checkbox" data-discharge-review>보호자 안내용 제목과 본문을 검토하고 등록을 승인합니다.</label><div class="cx-actions" data-discharge-editor-actions></div><p role="status"></p>';
  host.append(box);
  const title=box.querySelector('input'),text=box.querySelector('textarea'),review=box.querySelector('[data-discharge-review]'),status=box.querySelector('[role=status]'),templates=box.querySelector('[data-discharge-templates]');
  const actions=box.querySelector('[data-discharge-editor-actions]');
  title.value=draft.title;text.value=draft.text;
  let busy=false;
  const save=button(actions,'입원기록에 저장·연결',async()=>{
   if(busy||!s.valid())return;
   const data={title:title.value.trim(),text:text.value.trim()};
   if(!draft.attempt&&(!title.reportValidity()||!text.reportValidity()||!data.title||!data.text)){status.textContent='제목과 본문을 입력해주세요.';return;}
   if(!draft.attempt&&(data.title.length>title.maxLength||data.text.length>text.maxLength)){status.textContent='제목은 120자, 본문은 20,000자까지 저장할 수 있습니다.';return;}
   if(!draft.attempt&&!review.checked){status.textContent='보호자에게 안내할 내용을 먼저 확인해주세요.';return;}
   busy=true;status.textContent='안내문 저장·연결 결과 확인 중…';update();
   try{
    await saveAndLinkDischarge(v,draft,data,draft.expected);
    if(!s.valid())return;
    dischargeDocumentDrafts.delete(key);
    box.innerHTML='<p role="status">안내문을 저장하고 입원기록에 연결했습니다. 보호자 전달은 별도로 확인합니다.</p>';
    const closeLabel=source==='builder'?'작성 화면으로 돌아가기':'안내문 작성 닫기';
    button(box,closeLabel,()=>{if(source==='builder')C().close();else box.remove();});
    if(refresh)await refresh();
   }catch(e){if(s.valid())status.textContent=e.message;}
   finally{busy=false;if(s.valid()&&status.isConnected)update();}
  });
  const close=button(actions,'닫기 · 입력 보관',()=>{if(source==='builder')C().close();else box.remove();});
  let restore;
  if(initial&&!draft.attempt&&(initial.title!==draft.title||initial.text!==draft.text)){
   restore=button(actions,'현재 작성 화면의 안내문 불러오기',()=>{
    if(busy||draft.attempt)return;
    title.value=initial.title;text.value=initial.text;draft.title=initial.title;draft.text=initial.text;review.checked=false;
   });
  }
  function update(){
   const locked=busy||!!draft.attempt;
   title.readOnly=text.readOnly=locked;review.disabled=locked;close.disabled=save.disabled=busy;
   if(templates)templates.hidden=locked;
   if(restore)restore.disabled=locked;
   save.textContent=draft.attempt?'저장·연결 결과 확인':'입원기록에 저장·연결';
  }
  box.addEventListener('input',e=>{
   if(e.target!==title&&e.target!==text)return;
   draft.title=title.value;draft.text=text.value;review.checked=false;
  });
  if(templates){
   const host=templates.lastElementChild;
   let requested=false;
   async function loadTemplates(){
    host.textContent='병원 공통 서식을 불러오는 중입니다.';
    try{
     const data=await s.request('/r61/materials');
     if(!Array.isArray(data.materials))throw Error('공통 서식을 조회하지 못했습니다.');
     if(!box.isConnected)return;
     const rows=data.materials.filter(m=>m.kind==='discharge');
     host.replaceChildren();
     if(!rows.length){host.textContent='등록된 병원 공통 퇴원 서식이 없습니다.';return;}
     const select=document.createElement('select');select.setAttribute('aria-label','병원 공통 퇴원 서식');
     select.append(new Option('서식 선택',''),...rows.map(m=>new Option(m.title,m.id)));
     host.append(select);
     button(host,'선택한 서식 불러오기',()=>{
      const row=rows.find(m=>m.id===select.value);
      if(!row||busy||draft.attempt)return;
      const next=[text.value.trim(),row.text].filter(Boolean).join('\n\n');
      if(next.length>text.maxLength)throw Error('서식을 추가하면 본문 글자 수 한도를 넘습니다.');
      if(!text.value.trim()&&title.value==='퇴원 안내')title.value=row.title;
      text.value=next;draft.title=title.value;draft.text=next;review.checked=false;
     });
    }catch(e){if(s.valid()&&box.isConnected){host.textContent=e.message;button(host,'서식 다시 조회',loadTemplates);}}
   }
   templates.ontoggle=()=>{if(templates.open&&!requested){requested=true;void loadTemplates();}};
  }
  update();box.scrollIntoView({block:'nearest'});
 }
 async function builderDischarge(c,capture){
  const a=C().adapter(),origin=c.dischargeReturn;
  if(!origin||!a?.ready()||a.identity()!==origin.identity||!canSaveDocument(a))return;
  const verify=()=>{
   if(g.crmCurrentPatient?.()?.patientId!==origin.ref.patientId||g.crmMaterialContext?.()?.patientId!==origin.ref.patientId)throw Error('작성 중인 환자와 입원기록의 환자를 확인해주세요.');
  };
  verify();
  const d=C().modal('퇴원 안내문 저장·연결'),s=C().session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');
  d.setAttribute('aria-label','퇴원 안내문 저장·연결');
  out.textContent='입원기록과 작성한 안내문 확인 중…';
  try{
   const v={s,body,c,guard:verify};v.c=await currentAdmission(v);
   verify();
   const initial=capture();
   if(!initial?.text.trim())throw Error('저장할 안내문 내용을 먼저 작성해주세요.');
   C().addDischargeReturn(d.querySelector('header'),c,true);
   dischargeDocumentEditor(v,body,{source:'builder',initial});
   out.textContent='';
  }catch(e){if(s.valid())out.textContent=e.message;}
 }
 async function revisit(item){
  const a=C().adapter();if(!a.ready()||!a.can('followup.manage')||!a.can('records.read'))return false;
  const d=C().modal('재검 업무 · 재진 기록'),s=C().session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='환자와 재진 기록 확인 중…';
  C().addDischargeReturn(d.querySelector('header'),item);
  try{const row=(await s.request('/followup/cases/'+encodeURIComponent(item.caseKey))).case;if(row?.patientId!==item.patientId)throw Error('재검 업무의 환자가 변경되었습니다.');const t=(row.internalTasks||[]).find(t=>t.stageDay===item.stageDay);if(!t)throw Error('유효한 재검 업무를 다시 선택해주세요.');const patient=await C().fresh({kind:'patient',id:item.patientId},s.request),task={caseKey:item.caseKey,stageDay:item.stageDay},rows=await C().related(patient,'clinical',s.request);if(!s.valid())return false;
   const linked=rows.filter(x=>(x.revisitTasks||[]).some(t=>taskMatch(t,task)));body.innerHTML='<p><b>'+esc(patient.patient.name)+'</b> · '+esc(t.title)+'</p><p>오늘 재진 기록을 연결합니다. 기존 검사값과 완료 상태는 자동 변경하지 않습니다.</p><div data-linked></div><label>연결할 기존 기록<select data-record><option value="">기록 선택</option>'+rows.filter(x=>['healthcheck','chronic','dental','ophthalmic','neuro'].includes(x.kind)).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.date+' · '+C().names[x.kind]+' · '+x.title)+'</option>').join('')+'</select></label><div data-new></div>';
   for(const x of linked)button(body.querySelector('[data-linked]'),x.date+' · '+x.title+' 열기',async()=>{if(await s.a.navigate(x.kind,x,x.id)!==false)C().close();});
   button(body,'선택한 기록에 재검 업무 연결',async()=>{const x=rows.find(r=>r.id===body.querySelector('[data-record]').value);if(!x)throw Error('연결할 기록을 선택해주세요.');if(!C().canCreate(s.a,x.kind))throw Error('기록 수정 권한이 필요합니다.');const c=await C().fresh(x,s.request);if(c.patient.id!==item.patientId)throw Error('같은 환자의 기록을 선택해주세요.');await persist({c,s},{action:'revisit',task});out.textContent='재진 기록을 연결했습니다. 업무 완료는 별도로 확인해주세요.';button(body,'연결한 기록 열기',async()=>{if(await s.a.navigate(x.kind,c,x.id)!==false)C().close();});});
   for(const kind of ['healthcheck','chronic','dental','ophthalmic','neuro'])if(C().canCreate(s.a,kind))button(body.querySelector('[data-new]'),'새 '+C().names[kind]+' 작성',()=>C().newEntry({...patient,date:today(),title:t.title,revisitTask:task,revisitPurpose:'재검 목적: '+t.title,connectionIdentity:s.a.identity()},kind,rows));out.textContent=linked.length?'연결된 재진 기록 '+linked.length+'건':'연결된 재진 기록 없음';return true;
  }catch(e){if(s.valid()){out.textContent=e.message;button(body,'다시 확인',()=>revisit(item));}return false;}
 }
 async function created(kind,id,pid,origin){if(!origin?.revisitTask)return null;const a=C().adapter(),identity=origin.connectionIdentity;if(!a.ready()||a.identity()!==identity)return null;const request=async(p,o)=>{if(a.identity()!==identity)throw Error('병원이 변경되었습니다.');const r=await a.request(p,o);if(a.identity()!==identity)throw Error('병원이 변경되었습니다.');return r;};try{const c=await C().fresh({kind,id},request);if(c.patient.id!==pid||pid!==origin.patient.id)throw Error('환자 연결이 변경되었습니다.');const r=await request('/practice/clinical/cases/'+encodeURIComponent(id)+'/events',{method:'POST',body:JSON.stringify({revision:c.revision,requestKey:crypto.randomUUID(),kind:'connection.links',data:{action:'revisit',task:origin.revisitTask}})});a.notice('재진 기록 저장 · 재검 업무 연결 완료');return r;}catch(e){a.notice('기록은 저장됐지만 재검 업무 연결을 확인하지 못했습니다. 해당 업무에서 저장한 기록을 선택해 연결해주세요.');return null;}}
 async function tests(v){const {c,s,body}=v,host=document.createElement('section');host.className='cx-care-card';host.innerHTML='<h3>수술 전 참고 검사</h3><p data-state>검사 기록 확인 중…</p>';body.append(host);const status=host.querySelector('[data-state]');try{const rows=(await C().related(c,'clinical',s.request)).filter(x=>['healthcheck','chronic','dental','ophthalmic','neuro'].includes(x.kind));if(!s.valid())return;const selected=c.source.body.careLinks?.tests||[];status.textContent='검사일을 확인해 참고할 기록을 선택하세요. 검사값과 수술 전 확인 상태는 자동 변경하지 않습니다.';const list=document.createElement('div');host.append(list);for(const x of rows){const row=document.createElement('article');row.className='cx-care-card';row.innerHTML='<label class="cx-check"><input type="checkbox" data-test="'+esc(x.id)+'" '+(selected.some(r=>r.id===x.id)?'checked':'')+'>'+esc(x.date+' · '+C().names[x.kind]+' · '+x.title)+(x.date!==c.date?' <small>다른 날짜 · 참고용</small>':'')+'</label><div data-summary></div>';list.append(row);button(row,'검사 요약 보기',async()=>{const source=await C().fresh(x,s.request);if(source.patient.id!==c.patient.id)throw Error('같은 환자의 기록을 선택해주세요.');row.querySelector('[data-summary]').textContent=testSummary(source);});button(row,'원본 기록 열기',async()=>{if(await s.a.navigate(x.kind,x,x.id)!==false)C().close();});}
   if(!rows.length)status.textContent='연결할 검사 기록이 없습니다.';if(C().canCreate(s.a,'surgery'))button(host,'선택한 참고 검사 연결 저장',async()=>{const records=[...host.querySelectorAll('[data-test]:checked')].map(x=>{const r=rows.find(r=>r.id===x.dataset.test);return {kind:r.kind,id:r.id};});const missing=selected.filter(x=>!rows.some(r=>r.id===x.id));await persist(v,{action:'tests',records:[...missing,...records]});status.textContent='참고 검사 연결을 저장했습니다. 수술 전 평가는 별도로 확인해주세요.';});
  }catch(e){if(s.valid()){status.textContent=e.message+' · 검사 조회 실패';button(host,'검사 목록 다시 확인',()=>{host.remove();return tests(v);});}}}
 async function documents(v){
  const {c,s,body}=v,slots=[['instructions','퇴원 안내문'],['medications','복약표']];
  const embedded=body.querySelector('[data-discharge-resource="instructions"]');
  const ticket=(v.documentsSeq||0)+1;v.documentsSeq=ticket;
  const live=()=>s.valid()&&v.documentsSeq===ticket;
  const standalone=embedded?null:document.createElement('section');
  if(standalone){standalone.className='cx-care-card';standalone.innerHTML='<h3>이번 퇴원에 사용할 문서</h3>';body.append(standalone);}
  const hosts=Object.fromEntries(slots.map(([slot])=>{
   const host=embedded?body.querySelector('[data-discharge-resource="'+slot+'"]'):document.createElement('section');
   if(standalone){host.className='cx-care-card';standalone.append(host);}
   return [slot,host];
  }));
  const recheckHost=embedded?body.querySelector('[data-discharge-resource="recheck"]'):document.createElement('section');
  if(standalone){recheckHost.className='cx-care-card';standalone.append(recheckHost);}
  const announce=(host,message)=>{
   const p=document.createElement('p');p.setAttribute('role','status');p.textContent=message;host.append(p);
  };
  const refresh=async(refreshRecord=false)=>{
   if(refreshRecord){
    const latest=await C().fresh(c,s.request);
    if(latest.patient.id!==c.patient.id||latest.id!==c.id||latest.source.kind!=='admission')throw Error('같은 환자의 입원기록을 확인해주세요.');
    c.revision=latest.revision;c.source.body.careLinks=latest.source.body.careLinks;
   }
   standalone?.remove();await documents(v);
  };
  const recheck=async()=>{
   recheckHost.replaceChildren();
   if(standalone){const title=document.createElement('h4');title.textContent='연결된 재검 업무';recheckHost.append(title);}
   if(!c.patient.id){announce(recheckHost,'등록 환자와 연결하면 재검 업무를 확인할 수 있습니다.');return;}
   const task=c.source.body.careLinks?.recheck,manage=s.a.can('followup.manage');
   if(task){
    announce(recheckHost,'재검 업무가 연결되어 있습니다.');
    if(manage)button(recheckHost,'재검 업무·재진 기록 열기',()=>revisit({...task,patientId:c.patient.id,dischargeReturn:v.dischargeReturn}));
    return;
   }
   if(!manage){announce(recheckHost,'연결된 업무 없음');return;}
   const state=document.createElement('p');state.setAttribute('role','status');state.textContent='재검 업무 확인 중…';recheckHost.append(state);
   try{
    const prior=await g.ClinicCareLinks.task(c,s.request);
    if(!live())return;
    if(prior?.patientId&&prior.patientId!==c.patient.id)throw Error('재검 업무의 환자를 확인해주세요.');
    state.textContent=prior?'등록된 재검 업무가 있습니다.':'현재 입원기록에 등록한 재검 업무가 없습니다.';
    if(embedded)button(recheckHost,prior?'재검 업무·예약 열기':'재검 업무 등록·예약',()=>v.openResource('recheck'));
    if(prior&&C().canCreate(s.a,'ward'))button(recheckHost,'이 입원기록의 재검 업무 연결',async()=>{
     await persist(v,{action:'recheck',task:{caseKey:g.ClinicCareLinks.key(c),stageDay:0}});await refresh();
    });
   }catch(e){if(live()){state.textContent=e.message+' · 재검 업무 조회 실패';button(recheckHost,'재검 다시 확인',recheck);}}
  };
  const recheckRead=recheck();
  function documentStatus(message){
   for(const [slot,label] of slots){
    const host=hosts[slot];host.replaceChildren();
    if(standalone){const title=document.createElement('h4');title.textContent=label;host.append(title);}
    announce(host,message);
   }
  }
  if(!c.patient.id){documentStatus('등록 환자와 연결하면 문서를 확인할 수 있습니다.');await recheckRead;return;}
  if(!s.a.can('materials.read')){documentStatus('보호자 자료 조회 권한이 필요합니다.');await recheckRead;return;}
  documentStatus('저장 문서 확인 중…');
  try{
   const r=await admissionDocuments(v);
   if(!live())return;
   for(const [slot,label] of slots){
    const host=hosts[slot],saved=c.source.body.careLinks?.documents?.[slot];
    const rows=r.materials.filter(m=>slot==='medications'?m.kind==='medication':m.kind!=='medication'),linked=rows.find(x=>x.id===saved?.id);
    host.replaceChildren();
    if(standalone){const title=document.createElement('h4');title.textContent=label;host.append(title);}
    announce(host,saved?documentState(saved,linked):rows.length?'저장된 문서가 있습니다. 이번 퇴원에 사용할 문서를 선택하세요.':'이 환자에게 저장된 문서가 없습니다.');
    if(rows.length){
     const selector=document.createElement('select');selector.setAttribute('aria-label',label+' 선택');
     selector.append(new Option(slot==='instructions'?'저장한 안내문 불러오기':'저장 문서 선택',''),...rows.map(x=>new Option((x.createdAt||'').slice(0,10)+' · '+x.title,x.id,false,x.id===saved?.id)));
     host.append(selector);
     const chosen=()=>rows.find(x=>x.id===selector.value);
     const preview=document.createElement('pre');preview.className='cx-discharge-document-preview';preview.hidden=true;
     preview.setAttribute('aria-label','선택한 안내문 미리보기');
     if(slot==='instructions')host.append(preview);
     const view=button(host,'문서 보기·수정·출력',()=>viewDocument(v,chosen(),slot,refresh));
     const link=canLinkDocument(s.a)?button(host,'이 문서 연결',async()=>{
      const m=chosen();if(!m)return;await linkDocument(v,m,slot,linkStamp(saved));await refresh(true);
     }):null;
     const update=()=>{view.disabled=!chosen();if(link)link.disabled=!chosen()||chosen().id===saved?.id&&chosen().revision===saved?.revision;};
     selector.onchange=()=>{
      update();
      const m=chosen();
      if(slot==='instructions'){preview.hidden=!m;preview.textContent=m?m.title+'\n\n'+m.text:'';}
     };
     update();
     if(linked&&link)button(host,saved.deliveredRevision===linked.revision?'전달 확인 취소':'이 내용의 보호자 전달 확인',async()=>{
      await persist(v,{action:'delivery',slot,materialId:linked.id,materialRevision:linked.revision,delivered:saved.deliveredRevision!==linked.revision});await refresh();
     });
    }
    if(embedded&&slot==='instructions'&&canSaveDocument(s.a)){
     const actions=document.createElement('div');actions.className='cx-actions cx-discharge-document-actions';host.append(actions);
     button(actions,'퇴원 안내문 바로 작성',()=>dischargeDocumentEditor(v,body,{refresh:()=>refresh(true)}));
     button(actions,'상세 양식으로 작성',()=>v.openResource(slot));
    }else if(embedded&&slot==='medications'&&s.a.can('materials.edit'))button(host,label+' 새로 작성',()=>v.openResource(slot));
   }
   if(r.truncated)announce(hosts.instructions,'최근 저장 문서만 표시합니다.');
   button(standalone||hosts.instructions,'저장 문서 새로고침',()=>refresh(true));
  }catch(e){
   if(live()){documentStatus(e.message+' · 문서 조회 실패');button(hosts.instructions,'문서 다시 조회',()=>refresh(true));}
  }
  await recheckRead;
 }
 async function viewDocument(v,m,slot,refresh){const {s,c}=v;if(!s.valid())return;const box=document.createElement('section');box.className='cx-care-editor';box.innerHTML='<h3>저장된 '+(slot==='medications'?'복약표':'안내문')+'</h3><label>제목<input maxlength="120" value="'+esc(m.title)+'"></label><label>내용<textarea rows="12" maxlength="20000">'+esc(m.text)+'</textarea></label><p>수정본은 새 문서로 보존하고 이번 퇴원에 연결합니다. 기존 문서와 전달 이력은 유지합니다.</p><label class="cx-check"><input type="checkbox" data-reviewed>보호자에게 안내할 내용을 확인했습니다.</label>';v.body.append(box);const draftKey=s.a.identity()+':'+c.patient.id+':'+m.id+':'+m.revision,kept=documentDrafts.get(draftKey);if(kept){box.querySelector('input').value=kept.title;box.querySelector('textarea').value=kept.text;}box.addEventListener('input',e=>{if(e.target.matches('input:not([type=checkbox]),textarea')){box.querySelector('[data-reviewed]').checked=false;documentDrafts.set(draftKey,{title:box.querySelector('input').value,text:box.querySelector('textarea').value});}});box.scrollIntoView({block:'start'});button(box,'닫기 · 입력 보관',()=>box.remove());
  button(box,'현재 내용 인쇄',()=>{if(!s.valid())throw Error('화면이 변경되었습니다.');const title=box.querySelector('input').value,text=box.querySelector('textarea').value,w=g.open('','_blank');if(!w)throw Error('인쇄 창을 열 수 없습니다. 팝업 허용 후 다시 시도해주세요.');w.opener=null;w.document.write('<!doctype html><html lang="ko"><meta charset="utf-8"><title>'+esc(title)+'</title><style>body{font:14px/1.7 sans-serif;margin:20mm;color:#173c43}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}h1{font-size:22px}@media print{body{margin:0}}</style><h1>'+esc(title)+'</h1><p>'+esc(c.patient.name)+'</p><pre>'+esc(text)+'</pre></html>');w.document.close();w.focus();w.print();});
  if(C().canCreate(s.a,'ward')&&s.a.can('materials.edit')){let attempted=false;button(box,'수정본 저장·퇴원 문서 연결',async()=>{if(attempted)throw Error('저장 문서 목록을 새로고침해 결과를 확인해주세요.');if(!box.querySelector('[data-reviewed]').checked)throw Error('수정한 안내 내용을 확인해주세요.');const title=box.querySelector('input').value.trim(),text=box.querySelector('textarea').value.trim();if(!title||!text)throw Error('제목과 내용을 입력해주세요.');if(title===m.title&&text===m.text){await persist(v,{action:'document',slot,materialId:m.id,materialRevision:m.revision});documentDrafts.delete(draftKey);box.remove();await refresh();return;}attempted=true;const result=await s.request('/r61/materials',{method:'POST',body:JSON.stringify({patientId:c.patient.id,kind:m.kind,title,text,audience:'guardian',approved:true,finalPublicReview:true})});if(!result.id)throw Error('문서 저장 결과를 확인해주세요.');await persist(v,{action:'document',slot,materialId:result.id,materialRevision:1});documentDrafts.delete(draftKey);await refresh();box.innerHTML='<p>수정본을 저장하고 연결했습니다. 문서 목록을 새로고침해 확인해주세요. 보호자 전달은 아직 확인되지 않았습니다.</p>';});}
 }

 // Read existing links only; opening a return visit must never complete its task.
 function revisitLinks(c){return [...new Map((c.source?.body?.careLinks?.revisits||[]).filter(x=>x.caseKey&&Number.isInteger(x.stageDay)).map(x=>[JSON.stringify([x.caseKey,x.stageDay]),x])).values()];}
 function taskItem(c,row,t){return {...t,id:t.id||'internal:'+row.caseKey+':'+t.stageDay,caseKey:row.caseKey,caseRevision:row.revision,patientId:c.patient.id,patientName:c.patient.name,dueDate:t.dueDate||(Number.isFinite(Date.parse(t.dueAt))?new Date(Date.parse(t.dueAt)+32400000).toISOString().slice(0,10):'')};}
 async function originalTasks(ref){
  const a=C().adapter();if(!a.ready()||!a.can('followup.manage')||!a.can('records.read'))return false;
  if(ref.dirty){a.notice('작성 내용을 저장한 뒤 연결된 업무를 확인해주세요.');return false;}
  const d=C().modal('연결된 재검 업무'),s=C().session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');
  out.textContent='원래 재검 업무 확인 중…';
  try{
   const c=await C().fresh(ref,s.request);if((ref.patientId||ref.patient?.id)&&c.patient.id!==(ref.patientId||ref.patient.id))throw Error('환자 연결이 변경되었습니다.');
   const links=revisitLinks(c);if(!links.length){out.textContent='이 기록에 연결된 재검 업무가 없습니다.';return true;}
   body.innerHTML='<p>'+esc(c.patient.name)+' · 재진 기록을 작성해도 업무 상태는 자동 변경되지 않습니다.</p>';
   // This snapshot belongs only to this dialog. Opening a task bypasses it.
   const cases=new Map(),keys=[...new Set(links.map(x=>x.caseKey))];let at=0,roster=[],rosterError=false;
   await Promise.all([
    (async()=>{try{roster=(await s.request('/members')).members||[];}catch(e){if(!s.valid())throw e;rosterError=true;}})(),
    ...Array.from({length:Math.min(3,keys.length)},async()=>{for(;;){const i=at++;if(i>=keys.length)return;const key=keys[i];try{cases.set(key,{row:(await s.request('/followup/cases/'+encodeURIComponent(key))).case});}catch(error){if(!s.valid())throw error;cases.set(key,{error});}}})
   ]);
   if(!s.valid())return false;
   for(const link of links){
    const box=document.createElement('section');box.className='cx-care-card';body.append(box);
    const fetchTask=async(fresh=false)=>{
     if(fresh){const latest=await C().fresh(ref,s.request);if(latest.patient.id!==c.patient.id||!revisitLinks(latest).some(x=>taskMatch(x,link)))throw Error('재검 업무 연결이 변경되었습니다. 다시 확인해주세요.');}
     const snapshot=cases.get(link.caseKey);if(!fresh&&snapshot.error)throw snapshot.error;
     const row=fresh?(await s.request('/followup/cases/'+encodeURIComponent(link.caseKey))).case:snapshot.row;
     if(!row||row.patientId!==c.patient.id||row.caseKey!==link.caseKey)throw Error('재검 업무의 환자 연결을 확인해주세요.');
     const task=[...(row.internalTasks||[]),...(row.disabledInternalTasks||[])].find(x=>x.stageDay===link.stageDay);if(!task)throw Error('연결된 업무가 삭제되었거나 변경되었습니다.');return {row,task};
    };
    try{
     const {row,task:t}=await fetchTask(),person=roster.find(x=>x.userId===t.assigneeUserId);
     const when=Number.isFinite(Date.parse(t.dueAt))?new Date(t.dueAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'예정일 미지정';
     const status=t.enabled===false?'사용 안 함':({completed:'완료',held:'보류',scheduled:'예정',overdue:'지연',cancelled:'취소',canceled:'취소'})[t.operationalStatus||t.status]||'상태 확인 필요';
     box.innerHTML='<h3>'+esc(t.title||'재검 업무')+'</h3><p>'+esc(when)+' · '+esc(status)+'</p><p>담당자: '+esc(person?.displayName||person?.email||(t.assigneeUserId?'기존 담당자 · '+(rosterError?'목록 조회 실패':'확인 필요'):'미배정'))+'</p>';
     if(t.note){const note=document.createElement('p');note.textContent=t.note;box.append(note);}
     if(t.enabled!==false&&g.ClinicFollowupTasks?.open)button(box,'원래 업무 열기',async()=>{
      const fresh=await fetchTask(true);if(fresh.task.enabled===false)throw Error('사용 중지된 업무입니다. 다시 확인해주세요.');
      if(!s.a.can('followup.manage'))throw Error('업무 관리 권한이 필요합니다.');
      // The existing task dialog owns explicit completion and revision conflict checks.
      await g.ClinicFollowupTasks.open(taskItem(c,fresh.row,fresh.task));C().close();
     });
    }catch(e){if(!s.valid())throw e;box.textContent=e.message;button(box,'업무 다시 확인',()=>originalTasks(ref));}
   }
   out.textContent='업무 완료·보류는 원래 업무에서 직접 처리해주세요.';return true;
  }catch(e){if(s.valid()){out.textContent=e.message;button(body,'다시 확인',()=>originalTasks(ref));}return false;}
 }
 function linkedLedger(c,row,clinical=[]){
  const own=c.source?.body?.connectionEpisode,episodes=[own,...clinical.map(x=>x.episode)].filter(Boolean);
  if(episodes.some(e=>(e===own||(e.members||[]).some(m=>m.kind==='surgery'&&m.id===c.id))&&(e.members||[]).some(m=>m.kind==='ledger'&&m.id===row.id)))return true;
  const root=C().episodeRoot(clinical,c);if(root?.episode?.members?.some(m=>m.kind==='ledger'&&m.id===row.id))return true;
  return String(row.record?.notes||'').split(/\r?\n/).some(line=>{const parts=line.split(' · ');return parts[0]==='원본: 마취기록'&&parts[parts.length-1]===c.id;});
 }
 async function surgeryLedger(ref){
  const a=C().adapter();if(!a.ready()||!a.can('records.read')||a.access?.('ledger','read')?.allowed===false)return false;
  if(ref.dirty){a.notice('마취기록을 저장한 뒤 수술대장을 확인해주세요.');return false;}
  const d=C().modal('마취기록 · 수술대장 연결'),s=C().session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='기존 수술대장 확인 중…';
  try{
   const c=await C().fresh(ref,s.request);if(c.kind!=='surgery'||c.source.kind!=='surgery'||!c.patient.id||(ref.patientId||ref.patient?.id)&&c.patient.id!==(ref.patientId||ref.patient.id))throw Error('마취기록의 환자를 다시 확인해주세요.');
   const [rows,clinical]=await Promise.all([C().related(c,'ledger',s.request),C().related(c,'clinical',s.request)]);
   const sorted=[...rows].sort((x,y)=>Number(linkedLedger(c,y,clinical))-Number(linkedLedger(c,x,clinical))||String(y.date).localeCompare(String(x.date)));
   body.innerHTML='<p>'+esc(c.patient.name)+' · '+esc(c.title)+'</p><p>기존 수술대장을 먼저 확인하세요. 비교한 내용은 선택 후 저장해야 반영됩니다.</p>';
   for(const row of sorted){
    const box=document.createElement('section');box.className='cx-care-card';box.innerHTML='<h3>'+esc(row.date+' · '+row.title)+'</h3><p>'+ (linkedLedger(c,row,clinical)?'이 마취기록과 연결됨':'같은 환자의 다른 수술대장 · 수술일을 확인하세요.')+'</p>';body.append(box);
    const go=async compare=>{
     const latest=await C().fresh(c,s.request),ledger=await C().fresh(row,s.request);
     if(latest.patient.id!==c.patient.id||ledger.patient.id!==c.patient.id)throw Error('같은 환자의 기록인지 다시 확인해주세요.');
     const ctx={...latest,...(compare?{ledgerCompareSource:{id:latest.id,patientId:c.patient.id}}:{})};
     if(await s.a.navigate('ledger',ctx,row.id)!==false)C().close();
    };
    button(box,'기존 수술대장 열기',()=>go(false));
    if(C().canCreate(s.a,'ledger'))button(box,'마취기록과 비교·선택',()=>go(true));
   }
   out.textContent=sorted.length?'기존 수술대장 '+sorted.length+'건':'같은 환자의 수술대장이 없습니다.';
   if(C().canCreate(s.a,'ledger'))button(body,'별도 수술대장 작성',()=>C().newEntry(c,'ledger',rows));
   return true;
  }catch(e){if(s.valid()){out.textContent=e.message;button(body,'다시 확인',()=>surgeryLedger(ref));}return false;}
 }
 const api={revisitLinks,taskItem,originalTasks,linkedLedger,surgeryLedger,taskMatch,documentState,testSummary,revisit,created,tests,documents,canSaveDocument,builderDischarge};if(typeof module==='object'&&module.exports)module.exports=api;else g.ClinicContinuity=api;
})(typeof window==='undefined'?globalThis:window);
