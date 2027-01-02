const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),H=require('../healthcheck-record.js');let browser;const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(()=>browser?.close());
const originalAction='목표: 기존 목표\n실천 방법: 기존 실천 방법\n관찰 항목: 기존 관찰 기준\n조기 상담 기준: 기존 조기 상담 기준';
for(const [width,reviewStatus] of [[320,'completed'],[1440,'incomplete']])test('compare only shows blank field and paragraph proposals without changing the reviewed record '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
 await start(p);
 await p.evaluate(async ({reviewStatus,originalAction})=>{
  const chart=stored.body.healthcheckChart;
  Object.assign(chart,{veterinarian:'시험 수의사',overview:'',summary:'기존 종합소견',questions:'',management:'[가상 항목]\n'+originalAction,
   followup:'재검 날짜: 2027-01-28\n예정 검사: 기존 지정 검사\n[가상 항목]\n목적: 기존 목적\n권고 시점: 4주 후\n조기 상담 기준: 기존 기준',reviewed:true,clinicalStatus:'complete'});
  chart.exams.physical='가상 소견';
  chart.managementIssues=[{id:'compared',title:'가상 항목',status:'followup',finding:'가상 소견',action:originalAction,meaning:'',timing:'4주 후',tests:'',
   links:['exam:physical'],confirmed:true,basis:HealthcheckRecord.managementBasis(chart)}];
  chart.managementReviewFields=[{id:'compared',fields:['tests']}];
  window.aiFixture={overview:'가상 새 요약',summary:chart.summary,management:'[가상 항목]\n실천 방법: 가상 새 방법',
   followup:'재검 날짜: 2027-02-28\n예정 검사: 가상 AI 검사\n[가상 항목]\n권고 시점: 2주 후',questions:'가상 내부 검토',source:'f'.repeat(64),
   review:{status:reviewStatus,notes:[],references:[]},managementDrafts:[
    {id:'compared',title:'가상 항목',links:['exam:physical'],fields:{meaning:{text:'가상 빈칸 제안',evidence:'가상 소견',source:'linked_summary'},
     timing:{text:'4주 후',evidence:'4주 후'}},fieldReasons:{tests:'insufficient_evidence',finding:'not_proposed',action:'excluded'}},
    {id:'',title:'가상 추가 항목',links:[],fields:{finding:{text:'가상 추가 소견',evidence:'가상 시험 근거'}}}
   ]};
  await view.openRecord('record-1');
 },{reviewStatus,originalAction});
 await go(p);
 const initial=await p.evaluate(()=>({record:structuredClone(stored),events:calls.filter(call=>call.url.endsWith('/events')).length}));
 await p.locator('.hc-ai-tools > summary').click();
 await p.getByRole('button',{name:'비교만 하기',exact:true}).click();
 const panel=p.locator('[data-ai-compare-only]');await panel.getByText('AI 초안 비교 결과',{exact:true}).waitFor();
 assert.equal(await panel.locator('[data-ai-proposed=overview]').textContent(),'가상 새 요약');
 assert.equal(await panel.locator('[data-ai-pick=overview]').isChecked(),false);
 assert.equal(await p.locator('[data-prose=overview]').inputValue(),'');
 assert.equal(await p.locator('[data-prose=questions]').inputValue(),'');
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 assert.equal(await p.locator('[data-action=save]').isDisabled(),true);
 assert.equal(await p.locator('[data-action=apply-ai],[data-management-ai-apply],[data-management-ai-add],[data-action=undo-ai]').count(),0);
 const card=p.locator('[data-management-card]');
 await card.locator(':scope > summary').click();
 await card.getByText(/AI 관리 항목 초안·근거/).click();
 await card.getByText('가상 빈칸 제안',{exact:true}).waitFor();
 assert.match(await card.locator('[data-management-ai-reason=insufficient_evidence]').innerText(),/예정 검사·진료 · 근거 부족/);
 assert.match(await card.locator('[data-management-ai-reason=not_proposed]').innerText(),/확인한 소견 · AI 미제안/);
 assert.match(await card.locator('[data-management-ai-reason=excluded]').innerText(),/집에서 실천할 일 · 검증 제외/);
 assert.match(await card.locator('[data-management-ai-reason=unchanged]').innerText(),/변경 없음/);
 assert.match(await card.getByText(/연결된 종합소견 근거/).innerText(),/가상 소견/);
 assert.equal(await card.locator('[data-management-field=meaning]').inputValue(),'');
 assert.equal(await card.locator('[data-management-field=action]').inputValue(),originalAction);
 assert.equal(await card.locator('[data-management-confirm]').isChecked(),true);
 assert.equal(await card.locator('[data-management-ai-missing]:visible').count(),1);
 await card.getByLabel('소견의 의미 비교 선택').check();
 for(const key of ['management','followup']){
  const comparison=panel.locator('[data-ai-comparison='+key+']');
  await comparison.locator('..').locator(':scope > summary').click();
  await comparison.getByLabel('이 문단 비교 선택').check();
 }
 assert.equal(await p.locator('[data-followup-date]').inputValue(),'2027-01-28');
 assert.equal(await p.locator('[data-followup-tests]').inputValue(),'기존 지정 검사');
 assert.match(await p.locator('[data-prose=followup]').inputValue(),/권고 시점: 4주 후/);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.url.endsWith('/healthcheck-summary')).length),1);
 assert.deepEqual(await p.evaluate(()=>({record:stored,events:calls.filter(call=>call.url.endsWith('/events')).length})),initial);
 await p.getByRole('button',{name:'비교 결과 닫기',exact:true}).click();
 assert.equal(await p.locator('[data-ai-compare-only],[data-management-ai-pick]').count(),0);
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 assert.equal(await p.locator('[data-action=save]').isDisabled(),true);
 if(reviewStatus==='completed'){
  await p.locator('.hc-ai-tools > summary').click();
  await p.locator('[data-action=ai]').click();
  await p.getByText('AI 초안 작성 완료 · 관리 항목 0개 빈칸 반영',{exact:false}).waitFor();
  assert.equal(await card.locator('[data-management-field=meaning]').inputValue(),'');
  assert.equal(await card.locator('[data-management-field=tests]').inputValue(),'');
 }
});


