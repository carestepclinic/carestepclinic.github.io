(function(g){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10),clone=v=>JSON.parse(JSON.stringify(v)),states={active:'재직',leave:'휴직',retired:'퇴직'},labels={name:'이름',phone:'연락처',email:'이메일',address:'주소',birthDate:'생년월일',sex:'성별',emergencyContact:'비상 연락처',job:'직무',position:'직책',employmentType:'고용 형태',status:'재직 상태',contractStart:'현재 근로계약 시작일',contractEnd:'현재 근로계약 종료일',probationEnd:'수습 종료일',career:'주요 경력',endReason:'퇴직 사유',managerNote:'관리자 메모',qualifications:'자격·면허',profile:'재직·근무 기준',salaries:'연도별 세전 월급'};
 const profile=()=>({kind:'employee',joined:'',left:'',reviewOn:'',weeklyHours:0,weeklyHoliday:-1,note:''}),blank=()=>({...Object.fromEntries(Object.keys(labels).map(k=>[k,''])),status:'active',qualifications:[],salaries:{},profile:profile()});
 function mount(root,a){
  root.classList.add('personnel');let identity='',generation=0,list=null,card=null,draft=null,baseline=null,tab='basic',query='',filter='active',busy=false,loading=false,message='',disposed=false,requestCache=null,profileReason='',historyView=null,salaryYear=today().slice(0,4),salaryOpen=false;const dialogs=new Set(),documentChoices=new Map(),documentRefresh=new Map(),summaryMonths=new Map(),summaryCache=new Map(),trainingCache=new Map(),staffDrafts=new Map(),documentMatches=new Map(),openDocumentArchives=new Set();let relatedHop=false,payCompare=null,payrollEntry=null;
  let registerBack=false,exitReturn=null,exitResume=null,documentFlow=null,documentResume=null,checklistReturn=null,ledgerReturn=null,rosterDeadlineReturn=null,payrollWorkOrigin=null,payCompareReturn=null;
  const openLeavePeriods=new Set(),deadlineReads=new Map(),cardReads=new Map();
  const documentQueries=new Map(),documentPickerQueries=new Map(),contractDrafts=new Map();
  const valid=n=>!disposed&&n===generation&&identity===a.identity()&&a.ready(),manager=()=>!!list?.manager&&card?.manager!==false;
  const staffDraftKey=person=>JSON.stringify([person.id,person.userId||'']);
  const qualificationFields=['name','number','issued','expires'];
  const emptyNewQualification=q=>q.newRow&&!qualificationFields.some(field=>String(q[field]??'').trim());
  const editableValue=(person,field)=>field==='qualifications'?(person.qualifications||[]).filter(q=>!q.removed&&!emptyNewQualification(q)).map(({removed,newRow,...q})=>q):person[field];
  function comparable(p){const r={};for(const k of Object.keys(labels))if(k!=='profile'||!card?.card.userId)r[k]=editableValue(p,k);return JSON.stringify(r);}
  const makePayroll=()=>g.ClinicPersonnelPayroll?.create({identity:a.identity,ready:a.ready,request:a.request,refresh:refreshExtra,navigateTab:extraNavigate,openAttendance,openPayrollWorkBasis,mountHrHistory,canOpenPayCompare,openPayCompare,openPayrollEmployee:(id,month)=>readCard(id,null,month)});
  let extra=makePayroll();
  const essentials=g.ClinicStaffEssentials?.create({
   openDocuments:openStaffDocuments,
   uploadContractDocument,
   contractDocumentPending:id=>documentRefresh.get(id),
   retryContractDocument,
   readContractDeliveries,
   downloadDocument:downloadPersonnelDocument,
   previewDocument:previewPersonnelDocument,
   openLedgerPayroll,
   openRegisterPerson:(id,issue)=>manager()&&!card?readCard(id,{...issue,fromRegister:true},null,true):{opened:false,denied:!manager()},
   request:a.request,clinicName:()=>a.clinicName?.()||'',current:()=>card?.card,profileRevision:()=>card?.profileRevision,canRehire:()=>!profileChanges().length&&same(draft.status,baseline.status),busy:()=>busy||loading||extra?.busy(),canReadAttendance:()=>list?.attendanceManager!==false||card?.card.userId===list?.selfId,printStatement:statement=>extra?.print(statement),
   navigate:(next,month,focus,fromExit)=>{if(next==='payroll'&&fromExit)exitReturn={...fromExit,id:card.card.id};if(next==='account'){openTeam();return;}if(next==='attendance'&&month&&card?.card.userId)summaryMonths.set(card.card.userId,month);tab=next;renderCard(month,false,null,next==='payroll'&&focus!=='compare',focus==='compare');},
   async save(payload,onAck,onConflict,deliveryRevision){
    let result=null;
    await operation(async n=>{
     const id=card.card.id;
     const delivery=payload.action==='contract.deliver';
     const revision=delivery&&Number.isInteger(deliveryRevision)?Math.max(card.revision,deliveryRevision):card.revision;
     let r;
     try{r=await post({...payload,id,revision});}
     catch(error){
      const code=Number(error.status||error.statusCode);
      if(delivery&&(code===401||code===403)){
       if(valid(n)&&card?.card.id===id)denyContractDeliveryAccess();
       return;
      }
      if(code!==409)throw error;
      if(delivery){
       result={deliveryConflict:await loadContractDeliveryHistory(n,id,payload.contractId)};
       return;
      }
      if(!onConflict)throw error;
      if(!await refreshStaffRecords(n,id,{departure:payload.action==='staff.departure'}))return;
      if(!onConflict())throw error;
      requestCache=null;result={pending:false};render();return;
     }
     if(!valid(n)||card?.card.id!==id)return;
     if(delivery&&r.unchanged){
      result={deliveryConflict:await loadContractDeliveryHistory(n,id,payload.contractId)};
      return;
     }
     if(revision!==card.revision)card.draftRevision??=card.revision;
     card.revision=r.revision??card.revision;requestCache=null;onAck(r);result={pending:true};
     try{if(await refreshStaffRecords(n,id,{employment:payload.action==='employment.rehire'})){result.pending=false;render();}}catch(e){tell('저장은 완료됐습니다. 최신 내역을 다시 조회해주세요.');}
    });
    return result;
   },
   async refresh(employment=false){
    let ok=false;
    await operation(async n=>{ok=await refreshStaffRecords(n,card.card.id,{employment});if(ok&&employment)render();});
    return ok;
   }
  });
  async function readContractDeliveries(id,contractId){
   if(tab!=='employment'||card?.card.id!==id||!manager()||busy||loading||extra?.busy()||!valid(generation))return false;
   let loaded;
   await operation(async n=>{loaded=await loadContractDeliveryHistory(n,id,contractId);});
   return loaded;
  }
  function denyContractDeliveryAccess(documents=[]){
   card.manager=false;
   card.deliveryAccessDenied=true;
   card.card.staffRecords={};
   card.card.documents=clone(documents);
   message='근로계약서와 교부 기록의 조회 권한을 확인해주세요. 입력한 날짜와 방법은 유지됩니다.';
   render();
   root.querySelector('[data-delivery-access-retry]')?.focus({preventScroll:true});
  }
  async function loadContractDeliveryHistory(n,id,contractId){
   if(!valid(n)||tab!=='employment'||card?.card.id!==id)return;
   const recheck=card.deliveryAccessDenied&&!contractId&&list?.manager;
   if(!manager()&&!recheck)return;
   const key=staffDraftKey(card.card);
   const current=()=>valid(n)&&tab==='employment'&&card?.card.id===id&&staffDraftKey(card.card)===key;
   let latest;
   try{latest=await a.request('/personnel?id='+encodeURIComponent(id));}
   catch(error){
    if(current()){
     if([401,403].includes(Number(error.status||error.statusCode)))denyContractDeliveryAccess();
     else if(recheck)tell('조회 권한을 확인하지 못했습니다. 다시 시도해주세요.');
    }
    return;
   }
   if(!current())return;
   if(!latest.card||staffDraftKey(latest.card)!==key){
    if(recheck)tell('최신 인사카드를 확인하지 못했습니다. 직원 명단에서 다시 열어주세요.');
    return;
   }
   if(!latest.manager){denyContractDeliveryAccess(latest.card.documents||[]);return;}
   if(contractId){
    const contract=card.card.staffRecords?.contracts?.find(item=>item.id===contractId);
    const fresh=latest.card.staffRecords?.contracts?.find(item=>item.id===contractId);
    if(!contract||!fresh)return;
    contract.deliveries=clone(fresh.deliveries||[]);
   }else{
    if(latest.revision!==card.revision)card.draftRevision??=card.revision;
    card.revision=latest.revision;
    card.card.staffRecords=clone(latest.card.staffRecords||{});
    card.card.documents=clone(latest.card.documents||[]);
   }
   requestCache=null;
   if(recheck){
    card.manager=true;
    delete card.deliveryAccessDenied;
    message='조회 권한을 확인했습니다. 작성하던 교부 기록을 이어서 입력할 수 있습니다.';
    render();
    root.querySelector('[data-staff-person="contracts"] > summary')?.focus({preventScroll:true});
   }
   return {revision:latest.revision};
  }
  async function refreshStaffRecords(n,id,{employment=false,departure=false}={}){
   const latest=await a.request('/personnel?id='+encodeURIComponent(id));
   if(!valid(n)||card?.card.id!==id)return false;
   if(departure){
    if(!latest.manager)throw Error('4대보험 신고 기록을 조회할 권한이 없습니다.');
    if((latest.card.userId||'')!==(card.card.userId||''))throw Error('연결된 직원 계정이 변경되었습니다. 작성 내용은 유지했습니다.');
    card.draftRevision??=card.revision;
    card.revision=latest.revision;
    card.card.documents=clone(latest.card.documents||[]);
   }
   card.card.staffRecords=clone(latest.card.staffRecords||{});
   if(employment){
    if(latest.card.profile.joined!==card.card.profile.joined)delete draft.profile.effectiveOn;
    const fresh=profileValue(latest.card.profile,draft.profile.effectiveOn);
    for(const key of profileFields)if(same(draft.profile[key],baseline.profile[key]))draft.profile[key]=fresh[key];
    baseline.profile=clone(fresh);card.card.profile=clone(latest.card.profile);card.profileRevision=latest.profileRevision;
    for(const key of ['status','endReason']){if(same(draft[key],baseline[key]))draft[key]=latest.card[key]||'';baseline[key]=latest.card[key]||'';card.card[key]=latest.card[key]||'';}
    card.card.employmentPeriods=clone(latest.card.employmentPeriods||[]);card.revision=latest.revision;summaryCache.clear();
   }
   return true;
  }
  async function refreshExtra(){const id=card.card.id,n=generation,r=await a.request('/personnel?id='+encodeURIComponent(id));if(!valid(n)||card?.card.id!==id)throw Error('직원 화면이 변경되었습니다.');for(const k of ['salaryTerms','hrChanges','hrChecklist'])card.card[k]=clone(r.card[k]|| (k==='hrChecklist'?{}:[]));for(const k of ['job','position','employmentType','status']){if(same(draft[k],baseline[k]))draft[k]=baseline[k]=r.card[k]||'';card.card[k]=r.card[k]||'';}return r;}
  function related(view,options){if(busy||loading||extra?.busy()||dialogs.size||!valid(generation))return;relatedHop=true;try{a.navigate(view,options);}finally{relatedHop=false;}}
  function openAttendance(month,settlement=false,date='',allowance=false){
   if(!card?.card.userId||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return;
   related('practice',{practiceTab:'attendance',attendanceUser:card.card.userId,attendanceMonth:date?date.slice(0,7):month,
    ...(date?{attendanceDate:date}:{}),...(allowance?{attendanceAllowance:true}:{}),personnelReturn:settlement?'payroll':'attendance'});
  }
  async function openPayrollWorkBasis(month,period,status){
   if(!manager()||!card?.stored||!card.card.userId||tab!=='payroll'||busy||loading||extra?.busy()||!valid(generation))return;
   if(!/^\d{4}-\d{2}$/.test(month)||!/^\d{4}-\d{2}-\d{2}$/.test(period.from)||period.from.slice(0,7)!==month)return;
   const n=generation,{id,userId}=card.card;
   const current=()=>valid(n)&&manager()&&status.isConnected&&tab==='payroll'&&card?.card.id===id&&!busy&&!loading&&!extra?.busy();
   status.textContent='근무 기준을 불러오는 중입니다.';
   try{
    const latest=await a.request('/personnel?id='+encodeURIComponent(id));
    if(!current())return;
    if(!latest.manager){status.textContent='근무 기준을 조회할 권한이 없습니다.';return;}
    if(latest.card?.id!==id||latest.card.userId!==userId){
     status.textContent='연결된 직원 계정이 변경되었습니다. 최신 급여 자료를 다시 확인해주세요.';return;
    }
    payrollWorkOrigin={id,month,period:{...period},saved:profileValue(latest.card.profile,period.from),focus:true};
    tab='employment';message='';render();
   }catch(error){
    if(!current())return;
    status.textContent=[401,403].includes(Number(error.status||error.statusCode))?'근무 기준을 조회할 권한이 없습니다.':
     '근무 기준을 불러오지 못했습니다. 같은 버튼으로 다시 시도해주세요.';
   }
  }
  function extraNavigate(next,payrollMonth,task=''){
   if(extra?.busy())return;
   if(next==='account'){openTeam();return;}
   if(task||next==='contracts'){
    if(!manager()||!card?.stored||busy||loading)return;
    checklistReturn={id:card.card.id,scroll:g.scrollY,task:task||'join.contract',
     target:next==='contracts'?'employment':next,open:next==='contracts'};
   }
   tab=next==='contracts'?'employment':next;
   if(next==='payroll'&&payrollMonth)renderCard(payrollMonth);
   else render();
   if(next==='contracts')root.querySelector('[data-staff-person=contracts] [data-staff-field=signedOn]')?.focus();
  }
  function returnToChecklist(){
   if(!checklistReturn||card?.card.id!==checklistReturn.id||!manager()||busy||loading||extra?.busy())return;
   const {scroll,task}=checklistReturn;
   checklistReturn=null;documentFlow=null;tab='hr';message='';render();
   const action=root.querySelector('[data-check-task="'+CSS.escape(task)+'"]');
   const section=action?.closest('details');
   if(section)section.open=true;
   const target=action||root.querySelector('[data-tab=hr]');
   target?.focus({preventScroll:true});
   g.scrollTo({top:scroll,behavior:'instant'});
   const bounds=target?.getBoundingClientRect();
   if(bounds&&(bounds.top<0||bounds.bottom>g.innerHeight))target.scrollIntoView({block:'nearest'});
  }
  function addChecklistReturn(container,before=null){
   const back=document.createElement('button');
   back.type='button';back.dataset.checklistReturn='';
   back.textContent=checklistReturn.task.startsWith('exit.')?'퇴사 확인으로 돌아가기':'입사 확인으로 돌아가기';
   back.onclick=returnToChecklist;
   container.insertBefore(back,before||container.firstChild);
  }
  const cardDirty=()=>!!draft&&(comparable(draft)!==comparable(baseline)||card?.card.userId&&!same(draft.profile,baseline.profile)||!!profileReason);
  const dirty=()=>!!card?.linkPending?.fresh||!!extra?.dirty()||!!essentials?.dirty()||staffDrafts.size>0||cardDirty();
  function leave(resume){if(busy||extra?.busy()||dialogs.size)return false;if(relatedHop)return true;if(dirty()){if(g.ClinicDialog)return g.ClinicDialog.gate(root,'저장하지 않은 직원 정보가 있습니다.',()=>{draft=clone(baseline);staffDrafts.clear();extra?.reset();essentials?.reset();resume?.();},{valid:()=>identity===a.identity()&&!busy});if(!g.confirm('저장하지 않은 직원 정보를 버리고 이동할까요?'))return false;draft=clone(baseline);staffDrafts.clear();extra?.reset();essentials?.reset();}cancelRosterRead();return true;}
  const status=()=>root.querySelector('[data-personnel-status]');
  function tell(text){message=text;const el=status();if(el)el.textContent=text;}
  async function open(options={}){if(identity!==a.identity()){resetPayCompare();payrollEntry=null;clearContractWriter();closeDocumentPreview?.();extra?.reset();essentials?.reset();identity=a.identity();generation++;cancelRosterRead();registerBack=false;ledgerReturn=rosterDeadlineReturn=payrollWorkOrigin=null;exitReturn=exitResume=documentFlow=documentResume=checklistReturn=null;historyView=null;card=draft=baseline=list=null;query='';filter='active';requestCache=null;deadlineReads.clear();cardReads.clear();documentChoices.clear();documentQueries.clear();documentPickerQueries.clear();documentMatches.clear();openDocumentArchives.clear();openLeavePeriods.clear();documentRefresh.clear();summaryMonths.clear();summaryCache.clear();trainingCache.clear();staffDrafts.clear();}disposed=false;if(g.ClinicDemo?.active()){root.innerHTML='<p>직원 인사정보는 병원 계정에서 관리합니다. 체험 화면에서는 실제 직원 정보를 조회하지 않습니다.</p>';return;}if(card){
    summaryCache.clear();
    if(options.personnelPayroll&&card.card.id&&!busy&&!extra?.busy()&&!dialogs.size){
     if(tab!=='payroll'){tab='payroll';message='';render();focusPayrollEntry('[data-tab="payroll"]',document.activeElement);}
    }else {render();if(options.personnelPayroll&&!card.card.id)tell('작성 중인 직원 등록을 마친 뒤 급여를 열 수 있습니다.');}
    return;
   }
   payrollEntry=options.personnelPayroll?{month:payrollEntry?.month||today().slice(0,7),person:payrollEntry?.person||'',openSelf:true}:null;
   await loadList();
  }
  let listLoading,rosterAccessRevision=0,activeRosterRead=null;
  async function loadList({registerPanel=null,ledgerPanel=null,refreshLedger=false}={}){
   const n=generation;
   if(listLoading===n)return;
   listLoading=n;
   const previousList=list;
   const retry=!list&&root.querySelector('[data-retry]');
   if(retry){retry.disabled=true;tell('직원 명단을 불러오는 중입니다…');}
   else if(!list)root.innerHTML='<p role="status">직원 명단을 불러오는 중입니다…</p>';
   else tell('명단을 새로 확인하고 있습니다…');
   try{
    const latest=await a.request('/personnel');
    if(!valid(n))return;
    if(list===previousList)list=latest;
    for(const reads of [deadlineReads,cardReads])for(const [key,read] of reads)if(read==='denied')reads.delete(key);
    if(card||loading)return;
    const active=document.activeElement;
    const focusTarget=['data-query','data-filter','data-refresh','data-new','data-retry'].find(attr=>root.contains(active)&&active?.hasAttribute(attr));
    const retainedRegister=manager()&&registerPanel?.isConnected&&root.contains(registerPanel)?registerPanel:null;
    const retainedLedger=manager()&&ledgerPanel?.isConnected&&root.contains(ledgerPanel)?ledgerPanel:null;
    const activeInReport=retainedRegister?.contains(active)||retainedLedger?.contains(active)?active:null;
    const activeRegister=root.contains(active)&&active?.matches('[data-staff-export="register"] summary');
    const activePerson=root.contains(active)?active?.dataset.person||active?.dataset.rosterEmployee:null;
    const activeDeadline=root.contains(active)&&active?.matches('[data-deadline]')?deadlineTarget(active):null;
    const selection=focusTarget==='data-query'?[active.selectionStart,active.selectionEnd]:null;
    if(!manager()&&filter==='pending')filter='active';
    message='';render({registerPanel:retainedRegister,ledgerPanel:retainedLedger});
    const refreshedControl=focusTarget==='data-retry'?'data-refresh':focusTarget;
    const focus=activeInReport||(refreshedControl?root.querySelector('['+refreshedControl+']'):activeRegister?root.querySelector('[data-staff-export="register"] summary'):activeDeadline?rosterReturnControl(activeDeadline.employee,activeDeadline.key):activePerson?rosterReturnControl(activePerson):null);
    focus?.focus({preventScroll:true});
    if(selection)focus?.setSelectionRange(...selection);
    if(refreshLedger&&retainedLedger?.open)retainedLedger.querySelector('[data-staff-action=read]')?.click();
    if(payrollEntry?.openSelf){
     const entry=payrollEntry;entry.openSelf=false;
     if(manager())focusPayrollEntry('[data-payroll-entry] select',active);
     else {const id=ownPayrollEmployee();if(id)await selectPayrollEntry(id,entry);else tell('연결된 내 인사카드가 없습니다.');}
    }
   }catch(e){
    if(!valid(n)||card)return;
    const denied=[401,403].includes(Number(e.status||e.statusCode));
    if(loading&&!denied)return;
    if(denied){list=null;rosterAccessRevision++;cancelRosterRead();loading=false;deadlineReads.clear();cardReads.clear();}
    if(!list){
     const restoreFocus=root.contains(document.activeElement)||!!retry;
     root.innerHTML='<h2>직원 명단</h2><p data-personnel-status role="status"></p><button type="button" data-retry>다시 불러오기</button>';
     const reload=root.querySelector('[data-retry]');
     reload.onclick=()=>void loadList();
     if(restoreFocus)reload.focus({preventScroll:true});
    }
    tell(denied?'직원 명단 조회 권한을 확인해주세요.':(e.message||'직원 명단을 불러오지 못했습니다.')+(list?' · 마지막으로 불러온 명단을 표시합니다.':''));
    const refresh=root.querySelector('[data-refresh]');
    if(refresh)refresh.textContent='다시 불러오기';
   }finally{if(listLoading===n)listLoading=undefined;}
  }
  function focusPayrollEntry(selector,origin){
   const n=generation;
   requestAnimationFrame(()=>{
    const active=document.activeElement;
    if(valid(n)&&root.isConnected&&(active===origin||active===document.body||active===document.getElementById('viewTitle')))
     root.querySelector(selector)?.focus({preventScroll:true});
   });
  }
  async function selectPayrollEntry(id,entry){
   if(!id||entry!==payrollEntry||loading||busy||!valid(generation))return;
   const origin=document.activeElement;
   const selection={key:id,reads:cardReads,label:'월별 급여·명세서',due:null,controller:new AbortController()};
   activeRosterRead=selection;
   const submit=root.querySelector('[data-payroll-entry] button');if(submit)submit.disabled=true;
   tell('급여 자료를 불러오는 중입니다.');
   const result=await readCard(id,null,entry.month,false,null,null,selection);
   if(activeRosterRead!==selection)return;
   activeRosterRead=null;
   if(result?.opened){focusPayrollEntry('[data-tab="payroll"]',origin);return;}
   const denied=result?.denied;
   tell(denied?'급여 자료 조회 권한을 확인해주세요.':'급여 자료를 불러오지 못했습니다. 다시 열어주세요.');
   if(submit){submit.disabled=!!denied;if(!denied&&origin===submit)focusPayrollEntry('[data-payroll-entry] button',origin);}
  }
  function ownPayrollEmployee(){return list?.selfId?list.items.find(p=>p.userId===list.selfId&&p.canOpen)?.id||'':'';}
  function renderPayrollEntry(){
   const entry=payrollEntry;if(!entry)return;
   const form=document.createElement('form');
   form.dataset.payrollEntry='';form.className='personnel-panel';
   const managing=manager(),employees=managing?list.items.filter(p=>p.canOpen):[];
   const choices=employees.map(p=>'<option value="'+esc(p.id)+'">'+esc([p.name,p.job,p.position,p.profile?.joined].filter(Boolean).join(' · '))+'</option>').join('');
   form.innerHTML='<h3>'+(managing?'월별 급여·명세서':'내 임금명세서')+'</h3><div class="personnel-grid">'+
    (managing?'<label>직원 선택<select name="employee" required><option value="">직원 선택</option>'+choices+'</select></label>':'')+
    '<label>급여 월<input name="month" type="month" required></label></div><div class="personnel-bar"><button type="submit">급여 열기</button></div>';
   root.querySelector('[data-personnel-status]').before(form);
   const employee=form.elements.namedItem('employee'),month=form.elements.namedItem('month');
   if(employee)employee.value=entry.person;month.value=entry.month;
   const submit=form.querySelector('button');
   const sync=()=>{entry.month=month.value;entry.person=employee?.value||'';submit.disabled=!form.checkValidity()||(!managing&&!ownPayrollEmployee());};
   form.oninput=()=>{entry.openSelf=false;sync();};
   form.onsubmit=e=>{e.preventDefault();if(!form.checkValidity())return;sync();void selectPayrollEntry(managing?entry.person:ownPayrollEmployee(),entry);};
   sync();
  }
  const changeNames={job:'직무',position:'직책',employmentType:'고용 형태',leave:'휴직',return:'복직',retire:'퇴직'};
  function upcoming(p){
   const out=[],day=today(),to=new Date(Date.parse(day)+30*86400000).toISOString().slice(0,10);
   const add=(date,label,field,name='',contractStart=false)=>{if(date&&date<=to)out.push({date,label,field,name,contractStart});};
   for(const due of p.contractDeadlines??(p.contractEnd?[{date:p.contractEnd}]:[])){
    const label=due.upcoming?'계약 시작':due.nextStart?'계약 종료 · 공백 '+due.gapFrom+' ~ '+new Date(Date.parse(due.nextStart+'T00:00:00Z')-86400000).toISOString().slice(0,10):'계약 종료';
    add(due.date,label,'contractEnd','',!!due.upcoming);
   }
   for(const [k,l] of [['probationEnd','수습 종료'],['reviewOn','연차 확인']])add(p[k],l,k);
   for(const q of p.qualificationDates||[])add(q.expires,q.name+' 유효기한','expires',q.name);
   for(const change of p.pendingChanges||[])add(change.effective,(changeNames[change.kind]||'인사 변동')+' 반영 대기','hrChange',change.id);
   return out.sort((a,b)=>a.date.localeCompare(b.date)).map(x=>'<button type="button" data-deadline="'+x.field+'" data-employee="'+esc(p.id)+'" data-due="'+esc(x.date)+'" data-qualification-name="'+esc(x.name)+'" '+(x.contractStart?'data-contract-start':'')+'>'+esc(x.label+' '+x.date+(x.date<day&&x.field!=='hrChange'?' · 날짜 지남':''))+'</button><span data-deadline-status role="status"></span>').join(' ')||'—';
  }
  function contractDeadlineTarget(person,due){
   const day=today(),records=[...(person.staffRecords?.contracts||[])].sort((a,b)=>a.start.localeCompare(b.start));
   // Match the deadline displayed by the roster against the current card.
   const next=records.find(x=>x.start>day);
   if(due.contractStart)return next?.start===due.date?next:null;
   const active=records.findLast(x=>x.start<=day);
   const legacy=person.contractEnd&&(!records.length||!active&&(person.contractStart||'')<=day)?{end:person.contractEnd}:null;
   const current=active||legacy;
   const nextDay=current?.end?new Date(Date.parse(current.end+'T00:00:00Z')+86400000).toISOString().slice(0,10):'';
   const target=next&&next.start<=nextDay?next:current;
   return target?.end===due.date?target:null;
  }
  function contractHistoryRow(id){
   const panel=root.querySelector('[data-staff-person=contracts]');
   if(!panel)return null;
   panel.open=true;
   return [...panel.querySelectorAll('[data-contract-record]')].find(row=>row.dataset.contractRecord===id)||null;
  }
  function focusContractDeadline(due){
   const target=contractDeadlineTarget(card.card,due),panel=root.querySelector('[data-staff-person=contracts]');
   if(target&&!target.id)return root.querySelector('[name=contractEnd]');
   if(!panel)return null;
   const row=contractHistoryRow(target?.id);
   if(!row)tell('알림과 일치하는 계약을 찾지 못했습니다. 최신 계약 이력을 확인해주세요.');
   return row||panel.querySelector('summary');
  }
  function contractPeriods(person){
   const records=(person.staffRecords?.contracts||[]).slice().sort((a,b)=>a.start.localeCompare(b.start)||a.signedOn.localeCompare(b.signedOn));
   if(!records.length)return null;
   const date=today(),left=person.profile?.left||'';
   const current=!left||date<=left?records.filter(row=>row.start<=date&&(!row.end||row.end>=date)):[];
   const next=records.find(row=>row.start>date&&(!left||row.start<=left));
   return {current,next:next?records.filter(row=>row.start===next.start):[]};
  }
  function mountContractPeriods(body,periods){
   const panel=document.createElement('section');
   panel.className='personnel-panel';panel.dataset.contractPeriods='';
   const rows=(items,verb)=>items.map(row=>{
    const period=row.start+' ~ '+(row.end||'종료일 미정');
    return '<div class="personnel-bar"><span>'+esc(period)+'</span><button type="button" data-open-contract-period="'+esc(row.id)+
     '" aria-label="'+esc(verb+' '+period+' 이력 보기')+'">이력 보기</button></div>';
   }).join('');
   panel.innerHTML='<h3>등록된 근로계약</h3><div class="personnel-grid"><div><strong>현재 적용 계약</strong>'+
    (periods.current.length?rows(periods.current,'현재 적용 계약'):'<p>현재 적용 기간에 해당하는 이력이 없습니다.</p>')+
    '</div><div><strong>다음 적용 예정 계약</strong>'+
    (periods.next.length?rows(periods.next,'다음 적용 예정 계약'):'<p>등록된 예정 계약이 없습니다.</p>')+'</div></div>'+
    (periods.current.length>1||periods.next.length>1?'<p class="personnel-muted">같은 시기에 적용되는 계약이 여러 건입니다. 계약 이력에서 확인해주세요.</p>':'');
   body.prepend(panel);
   for(const button of panel.querySelectorAll('[data-open-contract-period]'))button.onclick=()=>{
    if(!manager()||busy||loading||extra?.busy()||!button.isConnected)return;
    const row=contractHistoryRow(button.dataset.openContractPeriod);
    if(row)row.focus();
   };
  }
  function focusDeadline(due){
   let el;
   if(registerBack)el=root.querySelector('[data-profile="'+due.field+'"],[name="'+due.field+'"]');
   else if(due.field==='hrChange')el=[...root.querySelectorAll('[data-hr-change]')].find(row=>row.dataset.hrChange===due.name);
   else if(due.field==='expires'){
    const i=draft.qualifications.findIndex(q=>q.name===due.name&&q.expires===due.date);
    if(i>=0)el=root.querySelector('[data-q="'+i+'"][data-field="expires"]');
   }else if(due.field==='reviewOn')el=root.querySelector('[data-profile="reviewOn"]');
   else if(due.field==='contractEnd')el=focusContractDeadline(due);
   else if(due.field==='probationEnd')el=root.querySelector('[name=probationEnd]');
   if(!el)return;
   const details=el.closest('details');
   if(details)details.open=true;
   el.focus();
  }
  function render({registerEmployee='',registerPanel=null,ledgerPanel=null}={}){if(!list)return;if(card){renderCard();return;}root.innerHTML='<header class="personnel-bar"><div><h2>직원 명단</h2><p class="personnel-muted">'+(manager()?'인사정보와 근태·교육을 한곳에서 확인합니다.':'이름·직무는 공용 명단으로, 인사정보는 본인 카드에서 확인합니다.')+'</p></div><div>'+ (manager()?'<button class="primary" data-new>직원 등록</button>':'')+' <button data-refresh>새로고침</button></div></header><div class="personnel-bar"><label>이름·직무 검색<input type="search" data-query value="'+esc(query)+'"></label><label>재직 상태<select data-filter>'+[['active','재직'],['leave','휴직'],['retired','퇴직'],['all','전체'],...(manager()?[['pending','인사 변동 반영 대기 · '+list.items.filter(p=>p.pendingChanges?.length).length+'명']]:[])].map(([v,l])=>'<option value="'+v+'" '+(v===filter?'selected':'')+'>'+l+'</option>').join('')+'</select></label></div><p data-personnel-status role="status">'+esc(message)+'</p><div data-people></div>';
   root.querySelector('[data-new]')?.addEventListener('click',()=>{cancelRosterRead();registerBack=false;exitReturn=exitResume=documentFlow=documentResume=checklistReturn=null;historyView=null;card={card:{},revision:list.revision,manager:true,members:list.members};draft=blank();baseline=clone(draft);salaryYear=today().slice(0,4);tab='basic';render();});
   root.querySelector('[data-refresh]').onclick=()=>void loadList({ledgerPanel:root.querySelector('[data-staff-export="ledger"]'),refreshLedger:true});
   root.querySelector('[data-query]').oninput=e=>{query=e.target.value;renderRows();};root.querySelector('[data-filter]').onchange=e=>{filter=e.target.value;renderRows();};renderPayrollEntry();renderRows();if(manager()){const reports=document.createElement('section');root.querySelector('[data-people]').before(reports);if(registerPanel)reports.append(registerPanel);else essentials?.exports(reports,'register',undefined,registerEmployee);if(ledgerPanel)reports.append(ledgerPanel);else essentials?.exports(reports,'ledger');}
  }
  function renderRows(){const rows=list.items.filter(p=>(filter==='all'||p.status===filter||filter==='pending'&&p.pendingChanges?.length)&&[p.name,p.job,p.position].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));root.querySelector('[data-people]').innerHTML=rows.length?'<div class="personnel-table"><table><thead><tr><th>직원</th><th>직무·직책</th><th>상태</th>'+(manager()?'<th>확인할 일정</th>':'')+'<th>인사카드</th></tr></thead><tbody>'+rows.map(p=>'<tr data-roster-employee="'+esc(p.id)+'" tabindex="-1"><th>'+esc(p.name)+'</th><td>'+esc([p.job,p.position].filter(Boolean).join(' · ')||'미등록')+'</td><td>'+esc(states[p.status])+(manager()?'<small>'+esc(p.accountStatus==='unlinked'?'계정 미연결':p.accountStatus!=='active'?'계정 이용 중지':'')+'</small>':'')+'</td>'+(manager()?'<td>'+upcoming(p)+'</td>':'')+'<td>'+(p.canOpen?'<button data-person="'+esc(p.id)+'">'+(p.userId===list.selfId?'내 인사카드':'열기')+'</button><small data-card-row-status role="status"></small>':'본인·관리자만 조회')+'</td></tr>').join('')+'</tbody></table></div>':'<p class="personnel-empty">조건에 맞는 직원이 없습니다.</p>';bindCardRows();bindDeadlines();}
  function cancelRosterRead(){
   if(!activeRosterRead)return;
   const selection=activeRosterRead;
   activeRosterRead=null;
   selection.controller.abort();
   loading=false;
   paintRosterRead(selection);
  }
  function paintRosterRead({key,reads,label,due},state){
   if(state)reads.set(key,state);else reads.delete(key);
   const controls=root.querySelectorAll(due?'[data-deadline]':'[data-person]');
   const target=[...controls].find(button=>(due?deadlineTarget(button).key:button.dataset.person)===key);
   if(target)(due?paintDeadline:paintCardRow)(target,label,state);
  }
  async function selectRosterCard({id,key,label,due=null}){
   const n=generation,access=rosterAccessRevision,reads=due?deadlineReads:cardReads;
   const state=reads.get(key);
   if(!valid(n)||card||busy||loading&&!activeRosterRead||due&&!manager()||state==='loading'||state==='denied')return;
   cancelRosterRead();
   const selection={key,reads,label,due,controller:new AbortController()};
   activeRosterRead=selection;
   paintRosterRead(selection,'loading');
   const result=await readCard(id,due,null,!due,null,null,selection);
   if(!valid(n)||access!==rosterAccessRevision||activeRosterRead!==selection)return;
   activeRosterRead=null;
   paintRosterRead(selection,result?.opened?undefined:result?.denied?'denied':'failed');
  }
  function bindCardRows(){
   for(const button of root.querySelectorAll('[data-person]')){
    const id=button.dataset.person,label=button.textContent;
    paintCardRow(button,label,cardReads.get(id));
    button.onclick=()=>void selectRosterCard({id,key:id,label});
   }
  }
  function paintCardRow(button,label,state){
   button.textContent=state==='failed'?'다시 열기':label;
   button.setAttribute('aria-disabled',String(state==='loading'||state==='denied'));
   if(state==='loading')button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');
   const person=manager()&&list?.items.find(item=>item.id===button.dataset.person);
   button.nextElementSibling.textContent=state==='loading'?'불러오는 중…':state==='denied'?'조회 권한을 확인해주세요.':state==='failed'?'인사카드를 불러오지 못했습니다.':person&&staffDrafts.has(staffDraftKey(person))?'작성 중인 내용 있음':'';
  }
  function deadlineTarget(button){
   const {employee,deadline:field,due:date,qualificationName:name}=button.dataset;
   const contractStart=button.hasAttribute('data-contract-start');
   return {employee,due:{field,date,name,contractStart},key:JSON.stringify([employee,field,date,name,contractStart])};
  }
  function rosterReturnControl(id,deadlineKey){
   const deadline=deadlineKey&&[...root.querySelectorAll('[data-deadline]')].find(button=>deadlineTarget(button).key===deadlineKey);
   if(deadline&&deadline.getAttribute('aria-disabled')!=='true')return deadline;
   return [...root.querySelectorAll('[data-person]')].find(button=>button.dataset.person===id)||
    [...root.querySelectorAll('[data-roster-employee]')].find(row=>row.dataset.rosterEmployee===id)||root.querySelector('[data-query]');
  }
  function bindDeadlines(){
   for(const button of root.querySelectorAll('[data-deadline]')){
    const {employee,due,key}=deadlineTarget(button);
    const label=button.textContent;
    paintDeadline(button,label,deadlineReads.get(key));
    button.onclick=()=>void selectRosterCard({id:employee,key,label,due:{...due,rosterKey:key}});
   }
  }
  function paintDeadline(button,label,state){
   button.textContent=label+(state==='failed'?' · 다시 열기':'');
   if(state==='loading')button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');
   button.setAttribute('aria-disabled',String(state==='loading'||state==='denied'));
   button.nextElementSibling.textContent=state==='denied'?' 조회 권한을 확인해주세요.':state==='failed'?' 조회에 실패했습니다.':state==='loading'?' 불러오는 중…':'';
  }
  function parkStaffDraft(){
   if(!manager()||!card?.stored||!draft)return;
   const p=card.card;
   if(cardDirty()||extra?.dirty(p)||essentials?.dirty(p)||documentChoices.get(p.id)?.file)
    staffDrafts.set(staffDraftKey(p),{card,draft,baseline,profileReason,salaryYear,salaryOpen,tab,requestCache,documentFlow,documentResume,checklistReturn});
  }
  function restoreStaffDraft(saved){
   const remote=card.card;
   for(const key of Object.keys(labels)){
    if(key==='profile'&&remote.userId)continue;
    const mine=editableValue(saved.draft,key),old=editableValue(saved.baseline,key),latest=editableValue(baseline,key);
    if(same(mine,old)||same(mine,latest))continue;
    draft[key]=clone(saved.draft[key]);
    if(!same(latest,old)){
     baseline[key]=clone(saved.baseline[key]);
     card.draftRevision=saved.card.draftRevision??saved.card.revision;
    }
   }
   if(!remote.userId)return;
   const local=saved.draft.profile,old=saved.baseline.profile,latest=profileValue(remote.profile,local.effectiveOn);
   baseline.profile=clone(latest);draft.profile=clone(latest);
   if(local.effectiveOn)draft.profile.effectiveOn=local.effectiveOn;
   for(const key of profileFields){
    if(same(local[key],old[key])||same(local[key],latest[key]))continue;
    draft.profile[key]=local[key];
    if(!same(latest[key],old[key])){
     baseline.profile[key]=old[key];
     card.draftProfileRevision=saved.card.draftProfileRevision??saved.card.profileRevision;
    }
   }
  }
  function openLedgerPayroll(id,month,payrollMonth,captureView,fromDetail=false){
   if(!manager()||extra?.busy()||dialogs.size)return {opened:false,denied:!manager()};
   if(ledgerReturn)return readCard(id,null,month,true,{origin:ledgerReturn});
   const origin={month,payrollMonth,employeeId:id,personId:payrollMonth?card?.card.id:'',registerBack,exitReturn,fromDetail};
   return readCard(id,null,month,true,{origin,captureView});
  }
  async function returnToLedger(){
   const origin=ledgerReturn;
   if(!origin||!manager()||busy||loading||extra?.busy()||dialogs.size)return;
   if(origin.personId){
    const result=await readCard(origin.personId,null,origin.payrollMonth,true,{returning:origin});
    if(!result?.opened&&ledgerReturn===origin)tell(result?.denied?'임금대장으로 돌아갈 권한을 확인해주세요.':'임금대장을 열지 못했습니다. 다시 시도해주세요.');
    return;
   }
   parkStaffDraft();
   essentials?.resumeLedger(origin.month,false,origin.employeeId,origin.view,origin.fromDetail);
   ledgerReturn=null;
   registerBack=false;exitReturn=exitResume=documentFlow=documentResume=checklistReturn=null;historyView=null;
   card=draft=baseline=null;message='';
   render();
   const ledgerPanel=root.querySelector('[data-staff-export="ledger"]');
   ledgerPanel?.querySelector('summary')?.focus();
   void loadList({ledgerPanel});
  }
  async function readCard(id,due,payrollMonth,row=false,ledger=null,comparison=null,selection=null){
   if(loading||busy)return;
   const n=generation,access=rosterAccessRevision,deadline=due&&!due.fromRegister;
   const current=()=>valid(n)&&(!selection||activeRosterRead===selection);
   loading=true;
   if(!row)tell(deadline?'':'인사카드를 불러오는 중입니다…');
   try{
   const r=await a.request('/personnel?id='+encodeURIComponent(id),selection?{signal:selection.controller.signal}:undefined);
   if(!current())return;
   if(access!==rosterAccessRevision||!list)return {opened:false,denied:true};
   if((ledger||due)&&(!manager()||!r.manager))return {opened:false,denied:true};
   if(comparison&&(!manager()||!r.manager||!canOpenPayCompare()||r.card.id!==id))return {opened:false,denied:true};
   if(payrollMonth)parkStaffDraft();
   const key=staffDraftKey(r.card),cached=r.stored&&r.manager&&list?.manager?staffDrafts.get(key):null;
   if(cached)staffDrafts.delete(key);
   if(!r.manager&&list?.manager)list={...list,manager:false};
   if(due?.rosterKey)rosterDeadlineReturn={id,key:due.rosterKey};
   else if(rosterDeadlineReturn?.id!==id)rosterDeadlineReturn=null;
   summaryCache.clear();card=r;payrollWorkOrigin=null;payCompareReturn=comparison;
   draft={...blank(),...clone(r.card),profile:{...profile(),...r.card.profile}};
   baseline=clone(draft);profileReason=cached?.profileReason||'';requestCache=cached?.requestCache||null;
   if(cached)restoreStaffDraft(cached);
   salaryYear=cached?.salaryYear||today().slice(0,4);salaryOpen=!!cached?.salaryOpen;
   registerBack=manager()&&!!due?.fromRegister;exitReturn=exitResume=documentFlow=documentResume=checklistReturn=null;
   tab=payrollMonth?'payroll':registerBack?due.tab:manager()&&due?(due.field==='hrChange'?'hr':due.field==='expires'?'qualifications':'employment'):cached?.tab||'basic';
   if(cached&&!payrollMonth&&!due)({documentFlow,documentResume,checklistReturn}=cached);
   if(ledger?.origin){
    ledgerReturn=ledger.origin;
    if(ledger.captureView)ledgerReturn.view=ledger.captureView();
   }
   if(ledger?.returning){
    const origin=ledger.returning;
    ledgerReturn=null;registerBack=origin.registerBack;exitReturn=origin.exitReturn;
    essentials?.resumeLedger(origin.month,true,origin.employeeId,origin.view,origin.fromDetail);
   }
   message=cached?'작성 중인 내용을 이어서 작성합니다.':'';if(historyView?.id!==id)historyView=null;
   renderCard(payrollMonth,!!payrollMonth&&!ledger,payrollMonth?r:null,false,false,!!ledger?.origin);
   if(ledger?.returning)root.querySelector('[data-staff-export="ledger"] summary')?.focus();
   if(manager()&&due)focusDeadline(due);
   return {opened:true};
  }catch(e){
   if(current()&&access===rosterAccessRevision&&!row&&!deadline)tell(payrollMonth?'':e.message||'인사카드를 불러오지 못했습니다. 다시 열어주세요.');
   return {opened:false,denied:[401,403].includes(e.status||e.statusCode)};
  }finally{if(current()&&access===rosterAccessRevision)loading=false;}}
  function input(k,type='text',extra=''){return '<label>'+esc(labels[k]||k)+'<input name="'+k+'" type="'+type+'" value="'+esc(draft[k])+'" '+extra+' '+(!manager()?'readonly':'')+'></label>';}
  function select(k,opts){return '<label>'+esc(labels[k]||k)+'<select name="'+k+'" '+(!manager()?'disabled':'')+'>'+opts.map(([v,l])=>'<option value="'+esc(v)+'" '+(draft[k]===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';}
  function textarea(k){return '<label class="wide">'+esc(labels[k])+'<textarea name="'+k+'" rows="3" '+(!manager()?'readonly':'')+'>'+esc(draft[k])+'</textarea></label>';}
  function canOpenPayCompare(){return (g.ClinicProAccess||g.ClinicProWorkflows)?.available('paycompare')===true;}
  function resetPayCompare(){
   payCompareReturn=null;
   if(!payCompare)return;
   const {dialog,view}=payCompare;
   dialog.onclose=null;dialogs.delete(dialog);view.dispose();dialog.remove();payCompare=null;
  }
  async function openComparedPayroll(id,month){
   if(!payCompare?.dialog.open||dialogs.size!==1||!manager()||!canOpenPayCompare()||extra?.busy())return {opened:false};
   return readCard(id,null,month,true,null,{id,month});
  }
  async function openPayCompare(month,trigger,{returning=false}={}){
   const n=generation,personId=card?.card.id;
   const current=()=>valid(n)&&personId===card?.card.id&&manager()&&canOpenPayCompare()&&tab==='payroll'&&
    !busy&&!loading&&!extra?.busy()&&!dialogs.size;
   if(!current())return;
   if(g.ClinicLazyModules?.needs('paycompare')){
    const label=trigger.textContent;
    trigger.disabled=true;trigger.textContent='급여대장 화면 불러오는 중…';
    try{await g.ClinicLazyModules.ensure('paycompare');}
    catch(e){if(current()&&trigger.isConnected){const out=root.querySelector('[data-personnel-status]');if(out)out.textContent='급여대장 화면을 열지 못했습니다. 같은 버튼에서 다시 시도해주세요.';}return;}
    finally{trigger.disabled=false;trigger.textContent=label;}
    if(!current()||!trigger.isConnected)return;
   }
   if(!payCompare){
    const dialog=document.createElement('dialog');
    dialog.className='personnel personnel-dialog';
    dialog.setAttribute('aria-label','세무사 급여대장 불러오기');
    dialog.innerHTML='<button type="button" data-close-pay-compare>닫기</button><div data-pay-compare-content></div>';
    const host=dialog.querySelector('[data-pay-compare-content]');
    const adapter={...a,openComparedPayroll,closeComparedPayroll:()=>payCompare?.dismiss?.(false),
     canImportPayroll:(id,month)=>!!payCompare?.dialog.open&&manager()&&canOpenPayCompare()&&!extra?.hasPayrollEdits(id,month),
     payrollImported:(id,month)=>payCompare.saved.set(id+'|'+month,{id,month})};
    payCompare={dialog,host,saved:new Map(),view:g.ClinicProWorkflows.mount(host,adapter,'paycompare')};
   }
   const {dialog,host,view,saved}=payCompare,close=dialog.querySelector('[data-close-pay-compare]');
   let restoreFocus=true;
   const dismiss=(restore=true)=>{if(view.leave()){restoreFocus=restore;dialog.close();}};
   payCompare.dismiss=dismiss;
   close.onclick=()=>dismiss();
   dialog.oncancel=e=>{e.preventDefault();dismiss();};
   dialog.onclose=()=>{
    dialogs.delete(dialog);dialog.remove();
    if(valid(n)&&tab==='payroll')for(const {id,month} of saved.values())extra?.refreshImportedPayroll(id,month);
    saved.clear();
    if(restoreFocus&&valid(n))(trigger?.isConnected?trigger:root.querySelector('[data-pay-compare-return],[data-open-pay-compare]'))?.focus({preventScroll:true});
    if(!restoreFocus&&valid(n))root.querySelector('[data-pay-compare-return]')?.focus();
   };
   host.innerHTML='<p role="status">급여 자료를 불러올 권한을 확인하고 있습니다…</p>';
   dialogs.add(dialog);document.body.append(dialog);dialog.showModal();close.focus();
   void view.open(month,{returning});
  }
  function clearContractWriter(){
   contractDrafts.clear();
   for(const dialog of dialogs){
    if(!dialog.classList.contains('personnel-contract'))continue;
    dialogs.delete(dialog);
    dialog.remove();
   }
  }
  function mountContractWriter(body,person){
   if(!g.ClinicEmploymentContract&&!g.ClinicLazyModules)return;
   const entry=document.createElement('section');
   entry.className='personnel-panel';
   entry.innerHTML='<h3>근로계약서 작성</h3><button type="button" data-open-employment-contract>근로계약서 작성</button> '+
    '<button type="button" data-contract-use-dates hidden>작성한 계약으로 등록 이어가기</button><p data-contract-entry-status role="status"></p>';
   body.append(entry);
   const trigger=entry.querySelector('button'),status=entry.querySelector('p'),key=staffDraftKey(person);
   const registrationButton=entry.querySelector('[data-contract-use-dates]');
   const registrationDates=()=>g.ClinicEmploymentContract?.registrationDates?.(contractDrafts.get(key));
   const showRegistration=()=>{registrationButton.hidden=!registrationDates();};
   showRegistration();
   registrationButton.onclick=()=>{
    const dates=registrationDates();
    if(!dates||!valid(generation)||!manager()||!card?.stored||staffDraftKey(card.card)!==key||
       tab!=='employment'||busy||loading||extra?.busy()||dialogs.size)return;
    documentResume={id:person.id,kind:'contracts',contractDates:dates};
    render();
   };
   trigger.onclick=async()=>{
    const n=generation;
    const isCurrent=()=>valid(n)&&root.isConnected&&tab==='employment'&&manager()&&card?.stored&&staffDraftKey(card.card)===key;
    if(!isCurrent()||busy||loading||extra?.busy()||dialogs.size)return;
    const read=()=>a.request('/personnel?id='+encodeURIComponent(person.id));
    trigger.disabled=true;
    status.textContent='최신 인사카드를 확인하고 있습니다…';
    try{
     const [latest]=await Promise.all([read(),g.ClinicEmploymentContract?null:g.ClinicLazyModules.ensure('personnel-contract').catch(()=>{throw Object.assign(Error('근로계약서 작성 화면을 열지 못했습니다.'),{contractModule:true});})]);
     if(!isCurrent()||!trigger.isConnected||dialogs.size)return;
     if(!latest.manager||!latest.stored||!latest.card||staffDraftKey(latest.card)!==key){
      contractDrafts.delete(key);
      showRegistration();
      status.textContent='이 직원의 근로계약서 작성 권한을 확인할 수 없습니다.';
      return;
     }
     const clinic=a.hospital?.()||{};
     status.textContent='';
     g.ClinicEmploymentContract.open({person:latest.card,clinic:{...clinic,name:clinic.name||a.clinicName?.()},
      trigger,dialogs,isCurrent,read,draft:contractDrafts.get(key),
      onDraft:value=>{
       if(value)contractDrafts.set(key,value);
       else contractDrafts.delete(key);
       showRegistration();
      }});
    }catch(error){
     if(!isCurrent()||!trigger.isConnected)return;
     const denied=[401,403,404].includes(Number(error.status||error.statusCode));
     if(denied){contractDrafts.delete(key);showRegistration();}
     status.textContent=denied?'이 직원의 근로계약서 작성 권한을 확인할 수 없습니다.':error.contractModule?'근로계약서 작성 화면을 열지 못했습니다. 같은 버튼에서 다시 시도할 수 있습니다.':'최신 인사카드를 조회하지 못했습니다. 같은 버튼에서 다시 시도할 수 있습니다.';
    }finally{trigger.disabled=false;}
   };
  }
  function mountPayrollPanel(host,context){
   if(extra){extra.render(host,context);return;}
   if(!g.ClinicLazyModules)return;
   const n=generation,activeCard=card;
   const current=()=>host.isConnected&&valid(n)&&card===activeCard&&tab===context.kind&&manager()===context.manager;
   const status=document.createElement('p');
   status.setAttribute('role','status');
   host.append(status);
   async function load(){
    host.querySelector('button')?.remove();
    status.textContent='화면을 불러오는 중…';
    try{
     await g.ClinicLazyModules.ensure('personnel-payroll');
     if(!current())return;
     extra??=makePayroll();
     if(!extra)throw Error('인사 업무를 불러오지 못했습니다.');
     host.replaceChildren();
     extra.render(host,context);
    }catch{
     if(!current())return;
     status.textContent='화면을 불러오지 못했습니다.';
     const retry=document.createElement('button');
     retry.type='button';retry.textContent='다시 불러오기';retry.onclick=load;host.append(retry);
    }
   }
   void load();
  }
  function renderCard(requestedMonth,showPayrollRoster=false,freshPayrollPerson=null,focusDelivery=false,focusPayrollReview=false,fromLedger=false){if(historyView?.panel.isConnected)historyView.position=historyPosition(historyView.panel);if(card.linkPending){renderLinkPending();return;}const p=card.card,groups=[['인사정보',[['basic','기본·인사정보'],['employment','재직·계약'],['qualifications','자격·면허'],['documents','문서']]],['근무·교육',[...(list?.attendanceManager!==false||p.userId===list?.selfId?[['attendance','근태·연차']]:[]),['training','교육 이수']]],['급여',[...(manager()?[['salary','급여 기준']]:[]),['payroll',manager()?'월별 급여·명세서':'내 임금명세서']]],...(manager()?[['변동·이력',[['hr','입퇴사·인사 변동'],['history','변경 이력']]]]:[])];root.innerHTML='<header class="personnel-bar"><div><button data-back>'+(ledgerReturn?'임금대장으로 돌아가기':registerBack?'근로자 명부로 돌아가기':'직원 목록으로')+'</button><h2>'+esc(p.name||'새 직원')+'</h2><span class="personnel-muted">'+(p.userId?'직원 계정 연결됨':'계정 없이 인사정보 등록 가능')+'</span></div><div><button data-print '+(!card.stored?'disabled':'')+'>인사카드 인쇄</button></div></header><nav class="personnel-tabs" aria-label="인사카드">'+groups.map(([label,items])=>'<div class="personnel-tab-group'+(items.some(([k])=>k===tab)?' is-current':'')+'" role="group" aria-label="'+label+'"><span class="personnel-tab-heading">'+label+'</span><div class="personnel-tab-items">'+items.map(([k,l])=>'<button type="button" data-tab="'+k+'" aria-pressed="'+(tab===k)+'">'+l+'</button>').join('')+'</div></div>').join('')+'</nav><p data-personnel-status role="status">'+esc(message)+'</p>'+(card.readPending?'<div class="personnel-panel" role="status">저장은 완료됐습니다. 최신 정보 조회만 다시 시도해주세요. <button type="button" data-card-retry>저장된 정보 다시 불러오기</button></div>':'')+(tab==='employment'&&card.profileReadPending&&manager()?'<button type="button" data-work-profile-retry>최신 근무 기준 다시 불러오기</button>':'')+'<form data-card-form><div data-card-body></div><footer class="personnel-bar" data-save-bar><span data-dirty></span><button class="primary" type="submit" data-save>변경사항 저장</button></footer></form>';
   root.querySelector('[data-back]').onclick=()=>{if(ledgerReturn){void returnToLedger();return;}const back=()=>{
    const id=card.card.id,fromRegister=registerBack;
    const deadlineKey=rosterDeadlineReturn&&rosterDeadlineReturn.id===id?rosterDeadlineReturn.key:'';
    rosterDeadlineReturn=payrollWorkOrigin=payCompareReturn=null;registerBack=false;exitReturn=exitResume=documentFlow=documentResume=checklistReturn=null;historyView=null;card=draft=baseline=null;message='';
    render({registerEmployee:fromRegister?id:''});
    if(fromRegister){
     const report=root.querySelector('[data-staff-export="register"]');
     if(report){report.open=true;report.querySelector('summary')?.focus();}
     void loadList({registerPanel:report});
     return;
    }
    rosterReturnControl(id,deadlineKey)?.focus();
    void loadList();
   };
    if(busy||loading||extra?.busy()||dialogs.size)return;
    if(card.stored){parkStaffDraft();back();return;}
    if(!cardDirty()){back();return;}
    const n=generation;
    if(g.ClinicDialog)g.ClinicDialog.gate(root,'저장하지 않은 직원 정보가 있습니다.',back,{valid:()=>valid(n)&&!busy});
    else if(g.confirm('저장하지 않은 직원 정보를 버리고 이동할까요?'))back();
   };for(const b of root.querySelectorAll('[data-tab]'))b.onclick=()=>{if(busy||loading||extra?.busy())return;if(b.dataset.tab==='hr'&&checklistReturn&&checklistReturn.id===p.id&&manager()){returnToChecklist();return;}if(b.dataset.tab!=='documents')documentFlow=null;if(b.dataset.tab!=='employment')payrollWorkOrigin=null;tab=b.dataset.tab;message='';render();};root.querySelector('[data-print]').onclick=printCard;
   root.querySelector('[data-card-retry]')?.addEventListener('click',()=>operation(refreshSavedCard));
   root.querySelector('[data-work-profile-retry]')?.addEventListener('click',()=>operation(refreshSavedProfile));
   const periods=tab==='employment'&&manager()&&card.stored?contractPeriods(p):null;
   const body=root.querySelector('[data-card-body]');if(tab==='basic')body.innerHTML='<div class="personnel-grid">'+input('name','text','required maxlength="80"')+input('phone','tel','maxlength="50"')+input('email','email','maxlength="160"')+input('birthDate','date')+select('sex',[['','미입력'],['male','남'],['female','여'],['unspecified','미기재']])+input('address','text','maxlength="300"')+input('emergencyContact','text','maxlength="200"')+input('job','text','list="personnel-jobs" maxlength="80"')+'<datalist id="personnel-jobs"><option>수의사</option><option>동물보건사</option><option>진료 보조</option><option>접수·상담</option><option>운영·행정</option></datalist>'+input('position','text','maxlength="80"')+select('status',Object.entries(states))+textarea('career')+(manager()?textarea('managerNote'):'')+'</div>'+(manager()?'<details class="personnel-panel"><summary>계정 연결·권한 관리</summary><p>인사카드의 직무·재직 상태는 로그인 권한을 변경하지 않습니다. 퇴직 직원의 이용 중지는 병원 설정에서 별도로 처리하세요.</p><div class="personnel-bar"><button type="button" data-link '+(!card.stored?'disabled':'')+'>계정 연결 변경</button><button type="button" data-account>계정·권한 관리 열기</button></div></details>':'');
   else if(tab==='employment')body.innerHTML='<fieldset class="personnel-panel"><legend>입사일·근무 기준</legend><p class="personnel-muted">입사일은 현재 재직 기간의 시작일입니다. 재입사는 아래 재직 이력에서 등록할 수 있습니다.</p><div class="personnel-grid">'+[['joined','입사일','date'],['left','퇴사일','date'],['reviewOn','연차 확인일','date'],['weeklyHours','주당 계약시간','number']].map(([k,l,t])=>'<label>'+l+'<input data-profile="'+k+'" type="'+t+'" value="'+esc(draft.profile[k])+'" '+(t==='number'?'min="0" max="168" step="0.5"':'')+' '+(!manager()?'readonly':'')+'></label>').join('')+'<label>구분<select data-profile="kind" '+(!manager()?'disabled':'')+'>'+[['employee','직원'],['owner','원장'],['other','기타']].map(([k,l])=>'<option value="'+k+'" '+(draft.profile.kind===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>주휴일<select data-profile="weeklyHoliday" '+(!manager()?'disabled':'')+'>'+['미지정','일','월','화','수','목','금','토'].map((l,i)=>'<option value="'+(i-1)+'" '+(draft.profile.weeklyHoliday===i-1?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="wide">근무 기준 메모<textarea data-profile="note" maxlength="500" '+(!manager()?'readonly':'')+'>'+esc(draft.profile.note)+'</textarea></label></div>'+(manager()&&card.card.userId?'<label>근무 기준 적용일<input type="date" data-profile-effective value="'+esc(workDate(draft.profile))+'"></label>':'')+workHistory(card.card.profile)+(manager()?'<label>근무 기준 변경 사유<input data-profile-reason maxlength="500" placeholder="최초 등록은 자동 기록 · 기존 기준 변경 시 입력" value="'+esc(profileReason)+'"></label>':'')+'</fieldset>'+'<details class="personnel-panel" '+([draft.contractStart,draft.contractEnd,draft.probationEnd,draft.endReason].some(Boolean)?'open':'')+'><summary>'+(periods?'직접 입력한 계약 정보 · 선택 입력':'현재 근로계약 · 선택 입력')+'</summary><p class="personnel-muted">'+(periods?'계약 이력을 등록한 경우 같은 기간을 여기에 다시 입력할 필요가 없습니다.':'입사일과 별도로 관리합니다. 급여만 바뀌는 경우 급여 기준의 적용일을 입력하세요.')+'</p><div class="personnel-grid">'+input('employmentType','text','placeholder="정규직·계약직·시간제 등" maxlength="80"')+input('contractStart','date')+input('contractEnd','date')+input('probationEnd','date')+textarea('endReason')+'</div></details>';
   else if(tab==='qualifications')body.innerHTML='<p class="personnel-muted">자격·면허 번호는 본인과 관리자만 확인합니다.</p><div data-qualifications></div>'+(manager()?'<button type="button" data-add-qualification>자격 추가</button>':'');
   else if(tab==='documents')documents(body);
   else if(tab==='attendance')summary(body);
   else if(tab==='training')training(body);
   else if(tab==='history')history(body);
   else if(['salary','hr','payroll'].includes(tab)){
    if(tab==='payroll'&&manager()&&exitReturn?.id===p.id){
     body.insertAdjacentHTML('beforeend','<button type="button" data-exit-return>퇴직 마감으로 돌아가기</button>');
     body.querySelector('[data-exit-return]').onclick=()=>{
      if(busy||loading||extra?.busy())return;
      exitResume=exitReturn;exitReturn=null;tab='hr';message='';render();
     };
    }
    const fromPayCompare=tab==='payroll'&&manager()&&canOpenPayCompare()&&payCompareReturn?.id===p.id;
    if(fromPayCompare){
     body.insertAdjacentHTML('beforeend','<button type="button" data-pay-compare-return>불러온 급여대장으로 돌아가기</button>');
     body.querySelector('[data-pay-compare-return]').onclick=e=>openPayCompare(payCompareReturn.month,e.currentTarget,{returning:true});
    }
    const host=document.createElement('div');body.append(host);
    mountPayrollPanel(host,{person:p,revision:card.revision,manager:manager(),stored:card.stored,kind:tab,requestedMonth,showPayrollRoster,freshPayrollPerson,focusDelivery,focusPayrollReview,fromLedger,fromPayCompare,attendanceManager:list?.attendanceManager,accountActive:!p.userId||list?.members?.find(x=>x.id===p.userId)?.status==='active',staffEssentials:essentials,clinicName:a.clinicName?.()||''});
   }
   if(tab==='employment'&&card.deliveryAccessDenied&&list?.manager){
    const retry=document.createElement('button');
    retry.type='button';
    retry.dataset.deliveryAccessRetry='';
    retry.textContent='교부 기록 조회 권한 다시 확인';
    retry.onclick=()=>operation(n=>loadContractDeliveryHistory(n,p.id));
    body.prepend(retry);
   }
   if(manager()&&card.stored){
    if(tab==='employment'){
     if(payrollWorkOrigin?.id===p.id)mountPayrollWorkBasis(body,payrollWorkOrigin);
     mountContractWriter(body,p);
     const returning=checklistReturn&&checklistReturn.id===p.id&&checklistReturn.task==='join.contract',resume=takeDocumentResume(p.id,'contracts');
     essentials?.person(body,p,'contracts',resume||(returning&&checklistReturn.open?{}:null));
     if(periods&&body.querySelector('[data-staff-person=contracts]'))mountContractPeriods(body,periods);
     if(returning){
      checklistReturn.open=false;
      addChecklistReturn(body,body.querySelector('[data-staff-person=contracts]'));
     }
     if(p.userId)essentials?.person(body,p,'rehire');
     if(p.userId)leavePeriods(body,p);
    }
    if(tab==='hr'){essentials?.person(body,p,'departure',takeDocumentResume(p.id,'departure'));essentials?.person(body,p,'exit',exitResume?.id===p.id?exitResume:null);exitResume=null;essentials?.person(body,p,'certificate');}
   }
   if(manager()&&checklistReturn&&checklistReturn.id===p.id&&checklistReturn.target===tab&&checklistReturn.task!=='join.contract')addChecklistReturn(body);
   if(tab==='salary'&&manager()){const details=document.createElement('details');details.className='personnel-panel';details.open=salaryOpen;details.ontoggle=()=>{if(details.isConnected)salaryOpen=details.open;};details.innerHTML='<summary>이전 연도별 총액 · 보관자료</summary><fieldset data-salary-box></fieldset>';body.append(details);salaryEditor();}
   const effectiveInput=root.querySelector('[data-profile-effective]');
   if(effectiveInput){
    const preservedWorkFields=new Set(),historyStatus=body.querySelector('[data-work-history-status]');
    for(const field of workFields){
     const control=root.querySelector('[data-profile="'+field+'"]');
     control.addEventListener('input',()=>{
      const value=field==='kind'?control.value:Number(control.value);
      if(same(value,baseline.profile[field]))preservedWorkFields.delete(field);
      else preservedWorkFields.add(field);
     });
    }
    const openDate=(date,fromHistory=false)=>{
     if(!manager()||busy||extra?.busy()||!effectiveInput.isConnected||!date)return;
     effectiveInput.value=date;
     if(!effectiveInput.value)return;
     profileDateChange(effectiveInput,preservedWorkFields);
     if(historyStatus){
      historyStatus.textContent=date+' 기준을 열었습니다.'+
       (preservedWorkFields.size?' 직접 입력한 값과 변경 사유를 유지했습니다.':'');
      historyStatus.hidden=false;
     }
     if(fromHistory)effectiveInput.focus();
    };
    effectiveInput.addEventListener('change',()=>openDate(effectiveInput.value));
    body.querySelectorAll('[data-work-history-date]').forEach(button=>button.onclick=()=>openDate(button.dataset.workHistoryDate,true));
   }
   root.querySelector('[data-card-form]').onsubmit=e=>{e.preventDefault();void save();};root.querySelector('[data-card-form]').oninput=e=>{const el=e.target;if(el.hasAttribute('data-profile-reason'))profileReason=el.value;if(el.name in labels)draft[el.name]=el.value;if(el.dataset.profile)draft.profile[el.dataset.profile]=['weeklyHours','weeklyHoliday'].includes(el.dataset.profile)?Number(el.value):el.value;updateDirty();};root.querySelector('[data-card-form]').onchange=e=>{const el=e.target;if(el.hasAttribute('data-profile-reason'))profileReason=el.value;if(el.name in labels)draft[el.name]=el.value;if(el.dataset.profile)draft.profile[el.dataset.profile]=['weeklyHours','weeklyHoliday'].includes(el.dataset.profile)?Number(el.value):el.value;updateDirty();};
   root.querySelector('[data-link]')?.addEventListener('click',linkDialog);root.querySelector('[data-account]')?.addEventListener('click',openTeam);if(tab==='qualifications'){qualifications();root.querySelector('[data-add-qualification]')?.addEventListener('click',()=>{draft.qualifications.push({name:'',number:'',issued:'',expires:'',newRow:true});qualifications();updateDirty();});}updateDirty();
  }
  function updateDirty(){const changed=draft&&(comparable(draft)!==comparable(baseline)||profileChanges().length),save=root.querySelector('[data-save]');if(save){save.hidden=!manager();save.disabled=busy||extra?.busy()||!draft.name.trim()||!!card.stored&&!changed;root.querySelector('[data-save-bar]').hidden=!['basic','employment','qualifications','salary'].includes(tab)||tab==='salary'&&card.stored&&!changed;save.textContent=tab==='salary'?'인사정보·보관 금액 저장':'변경사항 저장';root.querySelector('[data-dirty]').textContent=changed?'저장하지 않은 변경사항이 있습니다.':'';}}
  function establishedProfile(){const p=baseline.profile;return !!(p.joined||p.left||p.reviewOn||p.note||p.weeklyHours||p.weeklyHoliday>=0||p.kind!=='employee');}
  function salaryValid(){return Object.values(draft.salaries).every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=10000000000);}
  function salaryEditor(){
   const box=root.querySelector('[data-salary-box]');if(!box)return;
   const current=Number(today().slice(0,4)),years=new Set([...Array.from({length:current-2000+6},(_,i)=>String(2000+i)),...Object.keys(draft.salaries)]),amount=draft.salaries[salaryYear];
   box.innerHTML='<legend>연도별 세전 월급</legend><p class="personnel-muted">과거 입력값을 보존한 자료입니다. 앞으로의 기본급·식대는 위 ‘급여 기준’에서 입력하세요. 적용할 급여 기준이 없을 때만 이 총액을 불러오며, 항목별로 자동 분리하지 않습니다.</p><div class="personnel-grid"><label>적용 연도<select data-salary-year>'+[...years].sort().reverse().map(y=>'<option value="'+y+'" '+(y===salaryYear?'selected':'')+'>'+y+'년</option>').join('')+'</select></label><label>월급 · 세전 (원)<input type="text" inputmode="numeric" data-salary-amount maxlength="20" placeholder="미등록" value="'+esc(typeof amount==='number'?amount.toLocaleString('ko-KR'):amount??'')+'"><small data-salary-preview></small></label></div><div data-salary-years class="personnel-bar"></div>';
   const input=box.querySelector('[data-salary-amount]');
   box.querySelector('[data-salary-year]').onchange=e=>{salaryYear=e.target.value;salaryEditor();};
   input.oninput=()=>{const v=input.value.replace(/,/g,'').trim();if(v==='')delete draft.salaries[salaryYear];else draft.salaries[salaryYear]=/^\d+$/.test(v)?Number(v):v;draft.salaries=Object.fromEntries(Object.entries(draft.salaries).sort());salaryPreview();updateDirty();};
   input.onblur=()=>{const v=draft.salaries[salaryYear];if(typeof v==='number')input.value=v.toLocaleString('ko-KR');};
   salaryPreview();
  }
  function salaryPreview(){
   const box=root.querySelector('[data-salary-box]');if(!box)return;const v=draft.salaries[salaryYear],valid=v===undefined||typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=10000000000;
   box.querySelector('[data-salary-amount]').setCustomValidity(valid?'':'0원 이상 100억원 이하의 정수로 입력해주세요.');box.querySelector('[data-salary-preview]').textContent=v===undefined?'미등록':valid?'월 '+v.toLocaleString('ko-KR')+'원 (세전)':'금액을 확인해주세요.';
   const list=box.querySelector('[data-salary-years]');list.innerHTML=Object.entries(draft.salaries).sort().reverse().map(([y,a])=>'<button type="button" data-salary-pick="'+esc(y)+'" aria-pressed="'+(y===salaryYear)+'">'+esc(y)+'년 · '+esc(typeof a==='number'?a.toLocaleString('ko-KR')+'원':a)+'</button>').join('');
   for(const b of list.querySelectorAll('[data-salary-pick]'))b.onclick=()=>{salaryYear=b.dataset.salaryPick;salaryEditor();};
  }
  function qualifications(){
   const box=root.querySelector('[data-qualifications]'),canEdit=manager();
   box.innerHTML=draft.qualifications.map((q,i)=>{
    const label=String(q.name??'').trim()||'자격 '+(i+1);
    if(q.removed)return canEdit?'<div class="personnel-bar"><span>'+esc(label)+' · 삭제 예정</span><button type="button" data-restore-q="'+i+'" aria-label="'+esc(label+' 삭제 되돌리기')+'">삭제 되돌리기</button></div>':'';
    return '<fieldset class="personnel-grid"><legend>자격 '+(i+1)+'</legend>'+[['name','자격·면허명','text'],['number','번호','text'],['issued','취득일','date'],['expires','유효 종료일','date']].map(([k,l,t])=>'<label>'+l+'<input data-q="'+i+'" data-field="'+k+'" type="'+t+'" value="'+esc(q[k])+'" '+(!canEdit?'readonly':'')+'></label>').join('')+(canEdit?'<button type="button" data-remove-q="'+i+'">이 자격 삭제</button>':'')+'</fieldset>';
   }).join('')||'<p>등록된 자격이 없습니다.</p>';
   for(const el of box.querySelectorAll('[data-q]'))el.oninput=()=>{draft.qualifications[Number(el.dataset.q)][el.dataset.field]=el.value;updateDirty();};
   for(const b of box.querySelectorAll('[data-remove-q]'))b.onclick=()=>{
    const i=Number(b.dataset.removeQ);
    draft.qualifications[i].removed=true;
    qualifications();
    updateDirty();
    box.querySelector('[data-restore-q="'+i+'"]')?.focus();
   };
   for(const b of box.querySelectorAll('[data-restore-q]'))b.onclick=()=>{
    const i=Number(b.dataset.restoreQ);
    delete draft.qualifications[i].removed;
    qualifications();
    updateDirty();
    box.querySelector('[data-q="'+i+'"][data-field="name"]')?.focus();
   };
  }
  async function post(payload,path='/personnel'){const text=JSON.stringify(payload);if(!requestCache||requestCache.text!==text)requestCache={text,key:crypto.randomUUID()};return a.request(path,{method:'POST',body:JSON.stringify({...payload,requestKey:requestCache.key})});}
  async function operation(fn){if(busy||extra?.busy())return;busy=true;const n=generation,locked=[...root.querySelectorAll('input,button,select,textarea')].map(e=>[e,e.disabled]);for(const [e] of locked)e.disabled=true;try{await fn(n);}catch(e){if(valid(n)){tell(e.message||'저장하지 못했습니다. 작성 내용은 유지됩니다.');if((e.status||e.statusCode)===409&&card?.card.id){const b=document.createElement('button');b.type='button';b.textContent='최신 내용과 비교';b.onclick=()=>void conflict().catch(e=>tell(e.message));status()?.append(' ',b);}}}finally{busy=false;for(const [e,v] of locked)if(e.isConnected)e.disabled=v;updateDirty();syncDocumentChoice();}}
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function pendingEmployment(){return card.card.userId&&!same(draft.profile,baseline.profile)?{draft:clone(draft.profile),baseline:clone(baseline.profile),revision:card.profileRevision,draftRevision:card.draftProfileRevision}:null;}
  function restoreEmployment(p){if(p){draft.profile=p.draft;baseline.profile=p.baseline;card.profileRevision=p.revision;card.draftProfileRevision=p.draftRevision;}}
  function localFields(){return Object.keys(labels).filter(k=>(k!=='profile'||!card.card.userId)&&!same(editableValue(draft,k),editableValue(baseline,k)));}
  function overlappingFields(latest,fields){
   return fields.filter(k=>!same(editableValue(latest.card,k),editableValue(baseline,k))&&!same(editableValue(latest.card,k),editableValue(draft,k)));
  }
  function adoptLatest(latest,keep){const old=clone(draft),pending=pendingEmployment();card=latest;baseline={...blank(),...clone(latest.card),profile:{...profile(),...latest.card.profile}};draft=clone(baseline);for(const k of keep)draft[k]=old[k];restoreEmployment(pending);requestCache=null;}
  function validateQualifications(){
   for(const [index,q] of draft.qualifications.entries()){
    if(q.removed||emptyNewQualification(q))continue;
    const missingName=!String(q.name??'').trim();
    const invalidDates=q.issued&&q.expires&&q.expires<q.issued;
    if(!missingName&&!invalidDates)continue;
    tab='qualifications';
    message=missingName?'자격·면허명을 입력해주세요.':'유효 종료일은 취득일 이후로 입력해주세요.';
    render();
    const field=root.querySelector('[data-q="'+index+'"][data-field="'+(missingName?'name':'expires')+'"]');
    field?.setAttribute('aria-invalid','true');
    field?.focus();
    return false;
   }
   return true;
  }
  async function save(){
   if(!manager()||busy||extra?.busy()||!root.querySelector('[data-card-form]').reportValidity()||!validateQualifications())return;
   if(profileChanges().length&&establishedProfile()&&!profileReason.trim()){tab='employment';message='기존 근무 기준을 변경한 사유를 입력해주세요.';render();root.querySelector('[data-profile-reason]')?.focus();return;}
   const n=generation,ordinary=!card.stored||localFields().length>0;
   if(ordinary)await saveCard();
   if(!valid(n)||!card||card.readPending||localFields().length||dialogs.size||!card.stored)return;
   if(card.card.userId&&profileChanges().length){await saveProfile();if(valid(n)&&card&&profileChanges().length&&!dialogs.size)tell((ordinary?'인사정보는 저장됐습니다. ':'')+'근무 기준은 저장되지 않았습니다. '+message);}
  }
  async function saveCard(){
   if(!manager()||busy||!root.querySelector('[data-card-form]').reportValidity())return;
   if(!salaryValid()){tell('세전 월급은 0원 이상 100억원 이하의 정수로 입력해주세요.');tab='salary';render();const box=root.querySelector('[data-salary-box]');if(box){salaryOpen=true;box.parentElement.open=true;}root.querySelector('[data-salary-amount]')?.focus();return;}
   await operation(async n=>{
    tell('인사정보를 저장하고 있습니다…');
    let r,person;for(let attempt=0;attempt<3;attempt++){
     person={...draft,qualifications:editableValue(draft,'qualifications')};
     try{r=await post({action:'save',id:card.card.id,revision:card.draftRevision??card.revision,person,reason:profileChanges().length?(profileReason.trim()||'최초 등록'):''});break;}
     catch(e){if((e.status||e.statusCode)!==409)throw e;
      if(card.card.id){const latest=await a.request('/personnel?id='+encodeURIComponent(card.card.id));if(!valid(n))return;
       if((latest.card.userId||'')!==(card.card.userId||''))throw Error('연결된 직원 계정이 변경되었습니다. 작성 내용은 유지했습니다. 계정 연결을 확인해주세요.');
       const changed=localFields(),collisions=overlappingFields(latest,changed);
       if(collisions.length){await conflict(latest,collisions);return;}adoptLatest(latest,changed);
      }else{const latest=await a.request('/personnel');if(!valid(n))return;card.revision=latest.revision;list=latest;requestCache=null;}
     }
    }
    if(!r){message='다른 변경이 이어지고 있어 저장하지 못했습니다. 작성 내용은 유지됩니다. 다시 저장해주세요.';render();return;}
    if(!valid(n))return;
    // Retain the acknowledged identity before a follow-up read can fail.
    const pending=pendingEmployment(),oldId=card.card.id;
    draft.qualifications=person.qualifications;
    for(const k of Object.keys(labels))if(k!=='profile'||!card.card.userId)card.card[k]=clone(draft[k]);
    card.card.id=r.id;card.stored=true;card.revision=r.revision??card.revision;delete card.draftRevision;draft.id=r.id;baseline=clone(draft);restoreEmployment(pending);
    if(oldId!==r.id&&documentChoices.has(oldId)){documentChoices.set(r.id,documentChoices.get(oldId));documentChoices.delete(oldId);}
    card.readPending=true;requestCache=null;await refreshSavedCard(n);
   });
  }
  async function refreshSavedCard(n){
   const id=card.card.id;
   try{const latest=await a.request('/personnel?id='+encodeURIComponent(id));if(!valid(n)||card.card.id!==id)return;
    if((latest.card.userId||'')!==(card.card.userId||''))throw Error('연결된 직원 계정이 변경되었습니다.');
    const changed=localFields(),collisions=overlappingFields(latest,changed);
    card.readPending=false;
    if(collisions.length){render();await conflict(latest,collisions);return;}
    adoptLatest(latest,changed);list.revision=latest.revision;
    message=pendingEmployment()?'인사정보를 저장했습니다. 작성 중인 근무 기준은 유지됩니다.':changed.length?'저장된 정보를 확인했습니다. 이후 작성한 내용은 유지됩니다.':'저장했습니다.';render();
   }catch(e){if(!valid(n)||card.card.id!==id)return;card.readPending=true;message='인사정보 저장은 완료됐지만 최신 정보를 불러오지 못했습니다. '+(e.message||'다시 불러와주세요.');render();}
  }
  async function conflict(latest=null,collisions=null){
   const n=generation;latest=latest||await a.request('/personnel?id='+encodeURIComponent(card.card.id));if(!valid(n))return;
   if((latest.card.userId||'')!==(card.card.userId||''))throw Error('연결된 직원 계정이 변경되었습니다. 작성 내용은 유지했습니다. 계정 연결을 확인해주세요.');
   const changed=localFields();collisions=collisions||overlappingFields(latest,changed);
   if(!collisions.length){adoptLatest(latest,changed);message='최신 상태를 확인했습니다. 작성 내용은 유지됩니다. 다시 처리해주세요.';render();return;}
   const d=document.createElement('dialog');d.className='personnel personnel-dialog';d.innerHTML='<h2>최신 인사정보와 비교</h2><p>같은 항목이 서로 다르게 수정되었습니다. 선택한 항목은 작성한 내용으로, 나머지는 최신 값으로 반영합니다.</p>'+collisions.map(k=>'<label class="personnel-panel"><input type="checkbox" data-keep="'+k+'" checked> '+esc(labels[k])+'<div class="personnel-grid"><div>작성한 내용<pre>'+esc(display(editableValue(draft,k)))+'</pre></div><div>최신 내용<pre>'+esc(display(editableValue(latest.card,k)))+'</pre></div></div></label>').join('')+'<button data-cancel>작성 계속</button> <button data-merge>선택 내용으로 비교 완료</button>';
   dialogs.add(d);document.body.append(d);d.querySelector('[data-cancel]').onclick=()=>d.close();d.onclose=()=>{dialogs.delete(d);d.remove();};
   d.querySelector('[data-merge]').onclick=()=>{const keep=changed.filter(k=>!collisions.includes(k));for(const x of d.querySelectorAll('[data-keep]:checked'))keep.push(x.dataset.keep);adoptLatest(latest,keep);message='최신 내용과 비교했습니다. 확인 후 저장해주세요.';d.close();render();};d.showModal();
  }
  function displayProfileField(key,value){
   if(key==='weeklyHoliday')return ['일','월','화','수','목','금','토'][value]||'미지정';
   if(key==='kind')return {employee:'직원',owner:'원장',other:'기타'}[value]||value;
   return value;
  }
  function display(x){if(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>/^\d{4}$/.test(k)))return Object.entries(x).map(([y,v])=>y+'년 · 월 '+(typeof v==='number'?v.toLocaleString('ko-KR'):v)+'원 (세전)').join('\n')||'미입력';if(x==null||x==='')return '미입력';if(Array.isArray(x))return x.map(q=>Object.values(q).filter(Boolean).join(' · ')).join('\n');if(typeof x==='object')return Object.entries(x).filter(([k])=>k!=='userId').map(([k,v])=>({joined:'입사일',left:'퇴사일',reviewOn:'연차 확인일',weeklyHours:'주당 계약시간',weeklyHoliday:'주휴일',kind:'구분',note:'메모'}[k]||k)+': '+displayProfileField(k,v)).join('\n');return states[x]||String(x);}
  const profileFields=Object.keys(profile()),workFields=['kind','weeklyHours','weeklyHoliday'];
  const workDate=p=>draft?.profile.effectiveOn||(p?.left&&p.left<today()?p.left:!card?.profileLinked&&draft?.profile.joined||today());
  function profileValue(p,date=''){
   const t=date?p?.workTerms?.filter(x=>x.effectiveOn<=date).at(-1):null;
   return Object.fromEntries(profileFields.map(k=>[k,(t&&workFields.includes(k)?t[k]:p?.[k])??profile()[k]]));
  }
  function mountPayrollWorkBasis(body,origin){
   const n=generation,{id,month,period,saved}=origin;
   const panel=document.createElement('section');panel.className='personnel-panel';panel.dataset.payrollWorkBasis='';
   const changed=workFields.some(field=>!same(saved[field],period[field]));
   const summary=basis=>'<p>'+esc([displayProfileField('kind',basis.kind),'주 '+basis.weeklyHours+'시간',
    '주휴일 '+displayProfileField('weeklyHoliday',basis.weeklyHoliday)].join(' · '))+'</p>';
   panel.innerHTML='<div class="personnel-bar"><h3 tabindex="-1">'+esc(month)+' 급여에 적용된 근무 기준</h3>'+
    '<button type="button" data-payroll-work-return>'+esc(month)+' 급여로 돌아가기</button></div>'+
    '<p><strong>적용 구간</strong> '+esc(period.from+' ~ '+period.to)+'</p>'+summary(period)+
    (changed?'<p><strong>'+esc(period.from)+' 현재 저장된 근무 기준</strong></p>'+summary(saved):'');
   body.prepend(panel);
   panel.querySelector('[data-payroll-work-return]').onclick=()=>{
    if(!valid(n)||!manager()||!panel.isConnected||payrollWorkOrigin!==origin||
     card?.card.id!==id||tab!=='employment'||busy||loading||extra?.busy())return;
    payrollWorkOrigin=null;tab='payroll';message='';renderCard(month);
   };
   if(origin.focus){origin.focus=false;panel.querySelector('h3').focus();}
  }
  function profileDateChange(field,preservedWorkFields){
   const date=field.value;
   if(!date)return;
   const saved=profileValue(card.card.profile,date);
   for(const key of workFields){
    if(!same(draft.profile[key],baseline.profile[key]))preservedWorkFields.add(key);
    if(!preservedWorkFields.has(key))draft.profile[key]=saved[key];
    baseline.profile[key]=saved[key];
    root.querySelector('[data-profile="'+key+'"]').value=draft.profile[key];
   }
   draft.profile.effectiveOn=date;
   updateDirty();
  }
  function workHistory(p){
   if(!p?.workTerms?.length)return '';
   const canOpen=manager()&&!!card.card.userId;
   return '<details><summary>적용일별 근무 기준</summary>'+p.workTerms.map(x=>'<div class="personnel-bar"><span>'+
    esc((x.effectiveOn||'기존 기준')+' · 주 '+x.weeklyHours+'시간 · 주휴일 '+(['일','월','화','수','목','금','토'][x.weeklyHoliday]||'미지정'))+'</span>'+
    (canOpen&&/^\d{4}-\d{2}-\d{2}$/.test(x.effectiveOn)?'<button type="button" data-work-history-date="'+esc(x.effectiveOn)+
     '" aria-label="'+esc(x.effectiveOn+' 이 적용일 열기')+'">이 적용일 열기</button>':'')+'</div>').join('')+'</details>'+
    (canOpen?'<p data-work-history-status role="status" hidden></p>':'');
  }
  function profileChanges(){return profileFields.filter(k=>!same(draft.profile[k],baseline.profile[k]));}
  function adoptProfile(latest,keep){
   const old=clone(draft.profile),fresh=profileValue(latest.card.profile,old.effectiveOn);
   card.profileRevision=latest.profileRevision;delete card.draftProfileRevision;card.card.profile=clone(latest.card.profile);
   baseline.profile=clone(fresh);draft.profile=clone(fresh);
   if(old.effectiveOn)draft.profile.effectiveOn=old.effectiveOn;
   for(const k of keep)draft.profile[k]=old[k];
   requestCache=null;
  }
  async function refreshSavedProfile(n,fromSave=false){
   const {id,userId}=card.card;
   try{
    const latest=await a.request('/personnel?id='+encodeURIComponent(id));
    if(!valid(n)||card?.card.id!==id)return;
    if(!latest.manager)throw Error('근무 기준 조회 권한을 확인해주세요.');
    if(latest.card.userId!==userId)throw Error('연결된 직원 계정이 변경되었습니다. 계정 연결을 확인해주세요.');
    const previous=baseline.profile,revision=card.draftProfileRevision??card.profileRevision;
    const fresh=profileValue(latest.card.profile,draft.profile.effectiveOn),changed=profileChanges();
    const collisions=changed.filter(k=>!same(fresh[k],previous[k])&&!same(fresh[k],draft.profile[k]));
    const pendingRequest=requestCache;
    adoptProfile(latest,changed);
    requestCache=pendingRequest;
    if(collisions.length){
     for(const k of collisions)baseline.profile[k]=previous[k];
     card.draftProfileRevision=revision;
    }
    card.profileReadPending=false;summaryCache.clear();
    message=fromSave?'변경사항과 근태 근무 기준을 저장했습니다.':
     changed.length||profileReason?'최신 근무 기준을 불러왔습니다. 작성 내용은 유지됩니다.':'최신 근무 기준을 불러왔습니다.';
   }catch(e){
    if(!valid(n)||card?.card.id!==id)return;
    card.profileReadPending=true;
    message='근무 기준은 저장됐습니다. 최신 기준만 다시 불러와주세요.'+(e.message?' '+e.message:'');
   }
   render();
  }
  async function saveProfile(){
   if(!manager()||!card.card.userId)return;
   await operation(async n=>{
    tell('근무 기준을 저장하고 있습니다…');let done=false;
    for(let attempt=0;attempt<3;attempt++){
     try{const result=await post({action:'profile.save',revision:card.draftProfileRevision??card.profileRevision,profile:{...draft.profile,effectiveOn:profileChanges().some(k=>workFields.includes(k))?workDate(draft.profile):undefined,userId:card.card.userId},reason:profileReason.trim()||'최초 등록'},'/attendance');if(!valid(n))return;card.profileRevision=result.revision??card.profileRevision;delete card.draftProfileRevision;card.card.profile={...card.card.profile,...profileValue(draft.profile)};baseline.profile=profileValue(draft.profile);requestCache=null;done=true;break;}
     catch(e){if((e.status||e.statusCode)!==409)throw e;
      const latest=await a.request('/personnel?id='+encodeURIComponent(card.card.id));if(!valid(n))return;
      if(!latest.manager)throw Error('근무 기준 조회 권한을 확인해주세요.');
      if(latest.card.userId!==card.card.userId)throw Error('연결된 직원 계정이 변경되었습니다. 작성한 근무 기준은 유지했습니다. 계정 연결을 확인해주세요.');
      const changed=profileChanges(),fresh=profileValue(latest.card.profile,draft.profile.effectiveOn),collisions=changed.filter(k=>!same(fresh[k],baseline.profile[k])&&!same(fresh[k],draft.profile[k]));
      if(collisions.length){profileConflict(latest,collisions);return;}adoptProfile(latest,changed);
     }
    }
    if(!done){message='다른 변경이 이어지고 있어 저장하지 못했습니다. 작성한 근무 기준과 변경 사유는 유지됩니다. 다시 저장해주세요.';render();return;}
    if(!valid(n))return;
    profileReason='';summaryCache.clear();
    await refreshSavedProfile(n,true);
   });
  }
  function profileConflict(latest,collisions){
   const changed=profileChanges(),fresh=profileValue(latest.card.profile,draft.profile.effectiveOn);
   const n=generation,id=card.card.id,multiple=collisions.length>1,d=document.createElement('dialog');
   d.className='personnel personnel-dialog';
   d.setAttribute('aria-labelledby','profile-conflict-title');
   const table='<div class="personnel-table"><table><thead><tr><th scope="col">항목</th><th scope="col">기존 값</th>'+
    '<th scope="col">최신 값</th><th scope="col">내 입력</th>'+(multiple?'<th scope="col">반영할 값</th>':'')+'</tr></thead><tbody>'+
    collisions.map(key=>{
     const label=linkProfileLabels[key];
     return '<tr data-profile-conflict="'+esc(key)+'"><th scope="row">'+esc(label)+'</th>'+
      [baseline.profile[key],fresh[key],draft.profile[key]].map(value=>'<td>'+esc(value==null||value===''?'미입력':displayProfileField(key,value))+'</td>').join('')+
      (multiple?'<td><select data-profile-conflict-choice="'+esc(key)+'" aria-label="'+esc(label+' 반영할 값')+
       '"><option value="">선택</option><option value="latest">최신 값</option><option value="mine">내 입력</option></select></td>':'')+'</tr>';
    }).join('')+'</tbody></table></div>';
   d.innerHTML='<h2 id="profile-conflict-title">변경된 근무 기준 비교</h2><p>같은 항목이 서로 다르게 수정되었습니다. 비교 후 사용할 값을 선택하세요.</p>'+
    table+'<div class="personnel-bar"><button type="button" data-cancel>작성 계속</button> '+
    (multiple?'<button type="button" data-apply disabled>선택 반영</button>':
     '<button type="button" data-current>충돌 항목은 최신 기준 사용</button> <button type="button" data-keep>충돌 항목은 작성한 기준 유지</button>')+'</div>';
   dialogs.add(d);document.body.append(d);d.onclose=()=>{dialogs.delete(d);d.remove();};
   d.querySelector('[data-cancel]').onclick=()=>d.close();
   function apply(keep){
    if(!valid(n)||!manager()||card?.card.id!==id||!dialogs.has(d))return;
    adoptProfile(latest,changed.filter(key=>!collisions.includes(key)||keep.includes(key)));
    d.close();
    message='선택한 근무 기준을 불러왔습니다. 변경은 저장 후 반영됩니다.';
    render();
   }
   if(multiple){
    const inputs=[...d.querySelectorAll('[data-profile-conflict-choice]')],save=d.querySelector('[data-apply]');
    d.onchange=()=>{save.disabled=inputs.some(input=>!input.value);};
    save.onclick=()=>{if(!save.disabled)apply(inputs.filter(input=>input.value==='mine').map(input=>input.dataset.profileConflictChoice));};
   }else{
    d.querySelector('[data-current]').onclick=()=>apply([]);
    d.querySelector('[data-keep]').onclick=()=>apply(collisions);
   }
   d.showModal();
  }
  function showUnlinked(body,what){
   body.innerHTML='<p>직원 계정을 연결하면 '+what+'을 확인할 수 있습니다.</p>'+(manager()&&card.stored?'<button type="button" data-context-link>직원 계정 연결</button>':'');
   body.querySelector('[data-context-link]')?.addEventListener('click',linkDialog);
  }
  function openTeam(){if(!manager())return;related('account',{accountTab:'team',personnelAccount:{userId:card.card.userId||'',name:card.card.name||draft.name||''}});}
  function linkDialog(){
   if(busy||extra?.busy()||!manager()||!card?.stored||card.linkPending)return;const d=document.createElement('dialog');d.className='personnel personnel-dialog';
   d.innerHTML='<h2>직원 계정 연결</h2><p>연결할 계정의 기존 근태·연차·교육을 조회합니다. 기존 기록과 계정 권한은 변경하지 않습니다.</p><label>계정<select data-user><option value="">'+(card.card.userId?'계정 연결 해제':'계정 선택')+'</option>'+(card.members||[]).filter(m=>m.status==='active').map(m=>'<option value="'+esc(m.id)+'" '+(card.card.userId===m.id?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label><label>변경 사유<input data-reason maxlength="500"></label><p role="status"></p><button data-close>취소</button> <button data-link-save disabled>연결 변경</button>';
   const removeDialog=()=>{dialogs.delete(d);d.remove();};dialogs.add(d);document.body.append(d);d.querySelector('[data-close]').onclick=()=>{if(!busy)d.close();};d.oncancel=e=>{if(busy)e.preventDefault();};d.onclose=removeDialog;
   const update=()=>d.querySelector('[data-link-save]').disabled=busy||d.querySelector('[data-user]').value===(card.card.userId||'')||!d.querySelector('[data-reason]').value.trim();d.oninput=update;d.onchange=update;
   d.querySelector('[data-link-save]').onclick=async()=>{if(busy||card.linkPending)return;const n=generation,id=card.card.id,userId=d.querySelector('[data-user]').value;busy=true;for(const el of d.querySelectorAll('input,select,button'))el.disabled=true;
    try{const result=await post({action:'link',id,revision:card.revision,userId,reason:d.querySelector('[data-reason]').value});if(!valid(n)||card?.card.id!==id)return;card.linkPending={id,userId,fresh:null,error:'',revision:result.revision??card.revision};requestCache=null;summaryCache.clear();trainingCache.clear();staffDrafts.delete(staffDraftKey(card.card));d.close();removeDialog();render();await refreshLinkedCard(n);}
    catch(e){if(valid(n)&&d.isConnected)d.querySelector('[role=status]').textContent=e.message||'계정 연결 상태를 저장하지 못했습니다.';}
    finally{busy=false;if(d.isConnected){for(const el of d.querySelectorAll('input,select,button'))el.disabled=false;update();}if(valid(n)){if(card?.linkPending)render();updateDirty();}}
   };d.showModal();
  }
  const linkProfileLabels={kind:'근무 구분',joined:'입사일',left:'퇴사일',reviewOn:'연차 확인일',weeklyHours:'주당 계약시간',weeklyHoliday:'주휴일',note:'근무 기준 메모'};
  function linkMerge(fresh){
   const after={...blank(),...clone(fresh.card),profile:profileValue(fresh.card.profile)},local=clone(after),conflicts=[];
   const visit=(key,base,mine,remote,name,target,property)=>{if(same(base,mine)||same(mine,remote))return;
    if(!same(base,remote)||(key.startsWith('profile.')&&(fresh.card.userId||'')!==card.linkPending.userId)){conflicts.push({key,name,mine,remote});return;}
    target[property]=clone(mine);};
   for(const k of Object.keys(labels))if(k!=='profile')visit(k,baseline[k],draft[k],after[k],labels[k],local,k);
   for(const k of profileFields)visit('profile.'+k,baseline.profile[k],draft.profile[k],after.profile[k],linkProfileLabels[k],local.profile,k);
   return {after,local,conflicts};
  }
  function finishLink(keep=[]){
   const pending=card.linkPending,fresh=pending.fresh,merged=linkMerge(fresh);
   for(const c of merged.conflicts)if(keep.includes(c.key)){if(c.key.startsWith('profile.'))merged.local.profile[c.key.slice(8)]=clone(c.mine);else merged.local[c.key]=clone(c.mine);}
   card=fresh;baseline=merged.after;draft=merged.local;list.revision=fresh.revision;requestCache=null;
   message=(fresh.card.userId||'')!==pending.userId?'계정 연결이 이후에 변경되어 최신 연결 정보를 표시합니다.':pending.userId?'계정을 연결했습니다.':'계정 연결을 해제했습니다.';if(profileChanges().length)message+=' 작성 중인 근무 기준은 저장 후 반영됩니다.';render();
  }
  async function refreshLinkedCard(n){
   const pending=card.linkPending;pending.error='';
   try{const fresh=await a.request('/personnel?id='+encodeURIComponent(pending.id));if(!valid(n)||card?.linkPending!==pending)return;pending.fresh=fresh;if(!linkMerge(fresh).conflicts.length)finishLink();else render();}
   catch(e){if(valid(n)&&card?.linkPending===pending){pending.error=e.message||'다시 시도해주세요.';render();}}
  }
  function renderLinkPending(){
   const p=card.linkPending,title=p.userId?'계정 연결이 저장되었습니다.':'계정 연결 해제가 저장되었습니다.',conflicts=p.fresh?linkMerge(p.fresh).conflicts:[];
   const format=(c,v)=>c.key.startsWith('profile.')?display({[c.key.slice(8)]:v}):display(v);
   root.innerHTML='<header><h2>'+esc(card.card.name)+'</h2></header><section class="personnel-panel"><p data-personnel-status role="status">'+esc(title)+'</p>'+(p.fresh?'<h3>달라진 항목 비교</h3><p>기존 작성 내용과 새로 불러온 값이 다릅니다. 직접 작성한 값을 유지할 항목만 선택하세요. 다른 항목은 새로 불러온 값을 사용합니다.</p>'+conflicts.map(c=>'<label class="personnel-panel"><input type="checkbox" data-link-keep="'+esc(c.key)+'"> '+esc(c.name)+' · 작성한 값 유지<div class="personnel-grid"><p>작성한 값<br>'+esc(format(c,c.mine))+'</p><p>불러온 값<br>'+esc(format(c,c.remote))+'</p></div></label>').join('')+'<button type="button" data-link-merge>선택한 내용 반영</button>':p.error?'<p>최신 직원 정보를 불러오지 못했습니다. '+esc(p.error)+'</p><button type="button" data-link-retry>직원 정보 다시 불러오기</button>':'<p>최신 직원 정보를 확인하고 있습니다…</p>')+'</section>';
   const retry=root.querySelector('[data-link-retry]');if(retry){retry.disabled=busy;retry.onclick=async()=>{if(busy)return;busy=true;render();try{await refreshLinkedCard(generation);}finally{busy=false;if(card?.linkPending)render();updateDirty();}};}
   const merge=root.querySelector('[data-link-merge]');if(merge){merge.disabled=busy;merge.onclick=()=>{if(!busy)finishLink([...root.querySelectorAll('[data-link-keep]:checked')].map(el=>el.dataset.linkKeep));};}
  }
  function documentChoice(){const id=card?.card.id;if(!documentChoices.has(id))documentChoices.set(id,{file:null,employeeAccess:false});return documentChoices.get(id);}
  function syncDocumentChoice(){const input=root.querySelector('[data-file]');if(!input)return;const choice=documentChoice();const files=new DataTransfer();if(choice.file)files.items.add(choice.file);input.files=files.files;root.querySelector('[data-employee-access]').checked=choice.employeeAccess;root.querySelector('[data-upload]').disabled=busy||!card.stored||!choice.file||documentRefresh.has(card.card.id);root.querySelector('[data-clear-file]').hidden=!choice.file;root.querySelector('[data-clear-file]').disabled=busy;}
  function documentAccessLabel(doc){return doc.archived?'보관됨 · 관리자만 조회':doc.employeeAccess?'관리자·본인 조회':'관리자만 조회';}
  function documentAddedDate(doc){
   const when=new Date(doc.addedAt||'');
   return Number.isFinite(when.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(when):'등록일 미확인';
  }
  async function downloadPersonnelDocument(personId,documentId){
   let missingSource=false;
   await operation(async n=>{
    try{
     const r=await a.request('/personnel?id='+encodeURIComponent(personId)+'&document='+encodeURIComponent(documentId));
     if(!valid(n)||card?.card.id!==personId)return;
     const link=document.createElement('a');link.href=r.dataUrl;link.download=r.name;link.click();tell('다운로드를 시작했습니다.');
    }catch(error){
     if(Number(error.status||error.statusCode)!==404)throw error;
     missingSource=valid(n)&&card?.card.id===personId;
    }
   });
   if(missingSource)await previewPersonnelDocument(personId,documentId,true);
  }
  let closeDocumentPreview=null;
  async function previewPersonnelDocument(personId,documentId,missingSource=false,pickFlow=null){
   const n=generation,doc=card?.card.documents?.find(item=>item.id===documentId);
   const ownDocument=doc?.employeeAccess&&!doc.archived&&card.card.userId===list?.selfId;
   if(!doc||(!manager()&&!ownDocument)||!valid(n)||card.card.id!==personId||busy||loading||dialogs.size)return;
   const originTab=tab,trigger=document.activeElement,d=document.createElement('dialog');
   d.className='personnel personnel-dialog';d.setAttribute('aria-label','선택 파일 미리보기');
   d.innerHTML='<div class="personnel-bar"><h2>선택 파일 미리보기</h2><button type="button" data-preview-close>닫기</button></div>'+
    '<p data-preview-name style="overflow-wrap:anywhere"></p><p data-preview-status role="status">파일을 불러오고 있습니다.</p><div data-preview-content></div>'+
    '<div class="personnel-bar"><a data-preview-download hidden>다운로드</a><button type="button" data-preview-retry hidden>다시 불러오기</button>'+
    '<button type="button" data-preview-list hidden>최신 문서 목록 열기</button>'+
    (pickFlow?'<button type="button" class="primary" data-preview-use hidden>이 문서 사용</button>':'')+'</div>';
   d.querySelector('[data-preview-name]').textContent=doc.name;
   const status=d.querySelector('[data-preview-status]'),retry=d.querySelector('[data-preview-retry]'),close=d.querySelector('[data-preview-close]');
   const download=d.querySelector('[data-preview-download]'),content=d.querySelector('[data-preview-content]'),latestList=d.querySelector('[data-preview-list]');
   const use=d.querySelector('[data-preview-use]');
   let objectUrl='',accessDenied=false,listRefreshed=false,picked=false;
   const currentCard=()=>valid(n)&&card?.card.id===personId;
   const cleanup=()=>{
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl='';dialogs.delete(d);d.remove();
    if(closeDocumentPreview===cleanup)closeDocumentPreview=null;
    if(picked&&currentCard()&&selectStaffDocument(pickFlow,documentId))return;
    if((accessDenied||listRefreshed)&&currentCard()){
     if(listRefreshed){
      if(missingSource&&manager()&&!documentFlow&&['employment','hr'].includes(originTab)){
       documentFlow={id:personId,kind:originTab==='employment'?'contracts':'departure',previewOnly:true};
      }
      tab='documents';
     }
     message=listRefreshed?(missingSource?'최신 문서 목록을 불러왔습니다. 선택한 파일의 원본을 찾지 못했습니다.':'최신 문서 목록을 불러왔습니다.'):'문서 조회 권한이 변경되었습니다.';
     render();
     (root.querySelector('[data-doc-query]')||root.querySelector('[data-tab="'+tab+'"]'))?.focus({preventScroll:true});
    }else if(valid(n)&&trigger?.isConnected&&[document.body,document.documentElement].includes(document.activeElement)){
     trigger.focus({preventScroll:true});
    }
   };
   closeDocumentPreview=cleanup;dialogs.add(d);document.body.append(d);
   close.onclick=()=>d.close();d.onclose=cleanup;d.showModal();
   if(use)use.onclick=()=>{
    if(!d.open||!objectUrl||use.hidden||!currentCard()||!canSelectStaffDocument(pickFlow,documentId))return;
    picked=true;
    d.close();
   };
   function showMissingSource(){
    missingSource=true;
    status.textContent='파일 원본을 찾지 못했습니다. 최신 문서 목록을 확인해주세요.';
    latestList.hidden=false;
   }
   async function read(){
    retry.hidden=true;if(use)use.hidden=true;
    status.textContent='파일을 불러오고 있습니다.';
    try{
     const file=await a.request('/personnel?id='+encodeURIComponent(personId)+'&document='+encodeURIComponent(documentId));
     if(!d.open||!d.isConnected||!valid(n)||card?.card.id!==personId)return;
     const match=/^data:(application\/pdf|image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(file.dataUrl||'');
     if(!match)throw Error('파일 형식을 확인하지 못했습니다.');
     const mime=match[1],bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));
     objectUrl=URL.createObjectURL(new Blob([bytes],{type:mime}));
     download.href=objectUrl;download.download=file.name||doc.name;download.hidden=false;
     const pdf=mime==='application/pdf',viewer=document.createElement(pdf?'iframe':'img');
     if(pdf){viewer.title=doc.name;viewer.style.cssText='display:block;width:100%;height:50vh;border:0';}
     else {viewer.alt=doc.name;viewer.style.cssText='display:block;max-width:100%;max-height:55vh;object-fit:contain;margin:auto';}
     viewer.src=objectUrl;content.replaceChildren(viewer);
     if(use)use.hidden=!canSelectStaffDocument(pickFlow,documentId);
     status.textContent=pdf?'PDF가 보이지 않으면 다운로드해 확인하세요.':'';
    }catch(error){
     if(!d.open||!d.isConnected||!currentCard())return;
     const code=Number(error.status||error.statusCode||0);
     if(code===401||code===403){
      accessDenied=true;
      card.card.documents=card.card.documents.filter(item=>item.id!==documentId);
      if(documentMatches.get(personId)?.id===documentId)documentMatches.delete(personId);
      status.textContent='문서 조회 권한이 변경되었습니다. 최신 문서 목록을 확인해주세요.';
      latestList.hidden=false;
      return;
     }
     if(code===404){showMissingSource();return;}
     status.textContent=error.message||'파일을 불러오지 못했습니다.';
     retry.hidden=!!code&&code!==408&&code!==429&&code<500;
    }
   }
   retry.onclick=()=>void read();
   latestList.onclick=async()=>{
    latestList.disabled=true;status.textContent='최신 문서 목록을 불러오고 있습니다.';
    try{
     const fresh=await a.request('/personnel?id='+encodeURIComponent(personId));
     if(!d.open||!currentCard())return;
     if(manager()&&fresh.manager===false)throw Object.assign(Error('문서 목록을 조회할 권한이 없습니다.'),{status:403});
     card.card.documents=clone(fresh.card.documents||[]);
     listRefreshed=true;
     d.close();
    }catch(error){
     if(!d.open||!currentCard())return;
     if([401,403,404].includes(Number(error.status||error.statusCode))){
      accessDenied=true;
      card.card.documents=[];
      documentMatches.delete(personId);
      status.textContent='현재 이 직원의 문서 목록을 조회할 수 없습니다.';
      latestList.hidden=true;
     }else{
      status.textContent='최신 문서 목록을 불러오지 못했습니다. 다시 시도해주세요.';
      latestList.disabled=false;
     }
    }
   };
   if(missingSource)showMissingSource();
   else await read();
  }
  function documentRow(doc,canManage,canPick=false){
   const id=esc(doc.id);
   const access=doc.archived?'복원 후 '+(doc.employeeAccess?'관리자·본인 조회':'관리자만 조회'):documentAccessLabel(doc);
   const preview='<button type="button" '+(canPick?'data-pick-preview':'data-document-preview')+'="'+id+'">미리보기</button>';
   const select=canPick?'<button type="button" data-use-document="'+id+'">이 문서 사용</button>':'';
   const download='<button type="button" data-download="'+id+'">다운로드</button>';
   const permission=canManage&&!doc.archived?'<button type="button" data-access="'+id+'">'+(doc.employeeAccess?'본인 조회 중지':'본인 조회 허용')+'</button>':'';
   const archive=canManage?'<button type="button" data-archive="'+id+'">'+(doc.archived?'복원':'보관')+'</button>':'';
   return '<article class="personnel-doc"><div><strong>'+esc(doc.name)+'</strong><small>'+Math.ceil(doc.bytes/1024)+'KB · '+
    esc(documentAddedDate(doc)+' · '+access)+'</small></div>'+preview+select+download+permission+archive+'</article>';
  }
  function openStaffDocuments(kind,departure=null,archivedEvidence=null){
   if(!manager()||!card?.card.id||busy||loading)return;
   if(archivedEvidence&&!card.card.documents?.some(doc=>doc.id===archivedEvidence.id&&doc.archived))return;
   const id=card.card.id,queryKey=archivedEvidence?null:JSON.stringify([id,kind,departure?.mode,departure?.insurer]);
   documentFlow={id,kind,departure,archivedEvidence,documentId:'',needsSelection:false,queryKey,query:documentPickerQueries.get(queryKey)??''};
   if(archivedEvidence)openDocumentArchives.add(card.card.id);
   tab='documents';message='';render();
   if(archivedEvidence){
    const restore=[...root.querySelectorAll('[data-doc-archive] [data-archive]')].find(button=>button.dataset.archive===archivedEvidence.id);
    restore?.focus();
   }
  }
  function takeDocumentResume(id,kind){
   if(documentResume?.id!==id||documentResume.kind!==kind)return null;
   const resume=documentResume;documentResume=null;return resume;
  }
  function returnToStaffForm(flow,documentId,existing=false){
   documentResume={...flow,documentId};
   tab=flow.kind==='contracts'?'employment':'hr';
   message=documentId?(flow.kind==='departure'?(existing?'증빙을 선택했습니다.':'새 증빙을 선택했습니다.'):'계약서를 선택했습니다.'):
    flow.needsSelection?'등록된 문서는 목록에서 선택할 수 있습니다.':'';
   documentFlow=null;
  }
  function canSelectStaffDocument(flow,id){
   return !!flow&&documentFlow===flow&&!flow.archivedEvidence&&!flow.previewOnly&&tab==='documents'&&
    valid(generation)&&manager()&&!busy&&!loading&&card?.card.id===flow.id&&!documentRefresh.has(flow.id)&&
    card.card.documents?.some(doc=>doc.id===id&&!doc.archived);
  }
  function selectStaffDocument(flow,id){
   if(!canSelectStaffDocument(flow,id))return false;
   returnToStaffForm(flow,id,true);
   render();
   root.querySelector(flow.kind==='contracts'?'[data-staff-field="documentId"]':'[data-staff-field="evidenceId"]')?.focus();
   return true;
  }
  function documents(body){
   const p=card.card,canManage=manager(),docs=p.documents||[];
   const current=docs.filter(doc=>!doc.archived&&(canManage||doc.employeeAccess));
   const archived=canManage?docs.filter(doc=>doc.archived):[];
   const flow=canManage&&documentFlow?.id===p.id?documentFlow:null,pending=documentRefresh.get(p.id);
   const archivedEvidence=flow?.archivedEvidence,picker=flow&&!archivedEvidence&&!flow.previewOnly;
   const searchArchive=!flow||flow.previewOnly,searchText=flow?.query??documentQueries.get(p.id)??'';
   const rememberSearch=value=>{
    if(flow&&!flow.previewOnly){
     flow.query=value;
     if(flow.queryKey)documentPickerQueries.set(flow.queryKey,value);
    }else documentQueries.set(p.id,value);
   };
   if(pending?.denied){
    body.innerHTML='<div class="personnel-bar"><label>파일명 검색<input type="search" data-doc-query value="'+esc(searchText)+'"></label></div>'+
     '<div data-doc-refresh role="status"><p>'+esc(pending.done)+' 최신 문서 목록을 다시 조회하면 보관한 검색어로 확인할 수 있습니다.</p></div>'+
     '<button type="button" data-doc-retry>문서 목록 다시 불러오기</button>';
    body.querySelector('[data-doc-query]').oninput=e=>rememberSearch(e.target.value);
    body.querySelector('[data-doc-retry]').onclick=()=>operation(n=>refreshMeta(n,pending.revision,pending.done,pending.attachment));
    return;
   }
   body.innerHTML='<p class="personnel-muted">PDF·JPG·PNG, 파일당 5MB까지. 관리자만 조회가 기본이며 문서별로 본인 조회를 허용할 수 있습니다.</p>'+
    (canManage?'<fieldset><legend>문서 등록</legend><label>파일<input type="file" data-file accept=".pdf,.jpg,.jpeg,.png" '+(!card.stored?'disabled':'')+
     '></label><label><input type="checkbox" data-employee-access> 해당 직원 본인도 조회 허용</label><button type="button" data-upload disabled>문서 등록</button> '+
     '<button type="button" data-clear-file hidden>파일 선택 취소</button>'+(!card.stored?'<p>인사카드를 먼저 저장해주세요.</p>':'')+'</fieldset>':'')+
    '<div data-doc-match></div><div data-doc-refresh role="status"></div>'+
    ((searchText||picker&&current.length||searchArchive&&(current.length||archived.length))?'<div class="personnel-bar"><label>파일명 검색<input type="search" data-doc-query value="'+esc(searchText)+'"></label></div><p data-doc-query-empty role="status" hidden>검색어와 일치하는 문서가 없습니다.</p>':'')+'<div data-docs>'+
    (current.map(doc=>documentRow(doc,canManage,!!picker&&!pending)).join('')||(archived.length?'<p>사용 중인 문서가 없습니다.</p>':'<p>등록된 문서가 없습니다.</p>'))+'</div>'+
    (archived.length?'<details class="personnel-panel" data-doc-archive '+(openDocumentArchives.has(p.id)?'open':'')+'><summary>보관 문서 · '+archived.length+'건</summary><p class="personnel-muted">보관 중에는 관리자만 조회할 수 있습니다.</p><div data-archived-docs>'+
     archived.map(doc=>documentRow(doc,true)).join('')+'</div></details>':'');
   if(flow){
    const doc=current.find(x=>x.id===flow.documentId);
    const contract=flow.kind==='contracts';
    body.insertAdjacentHTML('afterbegin','<div class="personnel-bar"><button type="button" '+(contract?'data-contract-return':'data-departure-return')+' '+(pending?'disabled':'')+
     '>'+(flow.previewOnly?'작성 화면으로 돌아가기':contract?'계약 이력으로 돌아가기':archivedEvidence?'후속 기록으로 돌아가기':'신고 내역 작성으로 돌아가기')+'</button>'+(doc?'<span>'+(contract?'선택할 계약서 · ':'선택할 증빙 · ')+esc(doc.name)+'</span>':'')+'</div>');
    body.querySelector(contract?'[data-contract-return]':'[data-departure-return]').onclick=()=>{
     if(busy||loading||documentRefresh.has(p.id)||documentFlow!==flow)return;
     returnToStaffForm(flow,doc?.id||'');
     render();
    };
    const n=generation;
    for(const button of body.querySelectorAll('[data-use-document]'))button.onclick=()=>{
     if(valid(n))selectStaffDocument(flow,button.dataset.useDocument);
    };
   }
   const archive=body.querySelector('[data-doc-archive]'),search=body.querySelector('[data-doc-query]');
   if(archive)archive.ontoggle=()=>{
    if(!archive.isConnected||searchArchive&&search?.value.trim())return;
    if(archive.open)openDocumentArchives.add(p.id);else openDocumentArchives.delete(p.id);
   };
   for(const button of body.querySelectorAll('[data-pick-preview],[data-document-preview]')){
    button.onclick=()=>previewPersonnelDocument(p.id,button.dataset.pickPreview||button.dataset.documentPreview,false,button.dataset.pickPreview?flow:null);
   }
   const file=body.querySelector('[data-file]');
   if(file){
    file.onchange=()=>{
     if(file.files.length)documentChoice().file=file.files[0];
     documentMatches.delete(p.id);body.querySelector('[data-doc-match]').replaceChildren();syncDocumentChoice();
    };
    body.querySelector('[data-employee-access]').onchange=e=>{documentChoice().employeeAccess=e.target.checked;};
    body.querySelector('[data-clear-file]').onclick=()=>{documentChoices.delete(p.id);syncDocumentChoice();};
    syncDocumentChoice();
   }
   body.querySelector('[data-upload]')?.addEventListener('click',()=>operation(n=>{
    const {file,employeeAccess}=documentChoice();
    return uploadPersonnelDocument(n,p.id,file,{employeeAccess,flow:picker?flow:null,onStored:()=>documentChoices.delete(p.id)});
   }));
   for(const b of body.querySelectorAll('[data-download]'))b.onclick=()=>downloadPersonnelDocument(p.id,b.dataset.download);
   const receipt=documentMatches.get(p.id);
   if(canManage&&receipt){
    const doc=docs.find(row=>row.id===receipt.id),meta=doc||receipt.duplicate;
    const notice=body.querySelector('[data-doc-match]');
    notice.className='personnel-panel';
    notice.innerHTML='<p role="status"><strong>'+(receipt.duplicate?'이미 등록된 문서':'등록한 문서')+'</strong> · '+esc(meta?.name||receipt.name)+
     (receipt.duplicate?' · '+esc(documentAddedDate(meta)+' · '+documentAccessLabel(meta)):'')+'</p>'+
     (doc?'<button type="button" data-receipt-preview>미리보기</button>':'')+
     (receipt.duplicate?'<button type="button" data-duplicate-download>기존 문서 다운로드</button>':'');
    notice.querySelector('[data-receipt-preview]')?.addEventListener('click',()=>previewPersonnelDocument(p.id,doc.id));
    notice.querySelector('[data-duplicate-download]')?.addEventListener('click',()=>downloadPersonnelDocument(p.id,receipt.id));
   }
   for(const b of body.querySelectorAll('[data-access],[data-archive]'))b.onclick=()=>operation(async n=>{
    const doc=p.documents.find(x=>x.id===(b.dataset.access||b.dataset.archive));
    if(!doc||doc.archived&&b.dataset.access)return;
    if(doc.archived)openDocumentArchives.add(p.id);
    const attachment=b.dataset.archive&&doc.archived&&archivedEvidence?.id===doc.id?{flow,restoredId:doc.id}:null;
    const result=await post({action:'document.update',id:p.id,revision:card.revision,documentId:doc.id,employeeAccess:b.dataset.access?!doc.employeeAccess:doc.employeeAccess,archived:b.dataset.archive?!doc.archived:doc.archived});
    await refreshMeta(n,result.revision||card.revision+1,'문서 설정을 저장했습니다.',attachment);
   });
   if(search){
    const empty=body.querySelector('[data-doc-query-empty]');
    const normalize=value=>value.normalize('NFC').toLocaleLowerCase('ko-KR');
    const groups=[...(current.length?[[body.querySelector('[data-docs]'),current]]:[]),
     ...(searchArchive&&archived.length?[[body.querySelector('[data-archived-docs]'),archived]]:[])
    ].map(([container,docs])=>({container,rows:Array.from(container.children,(row,index)=>({row,name:normalize(docs[index].name)}))}));
    search.oninput=()=>{
     rememberSearch(search.value);
     const query=normalize(search.value.trim());
     let count=0;
     for(const {container,rows} of groups){
      const matches=rows.filter(item=>item.name.includes(query));
      container.replaceChildren(...matches.map(item=>item.row));
      count+=matches.length;
      if(container.hasAttribute('data-archived-docs')){
       archive.querySelector('summary').textContent='보관 문서 · '+matches.length+'건';
       archive.open=query?matches.length>0:openDocumentArchives.has(p.id);
      }
     }
     empty.hidden=!groups.length||count>0;
    };
    if(searchText)search.oninput();
   }
   if(pending){const notice=body.querySelector('[data-doc-refresh]');notice.innerHTML='<p>'+esc(pending.done)+' 문서 목록을 불러오지 못했습니다. 다시 등록하지 않고 목록만 새로 확인할 수 있습니다.</p><button type="button" data-doc-retry>문서 목록 다시 불러오기</button>';notice.querySelector('button').onclick=()=>operation(n=>refreshMeta(n,pending.revision,pending.done,pending.attachment));for(const b of body.querySelectorAll('[data-access],[data-archive]'))b.disabled=true;}
  }
  function uploadContractDocument(id,file,onStored){
   if(tab!=='employment'||card?.card.id!==id||!card.stored||!manager()||documentRefresh.has(id))return;
   return operation(n=>uploadPersonnelDocument(n,id,file,{inlineContract:true,onStored}));
  }
  function retryContractDocument(id){
   const pending=documentRefresh.get(id);
   if(!pending||tab!=='employment'||card?.card.id!==id||!manager())return;
   return operation(n=>refreshMeta(n,pending.revision,pending.done,pending.attachment));
  }
  async function uploadPersonnelDocument(n,id,file,{employeeAccess=false,flow=null,inlineContract=false,onStored}={}){
   if(!file||file.size>5*1024*1024)throw Error('5MB 이하 문서를 선택해주세요.');
   const dataUrl=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
   });
   if(!valid(n)||card?.card.id!==id||!manager())return;
   const previousIds=(card.card.documents||[]).map(doc=>doc.id);
   const result=await post({action:'document.add',id,revision:card.revision,name:file.name,dataUrl,employeeAccess});
   if(!valid(n)||card?.card.id!==id)return;
   onStored?.();
   const attachment={flow:documentFlow===flow?flow:null,inlineContract,previousIds,revision:result.revision,
    duplicateId:result.duplicate?.id,filename:file.name,bytes:file.size};
   const receipt=result.duplicate
    ?{id:result.duplicate.id,name:result.duplicate.name,duplicate:result.duplicate}
    :{name:file.name};
   documentMatches.set(id,receipt);
   const revision=result.duplicate?card.revision:result.revision||card.revision+1;
   const done=result.duplicate?'동일한 문서가 이미 등록되어 있습니다.':inlineContract?'서명본을 등록했습니다.':'문서를 등록했습니다.';
   await refreshMeta(n,revision,done,attachment);
  }
  async function refreshMeta(n,writeRevision,done,attachment=null){
   const id=card.card.id,previous=documentRefresh.get(id);
   const pending={revision:writeRevision,done,attachment,denied:!!previous?.denied};
   documentRefresh.set(id,pending);
   if(!previous)card.revision=writeRevision;
   requestCache=null;
   try{const fresh=await a.request('/personnel?id='+encodeURIComponent(id));if(!valid(n)||card.card.id!==id)return;
    if(manager()&&fresh.manager===false)throw Object.assign(Error('문서 목록을 조회할 권한이 없습니다.'),{status:403});
    // Refresh document metadata only. Keep the editable baseline/revision so a later save still detects concurrent changes.
    card.card.documents=clone(fresh.card.documents||[]);
    const docs=card.card.documents;
    let uploaded=null,pickerCandidate=null;
    if(attachment?.previousIds){
     const newDocs=docs.filter(doc=>!attachment.previousIds.includes(doc.id));
     const exactRevision=fresh.revision===attachment.revision;
     const candidates=attachment.duplicateId?docs.filter(doc=>doc.id===attachment.duplicateId):
      exactRevision&&newDocs.length===1?newDocs:newDocs.filter(doc=>doc.name===attachment.filename.trim().slice(0,160)&&doc.bytes===attachment.bytes);
     if(candidates.length===1)uploaded=candidates[0];
     if(uploaded&&!uploaded.archived&&(attachment.duplicateId||exactRevision&&newDocs.length===1))pickerCandidate=uploaded;
     if(!attachment.duplicateId)documentMatches.set(id,{name:uploaded?.name||attachment.filename,id:uploaded?.id});
    }
    const flow=attachment?.flow===documentFlow&&documentFlow?.id===id?documentFlow:null;
    let returnToEditor=false,restored=false;
    if(flow&&attachment.restoredId){
     restored=tab==='documents'&&card.card.documents.some(doc=>doc.id===attachment.restoredId&&!doc.archived);
     if(restored)card.card.staffRecords=clone(fresh.card.staffRecords||{});
    }else if(flow){
     flow.documentId=pickerCandidate?.id||'';flow.needsSelection=!pickerCandidate;
     returnToEditor=!!pickerCandidate&&tab==='documents';
    }
    list.revision=fresh.revision;documentRefresh.delete(id);
   if(restored){returnToStaffForm(flow,'');message='증빙을 복원했습니다.';}
    else if(returnToEditor)returnToStaffForm(flow,flow.documentId);
   else if(attachment?.inlineContract&&tab==='employment'){
    if(pickerCandidate){
     documentResume={id,kind:'contracts',documentId:pickerCandidate.id};
     message='서명본을 선택했습니다.';
    }else message=done+' 저장된 계약서 목록에서 파일을 선택해주세요.';
   }
    else message=done;
    render();
   }catch(e){
    if(!valid(n)||card.card.id!==id)return;
    const denied=[401,403].includes(Number(e.status||e.statusCode));
    if(denied){pending.denied=true;card.card.documents=[];}
    message=denied?'문서 목록 조회 권한을 확인해주세요.':done+' 문서 목록 조회에 실패했습니다.';
    render();
   }
  }
  function leavePeriods(body,person){
   const periods=person.leavePeriods||[],canOpen=list?.attendanceManager!==false;
   const panel=document.createElement('details');panel.className='personnel-panel';panel.open=openLeavePeriods.has(person.id);
   panel.innerHTML='<summary>장기 휴직·복귀'+(periods.length?' · '+periods.length+'건':'')+'</summary>';
   if(periods.length){
    for(const {from,to,returnOn} of periods){
     panel.insertAdjacentHTML('beforeend','<div class="personnel-bar"><span>'+esc(from+' ~ '+to+' · 복귀 '+returnOn)+'</span>'+
      (canOpen&&/^\d{4}-\d{2}-\d{2}$/.test(from)?'<button type="button" data-period-attendance="'+esc(from)+'" aria-label="'+esc(from+' 휴직 시작일의 근태 보기')+'">시작일 근태 보기</button>':'')+'</div>');
    }
   }else{
    panel.insertAdjacentHTML('beforeend','<p>등록된 장기 휴직이 없습니다.</p>'+(canOpen?'<button type="button" data-period-attendance>근태 관리 열기</button>':''));
   }
   panel.ontoggle=()=>{
    if(!panel.isConnected)return;
    if(panel.open)openLeavePeriods.add(person.id);
    else openLeavePeriods.delete(person.id);
   };
   for(const button of panel.querySelectorAll('[data-period-attendance]'))button.onclick=()=>{
    const date=button.dataset.periodAttendance;
    openLeavePeriods.add(person.id);
    openAttendance((date||today()).slice(0,7),false,date);
   };
   body.append(panel);
  }
  function summary(body){
   const {id,userId}=card.card,n=generation;
   if(!userId){showUnlinked(body,'근태·연차 기록');return;}
   const initialMonth=summaryMonths.get(userId)||today().slice(0,7),uid=encodeURIComponent(userId);
   body.innerHTML='<label>조회 월<input type="month" data-month value="'+initialMonth+'"></label><button type="button" data-summary-refresh>새로고침</button><div data-summary><section aria-label="근태" data-summary-attendance></section><section aria-label="연차" data-summary-allowance></section></div><button type="button" data-attendance>이 직원 근태 열기</button>';
   const monthInput=body.querySelector('[data-month]'),refresh=body.querySelector('[data-summary-refresh]');
   const sections=[
    {name:'근태',el:body.querySelector('[data-summary-attendance]'),path:month=>'/attendance?month='+month+'&userId='+uid,render(r,month){
     const total=r.stats?.find(x=>x.userId===userId),minutes=total?.minutes||0;
     return '<h3>'+esc(month)+' 근태</h3><p>출퇴근 기록 '+(r.items||[]).length+'건 · 근무표 '+(r.plans||[]).length+'건'+(total?' · 실제 근무 '+Math.floor(minutes/60)+'시간 '+(minutes%60)+'분':'')+'</p>';
    }},
    {name:'연차',el:body.querySelector('[data-summary-allowance]'),path:month=>'/attendance?settings=allowance&year='+month.slice(0,4)+'&userId='+uid,render(r){
     const rows=r.accounts||[];
     return '<h3>연차 부여·사용</h3>'+(rows.length?'<table><thead><tr><th>사용 기간</th><th>부여</th><th>사용</th><th>잔여</th><th>승인 대기</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.from+' ~ '+x.to)+'</td><td>'+x.total+'일</td><td>'+x.used+'일</td><td>'+x.remaining+'일</td><td>'+x.pending+'일</td></tr>').join('')+'</tbody></table>':'<p>등록된 연차 부여 내역이 없습니다.</p>');
    }}
   ];
   monthInput.onchange=()=>readSummary();
   refresh.onclick=()=>readSummary(true);
   body.querySelector('[data-attendance]').onclick=()=>openAttendance(monthInput.value);
   readSummary();
   function readSummary(force=false,only){
    const month=monthInput.value;
    if(!/^\d{4}-\d{2}$/.test(month))return;
    summaryMonths.set(userId,month);
    const entries=sections.map(section=>{
     // Attendance is monthly. The allowance endpoint is already scoped to employee and year.
     const path=section.path(month);
     let entry=summaryCache.get(path);
     if(!entry){entry={html:'',at:0,pending:null,failed:false};summaryCache.set(path,entry);}
     return {section,path,entry};
    });
    const current=(path,entry)=>valid(n)&&monthInput.isConnected&&monthInput.value===month&&card?.card.id===id&&card.card.userId===userId&&summaryCache.get(path)===entry;
    const updateRefresh=()=>{refresh.disabled=entries.some(({entry})=>entry.pending);};
    entries.forEach(({section,path,entry})=>{
     if(only&&section!==only)return;
     const shouldRead=force||!entry.failed&&(!entry.html||Date.now()-entry.at>=30000);
     if(!entry.pending&&shouldRead){
      entry.pending=Promise.resolve().then(()=>a.request(path)).then(result=>{
       entry.html=section.render(result,month);
       entry.at=Date.now();
       entry.failed=false;
      }).catch(error=>{
       if([401,403,404].includes(error.status||error.statusCode))entry.html='';
       entry.failed=true;
      }).finally(()=>{entry.pending=null;});
     }
     const paint=()=>{
      let html=entry.html;
      if(entry.pending)html+='<p role="status">'+section.name+' 최신 내용을 불러오는 중입니다…</p>';
      else if(entry.failed)html+='<p role="status">'+section.name+' 조회에 실패했습니다.'+(entry.html?' 이전 조회 결과입니다.':'')+'</p><button type="button" data-summary-retry>'+section.name+' 다시 불러오기</button>';
      const canOpenAllowance=section.name==='연차'&&entry.html&&!entry.pending&&!entry.failed&&
       (list?.attendanceManager!==false||list?.selfId===userId);
      section.el.innerHTML=html+(canOpenAllowance?'<button type="button" data-summary-open-allowance>연차 부여·잔여 열기</button>':'');
      const retry=section.el.querySelector('[data-summary-retry]');
      if(retry)retry.onclick=()=>readSummary(true,section);
      section.el.querySelector('[data-summary-open-allowance]')?.addEventListener('click',()=>{
       if(current(path,entry))openAttendance(month,false,'',true);
      });
     };
     paint();
     if(entry.pending)void entry.pending.then(()=>{if(current(path,entry)){paint();updateRefresh();}});
    });
    updateRefresh();
   }
  }
  function training(body){
   const {id,userId,name}=card.card,n=generation;
   if(!id||!userId){showUnlinked(body,'교육 이수 현황');return;}
   const key=JSON.stringify([id,userId]),entry=trainingCache.get(key)||{at:0,items:null,pending:null,failure:''};
   trainingCache.set(key,entry);

   const canReport=a.can?.('training.manage'),own=list.selfId===userId&&a.can?.('training.read');
   body.innerHTML='<div class="personnel-bar"><div data-training-filter hidden><label><input type="checkbox" data-training-incomplete> 미이수만 보기 · 기한순</label></div><button type="button" data-training-retry>새로고침</button>'+
    (canReport||own?'<button type="button" data-training-open>'+(canReport?'이 직원 교육 현황 열기':'내 교육 열기')+'</button>':'')+'</div><div data-training role="status"></div>';
   function openTraining(assignment){
    entry.refreshOnReturn=true;
    related('training',{trainingSection:'education',trainingPerson:{id:userId,name},
     ...(assignment?{trainingAssignment:assignment.id}:{})});
   }
   body.querySelector('[data-training-open]')?.addEventListener('click',()=>openTraining());
   const el=body.querySelector('[data-training]'),retry=body.querySelector('[data-training-retry]'),filter=body.querySelector('[data-training-incomplete]');
   filter.checked=!!entry.onlyIncomplete;
   const current=()=>valid(n)&&el.isConnected&&card?.card.id===id&&card.card.userId===userId&&trainingCache.get(key)===entry;

   const assignmentKey=row=>JSON.stringify([row.title,row.kind,row.due_date||'',row.completed_at||'',row.score??null]);
   function paint(){
    const {items,pending,failure,onlyIncomplete}=entry;
    const assignmentsByResult=new Map(),links=[];
    if(own&&!pending&&!failure){
     for(const assignment of entry.assignments||[]){
      const key=assignmentKey(assignment),matches=assignmentsByResult.get(key)||[];
      matches.push(assignment);assignmentsByResult.set(key,matches);
     }
    }
    const linkFor=row=>{
     const assignment=assignmentsByResult.get(assignmentKey(row))?.shift();
     if(assignment?.status!=='published'||!assignment.id)return '';
     const index=links.push(assignment)-1;
     return ' <button type="button" data-training-assignment="'+index+'" aria-label="'+esc(row.title+' · '+assignment.version+'판 교육 열기')+'">교육 열기</button>';
    };
    filter.closest('[data-training-filter]').hidden=!items?.length;
    const visible=onlyIncomplete?items?.filter(item=>!item.completed_at)
     .sort((a,b)=>(a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31')):items;
    el.innerHTML=visible?.length?'<div class="personnel-table"><table><thead><tr><th>교육·업무지침</th><th>기한</th><th>이수</th><th>점수</th></tr></thead><tbody>'+
     visible.map(x=>'<tr><td>'+esc(x.title)+linkFor(x)+'</td><td>'+esc(x.due_date||'미지정')+'</td><td>'+esc(x.completed_at?x.completed_at.slice(0,10):'미이수')+'</td><td>'+esc(x.score??'—')+'</td></tr>').join('')+
     '</tbody></table></div>':items?'<p>'+(items.length&&onlyIncomplete?'미이수 교육이 없습니다.':'배정된 교육이 없습니다.')+'</p>':'';
    el.querySelectorAll('[data-training-assignment]').forEach(button=>button.onclick=()=>{
     if(current()&&list.selfId===userId&&a.can?.('training.read'))openTraining(links[Number(button.dataset.trainingAssignment)]);
    });
    const message=pending?'교육 이수를 불러오는 중입니다…':
     failure==='denied'?'교육 이수 결과를 조회할 권한이 없습니다.':
     failure==='missing'?'이 직원의 교육 이수 정보를 찾지 못했습니다.':
     failure==='retry'?'교육 이수를 불러오지 못했습니다.'+(items?' 이전 조회 결과입니다.':''):'';
    if(message){
     const notice=document.createElement('p');notice.textContent=message;el.append(notice);
    }
    retry.disabled=!!pending;
    retry.textContent=failure==='retry'?'교육 이수 다시 불러오기':'새로고침';
   }
   function read(force=false){
    const fresh=entry.items&&Date.now()-entry.at<30000;
    if(!entry.pending&&(force||!entry.failure&&!fresh)){
     entry.refreshOnReturn=false;
     entry.assignments=null;
     const request=Promise.resolve().then(()=>a.request('/personnel?id='+encodeURIComponent(id)+'&training=1')).then(result=>{
      entry.items=result.items;entry.at=Date.now();entry.failure='';
     },error=>{
      const status=Number(error.status||error.statusCode);
      if([401,403,404].includes(status)){
       entry.items=null;entry.at=0;
       entry.failure=status===404?'missing':'denied';
      }else entry.failure='retry';
     }).finally(()=>{entry.pending=null;});
     entry.pending=request;
     if(own){
      const lookup=Promise.resolve().then(()=>a.request('/training/'));
      const links=Promise.allSettled([request,lookup]).then(([,result])=>{
       if(entry.linksPending!==links)return;
       const learning=result.status==='fulfilled'?result.value:null;
       if(!entry.failure&&learning?.actor?.userId===userId&&learning.actor.capabilities?.read){
        entry.assignments=learning.assignments?.filter(row=>row.user_id===userId);
       }
       entry.linksPending=null;
      });
      entry.linksPending=links;
     }
    }
    paint();
    if(entry.pending)void entry.pending.then(()=>{if(current())paint();});
    if(entry.linksPending)void entry.linksPending.then(()=>{if(current())paint();});
   }
   filter.onchange=()=>{entry.onlyIncomplete=filter.checked;paint();};
   retry.onclick=()=>read(true);
   read(entry.refreshOnReturn);
  }
  const taskNames={'join.contract':'입사 · 근로계약서 등록','join.profile':'입사 · 재직·근무 기준 확인','join.education':'입사 · 교육 배정·이수 확인','join.account':'입사 · 직원 계정·권한 확인','exit.handover':'퇴사 · 업무 인수인계','exit.documents':'퇴사 · 퇴사 서류 확인','exit.settlement':'퇴사 · 근태·연차·급여 정산 확인','exit.account':'퇴사 · 계정 이용 중지 확인'};
  const eventNames={'save':'인사정보 저장','link':'계정 연결 변경','document.add':'문서 등록','document.update':'문서 설정 변경','profile.save':'재직·근무 기준 변경','salary.term.save':'적용일별 급여 기준 저장','salary.term.withdraw':'급여 기준 철회','hr.change.save':'인사 변동 등록','hr.change.update':'예정 인사 변동 수정','hr.change.withdraw':'예정 인사 변동 철회','hr.change.apply':'인사 변동 반영','employment.rehire':'재입사 등록','hr.check.save':'입퇴사 확인','payroll.save':'급여 초안 저장','payroll.finalize':'명세서 확정','payroll.correct':'명세서 정정','payroll.publish':'명세서 공개 설정','payroll.paid':'급여 지급 기록','payroll.delivered':'명세서 교부 기록','payroll.redelivered':'명세서 재교부 기록','payroll.adjusted':'차액 지급·환급 기록','payroll.reconciled':'누적 실제 지급액 확인','payroll.date_corrected':'지급·교부 날짜 정정','payroll.amount_corrected':'실제 지급·환급액 정정','contract.record':'근로계약 이력 등록','contract.deliver':'근로계약 교부 기록','exit.review':'퇴직 마감 점검','staff.certificate':'사용증명서 발급 기록','payroll.preference':'다음 달 공제 계산 조건 저장'};
  function historyValue(k,v){
   if(k==='userId')return (card.members||[]).find(m=>m.id===v)?.name||(v?'이전 연결 계정':'미연결');
   if(k==='documents')return (v||[]).map(d=>d.name+' · '+(d.archived?'보관':d.employeeAccess?'관리자·본인':'관리자만')).join('\n');
   if(k==='salaryTerms')return (v||[]).map(t=>[t.effective,t.withdrawn?'철회':'',...(t.lines||[]).map(x=>x.name+' '+Number(x.amount||0).toLocaleString('ko-KR')+'원'+(x.calculation?' ('+x.calculation+')':'')),t.reason].filter(Boolean).join(' · ')).join('\n');
   if(k==='hrChanges')return (v||[]).map(x=>[x.effective,({job:'직무',position:'직책',employmentType:'고용 형태',leave:'휴직',return:'복직',retire:'퇴직'})[x.kind],x.value,x.reason,x.withdrawnAt?'철회':x.appliedAt?'반영 완료':'반영 전',x.updateReason,x.withdrawReason].filter(Boolean).join(' · ')).join('\n');
   return display(v);
  }
  const hrKindNames={job:'직무',position:'직책',employmentType:'고용 형태',leave:'휴직',return:'복직',retire:'퇴직'};
  const hrState=x=>x.withdrawnAt?'철회':x.appliedAt?'반영 완료':'반영 전';
  function hrHistoryChanges(event){
   if(!event.action?.startsWith('hr.change.'))return [];
   const before=new Map((event.before?.hrChanges||[]).map(change=>[change.id,change]));
   const after=new Map((event.after?.hrChanges||[]).map(change=>[change.id,change]));
   const changes=[];
   for(const id of new Set([...before.keys(),...after.keys()])){
    const previous=before.get(id),current=after.get(id);
    if(same(previous,current))continue;
    const rows=[
     ['적용일',previous?.effective,current?.effective],
     ['변동 항목',hrKindNames[previous?.kind],hrKindNames[current?.kind]],
     ['변경 내용',previous?.value,current?.value],
     ['처리 상태',previous&&hrState(previous),current&&hrState(current)]
    ];
    changes.push({id,created:!previous&&!!current,rows:rows.filter(([,oldValue,newValue])=>oldValue!==newValue)});
   }
   return changes;
  }
  function historyHeading(h,monthLabel=''){
   const actor=(card.members||[]).find(m=>m.id===h.actorId)?.name||'관리자';
   return [new Date(h.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),actor,monthLabel,eventNames[h.action]||'인사정보 변경'].filter(Boolean).join(' · ');
  }
  function historyTable(rows){
   return rows.length?'<table><thead><tr><th scope="col">항목</th><th scope="col">변경 전</th><th scope="col">변경 후</th></tr></thead><tbody>'+
    rows.map(([label,oldValue,newValue])=>'<tr><th scope="row">'+esc(label)+'</th><td><pre>'+esc(oldValue||'미입력')+'</pre></td><td><pre>'+esc(newValue||'미입력')+'</pre></td></tr>').join('')+
    '</tbody></table>':'';
  }
  function readStaffHistory(id,cursor){
   return a.request('/personnel?id='+encodeURIComponent(id)+'&history=1&cursor='+encodeURIComponent(cursor));
  }
  function mountHrHistory(row,change,open,onToggle){
   if(!manager()||!card.stored)return;
   const id=card.card.id,session=generation,details=document.createElement('details');
   details.dataset.hrChangeHistory='';
   details.className='personnel-panel';
   details.innerHTML='<summary>이 변동의 변경 이력</summary><p role="status" data-hr-history-status></p><div data-hr-history-items></div><button type="button" data-hr-history-more hidden>이전 이력 더 보기</button>';
   row.append(details);
   const status=details.querySelector('[data-hr-history-status]'),items=details.querySelector('[data-hr-history-items]'),more=details.querySelector('button');
   let cursor='',sequence=0,reading=false;
   const displayed=new Set(),visited=new Set();
   const current=()=>details.isConnected&&valid(session)&&manager()&&card?.card.id===id;
   async function read(){
    if(reading||!current()||!details.open)return;
    reading=true;more.disabled=true;status.textContent='이 인사 변동의 변경 이력을 확인하고 있습니다…';
    const ticket=++sequence,isCurrent=()=>current()&&details.open&&ticket===sequence;
    try{
     const page=[];
     do{
      const result=await readStaffHistory(id,cursor);
      if(!isCurrent())return;
      if(result.next&&(result.next===cursor||visited.has(result.next)))throw Error();
      for(const event of result.items){
       const target=hrHistoryChanges(event).find(item=>item.id===change.id);
       if(!target||displayed.has(event.key))continue;
       displayed.add(event.key);page.push([event,target]);
      }
      const beforeCreation=change.at&&result.next&&result.next.split('|')[0]<change.at;
      visited.add(cursor);
      cursor=page.some(([,entry])=>entry.created)||beforeCreation?'':result.next||'';
     }while(!page.length&&cursor);
     page.sort(([a],[b])=>b.at.localeCompare(a.at));
     for(const [event,target] of page)items.insertAdjacentHTML('beforeend',
      '<article class="personnel-panel" data-hr-history-entry><strong>'+esc(historyHeading(event))+'</strong>'+
      (event.reason?'<p>처리 사유 · '+esc(event.reason)+'</p>':'')+historyTable(target.rows)+'</article>');
     status.textContent=displayed.size?'':'표시할 변경 이력이 없습니다.';
     more.hidden=!cursor;more.textContent='이전 이력 더 보기';
    }catch(error){
     if(!isCurrent())return;
     if([401,403,404].includes(Number(error.status||error.statusCode))){
      displayed.clear();visited.clear();items.replaceChildren();cursor='';
      status.textContent='이 인사 변동의 변경 이력을 조회할 권한을 확인해주세요.';
     }else{
      status.textContent='변경 이력을 불러오지 못했습니다.';
     }
     more.hidden=false;more.textContent='이력 조회 다시 시도';
    }finally{if(ticket===sequence){reading=false;more.disabled=false;}}
   }
   more.onclick=()=>void read();
   details.open=open;
   details.ontoggle=()=>{
    if(!current())return;
    onToggle(details.open);
    if(details.open){void read();return;}
    sequence++;reading=false;cursor='';displayed.clear();visited.clear();items.replaceChildren();more.hidden=true;status.textContent='';
   };
  }
  function historyEntry(h){
   const pay=h.action?.startsWith('payroll.'),target=h.action==='payroll.preference'?(h.effectiveMonth||h.month):h.month,month=pay&&/^\d{4}-(0[1-9]|1[0-2])$/.test(target)?target:'',monthLabel=month?Number(month.slice(0,4))+'년 '+Number(month.slice(5))+'월 급여':'';
   const heading=historyHeading(h,monthLabel);
   const rows=[],before=h.before||{},after=h.after||{},changes=hrHistoryChanges(h);
   if(!pay){
    if(h.action!=='hr.check.save')for(const [k,l] of [...Object.entries(labels),['userId','연결 계정'],['documents','문서'],['salaryTerms','적용일별 급여'],['hrChanges','인사 변동']])if(!same(before[k],after[k])&&!(k==='hrChanges'&&changes.length))rows.push([l,historyValue(k,before[k]),historyValue(k,after[k])]);
    for(const {rows:fields} of changes)rows.push(...fields);
    const from=before.hrChecklist||{},to=after.hrChecklist||{},format=x=>(x?.done?'완료':'미완료')+(x?.note?' · '+x.note:'');
    for(const [key,name] of Object.entries(taskNames))if(format(from[key])!==format(to[key]))rows.push([name,format(from[key]),format(to[key])]);
   }
   return '<details class="personnel-panel"><summary>'+esc(heading)+'</summary>'+(h.reason?'<p>'+esc(h.reason)+'</p>':'')+historyTable(rows)+(month?'<button type="button" data-history-pay="'+esc(month)+'" aria-expanded="false">'+esc(monthLabel)+' 저장 자료 열기</button>':!rows.length&&!h.reason?'<p>별도로 기록된 변경 내용이 없습니다.</p>':'')+'</details>';
  }
  function historyPosition(panel){
   const scrolls=[];
   for(let el=panel.parentElement;el&&el!==document.scrollingElement;el=el.parentElement){
    if(/auto|scroll/.test(getComputedStyle(el).overflowY))scrolls.push([el,el.scrollTop]);
   }
   return {scrolls,y:g.scrollY};
  }
  function restoreHistoryPosition(position){
   if(!position)return;
   for(const [el,top] of position.scrolls)if(el.isConnected)el.scrollTop=top;
   if(g.scrollY!==position.y)g.scrollTo(g.scrollX,position.y);
  }
  function history(body){
   if(!manager()){historyView=null;body.textContent='관리자만 변경 이력을 확인할 수 있습니다.';return;}
   const id=card.card.id,n=generation;
   if(!id){body.textContent='저장한 이후의 변경 이력이 표시됩니다.';return;}
   if(historyView?.id===id){
    body.append(historyView.panel);
    restoreHistoryPosition(historyView.position);
    historyView.refreshSavedPayroll();
    if(historyView.loaded&&!historyView.retry)void historyView.read(true);
    return;
   }
   const panel=document.createElement('div'),view={id,panel,entries:new Map(),cursor:'',position:null,reading:false,loaded:false,retry:false};
   historyView=view;
   panel.innerHTML='<p role="status" data-history-status></p><div data-history></div><button type="button" data-history-more>변경 이력 불러오기</button>';
   body.append(panel);
   const feed=panel.querySelector('[data-history]'),more=panel.querySelector('[data-history-more]'),status=panel.querySelector('[data-history-status]');
   const current=()=>valid(n)&&manager()&&historyView===view&&card?.card.id===id;
   let savedPayrollView=null;
   view.refreshSavedPayroll=()=>{if(savedPayrollView)void savedPayrollView.read();};
   function showSavedPayroll(trigger){
    const previous=savedPayrollView;
    if(previous){
     previous.trigger.setAttribute('aria-expanded','false');
     previous.panel.remove();
     savedPayrollView=null;
     if(previous.trigger===trigger)return;
    }
    const month=trigger.dataset.historyPay,section=document.createElement('section');
    section.className='personnel-panel';
    section.dataset.historyPayroll='';
    section.innerHTML='<p role="status"></p><div data-history-pay-result></div><button type="button" data-history-pay-retry hidden>급여 자료 다시 조회</button>';
    const result={trigger,panel:section},status=section.querySelector('[role=status]'),content=section.querySelector('[data-history-pay-result]'),retry=section.querySelector('[data-history-pay-retry]');
    savedPayrollView=result;
    trigger.setAttribute('aria-expanded','true');
    trigger.after(section);
    let sequence=0;
    async function read(){
     const query=++sequence;
     const isCurrent=()=>current()&&savedPayrollView===result&&section.isConnected&&query===sequence;
     retry.hidden=true;
     content.hidden=true;
     status.textContent='저장된 급여 자료를 불러오는 중입니다.';
     try{
      const {html,message}=await extra.readSavedPayroll(id,month);
      if(!isCurrent())return;
      content.innerHTML=html;
      content.hidden=!html;
      status.textContent=message;
     }catch(e){
      if(!isCurrent())return;
      const code=Number(e.status||e.statusCode),denied=[401,403].includes(code),transient=!code||code===408||code===429||code>=500;
      if(!transient)content.replaceChildren();
      const previous=transient&&content.hasChildNodes();
      content.hidden=!previous;
      status.textContent=(denied?'급여 자료 조회 권한을 확인해주세요.':'급여 자료를 불러오지 못했습니다.')+
       (previous?' '+month+'의 이전 조회 결과를 읽기 전용으로 표시합니다.':'');
      retry.hidden=denied;
     }
    }
    result.read=read;
    retry.onclick=()=>void read();
    void read();
   }
   function merge(items){
    const template=document.createElement('template');
    for(const item of items){
     if(view.entries.has(item.key))continue;
     template.innerHTML=historyEntry(item);
     const node=template.content.firstElementChild;
     for(const pay of node.querySelectorAll('[data-history-pay]'))pay.onclick=()=>{
      if(busy||!extra?.readSavedPayroll||extra.busy()||!current())return;
      showSavedPayroll(pay);
     };
     view.entries.set(item.key,{at:item.at,node});
    }
    let next=feed.firstElementChild;
    for(const {node} of [...view.entries.values()].sort((a,b)=>b.at.localeCompare(a.at))){
     if(next===node)next=next.nextElementSibling;
     else feed.insertBefore(node,next);
    }
   }
   async function read(latest=false){
    if(view.reading||!current())return;
    view.reading=true;more.disabled=true;status.textContent=view.entries.size?'':'이 직원의 변경 이력을 찾고 있습니다…';
    try{
     let r,cursor=latest?'':view.cursor;
     do{
      r=await readStaffHistory(id,cursor);
      if(!current())return;
      if(r.next&&r.next===cursor)throw Error('이전 변경 이력에 접근하지 못했습니다. 다시 시도해주세요.');
      cursor=r.next;
      if(!latest)view.cursor=cursor;
     }while(!r.items.length&&cursor&&(!latest||!view.entries.size));
     if(latest&&(!view.entries.size||cursor&&!r.items.some(item=>view.entries.has(item.key))))view.cursor=cursor;
     merge(r.items);
     view.loaded=true;view.retry=false;
     status.textContent=view.entries.size?'':'변경 이력이 없습니다.';
     more.hidden=!view.cursor;more.textContent='이전 변경 이력 더 불러오기';
    }catch(e){
     if(!current())return;
     if([401,403].includes(e.status||e.statusCode)){
      view.entries.clear();feed.replaceChildren();savedPayrollView=null;view.cursor='';more.hidden=true;
      status.textContent='변경 이력을 조회할 권한을 확인해주세요.';return;
     }
     view.retry=true;view.retryLatest=latest;
     status.textContent='변경 이력을 불러오지 못했습니다.';
     more.hidden=false;more.textContent='이력 조회 다시 시도';
    }finally{view.reading=false;more.disabled=false;}
   }
   view.read=read;
   more.onclick=()=>void read(view.retry&&view.retryLatest);
   void read();
  }
  function printCard(){if(!card?.card.id||busy)return;const p=card.card,f=document.createElement('iframe');f.title='직원 인사카드 인쇄';f.style.cssText='position:fixed;width:1px;height:1px;left:-10000px';document.body.append(f);const rows=Object.entries(labels).filter(([k])=>k!=='managerNote'&&k!=='profile'&&k!=='qualifications'&&k!=='salaries');f.contentDocument.open();f.contentDocument.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>직원 인사카드</title><style>body{font:12pt sans-serif;color:#173d43}h1{font-size:22pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #a8bdbd;padding:9px;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}th{width:25%;background:#eef5f4}tr{break-inside:avoid}@page{size:A4;margin:18mm}</style></head><body><h1>직원 인사카드</h1><p>'+esc(a.clinicName?.()||'')+' · '+esc(today())+' · 저장된 정보 기준</p><table>'+rows.map(([k,l])=>'<tr><th>'+esc(l)+'</th><td>'+esc(display(k==='sex'?({male:'남',female:'여',unspecified:'미기재'}[p[k]]||''):p[k]))+'</td></tr>').join('')+[['입사일',p.profile?.joined],['퇴사일',p.profile?.left],['주당 계약시간',p.profile?.weeklyHours?p.profile.weeklyHours+'시간':'미등록'],['자격·면허',display(p.qualifications)]].map(([l,v])=>'<tr><th>'+esc(l)+'</th><td>'+esc(v||'미입력')+'</td></tr>').join('')+'</table></body></html>');f.contentDocument.close();const clear=()=>f.remove();f.contentWindow.onafterprint=clear;setTimeout(()=>{if(f.isConnected){f.contentWindow.focus();f.contentWindow.print();setTimeout(clear,60000);}},150);}
  const unload=e=>{if(dirty()||busy||extra?.busy()){e.preventDefault();e.returnValue='';}};g.addEventListener('beforeunload',unload);
  return {open,leave,dispose(){clearContractWriter();resetPayCompare();extra?.reset();essentials?.reset();disposed=true;generation++;cancelRosterRead();ledgerReturn=rosterDeadlineReturn=payrollWorkOrigin=null;historyView=documentFlow=documentResume=checklistReturn=null;closeDocumentPreview?.();for(const d of dialogs)d.remove();dialogs.clear();deadlineReads.clear();cardReads.clear();documentChoices.clear();documentQueries.clear();documentPickerQueries.clear();documentMatches.clear();openDocumentArchives.clear();openLeavePeriods.clear();documentRefresh.clear();summaryMonths.clear();summaryCache.clear();trainingCache.clear();staffDrafts.clear();card=draft=baseline=list=null;g.removeEventListener('beforeunload',unload);root.replaceChildren();}};
 }
 g.ClinicPersonnel={mount};
})(window);
