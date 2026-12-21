async function carestepConsentEducation(){
  if(!saasPermission('materials.read',true))throw Error('교육자료 조회 권한이 필요합니다.');
  const scope=[saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id].join(':');
  const items=new Map(templates.filter(t=>t.status==='live'&&!t._studioCentral).map(t=>[t.id,t]));
  if(saasHasFeature('centralContent')){
   const r=await saasRequest('/saas/content/published',{method:'GET'});
   if(scope!==[saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id].join(':'))throw Error('병원 또는 계정이 변경되었습니다.');
   for(const d of r.documents||[])if(d.workflowStatus==='published'&&d.vetReviewed&&d.template?.id)items.set(d.template.id,{...d.template,species:d.meta?.species||d.journey?.species||d.template.species||''});
  }
  return {items:Array.from(items.values()).map(t=>({id:t.id,title:t.title,short:t.short,category:t.category,species:templateSpeciesLabel(t),description:t.description,sections:t.sections,redFlags:t.redFlags}))};
}
const carestepConsentScope=()=>JSON.stringify([saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id,saasMe?.role,saasMe?.permissions]);
// Page-memory only; isolate hospital, user, session and permissions. Never cache detail approval checks.
let carestepConsentCatalog=null;
async function carestepConsentSources({force=false}={}){
 if(!saasPermission('materials.read',true)){carestepConsentCatalog=null;throw Error('동의서 설명 조회 권한이 필요합니다.');}
 const scope=carestepConsentScope();
 if(carestepConsentCatalog?.scope!==scope)carestepConsentCatalog=null;
 let entry=carestepConsentCatalog;
 if(!entry||(!entry.pending&&(force||Date.now()-entry.at>=300000))){
  entry={scope,at:entry?.at||0,pending:null,value:entry?.value||null};carestepConsentCatalog=entry;
  entry.pending=(async()=>{try{const r=await saasRequest('/saas/practice/consent-explanations?view=catalog');if(scope!==carestepConsentScope())throw Error('병원 또는 계정이 변경되었습니다. 다시 찾아주세요.');entry.value={items:(r.items||[]).filter(x=>x.status==='published'&&x.sourceCurrent!==false&&!x.exclusion?.active).map(x=>({...x,sourceKind:'prepared'})),warnings:[]};entry.at=Date.now();return entry.value;}catch(e){if(carestepConsentCatalog===entry)carestepConsentCatalog=null;throw e;}finally{entry.pending=null;}})();
 }
 // A warm catalogue remains searchable during revalidation. Detail approval is always checked on selection.
 if(!force&&entry.value&&entry.pending){void entry.pending.catch(()=>{});return structuredClone(entry.value);}
 const value=entry.pending?await entry.pending:entry.value;
 if(scope!==carestepConsentScope()||!saasPermission('materials.read',true))throw Error('병원 또는 계정이 변경되었습니다. 다시 찾아주세요.');
 return structuredClone(value);
}
function carestepPreloadConsentSources(){void carestepConsentSources().catch(()=>{});}
async function carestepConsentSourceDocument(source){
 if(!saasPermission('materials.read',true)||source.sourceKind!=='prepared')throw Error('승인된 동의서 설명을 선택해주세요.');
 const scope=carestepConsentScope();let r;try{r=await saasRequest('/saas/practice/consent-explanations/'+encodeURIComponent(source.id),{freshRead:true});}catch(e){if(scope===carestepConsentScope())carestepConsentCatalog=null;throw e;}
 if(scope!==carestepConsentScope())throw Error('병원 또는 계정이 변경되었습니다.');
 const d=r.document,v=d?.variants?.find(x=>x.id===source.variantId);
 if(!v||v.exclusion?.active||d.status!=='published'||d.sourceCurrent===false){carestepConsentCatalog=null;throw Object.assign(Error('현재 공개된 설명을 확인하지 못했습니다. 승인 목록을 새로고침해주세요.'),{code:'CONSENT_SOURCE_UNAVAILABLE'});}
 return {...source,...v,id:d.id,variantId:v.id,disease:d.disease,species:d.species,revision:d.revision,reviewedBy:d.reviewedBy,reviewedAt:d.reviewedAt,sourceKind:'prepared'};
}
window.CarestepPractice=PracticeTools.mount(document.getElementById('practiceRoot'),{
 hospital:()=>({name:hospital.name||saasMe?.clinic?.name||'',logo:hospital.logo||'',address:hospital.address||'',phone:hospital.phone||'',director:hospital.director||''}),
 request:(path,options)=>saasRequest('/saas'+path,options),
 ready:()=>saasMode==='auth'&&!!saasMe,
 proWorkflow:saasProWorkflow,
 identity:()=>[saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id,JSON.stringify(saasMe?.permissions||{}),saasMe?.role].join(':'),
 preferencesIdentity:()=>[saasMe?.clinic?.id,saasMe?.user?.id].join(':'),
 preloadConsentSources:carestepPreloadConsentSources,consentEducation:carestepConsentEducation,consentSources:carestepConsentSources,consentSourceDocument:carestepConsentSourceDocument,
 can:key=>saasPermission(key,true),clinicalManage:()=>saasPermission('records.edit',true),medical:()=>saasPermission('clinical.approve',false),access:(tab,action)=>window.ClinicSettings?.access(tab,action)||{allowed:true},education:async id=>{go('training');await window.CarestepTraining.open();if(id)await window.CarestepTraining.openVersion(id);},materials:p=>{const current=window.crmMaterialContext?.();if(p?.id&&current?.patientId!==p.id){go('patients');toast('퇴원 자료를 작성할 환자를 선택해주세요: '+p.name);return;}go('library');},navigation:()=>window.ClinicNavigation?.changed(),navigate:(view,options)=>{if(view==='sop'){go('training',{trainingSection:'sop'});}else go(view,options);},clinicName:()=>saasMe?.clinic?.name||'우리 병원',
 patient:()=>{const x=window.crmMaterialContext?.();return x?.patientId?{id:x.patientId,name:x.patient?.name||'',guardianName:x.guardian?.name||'',species:x.patient?.species||''}:null;}
});
if(document.getElementById('practice').classList.contains('active-view'))window.CarestepPractice.open();