for(const width of [320,1440])test('compare only opens original evidence rows and shows contradictions without changing the record '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
 await start(p);
 await p.evaluate(async ()=>{
  const d=stored.body.healthcheckChart;
  Object.assign(d,{veterinarian:'시험 수의사',summary:'기존 소견',reviewed:true,clinicalStatus:'complete',
   followup:'재검 날짜: 2027-01-21\n예정 검사: 기존 공통 검사'});
  d.labs=[{id:'verified-pressure',group:'혈압',name:'SBP',value:'145',unit:'mmHg',reference:'80–150',source:'가상 원본 기기',date:d.date,confirmed:true}];
  d.managementIssues=[{id:'evidence-card',title:'가상 혈압',finding:'수치가 추가되지 않은 기존 소견',status:'care',confirmed:true,
   basis:HealthcheckRecord.managementBasis(d),links:[]}];
  window.aiFixture={summary:d.summary,overview:'',management:'',followup:d.followup,questions:'',source:'f'.repeat(64),
   review:{status:'completed',notes:[],references:[]},managementDrafts:[{id:'evidence-card',title:'가상 혈압',links:[],fields:{},
    fieldReasons:{finding:'conflicting_evidence',timing:'unchanged',tests:'insufficient_evidence'},missingLabIds:['verified-pressure','invalid-row'],
    conflicts:[{field:'finding',quotes:['입력한 원문은 서로 다릅니다.','검사에서 별도로 확인된 내용입니다.']}]}]};
  await view.openRecord('record-1');
 });
 await go(p);
 const initial=await p.evaluate(()=>({record:structuredClone(stored),events:calls.filter(call=>call.url.endsWith('/events')).length}));
 await p.locator('.hc-ai-tools > summary').click();
 await p.getByRole('button',{name:'비교만 하기',exact:true}).click();
 const card=p.locator('[data-management-card]'),result=p.locator('[data-ai-compare-only]');
 await result.getByText('AI 초안 비교 결과',{exact:true}).waitFor();
 await card.locator(':scope > summary').click();
 await card.getByText(/AI 관리 항목 초안·근거/).click();
 assert.match(await card.locator('[data-management-ai-reason=unchanged]').innerText(),/재검 시점·날짜 · 변경 없음/);
 assert.match(await card.locator('[data-management-ai-reason=conflicting_evidence]').innerText(),/수의사 확인 필요[\s\S]*입력한 원문은 서로 다릅니다[\s\S]*검사에서 별도로 확인된 내용/);
 const lab=card.locator('[data-management-lab-comparison]');
 assert.match(await lab.innerText(),/카드에 기록된 소견[\s\S]*원본 검사 행[\s\S]*SBP 145 mmHg[\s\S]*80–150[\s\S]*가상 원본 기기/);
 const bounds=await lab.boundingBox();
 assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
 assert.equal(await card.locator('[data-management-lab-source]').count(),1);
 await lab.getByRole('button',{name:'원본 검사 행 열기'}).click();
 const input=p.locator('[data-row="0"] [data-lab=value]');
 await input.waitFor();await p.waitForFunction(()=>document.activeElement?.matches('[data-row="0"] [data-lab=value]'));
 assert.equal(await input.inputValue(),'145');
 await go(p);
 await result.getByText('AI 초안 비교 결과',{exact:true}).waitFor();
 assert.equal(await card.locator('[data-management-field=finding]').inputValue(),'수치가 추가되지 않은 기존 소견');
 assert.equal(await card.locator('[data-management-field=tests]').inputValue(),'');
 assert.equal(await p.locator('[data-followup-tests]').inputValue(),'기존 공통 검사');
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 assert.equal(await card.locator('[data-management-confirm]').isChecked(),true);
 assert.equal(await p.locator('[data-action=apply-ai],[data-management-ai-apply]').count(),0);
 assert.equal(await p.evaluate(()=>calls.find(call=>call.url.endsWith('/healthcheck-summary')).b.compareManagementEvidence),true);
 assert.deepEqual(await p.evaluate(()=>({record:stored,events:calls.filter(call=>call.url.endsWith('/events')).length})),initial);
});

