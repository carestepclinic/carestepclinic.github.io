const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),H=require('../healthcheck-record.js');let browser;const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(()=>browser?.close());
for(const width of [390,1440])test('management AI fills only supported blanks, preserves written fields and applies selected changes '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 await start(p);
 await p.evaluate(async()=>{
  const d=stored.body.healthcheckChart;
  d.veterinarian='가상 수의사';d.summary='직접 작성한 종합소견';d.overview='직접 작성한 요약';
  d.management='직접 작성한 공통계획';d.followup='재검 날짜: 2027-01-11\n예정 검사: 기존 지정 검사';
  d.exams.physical='가상 기록에서 확인한 소견';d.reviewed=true;d.clinicalStatus='complete';
  d.managementIssues=[{id:'management-one',title:'가상 관리',status:'care',finding:'직접 작성한 소견',action:'직접 작성한 관리',meaning:'',timing:'',tests:'',
   links:['exam:physical'],confirmed:true,basis:HealthcheckRecord.managementBasis(d)}];
  window.aiFixture={overview:'AI 요약',summary:'AI 소견',management:'AI 공통계획',followup:'AI 재검',questions:'',
   review:{status:'completed',notes:[],references:[]},source:'b'.repeat(64),
   managementDrafts:[{id:'management-one',title:'가상 관리',links:['exam:physical'],fields:{
    finding:{text:'가상 기록에서 확인한 소견',evidence:'가상 기록에서 확인한 소견'},
    meaning:{text:'가상 제안 해석',evidence:'가상 기록에서 확인한 소견'},
    action:{text:'기록에서 확인한 가상 관리',evidence:'기록에서 확인한 가상 관리'}
   }}]};
  await view.openRecord('record-1');
 });
 await go(p);
 const tool=p.locator('.hc-ai-tools');if(await tool.getAttribute('open')===null)await tool.locator(':scope>summary').click();
 await p.locator('[data-action=ai]').click();
 await p.getByText('AI 초안 작성 완료 · 관리 항목 1개 빈칸 반영',{exact:false}).waitFor();
 const card=p.locator('[data-management-card]'),field=key=>card.locator('[data-management-field="'+key+'"]');
 assert.equal(await field('meaning').inputValue(),'가상 제안 해석');
 assert.equal(await field('finding').inputValue(),'직접 작성한 소견');
 assert.equal(await field('action').inputValue(),'직접 작성한 관리');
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
 assert.equal(await field('action').inputValue(),'기록에서 확인한 가상 관리');
 assert.equal(await field('finding').inputValue(),'직접 작성한 소견');
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues[0].action==='기록에서 확인한 가상 관리');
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
 const manage=p.locator('[data-ai-pick=management]');
 const manageComparison=p.locator('.hc-ai-item').filter({has:manage});
 await manageComparison.locator(':scope>summary').click();await manage.check();
 await p.locator('[data-action=apply-ai]').click();
 assert.equal(await p.locator('[data-prose=management]').inputValue(),'기존 관리');
 assert.match(await p.locator('[data-hc-status]').innerText(),/미완료/);
 await review.locator('[data-ai-manual-review]').check();
 await p.locator('[data-action=apply-ai]').click();
 assert.equal(await p.locator('[data-prose=management]').inputValue(),'새 관리');
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),await p.evaluate(()=>original.summary));
 assert.equal(await p.locator('[data-review]').isChecked(),false);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.management==='새 관리');
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.labs),await p.evaluate(()=>original.labs));
 assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.reviewed),false);
});
for(const width of [390,1440])for(const status of ['completed','incomplete'])test('automatic all-field draft, non-final review, saved labs and edit-safe undo '+width+' '+status,async t=>{const p=await fixture(t,width,status);await generate(p);assert.equal(await p.locator('[data-action=apply-ai]').count(),0);assert.equal(await p.locator('[data-ai-manual-review]').count(),0);assert.equal(await p.locator('[data-prose=overview]').inputValue(),'새 요약');assert.match(await p.locator('[data-prose=summary]').inputValue(),/새 소견/);assert.equal(await p.locator('[data-prose=management]').inputValue(),'새 관리');assert.equal(await p.locator('[data-prose=questions]').inputValue(),'의료진 확인 항목');assert.equal(await p.locator('[data-followup-date]').inputValue(),'2026-12-15');assert.equal(await p.locator('[data-followup-tests]').inputValue(),'기존 지정 검사');assert.equal(await p.locator('[data-review]').isChecked(),false);if(status==='incomplete')assert.match(await p.locator('[data-hc-status]').innerText(),/미완료/);assert.equal(await p.locator('.hc-ai-applied-comparison').getAttribute('open'),null);
await p.locator('.hc-ai-applied-comparison>summary').click();const item=p.locator('.hc-ai-applied-comparison .hc-ai-item').filter({hasText:'종합소견'});await item.locator(':scope>summary').click();assert.equal(await item.locator('input').count(),0);assert.equal(await item.getAttribute('open'),'');assert.equal(await item.locator('.hc-ai-problem').last().getAttribute('open'),null);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:path.resolve(__dirname,'../../hc-auto-'+status+'-'+width+'.png')});
await p.locator('[data-action=save]').click();const chart=await p.evaluate(()=>stored.body.healthcheckChart);assert.deepEqual(chart.labs,await p.evaluate(()=>original.labs));assert.deepEqual(chart.managementIssues,await p.evaluate(()=>original.managementIssues));assert.equal(H.managementConfirmed(chart).length,0);assert.equal(chart.reviewed,false);assert.doesNotMatch(H.reportHTML(chart,{name:'가상 환자',species:'cat'},[]),/의료진 확인 항목|가상 대조 메모/);
await p.locator('[data-prose=management]').fill('반영 후 직접 고친 관리');await p.locator('[data-action=undo-ai]').click();assert.equal(await p.locator('[data-prose=management]').inputValue(),'반영 후 직접 고친 관리');assert.equal(await p.locator('[data-prose=overview]').inputValue(),'기존 요약');assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);assert.match(await p.locator('[data-hc-status]').innerText(),/직접 수정/);
const manual=p.locator('.hc-ai-item').filter({has:p.locator('[data-ai-pick=summary]')});const checked=await p.locator('[data-ai-pick=summary]').isChecked();await manual.locator(':scope>summary strong').click();assert.equal(await manual.getAttribute('open'),'');assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),checked);await p.locator('[data-ai-pick=summary]').check();assert.equal(await manual.getAttribute('open'),'');await manual.locator(':scope>summary').click();assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),true);
});
test('sentence alignment leaves unchanged middle unmarked and escapes additions',()=>{const diff=H.proseDiff('첫 설명입니다.\n변경하지 않은 중간 문장입니다.\n마지막 설명입니다.','새 첫 설명입니다.\n변경하지 않은 중간 문장입니다.\n새 마지막 설명입니다.');assert.doesNotMatch(diff,/<mark>[^<]*변경하지 않은/);assert.match(diff,/변경하지 않은 중간 문장입니다/);assert.match(H.proseDiff('앞 🐈 뒤','앞 🐕 뒤'),/<mark>🐕<\/mark>/);assert.doesNotMatch(H.proseDiff('','<img onerror=x>'),/<img/);assert.match(H.proseDiff('첫째.\n삭제 문장.\n끝.','첫째.\n끝.'),/〔삭제〕/);});
test('invalid AI response preserves whole current draft and previous undo',async t=>{const p=await fixture(t);await generate(p);await p.evaluate(()=>{delete aiFixture.summary;});await p.locator('.hc-ai-tools>summary').click();await p.locator('[data-action=ai]').click();await p.waitForFunction(()=>document.querySelector('[data-hc-status]').textContent.includes('형식'));assert.match(await p.locator('[data-prose=summary]').inputValue(),/새 소견/);await p.locator('[data-action=undo-ai]').click();assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);});
test('automatic snapshot survives save and reopening same record in current window',async t=>{const p=await fixture(t);await generate(p);await p.locator('[data-action=save]').click();await p.evaluate(()=>view.openRecord('record-1'));await go(p);assert.equal(await p.locator('.hc-ai-applied-panel').count(),1);await p.locator('[data-action=undo-ai]').click();assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);});
for(const reason of ['permission','evidence'])test('late response cannot overwrite when '+reason+' changes',async t=>{const p=await fixture(t);await p.evaluate(()=>aiHold=true);await p.locator('.hc-ai-tools>summary').click();await p.locator('[data-action=ai]').click();await p.waitForFunction(()=>typeof releaseAI==='function');await p.evaluate(reason=>{if(reason==='permission')editable=false;else{document.querySelector('[data-step=exams]').click();const weight=document.querySelector('[data-field=weight]');weight.value='7';weight.dispatchEvent(new Event('input',{bubbles:true}));}releaseAI();},reason);await p.waitForFunction(()=>!document.querySelector('.hc-progress'));await go(p);assert.match(await p.locator('[data-prose=summary]').inputValue(),/기존 소견/);assert.equal(await p.locator('.hc-ai-applied-panel').count(),0);});
