const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const X=require('../clinic-continuity.js');
test('delivery status distinguishes creation, confirmed version and changed version',()=>{assert.match(X.documentState({},{}),/전달 미확인/);assert.match(X.documentState({deliveredRevision:1},{revision:1}),/전달 확인됨/);assert.match(X.documentState({deliveredRevision:1},{revision:2}),/문서 변경/);assert.match(X.documentState({},null),/확인 필요/);});
let browser;before(async()=>browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true}));after(async()=>browser?.close());
async function setup(t,width=1200){const p=await browser.newPage({viewport:{width,height:900}});t.after(()=>p.close());await p.route('**/*',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));await p.goto('https://synthetic.invalid');await p.setContent('<div id="root"></div>');for(const f of ['clinic-connections.css'])await p.addStyleTag({path:path.resolve(__dirname,'..',f)});for(const f of ['record-handoff.js','clinic-care-links.js','clinic-continuity.js','clinic-connections.js'])await p.addScriptTag({path:path.resolve(__dirname,'..',f)});
 await p.evaluate(()=>{const patient={id:'p',name:'가상 환자',species:'dog',chartNumber:'TEST'},record={id:'ward',kind:'admission',patient_id:'p',patient,revision:1,status:'active',body:{title:'입원',tasks:[{title:'기존 투약'}],careLinks:{}}};window.T={record,patient,rows:[{id:'hc',kind:'healthcheck',patient,date:'2099-01-01',title:'검진',revisitTasks:[]}],writes:[],nav:[],fail:'',readonly:false,task:{caseKey:'task',patientId:'p',revision:1,internalTasks:[{stageDay:0,title:'혈압 재검',status:'scheduled'}]},materials:[{id:'doc',revision:1,kind:'discharge',title:'퇴원 안내',text:'보존할 안내문',createdAt:'2099-01-01'},{id:'med',revision:1,kind:'medication',title:'복약표',text:'보존할 복약표',createdAt:'2099-01-01'}]};
 const request=async(url,o={})=>{if(T.fail&&url.includes(T.fail))throw Error('Synthetic failure');if(o.method){const data=JSON.parse(o.body);T.writes.push({url,data});if(url==='/r61/materials'){T.materials.push({...data,id:'new',revision:1});if(T.loseDocumentReply){T.loseDocumentReply=false;throw Error('문서 등록 응답 유실');}return {ok:true,id:'new'};}if(data.revision!==T.record.revision)throw Error('revision conflict');const x=data.data,L=T.record.body.careLinks;
 if(data.kind==='connection.discharge')T.record.body.dischargePreparation={...x,checkedAt:'2099-01-02T00:00:00Z'};if(x.action==='tests')L.tests=x.records;if(x.action==='revisit')L.revisits=[x.task];if(x.action==='recheck')L.recheck=x.task;if(x.action==='document'){L.documents=L.documents||{};L.documents[x.slot]={id:x.materialId,revision:x.materialRevision};}if(x.action==='delivery'){L.documents[x.slot].deliveredRevision=x.delivered?x.materialRevision:null;}T.record.revision++;if(T.loseDocumentLinkReply&&x.action==='document'){T.loseDocumentLinkReply=false;throw Error('문서 연결 응답 유실');}if(T.losePreparationReply&&data.kind==='connection.discharge'){T.losePreparationReply=false;throw Error('저장 응답 유실');}return {revision:T.record.revision};}
 if(url==='/r61/materials')return {materials:structuredClone(T.commonMaterials||[])};if(url==='/members')return {members:[]};if(url.startsWith('/followup/cases/')){const key=decodeURIComponent(url.split('/').at(-1));if(key===T.task.caseKey)return {case:structuredClone(T.task)};throw Object.assign(Error('업무 없음'),{status:404});}if(url==='/patients/p/workspace')return {patient:T.patient,guardian:{name:'가상 보호자'}};if(url.includes('patient-summary'))return {patient:T.patient,items:T.rows.map(x=>({...x,category:x.kind})),nextCursor:''};if(url.endsWith('/care-materials'))return {patientId:'p',materials:structuredClone(T.materials)};if(url.endsWith('/hc'))return {item:{id:'hc',kind:'consult',patient_id:'p',patient,revision:1,body:{category:'healthcheck',healthcheckChart:{date:'2099-01-01',labs:[{name:'혈당',value:'100',unit:'mg/dL'}]}}}};if(url.includes('/clinical/cases/'))return {item:structuredClone(T.record)};throw Error('Unhandled '+url);};ClinicConnections.config({ready:()=>true,identity:()=> 'scope',can:k=>!T.readonly||k.endsWith('.read'),access:()=>({allowed:!T.readonly}),notice:m=>T.notice=m,request,navigate:async(...x)=>{T.nav.push(x);return true;}});
 window.panel=async()=>{const d=ClinicConnections.modal('가상 연결'),s=ClinicConnections.session(d),c=ClinicConnections.context(T.record.kind==='surgery'?'surgery':'ward',T.record);return {d,s,c,body:d.querySelector('[data-cx-body]'),out:d.querySelector('[data-cx-message]')};};});return p;}
