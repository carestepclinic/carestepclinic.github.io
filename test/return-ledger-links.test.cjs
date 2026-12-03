const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const X=require('../clinic-continuity.js');
test('saved task links are deduplicated without creating tasks',()=>assert.equal(X.revisitLinks({source:{body:{careLinks:{revisits:[{caseKey:'k',stageDay:0},{caseKey:'k',stageDay:0},{caseKey:'k',stageDay:3},{}]}}}}).length,2));
test('task dialog receives the original key and optimistic revision',()=>{const item=X.taskItem({patient:{id:'p',name:'가상 환자'}},{caseKey:'k',revision:8},{stageDay:3,status:'completed'});assert.equal(item.caseKey,'k');assert.equal(item.caseRevision,8);assert.equal(item.stageDay,3);assert.equal(item.status,'completed');});
let browser;before(async()=>browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true}));after(async()=>browser?.close());
async function setup(t,width=1280){
 const p=await browser.newPage({viewport:{width,height:1000}});t.after(()=>p.close());await p.route('**/*',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));await p.goto('https://synthetic.invalid');await p.setContent('<div id="root"></div>');
 for(const f of ['clinic-connections.css','surgery-ledger.css'])await p.addStyleTag({path:path.resolve(__dirname,'..',f)});
 for(const f of ['clinic-continuity.js','clinic-connections.js','surgery-ledger.js'])await p.addScriptTag({path:path.resolve(__dirname,'..',f)});
 await p.evaluate(async()=>{
 const patient={id:'p',name:'가상 환자',species:'dog',chartNumber:'TEST-1'};
 window.T={scope:'one',readonly:false,fail:'',writes:[],nav:[],opened:[],reads:[],patient,
 source:{id:'a',kind:'surgery',patient_id:'p',patient,status:'closed',revision:3,body:{title:'가상 수술',anesthesiaSheet:{date:'2099-01-02',operation:'원본 수술',diagnosis:'원본 진단',surgeon:'원본 집도의',assistant1:'원본 보조',anesthetist:'원본 마취 담당'},connectionEpisode:{members:[{kind:'ledger',id:'entry'}]}}},
 visit:{id:'v',kind:'consult',patient_id:'p',patient,revision:2,body:{category:'healthcheck',healthcheckChart:{date:'2099-01-04',findings:'기존 검사 소견'},careLinks:{revisits:[{caseKey:'task',stageDay:0},{caseKey:'task',stageDay:0}]}}},
 task:{caseKey:'task',patientId:'p',revision:5,internalTasks:[{stageDay:0,title:'혈압 재검',status:'scheduled',enabled:true,dueAt:'2099-01-04T01:00:00.000Z',assigneeUserId:'staff',note:'기존 메모'}]},
 entries:[{id:'other',revision:1,status:'active',body:{record:{date:'2099-02-02',patientId:'p',patientName:'가상 환자',procedure:'다른 수술'}}},{id:'entry',revision:6,status:'active',body:{record:{date:'2099-01-01',patientId:'p',patientName:'가상 환자',chartNumber:'TEST-1',species:'Canine',procedure:'직접 수정 수술',diagnosis:'직접 수정 진단',surgeon:'기존 집도의',assistant1:'기존 보조',anesthetist:'기존 마취 담당',weight:'4.2',drug:'기존 약물',notes:'직접 메모'}}}]};
 const request=async(url,o={})=>{
  T.reads.push(url);if(T.fail&&url.includes(T.fail))throw Error('가상 조회 실패');
  if(o.method){const payload=JSON.parse(o.body);T.writes.push({url,payload});if(url.startsWith('/practice/support/ledger/')){const index=T.entries.findIndex(x=>url.endsWith('/'+x.id));if(index<0)throw Error('Unknown');if(payload.revision!==T.entries[index].revision)throw Error('다른 곳에서 수정된 기록입니다.');T.entries[index]={...T.entries[index],revision:payload.revision+1,body:{...T.entries[index].body,record:payload.record}};return {document:structuredClone(T.entries[index])};}throw Error('Unexpected write '+url);}
  if(url==='/members')return {members:[{userId:'staff',displayName:'가상 담당자',status:'active'}]};
  if(url==='/followup/cases/task')return {case:structuredClone(T.task)};
  if(url.includes('patient-summary'))return {patient:T.patient,items:[{id:'a',category:'surgery',date:'2099-01-02',connectionEpisode:T.source.body.connectionEpisode}],nextCursor:''};
  if(url==='/practice/clinical/cases/a')return {item:structuredClone(T.source)};
  if(url==='/practice/clinical/cases/v')return {item:structuredClone(T.visit)};
  if(url==='/practice/support/ledger/preferences')return {revision:1};
  if(url.startsWith('/practice/support/ledger?'))return {items:structuredClone(T.entries),next:'',counts:{active:2}};
  if(url.startsWith('/practice/support/ledger/'))return {document:structuredClone(T.entries.find(x=>url.endsWith('/'+x.id)))};
  throw Error('Unhandled '+url);
 };
 window.A={ready:()=>true,identity:()=>T.scope,can:k=>!T.readonly||k.endsWith('.read'),access:()=>({allowed:!T.readonly}),notice:m=>T.notice=m,request,navigate:async(kind,c,id)=>{T.nav.push({kind,c,id});if(kind==='ledger')return view.fromConnection(c,id);return true;}};
 window.ClinicFollowupTasks={open:async item=>T.opened.push(item)};
 ClinicConnections.config(A);
 window.view=SurgeryLedger.mount(document.querySelector('#root'),A);await view.open();
 window.openTasks=()=>ClinicContinuity.originalTasks({kind:'healthcheck',id:'v',patientId:'p'});
 window.openLedgers=()=>ClinicContinuity.surgeryLedger({kind:'surgery',id:'a',patientId:'p'});
 window.compare=()=>view.fromConnection({patient:T.patient,ledgerCompareSource:{id:'a',patientId:'p'}},'entry');
 });return p;
}
const ready=p=>p.waitForFunction(()=>!document.querySelector('#root').hasAttribute('aria-busy'));
test('six linked stages share initial reads but opening always reloads the source and case',async t=>{
 const p=await setup(t);const counts=await p.evaluate(async()=>{
  const stages=[0,1,3,7,14,21];T.visit.body.careLinks.revisits=stages.map(stageDay=>({caseKey:'task',stageDay}));
  T.task.internalTasks=stages.map(stageDay=>({...T.task.internalTasks[0],stageDay}));T.reads=[];
  await openTasks();return {source:T.reads.filter(x=>x==='/practice/clinical/cases/v').length,task:T.reads.filter(x=>x==='/followup/cases/task').length,members:T.reads.filter(x=>x==='/members').length};
 });assert.deepEqual(counts,{source:1,task:1,members:1});assert.equal(await p.getByRole('button',{name:'원래 업무 열기'}).count(),6);
 await p.evaluate(()=>{T.task.revision=12;T.task.internalTasks[0].status='completed';T.reads=[];});await p.getByRole('button',{name:'원래 업무 열기'}).first().click();
 assert.deepEqual(await p.evaluate(()=>({source:T.reads.filter(x=>x==='/practice/clinical/cases/v').length,task:T.reads.filter(x=>x==='/followup/cases/task').length,revision:T.opened[0].caseRevision,status:T.opened[0].status,writes:T.writes.length})),{source:1,task:1,revision:12,status:'completed',writes:0});
});
test('initial task snapshots are discarded when the dialog is reopened',async t=>{
 const p=await setup(t);await p.evaluate(()=>openTasks());await p.evaluate(()=>{T.task.internalTasks[0].title='변경된 업무';T.reads=[];return openTasks();});
 await p.getByRole('heading',{name:'변경된 업무'}).waitFor();assert.equal(await p.evaluate(()=>T.reads.filter(x=>x==='/followup/cases/task').length),1);
});
test('one failed case does not hide another linked case',async t=>{
 const p=await setup(t);await p.evaluate(()=>{T.visit.body.careLinks.revisits.push({caseKey:'missing',stageDay:3});return openTasks();});
 assert.equal(await p.getByRole('button',{name:'원래 업무 열기'}).count(),1);assert.equal(await p.getByRole('button',{name:'업무 다시 확인'}).count(),1);assert.equal(await p.evaluate(()=>T.writes.length),0);
});
for(const width of [390,1280]){
 test('original task status, assignee and date are visible; open causes no completion '+width,async t=>{
  const p=await setup(t,width);await p.evaluate(()=>openTasks());await p.getByText('담당자: 가상 담당자').waitFor();assert.equal(await p.getByRole('button',{name:'원래 업무 열기',exact:true}).count(),1);assert.match(await p.locator('dialog').innerText(),/2099/);assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));
  await p.evaluate(()=>{T.task.revision=7;T.task.internalTasks[0].status='completed';});await p.getByRole('button',{name:'원래 업무 열기'}).click();assert.deepEqual(await p.evaluate(()=>({rev:T.opened[0].caseRevision,status:T.opened[0].status,writes:T.writes.length,findings:T.visit.body.healthcheckChart.findings})),{rev:7,status:'completed',writes:0,findings:'기존 검사 소견'});
 });
 test('existing linked ledger is first and changes are explicit '+width,async t=>{
  const p=await setup(t,width);await p.evaluate(()=>openLedgers());assert.match(await p.locator('dialog .cx-care-card').first().innerText(),/직접 수정 수술/);await p.getByRole('button',{name:'마취기록과 비교·선택',exact:true}).first().click();await ready(p);assert.equal(await p.locator('[data-source-field]:checked').count(),0);assert.equal(await p.locator('[name=procedure]').inputValue(),'직접 수정 수술');assert.equal(await p.evaluate(()=>T.writes.length),0);
  await p.locator('[data-source-field=procedure]').check();await p.locator('[data-ledger=apply-source]').click();await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'원본 수술');assert.equal(await p.locator('[name=diagnosis]').inputValue(),'직접 수정 진단');assert.equal(await p.locator('[name=notes]').inputValue(),'직접 메모');assert.equal(await p.evaluate(()=>T.writes.length),0);
  await p.locator('[data-ledger=save]').click();await ready(p);assert.equal(await p.evaluate(()=>T.writes[0].payload.revision),6);assert.equal(await p.evaluate(()=>T.entries.find(x=>x.id==='entry').body.record.drug),'기존 약물');
  assert.ok(await p.locator('#root').evaluate(x=>x.scrollWidth<=x.clientWidth+2));await p.screenshot({path:path.resolve(__dirname,'../../return-ledger-'+width+'.png'),fullPage:true});
 });
}
test('wrong patient in return task is blocked',async t=>{const p=await setup(t);await p.evaluate(()=>{T.task.patientId='other';return openTasks();});await p.getByText('재검 업무의 환자 연결을 확인해주세요.').waitFor();assert.equal(await p.getByRole('button',{name:'원래 업무 열기'}).count(),0);assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('task link removed after lookup cannot open stale task',async t=>{const p=await setup(t);await p.evaluate(()=>openTasks());await p.evaluate(()=>T.visit.body.careLinks.revisits=[]);await p.getByRole('button',{name:'원래 업무 열기'}).click();await p.getByText('재검 업무 연결이 변경되었습니다. 다시 확인해주세요.').waitFor();assert.equal(await p.evaluate(()=>T.opened.length),0);});
test('disabled and completed tasks remain visibly distinct without mutation',async t=>{const p=await setup(t);await p.evaluate(()=>{T.task.internalTasks[0].enabled=false;return openTasks();});await p.getByText('사용 안 함',{exact:false}).waitFor();assert.equal(await p.getByRole('button',{name:'원래 업무 열기'}).count(),0);await p.evaluate(()=>{T.task.internalTasks[0].enabled=true;T.task.internalTasks[0].status='completed';return openTasks();});await p.getByText('완료',{exact:false}).first().waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('dirty source and read-only permissions do not open editing flows',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicContinuity.originalTasks({kind:'healthcheck',id:'v',dirty:true}));assert.equal(await p.locator('dialog').count(),0);await p.evaluate(()=>{T.readonly=true;return openLedgers();});assert.equal(await p.locator('dialog').count(),0);assert.equal(await p.evaluate(()=>compare()),false);});
test('manual edits in same ledger remain during comparison and cancel',async t=>{const p=await setup(t);await p.evaluate(()=>view.fromConnection({patient:T.patient},'entry'));await p.locator('[name=notes]').fill('저장 전 직접 메모');await p.locator('[name=procedure]').fill('저장 전 수술');assert.equal(await p.evaluate(()=>compare()),true);assert.equal(await p.locator('[name=procedure]').inputValue(),'저장 전 수술');await p.locator('[data-ledger=cancel-source]').click();assert.equal(await p.locator('[name=notes]').inputValue(),'저장 전 직접 메모');assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('another dirty ledger is preserved and never discarded by comparison',async t=>{const p=await setup(t);await p.evaluate(()=>view.fromConnection({patient:T.patient},'other'));await p.locator('[name=procedure]').fill('다른 기록 입력 중');assert.equal(await p.evaluate(()=>compare()),false);assert.equal(await p.locator('[name=procedure]').inputValue(),'다른 기록 입력 중');assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('source changes during compare require fresh choices',async t=>{const p=await setup(t);await p.evaluate(()=>compare());await p.locator('[data-source-field=procedure]').check();await p.evaluate(()=>{T.source.revision++;T.source.body.anesthesiaSheet.operation='더 최신 수술';});await p.locator('[data-ledger=apply-source]').click();await ready(p);assert.equal(await p.locator('[data-source-field]:checked').count(),0);assert.equal(await p.locator('[name=procedure]').inputValue(),'직접 수정 수술');await p.getByText('불러오기: 더 최신 수술').waitFor();await p.locator('[data-source-field=procedure]').check();await p.locator('[data-ledger=apply-source]').click();await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'더 최신 수술');});
test('edits after comparing are preserved and re-compared',async t=>{const p=await setup(t);await p.evaluate(()=>compare());await p.locator('[data-source-field=procedure]').check();await p.locator('[name=procedure]').fill('비교 후 직접 수정');await p.locator('[data-ledger=apply-source]').click();await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'비교 후 직접 수정');assert.equal(await p.locator('[data-source-field]:checked').count(),0);});
test('deleted or reassigned anesthesia cannot be applied',async t=>{const p=await setup(t);await p.evaluate(()=>compare());await p.locator('[data-source-field=procedure]').check();await p.evaluate(()=>T.source.body.deleted=true);await p.locator('[data-ledger=apply-source]').click();await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'직접 수정 수술');assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('concurrent ledger change triggers optimistic conflict, preserving draft',async t=>{const p=await setup(t);await p.evaluate(()=>compare());await p.locator('[data-source-field=procedure]').check();await p.locator('[data-ledger=apply-source]').click();await ready(p);await p.evaluate(()=>T.entries.find(x=>x.id==='entry').revision++);await p.locator('[data-ledger=save]').click();await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'원본 수술');assert.equal(await p.evaluate(()=>T.entries.find(x=>x.id==='entry').body.record.procedure),'직접 수정 수술');});
test('source query error allows retry without clearing saved or draft fields',async t=>{const p=await setup(t);await p.evaluate(()=>view.fromConnection({patient:T.patient},'entry'));await p.locator('[name=notes]').fill('보호할 입력');await p.evaluate(()=>T.fail='/clinical/cases/a');assert.equal(await p.evaluate(()=>compare()),false);assert.equal(await p.locator('[name=notes]').inputValue(),'보호할 입력');await p.evaluate(()=>T.fail='');assert.equal(await p.evaluate(()=>compare()),true);assert.equal(await p.locator('[name=notes]').inputValue(),'보호할 입력');});
test('scope switch while task is open cannot open cross-hospital task',async t=>{const p=await setup(t);await p.evaluate(()=>openTasks());await p.evaluate(()=>T.scope='two');await p.getByRole('button',{name:'원래 업무 열기'}).click();assert.equal(await p.evaluate(()=>T.opened.length),0);assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('same date alone never marks a ledger connected; exact provenance does',async t=>{const p=await setup(t);const result=await p.evaluate(()=>{const c=ClinicConnections.context('surgery',T.source);c.source.body.connectionEpisode=null;const l=ClinicConnections.context('ledger',T.entries[1]);l.date=c.date;const a=ClinicContinuity.linkedLedger(c,l);l.record.notes='원본: 마취기록 · 2099-01-02 · a';return [a,ClinicContinuity.linkedLedger(c,l)];});assert.deepEqual(result,[false,true]);});
test('anesthesia toolbar retains direct ledger link after rerender',async t=>{const p=await setup(t);await p.evaluate(()=>{window.stop=ClinicConnections.attach(document.querySelector('#root'),()=>({kind:'surgery',id:'a',patientId:'p'}));});await p.locator('[data-care-transition=ledger-compare]').waitFor();await p.evaluate(()=>document.querySelector('#root').replaceChildren());await p.locator('[data-care-transition=ledger-compare]').click();await p.getByText('이 마취기록과 연결됨').waitFor();});


test('task failure retries reads only',async t=>{const p=await setup(t);await p.evaluate(()=>{T.fail='followup';return openTasks();});await p.locator('.cx-care-card').filter({hasText:'가상 조회 실패'}).waitFor();await p.evaluate(()=>T.fail='');await p.getByRole('button',{name:'업무 다시 확인'}).click();await p.getByRole('button',{name:'원래 업무 열기'}).waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);});

test('return-task and comparison dialogs fit mobile screens',async t=>{
 const p=await setup(t,390);await p.evaluate(()=>openTasks());await p.screenshot({path:path.resolve(__dirname,'../../return-task-mobile.png'),fullPage:true});await p.evaluate(()=>ClinicConnections.close());await p.evaluate(()=>compare());await ready(p);const box=p.locator('.sl-source-review');await box.scrollIntoViewIfNeeded();assert.ok(await box.evaluate(x=>x.scrollWidth<=x.clientWidth+1));await p.screenshot({path:path.resolve(__dirname,'../../ledger-comparison-mobile.png'),fullPage:true});
});
test('inactive tasks returned separately retain canceled status and cannot be acted on',async t=>{
 const p=await setup(t);await p.evaluate(()=>{T.task.disabledInternalTasks=[{...T.task.internalTasks[0],enabled:false,status:'canceled'}];T.task.internalTasks=[];return openTasks();});await p.getByText('사용 안 함',{exact:false}).waitFor();assert.equal(await p.getByRole('button',{name:'원래 업무 열기'}).count(),0);
});
test('real task identity and KST due date are retained',()=>{
 const item=X.taskItem({patient:{id:'p',name:'가상'}},{caseKey:'k',revision:1},{id:'original-task',stageDay:0,dueAt:'2099-01-01T16:00:00.000Z'});assert.equal(item.id,'original-task');assert.equal(item.dueDate,'2099-01-02');
});


for(const width of [390,1280])test('apply requires a selected actual change and toggling never dirties the record '+width,async t=>{
 const p=await setup(t,width);await p.evaluate(()=>compare());const apply=p.locator('[data-ledger=apply-source]'),pick=p.locator('[data-source-field=procedure]');
 assert.equal(await apply.isDisabled(),true);assert.equal(await p.evaluate(()=>view.connectionContext().dirty),false);
 await pick.check();assert.equal(await apply.isEnabled(),true);assert.equal(await p.evaluate(()=>view.connectionContext().dirty),false);
 await pick.uncheck();assert.equal(await apply.isDisabled(),true);
 await p.evaluate(()=>document.querySelector('[data-ledger=apply-source]').onclick());await ready(p);
 assert.equal(await p.evaluate(()=>view.connectionContext().dirty),false);assert.equal(await p.evaluate(()=>T.writes.length),0);
 await pick.check();await apply.click();await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'원본 수술');assert.equal(await p.locator('[name=notes]').inputValue(),'직접 메모');assert.equal(await p.evaluate(()=>view.connectionContext().dirty),true);
});
test('identical source shows no changes and cannot mark a saved ledger dirty',async t=>{
 const p=await setup(t);await p.evaluate(()=>{const r=T.entries.find(x=>x.id==='entry').body.record;T.source.body.anesthesiaSheet={date:r.date,operation:r.procedure,diagnosis:r.diagnosis,surgeon:r.surgeon,assistant1:r.assistant1,anesthetist:r.anesthetist};return compare();});
 await p.getByText('변경할 내용 없음 · 현재 입력과 같습니다.').waitFor();assert.equal(await p.locator('[data-ledger=apply-source]').isDisabled(),true);
 await p.evaluate(()=>document.querySelector('[data-ledger=apply-source]').onclick());await ready(p);
 assert.equal(await p.evaluate(()=>view.connectionContext().dirty),false);assert.equal(await p.evaluate(()=>T.writes.length),0);assert.equal(await p.locator('[name=procedure]').inputValue(),'직접 수정 수술');
});
test('no-op comparison preserves existing unsaved edits and their dirty state',async t=>{
 const p=await setup(t);await p.evaluate(()=>view.fromConnection({patient:T.patient},'entry'));await p.locator('[name=notes]').fill('  저장 전 메모\n원문 보존  ');await p.evaluate(()=>compare());
 assert.equal(await p.locator('[data-ledger=apply-source]').isDisabled(),true);await p.evaluate(()=>document.querySelector('[data-ledger=apply-source]').onclick());await ready(p);
 assert.equal(await p.locator('[name=notes]').inputValue(),'  저장 전 메모\n원문 보존  ');assert.equal(await p.evaluate(()=>view.connectionContext().dirty),true);assert.equal(await p.evaluate(()=>T.writes.length),0);
});
test('typing the selected source value disables redundant apply without clearing the draft',async t=>{
 const p=await setup(t);await p.evaluate(()=>compare());await p.locator('[data-source-field=procedure]').check();await p.locator('[name=procedure]').fill('원본 수술');assert.equal(await p.locator('[data-ledger=apply-source]').isDisabled(),true);
 await p.evaluate(()=>document.querySelector('[data-ledger=apply-source]').onclick());await ready(p);assert.equal(await p.locator('[name=procedure]').inputValue(),'원본 수술');assert.equal(await p.locator('[name=diagnosis]').inputValue(),'직접 수정 진단');assert.equal(await p.evaluate(()=>view.connectionContext().dirty),true);
});