for(const width of [390,1440])test('management AI fills only supported blanks, preserves written fields and applies selected changes '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 await start(p);
 await p.evaluate(async originalAction=>{
  const d=stored.body.healthcheckChart;
  d.veterinarian='가상 수의사';d.summary='직접 작성한 종합소견';d.overview='직접 작성한 요약';
  d.management='직접 작성한 공통계획';d.followup='재검 날짜: 2027-01-11\n예정 검사: 기존 지정 검사';
  d.exams.physical='가상 기록에서 확인한 소견';d.reviewed=true;d.clinicalStatus='complete';
  d.managementIssues=[{id:'management-one',title:'가상 관리',status:'care',finding:'직접 작성한 소견',action:originalAction,meaning:'',timing:'',tests:'',
   links:['exam:physical'],confirmed:true,basis:HealthcheckRecord.managementBasis(d)}];
  window.aiFixture={overview:'AI 요약',summary:'AI 소견',management:'AI 공통계획',followup:'AI 재검',questions:'',
   review:{status:'completed',notes:[],references:[]},source:'b'.repeat(64),
   managementDrafts:[{id:'management-one',title:'가상 관리',links:['exam:physical'],fields:{
    finding:{text:'가상 기록에서 확인한 소견',evidence:'가상 기록에서 확인한 소견'},
    meaning:{text:'가상 제안 해석',evidence:'가상 기록에서 확인한 소견'},
    action:{text:'기록에서 확인한 가상 관리',evidence:'기록에서 확인한 가상 관리'}
   }}]};
  await view.openRecord('record-1');
 },originalAction);
 await go(p);
 const tool=p.locator('.hc-ai-tools');if(await tool.getAttribute('open')===null)await tool.locator(':scope>summary').click();
 await p.locator('[data-action=ai]').click();
 await p.getByText('AI 초안 작성 완료 · 관리 항목 1개 빈칸 반영',{exact:false}).waitFor();
 const card=p.locator('[data-management-card]'),field=key=>card.locator('[data-management-field="'+key+'"]');
 assert.equal(await field('meaning').inputValue(),'가상 제안 해석');
 assert.equal(await field('finding').inputValue(),'직접 작성한 소견');
 assert.equal(await field('action').inputValue(),originalAction);
 assert.equal(await field('timing').inputValue(),'');
 assert.equal(await field('tests').inputValue(),'');
 assert.equal(await card.getByText('수의사 확인 필요',{exact:true}).count(),2);
 assert.equal(await field('status').inputValue(),'care');
 assert.equal(await card.locator('[data-management-confirm]').isChecked(),false);
 assert.equal(await p.locator('[data-review]').isChecked(),false);
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),'직접 작성한 종합소견');
 assert.equal(await p.locator('[data-followup-date]').inputValue(),'2027-01-11');
 assert.equal(await p.locator('[data-followup-tests]').inputValue(),'기존 지정 검사');
 assert.equal(await p.evaluate(()=>calls.find(x=>x.url.endsWith('/healthcheck-summary')).b.includeManagementDrafts),true);
 await card.getByText(/AI 관리 항목 초안·근거/).click();
 assert.equal(await card.locator('[data-management-ai-pick=finding]').isChecked(),false);
 await card.locator('[data-management-ai-pick=action]').check();
 await card.locator('[data-management-ai-apply]').click();
 const updatedAction=originalAction.replace('실천 방법: 기존 실천 방법','실천 방법: 기록에서 확인한 가상 관리');
 assert.equal(await field('action').inputValue(),updatedAction);
 assert.equal(await field('finding').inputValue(),'직접 작성한 소견');
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(expected=>stored.body.healthcheckChart.managementIssues[0].action===expected,updatedAction);
 const saved=await p.evaluate(()=>stored.body.healthcheckChart);
 assert.equal(saved.exams.physical,'가상 기록에서 확인한 소견');
 assert.equal(saved.managementIssues[0].status,'care');
 assert.equal(saved.managementIssues[0].confirmed,false);
 assert.equal(saved.reviewed,false);
 assert.deepEqual(saved.managementReviewFields,[{id:'management-one',fields:['timing','tests']}]);
 const fresh=await setup(width);
 t.after(async()=>{assert.deepEqual(fresh.errors,[]);await fresh.p.close();});
 const record=await p.evaluate(()=>structuredClone(stored));
 await fresh.p.evaluate(async record=>{window.stored=record;await view.openRecord('record-1');},record);
 await go(fresh.p);
 const reopened=fresh.p.locator('[data-management-card]'),reminders=reopened.locator('[data-management-ai-missing]:visible');
 assert.equal(await reminders.count(),2);
 assert.equal(await reopened.locator('[data-management-field=meaning]').inputValue(),'가상 제안 해석');
 assert.equal(await reopened.locator('[data-management-field=status]').inputValue(),'care');
 assert.equal(await fresh.p.locator('[data-review]').isChecked(),false);
 await reopened.locator('[data-management-field=timing]').fill('직접 확인한 가상 재검 안내');
 assert.equal(await reminders.count(),1);
 await fresh.p.locator('[data-action=save]').click();
 await fresh.p.waitForFunction(()=>stored.body.healthcheckChart.managementReviewFields[0].fields.length===1);
 assert.deepEqual(await fresh.p.evaluate(()=>stored.body.healthcheckChart.managementReviewFields),[{id:'management-one',fields:['tests']}]);
});

