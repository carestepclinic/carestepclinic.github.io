const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {routeReportAssets}=require('./report-assets.cjs');
let browser;
const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);

before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(()=>browser?.close());

async function preview(page){
 const opened=page.waitForEvent('popup');
 await page.locator('[data-action=print]').click();
 const report=await opened;
 await report.waitForURL('blob:**');
 await report.waitForFunction(()=>document.body?.dataset.reportReady==='true',null,{timeout:25000});
 return report;
}

for(const width of [320,390,1440])test('management reminders reach the matching field and report exclusions track confirmation '+width,async t=>{
 const {p,errors}=await setup(width);
 t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
 await routeReportAssets(p.context());
 await p.evaluate(()=>window.hospitalFixture={name:'가상 병원'});
 await start(p);
 await p.evaluate(async()=>{
  const chart=stored.body.healthcheckChart;
  chart.veterinarian='가상 수의사';
  chart.summary='직접 작성한 가상 종합소견';
  chart.exams.physical='기존 가상 검사';
  chart.labs=[];
  chart.managementIssues=[
   {id:'first',title:'같은 관리 항목명',status:'care',finding:'첫 관리 항목 전용 소견',action:'직접 작성한 관리 계획',tests:'직접 지정한 검사',links:[],confirmed:false,basis:''},
   {id:'second',title:'같은 관리 항목명',status:'followup',finding:'둘째 관리 항목 전용 소견',links:[],confirmed:false,basis:''},
   {id:'other',title:'별도 관리 항목명',status:'clear',finding:'별도 관리 항목 전용 소견',links:[],confirmed:true,basis:HealthcheckRecord.managementBasis(chart)}
  ];
  chart.managementReviewFields=[{id:'first',fields:['timing','tests']},{id:'second',fields:['meaning','tests']}];
  await view.openRecord('record-1');
 });
 const exclusion=p.locator('[data-report-excluded]'),print=p.locator('[data-action=print]');
 assert.equal(await exclusion.textContent(),'보고서에서 제외되는 미확인 관리 항목 2개');
 assert.equal(await print.getAttribute('aria-describedby'),await exclusion.getAttribute('id'));
 const summaryTab=p.locator('[data-step=summary]');
 if(await summaryTab.isVisible())await summaryTab.click();
 else await p.locator('[data-compact-nav]').selectOption('summary');

 const badges=p.locator('[data-management-review-count]');
 assert.equal(await badges.textContent(),'수의사 확인 필요 3칸');
 const list=p.locator('.hc-management-review-list'),listToggle=list.locator(':scope > summary');
 await listToggle.click();
 const jumps=list.locator('[data-management-review-jump]');
 assert.deepEqual(await jumps.allTextContents(),[
  '같은 관리 항목명 (1번 항목) · 재검 시점·날짜',
  '같은 관리 항목명 (2번 항목) · 소견의 의미',
  '같은 관리 항목명 (2번 항목) · 예정 검사·진료'
 ]);
 if(width<=650){
  const layout=await p.evaluate(()=>{
   const notice=document.querySelector('[data-report-excluded]').getBoundingClientRect();
   const preview=document.querySelector('[data-action=print]').getBoundingClientRect();
   const actionBar=preview.width&&document.querySelector('.hc-main-actions').getBoundingClientRect();
   return {noticeOnNextLine:notice.top>=preview.bottom-1,barFits:actionBar.width<=innerWidth+1};
  });
  assert.deepEqual(layout,{noticeOnNextLine:true,barFits:true});
 }

 const cards=p.locator('[data-management-card]'),first=cards.nth(0),second=cards.nth(1);
 await second.locator(':scope > summary').click();
 assert.equal(await second.getAttribute('open'),null);
 await jumps.nth(1).focus();
 await p.keyboard.press('Enter');
 assert.equal(await second.getAttribute('open'),'');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'hc-management-second-meaning');

 const initial=await preview(p);
 const draftText=await initial.locator('.report-pages').textContent();
 assert.match(draftText,/검토 중 초안 · 확정 전/);
 assert.match(draftText,/별도 관리 항목 전용 소견/);
 assert.doesNotMatch(draftText,/첫 관리 항목 전용 소견|둘째 관리 항목 전용 소견|수의사 확인 필요/);
 await initial.close();

 await jumps.first().click();
 const timing=first.locator('[data-management-field=timing]');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'hc-management-first-timing');
 await timing.fill('직접 확인한 재검 시점');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'hc-management-first-timing');
 assert.equal(await badges.textContent(),'수의사 확인 필요 2칸');
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.managementReviewFields.length===1&&document.querySelector('[data-action=save]').textContent==='저장됨');
 assert.equal(await list.getAttribute('open'),'');
 assert.equal(await jumps.count(),2);
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.managementReviewFields),[{id:'second',fields:['meaning','tests']}]);
 assert.equal(await exclusion.textContent(),'보고서에서 제외되는 미확인 관리 항목 2개');

 await first.locator('[data-management-confirm]').check();
 assert.equal(await exclusion.textContent(),'보고서에서 제외되는 미확인 관리 항목 1개');
 await second.locator('[data-management-confirm]').check();
 assert.equal(await exclusion.isVisible(),false);
 assert.equal(await badges.textContent(),'수의사 확인 필요 2칸');
 assert.equal(await p.locator('[data-review]').isChecked(),false);
 const finish=p.locator('[data-action=complete]');
 if(await finish.isEnabled())await finish.click();
 assert.notEqual(await p.evaluate(()=>stored.body.healthcheckChart.clinicalStatus),'complete');
 await p.locator('[data-review]').check();
 await finish.click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.clinicalStatus==='complete'&&document.querySelector('[data-action=print]')?.textContent==='보고서 미리보기');

 const saved=await p.evaluate(()=>stored.body.healthcheckChart);
 assert.equal(saved.exams.physical,'기존 가상 검사');
 assert.equal(saved.summary,'직접 작성한 가상 종합소견');
 assert.equal(saved.managementIssues[0].action,'직접 작성한 관리 계획');
 assert.deepEqual(saved.managementIssues.map(row=>row.status),['care','followup','clear']);
 const final=await preview(p);
 const finalText=await final.locator('.report-pages').textContent();
 assert.match(finalText,/첫 관리 항목 전용 소견/);
 assert.match(finalText,/둘째 관리 항목 전용 소견/);
 assert.doesNotMatch(finalText,/검토 중 초안 · 확정 전|수의사 확인 필요/);
 await final.close();
});
