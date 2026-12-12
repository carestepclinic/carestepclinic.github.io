const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright'),H=require('../clinic-care-handoff.js');
async function changedSource(p,extra={}){await p.evaluate(extra=>{T.preview={patientId:'p',revision:T.ward.revision,links:[{key:'saved-link',label:'가상 주의사항',destination:'precautions',displayText:'현재 문구',currentText:'변경 문구',changed:true,canApply:true,...extra}],unresolved:0};},extra);}
async function openReview(p){await p.evaluate(()=>ClinicCareHandoff.reviewSources({kind:'ward',id:'ward',patientId:'p'}));}
for(const width of [390,1200])test('source comparison is readable and selection is explicit '+width,async t=>{const p=await setup(t,width);await changedSource(p);await openReview(p);await p.getByText('현재 문구',{exact:true}).first().waitFor();assert.equal(await p.getByRole('button',{name:'선택 항목 확인·저장'}).isDisabled(),true);assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));await p.screenshot({path:path.resolve(__dirname,'../../source-review-'+width+'.png'),fullPage:true});await p.locator('[data-source-choice]').selectOption('apply');await p.getByRole('button',{name:'선택 항목 확인·저장'}).click();assert.equal(await p.evaluate(()=>T.writes[0].data.kind),'connection.source-review');assert.equal(await p.evaluate(()=>T.writes[0].data.data.items[0].mode),'apply');assert.equal(await p.evaluate(()=>T.ward.body.wardPlan.note),'기존 지시');});
test('keep decision persists when comparison is reopened',async t=>{const p=await setup(t);await changedSource(p);await openReview(p);await p.locator('[data-source-choice]').selectOption('keep');await p.getByRole('button',{name:'선택 항목 확인·저장'}).click();await openReview(p);await p.getByText('가져온 항목에 새로 확인할 변경이 없습니다.',{exact:true}).waitFor();assert.equal(await p.locator('[data-source-choice]').count(),0);});
test('manual edits disable replacement but allow keep',async t=>{const p=await setup(t);await changedSource(p,{canApply:false});await openReview(p);assert.equal(await p.locator('[data-source-choice] option[value=apply]').evaluate(x=>x.disabled),true,await p.locator('[data-source-choice]').evaluate(x=>x.outerHTML));await p.locator('[data-source-choice]').selectOption('keep');await p.getByRole('button',{name:'선택 항목 확인·저장'}).click();assert.equal(await p.evaluate(()=>T.writes[0].data.data.items[0].mode),'keep');});
test('source unavailable is not presented as an empty or removed field',async t=>{const p=await setup(t);await changedSource(p,{changed:false,unavailable:true,error:'원본 조회 불가'});await openReview(p);await p.getByText('가상 주의사항 · 원본 조회 불가',{exact:true}).waitFor();assert.equal(await p.locator('[data-source-choice]').count(),0);assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('read-only and closed records can compare without writing',async t=>{const p=await setup(t);await changedSource(p);await p.evaluate(()=>T.readonly=true);await openReview(p);assert.equal(await p.locator('[data-source-choice]').isDisabled(),true);assert.equal(await p.getByRole('button',{name:'선택 항목 확인·저장'}).count(),0);await p.evaluate(()=>{ClinicConnections.close();T.readonly=false;T.ward.status='closed';});await openReview(p);assert.equal(await p.locator('[data-source-choice]').isDisabled(),true);});
test('comparison blocks dirty drafts and changed patient results',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicCareHandoff.reviewSources({kind:'ward',id:'ward',dirty:true}));assert.equal(await p.locator('dialog').count(),0);await changedSource(p);await p.evaluate(()=>T.preview.patientId='other');await openReview(p);await p.getByText('현재 기록이 변경되었습니다.',{exact:false}).waitFor();assert.equal(await p.locator('[data-source-choice]').count(),0);});
test('retry after lost review response uses the same request key',async t=>{const p=await setup(t);await changedSource(p);await openReview(p);await p.locator('[data-source-choice]').selectOption('keep');await p.evaluate(()=>T.dropOnce=true);await p.getByRole('button',{name:'선택 항목 확인·저장'}).click();await p.getByText('가상 응답 유실',{exact:true}).waitFor();await p.getByRole('button',{name:'선택 항목 확인·저장'}).click();assert.equal(await p.evaluate(()=>T.ward.revision),2);assert.equal(await p.evaluate(()=>T.writes[0].data.requestKey===T.writes[1].data.requestKey),true);});
test('new imported handoff records selected field identity without copying unselected fields',async t=>{const p=await setup(t);await openH(p);await selectH(p);await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();const refs=await p.evaluate(()=>T.writes[0].data.sourceLinks);assert.equal(refs.length,1);assert.equal(refs[0].field,'recovery');assert.equal(refs[0].id,'surgery');});
test('new precautions store only selected source reference',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicCareHandoff.precautions({kind:'ward',id:'ward'}));await p.locator('[data-risk]').first().check();await p.locator('[name=reviewed]').check();await p.getByRole('button',{name:'선택한 주의사항 추가'}).click();const refs=await p.evaluate(()=>T.writes[0].data.sourceLinks);assert.equal(refs.length,1);assert.equal(refs[0].type,'rx');assert.equal(refs[0].field,'allergy');});
test('change badge checks in background once, survives render and leaves drafts intact',async t=>{const p=await setup(t);await changedSource(p);await p.evaluate(()=>{T.ref={kind:'ward',id:'ward',patientId:'p',revision:1,linkedSources:true,dirty:false};T.dispose=ClinicConnections.attach(document.querySelector('#root'),()=>T.ref);});await p.getByRole('button',{name:'원본 변경 1개 · 확인',exact:true}).waitFor();await p.evaluate(()=>document.querySelector('#root').append(document.createElement('p')));await p.waitForTimeout(100);assert.equal(await p.evaluate(()=>T.sourceReads),1);await p.evaluate(()=>{T.ref.dirty=true;document.querySelector('#root').dispatchEvent(new Event('input'));});await p.waitForFunction(()=>document.querySelector('[data-care-transition=source-review]').disabled);assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('applied handoff addendum escapes markup and preserves only the current handoff reference',()=>{const item={body:{lastHandoff:{at:'now'},sourceLinks:[{destination:'handoff',handoffAt:'now',appliedAt:'2099-01-01',label:'label',displayText:'<script>unsafe</script>'},{destination:'handoff',handoffAt:'old',appliedAt:'2099-01-01',displayText:'hidden old'}]}};const html=H.sourceSummary(item);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|hidden old/);assert.match(html,/최초 인계·인수/);});
test('ward precautions preserve every existing flag, threshold and instruction',()=>{const p={checks:{allergy:'present',fasting:'none'},note:'직접 작성',fastUntil:'2099-01-01T00:00:00Z',reviewHours:2,limits:{temperature:{min:36,max:40}},pendingTests:'결과 대기',nextReview:'다음 확인'};const r=H.planPayload({kind:'ward',source:{body:{wardPlan:p}}},['새 참고']);assert.equal(r.kind,'ward.plan');assert.deepEqual({...r.data,note:p.note},p);assert.equal(r.data.note,'직접 작성\n\n새 참고');assert.equal(H.planPayload({kind:'ward',source:{body:{wardPlan:r.data}}},['새 참고']),null);});
test('surgical review flags are never auto confirmed',()=>{const r=H.planPayload({kind:'surgery',source:{body:{surgeryChecks:{consent:'confirmed',at:'old'},anesthesiaSheet:{note:'기존',surgeon:'기존 담당',tube:'7'}}}},['문진']);assert.equal(r.kind,'anesthesia.sheet');assert.equal(r.data.surgeon,'기존 담당');assert.equal(r.data.tube,'7');assert.equal(r.data.note,'기존\n\n문진');});
test('long handoff text is blocked rather than silently truncated',()=>assert.throws(()=>H.append('', ['a'.repeat(2001)],2000),/2000/));
test('medication corrections and voids are respected; preparations are never administrations',()=>{const c={source:{body:{anesthesiaPreparation:[{name:'미투여'}],tasks:[{id:'todo',title:'처치',status:'held'},{id:'done',title:'완료',status:'done'}]}}},e=(rev,id,name,voided=false)=>({revision:rev,kind:'anesthesia.entry',body:{recordId:id,marker:'medication',observedAt:'2099-01-01T00:00:00Z',administration:{name,amount:1,unit:'mg',route:'IV'},voided}});const rows=H.handoffParts(c,[e(1,'a','old'),e(2,'a','correct'),e(3,'b','void'),e(4,'b','void',true)]);assert.equal(rows.length,2);assert.match(rows[0].text,/correct/);assert.doesNotMatch(JSON.stringify(rows),/old|미투여|void/);});
test('guardian suggested-patient records are excluded and provenance stays distinct',()=>{const rows=H.precautionRows({patient:{id:'p'},checks:{id:'checks',revision:2,body:{allergy:'none'}}},{items:[{id:'i',patient_id:'p',revision:1,body:{allergies:'발진'}},{id:'other',patient_id:'',suggested_patient_id:'p',body:{allergies:'다른 내용'}}]},'p');assert.equal(rows.length,2);assert.match(rows[0].source,/의료진/);assert.match(rows[1].source,/보호자/);assert.throws(()=>H.precautionRows({patient:{id:'other'}},null,'p'),/환자/);});
let browser;before(async()=>browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true}));after(async()=>browser?.close());
async function setup(t,width=1200){const p=await browser.newPage({viewport:{width,height:900}});t.after(()=>p.close());await p.route('**/*',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));await p.goto('https://synthetic.invalid');await p.setContent('<main id="root"></main>');await p.addStyleTag({path:path.resolve(__dirname,'../clinic-connections.css')});for(const f of ['clinic-inpatients.js','clinic-care-handoff.js','clinic-connections.js'])await p.addScriptTag({path:path.resolve(__dirname,'..',f)});
 await p.evaluate(()=>{const patient={id:'p',name:'가상 환자',species:'dog'},make=(id,kind)=>({id,kind,patient_id:'p',patient,revision:1,status:'active',body:{title:'가상 기록',species:'dog',tasks:[{id:'pending',title:'관찰',status:'planned'}]}});window.T={patient,surgery:make('surgery','surgery'),ward:make('ward','admission'),events:[{id:'ev',kind:'phase',revision:1,body:{phase:'recovery',note:'회복 상태 관찰'}}],rx:{patient,checks:{id:'checks',revision:1,body:{allergy:'present',allergyText:'가상 약물 발진',checkedAt:'2099-01-01'}}},intakes:{items:[{id:'intake',patient_id:'p',revision:1,created_at:'2099-01-02',body:{medications:'가상 복용약'}}]},writes:[],nav:[],fail:'',scope:'a',readonly:false,acks:new Map(),dropOnce:false,pages:false};T.rooms=[{id:'dog-room',name:'가상 강아지 입원실',kind:'dog',revision:1,patientCase:null},{id:'other-room',name:'가상 대체 입원실',kind:'dog',revision:1,patientCase:null},{id:'cat-room',name:'가상 고양이 입원실',kind:'cat',revision:1,patientCase:null}];T.ward.body.wardPlan={checks:{allergy:'unknown',fasting:'present'},note:'기존 지시',reviewHours:3,fastUntil:'',limits:{temperature:{min:36,max:40}},pendingTests:'검사 대기',nextReview:'재평가'};
 const request=async(url,o={})=>{if(T.fail&&url.includes(T.fail))throw Error('가상 조회 실패');if(o.method){const x=JSON.parse(o.body);T.writes.push({url,data:x});if(T.acks.has(x.requestKey))return structuredClone(T.acks.get(x.requestKey));if(url==='/practice/clinical/cases'){T.new=make('new','admission');T.acks.set(x.requestKey,{id:'new',revision:1});return {id:'new',revision:1};}const r=url.includes('/surgery/')?T.surgery:url.includes('/new/')?T.new:T.ward;if(x.revision!==r.revision)throw Error('revision conflict');if(x.kind==='connection.source-review'){for(const i of x.data.items){const row=T.preview.links.find(l=>l.key===i.key);if(row.currentText!==i.expectedText)throw Error('원본 변경');row.changed=false;row.seenText=row.currentText;if(i.mode==='apply')row.displayText=row.currentText;row.decision=i.mode;row.reviewedAt='2099-01-02';}T.preview.revision=r.revision+1;}if(x.kind==='room.assign'){const room=T.rooms.find(room=>room.id===x.data.roomId);if(T.takeRoom){T.takeRoom=false;room.patientCase={id:'other-patient'};}if(!room||room.patientCase||room.revision!==x.data.roomRevision)throw Object.assign(Error('가상 입원실 충돌'),{status:409});r.room_id=room.id;r.body.admissionRoomName=room.name;room.patientCase={id:r.id};}if(x.kind==='handoff')r.body.lastHandoff={...x.data,at:'2099-01-02',by:'u'};if(x.kind==='ward.plan')r.body.wardPlan=x.data;if(x.kind==='surgery.checks')r.body.surgeryChecks=x.data;if(x.kind==='anesthesia.sheet')r.body.anesthesiaSheet=x.data;r.revision++;const result={revision:r.revision};T.acks.set(x.requestKey,result);if(T.dropOnce||T.dropAssignment&&x.kind==='room.assign'){T.dropOnce=false;T.dropAssignment=false;throw Error('가상 응답 유실');}return result;}
 if(url.endsWith('/source-links')){T.sourceReads=(T.sourceReads||0)+1;return structuredClone(T.preview||{patientId:'p',revision:T.ward.revision,links:[],unresolved:0});}if(url.includes('/rx/patients/'))return structuredClone(T.rx);if(url.startsWith('/intakes'))return structuredClone(T.intakes);if(url.endsWith('/rooms'))return {items:structuredClone(T.rooms)};if(url.endsWith('/members'))return {members:[{id:'u',display_name:'가상 직원'}]};if(url.includes('patient-summary'))return {patient:T.patient,items:[T.ward,...(T.new?[T.new]:[])].map(x=>({id:x.id,category:'admission',title:'입원',status:x.status})),nextCursor:''};if(url.includes('/cases/')){const id=url.split('/cases/')[1].split('?')[0],item=id==='surgery'?T.surgery:id==='new'?T.new:T.ward;if(id==='surgery'&&T.pages)return {item:structuredClone(item),events:url.includes('?before=')?T.events:[],hasMoreEvents:!url.includes('?before='),next:url.includes('?before=')?null:2};return {item:structuredClone(item),events:id==='surgery'?T.events:(T.inpatientEvents?.[id]||[]),hasMoreEvents:false};}throw Error('Unhandled '+url);};ClinicConnections.config({ready:()=>true,identity:()=>T.scope,can:k=>!T.readonly||k.endsWith('.read'),access:()=>({allowed:!T.readonly}),request,notice:m=>T.notice=m,navigate:async(...args)=>{T.nav.push(args);return true;}});});return p;}