for(const width of [320,1440])test('selecting AI plan paragraphs and card parts preserves original care guidance and latest schedule '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
 const management='[첫째]\n목표: 원래 목표\n실천 방법: 원래 방법\n관찰 항목: 원래 관찰\n\n[둘째]\n실천 방법: 별도 방법\n\n[기존만]\n조기 상담 기준: 다른 기준';
 const note='[첫째]\n목적: 원래 재검 목적\n권고 시점: 4주 후\n조기 상담 기준: 원래 상담 기준\n\n[둘째]\n권고 시점: 8주 후';
 const tests='예정 검사·진료: 기존 검사\n조건부 진료 안내: 기존 진료 조건';
 await start(p);
 await p.evaluate(async ({management,note,tests,originalAction})=>{
  const d=stored.body.healthcheckChart;
  Object.assign(d,{veterinarian:'시험 수의사',summary:'기존 소견',management,followup:'재검 날짜: 2027-01-11\n예정 검사: 원래 공통 검사\n'+note,reviewed:true,clinicalStatus:'complete'});
  d.exams.physical='가상 근거';
  d.managementIssues=['첫째','둘째','기존만'].map((title,index)=>({id:'item-'+index,title,action:originalAction,tests,finding:'가상 소견',timing:'6주 후',status:'care',links:['exam:physical'],confirmed:true,basis:HealthcheckRecord.managementBasis(d)}));
  window.aiFixture={overview:d.overview,summary:d.summary,management:'[첫째]\n목표: AI 목표\n실천 방법: 새 방법\n관찰 항목: AI 관찰\n\n[둘째]\n실천 방법: 다른 제안',
   followup:'재검 날짜: 2027-02-10\n예정 검사: AI 공통 검사\n[첫째]\n목적: AI 재검 목적\n권고 시점: 2주 후\n조기 상담 기준: AI 상담 기준\n\n[둘째]\n권고 시점: 3주 후',questions:d.questions,
   source:'c'.repeat(64),review:{status:'completed',notes:[],references:[]},managementDrafts:[{id:'item-2',title:'기존만',links:['exam:physical'],fields:{
    action:{text:'실천 방법: 새 실천 방법\n관찰 항목: AI 관찰 기준',evidence:'가상 근거'},tests:{text:'새 검사',evidence:'가상 근거'}
   }}]};
  await view.openRecord('record-1');
 },{management,note,tests,originalAction});
 await go(p);
 const tool=p.locator('.hc-ai-tools');if(await tool.getAttribute('open')===null)await tool.locator(':scope > summary').click();
 await p.locator('[data-action=ai]').click();
 await p.getByText('AI 초안 작성 완료 · 관리 항목 0개 빈칸 반영',{exact:false}).waitFor();
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 const cards=p.locator('[data-management-card]'),card=cards.nth(2);
 await card.locator(':scope > summary').click();
 await card.getByText(/AI 관리 항목 초안·근거/).click();
 assert.deepEqual(await card.locator('.hc-ai-compare p').allTextContents(),['기존 실천 방법','새 실천 방법','기존 검사','새 검사']);
 await card.locator('[data-management-ai-pick=action]').check();
 await card.locator('[data-management-ai-pick=tests]').check();
 await card.locator('[data-management-ai-apply]').click();
 const expectedAction=originalAction.replace('실천 방법: 기존 실천 방법','실천 방법: 새 실천 방법');
 assert.equal(await card.locator('[data-management-field=action]').inputValue(),expectedAction);
 assert.equal(await card.locator('[data-management-field=tests]').inputValue(),tests.replace('기존 검사','새 검사'));
 assert.equal(await cards.nth(1).locator('[data-management-confirm]').isChecked(),true);
 for(const key of ['management','followup']){
  const field=p.locator('.hc-proposal .hc-ai-item').filter({has:p.locator('[data-ai-comparison='+key+']')});
  await field.locator(':scope > summary').click();
  assert.equal(await field.locator('[data-ai-pick="'+key+'"]').count(),0);
  await field.locator('[data-ai-pick="'+key+':0"]').check();
  assert.equal(await field.locator('[data-ai-pick="'+key+':1"]').isChecked(),false);
 }
 await p.locator('[data-followup-date]').fill('2027-03-25');
 await p.locator('[data-followup-tests]').fill('최신 공통 검사');
 assert.equal(await p.locator('[data-ai-pick="followup:0"]').isChecked(),true);
 await p.locator('[data-action=apply-ai]').click();
 const expectedManagement=management.replace('실천 방법: 원래 방법','실천 방법: 새 방법');
 const expectedNote=note.replace('권고 시점: 4주 후','권고 시점: 2주 후');
 assert.equal(await p.locator('[data-prose=management]').inputValue(),expectedManagement);
 assert.equal(await p.locator('[data-prose=followup]').inputValue(),expectedNote);
 assert.equal(await p.locator('[data-followup-date]').inputValue(),'2027-03-25');
 assert.equal(await p.locator('[data-followup-tests]').inputValue(),'최신 공통 검사');
 assert.equal(await cards.nth(0).locator('[data-management-confirm]').isChecked(),false);
 assert.equal(await cards.nth(1).locator('[data-management-confirm]').isChecked(),true);
 assert.equal(await p.locator('[data-review]').isChecked(),false);
 assert.match(await p.locator('[data-completion-check]').innerText(),/최종 검토 확인/);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(value=>stored.body.healthcheckChart.management===value,expectedManagement);
 const record=await p.evaluate(()=>structuredClone(stored));
 assert.deepEqual(H.managementConfirmed(record.body.healthcheckChart).map(issue=>issue.title),['둘째']);
 const fresh=await setup(width);t.after(async()=>{await fresh.p.close();assert.deepEqual(fresh.errors,[]);});
 await fresh.p.evaluate(async record=>{window.stored=record;await view.openRecord('record-1');},record);
 await go(fresh.p);
 assert.equal(await fresh.p.locator('[data-prose=management]').inputValue(),expectedManagement);
 assert.equal(await fresh.p.locator('[data-prose=followup]').inputValue(),expectedNote);
 assert.equal(await fresh.p.locator('[data-followup-date]').inputValue(),'2027-03-25');
 assert.equal(await fresh.p.locator('[data-followup-tests]').inputValue(),'최신 공통 검사');
 assert.equal(await fresh.p.locator('[data-management-card]').nth(2).locator('[data-management-field=action]').inputValue(),expectedAction);
 assert.equal(await fresh.p.locator('[data-review]').isChecked(),false);
});