for(const width of [390,1200])test('revisit carries patient and purpose with blank new clinical values '+width,async t=>{const p=await setup(t,width);await p.evaluate(()=>ClinicContinuity.revisit({caseKey:'task',patientId:'p',stageDay:0}));await p.getByRole('button',{name:'새 건강검진 작성'}).click();await p.getByRole('button',{name:'이 날짜로 기록 시작'}).click();const nav=await p.evaluate(()=>T.nav[0]);assert.equal(nav[0],'healthcheck');assert.equal(nav[1].patient.id,'p');assert.equal(nav[1].revisitPurpose,'재검 목적: 혈압 재검');assert.deepEqual(nav[1].revisitTask,{caseKey:'task',stageDay:0});assert.equal(nav[1].record.labs,undefined);assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('existing revisit record opens and never completes task',async t=>{const p=await setup(t);await p.evaluate(()=>{T.rows[0].revisitTasks=[{caseKey:'task',stageDay:0}];return ClinicContinuity.revisit({caseKey:'task',patientId:'p',stageDay:0});});await p.getByRole('button',{name:'2099-01-01 · 검진 열기'}).click();assert.equal(await p.evaluate(()=>T.nav[0][2]),'hc');assert.equal(await p.evaluate(()=>T.writes.length),0);});
test('wrong-patient task is blocked',async t=>{const p=await setup(t);await p.evaluate(()=>{T.task.patientId='other';return ClinicContinuity.revisit({caseKey:'task',patientId:'p',stageDay:0});});await p.getByText('재검 업무의 환자가 변경되었습니다.').waitFor();assert.equal(await p.locator('[data-record]').count(),0);});
test('new record save returns connection revision and preserves clinical fields',async t=>{const p=await setup(t);const result=await p.evaluate(()=>ClinicConnections.created('ward','ward','p',{patient:{id:'p'},revisitTask:{caseKey:'task',stageDay:0},connectionIdentity:'scope'}));assert.equal(result.revision,2);assert.equal(await p.evaluate(()=>T.record.body.tasks[0].title),'기존 투약');assert.equal(await p.evaluate(()=>T.writes[0].data.kind),'connection.links');});
for(const width of [390,1200])test('preop test reference shows date and values without filling checks '+width,async t=>{const p=await setup(t,width);await p.evaluate(async()=>{T.record.kind='surgery';return ClinicContinuity.tests(await panel());});await p.getByText('다른 날짜 · 참고용').waitFor();await p.getByRole('button',{name:'검사 요약 보기'}).click();await p.getByText('혈당 100 mg/dL').waitFor();await p.locator('[data-test]').check();await p.getByRole('button',{name:'선택한 참고 검사 연결 저장'}).click();await p.getByText('참고 검사 연결을 저장했습니다.',{exact:false}).waitFor();assert.equal(await p.evaluate(()=>T.record.body.checks),undefined);assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));});
test('failed test lookup is explicit and retryable',async t=>{const p=await setup(t);await p.evaluate(async()=>{T.fail='patient-summary';return ClinicContinuity.tests(await panel());});await p.getByText('검사 조회 실패',{exact:false}).waitFor();await p.evaluate(()=>T.fail='');await p.getByRole('button',{name:'검사 목록 다시 확인'}).click();await p.locator('[data-test]').waitFor();});
for(const width of [390,1200])test('saved discharge documents link and delivery confirmation uses current version '+width,async t=>{const p=await setup(t,width);await p.evaluate(async()=>ClinicContinuity.documents(await panel()));await p.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');await p.getByRole('button',{name:'이 문서 연결',exact:true}).first().click();await p.getByRole('button',{name:'이 내용의 보호자 전달 확인'}).click();await p.getByText('보호자 전달 확인됨',{exact:true}).waitFor();await p.evaluate(()=>T.materials[0].revision=2);await p.getByRole('button',{name:'저장 문서 새로고침'}).click();await p.getByText('전달 확인 후 문서 변경 · 재확인 필요').waitFor();assert.equal(await p.evaluate(()=>T.record.body.tasks[0].title),'기존 투약');assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));});
test('editing a document requires review and saves a new document, no delivery',async t=>{const p=await setup(t);await p.evaluate(async()=>ClinicContinuity.documents(await panel()));await p.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');await p.getByRole('button',{name:'문서 보기·수정·출력'}).first().click();await p.locator('.cx-care-editor textarea').fill('수정한 안내');await p.getByRole('button',{name:'수정본 저장·퇴원 문서 연결'}).click();await p.getByText('수정한 안내 내용을 확인해주세요.').waitFor();assert.equal(await p.evaluate(()=>T.writes.length),0);await p.locator('[data-reviewed]').check();await p.getByRole('button',{name:'수정본 저장·퇴원 문서 연결'}).click();await p.getByText('수정본을 저장하고 연결했습니다.',{exact:false}).waitFor();assert.equal(await p.evaluate(()=>T.materials[0].text),'보존할 안내문');assert.equal(await p.evaluate(()=>T.record.body.careLinks.documents.instructions.id),'new');assert.ok(await p.evaluate(()=>T.writes.every(x=>!x.url.includes('deliver'))));});
test('read-only staff cannot connect or confirm delivery',async t=>{const p=await setup(t);await p.evaluate(async()=>{T.readonly=true;return ClinicContinuity.documents(await panel());});assert.equal(await p.getByRole('button',{name:'이 문서 연결',exact:true}).count(),0);assert.equal(await p.getByRole('button',{name:'이 내용의 보호자 전달 확인'}).count(),0);});
test('preparation save followed by document linkage retains the latest admission revision',async t=>{const p=await setup(t);await p.evaluate(()=>ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'}));await p.getByRole('combobox',{name:'퇴원 안내문 선택'}).waitFor();await p.locator('[name=instructions]').selectOption('ready');await p.getByRole('button',{name:'퇴원 준비 확인 저장'}).click();await p.getByText('퇴원 준비 상태를 저장했습니다.',{exact:false}).waitFor();await p.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');await p.getByRole('button',{name:'이 문서 연결',exact:true}).first().click();await p.getByRole('button',{name:'이 내용의 보호자 전달 확인'}).waitFor();assert.equal(await p.evaluate(()=>T.writes[1].data.revision),2);assert.equal(await p.evaluate(()=>T.record.revision),3);});
test('document edit survives closing and print uses frozen escaped content',async t=>{const p=await setup(t,390);await p.evaluate(async()=>{window.open=()=>({opener:null,document:{write:x=>T.print=x,close(){}},focus(){},print(){T.printed=true;}});return ClinicContinuity.documents(await panel());});await p.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');await p.getByRole('button',{name:'문서 보기·수정·출력'}).first().click();await p.locator('.cx-care-editor textarea').fill('유지할 내용 <script>');await p.getByRole('button',{name:'닫기 · 입력 보관'}).click();await p.getByRole('button',{name:'문서 보기·수정·출력'}).first().click();assert.equal(await p.locator('.cx-care-editor textarea').inputValue(),'유지할 내용 <script>');await p.getByRole('button',{name:'현재 내용 인쇄'}).click();assert.equal(await p.evaluate(()=>T.printed),true);assert.match(await p.evaluate(()=>T.print),/유지할 내용 &lt;script&gt;/);assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));await p.screenshot({path:path.resolve(__dirname,'../../care-continuity-document-mobile.png'),fullPage:true});});
for(const [width,resource] of [[390,'document'],[1200,'recheck']])test('return from discharge '+resource+' preserves pending values '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{
  T.materials=[];
  ClinicConnections.config({...ClinicConnections.adapter(),materials:async(c,step)=>{
   T.builderStep=step;
   document.querySelector('#root').innerHTML='<div id="wizardSteps">가상 안내문 작성</div>';
   ClinicConnections.showMaterialReference(c);
   return true;
  }});
  return ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'});
 });
 const d=p.getByRole('dialog');
 const card=d.locator('[data-discharge-resource=instructions]');
 await card.getByText('이 환자에게 저장된 문서가 없습니다.',{exact:true}).waitFor();
 assert.equal(await card.getByRole('button',{name:'문서 보기·수정·출력'}).count(),0);
 await d.locator('[name=instructions]').selectOption('ready');
 await d.locator('[name=medications]').selectOption('notNeeded');
 await d.locator('[name=note]').fill('아직 저장하지 않은 퇴원 준비 메모');
 if(resource==='document'){
  await card.getByRole('button',{name:'상세 양식으로 작성'}).click();
  await d.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>T.builderStep),1);
 }else{
  await d.getByRole('button',{name:'재검 업무 등록·예약'}).click();
  await d.getByRole('heading',{name:'재검·후속관리 업무',exact:true}).waitFor();
 }
 await p.getByRole('button',{name:'퇴원 준비로 돌아가기',exact:true}).click();
 await d.getByRole('heading',{name:/퇴원 준비/}).waitFor();
 assert.equal(await d.locator('[name=instructions]').inputValue(),'ready');
 assert.equal(await d.locator('[name=medications]').inputValue(),'notNeeded');
 assert.equal(await d.locator('[name=note]').inputValue(),'아직 저장하지 않은 퇴원 준비 메모');
 assert.equal(await p.evaluate(()=>T.writes.length),0);
 assert.equal(await p.evaluate(()=>T.record.status),'active');
 assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});
test('discharge preparation uses ward edit access and compares only concurrent changes to the draft',async t=>{
 const p=await setup(t,390);
 const open=()=>p.evaluate(()=>ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'}));
 await p.evaluate(()=>ClinicConnections.config({...ClinicConnections.adapter(),access:key=>({allowed:key!=='surgery'})}));
 await open();
 const d=p.getByRole('dialog'),submit=d.getByRole('button',{name:'퇴원 준비 확인 저장'});
 assert.equal(await submit.isEnabled(),true);
 await d.locator('[name=note]').fill('내 메모');
 await d.getByRole('button',{name:'닫기',exact:true}).click();
 await p.evaluate(()=>{T.record.revision++;T.record.body.dischargePreparation={instructions:'ready',note:'다른 직원의 메모'};});
 await open();await d.getByText('다른 직원의 메모',{exact:true}).waitFor();
 assert.equal(await d.locator('[name=note]').inputValue(),'내 메모');
 assert.equal(await d.locator('[name=instructions]').inputValue(),'ready');
 assert.equal(await submit.isDisabled(),true);
 await d.getByRole('button',{name:'작성 내용으로 계속'}).click();
 await submit.click();await d.getByText(/퇴원 준비 상태를 저장했습니다/).waitFor();
 const saved=await p.evaluate(()=>({write:T.writes[0].data,status:T.record.status,links:T.record.body.careLinks}));
 assert.equal(saved.write.kind,'connection.discharge');
 assert.equal(saved.write.data.instructions,'ready');
 assert.equal(saved.write.data.note,'내 메모');
 assert.equal(saved.status,'active');assert.deepEqual(saved.links,{});
});
test('lost preparation reply is reconciled without another write or discharge',async t=>{
 const p=await setup(t,390);
 await p.evaluate(()=>{T.losePreparationReply=true;return ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'});});
 const d=p.getByRole('dialog'),note=d.locator('[name=note]');
 await note.fill('저장된 준비 메모');
 await d.getByRole('button',{name:'퇴원 준비 확인 저장'}).click();
 await d.getByRole('button',{name:'최신 상태 다시 확인'}).click();
 await d.getByText('퇴원 준비 상태가 저장된 것을 확인했습니다.',{exact:true}).waitFor();
 assert.equal(await note.inputValue(),'저장된 준비 메모');
 assert.deepEqual(await p.evaluate(()=>T.writes.map(x=>x.data.kind)),['connection.discharge']);
 assert.equal(await p.evaluate(()=>T.record.status),'active');
});
for(const [width,lost] of [[390,'loseDocumentReply'],[1200,'loseDocumentLinkReply']])test('direct discharge note approves and reconnects once after '+lost,async t=>{
 const p=await setup(t,width);
 await p.evaluate(lost=>{
  T[lost]=true;
  T.commonMaterials=[{id:'common-a',kind:'discharge',title:'병원 공통 퇴원 서식',text:'공통 안내 예시'}];
  return ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'});
 },lost);
 const d=p.getByRole('dialog');
 await d.locator('[name=instructions]').selectOption('ready');
 await d.locator('[name=note]').fill('보존할 퇴원 준비 메모');
 await d.getByRole('button',{name:'퇴원 안내문 바로 작성'}).click();
 const editor=d.locator('[data-discharge-editor]');
 await editor.getByText('병원 공통 서식 불러오기',{exact:true}).click();
 await editor.getByRole('combobox',{name:'병원 공통 퇴원 서식'}).selectOption('common-a');
 await editor.getByRole('button',{name:'선택한 서식 불러오기'}).click();
 await editor.getByLabel('본문',{exact:true}).fill('공통 안내 예시\n\n환자별 추가 안내');
 const save=editor.getByRole('button',{name:'입원기록에 저장·연결'});
 await save.click();
 await editor.getByText('보호자에게 안내할 내용을 먼저 확인해주세요.',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>T.writes.length),0);
 await editor.locator('[data-discharge-review]').check();
 await save.click();
 await editor.getByRole('button',{name:'저장·연결 결과 확인'}).click();
 await editor.getByText(/안내문을 저장하고 입원기록에 연결했습니다/).waitFor();
 const result=await p.evaluate(()=>({writes:T.writes,record:T.record,materials:T.materials,common:T.commonMaterials}));
 assert.deepEqual(result.writes.map(x=>x.url),['/r61/materials','/practice/clinical/cases/ward/events']);
 assert.equal(result.writes[0].data.finalPublicReview,true);
 assert.equal(result.writes[0].data.patientId,'p');
 assert.equal(result.writes[1].data.data.action,'document');
 assert.deepEqual(result.record.body.careLinks.documents.instructions,{id:'new',revision:1});
 assert.equal(result.record.status,'active');
 assert.equal(result.record.body.dischargePreparation,undefined);
 assert.equal(result.common[0].text,'공통 안내 예시');
 assert.equal(result.materials.at(-1).text,'공통 안내 예시\n\n환자별 추가 안내');
 assert.equal(await d.locator('[name=instructions]').inputValue(),'ready');
 assert.equal(await d.locator('[name=note]').inputValue(),'보존할 퇴원 준비 메모');
 assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});
test('discharge document selection previews existing content and links without publishing',async t=>{
 const p=await setup(t);
 await p.evaluate(()=>ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'}));
 const card=p.locator('[data-discharge-resource=instructions]');
 await card.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');
 await card.locator('[aria-label="선택한 안내문 미리보기"]').getByText(/보존할 안내문/).waitFor();
 await card.getByRole('button',{name:'이 문서 연결',exact:true}).click();
 await card.getByText('작성됨 · 전달 미확인',{exact:true}).waitFor();
 const writes=await p.evaluate(()=>T.writes);
 assert.equal(writes.length,1);assert.equal(writes[0].data.data.materialId,'doc');
 assert.equal(writes[0].data.data.action,'document');
});
test('material read without approval may preview a saved document but cannot create or link',async t=>{
 const p=await setup(t);
 await p.evaluate(()=>{T.readonly=true;return ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'});});
 const card=p.locator('[data-discharge-resource=instructions]');
 await card.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');
 assert.match(await card.locator('[aria-label="선택한 안내문 미리보기"]').innerText(),/보존할 안내문/);
 assert.equal(await card.getByRole('button',{name:'퇴원 안내문 바로 작성'}).count(),0);
 assert.equal(await card.getByRole('button',{name:'이 문서 연결'}).count(),0);
 assert.equal(await p.evaluate(()=>T.writes.length),0);
});
test('ward editor without registration approval can still load and link existing approved documents',async t=>{
 const p=await setup(t);
 await p.evaluate(()=>{
  ClinicConnections.config({...ClinicConnections.adapter(),canApproveMaterials:()=>false});
  return ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'});
 });
 const card=p.locator('[data-discharge-resource=instructions]');
 await card.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');
 assert.equal(await card.getByRole('button',{name:'퇴원 안내문 바로 작성'}).count(),0);
 assert.equal(await card.getByRole('button',{name:'상세 양식으로 작성'}).count(),0);
 await card.getByRole('button',{name:'이 문서 연결',exact:true}).click();
 await card.getByText('작성됨 · 전달 미확인',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>T.writes.map(x=>x.data.data.action)),['document']);
});
test('existing document selection requires a fresh choice after a concurrent link or delivery change',async t=>{
 const p=await setup(t);
 await p.evaluate(()=>ClinicCareLinks.discharge({kind:'ward',id:'ward',patientId:'p'}));
 const card=p.locator('[data-discharge-resource=instructions]');
 await card.getByRole('combobox',{name:'퇴원 안내문 선택'}).selectOption('doc');
 await p.evaluate(()=>{
  T.record.revision++;
  T.record.body.careLinks.documents={instructions:{id:'other-doc',revision:1,deliveredRevision:1}};
 });
 await card.getByRole('button',{name:'이 문서 연결',exact:true}).click();
 await card.getByText(/연결 문서나 전달 상태가 바뀌었습니다/).waitFor();
 assert.equal(await p.evaluate(()=>T.writes.length),0);
 assert.deepEqual(await p.evaluate(()=>T.record.body.careLinks.documents.instructions),{id:'other-doc',revision:1,deliveredRevision:1});
});