window.CarestepTodayDocuments=window.ClinicTodayDocuments.mount(document.getElementById('todayDocumentsRoot'),{
 ready:()=>saasMode==='auth'&&!!saasMe,
 identity:()=>[saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id,JSON.stringify(saasMe?.permissions||{}),saasMe?.role].join(':'),
 request:(path,options)=>saasRequest(path,options),
 allowed:kind=>kind==='consents'?saasPermission('records.read',true):(window.ClinicSettings?.access('healthcheck','read').allowed??(saasPermission('records.read',true)&&saasPermission('patients.read',true)&&saasPermission('materials.read',true))),
 editable:kind=>kind==='consents'?saasPermission('records.edit',true):(window.ClinicSettings?.access('healthcheck','edit').allowed??saasPermission('records.edit',true)),
 open:(kind,id)=>go('practice',{practiceTab:kind,practiceDocument:{kind,id}})
});
const todayChecklistRoot=document.getElementById('practiceTodayRoot');
let todayChecklistScope='',todayChecklistRead=null,todayChecklistBody=null;
function checklistScope(){return saasMode==='auth'&&saasMe&&saasPermission('operations.read',true)?clinicRequestScope():'';}
function clearTodayChecklist(){
 todayChecklistRead?.abort();todayChecklistRead=null;todayChecklistScope='';todayChecklistBody=null;
 if(todayChecklistRoot){todayChecklistRoot.replaceChildren();todayChecklistRoot.hidden=true;todayChecklistRoot.removeAttribute('aria-busy');}
}
window.clearTodayChecklist=clearTodayChecklist;
window.addEventListener('r61-auth-ready',()=>{if(todayChecklistScope!==checklistScope())clearTodayChecklist();});
function checklistStatus(text,retry=false){
 let status=todayChecklistRoot.querySelector('[data-today-checklist-status]');
 if(!status){status=document.createElement('p');status.setAttribute('role','status');status.dataset.todayChecklistStatus='';todayChecklistRoot.append(status);}
 status.textContent=text;status.hidden=!text;
 if(retry){const button=document.createElement('button');button.type='button';button.textContent='다시 확인';button.onclick=()=>loadTodayChecklist(true);status.append(' ',button);}
}
function drawTodayChecklist(runs,scope){
 const open=runs.filter(run=>run.status!=='done'),held=open.filter(run=>run.status==='held').length;
 const active=document.activeElement,focused=todayChecklistBody?.contains(active),activeId=active?.dataset.todayRun;
 const card=document.createElement('section'),heading=document.createElement('div'),title=document.createElement('h3'),summary=document.createElement('p');
 card.className='pt-card';card.classList.toggle('cs-today-empty',!open.length);heading.className='pt-today-summary';
 title.textContent='업무 체크리스트';summary.textContent=open.length?'미완료 '+open.length+'건'+(held?' · 보류 '+held+'건':''):'남은 업무 없음';
 const openChecklist=document.createElement('button');openChecklist.type='button';openChecklist.textContent=open.length?'업무 열기':'체크리스트 열기';
 const openRun=(id,date)=>{if(checklistScope()===scope)window.CarestepPractice.operations(id,date);};
 openChecklist.onclick=()=>openRun();heading.append(title,summary,openChecklist);card.append(heading);
 for(const row of open.slice(0,5)){
  const button=document.createElement('button'),copy=document.createElement('span'),label=document.createElement('b'),meta=document.createElement('small'),action=document.createElement('span');
  button.type='button';button.className='pt-today-run';button.dataset.todayRun=row.id;label.textContent=row.body.title;
  meta.textContent=row.work_date+' · '+(row.assignee_name||'담당자 확인')+(row.body.dueTime?' · 마감 '+row.body.dueTime:'');
  action.textContent=row.status==='held'?'보류 · 열기':'업무 열기';copy.append(label,meta);button.append(copy,action);
  button.onclick=()=>openRun(row.id,row.work_date);card.append(button);
 }
 if(todayChecklistBody)todayChecklistBody.replaceWith(card);else todayChecklistRoot.prepend(card);
 todayChecklistBody=card;
 if(focused)([...card.querySelectorAll('[data-today-run]')].find(button=>button.dataset.todayRun===activeId)||openChecklist).focus({preventScroll:true});
}
async function loadTodayChecklist(force=false){
 const scope=checklistScope();if(!todayChecklistRoot||!scope){clearTodayChecklist();return;}
 if(todayChecklistScope!==scope){clearTodayChecklist();todayChecklistScope=scope;}
 if(todayChecklistRead&&!force)return;
 todayChecklistRead?.abort();const read=new AbortController();todayChecklistRead=read;
 const current=()=>todayChecklistRead===read&&checklistScope()===scope;
 todayChecklistRoot.hidden=false;todayChecklistRoot.className='pt';todayChecklistRoot.setAttribute('aria-busy','true');
 checklistStatus(todayChecklistBody?'최신 업무 확인 중 · 이전 조회 내용을 표시합니다.':'오늘·지난 미완료 업무를 확인하는 중…');
 try{
  const result=await saasRequest('/saas/operations/',{signal:read.signal});
  if(!current())return;
  if(!Array.isArray(result.runs))throw Error('업무 조회 결과 확인 필요');
  drawTodayChecklist(result.runs,scope);checklistStatus('');
 }catch(error){
  if(!current())return;
  if([401,403].includes(Number(error.status||error.statusCode))){todayChecklistBody?.remove();todayChecklistBody=null;}
  checklistStatus(todayChecklistBody?'최신 업무를 확인하지 못했습니다. 이전 조회 내용을 표시합니다.':'업무 체크리스트를 불러오지 못했습니다.',true);
 }finally{if(todayChecklistRead===read){todayChecklistRead=null;todayChecklistRoot.removeAttribute('aria-busy');if(checklistScope()!==scope)clearTodayChecklist();}}
}
window.carestepPracticeToday=function(){
 void window.CarestepTodayDocuments?.refresh({ifStale:true});
 void window.CarestepTodayWard?.refresh({ifStale:true});
 void window.CarestepTodayPurchases?.refresh();
 return loadTodayChecklist();
};
document.getElementById('refreshWorkFirst')?.addEventListener('click',()=>void loadTodayChecklist(true));
if(document.getElementById('dashboard').classList.contains('active-view'))void window.carestepPracticeToday();