test('a marker-only AI response is saved without invalidating an existing review',async t=>{
 const {p,errors}=await setup();t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 await start(p);
 await p.evaluate(async()=>{
  const d=stored.body.healthcheckChart;
  d.veterinarian='가상 수의사';d.summary='기존 소견';d.exams.physical='가상 기록';d.reviewed=true;d.clinicalStatus='complete';
  d.managementIssues=[{id:'reviewed-card',title:'가상 관리',status:'care',finding:'가상 기록',meaning:'',action:'',timing:'',tests:'',
   links:['exam:physical'],confirmed:true,basis:HealthcheckRecord.managementBasis(d)}];
  window.aiFixture={overview:d.overview,summary:d.summary,management:d.management,followup:d.followup,questions:d.questions,
   review:{status:'completed',notes:[],references:[]},source:'d'.repeat(64),managementDrafts:[{id:'reviewed-card',title:'가상 관리',links:['exam:physical'],fields:{}}]};
  await view.openRecord('record-1');
 });
 await go(p);
 const tool=p.locator('.hc-ai-tools');if(await tool.getAttribute('open')===null)await tool.locator(':scope>summary').click();
 await p.locator('[data-action=ai]').click();
 await p.getByText('AI 초안 작성 완료 · 관리 항목 0개 빈칸 반영',{exact:false}).waitFor();
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.managementReviewFields?.length===1);
 const saved=await p.evaluate(()=>stored.body.healthcheckChart);
 assert.equal(saved.reviewed,true);
 assert.equal(saved.clinicalStatus,'complete');
 assert.equal(saved.managementIssues[0].confirmed,true);
 assert.deepEqual(saved.managementReviewFields,[{id:'reviewed-card',fields:['meaning','action','timing','tests']}]);
 assert.doesNotMatch(H.reportHTML(saved,{name:'가상 환자',species:'dog'},[]),/수의사 확인 필요/);
});