async function openH(p){await p.evaluate(()=>ClinicCareHandoff.handoff({kind:'surgery',id:'surgery',patientId:'p'}));}
async function selectH(p){await p.locator('[data-part]').first().check();await p.locator('[name=recipient]').selectOption('u');await p.locator('[name=reviewed]').check();}
for(const width of [390,1200])test('handoff uses existing admission, preserves tasks and original recovery '+width,async t=>{const p=await setup(t,width);await openH(p);await selectH(p);assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();assert.equal(await p.evaluate(()=>T.writes.length),1);assert.equal(await p.evaluate(()=>T.writes[0].data.kind),'handoff');assert.equal(await p.evaluate(()=>T.ward.body.tasks.length),1);assert.match(await p.evaluate(()=>T.ward.body.lastHandoff.note),/회복 상태 관찰/);assert.equal(await p.evaluate(()=>T.events[0].body.note),'회복 상태 관찰');assert.equal(await p.evaluate(()=>T.nav[0][0]),'ward');});
test('new admission is created with no automatic prescriptions and retries reuse its key',async t=>{const p=await setup(t);await openH(p);await p.locator('[name=target]').selectOption('new');await selectH(p);await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();const writes=await p.evaluate(()=>T.writes);assert.equal(writes.length,2);assert.equal(writes[0].data.kind,'admission');assert.equal(writes[0].data.patientId,'p');assert.equal(writes[0].data.tasks,undefined);assert.equal(writes[1].data.kind,'handoff');});
for(const target of ['new','ward'])test('handoff assigns a selected compatible room to '+target,async t=>{
 const p=await setup(t,390);await openH(p);
 if(target==='new')await p.locator('[name=target]').selectOption('new');
 const room=p.locator('[name=room]');await room.selectOption('dog-room');
 assert.equal(await room.locator('option[value=cat-room]').count(),0);
 await selectH(p);
 await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();
 await p.locator('dialog').waitFor({state:'hidden'});
 const result=await p.evaluate(target=>({writes:T.writes.map(w=>w.data.kind),record:T[target],nav:T.nav}),target);
 assert.deepEqual(result.writes,target==='new'?['admission','handoff','room.assign']:['handoff','room.assign']);
 assert.equal(result.record.room_id,'dog-room');
 assert.match(result.record.body.lastHandoff.note,/회복 상태 관찰/);
 assert.equal(result.record.body.tasks.length,1);
 assert.equal(result.nav.length,1);
});
test('handoff room conflict keeps the saved handoff and can choose another room without writing it again',async t=>{
 const p=await setup(t);await openH(p);
 const picker=p.locator('[name=room]');
 await picker.selectOption('dog-room');await selectH(p);
 await p.locator('[name=note]').fill('합성 인계 유지');await p.locator('[name=reviewed]').check();
 await p.evaluate(()=>T.takeRoom=true);
 await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();
 await p.getByText(/인계는 저장했습니다/).waitFor();
 await p.getByText(/선택한 입원실의 상태가 바뀌었습니다/).waitFor();
 assert.match(await p.evaluate(()=>T.ward.body.lastHandoff.note),/합성 인계 유지/);
 assert.equal(await p.locator('[name=reviewed]').count(),0);
 assert.equal(await picker.locator('option[value=dog-room]').count(),0);
 await p.evaluate(()=>T.surgery.revision++);
 await picker.selectOption('other-room');
 await p.getByRole('button',{name:'입원실 배정 다시 시도'}).click();await p.locator('dialog').waitFor({state:'hidden'});
 assert.deepEqual(await p.evaluate(()=>T.writes.map(w=>w.data.kind)),['handoff','room.assign','room.assign']);
 assert.equal(await p.evaluate(()=>T.ward.room_id),'other-room');
});
test('handoff can reopen the saved state and finish without assigning a room',async t=>{
 const p=await setup(t,390);await openH(p);
 await p.locator('[name=room]').selectOption('dog-room');await selectH(p);
 await p.evaluate(()=>T.takeRoom=true);
 await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();
 await p.getByText(/선택한 입원실의 상태가 바뀌었습니다/).waitFor();
 await p.getByRole('button',{name:'닫기',exact:true}).click();
 await p.evaluate(()=>T.surgery.revision++);
 await openH(p);
 assert.equal(await p.locator('[name=reviewed]').count(),0);
 await p.getByRole('button',{name:'미배정으로 마치기'}).click();
 await p.locator('dialog').waitFor({state:'hidden'});
 assert.deepEqual(await p.evaluate(()=>T.writes.map(w=>w.data.kind)),['handoff','room.assign']);
 assert.equal(await p.evaluate(()=>T.ward.room_id),undefined);
 assert.equal(await p.evaluate(()=>T.nav[0][2]),'ward');
 assert.equal(await p.evaluate(()=>T.ward.body.tasks.length),1);
});
test('handoff recovers the exact saved ward after a fresh browser module',async t=>{
 const p=await setup(t,390);await openH(p);
 await p.locator('[name=room]').selectOption('dog-room');await selectH(p);
 await p.evaluate(()=>T.takeRoom=true);
 await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();
 await p.getByRole('button',{name:'미배정으로 마치기'}).waitFor();
 const saved=await p.evaluate(()=>structuredClone(T.ward.body.lastHandoff));
 await p.getByRole('button',{name:'닫기',exact:true}).click();
 await p.addScriptTag({path:path.resolve(__dirname,'../clinic-care-handoff.js')});
 await p.evaluate(()=>T.surgery.revision++);
 await openH(p);
 const picker=p.locator('[name=room]');
 await p.getByText('인계는 저장했습니다.',{exact:true}).waitFor();
 assert.equal(await p.locator('[name=reviewed]').count(),0);
 await picker.selectOption('other-room');
 await p.getByRole('button',{name:'입원실 배정 다시 시도'}).click();
 await p.locator('dialog').waitFor({state:'hidden'});
 const record=await p.evaluate(()=>T.ward);
 assert.equal(record.room_id,'other-room');
 assert.deepEqual(record.body.lastHandoff,saved);
 assert.deepEqual(await p.evaluate(()=>T.writes.map(w=>w.data.kind)),['handoff','room.assign','room.assign']);
});
test('handoff finds the original linked intake in history after a later shift handoff',async t=>{
 const p=await setup(t,1200);
 await p.evaluate(()=>{
  T.surgery.created_at='2026-12-12T00:00:00Z';
  T.ward.body.lastHandoff={note:'합성 교대 인계',at:'2026-12-12T02:00:00Z',recipientId:'u'};
  T.inpatientEvents={ward:[
   {kind:'handoff',recorded_at:'2026-12-12T02:00:00Z',body:T.ward.body.lastHandoff},
   {kind:'handoff',recorded_at:'2026-12-12T01:00:00Z',body:{note:'[마취 인계 · 2026-12-12 · surgery · v1]\n합성 원래 인계'}}
  ]};
 });
 await openH(p);
 await p.getByText('인계는 저장했습니다.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'미배정으로 마치기'}).click();
 await p.locator('dialog').waitFor({state:'hidden'});
 assert.equal(await p.evaluate(()=>T.nav[0][2]),'ward');
 assert.equal(await p.evaluate(()=>T.ward.body.lastHandoff.note),'합성 교대 인계');
 assert.equal(await p.evaluate(()=>T.writes.length),0);
});
test('handoff leaves an existing room assigned and confirms a lost assignment response',async t=>{
 const p=await setup(t);await p.evaluate(()=>{T.ward.room_id='dog-room';T.ward.body.admissionRoomName='기존 합성 입원실';});
 await openH(p);await p.getByText('현재 배정된 입원실을 유지합니다.').waitFor();
 assert.equal(await p.locator('[name=room]').isDisabled(),true);
 await selectH(p);await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();
 await p.locator('dialog').waitFor({state:'hidden'});
 assert.deepEqual(await p.evaluate(()=>T.writes.map(w=>w.data.kind)),['handoff']);
 await openH(p);await p.getByRole('button',{name:'새 인계 작성'}).click();
 await p.locator('[name=target]').selectOption('new');await p.locator('[name=room]').selectOption('other-room');
 await selectH(p);await p.evaluate(()=>T.dropAssignment=true);
 await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();await p.locator('dialog').waitFor({state:'hidden'});
 assert.deepEqual(await p.evaluate(()=>T.writes.map(w=>w.data.kind)),['handoff','admission','handoff','room.assign']);
 assert.equal(await p.evaluate(()=>T.new.room_id),'other-room');
});
test('current source revision changing prevents transfer',async t=>{const p=await setup(t);await openH(p);await selectH(p);await p.evaluate(()=>T.surgery.revision++);await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();await p.getByText('마취기록이 변경되었습니다.',{exact:false}).waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('target discharge or another patient prevents transfer',async t=>{const p=await setup(t);await openH(p);await selectH(p);await p.evaluate(()=>T.ward.status='closed');await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();await p.getByText('종료된 기록에는 추가하지 않습니다.',{exact:false}).waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('history pagination includes older recovery events',async t=>{const p=await setup(t);await p.evaluate(()=>T.pages=true);await openH(p);await p.getByText('회복 상태 관찰',{exact:true}).waitFor();});
test('lost handoff response does not duplicate the saved handoff on retry',async t=>{const p=await setup(t);await openH(p);await selectH(p);await p.evaluate(()=>T.dropOnce=true);await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();await p.getByText('가상 응답 유실',{exact:true}).waitFor();await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();assert.equal(await p.evaluate(()=>T.nav.length),1);assert.equal(await p.evaluate(()=>T.ward.revision),2);assert.equal(await p.evaluate(()=>T.writes.length),1);});
for(const width of [390,1200])test('precaution comparison appends selected source and preserves prior flags '+width,async t=>{const p=await setup(t,width);await p.evaluate(()=>ClinicCareHandoff.precautions({kind:'ward',id:'ward'}));await p.getByText('기존 지시',{exact:true}).waitFor();await p.locator('[data-risk]').first().check();await p.locator('[name=reviewed]').check();assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));if(width===390)await p.screenshot({path:path.resolve(__dirname,'../../care-handoff-mobile.png'),fullPage:true});await p.getByRole('button',{name:'선택한 주의사항 추가'}).click();const plan=await p.evaluate(()=>T.ward.body.wardPlan);assert.match(plan.note,/기존 지시/);assert.match(plan.note,/의료진 확인 기록/);assert.doesNotMatch(plan.note,/가상 복용약/);assert.equal(plan.checks.allergy,'unknown');assert.equal(plan.checks.fasting,'present');assert.equal(plan.reviewHours,3);assert.equal(plan.pendingTests,'검사 대기');});
test('updated source is compared again, never silently imported',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicCareHandoff.precautions({kind:'ward',id:'ward'}));await p.locator('[data-risk]').first().check();await p.locator('[name=reviewed]').check();await p.evaluate(()=>T.rx.checks.revision++);await p.getByRole('button',{name:'선택한 주의사항 추가'}).click();await p.getByText('원본 정보가 변경되었습니다.',{exact:false}).waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('draft selection and handoff note survive close and reopen',async t=>{const p=await setup(t);await openH(p);await selectH(p);await p.locator('[name=note]').fill('보관할 작성 내용');await p.getByRole('button',{name:'닫기',exact:true}).click();await openH(p);assert.equal(await p.locator('[name=note]').inputValue(),'보관할 작성 내용');assert.equal(await p.locator('[data-part]').first().isChecked(),true);assert.equal(await p.locator('[name=reviewed]').isChecked(),false);});
test('source failure is explicit and retry preserves selection',async t=>{const p=await setup(t);await p.evaluate(()=>{T.fail='/intakes';return ClinicCareHandoff.precautions({kind:'ward',id:'ward'});});await p.getByText('보호자 문진 조회 실패',{exact:false}).waitFor();await p.locator('[data-risk]').check();await p.evaluate(()=>T.fail='');await p.getByRole('button',{name:'자료 다시 조회'}).click();assert.equal(await p.locator('[data-risk]').count(),2);assert.equal(await p.locator('[data-risk]').first().isChecked(),true);});
test('dirty records and read-only permissions cannot write',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicCareHandoff.handoff({kind:'surgery',id:'surgery',dirty:true}));assert.equal(await p.locator('dialog').count(),0);await p.evaluate(()=>{T.readonly=true;return ClinicCareHandoff.handoff({kind:'surgery',id:'surgery'});});await p.getByText('입원기록 작성 권한이 필요합니다.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('scope changes invalidate open forms',async t=>{const p=await setup(t);await openH(p);await selectH(p);await p.evaluate(()=>T.scope='other');await p.getByRole('button',{name:'선택 내용 입원 인계 저장'}).click();assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('already imported precaution is disabled after reopening',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicCareHandoff.precautions({kind:'surgery',id:'surgery'}));await p.locator('[data-risk]').first().check();await p.locator('[name=reviewed]').check();await p.getByRole('button',{name:'선택한 주의사항 추가'}).click();await p.evaluate(()=>ClinicCareHandoff.precautions({kind:'surgery',id:'surgery'}));assert.equal(await p.locator('[data-risk]').first().isDisabled(),true);assert.equal(await p.evaluate(()=>T.surgery.body.surgeryChecks),undefined);});
test('handoff origin opens only the exact same patient record',async t=>{const p=await setup(t);await p.evaluate(()=>{T.ward.body.lastHandoff={note:'[마취 인계 · 2099-01-01 · surgery · v1]\n원본 보존'};return ClinicCareHandoff.openOrigin({kind:'ward',id:'ward'});});await p.getByRole('button',{name:'마취기록 열기',exact:true}).click();assert.equal(await p.evaluate(()=>T.nav[0][2]),'surgery');await p.evaluate(()=>{T.surgery.patient_id='other';return ClinicCareHandoff.openOrigin({kind:'ward',id:'ward'});});await p.getByText('같은 환자의 유효한 기록을 다시 선택해주세요.',{exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'마취기록 열기',exact:true}).count(),0);});
test('direct controls survive rerender and are disabled while input is dirty',async t=>{const p=await setup(t);await p.evaluate(()=>{T.ref={kind:'surgery',id:'surgery',patientId:'p',dirty:false};T.dispose=ClinicConnections.attach(document.querySelector('#root'),()=>T.ref);});await p.getByRole('button',{name:'입원실로 인계',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'환자 주의사항 연결',exact:true}).count(),1);await p.evaluate(()=>{T.ref.dirty=true;document.querySelector('#root').dispatchEvent(new Event('input'));});await p.waitForFunction(()=>document.querySelector('[data-care-transition=handoff]').disabled);await p.evaluate(()=>{T.ref.dirty=false;document.querySelector('#root').innerHTML='<p>갱신</p>';});await p.getByRole('button',{name:'입원실로 인계',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'입원실로 인계',exact:true}).count(),1);await p.getByRole('button',{name:'입원실로 인계',exact:true}).click();await p.getByRole('heading',{name:'마취 후 입원실 인계'}).waitFor();});
