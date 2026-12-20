/* Synthetic, in-memory browser regression fixture. No real accounts or API calls. */
function bookingFixture(){
 const local=v=>new Date(new Date(v).getTime()+32400000).toISOString().slice(0,16),date=local(new Date()).slice(0,10),shift=n=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),at=(d,t)=>d+'T'+t+':00+09:00';
 let view,resources,bookings,reader=false,failSave=false,failLoad=false,failResources=false,incomplete=false,saveDelay=0,extraMember=false,failAfterSave=false,memberReady=null,deleteResourceAfterSave=null,dropSaveReply=false,dropBeforeCreate=false,failSaveLookup=0,heldResourcePage=null,heldDay=null;const calls=[],creates=new Map(),closedCreates=new Set();
 const baseResources=[{id:'s',kind:'surgery',name:'수술실 A',active:1,before_minutes:10,after_minutes:20},{id:'u',kind:'ultrasound',name:'초음파실',active:1,before_minutes:0,after_minutes:10},{id:'e',kind:'equipment',name:'내시경',active:1,before_minutes:10,after_minutes:20},{id:'stopped',kind:'equipment',name:'점검 중 장비',active:0,before_minutes:0,after_minutes:0}];
 const make=(id,title,ids,start,end,fromDay=date,toDay=date)=>({id,status:'booked',revision:1,startAt:at(fromDay,start),endAt:at(toDay,end),body:{title,patientName:'합성 환자 '+id,staffIds:[ids.includes('u')?'usvet':'vet'],staffNames:[ids.includes('u')?'초음파 수의사':'검증 수의사'],resourceIds:ids,resources:ids.map(id=>{const r=baseResources.find(x=>x.id===id);return {id,name:r.name,beforeMinutes:r.before_minutes,afterMinutes:r.after_minutes};})}});
 const adapter={identity:()=>reader?'reader':'owner',ready:()=>true,can:k=>!reader||['operations.read'].includes(k),request:async(path,o={})=>{
  const pendingMembers=memberReady;
  calls.push({path,method:o.method||'GET',body:o.body?JSON.parse(o.body):null});await new Promise(r=>setTimeout(r,10));
  if(path.startsWith('/patient-directory?'))return {patients:[{id:'synthetic-patient',name:'검색 환자',species:'cat',sex:'female',chartNumber:'SYN-001',guardianName:'합성 보호자',guardianPhone:'01000000000'}]};
  if(path.includes('/consents')&&o.method==='POST'){const body=JSON.parse(o.body).body;return {document:{id:'synthetic-consent',status:'draft',body,revision:1}};}
  if(path.includes('/consents?'))return {items:[],next:''};
  if(path==='/members'){
   if(pendingMembers)await pendingMembers;
   return {members:[{userId:'vet',displayName:'검증 수의사',status:'active'},{userId:'usvet',displayName:'초음파 수의사',status:'active'},...(extraMember?[{userId:'newvet',displayName:'신규 합성수의사',status:'active'}]:[])]};
  }
  if(path.includes('/resources/')&&o.method==='POST'){const id=path.split('/resources/')[1].split('/')[0],r=resources.find(x=>x.id===id),body=JSON.parse(o.body);if(path.endsWith('/delete')){r.deleted=true;r.active=0;}else Object.assign(r,body);r.revision=(r.revision||1)+1;return {resource:structuredClone(r)};}
  if(path.endsWith('/resources')){
   if(failResources)throw Error('합성 시설 조회 실패');
   const result={items:structuredClone(resources)},held=heldResourcePage;
   if(held){heldResourcePage=null;held.enter.resolve();await held.release.promise;held.returned.resolve();}
   return result;
  }
  if(path.includes('/bookings?createRequestId=')){if(failSaveLookup>0){failSaveLookup--;throw Error('합성 저장 확인 연결 오류');}const key=new URLSearchParams(path.split('?')[1]).get('createRequestId');return {booking:creates.get(key)||null,closed:closedCreates.has(key)};}
  if(path.includes('/bookings?')){if(failLoad)throw Error('합성 조회 실패');const day=new URLSearchParams(path.split('?')[1]).get('day'),from=Date.parse(at(day,'00:00'));const result={items:structuredClone(bookings.filter(b=>Date.parse(b.startAt)<from+86400000&&Date.parse(b.endAt)>from)),truncated:incomplete};
   if(heldDay?.date===day){const held=heldDay;heldDay=null;held.signal=o.signal;held.enter.resolve();await held.release.promise;held.returned.resolve();}
   return result;
  }
  if(path.endsWith('/bookings/resolve-create')&&o.method==='POST'){
   const key=JSON.parse(o.body).createRequestId,booking=creates.get(key)||null;
   if(!booking)closedCreates.add(key);return {booking,closed:!booking};
  }
  if(path.includes('/bookings')&&o.method==='POST'){
   if(saveDelay)await new Promise(r=>setTimeout(r,saveDelay));if(failSave)throw Object.assign(Error('합성 충돌 · 선택한 시간에 다른 예약이 있습니다.'),{status:409});
   const body=JSON.parse(o.body),id=path.split('/bookings/')[1],old=bookings.find(b=>b.id===id);
   if(dropBeforeCreate){dropBeforeCreate=false;throw TypeError('합성 저장 요청 중단');}
   if(!id&&closedCreates.has(body.createRequestId))throw Object.assign(Error('미저장이 확인된 요청입니다.'),{status:409});
   if(!id&&creates.has(body.createRequestId))return creates.get(body.createRequestId);
   if(body.cancel){old.status='cancelled';old.revision++;old.body.cancelReason=body.reason;return {id:old.id};}
   const value={id:id||'new-'+bookings.length,status:'booked',revision:old?old.revision+1:1,startAt:body.startAt,endAt:body.endAt,body:{...body,resources:body.resourceIds.map(id=>{const r=resources.find(x=>x.id===id);return {id,name:r.name,beforeMinutes:r.before_minutes,afterMinutes:r.after_minutes};}),staffNames:body.staffIds.map(()=>'검증 수의사')}};
   if(old)bookings[bookings.indexOf(old)]=value;else bookings.push(value);if(deleteResourceAfterSave){const resource=resources.find(r=>r.id===deleteResourceAfterSave);resource.deleted=true;resource.active=0;deleteResourceAfterSave=null;}if(failAfterSave)failLoad=true;
   const result={id:value.id,revision:value.revision};
   if(!id&&body.createRequestId)creates.set(body.createRequestId,result);
   if(dropSaveReply){dropSaveReply=false;throw TypeError('합성 저장 응답 중단');}
   return result;
  }
  throw Error('Unexpected synthetic request: '+path);
 }};
 window.confirm=()=>true;window.prompt=()=> '합성 취소 사유';
 async function reset(readonly=false,empty=false,mode='bookings',{membersReady=null}={}){view?.dispose();reader=readonly;failSave=false;failLoad=false;failResources=false;incomplete=false;calls.length=0;saveDelay=0;extraMember=false;failAfterSave=false;dropSaveReply=false;dropBeforeCreate=false;failSaveLookup=0;heldResourcePage=null;heldDay=null;creates.clear();closedCreates.clear();memberReady=membersReady;deleteResourceAfterSave=null;resources=empty?[]:structuredClone(baseResources);bookings=empty?[]:[make('surgery','복강경 수술 · 긴 예약명과 준비사항 확인',['s','e'],'09:10','11:20'),make('us1','복부 초음파',['u'],'09:30','10:15'),make('us2','심장 초음파',['u'],'10:30','11:00'),make('night','야간 처치',['s'],'23:00','23:50',shift(-1),shift(-1)),{...make('cancelled','취소된 검진',['u'],'13:00','14:00'),status:'cancelled'}];view=ClinicSupport.mount(document.querySelector('#fixture'),adapter,mode);await view.open();}
 const hold=()=>({enter:Promise.withResolvers(),release:Promise.withResolvers(),returned:Promise.withResolvers()});
 window.BookingFixture={reset,calls,date,shift,holdResources:()=>heldResourcePage=hold(),publishFacility:resource=>resources.push(resource),holdDay:value=>heldDay={date:value,...hold()},pauseResource:id=>{resources.find(r=>r.id===id).active=0;},resumeResource:id=>{resources.find(r=>r.id===id).active=1;},remoteNext:(start,end)=>bookings.push(make('next-booked','다른 직원이 예약한 합성 일정',['u'],start,end,shift(1),shift(1))),dropBeforeCreate:()=>{dropBeforeCreate=true;},dropSaveReply:(lookupFailures=0)=>{dropSaveReply=true;failSaveLookup=lookupFailures;},deleteResourceAfterSave:id=>{deleteResourceAfterSave=id;},fail:v=>failSave=v,failAfterSave:v=>failAfterSave=v,remoteOptions:()=>{resources.push({id:"new-r",name:"새 검사실",kind:"ultrasound",active:1});resources.find(r=>r.id==="u").active=0;extraMember=true;},failLoad:v=>failLoad=v,failResources:v=>failResources=v,incomplete:v=>incomplete=v,nextDayLateOnly:()=>bookings.push(make('next-all-day','합성 다음 날 종일 검사',['u'],'00:00','23:30',shift(1),shift(1))),remoteTimed:(id,start,end)=>bookings.push(make(id,'합성 변경된 예약',['u'],start,end)),remoteOvernight:()=>bookings.push(make('late-overlap','합성 익일 겹침',['u'],'23:45','00:30',date,shift(1))),remoteAdd:(id='remote')=>bookings.push(make(id,'외부에서 추가한 예약',['u'],'15:00','15:15')),remoteEdit:id=>{const b=bookings.find(x=>x.id===id);b.body.title='다른 직원 수정';b.revision++;},remoteStaff:()=>{extraMember=true;const b=make('new-staff-booking','신규 담당 예약',['u'],'16:00','16:30');b.body.staffIds=['newvet'];b.body.staffNames=['신규 합성수의사'];bookings.push(b);},remoteCancel:id=>{const b=bookings.find(x=>x.id===id);b.status='cancelled';b.revision++;},saveDelay:v=>saveDelay=v,get bookings(){return bookings;},get view(){return view;}};void reset();
}
const frame=document.querySelector('#fixture-frame'),result=document.querySelector('#results');
frame.srcdoc='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="../practice-tools.css"><link rel="stylesheet" href="../clinic-support.css"><link rel="stylesheet" href="../clinic-calm.css"><style>body{margin:0;padding:16px;background:#f6f5f1;font-family:system-ui,sans-serif}#practiceRoot{max-width:1240px;margin:auto}</style></head><body class="clinic-calm"><div id="appView"><main id="practiceRoot" class="pt"><section id="fixture"></section></main></div><script src="../clinic-support.js"><\/script><script>('+bookingFixture.toString()+')();<\/script></body></html>';
const wait=async fn=>{for(let i=0;i<160;i++){if(fn())return;await new Promise(r=>setTimeout(r,25));}throw Error('상태 전환 시간 초과');};
const ready=()=>wait(()=>frame.contentDocument.querySelector('.su')&&!frame.contentDocument.querySelector('.su').hasAttribute('aria-busy'));
const d=()=>frame.contentDocument,$=selector=>d().querySelector(selector),all=selector=>[...d().querySelectorAll(selector)],check=(v,msg)=>{if(!v)throw Error(msg);};
const change=(node,value)=>{if(node.closest('[data-secondary-filters][hidden]'))$('[data-act=toggle-booking-filters]').click();node.value=value;node.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));};
const input=(selector,value)=>{const node=$(selector);if(node.closest('[data-secondary-filters][hidden]'))$('[data-act=toggle-booking-filters]').click();node.value=value;node.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));};
async function click(selector){await Promise.resolve();const node=$(selector);if(!node)throw Error('Missing '+selector);if(node.closest('[data-secondary-filters][hidden]'))$('[data-act=toggle-booking-filters]').click();node.click();await ready();}
const resize=width=>frame.style.width=width+'px';
document.querySelector('#width').onchange=e=>resize(e.target.value);
document.querySelector('#morning').onclick=()=>{const wrap=$('.su-timetable-wrap'),row=$('[data-hour="8"]');if(wrap&&row)wrap.scrollTop=row.offsetTop-$('.su-time-head').offsetHeight;};
document.querySelector('#reset').onclick=async()=>{await frame.contentWindow.BookingFixture.reset();result.textContent='합성 예약 화면';};
document.querySelector('#run').onclick=async()=>{await ready();result.innerHTML='';const F=frame.contentWindow.BookingFixture,run=async(name,fn)=>{const li=document.createElement('li');li.textContent='진행 · '+name;result.append(li);try{await fn();li.textContent='PASS · '+name;}catch(e){li.textContent='FAIL · '+name+' · '+e.message;}};
 await run('24시간·분류·여러 자원·준비 정리 제거',async()=>{await F.reset();check(all('.su-axis-label').length===24,'시간 행');check($('.su-time-end').textContent.includes('24:00'),'24:00');check(all('.su-kind-heading').length===3,'분류');check(all('[data-booking="surgery"]').length>1,'여러 자원·연속 시간');check(!$('[data-hour="0"] [data-booking="night"]'),'전날 정리 시간 제거');check(F.calls.filter(x=>x.path.includes('/bookings?')).length===1,'인접 날짜 조회');check(!all('.su-time-lane [data-booking="cancelled"]').length,'취소 예약 점유');});
 await run('종류 필터·23시 빈 칸·익일 00시 저장',async()=>{await click('[data-booking-kind="equipment"]');await click('[data-slot-hour="23"][data-slot-resource="e"]');check($('[name=startAt]').value===F.date+'T23:00','시작');check($('[name=endAt]').value===F.shift(1)+'T00:00','종료');check($('[name=resourceIds][value=e]').checked,'장비 자동 선택');input('[name=title]','합성 자정 예약');await click('[data-booking-form] button[type=submit]');check($('.su-timetable'),'저장 후 시간표');check(F.bookings.some(b=>b.body.title==='합성 자정 예약'),'저장 누락');});
 await run('예약 수정·실패 시 입력 유지·취소 후 시간 해제',async()=>{await F.reset();const wrap=$('.su-timetable-wrap');wrap.scrollTop=$('[data-hour="8"]').offsetTop;const scroll=wrap.scrollTop;await click('[data-booking="us1"]');input('[name=title]','변경한 초음파');await click('[data-booking-form] button[type=submit]');check(F.bookings.find(b=>b.id==='us1').body.title==='변경한 초음파','수정');check($('.su-saved-booking')&&$('[data-booking-feedback]').textContent.includes('예약 저장 완료'),'저장 완료·예약 강조');check(Math.abs($('.su-timetable-wrap').scrollTop-(9.5*96-96))<2,'저장 예약 시간으로 이동');await click('[data-booking="us1"]');F.fail(true);input('[name=title]','유지할 입력');await click('[data-booking-form] button[type=submit]');check($('[name=title]').value==='유지할 입력','실패 시 입력 소실');check($('[data-su-message]').textContent.includes('합성 충돌'),'오류 안내');F.fail(false);await click('[data-act=close-booking]');await click('[data-booking="us1"]');await click('[data-act=cancel-booking]');await click('[data-act=confirm-cancel]');check(!all('.su-time-lane [data-booking="us1"]').length,'취소 점유');check($('.su-cancelled-list').textContent.includes('변경한 초음파'),'취소 이력');});
 await run('날짜 이동·빈 날짜·분류 유지',async()=>{await F.reset();await click('[data-booking-kind="ultrasound"]');await click('[data-day="1"]');check($('[data-filter=day]').value===F.shift(1),'다음날');check(all('.su-kind-heading').length===1,'종류 유지');check(all('.su-axis-label').length===24,'빈 날짜 시간표');await click('[data-day="-1"]');check($('[data-booking="us1"]'),'이전날 복원');});
 await run('날짜 조회 실패 시 기존 날짜·시간표 유지',async()=>{await F.reset();F.failLoad(true);await click('[data-day="1"]');check($('[data-filter=day]').value===F.date,'실패 날짜 잔류');check($('[data-filter=day]').value===F.date,'표의 날짜 불일치');check($('[data-su-message]').textContent.includes('합성 조회 실패'),'실패 안내');check(!$('[data-filter=day]').disabled,'조회 잠금 잔류');F.failLoad(false);});
 await run('조회 권한·중지 장비·불완전 조회',async()=>{await F.reset(true);check(!all('[data-slot-hour],[data-act=new],[data-act=resources]').length,'권한');await click('[data-booking="surgery"]');check($('[data-booking-form] fieldset').disabled,'조회 전용 상세');await F.reset();check(!all('[data-slot-resource="stopped"]').length,'사용 중지 장비');F.incomplete(true);await click('[data-act=refresh]');check(!all('[data-slot-hour]').length,'불완전 조회에 예약 가능 칸');check($('.su-warning').textContent.includes('일부'),'안내');});
 for(const width of [390,1200])await run('화면 폭 '+width+' · 내부 스크롤·표제·줄바꿈',async()=>{resize(width);await F.reset();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));check(d().documentElement.scrollWidth<=frame.contentWindow.innerWidth+1,'화면 밖 넘침');const wrap=$('.su-timetable-wrap');check(wrap.scrollHeight>wrap.clientHeight,'24시간 세로 스크롤');if(width===390)check(wrap.scrollWidth>wrap.clientWidth,'모바일 가로 스크롤');for(const b of all('.su-time-booking'))check(b.scrollWidth<=b.clientWidth+1,'예약 문구 잘림');wrap.scrollTop=$('[data-hour="8"]').offsetTop-$('.su-time-head').offsetHeight;await new Promise(r=>requestAnimationFrame(r));check(Math.abs($('.su-time-head').getBoundingClientRect().top-wrap.getBoundingClientRect().top)<3,'고정 표제');await click('[data-act=new]');const panel=$('.su-booking-panel'),rect=panel.getBoundingClientRect(),footer=$('.su-panel-actions').getBoundingClientRect();check(rect.left>=0&&rect.right<=frame.contentWindow.innerWidth+1,'패널 화면 밖 넘침');check(footer.bottom<=frame.contentWindow.innerHeight+1&&footer.height>30,'하단 저장 버튼 가시성');if(width===390)check(panel.getAttribute('role')==='dialog'&&panel.getAttribute('aria-modal')==='true','모바일 전체 화면 대화상자');await click('[data-act=close-booking]');});
 await run('시설 수정·삭제·기존 예약 보존',async()=>{await F.reset();await click('[data-act=resources]');await click('[data-resource="s"]');check(!$('[name=beforeMinutes]')&&!$('[name=afterMinutes]'),'준비 정리 입력 잔류');input('[name=name]','수술실 수정');await click('[data-resource-editor="s"] button[type=submit]');check($('[data-resource="s"]').closest('.su-listrow').textContent.includes('수술실 수정'),'수정 반영');await click('[data-delete-resource="s"]');check(!$('[data-resource="s"]'),'삭제 후 설정 잔류');await click('[data-act=back]');check($('[data-booking="surgery"]'),'기존 예약 소실');check(!$('[data-slot-resource="s"]'),'삭제 자원에 새 예약');});
 await run('동의서 환자 검색·Enter·자동입력·수동 변경 연결 해제',async()=>{await F.reset(false,false,'consents');await click('[data-act=new]');check($('[data-patient-query]')&&getComputedStyle($('[data-patient-query]')).display!=='none','환자 검색 노출');input('[name=patientName]','이전 환자');input('[name=guardianAddress]','이전 주소');input('[name=patientNotes]','이전 환자 특이사항');input('[data-patient-query]','검색');$('[data-patient-query]').dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await ready();check(!$('[data-consent-list]'),'Enter가 동의서를 제출함');await click('[data-patient="0"]');check($('[name=patientName]').value==='검색 환자','환자명');check($('[name=chartNumber]').value==='SYN-001','차트번호');check($('[name=guardianName]').value==='합성 보호자','보호자');check($('[name=guardianPhone]').value==='01000000000','연락처');check(!$('[name=guardianAddress]').value&&!$('[name=patientNotes]').value,'이전 환자 정보 잔류');await click('[data-act=save-consent-draft]');check(F.calls.findLast(c=>c.method==='POST').body.body.patientId==='synthetic-patient','환자 연결');input('[name=patientName]','수동 변경');await click('[data-act=save-consent-draft]');check(F.calls.findLast(c=>c.method==='POST').body.body.patientId==='','오래된 환자 ID 잔류');});
 await run('연속 블록·30분 추가·패널 닫기·소요시간 자동 계산',async()=>{await F.reset();check(all('[data-booking="surgery"]').length===2,'시설마다 한 개의 블록');const block=$('[data-booking="surgery"]');check(block.style.top==='880px'&&block.style.height==='208px','분 단위 시간 비례');check(!$('[data-slot-hour="10.5"][data-slot-resource="u"]'),'점유된 칸 추가 제거');await click('[data-slot-hour="10.25"][data-slot-resource="u"]');check($('[name=startAt]').value===F.date+'T10:15','30분 시작 시각');check($('.su-timetable')&&$('.su-booking-panel'),'시간표 유지');await click('[data-duration="120"]');check($('[name=endAt]').value===F.date+'T12:15','2시간 자동 계산');change($('[name=startAt]'),F.date+'T11:00');check($('[name=endAt]').value===F.date+'T13:00','시작 변경 시 소요시간 유지');await click('[data-act=close-booking]');check(!$('.su-booking-panel')&&$('.su-timetable'),'닫기 후 시간표');});
 await run('시설 선택·최근 담당자·환자 연결 변경',async()=>{await F.reset();await click('[data-booking="us1"]');input('[name=title]','최근 담당자 예약');await click('[data-booking-form] button[type=submit]');await click('[data-booking-kind="ultrasound"]');await click('[data-act=new]');check($('[name=resourceIds][value=u]').checked,'종류 필터 시설 자동 선택');check($('[name=staffIds][value=usvet]').checked,'최근 담당자 유지');input('[data-patient-query]','검색');await click('[data-act=patient-search]');await click('[data-patient="0"]');check($('[data-patient-selected]').textContent.includes('검색 환자'),'선택 환자 요약');await click('[data-act=patient-unlink]');check(!$('[data-patient-selected]').textContent,'연결 해제');await click('[data-act=close-booking]');});
 await run('미저장 예약 날짜 이동 보호·설정에서 돌아오기',async()=>{await F.reset();await click('[data-act=new]');input('[name=title]','보존할 입력');frame.contentWindow.confirm=()=>false;await click('[data-day="1"]');check($('[name=title]').value==='보존할 입력'&&$('[data-filter=day]').value===F.date,'이동 취소 시 입력 소실');frame.contentWindow.confirm=()=>true;await click('[data-day="1"]');check(!$('.su-booking-panel')&&$('[data-filter=day]').value===F.shift(1),'이동 승인 후 날짜');await click('[data-act=new]');await click('[data-act=resources]');await click('[data-act=back]');check($('.su-timetable'),'설정 뒤 예약표 복귀');});
 await run('짧은 예약 환자명·당일 목록·중지 시설 표시',async()=>{await F.reset();check($('[data-booking="us2"] .su-card-patient').textContent.includes('us2'),'30분 예약 환자명');check(!$('[data-schedule-resource="stopped"]'),'빈 중지 장비 숨김');const toggle=$('[data-filter=inactive]');toggle.checked=true;change(toggle,toggle.value);await ready();check($('[data-schedule-resource="stopped"]'),'중지 장비 표시');await click('[data-booking-view-mode=list]');check(all('.su-day-row').length===3,'공유 시설 예약 중복 집계');check($('.su-day-list').textContent.includes('초음파 수의사'),'목록 담당자');await click('.su-day-row[data-booking="us2"]');check($('.su-booking-panel')&&$('.su-day-list'),'목록에서 상세 열기');await click('[data-act=close-booking]');});
 await run('겹침 사전 안내·점유 시간 저장 방지',async()=>{await F.reset();await click('[data-add-resource=u]');change($('[name=startAt]'),F.date+'T09:45');change($('[name=endAt]'),F.date+'T10:00');input('[name=title]','겹침 검증');await wait(()=>$('[data-booking-conflicts]').textContent.includes('시간 겹침 1건'));const before=F.calls.filter(c=>c.method==='POST').length;await click('[data-booking-form] button[type=submit]');check(F.calls.filter(c=>c.method==='POST').length===before,'알려진 겹침을 서버 저장 요청함');check($('[name=title]').value==='겹침 검증','겹침 시 입력 소실');await click('[data-act=close-booking]');});
 await run('복귀 시 자동 갱신·작성 중 입력과 수정 버전 보존',async()=>{await F.reset();await click('[data-booking="us1"]');input('[name=title]','작성 중인 내용');const form=$('[data-booking-form]');F.remoteAdd();F.remoteEdit('us1');frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>$('[data-sync-message]').textContent.includes('다른 곳에서 변경'));check($('[data-booking-form]')===form&&$('[name=title]').value==='작성 중인 내용','자동 갱신이 폼 변경');check($('[data-booking="remote"]'),'외부 예약 미반영');await click('[data-act=close-booking]');F.failLoad(true);frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>$('[data-sync-message]').textContent.includes('자동 갱신 실패'));check($('[data-booking="remote"]'),'갱신 실패 시 기존 예약 소실');F.failLoad(false);});
 await run('다른 날짜 저장 후 이동·명확한 완료 표시',async()=>{await F.reset();await click('[data-add-resource=u]');change($('[name=startAt]'),F.shift(1)+'T14:00');change($('[name=endAt]'),F.shift(1)+'T14:15');input('[name=title]','다음날 검사');await click('[data-booking-form] button[type=submit]');check($('[data-filter=day]').value===F.shift(1),'저장 날짜로 이동');check($('[data-booking-feedback]').textContent.includes(F.shift(1))&&$('.su-saved-booking'),'이동 완료 안내·강조');});
 await run('저장 중 입력 잠금·실패 후 복구',async()=>{await F.reset();await click('[data-booking="us1"]');input('[name=title]','잠금 검증');F.saveDelay(300);F.fail(true);const form=$('[data-booking-form]');form.requestSubmit();await wait(()=>form.getAttribute('aria-busy')==='true');check($('[name=title]').disabled&&$('[name=note]').disabled,'입력 잠금 누락');check(form.querySelector('[type=submit]').textContent==='저장 중…','저장 상태');await ready();check(!$('[name=title]').disabled&&$('[name=title]').value==='잠금 검증','실패 후 잠금·입력 복구');F.fail(false);await click('[data-act=close-booking]');check(!$('[data-booking-panel-host]').style.height,'패널 높이 잔류');});
 await run('수정 버전 경고 유지·최신 예약 비교·겹침 상세 확인',async()=>{await F.reset();await click('[data-booking="us1"]');input('[name=note]','보존할 메모');F.remoteEdit('us1');frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>$('[data-sync-message]').textContent.includes('다른 곳에서 변경'));await click('[data-act=latest-booking]');check($('[data-latest-preview]').textContent.includes('다른 직원 수정'),'최신 내용 확인');check($('[name=note]').value==='보존할 메모','비교 중 입력 소실');frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>!$('[data-act=latest-booking]').hidden);check($('[data-panel-sync]').textContent.includes('다른 곳에서 변경'),'두 번째 갱신 후 경고 소실');await click('[data-act=close-booking]');await click('[data-add-resource=u]');change($('[name=startAt]'),F.date+'T09:45');change($('[name=endAt]'),F.date+'T10:00');await wait(()=>$('[data-booking-conflicts]').textContent.includes('초음파실 겹침'));await wait(()=>$('[data-conflict-preview="0"]'));await click('[data-conflict-preview="0"]');check($('[data-conflict-details]').textContent.includes('합성 환자 us1'),'겹침 상세');check($('.su-booking-panel'),'상세 확인 시 입력 폼 소실');await click('[data-act=close-booking]');});
 await run('검색·담당자 필터와 점유 시간 보호·초기화',async()=>{await F.reset();input('[data-booking-query]','us2');check(all('.su-time-booking').length===1,'환자 검색');check(!$('[data-slot-hour="9.5"][data-slot-resource="u"]'),'검색으로 숨겨진 예약을 빈 칸으로 표시');check($('.su-filtered-booking'),'숨겨진 점유 표시');await click('[data-act=clear-booking-search]');change($('[data-booking-staff]'),'vet');check(all('.su-time-booking').length===2,'담당자 필터');await click('[data-act=clear-booking-search]');check(all('.su-time-booking').length===4,'검색 해제 전체 복원');});
 await run('카드 세 가지 정보·오늘 버튼 높이·완료 안내 제거',async()=>{await F.reset();for(const id of ['us1','us2']){const card=$('[data-booking="'+id+'"]');for(const selector of ['.su-card-patient','.su-card-staff','.su-card-title']){const n=card.querySelector(selector);check(frame.contentWindow.getComputedStyle(n).display!=='none','카드 정보 숨김 '+selector);}}const today=$('[data-act=today]'),dateInput=$('[data-filter=day]');check(Math.abs(today.getBoundingClientRect().height-dateInput.getBoundingClientRect().height)<1,'오늘 높이 불일치');check(frame.contentWindow.getComputedStyle(today).whiteSpace==='nowrap','오늘 줄바꿈');await click('[data-booking="us1"]');input('[name=title]','완료 안내 검증');await click('[data-booking-form] button[type=submit]');check($('[data-booking-feedback]').textContent.includes('예약 저장 완료'),'완료 안내');await click('[data-day="1"]');check(!$('[data-booking-feedback]').textContent,'날짜 변경 뒤 완료 안내 잔류');});
 await run('필터 접기·적용 조건 유지·빈 결과 안내',async()=>{await F.reset();check($('[data-secondary-filters]').hidden,'초기 필터 접기');input('[data-booking-query]','결과 없는 검색어');await click('[data-booking-view-mode=list]');check($('.su-empty').textContent.includes('조건에 맞는'),'빈 결과 안내');check($('.su-schedule-count').textContent==='전체 3건 중 0건 표시','전체·표시 건수');await click('[data-act=toggle-booking-filters]');check($('[data-secondary-filters]').hidden&&$('[data-active-filters]').textContent.includes('결과 없는 검색어'),'접힌 필터 조건 표시');await click('[data-clear-filter=query]');check(all('.su-day-row').length===3,'조건 해제 복원');});
 await run('자동 갱신 담당자 목록·선택 유지·카드 포커스 복원',async()=>{await F.reset();change($('[data-booking-staff]'),'vet');F.remoteStaff();frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>Array.from($('[data-booking-staff]').options).some(o=>o.value==='newvet'));check($('[data-booking-staff]').value==='vet','기존 담당자 선택 소실');await click('[data-act=clear-booking-search]');$('[data-booking="us1"]').focus();F.remoteAdd('focus-refresh');frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>$('[data-booking="focus-refresh"]'));check(d().activeElement.dataset.booking==='us1','갱신 후 예약 포커스 소실');F.remoteCancel('us1');frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>!all('.su-time-booking[data-booking="us1"]').length);check(d().activeElement!==d().body,'취소 후 대체 포커스 없음');});
 await run('간결한 시간 입력·익일 종료·선택 요약·템플릿',async()=>{await F.reset();frame.contentWindow.localStorage.clear();await click('[data-slot-hour="23"][data-slot-resource="u"]');check(!$('[data-resource-options]').open,'공간 기본 접힘');check($('[data-resource-summary]').textContent.includes('초음파실'),'선택 공간 요약');input('[data-time-duration]','90');check($('[name=endAt]').value===F.shift(1)+'T00:30','익일 자동 종료');input('[data-time-date]',F.shift(1));input('[data-time-start]','14:00');check($('[name=startAt]').value===F.shift(1)+'T14:00','날짜 시각 동기화');input('[name=title]','합성 검사 템플릿');await click('[data-act=save-template]');await click('[data-act=close-booking]');await click('[data-act=new]');change($('[data-booking-template]'),'0');check($('[name=title]').value==='합성 검사 템플릿'&&$('[data-time-duration]').value==='90','템플릿 명칭 시간');check($('[name=resourceIds][value=u]').checked,'템플릿 공간');check(!$('[name=patientName]').value,'템플릿 환자 유출');await click('[data-act=close-booking]');frame.contentWindow.localStorage.clear();});
 await run('환자 입력 통합·담당자 검색·시간 변경·화면 내 취소',async()=>{await F.reset();await click('[data-booking="us1"]');input('[data-patient-query]','검색');await click('[data-act=patient-search]');await click('[data-patient="0"]');check($('[name=patientName]').closest('label').hidden,'연결 환자 중복 입력');check($('.su-patient .su-actions').hidden,'검색 영역 축약');await click('[data-act=patient-change]');check(!$('.su-patient .su-actions').hidden,'환자 변경 검색');await click('[data-act=patient-unlink]');check(!$('[name=patientName]').closest('label').hidden,'직접 입력 복원');input('[data-staff-search]','초음파');check($('[name=staffIds][value=vet]').closest('label').hidden,'담당자 검색');await click('[data-act=change-time]');check(d().activeElement.hasAttribute('data-time-date'),'시간 변경 포커스');await click('[data-act=cancel-booking]');check(!$('[data-cancel-panel]').hidden&&$('[data-cancel-panel]').textContent.includes('09:30'),'취소 대상 요약');change($('[data-cancel-reason]'),'other');await click('[data-act=confirm-cancel]');check(F.bookings.find(b=>b.id==='us1').status==='booked','기타 사유 누락 취소');input('[data-cancel-other]','합성 일정 변경');await click('[data-act=confirm-cancel]');check(F.bookings.find(b=>b.id==='us1').body.cancelReason==='합성 일정 변경','사유 저장');});
 await run('조회 소요시간 분리·환자 우선·시간 강조',async()=>{await F.reset();await click('[data-booking="us1"]');await click('[data-act=close-booking]');await click('[data-act=new]');check($('[data-time-duration]').value==='60','조회한 45분이 신규 기본값에 전파됨');check(d().activeElement.hasAttribute('data-patient-query'),'환자 검색 우선');check(!$('[data-manual-patient]').open,'직접입력 기본 접기');await click('[data-act=close-booking]');await click('[data-booking="us1"]');await click('[data-act=change-time]');check($('[data-time-editor]').classList.contains('su-time-editing')&&!$('[data-time-help]').hidden,'시간 변경 강조');});
 await run('비활성 기존 담당자 보존',async()=>{await F.reset();const b=F.bookings.find(b=>b.id==='us1');b.body.staffIds=['former'];b.body.staffNames=['이전 담당자'];await click('[data-act=refresh]');await click('[data-booking="us1"]');check($('[name=staffIds][value=former]').checked,'기존 담당자 선택 누락');check($('[data-staff-summary]').textContent.includes('비활성'),'기존 상태 표시');input('[name=title]','담당 보존');await click('[data-booking-form] button[type=submit]');check(F.bookings.find(b=>b.id==='us1').body.staffIds.includes('former'),'저장 시 담당 소실');});
 await run('취소 중 저장 차단·Enter·복귀·완료',async()=>{await F.reset();await click('[data-booking="us1"]');await click('[data-act=cancel-booking]');check($('[data-booking-form] button[type=submit]').disabled,'취소 중 저장 활성');const count=F.calls.filter(c=>c.method==='POST').length;$('[data-cancel-other]').dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));$('[data-booking-form]').dispatchEvent(new frame.contentWindow.Event('submit',{bubbles:true,cancelable:true}));await ready();check(F.calls.filter(c=>c.method==='POST').length===count,'취소 중 일반 저장됨');await click('[data-act=dismiss-cancel]');check(!$('[data-booking-form] fieldset').disabled,'취소 복귀 잠금 해제');check($('[type=submit]').disabled,'변경 없는 예약 저장 차단');await click('[data-act=cancel-booking]');await click('[data-act=confirm-cancel]');check($('[data-booking-feedback]').textContent.includes('취소했습니다'),'취소 완료 안내');});
 await run('템플릿 장비 대체·관리·잘못된 시간 차단',async()=>{await F.reset();frame.contentWindow.localStorage.setItem('carestep-booking-templates:owner',JSON.stringify([{title:'기존 장비 검사',minutes:40,resourceIds:['u','missing'],resourceNames:['초음파실','삭제 장비']}]));await click('[data-act=new]');input('[name=title]','보존 입력');change($('[data-booking-template]'),'0');check($('[name=title]').value==='보존 입력','대체 전 입력 변경');check($('[data-template-repair]').textContent.includes('삭제 장비'),'누락 장비 이름');change($('[data-template-replacement]'),'e');await click('[data-act=apply-repaired-template]');check($('[name=title]').value==='기존 장비 검사'&&$('[name=resourceIds][value=u]').checked&&$('[name=resourceIds][value=e]').checked,'대체 적용');input('[data-time-duration]','0');await click('[data-act=save-template]');check(JSON.parse(frame.contentWindow.localStorage.getItem('carestep-booking-templates:owner'))[0].minutes===40,'잘못된 소요시간 저장');input('[data-time-duration]','50');await click('[data-act=save-template]');input('[data-template-name="0"]','변경 이름');await click('[data-template-rename="0"]');check($('[data-booking-template]').textContent.includes('변경 이름'),'템플릿 이름 변경');await click('[data-template-delete="0"]');check(JSON.parse(frame.contentWindow.localStorage.getItem('carestep-booking-templates:owner')).length===0,'템플릿 삭제');await click('[data-act=close-booking]');frame.contentWindow.localStorage.removeItem('carestep-booking-templates:owner');});
 await run('모바일 보이는 요소만 포커스 순환',async()=>{await F.reset();resize(390);await click('[data-booking="us1"]');const last=$('.su-panel-actions [data-act=close-booking]');last.focus();last.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));check(d().activeElement===$('.su-panel-heading [data-act=close-booking]'),'숨겨진 버튼으로 포커스 이탈');await click('[data-act=close-booking]');resize(1200);});
 await run('목록 갱신 실패 후 중복 저장 방지와 복구',async()=>{await F.reset();await click('[data-slot-hour="14"][data-slot-resource="u"]');input('[name=title]','한 번만 저장');F.failAfterSave(true);await click('[data-booking-form] button[type=submit]');check(!$('.su-booking-panel')&&!$('[data-booking-form]'),'저장 성공 후 폼 잔류');check($('[data-act=reload-saved]'),'조회 재시도 없음');check(F.calls.filter(c=>c.method==='POST').length===1,'중복 제출');F.failLoad(false);await click('[data-act=reload-saved]');check($('.su-time-booking[title*="한 번만 저장"]'),'저장 예약 복구');});
 await run('변경 없는 저장 차단과 원상 복구',async()=>{await F.reset();await click('[data-booking="us1"]');check($('[type=submit]').disabled,'변경 전 저장 활성');const old=$('[name=title]').value;input('[name=title]','변경');await Promise.resolve();check(!$('[type=submit]').disabled,'변경 후 저장 비활성');input('[name=title]',old);await Promise.resolve();check($('[type=submit]').disabled,'원상 복구 저장 활성');let prompts=0;frame.contentWindow.confirm=()=>{prompts++;return true;};await click('[data-act=close-booking]');check(prompts===0,'원상 복구 후 불필요 경고');frame.contentWindow.confirm=()=>true;});
 await run('템플릿 편집 유지와 Enter 분리',async()=>{await F.reset();frame.contentWindow.localStorage.setItem('carestep-booking-templates:owner',JSON.stringify([{title:'원래 템플릿',minutes:30,resourceIds:['u']}]));await click('[data-act=new]');input('[data-template-name="0"]','작성 중 이름');input('[name=title]','수술명 수정');check($('[data-template-name="0"]').value==='작성 중 이름','이름 편집 소실');const before=F.calls.filter(c=>c.method==='POST').length;$('[data-template-name="0"]').dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await ready();check(F.calls.filter(c=>c.method==='POST').length===before,'Enter 예약 제출');check(JSON.parse(frame.contentWindow.localStorage.getItem('carestep-booking-templates:owner'))[0].title==='작성 중 이름','Enter 이름 변경');await click('[data-act=close-booking]');frame.contentWindow.localStorage.removeItem('carestep-booking-templates:owner');});
 await run('작성 중 선택지 갱신과 입력 보존',async()=>{await F.reset();await click('[data-booking="us1"]');input('[name=note]','작성 보존');F.remoteOptions();frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));await wait(()=>$('[name=resourceIds][value="new-r"]'));check($('[name=staffIds][value=newvet]'),'새 담당자 없음');check($('[name=resourceIds][value=u]').checked&&$('[name=resourceIds][value=u]').closest('label').textContent.includes('사용 중지'),'중지 선택 상태 소실');check($('[name=note]').value==='작성 보존','입력 소실');await click('[data-act=close-booking]');});
 await run('담당자 조회 대기 중 입력 유지와 저장 후 다음 예약 초기화',async()=>{
  let finishMembers;
  const membersReady=new Promise(resolve=>{finishMembers=resolve;});
  const staff='[name=staffIds][value=usvet]';
  try{
   await F.reset(false,false,'bookings',{membersReady});
   await click('[data-slot-hour="14"][data-slot-resource="u"]');
   check(!$(staff)&&$('[data-booking-member-status]').textContent.includes('확인 중'),'담당자 로딩과 예약 입력이 동시에 가능한 상태가 아님');
   input('[name=title]','첫 검사');input('[name=note]','첫 메모');
   input('[data-patient-query]','검색');await click('[data-act=patient-search]');await click('[data-patient="0"]');
   check($('[name=patientName]').value==='검색 환자','첫 예약 환자 연결 누락');
  }finally{finishMembers();}
  await wait(()=>$(staff));
  check($('[name=title]').value==='첫 검사'&&$('[name=note]').value==='첫 메모'&&$('[name=patientName]').value==='검색 환자','담당자 조회 중 입력이나 환자 연결 소실');
  await click('[data-staff-summary]');await click(staff);await click('[data-save-next]');
  const existing=JSON.stringify(F.bookings);
  await click('[data-booking-form] button[type=submit]');
  const first=F.bookings.find(b=>b.body.title==='첫 검사');
  check(first?.body.patientId==='synthetic-patient'&&first.body.note==='첫 메모','첫 예약의 환자 연결이나 메모 저장 누락');
  check($('.su-booking-panel')&&$('[data-save-next]').checked,'다음 예약 폼 또는 연속 등록 선택 누락');
  check(!$('[name=patientName]').value&&!$('[name=note]').value&&!$('[name=title]').value&&!$('[data-patient-selected]').textContent,'이전 환자 정보 잔류');
  check($('[name=resourceIds][value=u]').checked&&$(staff)?.checked,'공간·담당자 소실');
  check($('[name=startAt]').value===F.date+'T15:00','다음 시작 시각');
  input('[name=title]','둘째 검사');await click('[data-save-close]');check(!$('.su-booking-panel'),'저장하고 닫은 뒤 다음 예약이 열림');
  const second=F.bookings.find(b=>b.body.title==='둘째 검사');
  check(second&&!second.body.patientId&&!second.body.patientName&&!second.body.note,'둘째 예약에 이전 환자 정보 저장');
  check(second.id!==first.id&&F.calls.filter(c=>c.method==='POST').length===2,'연속 저장 횟수 또는 동일 예약 덮어쓰기');
  check(JSON.stringify(F.bookings.filter(b=>b.id!==first.id&&b.id!==second.id))===existing,'기존 예약 변경');
 });
 await run('시설 이름 검색·종류·선택 상단 표시와 작성 입력 유지',async()=>{
  await F.reset();await click('[data-slot-hour="14"][data-slot-resource="u"]');
  await click('[data-resource-summary]');input('[name=title]','작성 중인 검사');
  const room=$('[name=resourceIds][value=u]'),device=$('[name=resourceIds][value=e]');
  check(room.closest('[data-booking-resource-group]').dataset.bookingResourceGroup==='selected','선택 시설이 목록 위에 표시되지 않음');
  check(device.closest('[data-booking-resource-group]').dataset.bookingResourceGroup==='equipment','장비 분류 누락');
  input('[data-booking-resource-search]','내시경');
  check(!room.parentElement.hidden&&!device.parentElement.hidden&&$('[name=resourceIds][value=s]').parentElement.hidden,'시설 검색으로 선택이 숨거나 다른 종류 결과가 남음');
  await click('[name=resourceIds][value=e]');
  check(device.checked&&device.closest('[data-booking-resource-group]').dataset.bookingResourceGroup==='selected','선택 직후 선택 영역으로 이동하지 않음');
  check($('[name=title]').value==='작성 중인 검사'&&!F.calls.some(c=>c.method==='POST'),'검색 중 작성 내용 또는 기록 변경');
 });
 await run('추천 시간은 직접 선택할 때 적용되고 이전 예약 시간과 다른 입력 유지',async()=>{
  await F.reset();F.remoteAdd();await click('[data-act=refresh]');
  await click('[data-slot-hour="14"][data-slot-resource="u"]');input('[name=title]','첫 검사');await click('[data-save-next]');
  await click('[data-booking-form] button[type=submit]');
  await wait(()=>$('[data-act=use-booking-time]'));
  const suggestion=$('[data-act=use-booking-time]');
  check($('[name=startAt]').value===F.date+'T15:00'&&suggestion.textContent.includes('15:15'),'시간을 자동으로 바꾸었거나 추천 시간 오류');
  input('[name=title]','둘째 검사');input('[name=note]','유지할 메모');
  await click('[data-act=use-booking-time]');
  await wait(()=>$('[name=startAt]').value===F.date+'T15:15');
  check($('[name=startAt]').value===F.date+'T15:15'&&$('[name=endAt]').value===F.date+'T16:15','추천 시간·소요시간 적용 오류');
  check($('[name=title]').value==='둘째 검사'&&$('[name=note]').value==='유지할 메모'&&$('[data-save-next]').checked,'추천 적용 시 작성 입력 또는 연속 등록 선택 소실');
  check(F.calls.filter(c=>c.method==='POST').length===1,'추천 시간 자동 저장');
  await click('[data-save-close]');
  check(!$('.su-booking-panel')&&F.calls.filter(c=>c.method==='POST').length===2,'닫기 저장 실패 또는 재등록');
 });
 await run('삭제된 장비는 다음 예약에 표시하고 기존 배정은 직접 해제할 때만 변경',async()=>{
  await F.reset();await click('[data-slot-hour="14"][data-slot-resource="u"]');await click('[data-resource-summary]');
  await click('[name=resourceIds][value=e]');input('[name=title]','장비가 연결된 첫 검사');
  F.deleteResourceAfterSave('e');await click('[data-save-next]');await click('[data-booking-form] button[type=submit]');
  const device='[name=resourceIds][value=e]',first=F.bookings.find(b=>b.body.title==='장비가 연결된 첫 검사');
  await wait(()=>$(device)?.parentElement.textContent.includes('삭제됨'));
  check($(device).checked,'다음 예약에서 삭제 장비 선택이 사라짐');
  input('[name=title]','작성 중인 둘째 검사');await click('[data-save-close]');
  check($('[name=title]').value==='작성 중인 둘째 검사'&&F.calls.filter(c=>c.method==='POST').length===1,'삭제된 장비를 확인하기 전에 저장 또는 입력 소실');
  await click(device);await click('[data-save-close]');
  check(!$('.su-booking-panel')&&F.calls.filter(c=>c.method==='POST').length===2,'대체 선택 후 저장 실패');
  await click('[data-booking="'+first.id+'"]');check($(device)?.checked,'기존 시설 배정이 표시되지 않음');
  input('[name=note]','메모만 수정');await click('[data-booking-form] button[type=submit]');
  const unchanged=F.bookings.find(b=>b.id===first.id);
  check(unchanged.body.note==='메모만 수정'&&unchanged.body.resourceIds.includes('e'),'메모만 수정했는데 배정이 변경됨');
  await click('[data-booking="'+first.id+'"]');await click('[data-resource-summary]');await click(device);
  await click('[data-booking-form] button[type=submit]');
  check(F.bookings.find(b=>b.id===first.id).body.resourceIds.join(',')==='u','직접 해제한 장비가 계속 남음');
 });
 await run('자정 연속 등록 날짜 이동',async()=>{await F.reset();await click('[data-slot-hour="23"][data-slot-resource="u"]');input('[name=title]','자정 직전 검사');$('[data-save-next]').checked=true;await click('[data-booking-form] button[type=submit]');await wait(()=>$('[data-filter=day]').value===F.shift(1));check($('[data-time-date]').value===F.shift(1)&&$('[data-time-start]').value==='00:00','다음 예약 날짜 시각');check(!$('[name=patientName]').value,'환자 초기화');await click('[data-act=close-booking]');});
 for(const view of ['timetable','list'])await run('취소 후 조회 실패·반복 조회 복구 '+view,async()=>{await F.reset();await click('[data-booking-view-mode="'+view+'"]');await click('[data-booking="us1"]');await click('[data-act=cancel-booking]');F.fail(true);await click('[data-act=confirm-cancel]');check(F.bookings.find(b=>b.id==='us1').status==='booked'&&$('[data-cancel-panel]'),'취소 요청 실패 시 화면 소실');F.fail(false);F.failLoad(true);await click('[data-act=confirm-cancel]');check(F.bookings.find(b=>b.id==='us1').status==='cancelled','취소 저장 실패');check(!$('.su-booking-panel')&&!$('[data-booking-form]'),'취소 성공 후 잠긴 폼 잔류');check(!$('.su-time-booking[data-booking="us1"]')&&!$('.su-day-row[data-booking="us1"]'),'취소 예약 점유 잔류');check($('[data-booking-feedback]').textContent.includes('취소 완료')&&$('[data-act=reload-saved]'),'취소 완료 조회 안내');const writes=F.calls.filter(c=>c.method==='POST').length;await click('[data-act=reload-saved]');check($('[data-booking-feedback]').textContent.includes('취소 완료')&&$('[data-act=reload-saved]'),'재실패 복구 버튼 소실');F.failLoad(false);await click('[data-act=reload-saved]');check(F.calls.filter(c=>c.method==='POST').length===writes,'조회 재시도 시 취소 재제출');check(!$('[data-act=reload-saved]')&&$('[data-booking-feedback]').textContent.includes('취소가 반영'),'목록 복구 완료');await click('[data-act=new]');check($('[name=title]')&&!$('[name=title]').disabled,'복구 후 새 예약 입력 잠김');await click('[data-act=close-booking]');});
 await run('미등록 시설은 등록 안내, 권한 없는 직원은 요청 안내',async()=>{await F.reset(false,true);check(!all('.su-axis-label').length,'미등록 시간표 숨김');check($('.su-resource-empty [data-act=resources]'),'시설 등록 바로가기');check(!all('[data-slot-hour]').length,'미등록 예약 버튼');await click('.su-resource-empty [data-act=resources]');check($('[data-act=new-resource]'),'시설 설정 열림');await F.reset(true,true);check($('.su-resource-empty').textContent.includes('등록을 요청'),'읽기 전용 요청 안내');check(!$('.su-resource-empty [data-act=resources]'),'권한 없는 등록 버튼 숨김');});
 await run('시설 검색은 띄어쓰기를 무시하고 Enter로 예약을 제출하지 않음',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','합성 시설 검색 예정');$('[data-resource-options]').open=true;
  const search=$('[data-booking-resource-search]');input('[data-booking-resource-search]','수 술 실A');
  const event=new frame.contentWindow.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
  search.dispatchEvent(event);check(event.defaultPrevented,'Enter 제출 차단 누락');
  check(!$('[name=resourceIds][value=s]').parentElement.hidden,'이름의 공백 정규화');
  check($('[name=resourceIds][value=u]').checked,'기존 선택 해제');
  check(!F.calls.some(x=>x.method==='POST'),'저장 호출 발생');
  search.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  check(search.value===''&&$('[data-booking-form]')&&$('[name=resourceIds][value=u]').checked,'Esc가 검색어 이외의 입력을 변경');
 });
 await run('다음 날 추천 시간에 날짜가 포함되고 직접 눌렀을 때만 반영',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','합성 다음 날 검사');
  await wait(()=>$('[data-act=find-next-booking-time]'));
  const from=F.calls.length;
  await click('[data-act=find-next-booking-time]');
  await wait(()=>$('[data-booking-next-day] [data-act=use-booking-time]'));
  const target='[data-booking-next-day] [data-act=use-booking-time]';
  check($(target).textContent.includes(F.shift(1)+' 00:00'),'날짜 표시 누락');
  check(F.calls.slice(from).filter(x=>x.path.includes('/bookings?day=')).every(x=>x.path.endsWith(F.shift(1))),'해당 날짜 밖 일정 조회');
  check($('[data-time-date]').value===F.date,'검색만으로 날짜 변경');
  await click(target);
  await wait(()=>$('[data-time-date]').value===F.shift(1));
  check($('[data-time-date]').value===F.shift(1)&&$('[data-time-start]').value==='00:00','선택한 날짜·시각 미반영');
  check($('[name=title]').value==='합성 다음 날 검사'&&!F.calls.some(x=>x.method==='POST'),'입력 변경 또는 자동 저장');
 });
 await run('자정을 넘는 추천에만 다음 날짜 일정이 추가되고 양쪽 날짜를 표시',async()=>{
  await F.reset();F.remoteAdd();F.nextDayLateOnly();
  await click('[data-slot-hour="15"][data-slot-resource="u"]');
  await wait(()=>$('[data-act=find-next-booking-time]'));
  const from=F.calls.length;
  await click('[data-act=find-next-booking-time]');
  await wait(()=>$('[data-booking-next-day] [data-act=use-booking-time]'));
  const target='[data-booking-next-day] [data-act=use-booking-time]';
  check($(target).textContent.includes(F.shift(1)+' 23:30 ~ '+F.shift(2)+' 00:30'),'자정 전후 날짜와 시각 누락');
  check(F.calls.slice(from).filter(x=>x.path.includes('/bookings?day=')).map(x=>x.path.split('day=')[1]).join(',')===[F.shift(1),F.shift(2)].join(','),'추천 범위에 필요한 날짜 조회');
  check($('[data-time-date]').value===F.date,'사용자 선택 전에 날짜 변경');
 });
 await run('저장 응답 손실 후 저장 확인만으로 다음 예약 열기',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','합성 응답 중단 예약');$('[data-save-next]').checked=true;F.dropSaveReply();
  await click('[data-booking-form] button[type=submit]');
  check(F.calls.filter(x=>x.method==='POST').length===1,'자동 중복 저장');
  check(F.calls.some(x=>x.path.includes('createRequestId=')),'예약 저장 여부 미조회');
  check($('[data-save-next]').checked&&$('[name=title]').value===''&&$('[data-time-start]').value==='16:00','다음 예약 미표시');
 });
 await run('저장 확인도 끊기면 작성 내용을 보존하고 같은 키로만 재시도',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','합성 재시도 예약');$('[data-save-next]').checked=true;F.dropSaveReply(2);
  await click('[data-booking-form] button[type=submit]');
  check(!$('[data-booking-recovery]').hidden&&$('[name=title]').value==='합성 재시도 예약','작성 입력이나 복구 안내 누락');
  check($('[name=resourceIds][value=u]').checked,'선택 시설 변경');
  await click('[data-booking-form] button[type=submit]');
  const requests=F.calls.filter(x=>x.method==='POST');
  check(requests.length===2&&requests[0].body.createRequestId===requests[1].body.createRequestId,'서로 다른 요청으로 재시도');
  check(F.bookings.filter(b=>b.body.title==='합성 재시도 예약').length===1,'중복 등록');
  check($('[data-save-next]').checked&&$('[name=title]').value==='','다음 예약 미표시');
 });
 await run('미저장이 확정되면 같은 창에서 초안을 수정하고 다음 예약까지 이어짐',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','합성 미저장 초안');input('[name=note]','유지할 합성 메모');
  $('[data-save-next]').checked=true;F.dropBeforeCreate();
  await click('[data-booking-form] button[type=submit]');
  check($('[data-booking-recovery-status]').textContent.includes('미저장이 확인됐습니다'),'미저장 안내 누락');
  check(!$('[data-booking-form] fieldset').disabled&&$('[data-time-start]')===d().activeElement,'시각 수정 가능 상태 및 초점');
  check($('[name=title]').value==='합성 미저장 초안'&&$('[name=note]').value==='유지할 합성 메모','초안 손실');
  check($('[data-save-next]').checked&&$('[name=resourceIds][value=u]').checked,'연속 등록 및 시설 선택 유지');
  change($('[data-time-start]'),'16:00');
  await click('[name=resourceIds][value=s]');await click('[name=resourceIds][value=u]');
  await click('[data-booking-form] button[type=submit]');
  const posts=F.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/bookings'));
  check(posts.length===2&&posts[0].body.createRequestId!==posts[1].body.createRequestId,'확정한 이전 요청을 재사용');
  check(F.bookings.filter(b=>b.body.title==='합성 미저장 초안'&&b.body.resourceIds[0]==='s').length===1,'수정한 예약이 한 건 저장되지 않음');
  check($('[data-save-next]').checked&&$('[name=title]').value===''&&$('[data-time-start]').value==='17:00','저장 후 다음 예약이 열리지 않음');
 });
 await run('저장 확인 후 목록이 실패해도 자정 다음 예약을 이어서 쓰고 같은 입력을 유지',async()=>{
  await F.reset();await click('[data-slot-hour="23"][data-slot-resource="u"]');
  input('[name=title]','합성 저장 응답 중단');$('[data-save-next]').checked=true;
  F.failAfterSave(true);F.dropSaveReply();
  await click('[data-booking-form] button[type=submit]');
  await wait(()=>$('[data-panel-reload] [data-act=reload-saved]'));
  const openForm=$('[data-booking-form]');
  check($('[data-time-date]').value===F.shift(1)&&$('[data-time-start]').value==='00:00','목록 실패 시 자정 다음 예약을 열지 않음');
  check(!$('[name=title]').value&&$('[name=resourceIds][value=u]').checked,'다음 예약의 환자 또는 시설 초기값');
  input('[name=title]','유지할 둘째 검사');input('[name=note]','유지할 메모');
  change($('[data-time-start]'),'01:30');
  await click('[data-panel-reload] [data-act=reload-saved]');
  check($('[data-booking-form]')===openForm&&$('[name=title]').value==='유지할 둘째 검사','재실패 후 작성 화면 교체');
  F.failLoad(false);await click('[data-panel-reload] [data-act=reload-saved]');
  check($('[data-booking-form]')===openForm&&$('[name=title]').value==='유지할 둘째 검사'&&$('[name=note]').value==='유지할 메모','목록 복구 후 작성 화면 또는 입력 교체');
  check($('[data-filter=day]').value===F.shift(1)&&$('[data-time-start]').value==='01:30'&&$('[data-save-next]').checked,'시간·날짜 또는 연속 등록 선택 변경');
  check(F.calls.filter(x=>x.method==='POST').length===1&&!$('[data-act=reload-saved]'),'재저장 발생 또는 복구 버튼 잔류');
 });
 await run('무관한 갱신과 당일 추천 변경에는 다음 날 추천과 키보드 초점 유지',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','유지할 다음 날 검사');
  await wait(()=>$('[data-act=find-next-booking-time]'));
  await click('[data-act=find-next-booking-time]');
  const nextSelector='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(nextSelector));const next=$(nextSelector);next.focus();const focused=d().activeElement===next;
  F.remoteEdit('surgery');frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
  await wait(()=>$('[data-panel-sync]').textContent.includes('갱신됐습니다'));
  check($(nextSelector)===next,'무관한 갱신에서 추천 소실');
  if(focused)check(d().activeElement===next,'무관한 갱신에서 키보드 초점 소실');
  F.remoteTimed('same-day-hit','16:00','16:30');
  await click('[data-act=refresh]');
  await wait(()=>$('[data-booking-conflicts] > [data-act=use-booking-time]')?.textContent.includes('16:30'));
  check($(nextSelector)===next&&$('[name=title]').value==='유지할 다음 날 검사','당일 추천 갱신에서 다음 날 추천 또는 입력 소실');
  F.remoteOvernight();await click('[data-act=refresh]');
  await wait(()=>$('[data-act=find-next-booking-time]'));
  check(!$(nextSelector)&&$('[data-time-date]').value===F.date,'겹치는 다음 날 추천을 유지하거나 날짜가 자동 변경됨');
  await click('[data-act=find-next-booking-time]');await wait(()=>$(nextSelector));
  check($(nextSelector).textContent.includes(F.shift(1)+' 00:30'),'겹침을 반영한 새 추천 시간 오류');
 });
 await run('오래 걸리는 목록 재조회 중 한 번 눌러 저장하고 늦은 목록은 무시',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','합성 목록 조회 실패 시작');$('[data-save-next]').checked=true;F.failAfterSave(true);
  await click('[data-booking-form] button[type=submit]');
  await wait(()=>$('[data-panel-reload] [data-act=reload-saved]'));
  F.failAfterSave(false);F.failLoad(false);
  input('[name=title]','한 번만 저장할 둘째 예약');input('[name=note]','합성 메모');
  const held=F.holdResources();
  try{
   $('[data-panel-reload] [data-act=reload-saved]').click();
   await held.enter.promise;
   await click('[data-booking-form] button[type=submit]');
   await wait(()=>$('[name=title]')?.value===''&&$('[data-time-start]').value==='17:00');
   check(F.calls.filter(c=>c.method==='POST').length===2,'재조회 중 한 번 저장으로 처리되지 않음');
   const newForm=$('[data-booking-form]');input('[name=title]','세 번째 작성 중');
   held.release.resolve();await held.returned.promise;
   await new Promise(r=>setTimeout(r,35));
   check($('[data-booking-form]')===newForm&&$('[name=title]').value==='세 번째 작성 중','늦은 목록이 현재 초안을 교체');
   check(F.bookings.filter(b=>b.body.title==='한 번만 저장할 둘째 예약').length===1,'중복 예약 등록');
  }finally{held.release.resolve();}
 });
 await run('다음 날 추천을 적용하기 전 날짜를 다시 확인하고 겹치면 새 추천만 표시',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','유지할 합성 초안');input('[name=note]','남겨둘 메모');
  await wait(()=>$('[data-act=find-next-booking-time]'));await click('[data-act=find-next-booking-time]');
  const option='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(option));
  F.failLoad(true);await click(option);
  await wait(()=>$('[data-booking-next-day-status]').textContent.includes('불러오지 못했습니다'));
  check($(option)&&$('[data-time-date]').value===F.date,'연결 오류에서 날짜 변경 또는 재시도 누락');
  F.failLoad(false);F.remoteNext('00:00','00:30');
  const from=F.calls.length;await click(option);
  await wait(()=>$(option)?.textContent.includes('00:30'));
  check(F.calls.slice(from).filter(c=>c.path.includes('/bookings?day=')).map(c=>c.path.split('day=')[1]).join(',')===F.shift(1),'예약 적용에 필요한 날짜를 한 번만 확인');
  check($('[data-booking-next-day-status]').textContent.includes('이전 추천 시간이 겹칩니다')&&$('[data-time-date]').value===F.date,'겹친 추천 시간이나 새 추천을 자동 반영');
  check($('[name=title]').value==='유지할 합성 초안'&&$('[name=note]').value==='남겨둘 메모','추천 확인 중 작성 내용 소실');
  await click(option);await wait(()=>$('[data-time-date]').value===F.shift(1));
  check($('[data-time-start]').value==='00:30'&&!F.calls.some(x=>x.method==='POST'),'직접 선택한 새 시간이 반영되지 않거나 자동 저장됨');
 });
 await run('추천 확인 중 시간을 수정하면 늦은 조회가 수정한 값을 바꾸지 않음',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  await wait(()=>$('[data-act=find-next-booking-time]'));await click('[data-act=find-next-booking-time]');
  const option='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(option));
  const held=F.holdDay(F.shift(1));
  try{
   $(option).click();await held.enter.promise;
   change($('[data-time-start]'),'16:30');
   held.release.resolve();await held.returned.promise;
   await new Promise(r=>setTimeout(r,35));
   check($('[data-time-date]').value===F.date&&$('[data-time-start]').value==='16:30','늦은 추천이 직접 바꾼 시간을 덮어씀');
  }finally{held.release.resolve();}
 });
 await run('당일 겹침에서 추천된 자정 이후 시각도 적용하기 전에 확인',async()=>{
  await F.reset();F.remoteOvernight();await click('[data-slot-hour="23"][data-slot-resource="u"]');
  change($('[data-time-start]'),'23:30');
  const primary='[data-booking-conflicts] > [data-act=use-booking-time]';
  await wait(()=>$(primary)?.textContent.includes(F.shift(1)+' 00:30'));
  F.remoteNext('00:30','01:00');await click(primary);
  const replacement='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(replacement)?.textContent.includes(F.shift(1)+' 01:00'));
  check($('[data-time-date]').value===F.date&&$('[data-time-start]').value==='23:30','새 추천을 직접 선택하기 전에 원래 날짜 또는 시각 변경');
  await click(replacement);await wait(()=>$('[data-time-date]').value===F.shift(1));
  check($('[data-time-start]').value==='01:00','직접 선택한 새 추천 시간이 반영되지 않음');
 });
 await run('추천 적용 직전에 중지된 시설은 현재 선택과 입력을 유지한 채 다시 선택',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','유지할 시설 변경 초안');input('[name=note]','보관할 메모');
  await wait(()=>$('[data-act=find-next-booking-time]'));await click('[data-act=find-next-booking-time]');
  const target='[data-booking-next-day] [data-act=use-booking-time]';await wait(()=>$(target));
  $('[data-resource-options]').open=true;
  input('[data-booking-resource-search]','초음파실');
  $('[data-resource-options]').open=false;
  F.pauseResource('u');
  const before=F.calls.length,schedule=F.holdDay(F.shift(1)),catalog=F.holdResources();
  try{
   await click(target);
   await Promise.all([schedule.enter.promise,catalog.enter.promise]);
   catalog.release.resolve();
   await wait(()=>$('[data-booking-next-day-status]').textContent.includes('다시 선택해주세요'));
   check(schedule.signal?.aborted,'사용 중지 확인 후 대기 중인 일정 조회가 취소되지 않음');
  }finally{catalog.release.resolve();schedule.release.resolve();}
  check(F.calls.slice(before).some(x=>x.method==='GET'&&x.path.endsWith('/resources')),'추천 적용 직전 시설 조회 누락');
  check($('[data-time-date]').value===F.date&&$('[data-time-start]').value==='15:00','사용 중지 시설로 추천 적용');
  check($('[data-resource-options]').open&&$('[name=resourceIds][value=u]').checked,'시설 선택으로 안내하지 않거나 기존 선택 해제');
  check($('[name=resourceIds][value=u]').parentElement.textContent.includes('사용 중지'),'최신 시설 상태 미표시');
  check($('[name=title]').value==='유지할 시설 변경 초안'&&$('[name=note]').value==='보관할 메모','시설 확인 중 초안 손실');
  check($('[name=resourceIds][value=e]').parentElement.hidden,'검색 조건이 선택 없이 초기화됨');
  await click('[data-act=show-available-booking-resources]');
  check($('[data-booking-resource-search]').value===''&&$('[name=resourceIds][value=u]').checked&&!$('[name=resourceIds][value=e]').parentElement.hidden,'모두 보기에서 검색 조건 또는 기존 선택이 올바르게 유지되지 않음');
  await click('[name=resourceIds][value=u]');await click('[name=resourceIds][value=e]');
  check($('[name=resourceIds][value=e]').checked&&!F.calls.some(x=>x.method==='POST'),'대체 시설 선택 불가 또는 자동 저장');
  await wait(()=>$(target)&&$(target).textContent.includes(F.shift(1)));
  check($('[data-time-date]').value===F.date&&$('[data-time-start]').value==='15:00','대체 시설의 추천 시간 자동 적용');
  await click(target);await wait(()=>$("[data-time-date]").value===F.shift(1));
  check($('[name=resourceIds][value=e]').checked&&$('[name=note]').value==='보관할 메모','추천 적용 후 대체 시설이나 메모가 바뀜');
 });
 await run('자동 새로고침이 사용 중지를 먼저 확인하면 조회를 취소하고 시설 선택 열기',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','새로고침 중 유지할 가상 예약');
  await wait(()=>$('[data-act=find-next-booking-time]'));await click('[data-act=find-next-booking-time]');
  const target='[data-booking-next-day] [data-act=use-booking-time]';await wait(()=>$(target));
  F.pauseResource('u');const board=F.holdResources(),boardDay=F.holdDay(F.date);
  let catalog,schedule;
  try{
   frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
   await Promise.all([board.enter.promise,boardDay.enter.promise]);
   catalog=F.holdResources();schedule=F.holdDay(F.shift(1));
   await click(target);await Promise.all([catalog.enter.promise,schedule.enter.promise]);
   const note=$('[name=note]');note.closest('details').open=true;input('[name=note]','새로고침 중인 메모');note.focus();note.setSelectionRange(3,3);
   board.release.resolve();
   await wait(()=>$('[data-resource-options]').open);
   check(schedule.signal?.aborted,'자동 새로고침 후 대기 중인 일정 조회가 취소되지 않음');
   check(d().activeElement===note&&note.selectionStart===3,'자동 새로고침이 메모 초점이나 커서를 이동함');
   check($('[name=resourceIds][value=u]').checked&&note.value==='새로고침 중인 메모'&&$('[data-time-date]').value===F.date,'재선택 안내 중 예약 또는 입력 변경');
  }finally{board.release.resolve();boardDay.release.resolve();catalog?.release.resolve();schedule?.release.resolve();}
 });
 await run('예약 목록 재조회 중에 누른 빈 시간 검색은 조회 후 한 번만 실행',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','목록 연결 오류를 재현할 합성 예약');$('[data-save-next]').checked=true;F.failAfterSave(true);
  await click('[data-booking-form] button[type=submit]');
  const retry='[data-panel-reload] [data-act=reload-saved]',search='[data-act=find-next-booking-time]',option='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(retry));F.failAfterSave(false);F.failLoad(false);
  input('[name=title]','최신 시간이 필요한 합성 예약');input('[data-time-start]','15:10');
  await wait(()=>$(search));await click(search);await wait(()=>$(option));
  const list=F.holdResources(),before=F.calls.length;
  const searchedDays=()=>F.calls.slice(before).filter(call=>call.path.endsWith('day='+F.shift(1)));
  try{
   $(retry).click();await list.enter.promise;
   $(search).click();$(search).click();
   check($('[data-booking-next-day-status]').textContent.includes('목록을 불러온 뒤'),'예약 목록 조회 중 검색 요청을 받았다는 표시가 없음');
   input('[data-time-duration]','75');
   await wait(()=>$('[data-booking-next-day-status]').textContent.includes('목록을 불러온 뒤'));
   check(!searchedDays().length,'예약 목록 조회가 끝나기 전에 빈 시간 조회가 시작됨');
  }finally{list.release.resolve();}
  await wait(()=>$(option)?.textContent.includes('00:00 ~ 01:15'));
  check(searchedDays().length===1,'예약 목록 조회 뒤 빈 시간을 여러 번 조회함');
  check($('[data-time-date]').value===F.date&&$('[data-time-start]').value==='15:10'&&$('[name=title]').value==='최신 시간이 필요한 합성 예약','예약 목록 조회 또는 추천이 작성 내용에 반영됨');
  check(F.calls.slice(before).every(call=>call.method!=='POST'),'대기 중인 검색이 예약 저장을 실행함');
 });
 await run('대기 중인 검색의 시설이 중지되면 목록 조회가 끝나기 전에 재선택하고 한 번 검색',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  input('[name=title]','목록 조회 실패를 재현할 가상 예약');$('[data-save-next]').checked=true;F.failAfterSave(true);
  await click('[data-booking-form] button[type=submit]');
  const retry='[data-panel-reload] [data-act=reload-saved]',search='[data-act=find-next-booking-time]',option='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(retry));F.failAfterSave(false);F.failLoad(false);
  input('[name=title]','시설이 중지되어도 남겨둘 예약');input('[data-time-start]','15:10');
  await wait(()=>$(search));await click(search);await wait(()=>$(option));
  $('[data-resource-options]').open=true;input('[data-booking-resource-search]','초음파실');$('[data-resource-options]').open=false;
  F.pauseResource('u');const list=F.holdResources(),listDay=F.holdDay(F.date),before=F.calls.length;
  const nextReads=()=>F.calls.slice(before).filter(call=>call.path.endsWith('day='+F.shift(1)));
  try{
   $(retry).click();await Promise.all([list.enter.promise,listDay.enter.promise]);
   $(search).click();
   const note=$('[name=note]');note.closest('details').open=true;input('[name=note]','예약 목록을 기다리며 남긴 메모');note.focus();note.setSelectionRange(3,3);
   list.release.resolve();await wait(()=>$('[data-resource-options]').open);
   check($('.su').getAttribute('aria-busy')==='true'&&$(search).hidden&&!nextReads().length,'목록을 기다리거나 사용 중지 시설로 추천을 조회함');
   check(d().activeElement===note&&note.selectionStart===3&&$('[name=resourceIds][value=u]').checked,'시설을 열면서 입력 중인 위치나 시설 선택을 바꿈');
   $('[data-act=show-available-booking-resources]').click();
   check($('[data-booking-resource-search]').value===''&&$('[name=resourceIds][value=u]').checked,'목록 조회 중 모두 보기에서 검색만 해제하지 못함');
   $('[name=resourceIds][value=u]').click();$('[name=resourceIds][value=e]').click();
   await wait(()=>$('[data-booking-next-day-status]').textContent.includes('목록을 불러온 뒤'));
   check(!nextReads().length,'목록 조회 중 대체 시설의 추천을 미리 조회함');
  }finally{list.release.resolve();listDay.release.resolve();}
  await wait(()=>$(option)?.textContent.includes(F.shift(1)));
  check(nextReads().length===1&&$('[data-time-date]').value===F.date&&$('[data-time-start]').value==='15:10','대체 시설 추천 중복 조회 또는 자동 적용');
  check($('[name=title]').value==='시설이 중지되어도 남겨둘 예약'&&$('[name=note]').value==='예약 목록을 기다리며 남긴 메모','시설 재선택 중 작성 내용이 사라짐');
 });
 await run('빈 시간 검색 전 최신 시설을 확인하고 선택 가능한 시설이 없으면 바로 안내',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',option='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(search));
  F.pauseResource('u');F.pauseResource('s');F.pauseResource('e');
  const held=F.holdResources(),before=F.calls.length;
  const searched=()=>F.calls.slice(before).some(call=>call.path.endsWith('day='+F.shift(1)));
  try{
   await click(search);await held.enter.promise;
   check(!searched(),'최신 시설 상태가 확인되기 전에 빈 시간 조회를 시작함');
   const note=$('[name=note]');note.closest('details').open=true;input('[name=note]','시설 검색을 기다리는 메모');note.focus();note.setSelectionRange(3,3);
   held.release.resolve();
   await wait(()=>$('[data-resource-options]').open);
   const empty=$('[data-booking-resource-empty]');
   check(!empty.hidden&&empty.textContent==='사용 가능한 시설·장비가 없습니다.'&&$('[data-booking-resource-search]').value==='','검색어 입력 전 사용 가능한 시설 없음 안내 누락');
   check(!searched()&&!$(option)&&$('[name=resourceIds][value=u]').checked,'사용 중지 시설로 추천하거나 기존 선택을 바꿈');
   check(d().activeElement===note&&note.selectionStart===3&&note.value==='시설 검색을 기다리는 메모','시설 선택 화면이 커서나 작성 내용을 바꿈');
  }finally{held.release.resolve();}
 });
 await run('자동 갱신 성공 뒤에만 이전 시설 목록 조회 실패 안내 지우기',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',reload='[data-act=reload-booking-facilities]';
  await wait(()=>$(search));
  F.pauseResource('u');F.pauseResource('s');F.pauseResource('e');
  await click(search);await wait(()=>$(reload)&&!$(reload).hidden);
  F.failResources(true);await click(reload);
  const status=$('[data-booking-resource-refresh-status]'),filter=$('[data-booking-resource-search]');
  await wait(()=>!status.hidden&&status.textContent.includes('불러오지 못했습니다'));
  input('[data-booking-resource-search]','초음파');filter.focus();filter.setSelectionRange(2,2);
  const onFocus=()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
  onFocus();await wait(()=>$('.su').textContent.includes('자동 갱신 실패'));
  check(!status.hidden&&status.textContent.includes('불러오지 못했습니다'),'실패한 자동 갱신이 이전 오류를 지움');
  F.failResources(false);onFocus();await wait(()=>status.hidden);
  check($('[data-booking-resource-empty]').textContent==='사용 가능한 시설·장비가 없습니다.'&&!$(reload).hidden,'시설이 없는 최신 목록의 상태를 잘못 표시함');
  check(d().activeElement===filter&&filter.selectionStart===2&&filter.value==='초음파'&&$('[name=resourceIds][value=u]').checked,'오류 안내를 지우면서 검색어, 커서 또는 시설 선택이 변경됨');
 });
 await run('예약 목록 자동 갱신 실패 시 최신 시설 목록만 반영',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',reload='[data-act=reload-booking-facilities]';
  await wait(()=>$(search));
  F.pauseResource('s');F.pauseResource('u');F.pauseResource('e');
  await click(search);await wait(()=>$(reload)&&!$(reload).hidden);
  F.failResources(true);await click(reload);
  const status=$('[data-booking-resource-refresh-status]'),filter=$('[data-booking-resource-search]');
  await wait(()=>!status.hidden&&status.textContent.includes('불러오지 못했습니다'));
  const before=all('[data-booking]').map(node=>node.dataset.booking).sort().join(',');
  const checked=$('[data-last-checked]').textContent;
  input('[name=title]','시설 갱신 중 유지할 가상 예약');input('[data-booking-resource-search]','내시경');filter.focus();filter.setSelectionRange(2,2);
  F.failResources(false);F.failLoad(true);F.resumeResource('e');F.remoteTimed('not-fetched','16:15','16:45');
  frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
  await wait(()=>status.hidden&&$('[name=resourceIds][value=e]'));
  check($('[data-panel-sync]').textContent.includes('예약 목록 자동 갱신 실패'),'예약 목록 실패 안내가 사라짐');
  check(all('[data-booking]').map(node=>node.dataset.booking).sort().join(',')===before&&$('[data-last-checked]').textContent===checked,'예약 목록 또는 최근 예약 확인 시각이 변경됨');
  check(d().activeElement===filter&&filter.selectionStart===2&&filter.value==='내시경','시설 갱신 후 검색어, 초점 또는 커서가 바뀜');
  check($('[name=title]').value==='시설 갱신 중 유지할 가상 예약'&&$('[name=resourceIds][value=u]').checked&&!$('[name=resourceIds][value=e]').checked,'시설 갱신 후 초안이나 기존 시설 선택이 바뀜');
  check(F.calls.every(call=>call.method!=='POST'),'자동 갱신이 예약 저장을 실행함');
 });
 await run('시설 목록 자동 갱신 실패 시 최신 예약만 반영하고 시설 오류 안내 유지',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',reload='[data-act=reload-booking-facilities]';
  await wait(()=>$(search));
  F.pauseResource('s');F.pauseResource('u');F.pauseResource('e');
  await click(search);await wait(()=>$(reload)&&!$(reload).hidden);
  F.failResources(true);await click(reload);
  const status=$('[data-booking-resource-refresh-status]'),filter=$('[data-booking-resource-search]');
  await wait(()=>!status.hidden&&status.textContent.includes('불러오지 못했습니다'));
  input('[name=title]','예약 갱신 중 유지할 가상 초안');input('[data-booking-resource-search]','초음파');filter.focus();filter.setSelectionRange(2,2);
  const existing=all('[data-booking]').map(node=>node.dataset.booking);
  F.resumeResource('e');F.remoteTimed('fresh-booking','16:15','16:45');
  frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
  await wait(()=>$('[data-booking="fresh-booking"]'));
  check($('[data-panel-sync]').textContent.includes('시설·장비 목록 자동 갱신 실패')&&!status.hidden&&status.textContent.includes('불러오지 못했습니다'),'시설 조회 실패 안내가 사라짐');
  check(existing.every(id=>all('[data-booking]').some(node=>node.dataset.booking===id))&&!$('[name=resourceIds][value=e]')&&!$(reload).hidden,'기존 예약을 지우거나 실패한 시설 조회 결과로 갱신함');
  check(d().activeElement===filter&&filter.selectionStart===2&&filter.value==='초음파'&&$('[name=resourceIds][value=u]').checked,'예약 갱신 후 검색어, 커서 또는 시설 선택이 변경됨');
  check($('[name=title]').value==='예약 갱신 중 유지할 가상 초안'&&F.calls.every(call=>call.method!=='POST'),'예약 갱신 후 초안 변경 또는 자동 저장');
 });
 await run('시설 응답 대기 중 최신 예약을 표시하고 미확인 시설의 새 예약을 제한',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const focus=()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
  const filter=$('[data-booking-resource-search]');
  $('[data-resource-options]').open=true;
  input('[name=title]','유지할 가상 예약 초안');
  input('[data-booking-resource-search]','초음파');filter.focus();filter.setSelectionRange(2,2);
  check(d().activeElement===filter&&filter.selectionStart===2,'시설 검색칸 초기 초점');
  F.failResources(true);focus();
  await wait(()=>$('[data-panel-sync]').textContent.includes('시설·장비 목록 자동 갱신 실패'));
  F.failResources(false);
  F.remoteAdd('new-facility-booking');
  const resource={id:'new-facility',name:'새 가상 장비',kind:'equipment',active:1};
  const item=F.bookings.find(row=>row.id==='new-facility-booking');
  item.body.resourceIds=[resource.id];item.body.resources=[resource];
  F.publishFacility(resource);
  const pending=F.holdResources();
  try{
   focus();await pending.enter.promise;
   await wait(()=>$('[data-booking="new-facility-booking"]'));
   check(all('.su-resource-heading').find(node=>node.textContent.includes(resource.name))?.textContent.includes('상태 확인 필요'),'미확인 시설 상태 누락');
   check(!$('[data-slot-resource="new-facility"]')&&!$('[name=resourceIds][value="new-facility"]'),'최신 상태 확인 전 예약 가능');
   check($('[data-panel-sync]').textContent.includes('시설·장비 목록 자동 갱신 실패'),'대기 중 기존 오류 안내 소실');
   check(d().activeElement===filter&&filter.selectionStart===2&&filter.value==='초음파','검색어 또는 커서 변경');
   const count=path=>F.calls.filter(call=>call.path.endsWith(path)).length;
   const previousResources=count('/resources'),previousBookings=count('/bookings?day='+F.date);
   F.remoteTimed('booking-on-return','16:15','16:45');
   focus();focus();d().dispatchEvent(new frame.contentWindow.Event('visibilitychange'));
   await wait(()=>$('[data-booking="booking-on-return"]'));
   check(count('/resources')===previousResources,'시설을 중복 조회함');
   check(count('/bookings?day='+F.date)===previousBookings+1,'복귀 후 예약을 한 번만 조회하지 않음');
   check(d().activeElement===filter&&filter.selectionStart===2&&filter.value==='초음파','복귀 조회로 검색어나 커서 변경');
   check($('[name=title]').value==='유지할 가상 예약 초안'&&$('[name=resourceIds][value=u]').checked,'초안이나 시설 선택 변경');
  }finally{pending.release.resolve();}
  await wait(()=>$('[data-add-resource="new-facility"]'));
  check(!$('[data-panel-sync]').textContent.includes('시설·장비 목록 자동 갱신 실패'),'최신 시설 반영 후 오류 안내 잔류');
  check(F.calls.every(call=>call.method!=='POST'),'자동 저장 실행');
 });
 await run('수동 새로고침에서 시설 응답 전에 예약 표시와 입력 유지',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const form=$('[data-booking-form]'),filter=$('[data-booking-resource-search]');
  $('[data-resource-options]').open=true;
  input('[data-booking-resource-search]','초음파');filter.focus();filter.setSelectionRange(2,2);
  input('[name=title]','수동 조회 중 보존할 초안');
  F.remoteTimed('manual-refresh','17:15','17:45');
  const pending=F.holdResources();
  try{
   $('[data-act=refresh]').click();
   await pending.enter.promise;
   await wait(()=>$('[data-booking="manual-refresh"]'));
   check($('.su').getAttribute('aria-busy')==='true','시설 응답 대기 중 예약을 표시하지 않음');
   check($('[data-booking="us1"]')&&F.calls.every(call=>call.method!=='POST'),'기존 예약 제거 또는 자동 저장');
   check($('[data-booking-form]')===form&&$('[name=title]').value==='수동 조회 중 보존할 초안','수동 조회 중 초안 변경');
   check(d().activeElement===filter&&filter.selectionStart===2&&filter.value==='초음파','수동 조회 중 검색 또는 커서 변경');
   const getCount=path=>F.calls.filter(call=>call.method==='GET'&&call.path.endsWith(path)).length;
   const facilitiesBeforeReturn=getCount('/resources'),scheduleBeforeReturn=getCount('/bookings?day='+F.date);
   F.remoteTimed('manual-return','18:15','18:45');
   filter.setSelectionRange(1,2,'backward');
   const workspace=$('#fixture'),parent=workspace.parentNode,menu=d().createElement('button');
   parent.append(menu);menu.focus();
   check(F.view.leave(),'수동 조회 중 화면 이동이 막힘');
   workspace.remove();parent.append(workspace);
   void F.view.open();
   menu.remove();
   check(filter.value==='초음파'&&filter.selectionStart===1&&filter.selectionEnd===2&&filter.selectionDirection==='backward','화면 복귀 후 검색어 또는 커서 선택이 바뀜');
   frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
   d().dispatchEvent(new frame.contentWindow.Event('visibilitychange'));
   await wait(()=>$('[data-booking="manual-return"]'));
   check(getCount('/resources')===facilitiesBeforeReturn,'수동 조회에서 화면 복귀 후 시설을 다시 조회함');
   check(getCount('/bookings?day='+F.date)===scheduleBeforeReturn+1,'수동 조회에서 화면 복귀 후 예약을 한 번 더 조회하지 않음');
   check(d().activeElement===filter&&filter.selectionStart===1&&filter.selectionEnd===2,'화면 복귀 조회 후 입력칸 초점 또는 커서 변경');
  }finally{pending.release.resolve();}
  await ready();
  check($('[data-booking="manual-refresh"]')&&$('[name=resourceIds][value=u]').checked,'시설 반영 후 예약 또는 기존 선택 소실');
 });
 await run('수동 새로고침에서 예약 조회가 실패해도 성공한 시설 상태를 표시',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const form=$('[data-booking-form]'),search=$('[data-booking-resource-search]');
  $('[data-resource-options]').open=true;
  input('[name=title]','시설 확인 중 유지할 초안');
  input('[data-booking-resource-search]','초음파');search.focus();search.setSelectionRange(2,2);
  F.pauseResource('e');F.failLoad(true);
  const catalog=F.holdResources();
  const heading=()=>all('.su-resource-heading').find(node=>node.textContent.includes('내시경'));
  try{
   $('[data-act=refresh]').click();
   await catalog.enter.promise;
   await wait(()=>$('[data-panel-sync]').textContent.includes('예약 목록 조회 실패'));
   check($('[data-booking="surgery"]')&&heading().querySelector('[data-add-resource]'),'예약 조회 실패로 기존 목록이나 시설 상태가 사라짐');
  }finally{catalog.release.resolve();}
  await ready();
  check(heading().textContent.includes('사용 중지')&&!heading().querySelector('[data-add-resource]'),'정상 시설 조회 결과가 반영되지 않음');
  check($('[data-booking="surgery"]')&&$('[data-panel-sync]').textContent.includes('예약 목록 조회 실패'),'기존 예약이나 예약 조회 오류 안내가 사라짐');
  check($('[data-booking-form]')===form&&$('[name=title]').value==='시설 확인 중 유지할 초안'&&d().activeElement===search&&search.value==='초음파'&&search.selectionStart===2,'초안, 검색어 또는 커서 위치 변경');
  check(F.calls.every(call=>call.method!=='POST'),'자동 저장 발생');
 });
 await run('예약 조회 복구 시 예약 오류만 지우고 시설·저장 오류는 유지',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const sync=$('[data-panel-sync]'),notice=$('[data-booking-form] [data-booking-list-notice]'),saveError=$('[data-panel-message]');
  const refresh=()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('focus'));
  input('[name=title]','실패 안내를 확인할 가상 예약');
  F.failLoad(true);F.failResources(true);
  await click('[data-act=refresh]');
  check(notice.textContent.includes('합성 조회 실패')&&sync.textContent.includes('시설·장비 목록 조회 실패'),'예약과 시설 각각의 오류가 표시되지 않음');
  F.failLoad(false);F.remoteTimed('booking-error-recovered','17:15','17:45');
  refresh();
  await wait(()=>$('[data-booking="booking-error-recovered"]'));
  check(!notice.textContent&&!$('[data-booking-list-notice]').textContent,'예약이 갱신된 뒤 같은 조회 오류가 남음');
  check(sync.textContent.includes('시설·장비 목록')&&sync.textContent.includes('실패')&&!sync.textContent.includes('예약 목록'),'시설 조회 오류까지 지워지거나 예약 오류가 남음');
  await click('[data-act=refresh]');
  check(notice.textContent.includes('합성 시설 조회 실패'),'시설 자체 오류가 표시되지 않음');
  F.remoteTimed('facility-error-retained','17:45','18:00');
  refresh();
  await wait(()=>$('[data-booking="facility-error-retained"]'));
  check(notice.textContent.includes('합성 시설 조회 실패'),'예약 갱신이 시설 자체 오류를 지움');
  F.failResources(false);F.fail(true);
  await click('[data-booking-form] button[type=submit]');
  check(saveError.textContent.includes('합성 충돌'),'저장 실패 안내가 표시되지 않음');
  F.remoteTimed('save-error-retained','18:15','18:45');
  refresh();
  await wait(()=>$('[data-booking="save-error-retained"]'));
  check(saveError.textContent.includes('합성 충돌'),'예약 갱신이 저장 실패 안내를 지움');
  const pending=F.holdResources();
  try{
   $('[data-act=refresh]').click();
   await pending.enter.promise;
   check(!notice.hidden&&notice.textContent.includes('일정을 불러오는 중'),'수동 조회 진행 안내가 별도로 표시되지 않음');
   check(saveError.textContent.includes('합성 충돌'),'수동 조회 중 저장 실패 안내가 사라짐');
  }finally{pending.release.resolve();}
  await ready();
  check(notice.hidden&&saveError.textContent.includes('합성 충돌'),'수동 조회 성공 후 저장 실패 안내가 사라지거나 진행 안내가 남음');
  F.failLoad(true);
  await click('[data-act=refresh]');
  check(notice.textContent.includes('합성 조회 실패')&&saveError.textContent.includes('합성 충돌'),'수동 조회와 저장 오류가 함께 표시되지 않음');
  F.failLoad(false);F.remoteTimed('recover-alongside-save-error','18:45','19:00');
  refresh();
  await wait(()=>$('[data-booking="recover-alongside-save-error"]'));
  check(notice.hidden&&saveError.textContent.includes('합성 충돌'),'조회 복구가 저장 오류를 지우거나 조회 오류가 남음');
 });
 await run('같은 예약 초안으로 돌아오면 마지막 소요시간과 시작 시각 입력칸에 초점 복원',async()=>{
  await F.reset();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const form=$('[data-booking-form]'),workspace=$('#fixture'),parent=workspace.parentNode;
  $('[data-resource-options]').open=true;
  const search=$('[data-booking-resource-search]');
  input('[name=title]','유지할 가상 초안');
  input('[data-booking-resource-search]','초음파');search.focus();search.setSelectionRange(2,2);
  const menu=d().createElement('button');
  parent.append(menu);
  try{
   for(const selector of ['[data-time-duration]','[data-time-start]','[data-time-date]']){
    const field=$(selector),value=field.value;
    field.focus();
    check(d().activeElement===field,'이동 전 입력칸 초점 누락');
    menu.focus();
    check(F.view.leave(),'초안에서 다른 메뉴로 이동하지 못함');
    workspace.remove();parent.append(workspace);
    await F.view.open();
    check(d().activeElement===field&&field.value===value,'같은 초안의 마지막 시간 입력칸으로 돌아오지 않음');
   }
  }finally{menu.remove();}
  check($('[data-booking-form]')===form&&$('[name=title]').value==='유지할 가상 초안','다른 메뉴에서 돌아온 후 초안 교체');
  check(search.value==='초음파'&&search.selectionStart===2,'이전 검색어 또는 커서 소실');
  check(F.calls.every(call=>call.method!=='POST'),'메뉴 복귀 중 자동 저장');
 });
 await run('시설 목록을 같은 창에서 갱신하고 숨겨지는 재검색 버튼의 초점을 이동',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',option='[data-booking-next-day] [data-act=use-booking-time]';
  const reload='[data-act=reload-booking-facilities]',filter='[data-booking-resource-search]';
  await wait(()=>$(search));
  F.pauseResource('u');F.pauseResource('s');F.pauseResource('e');
  await click(search);await wait(()=>$(reload)&&!$(reload).hidden);
  input(filter,'초음파실');input('[name=title]','목록 갱신 중에도 남길 합성 예약');
  F.resumeResource('u');const catalog=F.holdResources(),before=F.calls.length;
  try{
   $(reload).focus();$(reload).click();await catalog.enter.promise;
   $(reload).click();
   check(F.calls.slice(before).filter(call=>call.path.endsWith('/resources')).length===1,'시설 목록 재조회가 중복 실행됨');
  }finally{catalog.release.resolve();}
  await wait(()=>$(option)?.textContent.includes(F.shift(1)));
  check(d().activeElement===$(filter)&&$(filter).value==='초음파실'&&$('[name=resourceIds][value=u]').checked,'시설 갱신 후 초점이나 검색어 또는 선택이 사라짐');
  check(F.calls.slice(before).filter(call=>call.path.endsWith('day='+F.shift(1))).length===1&&$('[data-time-date]').value===F.date,'활성화된 시설 검색 중복 또는 추천 자동 적용');
  F.pauseResource('u');const stopped=F.holdResources();
  try{
   input('[data-time-duration]','75');$(search).focus();await stopped.enter.promise;
   check(d().activeElement===$(search),'자동 검색을 기다리는 동안 버튼 초점이 사라짐');
  }finally{stopped.release.resolve();}
  await wait(()=>$(search)?.hidden&&d().activeElement===$(filter));
  check($('[name=title]').value==='목록 갱신 중에도 남길 합성 예약'&&$('[data-time-start]').value==='15:00'&&!F.calls.some(call=>call.method==='POST'),'시설 중지 후 예약 값 또는 저장 상태가 바뀜');
 });
 await run('소요시간 수정 뒤 같은 날짜 자동 검색과 재검색 한 번만 실행',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',option='[data-booking-next-day] [data-act=use-booking-time]';
  const duration=$('[data-time-duration]');
  await wait(()=>$(search));
  const initial=F.holdDay(F.shift(1));
  try{
   await click(search);await initial.enter.promise;
   duration.focus();input('[data-time-duration]','75');
   check(initial.signal?.aborted,'소요시간 변경 후 이전 일정 조회가 남음');
  }finally{initial.release.resolve();}
  await wait(()=>$(option)?.textContent.includes('00:00 ~ 01:15'));
  check(d().activeElement===duration&&$('[data-time-date]').value===F.date&&$('[data-time-start]').value==='15:00','자동 재검색 때문에 입력 또는 초점이 변경됨');
  input('[data-time-duration]','90');const button=$(search),after=F.calls.length,retry=F.holdDay(F.shift(1));
  try{
   change(duration,'90');
   check($(search)===button,'값이 같은 변경 알림에서 재검색 버튼이 다시 만들어짐');
   await click(search);await retry.enter.promise;
  }finally{retry.release.resolve();}
  await wait(()=>$(option)?.textContent.includes('00:00 ~ 01:30'));
  await new Promise(resolve=>setTimeout(resolve,275));
  check(F.calls.slice(after).filter(x=>x.path.endsWith('day='+F.shift(1))).length===1,'수동 재검색과 자동 재검색이 중복 실행됨');
  const automatic=F.holdDay(F.shift(1)),previous=F.calls.length;
  try{
   input('[data-time-duration]','95');$(search).focus();
   await automatic.enter.promise;
   check(d().activeElement===$(search)&&$(search).getAttribute('aria-disabled')==='true','자동 검색이 재검색 버튼의 초점을 잃게 함');
   $(search).click();
   check(F.calls.slice(previous).filter(call=>call.path.endsWith('day='+F.shift(1))).length===1,'자동 검색 중 재검색이 중복 실행됨');
  }finally{automatic.release.resolve();}
  await wait(()=>$(option)?.textContent.includes('00:00 ~ 01:35'));
  check(d().activeElement===$(search)&&!$(search).hasAttribute('aria-disabled'),'자동 검색 후 재검색 버튼의 초점이나 상태가 바뀜');
  await click(option);await wait(()=>$('[data-time-date]').value===F.shift(1));
  check($('[data-time-start]').value==='00:00'&&duration.value==='95'&&!F.calls.some(x=>x.method==='POST'),'직접 적용 후 값 변경 또는 자동 저장');
 });
 await run('유효하지 않은 날짜·시작 시각·소요시간에는 대체 시설 추천을 조회하지 않음',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  const search='[data-act=find-next-booking-time]',option='[data-booking-next-day] [data-act=use-booking-time]';
  await wait(()=>$(search));await click(search);await wait(()=>$(option));
  $('[data-resource-options]').open=true;
  for(const [selector,bad,good] of [['[data-time-duration]','0','75'],['[data-time-start]','','15:00'],['[data-time-date]','',F.date]]){
   const before=F.calls.length,proposal=$(option);
   input(selector,bad);await click('[name=resourceIds][value=e]');proposal.click();
   await new Promise(resolve=>setTimeout(resolve,275));
   check(!$(option)&&F.calls.slice(before).every(x=>!x.path.endsWith('day='+F.shift(1))),'잘못된 시간으로 다음 날을 조회하거나 추천을 노출함');
   check($(selector).value===bad,'유효하지 않은 작성 값이 바뀜');
   input(selector,good);await wait(()=>$(option)?.textContent.includes('00:00 ~ 01:15'));
   check($('[data-time-date]').value===F.date&&$('[data-time-start]').value==='15:00','입력 복원만으로 추천이 적용됨');
  }
 });
 await run('다른 입력칸에서 작성하면 추천 확인 후 초점과 커서 위치 유지',async()=>{
  await F.reset();F.remoteAdd();await click('[data-slot-hour="15"][data-slot-resource="u"]');
  await wait(()=>$('[data-act=find-next-booking-time]'));await click('[data-act=find-next-booking-time]');
  const target='[data-booking-next-day] [data-act=use-booking-time]';await wait(()=>$(target));
  const held=F.holdResources();
  try{
   $(target).click();await held.enter.promise;
   const note=$('[name=note]');note.closest('details').open=true;
   input('[name=note]','계속 작성할 합성 메모');note.focus();note.setSelectionRange(3,3);
   const focused=d().activeElement===note;
   held.release.resolve();await wait(()=>$('[data-time-date]').value===F.shift(1));
   check(note.value==='계속 작성할 합성 메모'&&note.selectionStart===3,'메모 또는 커서 위치 변경');
   if(focused)check(d().activeElement===note,'추천이 메모 초점을 가져감');
  }finally{held.release.resolve();}
 });
 resize(1200);await F.reset();document.querySelector('#morning').click();document.querySelector('#state').textContent='검증 완료';
};