for(const width of [320,1440])test('management AI compares only the recommended timing '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 const unchanged='목적: 가상 추적 관찰\n권고 시점: 추후 결정\n조기 상담 기준: 기존 가상 안내';
 const existing='목적: 기존 추적 관찰\n권고 시점： 4주 후\n조기 상담 기준: 기존 가상 조건\n기존 추가 안내';
 const ambiguous='목적: 기존 목적\n권고 시점: 2주 후\n권고 시점: 4주 후\n조기 상담 기준: 기존 가상 조건';
 await start(p);
 await p.evaluate(async ({unchanged,existing,ambiguous})=>{
  const d=stored.body.healthcheckChart;
  d.veterinarian='가상 수의사';d.exams.physical='가상 기록';d.reviewed=true;d.clinicalStatus='complete';
  d.managementIssues=[unchanged,unchanged,existing,ambiguous].map((timing,index)=>({
   id:'timing-'+index,title:'가상 관리 '+index,status:'followup',timing,finding:'가상 기록',
   links:['exam:physical'],confirmed:true,basis:HealthcheckRecord.managementBasis(d)
  }));
  window.aiFixture={overview:d.overview,summary:d.summary,management:d.management,followup:d.followup,questions:d.questions,
   review:{status:'completed',notes:[],references:[]},source:'d'.repeat(64),managementDrafts:d.managementIssues.map((issue,index)=>({
    id:issue.id,title:issue.title,links:issue.links,fields:{timing:{
     text:index<2?'추후 결정':'목적: AI 목적\n권고 시점: 2주 후\n조기 상담 기준: AI 조건',evidence:'가상 기록'
    }}
   }))};
  await view.openRecord('record-1');
 },{unchanged,existing,ambiguous});
 await go(p);
 const tool=p.locator('.hc-ai-tools');if(await tool.getAttribute('open')===null)await tool.locator(':scope>summary').click();
 await p.locator('[data-action=ai]').click();
 await p.getByText('AI 초안 작성 완료 · 관리 항목 0개 빈칸 반영',{exact:false}).waitFor();
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 const cards=p.locator('[data-management-card]');
 for(const index of [0,1,2,3]){
  const card=cards.nth(index);
  if(await card.getAttribute('open')===null)await card.locator(':scope>summary').click();
  await card.getByText(/AI 관리 항목 초안·근거/).click();
 }
 assert.equal(await p.getByText('기존과 같음 · 추후 결정',{exact:true}).count(),2);
 assert.equal(await cards.nth(3).getByText(/선택에서 제외했습니다/).isVisible(),true);
 assert.equal(await p.locator('[data-management-ai-pick=timing]').count(),1);
 const changed=cards.nth(2),comparison=changed.locator('.hc-ai-compare');
 assert.deepEqual(await comparison.locator('p').allTextContents(),['4주 후','2주 후']);
 assert.equal(await changed.locator('[data-management-field=timing]').inputValue(),existing);
 await changed.getByLabel('권고 시점만 반영').check();
 await changed.locator('[data-management-ai-apply]').click();
 const expected=[unchanged,unchanged,existing.replace('4주 후','2주 후'),ambiguous];
 for(const [index,timing] of expected.entries())assert.equal(await cards.nth(index).locator('[data-management-field=timing]').inputValue(),timing);
 assert.equal(await p.locator('[data-review]').isChecked(),false);
 assert.equal(await cards.nth(0).locator('[data-management-confirm]').isChecked(),true);
 assert.equal(await cards.nth(2).locator('[data-management-confirm]').isChecked(),false);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(expected=>expected.every((timing,index)=>stored.body.healthcheckChart.managementIssues[index].timing===timing),expected);
});

