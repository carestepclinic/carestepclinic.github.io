(function(g){
 'use strict';
 const endpoint='/clinic-pro/';
 const labels={estimate:'수술·입원 견적',visitdraft:'CARESTEP NOTE',paycompare:'세무사 급여대장 대조'};
 const noteLabels={subjective:'문진·보호자 진술',objective:'검사·진찰 소견',assessment:'수의사 평가',plan:'치료·관리 계획'};
 const blankLine=()=>({name:'',quantity:1,unitPrice:''});
 const keys=Object.keys(noteLabels);
 const noteKeys=['freeText',...keys],freeTextLimit=6000;
 const unclassifiedLabel='미분류 진료 메모';
 const blankNote=()=>Object.fromEntries(noteKeys.map(k=>[k,'']));
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=value=>value===null||value===undefined?'미입력':Number(value).toLocaleString('ko-KR')+'원';
 const date=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
 const pressed=(active)=>active?' class="primary" aria-pressed="true"':' aria-pressed="false"';
 const btn=(action,text,attrs='')=>'<button type="button" data-pro-action="'+action+'" '+attrs+'>'+esc(text)+'</button>';
 const input=(label,name,value,opts='')=>'<label>'+esc(label)+'<input data-pro="'+name+'" '+opts+' value="'+esc(value)+'"></label>';
 const textarea=(label,name,value,max=3500,attrs='')=>'<label>'+esc(label)+'<textarea aria-label="'+esc(label)+'" data-pro="'+name+'"'+(max===null?'':' maxlength="'+max+'"')+' '+attrs+'>'+esc(value)+'</textarea></label>';
 const dateLabel=value=>value?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'';
 const intakeAnswerHeading=answer=>'[사전문진 추가 답변 · '+dateLabel(answer.submittedAt)+']\n';
 const intakeAnswerBlock=answer=>intakeAnswerHeading(answer)+answer.text;
 const speciesLabels=new Map([['dog','개'],['cat','고양이'],['other','기타']]);
 const proPlans=new Set(['PRO','ENTERPRISE']);
 function allowed(tab,{authenticated,plan,can}){
  if(!authenticated||!proPlans.has(plan))return false;
  if(tab==='paycompare')return can('personnel.manage');
  const read=can('patients.read')&&can('records.read');
  return tab==='estimate'?read:tab==='visitdraft'&&read&&can('records.edit')&&can('clinical.approve');
 }
 async function estimateId(patientId){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(patientId))),byte=>byte.toString(16).padStart(2,'0')).join('');
  return 'rx_pro_estimate_'+hash+'_'+crypto.randomUUID();
 }
 function sourceVisitRow(draft,source){
  const note={...draft.note};let updates=0;
  for(const key of keys){
   const value=String(source.notes[key]||'').trim();
   if(!value)continue;
   const addition='['+source.date+' '+source.label+']\n'+value;
   if(note[key].includes(addition))continue;
   const next=[note[key],addition].filter(Boolean).join('\n\n');
   if(next.length>3500)throw Error('원본을 더하면 입력 한도를 넘습니다. 필요한 문장을 골라 추가해주세요.');
   note[key]=next;
   updates++;
  }
  return updates?note:null;
 }
 function mount(root,a,tab){
  const identity=a.identity(),http=(route,opts)=>a.request(endpoint+route,opts);
  let active=false,disposed=false,busy=false,ticket=0,access=null,patient=null,query='',results=[],notice='',problem=false,recognizer=null;
  let registeringPatient=false,registrationQuery='',registrationGuardians=[],resumeGuardian=null;
  let quotes=[],caseOptions=[],cursor=null,quote=null,estimateDraft=null,estimateIdempotency=null,quoteMode='list',rates=null,compareText='';
  let quoteListState='idle',quoteListRequest=0,quoteListReloaded=false,lastEstimateField=null;
  let noteDrafts=new Map(),sources=[],showSources=false,dictation=null,dictationTarget=null,cloudVoice=null;
  let payrollMonth=date().slice(0,7),payrollResult=null,payrollImport=null,payrollSelection={},payrollChanged=false,payrollRetry=false,showPayrollMatches=false;
  let payrollReviews=new Map(),pendingPayrollImport=null,previousPayrollImport=null;
  let showLinkedPayrollRows=false,payrollJump=null,revealedPayrollRow=null,payrollRestoreLookup=false;
  const payrollUploads=new Map();
  const draftImports=new Map(),payrollPauseEdits=new WeakMap();
  const isCurrent=()=>!disposed&&active&&a.ready()&&a.identity()===identity;
  const send=(route,body,method='POST')=>http(route,{method,body:JSON.stringify(body)});
  const params=value=>new URLSearchParams(value).toString();
  const status=(text,error=false)=>{notice=text;problem=error;const node=root.querySelector('[data-pro-status]');if(node){node.textContent=text;node.classList.toggle('pt-error',error);}};
  const noteState=id=>{
   if(!noteDrafts.has(id))noteDrafts.set(id,{id,note:blankNote(),structuredOpen:false,output:null,proof:null,approved:false,
    loaded:false,intakeIds:[],intakeAddendumIds:[],intakeSelections:new Set(),intakes:[],history:{items:[],next:null},record:null,revision:0,edit:0,savedEdit:0});
   return noteDrafts.get(id);
  };
  const currentNote=()=>patient?noteState(patient.id):null;
  const noteSelectionKey='carestep.note.patient:'+(a.preferencesIdentity?.()||identity);
  const noteScope=()=>!disposed&&a.ready()&&a.identity()===identity;
  function rememberNotePatient(id){
   try{id?g.sessionStorage.setItem(noteSelectionKey,id):g.sessionStorage.removeItem(noteSelectionKey);}catch{}
  }
  function lastNotePatient(){
   try{return g.sessionStorage.getItem(noteSelectionKey)||'';}catch{return '';}
  }
  function noteDirty(d){return d.edit!==d.savedEdit;}
  function guardUnstoredNote(event){
   if([...noteDrafts.values()].some(noteDirty)){event.preventDefault();event.returnValue='';}
  }
  function updateUnloadGuard(){
   if(tab!=='visitdraft')return;
   if([...noteDrafts.values()].some(noteDirty))g.addEventListener('beforeunload',guardUnstoredNote);
   else g.removeEventListener('beforeunload',guardUnstoredNote);
  }
  function noteStoreHTML(d){
   if(d.conflict){
    const latest=d.conflict.draft;
    const compare=(value,label)=>'<details><summary>'+label+'</summary><div class="cpro-text">'+esc([
     ...noteKeys.map(k=>[noteLabels[k]||'진료 내용',value?.notes?.[k]]),
     ...[...noteKeys,'guardian'].map(k=>['초안 · '+(k==='guardian'?'보호자 설명서':noteLabels[k]||unclassifiedLabel),value?.output?.[k]])
    ].filter(([,v])=>v).map(([label,v])=>label+'\n'+v).join('\n\n')||'내용 없음')+'</div></details>';
    return '<p class="pt-error">다른 화면에서 같은 환자의 초안을 저장했습니다. 두 내용을 확인하고 이어서 작성할 초안을 선택하세요.</p>'+
     compare(latest,'서버 초안 보기')+compare(d,'내 입력 보기')+
     '<div class="cpro-actions">'+btn('note-use-server','서버 초안 열기')+btn('note-use-mine','내 입력으로 저장')+'</div>';
   }
   if(d.error)return '<p class="pt-error">'+esc(d.error)+'</p>'+btn(d.dirtyRetry?'note-save-draft':'note-reload',d.dirtyRetry?'임시저장 다시 시도':'진료노트 다시 불러오기');
   if(!d.loaded)return '<p>진료노트를 불러오는 중…</p>';
   if(d.pending||noteDirty(d))return '<p>임시저장 중…</p>';
   if(d.savedId)return '<p>수의사 확인 기록으로 저장됨</p>';
   return d.updatedAt?'<p>임시저장 완료 · '+esc(dateLabel(d.updatedAt))+'</p>':'';
  }
  function paintNoteStore(d){
   updateUnloadGuard();
   if(!isCurrent()||currentNote()!==d||d.record)return;
   const panel=root.querySelector('[data-pro-note-store]');
   if(panel)panel.innerHTML=noteStoreHTML(d);
   const confirm=root.querySelector('[data-pro-action="note-confirm"]');
   if(confirm)confirm.disabled=!canConfirmNote(d);
   const start=root.querySelector('[data-pro-action="note-today"]');
   if(start)start.textContent=!d.savedId&&noteHasDraft(d)?'작성 중인 진료노트 이어쓰기':'오늘 진료노트 시작';
   const alert=root.querySelector('[data-pro-note-freshness]');
   if(alert){
    const mode=noteComparisonMode(d);
    if((alert.firstElementChild?.dataset.noteCompareMode||'')!==mode)alert.innerHTML=noteFreshnessHTML(d);
    if(mode){
     const parts=noteComparison(d);
     for(const [part,text] of Object.entries(parts)){
      const node=alert.querySelector('[data-note-comparison="'+part+'"]');
      if(node&&node.textContent!==text)node.textContent=text;
     }
    }
   }
   const intakeCurrent=root.querySelector('[data-note-intake-current]');
   if(intakeCurrent&&intakeCurrent.textContent!==d.note.freeText)intakeCurrent.textContent=d.note.freeText;
   const approval=root.querySelector('[data-pro="note-approved"]');
   if(approval)approval.disabled=Boolean(d.outputSourceChangedAt);
  }
  function canConfirmNote(d){
   return d.loaded&&d.approved&&!d.outputSourceChangedAt&&!d.conflict&&!voiceActive()&&(!d.savedId||noteDirty(d))&&d.output&&Object.values(d.output).some(v=>v.trim());
  }
  function markNoteDirty(d){
   d.edit++;d.savedId=null;
   g.clearTimeout(d.timer);
   if(!d.conflict&&!d.error)d.timer=g.setTimeout(()=>{d.timer=null;void persistNote(d);},600);
   paintNoteStore(d);
  }
  function noteHasDraft(d){return !!d.output||Object.values(d.note).some(value=>value.trim());}
  function markNoteSourceChanged(d){
   d.proof=null;d.approved=false;d.outputSourceReviewed=false;d.reviewedComparisonOpen=false;
   if(d.output)d.outputSourceChangedAt=new Date().toISOString();
  }
  function setNoteDraft(d,value){
   Object.assign(d,{note:{...blankNote(),...value?.notes},output:value?.output||null,intakeIds:value?.intakeIds||[],intakeAddendumIds:value?.intakeAddendumIds||[],
    intakeSelections:new Set(),intakeUndoId:null,reviewedComparisonOpen:false,revision:value?.revision||0,updatedAt:value?.updatedAt||'',approved:false,proof:null,savedId:null,
    outputSourceChangedAt:value?.outputSourceChangedAt||null,outputSourceReviewed:!!value?.outputSourceReviewed,
    structuredOpen:keys.some(k=>Boolean(value?.notes?.[k]))});
   d.savedEdit=d.edit;
  }
  function addIntake(d,intake){
   if(!intake?.text||d.intakeIds.includes(intake.id))return false;
   if(d.intakeIds.length>=16)throw Error('한 진료노트에는 최대 16건의 문진을 연결할 수 있습니다.');
   const text=[d.note.freeText,'[사전문진 · '+intake.date+' · 보호자 답변]\n'+intake.text].filter(Boolean).join('\n\n');
   if(text.length>freeTextLimit)throw Error('사전문진을 추가하면 입력 한도를 넘습니다. 필요한 내용을 골라 입력해주세요.');
   d.note.freeText=text;d.intakeIds.push(intake.id);markNoteSourceChanged(d);
   markNoteDirty(d);
   return true;
  }
  const readNoteWorkspace=id=>http('notes/workspace?'+params({patientId:id}));
  async function loadNoteWorkspace(id){
   const d=noteState(id);
   try{
    const r=await readNoteWorkspace(id);
    if(!isCurrent()||patient?.id&&patient.id!==id)return;
    if(!patient)patient=r.patient;
    rememberNotePatient(id);
    d.loaded=true;
    d.intakeLookup=null;d.intakeError='';d.intakes=r.intakes||[];
    d.history=r.history||{items:[],next:null};d.recovered=r.recovered||[];
    if(noteDirty(d)||d.pending)return;
    d.error='';d.conflict=null;
    setNoteDraft(d,r.draft);
    d.savedId=r.savedId;
    d.approved=!!r.savedId;
    if(!r.draft){
     const intake=d.intakes.find(x=>x.current);
     if(intake)addIntake(d,intake);
    }
   }catch(e){
    if(!isCurrent())return;
    if([401,403].includes(Number(e.status||e.statusCode)))throw e;
    if(Number(e.status||e.statusCode)===404){
     rememberNotePatient('');patient=null;status('저장했던 환자를 찾지 못했습니다. 환자를 다시 선택해주세요.',true);return;
    }
    d.error='진료노트를 불러오지 못했습니다.';d.dirtyRetry=false;
    throw Error(d.error);
   }
  }
  function persistNote(d,{retry=false}={}){
   if(d.pending)return d.pending.then(ok=>ok&&persistNote(d,{retry}));
   if(!noteDirty(d))return Promise.resolve(true);
   if(!d.loaded||!noteScope()||d.conflict||d.error&&!retry)return Promise.resolve(false);
   g.clearTimeout(d.timer);d.timer=null;d.error='';
   const edit=d.edit;
   const body={patientId:d.id,revision:d.revision,notes:{...d.note},output:d.output&&{...d.output},intakeIds:[...d.intakeIds],
    intakeAddendumIds:[...d.intakeAddendumIds],outputSourceChangedAt:d.outputSourceChangedAt||null,outputSourceReviewed:!!d.outputSourceReviewed};
   d.pending=send('notes/workspace',body,'PUT').then(r=>{
    d.revision=r.revision;d.updatedAt=r.updatedAt;d.savedEdit=edit;
    return true;
   }).catch(async error=>{
    const code=Number(error.status||error.statusCode);
    if(noteScope()&&code===409){
     try{d.conflict=await readNoteWorkspace(d.id);}catch{}
    }
    if(!d.conflict){
     d.error=[401,403].includes(code)?'임시저장 권한을 확인할 수 없습니다.':'임시저장에 실패했습니다. 작성한 내용이 남아 있습니다.';
     d.dirtyRetry=true;
    }
    if(noteScope()&&[401,403].includes(code)&&isCurrent()){access=null;draw();}
    return false;
   }).finally(()=>{
    d.pending=null;paintNoteStore(d);
    if(noteScope()&&noteDirty(d)&&!d.timer&&!d.conflict&&!d.error)d.timer=g.setTimeout(()=>{d.timer=null;void persistNote(d);},100);
   });
   paintNoteStore(d);
   return d.pending;
  }
  function startNoteLoad(id){
   return run(()=>loadNoteWorkspace(id),null,{pending:'진료노트를 불러오는 중입니다…'});
  }
  function noteHistoryHTML(d){
   const items=d.history.items,recovered=d.recovered||[];
   return '<details data-pro-note-history '+(d.historyOpen?'open':'')+'><summary>저장한 진료노트'+(items.length?' · '+items.length+'건':'')+'</summary>'+
    (items.length?'<ul class="cpro-list">'+items.map((item,i)=>'<li>'+btn('note-open-record',dateLabel(item.savedAt)+(item.reviewer?' · '+item.reviewer:'')+' 기록 열기','data-index="'+i+'"')+'</li>').join('')+'</ul>':'<p>저장한 진료노트가 없습니다.</p>')+
    (d.history.next?btn('note-more','저장 기록 더 보기'):'')+
    (recovered.length?'<p>환자 병합 전 작성한 초안</p><ul class="cpro-list">'+recovered.map((item,i)=>'<li>'+btn('note-open-recovered',dateLabel(item.savedAt)+' 초안 열기','data-index="'+i+'"')+'</li>').join('')+'</ul>':'')+'</details>';
  }
  function textWithoutIntakeAnswer(text,answer){
   const block=intakeAnswerBlock(answer),at=text.indexOf(block),end=at+block.length;
   if(at<0||text.indexOf(block,at+1)>=0||(at>0&&text.slice(at-2,at)!=='\n\n')||
    (end<text.length&&text.slice(end,end+2)!=='\n\n'))return null;
   return at>0?text.slice(0,at-2)+text.slice(end):text.slice(end+2);
  }
  function focusIntakeAnswer(d,answer){
   const input=root.querySelector('[data-pro="note-freeText"]');
   if(!input)return;
   input.focus();
   const heading=intakeAnswerHeading(answer),text=input.value,found=text.indexOf(heading);
   const sameTime=d.intakes.flatMap(item=>item.addenda||[]).filter(item=>d.intakeAddendumIds.includes(item.id)&&intakeAnswerHeading(item)===heading);
   if(found<0||found>0&&text[found-1]!=='\n'||text.indexOf(heading,found+1)>=0||sameTime.length!==1)return;
   const start=found+heading.length;
   const paragraph=text.slice(start).split('\n\n',1)[0].trim();
   if(!paragraph||paragraph.startsWith('[사전문진'))return;
   input.setSelectionRange(start,start);
   const style=g.getComputedStyle(input),mirror=root.ownerDocument.createElement('div'),marker=root.ownerDocument.createElement('span');
   Object.assign(mirror.style,{position:'fixed',visibility:'hidden',boxSizing:'border-box',whiteSpace:'pre-wrap',
    overflowWrap:'break-word',width:input.clientWidth+'px',padding:style.padding,font:style.font,
    lineHeight:style.lineHeight,letterSpacing:style.letterSpacing,tabSize:style.tabSize});
   mirror.textContent=text.slice(0,start);
   marker.textContent='\u200b';
   mirror.append(marker);root.ownerDocument.body.append(mirror);
   input.scrollTop=Math.max(0,marker.offsetTop-input.clientHeight/3);
   mirror.remove();
  }
  function noteIntakesHTML(d){
   if(d.intakeLookup)return '<p role="status">사전문진을 불러오는 중입니다.</p>';
   const retry='<div class="cpro-actions">'+btn('note-intakes-retry','사전문진 다시 조회')+'</div>';
   if(d.intakeError)return '<p class="pt-error" role="alert">'+esc(d.intakeError)+'</p>'+retry;
   if(!d.intakes.length)return '<p>이 환자에게 연결된 사전문진이 없습니다. 환자 관리의 사전문진에서 접수와 연결 상태를 확인할 수 있습니다.</p>'+retry;
   return '<ul class="cpro-list">'+d.intakes.map((item,i)=>{
    const added=d.intakeIds.includes(item.id);
    const additions=item.addenda||[],unread=additions.filter(answer=>!d.intakeAddendumIds.includes(answer.id));
    const checked=unread.some(answer=>d.intakeSelections.has(answer.id));
    const newAnswers=additions.length?'<div data-note-addenda><h4>보호자 추가 답변</h4><ul class="cpro-list">'+additions.map(answer=>{
     const used=d.intakeAddendumIds.includes(answer.id),label='추가 답변 · '+dateLabel(answer.submittedAt);
     const idAttr='data-answer="'+esc(answer.id)+'" data-index="'+i+'"';
     const comparing=used&&d.intakeUndoId===answer.id;
     const compare=comparing?'<section class="cpro-card" aria-label="가져온 답변 비교"><p>가져온 문장을 그대로 찾기 어렵습니다. 현재 내용을 확인한 뒤 필요한 문장만 직접 수정하거나 가져옴 표시를 해제할 수 있습니다.</p>'+
      '<div class="cpro-grid"><section><h4>가져온 답변 원문</h4><div class="cpro-text">'+esc(answer.text)+'</div></section>'+
      '<section><h4>현재 진료 내용</h4><div class="cpro-text cpro-note-compare-text" tabindex="0" role="region" aria-label="현재 진료 내용" data-note-intake-current>'+esc(d.note.freeText)+'</div></section></div>'+
      '<div class="cpro-actions">'+btn('note-edit-intake-addendum','진료 내용 직접 수정',idAttr)+
      btn('note-release-intake-addendum','문장은 유지하고 가져옴 표시만 해제',idAttr)+btn('note-cancel-intake-undo','비교 닫기',idAttr)+'</div></section>':'';
     return '<li>'+(used?'<strong>'+esc(label)+' · 가져옴</strong>':
      '<label><input type="checkbox" data-intake-addendum="'+esc(answer.id)+'" '+(d.intakeSelections.has(answer.id)?'checked':'')+'>'+esc(label)+'</label>')+
      '<p class="cpro-text">'+esc(answer.text)+'</p>'+
      (used&&!comparing?btn('note-undo-intake-addendum','이 답변 가져오기 되돌리기',idAttr):'')+compare+'</li>';
    }).join('')+'</ul>'+
     (unread.length?btn('note-add-intake-addenda','선택한 추가 답변 넣기','data-index="'+i+'" '+(checked?'':'disabled')):'')+'</div>':'';
    return '<li><details '+(d.openIntakeId===item.id?'open':'')+'><summary>'+esc(item.date+(item.current?' · 오늘 방문':' · 다른 날짜'))+
     (added?' · 가져옴':'')+(unread.length?' · 새 답변 '+unread.length+'건':'')+'</summary>'+
     (item.submittedAt?'<p>문진 제출 '+esc(dateLabel(item.submittedAt))+'</p>':'')+
     (item.text?'<p class="cpro-text">'+esc(item.text)+'</p>'+btn('note-add-intake',added?'가져온 문진':'진료 내용에 추가','data-index="'+i+'" '+(added?'disabled':'')):'')+
     newAnswers+'</details></li>';
   }).join('')+'</ul>'+retry;
  }
  function paintNoteIntakes(d){
   if(!isCurrent()||currentNote()!==d||d.record)return;
   const section=root.querySelector('#visitNoteIntakes'),toggle=root.querySelector('[data-pro-action="note-intakes"]');
   if(!section||!toggle)return;
   toggle.setAttribute('aria-expanded',String(Boolean(d.intakesOpen)));
   section.hidden=!d.intakesOpen;
   section.innerHTML=d.intakesOpen?noteIntakesHTML(d):'';
  }
  async function fetchNoteIntakes(d,{today=false}={}){
   if(d.intakeLookup)return;
   const request=Symbol(),current=()=>isCurrent()&&currentNote()===d&&d.intakeLookup===request;
   d.intakeLookup=request;d.intakeError='';paintNoteIntakes(d);
   try{
    const workspace=await readNoteWorkspace(d.id);
    if(current()){
     d.intakes=workspace.intakes||[];
     if(today){
      const intake=d.intakes.find(item=>item.current);
      if(intake)d.openIntakeId=intake.id;
     }
    }
   }catch(error){
    if(!current())return;
    const denied=[401,403].includes(Number(error.status||error.statusCode));
    if(denied)d.intakes=[];
    d.intakeError=denied?'사전문진 조회 권한을 확인해주세요.':'사전문진을 불러오지 못했습니다. 같은 화면에서 다시 조회할 수 있습니다.';
   }finally{
    if(d.intakeLookup===request){d.intakeLookup=null;paintNoteIntakes(d);}
   }
  }
  function savedNoteHTML(record){
   const sections=(data,fields)=>fields.filter(key=>data?.[key]?.trim()).map(key=>'<dt>'+esc(key==='guardian'?'보호자 설명서':noteLabels[key]||'진료 내용')+'</dt><dd class="cpro-text">'+esc(data[key])+'</dd>').join('');
   const title=record.recovered?'환자 병합 전 초안':'저장한 진료노트';
   return patientPicker(false)+'<div class="cpro-card"><h3>'+title+'</h3>'+patientContext(true)+'<p>'+esc(dateLabel(record.savedAt))+'</p>'+
    '<details><summary>저장 당시 입력 내용</summary><dl>'+sections(record.notes,noteKeys)+'</dl></details>'+
    '<dl>'+sections(record.output,[...noteKeys,'guardian'])+'</dl><div class="cpro-actions">'+btn('note-back-draft','작성 중인 초안으로 돌아가기')+
    (record.recovered?btn('note-restore-recovered','작성 화면으로 가져오기'):btn('copy-chart','기존 차트용 복사')+
     btn('copy-guardian','보호자 설명 복사',record.output?.guardian?'':'disabled')+
     btn('print-guardian','보호자 설명 인쇄·PDF',record.output?.guardian?'':'disabled'))+'</div></div>';
  }

  const page=(title,html)=>'<section class="cpro"><header><h2>'+esc(title)+'</h2></header><p data-pro-status role="status" aria-live="polite" class="'+(problem?'pt-error':'')+'">'+esc(notice)+'</p><fieldset data-pro-work '+(busy?'disabled':'')+'>'+html+'</fieldset></section>';
  const canRegisterPatient=()=>typeof g.crmRegisterPatient==='function'&&a.can?.('patients.read')&&a.can?.('patients.edit')&&
   (tab==='estimate'?quoteMode==='list'&&access?.editEstimates:tab==='visitdraft'&&access?.notes);
  function patientContext(includeName=false){
   if(!patient)return '';
   const species=speciesLabels.get(patient.species);
   const chart=patient.chartNumber||patient.externalPatientId;
   const parts=[
    includeName?'선택 환자 <strong>'+esc(patient.name)+'</strong>':'',
    patient.guardianName?'보호자 '+esc(patient.guardianName):'',
    species?'동물종 '+species:'',
    chart?'차트번호 '+esc(chart):''
   ].filter(Boolean);
   return parts.length?'<p data-pro-patient-context>'+parts.join(' · ')+'</p>':'';
  }
  function patientResultLabel(result){
   const chart=result.chartNumber||result.externalPatientId;
   return [result.name,result.guardianName?'보호자 '+result.guardianName:'보호자 미입력',
    '동물종 '+(speciesLabels.get(result.species)||'미확인'),chart?'차트번호 '+chart:''].filter(Boolean).join(' · ');
  }
  function patientPicker(showSelection=true){
   const registration=registeringPatient&&canRegisterPatient();
   const resume=resumeGuardian&&canRegisterPatient()?'<p>저장한 보호자 <strong>'+esc(resumeGuardian.name)+'</strong></p>'+
    btn('register-resume','이 보호자에게 환자 등록 이어가기'):'';
   return '<div class="cpro-card"><h3>환자 선택</h3>'+(showSelection?patientContext(true):'')+
    (registration?input('보호자명·전화번호 또는 연결된 환자명','registration-query',registrationQuery,'type="search" maxlength="100"')+
     '<div class="cpro-actions">'+btn('search','보호자 검색')+btn('register-guardian','새 보호자와 환자 등록')+btn('register-cancel','환자 선택으로 돌아가기')+'</div>'+
     '<div class="cpro-actions" data-pro-registration-guardians>'+registrationGuardians.map((guardian,i)=>btn('register-existing',
      guardian.name+'에게 환자 등록'+(guardian.phone?' · '+guardian.phone:''),'data-index="'+i+'"')).join('')+'</div>':
     input('환자명 또는 차트번호','query',query,'type="search" maxlength="100"')+
     '<div class="cpro-actions">'+btn('search','환자 검색')+(canRegisterPatient()?btn('register-patient','새 환자 등록'):'')+'</div>'+
     (results.length?'<div class="cpro-actions">'+results.map((p,i)=>btn('patient',patientResultLabel(p),'data-index="'+i+'"')).join('')+'</div>':''))+resume+'</div>';
  }
  function updateEstimateTotal(){
   const totalNode=root.querySelector('[data-pro-total]');
   if(!totalNode||!estimateDraft)return;
   const total=estimateDraft.lines.reduce((sum,row)=>sum+(Number(row.quantity)||0)*(Number(row.unitPrice)||0),0);
   totalNode.textContent=money(total);
  }
  function linesHTML(lines){
   return '<div class="cpro-lines">'+lines.map((row,i)=>'<div class="cpro-line">'+input('항목','item-name-'+i,row.name,'maxlength="100" required')+
    input('수량','item-quantity-'+i,row.quantity,'type="number" min="1" max="10000" step="1"')+
    input('단가 (원)','item-unitPrice-'+i,row.unitPrice,'type="number" min="0" max="100000000" step="1"')+
    btn('remove-line','삭제','data-index="'+i+'" aria-label="'+(i+1)+'번째 항목 삭제"')+'</div>').join('')+'</div>'+
    '<div class="cpro-actions">'+btn('add-line','항목 추가')+(rates?.lines.length?'<label>병원 단가표<select data-pro="use-rate"><option value="">항목 선택</option>'+rates.lines.map((r,i)=>'<option value="'+i+'">'+esc(r.name)+' · '+money(r.unitPrice)+'</option>').join('')+'</select></label>':'')+'</div>'+
    '<p>합계 <strong data-pro-total></strong></p>';
  }
  function snapshotHTML(version){
   return '<table><thead><tr><th scope="col">항목</th><th scope="col">수량</th><th scope="col">단가</th><th scope="col">금액</th></tr></thead><tbody>'+
   version.lines.map(line=>'<tr><th scope="row">'+esc(line.name)+'</th><td>'+line.quantity+'</td><td>'+money(line.unitPrice)+'</td><td>'+money(line.amount)+'</td></tr>').join('')+
   '</tbody><tfoot><tr><th scope="row" colspan="3">합계</th><td>'+money(version.total)+'</td></tr></tfoot></table>';
  }
  function estimateDifference(previous,current){
   const amounts=lines=>{const map=new Map();for(const line of lines)map.set(line.name,(map.get(line.name)||0)+line.amount);return map;};
   const before=amounts(previous.lines),after=amounts(current.lines);
   const changes=[...new Set([...before.keys(),...after.keys()])].filter(name=>before.get(name)!==after.get(name));
   if(!changes.length)return '<p>항목별 금액 변경이 없습니다.</p>';
   return '<p><strong>직전 견적과 달라진 금액</strong></p><ul>'+changes.map(name=>'<li>'+esc(name)+' · '+money(before.get(name)??0)+' → '+money(after.get(name)??0)+'</li>').join('')+'</ul>';
  }
  function estimateHistory(){
   const latest=quote.versions.at(-1),confirmed=quote.confirmations.find(x=>x.version===latest.version);
   return '<div class="cpro-card"><div class="cpro-actions">'+btn('quote-list','견적 목록')+btn('refresh-quote','최신 이력 조회')+
    (access.editEstimates?btn('revise','변경 견적 작성')+(confirmed?btn('reconcile','실제 비용 대조'):btn('confirm','보호자 확인 기록')):'')+'</div>'+
    '<h3>'+esc(latest.title)+' · '+esc(quote.patientName)+'</h3>'+patientContext()+'<p>최초 '+money(quote.versions[0].total)+' · 현재 '+money(latest.total)+
    ' · '+(confirmed?'보호자 확인 기록 있음':'보호자 확인 전')+'</p>'+(quote.linkedCase?'<p>연결한 기록 '+esc(quote.linkedCase.label)+'</p>':'')+
    quote.versions.map(v=>{
     const confirmation=quote.confirmations.find(k=>k.version===v.version);
     return '<details '+(v===latest?'open':'')+'><summary>'+ (v.version===1?'최초 견적':'변경 견적 '+v.version)+' · '+money(v.total)+' · '+dateLabel(v.createdAt)+'</summary>'+
      (v.reason?'<p>변경 사유 '+esc(v.reason)+'</p>':'')+(v.version>1?estimateDifference(quote.versions[v.version-2],v):'')+snapshotHTML(v)+(v.note?'<p class="cpro-text">'+esc(v.note)+'</p>':'')+
      (confirmation?'<p>보호자 확인 '+esc(confirmation.checkedOn)+' · '+esc(confirmation.method)+' · '+esc(confirmation.evidence)+'</p>':'')+
      btn('print','이 버전 인쇄·PDF','data-index="'+v.version+'"')+'</details>';
    }).join('')+
    (quote.reconciliations.length?'<h4>실제 비용 대조 이력</h4>'+quote.reconciliations.map(item=>'<details><summary>'+dateLabel(item.recordedAt)+' · 실제 '+money(item.total)+' · 차액 '+money(item.difference)+'</summary><p>대조한 견적 '+item.version+'차 · '+esc(item.note)+'</p>'+snapshotHTML(item)+'</details>').join(''):'')+'</div>';
  }
  function quoteListHTML(full){
   const entries=full&&quotes.length?'<ul class="cpro-list">'+quotes.map((item,i)=>'<li>'+btn('open-quote',item.title+' · '+item.version+'차 · '+money(item.total)+(item.confirmed?' · 보호자 확인':' · 확인 전'),'data-index="'+i+'"')+'</li>').join('')+'</ul>':'';
   const more=full&&cursor?btn('load-more','이전 견적 더 보기'):'';
   if(quoteListState==='loading')return '<p role="status">견적 목록을 불러오는 중입니다.</p>'+entries;
   if(quoteListState==='error')return '<p role="alert">견적 목록을 불러오지 못했습니다.</p>'+btn('load-quotes','견적 목록 다시 조회')+entries+more;
   const result=quoteListState==='ready'&&quoteListReloaded?'<p role="status">견적 목록 조회 완료 · '+quotes.length+'건'+(cursor?' 이상':'')+'</p>':'';
   if(!full)return result;
   const controls=btn('load-quotes','견적 다시 조회');
   if(quoteListState!=='ready')return controls;
   return result+controls+(entries||'<p>이 환자에게 저장된 견적이 없습니다.</p>')+more;
  }
  function estimateHTML(){
   if(quoteMode==='rates'){
    return '<div class="cpro-card">'+btn('cancel-estimate','견적으로 돌아가기')+'<h3>병원 단가표 수정</h3>'+
     textarea('한 줄에 항목명과 단가를 탭이나 쉼표로 구분','rates-text',compareText,11000)+btn('save-rates','단가표 저장')+'</div>';
   }
   if(quoteMode==='list'){
    return patientPicker()+(patient?'<div class="cpro-card"><div class="cpro-actions">'+(access.editEstimates?btn('new-quote','최초 견적 작성','class="primary"'):'')+
     (access.manageRates&&rates?btn('rates','병원 단가표'):'')+'</div><div data-pro-quote-index="list">'+quoteListHTML(true)+'</div></div>':'');
   }
   if(quoteMode==='view')return estimateHistory();
   if(quoteMode==='confirm'){
    const v=quote.versions.at(-1);
    return '<div class="cpro-card"><h3>보호자 확인 · '+esc(quote.patientName)+' · '+v.version+'차 견적</h3>'+patientContext()+snapshotHTML(v)+
     input('실제 확인일','checkedOn',estimateDraft.checkedOn,'type="date"')+
     '<label>확인 방법<select data-pro="method">'+['대면','전화','서면'].map(x=>'<option'+(estimateDraft.method===x?' selected':'')+'>'+x+'</option>').join('')+'</select></label>'+
     textarea('확인한 경위 또는 서면 확인 자료','evidence',estimateDraft.evidence,500)+
     '<label><input type="checkbox" data-pro="confirmed" '+(estimateDraft.confirmed?'checked':'')+'> 보호자가 위 견적을 확인한 사실을 확인했습니다.</label>'+
     '<div class="cpro-actions">'+btn('save-estimate','확인 이력 저장','class="primary"')+btn('cancel-estimate','견적 이력으로 돌아가기')+'</div></div>';
   }
   const isActual=quoteMode==='reconcile';
   return '<div class="cpro-card" data-pro-estimate-editor><h3>'+({issue:'최초 견적',revise:'변경 견적',reconcile:'실제 비용 대조'}[quoteMode])+' · '+esc(patient.name)+'</h3>'+patientContext()+
    (quoteMode==='issue'?'<div data-pro-quote-index="editing">'+quoteListHTML(false)+'</div>':'')+
    (quoteMode==='issue'?'<div class="cpro-actions">'+btn('estimate-cases','마취·입원 기록 불러오기')+(caseOptions.length?'<label>연결할 기존 기록<select data-pro="caseId"><option value="">연결 없이 작성</option>'+caseOptions.map(r=>'<option value="'+esc(r.id)+'"'+(r.id===estimateDraft.caseId?' selected':'')+'>'+esc(r.label)+'</option>').join('')+'</select></label>':'')+'</div>':'')+
    (isActual?'<p>비교 기준 '+money(quote.versions.at(-1).total)+'</p>':input('견적 이름','title',estimateDraft.title,'maxlength="140"'))+
    linesHTML(estimateDraft.lines)+
    (quoteMode==='revise'?textarea('변경 사유','reason',estimateDraft.reason,500):'')+
    textarea(isActual?'실제 비용 대조 근거':'안내·비고','note',estimateDraft.note,1000)+
    '<div class="cpro-actions">'+btn('save-estimate',isActual?'실제 비용 대조 저장':quoteMode==='issue'?'최초 견적 저장':'변경 견적 추가','class="primary"')+
    btn('cancel-estimate',quote?'견적 이력으로 돌아가기':'견적 목록으로 돌아가기')+'</div></div>';
  }
  function voiceActive(){return Boolean(cloudVoice||recognizer||dictation&&dictation.phase!=='idle');}
  function voiceDisabled(d){return voiceActive()||d.voicePreview?'disabled':'';}
  function cloudVoiceHTML(){
   const current=cloudVoice;
   if(!current?.clip)return '';
   const sending=current.phase==='uploading';
   return '<div class="cpro-card" data-pro-cloud-voice><h4>AI에 보낼 녹음 확인</h4>'+
    '<p>이름·연락처·차트번호나 동의하지 않은 사람의 음성이 포함됐으면 지우고 다시 녹음해주세요. 전송한 녹음은 OpenAI에서 처리되며, 처리 후 글로 바뀐 문장을 확인할 수 있습니다.</p>'+
    '<audio class="cpro-voice-audio" aria-label="전송할 녹음 들어보기" controls src="'+esc(current.audioUrl)+'"></audio>'+
    '<label><input type="checkbox" data-pro="cloud-voice-reviewed" '+(current.reviewed?'checked ':'')+(sending?'disabled':'')+'> 녹음에 식별정보가 없고 OpenAI로 전송할 음성을 확인했습니다.</label>'+
    (current.error?'<p class="pt-error" role="alert">'+esc(current.error)+'</p>':'')+
    '<div class="cpro-actions">'+btn('send-cloud-voice',sending?'음성 변환 중…':current.error?'같은 녹음으로 다시 시도':'OpenAI로 보내고 변환',sending||!current.reviewed?'class="primary" disabled':'class="primary"')+
    btn('cancel-cloud-voice',sending?'변환 창 닫기':'녹음 지우기')+'</div></div>';
  }
  function structuredNoteCount(d){
   const count=keys.filter(k=>d.note[k].trim()).length;
   return count?' · '+count+'개 작성':'';
  }
  function noteComparison(d){
   const content=(value,fields,freeTextLabel)=>fields.flatMap(key=>{
    const text=value?.[key]?.trim();
    if(!text)return [];
    const label=key==='freeText'?freeTextLabel:key==='guardian'?'보호자 설명서':noteLabels[key];
    return [label+'\n'+text];
   }).join('\n\n')||'작성한 내용 없음';
   return {stamp:dateLabel(d.outputSourceChangedAt),source:content(d.note,noteKeys,'진료 내용'),
    draft:content(d.output,[...noteKeys,'guardian'],unclassifiedLabel)};
  }
  function noteComparisonMode(d){return d.outputSourceChangedAt?'required':d.outputSourceReviewed&&!d.savedId?'reviewed':'';}
  function noteFreshnessHTML(d){
   const mode=noteComparisonMode(d);
   if(!mode)return '';
   const {stamp,source,draft}=noteComparison(d);
   const pane=(part,label,text)=>'<section class="cpro-note-compare-pane"><h4>'+label+'</h4>'+
    '<div class="cpro-text cpro-note-compare-text" tabindex="0" role="region" aria-label="'+label+'" data-note-comparison="'+part+'">'+esc(text)+'</div></section>';
   const comparison='<div class="cpro-grid" aria-label="원문과 초안 비교">'+pane('source','현재 원문',source)+pane('draft','현재 초안',draft)+'</div>';
   if(mode==='reviewed')return '<details data-note-compare-mode="reviewed" '+(d.reviewedComparisonOpen?'open':'')+'>'+
    '<summary>원문과 초안 비교 다시 보기</summary>'+comparison+'</details>';
   return '<div data-note-compare-mode="required"><p class="pt-error" role="status"><strong>원문 변경됨</strong> · <span data-note-comparison="stamp">'+esc(stamp)+'</span>'+
    '<br>원문과 초안을 대조해주세요. 아래에서 초안을 수정할 수 있습니다.</p>'+comparison+
    '<div class="cpro-actions">'+btn('note-show-input','진료 내용 수정')+btn('note-check-output','현재 원문과 초안 대조 완료',voiceActive()?'disabled':'')+'</div></div>';
  }
  function noteHTML(){
   const d=currentNote();
   if(!d){const resume=noteDrafts.get(lastNotePatient());return patientPicker()+(resume?.error?'<div class="cpro-card">'+noteStoreHTML(resume)+'</div>':'');}
   if(d.record)return savedNoteHTML(d.record);
   const store='<div data-pro-note-store role="status" aria-live="polite">'+noteStoreHTML(d)+'</div>';
   if(!d.loaded)return patientPicker(false)+'<div class="cpro-card">'+patientContext(true)+store+'</div>';
   const output=d.output,proof=d.proof,pilot=proof?.pilot;
   return patientPicker(false)+
    '<div class="cpro-card"><h3>진료 내용 입력</h3>'+patientContext(true)+store+'<div class="cpro-actions">'+
     btn('note-today',!d.savedId&&noteHasDraft(d)?'작성 중인 진료노트 이어쓰기':'오늘 진료노트 시작',voiceDisabled(d))+'</div>'+noteHistoryHTML(d)+'<p>식별정보를 빼고 입력하세요. 지원 브라우저에서는 기기 내 한국어 음성 입력을 사용할 수 있습니다.</p>'+
    '<div class="cpro-actions">'+btn('sources',showSources?'연결 가능한 기록 닫기':'치과·안과·퇴원 기록 불러오기')+
     btn('note-intakes','사전문진 불러오기','aria-controls="visitNoteIntakes" aria-expanded="'+Boolean(d.intakesOpen)+'"')+'</div>'+
    '<section id="visitNoteIntakes" aria-label="환자 사전문진" '+(d.intakesOpen?'':'hidden')+'>'+(d.intakesOpen?noteIntakesHTML(d):'')+'</section>'+
    (showSources?'<ul class="cpro-list">'+sources.map((source,i)=>'<li><details><summary>'+esc(source.date+' · '+source.label+' · '+source.state)+'</summary>'+
     '<dl>'+Object.entries(source.notes).filter(([,value])=>value).map(([k,v])=>'<dt>'+noteLabels[k]+'</dt><dd class="cpro-text">'+esc(v)+'</dd>').join('')+'</dl>'+
     btn('use-source','이 기록의 문장 추가','data-index="'+i+'"')+'</details></li>').join('')+(!sources.length?'<li>가져올 기록이 없습니다.</li>':'')+'</ul>':'')+
    textarea('진료 내용','note-freeText',d.note.freeText,freeTextLimit,'rows="5" placeholder="보호자 상담, 검사 소견, 수의사 판단과 치료 계획을 한 번에 적어주세요."')+
    '<div class="cpro-actions">'+btn('voice','음성 입력','data-key="freeText" aria-label="진료 내용 음성 입력" '+voiceDisabled(d))+
     (access?.aiNotes?btn('cloud-voice','AI 음성 입력','aria-describedby="clinic-note-ai-voice-status" '+voiceDisabled(d)):'')+
     (cloudVoice?.phase==='recording'?btn('stop-cloud-voice','녹음 끝내기','class="primary"'):'')+
     (cloudVoice&&!cloudVoice.clip?btn('cancel-cloud-voice','AI 녹음 취소'):'')+
     (recognizer?btn('stop-voice','음성 입력 종료'):'')+
     (dictation?.phase==='recording'?btn('stop-note-recording','녹음 끝내기','class="primary"'):'')+
     (dictation&&dictation.phase!=='idle'?btn('cancel-note-recording','취소','aria-label="음성 입력 취소"'):'')+'</div>'+
    (access?.aiNotes?'<p id="clinic-note-ai-voice-status" role="status" tabindex="-1"'+
     (d.cloudVoiceStatus?.error?' class="pt-error"':'')+(d.cloudVoiceStatus?.text?'':' hidden')+'>'+
     esc(d.cloudVoiceStatus?.text||'')+'</p>':'')+
    cloudVoiceHTML()+
    (d.voicePreview?'<div class="cpro-card" data-pro-voice-preview><h4>변환한 문장 확인</h4>'+
     (d.voicePreview.ai?'<p>검사 수치·단위, 좌우, 용어와 있음·없음 표현을 확인해주세요.</p>':'')+
     (d.voicePreview.interrupted?'<p>녹음이 중간에 종료되었습니다. 변환된 부분을 확인해주세요.</p>':'')+
     (d.voicePreview.missed?'<p class="pt-error">'+d.voicePreview.missed+'개 구간을 변환하지 못했습니다. 변환된 문장을 확인해주세요.</p>':'')+
     textarea('변환한 문장','voice-preview',d.voicePreview.text,null,'rows="5"')+
     '<div class="cpro-actions">'+btn('apply-note-voice','기존 진료 내용에 추가','class="primary"')+btn('discard-note-voice','변환한 문장 지우기')+'</div></div>':'')+
    '<details data-pro-note-structured '+(d.structuredOpen?'open':'')+'><summary>항목별 입력<span data-pro-structured-count>'+structuredNoteCount(d)+'</span></summary>'+
    '<p>한 칸에 입력한 내용과 항목별 내용을 함께 사용합니다.</p><div class="cpro-grid">'+keys.map(key=>'<div>'+textarea(noteLabels[key],'note-'+key,d.note[key])+btn('voice','음성 입력','data-key="'+key+'" aria-label="'+esc(noteLabels[key]+' 음성 입력')+'" '+voiceDisabled(d))+'</div>').join('')+'</div></details>'+
    '<div class="cpro-actions">'+btn('local-draft','입력 내용을 초안으로 정리',voiceActive()?'disabled':'')+btn('preview','AI 전송 내용 미리보기',voiceActive()?'disabled':'')+'</div></div>'+
    (proof?'<div class="cpro-card" data-pro-ai-preview><h3>AI 전송 전 확인</h3>'+
     (pilot?'<p><strong>진료요약 AI 시범 사용 · '+esc(pilot.recipient)+'</strong></p><p>'+esc(pilot.purpose)+' '+esc(pilot.restriction)+'</p><p>'+esc(pilot.processing)+'</p>':'')+
     '<dl>'+noteKeys.filter(k=>proof.source[k]).map(k=>'<dt>'+(noteLabels[k]||'진료 내용')+'</dt><dd class="cpro-text">'+esc(proof.source[k])+'</dd>').join('')+'</dl>'+
     (proof.canGenerate?'<label><input type="checkbox" data-pro="proof-reviewed" '+(proof.reviewed?'checked ':'')+(voiceActive()?'disabled':'')+'> '+(pilot?'표시된 내용에 개인을 알아볼 수 있는 정보가 없고 시범 AI에 전송할 내용을 확인했습니다.':'표시된 내용에 보호자 식별정보가 없고 전송할 내용을 확인했습니다.')+'</label>'+
      btn('generate','AI로 초안 만들기',proof.reviewed&&!voiceActive()?'class="primary"':'disabled'):'<p>병원의 AI 전송 조건을 확인할 때까지 ‘입력 내용을 초안으로 정리’를 사용할 수 있습니다.</p>')+'</div>':'')+
    (output?'<div class="cpro-card"><h3>작성 초안 확인</h3><div data-pro-note-freshness>'+noteFreshnessHTML(d)+'</div>'+(Object.hasOwn(output,'freeText')?textarea(unclassifiedLabel,'output-freeText',output.freeText,freeTextLimit):'')+
     '<div class="cpro-grid">'+[...keys,'guardian'].map(k=>textarea(k==='guardian'?'보호자 설명서':'차트 초안 · '+noteLabels[k],'output-'+k,output[k],4500)).join('')+'</div>'+
     '<label><input type="checkbox" data-pro="note-approved" '+(d.approved?'checked ':'')+(d.outputSourceChangedAt?'disabled':'')+'> 수의사가 진료 기록과 보호자 안내의 내용을 확인했습니다.</label>'+
     '<div class="cpro-actions">'+btn('copy-chart','기존 차트용 복사',d.approved?'':'disabled')+btn('copy-guardian','보호자 설명 복사',d.approved?'':'disabled')+
     btn('print-guardian','보호자 설명 인쇄·PDF',d.approved?'':'disabled')+
     btn('note-confirm','수의사 확인 기록 저장',canConfirmNote(d)?'class="primary"':'class="primary" disabled')+(d.savedId?'':btn('note-new','초안 지우고 새로 작성',voiceDisabled(d)))+'</div></div>':'');
  }
  const validPayrollMonth=month=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const payrollPeriodLabel=period=>period.startsWith('--')?Number(period.slice(2))+'월 (연도 미표기)':period;
  function payrollMonthConflict(periods){
   return periods.length>1||(periods.length===1&&periods[0]!==payrollMonth&&periods[0]!=='--'+payrollMonth.slice(5));
  }
  function pendingPayrollHTML(){
   if(!pendingPayrollImport)return '';
   const {source,periods}=pendingPayrollImport;
   const preserved=payrollImport?'<p>현재 월에 불러온 자료와 대조를 유지했습니다.</p>':'';
   const dismiss=btn('pay-dismiss-pending','다른 월 자료 닫기');
   const label='<p>별도로 확인할 자료 '+esc(source)+'</p>';
   if(periods.length>1)return '<p class="pt-error" role="alert">원본에 여러 급여 대상 월이 있습니다 ('+esc(periods.map(payrollPeriodLabel).join(', '))+'). 월별로 나누어 불러오세요.</p>'+label+preserved+dismiss;
   const sourceMonth=periods[0];
   const prior=payrollUploads.get(sourceMonth);
   const hasDraft=prior?.imported||prior?.text?.trim();
   const nextStep=hasDraft?'<p>해당 월을 선택하면 그 월에 불러온 자료와 입력 내용이 열립니다.</p>':
    validPayrollMonth(sourceMonth)?btn('pay-source-month',sourceMonth+' 급여로 대조'):
    '<p>해당 월을 선택한 뒤 이 자료를 다시 불러오거나, 현재 월에 맞는 자료를 선택하세요.</p>';
   return '<p class="pt-error" role="alert">원본 대상 월('+esc(payrollPeriodLabel(sourceMonth))+')이 선택한 월('+esc(payrollMonth)+')과 다릅니다. 대상 월을 맞춘 뒤 대조할 수 있습니다.</p>'+
    label+preserved+'<div class="cpro-actions">'+nextStep+dismiss+'</div>';
  }
  const openPayButton=(index,person)=>btn('pay-open-person','월별 급여 열기','data-index="'+index+'" aria-label="'+esc(person.name+' 월별 급여 열기')+'"');
  const sourceLocation=row=>'원본 '+(row.pageNumber?row.pageNumber+'쪽 ':'')+row.rowNumber+'행';
  const jumpToPayrollRow=(match,origin)=>btn('pay-jump-row',sourceLocation(match.row)+' 보기',
   'data-index="'+match.index+'" data-pay-jump-origin="'+esc(origin)+'"');
  const comparePayroll=(people=payrollResult.items,links=payrollResult?.links,paused=payrollResult?.pausedLinks)=>
   g.ClinicProPayroll.compare(payrollImport.rows,people,payrollSelection,links||[],paused||[]);
  function payrollOriginalCheck(row){
   if(!a.canImportPayroll)return row.needsReview?'<p class="pt-error">불러온 항목의 합계를 원본과 대조해주세요.</p>':'';
   const problem=g.ClinicProPayroll.importProblem(row);
   if(!problem)return '';
   const totals=g.ClinicProPayroll.importTotals(row);
   return '<div class="pt-error"><p>'+esc(sourceLocation(row))+' · '+esc(problem)+'</p>'+
    (totals.length?'<ul class="cpro-list">'+totals.map(({label,source,read,gap})=>'<li>'+esc(label)+' · 원본 '+
     (source===null?'표기 없음':money(source))+' · 항목 합계 '+money(read)+(gap===null?'':' · 차이 '+money(Math.abs(gap)))+'</li>').join('')+'</ul>':'')+'</div>';
  }
  function payrollEmployeeLabel({id,name,job,stage},sameName){
   return [name,job,stage,sameName?id.slice(-8):''].filter(Boolean).join(' · ');
  }
  function payrollLinkState(result,{number,sourceName}){
   const same=link=>link.number===number&&link.sourceName===sourceName;
   return {active:result?.links?.find(same),paused:result?.pausedLinks?.find(same)};
  }
  async function checkPayrollPause(match,month){
   const edit={month,open:true};
   payrollPauseEdits.set(match.row,edit);
   try{
    const result=await http('payroll?'+params({month}));
    if(result?.month!==month||!Number.isInteger(result.linkRevision))throw Error('선택한 시작 월의 연결을 확인하지 못했습니다.');
    const {active,paused}=payrollLinkState(result,match.accountantSource);
    const detail=paused?paused.pausedMonth+'부터 재사용 중지':active?'연결된 직원 '+active.personName:'확인된 연결 없음';
    Object.assign(edit,{revision:result.linkRevision,notice:month+'의 최신 상태 · '+detail});
   }catch(error){
    edit.notice=month+'의 최신 연결을 조회하지 못했습니다. 같은 화면에서 다시 조회해주세요.';
    throw error;
   }
  }
  function payrollLinkHTML(match){
   const {selected,row,duplicate,verified,rememberable,remembered,rememberedFrom,index,savedLink,pausedFrom,nameCorrection}=match;
   if(!a.canImportPayroll)return '';
   const disabled=pendingPayrollImport?' disabled':'',edit=payrollPauseEdits.get(row);
   const pause=savedLink||edit?'<details data-pay-pause-form="'+index+'" '+(edit?.open?'open':'')+'><summary>자동 연결 재사용 중지</summary>'+
    '<p>'+esc(savedLink?.personName||row.name)+' · 사원번호 '+esc(row.employeeNumber)+'</p>'+
    '<label>중지 시작 월<input type="month" data-pay-pause-month="'+index+'" value="'+esc(edit?.month??payrollMonth)+'"></label>'+
    '<p role="status" tabindex="-1" data-pay-pause-notice '+(edit?.notice?'':'hidden')+'>'+esc(edit?.notice||'')+'</p>'+
    '<div class="cpro-actions">'+btn('pay-check-pause','중지 시작 월 다시 조회','data-index="'+index+'"'+disabled)+
    btn('pay-pause-link','지정한 월부터 재사용 중지','data-index="'+index+'"'+(Number.isInteger(edit?.revision)?disabled:' disabled'))+'</div></details>':'';
   const stopped=pausedFrom?'<p>'+esc(pausedFrom)+'부터 자동 연결 재사용 중지 · 관리자 재확인 필요</p>':'';
   if(remembered)return stopped+'<p>관리자가 확인한 사원번호 연결'+(rememberedFrom?' · '+esc(rememberedFrom)+' 확인':'')+'</p>'+pause;
   if(!selected||duplicate)return stopped+pause;
   const canRemember=rememberable&&selected.stored!==false&&Number.isInteger(payrollResult.linkRevision);
   const identity='<p>원본 사원번호 '+esc(row.employeeNumber||'미표기')+' · 연결할 직원 '+esc(selected.name+(selected.job?' · '+selected.job:''))+'</p>';
   if(nameCorrection&&!canRemember)return stopped+identity+'<p>원본 사원번호와 저장된 인사카드를 확인한 뒤 연결을 다시 확인해주세요.</p>'+pause;
   if(pausedFrom&&!canRemember)return stopped+identity+pause;
   if(verified&&!canRemember)return stopped+'<p>이번 달 확인된 직원 연결</p>'+pause;
   return stopped+identity+(!verified&&!pausedFrom&&!nameCorrection?'<p>직원 후보를 확인하면 명세서 초안에 반영할 수 있습니다.</p>':'')+
    btn('pay-confirm-link',pausedFrom?'관리자 재확인 · 연결 다시 사용':nameCorrection?'정정된 직원 연결 확인 · 다음 달에도 사용':canRemember?'연결 확인 · 다음 달에도 사용':'이 직원 확인','data-index="'+index+'"'+disabled)+pause;
  }
  function payrollNameCorrectionHTML({link,person}){
   const otherHasName=name=>payrollResult.items.some(other=>other.id!==person.id&&other.name===name);
   const before=payrollEmployeeLabel({id:person.id,name:link.personName,job:person.job},otherHasName(link.personName));
   const current=payrollEmployeeLabel({id:person.id,name:person.name,job:person.job},otherHasName(person.name));
   return '<section aria-label="직원 이름 정정 비교"><p>이름이 정정되었습니다. 인사카드를 확인한 뒤 연결할 직원을 선택해주세요.</p>'+
    '<dl><dt>연결 확인 당시 직원</dt><dd>'+esc(before)+' · '+esc(link.confirmedMonth)+' 확인</dd>'+
    '<dt>현재 인사카드 이름</dt><dd>'+esc(current)+'</dd></dl></section>';
  }
  function payrollHeldLinkHTML({employee,month},source){
   const people=payrollResult.items;
   const {active,paused}=payrollLinkState(payrollResult,source);
   const card=active&&people.find(person=>person.id===active.personId);
   const confirmed=active?{id:active.personId,name:active.personName,job:card?.job}:null;
   const renamed=card&&card.name!==confirmed.name;
   const roster=confirmed?[...people,employee,confirmed]:[...people,employee];
   const label=person=>payrollEmployeeLabel({id:person.id,name:person.name,job:person.job},roster.some(other=>other.id!==person.id&&other.name===person.name));
   const latest=confirmed?label(confirmed)+' · '+active.confirmedMonth+' 확인':paused?paused.pausedMonth+'부터 재사용 중지':'확인된 연결 없음';
   return '<section aria-label="변경된 직원 연결 비교">'+
    '<p class="pt-error" role="status">직원 연결이 변경되어 이 행의 급여 반영을 보류했습니다.</p>'+
    '<dl><dt>이전 직원</dt><dd>'+esc(label(employee))+'</dd><dt>'+(renamed?'연결 확인 당시 직원':'최신 연결 직원')+'</dt><dd>'+esc(latest)+'</dd>'+
    (renamed?'<dt>현재 인사카드 이름</dt><dd>'+esc(label(card))+'</dd>':'')+
    '<dt>급여 적용 월</dt><dd>'+esc(month)+'</dd></dl></section>';
  }
  function payrollRowHTML(match,choices,linked,showSource=false){
   const {index,row,selected,duplicate,mismatch,nameCorrection,accountantSource}=match;
   const held=draftImports.get(index);
   const comparison=a.canImportPayroll&&(held?.row===row&&held.linkChanged?payrollHeldLinkHTML(held.linkChanged,accountantSource):
    nameCorrection?payrollNameCorrectionHTML(nameCorrection):'');
   const otherRows=id=>(linked.get(id)||[]).filter(item=>item.index!==index);
   const options=choices.map(p=>{
    const other=otherRows(p.id);
    const usage=other.length?' · '+sourceLocation(other[0].row)+'에 연결됨'+(other.length>1?' 외 '+(other.length-1)+'행':''):'';
    return '<option value="'+p.value+'"'+(selected?.id===p.id?' selected':'')+'>'+p.label+esc(usage)+'</option>';
   }).join('');
   return '<div class="cpro-card" data-pro-pay-result data-pay-source-row="'+index+'"><h3>'+esc(row.name)+'</h3>'+
    (payrollJump&&revealedPayrollRow===index?btn('pay-back-row','이전 위치로 돌아가기'):'')+
    (showSource?'<p>원본 '+(row.pageNumber?row.pageNumber+'쪽 · ':'')+'급여 행 '+row.rowNumber+
     (row.employeeNumber?' · 사원번호 '+esc(row.employeeNumber):'')+' · 지급합계 '+money(row.totals['지급합계']??row.earnings.reduce((sum,item)=>sum+item.amount,0))+'</p>':'')+
    (comparison||'')+'<label>CLINIC 직원<select data-pro="pay-match-'+index+'"><option value="">직원 선택</option>'+options+'</select></label>'+
    payrollLinkHTML(match)+payrollOriginalCheck(row)+
    (duplicate?'<p class="pt-error">같은 CLINIC 직원에 원본 행이 여러 개 연결돼 있습니다. 직원 선택을 확인해주세요.</p><div class="cpro-actions">'+
     otherRows(selected.id).map(other=>jumpToPayrollRow(other,'row:'+index)).join('')+'</div>':
     !selected?'<p>연결할 CLINIC 직원을 확인해주세요.</p>':'')+
    (!selected||duplicate?'':
     (selected.attendance?'<p>근태 '+(payrollResult.attendanceClosed?'마감 자료':'조회 자료')+' · 근무 '+selected.attendance.days+'일 · 승인된 연장 '+selected.attendance.overtime+'분 · 야간 '+selected.attendance.night+'분 · 휴일 '+selected.attendance.holiday+'분'+(selected.attendance.unreviewed?' · 미확인 '+selected.attendance.unreviewed+'건':'')+'</p>':'')+
     (selected.stage==='미작성'?'<p>선택한 달에 저장된 CLINIC 급여가 없습니다.</p>':mismatch.length?'<table><thead><tr><th scope="col">차이가 있는 항목</th><th scope="col">세무사 자료</th><th scope="col">CLINIC '+esc(selected.stage)+'</th></tr></thead><tbody>'+mismatch.map(x=>'<tr><th scope="row">'+esc(x.label)+'</th><td>'+money(x.accountant)+'</td><td>'+money(x.clinic)+'</td></tr>').join('')+'</tbody></table>':
      (row.needsReview||a.canImportPayroll&&g.ClinicProPayroll.importProblem(row))?'':'<p>불러온 금액이 CLINIC '+esc(selected.stage)+'과 일치합니다.</p>')+
     (a.openComparedPayroll&&(selected.stage==='미작성'||mismatch.length)?openPayButton(index,selected):''))+'</div>';
  }
  function reviewIssues(match){
   if(!match)return [{key:'unlinked',label:'원본 연결 없음'}];
   if(match.duplicate)return [{key:'duplicate',label:'중복 연결'}];
   if(match.selected.stage==='미작성')return [{key:'missing',label:'CLINIC 급여 미작성'}];
   return match.mismatch.map(item=>({key:item.kind+'|'+item.label,label:item.label,...item}));
  }
  function includePayrollIssues(previous,match){
   const observed=new Map(previous.map(issue=>[issue.key,issue]));
   for(const issue of reviewIssues(match))if(!observed.has(issue.key))observed.set(issue.key,issue);
   return [...observed.values()];
  }
  function rememberPayrollReview(personId,match){
   const row=match?.row??null,last=payrollReviews.get(personId);
   const before=last&&!last.changed&&g.ClinicProPayroll.samePayrollRow(last.row,row)?last.before:[];
   payrollReviews.delete(personId);
   payrollReviews.set(personId,{row,before:includePayrollIssues(before,match)});
  }
  function trackRefreshedPayrollIssues(items,links,paused){
   if(!payrollImport||!payrollReviews.size)return;
   const {matches,unlinked}=comparePayroll(items,links,paused);
   const singleLinks=new Map(matches.filter(match=>match.selected&&!match.duplicate).map(match=>[match.selected.id,match]));
   for(const [id,review] of payrollReviews){
    if(review.changed)continue;
    const match=singleLinks.get(id);
    if(!g.ClinicProPayroll.samePayrollRow(review.row,match?.row??null)||(!match&&!unlinked.some(person=>person.id===id)))continue;
    payrollReviews.set(id,{...review,before:includePayrollIssues(review.before,match)});
   }
  }
  function payrollReviewHTML(person,links,review){
   const match=links[0];
   const {before,row,changed}=review;
   const prefix='<div class="cpro-card" data-pay-review-person="'+esc(person.id)+'"><h3 data-pay-review-focus tabindex="-1">'+esc(person.name)+' · '+esc(payrollMonth)+' 재대조</h3>';
   if(changed||links.length>1||!g.ClinicProPayroll.samePayrollRow(row,match?.row??null)){
    return prefix+'<p>원본 또는 직원 연결이 바뀌었습니다. 현재 연결을 다시 확인해주세요.</p><div class="cpro-actions">'+
     links.map(item=>jumpToPayrollRow(item,'review:'+person.id)).join('')+
     (links.length===1?btn('pay-review-link','현재 연결로 재대조','data-person="'+esc(person.id)+'"'):'')+'</div></div>';
   }
   const remaining=reviewIssues(match);
   const resolved=before.filter(prior=>!remaining.some(item=>item.key===prior.key)&&(match?.selected.stage!=='미작성'||prior.key==='missing'));
   const list=items=>items.length?'<ul class="cpro-list">'+items.map(item=>'<li>'+esc(item.label)+
    (item.kind?' · 세무사 '+money(item.accountant)+' / CLINIC '+money(item.clinic):'')+'</li>').join('')+'</ul>':'';
   return prefix+
    '<p>저장된 급여 기준으로 비교했습니다. 저장 전 입력은 급여 화면에 남아 있습니다.</p>'+
    '<div class="cpro-grid"><div><h4>해결된 차이 '+resolved.length+'건</h4>'+list(resolved.map(({label})=>({label})))+
    '</div><div><h4>남은 차이 '+remaining.length+'건</h4>'+list(remaining)+'</div></div></div>';
  }
  function payrollSourceMonthConfirmed(){
   return !!payrollImport&&(payrollImport.periods[0]===payrollMonth||payrollImport.confirmedMonth===payrollMonth);
  }
  function draftImportResult(match){
   const result=draftImports.get(match.index);
   return result?.row===match.row&&result.id===match.selected?.id?result:null;
  }
  function keepDraftChoices(prior,differences){
   const oldChoices=new Map((prior?.differences||[]).filter(change=>prior.selected?.has(change.key)).map(change=>[change.key,JSON.stringify(change)]));
   return new Set(differences.filter(change=>oldChoices.get(change.key)===JSON.stringify(change)).map(change=>change.key));
  }
  function payrollDraftImportsHTML(matches){
   if(!a.canImportPayroll)return '';
   if(!payrollSourceMonthConfirmed())return '<section class="cpro-card"><h3>대상 월 확인</h3><p>원본에서 귀속 연월을 확정할 수 없습니다. '+esc(payrollMonth)+' 급여 자료가 맞는지 확인해주세요.</p>'+
    btn('pay-confirm-import-month',payrollMonth+' 자료로 확인하고 초안 채우기')+'</section>';
   const rows=matches.filter(match=>!match.duplicate&&match.verified).map(match=>{
    const result=draftImportResult(match),problem=g.ClinicProPayroll.importProblem(match.row);
    const heading='<h4>'+esc(match.selected.name)+' · 원본 '+esc(match.row.rowNumber||match.index+1)+'행</h4>';
    if(problem)return '';
    if(result?.message&&!result.differences)return '<div class="cpro-card">'+heading+'<p>'+esc(result.message)+'</p>'+
     (result.retry?btn('pay-retry-draft','이 직원 초안 다시 확인','data-index="'+match.index+'"'):'')+'</div>';
    if(!result?.differences)return '';
    return '<div class="cpro-card" data-pay-import-review="'+match.index+'">'+heading+
     (result.message?'<p class="pt-error" role="alert">'+esc(result.message)+'</p>':'')+
     '<p>기존 초안과 다른 항목입니다. 반영할 항목을 선택해주세요. 원본에 없는 금액을 선택하면 해당 초안 항목이 빠집니다.</p><ul class="cpro-list">'+
     result.differences.map(change=>'<li><label><input type="checkbox" data-pay-import-choice value="'+esc(change.key)+'" '+(result.selected?.has(change.key)?'checked':'')+'> '+
      (change.kind==='earnings'?'지급':'공제')+' · '+esc(change.name)+' · 기존 '+(change.current===null?'없음':money(change.current))+
      ' · 원본 '+(change.incoming===null?'없음':money(change.incoming))+'</label></li>').join('')+'</ul>'+
     btn('pay-apply-draft-selection','선택한 항목 초안에 반영','data-index="'+match.index+'"'+(result.selected?.size?'':' disabled'))+'</div>';
   }).join('');
   return '<section class="cpro-card" aria-label="명세서 초안 반영"><h3>명세서 초안 반영</h3><p>직원과 합계가 맞으면 새 초안을 채웁니다. 저장된 초안은 차이를 확인해 선택한 항목만 반영합니다. 지급일과 최종 확인은 월별 급여 화면에서 처리하세요.</p>'+
    btn('pay-fill-drafts','확인된 직원 초안 다시 확인')+rows+'</section>';
  }
  function payrollResultsHTML(){
   const people=payrollResult.items;
   const {matches,unlinked}=comparePayroll(people);
   const nameCounts=new Map();
   for(const {name} of people)nameCounts.set(name,(nameCounts.get(name)||0)+1);
   const choices=people.map(p=>({id:p.id,value:esc(p.id),label:esc(payrollEmployeeLabel(p,nameCounts.get(p.name)>1))}));
   const linked=new Map();
   for(const match of matches){
    if(!match.selected)continue;
    if(!linked.has(match.selected.id))linked.set(match.selected.id,[]);
    linked.get(match.selected.id).push(match);
   }
   const linkedRows=matches.filter(match=>match.selected&&(!a.canImportPayroll||match.verified));
   const personById=new Map(people.map(person=>[person.id,person]));
   const reviews=[...payrollReviews].reverse().flatMap(([id,review])=>{
    const person=personById.get(id);
    return person?[payrollReviewHTML(person,linked.get(id)||[],review)]:[];
   });
   const needsAttention=match=>match.duplicate||!match.selected||match.selected.stage==='미작성'||match.mismatch.length||match.row.needsReview||
    a.canImportPayroll&&(!match.verified||g.ClinicProPayroll.importProblem(match.row));
   const duplicates=matches.filter(match=>match.duplicate);
   const attention=matches.filter(match=>!match.duplicate&&needsAttention(match)),matched=matches.filter(match=>!needsAttention(match));
   const counts=[
    ['금액 차이',matches.filter(match=>match.mismatch.length).length],
    ['중복 연결',matches.filter(match=>match.duplicate).length],
    ['직원 연결 필요',matches.filter(match=>!match.selected||a.canImportPayroll&&!match.verified).length],
    ['원본 확인 필요',matches.filter(match=>a.canImportPayroll?g.ClinicProPayroll.importProblem(match.row):match.row.needsReview).length],
    ['CLINIC 급여 미작성',matches.filter(match=>!match.duplicate&&match.selected?.stage==='미작성').length],
    ['원본 연결 없음',unlinked.length],
    ['일치',matched.length]
   ];
   const draftCounts=a.canImportPayroll?[
    ['반영 완료',matches.filter(match=>draftImportResult(match)?.applied).length],
    ['금액 확인 필요',matches.filter(match=>match.verified&&!match.duplicate&&(draftImportResult(match)?.differences?.length||g.ClinicProPayroll.importProblem(match.row))).length],
    ['직원 확인 필요',matches.filter(match=>!match.verified||match.duplicate).length]
   ]:[];
   const progress=draftCounts.length?'<div class="cpro-card" data-pay-draft-progress><h3 tabindex="-1" data-pay-result-focus>명세서 초안 진행</h3><ul class="cpro-pay-counts">'+
    draftCounts.map(([label,count])=>'<li>'+label+' <strong>'+count+'</strong>건</li>').join('')+'</ul></div>':'';
   return '<section data-pro-pay-result aria-label="급여대장 대조 결과">'+progress+(reviews.length?'<section aria-label="수정 후 재대조">'+reviews.join('')+'</section>':'')+
    payrollDraftImportsHTML(matches)+'<div class="cpro-card"><h3>대조 결과</h3><ul class="cpro-pay-counts">'+counts.map(([label,count])=>'<li>'+label+' <strong>'+count+'</strong>건</li>').join('')+'</ul>'+
    (linkedRows.length?'<details data-pay-linked-rows '+(showLinkedPayrollRows?'open':'')+'><summary>이미 연결된 원본 행</summary><ul class="cpro-list">'+linkedRows.map(match=>'<li>'+
      esc(match.selected.name)+' '+jumpToPayrollRow(match,'directory')+'</li>').join('')+'</ul></details>':'')+'</div>'+
    (duplicates.length?'<section class="cpro-card" aria-label="중복 연결 정리"><h3>중복 연결 정리</h3>'+
     duplicates.map(match=>payrollRowHTML(match,choices,linked,true)).join('')+'</section>':'')+
    attention.map(match=>payrollRowHTML(match,choices,linked,!match.selected)).join('')+
    (unlinked.length?'<div class="cpro-card"><h3>연결된 원본 행이 없는 CLINIC 급여</h3><ul class="cpro-list">'+unlinked.map((p,i)=>'<li>'+esc(p.name)+' · '+esc(p.stage)+
     (a.openComparedPayroll?' '+openPayButton(-i-1,p):'')+'</li>').join('')+'</ul></div>':'')+
    (matched.length?'<div class="cpro-card">'+btn('pay-toggle-matches',showPayrollMatches?'일치 항목 접기':'일치 항목 보기 ('+matched.length+'건)','aria-expanded="'+showPayrollMatches+'" aria-controls="cpro-pay-matches"')+
     '<div id="cpro-pay-matches"'+(showPayrollMatches?'':' hidden')+'>'+(showPayrollMatches?matched.map(match=>payrollRowHTML(match,choices,linked)).join(''):'')+'</div>'+
     (showPayrollMatches?'':matched.filter(match=>match.index===revealedPayrollRow).map(match=>payrollRowHTML(match,choices,linked)).join(''))+'</div>':'')+'</section>';
  }
  function payrollHTML(){
   const areCurrent=payrollResult?.month===payrollMonth&&!payrollChanged;
   const period=payrollImport?.periods[0];
   return '<div class="cpro-card">'+input('급여 대상 월','pay-month',payrollMonth,'type="month"')+
    btn('pay-list',payrollRetry?'CLINIC 급여 조회 다시 시도':areCurrent?'CLINIC 급여 새로고침':'CLINIC 급여 조회',pendingPayrollImport&&!payrollImport?'disabled':'')+
    '<label>세무사 급여대장 PDF·CSV<input type="file" accept=".pdf,.csv,.tsv,.txt,application/pdf,text/csv" data-pro="pay-file"></label>'+
    textarea('또는 성명 열이 있는 표 붙여넣기','pay-text',compareText,140000)+btn('pay-parse','붙여넣은 표 불러오기')+
    '<p>파일은 이 화면에서 읽습니다. 확인된 지급·공제 항목은 선택한 월의 직원별 명세서 초안에 반영합니다.</p>'+
    (payrollImport?'<p>불러온 자료 '+esc(payrollImport.source)+' · '+payrollImport.rows.length+'명 '+btn('pay-clear','불러온 자료 지우기')+'</p>'+
     (period?'<p>원본 대상 월 '+esc(payrollPeriodLabel(period))+'</p>':'<p>원본에 표시된 대상 월을 확인할 수 없어 선택한 월로 대조합니다.</p>')+
     (payrollImport.retained?'<p>이전에 확인한 직원 연결 '+payrollImport.retained+'건을 유지했습니다.</p>':''):'')+
    (previousPayrollImport?'<div class="cpro-actions">'+btn('pay-restore','이전 자료로 되돌리기')+' <span>'+esc(previousPayrollImport.imported.source)+'</span></div>':'')+
    pendingPayrollHTML()+
    (areCurrent?'<p>'+esc(payrollMonth)+' CLINIC 급여 '+payrollResult.items.length+'명 조회 완료</p>':'')+'</div>'+
    (areCurrent&&payrollImport?payrollResultsHTML():'');
  }
  function draw(){
   if(!isCurrent())return;
   root.innerHTML=page(labels[tab],!access?btn('reload','이용 권한 다시 확인'):
    tab==='estimate'&&access.estimates?estimateHTML():tab==='visitdraft'&&access.notes?noteHTML():tab==='paycompare'&&access.payroll?payrollHTML():
    '<p>현재 요금제 또는 직원 권한으로 이용할 수 없습니다.</p>');
   if(tab==='estimate')updateEstimateTotal();
   const structured=root.querySelector('[data-pro-note-structured]');
   if(structured)structured.ontoggle=()=>{
    if(structured.isConnected)currentNote().structuredOpen=structured.open;
   };
   const reviewed=root.querySelector('[data-note-compare-mode="reviewed"]');
   if(reviewed)reviewed.ontoggle=()=>{if(reviewed.isConnected)currentNote().reviewedComparisonOpen=reviewed.open;};
   const history=root.querySelector('[data-pro-note-history]');
   if(history)history.ontoggle=()=>{if(history.isConnected)currentNote().historyOpen=history.open;};
   const linkedRows=root.querySelector('[data-pay-linked-rows]');
   if(linkedRows)linkedRows.ontoggle=()=>{if(linkedRows.isConnected)showLinkedPayrollRows=linkedRows.open;};
   for(const form of root.querySelectorAll('[data-pay-pause-form]')){
    const row=payrollImport?.rows[Number(form.dataset.payPauseForm)];
    form.ontoggle=()=>{
     if(!form.isConnected||!row)return;
     const edit=payrollPauseEdits.get(row);
     if(edit)edit.open=form.open;
     else if(form.open&&!busy&&!pendingPayrollImport){
      const match=comparePayroll().matches[Number(form.dataset.payPauseForm)];
      if(match)void run(()=>checkPayrollPause(match,payrollMonth),null,{pending:'중지 시작 월의 연결을 조회하고 있습니다.'});
     }
    };
   }
  }
  async function run(action,after,options={}){
   if(!isCurrent()||busy)return;
   const runId=++ticket;
   const fieldset=root.querySelector('[data-pro-work]');
   busy=true;if(fieldset)fieldset.disabled=true;
   status(options.pending||'처리 중입니다…');
   try{
    const result=await action();
    if(isCurrent()&&runId===ticket){await after?.(result);status(options.success||'');}
   }catch(e){
    if(isCurrent()&&runId===ticket){
     if([401,403].includes(Number(e.status||e.statusCode))){
      access=null;payrollResult=null;draftImports.clear();if(payrollImport)delete payrollImport.confirmedMonth;quote=null;quotes=[];sources=[];
      quoteListRequest++;quoteListState='idle';cursor=null;
     }
     status(e.message||'처리하지 못했습니다. 같은 화면에서 다시 시도해주세요.',true);
    }
   }finally{
    if(runId===ticket){busy=false;draw();}
   }
  }
  async function open(month,{returning=false}={}){
   active=true;
   if(tab==='paycompare'&&month){selectPayrollMonth(month);access=null;}
   const loaded=await run(()=>http('access'),async result=>{
    access=result;
    const context=a.patient?.();
    if(tab==='visitdraft'&&result.notes){
     const id=patient?.id||lastNotePatient()||context?.id;
     if(!patient&&id&&id===context?.id)patient=context;
     if(id)await loadNoteWorkspace(id);
    }else if(!patient&&tab!=='paycompare'&&context?.id)patient=context;
    if(tab==='estimate'&&result.manageRates&&!rates)rates=await http('rates');
    if(tab==='paycompare'&&result.payroll&&payrollImport)await loadPayrollImport();
   });
   if(tab==='estimate'&&quoteListState==='idle')void loadQuoteListData();
   if(returning&&isCurrent())(root.querySelector('[data-pay-review-focus]')||root.querySelector('[data-pro-action="pay-list"],[data-pro-action="reload"]'))?.focus();
   return loaded;
  }
  function paintQuoteList(){
   const index=root.querySelector('[data-pro-quote-index]');
   if(index)index.innerHTML=quoteListHTML(index.dataset.proQuoteIndex==='list');
  }
  async function loadQuoteListData(more=false,{reload=false}={}){
   if(!isCurrent()||!access?.estimates||!patient?.id||quoteListState==='loading')return;
   const patientId=patient.id,request=++quoteListRequest;
   const current=()=>isCurrent()&&patient?.id===patientId&&request===quoteListRequest;
   const editor=reload&&quoteMode==='issue'?root.querySelector('[data-pro-estimate-editor]'):null;
   const restoreField=editor?.contains(lastEstimateField)?lastEstimateField:editor?.querySelector('[data-pro="title"]');
   quoteListReloaded=false;
   quoteListState='loading';paintQuoteList();
   try{
    const result=await http('estimates?'+params({patientId,...(more&&cursor?{after:cursor}:{})}));
    if(!current())return;
    quotes=more?[...quotes,...result.items]:result.items;cursor=result.after;quoteListState='ready';quoteListReloaded=reload;
   }catch(error){
    if(!current())return;
    if([401,403].includes(Number(error.status||error.statusCode))){
     access=null;quotes=[];cursor=null;quoteListState='idle';
     status('견적을 조회할 권한을 다시 확인해주세요.',true);draw();return;
    }
    quoteListState='error';
   }
   if(!current())return;
   paintQuoteList();
   if(restoreField?.isConnected&&root.ownerDocument.activeElement===root.ownerDocument.body){
    restoreField.focus();
   }
  }
  function changePatient(result){
   if(patient?.id!==result.id){
    recognizer?.abort();recognizer=null;cancelNoteDictation(true);query='';results=[];sources=[];showSources=false;
    quoteListRequest++;quoteListState='idle';quotes=[];quote=null;cursor=null;caseOptions=[];quoteMode='list';estimateDraft=null;estimateIdempotency=null;
   }
   patient=result;
  }
  function registerPatient(guardian,{resume=false}={}){
   if(!canRegisterPatient()||!registeringPatient)return;
   let selected=null,savedGuardian=null,missingGuardian=false,retryGuardian=false;
   void run(async()=>{
    try{return await g.crmRegisterPatient(guardian,{resume});}
    catch(error){
     if(!resume)throw error;
     const code=Number(error.status||error.statusCode||0);
     if(code===404){missingGuardian=true;return null;}
     if(!code||code===408||code===429||code>=500){
      retryGuardian=true;
      throw Error('저장한 보호자 정보를 불러오지 못했습니다. 같은 보호자로 다시 시도할 수 있습니다.');
     }
     throw error;
    }
   },result=>{
    if(missingGuardian){
     if(resumeGuardian?.id===guardian.id)resumeGuardian=null;
     registrationQuery=guardian.name||'';
     registrationGuardians=[];
     return;
    }
    if(result?.resumeGuardian?.id){resumeGuardian=savedGuardian=result.resumeGuardian;return;}
    if(!result?.id)return;
    selected=result;registeringPatient=false;registrationGuardians=[];
    if(resumeGuardian?.id===result.guardianId)resumeGuardian=null;
    changePatient(result);
    if(tab==='estimate'&&result.created)startQuote('issue');
   }).then(()=>{
    if(!isCurrent())return;
    if(selected?.id&&tab==='visitdraft')void startNoteLoad(selected.id);
    if(missingGuardian){
     status('저장한 보호자를 찾을 수 없습니다. 보호자를 다시 검색해주세요.',true);
     root.querySelector('[data-pro="registration-query"]')?.focus();return;
    }
    if(retryGuardian)root.querySelector('[data-pro-action="register-resume"]')?.focus();
    if(problem)return;
    if(savedGuardian){
     status('보호자를 저장했습니다. 이 보호자로 환자 등록을 이어서 할 수 있습니다.');
     root.querySelector('[data-pro-action="register-resume"]')?.focus();return;
    }
    if(!selected)return;
    status(selected.created?'환자를 등록하고 선택했습니다.':'기존 환자를 선택했습니다.');
    const firstField=tab==='estimate'?(selected.created?'[data-pro="title"]':'[data-pro-action="new-quote"]'):'[data-pro="note-subjective"]';
    root.querySelector(firstField)?.focus();
    if(tab==='estimate')void loadQuoteListData();
   });
  }
  function startQuote(mode){
   if(!patient)return;
   const latest=quote?.versions.at(-1);
   quoteMode=mode;estimateIdempotency=null;
   estimateDraft=mode==='confirm'?{confirmed:false,checkedOn:date(),method:'대면',evidence:''}:
    {title:latest?.title||'',note:mode==='reconcile'?'':latest?.note||'',reason:'',caseId:'',
     lines:latest?latest.lines.map(({name,quantity,unitPrice})=>({name,quantity,unitPrice})):[blankLine()]};
   draw();
  }
  function changedQuote(){
   if(!quote)return !!(estimateDraft?.title||estimateDraft?.note||estimateDraft?.lines.some(x=>x.name||x.unitPrice!==''));
   if(quoteMode==='confirm')return !!(estimateDraft?.confirmed||estimateDraft?.evidence);
   if(quoteMode==='reconcile')return !!estimateDraft?.note||JSON.stringify(estimateDraft?.lines)!==JSON.stringify(quote.versions.at(-1).lines.map(({name,quantity,unitPrice})=>({name,quantity,unitPrice})));
   const latest=quote.versions.at(-1);
   return quoteMode==='revise'&&(estimateDraft.reason||estimateDraft.title!==latest.title||estimateDraft.note!==latest.note||
    JSON.stringify(estimateDraft.lines)!==JSON.stringify(latest.lines.map(({name,quantity,unitPrice})=>({name,quantity,unitPrice}))));
  }
  function startSave(){
   let payload;
   return run(async()=>{
    const d=estimateDraft;
    const lines=d.lines?.map(row=>{
     if(!row.name.trim()||row.quantity===''||row.unitPrice==='')throw Error('각 항목의 이름·수량·단가를 입력해주세요.');
     return {...row,quantity:Number(row.quantity),unitPrice:Number(row.unitPrice)};
    });
    const version=quote?.versions.at(-1).version;
    payload={...d,...(lines?{lines}:{}),action:quoteMode,patientId:patient.id,revision:quote?.revision||0,version};
    const signature=JSON.stringify(payload);
    if(estimateIdempotency?.signature!==signature)
     estimateIdempotency={signature,id:quote?.id||estimateIdempotency?.id||await estimateId(patient.id),requestKey:crypto.randomUUID()};
    return send('estimates',{...payload,id:estimateIdempotency.id,requestKey:estimateIdempotency.requestKey});
   },result=>{quote=result;quoteMode='view';estimateDraft=null;estimateIdempotency=null;quoteListRequest++;quoteListState='idle';},{success:'견적 이력에 저장했습니다.'});
  }
  function localDraft(d){
   const {freeText,...structured}=d.note;
   d.output={...structured,guardian:[structured.assessment,structured.plan].filter(Boolean).join('\n\n')};
   if(freeText.trim())d.output.freeText=freeText;
   d.approved=false;d.outputSourceChangedAt=null;d.outputSourceReviewed=false;markNoteDirty(d);draw();
  }
  function updateNoteInput(d,key,value){
   if(d.note[key]===value)return;
   d.note[key]=value;markNoteSourceChanged(d);
   root.querySelector('[data-pro-ai-preview]')?.remove();
   for(const name of ['copy-chart','copy-guardian','print-guardian'])root.querySelector('[data-pro-action="'+name+'"]')?.setAttribute('disabled','');
   const approval=root.querySelector('[data-pro="note-approved"]');if(approval)approval.checked=false;
   const count=root.querySelector('[data-pro-structured-count]');if(count)count.textContent=structuredNoteCount(d);
   markNoteDirty(d);
  }
  function printGuardian(text){
   const profile=a.hospital?.()||{};
   const name=String(profile.name||'').trim()||a.clinicName?.()||'우리 병원';
   const phone=String(profile.phone||'').trim();
   const address=String(profile.address||'').trim();
   const logo=String(profile.logo||'');
   const uploadedImage=/^data:image\/(?:png|jpe?g|webp|gif|bmp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/]+={0,2}$/i.test(logo);
   const clinicHeader='<header class="visit-print-clinic">'+(uploadedImage?'<img class="visit-print-logo" src="'+esc(logo)+'" alt="">':'')+
    '<div><strong>'+esc(name)+'</strong>'+(phone?'<div>전화 '+esc(phone)+'</div>':'')+(address?'<div>'+esc(address)+'</div>':'')+'</div></header>';
   print('보호자 진료 안내','<article class="visit-print">'+clinicHeader+
    '<h1>보호자 진료 안내</h1><p class="visit-print-patient"><strong>환자</strong> '+esc(patient.name)+'</p>'+
    '<div class="visit-print-body">'+esc(text)+'</div></article>');
  }
  function print(title,markup){
   const preview=g.open('about:blank','_blank');
   if(!preview){status('인쇄 창을 열 수 없습니다. 이 페이지의 팝업을 허용해주세요.',true);return;}
   preview.opener=null;
   const doc=preview.document;
   doc.open();doc.write('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+'</title>'+
    '<style>body{font:15px/1.6 system-ui,sans-serif;margin:36px;color:#153635}h1{font-size:25px}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{border-bottom:1px solid #adcbc3;padding:8px;text-align:left}thead{background:#e5f2ee}tr{break-inside:avoid}p{white-space:pre-wrap;overflow-wrap:anywhere}'+
    '.visit-print{max-width:720px;margin:0 auto}.visit-print-clinic{display:flex;align-items:center;flex-wrap:wrap;gap:14px;border-bottom:1px solid #b4ccc5;padding-bottom:16px;margin-bottom:24px;break-inside:avoid;break-after:avoid}'+
    '.visit-print-clinic strong{font-size:19px}.visit-print-clinic div{overflow-wrap:anywhere}.visit-print-clinic>div>div{font-size:13px}.visit-print-logo{max-width:112px;max-height:60px;object-fit:contain}'+
    '.visit-print h1,.visit-print-patient{break-after:avoid}.visit-print h1{margin:0 0 10px}.visit-print-patient{margin:0 0 18px}.visit-print-body{white-space:pre-wrap;overflow-wrap:anywhere}'+
    'body:has(.visit-print)>button{display:block;margin:22px auto 0;padding:8px 14px}'+
    '@media screen and (max-width:600px){body:has(.visit-print){margin:20px}}@media print{button,body:has(.visit-print)>button{display:none}}</style><main>'+
    markup+'</main><button type="button">인쇄·PDF</button></html>');doc.close();
   const button=doc.querySelector('button');
   button.onclick=()=>preview.print();
   const logo=doc.querySelector('.visit-print-logo');
   if(logo){
    button.disabled=true;
    void logo.decode().catch(()=>logo.remove()).finally(()=>{button.disabled=false;});
   }
  }
  function clearCloudVoice(){
   const current=cloudVoice;
   if(!current)return;
   cloudVoice=null;
   current.draft.cloudVoiceStatus=null;
   current.controller?.abort();
   current.recorder?.cancel();
   if(current.audioUrl)g.URL.revokeObjectURL(current.audioUrl);
  }
  function currentCloudVoice(current){return isCurrent()&&cloudVoice===current&&currentNote()===current.draft;}
  function showCloudVoiceStatus(draft,text,error=false){
   draft.cloudVoiceStatus={text,error};
   draw();
   if(error)root.querySelector('#clinic-note-ai-voice-status')?.focus();
  }
  async function startCloudVoice(){
   const draft=currentNote();
   if(!draft||voiceDisabled(draft)||!access?.aiNotes)return;
   if(!g.ClinicNoteDictation?.canRecordUpload()){
    showCloudVoiceStatus(draft,'이 브라우저에서는 AI 음성 입력을 녹음할 수 없습니다. 기기 내 입력을 이용해주세요.',true);return;
   }
   const current={draft,phase:'checking',controller:new AbortController()};
   cloudVoice=current;
   showCloudVoiceStatus(draft,'병원의 음성 전송 조건을 확인하고 있습니다.');
   try{
    const policy=await http('notes/voice',{signal:current.controller.signal});
    if(!currentCloudVoice(current))return;
    if(!policy.available)throw Error(policy.reason||'이 병원에서는 AI 음성 입력을 사용할 수 없습니다.');
    current.digest=policy.publicationDigest;
    current.recorder=g.ClinicNoteDictation.createUploadRecorder({
     phaseChanged:phase=>{
      if(!currentCloudVoice(current)||phase==='idle')return;
      current.phase=phase;
      showCloudVoiceStatus(draft,{permission:'마이크 권한을 확인하고 있습니다.',recording:'녹음 중 · 녹음이 끝나면 확인 화면을 열어주세요.',finishing:'녹음을 마무리하고 있습니다.'}[phase]);
     },
     captured:(clip,interrupted)=>{
      if(!currentCloudVoice(current))return;
      current.clip=clip;current.audioUrl=g.URL.createObjectURL(clip);current.phase='review';
      showCloudVoiceStatus(draft,interrupted?'녹음이 중간에 종료되었습니다. 녹음한 부분을 확인해주세요.':'');
      root.querySelector('[data-pro="cloud-voice-reviewed"]')?.focus();
     },
     failed:message=>{
      if(!currentCloudVoice(current))return;
      clearCloudVoice();showCloudVoiceStatus(draft,message,true);
     }
    });
    await current.recorder.start();
   }catch(e){
    if(!currentCloudVoice(current))return;
    clearCloudVoice();showCloudVoiceStatus(draft,e instanceof TypeError?'음성 사용 조건을 불러오지 못했습니다. 다시 눌러 확인해주세요.':e.message,true);
   }
  }
  async function sendCloudVoice(){
   const current=cloudVoice;
   if(!current||current.phase!=='review'||!current.reviewed)return;
   const controller=current.controller=new AbortController();
   current.phase='uploading';current.error='';
   draw();
   const deadline=g.setTimeout(()=>controller.abort(),80000);
   try{
    const r=await http('notes/voice?'+params({confirmed:current.digest}),{
     method:'POST',body:current.clip,headers:{'Content-Type':current.clip.type},signal:controller.signal
    });
    if(!currentCloudVoice(current))return;
    if(!r.text?.trim())throw Error('변환한 문장을 받지 못했습니다.');
    const {draft}=current;
    clearCloudVoice();draft.voicePreview={key:'freeText',text:r.text,ai:true};
    status('변환한 문장을 확인한 뒤 진료 내용에 추가해주세요.');draw();
    root.querySelector('[data-pro="voice-preview"]')?.focus();
   }catch(e){
    if(!currentCloudVoice(current))return;
    current.phase='review';
    current.error=controller.signal.aborted?'AI 음성 변환 시간이 초과됐습니다. 이 녹음으로 다시 시도할 수 있습니다.':e.message;
    if(e.status===409){
     current.reviewed=false;
     try{
      const policy=await http('notes/voice',{signal:controller.signal});
      if(!currentCloudVoice(current))return;
      if(policy.available)current.digest=policy.publicationDigest;
      else current.error=policy.reason||current.error;
     }catch{}
    }
    if(currentCloudVoice(current))draw();
   }finally{g.clearTimeout(deadline);}
  }
  function cancelNoteDictation(releaseModel=false){
   clearCloudVoice();dictationTarget=null;
   dictation?.cancel({releaseModel});
  }
  function noteVoicePageHide(){
   const interrupted=Boolean(cloudVoice||dictation&&dictation.phase!=='idle');
   cancelNoteDictation(true);
   if(interrupted&&isCurrent()){status('화면을 벗어나 음성 입력을 종료했습니다.');draw();}
  }
  function noteVoiceHidden(){
   if(!document.hidden)return;
   if(cloudVoice?.phase==='recording')cloudVoice.recorder.stop({interrupted:true});
   else if(cloudVoice?.phase==='permission'||cloudVoice?.phase==='checking')noteVoicePageHide();
   else if(dictation?.phase==='recording')dictation.stop({interrupted:true});
   else if(dictation?.phase==='permission')noteVoicePageHide();
  }
  if(tab==='visitdraft'){
   document.addEventListener('visibilitychange',noteVoiceHidden);
   g.addEventListener('pagehide',noteVoicePageHide);
  }
  function recordNoteVoice(d,key){
   if(!g.ClinicNoteDictation?.canRecord()){
    status('이 브라우저에서는 앱에서 녹음할 수 없습니다. 진료 내용 칸에서 키보드 마이크를 사용할 수 있습니다.',true);return;
   }
   if(voiceActive()||d.voicePreview)return;
   dictationTarget={draft:d,key};
   const targetCurrent=()=>isCurrent()&&dictationTarget?.draft===currentNote();
   dictation||=g.ClinicNoteDictation.create({
    phaseChanged:phase=>{
     if(!targetCurrent())return;
     const messages={permission:'마이크 권한을 확인하고 있습니다.',
      recording:'녹음 중 · 끝났으면 녹음 끝내기를 눌러주세요. 첫 변환에는 약 65MB의 파일을 내려받을 수 있습니다.',
      converting:'녹음한 음성을 기기에서 글로 바꾸는 중입니다.',idle:''};
     status(messages[phase]);draw();
    },
    progress:message=>{if(targetCurrent())status(message);},
    finished:(text,{missed,interrupted}={})=>{
     if(!targetCurrent())return;
     const {draft,key}=dictationTarget;dictationTarget=null;draft.voicePreview={key,text,missed,interrupted};
     status('변환한 문장을 확인한 뒤 진료 내용에 추가해주세요.');draw();
     root.querySelector('[data-pro="voice-preview"]')?.focus();
    },
    failed:message=>{if(targetCurrent()){dictationTarget=null;status(message,true);draw();}}
   });
   void dictation.start();
  }
  async function voice(key){
   const Speech=g.SpeechRecognition||g.webkitSpeechRecognition;
   const d=currentNote();
   const nativeAvailable=Speech&&'processLocally' in Speech.prototype&&typeof Speech.available==='function';
   if(!nativeAvailable||g.ClinicNoteDictation?.prefersRecorder()){recordNoteVoice(d,key);return;}
   if(voiceActive()||d.voicePreview)return;
   try{
    const settings={langs:['ko-KR'],processLocally:true},state=await Speech.available(settings);
    if(!isCurrent()||currentNote()!==d)return;
    if(state!=='available'){
     if(!['downloadable','downloading'].includes(state)||typeof Speech.install!=='function')throw Error('기기 내 한국어 음성 입력을 사용할 수 없습니다.');
     if(!g.confirm('기기 내 음성 입력용 한국어 언어팩을 설치할까요?'))return;
     if(!await Speech.install(settings)||!isCurrent()||currentNote()!==d)return;
    }
    const rec=new Speech();recognizer=rec;rec.lang='ko-KR';rec.processLocally=true;rec.continuous=true;
    rec.onresult=e=>{
     if(!isCurrent()||currentNote()!==d)return;
     const spoken=Array.from(e.results).slice(e.resultIndex).filter(r=>r.isFinal).map(r=>r[0].transcript.trim()).join(' ');
     if(!spoken)return;
     const value=[d.note[key],spoken].filter(Boolean).join(' ').slice(0,key==='freeText'?freeTextLimit:3500);
     updateNoteInput(d,key,value);
     const field=root.querySelector('[data-pro="note-'+key+'"]');if(field)field.value=value;
    };
    rec.onerror=()=>{if(isCurrent())status('음성 입력을 완료하지 못했습니다. 마이크 권한을 확인하거나 직접 입력해주세요.',true);};
    rec.onend=()=>{recognizer=null;if(isCurrent())draw();};
    rec.start();status('기기에서 음성을 글로 바꾸는 중입니다.');draw();
   }catch(e){recognizer=null;if(isCurrent())status(e.message||'기기 내 음성 입력을 사용할 수 없습니다.',true);}
  }
  root.oninput=e=>{
   if(!isCurrent())return;
   const pauseRow=e.target.dataset.payPauseMonth;
   if(pauseRow!==undefined){
    const row=payrollImport?.rows[Number(pauseRow)],edit=row&&payrollPauseEdits.get(row);
    if(row&&edit?.month!==e.target.value){
     payrollPauseEdits.set(row,{month:e.target.value,open:true});
     const form=e.target.closest('details');
     form.querySelector('[data-pro-action="pay-pause-link"]').disabled=true;
     form.querySelector('[data-pay-pause-notice]').hidden=true;
    }
    return;
   }
   const addition=e.target.dataset.intakeAddendum;
   if(addition){
    const d=currentNote(),section=e.target.closest('[data-note-addenda]');
    if(e.target.checked)d.intakeSelections.add(addition);else d.intakeSelections.delete(addition);
    d.openIntakeId=d.intakes.find(item=>item.addenda?.some(answer=>answer.id===addition))?.id||d.openIntakeId;
    section.querySelector('[data-pro-action="note-add-intake-addenda"]').disabled=!section.querySelector('input:checked');
    return;
   }
   const field=e.target.dataset.pro;if(!field)return;
   const value=e.target.type==='checkbox'?e.target.checked:e.target.value;
   if(field==='query'){query=value;return;}
   if(field==='registration-query'){
    registrationQuery=value;registrationGuardians=[];root.querySelector('[data-pro-registration-guardians]')?.replaceChildren();return;
   }
   if(field==='pay-month'){payrollChanged=true;root.querySelectorAll('[data-pro-pay-result]').forEach(n=>n.hidden=true);return;}
   if(field==='rates-text'||field==='pay-text'){compareText=value;return;}
   const item=field.match(/^item-(name|quantity|unitPrice)-(\d+)$/);
   if(item){estimateDraft.lines[+item[2]][item[1]]=value;updateEstimateTotal();return;}
   if(field.startsWith('note-')&&field!=='note-approved'){
    updateNoteInput(currentNote(),field.slice(5),value);
    return;
   }
   if(field==='voice-preview'){const d=currentNote();if(d.voicePreview)d.voicePreview.text=value;return;}
   if(field==='cloud-voice-reviewed'&&cloudVoice?.phase==='review'){
    cloudVoice.reviewed=value;root.querySelector('[data-pro-action="send-cloud-voice"]').disabled=!value;return;
   }
   if(field==='proof-reviewed'){
    const proof=currentNote().proof;if(proof){proof.reviewed=value;root.querySelector('[data-pro-action="generate"]').disabled=!value||voiceActive();}return;
   }
   if(field==='note-approved'||field.startsWith('output-')){
    const d=currentNote();
    if(field==='note-approved')d.approved=value&&!d.outputSourceChangedAt;
    else{d.output[field.slice(7)]=value;d.approved=false;root.querySelector('[data-pro="note-approved"]').checked=false;markNoteDirty(d);}
    const confirm=root.querySelector('[data-pro-action="note-confirm"]');if(confirm)confirm.disabled=!canConfirmNote(d);
    for(const name of ['copy-chart','copy-guardian','print-guardian'])root.querySelector('[data-pro-action="'+name+'"]').disabled=!d.approved;
    return;
   }
   if(estimateDraft&&Object.hasOwn(estimateDraft,field))estimateDraft[field]=value;
  };
  function payrollComparisonState(){
   return {imported:payrollImport,selection:payrollSelection,reviews:payrollReviews,draftReviews:new Map(draftImports),showMatches:showPayrollMatches,showLinks:showLinkedPayrollRows,jump:payrollJump,revealedRow:revealedPayrollRow,restoreLookup:payrollRestoreLookup};
  }
  function restorePayrollComparison(state){
   payrollImport=state?.imported||null;payrollSelection=state?.selection||{};payrollReviews=state?.reviews||new Map();
   draftImports.clear();for(const [index,review] of state?.draftReviews||[])draftImports.set(index,review);
   showPayrollMatches=!!state?.showMatches;showLinkedPayrollRows=!!state?.showLinks;payrollJump=state?.jump||null;
   revealedPayrollRow=state?.revealedRow??null;payrollRestoreLookup=!!state?.restoreLookup;
   payrollResult=null;payrollChanged=true;payrollRetry=false;
  }
  function selectPayrollMonth(month){
   payrollUploads.set(payrollMonth,{...payrollComparisonState(),text:compareText,pending:pendingPayrollImport,previous:previousPayrollImport});
   payrollMonth=month;
   const prior=payrollUploads.get(month);
   restorePayrollComparison(prior);
   compareText=prior?.text||'';pendingPayrollImport=prior?.pending||null;previousPayrollImport=prior?.previous||null;
  }
  async function refreshPayroll(){
   if(!isCurrent()||!access?.payroll||!validPayrollMonth(payrollMonth)||(pendingPayrollImport&&!payrollImport))return;
   const month=payrollMonth;
   payrollResult=null;payrollChanged=true;payrollRetry=true;
   status('선택한 월의 CLINIC 급여를 조회하고 있습니다.');
   try{
    const result=await http('payroll?'+params({month}));
    if(!isCurrent()||month!==payrollMonth)return;
    if(result?.month!==month||!Array.isArray(result?.items))throw Error('선택한 월의 급여를 확인하지 못했습니다. 다시 조회해주세요.');
    trackRefreshedPayrollIssues(result.items,result.links,result.pausedLinks||[]);
    payrollResult=result;payrollChanged=false;payrollRetry=false;payrollRestoreLookup=false;
   }catch(error){
    if(!payrollRestoreLookup||[401,403].includes(Number(error.status||error.statusCode)))throw error;
    throw Error('이전 자료와 직원 연결을 복원했습니다. 최신 급여 조회에 실패했으니 같은 화면에서 다시 시도해주세요.');
   }
  }
  async function processPayrollDraft(match,selected=null,expected=null){
   const id=match.selected.id,month=payrollMonth;
   const priorReview=draftImportResult(match);
   const report=result=>draftImports.set(match.index,{id,row:match.row,...result});
   if(g.ClinicProPayroll.importProblem(match.row))return false;
   if(!a.canImportPayroll(id,month)){
    report({...priorReview,message:'편집 중인 급여 또는 급여 기준을 저장하거나 닫은 뒤 다시 확인해주세요.',retry:true});return false;
   }
   try{
    const route='/personnel?id='+encodeURIComponent(id);
    const [person,pay]=await Promise.all([a.request(route),a.request(route+'&payroll=1&month='+encodeURIComponent(month))]);
    if(!isCurrent())return false;
    if(person?.manager!==true||pay?.manager!==true)throw Object.assign(Error('급여 자료를 수정할 권한을 확인해주세요.'),{status:403});
    if(!person.stored||person.card?.id!==id){report({message:'직원의 인사카드를 저장한 뒤 반영해주세요.'});return false;}
    if(pay.month!==month||!Array.isArray(pay.versions)||!Number.isInteger(person.revision)||!Number.isInteger(pay.revision)||!pay.preparation?.token)
     throw Error('해당 직원의 최신 급여 자료를 확인할 수 없습니다.');
    if(!pay.draft&&pay.versions.length){report({message:'확정 명세서가 있습니다. 변경이 필요하면 해당 월 급여에서 정정 초안을 먼저 열어주세요.'});return false;}
    if(!pay.draft&&pay.preparation.employmentOutside){report({message:'해당 월의 재직 기간을 확인한 뒤 예외 지급 초안에서 진행해주세요.'});return false;}
    const plan=g.ClinicProPayroll.draftImport(match.row,pay.draft,a.clinicName?.()||'');
    if(plan.problem){report({message:plan.problem});return false;}
    if(!plan.differences.length){
     if(priorReview?.retry)a.payrollImported?.(id,month);
     report({applied:!!(priorReview?.retry||priorReview?.applied),message:'현재 초안과 금액이 일치합니다.'});return !!priorReview?.retry;
    }
    const signature=JSON.stringify(plan.differences);
    if(selected&&signature!==expected&&priorReview?.retry&&[...selected].every(key=>!plan.differences.some(change=>change.key===key))){
     a.payrollImported?.(id,month);
     report({applied:true,differences:plan.differences,signature,selected:new Set(),message:'선택한 항목은 최신 초안과 일치합니다. 남은 차이는 비교표에서 확인할 수 있습니다.'});
     return true;
    }
    if((!selected&&plan.requiresChoice)||(selected&&signature!==expected)){
     const chosen=keepDraftChoices(priorReview,plan.differences);
     const message=selected?'최신 초안을 다시 불러왔습니다. 금액이 그대로인 선택은 유지하고, 변경된 항목은 다시 선택할 수 있습니다.':'';
     report({differences:plan.differences,signature,selected:chosen,message});return false;
    }
    let draft;
    try{draft=plan.makeDraft(selected??new Set(plan.differences.map(change=>change.key)));}
    catch(error){report({message:error.message,differences:plan.differences,signature,selected});return false;}
    if(!draft||!isCurrent())return false;
    if(!a.canImportPayroll(id,month)){report({...priorReview,message:'급여 편집이 시작되었습니다. 작성 내용을 저장하거나 닫은 뒤 다시 확인해주세요.',retry:true});return false;}
    const body={id,revision:person.revision,month,action:'payroll.save',payrollRevision:pay.revision,sourceToken:pay.preparation.token,draft,accountantSource:match.accountantSource};
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
    if(!isCurrent()||!a.canImportPayroll(id,month))return false;
    const requestKey='pay_import_'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    await a.request('/personnel',{method:'POST',body:JSON.stringify({...body,requestKey})});
    if(!isCurrent())return false;
    a.payrollImported?.(id,month);
    report({applied:true,message:'명세서 초안에 저장했습니다.'});
    return true;
   }catch(error){
    const code=Number(error.status||error.statusCode);
    if(code===401||code===403)throw error;
    if(isCurrent()&&error.details?.code==='PAYROLL_EMPLOYEE_LINK_CHANGED'){
     payrollSelection[match.index]=null;
     const {id,name,job}=match.selected;
     report({...priorReview,linkChanged:{employee:{id,name,job},month},retry:false});
     return 'link-changed';
    }
    if(isCurrent())report({...priorReview,retry:true,message:code===409?
     '급여 자료가 바뀌었습니다. 선택한 항목으로 최신 금액을 다시 확인할 수 있습니다.':
     '초안 반영 결과를 확인하지 못했습니다. 같은 화면에서 다시 시도할 수 있습니다.'});
    return false;
   }
  }
  async function fillPayrollDrafts(index=null,selected=null,expected=null){
   if(!access?.payroll||!a.canImportPayroll||pendingPayrollImport||!payrollSourceMonthConfirmed()||payrollChanged||payrollResult?.month!==payrollMonth)return;
   const {matches}=comparePayroll();
   let refreshNeeded=false;
   const candidates=matches.filter(match=>match.verified&&!match.duplicate&&(index===null||index===match.index));
   for(const [position,match] of candidates.entries()){
    if(!isCurrent())return;
    status('명세서 초안 확인 중 · '+(position+1)+' / '+candidates.length+'명');
    const result=await processPayrollDraft(match,selected,expected);
    if(result)refreshNeeded=true;
   }
   if(refreshNeeded&&isCurrent())await refreshPayroll();
  }
  async function finishPayrollImport(){
   if(!payrollImport?.awaitingDrafts||!payrollSourceMonthConfirmed()||pendingPayrollImport||payrollResult?.month!==payrollMonth||payrollChanged)return;
   payrollImport.awaitingDrafts=false;
   await fillPayrollDrafts();
  }
  async function loadPayrollImport(){
   await refreshPayroll();
   await finishPayrollImport();
  }
  function usePayrollImport(document){
   if(payrollImport&&JSON.stringify(payrollImport.periods)===JSON.stringify(document.periods)&&payrollImport.rows.length===document.rows.length&&
    payrollImport.rows.every((row,index)=>{const next=document.rows[index];return row.pageNumber===next.pageNumber&&row.rowNumber===next.rowNumber&&g.ClinicProPayroll.samePayrollRow(row,next);})){
    payrollImport={...payrollImport,source:document.source,pastedText:document.pastedText,awaitingDrafts:true};
    pendingPayrollImport=null;return;
   }
   if(payrollImport)previousPayrollImport={...payrollComparisonState(),reviews:new Map(payrollReviews)};
   const {choices,retained}=payrollImport?
    g.ClinicProPayroll.reuseSelections(payrollImport.rows,document.rows,payrollSelection):{choices:{},retained:0};
   restorePayrollComparison({imported:{...document,retained,awaitingDrafts:true},selection:choices,reviews:payrollReviews});
   pendingPayrollImport=null;
  }
  function importPayroll(read,source,pastedText){
   if(!access?.payroll)return;
   if(!validPayrollMonth(payrollMonth)){status('급여 대상 월을 선택해주세요.',true);return;}
   void run(read,async document=>{
    const imported={...document,source,pastedText};
    if(payrollMonthConflict(document.periods)){pendingPayrollImport=imported;return;}
    usePayrollImport(imported);
    draw();
    await loadPayrollImport();
   },{pending:'급여대장을 읽고 있습니다.'});
  }
  root.onchange=e=>{
   if(!isCurrent()||busy)return;const field=e.target.dataset.pro;
   const pauseRow=e.target.dataset.payPauseMonth;
   if(pauseRow!==undefined&&validPayrollMonth(e.target.value)&&!pendingPayrollImport){
    const month=e.target.value,index=Number(pauseRow),match=comparePayroll().matches[index];
    const doc=root.ownerDocument,restoreFocus=doc.activeElement===e.target||doc.activeElement===doc.body;
    if(match)void run(()=>checkPayrollPause(match,month),null,{pending:'중지 시작 월의 연결을 조회하고 있습니다.'}).then(()=>{
     if(!restoreFocus||!isCurrent()||doc.activeElement!==doc.body||payrollImport?.rows[index]!==match.row||
      payrollPauseEdits.get(match.row)?.month!==month)return;
     const input=root.querySelector('[data-pay-pause-month="'+index+'"]');
     (input||(!access?root.querySelector('[data-pro-action="reload"]'):null))?.focus();
    });
    return;
   }
   if(e.target.hasAttribute('data-pay-import-choice')){
    const panel=e.target.closest('[data-pay-import-review]');
    const index=Number(panel.dataset.payImportReview),review=draftImports.get(index);
    if(!review)return;
    const selected=new Set([...panel.querySelectorAll('[data-pay-import-choice]:checked')].map(box=>box.value));
    draftImports.set(index,{...review,selected});
    panel.querySelector('[data-pro-action="pay-apply-draft-selection"]').disabled=!selected.size;
    return;
   }
   if(field==='use-rate'&&e.target.value!==''){
    const rate=rates.lines[+e.target.value];if(estimateDraft.lines.length<40)estimateDraft.lines.length===1&&!estimateDraft.lines[0].name&&estimateDraft.lines[0].unitPrice===''?estimateDraft.lines.splice(0,1,{...rate,quantity:1}):estimateDraft.lines.push({...rate,quantity:1});draw();
   }
   if(field==='pay-month'){
    selectPayrollMonth(e.target.value);status('');draw();
    if(payrollImport)void run(loadPayrollImport);
   }
   if(field?.startsWith('pay-match-')){
    if(!access?.payroll||payrollChanged||payrollResult?.month!==payrollMonth||!payrollImport)return;
    const index=Number(field.slice(10)),id=e.target.value||null;
    const {matches}=comparePayroll();
    const previousId=matches[index]?.selected?.id??null;
    if(!matches[index]||(id&&!payrollResult.items.some(person=>person.id===id)))return;
    if(previousId!==id){
     for(const affected of [previousId,id]){
      const review=payrollReviews.get(affected);
      if(review)payrollReviews.set(affected,{...review,changed:true});
     }
    }
    if(previousId!==id&&draftImports.get(index)?.id!==id)draftImports.delete(index);
    payrollSelection[index]=id;draw();
    (root.querySelector('[data-pro="'+field+'"]')||root.querySelector('[data-pro-action="pay-toggle-matches"]'))?.focus();
   }
   if(field==='pay-file'&&e.target.files?.[0]){
    const file=e.target.files[0];e.target.value='';
    importPayroll(()=>g.ClinicProPayroll.readFile(file),file.name);
   }
  };
  function rememberEstimateField(e){
   const field=e.target;
   if(field.matches('input[data-pro],textarea[data-pro]')&&field.closest('[data-pro-estimate-editor]'))lastEstimateField=field;
  }
  if(tab==='estimate')root.addEventListener('focusout',rememberEstimateField);
  root.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&['query','registration-query'].includes(e.target.dataset.pro)){
   e.preventDefault();root.querySelector('[data-pro-action="search"]')?.click();
  }};
  root.onclick=e=>{
   const target=e.target.closest('[data-pro-action]');if(!target||!isCurrent()||busy)return;
   const action=target.dataset.proAction,i=+target.dataset.index;
   if(action==='reload'){void open();return;}
   if(action==='search'){
    const forRegistration=registeringPatient&&canRegisterPatient();
    const term=(forRegistration?registrationQuery:query).trim();
    if(!term){status(forRegistration?'보호자 검색어를 입력해주세요.':'환자 검색어를 입력해주세요.',true);return;}
    void run(()=>a.request('/patient-directory?'+params({q:term,active:forRegistration?'all':'active',pageSize:20,limit:20,page:1})),r=>{
     if(forRegistration){
      registrationGuardians=(r.guardians||[]).filter(guardian=>guardian?.id&&guardian.name);
      if(!registrationGuardians.length)queueMicrotask(()=>status('검색된 보호자가 없습니다. 다른 이름이나 번호로 찾거나 새 보호자를 등록하세요.'));
     }else{
      results=r.patients||[];if(!results.length)queueMicrotask(()=>status('검색 결과가 없습니다.'));
     }
    });return;
   }
   if(action==='register-patient'){
    if(!canRegisterPatient())return;
    registeringPatient=true;registrationQuery=query;registrationGuardians=[];status('기존 보호자를 검색하거나 새 보호자를 등록하세요.');draw();
    root.querySelector('[data-pro="registration-query"]')?.focus();return;
   }
   if(action==='register-cancel'){
    registeringPatient=false;registrationGuardians=[];status('');draw();
    root.querySelector('[data-pro-action="register-patient"]')?.focus();return;
   }
   if(action==='register-guardian'){registerPatient(null);return;}
   if(action==='register-resume'){
    if(resumeGuardian){registeringPatient=true;registerPatient(resumeGuardian,{resume:true});}
    return;
   }
   if(action==='register-existing'){
    const guardian=registrationGuardians[i];
    if(guardian)registerPatient(guardian);
    return;
   }
   if(action==='patient'){
    if(!results[i])return;
    changePatient(results[i]);draw();
    if(tab==='estimate')void loadQuoteListData();
    if(tab==='visitdraft')void startNoteLoad(patient.id);
    return;
   }
   if(action==='load-quotes'||action==='load-more'||action==='quote-list'){
    if(action==='quote-list'){quote=null;quoteMode='list';estimateDraft=null;estimateIdempotency=null;draw();}
    void loadQuoteListData(action==='load-more',{reload:action==='load-quotes'});return;
   }
   if(action==='open-quote'||action==='refresh-quote'){
    const id=action==='open-quote'?quotes[i].id:quote.id;
    void run(()=>http('estimates?'+params({id})),r=>{quote=r;quoteMode='view';});return;
   }
   if(action==='new-quote'){quote=null;startQuote('issue');return;}
   if(action==='estimate-cases'){void run(()=>http('estimates/cases?'+params({patientId:patient.id})),r=>{caseOptions=r.items;},{success:'조회 가능한 마취·입원 기록을 확인했습니다.'});return;}
   if(['revise','reconcile','confirm'].includes(action)){startQuote(action);return;}
   if(action==='add-line'){if(estimateDraft.lines.length<40)estimateDraft.lines.push(blankLine());draw();return;}
   if(action==='remove-line'){estimateDraft.lines.splice(i,1);if(!estimateDraft.lines.length)estimateDraft.lines.push(blankLine());draw();return;}
   if(action==='cancel-estimate'){
    if(quoteMode!=='rates'&&changedQuote()&&!g.confirm('현재 입력 중인 견적 내용을 버릴까요?'))return;
    quoteMode=quote?'view':'list';estimateDraft=null;estimateIdempotency=null;draw();return;
   }
   if(action==='save-estimate'){void startSave();return;}
   if(action==='rates'){compareText=rates.lines.map(x=>x.name+'\t'+x.unitPrice).join('\n');quoteMode='rates';draw();return;}
   if(action==='save-rates'){
    void run(()=>{
     const lines=compareText.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
      const p=line.lastIndexOf('\t')>=0?line.lastIndexOf('\t'):line.lastIndexOf(',');
      if(p<1)throw Error('항목명과 단가 사이에 탭이나 쉼표를 입력해주세요.');
      const amount=line.slice(p+1).trim();
      if(!/^\d+$/.test(amount))throw Error('단가는 원 단위 정수로 입력해주세요.');
      return {name:line.slice(0,p).trim(),quantity:1,unitPrice:Number(amount)};
     });
     return send('rates',{lines,revision:rates.revision},'PUT');
    },r=>{rates=r;quoteMode='list';},{success:'병원 단가표를 저장했습니다.'});return;
   }
   if(action==='print'){
    const version=quote.versions.find(v=>v.version===i);
    if(version)print('수술·입원 견적', '<h1>수술·입원 견적</h1><p>'+esc(a.clinicName?.()||'')+' · '+esc(quote.patientName)+' · '+esc(version.title)+' · '+i+'차</p><p>'+dateLabel(version.createdAt)+'</p>'+snapshotHTML(version)+'<p>'+esc(version.note)+'</p>');
    return;
   }
   if(action==='note-reload'){const id=patient?.id||lastNotePatient();if(id)void startNoteLoad(id);return;}
   if(action==='note-save-draft'){void persistNote(currentNote(),{retry:true});return;}
   if(action==='note-use-server'||action==='note-use-mine'){
    const d=currentNote(),r=d.conflict;if(!r)return;
    d.conflict=null;d.error='';
    if(action==='note-use-server'){
     setNoteDraft(d,r.draft);d.savedId=r.savedId;d.approved=!!r.savedId;updateUnloadGuard();draw();
    }else{
     d.revision=r.draft?.revision||0;draw();void persistNote(d,{retry:true});
    }
    return;
   }
   if(action==='note-intakes'||action==='note-intakes-retry'){
    const d=currentNote();
    if(action==='note-intakes'){
     d.intakesOpen=!d.intakesOpen;
     if(!d.intakesOpen){paintNoteIntakes(d);return;}
    }else root.querySelector('[data-pro-action="note-intakes"]')?.focus();
    if(d.intakeLookup)paintNoteIntakes(d);
    else void fetchNoteIntakes(d,{today:action==='note-intakes-retry'});
    return;
   }
   if(action==='note-add-intake'){
    const d=currentNote(),item=d.intakes[i];
    try{if(addIntake(d,item)){
     d.openIntakeId=item.id;
     status('사전문진을 진료 내용에 추가했습니다.');draw();
     const input=root.querySelector('[data-pro="note-freeText"]');
     if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);}
    }}
    catch(error){status(error.message,true);}
    return;
   }
   if(action==='note-add-intake-addenda'){
    const d=currentNote(),item=d.intakes[i];
    const selected=(item?.addenda||[]).filter(answer=>d.intakeSelections.has(answer.id)&&!d.intakeAddendumIds.includes(answer.id));
    if(!selected.length)return;
    const text=[d.note.freeText,...selected.map(intakeAnswerBlock)].filter(Boolean).join('\n\n');
    if(text.length>freeTextLimit||d.intakeAddendumIds.length+selected.length>100){
     status('추가 답변을 넣으면 입력 한도를 넘습니다. 필요한 답변만 선택해주세요.',true);return;
    }
    for(const answer of selected){d.intakeAddendumIds.push(answer.id);d.intakeSelections.delete(answer.id);}
    d.openIntakeId=item.id;
    updateNoteInput(d,'freeText',text);status('선택한 추가 답변 '+selected.length+'건을 진료 내용에 추가했습니다.');draw();
    return;
   }
   if(['note-undo-intake-addendum','note-edit-intake-addendum','note-release-intake-addendum','note-cancel-intake-undo'].includes(action)){
    const d=currentNote(),item=d.intakes[i],answer=item?.addenda?.find(entry=>entry.id===target.dataset.answer);
    if(!answer||!d.intakeAddendumIds.includes(answer.id))return;
    d.openIntakeId=item.id;
    if(action==='note-cancel-intake-undo'){d.intakeUndoId=null;draw();return;}
    if(action==='note-edit-intake-addendum'){focusIntakeAnswer(d,answer);return;}
    const releasing=action==='note-release-intake-addendum',text=releasing?null:textWithoutIntakeAnswer(d.note.freeText,answer);
    if(!releasing&&text===null){
     d.intakeUndoId=answer.id;draw();root.querySelector('[data-note-intake-current]')?.focus();return;
    }
    if(releasing&&d.intakeUndoId!==answer.id)return;
    d.intakeUndoId=null;d.intakeAddendumIds=d.intakeAddendumIds.filter(id=>id!==answer.id);
    if(releasing){d.approved=false;markNoteDirty(d);status('가져옴 표시를 해제했습니다.');}
    else{updateNoteInput(d,'freeText',text);status('선택한 추가 답변을 진료 내용에서 뺐습니다.');}
    draw();
    [...root.querySelectorAll('[data-intake-addendum]')].find(control=>control.dataset.intakeAddendum===answer.id)?.focus();
    return;
   }
   if(action==='note-restore-recovered'){
    const d=currentNote(),record=d.record;if(!record?.recovered)return;
    if((d.output||Object.values(d.note).some(v=>v.trim()))&&!g.confirm('병합 전 초안을 가져와 현재 작성 중인 초안을 바꿀까요?'))return;
    setNoteDraft(d,{...record,revision:d.revision,updatedAt:d.updatedAt});d.record=null;markNoteDirty(d);draw();return;
   }
   if(action==='note-open-record'||action==='note-open-recovered'){
    const d=currentNote(),id=(action==='note-open-record'?d.history.items:d.recovered)?.[i]?.id;if(!id)return;
    cancelNoteDictation(true);
    void run(()=>http('notes/records?'+params({patientId:d.id,id})),r=>{d.record=r.record;d.historyOpen=true;});
    return;
   }
   if(action==='note-more'){
    const d=currentNote(),after=d.history.next;if(!after)return;
    void run(()=>http('notes/records?'+params({patientId:d.id,after})),r=>{d.history={items:[...d.history.items,...r.items],next:r.next};d.historyOpen=true;});
    return;
   }
   if(action==='note-back-draft'){currentNote().record=null;draw();return;}
   if(action==='note-show-input'){
    root.querySelector('[data-pro="note-freeText"]')?.focus();return;
   }
   if(action==='note-check-output'){
    const d=currentNote();
    if(!d.outputSourceChangedAt||voiceActive())return;
    d.outputSourceChangedAt=null;d.outputSourceReviewed=true;d.reviewedComparisonOpen=false;markNoteDirty(d);draw();
    root.querySelector('[data-pro="note-approved"]')?.focus();return;
   }
   if(action==='note-today'||action==='note-new'){
    const d=currentNote();
    if(voiceDisabled(d))return;
    if(!d.savedId&&noteHasDraft(d)){
     if(action==='note-today'){root.querySelector('[data-pro="note-freeText"]')?.focus();return;}
     if(!g.confirm('현재 입력과 초안을 지우고 새 진료노트를 작성할까요?'))return;
    }
    Object.assign(d,{note:blankNote(),output:null,approved:false,proof:null,structuredOpen:false,intakeIds:[],
     voicePreview:null,outputSourceChangedAt:null,outputSourceReviewed:false,reviewedComparisonOpen:false,
     intakeAddendumIds:[],intakeSelections:new Set(),intakeUndoId:null,intakesOpen:true,openIntakeId:null});
    if(d.savedId||action==='note-new')markNoteDirty(d);
    draw();root.querySelector('[data-pro="note-freeText"]')?.focus();
    void fetchNoteIntakes(d,{today:true});return;
   }
   if(action==='note-confirm'){
    const d=currentNote();if(!canConfirmNote(d))return;
    void run(async()=>{
     if(!await persistNote(d,{retry:true}))throw Error('초안을 먼저 임시저장해주세요.');
     return send('notes/records',{patientId:d.id,revision:d.revision,confirmed:true});
    },r=>{
     d.savedId=r.id;d.historyOpen=true;
     if(!d.history.items.some(x=>x.id===r.id))d.history.items.unshift({id:r.id,savedAt:r.savedAt});
    },{pending:'수의사 확인 기록을 저장하는 중…',success:'수의사 확인 기록을 저장했습니다.'});return;
   }
   if(action==='sources'){
    if(showSources){showSources=false;draw();}
    else void run(()=>http('notes/sources?'+params({patientId:patient.id})),r=>{sources=r.items;showSources=true;});
    return;
   }
   if(action==='use-source'){
    try{const d=currentNote(),added=sourceVisitRow(d,sources[i]);if(added){d.note=added;d.structuredOpen=true;markNoteSourceChanged(d);markNoteDirty(d);status('원본 날짜를 표시해 항목별 입력에 추가했습니다.');draw();}else status('이미 추가한 기록입니다.');}
    catch(e){status(e.message,true);}return;
   }
   if(action==='cloud-voice'){void startCloudVoice();return;}
   if(action==='stop-cloud-voice'){cloudVoice?.recorder.stop();return;}
   if(action==='send-cloud-voice'){void sendCloudVoice();return;}
   if(action==='cancel-cloud-voice'){
    const draft=currentNote();
    clearCloudVoice();showCloudVoiceStatus(draft,'AI 음성 입력을 종료했습니다.');
    root.querySelector('[data-pro-action="cloud-voice"]')?.focus();return;
   }
   if(action==='voice'){void voice(target.dataset.key);return;}
   if(action==='stop-voice'){recognizer?.stop();return;}
   if(action==='stop-note-recording'){dictation?.stop();return;}
   if(action==='cancel-note-recording'){cancelNoteDictation();status('음성 입력을 취소했습니다.');draw();return;}
   if(action==='discard-note-voice'){currentNote().voicePreview=null;status('변환한 문장을 지웠습니다.');draw();return;}
   if(action==='apply-note-voice'){
    const d=currentNote(),preview=d.voicePreview,text=preview?.text.trim();
    if(!text){status('추가할 문장을 입력해주세요.',true);return;}
    const value=[d.note[preview.key],text].filter(Boolean).join('\n');
    if(value.length>(preview.key==='freeText'?freeTextLimit:3500)){status('입력 한도를 넘습니다. 변환한 문장을 줄인 뒤 추가해주세요.',true);return;}
    d.voicePreview=null;updateNoteInput(d,preview.key,value);status('확인한 문장을 진료 내용에 추가했습니다.');draw();
    root.querySelector('[data-pro="note-'+preview.key+'"]')?.focus();return;
   }
   if(action==='local-draft'){
    const d=currentNote();if(Object.values(d.note).some(x=>x.trim())){if(d.output&&!g.confirm('현재 초안을 새 입력 내용으로 바꿀까요?'))return;localDraft(d);}
    else status('정리할 진료 내용을 입력해주세요.',true);return;
   }
   if(action==='preview'){
    const d=currentNote();void run(()=>send('notes/preview',{patientId:patient.id,notes:d.note}),r=>{
     if(d.note.freeText.trim()&&!r.source?.freeText){
      d.proof=null;throw Error('진료 내용이 미리보기에 들어오지 않았습니다. 입력은 유지됩니다. 미리보기를 다시 열어주세요.');
     }
     d.proof={...r,reviewed:false};
    });return;
   }
   if(action==='generate'){
    const d=currentNote();if(!d.proof?.reviewed||!d.proof.canGenerate)return;
    if(d.output&&!g.confirm('현재 초안을 새 AI 초안으로 바꿀까요?'))return;
    const proof=d.proof,privacyReview={reviewed:true,payloadDigest:proof.payloadDigest};
    if(proof.pilot)Object.assign(privacyReview,{nonPersonalEvidence:true,pilotVersion:proof.pilot.version,pilotDigest:proof.pilot.digest});
    else privacyReview.publicationDigest=proof.publicationDigest;
    void run(()=>send('notes',{patientId:patient.id,notes:d.note,privacyReview}),
     r=>{d.output=r.draft;d.proof=null;d.approved=false;d.outputSourceChangedAt=null;d.outputSourceReviewed=false;markNoteDirty(d);},{pending:'AI 초안을 작성하는 중입니다…',success:'초안을 확인한 뒤 복사하거나 인쇄할 수 있습니다.'});return;
   }
   if(['copy-chart','copy-guardian','print-guardian'].includes(action)){
    const d=currentNote();if(d.record?.recovered||!d.record&&!d.approved)return;
    const output=d.record?.output||d.output;
    const text=action==='copy-chart'?noteKeys.filter(k=>output[k]).map(k=>(noteLabels[k]||unclassifiedLabel)+'\n'+output[k]).join('\n\n'):output.guardian;
    if(!text?.trim()){status('복사하거나 출력할 내용이 없습니다.',true);return;}
    if(action==='print-guardian'){printGuardian(text);return;}
    void run(()=>g.navigator.clipboard.writeText(text),null,{success:'복사했습니다.'});return;
   }
   if(action==='pay-check-pause'){
    if(!access?.payroll||!a.canImportPayroll||pendingPayrollImport||payrollChanged||payrollResult?.month!==payrollMonth)return;
    const month=target.closest('details').querySelector('[data-pay-pause-month]').value;
    if(!validPayrollMonth(month)){status('자동 연결을 중지할 시작 월을 선택해주세요.',true);return;}
    const match=comparePayroll().matches[i];
    if(match)void run(()=>checkPayrollPause(match,month),null,{pending:'중지 시작 월의 연결을 조회하고 있습니다.'}).then(()=>{
     if(!isCurrent()||payrollImport?.rows[i]!==match.row)return;
     const form=root.querySelector('[data-pay-pause-form="'+i+'"]'),edit=payrollPauseEdits.get(match.row);
     if(!form||edit?.month!==month){
      if(!access)root.querySelector('[data-pro-action="reload"]')?.focus();
      return;
     }
     form.querySelector(Number.isInteger(edit.revision)?'[data-pay-pause-notice]':'[data-pro-action="pay-check-pause"]')?.focus();
    });
    return;
   }
   if(action==='pay-confirm-link'||action==='pay-pause-link'){
    if(!access?.payroll||!a.canImportPayroll||!payrollImport||pendingPayrollImport||payrollChanged||payrollResult?.month!==payrollMonth)return;
    const match=comparePayroll().matches[i],pausing=action==='pay-pause-link';
    const pauseEdit=match&&payrollPauseEdits.get(match.row);
    if(pausing?!match||!match.savedLink&&!pauseEdit:!match?.selected||match.duplicate)return;
    const month=pausing?target.closest('details').querySelector('[data-pay-pause-month]').value:payrollMonth;
    if(!validPayrollMonth(month)){status('자동 연결을 중지할 시작 월을 선택해주세요.',true);return;}
    const revision=pausing?pauseEdit?.revision:payrollResult.linkRevision;
    if(pausing&&(pauseEdit?.month!==month||!Number.isInteger(revision)))return;
    if(pausing)payrollPauseEdits.set(match.row,{month,open:true});
    const canRemember=match.rememberable&&match.selected?.stored!==false&&Number.isInteger(revision);
    if(!pausing&&(match.pausedFrom||match.nameCorrection)&&!canRemember)return;
    void run(async()=>{
     if(pausing||canRemember){
      const operation=pausing?{action:'pause'}:{personId:match.selected.id};
      let saved;
      try{
       saved=await send('payroll?'+params({month}),{...operation,number:match.row.employeeNumber,sourceName:match.row.name,
        revision,confirmed:true},'PUT');
      }catch(error){
       if(Number(error.status||error.statusCode)===409){
        if(pausing)await checkPayrollPause(match,month);
        else await refreshPayroll();
       }
       throw error;
      }
      if(!isCurrent())return;
      if(pausing)payrollPauseEdits.delete(match.row);
      if(month!==payrollMonth){
       try{await refreshPayroll();}
       catch(error){
        if([401,403].includes(Number(error.status||error.statusCode)))throw error;
        throw Error(month+'부터 직원 연결 재사용을 중지했습니다. 현재 월의 급여를 다시 조회해주세요.');
       }
      }else payrollResult={...payrollResult,links:saved.links,pausedLinks:saved.pausedLinks,linkRevision:saved.linkRevision};
     }
     if(!isCurrent()||pausing)return;
     payrollSelection[i]=match.selected.id;
     await fillPayrollDrafts(i);
    },null,pausing?{pending:'직원 연결 재사용을 중지하고 있습니다.',success:month+'부터 직원 연결 재사용을 중지했습니다.'}:
     {pending:'직원 연결을 확인하고 있습니다.'}).then(()=>{
      if(pausing&&isCurrent()&&payrollPauseEdits.has(match.row))root.querySelector('[data-pay-pause-month="'+i+'"]')?.focus();
     });return;
   }
   if(action==='pay-retry-draft'||action==='pay-fill-drafts'||action==='pay-confirm-import-month'){
    if(!payrollImport||pendingPayrollImport||!a.canImportPayroll)return;
    if(action==='pay-confirm-import-month')payrollImport={...payrollImport,confirmedMonth:payrollMonth,awaitingDrafts:false};
    void run(()=>fillPayrollDrafts(action==='pay-retry-draft'?i:null),null,{pending:'직원별 명세서 초안을 확인하고 있습니다.'});return;
   }
   if(action==='pay-apply-draft-selection'){
    const review=draftImports.get(i);
    if(!review?.signature||!review.selected?.size)return;
    void run(()=>fillPayrollDrafts(i,review.selected,review.signature),null,{pending:'선택한 금액을 초안에 반영하고 있습니다.'});return;
   }
   if(action==='pay-list'){
    if(!validPayrollMonth(payrollMonth)){status('급여 대상 월을 선택해주세요.',true);return;}
    void run(loadPayrollImport).then(()=>{
     if(isCurrent())root.querySelector('[data-pay-review-focus],[data-pay-result-focus]')?.focus();
    });
    return;
   }
   if(action==='pay-parse'){
    const pastedText=compareText;
    importPayroll(()=>g.ClinicProPayroll.parseTable(pastedText),'붙여넣은 자료',pastedText);return;
   }
   if(action==='pay-jump-row'){
    if(!Number.isInteger(i)||!access?.payroll||payrollChanged||payrollResult?.month!==payrollMonth||!payrollImport?.rows[i])return;
    const directory=root.querySelector('[data-pay-linked-rows]');
    const origin=target.dataset.payJumpOrigin;
    payrollJump={index:i,origin,previous:payrollJump,previousRow:revealedPayrollRow,showMatches:showPayrollMatches,showLinks:!!directory?.open,
     scroll:root.closest('dialog')?.scrollTop??g.scrollY};
    revealedPayrollRow=i;showLinkedPayrollRows=!!directory?.open;
    const selector='[data-pay-source-row="'+i+'"] [data-pro="pay-match-'+i+'"]';
    draw();
    root.querySelector(selector)?.focus();
    return;
   }
   if(action==='pay-back-row'){
    if(!access?.payroll||!payrollJump)return;
    const {origin,index,previous,previousRow,showMatches,showLinks,scroll}=payrollJump;
    payrollJump=previous;revealedPayrollRow=previousRow;showPayrollMatches=showMatches;showLinkedPayrollRows=showLinks;
    draw();
    const scroller=root.closest('dialog')||g;
    const original=[...root.querySelectorAll('[data-pay-jump-origin]')].find(control=>control.dataset.payJumpOrigin===origin&&Number(control.dataset.index)===index);
    const sourceIndex=origin.startsWith('row:')?Number(origin.slice(4)):null;
    if(!original&&sourceIndex!==null&&payrollImport?.rows[sourceIndex]&&!root.querySelector('[data-pay-source-row="'+sourceIndex+'"]')){
     revealedPayrollRow=sourceIndex;draw();
    }
    scroller.scrollTo({top:scroll,behavior:'instant'});
    const category=sourceIndex!==null?root.querySelector('[data-pro="pay-match-'+sourceIndex+'"]'):
     origin.startsWith('review:')?[...root.querySelectorAll('[data-pay-review-person]')].find(panel=>panel.dataset.payReviewPerson===origin.slice(7))?.querySelector('h3'):
     root.querySelector('[data-pay-linked-rows] summary');
    (original||category||root.querySelector('[data-pro-action="pay-list"]'))?.focus();
    return;
   }
   if(action==='pay-review-link'){
    if(!access?.payroll||payrollChanged||payrollResult?.month!==payrollMonth||!payrollImport)return;
    const id=target.dataset.person;
    if(!payrollReviews.has(id))return;
    const {matches}=comparePayroll();
    const match=matches.find(item=>item.selected?.id===id);
    if(!match||match.duplicate)return;
    rememberPayrollReview(id,match);
    void run(refreshPayroll).then(()=>{if(isCurrent())root.querySelector('[data-pay-review-focus]')?.focus();});
    return;
   }
   if(action==='pay-open-person'){
    if(!a.openComparedPayroll||!access?.payroll||payrollChanged||payrollResult?.month!==payrollMonth||!payrollImport)return;
    const {matches,unlinked}=comparePayroll();
    const match=i>=0?matches[i]:null;
    const person=i>=0?match?.selected:unlinked[-i-1];
    if(!person||match?.duplicate)return;
    let opened=false;
    const month=payrollMonth;
    void run(()=>a.openComparedPayroll(person.id,month),result=>{
     if(!result?.opened)throw Object.assign(Error(result?.denied?'이 직원의 급여 조회 권한을 확인해주세요.':'급여를 열지 못했습니다. 다시 시도해주세요.'),{status:result?.denied?403:0});
     rememberPayrollReview(person.id,match);opened=true;
    }).then(()=>{if(opened&&isCurrent())a.closeComparedPayroll?.();});
    return;
   }
   if(action==='pay-source-month'){
    const imported=pendingPayrollImport,month=imported?.periods[0],prior=payrollUploads.get(month);
    if(!access?.payroll||imported?.periods.length!==1||!validPayrollMonth(month)||prior?.imported||prior?.text?.trim())return;
    selectPayrollMonth(month);usePayrollImport(imported);
    status('');draw();void run(loadPayrollImport);return;
   }
   if(action==='pay-dismiss-pending'){
    pendingPayrollImport=null;status('');draw();
    if(payrollImport?.awaitingDrafts&&payrollSourceMonthConfirmed()){
     void run(payrollResult?.month===payrollMonth&&!payrollChanged?finishPayrollImport:loadPayrollImport).then(()=>{
      if(isCurrent())root.querySelector(payrollRetry?'[data-pro-action="pay-list"]':'[data-pay-result-focus]')?.focus();
     });
    }else root.querySelector('[data-pro="pay-file"]')?.focus();
    return;
   }
   if(action==='pay-restore'){
    if(!access?.payroll||!previousPayrollImport)return;
    const previous=previousPayrollImport;
    if(compareText===payrollImport?.pastedText&&previous.imported.pastedText!==undefined)compareText=previous.imported.pastedText;
    previousPayrollImport=null;restorePayrollComparison(previous);payrollRestoreLookup=true;
    status('');draw();
    void run(loadPayrollImport,null,{success:'이전 급여대장과 직원 연결, 재대조 내역을 복원했습니다.'}).then(()=>{
     if(isCurrent())root.querySelector(payrollRetry?'[data-pro-action="pay-list"],[data-pro-action="reload"]':'[data-pay-review-focus]')?.focus();
    });return;
   }
   if(action==='pay-toggle-matches'){
    showPayrollMatches=!showPayrollMatches;draw();
    root.querySelector('[data-pro-action="pay-toggle-matches"]')?.focus();return;
   }
   if(action==='pay-clear'){
    restorePayrollComparison();pendingPayrollImport=previousPayrollImport=null;compareText='';
    status('');draw();
   }
  };
  return {open,leave(){if(busy)return false;if(tab==='visitdraft'&&patient)void persistNote(currentNote());active=false;ticket++;if(quoteListState==='loading'){quoteListRequest++;quoteListState='idle';}recognizer?.abort();recognizer=null;cancelNoteDictation(true);return true;},
   dispose(){disposed=true;active=false;ticket++;recognizer?.abort();recognizer=null;cancelNoteDictation(true);document.removeEventListener('visibilitychange',noteVoiceHidden);g.removeEventListener('pagehide',noteVoicePageHide);resumeGuardian=null;for(const d of noteDrafts.values())g.clearTimeout(d.timer);noteDrafts.clear();updateUnloadGuard();payrollUploads.clear();restorePayrollComparison();pendingPayrollImport=previousPayrollImport=null;
    root.removeEventListener('focusout',rememberEstimateField);lastEstimateField=null;root.replaceChildren();}};
 }
 function available(tab){
  const me=typeof saasMe==='undefined'?null:saasMe;
  if((tab==='visitdraft'||tab==='paycompare')&&g.saasProWorkflow?.(tab==='visitdraft'?'clinicalVisitSummary':'staffPersonnel')===false)return false;
  return allowed(tab,{authenticated:typeof saasMode!=='undefined'&&saasMode==='auth',plan:me?.entitlements?.plan?.planCode||me?.clinic?.plan,
   can:key=>typeof clinicPermissionKeys==='function'&&clinicPermissionKeys(me?.permissions,me?.role).includes(key)});
 }
 g.ClinicProWorkflows={mount,allowed,available};
})(window);