window.ClinicConnections?.config({
 ready:()=>saasMode==='auth'&&!!saasMe,
 identity:()=>[saasMe?.clinic?.id,saasMe?.user?.id,saasSessionMeta?.id,JSON.stringify(saasMe?.permissions||{}),saasMe?.role].join(':'),
 request:(path,options)=>saasRequest('/saas'+path,options),can:key=>saasPermission(key,true),access:(key,action)=>window.ClinicSettings?.access(key,action)||{allowed:true},
 canApproveMaterials:()=>saasPermission('materials.edit',['owner','admin'].includes(saasMe?.role)),
 navigate:(target,c,id)=>window.CarestepPractice.connection(target,c,id),notice:message=>toast(message),materials:(c,step)=>window.crmClinicalMaterials(c,step)
});

document.getElementById('refreshWorkFirst')?.addEventListener('click',()=>void window.CarestepTodayDocuments?.refresh());

// Resume only visible dashboard summaries; each loader coalesces and throttles stale reads.
function carestepRefreshVisibleToday(){
 if(document.hidden||saasMode!=='auth'||!saasMe||!document.getElementById('dashboard')?.classList.contains('active-view'))return;
 void window.CarestepTodayDocuments?.refresh({ifStale:true});
 void window.CarestepTodayWard?.refresh({ifStale:true});
}
window.addEventListener('focus',carestepRefreshVisibleToday);
document.addEventListener('visibilitychange',carestepRefreshVisibleToday);
window.setInterval(carestepRefreshVisibleToday,30000);