test('concurrent reminder updates merge without keeping a marker on a filled or removed field',()=>{
 const base={...H.blank(),managementIssues:[{id:'first',title:'가상 관리 첫째',timing:'',tests:''},{id:'second',title:'가상 관리 둘째',timing:''}],
  managementReviewFields:[{id:'first',fields:['timing']},{id:'second',fields:['timing']}]};
 const mine=structuredClone(base),latest=structuredClone(base);
 mine.managementReviewFields[0].fields.push('tests');
 latest.managementIssues[0].timing='최신 가상 일정';latest.managementIssues.pop();
 const merged=H.mergeHealthcheck(base,mine,latest);
 assert.equal(merged.conflicts.length,0);
 assert.equal(merged.chart.managementIssues[0].timing,'최신 가상 일정');
 assert.deepEqual(merged.chart.managementReviewFields,[{id:'first',fields:['tests']}]);
});
const go=async p=>{if(await p.locator('[data-step=summary]').isVisible())await p.locator('[data-step=summary]').click();else await p.locator('[data-compact-nav]').selectOption('summary');};
async function generate(p){const tool=p.locator('.hc-ai-tools');if(await tool.getAttribute('open')===null)await tool.locator(':scope>summary').click();await p.locator('[data-action=ai]').click();await p.locator('.hc-ai-applied-panel').waitFor();}
async function fixture(t,width=1440,status='completed'){const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});await start(p);await p.evaluate(async status=>{const d=stored.body.healthcheckChart;d.veterinarian='가상 수의사';d.overview='기존 요약';d.summary='[유지]\n동일 문장.\n[변경]\n기존 소견.';d.management='기존 관리';d.followup='재검 날짜: 2026-12-15\n예정 검사: 기존 지정 검사\n기존 재검 안내';d.questions='기존 검토';d.exams.physical='가상 관찰';d.labs=[HealthcheckRecord.row({name:'CREA',value:'2.4',unit:'직접 단위',reference:'직접 참고범위',confirmed:true})];d.managementIssues=[{id:'confirmed',title:'가상 관리',status:'followup',confirmed:true,basis:HealthcheckRecord.managementBasis(d)}];window.original=structuredClone(d);window.aiFixture={overview:'새 요약',summary:'[유지]\n동일 문장.\n[변경]\n새 소견.',management:'새 관리',followup:'새 재검 안내',questions:'의료진 확인 항목',source:'b'.repeat(64),review:{status,notes:[{field:'questions',note:'의료진 확인 항목',evidenceQuote:''}],completedChecks:[{field:'summary',note:'가상 대조 메모',evidenceQuote:''}],references:[]}};await view.openRecord('record-1');},status);await go(p);return p;}
for(const [width,reason,label] of [
 [390,'evidence_mismatch','AI 인용과 검사 근거 불일치'],
 [1440,'ai_request_failed','AI 요청 실패'],
 [390,'ai_timeout','AI 응답 시간 초과'],
 [1440,'output_limit','AI 응답 작성 한도 초과'],
 [390,'invalid_response','AI 대조 응답 검증 실패'],
])test('structured review failure explains '+reason+' and requires manual comparison '+width,async t=>{
 const p=await fixture(t,width,'incomplete');
 await p.evaluate(reason=>{
  aiFixture.managementDrafts=[];
  Object.assign(aiFixture.review,{failureReason:reason,elapsedMs:123700});
 },reason);
 const tool=p.locator('.hc-ai-tools');
 if(await tool.getAttribute('open')===null)await tool.locator(':scope>summary').click();
 await p.locator('[data-action=ai]').click();
 const review=p.locator('.hc-proposal .hc-ai-review');
 await review.waitFor();
 assert.equal(await review.locator(':scope>strong').innerText(),'AI 근거 대조 미완료 · '+label+' · 124초');
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),await p.evaluate(()=>original.summary));
 assert.equal(await p.locator('[data-prose=management]').inputValue(),'기존 관리');
 const manage=p.locator('[data-ai-pick="management:0"]');
 const manageComparison=p.locator('.hc-ai-item').filter({has:manage});
 await manageComparison.locator(':scope>summary').click();await manage.check();
 await p.locator('[data-action=apply-ai]').click();
 assert.equal(await p.locator('[data-prose=management]').inputValue(),'기존 관리');
 assert.match(await p.locator('[data-hc-status]').innerText(),/미완료/);
 await review.locator('[data-ai-manual-review]').check();
 await p.locator('[data-action=apply-ai]').click();
 assert.equal(await p.locator('[data-prose=management]').inputValue(),'기존 관리\n\n새 관리');
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),await p.evaluate(()=>original.summary));
 assert.equal(await p.locator('[data-review]').isChecked(),false);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.management==='기존 관리\n\n새 관리');
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.labs),await p.evaluate(()=>original.labs));
 assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.reviewed),false);
});
for(const width of [390,1440])for(const status of ['completed','incomplete'])test('automatic findings and selected plans, non-final review, saved labs and edit-safe undo '+width+' '+status,async t=>{const p=await fixture(t,width,status);await generate(p);assert.equal(await p.locator('[data-action=apply-ai]').count(),1);assert.equal(await p.locator('[data-ai-manual-review]').count(),status==='incomplete'?1:0);assert.equal(await p.locator('[data-prose=overview]').inputValue(),'새 요약');assert.match(await p.locator('[data-prose=summary]').inputValue(),/새 소견/);assert.equal(await p.locator('[data-prose=management]').inputValue(),'기존 관리');assert.equal(await p.locator('[data-prose=questions]').inputValue(),'의료진 확인 항목');assert.equal(await p.locator('[data-followup-date]').inputValue(),'2026-12-15');assert.equal(await p.locator('[data-followup-tests]').inputValue(),'기존 지정 검사');assert.equal(await p.locator('[data-review]').isChecked(),false);if(status==='incomplete')assert.match(await p.locator('[data-hc-status]').innerText(),/미완료/);assert.equal(await p.locator('.hc-ai-applied-comparison').getAttribute('open'),null);
await p.locator('.hc-ai-applied-comparison>summary').click();const item=p.locator('.hc-ai-applied-comparison .hc-ai-item').filter({hasText:'종합소견'});await item.locator(':scope>summary').click();assert.equal(await item.locator('input').count(),0);assert.equal(await item.getAttribute('open'),'');assert.equal(await item.locator('.hc-ai-problem').last().getAttribute('open'),null);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:path.resolve(__dirname,'../../hc-auto-'+status+'-'+width+'.png')});
await p.locator('[data-action=save]').click();const chart=await p.evaluate(()=>stored.body.healthcheckChart);assert.deepEqual(chart.labs,await p.evaluate(()=>original.labs));assert.deepEqual(chart.managementIssues.map(({basis,...issue})=>issue),await p.evaluate(()=>original.managementIssues.map(({basis,...issue})=>issue)));assert.equal(H.managementConfirmed(chart).length,1);assert.equal(chart.reviewed,false);assert.doesNotMatch(H.reportHTML(chart,{name:'가상 환자',species:'cat'},[]),/의료진 확인 항목|가상 대조 메모/);
await p.locator('[data-prose=management]').fill('반영 후 직접 고친 관리');await p.locator('[data-action=undo-ai]').click();assert.equal(await p.locator('[data-prose=management]').inputValue(),'반영 후 직접 고친 관리');assert.equal(await p.locator('[data-prose=overview]').inputValue(),'기존 요약');assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);assert.match(await p.locator('[data-hc-status]').innerText(),/직접 수정/);
const manual=p.locator('.hc-ai-item').filter({has:p.locator('[data-ai-pick=summary]')});const checked=await p.locator('[data-ai-pick=summary]').isChecked();await manual.locator(':scope>summary strong').click();assert.equal(await manual.getAttribute('open'),'');assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),checked);await p.locator('[data-ai-pick=summary]').check();assert.equal(await manual.getAttribute('open'),'');await manual.locator(':scope>summary').click();assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),true);
});
test('sentence alignment leaves unchanged middle unmarked and escapes additions',()=>{const diff=H.proseDiff('첫 설명입니다.\n변경하지 않은 중간 문장입니다.\n마지막 설명입니다.','새 첫 설명입니다.\n변경하지 않은 중간 문장입니다.\n새 마지막 설명입니다.');assert.doesNotMatch(diff,/<mark>[^<]*변경하지 않은/);assert.match(diff,/변경하지 않은 중간 문장입니다/);assert.match(H.proseDiff('앞 🐈 뒤','앞 🐕 뒤'),/<mark>🐕<\/mark>/);assert.doesNotMatch(H.proseDiff('','<img onerror=x>'),/<img/);assert.match(H.proseDiff('첫째.\n삭제 문장.\n끝.','첫째.\n끝.'),/〔삭제〕/);});
test('invalid AI response preserves whole current draft and previous undo',async t=>{const p=await fixture(t);await generate(p);await p.evaluate(()=>{delete aiFixture.summary;});p.once('dialog',dialog=>dialog.accept());await p.locator('.hc-ai-tools>summary').click();await p.locator('[data-action=ai]').click();await p.waitForFunction(()=>document.querySelector('[data-hc-status]').textContent.includes('형식'));assert.match(await p.locator('[data-prose=summary]').inputValue(),/새 소견/);await p.locator('[data-action=undo-ai]').click();assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);});
test('automatic snapshot survives save and reopening same record in current window',async t=>{
 const p=await fixture(t);await generate(p);await p.locator('[data-action=save]').click();
 await p.evaluate(()=>{window.reopening=view.openRecord('record-1');});
 await p.locator('[data-move=save]').click();await p.evaluate(()=>reopening);
 await go(p);assert.equal(await p.locator('.hc-ai-applied-panel').count(),1);
 await p.locator('[data-action=undo-ai]').click();assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);
});
for(const reason of ['permission','evidence'])test('late response cannot overwrite when '+reason+' changes',async t=>{const p=await fixture(t);await p.evaluate(()=>aiHold=true);await p.locator('.hc-ai-tools>summary').click();await p.locator('[data-action=ai]').click();await p.waitForFunction(()=>typeof releaseAI==='function');await p.evaluate(reason=>{if(reason==='permission')editable=false;else{document.querySelector('[data-step=exams]').click();const weight=document.querySelector('[data-field=weight]');weight.value='7';weight.dispatchEvent(new Event('input',{bubbles:true}));}releaseAI();},reason);await p.waitForFunction(()=>!document.querySelector('.hc-progress'));await go(p);assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);assert.equal(await p.locator('.hc-ai-applied-panel').count(),0);});
