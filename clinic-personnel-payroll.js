(function(g){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),copy=v=>JSON.parse(JSON.stringify(v)),today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10),money=v=>Number(v||0).toLocaleString('ko-KR')+'원',same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const kinds={job:'직무',position:'직책',employmentType:'고용 형태',leave:'휴직',return:'복직',retire:'퇴직'},tasks={'join.contract':['근로계약서 등록','contracts'],'join.profile':['재직·근무 기준 확인','employment'],'join.education':['교육 배정·이수 확인','training'],'join.account':['직원 계정·권한 확인','account'],'exit.handover':['업무 인수인계','documents'],'exit.documents':['퇴사 서류 확인','documents'],'exit.settlement':['근태·연차·급여 정산 확인','payroll'],'exit.account':['계정 이용 중지 확인','account']};
 const relatedLabels={contracts:'계약 이력 작성 열기',documents:'문서 열기',employment:'재직·계약 열기',training:'교육 이수 열기',account:'계정·권한 열기',payroll:'월별 급여 열기'};
 const line=(name='',amount='',calculation='')=>({name,amount,calculation}),button=(label,attrs='')=>'<button type="button" '+attrs+'>'+label+'</button>',field=(label,name,value='',type='text',extra='')=>'<label>'+label+'<input data-extra="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
 const defaultEarnings=['기본급','식대'],defaultDeductions=['국민연금','건강보험','고용보험','장기요양보험료','소득세','지방소득세'],settlements=['건강보험정산','장기요양정산','연말정산소득세','연말정산지방세','국민연금정산','고용보험정산'];
 const itemKey=name=>{const key=String(name||'').replace(/\s+/g,'');return ({국민연금보험료:'국민연금',건강보험료:'건강보험',고용보험료:'고용보험',장기요양보험:'장기요양보험료',노인장기요양보험료:'장기요양보험료',근로소득세:'소득세',건강보험료정산:'건강보험정산',장기요양보험료정산:'장기요양정산',국민연금보험료정산:'국민연금정산',고용보험료정산:'고용보험정산',연말정산지방소득세:'연말정산지방세'})[key]||key;};
 const missingItems=(rows,names)=>names.filter(name=>!rows.some(row=>itemKey(row.name)===itemKey(name)));
 function create(a){
  let states=new Map(),active=null,body=null,ctx=null,working=false,identity=a.identity(),serial=0;
  const rosterFiltersByMonth=new Map();
  const freshForms=()=>({term:{effective:today(),reason:'',lines:defaultEarnings.map(name=>line(name))},change:{effective:today(),kind:'job',value:'',reason:''},checkNotes:{},reason:'',correctionReason:''});
  const stateKey=(id,manager)=>JSON.stringify([id,!!manager]);
  function state(c){const key=stateKey(c.person.id,c.manager);if(!states.has(key))states.set(key,{person:copy(c.person),revision:c.revision,forms:freshForms(),baseline:null,month:today().slice(0,7),payroll:null,payDraft:null,payBase:null,payRevision:null,messages:{salary:'',hr:'',payroll:''},pending:false,cache:null});const s=states.get(key);if(!s.baseline)s.baseline=copy(s.forms);return s;}
  const changeValues=({effective,kind,value})=>({effective,kind,value:value.trim()});
  const changeEdited=draft=>!!draft.reason.trim()||draft.mode==='update'&&!same(changeValues(draft),changeValues(draft.base));
  const correctionDirty=draft=>draft[draft.kind]!==String(draft.previous)||!!draft.reason.trim();
  const payrollReasonKeys=['reason','correctionReason'];
  const payrollMonthKeys=['payroll','payDraft','payBase','payInitial','payBasis','basisReview','confirmed','payRevision','payStale','payDenied','payConflict','payCache','payReference','payPrepOpenMonth','payPrepReturn','focusDelivery','focusPayrollReview'];
  const requestCacheKey=action=>action.startsWith('payroll.')?'payCache':'cache';
  const payrollMonthDirty=s=>payNavigationDirty(s)||payrollReasonKeys.some(key=>s.forms[key]!==s.baseline[key]);
  function hasPayrollEdits(id,month){
   const state=states.get(stateKey(id,true));
   const pay=state?.month===month?state:state?.parkedPayMonths?.get(month);
   const term=state?.forms.term;
   const pendingBasis=term&&(!term.effective||term.effective<=month+'-31')&&!same(termContent(term),termContent(state.baseline.term));
   return !!(pendingBasis||pay&&(pay.pending||pay.payConflict||pay.basisReview||payrollMonthDirty(pay)));
  }
  function refreshImportedPayroll(id,month){
   if(ctx?.kind==='payroll'&&active?.person.id===id&&active.month===month&&body?.isConnected&&!hasPayrollEdits(id,month))void reload();
  }
  function dirty(person){const drafts=person?[states.get(stateKey(person.id,true))]:[...states.values()];return drafts.some(s=>s&&(!same(s.forms,s.baseline)||payNavigationDirty(s)||[...s.parkedPayMonths?.values()||[]].some(payrollMonthDirty)||!!s.termWithdrawal?.reason.trim()||[...s.hrEdits?.values()||[]].some(changeEdited)||Object.values(s.paymentCorrections||{}).some(({drafts})=>[...drafts.values()].some(correctionDirty))));}
  const basisContent=b=>b?{at:b.at?{effective:b.at.effective,lines:cleanLines(b.at.lines)}:null,legacy:b.legacy??null,changes:(b.changes||[]).map(t=>({effective:t.effective,lines:cleanLines(t.lines)}))}:null;
  const basisLines=b=>b?.at?copy(b.at.lines):b?.legacy!=null?[line('세전 월급 · 구성 확인 필요',b.legacy,'')]:[];
  const payContent=d=>d?{month:d.month,employer:(d.employer||'').trim(),payDate:d.payDate||'',earnings:cleanLines(d.earnings),deductions:cleanLines(d.deductions),estimateActive:estimateMode(d),pendingDeductions:pendingNames(d),note:(d.note||'').trim()}:null;
  const editorContent=d=>d?{...payContent(d),earnings:editorLines(d.earnings,defaultEarnings),deductions:editorLines(d.deductions,[...defaultDeductions,...settlements])}:null;
  function editorLines(rows,defaults){return rows.filter(x=>x.amount!==''||x.calculation.trim()||x.name.trim()&&!defaults.includes(x.name.trim())).map(x=>({name:x.name.trim(),amount:x.amount,calculation:x.calculation.trim()}));}
  function payNavigationDirty(s){return !!s.payDraft&&!same(editorContent(s.payDraft),editorContent(s.payInitial||s.payBase));}
  function paySaveNeeded(s){if(!s.payDraft)return false;const d=payContent(s.payDraft);return s.payBase?!same(d,payContent(s.payBase)):!!(d.earnings.length||d.deductions.length||d.payDate||d.note||d.employer!==(ctx?.clinicName||'').trim());}
  function confirmationStamp(s){const p=s.payroll?.preparation;return JSON.stringify({draft:payContent(s.payDraft),preparation:p?{...p,token:undefined,basis:basisContent(p.basis)}:null});}
  function checkConfirmation(){if(active.confirmed&&active.confirmed!==confirmationStamp(active))active.confirmed=null;}
  function setPerson(person,revision){const relevant=p=>({salaryTerms:p.salaryTerms,salaries:p.salaries,profile:p.profile,name:p.name,userId:p.userId});if(!same(relevant(active.person),relevant(person)))active.payStale=true;active.person=copy(person);active.revision=revision;}
  function acceptPay(p){
   if(ctx.manager&&p.manager===false)throw Object.assign(Error('급여 자료를 조회할 권한이 없습니다.'),{status:403});
   const prior=active.payroll;active.payroll=p;active.payStale=false;if(!active.payDraft)adoptPay(p);else if(active.payRevision!==p.revision){
   if(prior?.draft&&active.payRevision===prior.revision&&!active.payConflict&&p.versions.at(-1)?.version===prior.versions.at(-1)?.version&&same(p.draft,prior.draft))active.payRevision=p.revision;
   else if(!payNavigationDirty(active))adoptPay(p);
   else reconcilePayrollDraft(p);
  }
   if(active.payDraft&&!active.payConflict){const from=active.payBasis||active.payDraft.preparation?.basis||prior?.preparation?.basis||p.preparation.basis,to=p.preparation.basis;if(!same(basisContent(from),basisContent(to))||legacyComposition()){if(!active.basisReview||!same(basisContent(active.basisReview.to),basisContent(to)))active.basisReview={from:copy(from),to:copy(to),choices:{}};if(!basisRows().length){active.basisReview=null;active.payBasis=copy(to);}}else{active.basisReview=null;active.payBasis=copy(to);}}
   checkConfirmation();
   active.payDenied=false;
  }
  function comparableLine(row){
   return row?{name:row.name.trim(),amount:row.amount,calculation:row.calculation.trim()}:null;
  }
  function significantRows(rows,type){
   const defaults=type==='earnings'?defaultEarnings:[...defaultDeductions,...settlements];
   return rows.filter(row=>row.amount!==''||row.calculation.trim()||row.name.trim()&&!defaults.includes(row.name.trim()));
  }
  function buildPayrollMerge(base,local,remote,choices={}){
   const conflicts=[];
   const pick=(id,label,b,l,r,canon=value=>value)=>{
    if(same(canon(l),canon(b)))return r;
    if(same(canon(r),canon(b))||same(canon(r),canon(l)))return l;
    conflicts.push({id,label,local:l,remote:r});
    return choices[id]==='local'?l:r;
   };
   const merged={...local};
   for(const [key,label] of [['employer','병원명'],['payDate','지급일'],['note','안내·비고']]){
    const clean=value=>String(value||'').trim();
    merged[key]=pick(key,label,base?.[key]||'',local[key]||'',remote[key]||'',clean);
   }
   merged.estimateActive=pick('estimateActive','공제 자동 계산',!!base&&estimateMode(base),estimateMode(local),estimateMode(remote));
   for(const [type,label] of [['earnings','지급 항목'],['deductions','공제 항목']]){
    const b=significantRows(base?.[type]||[],type),l=significantRows(local[type],type),r=significantRows(remote[type],type);
    const rowConflictsFrom=conflicts.length;
    const map=rows=>new Map(rows.map(x=>[itemKey(x.name),x]));
    const bm=map(b),lm=map(l),rm=map(r);
    let rows=null;
    if(bm.size===b.length&&lm.size===l.length&&rm.size===r.length){
     const keys=new Set([...rm.keys(),...lm.keys(),...bm.keys()]);
     rows=[...keys].map((key,index)=>pick(type+'-'+index,label+' · '+(key||'이름 미입력'),bm.get(key)||null,lm.get(key)||null,rm.get(key)||null,comparableLine)).filter(Boolean);
    }
    if(!rows||rows.length>30){
     conflicts.splice(rowConflictsFrom);
     rows=pick(type,label,b,l,r,values=>values.map(comparableLine));
    }
    const retainedBlanks=local[type].filter(row=>!l.includes(row)&&!rows.some(x=>itemKey(x.name)===itemKey(row.name)));
    merged[type]=rows.concat(retainedBlanks.slice(0,30-rows.length));
   }
   merged.pendingDeductions=pendingNames(merged,[...(remote.pendingDeductions||[])]);
   return {merged,conflicts};
  }
  function applyPayrollMerge(payroll,merged){
   const draft=active.payDraft,session=deductionSessions.get(draft),priorRows=new Set(draft.deductions);
   Object.assign(draft,merged);
   active.payBase=copy(payroll.draft);
   restorePending(active.payBase);
   active.payInitial=null;
   active.payRevision=payroll.revision;
   active.payConflict=null;
   active.confirmed=null;
   if(draft.estimateActive===false)deductionSessions.delete(draft);
   else if(session){
    const saved=persistedEstimates(draft);
    for(const row of draft.deductions){
     if(priorRows.has(row))continue;
     if(saved?.eligible.includes(row)&&preferenceEqual(session.options,saved.opts))session.generated.add(row);
     else if(row.amount!==''||row.calculation.trim())session.manual.add(row);
    }
   }
   active.messages[ctx.kind]='각자 수정한 내용을 합쳤습니다. 저장 전에 결과를 확인하세요.';
  }
  function reconcilePayrollDraft(payroll){
   if(!payroll.draft){
    if(payroll.versions.length){active.payConflict={finalized:true};return;}
    active.payRevision=payroll.revision;
    return;
   }
   const base=active.payInitial||active.payBase;
   const result=buildPayrollMerge(base,active.payDraft,payroll.draft);
   if(result.conflicts.length)active.payConflict={...result,base,choices:{}};
   else applyPayrollMerge(payroll,result.merged);
  }
  function conflictValue(value){
   if(Array.isArray(value))return value.map(conflictValue).join('\n')||'항목 없음';
   if(value&&typeof value==='object')return [value.name,value.amount===''?'금액 미입력':money(value.amount),value.calculation].filter(Boolean).join(' · ');
   if(typeof value==='boolean')return value?'사용':'사용 안 함';
   return value||'비어 있음';
  }
  function renderPayrollConflict(el,payroll){
   const pending=active.payConflict;
   if(!pending)return;
   if(pending.finalized){
    el.insertAdjacentHTML('beforeend','<div class="personnel-panel" role="status"><strong>다른 곳에서 이 달 명세서를 확정했습니다.</strong><p>현재 초안을 닫으면 확정 명세서를 열 수 있습니다.</p>'+button('초안 닫고 확정 명세서 열기','data-pay-use-server')+'</div>');
    el.querySelector('[data-pay-use-server]').onclick=()=>{adoptPay(payroll);acceptPay(payroll);draw();};
    return;
   }
   const box=document.createElement('div');
   box.className='personnel-panel';box.dataset.payDraftConflict='';
   box.innerHTML='<h3>같은 항목에 다른 수정 내용이 있습니다</h3><p>다르게 수정한 항목만 선택하세요. 나머지는 두 곳의 변경을 함께 반영합니다.</p>'+
    pending.conflicts.map((item,index)=>'<fieldset><legend>'+esc(item.label)+'</legend><div class="personnel-grid">'+[['local','내 수정',item.local],['remote','최신 저장',item.remote]].map(([key,title,value])=>'<label><input type="radio" name="pay-draft-conflict-'+index+'" data-pay-conflict-index="'+index+'" value="'+key+'" '+(pending.choices[item.id]===key?'checked':'')+'> '+title+'<span style="display:block;white-space:pre-wrap;overflow-wrap:anywhere">'+esc(conflictValue(value))+'</span></label>').join('')+'</div></fieldset>').join('')+
    button('선택한 변경 반영','data-pay-resolve');
   el.append(box);
   const apply=box.querySelector('[data-pay-resolve]');
   const update=()=>{apply.disabled=!pending.conflicts.every(x=>pending.choices[x.id]);};
   for(const option of box.querySelectorAll('[data-pay-conflict-index]'))option.onchange=()=>{
    pending.choices[pending.conflicts[Number(option.dataset.payConflictIndex)].id]=option.value;update();
   };
   update();
   apply.onclick=()=>{
    if(apply.disabled)return;
    const result=buildPayrollMerge(pending.base,active.payDraft,payroll.draft,pending.choices);
    if(result.conflicts.some(x=>!pending.choices[x.id]))return;
    applyPayrollMerge(payroll,result.merged);acceptPay(payroll);draw();
   };
  }
  function valid(n){return n===serial&&identity===a.identity()&&a.ready()&&body?.isConnected;}
  function tell(t){active.messages[ctx.kind]=t;const el=body?.querySelector('[data-extra-status]');if(el)el.textContent=t;}
  function friendlyError(error,fallback){
   const message=error?.message||'';
   return /\bD1_(?:EXEC_)?ERROR\b|too many terms in compound SELECT/i.test(message)?fallback:message||fallback;
  }
  function locked(v){working=v;a.lock?.(v);for(const e of body?.querySelectorAll('input,textarea,select,button')||[])e.disabled=v;}
  async function send(payload){
   const owner=active,hrChange=payload.action==='hr.change.save';
   const cacheKey=requestCacheKey(payload.action);
   let request;
   if(hrChange){
    if(!owner.hrChangeRequest){
     const requestKey=crypto.randomUUID();
     owner.hrChangeRequest={requestKey,body:JSON.stringify({...payload,requestKey}),form:copy(owner.forms.change)};
    }
    request=owner.hrChangeRequest;
   }else{
    const intent=JSON.stringify({...payload,revision:undefined,payrollRevision:undefined,sourceToken:undefined});
    if(!owner[cacheKey]||owner[cacheKey].intent!==intent)owner[cacheKey]={intent,body:JSON.stringify({...payload,requestKey:crypto.randomUUID()})};
    request=owner[cacheKey];
   }
   try{return await a.request('/personnel',{method:'POST',body:request.body});}
   catch(e){
    const status=e.status||e.statusCode;
    if(status>=400&&status<500){
     if(!hrChange)owner[cacheKey]=null;
     else if(status!==401&&status!==403)owner.hrChangeRequest=null;
    }
    throw e;
   }
  }
  function acknowledgeHrChange(){
   const submitted=active.hrChangeRequest.form;
   active.hrChangeRequest=null;
   if(!same(active.forms.change,submitted))return false;
   active.forms.change=freshForms().change;
   active.baseline.change=copy(active.forms.change);
   return true;
  }
  async function refreshHrChange(n){
   const pending=active.hrChangeRequest;
   const query='/personnel?id='+encodeURIComponent(active.person.id)+'&hrChangeReceipt='+encodeURIComponent(pending.requestKey);
   let saved=false;
   try{saved=(await a.request(query)).saved===true;}
   catch(e){
    if(valid(n))active.messages.hr=friendlyError(e,'인사 변동 저장 여부를 확인하지 못했습니다. 다시 조회하거나 이전 저장 요청을 재시도해주세요.');
    return;
   }
   if(!valid(n))return;
   active.messages.hr=saved
    ?(acknowledgeHrChange()?'인사 변동 저장을 확인했습니다.':'이전 인사 변동 저장을 확인했습니다. 새로 작성한 내용은 유지됩니다.')
    :'최신 자료를 확인했습니다. 인사 변동 저장 여부는 확인되지 않았습니다. 이전 저장 요청을 다시 시도할 수 있습니다.';
  }
  function denyPayrollRead(error){
   if(ctx.kind!=='payroll'||![401,403].includes(Number(error.status||error.statusCode)))return false;
   active.payDenied=active.payStale=true;
   if(active.payReference)Object.assign(active.payReference,{loaded:false,html:'',message:'',canRefresh:false,lastResult:null});
   active.messages.payroll=(active.pending?'저장은 완료됐습니다. ':'')+'급여 자료를 조회할 권한이 없습니다. 권한을 확인한 뒤 다시 조회해주세요.';
   return true;
  }
  function checkHrRead(r){
   if(ctx.kind==='hr'&&r.manager===false)throw Object.assign(Error('인사 변동을 조회할 권한이 없습니다.'),{status:403});
   if(ctx.kind==='hr')active.hrDenied=false;
  }
  function denyHrRead(error){
   if(ctx.kind!=='hr'||![401,403].includes(Number(error.status||error.statusCode)))return false;
   active.hrDenied=true;
   active.messages.hr='인사 변동을 조회할 권한이 없습니다. 권한을 확인한 뒤 다시 조회해주세요.';
   return true;
  }
  async function reload(fresh=null,onSuccess){if(working)return;const n=serial;locked(true);try{const r=fresh?.card?fresh:await a.refresh();if(!valid(n))return;checkHrRead(r);setPerson(r.card,r.revision);if(ctx.kind==='payroll'){const p=await a.request('/personnel?id='+encodeURIComponent(active.person.id)+'&payroll=1&month='+active.month);if(!valid(n))return;acceptPay(p);}active.pending=false;active.messages[ctx.kind]='최신 자료를 확인했습니다. 작성 중인 내용은 유지됩니다.';if(ctx.kind==='hr'){
     for(const draft of active.hrEdits?.values()||[])if(draft.needsReload){draft.needsReload=false;draft.error='';}
     if(active.hrChangeRequest)await refreshHrChange(n);
    }
    if(valid(n))onSuccess?.();}catch(e){if(valid(n)&&!denyPayrollRead(e)&&!denyHrRead(e)){if(ctx.kind==='payroll')active.payStale=true;active.messages[ctx.kind]=friendlyError(e,ctx.kind==='payroll'?'월별 급여 자료를 불러오지 못했습니다. 같은 화면에서 다시 조회해주세요.':'최신 자료를 불러오지 못했습니다. 같은 화면에서 다시 조회해주세요.');}}finally{
   working=false;
   if(valid(n)){
    draw();
    const prepReturn=active.payPrepReturn;
    if(!active.payStale&&prepReturn?.month===active.month){
     active.payPrepReturn=null;
     const panel=body.querySelector(prepReturn.selector);
     const trigger=[...panel?.querySelectorAll('[data-pay-prep-date]')||[]].find(control=>control.getAttribute('aria-label')===prepReturn.label);
     const overlap=prepReturn.overlap&&[...panel?.querySelectorAll('[data-pay-prep-overlap]')||[]].find(row=>row.dataset.payPrepOverlap===prepReturn.overlap);
     (trigger||overlap||panel?.querySelector('summary')||body.querySelector('[data-pay-month]'))?.focus();
    }
    if(!active.payStale&&active.focusPayrollReview===active.month){
     active.focusPayrollReview=null;
     const comparison=body.querySelector('[data-pay-attendance-review]');
     if(comparison)comparison.open=true;
     (comparison?.querySelector('summary')||body.querySelector('[data-slip-print]'))?.focus();
    }
   }
  }}
  async function mutate(payload,onAck,onFailure){if(working||ctx.kind==='payroll'&&active.payStale)return;const n=serial;locked(true);try{await send({...payload,id:active.person.id,revision:active.revision});if(!valid(n))return;active[requestCacheKey(payload.action)]=null;if(payload.action.startsWith('salary.term.'))active.payStale=true;const savedMessage=payload.action==='hr.change.save'&&!acknowledgeHrChange()?'이전 인사 변동을 저장했습니다. 새로 작성한 내용은 유지됩니다.':'저장했습니다.';onAck?.();active.pending=true;active.messages[ctx.kind]='저장은 완료됐습니다. 최신 자료를 확인하고 있습니다.';const r=await a.refresh();if(!valid(n))return;checkHrRead(r);setPerson(r.card,r.revision);if(ctx.kind==='payroll'){const p=await a.request('/personnel?id='+encodeURIComponent(active.person.id)+'&payroll=1&month='+active.month);if(!valid(n))return;acceptPay(p);}active.pending=false;active.messages[ctx.kind]=savedMessage;}catch(e){if(valid(n)&&!denyHrRead(e)&&!(active.pending&&denyPayrollRead(e))){if(ctx.kind==='payroll'&&(e.status||e.statusCode)===409){active.payStale=true;active.confirmed=null;}if(!active.pending&&onFailure)onFailure(e);else active.messages[ctx.kind]=(active.pending?'저장은 완료됐습니다. 목록만 다시 불러와주세요. ':'')+friendlyError(e,active.pending?'안내에 따라 최신 자료를 다시 조회해주세요.':'처리하지 못했습니다. 작성 내용은 유지됩니다.');}}finally{working=false;if(valid(n))draw();}}
  function adoptPay(p){active.payConflict=false;active.payDraft=p.draft?copy(p.draft):null;active.payBase=copy(active.payDraft);if(active.payDraft){restorePending(active.payDraft);active.payBase=copy(active.payDraft);}active.payInitial=null;active.payBasis=copy(p.draft?.preparation?.basis||p.preparation?.basis||null);active.basisReview=null;active.payRevision=p.revision;if(!active.payDraft){active.confirmed=null;active.forms.reason='';active.baseline.reason='';}}
  function movePayrollMonth(month,fromPayCompare=false){
   if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month===active.month)return false;
   const previous=active.parkedPayMonths?.get(month);
   if(!fromPayCompare&&!previous&&payrollMonthDirty(active)){
    tell('현재 월과 작성 내용은 유지됩니다. 다른 달의 저장본은 아래 급여 조회에서 확인할 수 있습니다.');return false;
   }
   if(fromPayCompare||previous){
    const parked=active.parkedPayMonths??=new Map();
    const fields=Object.fromEntries(payrollMonthKeys.map(key=>[key,active[key]]));
    const forms=Object.fromEntries(payrollReasonKeys.map(key=>[key,active.forms[key]]));
    const baseline=Object.fromEntries(payrollReasonKeys.map(key=>[key,active.baseline[key]]));
    parked.set(active.month,{...fields,forms,baseline});
    parked.delete(month);
   }
   const denied=active.payDenied;
   active.month=month;
   for(const key of payrollMonthKeys)active[key]=previous?.[key]??null;
   for(const key of payrollReasonKeys){active.forms[key]=previous?.forms[key]||'';active.baseline[key]=previous?.baseline[key]||'';}
   active.payDenied=!!previous||!!denied;active.payStale=active.payDenied;
   return true;
  }
  function render(target,c){if(identity!==a.identity()){reset();identity=a.identity();}body=target;ctx=c;serial++;active=state(c);if(c.kind!=='salary')active.returnToPayroll='';if(active.revision<=c.revision)setPerson(c.person,c.revision);const blockedMonthChange=c.kind==='payroll'&&c.requestedMonth&&c.requestedMonth!==active.month&&((c.fromLedger||c.fromPayCompare)&&active.pending||!movePayrollMonth(c.requestedMonth,c.fromPayCompare));if(blockedMonthChange&&(c.fromLedger||c.fromPayCompare)){active.payReference={month:c.requestedMonth,open:true,loaded:false,html:'',message:''};}if(c.showPayrollRoster)active.rosterOpen=true;if(c.focusDelivery&&!blockedMonthChange)active.focusDelivery=c.requestedMonth;if(c.focusPayrollReview&&!blockedMonthChange)active.focusPayrollReview=c.requestedMonth;draw();if(c.kind==='payroll'&&c.stored&&!blockedMonthChange)void reload(c.freshPayrollPerson);}
  function draw(){if(!body?.isConnected||!active)return;checkConfirmation();body.innerHTML='<div class="personnel-bar"><span data-extra-status role="status">'+esc(active.messages[ctx.kind])+'</span>'+(ctx.kind==='payroll'&&ctx.stored?'':button(active.pending?'저장된 자료 다시 불러오기':'최신 자료 조회','data-extra-reload'))+'</div>'+(active.pending?'<p>추가 저장 전에 저장된 자료를 다시 확인해주세요. 작성 중인 다른 항목은 유지됩니다.</p>':'');body.querySelector('[data-extra-reload]')?.addEventListener('click',reload);
   if(!ctx.stored){body.insertAdjacentHTML('beforeend','<p>기본 인사정보를 먼저 저장해주세요.</p>');return;}
   if(ctx.kind==='salary'){
    const month=active.returnToPayroll;
    if(ctx.manager&&month){
     body.insertAdjacentHTML('beforeend',button(esc(month+' 급여로 돌아가기'),'data-term-payroll-return'));
     body.querySelector('[data-term-payroll-return]').onclick=()=>a.navigateTab('payroll',month);
    }
    salary();
   }else if(ctx.kind==='hr'){if(ctx.manager&&!active.hrDenied)hr();}
   else if(active.payDenied){
    body.insertAdjacentHTML('beforeend','<div class="personnel-bar" data-pay-denied><span>'+esc(active.month)+' 급여</span>'+button('급여 자료 다시 조회','data-extra-reload data-pay-month')+'</div>');
    body.querySelector('[data-pay-month]').onclick=()=>void reload();
   }else payroll();
   if(active.pending||working)for(const e of body.querySelectorAll('input,textarea,select,button:not([data-extra-reload])'))e.disabled=true;
   if(ctx.kind==='payroll'&&active.payStale)for(const control of body.querySelectorAll('[data-pay-content] button'))control.disabled=true;
  }
  function formBind(scope,obj,onChange){for(const e of scope.querySelectorAll('[data-extra]'))e.oninput=()=>{obj[e.dataset.extra]=e.value;onChange?.();};}
  function presetHTML(rows,kind){const names=kind==='deduct'?defaultDeductions:defaultEarnings,missing=missingItems(rows,names),options=kind==='deduct'?missingItems(rows,settlements):[];return '<div class="personnel-bar">'+button('기본 항목 추가','data-default-lines="'+kind+'" '+(!missing.length?'disabled':'')+' title="기존 금액은 유지하고 없는 항목만 추가합니다"')+(kind==='deduct'?'<label>정산 항목 추가<select data-settlement '+(!options.length?'disabled':'')+'><option value="">필요한 항목 선택</option>'+options.map(name=>'<option>'+name+'</option>').join('')+'</select></label>':'')+'</div>';}
 function refreshPresets(rows,kind){body.querySelector('[data-default-lines="'+kind+'"]').disabled=!missingItems(rows,kind==='deduct'?defaultDeductions:defaultEarnings).length;if(kind==='deduct'){const options=missingItems(rows,settlements),select=body.querySelector('[data-settlement]');select.disabled=!options.length;select.innerHTML='<option value="">필요한 항목 선택</option>'+options.map(name=>'<option>'+name+'</option>').join('');}}
 function bindPresets(rows,kind){const add=names=>{const missing=missingItems(rows,names);if(rows.length+missing.length>30){tell('항목은 30개까지 입력할 수 있습니다. 사용하지 않는 빈 항목을 정리해주세요.');return;}if(!missing.length)return;rows.push(...missing.map(name=>line(name)));draw();};body.querySelector('[data-default-lines="'+kind+'"]').onclick=()=>add(kind==='deduct'?defaultDeductions:defaultEarnings);if(kind==='deduct')body.querySelector('[data-settlement]').onchange=e=>{if(settlements.includes(e.target.value))add([e.target.value]);};}
 function linesHTML(rows,kind){return '<div data-lines="'+kind+'">'+rows.map((r,i)=>'<div class="personnel-pay-line" data-line="'+i+'">'+field('항목명',kind+'Name'+i,r.name,'text','maxlength="80"')+field('금액 (원)',kind+'Amount'+i,r.amount,'number','min="'+(kind==='deduct'?'-10000000000':'0')+'" max="10000000000" step="1"')+field('계산방법·산출 근거',kind+'Calculation'+i,r.calculation,'text','maxlength="500" placeholder="'+(kind==='deduct'?'예: 세무사 급여대장 확인액':'예: 월 고정액 / 확인한 시간 × 금액')+'"')+button('항목 삭제','data-remove="'+i+'"')+'</div>').join('')+'</div>'+button('항목 추가','data-add="'+kind+'"')+presetHTML(rows,kind);}
  function bindLines(rows,kind,onChange){bindPresets(rows,kind);const box=body.querySelector('[data-lines="'+kind+'"]');for(const row of box.querySelectorAll('[data-line]')){const i=Number(row.dataset.line);for(const [name,key] of [['Name','name'],['Amount','amount'],['Calculation','calculation']])row.querySelector('[data-extra="'+kind+name+i+'"]').oninput=e=>{rows[i][key]=key==='amount'?(e.target.value===''?'':Number(e.target.value)):e.target.value;if(key==='name')refreshPresets(rows,kind);onChange?.(rows[i],key);};row.querySelector('[data-remove]').onclick=()=>{if(active.payDraft&&(kind==='earn'||kind==='deduct'))armSavedEstimate(active.payDraft);rows.splice(i,1);draw();};}body.querySelector('[data-add="'+kind+'"]').onclick=()=>{if(rows.length>=30){tell('항목은 30개까지 입력할 수 있습니다.');return;}rows.push(line());draw();};}
  function cleanLines(rows){return rows.filter(x=>x.amount!==''||x.calculation.trim()).map(x=>({name:x.name.trim(),amount:x.amount,calculation:x.calculation.trim()}));}
  function termContent(f){return {effective:f.effective,lines:cleanLines(f.lines)};}
  function pendingTerm(){const f=active.forms.term;return !same(termContent(f),termContent(active.baseline.term))&&cleanLines(f.lines).length>0&&(!f.effective||f.effective<=active.month+'-31');}
  function termIssue(){const f=active.forms.term,lines=cleanLines(f.lines);if(!f.effective)return '적용 시작일을 입력해주세요.';if(!lines.length)return '기본급·식대 등 지급 항목의 금액을 입력해주세요.';if(lines.some(x=>!x.name||!Number.isSafeInteger(x.amount)||x.amount<0||x.amount>10000000000))return '입력한 지급 항목의 이름과 금액을 확인해주세요.';if(lines.reduce((n,x)=>n+x.amount,0)>10000000000)return '지급 합계는 100억원 이하로 입력해주세요.';if(lines.some(x=>!x.calculation))return '각 지급 항목의 계산방법을 입력해주세요. 예: 월 고정액';if(!f.reason.trim())return '변경 사유를 입력해주세요. 예: 최초 등록, 연봉계약 변경';return '';}
  function canSaveTerm(){const f=active.forms.term;return !termIssue()&&(!f.original||!same(termContent(f),termContent(f.original))&&same(active.person.salaryTerms?.find(t=>t.id===f.id),f.original));}
  function saveTerm(){if(!canSaveTerm()||working||active.pending)return;const f=active.forms.term;void mutate({action:'salary.term.save',termId:f.id||'',expectedTerm:f.original||null,term:{effective:f.effective,reason:f.reason,lines:cleanLines(f.lines)}},()=>{active.forms.term=freshForms().term;active.baseline.term=copy(active.forms.term);active.termCopy=null;});}
  function pendingTermPanel(el){if(!pendingTerm())return;el.insertAdjacentHTML('beforeend','<div class="personnel-panel" data-pending-term role="status"><strong>작성 중인 급여 기준이 아직 저장되지 않았습니다.</strong><p>'+esc(active.forms.term.effective||'적용일 미입력')+' · '+cleanLines(active.forms.term.lines).map(x=>esc(x.name)+' '+money(x.amount)).join(' / ')+'</p><p>저장하면 이 달에 적용되는 기준을 다시 불러옵니다. 이미 작성한 금액은 비교 후 선택 반영합니다.</p>'+button('작성한 급여 기준 저장','data-pending-term-save '+(!canSaveTerm()?'disabled':''))+button('급여 기준 작성 계속','data-term-continue')+(!canSaveTerm()?'<p>'+esc(termIssue()||'급여 기준에서 최신 내용과 비교해주세요.')+'</p>':'')+'</div>');el.querySelector('[data-pending-term-save]').onclick=saveTerm;el.querySelector('[data-term-continue]').onclick=()=>{
   active.returnToPayroll=active.month;
   a.navigateTab('salary');
  };}
  function legacyComposition(){const d=active.payDraft,b=active.payroll?.preparation?.basis;return !!d&&!!b?.at&&d.earnings.some(x=>x.name==='세전 월급 · 구성 확인 필요')&&active.legacyKept!==JSON.stringify({lines:d.earnings,basis:basisContent(b)});}
  function termDifferences(original,latest,draft){
   const rows=[],text=v=>v||'미입력';
   const add=(label,before,after,input,format=text)=>{
    if(same(before,after)&&(input===undefined||same(before,input)))return;
    rows.push([label,format(before),format(after),input===undefined?'—':format(input)]);
   };
   const amount=value=>value===null||value===undefined||value===''?'미입력':money(value);
   add('적용 시작일',original.effective||'',latest.effective||'',draft.effective||'');
   add('기준 상태',!!original.withdrawn,!!latest.withdrawn,undefined,value=>value?'철회됨':'사용 중');
   add('변경 사유',original.reason||'',latest.reason||'',draft.reason.trim()||undefined);
   const groups=term=>{
    const grouped=new Map();
    for(const row of significantRows(term.lines||[],'earnings')){
     const key=itemKey(row.name);
     if(!grouped.has(key))grouped.set(key,[]);
     grouped.get(key).push(comparableLine(row));
    }
    return grouped;
   };
   const [before,after,input]=[original,latest,draft].map(groups);
   const lineSummary=items=>items.length?items.map(row=>[row.name,amount(row.amount),row.calculation].filter(Boolean).join(' · ')).join('\n'):'없음';
   for(const key of new Set([...before.keys(),...after.keys(),...input.keys()])){
    const values=[before,after,input].map(group=>group.get(key)||[]);
    const name=values.find(items=>items.length)?.[0].name||'항목명 미입력';
    if(values.every(items=>items.length===1)){
     const items=values.map(list=>list[0]);
     add(name+' · 항목명',...items.map(row=>row.name));
     add(name+' · 금액',...items.map(row=>row.amount),amount);
     add(name+' · 산출 근거',...items.map(row=>row.calculation));
    }else add(name,...values,lineSummary);
   }
   return rows.length?'<div class="personnel-table"><table><thead><tr><th scope="col">항목</th><th scope="col">기존 값</th>'+
    '<th scope="col">최신 값</th><th scope="col">내 입력</th></tr></thead><tbody>'+rows.map(([label,...values])=>
     '<tr><th scope="row">'+esc(label)+'</th>'+values.map(value=>'<td style="white-space:pre-line">'+esc(value)+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>':'<p>표시할 항목 차이가 없습니다. 최신 기준을 확인한 뒤 계속할 수 있습니다.</p>';
  }
  function salary(){const f=active.forms.term,p=active.person;body.insertAdjacentHTML('beforeend','<h3>급여 기준·변경 이력</h3><p class="personnel-muted">기본급·식대 등을 여기에서 저장하면 해당 월 급여 초안에 항목별로 불러옵니다. 입사일·근로계약 기간은 유지됩니다.</p><div class="personnel-panel"><div class="personnel-grid">'+field('이 급여를 적용할 시작일','effective',f.effective,'date')+field('변경 사유','reason',f.reason,'text','maxlength="500"')+'</div>'+linesHTML(f.lines,'term')+'<p data-term-total></p>'+button(f.id?'기준 수정 저장':'새 급여 기준 저장','data-term-save class="primary"')+' '+button('새 기준 작성','data-term-new')+' '+button('복사 취소','data-term-copy-cancel hidden')+' '+button('작성 취소','data-term-discard hidden')+'<p data-term-status role="status"></p></div><div data-term-list></div>');
   const latest=f.id?p.salaryTerms?.find(t=>t.id===f.id):null,hasConflict=!!(latest&&!same(latest,f.original));
   const cancelCopy=body.querySelector('[data-term-copy-cancel]'),discard=body.querySelector('[data-term-discard]');
   const unchangedCopy=()=>!!active.termCopy&&same(f,active.termCopy.initial);
   const hasTermEdits=()=>{
    const initial=active.termCopy?.initial||active.baseline.term;
    return !same([f.effective,f.reason,f.lines],[initial.effective,initial.reason,initial.lines]);
   };
   const total=()=>{
    cancelCopy.hidden=!unchangedCopy();
    discard.hidden=!hasTermEdits();
    body.querySelector('[data-term-total]').textContent='월 세전 합계 '+money(f.lines.reduce((n,x)=>n+Number(x.amount||0),0));
    body.querySelector('[data-term-save]').disabled=!canSaveTerm();
    body.querySelector('[data-term-status]').textContent=hasConflict?'최신 기준과 비교한 뒤 저장할 수 있습니다.':
     termIssue()||(canSaveTerm()?'아직 저장되지 않았습니다. 급여 기준 저장 버튼을 눌러주세요.':'저장된 급여 기준과 같은 내용입니다.');
    const values=body.querySelector('[data-term-conflict-values]');
    if(values)values.innerHTML=termDifferences(f.original,latest,f);
   };formBind(body.querySelector('.personnel-panel'),f,total);bindLines(f.lines,'term',total);total();body.querySelector('[data-term-save]').onclick=saveTerm;
   body.querySelector('[data-term-new]').onclick=()=>{if(!same(f,active.baseline.term)){tell('작성한 급여 기준을 저장하거나 작성 취소를 선택해주세요.');return;}active.forms.term=freshForms().term;active.baseline.term=copy(active.forms.term);active.termCopy=null;draw();};
   function resetTermDraft(){
    const copied=active.termCopy,sourceId=copied?.sourceId||f.id;
    const previous=copied?.previous||freshForms().term;
    active.forms.term=previous;active.baseline.term=copied?.previousBaseline||copy(previous);active.termCopy=null;
    draw();
    const row=[...body.querySelectorAll('[data-term-row]')].find(row=>row.dataset.termRow===sourceId);
    const target=row?.querySelector(copied?'[data-term-copy]':'[data-term-edit]')||row||body.querySelector('[data-term-new]');
    target?.focus();
   }
   cancelCopy.onclick=()=>{
    if(working||active.pending||!unchangedCopy())return;
    resetTermDraft();
    tell('복사를 취소했습니다.');
   };
   discard.onclick=async()=>{
    const owner=active,n=serial;
    const currentForm=()=>valid(n)&&ctx.manager&&discard.isConnected&&active===owner&&active.forms.term===f&&!working&&!active.pending;
    if(!currentForm()||!hasTermEdits())return;
    const confirmed=await g.ClinicDialog.confirm({message:'작성 중인 이 급여 기준을 버릴까요?',confirmLabel:'작성 내용 버리기',destructive:true,valid:currentForm});
    if(!confirmed||!currentForm())return;
    resetTermDraft();
    tell('작성 중인 급여 기준을 취소했습니다.');
   };
   if(hasConflict){
    const compare=document.createElement('div');compare.className='personnel-panel';compare.dataset.termConflict='';
    compare.innerHTML='<h4>변경된 급여 기준 비교</h4><div data-term-conflict-values>'+termDifferences(f.original,latest,f)+'</div>'+
     button('최신 기준 사용','data-term-server')+' '+button('내 작성 내용으로 계속','data-term-local '+(latest.withdrawn?'disabled':''));
    body.querySelector('[data-term-list]').before(compare);
    body.querySelector('[data-term-save]').disabled=true;
    compare.querySelector('[data-term-server]').onclick=()=>{active.forms.term={...copy(latest),original:copy(latest),reason:''};active.baseline.term=copy(active.forms.term);draw();};
    compare.querySelector('[data-term-local]').onclick=()=>{f.original=copy(latest);draw();};
   }
   const rehiredOn=p.employmentPeriods?.length>1?p.profile.joined:'';
   const scope=rehiredOn?(p.profile.employmentId||'rehire:'+rehiredOn):'';
   const applies=t=>(t.employmentScope||'')===scope&&(!rehiredOn||t.effective>=rehiredOn)&&(!p.profile?.left||t.effective<=p.profile.left);
   if(rehiredOn)body.querySelector('[data-term-list]').insertAdjacentHTML('beforebegin','<p class="personnel-muted">재입사일 '+esc(rehiredOn)+' 이후 현재 재직 차수로 저장한 기준을 사용합니다. 이전 기준을 쓰려면 복사한 뒤 적용일과 사유를 확인해 저장하세요.</p>');
   const current=(p.salaryTerms||[]).filter(t=>!t.withdrawn&&t.effective<=today()&&applies(t)).sort((a,b)=>b.effective.localeCompare(a.effective))[0];const list=body.querySelector('[data-term-list]');list.innerHTML=(p.salaryTerms||[]).slice().sort((a,b)=>b.effective.localeCompare(a.effective)).map(t=>'<article class="personnel-panel" data-term-row="'+esc(t.id)+'" tabindex="-1"><strong>'+(t.withdrawn?'이전 이력':rehiredOn&&!applies(t)?'이전 기준 · 재확인 필요':t.id===current?.id?'현재 적용':t.effective>today()?'앞으로 적용':'이전 이력')+' · '+esc(t.effective)+'부터 · 월 '+money(t.total)+(t.withdrawn?' · 철회됨':'')+'</strong><p>'+t.lines.map(x=>esc(x.name)+' '+money(x.amount)).join(' / ')+'</p><p>'+esc(t.reason)+'</p>'+
    '<details data-term-calculations><summary>산출 근거 보기</summary><dl>'+t.lines.map(x=>'<dt><strong>'+esc(x.name)+'</strong></dt><dd><pre>'+esc(x.calculation||'미기록')+'</pre></dd>').join('')+'</dl></details>'+(!t.withdrawn?button('이 기준 수정','data-term-edit="'+esc(t.id)+'"')+' '+button(rehiredOn&&!applies(t)?'재입사 기준으로 복사':'새 적용일로 복사','data-term-copy="'+esc(t.id)+'"')+' '+button('기준 철회','data-term-withdraw="'+esc(t.id)+'" aria-expanded="'+String(active.termWithdrawal?.term.id===t.id)+'"'):(t.withdrawReason?'<p>철회 사유 · '+esc(t.withdrawReason)+'</p>':''))+'</article>').join('')||'<p>저장된 급여 기준이 없습니다. 위에서 항목을 입력하고 ‘새 급여 기준 저장’을 눌러주세요.</p>';
   for(const b of list.querySelectorAll('[data-term-edit],[data-term-copy]'))b.onclick=()=>{
    if(!same(f,active.baseline.term)){tell('작성한 급여 기준을 저장하거나 작성 취소를 선택해주세요.');return;}
    const sourceId=b.dataset.termCopy,t=p.salaryTerms.find(t=>t.id===(sourceId||b.dataset.termEdit));
    const next={...copy(t),original:copy(t),reason:'',...(sourceId?{id:'',original:null,effective:rehiredOn&&!applies(t)?rehiredOn:today()}: {})};
    active.termCopy=sourceId?{sourceId,initial:copy(next),previous:copy(f),previousBaseline:copy(active.baseline.term)}:null;
    active.forms.term=next;active.baseline.term=sourceId?freshForms().term:copy(next);
    draw();body.querySelector('[data-extra=effective]')?.focus();
   };
   for(const b of list.querySelectorAll('[data-term-withdraw]'))b.onclick=()=>{
    if(working||active.pending)return;
    if(active.termWithdrawal?.term.id!==b.dataset.termWithdraw){
     if(active.termWithdrawal?.reason.trim()){
      list.querySelector('[data-withdraw-status]').textContent='작성 중인 철회 사유를 확정하거나 취소해주세요.';
      list.querySelector('[data-withdraw-reason]')?.focus();
      return;
     }
     const term=p.salaryTerms.find(t=>t.id===b.dataset.termWithdraw&&!t.withdrawn);
     if(!term)return;
     active.termWithdrawal={term:copy(term),reason:'',error:'',needsReload:false};
     draw();
    }
    body.querySelector('[data-withdraw-reason]')?.focus();
   };
   if(active.termWithdrawal)renderTermWithdrawal(list,p.salaryTerms||[]);
  }
  function renderTermWithdrawal(list,terms){
   const draft=active.termWithdrawal,id=draft.term.id;
   const trigger=[...list.querySelectorAll('[data-term-withdraw]')].find(button=>button.dataset.termWithdraw===id);
   const current=terms.find(term=>term.id===id&&!term.withdrawn);
   const changed=!!current&&!same(current,draft.term);
   const panel=document.createElement('div');
   panel.setAttribute('data-term-withdraw-form','');
   panel.innerHTML='<label>철회 사유<textarea rows="2" maxlength="500" data-withdraw-reason>'+esc(draft.reason)+'</textarea></label>'+
    '<p role="status" data-withdraw-status>'+esc(!current?'이미 철회되었거나 해당 급여 기준을 찾을 수 없습니다.':changed?'급여 기준이 변경되었습니다. 위에 표시된 최신 기준을 확인해주세요.':draft.error)+'</p>'+
    (!current?'':changed?button('최신 기준으로 확인','data-withdraw-use-current'):draft.needsReload?button('최신 기준 조회','data-withdraw-reload'):button('철회 확정','data-withdraw-submit class="primary"'))+
    ' '+button('취소','data-withdraw-cancel');
   (trigger?.closest('article')||list).append(panel);
   const reason=panel.querySelector('[data-withdraw-reason]'),submit=panel.querySelector('[data-withdraw-submit]');
   const ready=()=>!!draft.reason.trim()&&!working&&!active.pending;
   if(submit)submit.disabled=!ready();
   reason.oninput=()=>{draft.reason=reason.value;if(submit)submit.disabled=!ready();};
   panel.querySelector('[data-withdraw-cancel]').onclick=()=>{
    active.termWithdrawal=null;draw();
    [...body.querySelectorAll('[data-term-withdraw]')].find(button=>button.dataset.termWithdraw===id)?.focus();
   };
   panel.querySelector('[data-withdraw-reload]')?.addEventListener('click',async()=>{
    await reload(null,()=>{draft.needsReload=false;draft.error='';});
    if(active?.termWithdrawal===draft)(body.querySelector('[data-withdraw-use-current]')||body.querySelector('[data-withdraw-reason]'))?.focus();
   });
   panel.querySelector('[data-withdraw-use-current]')?.addEventListener('click',()=>{
    draft.term=copy(current);draft.needsReload=false;draft.error='';draw();
    body.querySelector('[data-withdraw-reason]')?.focus();
   });
   if(submit)submit.onclick=async()=>{
    if(!ready())return;
    draft.error='';
    await mutate({action:'salary.term.withdraw',termId:id,expectedTerm:draft.term,reason:draft.reason.trim()},()=>{
     active.termWithdrawal=null;
    },e=>{
     draft.needsReload=(e.status||e.statusCode)===409;
     draft.error=friendlyError(e,'철회하지 못했습니다. 작성한 사유는 유지됩니다.');
    });
    if(active?.termWithdrawal===draft)body.querySelector('[data-withdraw-reason]')?.focus();
   };
  }
  function hr(){const f=active.forms.change,p=active.person;body.insertAdjacentHTML('beforeend','<h3>입사·퇴사 확인</h3><p class="personnel-muted">체크는 처리 여부만 기록합니다. 계정 권한·근무표는 연결 화면에서 별도로 변경합니다.</p><div data-checks></div><details class="personnel-panel" data-hr-form open><summary>인사 변동 등록</summary><p>오늘까지의 변동은 현재 직무·재직 상태와 이력을 함께 저장합니다. 미래 변동은 예정 이력으로 저장하며, 적용일 이후 목록에서 반영합니다. 계정 권한과 근무표·퇴사일은 변경하지 않습니다.</p><div class="personnel-grid">'+field('적용일','effective',f.effective,'date')+'<label>변동 항목<select data-extra="kind">'+Object.entries(kinds).map(([k,l])=>'<option value="'+k+'" '+(f.kind===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+field('변경 내용','value',f.value,'text','maxlength="300"')+field('사유','reason',f.reason,'text','maxlength="500"')+'</div>'+button('인사 변동 저장','data-hr-save class="primary"')+'</details><div data-changes></div>');
   const box=body.querySelector('[data-checks]');box.innerHTML=Object.entries(tasks).map(([key,[label,tab]])=>{const x=p.hrChecklist?.[key]||{};return '<div class="personnel-panel"><div class="personnel-bar"><label><input type="checkbox" data-check="'+key+'" '+(x.done?'checked':'')+'> '+label+'</label>'+button(relatedLabels[tab],'data-go="'+tab+'" data-check-task="'+esc(key)+'"')+'</div>'+field('확인 메모','check-'+key,active.forms.checkNotes[key]??x.note??'','text','maxlength="500"')+button('확인 내용 저장','data-check-save="'+key+'"')+'</div>';}).join('');
   for(const group of ['join','exit']){const section=document.createElement('details');section.className='personnel-panel';const owner=active;section.open=owner.checkGroups?.[group]??(group===(p.status==='retired'?'exit':'join'));section.ontoggle=()=>{if(section.isConnected)(owner.checkGroups??={})[group]=section.open;};section.innerHTML='<summary>'+(group==='join'?'입사 확인':'퇴사 확인')+'</summary>';for(const el of [...box.children])if(el.querySelector('[data-check^="'+group+'."]'))section.append(el);box.append(section);}
   for(const [key] of Object.entries(tasks)){const el=box.querySelector('[data-extra="check-'+key+'"]'),check=box.querySelector('[data-check="'+key+'"]'),save=box.querySelector('[data-check-save="'+key+'"]'),base=p.hrChecklist?.[key]||{},notes=active.forms.checkNotes;
    check.checked=notes[key+'.done']??!!base.done;
    const sync=()=>{if(el.value.trim()===(base.note||'').trim())delete notes[key];else notes[key]=el.value;if(check.checked===!!base.done)delete notes[key+'.done'];else notes[key+'.done']=check.checked;save.disabled=working||active.pending||!(key in notes||key+'.done' in notes);};
    el.oninput=check.onchange=sync;sync();save.onclick=async()=>{sync();if(save.disabled)return;const y=g.scrollY,owner=active,host=body;for(const section of box.querySelectorAll('details'))(owner.checkGroups??={})[section.querySelector('[data-check]').dataset.check.split('.')[0]]=section.open;await mutate({action:'hr.check.save',task:key,done:check.checked,note:el.value.trim()},()=>{delete notes[key];delete notes[key+'.done'];});if(owner===active&&body===host&&body.isConnected&&ctx.kind==='hr'){body.querySelector('[data-check="'+key+'"]')?.focus({preventScroll:true});g.scrollTo({top:y,behavior:'instant'});}};}
   for(const b of box.querySelectorAll('[data-go]'))b.onclick=()=>{
    for(const section of box.querySelectorAll('details'))(active.checkGroups??={})[section.querySelector('[data-check]').dataset.check.split('.')[0]]=section.open;
    a.navigateTab(b.dataset.go,undefined,b.dataset.checkTask);
   };
   const hrSave=body.querySelector('[data-hr-save]');
   if(active.hrChangeRequest)hrSave.textContent='이전 저장 요청 다시 시도';
   const syncChange=()=>{hrSave.disabled=working||active.pending||!active.hrChangeRequest&&(!f.effective||!f.value.trim()||!f.reason.trim());};
   formBind(body.querySelector('[data-hr-form]'),f,syncChange);syncChange();
   hrSave.onclick=()=>{
    if(hrSave.disabled)return;
    void mutate({action:'hr.change.save',applyCurrent:f.effective<=today(),change:{effective:f.effective,kind:f.kind,value:f.value},reason:f.reason});
   };
   renderHrChanges(body.querySelector('[data-changes]'),p.hrChanges||[]);
  }
  function renderHrChanges(box,changes){
   const edits=active.hrEdits??=new Map(),openable=x=>!x.appliedAt&&!x.withdrawnAt;
   const openHistories=active.openHrHistories??=new Set();
   const summary=x=>[x.effective,kinds[x.kind],x.value].join(' · ');
   for(const change of changes.slice().sort((a,b)=>b.effective.localeCompare(a.effective))){
    const {id}=change,available=openable(change),version=change.changeVersion||0;
    const status=change.withdrawnAt?'철회':change.appliedAt?'현재 정보 반영 완료':change.effective>today()?'예정':'반영 대기';
    const row=document.createElement('article');
    row.className='personnel-panel';row.dataset.hrChange=id;row.tabIndex=-1;
    row.innerHTML='<strong>'+esc(change.effective+' · '+kinds[change.kind]+' · '+status)+'</strong><p>'+esc(change.value)+'</p><p>'+esc(change.reason)+'</p>'+
     (change.updateReason?'<p>최근 수정 사유 · '+esc(change.updateReason)+'</p>':'')+
     (change.withdrawReason?'<p>철회 사유 · '+esc(change.withdrawReason)+'</p>':'')+
     (available?'<div class="personnel-bar">'+button('수정','data-hr-edit')+button('철회','data-hr-withdraw')+
      (change.effective<=today()?button('현재 정보에 반영','data-hr-apply="'+esc(id)+'"'):'')+'</div>':'');
    box.append(row);
    a.mountHrHistory?.(row,change,openHistories.has(id),opened=>{if(opened)openHistories.add(id);else openHistories.delete(id);});
    function open(mode){
     const key=id+'|'+mode;
     if(!edits.has(key))edits.set(key,{...changeValues(change),base:copy(change),reason:'',mode});
     active.hrEdit=key;draw();
     body.querySelector('[data-hr-change="'+CSS.escape(id)+'"] [data-hr-change-editor] input')?.focus();
    }
    if(available){
     row.querySelector('[data-hr-edit]').onclick=()=>open('update');
     row.querySelector('[data-hr-withdraw]').onclick=()=>open('withdraw');
     const apply=row.querySelector('[data-hr-apply]');
     if(apply)apply.onclick=()=>void mutate({action:'hr.change.apply',changeId:id,changeVersion:version});
    }
    const key=active.hrEdit,draft=edits.get(key);
    if(!draft||key!==id+'|'+draft.mode)continue;
    const updating=draft.mode==='update',changed=version!==(draft.base.changeVersion||0);
    const editor=document.createElement('div');editor.className='personnel-panel';editor.dataset.hrChangeEditor='';
    editor.innerHTML=(!available?'<p role="status">이미 처리된 인사 변동입니다. 작성한 내용은 아래에서 확인할 수 있습니다.</p>':
     changed?'<p role="status">다른 곳에서 이 인사 변동을 변경했습니다.</p><p>작성 시작 시 · '+esc(summary(draft.base))+
      '</p><p>최신 저장 내용 · '+esc(summary(change))+'</p>'+button('최신 내용 확인','data-hr-edit-rebase'):'')+
     '<div class="personnel-grid">'+(updating?field('적용일','effective',draft.effective,'date')+
      '<label>변동 항목<select data-extra="kind">'+Object.entries(kinds).map(([k,l])=>'<option value="'+k+'" '+(draft.kind===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
      field('변경 내용','value',draft.value,'text','maxlength="300"'):'')+
     field(updating?'수정 사유':'철회 사유','reason',draft.reason,'text','maxlength="500"')+'</div>'+
     (draft.error?'<p role="status" data-hr-edit-error>'+esc(draft.error)+'</p>':'')+
     '<div class="personnel-bar">'+button('닫기','data-hr-edit-close')+
     (draft.needsReload?button('최신 인사 변동 다시 조회','data-hr-edit-reload'):'')+
     (available?button(updating?'수정 저장':'철회 저장','data-hr-edit-save class="primary"'):'')+'</div>';
    row.append(editor);
    const save=editor.querySelector('[data-hr-edit-save]');
    const sync=()=>{if(save)save.disabled=changed||draft.needsReload||working||active.pending||!draft.reason.trim()||
     (updating&&(!draft.effective||!draft.value.trim()||same(changeValues(draft),changeValues(change))));};
    formBind(editor,draft,sync);sync();
    if(!available)for(const input of editor.querySelectorAll('input,select'))input.disabled=true;
    editor.querySelector('[data-hr-edit-close]').onclick=()=>{
     active.hrEdit=null;
     if(!changeEdited(draft))edits.delete(key);
     draw();
     const row=body.querySelector('[data-hr-change="'+CSS.escape(id)+'"]');
     (row?.querySelector(updating?'[data-hr-edit]':'[data-hr-withdraw]')||row)?.focus();
    };
    const reloadChange=editor.querySelector('[data-hr-edit-reload]');
    if(reloadChange)reloadChange.onclick=async()=>{
     const owner=active;
     await reload();
     if(active===owner&&ctx.kind==='hr'){
      const current=body.querySelector('[data-hr-change="'+CSS.escape(id)+'"]');
      (current?.querySelector('[data-hr-edit-rebase],[data-hr-edit-reload],[data-hr-edit-save]')||current)?.focus();
     }
    };
    const rebase=editor.querySelector('[data-hr-edit-rebase]');
    if(rebase)rebase.onclick=()=>{
     for(const name of ['effective','kind','value'])if(draft[name]===draft.base[name])draft[name]=change[name];
     draft.base=copy(change);draw();
     body.querySelector('[data-hr-change="'+CSS.escape(id)+'"] [data-hr-change-editor] [data-extra=reason]')?.focus();
    };
    if(save)save.onclick=async()=>{
     if(save.disabled)return;
     const owner=active;
     await mutate({action:'hr.change.'+draft.mode,changeId:id,changeVersion:version,reason:draft.reason.trim(),...(updating?{change:changeValues(draft)}:{})},()=>{
      edits.delete(key);owner.hrEdit=null;
     },error=>{
      draft.needsReload=Number(error.status||error.statusCode)===409;
      draft.error=friendlyError(error,'처리하지 못했습니다. 입력한 내용을 유지했습니다.');
      tell(draft.error);
     });
     if(active===owner&&ctx.kind==='hr'){
      const selector='[data-hr-change="'+CSS.escape(id)+'"]';
      const current=body.querySelector(selector);
      (current?.querySelector('[data-hr-edit-reload]')||current?.querySelector('[data-hr-edit-save]')||current)?.focus({preventScroll:true});
     }
    };
   }
  }
  const absencePayLabels={paid:'유급',unpaid:'무급',review:'급여 정산에서 확인'};
  const absenceKindLabels={absent:'결근',excused:'기타 미근무 승인'};
  const pendingAbsencePay=p=>(p?.absences||[]).filter(x=>x.payTreatment==='review');
  const kst=x=>new Date(Date.parse(x)+32400000).toISOString().slice(0,16).replace('T',' ');
  const remainingWorkLabel=x=>x?'남은 근무 '+kst(x.startAt)+' ~ '+kst(x.endAt)+' · '+x.minutes+'분':'';
  const pendingLeavePay=p=>(p?.leaves||[]).filter(x=>x.paid==='review'&&['approved','cancel_pending'].includes(x.status));
  const payLeaveName=x=>({maternity:'출산전후휴가',partner:'배우자 출산전후휴가',parental:'육아휴직',family:'가족돌봄휴가',reduced:'근로시간 단축'}[x.category]||(x.hourly?'시간 연차':{annual:'연차',sick:'병가',other:'기타 휴가'}[x.type]||x.type));
  const payPeriodName=x=>({family:'가족돌봄휴직',other:'기타 휴직'}[x.category]||payLeaveName(x));
  const payPeriods=p=>(p.leavePeriods||[]).map(x=>({date:x.from+' ~ '+x.to,label:payPeriodName(x)+' · '+absencePayLabels[x.paid]}));
  const canOpenPayAttendance=()=>ctx.manager&&ctx.attendanceManager!==false&&!!active.person.userId;
  const isPayDate=date=>/^\d{4}-\d{2}-\d{2}$/.test(date);
  const payOverlapTypes=['leave_overlap','leave_period_conflict','absence_overlap'];
  function payPrepDayLink(date,label,action='근태 열기'){
   if(!canOpenPayAttendance()||!isPayDate(date))return '';
   return ' '+button(action,'data-pay-prep-date="'+esc(date)+'" aria-label="'+esc(date+' '+label+' '+action)+'"');
  }
  function payPrepIssueLink(issue){
   if(!payOverlapTypes.includes(issue.type))return payPrepDayLink(issue.date,issue.label);
   if(!canOpenPayAttendance()||!isPayDate(issue.date))return '';
   return ' <span tabindex="-1" data-pay-prep-overlap="'+esc(issue.type+'|'+issue.date)+'"><small>연결된 기록 확인 중…</small></span>';
  }
  function payCheckDates(p){
   const section=(title,rows,name)=>rows.length?'<p><strong>'+title+'</strong><br>'+rows.map(x=>{
    const label=name(x);
    return esc(x.date+' · '+label)+(payOverlapTypes.includes(x.type)?payPrepIssueLink(x):payPrepDayLink(x.date,label));
   }).join('<br>')+'</p>':'';
   const items=section('급여 반영을 확인할 미출근',pendingAbsencePay(p),x=>[x.label,remainingWorkLabel(x.remainingWork)].filter(Boolean).join(' · '))+section('급여 반영을 확인할 승인 휴가',pendingLeavePay(p),payLeaveName)+section('휴가와 실제 근무가 겹친 날짜',p.issues.filter(x=>['leave_overlap','leave_period_conflict'].includes(x.type)),x=>x.label)+section('미출근과 실제 근무가 겹친 날짜',p.issues.filter(x=>x.type==='absence_overlap'),x=>x.label)+section('장기 휴직의 급여 반영 확인',payPeriods(p),x=>x.label);
   return items?'<div data-pay-pending-absence>'+items+'<p>해당 일자의 급여 처리 결과나 근거를 아래에 남겨주세요.</p></div>':'';
  }
  const workBasisText=x=>x.from+' ~ '+x.to+' · '+({employee:'직원',owner:'원장·사업주',other:'기타'}[x.kind]||'')+' · 주 '+x.weeklyHours+'시간 · 주휴일 '+(['일','월','화','수','목','금','토'][x.weeklyHoliday]||'미지정');
  function workBasisDetails(periods){
   if(!periods?.length)return '';
   return '<div data-pay-work-basis><b>해당 월 근무 기준</b>'+periods.map((period,index)=>'<p>'+esc(workBasisText(period))+
    (ctx.manager&&active.person.userId&&isPayDate(period.from)?' '+button('근무 기준 열기','data-pay-work-open="'+index+
     '" aria-label="'+esc(period.from+' ~ '+period.to+' 근무 기준 열기')+'"')+' <small data-pay-work-status role="status"></small>':'')+'</p>').join('')+'</div>';
  }
  function criterionDetails(kind,basis){
   if(kind==='work')return basis?.length?basis.map(x=>'<p>'+esc(workBasisText(x))+'</p>').join(''):'근무 기준 없음';
   const terms=[...(basis?.at?[basis.at]:[]),...(basis?.changes||[])];
   const criterion=x=>'<p>'+esc(x.effective)+' 적용 · 월 '+money(x.total)+'</p><ul>'+x.lines.map(line=>'<li>'+esc(line.name)+' '+money(line.amount)+(line.calculation?' · '+esc(line.calculation):'')+'</li>').join('')+'</ul>';
   return (basis?.legacy!=null?'<p>연도별 세전 월급 '+money(basis.legacy)+'</p>':'')+(terms.length?terms.map(criterion).join(''):basis?.legacy==null?'급여 기준 없음':'');
  }
  function preparation(p){if(!p)return '';const b=p.basis,at=b.at,profile=p.profile;const basisNotice=b.splitEmployment?'이 달에는 두 재직 차수가 있습니다. 기간별 금액과 계산 근거를 확인해 입력하세요.':b.rehiredOn&&!at?'현재 재직 차수의 적용 급여 기준이 없습니다. 급여 기준에서 새로 저장하거나 이전 기준을 복사해 확인하세요.':'';return '<div class="personnel-panel"><h3>급여 준비 자료 · '+esc(p.month)+'</h3>'+(basisNotice?'<p data-rehire-pay-notice>'+esc(basisNotice)+'</p>':'')+(p.employmentOutside?'<p data-pay-outside-employment><strong>재직 기간 밖 · '+(p.employmentOutside==='before'?'입사 전':p.employmentOutside==='gap'?'퇴직과 재입사 사이':'퇴직 후')+'</strong><br>소급 지급이나 차액 정산이 필요한 경우 지급 항목과 근거를 직접 입력해주세요.</p>':'<p>'+(at?esc(at.effective)+' 적용 · 월 '+money(at.total):b.legacy!=null?'이전 연도별 총액 '+money(b.legacy)+' · 기본급·식대 구성 미등록':'급여 기준 미등록')+'</p>')+(at?'<p>적용 구성: '+at.lines.map(x=>esc(x.name)+' '+money(x.amount)).join(' / ')+'</p>':'<p>급여 기준에서 기본급·식대를 저장하면 항목별로 불러올 수 있습니다.</p>')+'<p>'+(p.linked?'근태 '+p.days+'건 · 실제 '+p.minutes+'분 · 확인된 연장 '+p.overtime+'분 / 휴일 '+p.holiday+'분 / 야간 '+p.night+'분':'근태 계정 미연결')+'</p><p>'+(!p.closed?'근태 미마감 · ':'근태 마감 완료 · ')+'정산 미확정 '+p.unreviewed+'건 · 확인할 업무 '+p.issues.length+'건</p>'+workBasisDetails(p.workBasis)+payPeriods(p).map(x=>'<p>'+esc(x.date+' · '+x.label)+'</p>').join('')+(b.changes.length?'<p>월중 급여 변경: '+b.changes.map(t=>esc(t.effective)+' '+money(t.total)).join(' / ')+' · 기간별 금액과 산출 근거를 확인해주세요.</p>':'')+(profile.joined?.startsWith(p.month)||profile.left?.startsWith(p.month)?'<p>월중 입사·퇴사: '+esc(profile.joined||'')+' / '+esc(profile.left||'')+' · 일할 계산 기준을 확인해주세요.</p>':'')+preparationAttendance(p)+'</div>';}
  function preparationAttendance(p){
   const row=(date,label,details=[])=>'<p>'+esc([date,label,...details].filter(Boolean).join(' · '))+payPrepDayLink(date,label)+'</p>';
   return '<details data-pay-prep-attendance '+(active.payPrepOpenMonth===active.month?'open':'')+'><summary>근태 확인 항목·휴가 보기</summary>'+
    (p.absences||[]).map(x=>row(x.date,x.label,[remainingWorkLabel(x.remainingWork),absencePayLabels[x.payTreatment]])).join('')+
    p.issues.map(x=>'<p>'+esc(x.date+' · '+x.label)+payPrepIssueLink(x)+'</p>').join('')+
    p.leaves.map(x=>row(x.date,payLeaveName(x),[x.minutes?x.minutes+'분':'',absencePayLabels[x.paid],
     ({approved:'승인',cancel_pending:'취소 대기',pending:'승인 대기',cancelled:'취소',rejected:'반려',withdrawn:'철회'}[x.status]||x.status)])).join('')+'</details>';
  }
  function payOverlapLinks(issues,type,date,userId){
   const records=new Map();
   for(const item of issues){
    if(item.type!==type||item.date!==date||item.userId!==userId)continue;
    if(type==='leave_period_conflict'&&isPayDate(item.recordDate)){
     if(item.recordedOverlap)records.set(item.recordDate,true);
     else if(item.scheduledOverlap&&!records.has(item.recordDate))records.set(item.recordDate,false);
    }
    for(const row of item.records||[])if(isPayDate(row.date))records.set(row.date,true);
   }
   const context=type==='absence_overlap'?'미출근':'휴가';
   return [...records].sort(([left],[right])=>left.localeCompare(right)).map(([recordDate,actual])=>{
    const recordLabel=actual?'출퇴근 기록일':'근무표 날짜',action=actual?'출퇴근 기록 열기':'근무표 열기';
    return '<br><small>'+esc(recordLabel+' '+recordDate)+'</small>'+payPrepDayLink(recordDate,context+' '+date,action);
   }).join('');
  }
  function bindPreparationAttendance(el){
   const panel=el.querySelector('[data-pay-prep-attendance]'),owner=active,month=active.month,n=serial,userId=active.person.userId;
   const slots=[...el.querySelectorAll('[data-pay-prep-overlap]')];
   const current=()=>valid(n)&&el.isConnected&&active===owner&&active.month===month&&!active.payStale&&canOpenPayAttendance();
   let loading=false,loaded=false;
   async function readOverlaps(){
    if(loading||!current()||!slots.length)return;
    loading=true;loaded=true;
    for(const slot of slots)slot.innerHTML='<small>연결된 기록 확인 중…</small>';
    try{
     const r=await a.request('/attendance?month='+encodeURIComponent(month)+'&userId='+encodeURIComponent(userId));
     if(!current())return;
     for(const slot of slots){
      const [type,date]=slot.dataset.payPrepOverlap.split('|');
      slot.innerHTML=r.manager&&r.month===month
       ?payOverlapLinks(r.issues||[],type,date,userId)||'<small>최신 근태에 연결할 겹친 기록이 없습니다.</small>'
       :'<small>근태 조회 권한을 확인해주세요.</small>';
     }
    }catch(e){
     if(!current())return;
     const denied=[401,403].includes(Number(e?.status||e?.statusCode));
     for(const slot of slots)slot.innerHTML=denied?'<small>근태 조회 권한을 확인해주세요.</small>'
      :'<small>연결된 근태 기록을 불러오지 못했습니다.</small> '+button('근태 다시 조회','data-pay-prep-overlap-retry');
    }finally{loading=false;}
   }
   panel.ontoggle=()=>{
    if(!panel.isConnected||active!==owner)return;
    owner.payPrepOpenMonth=panel.open?month:'';
    if(panel.open&&!loaded)void readOverlaps();
   };
   if(panel.open||slots.some(slot=>!panel.contains(slot)))void readOverlaps();
   el.addEventListener('click',event=>{
    const control=event.target.closest('button');
    if(!control||working||active.pending||!current())return;
    if(control.hasAttribute('data-pay-prep-overlap-retry')){void readOverlaps();return;}
    const date=control.dataset.payPrepDate;
    if(!isPayDate(date))return;
    const fromSummary=panel.contains(control);
    if(fromSummary)owner.payPrepOpenMonth=month;
    owner.payPrepReturn={month,selector:fromSummary?'[data-pay-prep-attendance]':'[data-pay-pending-absence]',
     label:control.getAttribute('aria-label'),overlap:control.closest('[data-pay-prep-overlap]')?.dataset.payPrepOverlap};
    owner.payStale=true;
    a.openAttendance(month,true,date);
   });
  }
  function basisRows(){const r=active.basisReview,d=active.payDraft;if(!r||!d)return [];const old=basisLines(r.from),latest=basisLines(r.to),keys=[...new Set([...old,...latest].map(x=>itemKey(x.name)))],out=[];
   const legacy=d.earnings.map((x,index)=>({x,index})).filter(({x})=>x.name==='세전 월급 · 구성 확인 필요');
   if(legacy.length&&r.to.at){const collision=legacy.length!==1||latest.some(x=>d.earnings.some(y=>y.name!=='세전 월급 · 구성 확인 필요'&&itemKey(y.name)===itemKey(x.name)));return [{key:'legacy-composition',label:'연도별 총액을 급여 구성으로 전환',ambiguous:collision,index:legacy[0].index,before:copy(legacy[0].x),afterLines:copy(latest)}];}
   for(const key of keys){const before=old.filter(x=>itemKey(x.name)===key),after=latest.filter(x=>itemKey(x.name)===key),current=d.earnings.map((x,index)=>({x,index})).filter(({x})=>itemKey(x.name)===key);if(same(before,after))continue;if(before.length>1||after.length>1||current.length>1){out.push({key,label:after[0]?.name||before[0]?.name,ambiguous:true});continue;}const row=current[0],value=after[0];if(!row&&!value||row&&value&&same(row.x,value))continue;out.push({key,label:value?.name||before[0]?.name,index:row?.index,before:row?copy(row.x):null,after:value?copy(value):null});}return out;
  }
  function renderBasisReview(el){if(!active.basisReview||active.payConflict)return;const r=active.basisReview,rows=basisRows(),panel=document.createElement('div');panel.className='personnel-panel';panel.setAttribute('data-basis-review','');const describe=x=>x?esc(x.name)+' · '+(x.amount===''?'금액 미입력':money(x.amount))+' · '+esc(x.calculation||'산출 근거 미입력'):'항목 없음';panel.innerHTML='<h3>변경된 급여 기준 비교</h3><p>선택한 지급 항목만 반영합니다. 자동 공제액은 변경된 지급 기준으로 다시 계산합니다. 직접 입력한 공제액과 선택하지 않은 항목은 유지됩니다.</p>'+rows.map((x,i)=>'<article class="personnel-panel">'+(x.ambiguous?'<strong>'+esc(x.label)+'</strong><p>같은 이름의 항목이 여러 개입니다. 자동 연결하지 않으므로 지급 항목에서 직접 확인해주세요.</p>':'<label><input type="checkbox" data-basis-choice="'+i+'" '+(r.choices[x.key]?'checked':'')+'> '+esc(x.label)+(x.after||x.afterLines?'':' · 항목 제외')+'</label><div class="personnel-grid"><div><strong>현재 작성 내용</strong><p>'+describe(x.before)+'</p></div><div><strong>변경된 기준</strong><p>'+(x.afterLines?x.afterLines.map(describe).join('<br>')+'<br><strong>합계 '+money(x.afterLines.reduce((n,y)=>n+Number(y.amount||0),0))+'</strong>':describe(x.after))+'</p></div></div>')+'</article>').join('')+'<div class="personnel-bar">'+button('현재 작성 내용 유지','data-basis-keep')+button('선택 항목 반영','data-basis-apply class="primary"')+'</div>';el.append(panel);const apply=panel.querySelector('[data-basis-apply]'),update=()=>{apply.disabled=!rows.some(x=>!x.ambiguous&&r.choices[x.key]);};for(const input of panel.querySelectorAll('[data-basis-choice]'))input.onchange=e=>{r.choices[rows[Number(e.target.dataset.basisChoice)].key]=e.target.checked;update();};update();const done=()=>{active.payBasis=copy(r.to);active.basisReview=null;draw();};panel.querySelector('[data-basis-keep]').onclick=()=>{active.legacyKept=JSON.stringify({lines:active.payDraft.earnings,basis:basisContent(r.to)});done();};apply.onclick=()=>{const selected=rows.filter(x=>!x.ambiguous&&r.choices[x.key]);if(!selected.length)return;const fresh=basisRows();if(selected.some(x=>!same(x,fresh.find(y=>y.key===x.key)))){r.choices={};tell('작성 내용이 변경되었습니다. 현재 내용과 다시 비교해 선택해주세요.');draw();return;}let next=active.payDraft.earnings.flatMap((x,i)=>{const change=selected.find(y=>y.index===i);return change?(change.afterLines|| (change.after?[change.after]:[])):[x];});next.push(...selected.filter(x=>x.index==null&&x.after).map(x=>x.after));if(next.length>30){tell('지급 항목은 30개까지 입력할 수 있습니다.');return;}armSavedEstimate(active.payDraft);active.payDraft.earnings=copy(next);done();};
  }
  function needsConfirmationReason(p){
   return !!p&&(!p.linked||!p.closed||p.unreviewed||p.issues.length||p.basis.changes.length||p.basis.splitEmployment||p.basis.rehiredOn&&!p.basis.at||pendingAbsencePay(p).length||pendingLeavePay(p).length||p.leavePeriods?.length||p.employmentOutside||p.profile.joined?.startsWith(p.month)||p.profile.left?.startsWith(p.month));
  }
  function finalizationIssues(){
   const d=active.payDraft,issues=[];
   if(!d)return issues;
   if(!d.employer.trim())issues.push(['employer','병원명을 입력해주세요.']);
   if(!d.payDate)issues.push(['payDate','지급일을 입력해주세요.']);
   const hasAmount=d.earnings.some(line=>line.amount!=='');
   if(!hasAmount)issues.push(['earnAmount0','지급 금액을 한 항목 이상 입력해주세요.']);
   for(const [type,rows] of [['earn',d.earnings],['deduct',d.deductions]]){
    rows.forEach((line,i)=>{
     if(line.amount===''&&!line.calculation.trim())return;
     if(!line.name.trim())issues.push([type+'Name'+i,'항목명을 입력해주세요.']);
     if(line.amount===''&&(type!=='earn'||i!==0||hasAmount))issues.push([type+'Amount'+i,'금액을 입력해주세요.']);
     if(!line.calculation.trim())issues.push([type+'Calculation'+i,'계산방법을 입력해주세요.']);
    });
   }
   if(needsConfirmationReason(active.payroll?.preparation)&&!active.forms.reason.trim())issues.push(['confirmReason','최종 확인 사유를 입력해주세요.']);
   return issues;
  }
  function paintFinalizationIssues(issues){
   for(const tip of body.querySelectorAll('[data-pay-field-error]')){
    const input=tip.previousElementSibling;
    input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');tip.remove();
   }
   let count=0;
   for(const [field,message] of issues){
    const input=body.querySelector('[data-pay-content] [data-extra="'+field+'"]');
    if(!input||input.hasAttribute('aria-invalid'))continue;
    const hint=document.createElement('small');
    hint.dataset.payFieldError='';hint.id='personnel-pay-missing-'+field;hint.textContent=message;hint.style.color='#a63727';
    input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',hint.id);
    input.after(hint);count++;
   }
   const summary=body.querySelector('[data-pay-issues]');
   if(summary){
    summary.hidden=!issues.length;
    summary.textContent=issues.length&&!count?'지급 항목을 한 개 이상 추가해주세요.':issues.length?'입력칸에 표시된 필수 항목을 확인해주세요.':'';
   }
  }
  function updatePayControls(){checkConfirmation();const check=body.querySelector('[data-pay-confirm]'),save=body.querySelector('[data-pay-save]'),final=body.querySelector('[data-pay-finalize]'),blocked=working||active.pending||active.payConflict||active.payStale||!!active.basisReview||pendingTerm();const incomplete=pendingNames(active.payDraft).length>0;if(check){check.checked=!!active.confirmed;check.disabled=!!blocked||incomplete;}if(save)save.disabled=!!blocked||!paySaveNeeded(active);if(final){const issues=finalizationIssues();paintFinalizationIssues(issues);final.disabled=!!blocked||incomplete||!active.confirmed||issues.length>0;}}
  const deductionSessions=new WeakMap(),manuallyPaused=new WeakSet();
  function validPreference(o){return !!o&&typeof o.mealExempt==='boolean'&&Number.isInteger(o.family)&&o.family>=1&&o.family<=100&&Number.isInteger(o.children)&&o.children>=0&&o.children<o.family&&[80,100,120].includes(o.percent);}
  function preferenceEqual(a,b){return ['mealExempt','family','children','percent'].every(k=>a[k]===b[k]);}
  function estimateMode(d){return d.estimateActive===true||d.estimateActive!==false&&d.deductions.some(x=>defaultDeductions.includes(itemKey(x.name))&&/^예상 · (기준소득월액 추정|보수월액 추정|보수 추정|건강보험료 |간이세액표|원천징수 소득세)/.test(x.calculation||''));}
  function pendingNames(d,extra=[]){
   if(!d)return [];const tracked=new Set([...(d.pendingDeductions||[]),...extra]);
   return defaultDeductions.filter(k=>tracked.has(k)&&!d.deductions.some(x=>itemKey(x.name)===k&&Number.isSafeInteger(x.amount)&&String(x.calculation||'').trim()));
  }
  function restorePending(d){
   let missing=pendingNames(d);
   // Old drafts lack pending metadata. Only verified machine estimates identify an automatic draft.
   if(!missing.length){
    const saved=persistedEstimates(d);if(saved){
     const overrides={};for(const row of d.deductions)if(!saved.eligible.includes(row))overrides[itemKey(row.name)]=row.amount;
     const prior=g.ClinicPayrollEstimate.estimate(active.month,(d.payDate||active.month).slice(0,7),d.earnings,saved.opts,overrides);
     if(prior.wage!=null)missing=pendingNames(d,defaultDeductions.filter(k=>!prior.values[k]));
    }
   }
   d.pendingDeductions=missing;
   for(const name of missing)if(d.deductions.length<30&&!d.deductions.some(row=>itemKey(row.name)===name))d.deductions.push(line(name));
  }
  function paintPending(d,section){
   const missing=pendingNames(d);d.pendingDeductions=missing;
   const box=section.querySelector('[data-pending-deductions]');if(!box)return;box.hidden=!missing.length;if(!missing.length){box.replaceChildren();return;}
   box.textContent='공제액 확인 필요 · '+missing.join(', ')+' — 명세서 확정 전에 고지액을 입력하세요. 면제·미가입이면 0원을 입력합니다. 빈 금액은 합계에 포함되지 않습니다.';
   const absent=missing.filter(k=>!d.deductions.some(row=>itemKey(row.name)===k));
   if(absent.length){const b=document.createElement('button');b.type='button';b.textContent='누락된 입력칸 표시';b.onclick=()=>{if(absent.length+d.deductions.length>30){tell('공제 항목은 30개까지 입력할 수 있습니다. 사용하지 않는 빈 항목을 정리해주세요.');return;}d.deductions.push(...absent.map(k=>line(k)));draw();};box.append(' ',b);}
  }
  function startDeductions(d,preference=null){
   const calc=g.ClinicPayrollEstimate;if(!calc)return;
   d.estimateActive=true;const auto={options:validPreference(preference)?copy(preference):calc.defaults(),manual:new WeakSet(),generated:new WeakSet()};
   for(const row of d.deductions)if(row.amount!==''||row.calculation.trim())auto.manual.add(row);
   deductionSessions.set(d,auto);
  }
  function persistedEstimates(d){
   const ref=active.payBase;if(!ref||!g.ClinicPayrollEstimate)return null;
   const sameKey=(rows,k)=>rows.filter(x=>itemKey(x.name)===k),opts=g.ClinicPayrollEstimate.defaults(),overrides={},eligible=[];
   const storedIncome=sameKey(ref.deductions,'소득세'),storedHealth=sameKey(ref.deductions,'건강보험');
   const terms=storedIncome.length===1&&storedIncome[0].calculation.match(/^예상 · 간이세액표.* · 가족 (\d+)명 · 자녀 (\d+)명 · (80|100|120)% · 식대 (비과세 적용|전액 과세)$/);
   if(terms){opts.family=Number(terms[1]);opts.children=Number(terms[2]);opts.percent=Number(terms[3]);opts.mealExempt=terms[4]==='비과세 적용';}
   else if(storedHealth.length===1&&storedHealth[0].calculation.startsWith('예상 · 보수월액 추정 '))opts.mealExempt=!storedHealth[0].calculation.endsWith(' · 식대 전액 과세');
   for(const [k,arr] of [['소득세',storedIncome],['건강보험',storedHealth]])if(arr.length!==1||!arr[0].calculation.startsWith('예상 · '))overrides[k]=arr.length===1?arr[0].amount:null;
   const prev=g.ClinicPayrollEstimate.estimate(active.month,(ref.payDate||active.month).slice(0,7),ref.earnings,opts,overrides);
   for(const [key,v] of Object.entries(prev.values)){const old=sameKey(ref.deductions,key),now=sameKey(d.deductions,key);if(old.length===1&&now.length===1&&old[0].amount===v.amount&&old[0].calculation===v.calculation&&now[0].amount===v.amount&&now[0].calculation===v.calculation)eligible.push(now[0]);}
   return eligible.length?{eligible,opts}:null;
  }
  function armSavedEstimate(d){
   if(deductionSessions.has(d)||manuallyPaused.has(d)||d.estimateActive===false)return;
   const saved=persistedEstimates(d);if(!saved&&d.estimateActive!==true)return;
   startDeductions(d);const auto=deductionSessions.get(d);
   if(saved){auto.options=saved.opts;for(const row of saved.eligible){auto.manual.delete(row);auto.generated.add(row);}}
   return true;
  }
  function resumeSavedEstimate(d,section,sum){if(armSavedEstimate(d))deductionPanel(d,section,sum);}
  function deductionPanel(d,section,sum){
   const calc=g.ClinicPayrollEstimate,host=section.querySelector('[data-deduction-panel]');if(!calc||!host)return;
   const auto=deductionSessions.get(d),disabled=working||active.pending||active.payConflict||active.payStale||!!active.basisReview;
   if(!auto){const stored=persistedEstimates(d);host.innerHTML=button(stored?'예상 공제 다시 계산':'빈 공제액 자동 계산','data-deduction-enable '+(disabled?'disabled':''))+(stored?' <small>저장된 예상액과 빈칸만 갱신합니다. 직접 수정한 금액은 유지합니다.</small>':' <small>이미 입력한 금액·계산방법은 유지합니다.</small>');host.querySelector('button').onclick=()=>{if(disabled)return;const add=missingItems(d.deductions,defaultDeductions);if(d.deductions.length+add.length>30){tell('공제 항목은 30개까지 입력할 수 있습니다.');return;}for(const name of add)d.deductions.push(line(name));manuallyPaused.delete(d);startDeductions(d);const latest=persistedEstimates(d);if(latest){const session=deductionSessions.get(d);session.options=latest.opts;for(const row of latest.eligible){session.manual.delete(row);session.generated.add(row);}}draw();};return;}
   const opts=auto.options,choices=(values,value)=>values.map(([v,label])=>'<option value="'+v+'" '+(v===value?'selected':'')+'>'+label+'</option>').join('');
   host.innerHTML='<p data-estimate-status role="status"></p><details><summary>공제 계산 기준 조정</summary><div class="personnel-grid"><label>식대 처리<select data-estimate="mealExempt">'+choices([[1,'식사 미제공 · 월 20만원까지 비과세'],[0,'식사 제공 등 · 전액 과세']],Number(opts.mealExempt))+'</select></label><label>공제대상 가족 수 (본인 포함)<input type="number" min="1" max="100" data-estimate="family" value="'+opts.family+'"></label><label>가족 중 만 8~20세 자녀 수<input type="number" min="0" max="99" data-estimate="children" value="'+opts.children+'"></label><label>원천징수 비율<select data-estimate="percent">'+choices([80,100,120].map(v=>[v,v+'%']),opts.percent)+'</select></label></div><p>일반 근로자의 한 달 급여를 기준으로 추정합니다. 입퇴사·가입 제외·보험료 지원·세액 감면은 고지서나 세무사 자료의 금액(0원 포함)으로 직접 수정하세요. 직접 입력액은 유지합니다. 소득세는 2026년 2월 27일 간이세액표 기준 추정액입니다.</p>'+button('이 직원의 다음 달에도 사용','data-preference-apply')+' <small data-preference-note></small><br>'+button('자동 계산 끄기 · 현재 금액 유지','data-estimate-stop '+(disabled?'disabled':''))+'</details>';host.querySelector('[data-estimate-stop]').onclick=()=>{if(disabled)return;deductionSessions.delete(d);manuallyPaused.add(d);d.estimateActive=false;draw();};
   const save=host.querySelector('[data-preference-apply]'),note=host.querySelector('[data-preference-note]');
   const paint=()=>{const stored=active.payroll?.nextDeductionPreference,matched=validPreference(stored)&&preferenceEqual(stored,opts);save.disabled=disabled||matched||!validPreference(opts);note.textContent=matched?'직원 기본 조건으로 저장됨':'식대·가족·자녀·원천징수 조건만 새 초안에 사용합니다.';};
   save.onclick=()=>{if(disabled||save.disabled||!ctx.manager||!validPreference(opts))return;void mutate({action:'payroll.preference',month:active.month,preference:copy(opts),expectedPreference:copy(active.payroll.nextDeductionPreference||null)});};paint();
   for(const input of host.querySelectorAll('[data-estimate]')){input.disabled=disabled;input.oninput=()=>{opts[input.dataset.estimate]=input.dataset.estimate==='mealExempt'?input.value==='1':input.value===''?null:Number(input.value);paint();sum();};}
  }
  function syncDeductions(d,section){
   const auto=deductionSessions.get(d),out=section.querySelector('[data-estimate-status]');if(!auto||!out||active.payConflict||active.pending||active.payStale||active.basisReview)return;
   const byKey=new Map(),overrides={};for(const row of d.deductions){const k=itemKey(row.name);byKey.set(k,(byKey.get(k)||0)+1);if(auto.manual.has(row))overrides[k]=row.amount;}
   for(const k of ['건강보험','소득세'])if(byKey.get(k)!==1)overrides[k]=null;
   const r=g.ClinicPayrollEstimate.estimate(active.month,(d.payDate||active.month).slice(0,7),d.earnings,auto.options,overrides);let count=0;
   d.deductions.forEach((row,i)=>{if(auto.manual.has(row))return;const k=itemKey(row.name),next=byKey.get(k)===1?r.values[k]:null;
    if(!next&&!auto.generated.has(row))return;
    if(next){count++;auto.generated.add(row);}else auto.generated.delete(row);
    row.amount=next?.amount??'';row.calculation=next?.calculation??'';
    for(const [suffix,v] of [['Amount',row.amount],['Calculation',row.calculation]]){const input=section.querySelector('[data-extra="deduct'+suffix+i+'"]');if(input&&input.value!==String(v))input.value=v;}
   });
   const hasPay=d.earnings.some(x=>Number.isSafeInteger(x.amount)&&x.amount>0);
   if(hasPay)d.pendingDeductions=pendingNames(d,defaultDeductions);else if(!active.payBase)d.pendingDeductions=[];
   const duplicates=defaultDeductions.filter(n=>byKey.get(n)>1);
   out.textContent=[r.wage!=null?'예상 공제 '+count+'개 · 과세 급여 '+money(r.wage)+' · '+(auto.options.mealExempt?'식대 월 20만원까지 비과세':'식대 전액 과세')+' · 가족 '+(auto.options.family??'—')+'명 · 자녀 '+(auto.options.children??'—')+'명 · '+auto.options.percent+'%':'',...r.alerts,duplicates.length?'중복 공제 항목 직접 확인 · '+duplicates.join(', '):''].filter(Boolean).join(' / ');
  }
  function savedPayrollStatus(saved,finalized){
   const settlement=saved.settlement;
   const remaining=settlement?.state==='unpaid'?finalized.net:settlement?.remaining;
   const actual=settlement?.state==='unpaid'?0:settlement?.actual;
   const paymentInfo=Number.isSafeInteger(actual)&&Number.isSafeInteger(remaining)
    ?'누적 실제 지급액 '+money(actual)+' · 남은 차액 '+(remaining<0?'환급 ':remaining>0?'추가 지급 ':'')+money(Math.abs(remaining))
    :settlement?.state==='review'?'누적 실제 지급액과 차액 확인 필요':'실제 지급 상태 확인 필요';
   const delivery=(saved.events||[]).findLast(x=>x.version===finalized.version&&
    (x.type==='payroll.delivered'||x.type==='payroll.redelivered'));
   const deliveryInfo=delivery
    ?[delivery.type==='payroll.redelivered'?'명세서 재교부':'명세서 교부',delivery.date||'일자 미기록',deliveryLabels[delivery.method]||'방법 미기록'].join(' · ')
    :'이 명세서의 교부 기록 없음';
   return '<div class="personnel-panel" data-saved-payroll-status><h5>실제 지급·교부</h5><p>'+esc(paymentInfo)+'</p><p>'+esc(deliveryInfo)+'</p></div>';
  }
  async function readSavedPayroll(person,month){
   const saved=await a.request('/personnel?id='+encodeURIComponent(person)+'&payroll=1&month='+month);
   if(!saved.manager||saved.month!==month)return {html:'',message:'해당 월의 급여 자료를 확인할 수 없습니다.',canRefresh:false};
   const finalized=saved.versions.at(-1),draft=saved.draft;
   const finalHTML=finalized?'<section><h4>확정 명세서 · '+esc(finalized.version)+'차</h4>'+savedPayrollStatus(saved,finalized)+statementHTML(finalized)+'</section>':'';
   const draftHTML=draft?(finalized?'<details><summary>저장된 초안 보기</summary>'+statementHTML(draft)+'</details>':'<section><h4>저장된 초안</h4>'+statementHTML(draft)+'</section>'):'';
   return {html:finalHTML+draftHTML,message:finalized||draft?month+' 저장 자료':month+'에 저장된 급여 자료가 없습니다.',canRefresh:true};
  }
  function mountPayrollReference(){
   const person=active.person.id,editingMonth=active.month,n=serial;
   const previous=new Date(editingMonth+'-01T00:00:00Z');previous.setUTCMonth(previous.getUTCMonth()-1);
   const lookup=active.payReference??={month:previous.toISOString().slice(0,7),open:false,loaded:false,html:'',message:''};
   const panel=document.createElement('details');panel.className='personnel-panel';panel.dataset.payReference='';
   panel.innerHTML='<summary>다른 달 급여 조회</summary><div class="personnel-bar">'+
    '<label>조회 월<input type="month" data-pay-reference-month value="'+esc(lookup.month)+'"></label>'+
    button('다시 조회','data-pay-reference-read')+'</div><p role="status" data-pay-reference-status></p><div data-pay-reference-result></div>';
   panel.open=lookup.open;body.querySelector('[data-pay-content]').before(panel);
   const monthInput=panel.querySelector('[data-pay-reference-month]'),status=panel.querySelector('[data-pay-reference-status]'),result=panel.querySelector('[data-pay-reference-result]'),refresh=panel.querySelector('[data-pay-reference-read]');
   status.textContent=lookup.message;result.innerHTML=lookup.html;refresh.hidden=!lookup.canRefresh;
   let ticket=0,loadingMonth='';
   const show=(html,message,canRefresh=false)=>{lookup.html=html;lookup.message=message;lookup.canRefresh=canRefresh;result.innerHTML=html;status.textContent=message;refresh.hidden=!canRefresh;};
   async function read(){
    const month=monthInput.value;
    if(!valid(n)||!panel.isConnected||loadingMonth&&loadingMonth===month)return;
    const request=++ticket;
    if(lookup.month!==month)lookup.lastResult=null;
    lookup.month=month;
    const previous=lookup.lastResult?.person===person&&lookup.lastResult.month===month?lookup.lastResult:null;
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month===editingMonth){
     loadingMonth='';lookup.loaded=true;show('',month===editingMonth?'작성 중인 월입니다. 다른 달을 선택해주세요.':'조회할 월을 선택해주세요.');return;
    }
    loadingMonth=month;lookup.loaded=false;show('','저장된 급여 자료를 불러오는 중입니다.');
    try{
     const {html,message,canRefresh}=await readSavedPayroll(person,month);
     if(!valid(n)||!panel.isConnected||request!==ticket)return;
     lookup.lastResult=canRefresh&&html?{person,month,html}:null;
     show(html,message,canRefresh);
    }catch(e){
     if(!valid(n)||!panel.isConnected||request!==ticket)return;
     const code=Number(e?.status||e?.statusCode||0);
     if(!code||code===408||code===429||code>=500){
      show(previous?.html||'','급여 자료를 불러오지 못했습니다. 다시 조회해주세요.'+
       (previous?' '+month+' 이전 조회 결과를 읽기 전용으로 표시합니다.':''),true);
     }else{
      lookup.lastResult=null;
      show('',code===401||code===403?'급여 자료를 조회할 권한이 없습니다.':friendlyError(e,'급여 자료를 불러오지 못했습니다.'));
     }
    }finally{if(request===ticket){loadingMonth='';if(valid(n)&&panel.isConnected)lookup.loaded=true;}}
   }
   panel.ontoggle=()=>{if(!panel.isConnected)return;lookup.open=panel.open;if(panel.open&&!lookup.loaded&&!loadingMonth)void read();};
   if(panel.open&&!lookup.loaded)queueMicrotask(()=>{if(panel.isConnected&&!lookup.loaded&&!loadingMonth)void read();});
   monthInput.oninput=()=>{
    if(lookup.month===monthInput.value)return;
    ticket++;loadingMonth='';lookup.month=monthInput.value;lookup.lastResult=null;lookup.loaded=true;show('','');
   };
   monthInput.onchange=()=>void read();
   monthInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void read();}};
   refresh.onclick=()=>void read();
   return month=>{lookup.open=panel.open=true;monthInput.value=month;if(loadingMonth!==month)void read();};
  }
  function payroll(){const p=active.payroll,compare=ctx.manager&&!ctx.fromPayCompare&&a.canOpenPayCompare?.();body.insertAdjacentHTML('beforeend','<div class="personnel-bar">'+field('급여 월','month',active.month,'month')+button(active.pending?'저장된 급여 자료 다시 불러오기':'급여 자료 새로고침','data-extra-reload data-pay-month')+(compare?button('세무사 급여대장 불러오기','data-open-pay-compare aria-haspopup="dialog"'):'')+'</div><div data-pay-content></div>');body.querySelector('[data-open-pay-compare]')?.addEventListener('click',e=>a.openPayCompare(active.month,e.currentTarget));const lookupMonth=ctx.manager?mountPayrollReference():null;const changeMonth=()=>{const month=body.querySelector('[data-extra=month]').value;if(!month||month===active.month)return;if(active.pending||!movePayrollMonth(month)){body.querySelector('[data-extra=month]').value=active.month;lookupMonth?.(month);return;}draw();void reload();};body.querySelector('[data-extra=month]').onchange=changeMonth;body.querySelector('[data-pay-month]').onclick=()=>{if(body.querySelector('[data-extra=month]').value===active.month)void reload();else changeMonth();};
   if(ctx.manager){mountPayrollRoster();ctx.staffEssentials?.exports(body,'ledger',active.month);}
   const el=body.querySelector('[data-pay-content]');if(!p){el.textContent=active.payStale?'급여 자료를 불러오지 못했습니다. 위에서 다시 불러올 수 있습니다.':'자료를 불러오는 중입니다.';return;}if(!ctx.manager){el.innerHTML=p.statement?'<section class="personnel-panel personnel-statement-panel"><div class="personnel-statement-header"><h3>내 임금명세서</h3>'+button('내 명세서 인쇄·PDF','data-slip-print')+'</div>'+statementHTML(p.statement)+'</section>':'<p>이 달에 공개된 확정 명세서가 없습니다.</p>';el.querySelector('[data-slip-print]')?.addEventListener('click',()=>print(p.statement));return;}
   el.innerHTML=preparation(p.preparation)+'<div class="personnel-bar">'+button('준비 자료 CSV','data-prep-csv')+(ctx.attendanceManager===false?'':button('근태 정산 열기','data-attendance '+(!active.person.userId?'disabled title="직원 계정을 연결하면 정산을 확인할 수 있습니다"':'')))+'</div>';el.querySelector('[data-attendance]')?.addEventListener('click',()=>{if(active.person.userId&&!working&&!active.pending){active.payStale=true;a.openAttendance(active.month,true);}});el.querySelector('[data-prep-csv]').onclick=()=>exportCSV(p);pendingTermPanel(el);
   for(const control of el.querySelectorAll('[data-pay-work-open]'))control.onclick=async()=>{
    if(working||active.pending||active.payStale||!control.isConnected)return;
    const owner=active,period=p.preparation.workBasis?.[Number(control.dataset.payWorkOpen)];
    if(!period)return;
    const status=control.parentElement.querySelector('[data-pay-work-status]');
    control.disabled=true;
    try{await a.openPayrollWorkBasis(owner.month,period,status);}
    finally{if(control.isConnected&&active===owner)control.disabled=working||!!owner.pending||!!owner.payStale;}
   };
   renderPayrollConflict(el,p);
   const last=p.versions.at(-1);if(!active.payDraft&&!last){el.insertAdjacentHTML('beforeend',button(p.preparation.employmentOutside?'예외 지급 초안 작성':'급여 초안 작성','data-pay-start class="primary"'));el.querySelector('[data-pay-start]').disabled=!!active.payStale||pendingTerm();el.querySelector('[data-pay-start]').onclick=()=>{if(active.payStale||working||pendingTerm())return;const prep=p.preparation,basis=prep.basis;active.payDraft={employer:ctx.clinicName,month:active.month,payDate:'',earnings:prep.employmentOutside?[line('')]:basis.at?copy(basis.at.lines):basis.legacy!=null?[line('세전 월급 · 구성 확인 필요',basis.legacy,'')]:defaultEarnings.map(name=>line(name)),deductions:prep.employmentOutside?[]:defaultDeductions.map(name=>line(name)),note:''};if(!prep.employmentOutside&&(prep.profile?.kind||'employee')==='employee')startDeductions(active.payDraft,p.deductionPreference);active.payBase=null;active.payInitial=copy(active.payDraft);active.payBasis=copy(basis);active.confirmed=null;active.payRevision=p.revision;draw();active.payInitial=copy(active.payDraft);};}
   if(active.payDraft){const d=active.payDraft;renderBasisReview(el);el.insertAdjacentHTML('beforeend','<section class="personnel-panel"><h3>월별 급여 초안</h3><p class="personnel-muted">고지서·세무사 자료와 비교해 금액과 산출 근거를 수정할 수 있습니다. 빈 항목은 저장·명세서에서 제외되며, 정산 환급액은 공제에 음수로 입력합니다.</p><div class="personnel-grid">'+field('병원명','employer',d.employer,'text','maxlength="160"')+field('지급일','payDate',d.payDate,'date')+'</div><h4>지급 항목</h4>'+linesHTML(d.earnings,'earn')+'<h4>공제 항목</h4><div data-deduction-panel></div><p data-pending-deductions role="status" hidden></p>'+linesHTML(d.deductions,'deduct')+'<p data-pay-total></p><label>안내·비고<textarea data-extra="note" maxlength="2000">'+esc(d.note)+'</textarea></label>'+button('급여 초안 저장','data-pay-save class="primary"')+'<div class="personnel-panel">'+payCheckDates(p.preparation)+'<label><input type="checkbox" data-pay-confirm> 지급액·공제액·계산방법을 최종 확인했습니다.</label>'+(needsConfirmationReason(p.preparation)?field(p.preparation.employmentOutside?'재직 기간 밖 지급 근거':(pendingLeavePay(p.preparation).length||p.preparation.leavePeriods?.length)?'휴가·휴직 급여 처리 근거':'미확정 근태·월중 변경 등 확인 사유','confirmReason',active.forms.reason,'text','maxlength="500"'):'')+'<p data-pay-issues hidden></p>'+button('저장하고 명세서 확정','data-pay-finalize')+'</div></section>');const section=el.querySelector('section');for(const k of ['employer','payDate','note'])section.querySelector('[data-extra="'+k+'"]').oninput=e=>{d[k]=e.target.value;if(k==='payDate'){resumeSavedEstimate(d,section,sum);sum();}else updatePayControls();};const sum=()=>{syncDeductions(d,section);paintPending(d,section);section.querySelector('[data-pay-total]').textContent='세전 '+money(d.earnings.reduce((n,x)=>n+Number(x.amount||0),0))+' − 공제 '+money(d.deductions.reduce((n,x)=>n+Number(x.amount||0),0))+(deductionSessions.has(d)||pendingNames(d).length?' = 예상 실지급 (입력된 공제 기준) ':' = 실지급 ')+money(d.earnings.reduce((n,x)=>n+Number(x.amount||0),0)-d.deductions.reduce((n,x)=>n+Number(x.amount||0),0));updatePayControls();};deductionPanel(d,section,sum);bindLines(d.earnings,'earn',(row,key)=>{if(key==='amount'||key==='name')resumeSavedEstimate(d,section,sum);sum();});bindLines(d.deductions,'deduct',(row,key)=>{if(row)resumeSavedEstimate(d,section,sum);const auto=deductionSessions.get(d);if(!auto&&row&&key!=='calculation'&&(row.calculation.startsWith('예상 · ')||(d.pendingDeductions||[]).includes(itemKey(row.name))&&!row.calculation&&key==='amount')){row.calculation=row.amount===''?'':'직접 입력액';section.querySelector('[data-extra=deductCalculation'+d.deductions.indexOf(row)+']').value=row.calculation;}if(auto&&row){auto.manual.add(row);if(key==='calculation')auto.generated.delete(row);if(key!=='calculation'&&(auto.generated.delete(row)||row.calculation.startsWith('예상 · ')||row.calculation==='직접 입력액'||(key==='amount'&&!row.calculation&&row.amount!==''))){row.calculation=row.amount===''?'':'직접 입력액';const input=section.querySelector('[data-extra=deductCalculation'+d.deductions.indexOf(row)+']');if(input)input.value=row.calculation;}}sum();});sum();section.querySelector('[data-extra=confirmReason]')?.addEventListener('input',e=>{active.forms.reason=e.target.value;updatePayControls();});section.querySelector('[data-pay-confirm]').onchange=e=>{active.confirmed=e.target.checked?confirmationStamp(active):null;updatePayControls();};updatePayControls();section.querySelector('[data-pay-save]').onclick=()=>{if(!paySaveNeeded(active)||active.payStale||active.payConflict||active.basisReview||working||pendingTerm())return;void mutate({action:'payroll.save',month:active.month,payrollRevision:active.payRevision??p.revision,sourceToken:p.preparation.token,draft:{...d,estimateActive:estimateMode(d),pendingDeductions:pendingNames(d),earnings:cleanLines(d.earnings),deductions:cleanLines(d.deductions)}},()=>{active.payDraft=null;active.payBase=null;});};section.querySelector('[data-pay-finalize]').onclick=()=>{updatePayControls();if(section.querySelector('[data-pay-finalize]').disabled)return;void mutate({action:'payroll.finalize',sourceToken:p.preparation.token,draft:{...d,estimateActive:estimateMode(d),pendingDeductions:pendingNames(d),earnings:cleanLines(d.earnings),deductions:cleanLines(d.deductions)},month:active.month,payrollRevision:active.payRevision??p.revision,confirmed:section.querySelector('[data-pay-confirm]').checked,reason:needsConfirmationReason(p.preparation)?active.forms.reason:''},()=>{active.payDraft=null;active.payBase=null;active.forms.reason=active.baseline.reason='';});};}
   if(last)renderStatementPanel(el,p,last);
   bindPreparationAttendance(el);
  }
  function payrollRosterLabel(person){
   const stage={'none':'미작성',draft:'초안',finalized:'확정'}[person.stage];
   const recheck=person.criteriaRecheck?'급여 기준 재확인 필요':person.attendanceRecheck?'근태 재확인 필요':'';
   const payment={unpaid:'지급 전',paid:'지급 완료',balance:'정산 차액 있음',review:'지급 확인 필요'}[person.payment];
   return [stage,recheck,payment,payment?(person.delivered?'교부 완료':'교부 전'):''].filter(Boolean).join(' · ');
  }
  const rosterFilters=[
   ['all','전체',()=>true],
   ['unfinished','미확정',row=>row.stage==='none'||row.stage==='draft'],
   ['payment','미지급·차액',row=>row.payment==='unpaid'||row.payment==='balance'],
   ['delivery','미교부',row=>!!row.payment&&!row.delivered],
   ['recheck','재확인 필요',row=>row.criteriaRecheck||row.attendanceRecheck||row.payment==='review']
  ];
  function mountPayrollRoster(){
   const panel=document.createElement('details');
   panel.className='personnel-panel';
   panel.dataset.payrollRoster='';
   const state=active,month=active.month,n=serial;
   panel.open=!!state.rosterOpen;
   panel.innerHTML='<summary>다른 직원의 '+esc(month)+' 급여 열기</summary><div data-roster-body></div>';
   body.querySelector('[data-pay-content]').before(panel);
   const host=panel.querySelector('[data-roster-body]');
   let pending=false,switching=false;
   const read=async()=>{
    if(working||state.pending||pending||switching||!panel.isConnected)return;
    pending=true;host.textContent='직원별 급여 상태를 불러오고 있습니다…';
    try{
     const r=await a.request('/personnel?payrollRoster=1&month='+encodeURIComponent(month));
     if(!valid(n)||!panel.isConnected||active!==state||r.month!==month)return;
     const rows=r.items.slice().sort((x,y)=>x.name.localeCompare(y.name,'ko-KR'));
     if(rows.length<=1){host.textContent='조회할 다른 직원이 없습니다.';return;}
     host.innerHTML='<div class="personnel-grid"><label>처리 상태<select data-payroll-roster-filter>'+
      rosterFilters.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+
      '</select></label><label>직원 선택<select data-payroll-employee></select></label></div><div data-roster-switch-status role="status"></div><div data-roster-switch-action></div><div data-roster-reference></div>';
     const filter=host.querySelector('[data-payroll-roster-filter]'),select=host.querySelector('[data-payroll-employee]');
     filter.value=rosterFiltersByMonth.get(month)||'all';
     const renderEmployeeOptions=()=>{
      const matches=rosterFilters.find(([value])=>value===filter.value)?.[2]||rosterFilters[0][2];
      const filtered=rows.filter(matches);
      clearSwitch();
      select.innerHTML='<option value="">'+(filtered.length?'직원 선택':'해당하는 직원 없음')+'</option>'+filtered.map(x=>
       '<option value="'+esc(x.id)+'">'+esc(x.name+(x.status==='retired'?' · 퇴직':x.status==='leave'?' · 휴직':'')+' · '+payrollRosterLabel(x))+'</option>').join('');
      select.value=filtered.some(x=>x.id===state.person.id)?state.person.id:'';
      select.disabled=!filtered.length;
     };
     filter.onchange=()=>{rosterFiltersByMonth.set(month,filter.value);renderEmployeeOptions();};
     const status=host.querySelector('[data-roster-switch-status]'),action=host.querySelector('[data-roster-switch-action]');
     const current=()=>valid(n)&&active===state&&panel.isConnected;
     const reference=host.querySelector('[data-roster-reference]');
     const clearSwitch=()=>{status.textContent='';action.replaceChildren();reference.replaceChildren();};
     function showAction(label,attributes,onClick){
      action.innerHTML=button(label,attributes);
      action.firstElementChild.onclick=onClick;
     }
     async function openEmployee(person,targetMonth){
      if(!current()||working||state.pending||switching)return;
      switching=true;
      filter.disabled=select.disabled=true;
      action.replaceChildren();reference.replaceChildren();
      const label=person.name+' · '+targetMonth+' 급여';
      status.textContent=label+' 자료를 불러오고 있습니다.';
      try{
       const result=await a.openPayrollEmployee(person.id,targetMonth);
       if(!current()||result?.opened)return;
       status.textContent=label+(result?.denied?' 조회 권한을 확인해주세요.':' 자료를 불러오지 못했습니다.');
       if(!result?.denied)showAction('급여 자료 다시 불러오기','data-roster-switch-retry',()=>void openEmployee(person,targetMonth));
      }finally{
       switching=false;
       if(current())filter.disabled=select.disabled=false;
      }
     }
     async function viewSavedMonth(person,control){
      if(!current()||working||switching||control.disabled)return;
      const isCurrent=()=>current()&&control.isConnected&&select.value===person.id;
      control.disabled=true;
      reference.innerHTML='<p role="status">저장된 급여 자료를 불러오는 중입니다.</p><div data-roster-reference-result></div>';
      const notice=reference.querySelector('[role=status]'),output=reference.querySelector('[data-roster-reference-result]');
      try{
       const {html,message,canRefresh}=await readSavedPayroll(person.id,month);
       if(!isCurrent())return;
       output.innerHTML=html;
       notice.textContent=person.name+' · '+message;
       control.textContent=month+' 저장본 보기';
       control.disabled=!canRefresh;
      }catch(e){
       if(!isCurrent())return;
       const code=Number(e?.status||e?.statusCode||0),denied=code===401||code===403;
       const retryable=!code||code===408||code===429||code>=500;
       notice.textContent=denied?'급여 자료를 조회할 권한이 없습니다.':retryable?'급여 자료를 불러오지 못했습니다. 다시 조회해주세요.':'급여 자료를 불러오지 못했습니다.';
       control.textContent=retryable?month+' 저장본 다시 조회':month+' 저장본 보기';
       control.disabled=denied||!retryable;
      }
     }
     // The status list and each employee's payroll are read separately.
     select.onchange=()=>{
      clearSwitch();
      const id=select.value,person=rows.find(row=>row.id===id),target=states.get(stateKey(id,true));
      if(!current()||working||state.pending||!person||id===state.person.id)return;
      const differentDraft=target&&target.month!==month&&(target.pending||payNavigationDirty(target)||target.forms.reason!==target.baseline.reason||target.forms.correctionReason!==target.baseline.correctionReason);
      if(differentDraft){
       const draftMonth=target.month;
       status.textContent=draftMonth+' 급여에 작성 중인 내용이 있습니다.';
       showAction('작성 중인 '+esc(draftMonth)+' 급여 열기','data-roster-resume',()=>void openEmployee(person,draftMonth));
       action.insertAdjacentHTML('beforeend',' '+button(esc(month)+' 저장본 보기','data-roster-reference-open'));
       const view=action.querySelector('[data-roster-reference-open]');
       view.onclick=()=>void viewSavedMonth(person,view);
       return;
      }
      void openEmployee(person,month);
     };
     renderEmployeeOptions();
    }catch{
     if(!valid(n)||!panel.isConnected)return;
     host.innerHTML='<p>직원별 급여 상태를 불러오지 못했습니다.</p>'+button('직원 목록 다시 불러오기','data-roster-retry');
     host.querySelector('button').onclick=read;
    }finally{pending=false;}
   };
   panel.ontoggle=()=>{
    if(!panel.isConnected)return;
    state.rosterOpen=panel.open;
    if(panel.open&&!host.querySelector('[data-roster-switch-action] button'))void read();
   };
   if(panel.open)queueMicrotask(()=>void read());
  }
  const deliveryLabels={paper:'종이',electronic:'전자문서',portal:'직원 본인 공개'};
  function deliveryMethod(name,selected,allowPortal){
   return '<label>실제 교부 방법<select data-extra="'+name+'"><option value="">방법 선택</option>'+Object.entries(deliveryLabels).filter(([k])=>k!=='portal'||allowPortal).map(([k,label])=>'<option value="'+k+'" '+(selected===k?'selected':'')+'>'+label+'</option>').join('')+'</select></label>';
  }
  function mountAttendanceReview(el,p,editing,sendAction,busyDraft){
   const review=p.attendanceReview;
   if(!review?.required&&!review?.acknowledged)return;
   const fields={minutes:'실제 근로(분)',overtime:'연장(분)',night:'야간(분)',holiday:'휴일(분)',days:'근태 기록 건수',unreviewed:'정산 미확정 건수',closed:'근태 마감',linked:'근태 연결'};
   const label=(key,value)=>value==null?'기록 없음':key==='closed'?(value?'마감':'미마감'):key==='linked'?(value?'연결됨':'미연결'):String(value);
   const rows=Object.entries(fields).filter(([key])=>review.confirmed[key]!==review.current[key]).map(([key,title])=>'<tr><th scope="row">'+title+'</th><td>'+esc(label(key,review.confirmed[key]))+'</td><td>'+esc(label(key,review.current[key]))+'</td></tr>');
   const times=(from,through)=>kst(from)+(through?' ~ '+kst(through):' · 퇴근 전');
   const workLabel=value=>{
    if(!value)return '출퇴근 기록 없음';
    const [from,through,rest,accepted,segments]=value;
    const intervals=segments?.length?segments.map(([start,end,minutes])=>times(start,end)+' · 휴게 '+minutes+'분').join(' / '):times(from,through)+' · 휴게 '+rest+'분';
    const [,overtime,holiday,night]=accepted||[];
    return intervals+(accepted?' · 정산 연장 '+overtime+'분, 휴일 '+holiday+'분, 야간 '+night+'분':' · 정산 미확정');
   };
   const scheduleLabel=value=>{
    if(!value)return '근무표 없음';
    const [kind,start,end,rest]=value;
    return kind==='work'?times(start,end)+' · 예정 휴게 '+rest+'분':kind==='holiday'?'휴무':kind==='leave'?'휴가':'근무 배정 없음';
   };
   const canOpenDay=ctx.attendanceManager!==false&&!!active.person.userId;
   const dayLink=(date,kind)=>canOpenDay?'<br>'+button('근태 열기','data-pay-attendance-date="'+esc(date)+'" aria-label="'+esc(date+' '+kind+' 근태 열기')+'"'):'';
   for(const [changes,description,format] of [[review.workdayChanges,'출퇴근',workLabel],[review.scheduleChanges,'근무표',scheduleLabel]]){
    for(const x of changes||[])rows.push('<tr data-pay-day-change><th scope="row">'+esc(x.date)+' · '+description+dayLink(x.date,description)+'</th><td>'+esc(format(x.before))+'</td><td>'+esc(format(x.after))+'</td></tr>');
   }
   const nightLabel=minutes=>minutes==null?'휴게 시각 확인 필요':minutes+'분';
   for(const x of review.nightChanges||[])rows.push('<tr data-pay-night-change><th scope="row">'+esc(x.date)+' · 휴게 반영 야간근무'+dayLink(x.date,'야간근무')+'</th><td>'+esc(nightLabel(x.before))+'</td><td>'+esc(nightLabel(x.after))+'</td></tr>');
   for(const x of review.criteriaChanges||[])rows.push('<tr data-pay-criteria="'+esc(x.kind)+'"><th scope="row">'+(x.kind==='pay'?'급여 기준':'근무 기준')+'</th><td>'+criterionDetails(x.kind,x.before)+'</td><td>'+criterionDetails(x.kind,x.after)+'</td></tr>');
   const describeAbsence=x=>x?[absenceKindLabels[x.kind],absencePayLabels[x.payTreatment],remainingWorkLabel(x.remainingWork)].filter(Boolean).join(' · '):'미출근 처리 기록 없음';
   for(const x of review.absenceChanges||[])rows.push('<tr><th scope="row">'+esc(x.date)+' 미출근 처리'+dayLink(x.date,'미출근 처리')+'</th><td>'+esc(describeAbsence(x.before))+'</td><td>'+esc(describeAbsence(x.after))+'</td></tr>');
   const overlapText=x=>x?x.records.map(r=>r.date+' · '+kst(r.inAt)+(r.outAt?' ~ '+kst(r.outAt):' · 퇴근 전')+' · 겹침 '+r.overlapMinutes+'분').join('\n'):'겹친 출퇴근 기록 없음';
   for(const x of review.absenceOverlapChanges||[])rows.push('<tr data-pay-absence-overlap><th scope="row">'+esc(x.date)+' · 미출근 재확인'+dayLink(x.date,'미출근 재확인')+'</th><td>'+esc(overlapText(x.before)).replaceAll('\n','<br>')+'</td><td>'+esc(overlapText(x.after)).replaceAll('\n','<br>')+'</td></tr>');
   const describeLeave=x=>x?[payLeaveName(x),absencePayLabels[x.paid]].filter(Boolean).join(' · '):'해당 휴가 없음';
   for(const x of review.leaveChanges||[])rows.push('<tr><th scope="row">'+esc(x.date)+' 휴가'+dayLink(x.date,'휴가')+'</th><td>'+esc(describeLeave(x.before))+'</td><td>'+esc(describeLeave(x.after))+'</td></tr>');
   const panel=document.createElement('details');panel.className='personnel-panel';panel.dataset.payAttendanceReview='';panel.open=review.required;
   const criterionChanged=!!review.criteriaChanges?.length,nightChanged=!!review.nightChanges?.length;
   const subject=criterionChanged?'급여 기준':nightChanged?'야간근무 시간':'근태';
   const title=review.required?subject+' 재확인 필요':'변경된 '+subject+' 확인 완료';
   panel.innerHTML='<summary>'+title+'</summary>'+(review.leavePeriodsChanged?'<p>장기 휴직 기간 또는 급여 구분이 변경됐습니다. 급여 준비 자료의 휴직 기간을 확인하세요.</p>':'')+
    (rows.length?'<div class="personnel-table"><table><thead><tr><th>항목</th><th>확정 당시</th><th>현재</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p>근태 합계는 같고 출퇴근·휴가 또는 정산 기록이 변경됐습니다.</p>')+
    (review.acknowledged?'<p>'+esc(review.reason)+'</p>':busyDraft?'<p>정정 초안에서 이 달 급여를 다시 확인할 수 있습니다.</p>':
    '<p>급여 금액이나 산출 근거에 영향이 있으면 정정 초안을 만드세요. 기존 명세서로 처리할 경우 사유를 남길 수 있습니다.</p>'+field('기존 명세서 유지 사유','attendanceReviewReason',editing.attendanceReviewReason,'text','maxlength="500"')+button('비교 확인·명세서 유지','data-pay-attendance-ack'));
   el.querySelector('[data-slip-print]').closest('section').prepend(panel);
   panel.querySelectorAll('[data-pay-attendance-date]').forEach(control=>control.onclick=()=>{
    if(working||active.pending||active.payStale)return;
    active.focusPayrollReview=active.month;
    active.payStale=true;
    a.openAttendance(active.month,true,control.dataset.payAttendanceDate);
   });
   const reason=panel.querySelector('[data-extra=attendanceReviewReason]'),save=panel.querySelector('[data-pay-attendance-ack]');
   if(!save)return;
   const sync=()=>{editing.attendanceReviewReason=reason.value;save.disabled=active.payStale||!reason.value.trim();};
   reason.oninput=sync;sync();
   save.onclick=()=>{if(!save.disabled)sendAction('attendance_review',{sourceToken:p.preparation.token,reason:reason.value.trim()},()=>{editing.attendanceReviewReason='';});};
  }
  function renderStatementPanel(el,p,last){
   const events=p.events.filter(event=>event.version===last.version);
   const settlement=p.settlement||{state:'unpaid'};
   const delivered=events.find(event=>event.type==='payroll.delivered');
   const payments=p.events.filter(event=>['payroll.paid','payroll.adjusted','payroll.reconciled'].includes(event.type));
   const [payment]=payments;
   const recordedPaymentDate=payments.length===1&&payment.type==='payroll.paid'&&payment.version===last.version&&
    paymentEventAmount(payment,p.versions)>0&&payment.date<=today()?payment.date:'';
   const scope=active.month+'|'+last.version;
   const forms=active.eventForms??={};
   const editing=forms[scope]??={paid:'',delivered:'',redelivered:'',redeliveryReason:'',adjusted:'',reconciled:'',adjustedReason:'',reconciledReason:'',reconciledAmount:''};
   const busyDraft=!!active.payDraft;
   const done=(label,event)=>'<span class="personnel-muted">'+label+' · '+esc(event.date)+(event.type==='payroll.delivered'?' · '+(deliveryLabels[event.method]||'방법 미기록'):'')+'</span>';
   const canUsePortal=p.publishedVersion===last.version&&active.person.userId&&last.employeeUserId===active.person.userId&&ctx.accountActive!==false;
   const record=(event,key,dateLabel,actionLabel,doneLabel)=>event?done(doneLabel,event):busyDraft?'':field(dateLabel,key+'Date',editing[key],'date','max="'+today()+'"')+(key==='delivered'?(recordedPaymentDate?button('기록된 지급일 넣기 · '+esc(recordedPaymentDate),'data-use-payment-date'):'')+
    deliveryMethod('deliveredMethod',editing.deliveredMethod,canUsePortal):'')+button(actionLabel,'data-pay-'+key);
   const again=delivered&&!busyDraft?'<details data-redeliver-panel '+(editing.redeliveryOpen||active.focusDelivery===active.month?'open':'')+'><summary>명세서 재교부 기록</summary>'+field('실제 재교부일','redeliveredDate',editing.redelivered,'date','max="'+today()+'"')+deliveryMethod('redeliveredMethod',editing.redeliveredMethod,canUsePortal)+field('재교부 사유','redeliveryReason',editing.redeliveryReason,'text','maxlength="500"')+button('재교부 기록 저장','data-pay-redeliver')+'</details>':'';
   const settlementInfo=paymentStatus(settlement,record,editing,busyDraft,last.net,p.events.some(event=>event.type==='payroll.adjusted'));
   const focusDelivery=active.focusDelivery===active.month;
   const correctionForm=active.paymentCorrections?.[active.month];
   const showHistory=!!correctionForm?.selected||!!active.paymentHistoryOpen?.[active.month];
   const published=p.publishedVersion;
   const publication='<p>직원 공개 상태 · '+(published?published+'차 명세서 공개 중':'공개된 명세서 없음')+'</p>';
   const showLatest=!busyDraft&&active.person.userId&&published!==last.version;
   const publicationNeedsReview=showLatest&&p.attendanceReview?.publicationRequired;
   el.insertAdjacentHTML('beforeend','<section class="personnel-panel personnel-statement-panel"><div class="personnel-statement-header"><h3>확정 명세서 · '+last.version+'차</h3>'+button('명세서 인쇄·PDF','data-slip-print')+'</div>'+statementHTML(last)+'<div class="personnel-statement-actions">'+publication+'<div class="personnel-bar">'+(showLatest?button('이 직원 본인에게 공개','data-pay-publish'+(publicationNeedsReview?' disabled aria-describedby="pay-publication-review"':'')):'')+(published?button('본인 공개 중지','data-pay-unpublish'):'')+'</div></div>'+(publicationNeedsReview?'<p id="pay-publication-review" role="status">급여에 영향을 주는 근태·급여 기준 변경을 위에서 비교·재확인한 뒤 공개할 수 있습니다.</p>':'')+(!busyDraft?'<div class="personnel-statement-correction">'+field('정정 사유','correctionReason',active.forms.correctionReason,'text','maxlength="500"')+button('정정 초안 만들기','data-pay-correct')+'</div>':'')+'<div class="personnel-statement-records"><div><h4>실제 지급</h4>'+settlementInfo+'</div><div><h4>명세서 교부</h4>'+record(delivered,'delivered','실제 교부일','명세서 교부 기록','명세서 교부 완료')+again+'</div></div><p class="personnel-muted">이체할 때마다 날짜와 금액을 기록하세요. 직원 공개와 실제 교부 기록은 각 항목에서 관리합니다.</p>'+(p.events.length?'<details data-payment-history '+(showHistory?'open':'')+'><summary>지급·교부 이력</summary>'+p.events.map(event=>paymentEventHTML(event,p)).join('')+'<div data-pay-date-form></div></details>':'')+'</section>'+(p.versions.length>1?'<details class="personnel-panel"><summary>이전 확정 명세서</summary>'+p.versions.slice(0,-1).map(x=>'<div><strong>'+x.version+'차 · '+esc(x.confirmedAt.slice(0,10))+'</strong>'+statementHTML(x)+button('이 버전 인쇄','data-old-slip="'+x.version+'"')+'</div>').join('')+'</details>':''));
   if(focusDelivery){
    active.focusDelivery=null;
    const target=el.querySelector('[data-extra="deliveredDate"],[data-extra="redeliveredDate"],[data-slip-print]');
    const delivery=el.querySelector('[data-extra="deliveredDate"]')||el.querySelector('[data-extra="redeliveredDate"]')||target;
    delivery?.focus();
   }
   el.querySelector('[data-slip-print]').onclick=()=>print(last);
   for(const b of el.querySelectorAll('[data-old-slip]'))b.onclick=()=>print(p.versions.find(x=>x.version===Number(b.dataset.oldSlip)));
   const sendAction=(action,values,ack)=>void mutate({action:'payroll.'+action,month:active.month,payrollRevision:p.revision,...values},ack);
   mountAttendanceReview(el,p,editing,sendAction,busyDraft);
   bindPaymentDateCorrection(el,p,sendAction);
   el.querySelector('[data-pay-publish]')?.addEventListener('click',()=>sendAction('publish',{publish:true}));
   el.querySelector('[data-pay-unpublish]')?.addEventListener('click',()=>sendAction('publish',{publish:false}));
   const correction=el.querySelector('[data-extra=correctionReason]'),correct=el.querySelector('[data-pay-correct]');
   if(correction){
    const sync=()=>{active.forms.correctionReason=correction.value;correct.disabled=active.payStale||!correction.value.trim();};
    correction.oninput=sync;sync();
    correct.onclick=()=>sendAction('correct',{reason:correction.value.trim()},()=>{active.forms.correctionReason=active.baseline.correctionReason='';});
   }
   const transferPanel=el.querySelector('[data-pay-transfer-panel]');
   if(transferPanel)transferPanel.ontoggle=()=>{if(transferPanel.isConnected)editing.transferOpen=transferPanel.open;};
   const redeliveryPanel=el.querySelector('[data-redeliver-panel]');
   if(redeliveryPanel)redeliveryPanel.ontoggle=()=>{if(redeliveryPanel.isConnected)editing.redeliveryOpen=redeliveryPanel.open;};
   for(const key of ['paid','delivered','redelivered','adjusted','reconciled']){
    const date=el.querySelector('[data-extra="'+key+'Date"]'),control=el.querySelector('[data-pay-'+(key==='redelivered'?'redeliver':key)+']')||(key==='adjusted'?el.querySelector('[data-pay-transfer]'):null);
    if(!date||!control)continue;
    const reason=el.querySelector('[data-extra="'+({redelivered:'redeliveryReason',adjusted:'adjustedReason',reconciled:'reconciledReason'}[key]||'')+'"]');
    const method=el.querySelector('[data-extra="'+key+'Method"]');
    const usePaymentDate=key==='delivered'?el.querySelector('[data-use-payment-date]'):null;
    const amountField=el.querySelector('[data-extra="'+key+'Amount"]'),direction=key==='adjusted'?el.querySelector('[data-extra=adjustedDirection]'):null;
    const update=()=>{
     const blocked=active.payStale||active.pending||working;
     control.disabled=blocked||!date.value||date.value>today()||!!method&&!method.value||!!direction&&!direction.value||!!reason&&!reason.value.trim()||!!amountField&&(amountField.value===''||!amountField.validity.valid);
     if(usePaymentDate){usePaymentDate.hidden=!!date.value;usePaymentDate.disabled=blocked;}
    };
    const rememberDate=()=>{editing[key]=date.value;update();};
    date.oninput=rememberDate;
    if(usePaymentDate)usePaymentDate.onclick=()=>{
     if(date.value||active.payStale||active.pending||working)return;
     date.value=recordedPaymentDate;
     rememberDate();
     date.focus();
    };
    if(method)method.onchange=()=>{editing[key+'Method']=method.value;update();};
    if(reason)reason.oninput=()=>{editing[reason.dataset.extra]=reason.value;update();};
    if(amountField)amountField.oninput=()=>{editing[amountField.dataset.extra]=amountField.value;update();};
    if(direction)direction.onchange=()=>{
     editing.adjustedDirection=direction.value;
     if(editing.adjustedAmount===undefined)amountField.value=suggestedTransferAmount(settlement,direction.value);
     update();
    };
    update();
    control.onclick=()=>{
     if(control.disabled)return;
     const values={date:date.value};if(method)values.method=method.value;
     if(reason)values.reason=reason.value.trim();
     if(amountField)values.amount=Number(amountField.value);
     if(direction){
      values.transferKind=direction.value;
      values.expectedRemaining=settlement.remaining;
     }
     if(key==='redelivered')editing.redeliveryOpen=true;
     sendAction(key,values,()=>{
      if(key==='redelivered')editing.redeliveryOpen=false;
      editing[key]='';if(method)editing[key+'Method']='';if(reason)editing[reason.dataset.extra]='';if(amountField)delete editing[amountField.dataset.extra];
      if(direction){delete editing.adjustedDirection;if(transferPanel)editing.transferOpen=true;}
     });
    };
   }
  }
  function paymentStatus(value,record,editing,busyDraft,net,hasAdjustments){
   if(value.state==='unpaid'){
    const amount=field('실제 이체액 (원)','paidAmount',editing.paidAmount??net,'number','min="'+(net?1:0)+'" max="10000000000" step="1" required');
    return '<div><p>누적 실제 지급 '+money(0)+' · 남은 차액 '+money(net)+'</p>'+
     (busyDraft?'':amount+record(null,'paid','실제 지급일','이체 내역 기록','지급 완료'))+'</div>';
   }
   if(value.state==='review'){
    const form=busyDraft?'':'<details><summary>누적 실제 지급액 확인</summary>'+field('누적 실제 지급액 (원)','reconciledAmount',editing.reconciledAmount,'number','min="0" max="10000000000" step="1"')+field('확인일','reconciledDate',editing.reconciled,'date','max="'+today()+'"')+field('확인 사유','reconciledReason',editing.reconciledReason,'text','maxlength="500"')+button('확인한 지급액 기록','data-pay-reconciled')+'</details>';
    return '<div><p>기존 지급 기록이 여러 건입니다. 지급·교부 이력과 이체 내역을 대조한 뒤 누적 실제 지급액을 확인하세요.</p>'+form+'</div>';
   }
   const label=value.reconciled?'확인한 지급액':'첫 지급';
   const original='<span class="personnel-muted">'+(value.state==='paid'?'지급 완료':'기존 지급 기록 있음')+(hasAdjustments?'':' · '+esc(value.originalDate))+'</span><p>'+label+' '+money(value.originalAmount)+' ('+value.originalVersion+'차) · 누적 실제 지급 '+money(value.actual)+'</p>';
   const paid=value.state==='paid',action=value.remaining>0?'추가 지급':'환급';
   const balance=paid?'남은 차액 '+money(0):'남은 차액 · '+action+' '+money(Math.abs(value.remaining));
   const form=transferForm(value,editing,paid);
   return '<div>'+original+'<p>'+balance+'</p>'+(paid?
    '<details data-pay-transfer-panel '+(editing.transferOpen||editing.adjusted||editing.adjustedReason?'open':'')+'><summary>추가 이체·환급 기록</summary>'+form+'</details>':form)+'</div>';
  }
  function suggestedTransferAmount(settlement,direction){
   return (direction==='payment'&&settlement.remaining>0)||(direction==='refund'&&settlement.remaining<0)?Math.abs(settlement.remaining):'';
  }
  function transferForm(settlement,editing,paid){
   const direction=editing.adjustedDirection??(settlement.remaining>0?'payment':settlement.remaining<0?'refund':'');
   const options=[['','선택'],['payment','추가 이체'],['refund','환급받음']];
   return '<div class="personnel-grid"><label>거래 구분<select data-extra="adjustedDirection">'+options.map(([key,label])=>'<option value="'+key+'"'+(key===direction?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
    field('실제 거래일','adjustedDate',editing.adjusted,'date','max="'+today()+'"')+
    field('실제 금액 (원)','adjustedAmount',editing.adjustedAmount??suggestedTransferAmount(settlement,direction),'number','min="1" max="10000000000" step="1" required')+
    field('거래 사유','adjustedReason',editing.adjustedReason,'text','maxlength="500"')+'</div>'+
    button('거래 내역 기록',paid?'data-pay-transfer':'data-pay-adjusted');
  }
  function bindPaymentDateCorrection(el,p,sendAction){
   const panel=el.querySelector('[data-payment-history]');
   if(!panel)return;
   const month=active.month,owner=active,host=panel.querySelector('[data-pay-date-form]');
   const corrections=owner.paymentCorrections??={},opened=owner.paymentHistoryOpen??={};
   const forms=corrections[month]??={selected:null,drafts:new Map()};
   panel.ontoggle=()=>{if(panel.isConnected)opened[month]=panel.open;};
   const show=focus=>{
    const draftKey=forms.selected,f=forms.drafts.get(draftKey);host.replaceChildren();if(!f)return;
    const event=p.events.find(row=>row.eventIndex===f.index);
    if(!event)return;
    host.className='personnel-panel';
    const amount=f.kind==='amount',key=amount?'amount':'date',label=amount?'금액':'날짜';
    const current=amount?paymentEventAmount(event,p.versions):event.date;
    const changed=current!==f.previous;
    const minimum=event.type==='payroll.adjusted'?-10000000000:0;
    host.innerHTML='<h4>'+esc(paymentEventLabel(event,p.versions))+' '+label+' 정정</h4><p>'+(amount?'현재 기록 금액 '+money(current):'현재 기록일 '+esc(current))+'</p>'+
     (changed?'<p role="status">기록이 변경되었습니다. 최신 이력을 확인해주세요.</p>'+button('최신 '+label+' 확인','data-date-latest'):'')+
     (amount?field('정정 금액 (원)','eventCorrectionAmount',f.amount,'number','min="'+minimum+'" max="10000000000" step="1" required'):field('정정 날짜','eventCorrectionDate',f.date,'date','max="'+today()+'"'))+
     field('정정 사유','eventCorrectionReason',f.reason,'text','maxlength="500"')+
     button(label+' 정정 저장',amount?'data-amount-save':'data-date-save')+' '+button('닫기','data-date-close')+' '+button('작성 내용 버리기','data-date-discard hidden');
    const input=host.querySelector(amount?'[data-extra=eventCorrectionAmount]':'[data-extra=eventCorrectionDate]'),reason=host.querySelector('[data-extra=eventCorrectionReason]'),save=host.querySelector(amount?'[data-amount-save]':'[data-date-save]'),discard=host.querySelector('[data-date-discard]');
    const sync=()=>{
     f[key]=input.value;f.reason=reason.value;
     discard.hidden=!correctionDirty(f);
     const invalid=amount?!input.validity.valid||!Number.isSafeInteger(Number(f.amount))||Number(f.amount)===current:f.date===current||f.date>today();
     save.disabled=working||active.payStale||changed||!f[key]||invalid||!f.reason.trim()||(amount&&!canCorrectPaymentAmount(event,p));
    };
    input.oninput=reason.oninput=sync;sync();
    host.querySelector('[data-date-latest]')?.addEventListener('click',()=>{f.previous=current;show(true);});
    const clearDraft=()=>{
     forms.drafts.delete(draftKey);
     if(forms.selected===draftKey)forms.selected=null;
    };
    const closeDraft=()=>{
     forms.selected=null;host.className='';show(false);
     panel.querySelector('[data-pay-'+key+'-edit="'+f.index+'"]')?.focus({preventScroll:true});
    };
    host.querySelector('[data-date-close]').onclick=()=>{
     if(!correctionDirty(f))clearDraft();
     closeDraft();
    };
    discard.onclick=async()=>{
     const currentForm=()=>panel.isConnected&&discard.isConnected&&owner===active&&identity===a.identity()&&a.ready()&&forms.selected===draftKey&&!working;
     if(!currentForm()||!correctionDirty(f))return;
     const ok=await g.ClinicDialog.confirm({message:'이 지급 정정의 작성 내용을 버릴까요?',confirmLabel:'작성 내용 버리기',valid:currentForm});
     if(ok&&currentForm()){clearDraft();closeDraft();}
    };
    save.onclick=()=>{
     sync();if(save.disabled)return;
     const correction=amount?{previousAmount:f.previous,amount:Number(f.amount)}:{previousDate:f.previous,date:f.date};
     sendAction(amount?'amount_corrected':'date_corrected',{eventIndex:f.index,...correction,reason:f.reason.trim()},()=>{clearDraft();opened[month]=true;});
    };
    if(focus){input.focus();host.scrollIntoView({block:'nearest'});}
   };
   for(const edit of panel.querySelectorAll('[data-pay-date-edit],[data-pay-amount-edit]')){
    edit.onclick=()=>{
     const amount=edit.hasAttribute('data-pay-amount-edit'),key=amount?'amount':'date';
     const index=Number(amount?edit.dataset.payAmountEdit:edit.dataset.payDateEdit),event=p.events.find(row=>row.eventIndex===index);
     if(!event)return;
     const draftKey=key+'|'+index;
     if(!forms.drafts.has(draftKey)){
      const previous=amount?paymentEventAmount(event,p.versions):event.date;
      forms.drafts.set(draftKey,{kind:key,index,previous,[key]:String(previous),reason:''});
     }
     forms.selected=draftKey;
     show(true);
    };
   }
   show(false);
  }
  function paymentEventLabel(event,versions){
   if(event.type==='payroll.paid'&&paymentEventAmount(event,versions)!==versions.find(v=>v.version===event.version)?.net)return '실제 이체';
   return {'payroll.paid':'지급 완료','payroll.delivered':'명세서 교부','payroll.redelivered':'명세서 재교부','payroll.adjusted':event.amount<0?'환급':'추가 지급','payroll.reconciled':'누적 지급액 확인'}[event.type]||'처리 기록';
  }
  function paymentEventAmount(event,versions){
   return event.amount??(event.type==='payroll.paid'?versions.find(v=>v.version===event.version)?.net:undefined);
  }
  function canCorrectPaymentAmount(event,p){
   if(!['payroll.paid','payroll.adjusted','payroll.reconciled'].includes(event.type)||!Number.isSafeInteger(event.eventIndex)||p.settlement?.state==='review'||!Number.isSafeInteger(paymentEventAmount(event,p.versions)))return false;
   const baseline=p.events.findLast(e=>e.type==='payroll.reconciled');
   return !baseline||event.eventIndex>=baseline.eventIndex;
  }
  function paymentEventHTML(event,p){
   if(event.type==='payroll.attendance_review')return '<p>'+esc(event.at?.slice(0,10))+' · 근태 재확인 · '+event.version+'차 · '+esc(event.note)+'</p>';
   if(event.type==='payroll.date_corrected')return '<p>날짜 정정 · '+esc(event.previousDate)+' → '+esc(event.date)+' · '+event.version+'차 · '+esc(event.note)+'</p>';
   if(event.type==='payroll.amount_corrected')return '<p>'+esc(event.at?.slice(0,10))+' · 실제 금액 정정 · '+money(event.previousAmount)+' → '+money(event.amount)+' · '+event.version+'차 · '+esc(event.note)+'</p>';
   const amount=paymentEventAmount(event,p.versions);
   const text=esc(event.date)+' · '+paymentEventLabel(event,p.versions)+(event.method?' · '+esc(deliveryLabels[event.method]||'방법 미기록'):'')+(amount===undefined?'':' '+money(Math.abs(amount)))+' · '+event.version+'차'+(event.note?' · '+esc(event.note):'')+(event.originalDate?' · 최초 기록 '+esc(event.originalDate):'');
   const edit=Number.isSafeInteger(event.eventIndex)&&event.type!=='payroll.reconciled'?button('날짜 정정','data-pay-date-edit="'+event.eventIndex+'" aria-label="'+esc(paymentEventLabel(event,p.versions)+' '+event.date+' 날짜 정정')+'"'):'';
   const correction=canCorrectPaymentAmount(event,p)?button('금액 정정','data-pay-amount-edit="'+event.eventIndex+'" aria-label="'+esc(paymentEventLabel(event,p.versions)+' '+event.date+' 금액 정정')+'"'):'';
   return '<div class="personnel-bar"><p>'+text+'</p>'+edit+correction+'</div>';
  }
  function statementHTML(d){
   const fact=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value||'미입력')+'</dd></div>';
   const items=(label,values)=>'<table aria-label="'+label+'"><colgroup><col><col class="personnel-statement-amount"><col></colgroup><thead><tr>'+
    '<th scope="col">'+label+'</th><th scope="col">금액</th><th scope="col">산출 근거</th></tr></thead><tbody>'+
    (values.map(x=>'<tr><th scope="row">'+esc(x.name)+'</th><td>'+money(x.amount)+'</td><td>'+esc(x.calculation)+'</td></tr>').join('')||
     '<tr><td colspan="3">기록된 항목 없음</td></tr>')+'</tbody></table>';
   const totals=[['지급 총액',d.gross],['공제 총액',d.deducted],['실지급액',d.net]].map(([label,amount])=>'<p>'+label+' <strong>'+money(amount)+'</strong></p>').join('');
   return '<div class="personnel-statement"><dl class="personnel-statement-meta">'+fact('사업장',d.employer)+
    fact('직원',d.employeeName)+(d.employeeNumber?fact('사번',d.employeeNumber):'')+fact('급여 대상 월',d.month)+fact('지급일',d.payDate)+'</dl>'+
    items('지급 항목',d.earnings)+items('공제 항목',d.deductions)+'<div class="personnel-statement-totals">'+totals+'</div>'+
    (d.preparation?'<p>확인된 근무시간 · 연장 '+esc(d.preparation.overtime)+'분 · 휴일 '+esc(d.preparation.holiday)+'분 · 야간 '+esc(d.preparation.night)+'분</p>':'')+
    (d.note?'<p><strong>안내·비고</strong> '+esc(d.note)+'</p>':'')+(d.correctionReason?'<p><strong>정정 사유</strong> '+esc(d.correctionReason)+'</p>':'')+'</div>';
  }
  function print(d){const frame=document.createElement('iframe');frame.title='임금명세서 인쇄';frame.style.cssText='position:fixed;width:1px;height:1px;left:-10000px';document.body.append(frame);frame.contentDocument.open();frame.contentDocument.write('<!doctype html><html lang="ko"><meta charset="utf-8"><title>임금명세서</title><style>body{font:11pt/1.45 sans-serif;color:#173e45}h1{font-size:20pt;margin:0 0 5mm}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:3mm 0 4mm}.personnel-statement-amount{width:28%}td,th{border:1px solid #b9cecb;padding:2mm;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}td:nth-child(2),thead th:nth-child(2){text-align:right;font-variant-numeric:tabular-nums}p{white-space:pre-wrap;overflow-wrap:anywhere}tr,.personnel-statement-totals{break-inside:avoid}thead{display:table-header-group}.personnel-statement-meta,.personnel-statement-totals{display:flex;flex-wrap:wrap;gap:2mm 6mm;padding:2mm 0;margin:0 0 3mm;border-bottom:1px solid #b9cecb}.personnel-statement-meta>div{min-width:26mm;overflow-wrap:anywhere}.personnel-statement-meta dd,.personnel-statement-totals p{margin:0}.personnel-statement-meta dt{font-size:9pt}@page{size:A4;margin:18mm}</style><h1>임금명세서</h1>'+statementHTML(d)+'</html>');frame.contentDocument.close();frame.contentWindow.onafterprint=()=>frame.remove();setTimeout(()=>{if(frame.isConnected){frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);}},150);}
  function exportCSV(p){const d=active.payDraft||p.versions.at(-1),prep=p.preparation,rows=[['직원','급여 월','근태 마감','정산 미확정','확인할 업무','연장(분)','휴일(분)','야간(분)'],[active.person.name,active.month,prep.closed?'마감':'미마감',prep.unreviewed,prep.issues.length,prep.overtime,prep.holiday,prep.night],['실제 근무(분)',prep.minutes,'근태 기록(건)',prep.days],['입사일',prep.profile.joined||'','퇴사일',prep.profile.left||''],['적용일','급여 기준(원)'],...(prep.basis.at?[ [prep.basis.at.effective,prep.basis.at.total] ]:prep.basis.legacy!=null?[['연도별 기존 월급',prep.basis.legacy]]:[]),...prep.basis.changes.map(x=>[x.effective,x.total]),['휴가일','유형','사용 단위','상태','급여 정산 구분'],...prep.leaves.map(x=>[x.date,payLeaveName(x),x.part,x.status,absencePayLabels[x.paid]||'']),...((prep.absences||[]).length?[['미출근일','처리 구분','급여 정산 구분'],...prep.absences.map(x=>[x.date,x.label,absencePayLabels[x.payTreatment]||''])]:[]),...(prep.leavePeriods?.length?[['장기 휴직 기간','급여 구분'],...payPeriods(prep).map(x=>[x.date,x.label])]:[]),['확인할 근태','내용'],...prep.issues.map(x=>[x.date,x.label]),['급여 자료',d?(active.payDraft?'작성 중 초안':'확정 '+d.version+'차'):'미작성'],['구분','항목','금액','계산방법'],...(d?.earnings||[]).map(x=>['지급',x.name,x.amount,x.calculation]),...(d?.deductions||[]).map(x=>['공제',x.name,x.amount,x.calculation])],cell=csvCell,blob=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='급여준비-'+active.month+'-'+safePayrollFileName(active.person.name)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function csvCell(value){
   if(typeof value==='number'&&Number.isFinite(value))return String(value);
   return '"'+String(value??'').replace(/^(?:[\t\r\n]|\s*[=+@-])/,"'$&").replace(/"/g,'""')+'"';
  }
  function safePayrollFileName(value){
   return String(value||'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim().slice(0,64).replace(/[. ]+$/,'')||'직원';
  }
  function reset(){serial++;states.clear();rosterFiltersByMonth.clear();active=null;body=null;ctx=null;working=false;}
  return {render,dirty,busy:()=>working,reset,print,readSavedPayroll,hasPayrollEdits,refreshImportedPayroll};
 }
 g.ClinicPersonnelPayroll={create};
})(window);
