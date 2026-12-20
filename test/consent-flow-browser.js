/* Synthetic documents only. This fixture never accesses a real API or signs a real consent. */
function consentFixture(){
 let view,docs=[],reader=false,fail=false,pageFail=false,delay=0,scope='clinic-a:user-a',educationFail=false,educationLong=false,autoMode='normal',prefsFail=false,prefsSaveDisconnect=false,signSaveDisconnect=false,consentReadFail=false,preferencesDelay=0;const calls=[],prefsByClinic=new Map();
 const future=()=>new Date(Date.now()+86400000*2+32400000).toISOString().slice(0,16);
 const complete=()=>({kind:'surgery',title:'합성 수술',generalAnesthesia:true,patientName:'합성 환자',patientId:'',species:'개',sex:'수컷',chartNumber:'SYN001',guardianName:'합성 보호자',guardianPhone:'01000000000',guardianAddress:'합성 주소',relationship:'소유자',doctorName:'합성 수의사',licenseNumber:'TEST123',hospitalName:'합성 병원',hospitalPhone:'0310000000',hospitalAddress:'합성 병원주소',diagnosis:'합성 진단',necessity:'합성 필요성',method:'합성 방법',risks:'합성 위험',precautions:'합성 주의',cost:'합성 비용',plannedAt:future()});
 const make=(id,body={},status='draft')=>({id,status,revision:1,hash:'hash-'+id,updatedAt:'2026-11-18T00:00:00Z',body:{...complete(),...body}});
 const summary=d=>({id:d.id,deleted:!!d.deleted,kind:d.body.kind,status:d.status,revision:d.revision,updatedAt:d.updatedAt,patientName:d.body.patientName,guardianName:d.body.guardianName,title:d.body.title});
 const autoProtocol=()=>({id:'auto-protocol',variantId:'1',sourceKind:'prepared',sourceContentId:'auto-guide',title:'합성 질환 수술 설명',procedure:autoMode==='same-name'?'합성 질환 수술':'합성 교정술',kind:autoMode==='operations'?'admission':'surgery',disease:'합성 질환',species:'dog',status:'published',revision:autoMode==='changed-risk'?3:2,reviewedBy:'합성 검토자',fields:{diagnosis:{text:'합성 질환'},necessity:{text:'합성 적용 조건'},method:{text:['over-limit','multi-limit'].includes(autoMode)?'가'.repeat(6100):autoMode==='long'?'가'.repeat(2500):'자동 방법'},risks:{text:autoMode==='multi-limit'?'나'.repeat(6200):autoMode==='anesthesia'?'전신마취 위험을 설명합니다.':autoMode==='changed-risk'?'수정 승인한 가상 위험':'자동 위험'},precautions:{text:'자동 재검'}},patientChecks:autoMode==='operations'?['실제 환자별 재진일','병원 운영 · 응급·야간 연락']:autoMode==='long'?Array.from({length:12},(_,i)=>i+'나'.repeat(298)):['환자별 진료 범위 확인']});
 const pickerSources=()=>{
  const base=autoProtocol(),row=(id,kind,species,procedure)=>({...base,id,variantId:id,sourceContentId:id,kind,species,procedure,title:procedure+' 승인 원문'});
  return [base,row('cat','surgery','cat','합성 고양이 교정술'),row('unknown','surgery','','합성 미지정 교정술'),row('common','surgery','both','합성 공통 교정술'),row('detail','surgery','dog','합성 상태 확인'),row('tail','surgery','dog','합성 절개술'),row('discharge','discharge','dog','합성 퇴원 안내'),row('admission','admission','dog','합성 입원 계획')];
 };
 const adapter={consentSources:async()=>{await new Promise(r=>setTimeout(r,delay||5));if(autoMode==='fail')throw Error('합성 자료 실패');return {items:autoMode.startsWith('source-picker')?pickerSources():autoMode==='none'?[]:autoMode==='ambiguous'?[autoProtocol(),{...autoProtocol(),id:'another',sourceContentId:'different',variantId:'2',disease:'합성 질환',title:'합성 질환 다른 수술 설명'}]:[autoProtocol()],warnings:[]};},consentSourceDocument:async source=>{await new Promise(r=>setTimeout(r,delay||5));if(autoMode==='detail-fail')throw Error('공개 자료 조회 실패');if(autoMode==='unpublished')throw Object.assign(Error('공개 중단'),{code:'CONSENT_SOURCE_UNAVAILABLE'});if(autoMode.startsWith('source-picker')&&source.kind==='admission')return {...source,revision:autoMode.endsWith('updated')?3:2,fields:{method:{text:(autoMode.endsWith('updated')?'최신 ':'')+'가상 입원 원문'+(autoMode.endsWith('long-preview')?'\n'+Array.from({length:25},(_,i)=>'가상 설명 '+i+' · 여러 줄의 원문을 확인합니다.').join('\n'):'')}},patientChecks:[]};return autoMode.startsWith('source-picker')?source:{...source,...autoProtocol()};},consentEducation:async()=>{await new Promise(r=>setTimeout(r,5));if(educationFail)throw Error('합성 교육자료 조회 실패');return {items:[{id:'source',title:'합성 수술 안내',species:'강아지',category:'수술',description:'일반 자료 개요',sections:[...(educationLong?[['치료 목적',['긴'.repeat(2001)]]]:[]),['수술 방법',['합성 수술 과정']],['퇴원 후 관리',['합성 가정 관리']]],redFlags:['합성 연락 증상']}]};},identity:()=>scope+(reader?':reader':''),preferencesIdentity:()=>scope,ready:()=>true,can:()=>!reader,hospital:()=>({name:'합성 병원',phone:'0310000000',address:'합성 병원주소'}),request:async(path,o={})=>{
  const b=o.body?JSON.parse(o.body):null;
  calls.push({path,method:o.method||'GET',body:b});
  const slowPrefs=preferencesDelay&&path.endsWith('/consents/preferences')&&(o.method||'GET')==='GET';
  const capturedPrefs=slowPrefs?structuredClone(prefsByClinic.get(scope.split(':')[0])||{revision:0,doctors:[],templates:[]}):null;
  await new Promise(resolve=>setTimeout(resolve,slowPrefs?preferencesDelay:delay||5));
  if(path.endsWith('/consents/preferences')){if(prefsFail&&o.method!=='POST')throw Error('합성 설정 조회 실패');const key=scope.split(':')[0],old=prefsByClinic.get(key)||{revision:0,doctors:[],templates:[],canManage:!reader};if(o.method==='POST'){if(fail)throw Error('합성 저장 실패');if(b.revision!==old.revision)throw Error('서식 버전 충돌');const next={...structuredClone(b),revision:b.revision+1,canManage:!reader,templateSpeciesEnabled:true,operationsEnabled:true};prefsByClinic.set(key,next);if(prefsSaveDisconnect){prefsSaveDisconnect=false;throw Error('합성 저장 응답 끊김');}return next;}return structuredClone({...capturedPrefs||old,canManage:!reader,templateSpeciesEnabled:true,operationsEnabled:true});}
  if(path.startsWith('/patient-directory?'))return {patients:[{id:'synthetic',name:'검색 환자',species:'cat',sex:'female',chartNumber:'SYN002',guardianName:'검색 보호자',guardianPhone:'01000000001'}]};
  if(path.includes('/consents?')){const q=new URLSearchParams(path.split('?')[1]),offset=Number(q.get('before')||0);if(pageFail)throw Object.assign(Error('합성 조회 실패'),{status:typeof pageFail==='number'?pageFail:503});const selected=docs.filter(d=>(q.get('status')==='deleted'?d.deleted:!d.deleted&&(!q.get('status')||d.status===q.get('status')))&&(!q.get('q')||[d.body.patientName,d.body.guardianName,d.body.title,d.body.chartNumber].join(' ').includes(q.get('q')))&&(!q.get('kind')||d.body.kind===q.get('kind'))&&(!q.get('from')||d.updatedAt.slice(0,10)>=q.get('from'))&&(!q.get('to')||d.updatedAt.slice(0,10)<=q.get('to'))),items=selected.slice(offset,offset+2);return {items:items.map(summary),next:offset+2<selected.length?String(offset+2):''};}
  const bits=path.split('/consents')[1].split('/').filter(Boolean),id=bits[0],action=bits[1];
  if((o.method||'GET')==='GET'){if(consentReadFail)throw Error('합성 동의서 조회 실패');const d=docs.find(d=>d.id===id);if(!d)throw Error('없음');return {document:structuredClone(d)};}
  if(fail)throw Error('합성 저장 실패');
  if(action==='delete'||action==='restore'){const d=docs.find(x=>x.id===id);if(d.status!=='draft'||d.revision!==b.revision)throw Error('삭제 불가');d.deleted=action==='delete';d.revision++;return {document:structuredClone(d)};}
  if(action==='void'){
   const d=docs.find(record=>record.id===id);
   if(reader||d.status!=='signed'||d.deleted||d.revision!==b.revision||!b.reason?.trim())throw Error('서명 원본과 사유를 확인해주세요.');
   Object.assign(d,{status:'void',revision:d.revision+1,voidReason:b.reason,voidAt:'2026-11-18T04:00:00Z'});
   return {document:structuredClone(d)};
  }
  if(action==='sign'){const d=docs.find(d=>d.id===id);if(d.body.patientReviewFields?.length)throw Error('환자 변경 후 재확인 필요');if(d.status!=='draft'||b.revision!==d.revision||d.hash!==b.hash)throw Object.assign(Error('버전 충돌'),{status:409});const store=lines=>lines.map(line=>line.map(point=>point.map(value=>Math.round(value*10000)/10000)));d.body.signatures={doctor:store(b.doctorSignature),guardian:store(b.guardianSignature)};d.status='signed';d.signedAt=new Date().toISOString();d.revision++;if(signSaveDisconnect){signSaveDisconnect=false;throw Error('합성 서명 저장 응답 끊김');}return {document:structuredClone(d)};}
  const old=docs.find(d=>d.id===id),d=make(id||'new-'+docs.length,b.body);d.revision=old?old.revision+1:1;if(old)docs[docs.indexOf(old)]=d;else docs.unshift(d);return {document:structuredClone(d)};
 }};
 window.confirm=()=>true;
 async function reset(options={}){view?.dispose();reader=!!options.reader;scope=options.scope||'clinic-a:user-a';fail=false;prefsFail=false;prefsSaveDisconnect=false;signSaveDisconnect=false;consentReadFail=false;preferencesDelay=options.preferencesDelay||0;pageFail=false;educationFail=false;educationLong=false;autoMode='normal';delay=0;calls.length=0;docs=[make('draft'),{...make('signed',{signatures:{doctor:[[[.1,.2],[.3,.4]]],guardian:[[[.4,.3],[.2,.1]]]}},'signed'),signedAt:'2026-11-18T03:00:00Z'},make('older',{kind:'admission',title:'입원 자료',patientName:'오래된 검색 환자'}),make('last',{kind:'discharge',title:'퇴원 자료'})];view=ClinicSupport.mount(document.querySelector('#fixture'),adapter,'consents');await view.open();}
 window.ConsentFixture={reset,calls,replacePrefs:value=>prefsByClinic.set(scope.split(':')[0],structuredClone(value)),prefsFail:v=>prefsFail=v,disconnectPrefsSave:()=>{prefsSaveDisconnect=true;},disconnectSignSave:()=>{signSaveDisconnect=true;},consentReadFail:v=>{consentReadFail=v;},externalPrefs:operations=>{const key=scope.split(':')[0],old=prefsByClinic.get(key)||{revision:0,doctors:[],templates:[]};prefsByClinic.set(key,{...old,revision:old.revision+1,operations});},leave:resume=>view.leave(resume),prefs:()=>structuredClone(prefsByClinic.get(scope.split(':')[0])),clearPrefs:()=>prefsByClinic.clear(),complete,future,educationFail:v=>educationFail=v,educationLong:v=>educationLong=v,autoMode:v=>autoMode=v,fail:v=>fail=v,pageFail:v=>pageFail=v,delay:v=>delay=v,get docs(){return docs;}};void reset();
}
const frame=document.querySelector('#fixture-frame'),results=document.querySelector('#results');
frame.srcdoc='<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="../practice-tools.css"><link rel="stylesheet" href="../clinic-support.css"><link rel="stylesheet" href="../clinic-calm.css"><style>body{margin:0;padding:16px;background:#f6f5f1;font-family:system-ui}#practiceRoot{max-width:1240px;margin:auto}</style></head><body class="clinic-calm"><div id="appView"><main id="practiceRoot" class="pt"><h2 id="viewTitle">동의서·서명</h2><section id="fixture"></section></main></div><script src="../consent-pagination.js"><\/script><script src="../surgery-consent-form.js"><\/script><script src="../clinic-support.js"><\/script><script>('+consentFixture.toString()+')();<\/script></body></html>';
const d=()=>frame.contentDocument,$=q=>d().querySelector(q),all=q=>[...d().querySelectorAll(q)],check=(v,m)=>{if(!v)throw Error(m);};
const wait=async f=>{for(let i=0;i<240;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('대기 시간 초과');};
const ready=()=>wait(()=>$('[data-su-body]')&&!$('.su').hasAttribute('aria-busy'));
const input=(q,v)=>{const n=$(q);n.value=v;n.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));};
const change=(q,v)=>{const n=$(q);n.value=v;n.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));};
async function click(q){const n=$(q);check(n,'요소 없음 '+q);n.click();await ready();}
async function fill(){for(const [k,v] of Object.entries(frame.contentWindow.ConsentFixture.complete())){const n=$('[name="'+k+'"]');if(n&&n.type!=='checkbox')input('[name="'+k+'"]',v);}}
function draw(key){const c=$('[data-sign='+key+']'),r=c.getBoundingClientRect(),E=frame.contentWindow.PointerEvent;c.setPointerCapture=()=>{};c.dispatchEvent(new E('pointerdown',{button:0,pointerId:1,clientX:r.x+20,clientY:r.y+20}));c.dispatchEvent(new E('pointermove',{pointerId:1,clientX:r.x+r.width*.8,clientY:r.y+r.height*.7}));c.dispatchEvent(new E('pointerup',{pointerId:1}));}
document.querySelector('#width').onchange=e=>frame.style.width=e.target.value+'px';
document.querySelector('#reset').onclick=()=>frame.contentWindow.ConsentFixture.reset();
document.querySelector('#run').onclick=async()=>{await ready();results.replaceChildren();const F=frame.contentWindow.ConsentFixture;F.clearPrefs();frame.contentWindow.localStorage.clear();
 async function run(name,fn){try{await fn();results.insertAdjacentHTML('beforeend','<li class="pass">PASS · '+name+'</li>');}catch(e){results.insertAdjacentHTML('beforeend','<li class="fail">FAIL · '+name+' · '+e.message+'</li>');}}

 const kind=async value=>{
  change('[name=kind]',value);
  await wait(()=>$('[data-choice=open]')||$('[name=kind]').value===value);
  if($('[data-choice=open]'))await click('[data-choice=open]');
  await ready();check($('[name=kind]').value===value,'종류 전환 실패: '+value);
 };
 const draft=(id='draft')=>F.docs.find(doc=>doc.id===id);
 const clinical=(key,part='base')=>$('[data-surgery-key="'+key+'"][data-surgery-part="'+part+'"]')?'[data-surgery-key="'+key+'"][data-surgery-part="'+part+'"]':'[name="'+key+'"]';
 const replacePlaceholders=value=>{
  for(const node of all('textarea[data-combined-explanation]')){
   if(!node.getClientRects().length||!node.value.includes('[입력:'))continue;
   const selector=node.dataset.surgeryKey?clinical(node.dataset.surgeryKey,node.dataset.surgeryPart):'[name="'+node.name+'"]';
   input(selector,node.value.replace(/\[입력\s*:[^\]]*\]/g,value));
  }
 };
 const applyOnly=async labels=>{
  const rows=all('[data-replace-field]');
  check(rows.some(row=>labels.test(row.closest('label').textContent)),'선택할 변경 항목 없음');
  for(const row of rows)if(row.checked!==labels.test(row.closest('label').textContent))row.click();
  await click('[data-act=apply-consent-replacement]');
 };
 const saveAndReopen=async id=>{
  await click('[data-act=save-consent-draft]');const saved=id||F.docs[0].id;
  await click('[data-act=back]');await click('[data-consent="'+saved+'"]');
  return saved;
 };
 const saveTemplate=async name=>{input('[data-consent-template-name]',name);await click('[data-act=save-consent-template]');};
 const chooseTemplate=name=>{
  const found=Array.from($('[data-consent-template]').options).find(option=>option.textContent.startsWith(name+' ·'));
  check(found,'서식 없음: '+name);change('[data-consent-template]',found.value);
 };
 const sourceTemplate=async name=>{input('[data-consent-auto-query]',name);await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');};
 const operationReuse=label=>all('[data-reuse-info=method]').find(button=>button.closest('label')?.textContent.includes(label));
 const decide=async key=>{await wait(()=>$('[data-choice="'+key+'"]'));await click('[data-choice="'+key+'"]');};
 const educationPreview=async()=>{await click('[data-act=load-consent-education]');await click('[data-education-id=source]');};
 const applyInitialComparison=async()=>{
  if($('[data-replace-guidance]')?.textContent.startsWith('현재 내용과 새 설명을 비교하고'))await applyOnly(/./);
 };
 const source=async(applyInitial=true)=>{input('[data-consent-auto-query]','합성 질환');input('[name=species]','개');await click('[data-act=auto-consent-fill]');if($('[data-consent-auto-choice]'))await click('[data-consent-auto-choice]');if(applyInitial)await applyInitialComparison();};
 for(const width of [390,1200])await run('병원 운영 설정 저장·다른 PC 재조회·읽기 권한 '+width,async()=>{frame.style.width=width+'px';F.clearPrefs();await F.reset();await click('[data-act=consent-operations]');input('[data-operation=emergencyContact]','합성 병원 연락 안내');input('[data-operation=inpatientUpdates]','합성 입원 안내');await click('[data-operation-save]');await wait(()=>!$('[data-consent-operations-dialog]'));check(F.prefs().operations.emergencyContact==='합성 병원 연락 안내','운영 설정 누락');await F.reset({scope:'clinic-a:user-b'});await click('[data-act=consent-operations]');check($('[data-operation=emergencyContact]').value==='합성 병원 연락 안내','PC 간 설정 누락');check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');await click('[data-operation-close]');await F.reset({reader:true});await click('[data-act=consent-operations]');check($('[data-operation-save]').disabled&&$('[data-operation=emergencyContact]').readOnly,'읽기 권한 오류');await click('[data-operation-close]');await F.reset({scope:'clinic-b:user-a'});await click('[data-act=consent-operations]');check(!$('[data-operation=emergencyContact]').value,'다른 병원 노출');await click('[data-operation-close]');});
 await run('병원 설정 저장 실패 입력 유지·재시도·작성 중 환자 정보 보존',async()=>{await F.reset();await click('[data-consent=draft]');input('[name=patientName]','유지할 합성 환자');await click('[data-act=consent-operations]');input('[data-operation=serviceScope]','합성 시행 범위');F.fail(true);await click('[data-operation-save]');await wait(()=>$('[data-operation-status]').textContent.includes('실패'));check($('[data-operation=serviceScope]').value==='합성 시행 범위','실패 입력 소실');F.fail(false);await click('[data-operation-save]');await wait(()=>!$('[data-consent-operations-dialog]'));check($('[name=patientName]').value==='유지할 합성 환자','작성 환자 소실');});
 await run('병원 운영은 선택 적용·환자별 계획은 빈 입력 유지·개별 수정 보존',async()=>{
  await F.reset();F.autoMode('operations');await click('[data-act=new]');await kind('admission');await source();
  const method=$('[name=method]'),reuse=operationReuse('응급·야간 연락');
  check(method.value.includes('병원 설정을 확인')&&reuse,'운영 질문 또는 가져오기 누락');
  const buttonSelector='[data-reuse-info=method][data-index="'+reuse.dataset.index+'"]';
  await click(buttonSelector);
  check(method.value.includes('합성 병원 연락 안내'),'설정 적용 실패');
  check(method.value.includes('실제 환자별 재진일: [입력:')&&$('[data-pending-input=method]'),'환자 계획 자동 확정 또는 누락 안내 없음');
  input('[data-draft-input=method][data-index="'+reuse.dataset.index+'"]','이번 환자에게 안내한 연락처');
  check(method.value.includes('이번 환자에게 안내한 연락처')&&!$(buttonSelector),'개별 안내가 공통값으로 돌아감');
 });

 for(const width of [390,1200])await run('운영 미등록 안내·해당 설정 바로가기·작성 보존 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();F.autoMode('operations');await click('[data-act=new]');await kind('admission');await source();
  input('[name=patientName]','유지 환자');
  const before=$('[name=method]').value;
  const link='[data-operation-target=emergencyContact]';
  check($(link)?.closest('.su-operation-hint')?.textContent.includes('미등록'),'미등록 안내 없음');
  await click(link);
  check(d().activeElement.dataset.operation==='emergencyContact','해당 설정 포커스 누락');
  input('[data-operation=emergencyContact]','새 공통 연락 안내');await click('[data-operation-save]');await wait(()=>!$('[data-consent-operations-dialog]'));
  check($('[name=patientName]').value==='유지 환자'&&$('[name=method]').value===before,'현재 입력 자동 변경');
  check(!$(link)?.closest('.su-operation-hint')?.textContent.includes('미등록')&&operationReuse('응급·야간 연락'),'설정 저장 후 표시 또는 선택 적용 누락');
  check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');
 });
 await run('설정창을 열 때 다른 PC 최신 버전 조회',async()=>{await F.reset({preferencesDelay:130});F.externalPrefs({emergencyContact:'다른 PC 최신 안내'});const before=F.calls.filter(c=>c.path.endsWith('/consents/preferences')&&c.method==='GET').length;await click('[data-act=consent-operations]');check($('[data-operation=emergencyContact]').value==='다른 PC 최신 안내','캐시 설정 표시');check(F.calls.filter(c=>c.path.endsWith('/consents/preferences')&&c.method==='GET').length===before+1,'최신 조회 누락');check($('[data-operation-fresh]').textContent.includes('버전 '+F.prefs().revision),'조회 버전 누락');await click('[data-operation-close]');F.externalPrefs({emergencyContact:'다음 최신 안내'});await click('[data-act=consent-operations]');check($('[data-operation=emergencyContact]').value==='다음 최신 안내','다시 열기 최신 조회 누락');await click('[data-operation-close]');});
 await run('최신 조회 실패는 저장 차단·재시도·작성 입력 유지',async()=>{await F.reset();await click('[data-consent=draft]');input('[name=patientName]','조회 실패에도 유지');F.prefsFail(true);await click('[data-act=consent-operations]');check($('[data-operation-save]').disabled&&$('[data-operation=emergencyContact]').readOnly,'오래된 설정 저장 가능');check($('[data-operation-retry]'),'재시도 없음');F.prefsFail(false);await click('[data-operation-retry]');check($('[data-operation-save]').disabled&&!$('[data-operation=emergencyContact]').readOnly&&$('[data-operation-fresh]'),'재시도 후 저장 조건 또는 입력 권한 오류');await click('[data-operation-close]');check($('[name=patientName]').value==='조회 실패에도 유지','환자 입력 소실');});
 await run('설정 열린 뒤 다른 PC 변경은 덮어쓰기 차단·입력 보존',async()=>{await F.reset();await click('[data-act=consent-operations]');input('[data-operation=emergencyContact]','내 작성 중 안내');F.externalPrefs({emergencyContact:'동시 변경 안내'});await click('[data-operation-save]');await wait(()=>$('[data-operation-status]').textContent.includes('충돌'));check($('[data-operation-save]').disabled,'충돌 후 저장 가능');check($('[data-operation=emergencyContact]').value==='내 작성 중 안내','충돌 입력 소실');check(F.prefs().operations.emergencyContact==='동시 변경 안내','최신 설정 덮어씀');await click('[data-operation-close]');});
 await run('읽기 전용 사용자는 최신 설정 조회만 가능',async()=>{await F.reset({reader:true});F.externalPrefs({emergencyContact:'읽기 전용 최신 안내'});await click('[data-act=consent-operations]');check($('[data-operation=emergencyContact]').value==='읽기 전용 최신 안내','최신 값 누락');check($('[data-operation-save]').disabled&&$('[data-operation=emergencyContact]').readOnly,'권한 확대');await click('[data-operation-close]');});

 await run('운영 설정 조회 후 수의사·서식 목록 동기화와 작성 정보 유지',async()=>{F.clearPrefs();await F.reset();const t=name=>({name,species:'dog',body:{kind:'surgery',title:name,diagnosis:name+' 진단',necessity:name+' 필요성',method:name+' 방법',risks:name+' 위험',precautions:name+' 안내'}});F.replacePrefs({revision:10,doctors:[{name:'수의사 A',license:'TEST-A'},{name:'수의사 B',license:'TEST-B'}],templates:[t('서식 A'),t('서식 B')],operations:{}});await F.reset();await click('[data-consent=draft]');input('[name=patientName]','보존 환자');input('[name=doctorName]','직접 입력 수의사');input('[name=licenseNumber]','DIRECT');const method=$('[name=method]').value;input('[data-consent-template-name]','작성 중 서식 이름');const p=F.prefs();p.doctors.reverse();p.templates.reverse();p.revision++;F.replacePrefs(p);await click('[data-act=consent-operations]');await click('[data-operation-close]');check($('[data-consent-doctor] option[value="0"]').textContent.includes('수의사 B'),'수의사 목록 오래됨');check($('[data-consent-template] option[value="0"]').textContent.includes('서식 B'),'서식 목록 오래됨');check($('[name=doctorName]').value==='직접 입력 수의사'&&$('[name=licenseNumber]').value==='DIRECT'&&$('[name=patientName]').value==='보존 환자'&&$('[name=method]').value===method,'작성 내용 변경');check($('[data-consent-template-name]').value==='작성 중 서식 이름','서식 이름 입력 소실');change('[data-consent-doctor]','0');check($('[name=doctorName]').value==='수의사 B','표시와 실제 수의사 불일치');change('[data-consent-template]','0');check($('[data-consent-replacement]').textContent.includes('서식 B'),'표시와 서식 비교 불일치');});
 for(const width of [390,1200])await run('동시 변경 비교·선택 반영·다시 저장 '+width,async()=>{frame.style.width=width+'px';await F.reset();F.externalPrefs({emergencyContact:'원래 연락',inpatientUpdates:'원래 입원 안내'});await click('[data-act=consent-operations]');input('[data-operation=emergencyContact]','내 연락 수정');input('[data-operation=inpatientUpdates]','내 입원 수정');F.externalPrefs({emergencyContact:'다른 PC 연락',inpatientUpdates:'다른 PC 입원',serviceScope:'새 시행 범위'});await click('[data-operation-save]');await wait(()=>$('[data-operation-status]').textContent.includes('충돌'));await click('[data-operation-retry]');await wait(()=>$('[data-operation-compare-apply]'));check(all('[data-operation-choice][value=mine]').map(n=>n.dataset.operationChoice).join(',')==='emergencyContact,inpatientUpdates','같은 항목의 충돌 외에 추가 선택 요구');check($('[data-operation-compare-apply]').disabled&&$('[data-operation-save]').disabled,'선택 전 저장 가능');check($('[data-operation=emergencyContact]').readOnly,'비교 중 원본 변경 가능');for(const n of all('[data-operation-choice][value=latest]')){n.checked=true;n.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));}const mine=$('[data-operation-choice=emergencyContact][value=mine]');mine.checked=true;mine.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));const posts=F.calls.filter(c=>c.method==='POST').length;check(d().documentElement.scrollWidth<=frame.clientWidth+1,'비교 가로 넘침');await click('[data-operation-compare-apply]');check(F.calls.filter(c=>c.method==='POST').length===posts,'선택 즉시 자동 저장');check($('[data-operation=emergencyContact]').value==='내 연락 수정'&&$('[data-operation=inpatientUpdates]').value==='다른 PC 입원','선택 반영 오류');await click('[data-operation-save]');await wait(()=>!$('[data-consent-operations-dialog]'));check(F.prefs().operations.emergencyContact==='내 연락 수정'&&F.prefs().operations.inpatientUpdates==='다른 PC 입원'&&F.prefs().operations.serviceScope==='새 시행 범위','병합 저장 오류');});
 await run('충돌 비교 취소·조회 실패 재시도·재충돌 보호',async()=>{await F.reset();await click('[data-act=consent-operations]');input('[data-operation=emergencyContact]','내 입력 유지');F.externalPrefs({emergencyContact:'최신 1'});await click('[data-operation-save]');await wait(()=>$('[data-operation-status]').textContent.includes('충돌'));F.prefsFail(true);await click('[data-operation-retry]');await wait(()=>$('[data-operation-status]').textContent.includes('조회에 실패'));check($('[data-operation=emergencyContact]').value==='내 입력 유지','조회 실패 소실');F.prefsFail(false);await click('[data-operation-retry]');await wait(()=>$('[data-operation-compare-cancel]'));await click('[data-operation-compare-cancel]');check($('[data-operation=emergencyContact]').value==='내 입력 유지'&&$('[data-operation-save]').disabled,'비교 취소 소실 또는 오래된 저장');await click('[data-operation-retry]');await wait(()=>$('[data-operation-compare-apply]'));for(const n of all('[data-operation-choice][value=mine]')){n.checked=true;n.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));}await click('[data-operation-compare-apply]');F.externalPrefs({emergencyContact:'최신 2'});await click('[data-operation-save]');await wait(()=>$('[data-operation-status]').textContent.includes('충돌'));check(F.prefs().operations.emergencyContact==='최신 2'&&$('[data-operation=emergencyContact]').value==='내 입력 유지','재충돌 덮어쓰기');await click('[data-operation-close]');});
 frame.style.width='1200px';F.clearPrefs();


 await run('등록 환자 누락 정보는 펼쳐 표시하고 작성 중 즉시 안내',async()=>{
  await F.reset();await click('[data-act=new]');await fill();input('[data-patient-query]','검색');
  await click('[data-act=patient-search]');await click('[data-patient]');
  if($('[data-consent-dialog]'))await decide('keep');
  check($('[data-consent-patient]').open&&$('[name=guardianAddress]').getClientRects().length,'빈 주소가 숨음');
  check($('[name=guardianAddress]').dataset.pendingInput==='guardianAddress','주소 누락 안내 없음');
  await click('[data-consent-form] [type=submit]');
  check($('[data-consent-form]')&&!$('.su-document')&&d().activeElement.name==='guardianAddress','누락 검토 이동 또는 첫 누락 필드 이동 실패');
 });
 await run('환자 검색어 변경은 이전 선택과 진행 중 결과를 무효화하고 현재 입력은 유지',async()=>{
  await F.reset();draft().body.patientId='current-patient';await click('[data-consent=draft]');
  input('[name=cost]','작성 중 비용');input('[data-patient-query]','검색');await click('[data-act=patient-search]');
  const previous=$('[data-patient]'),stored=JSON.stringify(F.docs);check(previous,'검색 결과 없음');
  input('[data-patient-query]','다른 환자');previous.click();
  check(!$('[data-patient]')&&!$('[data-consent-dialog]')&&$('[data-patient-results]').textContent.includes('다시 검색'),'이전 검색 결과 활성');
  F.delay(180);$('[data-act=patient-search]').click();
  input('[data-patient-query]','검색');input('[data-patient-query]','다른 환자');await ready();
  check(!$('[data-patient]')&&$('[name=patientName]').value==='합성 환자'&&$('[name=cost]').value==='작성 중 비용','늦은 결과 또는 기존 입력 변경');
  check(JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'검색 중 기록 저장');
  F.delay(0);await click('[data-act=patient-search]');check($('[data-patient]'),'명시적 재검색 불가');
 });
 await run('미완성 초안 저장·변경 추적·실패 후 입력 보존',async()=>{await F.reset();await click('[data-act=new]');input('[name=patientName]','보존 입력');F.fail(true);await click('[data-act=save-consent-draft]');check($('[name=patientName]').value==='보존 입력'&&$('[data-consent-save-status]').textContent.includes('저장 실패'),'실패 복구');F.fail(false);await click('[data-act=save-consent-draft]');check(F.docs[0].body.patientName==='보존 입력','초안 미저장');input('[data-patient-query]','검색만');check(!$('[data-consent-save-status]').textContent.includes('않은'),'검색이 변경 처리됨');});
 await run('수의사·서식 병원 공유와 사용자별 최근 선택·병원 분리',async()=>{await F.reset();await click('[data-consent=draft]');await click('[data-act=save-consent-doctor]');input('[data-consent-template-name]','공유 서식');await click('[data-act=save-consent-template]');const prefs=F.prefs();check(prefs.doctors.length===1&&prefs.templates.length===1,'병원 저장 누락');check(!('patientName'in prefs.templates[0].body)&&!('explanationSources'in prefs.templates[0].body),'서식 환자정보 포함');await F.reset({scope:'clinic-a:user-b'});await click('[data-act=new]');check($('[data-consent-template]').options.length===2&&$('[data-consent-doctor]').options.length===2,'다른 계정에서 미공유');check(!$('[name=doctorName]').value,'사용자 최근 선택 혼합');await F.reset({scope:'clinic-b:user-a'});await click('[data-act=new]');check($('[data-consent-template]').options.length===1,'병원 간 공유');await F.reset({scope:'clinic-a:user-a'});});
 await run('검색 입력 한 번으로 오래된 문서 조회·종류와 기간 조합',async()=>{await F.reset();input('[data-filter=search]','오래된');await wait(()=>$('[data-consent=older]'));check(all('[data-consent]').length===1,'검색 누락');change('[data-consent-kind]','admission');await wait(()=>$('[data-consent-scope]').textContent.includes('전체 조회 완료'));change('[data-consent-from]','2026-11-19');await wait(()=>!all('[data-consent]').length);await click('[data-act=reset-consent-search]');check($('[data-filter=search]').value==='','초기화 누락');});
 await run('검색 실패 후 재검색·오래된 검색 응답이 편집 화면을 덮지 않음',async()=>{await F.reset();F.pageFail(true);input('[data-filter=search]','오래된');await wait(()=>!$('[data-act=retry-consent-list]').hidden);F.pageFail(false);await click('[data-act=retry-consent-list]');await wait(()=>$('[data-consent=older]'));F.delay(300);input('[data-filter=search]','합성');await click('[data-act=new]');await new Promise(r=>setTimeout(r,700));check($('[data-consent-form]'),'검색이 편집 화면 덮음');F.delay(0);});
 await run('승인 설명과 교육자료는 검색 영역, 병원 서식은 바로 선택할 수 있음',async()=>{
  await F.reset();await click('[data-act=new]');
  const loader=$('.su-explanation-loader'),template=$('[data-consent-template]');
  check(loader.contains($('[data-consent-auto-query]'))&&loader.contains($('[data-consent-education]'))&&template.getClientRects().length,'검색 영역 또는 바로 선택할 병원 서식 누락');
  await source();
  check($('[name=method]').value.startsWith('자동 방법\n')&&!$('[name=method]').value.includes('참고 설명'),'본문 변형·출처 중복');
  check($('[data-explanation-source=method]').textContent.includes('합성 질환 수술 설명'),'출처 정보 없음');
 });
 await run('기존 내용은 비교 후 선택 교체·비용 및 미선택 항목 유지',async()=>{
  await F.reset();await click('[data-consent=draft]');await source();
  check($('[data-consent-replacement]').textContent.includes('현재 내용')&&$('[name=method]').value==='합성 방법','비교 전 기존 입력 변경');
  await applyOnly(/진료 방법·내용/);
  check($('[name=method]').value.startsWith('자동 방법\n')&&$('[name=risks]').value==='합성 위험'&&$('[name=cost]').value==='합성 비용','선택 교체 범위');
 });
 await run('비교 중 직접 수정한 내용은 덮어쓰지 않음',async()=>{await F.reset();await click('[data-consent=draft]');await source(false);const method=$('[data-replace-field=method]');method.click();input('[name=method]','새로 직접 수정');check($('[name=method]').value==='새로 직접 수정'&&!method.checked&&$('[data-act=apply-consent-replacement]').disabled&&$('[data-consent-auto-status]').textContent.includes('직접 수정'),'새 입력 또는 선택 해제 누락');});
 await run('다른 종류로 바꾼 뒤 새 문구의 미입력 안내는 저장·재개에도 유지',async()=>{
  await F.reset();await click('[data-act=new]');await source();await kind('admission');
  check($('[name=method]').value.includes('[입력:')&&$('[data-pending-input=method]'),'새 종류 필수 입력 누락');
  await saveAndReopen();
  check($('[name=kind]').value==='admission'&&$('[data-pending-input=method]'),'재조회 후 새 양식 필수 입력 누락');
  await click('[type=submit]');check(!$('[data-sign]'),'미작성 양식 서명 허용');
 });
 await run('자동 입력 취소는 이후 수기 수정 보존',async()=>{await F.reset();await click('[data-act=new]');await source();input('[name=method]','직접 수정');await click('[data-act=undo-consent-auto]');check($('[name=method]').value==='직접 수정'&&$('[name=risks]').value.includes('[입력: 환자·수술별 위험]'),'되돌리기 범위');});
 await run('서명 화면에는 실제 서명란만·완료 원본은 서명 표시',async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  check(!all('[data-ink-signature] svg').length&&all('[data-sign]').length===2,'빈 서명란 중복');
  await click('[data-act=sign]');
  check($('[data-sign-readiness]').textContent.includes('5개')&&$('[data-sign-state=doctor]').textContent.includes('서명'),'누락 서명 안내');
  for(const key of ['oralExplained','costExplained','ownerConsented'])$('[name='+key+']').click();
  draw('doctor');draw('guardian');F.fail(true);await click('[data-act=sign]');
  check(all('[data-sign]').length===2&&all('.su-sign-panel input:checked').length===3&&draft().status==='draft','실패 후 서명 또는 동의 소실');
  check($('[data-sign-save-status]').textContent.includes('아직 완료되지 않았습니다')&&$('[data-sign-readiness]').textContent.includes('저장할 수 있습니다'),'미완료 원본 확인 또는 서명 재시도 실패');
  F.fail(false);await click('[data-act=sign]');
  check(draft().status==='signed'&&all('[data-ink-signature] polyline').length===2,'서명 저장 또는 법정 서식 표시 실패');
  check(!$('[data-act=delete-consent]')&&!$('[data-act=edit]'),'서명 원본 수정·삭제 노출');
  check($('[data-consent-completion]').textContent.includes('이번에 입력한 서명이 저장'),'하단에 이번 서명 결과가 보이지 않습니다.');
 });

 for(const lookupFails of [false,true])await run('서명 저장 응답 끊김은 원본 조회로 확인하고 중복 서명 요청 금지 '+lookupFails,async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  const archived=JSON.stringify(draft('signed'));
  const reads=()=>F.calls.filter(c=>c.method==='GET'&&c.path.endsWith('/consents/draft')).length;
  const signRequests=()=>F.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/consents/draft/sign')).length;
  for(const key of ['oralExplained','costExplained','ownerConsented'])$('[name='+key+']').click();
  draw('doctor');draw('guardian');F.disconnectSignSave();F.consentReadFail(lookupFails);
  const initialReads=reads();
  await click('[data-act=sign]');
  check(draft().status==='signed'&&reads()===initialReads+1&&signRequests()===1,'서명 응답 실패 후 원본을 확인하지 않음');
  if(lookupFails){
   check($('[data-act=check-consent-sign]')&&all('.su-sign-panel input:checked').length===3&&$('[data-sign-state=guardian]').textContent==='서명 입력 완료','재조회 실패로 확인 또는 서명 소실');
   F.consentReadFail(false);await click('[data-act=check-consent-sign]');
   check(reads()===initialReads+2&&signRequests()===1,'서명 상태 재시도에서 다시 저장함');
  }
  check($('[data-consent-record-status]').textContent.includes('서명 완료')&&all('[data-ink-signature] polyline').length===2,'저장된 서명 원본 표시 실패');
  check($('[data-consent-completion]').textContent.includes('이번에 입력한 서명이 저장'),'하단에 이번 요청의 서명 저장 확인 누락');
  check(JSON.stringify(draft('signed'))===archived,'다른 서명 원본 변경');
 });
 const draftActionsBlocked=()=>['edit','print'].every(action=>$('[data-act='+action+']')?.disabled);
 for(const uncertain of [false,true])await run('이미 보관된 서명 원본은 이번 서명 완료와 구분 '+uncertain,async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  const archived=JSON.stringify(draft('signed'));
  for(const key of ['oralExplained','costExplained','ownerConsented'])$('[name='+key+']').click();
  draw('doctor');draw('guardian');
  Object.assign(draft(),{status:'signed',signedAt:'2026-11-18T03:00:00Z',revision:draft().revision+1});
  draft().body.signatures={doctor:[[[.14,.2],[.62,.39]]],guardian:[[[.2,.3],[.61,.75]]]};
  const signed=JSON.stringify(draft());
  F.fail(uncertain);F.consentReadFail(uncertain);
  await click('[data-act=sign]');
  if(uncertain){
   check($('[data-act=check-consent-sign]')&&all('.su-sign-panel input:checked').length===3,'원본 재조회 실패 시 서명 확인 항목 소실');
   F.consentReadFail(false);await click('[data-act=check-consent-sign]');
  }
  const open='[data-act=open-signed-consent]';
  const preserves=()=>all('.su-sign-panel input:checked').length===3&&['doctor','guardian'].every(key=>$('[data-sign-state='+key+']').textContent==='서명 입력 완료');
  check($(open)&&preserves()&&!$('[data-consent-dialog]')&&!$('[data-act=sign]'),'다른 화면의 서명을 자동으로 열거나 입력이 사라졌습니다.');
  check(draftActionsBlocked()&&$('[data-act=void]').disabled,'서명 완료된 문서의 이전 초안 수정·인쇄 또는 철회가 계속 가능합니다.');
  F.consentReadFail(true);await click(open);
  check(!$('[data-consent-dialog]')&&preserves()&&$('[data-sign-save-status]').textContent.includes('서명 원본을 불러오지 못했습니다'),'서명 원본 조회 실패 시 입력 보존 또는 재시도 안내 누락');
  F.consentReadFail(false);
  $(open).click();await decide('cancel');
  check($(open)&&preserves()&&$('[data-sign-save-status]').textContent.includes('이미 서명된 원본이 있습니다'),'서명 원본 열기 취소 후 입력 또는 안내 소실');
  check(draftActionsBlocked(),'서명 원본 열기 취소 후 이전 초안의 버튼이 다시 활성화됐습니다.');
  $(open).click();await decide('discard');
  check($('[data-consent-completion]').textContent.includes('이미 서명된 원본')&&$('[data-consent-completion]').closest('.su-complete-dock').dataset.csState==='attention'&&!$('[data-sign]'),'다른 화면의 서명을 이번 저장으로 표시');
  check(all('[data-ink-signature] polyline').length===2&&JSON.stringify(draft())===signed,'이미 서명된 원본 표시 또는 보존 실패');
  check($('.su-complete-dock [data-act=print]')?.disabled===false,'서명 원본 인쇄 버튼이 비활성화됐습니다.');
  check($('[data-act=void]')?.disabled===false,'권한이 있는 직원이 최신 서명 원본을 열어도 철회할 수 없습니다.');
  check(F.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/consents/draft/sign')).length===1,'다른 화면의 서명 원본에 저장 재시도');
  check(JSON.stringify(draft('signed'))===archived,'다른 동의서 원본 변경');
 });
 await run('서명 직전 저장된 본문이 바뀌어도 입력을 보존하고 최신 본문에 재서명 요구',async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  const archived=JSON.stringify(draft('signed'));
  for(const key of ['oralExplained','costExplained','ownerConsented'])$('[name='+key+']').click();
  draw('doctor');draw('guardian');
  draft().body.cost='다른 PC에서 새로 저장한 비용';draft().revision++;
  await click('[data-act=sign]');
  check($('[data-act=reload-consent-sign]')&&all('.su-sign-panel input:checked').length===3&&$('[data-sign-state=guardian]').textContent==='서명 입력 완료','최신 원본 변경 후 서명·확인 소실');
  const reads=()=>F.calls.filter(c=>c.method==='GET'&&c.path.endsWith('/consents/draft')).length;
  F.consentReadFail(true);
  for(let retry=0;retry<2;retry++){
   const before=reads();
   await click('[data-act=reload-consent-sign]');
   check(reads()===before+1&&!$('[data-consent-dialog]'),'조회 실패 전에 이동 확인을 요청했습니다.');
   check($('[data-sign-save-status]').textContent.includes('불러오지 못했습니다')&&all('.su-sign-panel input:checked').length===3&&$('[data-sign-state=doctor]').textContent==='서명 입력 완료'&&$('[data-sign-state=guardian]').textContent==='서명 입력 완료','조회 실패로 서명 또는 확인 항목 소실');
  }
  $('[data-act=back]').click();await decide('cancel');
  check($('[data-act=reload-consent-sign]')&&all('.su-sign-panel input:checked').length===3,'조회 실패 후 다시 이동할 때 입력 보호 누락');
  F.consentReadFail(false);
  const before=reads();
  $('[data-act=reload-consent-sign]').click();
  await wait(()=>$('[data-consent-dialog]'));
  check(reads()===before+1&&all('.su-sign-panel input:checked').length===3,'조회가 끝나기 전에 이동 확인을 표시하였거나 기존 입력이 사라졌습니다.');
  await decide('cancel');
  check($('[data-act=reload-consent-sign]')&&all('.su-sign-panel input:checked').length===3,'최신 원본 열기 취소 후 서명·확인 소실');
  $('[data-act=reload-consent-sign]').click();await decide('discard');await ready();
  check(reads()===before+2,'확인한 뒤 같은 문서를 다시 요청했습니다.');
  check($('[name=cost]').value==='다른 PC에서 새로 저장한 비용'&&!$('[data-sign]'),'최신 본문 검토 없이 서명 재사용');
  check(draft().status==='draft'&&JSON.stringify(draft('signed'))===archived,'서명 원본 변경');
 });
 for(const duringOpen of [false,true])await run('다른 화면에서 삭제된 초안은 서명을 유지하고 목록으로 안내 '+duringOpen,async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  const archived=JSON.stringify(draft('signed'));
  for(const key of ['oralExplained','costExplained','ownerConsented'])$('[name='+key+']').click();
  draw('doctor');draw('guardian');
  draft().revision++;
  if(!duringOpen)draft().deleted=true;
  await click('[data-act=sign]');
  if(duringOpen){draft().deleted=true;draft().revision++;await click('[data-act=reload-consent-sign]');}
  const back='[data-consent-sign-action][data-act=back]';
  const preserves=()=>all('.su-sign-panel input:checked').length===3&&['doctor','guardian'].every(key=>$('[data-sign-state='+key+']').textContent==='서명 입력 완료');
  check($(back)&&preserves()&&!$('[data-consent-dialog]')&&!$('[data-act=reload-consent-sign]'),'삭제된 초안에서 서명 소실 또는 재조회 표시');
  check($('[data-sign-save-status]').textContent.includes('휴지통으로 이동'),'서명란 옆에 삭제 사유가 표시되지 않았습니다.');
  check(draftActionsBlocked(),'삭제된 초안의 수정·인쇄가 계속 가능합니다.');
  $(back).click();await decide('cancel');
  check($(back)&&preserves()&&draftActionsBlocked(),'목록 복귀를 취소했는데 입력 또는 초안 버튼 비활성화가 해제됐습니다.');
  F.consentReadFail(!duringOpen);
  $(back).click();await decide('discard');
  await wait(()=>$('[data-consent-list]'));
  if(!duringOpen)check($('[data-consent-scope]').textContent.includes('열었던 문서를 갱신하지 못했습니다'),'목록 복귀 중 조회 실패 상황을 검증하지 못했습니다.');
  check(!$('[data-consent=draft]'),'확인된 삭제 상태가 진행 중 목록에 반영되지 않았습니다.');
  if(!duringOpen){
   const listed=()=>all('[data-consent]').map(row=>row.dataset.consent).join(',');
   const previous=listed();
   const retry=$('[data-act=retry-consent-list]');
   F.pageFail(true);
   await click('.su-heading [data-act=refresh]');
   check(previous&&listed()===previous&&!retry.hidden&&$('[data-consent-scope]').textContent.includes('마지막 조회'),'실패한 새로고침에서 삭제가 반영된 마지막 목록이 사라졌습니다.');
   await click('[data-act=retry-consent-list]');
   check(listed()===previous&&!retry.hidden,'목록 재시도 실패 후 다른 기록 또는 재시도 버튼이 사라졌습니다.');
   F.pageFail(false);
   await click('[data-act=retry-consent-list]');
   check(retry.hidden&&$('[data-consent=signed]')&&!$('[data-consent=draft]'),'새로고침 복구 후 삭제된 초안 또는 실패 안내가 남아 있습니다.');
  }
  check(draft().deleted&&draft().status==='draft'&&JSON.stringify(draft('signed'))===archived,'삭제 상태 또는 이미 서명된 원본 변경');
  check(F.calls.filter(c=>c.method==='POST').length===1,'목록 복귀 중 추가 저장 요청 발생');
 });
 await run('목록 조회 실패 시 검색 조건과 조회 권한이 맞는 결과만 유지',async()=>{
  await F.reset();
  F.pageFail(true);
  input('[data-filter=search]','다른 조건');
  $('[data-consent-search]').requestSubmit();
  await wait(()=>$('[data-consent-scope]').textContent.includes('목록을 조회하지 못했습니다'));
  check(!all('[data-consent]').length&&!$('[data-act=retry-consent-list]').hidden,'다른 검색 조건에 이전 목록이 표시됩니다.');
  input('[data-filter=search]','');F.pageFail(false);
  $('[data-consent-search]').requestSubmit();
  await wait(()=>$('[data-consent=signed]'));
  F.pageFail(403);await click('.su-heading [data-act=refresh]');
  check(!all('[data-consent]').length&&$('[data-consent-scope]').textContent.includes('목록 조회 권한'),'권한 거부 후 이전 목록이 화면에 남았습니다.');
 });
 await run('최신 서명 원본에서 권한과 사유를 확인한 뒤에만 철회',async()=>{
  await F.reset({reader:true});await click('[data-consent=signed]');
  check(!$('[data-act=void]'),'읽기 전용 직원에게 철회 권한이 표시됩니다.');
  await F.reset();await click('[data-consent=signed]');
  const before=structuredClone(draft('signed')),win=d().defaultView,prompt=win.prompt;
  const voidCalls=()=>F.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/consents/signed/void'));
  check($('[data-act=void]')?.disabled===false,'서명 원본을 열어도 철회 버튼이 비활성입니다.');
  try{
   win.prompt=()=>null;
   await click('[data-act=void]');
   check(!voidCalls().length&&draft('signed').revision===before.revision,'철회 사유 입력을 취소했는데 저장됐습니다.');
   win.prompt=()=>'  ';
   await click('[data-act=void]');
   check(!voidCalls().length,'공백으로 철회할 수 있습니다.');
   win.prompt=()=>'합성 철회 사유';
   await click('[data-act=void]');
   check(voidCalls().length===1&&voidCalls()[0].body.reason==='합성 철회 사유'&&voidCalls()[0].body.revision===before.revision,'철회에 최신 원본과 사유가 포함되지 않았습니다.');
   check(draft('signed').status==='void'&&JSON.stringify(draft('signed').body)===JSON.stringify(before.body)&&!$('[data-act=void]'),'철회 후 원본 내용·서명이 바뀌거나 철회가 다시 가능해졌습니다.');
  }finally{win.prompt=prompt;}
 });
 await run('최신 초안을 여는 중 다른 화면에서 서명되면 원본 열기를 선택할 때까지 입력 유지',async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  for(const key of ['oralExplained','costExplained','ownerConsented'])$('[name='+key+']').click();
  draw('doctor');draw('guardian');
  draft().revision++;
  await click('[data-act=sign]');
  Object.assign(draft(),{status:'signed',signedAt:'2026-11-18T03:00:00Z',revision:draft().revision+1});
  draft().body.signatures=structuredClone(draft('signed').body.signatures);
  await click('[data-act=reload-consent-sign]');
  check($('[data-act=open-signed-consent]')&&!$('[data-consent-dialog]')&&all('.su-sign-panel input:checked').length===3,'원본 열기를 선택하기 전에 이동 확인이 표시되거나 입력이 사라졌습니다.');
  check(draftActionsBlocked(),'최신 조회에서 서명 상태가 확인된 뒤에도 이전 초안 수정·인쇄가 가능합니다.');
 });
 await run('이미 저장된 초안은 다시 쓰지 않고 최신본을 열어 기존 검토·서명 절차 유지',async()=>{
  await F.reset();await click('[data-consent=draft]');
  const start=F.calls.filter(c=>c.method==='POST').length;
  const revision=draft().revision,prior=JSON.stringify(draft('signed'));
  const save=$('[data-act=save-consent-draft]');
  check(save.disabled,'변경 없는 초안의 저장 버튼 활성');
  const original=$('[name=cost]').value;
  input('[name=cost]','실제 수정한 비용');check(!save.disabled,'변경 후 저장 버튼이 비활성');
  input('[name=cost]',original);check(save.disabled,'되돌린 뒤 저장 버튼이 활성');
  draft().body.cost='다른 PC에서 저장한 최신 비용';draft().revision++;
  await click('[data-consent-form] [type=submit]');
  check(F.calls.filter(c=>c.method==='POST').length===start&&draft().revision===revision+1,'변경 없는 검토 이동에서 초안을 다시 씀');
  check($('.su-document').textContent.includes('다른 PC에서 저장한 최신 비용')&&$('[data-sign]')&&!all('.su-sign-panel input:checked').length,'최신 저장본 또는 필수 서명 확인 누락');
  check(JSON.stringify(draft('signed'))===prior,'서명된 기존 원본 변경');
 });
 await run('서명이나 확인 항목이 남아 있을 때만 이동 확인',async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  const before=JSON.stringify(F.docs);
  $('[name=oralExplained]').click();
  $('[data-act=back]').click();await decide('cancel');
  check($('[name=oralExplained]').checked,'이동 취소 후 확인 항목이 사라짐');
  $('[name=oralExplained]').click();
  await click('[data-act=back]');
  check($('[data-consent-list]')&&!$('[data-consent-dialog]'),'모든 확인을 해제했는데 이동 확인이 표시됨');

  await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');
  draw('doctor');draw('guardian');
  await click('[data-clear-sign=doctor]');$('[data-act=back]').click();await decide('cancel');
  check($('[data-sign-state=guardian]').textContent==='서명 입력 완료','한쪽 서명 보호 실패');
  await click('[data-clear-sign=guardian]');
  await click('[data-act=back]');
  check($('[data-consent-list]')&&!$('[data-consent-dialog]'),'양쪽 서명을 지웠는데 이동 확인이 표시됨');
  check(JSON.stringify(F.docs)===before,'이동 확인 과정에서 기존 기록 변경');
 });
 await run('초안 삭제 취소·휴지통 이동·복원·일반 목록 제외',async()=>{await F.reset();await click('[data-consent=draft]');$('[data-act=delete-consent]').click();await decide('cancel');check(F.docs.find(x=>x.id==='draft').deleted!==true,'취소 무시');$('[data-act=delete-consent]').click();await decide('delete');check(!$('[data-consent=draft]'),'삭제 후 일반 목록 노출');change('[data-filter=status]','deleted');await wait(()=>$('[data-consent=draft]'));await click('[data-consent=draft]');check(!$('[data-consent-form]')&&$('[data-act=restore-consent]'),'휴지통 수정 허용');await click('[data-act=restore-consent]');check($('[data-consent-form]')&&!F.docs.find(x=>x.id==='draft').deleted,'복원 실패');});
 await run('목록 이동 시 계속 작성·저장하고 이동·변경 취소',async()=>{await F.reset();await click('[data-consent=draft]');input('[name=cost]','변경 비용');$('[data-act=back]').click();await decide('cancel');check($('[name=cost]').value==='변경 비용','계속 작성 손실');$('[data-act=back]').click();await decide('save');await wait(()=>$('[data-consent=draft]'));check(F.docs.find(x=>x.id==='draft').body.cost==='변경 비용'&&$('[data-consent-list]'),'저장 이동 실패');await click('[data-consent=draft]');input('[name=cost]','취소 비용');$('[data-act=back]').click();await decide('discard');await wait(()=>$('[data-consent-list]'));check(F.docs.find(x=>x.id==='draft').body.cost==='변경 비용','취소 내용 저장');});
 await run('다른 메뉴 이동도 저장 후 재개·저장 실패 시 화면 유지',async()=>{await F.reset();await click('[data-consent=draft]');input('[name=cost]','외부 이동 비용');let moved=false;check(F.leave(()=>moved=true)===false,'미저장 이동 허용');F.fail(true);await decide('save');await wait(()=>$('[data-consent-save-status]').textContent.includes('저장 실패'));await ready();check(!moved&&$('[name=cost]').value==='외부 이동 비용','실패 후 이동');F.fail(false);F.leave(()=>moved=true);await decide('save');await wait(()=>moved);check(moved,'저장 후 이동 재개 없음');});
 await run('검토 전문에 출처를 별도 표시하고 인쇄 본문에는 섞이지 않음',async()=>{
  await F.reset();await click('[data-consent=draft]');await source();
  await applyOnly(/진료 방법·내용/);replacePlaceholders('합성 환자별 확인 내용');
  await click('[data-consent-form] [type=submit]');
  check($('.su-source-footer')?.textContent.includes('합성 질환 수술 설명'),'검토 전문 출처 누락');
  const printed=new frame.contentWindow.DOMParser().parseFromString(frame.contentWindow.ClinicSupport.consentHTML(draft()),'text/html');
  check(printed.body.textContent.includes('합성 환자별 확인 내용')&&[...printed.querySelectorAll('.su-clause')].every(n=>!n.textContent.includes('참고 설명:')),'인쇄 입력 누락 또는 출처 중복');
 });
 await run('교육자료 수동 불러오기·안락사 자동 매핑 제한 유지',async()=>{
  await F.reset();await click('[data-consent=draft]');input('[name=precautions]','');
  await educationPreview();await click('[data-act=apply-consent-education]');
  check($('[name=precautions]').value.includes('합성 가정 관리'),'교육 자료 적용');
  await kind('euthanasia');await educationPreview();
  check(all('[data-education-target]').length>0&&all('[data-education-target]').every(n=>!n.value),'안락사 임의 자동 매핑');
 });
 await run('교육자료 길이 초과는 적용 전 차단·항목별 제한과 저장 검증 일치',async()=>{await F.reset();await click('[data-consent=draft]');input('[name=necessity]','');input('[name=precautions]','');F.educationLong(true);await click('[data-act=load-consent-education]');await click('[data-education-id=source]');await click('[data-act=apply-consent-education]');check($('[data-education-notice]').textContent.includes('2,000')&&!$('[name=necessity]').value&&!$('[name=precautions]').value,'길이 초과 부분 적용');input('[name=necessity]','긴'.repeat(2001));const before=F.calls.length;await click('[data-act=save-consent-draft]');check(F.calls.length===before&&$('[data-su-message]').textContent.includes('2,000'),'초과 내용을 서버로 저장');check($('[name=necessity]').maxLength===2000&&$('[name=method]').maxLength===6000,'항목 제한 불일치');});
 await run('병원 서식은 바로 선택·현재 비용 보존·선택한 설명만 교체',async()=>{
  await F.reset();await click('[data-consent=draft]');
  input('[name=method]','서식 방법');input('[name=cost]','서식 비용');
  await saveTemplate('선택 적용 서식');
  input('[name=method]','환자별 방법');input('[name=cost]','환자별 비용');
  check($('[data-consent-template]').getClientRects().length,'바로 선택할 서식 누락');
  chooseTemplate('선택 적용 서식');
  check(all('[data-replace-field]').length&&!all('[data-replace-field]:checked').length,'작성한 값이 기본 선택됨');
  await applyOnly(/진료 방법·내용/);
  check($('[name=method]').value==='서식 방법'&&$('[name=cost]').value==='환자별 비용','비용 덮어쓰기');
  await click('[data-act=undo-consent-auto]');check($('[name=method]').value==='환자별 방법','서식 취소 실패');
  await kind('admission');
  check(!Array.from($('[data-consent-template]').options).some(x=>x.textContent.startsWith('선택 적용 서식 ·')),'다른 종류 서식 혼합');
 });
 await run('삭제 완료 안내 유지·즉시 되돌리기 실패 재시도·복원 안내 유지',async()=>{await F.reset();await click('[data-consent=draft]');$('[data-act=delete-consent]').click();await decide('delete');check(!$('[data-consent-feedback]').hidden&&$('[data-consent-feedback]').textContent.includes('휴지통'),'완료 안내 사라짐');F.fail(true);await click('[data-act=undo-consent-delete]');check(F.docs.find(x=>x.id==='draft').deleted&&$('[data-act=undo-consent-delete]'),'실패 복구 소실');F.fail(false);await click('[data-act=undo-consent-delete]');check($('[data-consent-form]')&&!F.docs.find(x=>x.id==='draft').deleted&&$('[data-su-message]').textContent.includes('복원'),'되돌리기 실패');});
 await run('서명란 이름·확인 상태 즉시 표시·누락 항목에 직접 이동',async()=>{await F.reset();await click('[data-consent=draft]');await click('[data-consent-form] [type=submit]');check($('[data-sign=doctor]').getAttribute('aria-label').includes('합성 수의사')&&$('[data-sign=guardian]').getAttribute('aria-label').includes('합성 보호자'),'서명자 이름 없음');await click('[data-act=sign]');check(d().activeElement.name==='oralExplained','누락 항목 이동 실패');$('[name=oralExplained]').click();check($('[data-sign-check-state=oralExplained]').textContent==='확인 완료','확인 상태 지연');draw('doctor');check($('[data-sign-state=doctor]').textContent==='서명 입력 완료','서명 상태 지연');await click('[data-clear-sign=doctor]');check($('[data-sign-state=doctor]').textContent==='직접 서명해주세요.','지우기 상태 지연');});
 await run('검토 중 예정 시각 경과 안내와 서명 입력·저장 차단',async()=>{
  await F.reset();await click('[data-consent=draft]');await click('[type=submit]');
  const clock=frame.contentWindow.Date,now=clock.now;
  try{
   clock.now=()=>now()+3*86400000;
   const issue='[data-sign-document-issues] [data-consent-issue=plannedAt]';
   await wait(()=>$(issue)?.textContent.includes('시각이 지났습니다'));
   draw('doctor');check($('[data-sign-state=doctor]').textContent==='직접 서명해주세요.','만료 후 서명 입력 허용');
   await click('[data-act=sign]');check(!F.calls.some(call=>call.path.endsWith('/sign')),'만료 문서를 서명 요청');
   await click(issue);check($('[data-consent-form]')&&d().activeElement.name==='plannedAt','시각 수정 바로 이동 실패');
  }finally{clock.now=now;}
 });
 await run('긴 설명은 현재 편집란에서 전체를 작성하고 저장 후 그대로 복원',async()=>{
  await F.reset();await click('[data-consent=draft]');
  const text=Array.from({length:40},(_,i)=>'설명 '+i).join('\n'),selector=clinical('method');
  input(selector,text);
  check($(selector).getClientRects().length&&$(selector).value===text,'긴 설명 입력란 또는 값 누락');
  check($('[name=method]').value===text,'원본 반영 실패');await saveAndReopen('draft');
  check($(selector).value===text&&draft().body.method===text,'긴 전문 저장·재개 손실');
 });
 const selectOther=async()=>{input('[data-patient-query]','검색');await click('[data-act=patient-search]');$('[data-patient]').click();};
 await run('환자 변경 취소·설명 유지 후 재확인 상태와 저장·재개',async()=>{
  await F.reset();await click('[data-consent=draft]');await selectOther();await decide('cancel');
  check($('[name=patientName]').value==='합성 환자'&&$('[name=method]').value==='합성 방법','변경 취소 손상');
  $('[data-patient]').click();await decide('keep');
  check($('[name=patientName]').value==='검색 환자'&&$('[name=method]').value==='합성 방법'&&$('[name=cost]').value==='합성 비용','환자 변경 시 설명·비용 손상');
  await saveAndReopen('draft');
  check($('[name=patientName]').value==='검색 환자'&&draft().body.patientReviewFields.length===6,'항목별 재확인 저장 누락');
  await click('[type=submit]');
  check(!$('[data-sign]')&&$('[data-pending-input=guardianAddress]'),'새 환자 필수 정보 누락 허용');
  input('[name=guardianAddress]','새 합성 주소');await click('[type=submit]');
  check($('[data-sign]')&&draft().status==='draft'&&!draft().body.patientReviewFields.length&&!all('.su-sign-panel input:checked').length,'검토 후 서명 준비 또는 동의 상태 오류');
 });
 await run('새 환자 선택 시 설명 비우기·동일 환자 재선택 시 주소 보존',async()=>{await F.reset();await click('[data-consent=draft]');await selectOther();await decide('clear');check(['diagnosis','necessity','method','risks','precautions','cost'].every(k=>!$('[name='+k+']').value)&&!all('[data-review-field]').length,'비우기 범위 오류');check(!$('[name=guardianAddress]').value&&!$('[name=patientNotes]').value,'이전 환자 정보 유지');input('[name=guardianAddress]','유지할 주소');input('[name=patientNotes]','유지할 특이사항');await click('[data-act=patient-change]');await selectOther();await ready();check(!$('[data-consent-dialog]')&&$('[name=guardianAddress]').value==='유지할 주소'&&$('[name=patientNotes]').value==='유지할 특이사항','같은 환자 재선택 손실');await click('[data-act=save-consent-draft]');check(!F.docs.find(x=>x.id==='draft').body.patientReviewFields.length,'비운 내용 재확인 잔존');});
 await run('환자명 직접 변경도 수기 설명·비용 재확인과 저장',async()=>{
  await F.reset();await click('[data-consent=draft]');input('[name=patientName]','다른 합성 환자');
  check($('[name=method]').value==='합성 방법'&&$('[name=cost]').value==='합성 비용','직접 변경 재확인 누락');
  await saveAndReopen('draft');check(draft().body.patientReviewFields.length===6&&draft().body.patientReviewFields.includes('cost'),'직접 변경 상태 미저장');
 });
 await run('더 보기 범위·스크롤·포커스 복원·열었던 문서만 갱신',async()=>{await F.reset();await click('[data-act=more]');check(all('[data-consent]').length===4,'추가 조회 실패');const height=frame.style.height;try{frame.style.height='230px';frame.contentWindow.scrollTo(0,350);await new Promise(r=>frame.contentWindow.requestAnimationFrame(r));const top=$('[data-consent=older]').getBoundingClientRect().top,y=frame.contentWindow.scrollY;check(y>0,'스크롤 검증 위치 없음');await click('[data-consent=older]');const listCalls=F.calls.filter(c=>c.path.includes('/consents?')).length;await click('[data-act=back]');check(all('[data-consent]').length===4&&F.calls.filter(c=>c.path.includes('/consents?')).length===listCalls,'범위 초기화·전체 재조회');check(F.calls.at(-1).path.endsWith('/consents/older'),'열었던 문서 갱신 누락');check(Math.abs($('[data-consent=older]').getBoundingClientRect().top-top)<4&&d().activeElement.dataset.consent==='older','위치·포커스 복원 실패');}finally{frame.style.height=height;}});
 await run('목록 복귀 시 수정 내용 반영·검색 조건 벗어난 문서 제외',async()=>{await F.reset();input('[data-filter=search]','오래된');await wait(()=>$('[data-consent=older]'));await click('[data-consent=older]');input('[name=title]','수정한 입원');await click('[data-act=save-consent-draft]');await click('[data-act=back]');check($('[data-filter=search]').value==='오래된'&&$('[data-consent=older]').textContent.includes('수정한 입원'),'필터·수정 내용 소실');await click('[data-consent=older]');input('[name=patientName]','변경 환자');await click('[data-act=save-consent-draft]');await click('[data-act=back]');check(!all('[data-consent]').length&&$('[data-filter=search]').value==='오래된','필터 벗어난 문서 노출');});
 await run('추가 조회 문서 삭제 후 다른 행 유지·되돌리기 후 복귀',async()=>{await F.reset();await click('[data-act=more]');await click('[data-consent=older]');$('[data-act=delete-consent]').click();await decide('delete');check(all('[data-consent]').length===3&&!$('[data-consent=older]'),'삭제 후 조회 범위 소실');await click('[data-act=undo-consent-delete]');await click('[data-act=back]');check(all('[data-consent]').length===4&&$('[data-consent=older]'),'복원 목록 누락');});
 await run('완료 화면 인쇄 고정·환자 진료명 서명일·명시적 출력 유지',async()=>{
  await F.reset();await click('[data-consent=signed]');
  check(all('[data-act=print]').length===1&&frame.contentWindow.getComputedStyle($('.su-complete-dock')).position==='sticky','완료 인쇄 중복·고정 없음');
  $('[data-act=print]').focus();await click('[data-act=print]');
  await wait(()=>$('[data-preview-print]')&&!$('[data-preview-print]').disabled);
  const paper=$('.su-print-preview iframe'),before=JSON.stringify(F.docs);let printed=0;
  check(paper.contentDocument.title==='합성 환자_합성 수술_2026-11-18','인쇄 파일 제목 불일치');
  check(paper.contentDocument.querySelector('[data-ink-signature=doctor] polyline')&&paper.contentDocument.querySelector('[data-ink-signature=guardian] polyline'),'인쇄 서명 누락');
  paper.contentWindow.print=()=>printed++;await click('[data-preview-print]');check(printed===1,'명시적 인쇄 실패');
  await click('[data-preview-close]');check(d().activeElement===$('[data-act=print]')&&JSON.stringify(F.docs)===before,'인쇄 후 초점 또는 서명 원본 손상');
 });

 await run('교육자료 선택 중 환자 변경 취소는 유지·유지/비우기 변경은 선택 초기화',async()=>{for(const choice of ['keep','clear']){await F.reset();await click('[data-consent=draft]');await educationPreview();await selectOther();await decide('cancel');check($('[data-education-mode]')&&$('[name=species]').value==='개','환자 변경 취소 시 자료 소실');$('[data-patient]').click();await decide(choice);check(!$('[data-act=apply-consent-education]')&&!$('[data-education-preview]').textContent,'이전 환자 자료 적용 가능');check($('[data-education-notice]').textContent.includes('자료 선택을 취소'),'변경 안내 없음');await click('[data-education-id=source]');check(!$('[data-act=apply-consent-education]')&&$('[data-education-notice]').textContent.includes('현재 환자: 고양이'),'다른 종 자료 허용');check($('[name=method]').value===(choice==='clear'?'':'합성 방법'),'기존 설명 처리 손상');}});
 await run('교육자료 선택 후 환자명·종·차트번호·진료명 직접 변경도 초기화',async()=>{for(const [key,value] of [['patientName','새 환자'],['species','고양이'],['chartNumber','새 차트'],['title','새 진료']]){await F.reset();await click('[data-consent=draft]');await educationPreview();input('[name='+key+']',value);check(!$('[data-act=apply-consent-education]')&&$('[data-education-notice]').textContent.includes('다시 선택'),'변경 후 선택 잔존 '+key);}});
 await run('교육자료 적용 직전에도 현재 정보 재검사·대상 일치 자료는 적용',async()=>{await F.reset();await click('[data-consent=draft]');await educationPreview();$('[name=species]').value='고양이';await click('[data-act=apply-consent-education]');check($('[name=method]').value==='합성 방법'&&!$('[data-act=apply-consent-education]'),'적용 시점 확인 누락');input('[name=species]','개');input('[name=precautions]','');await click('[data-education-id=source]');await click('[data-act=apply-consent-education]');check($('[name=precautions]').value.includes('합성 가정 관리'),'일치 자료 적용 불가');});
 await run('종류 선택 뒤 저장 전 목록 복귀를 취소하면 새 초안 유지, 원래 저장본 보존',async()=>{
  await F.reset();await click('[data-consent=draft]');await educationPreview();
  const original=JSON.stringify(draft());await kind('admission');
  check(!$('[data-education-mode]')&&$('[name=kind]').value==='admission','이전 양식의 자료 선택 잔존');
  $('[data-act=back]').click();await decide('cancel');
  check($('[name=kind]').value==='admission'&&JSON.stringify(draft())===original,'계속 작성 시 화면 또는 원래 저장본 손상');
  $('[data-act=back]').click();await decide('discard');await wait(()=>$('[data-consent=draft]'));await click('[data-consent=draft]');
  check($('[name=kind]').value==='surgery'&&$('[name=method]').value==='합성 방법','저장 전 전환이 원래 초안을 변경');
 });
 await run('다른 종류 전환 후 새 양식을 검토하고 기존 초안·서명 보존',async()=>{
  await F.reset();await click('[data-consent=draft]');
  const original=JSON.stringify(draft()),signed=JSON.stringify(draft('signed'));
  await kind('admission');
  check(!$('[name=diagnosis]').value&&!$('[name=cost]').value&&$('[name=patientName]').value==='합성 환자','이전 진료 설명 또는 환자 정보 처리 오류');
  check(JSON.stringify(draft())===original&&JSON.stringify(draft('signed'))===signed,'종류 선택이 저장본을 변경');
  await click('[type=submit]');
  check($('[data-pending-input=diagnosis]')&&$('[data-pending-input=cost]')&&!$('[data-sign]'),'새 양식의 필수 입력 전 서명 허용');
 });
 await run('종류 전환은 새 기본 문구를 쓰고 환자 정보와 기존 서명을 보존',async()=>{
  await F.reset();await click('[data-consent=draft]');await source();await applyOnly(/./);
  const signed=JSON.stringify(draft('signed'));await kind('euthanasia');
  check(['diagnosis','cost'].every(k=>!$('[name='+k+']').value),'이전 종류의 진단·비용 잔존');
  check(['necessity','method','risks','precautions'].every(k=>$('[name='+k+']').value.includes('[입력:')&&$('[data-pending-input='+k+']')),'새 종류 기본 문구 또는 누락 표시 없음');
  check($('[name=patientName]').value==='합성 환자'&&$('[name=guardianAddress]').value==='합성 주소','환자 정보 손상');
  await click('[data-act=save-consent-draft]');
  const created=F.docs[0];
  check(created.id!=='draft'&&created.body.kind==='euthanasia'&&!created.body.generalAnesthesia&&!created.body.emergency&&created.body.patientReviewFields.length===4,'새 종류 저장 불일치');
  check(draft().body.kind==='surgery'&&draft().body.method.startsWith('자동 방법'),'원래 초안의 종류 또는 입력 손상');
  check(JSON.stringify(draft('signed'))===signed,'서명 원본 변경');
 });
 await run('내용 없는 새 동의서는 저장·확인 없이 종류와 기본 제목 변경',async()=>{await F.reset();await click('[data-act=new]');change('[name=kind]','discharge');await ready();check(!$('[data-consent-dialog]')&&$('[name=kind]').value==='discharge'&&$('[name=title]').value==='퇴원 동의서'&&!F.calls.some(c=>c.method==='POST'),'빈 문서 불필요 확인 또는 저장');});
 await run('내용이 있는 새 동의서는 취소·저장 실패 시 그대로 유지하고 성공 후 별도 작성',async()=>{
  await F.reset();await click('[data-act=new]');
  input('[data-patient-query]','검색');await click('[data-act=patient-search]');await click('[data-patient]');
  input('[name=cost]','작성 중 비용');
  const stored=JSON.stringify(F.docs);
  change('[name=kind]','admission');await decide('cancel');
  check($('[name=kind]').value==='surgery'&&$('[name=cost]').value==='작성 중 비용'&&!F.calls.some(c=>c.method==='POST'),'취소 후 입력·종류 변경');
  F.fail(true);change('[name=kind]','admission');await decide('open');await ready();
  check($('[name=kind]').value==='surgery'&&$('[name=cost]').value==='작성 중 비용'&&JSON.stringify(F.docs)===stored,'저장 실패 후 기존 초안 소실');
  F.fail(false);await kind('admission');
  const archived=F.docs[0];
  check(archived.body.kind==='surgery'&&archived.body.cost==='작성 중 비용'&&archived.body.patientId==='synthetic','기존 초안 또는 환자 연결 보관 실패');
  await click('[data-act=save-consent-draft]');
  check(F.docs[0].id!==archived.id&&F.docs[0].body.kind==='admission'&&F.docs[0].body.patientId==='synthetic','새 초안이 기존 기록을 덮거나 연결 누락');
 });
 await run('저장한 초안의 마지막 작성 항목을 지워도 그 편집을 보관',async()=>{
  await F.reset();
  draft().body=frame.contentWindow.ClinicSupport.seedConsentPreset({kind:'surgery',title:'수술 동의서',cost:'기존 비용'});
  await click('[data-consent=draft]');input('[name=cost]','');
  await kind('admission');
  check(draft().body.kind==='surgery'&&!draft().body.cost&&F.calls.filter(c=>c.method==='POST').length===1,'기존 초안의 삭제한 입력이 보관되지 않음');
 });
 await run('서식 적용 취소는 선택·안내 정리·같은 서식 재선택·기존 입력 보존',async()=>{await F.reset();await click('[data-consent=draft]');await click('[data-loader-tab=template]');const option=[...$('[data-consent-template]').options].find(x=>x.textContent.startsWith('선택 적용 서식 ·'));check(option,'검증 서식 없음');change('[data-consent-template]',option.value);await click('[data-act=cancel-consent-replacement]');check($('[data-consent-template]').value===''&&!$('[data-consent-replacement]').textContent,'취소 상태 잔존');check($('[data-consent-auto-status]').textContent.includes('적용 취소')&&!$('[data-consent-auto-status]').textContent.includes('선택해주세요'),'취소 안내 불일치');check($('[name=method]').value==='합성 방법'&&$('[name=cost]').value==='합성 비용'&&d().activeElement.matches('[data-consent-template]'),'취소 입력·포커스 손상');change('[data-consent-template]',option.value);check(all('[data-replace-field]').length>0,'같은 서식 재선택 불가');await click('[data-act=cancel-consent-replacement]');await source();await click('[data-act=cancel-consent-replacement]');check(!$('[data-consent-replacement]').textContent&&$('[data-consent-auto-status]').textContent.includes('적용 취소'),'승인 설명 취소 상태 잔존');});
 await run('진료지원 메뉴 순서와 기존 경로 유지',async()=>{const html=await(await fetch('../index.html')).text(),page=new DOMParser().parseFromString(html,'text/html'),keys=[...page.querySelectorAll('[data-nav-group=clinical] [data-tab]')].map(n=>n.dataset.tab);check(keys.join(',')==='calc,ward,bookings,ledger,consents,protocols','메뉴 순서 '+keys.join(','));});

 await run('기본 프리셋 자동 입력·종류 전환·진단 비용 동의 미선택',async()=>{
  await F.reset();await click('[data-act=new]');
  for(const type of ['surgery','transfusion','admission','discharge','euthanasia','other']){
   if($('[name=kind]').value!==type){change('[name=kind]',type);await ready();}
   check(!$('[data-consent-dialog]')&&$('[name=kind]').value===type,'수정하지 않은 기본 문구 변경 확인 '+type);
   check(['necessity','method','risks','precautions'].every(key=>$('[name='+key+']').value.includes('[입력:')&&$('[data-pending-input='+key+']')),'기본 문구 또는 필수 입력 안내 누락 '+type);
   check(!$('[name=diagnosis]').value&&!$('[name=cost]').value&&!all('input[type=checkbox]:checked').length,'진단·비용·마취·동의 자동 입력');
  }
  await click('[data-act=save-consent-draft]');const body=F.docs[0].body;
  check(body.patientReviewFields.length===4&&Object.keys(body.explanationSources).length===4,'기본 문구 출처 또는 검토 상태 미저장');
 });
 await run('기본 문구 미작성 상태는 서명 차단·완성 후 서명 준비',async()=>{
  await F.reset();await click('[data-act=new]');
  for(const [key,value] of Object.entries(F.complete()))if(!['necessity','method','risks','precautions','generalAnesthesia'].includes(key)&&$('[name='+key+']'))input('[name='+key+']',value);
  await click('[type=submit]');
  check($('[data-consent-form]')&&$('[data-pending-input=method]')&&!$('[data-sign]'),'미작성 서명 허용');
  check(F.docs[0].body.patientReviewFields.length===4,'미작성 상태 미저장');
  const completion=F.complete();for(const key of ['necessity','method','risks','precautions'])input(clinical(key),completion[key]);
  await click('[type=submit]');
  check($('.su-document')&&$('[data-sign]')&&F.docs[0].status==='draft'&&!F.docs[0].body.patientReviewFields.length,'완성 후 검토·서명 준비 실패');
  check(!all('.su-sign-panel input:checked').length&&all('.su-clause').every(n=>!n.textContent.includes('[입력:')),'동의 자동 체크·미완성 출력');
 });
 await run('기본 문구 재적용은 빈 항목만·저장 재개·수동 내용 보존',async()=>{
  await F.reset();await click('[data-consent=draft]');input(clinical('method'),'');
  await click('[data-act=fill-consent-preset]');
  const method=$('[name=method]').value;
  check(method.includes('이번 수술의 내용')&&method.includes('[입력:')&&$('[name=risks]').value==='합성 위험'&&$('[name=cost]').value==='합성 비용','기본 문구 또는 수기 설명 덮음');
  await saveAndReopen('draft');
  check($('[name=method]').value===method&&draft().body.patientReviewFields.includes('method')&&$('[data-pending-input=method]'),'프리셋 재개 손상');
 });
 await run('마취 문구 추가·중복 방지·기존 내용 출처 및 되돌리기',async()=>{
  await F.reset();await click('[data-consent=draft]');await source();await applyOnly(/./);
  await click('[data-act=save-consent-draft]');const before=$('[name=method]').value,prior=[...draft().body.patientReviewFields].sort().join();
  await click('[data-act=add-consent-anesthesia]');const added=$('[name=method]').value;
  check(added.startsWith(before)&&added.includes('마취·진정 설명'),'기존 설명 손상');
  check($('[data-explanation-source=method]').textContent.includes('합성 질환 수술 설명')&&$('[data-explanation-source=method]').textContent.includes('마취·진정'),'출처 소실');
  await click('[data-act=save-consent-draft]');check(['method','risks','precautions'].every(key=>draft().body.patientReviewFields.includes(key)),'마취 설명 검토 항목 누락');
  const add=$('[data-act=add-consent-anesthesia]');
  check(!add,'이미 적용된 마취 설명 추가 버튼 잔존');
  await click('[data-act=undo-consent-auto]');
  await click('[data-act=save-consent-draft]');check($('[name=method]').value===before&&[...draft().body.patientReviewFields].sort().join()===prior,'마취 되돌리기 손상');
 });
 await run('마취 추가 길이 초과는 전체 유지·입원에 마취 자동 추가 없음',async()=>{
  await F.reset();await click('[data-consent=draft]');input(clinical('precautions'),'긴'.repeat(5990));
  const method=$('[name=method]').value;await click('[data-act=add-consent-anesthesia]');
  check($('[name=method]').value===method&&$('[name=precautions]').value.length===5990&&$('[data-su-message]').textContent.includes('초과'),'마취 부분 적용');
  await kind('admission');check(!$('[data-act=add-consent-anesthesia]')&&!$('[name=generalAnesthesia]')?.checked,'입원에 마취 추가 노출');
 });
 await run('수정한 기본 문구는 질환 설명과 비교하고 선택을 해제하면 유지',async()=>{
  await F.reset();await click('[data-act=new]');input(clinical('method'),'환자별 수술 범위');await source();
  check(all('[data-replace-field]').length===6&&$('[name=method]').value==='환자별 수술 범위','진료명·설명 비교 누락 또는 미리 덮어씀');
  await applyOnly(/^(?!.*진료 방법·내용).+$/);
  check($('[name=method]').value==='환자별 수술 범위'&&$('[name=risks]').value==='자동 위험','선택 교체 손상');
 });
 await run('통합 문장에 쓴 환자별 설명·여러 줄·미완성 표시 저장 후 복원',async()=>{
  await F.reset();await click('[data-act=new]');
  const method=clinical('method'),necessity=clinical('necessity');
  const base=$(method).value.replace(/\[입력\s*:[^\]]*\]/,'합성 수술명');
  input(method,base);input(necessity,'첫 줄\n둘째 줄');
  check($('[name=method]').value.includes('합성 수술명')&&$('[name=necessity]').value==='첫 줄\n둘째 줄','문장 또는 여러 줄 손실');
  await saveAndReopen();
  check($(method).value===base&&$(necessity).value==='첫 줄\n둘째 줄'&&$('[data-pending-input=risks]'),'저장 재개 또는 남은 필수 입력 표시 손실');
 });
 await run('조건부 문구는 선택 시에만 입력·출력하고 저장 후 선택 복원',async()=>{await F.reset();await click('[data-act=new]');change('[name=kind]','discharge');await ready();const toggle='[data-draft-option=necessity]',q='[data-draft-input=necessity][data-index="3"]';check(!$(toggle).checked&&!$('[name=necessity]').value.includes('치료를 마치기 전'),'불필요 항목 기본 포함');await click(toggle);input(q,'합성 조기 퇴원 협의');check($('[name=necessity]').value.includes('합성 조기 퇴원 협의'),'선택 미반영');await click('[data-act=save-consent-draft]');const id=F.docs[0].id;await click('[data-act=back]');await click('[data-consent="'+id+'"]');check($(toggle).checked&&$(q).value==='합성 조기 퇴원 협의','조건부 값 복원 실패');await click(toggle);check(!$('[name=necessity]').value.includes('조기 퇴원 협의')&&$(q).closest('label').hidden,'제외 문구 출력');});
 await run('교육자료 기본 적용은 수정하지 않은 프리셋을 교체하고 비용 보존',async()=>{
  await F.reset();await click('[data-act=new]');const before=$('[name=method]').value;input('[name=cost]','보존할 비용');
  await educationPreview();await click('[data-act=apply-consent-education]');
  check($('[name=method]').value==='수술 방법\n합성 수술 과정'&&$('[name=precautions]').value.includes('합성 가정 관리'),'채워진 기본 문구 교체 실패');
  check($('[name=cost]').value==='보존할 비용'&&!$('[data-act=apply-consent-replacement]'),'불필요 비교 또는 비용 변경');
  check($('[data-explanation-source=method]').textContent.includes('합성 수술 안내'),'자료 출처 미표시');
  await click('[data-act=undo-consent-auto]');check($(clinical('method')).value===before&&$('[name=method]').value.includes('[입력:'),'교육자료 적용 취소 실패');
 });
 await run('교육자료 기본 적용은 수정한 문장을 보존하고 나머지 기본 문구만 교체',async()=>{
  await F.reset();await click('[data-act=new]');
  input(clinical('method'),$(clinical('method')).value.replace(/\[입력\s*:[^\]]*\]/,'보존할 환자별 수술'));
  const before=$('[name=method]').value;
  await educationPreview();await click('[data-act=apply-consent-education]');
  check($('[name=method]').value===before&&$('[name=precautions]').value.includes('합성 가정 관리'),'수기 변경 덮음');
 });
 await run('수기 설명만 있으면 교육자료 비교에서 직접 선택한 항목만 교체',async()=>{
  await F.reset();await click('[data-consent=draft]');await educationPreview();await click('[data-act=apply-consent-education]');
  check(all('[data-replace-field]').length===2&&!all('[data-replace-field]:checked').length,'수기 항목 기본 선택');
  await applyOnly(/진료 방법·내용/);
  check($('[name=method]').value.includes('합성 수술 과정')&&$('[name=precautions]').value==='합성 주의'&&$('[name=cost]').value==='합성 비용','선택 외 교체');
 });
 await run('마취 계획·통합 설명·전신마취 여부를 함께 반영하고 저장 후 복원',async()=>{
  await F.reset();await click('[data-act=new]');const base=$('[name=method]').value;
  change('[data-anesthesia-plan]','general');await ready();
  check($('[name=generalAnesthesia]').checked&&$('[name=method]').value.includes('선택한 마취 계획: 전신마취'),'전신마취 연결 실패');
  const anesthesia=clinical('method','anesthesia');
  check($(anesthesia).matches('[data-combined-explanation]')&&$(anesthesia).getClientRects().length,'현재 마취 설명 편집란 없음');
  input(anesthesia,'합성 마취 방법');change('[data-anesthesia-plan]','sedation');
  await wait(()=>$('[data-anesthesia-comparison-apply]'));await click('[data-anesthesia-comparison-apply]');
  check(!$('[name=generalAnesthesia]').checked&&$('[name=method]').value.includes('선택한 마취 계획: 진정')&&$(anesthesia).value==='합성 마취 방법','진정 변경 시 설명 손실');
  await saveAndReopen();
  check($('[data-anesthesia-plan]').value==='sedation'&&$(anesthesia).value==='합성 마취 방법','마취 계획 복원 실패');
  change('[data-anesthesia-plan]','none');await decide('cancel');check($('[data-anesthesia-plan]').value==='sedation','취소 후 선택 변경');
  change('[data-anesthesia-plan]','none');await decide('remove');
  check($('[name=method]').value===base&&$('[data-anesthesia-plan]').value==='none','마취 제외 시 기존 설명 손실');
 });
 await run('저장된 마취 계획과 설명이 불일치하면 안내하고 서명 차단',async()=>{
  await F.reset();draft().body.method='합성 진료 설명\n선택한 마취 계획: 진정';
  await click('[data-consent=draft]');
  check($('[data-anesthesia-plan]').value==='review'&&$('[data-anesthesia-notice]').textContent.includes('실제 계획'),'불일치 안내 누락');
  await click('[type=submit]');
  check(!$('[data-sign]')&&$('[data-pending-input=generalAnesthesia]'),'불일치 서명 허용');
 });
 await run('설명 전문 직접 수정은 이전 입력칸을 강제로 복원하지 않고 유지',async()=>{
  await F.reset();await click('[data-act=new]');const selector=clinical('method');
  input(selector,'직접 재작성한 환자별 설명');
  check($(selector).getClientRects().length&&!all('[data-short-key=method]').length,'직접 수정 뒤 이전 입력칸 잔존');
  await saveAndReopen();
  check($(selector).value==='직접 재작성한 환자별 설명'&&$('[name=method]').value==='직접 재작성한 환자별 설명','직접 수정 저장 손실');
 });
 await run('한 번의 환자별 확인 후 재수정하면 해당 설명만 재확인',async()=>{
  await F.reset();await click('[data-act=new]');
  for(const [key,value] of Object.entries(F.complete()))if(!['necessity','method','risks','precautions','generalAnesthesia'].includes(key)&&$('[name='+key+']'))input('[name='+key+']',value);
  replacePlaceholders('합성 환자별 설명');await click('[type=submit]');
  check($('[data-sign]')&&!F.docs[0].body.patientReviewFields.length,'완성 후 확인 누락');
  await click('[data-act=edit]');
  input(clinical('method'),$(clinical('method')).value+'\n추가 확인한 내용');
  check($(clinical('method')).value.includes('추가 확인한 내용'),'직접 수정한 내용이 반영되지 않음');
  await click('[data-act=save-consent-draft]');check(F.docs[0].body.patientReviewFields.join()==='method','해당 항목 재확인 상태 미저장');
 });
 for(const width of [390,1200])await run('환자별 입력 화면 '+width+' · 통합 설명과 입력 폭',async()=>{
  frame.style.width=width+'px';await F.reset();await click('[data-act=new]');change('[data-anesthesia-plan]','general');await ready();
  const fields=all('[data-combined-explanation]').filter(node=>node.getClientRects().length);
  check(fields.length>=7&&fields.filter(node=>node.dataset.surgeryKey==='method').length===2,'수술 본문과 마취 계획 통합 입력란 누락');
  check(fields.every(node=>node.clientWidth>0&&getComputedStyle(node).whiteSpace!=='nowrap')&&d().documentElement.scrollWidth<=frame.clientWidth+1,'입력란 줄바꿈 또는 폭 손상');
 });
 await run('과거 서명 문서는 기본 문구 변경 없이 표시',async()=>{await F.reset();const before=JSON.stringify(F.docs.find(x=>x.id==='signed'));await click('[data-consent=signed]');check(!$('.su-consent-presets')&&!$('.su-document').textContent.includes('[입력:'),'서명 원본에 기본 문구 삽입');check(JSON.stringify(F.docs.find(x=>x.id==='signed'))===before,'서명 원본 변경');});
 await run('읽기 전용 사용자에게 저장·삭제·복원 노출 안 함',async()=>{await F.reset({reader:true});check(!$('[data-act=new]'),'쓰기 노출');await click('[data-consent=draft]');check(!$('[data-consent-form]')&&!$('[data-act=delete-consent]')&&!$('[data-act=sign]'),'읽기 권한 위반');});
 for(const width of [390,1200])await run('화면 폭 '+width+' · 가로 넘침과 마지막 단계에서 저장',async()=>{
  frame.style.width=width+'px';await F.reset();await click('[data-act=new]');await source();await kind('admission');
  const dock=$('[data-surgery-section="6"] .su-consent-dock');
  check(dock?.querySelector('[data-act=save-consent-draft]')&&dock.querySelector('[type=submit]'),'마지막 입력 단계에 저장·검토 동작 누락');
  check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');
  await click('[data-act=save-consent-draft]');check(F.docs[0].body.kind==='admission','현재 종류로 저장되지 않음');
 });
 await run('편집란에서 기본 설명을 바로 보고 빈 항목만 다시 채우기',async()=>{
  await F.reset();await click('[data-act=new]');const method=clinical('method'),risk=clinical('risks');
  check($(method).getClientRects().length&&$(method).value.includes('[입력:'),'기본 설명 표시 누락');
  check($('[data-act=fill-consent-preset]').hidden,'이미 채워진 상태의 적용 버튼 노출');
  input(risk,'');check(!$('[data-act=fill-consent-preset]').hidden&&$('[data-preset-status]').textContent.includes('1개'),'빈 항목 인식 실패');
  await click('[data-act=fill-consent-preset]');
  check($(risk).value.includes('통증, 출혈')&&$('[data-act=fill-consent-preset]').hidden,'재삽입 후 표시 불일치');
  input(method,$(method).value.replace(/\[입력\s*:[^\]]*\]/,'보이는 수술명'));
  check($('[name=method]').value.includes('보이는 수술명'),'편집 내용 원문 반영 실패');
 });
 await run('검토 화면 전 저장 실패 시 원본·미확정 입력 유지와 재시도',async()=>{
  await F.reset();await click('[data-consent=draft]');input(clinical('method'),'합성 검토 수정');
  const before=JSON.stringify(draft());F.fail(true);await click('[type=submit]');
  check(JSON.stringify(draft())===before&&!$('.su-document')&&!$('[data-sign]')&&$(clinical('method')).value==='합성 검토 수정','실패 시 기존 내용 또는 상태 손상');
  F.fail(false);await click('[type=submit]');
  check($('.su-document').textContent.includes('합성 검토 수정')&&$('[data-sign]')&&draft().status==='draft','재시도 후 전문·서명 준비 실패');
  check(!all('.su-sign-panel input:checked').length&&!F.calls.some(call=>call.path.endsWith('/sign')),'설명 동의 또는 서명 자동 저장');
 });
 await run('수술명·병원 연락처 재사용은 미작성 임상 정보를 남기고 수기 수정 보존',async()=>{
  await F.reset();await click('[data-act=new]');input('[name=title]','합성 슬개골 수술');
  const method=clinical('method'),reuse=method+' ~ [data-combined-tools] button';
  const useTitle=()=>all(reuse).find(button=>!button.hidden&&button.textContent.includes('수술명'));
  check(useTitle(),'수술명 가져오기 없음');const writes=F.calls.filter(call=>call.method==='POST').length;
  useTitle().click();await ready();
  check($('[data-consent-form]')&&F.calls.filter(call=>call.method==='POST').length===writes,'수술명 가져오기가 초안 저장·검토를 시작함');
  check($(method).value.includes('합성 슬개골 수술')&&$(method).value.includes('[입력:') ,'수술명 또는 미작성 범위 손상');
  input('[name=title]','변경한 제목');
  check($(method).value.includes('합성 슬개골 수술')&&!useTitle(),'기존 수술명 덮어쓰기');
  await kind('admission');
  const phone=all('[data-reuse-info=precautions]').find(button=>button.textContent.includes('병원 연락처'));
  check(phone,'입원 안내 연락처 가져오기 없음');phone.click();
  const text=$('[name=precautions]').value;
  check(text.includes('0310000000')&&text.includes('[입력:'),'연락처 재사용 또는 미작성 안내 손상');
 });
 await run('입원 보호자 정보 재사용·직접 입력 연락처 보존',async()=>{await F.reset();await click('[data-act=new]');change('[name=kind]','admission');await ready();input('[name=guardianName]','합성 보호자');input('[name=guardianPhone]','01000000000');const q='[data-reuse-info=precautions][data-index="3"]';await click(q);check($('[name=precautions]').value.includes('합성 보호자 · 01000000000'),'보호자 정보 미반영');input('[data-draft-input=precautions][data-index="3"]','다른 연락 담당자');input('[name=guardianPhone]','01000000001');check($('[name=precautions]').value.includes('다른 연락 담당자')&&!$(q),'직접 수정 덮어쓰기');});
 await run('퇴원약 없음은 복약 문구 제외·저장 재개·있음은 복약 안내 복원',async()=>{await F.reset();await click('[data-act=new]');change('[name=kind]','discharge');await ready();change('[data-discharge-medication]','none');await ready();check($('[name=method]').value.includes('사용 기간: 없음')&&!$('[name=method]').value.includes('약은 안내받은'),'약 없음에도 복약 안내');check(!$('[data-draft-preview=method]').textContent.includes('약은 안내받은'),'미리보기 조건 불일치');await click('[data-act=save-consent-draft]');const id=F.docs[0].id;await click('[data-act=back]');await click('[data-consent="'+id+'"]');check($('[data-discharge-medication]').value==='none','약 없음 저장 실패');change('[data-discharge-medication]','yes');await ready();input('[data-draft-input=method][data-index="1"]','합성 약물·용법·기간');check($('[name=method]').value.includes('약은 안내받은'),'약 있음 안내 미복원');change('[data-discharge-medication]','none');await decide('cancel');check($('[name=method]').value.includes('합성 약물·용법·기간'),'약 변경 취소 손상');change('[data-discharge-medication]','none');await decide('none');check(!$('[name=method]').value.includes('합성 약물')&&!$('[name=method]').value.includes('약은 안내받은'),'약 없음 변경 실패');});

 await run('질환명과 정확한 수술명 검색 모두 선택 뒤 적용',async()=>{await F.reset();await click('[data-act=new]');input('[name=species]','개');input('[data-consent-auto-query]','합성 질환');const before=$('[name=method]').value;await click('[data-act=auto-consent-fill]');check($('[data-consent-auto-choice]')&&$('[name=method]').value===before,'질환으로 처치 결정');await click('[data-consent-auto-choice]');await applyInitialComparison();check($('[name=method]').value.startsWith('자동 방법')&&$('[name=title]').value==='합성 질환 수술 설명','선택·진료명 미적용');await F.reset();await click('[data-act=new]');input('[name=species]','개');input('[name=title]','합성 교정술');await click('[data-act=auto-consent-fill]');check($('[data-consent-auto-choice]')&&$('[data-consent-auto-choice] b').textContent==='합성 교정술','수술명 검색 실패');await click('[data-consent-auto-choice]');await applyInitialComparison();check($('[name=method]').value.startsWith('자동 방법'),'선택한 수술 설명 미적용');});
 for(const width of [390,1200])await run('빈 동의서 승인 설명 비교·선택 반영·취소 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();await click('[data-act=new]');
  input('[name=cost]','이번 환자 비용');
  const fields=['title','diagnosis','necessity','method','risks','precautions','cost'];
  const snapshot=()=>Object.fromEntries(fields.map(key=>[key,$('[name='+key+']').value]));
  const before=snapshot(),saved=JSON.stringify(F.docs);
  await source(false);
  const apply=$('[data-act=apply-consent-replacement]');
  check(apply?.disabled&&all('[data-replace-field]').length===6&&!$('[data-replace-field]:checked'),'비교 없음 또는 처음부터 적용 선택됨');
  check(JSON.stringify(snapshot())===JSON.stringify(before),'비교를 열면서 입력 변경');
  const candidate=$('[data-replace-field=method]').closest('.su-replace-row').querySelector('[data-replace-incoming]').textContent;
  check(candidate.startsWith('자동 방법'),'비교에 승인 원문 누락');
  await click('[data-act=cancel-consent-replacement]');
  check(JSON.stringify(snapshot())===JSON.stringify(before)&&$('[data-consent-auto-choice]'),'취소 시 입력 또는 검색 결과 소실');
  await click('[data-consent-auto-choice]');
  const method=$('[data-replace-field=method]');method.click();
  check(!$('[data-act=apply-consent-replacement]').disabled,'선택 뒤에도 적용 불가');
  method.click();check($('[data-act=apply-consent-replacement]').disabled,'선택 해제 후 적용 가능');
  method.click();await click('[data-act=apply-consent-replacement]');
  const after=snapshot();
  check(after.method===candidate&&fields.filter(key=>after[key]!==before[key]).join(',')==='method','선택하지 않은 항목 변경');
  check(!F.calls.some(call=>call.method==='POST')&&JSON.stringify(F.docs)===saved,'비교 또는 적용 시 저장된 문서 변경');
  await click('[data-act=undo-consent-auto]');
  check(JSON.stringify(snapshot())===JSON.stringify(before),'최근 적용 취소 후 입력 소실');
 });
 await run('후보 선택 전 검색·동물종 변경은 이전 추천을 무효화',async()=>{await F.reset();await click('[data-act=new]');input('[name=species]','개');input('[data-consent-auto-query]','합성 질환');await click('[data-act=auto-consent-fill]');input('[name=species]','고양이');check(!$('[data-consent-auto-choice]'),'이전 동물종 후보 유지');await click('[data-act=auto-consent-fill]');check(!$('[data-consent-auto-choice]')&&$('[data-consent-auto-status]').textContent.includes('일치하는 설명이 없습니다'),'대상 불일치 적용');input('[name=species]','개');await click('[data-act=auto-consent-fill]');input('[data-consent-auto-query]','다른 질환');check(!$('[data-consent-auto-choice]'),'이전 검색 후보 유지');});
 for(const width of [390,1200])await run('작성 중 승인 설명 비교에서 수정 항목만 선택 해제 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();await click('[data-consent=draft]');
  const stored=JSON.stringify(F.docs);input('[name=cost]','보존할 합성 비용');input('[name=necessity]','');await source(false);
  const choice=key=>$('[data-replace-field='+key+']'),row=key=>choice(key).closest('.su-replace-row');
  check(!all('[data-replace-field]:checked').length&&$('[data-act=apply-consent-replacement]').disabled,'이미 작성한 항목이 기본 선택됨');
  choice('method').click();choice('risks').click();choice('diagnosis').click();
  input(clinical('method'),'비교 중 직접 작성한 수술 방법');
  input('[name=diagnosis]','비교 중 직접 작성한 진단');
  check(!choice('method').checked&&!choice('diagnosis').checked&&choice('risks').checked,'바뀌지 않은 선택이 해제됨');
  check(row('method').querySelector('[data-replace-current]').textContent==='비교 중 직접 작성한 수술 방법'&&row('diagnosis').querySelector('[data-replace-current]').textContent==='비교 중 직접 작성한 진단','비교표가 예전 입력을 표시');
  check(!$('[data-replace-updates]').hidden&&all('[data-jump-consent-replacement]').map(n=>n.dataset.jumpConsentReplacement).sort().join(',')==='diagnosis,method','적용 옆에 바뀐 항목만 표시되지 않음');
  await click('[data-jump-consent-replacement=method]');
  check(d().activeElement===choice('method')&&choice('risks').checked&&!choice('method').checked,'바뀐 항목 이동이 선택을 변경');
  await click('[data-act=apply-consent-replacement]');
  check($('[name=risks]').value==='자동 위험'&&$('[name=method]').value==='비교 중 직접 작성한 수술 방법'&&$('[name=diagnosis]').value==='비교 중 직접 작성한 진단'&&$('[name=necessity]').value===''&&$('[name=cost]').value==='보존할 합성 비용','선택 밖의 입력에 반영됨');
  check(JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'저장된 동의서 또는 서명 변경');
 });
 await run('적용 직전 연결 실패는 같은 비교에서 선택 유지·재시도',async()=>{
  await F.reset();await click('[data-consent=draft]');await source(false);
  const method=$('[data-replace-field=method]'),stored=JSON.stringify(F.docs);
  const apply=$('[data-act=apply-consent-replacement]');method.click();apply.focus();
  F.autoMode('detail-fail');await click('[data-act=apply-consent-replacement]');
  const notice=$('[data-replace-apply-error]');
  check(method.isConnected&&method.checked&&$('[name=method]').value==='합성 방법'&&!apply.disabled&&$('[data-act=refresh-consent-comparison-sources]').hidden,'조회 실패에 입력 또는 선택 손실');
  check(d().activeElement===notice&&notice.textContent.includes('다시 적용')&&notice.nextElementSibling.querySelector('button')===apply,'오류 안내로 초점이 이동하지 않거나 재시도 버튼과 순서가 맞지 않음');
  F.autoMode('normal');await click('[data-act=apply-consent-replacement]');
  check($('[name=method]').value.startsWith('자동 방법')&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'복구 후 반영 실패 또는 원본 변경');
 });
 for(const width of [390,1200])await run('최신 설명 조회 실패 때 선택이 없으면 비교 항목으로 이동 '+width,async()=>{
  frame.style.width=width+'px';await F.reset();await click(width===390?'[data-act=new]':'[data-consent=draft]');await source(false);
  input('[name=cost]','보존할 가상 비용');
  const apply=$('[data-act=apply-consent-replacement]'),method=$('[data-replace-field=method]');
  const stored=JSON.stringify(F.docs),before=$('[name=method]').value;
  method.click();F.autoMode('detail-fail');F.delay(180);apply.focus();apply.click();
  await wait(()=>$('[data-consent-auto-status]').textContent.includes('최신 승인 상태를 확인'));
  method.click();await ready();F.delay(0);
  const notice=$('[data-replace-apply-error]'),reselect=$('[data-replace-reselect]'),first=$('[data-replace-field]:not(:disabled)');
  check(apply.disabled&&!reselect.hidden&&d().activeElement===notice&&notice.textContent.includes('반영할 항목을 다시 선택'),'선택을 모두 해제했을 때 오류 안내 또는 비교 복귀 누락');
  const tab=new frame.contentWindow.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});
  notice.dispatchEvent(tab);
  check(tab.defaultPrevented&&d().activeElement===first&&!first.checked,'오류 안내에서 Tab이 비교 항목으로 이동하지 않거나 자동으로 선택됨');
  notice.focus();reselect.click();
  check(d().activeElement===first&&!first.checked,'비교 항목으로 버튼이 첫 항목을 열지 못하거나 선택을 바꿈');
  method.click();
  check(!apply.disabled&&reselect.hidden&&notice.textContent.includes('다시 적용'),'다시 선택한 뒤 기존 오류 안내와 재시도 동작이 갱신되지 않음');
  check($('[name=method]').value===before&&$('[name=cost]').value==='보존할 가상 비용'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'재시도 전 작성 내용이나 저장된 기록이 변경됨');
  F.autoMode('normal');await click('[data-act=apply-consent-replacement]');
  check($('[name=method]').value.startsWith('자동 방법')&&$('[name=cost]').value==='보존할 가상 비용'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'재시도에서 선택한 항목 외 입력이나 저장 기록 변경');
 });
 for(const width of [390,1200])await run('공개 중단된 비교에서 적용 차단과 최신 목록 복귀 '+width,async()=>{
  frame.style.width=width+'px';await F.reset();await click(width===390?'[data-act=new]':'[data-consent=draft]');await source(false);
  const form=$('[data-consent-form]'),original=$('[name=method]').value,stored=JSON.stringify(F.docs);
  const method=$('[data-replace-field=method]'),apply=$('[data-act=apply-consent-replacement]');method.click();
  F.autoMode('unpublished');await click('[data-act=apply-consent-replacement]');
  const refresh=$('[data-act=refresh-consent-comparison-sources]');
  const unavailable=$('[data-replace-unavailable]');
  check(apply.disabled&&!refresh.hidden&&!unavailable.hidden&&d().activeElement===unavailable&&$('[name=method]').value===original,'공개 중단 안내로의 초점 또는 적용 차단 누락');
  method.click();method.click();
  check(apply.disabled&&method.checked,'선택을 바꾸자 공개 중단 적용이 다시 활성화됨');
  input('[name=cost]','목록 조회 전 합성 메모');
  F.autoMode('fail');F.delay(120);refresh.focus();refresh.click();
  await wait(()=>$('[data-replace-reload-status]').textContent.includes('확인하는 중'));
  input('[name=cost]','목록 조회 뒤 보존할 합성 입력');await ready();F.delay(0);
  check(apply.isConnected&&apply.disabled&&refresh.isConnected&&method.checked&&d().activeElement===refresh,'목록 조회 실패 후 같은 비교와 선택을 잃음');
  check(refresh.textContent==='최신 목록 다시 조회'&&$('[data-replace-reload-status]').textContent.includes('불러오지 못했습니다')&&$('[name=cost]').value==='목록 조회 뒤 보존할 합성 입력','같은 화면에 실패 또는 재시도 안내 없음');
  F.autoMode(width===390?'none':'normal');await click('[data-act=refresh-consent-comparison-sources]');
  check(form===$('[data-consent-form]')&&$('[data-consent-auto-query]').value==='합성 질환'&&!$('[data-act=apply-consent-replacement]')&&$('[name=method]').value===original&&$('[name=cost]').value==='목록 조회 뒤 보존할 합성 입력','최신 목록을 열면서 검색 또는 작성 입력 소실');
  if(width===390)check(!$('[data-consent-auto-choice]')&&d().activeElement===$('[data-act=refresh-consent-sources]'),'최신 목록에 자료가 없을 때 재조회 위치 누락');
  else check(d().activeElement===$('[data-consent-auto-choice]'),'최신 결과로 초점 이동 실패');
  check(JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'저장된 동의서 또는 서명 변경');
 });
 await run('적용 직전 승인 본문에서 바뀐 항목만 갱신',async()=>{
  await F.reset();await click('[data-consent=draft]');await source(false);
  const method=$('[data-replace-field=method]'),risk=$('[data-replace-field=risks]');
  method.click();risk.click();F.autoMode('changed-risk');await click('[data-act=apply-consent-replacement]');
  check(method.isConnected&&method.checked&&!risk.checked,'승인 변경 후 다른 선택 손실');
  check(risk.closest('.su-replace-row').querySelector('[data-replace-incoming]').textContent==='수정 승인한 가상 위험','최신 승인 내용 누락');
  check($('[name=method]').value==='합성 방법'&&$('[name=risks]').value==='합성 위험','변경 확인 전에 초안이 바뀜');
  check(all('[data-jump-consent-replacement]').length===1&&$('[data-jump-consent-replacement=risks]'),'승인 변경 항목 바로가기 누락');
  await click('[data-jump-consent-replacement=risks]');check(d().activeElement===risk&&method.checked&&!risk.checked,'승인 변경 항목 이동 중 선택 변경');
  await click('[data-act=apply-consent-replacement]');
  check($('[name=method]').value.startsWith('자동 방법')&&$('[name=risks]').value==='합성 위험','최신 확인 뒤 선택 반영 오류');
 });
 for(const width of [390,1200])await run('최신 설명 길이 초과 사유를 적용 옆에 표시하고 다른 선택은 유지 '+width,async()=>{
  frame.style.width=width+'px';await F.reset();await click('[data-consent=draft]');await source(false);
  const method=$('[data-replace-field=method]'),risk=$('[data-replace-field=risks]'),stored=JSON.stringify(F.docs);
  method.click();risk.click();F.autoMode('over-limit');await click('[data-act=apply-consent-replacement]');
  const excluded=$('[data-replace-exclusions]');
  check(!excluded.hidden&&excluded.closest('[data-replace-footer]').contains($('[data-act=apply-consent-replacement]'))&&excluded.textContent.includes('진료 방법·내용')&&excluded.textContent.includes('한도 '+(6000).toLocaleString()+'자')&&excluded.textContent.includes('자 초과'),'적용 옆 항목명·한도·제외 이유 누락');
  check(method.disabled&&!method.checked&&risk.checked&&$('[name=method]').value==='합성 방법'&&$('[name=risks]').value==='합성 위험','길이 초과 시 나머지 선택이나 작성 값 손실');
  F.autoMode('normal');await click('[data-act=apply-consent-replacement]');
  check(excluded.hidden&&!method.disabled&&!method.checked&&risk.checked,'승인 문구가 한도 이하로 돌아온 뒤 표시 또는 선택 오류');
  await click('[data-act=apply-consent-replacement]');
  check($('[name=method]').value==='합성 방법'&&$('[name=risks]').value==='자동 위험'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'선택 밖 항목 또는 저장된 기록 변경');
 });
 await run('승인 상태를 조회하는 동안 수정해도 작성 내용과 나머지 선택 유지',async()=>{
  await F.reset();await click('[data-consent=draft]');await source(false);
  const method=$('[data-replace-field=method]'),risk=$('[data-replace-field=risks]');
  method.click();risk.click();F.delay(140);$('[data-act=apply-consent-replacement]').click();
  await wait(()=>$('[data-consent-auto-status]').textContent.includes('최신 승인 상태를 확인'));
  input(clinical('method'),'조회 중 작성한 가상 설명');await ready();F.delay(0);
  check(!method.checked&&risk.checked&&$('[name=method]').value==='조회 중 작성한 가상 설명'&&$('[name=risks]').value==='합성 위험','조회 중 수정 내용 또는 선택 손실');
  await click('[data-act=apply-consent-replacement]');
  check($('[name=method]').value==='조회 중 작성한 가상 설명'&&$('[name=risks]').value==='자동 위험','수정하지 않은 선택의 재시도 실패');
 });
 for(const width of [390,1200])await run('최신 승인 상태 확인 중 다른 입력칸의 초점과 커서 유지 '+width,async()=>{
  const outcomes={normal:'1개 항목 적용',unpublished:'공개가 중단되었거나','over-limit':'글자 수 한도를 넘은 항목은 반영할 수 없습니다','detail-fail':'최신 승인 상태를 확인하지 못했습니다.'};
  for(const [mode,message] of Object.entries(outcomes)){
   d().activeElement.blur();await F.reset();frame.style.width=width+'px';
   await click(width===390?'[data-act=new]':'[data-consent=draft]');await source(false);
   const cost=$('[name=cost]'),method=$('[name=method]').value,stored=JSON.stringify(F.docs);
   $('[data-replace-field=method]').click();F.autoMode(mode);F.delay(180);
   const apply=$('[data-act=apply-consent-replacement]'),notice=$('[data-consent-auto-status]');
   for(let el=cost.parentElement;el;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
   if(mode==='normal')cost.focus();else apply.focus();
   apply.click();await wait(()=>notice.textContent.includes('최신 승인 상태를 확인'));
   cost.focus();input('[name=cost]','작성 중 가상 비용');cost.setSelectionRange(4,4);
   check(d().activeElement===cost,'조회 중 비용 입력칸을 열지 못함');
   await ready();F.delay(0);
   const result=mode==='detail-fail'?$('[data-replace-apply-error]'):notice;
   check(result.textContent.includes(message)&&d().activeElement===cost&&cost.selectionStart===4&&cost.selectionEnd===4&&cost.value==='작성 중 가상 비용','안내가 갱신될 때 입력값이나 커서가 이동함');
   check((mode==='normal'?$('[name=method]').value.startsWith('자동 방법'):$('[name=method]').value===method)&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'반영 범위 또는 기존 저장 기록 변경');
  }
  d().activeElement.blur();
 });
 for(const width of [390,1200])await run('조회 중 적었다가 원래 값으로 돌려도 커서 유지 '+width,async()=>{
  frame.style.width=width+'px';await F.reset();await click(width===390?'[data-act=new]':'[data-consent=draft]');await source(false);
  const cost=$('[name=cost]'),apply=$('[data-act=apply-consent-replacement]'),stored=JSON.stringify(F.docs),method=$('[name=method]').value;
  for(let el=cost.parentElement;el;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
  input('[name=cost]','기존 가상 비용');cost.focus();cost.setSelectionRange(4,4);
  $('[data-replace-field=method]').click();F.autoMode('over-limit');F.delay(180);apply.click();
  await wait(()=>$('[data-consent-auto-status]').textContent.includes('최신 승인 상태를 확인'));
  input('[name=cost]','조회 중 바꾼 가상 비용');input('[name=cost]','기존 가상 비용');cost.setSelectionRange(4,4);
  await ready();F.delay(0);
  check(!$('[data-replace-exclusions]').hidden&&apply.disabled&&d().activeElement===cost&&cost.selectionStart===4&&cost.selectionEnd===4&&cost.value==='기존 가상 비용','원래 값으로 돌아오자 제외 안내가 커서를 옮기거나 입력을 변경');
  check($('[name=method]').value===method&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'제외된 항목 또는 기존 저장 기록 변경');
  cost.blur();
 });
 for(const width of [390,1200])await run('선택한 설명을 더 이상 반영할 수 없으면 사유로 이동 '+width,async()=>{
  for(const mode of ['over-limit','operations']){
   frame.style.width=width+'px';F.clearPrefs();await F.reset();await click(width===390?'[data-act=new]':'[data-consent=draft]');
   input('[name=cost]','유지할 합성 비용');await source(false);
   const method=$('[name=method]').value,stored=JSON.stringify(F.docs);
   $('[data-replace-field=method]').click();F.autoMode(mode);
   const apply=$('[data-act=apply-consent-replacement]');apply.focus();await click('[data-act=apply-consent-replacement]');
   const notice=mode==='over-limit'?$('[data-replace-exclusions]'):$('[data-consent-auto-status]');
   check(apply.disabled&&d().activeElement===notice&&notice.textContent.includes(mode==='over-limit'?'자 초과':'동의서 종류가 현재 동의서와 다릅니다'),'반영할 수 없는 사유 또는 초점이 누락됨');
   if(mode==='over-limit')check($('[data-replace-field=risks]:not(:disabled)')&&!$('[data-replace-field=risks]').checked,'다른 반영 후보가 사라지거나 자동 선택됨');
   check($('[name=method]').value===method&&$('[name=cost]').value==='유지할 합성 비용'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'작성 중인 입력 또는 저장 기록 변경');
  }
 });
 await run('다른 종류의 미리보기에서 내용 없는 초안은 추가 확인 없이 새 양식·환자 유지',async()=>{await F.reset();await click('[data-act=new]');change('[name=kind]','admission');await ready();input('[name=patientName]','합성 대상');input('[name=species]','개');input('[data-consent-auto-query]','합성 교정술');await click('[data-act=auto-consent-fill]');check($('[data-consent-auto-choice]').textContent.includes('미리보기'),'다른 처치 누락');await click('[data-consent-auto-choice]');check($('[name=kind]').value==='admission'&&!$('[data-consent-dialog]'),'미리보기에서 종류 변경');await click('[data-act=use-consent-source-kind]');check(!$('[data-consent-dialog]'),'작성 내용이 없는데 변경 확인 표시');await applyInitialComparison();check($('[name=kind]').value==='surgery'&&$('[name=method]').value.startsWith('자동 방법')&&$('[name=patientName]').value==='합성 대상','종류 전환·적용 실패');});
 await run('자동 설명의 환자별 입력은 미완성 저장·재개·인쇄에 유지',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  const selector=clinical('method'),before=$(selector).value;
  check(before.includes('수술 부위·좌우:')&&before.includes('실제 수술 범위:'),'환자별 두 입력 안내 누락');
  const edited=before.replace(/\[입력\s*:[^\]]*\]/,'합성 좌측 · 합의한 범위');input(selector,edited);
  const id=await saveAndReopen();
  check($(selector).value===edited&&$('[data-pending-input=method]'),'저장 후 입력 또는 미완성 안내 소실');
  check(frame.contentWindow.ClinicSupport.consentHTML(draft(id)).includes('합성 좌측 · 합의한 범위'),'인쇄 값 소실');
 });
 await run('병원 추천 서식은 비용·마취를 복사하지 않고 설명만 비교 후 적용',async()=>{await F.reset();await click('[data-consent=draft]');input('[data-consent-template-name]','합성 병원 전용 술식');await click('[data-act=save-consent-template]');await F.reset();await click('[data-act=new]');input('[name=cost]','이번 환자 비용');input('[data-consent-auto-query]','합성 병원 전용 술식');F.autoMode('none');await click('[data-act=auto-consent-fill]');check($('[data-consent-auto-choice]').textContent.includes('병원 서식'),'병원 서식 미추천');await click('[data-consent-auto-choice]');check($('[name=method]').value==='합성 방법'&&$('[name=cost]').value==='이번 환자 비용','서식 설명 또는 비용 손상');check(!$('[name=generalAnesthesia]')?.checked,'마취 자동 변경');check($('[name=diagnosis]').value.includes('환자별 진단 확인 필요'),'진단 자동 확정');});
 await run('승인 자료 조회 실패도 병원 서식 추천과 재시도 안내 제공',async()=>{await F.reset();await click('[data-act=new]');input('[data-consent-auto-query]','합성 병원 전용 술식');F.autoMode('fail');await click('[data-act=auto-consent-fill]');check($('[data-consent-auto-choice]')&&$('[data-consent-auto-status]').textContent.includes('조회 실패'),'조회 실패로 병원 서식 사용 불가');});
 for(const width of [390,1200])await run('질환 추천·환자별 입력 화면 '+width,async()=>{frame.style.width=width+'px';await F.reset();await click('[data-act=new]');input('[name=species]','개');input('[data-consent-auto-query]','합성 질환');await click('[data-act=auto-consent-fill]');check(d().documentElement.scrollWidth<=frame.clientWidth+1,'추천 가로 넘침');await click('[data-consent-auto-choice]');await applyInitialComparison();check(d().documentElement.scrollWidth<=frame.clientWidth+1,'입력칸 가로 넘침');check($('.su-consent-assistant').compareDocumentPosition($('[data-consent-doctors]'))&4,'환자 뒤 배치 아님');});

 await run('질환명과 수술 접미사가 같은 경우에도 처치를 먼저 선택',async()=>{await F.reset();await click('[data-act=new]');F.autoMode('same-name');input('[name=species]','개');input('[data-consent-auto-query]','합성 질환');const before=$('[name=method]').value;await click('[data-act=auto-consent-fill]');check(all('[data-consent-auto-choice]').length===1&&$('[name=method]').value===before,'질환명으로 수술 자동 적용');await click('[data-consent-auto-choice]');await applyInitialComparison();check($('[name=method]').value.startsWith('자동 방법'),'명시 선택 미적용');});
 for(const width of [390,1200])await run('처음 불러온 승인 설명에서 한도 초과 항목만 제외 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();await click(width===390?'[data-act=new]':'[data-consent=draft]');
  input('[name=cost]','보존할 합성 비용');
  const form=$('[data-consent-form]'),keys=['method','diagnosis','title','risks','cost'],values=()=>Object.fromEntries(keys.map(key=>[key,form.elements[key].value]));
  const before=values(),stored=JSON.stringify(F.docs);
  F.autoMode('over-limit');await source(false);
  const method=$('[data-replace-field=method]'),risks=$('[data-replace-field=risks]'),apply=$('[data-act=apply-consent-replacement]'),excluded=$('[data-replace-exclusions]');
  check(method.disabled&&!method.checked&&!risks.disabled&&!risks.checked&&apply.disabled,'초과 항목 또는 다른 항목이 기본 선택됨');
  check(!excluded.hidden&&excluded.textContent.includes('진료 방법·내용')&&excluded.textContent.includes('자 초과'),'첫 비교의 제외 사유 누락');
  check(JSON.stringify(values())===JSON.stringify(before),'첫 비교를 열 때 기존 입력 변경');
  await click('[data-act=cancel-consent-replacement]');
  check(JSON.stringify(values())===JSON.stringify(before),'비교 취소 시 기존 입력을 변경');
  await click('[data-consent-auto-choice]');await applyOnly(/후유증·부작용/);
  const result=$('[data-consent-auto-status]');
  check(d().activeElement===result&&result.textContent.includes('1개 항목 적용')&&result.textContent.includes('글자 수 한도로 제외')&&result.textContent.includes('진료 방법·내용')&&result.textContent.includes('한도 '+(6000).toLocaleString()+'자')&&result.textContent.includes('자 초과'),'반영 결과로 초점이 이동하지 않거나 건수·제외 사유 누락');
  check(JSON.stringify(values())===JSON.stringify({...before,risks:'자동 위험'}),'선택한 위험 외 항목까지 반영');
  check(JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'기존 동의서나 서명이 변경됨');
  await click('[data-act=undo-consent-auto]');check(JSON.stringify(values())===JSON.stringify(before),'선택 반영을 되돌릴 때 기존 내용 변경');
 });
 for(const width of [390,1200])await run('반영할 설명이 모두 제외되면 제외 사유로 초점 이동 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();await click('[data-consent=draft]');
  input('[name=diagnosis]','[환자별 진단 확인 필요] 합성 질환');
  input('[name=necessity]','합성 적용 조건');
  input(clinical('risks'),'자동 위험');input(clinical('precautions'),'자동 재검');
  const stored=JSON.stringify(F.docs),method=$('[name=method]').value;
  F.autoMode(width===390?'over-limit':'normal');await source(false);
  if(width===1200){
   $('[data-replace-field=method]').click();F.autoMode('over-limit');
   await click('[data-act=apply-consent-replacement]');
  }
  const excluded=$('[data-replace-exclusions]');
  check(!excluded.hidden&&d().activeElement===excluded&&excluded.textContent.includes('진료 방법·내용')&&excluded.textContent.includes('자 초과'),'반영할 수 없을 때 제외 사유로 초점 이동 실패');
  check($('[data-act=apply-consent-replacement]').disabled&&!$('[data-replace-field]:not(:disabled)'),'반영 가능한 설명이 없는데 적용할 수 있음');
  check($('[name=method]').value===method&&$('[name=risks]').value==='자동 위험'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'제외된 항목을 반영하거나 저장된 기록을 변경');
 });
 for(const width of [320,390,1200])await run('반영 건수 아래 여러 제외 사유를 항목별 표시 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();await click(width===390?'[data-act=new]':'[data-consent=draft]');
  const stored=JSON.stringify(F.docs),method=$('[name=method]').value,risks=$('[name=risks]').value;
  F.autoMode('multi-limit');await source(false);await applyOnly(/진료의 필요성/);
  const result=$('[data-consent-auto-status]'),reasons=all('[data-consent-auto-status] > ul > li');
  check(d().activeElement===result&&result.firstElementChild.textContent.startsWith('1개 항목 적용')&&reasons.length===2,'반영 건수나 항목별 제외 사유 또는 초점 누락');
  for(const [index,label,excess] of [[0,'진료 방법·내용',180],[1,'후유증·부작용',200]]){
   const name=reasons[index].querySelector('.su-exclusion-label'),counts=reasons[index].querySelector('.su-exclusion-counts');
   const [limit,over]=counts.children;
   check(name.textContent.includes(label)&&limit.textContent==='한도 '+(6000).toLocaleString()+'자'&&over.textContent===excess+'자 초과','항목과 한도·초과 글자 수가 일치하지 않음');
   check([limit,over].every(unit=>frame.contentWindow.getComputedStyle(unit).whiteSpace==='nowrap'),'숫자와 단위가 중간에서 줄바꿈될 수 있음');
   if(width<650)check(counts.getBoundingClientRect().top>=name.getBoundingClientRect().bottom,'모바일에서 항목명 아래에 글자 수가 표시되지 않음');
  }
  check($('[name=method]').value===method&&$('[name=risks]').value===risks&&$('[name=necessity]').value==='합성 적용 조건'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'선택 밖의 입력 또는 저장 기록 변경');
  check(d().documentElement.scrollWidth<=frame.clientWidth+1,'결과 안내가 화면 폭을 넘음');
 });
 await run('종류가 다른 긴 승인 설명은 미리보기 후 새 양식에서 부분 반영',async()=>{
  await F.reset();await click('[data-act=new]');change('[name=kind]','admission');await ready();
  input('[name=species]','개');input('[data-consent-auto-query]','합성 교정술');
  const before=$('[name=method]').value,stored=JSON.stringify(F.docs);
  F.autoMode('over-limit');await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');
  check($('[name=kind]').value==='admission'&&$('[name=method]').value===before,'미리보기에서 종류나 작성 내용 변경');
  check($('[data-consent-kind-preview]').textContent.includes('자 초과')&&$('[data-act=use-consent-source-kind]'),'다른 종류의 제외 사유 또는 선택 가능한 다음 동작 누락');
  await click('[data-act=use-consent-source-kind]');
  check($('[name=kind]').value==='surgery'&&$('[data-replace-field=method]').disabled&&$('[data-act=apply-consent-replacement]').disabled,'변경 확인 후 제외 항목이나 선택 확인 누락');
  const method=$('[name=method]').value;await applyOnly(/후유증·부작용/);
  check($('[name=method]').value===method&&$('[name=risks]').value==='자동 위험'&&JSON.stringify(F.docs)===stored,'다른 종류의 선택 밖 입력 또는 저장된 기록 변경');
 });
 await run('병원 서식 첫 비교도 한도 초과 항목만 제외',async()=>{
  const name='합성 길이 제한 서식';F.clearPrefs();
  F.replacePrefs({revision:1,canManage:true,templateSpeciesEnabled:true,operationsEnabled:true,doctors:[],templates:[{name,species:'dog',body:{kind:'surgery',title:'합성 서식 제목',method:'가'.repeat(6100),risks:'합성 병원 위험 안내'}}]});
  await F.reset();await click('[data-consent=draft]');await click('[data-loader-tab=template]');
  const stored=JSON.stringify(F.docs),method=$('[name=method]').value;
  chooseTemplate(name);await ready();
  check($('[data-replace-field=method]').disabled&&!$('[data-replace-exclusions]').hidden&&!$('[data-replace-field=risks]').checked&&$('[data-act=apply-consent-replacement]').disabled,'첫 서식 비교에서 제외 또는 선택 절차가 누락됨');
  await applyOnly(/후유증·부작용/);
  const result=$('[data-consent-auto-status]');
  check(d().activeElement===result&&result.textContent.includes('1개 항목 적용')&&result.textContent.includes('진료 방법·내용')&&result.textContent.includes('자 초과'),'서식 반영 결과의 초점·건수·제외 사유 누락');
  check($('[name=method]').value===method&&$('[name=risks]').value==='합성 병원 위험 안내'&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'첫 서식 비교에서 선택 밖 입력이나 저장 원본이 바뀜');
 });
 await run('범위 중복 정리·통합 문장 좌우 수정·저장 재개',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  const selector=clinical('method'),value=$(selector).value;
  check((value.match(/수술 부위·좌우:/g)||[]).length===1&&(value.match(/실제 수술 범위:/g)||[]).length===1&&!value.includes('환자별 진료 범위 확인'),'범위 항목 중복');
  const left=value.replace(/\[입력\s*:[^\]]*\]/,'좌측 · 합성 부위'),right=left.replace('좌측 · 합성 부위','우측 · 합성 부위');
  input(selector,left);input(selector,right);
  check($('[name=method]').value===right&&!right.includes('좌측 · 합성 부위'),'좌우 변경에서 부위 손상');
  const id=await saveAndReopen();
  check($(selector).value===right&&frame.contentWindow.ClinicSupport.consentHTML(draft(id)).includes('우측 · 합성 부위'),'좌우 저장·인쇄 실패');
 });
 await run('병원 서식은 환자별 답변을 비우고 추천 적용 시 제목·입력 안내 복원',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  const selector=clinical('method');
  const original=$(selector).value.replace(/\[입력\s*:[^\]]*\]/g,'이전 환자만의 답변');
  input(selector,original);await saveTemplate('입력칸 재사용 검증 서식');
  const saved=F.prefs().templates.find(template=>template.name==='입력칸 재사용 검증 서식');
  check(saved.body.method.includes('[입력:')&&!saved.body.method.includes('이전 환자만')&&$('[name=method]').value===original,'환자 답변 재사용 또는 원본 수정');
  await F.reset();await click('[data-act=new]');input('[name=cost]','이번 비용');await sourceTemplate('입력칸 재사용 검증 서식');
  check($('[name=title]').value==='합성 질환 수술 설명'&&$(selector).value===saved.body.method,'서식 제목 또는 원래 입력 안내 복원 실패');
  check($('[name=cost]').value==='이번 비용'&&!$(selector).value.includes('이전 환자만'),'이전 답변 또는 비용 유입');
  await saveAndReopen();check($(selector).value===saved.body.method&&$('[data-pending-input=method]'),'서식 초안 재개 시 입력 안내 소실');
 });
 await run('추천 병원 서식은 수기 제목을 유지하고 서식 선택에서도 입력 안내 유지',async()=>{
  await F.reset();await click('[data-act=new]');input('[name=title]','직접 입력한 제목');
  await sourceTemplate('입력칸 재사용 검증 서식');check($('[name=title]').value==='직접 입력한 제목','수기 제목 덮어쓰기');
  await F.reset();await click('[data-act=new]');await click('[data-loader-tab=template]');chooseTemplate('입력칸 재사용 검증 서식');await ready();
  const text=$(clinical('method')).value;
  check(text.includes('수술 부위·좌우: [입력:')&&text.includes('실제 수술 범위: [입력:')&&!text.includes('이전 환자만'),'서식 선택에서 입력 안내 또는 환자 답변 분리 실패');
 });
 await run('수혈 기본 제목보다 입력 진단으로 검색·명시 처치 선택 전 내용 유지',async()=>{F.clearPrefs();await F.reset();await click('[data-act=new]');change('[name=kind]','transfusion');await ready();input('[name=species]','개');input('[name=diagnosis]','합성 질환');const before=$('[name=method]').value;await click('[data-act=auto-consent-fill]');check(all('[data-consent-auto-choice]').length===1&&$('[name=method]').value===before,'기본 제목이 진단 검색을 가림');});
 await run('동일 설명 재선택은 누락 설명만 채우고 환자별 답변 유지',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  const selector=clinical('method'),before=$(selector).value.replace(/\[입력\s*:[^\]]*\]/,'이번 환자에게 맞춘 설명');
  input(selector,before);input('[name=necessity]','');await source();
  check($('[data-consent-auto-status]').textContent.includes('이미 적용됨')&&!$('[data-replace-field]')&&$(selector).value===before,'동일 설명이 초기화를 제안');
  await click('[data-act=consent-fill-missing]');
  check(d().activeElement===$('[data-replace-heading]')&&$('[name=necessity]').value===''&&!$('[data-replace-field=necessity]').checked&&$('[data-act=apply-consent-replacement]').disabled,'직접 지운 설명의 비교 초점 또는 미선택 오류');
  await applyOnly(/진료의 필요성/);
  check($('[name=necessity]').value==='합성 적용 조건'&&$(selector).value===before,'누락 채우기가 작성 답변 변경');
  await saveAndReopen();await source();
  check($('[data-act=consent-fill-missing]')&&$(selector).value===before,'저장 재개 후 적용 출처 소실');
  await click('[data-act=consent-fill-missing]');
  check(d().activeElement===$('[data-consent-auto-status]')&&$('[data-consent-auto-status]').textContent.includes('누락된 설명 항목이 없습니다')&&$(selector).value===before,'누락 없음 안내 초점 또는 기존 입력 보존 실패');
 });
 await run('처음부터 빈 항목도 누락 비교로 이동하고 선택 후 반영',async()=>{
  await F.reset();draft().body.necessity='';await click('[data-consent=draft]');await source(false);
  await applyOnly(/진료 방법·내용/);await source(false);
  const fill=$('[data-act=consent-fill-missing]');fill.focus();await click('[data-act=consent-fill-missing]');
  check(d().activeElement===$('[data-replace-heading]')&&$('[name=necessity]').value===''&&$('[data-replace-field=necessity]').checked,'일반 누락의 비교·기본 선택·초점 누락');
  await click('[data-act=apply-consent-replacement]');
  check($('[name=necessity]').value==='합성 적용 조건','선택한 일반 누락 반영 실패');
  await source(false);const none=$('[data-act=consent-fill-missing]');none.focus();await click('[data-act=consent-fill-missing]');
  check(d().activeElement===$('[data-consent-auto-status]')&&$('[data-consent-auto-status]').textContent.includes('누락된 설명 항목이 없습니다'),'작성 중인 초안에서 누락 없음 안내로 초점 이동 실패');
 });
 await run('전체 재적용은 수정 항목을 직접 선택한 후 적용·되돌리기',async()=>{
  await F.reset();await click('[data-act=new]');await source();input(clinical('method'),'수의사가 수정한 환자별 설명');
  await source();await click('[data-act=consent-reapply-all]');
  const box=all('[data-replace-field]').find(node=>node.closest('section').textContent.includes('수의사가 수정한 환자별 설명'));
  check(box&&!box.checked&&$('[name=method]').value==='수의사가 수정한 환자별 설명','전체 재적용이 변경한 항목을 미리 선택하거나 덮음');
  await applyOnly(/진료 방법·내용/);
  check($('[name=method]').value.startsWith('자동 방법'),'명시 재적용 실패');
  await click('[data-act=undo-consent-auto]');check($('[name=method]').value==='수의사가 수정한 환자별 설명','재적용 되돌리기 손실');
 });
 await run('이미 적용됨 표시 후 다시 작성한 설명과 최근 비용을 보존하며 비교',async()=>{
  await F.reset();await click('[data-act=new]');await source();await source();
  check($('[data-act=consent-reapply-all]'),'동일한 설명 재적용 안내 없음');
  input('[name=cost]','새로 정한 비용');
  input('[name=necessity]','');
  input(clinical('risks'),'재적용 안내를 연 뒤 직접 수정한 위험');
  input('[name=diagnosis]','현재 환자의 직접 입력 진단');
  await click('[data-act=consent-reapply-all]');
  const rows=all('[data-replace-field]');
  const risk=rows.find(node=>node.closest('section').textContent.includes('재적용 안내를 연 뒤 직접 수정한 위험'));
  const diagnosis=rows.find(node=>node.closest('section').textContent.includes('현재 환자의 직접 입력 진단'));
  const cleared=rows.find(node=>node.closest('section').textContent.includes('합성 적용 조건'));
  check(risk&&!risk.checked&&diagnosis&&!diagnosis.checked&&cleared&&!cleared.checked,'직접 수정하거나 지운 입력이 비교에서 빠지거나 기본 선택됨');
  check($('[data-act=apply-consent-replacement]').disabled,'선택 전부터 적용 가능');
  await applyOnly(/후유증·부작용/);
  check($('[name=risks]').value==='자동 위험'&&$('[name=cost]').value==='새로 정한 비용'&&$('[name=diagnosis]').value==='현재 환자의 직접 입력 진단'&&$('[name=necessity]').value==='','선택 밖의 항목이 변경됨');
  await click('[data-act=undo-consent-auto]');check($('[name=risks]').value==='재적용 안내를 연 뒤 직접 수정한 위험','되돌리기에서 최신 수기 입력 손실');
  await source();input('[name=species]','고양이');
  check(!$('[data-act=consent-reapply-all]')&&!$('[data-act=apply-consent-replacement]'),'동물종 변경 뒤 이전 재적용 허용');
 });
 await run('이전에 적용한 설명을 직접 지운 항목만 있어도 전체 재적용은 비교에서 선택',async()=>{
  await F.reset();await click('[data-act=new]');await source();input('[name=necessity]','');await source();
  await click('[data-act=consent-reapply-all]');
  const row=all('[data-replace-field]:not(:disabled)');
  check(row.length===1&&!row[0].checked&&$('[data-act=apply-consent-replacement]').disabled&&$('[name=necessity]').value==='','재검색 전 직접 지운 문구를 자동 복원');
  await applyOnly(/진료의 필요성/);
  check($('[name=necessity]').value==='합성 적용 조건','선택한 빈 항목에 설명 적용 실패');
 });
 await run('전체 재적용 중 바뀐 항목만 갱신하고 다른 선택은 유지',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  input(clinical('method'),'수의사 작성 방법');input(clinical('risks'),'수의사 작성 위험');
  await source();await click('[data-act=consent-reapply-all]');
  const row=label=>all('.su-replace-row').find(r=>r.querySelector('label').textContent.includes(label));
  const method=row('진료 방법·내용'),risk=row('후유증·부작용'),necessity=row('진료의 필요성');
  const methodChoice=method.querySelector('[data-replace-field]'),riskChoice=risk.querySelector('[data-replace-field]'),necessityChoice=necessity.querySelector('[data-replace-field]');
  check(necessity.hidden&&necessityChoice.disabled,'변경 없는 행이 표시됨');
  methodChoice.click();riskChoice.click();
  input(clinical('risks'),'비교 도중 다시 작성한 위험');input('[name=necessity]','비교 도중 새로 작성한 필요성');
  check(!riskChoice.checked&&methodChoice.checked&&!necessityChoice.checked&&!necessity.hidden,'수정 항목 외 선택이 해제되거나 새로 바뀐 행이 나타나지 않음');
  check(risk.querySelector('[data-replace-current]').textContent==='비교 도중 다시 작성한 위험'&&necessity.querySelector('[data-replace-current]').textContent==='비교 도중 새로 작성한 필요성','최신 입력이 비교에 나타나지 않음');
  await click('[data-act=apply-consent-replacement]');
  check($('[name=method]').value.startsWith('자동 방법')&&$('[name=risks]').value==='비교 도중 다시 작성한 위험'&&$('[name=necessity]').value==='비교 도중 새로 작성한 필요성','선택하지 않은 값 변경');
  await click('[data-act=undo-consent-auto]');
  check($('[name=method]').value==='수의사 작성 방법'&&$('[name=risks]').value==='비교 도중 다시 작성한 위험','되돌릴 때 직접 수정 내용 변경');
 });
 await run('전체 재적용할 변경사항이 없으면 안내로 초점 이동',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  const stored=JSON.stringify(F.docs),method=$('[name=method]').value;await source();
  const reapply=$('[data-act=consent-reapply-all]');reapply.focus();await click('[data-act=consent-reapply-all]');
  const notice=$('[data-consent-auto-status]');
  check(d().activeElement===notice&&notice.textContent==='재적용할 변경사항이 없습니다.'&&!$('[data-act=apply-consent-replacement]'),'재적용할 변경사항이 없을 때 안내로 이동하지 않음');
  check($('[name=method]').value===method&&JSON.stringify(F.docs)===stored&&!F.calls.some(c=>c.method==='POST'),'재적용할 변경사항 없이 기존 내용이나 원본 변경');
 });
 await run('재적용에서 마지막 차이가 없어지면 안내하고 다시 달라지면 선택 가능',async()=>{
  await F.reset();await click('[data-act=new]');await source();
  input(clinical('risks'),'직접 입력한 위험');await source();
  await click('[data-act=consent-reapply-all]');
  const risk=$('[data-replace-field=risks]'),apply=$('[data-act=apply-consent-replacement]');
  risk.click();
  $(clinical('risks')).focus();input(clinical('risks'),'자동 위험');
  check(apply.disabled&&risk.disabled&&!risk.checked&&risk.closest('.su-replace-row').hidden,'이미 같은 값의 선택이 남음');
  check($('[data-consent-auto-status]').textContent==='재적용할 변경사항이 없습니다.'&&$('[data-replace-heading]').textContent==='재적용할 변경사항이 없습니다.','변경 없음 안내 누락');
  check(d().activeElement===$(clinical('risks')),'직접 입력하는 중에 초점이 이동함');
  input(clinical('risks'),'다시 입력한 위험');
  check(!risk.disabled&&!risk.checked&&!risk.closest('.su-replace-row').hidden&&apply.disabled,'다시 달라진 값이 자동 선택되거나 비교에서 빠짐');
 });
 for(const width of [390,1200])await run('병원 서식 동물종 저장·추천 순서·관리·반응형 '+width,async()=>{F.clearPrefs();frame.style.width=width+'px';await F.reset();await click('[data-consent=draft]');await click('[data-loader-tab=template]');$('[data-consent-tools]').open=true;for(const species of ['unknown','cat','both','dog']){input('[data-consent-template-name]','분류 확인 '+species);change('[data-consent-template-species]',species);await click('[data-act=save-consent-template]');}check(F.prefs().templates.map(t=>t.species).join(',')==='unknown,cat,both,dog','동물종 저장 손실');await F.reset();await click('[data-act=new]');input('[name=species]','개');await click('[data-loader-tab=template]');check([...$('[data-consent-template]').options].slice(1).map(o=>o.textContent.split(' · ')[0]).join(',')==='분류 확인 dog,분류 확인 both,분류 확인 unknown','동물종 정렬·분류 실패');$('[data-consent-tools]').open=true;check(d().documentElement.scrollWidth<=frame.clientWidth+1,'서식 관리 가로 넘침');change('[data-template-species-edit="0"]','dog');await click('[data-rename-consent-template="0"]');check(F.prefs().templates[0].species==='dog','기존 서식 분류 수정 실패');input('[name=species]','고양이');check(![...$('[data-consent-template]').options].some(o=>o.textContent.includes('분류 확인 dog')),'환자 동물종 변경 후 목록 잔존');await click('[data-loader-tab=disease]');input('[data-consent-auto-query]','분류 확인');await click('[data-act=auto-consent-fill]');check(all('[data-consent-auto-choice]').length===2&&all('[data-consent-auto-choice]')[0].textContent.includes('고양이'),'추천 동물종 필터 실패');});

 for(const width of [390,1200])await run('검색·탭 변경은 이전 비교와 재적용 해제·입력 보존 '+width,async()=>{frame.style.width=width+'px';F.clearPrefs();await F.reset();await click('[data-consent=draft]');const before=$('[name=method]').value;input('[data-consent-auto-query]','합성 질환');await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');check(all('[data-replace-field]').length>0,'초기 비교 없음');input('[data-consent-auto-query]','전혀 다른 검사');check(!$('[data-act=apply-consent-replacement]'),'검색 수정 후 이전 적용 버튼 잔존');await click('[data-act=auto-consent-fill]');check($('[data-consent-auto-status]').textContent.includes('일치하는 설명이 없습니다')&&!$('[data-replace-field]')&&$('[name=method]').value===before,'검색 실패 후 이전 비교 잔존');input('[data-consent-auto-query]','합성 질환');await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');await click('[data-loader-tab=template]');check(!$('[data-replace-field]')&&$('[name=method]').value===before,'탭 변경 후 이전 비교 잔존');check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');});
 await run('기존 이름 서식은 동물종 자동 표시·덮어쓰기 보존·명시적 변경 가능',async()=>{F.clearPrefs();await F.reset();await click('[data-consent=draft]');input('[data-consent-template-name]','분류 보존 서식');change('[data-consent-template-species]','dog');await click('[data-act=save-consent-template]');input('[name=method]','수정한 공통 설명');input('[data-consent-template-name]','분류 보존 서식');check($('[data-consent-template-species]').value==='dog','기존 동물종 미표시');await click('[data-act=save-consent-template]');check(F.prefs().templates[0].species==='dog'&&F.prefs().templates[0].body.method==='수정한 공통 설명','덮어쓰기 분류 손실');input('[data-consent-template-name]','분류 보존 서식');change('[data-consent-template-species]','unknown');await click('[data-act=save-consent-template]');check(F.prefs().templates[0].species==='unknown','명시적 미지정 변경 차단');});
 for(const direct of [false,true])await run('같은 병원 서식 재적용·누락 채우기·재조회·다른 서식 편집 영향 없음 '+direct,async()=>{
  F.clearPrefs();await F.reset();await click('[data-act=new]');await source();
  change('[data-consent-template-species]','dog');await saveTemplate('반복 시험 서식');
  await F.reset();await click('[data-act=new]');input('[name=species]','개');
  const choose=async()=>{if(direct){await click('[data-loader-tab=template]');chooseTemplate('반복 시험 서식');await ready();}else await sourceTemplate('반복 시험 서식');};
  await choose();const selector=clinical('method'),before=$(selector).value.replace(/\[입력\s*:[^\]]*\]/,'이번 환자 확인 내용');
  input(selector,before);input('[name=necessity]','');await choose();
  check($('[data-act=consent-fill-missing]')&&!$('[data-replace-field]'),'반복 안내 없음');
  await click('[data-act=consent-fill-missing]');
  check(d().activeElement===$('[data-replace-heading]')&&$('[name=necessity]').value===''&&!$('[data-replace-field=necessity]').checked&&$('[data-act=apply-consent-replacement]').disabled,'병원 서식의 비교 초점 또는 지운 항목의 미선택 오류');
  await applyOnly(/진료의 필요성/);
  check($(selector).value===before&&$('[name=necessity]').value==='합성 적용 조건','입력 손실 또는 누락 미복원');
  await saveTemplate('별개 서식');await saveAndReopen();await choose();
  check($('[data-act=consent-fill-missing]')&&$(selector).value===before,'재조회 또는 무관한 서식 변경 후 출처 손실');
  await click('[data-act=consent-reapply-all]');
  const box=all('[data-replace-field]').find(node=>node.closest('section').textContent.includes('이번 환자 확인 내용'));
  check(box&&!box.checked,'전체 재적용이 수정 내용을 기본 선택');
  await applyOnly(/진료 방법·내용/);await click('[data-act=undo-consent-auto]');
  check($(selector).value===before,'재적용 되돌리기 실패');
 });
 await run('병원 서식 내용 변경·동명이 아닌 다른 서식은 같은 설명으로 취급하지 않음',async()=>{F.clearPrefs();await F.reset();await click('[data-act=new]');await source();input('[data-consent-template-name]','버전 구분 서식');await click('[data-act=save-consent-template]');await F.reset();await click('[data-act=new]');input('[data-consent-auto-query]','버전 구분 서식');await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');input('[name=method]','새 공통 설명');input('[data-consent-template-name]','버전 구분 서식');await click('[data-act=save-consent-template]');input('[name=method]','현재 환자 설명');await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');check(!$('[data-act=consent-fill-missing]')&&$('[data-replace-field]'),'변경된 버전을 이미 적용됨으로 취급');input('[data-consent-template-name]','완전히 다른 서식');await click('[data-act=save-consent-template]');input('[name=method]','보존할 설명');input('[data-consent-auto-query]','완전히 다른 서식');await click('[data-act=auto-consent-fill]');await click('[data-consent-auto-choice]');check(!$('[data-act=consent-fill-missing]')&&$('[data-replace-field]'),'다른 이름을 같은 서식으로 취급');});
 await run('조회 중 탭 잠금·검색 변경 시 늦은 응답 폐기',async()=>{await F.reset();await click('[data-act=new]');input('[data-consent-auto-query]','합성 질환');F.delay(120);$('[data-act=auto-consent-fill]').click();await new Promise(r=>setTimeout(r,20));$('[data-loader-tab=template]').click();check($('[data-loader-tab=disease]').getAttribute('aria-pressed')==='true','조회 중 전환 잠금 없음');input('[data-consent-auto-query]','다른 질환');input('[data-consent-auto-query]','합성 질환');await ready();check(!$('[data-consent-auto-choice]')&&!$('[data-act=apply-consent-replacement]'),'이전 검색 응답 반영');F.delay(0);});

 for(const width of [390,1200])await run('교육자료 검색 변경은 미리보기·비교·적용 해제·원문 보존 '+width,async()=>{frame.style.width=width+'px';await F.reset();await click('[data-consent=draft]');const before=$('[name=method]').value;await educationPreview();change('[data-education-mode]','replace');await click('[data-act=apply-consent-education]');check(all('[data-replace-field]').length===2,'비교 미생성');input('[data-education-query]','없는 다른 자료');check(!$('[data-act=apply-consent-education]')&&!$('[data-act=apply-consent-replacement]')&&!$('[data-education-preview]').textContent,'검색 변경 후 이전 선택 잔존');check($('[data-education-results]').textContent.includes('일치하는 교육자료가 없습니다')&&$('[name=method]').value===before,'검색 변경이 원문 수정');input('[data-education-query]','합성');await click('[data-education-id=source]');check($('[data-act=apply-consent-education]'),'자료 재선택 불가');check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');});
 for(const width of [390,1200])await run('교육자료 반복 추가는 중복 방지·저장 재개·최근 적용 취소 보존 '+width,async()=>{frame.style.width=width+'px';await F.reset();await click('[data-consent=draft]');const before=$('[name=method]').value;await educationPreview();change('[data-education-mode]','append');await click('[data-act=apply-consent-education]');const once=$('[name=method]').value;await click('[data-act=apply-consent-education]');check($('[name=method]').value===once&&$('[data-education-notice]').textContent.includes('중복으로 추가하지 않았습니다'),'중복 추가 또는 안내 없음');await click('[data-act=undo-consent-auto]');check($('[name=method]').value===before,'중복 방지 후 되돌리기 손실');await click('[data-act=apply-consent-education]');await click('[data-act=save-consent-draft]');await click('[data-act=back]');await click('[data-consent=draft]');await educationPreview();change('[data-education-mode]','append');await click('[data-act=apply-consent-education]');check($('[name=method]').value===once&&$('[data-education-notice]').textContent.includes('이미 포함'),'재조회 후 중복 추가');});
 await run('교육자료 일부만 먼저 추가한 뒤에는 빠진 항목만 추가·수기 설명 유지',async()=>{await F.reset();await click('[data-consent=draft]');await educationPreview();change('[data-education-mode]','append');change('[data-education-target="1"]','');await click('[data-act=apply-consent-education]');const before=$('[name=method]').value;input('[name=method]',before+'\n담당 수의사의 추가 설명');change('[data-education-target="1"]','precautions');await click('[data-act=apply-consent-education]');check($('[name=method]').value===before+'\n담당 수의사의 추가 설명','수기 설명 변경 또는 방법 중복');check($('[name=precautions]').value.includes('합성 가정 관리')&&$('[data-education-notice]').textContent.includes('제외했습니다'),'빠진 항목 미추가');});
 await run('교육자료 적용 방식·대상 변경 및 재선택은 이전 비교를 해제',async()=>{await F.reset();await click('[data-consent=draft]');await educationPreview();await click('[data-act=apply-consent-education]');check($('[data-replace-field]'),'비교 없음');change('[data-education-target="0"]','risks');check(!$('[data-act=apply-consent-replacement]'),'배치 변경 후 이전 비교 잔존');await click('[data-act=apply-consent-education]');change('[data-education-mode]','append');check(!$('[data-act=apply-consent-replacement]'),'방식 변경 후 이전 비교 잔존');change('[data-education-mode]','replace');await click('[data-act=apply-consent-education]');await click('[data-education-id=source]');check(!$('[data-act=apply-consent-replacement]')&&$('[name=method]').value==='합성 방법','자료 재선택 후 이전 비교 잔존');});
 await run('교육자료 새로고침 실패는 이전 적용 차단·재시도 가능',async()=>{await F.reset();await click('[data-consent=draft]');await educationPreview();await click('[data-act=apply-consent-education]');F.educationFail(true);await click('[data-act=load-consent-education]');check(!$('[data-act=apply-consent-replacement]')&&!$('[data-act=apply-consent-education]')&&$('[data-education-notice]').textContent.includes('불러오지 못했습니다'),'조회 실패 후 이전 적용 잔존');F.educationFail(false);await click('[data-act=load-consent-education]');await click('[data-education-id=source]');check($('[data-act=apply-consent-education]'),'조회 재시도 불가');});
 await run('이벤트 없이 교육자료 검색값이 달라져도 적용 직전 차단',async()=>{await F.reset();await click('[data-consent=draft]');await educationPreview();$('[data-education-query]').value='다른 검색';await click('[data-act=apply-consent-education]');check(!$('[data-act=apply-consent-education]')&&!$('[data-replace-field]')&&$('[name=method]').value==='합성 방법','오래된 검색 선택 적용');});
 await run('교육자료 중복은 줄 끝 공백 차이를 허용하되 변경된 문장은 보존',async()=>{await F.reset();await click('[data-consent=draft]');input('[name=method]','수기 설명\n수술 방법  \n합성 수술 과정  ');await educationPreview();change('[data-education-mode]','append');const before=$('[name=method]').value;await click('[data-act=apply-consent-education]');check($('[name=method]').value===before,'공백 차이로 중복 추가');input('[name=method]','수기 설명\n수술 방법\n환자별로 변경한 수술 과정');await click('[data-act=apply-consent-education]');check($('[name=method]').value.startsWith('수기 설명\n수술 방법\n환자별로 변경한 수술 과정')&&$('[name=method]').value.includes('합성 수술 과정'),'수기 수정 삭제 또는 다른 설명을 중복으로 처리');});

 for(const width of [390,1200])await run('작성 상단 운영 설정·통합 설명·필수 표시 한 번 '+width,async()=>{
  frame.style.width=width+'px';await F.reset();await click('[data-act=new]');
  const top=$('[data-consent-form] .su-toolbar [data-act=consent-operations]'),selector=clinical('method');
  check(top?.getClientRects().length&&$(selector).getClientRects().length,'상단 설정 또는 통합 설명란 없음');
  const before=$('[name=method]').value,calls=F.calls.length;
  await click('[data-consent-form] .su-toolbar [data-act=consent-operations]');check($('[data-consent-operations-dialog]'),'설정 열기');
  await click('[data-operation-close]');
  check($('[name=method]').value===before&&!F.calls.slice(calls).some(call=>call.method==='POST'),'설정 조회가 내용 저장');
  for(const node of all('.su-consent-field'))check(node.querySelectorAll('.su-required').length===1,'필수 표시 중복');
  const edited=before.replace(/\[입력\s*:[^\]]*\]/,'검증 수술명');
  input(selector,edited);
  check($(selector).value===edited&&$('[name=method]').value===edited,'입력 전문 반영 실패');
  check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');
 });
 await run('승인 설명 선택 시 짧은 제목·현재 제목 보존·재조회 유지',async()=>{F.clearPrefs();await F.reset();await click('[data-act=new]');await source();check($('[name=title]').value==='합성 질환 수술 설명','긴 처치 설명이 제목');check($('[name=method]').value.startsWith('자동 방법'),'승인 본문 변경');await click('[data-act=save-consent-draft]');const id=F.docs.find(x=>x.id.startsWith('new-')).id;await click('[data-act=back]');await click('[data-consent="'+id+'"]');check($('[name=title]').value==='합성 질환 수술 설명','저장 제목 소실');input('[name=title]','기존 직접 작성 제목');await source();check($('[name=title]').value==='기존 직접 작성 제목','직접 입력 제목 덮음');});
 await run('작성 화면 열기·미리보기·설정 조회는 기존 문서와 서명 이력 미변경',async()=>{await F.reset();const before=JSON.stringify(F.docs);await click('[data-consent=draft]');for(const n of all('.su-consent-field'))check(n.querySelectorAll('.su-required').length===1,'자유 문장 필수 중복');await click('[data-consent-form] .su-toolbar [data-act=consent-operations]');await click('[data-operation-close]');await click('[data-act=back]');await click('[data-consent=signed]');check(JSON.stringify(F.docs)===before,'원본·서명 상태 변경');check($('.su-document').textContent.includes('합성 방법'),'기존 본문 누락');});

 for(const width of [390,1200])await run('승인 설명의 마취 확인·처치명 표시·계획 보존 '+width,async()=>{
  frame.style.width=width+'px';F.clearPrefs();await F.reset();F.autoMode('anesthesia');await click('[data-act=new]');await source();
  check($('[data-anesthesia-plan]').value==='review'&&!$('[name=generalAnesthesia]').checked,'마취 자동 결정');
  check($('[data-anesthesia-notice]').textContent.includes('실제 계획')&&$('[data-pending-input=generalAnesthesia]'),'마취 선택 확인 안내 없음');
  await saveAndReopen();check($('[data-anesthesia-plan]').value==='review','재조회 확인 누락');
  change('[data-anesthesia-plan]','general');await ready();
  check($('[name=generalAnesthesia]').checked&&$('[name=risks]').value.includes('전신마취 위험을 설명합니다.'),'원문 손상');
  check(d().documentElement.scrollWidth<=frame.clientWidth+1,'가로 넘침');
 });
 await run('마취 없음은 명시적 확인·취소·저장 후 유지, 서명 원본 미수정',async()=>{
  await F.reset();F.autoMode('anesthesia');const signedBefore=JSON.stringify(draft('signed'));
  await click('[data-act=new]');await source();change('[data-anesthesia-plan]','none');await decide('cancel');
  check($('[data-anesthesia-plan]').value==='review','취소 후 변경');
  change('[data-anesthesia-plan]','none');await decide('none');
  check($('[data-anesthesia-plan]').value==='none'&&!$('[name=generalAnesthesia]').checked,'명시적 선택 누락');
  check($('[name=risks]').value.includes('전신마취 위험'),'본문 삭제');
  const selector=clinical('method'),before=$(selector).value;
  check(before.includes('수술 부위·좌우: [입력:'),'환자별 입력 안내 소실');
  input(selector,before.replace(/\[입력\s*:[^\]]*\]/,'합성 확인 범위'));
  check($('[data-anesthesia-plan]').value==='none'&&$('[name=method]').value.includes('합성 확인 범위'),'환자별 입력 후 계획 소실');
  await saveAndReopen();check($('[data-anesthesia-plan]').value==='none'&&$(selector).value.includes('합성 확인 범위'),'재개 시 계획 또는 답변 소실');
  check(JSON.stringify(draft('signed'))===signedBefore,'서명 원본 변경');
 });
 await run('승인 목록 새로고침 실패 안내·재시도와 현재 작성 내용 유지',async()=>{await F.reset();await click('[data-act=new]');input('[name=patientName]','보존 합성 환자');input('[data-consent-auto-query]','합성 질환');F.autoMode('fail');await click('[data-act=refresh-consent-sources]');check($('[data-consent-auto-status]').textContent.includes('실패'),'실패 미안내');F.autoMode('normal');await click('[data-act=refresh-consent-sources]');check($('[data-consent-auto-choice]')&&$('[name=patientName]').value==='보존 합성 환자','재시도 또는 입력 보존 실패');});
 frame.style.width='1200px';await F.reset();await click('[data-act=new]');document.querySelector('#state').textContent='검증 완료';
};
