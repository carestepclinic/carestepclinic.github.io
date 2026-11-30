const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),H=require('../healthcheck-record.js');
let browser;const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(()=>browser?.close());
async function go(p){await p.evaluate(()=>scrollTo(0,0));const button=p.locator('[data-step=summary]');if(await button.isVisible()){await button.focus();await button.press('Enter');}else await p.locator('[data-compact-nav]').selectOption('summary');}
function fixture(){const d={...H.blank(),veterinarian:'가상 수의사',summary:'[항목 A]\n기존 소견\n두 번째 줄',management:'[항목 A]\n기존 계획',followup:'[항목 A]\n기존 재검',labs:[H.row({name:'CREA',value:'1.4',unit:'직접 단위',reference:'직접 참고범위',confirmed:true})]};d.managementIssues=H.managementCandidates(d).map(x=>({...x,status:'followup',confirmed:true,basis:H.managementBasis(d)}));return d;}
async function open(width,t,d){const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});await start(p);await p.evaluate(async d=>{stored.body.healthcheckChart=d;await view.openRecord('record-1');},d);await go(p);return p;}
test('fallback candidates survive one confirmation and do not duplicate linked exams or override titled prose',()=>{
 const d={...H.blank(),exams:{skin:'가상 피부 소견',oral:'가상 구강 소견'},labs:[H.row({name:'CREA',value:'8',reference:'1-2',confirmed:true})]};
 const first=H.managementCandidates(d)[0];d.managementIssues=[{...first,status:'care',confirmed:true,basis:H.managementBasis(d)}];const rest=H.managementCandidates(d);
 assert.equal(rest.length,2);assert.ok(rest.every(x=>!x.links.includes(first.links[0])&&!x.confirmed&&!x.status));
 d.summary='[명시한 소견]\n가상 소견';const titled=H.managementCandidates(d);assert.equal(titled.length,1);d.managementIssues.push(titled[0]);assert.equal(H.managementCandidates(d).length,0);
});
test('source comparison tracks original titles, missing and ambiguous headings without changing records',()=>{
 const d=fixture(),x=d.managementIssues[0];x.title='직접 바꾼 관리 제목';assert.equal(H.managementCandidates(d).length,0);d.summary='[항목 A]\n변경 소견\n변경 두 번째 줄';const original=JSON.stringify(d),changes=H.managementSourceChanges(d,x);
 assert.equal(changes.length,1);assert.equal(changes[0].value,'변경 소견\n변경 두 번째 줄');assert.equal(JSON.stringify(d),original);
 d.summary='[다른 제목]\n새 소견';assert.match(H.managementSourceChanges(d,x)[0].reason,/제목/);
 d.summary='[항목 A]\n첫째\n\n[항목 A]\n둘째';assert.equal(H.managementSourceChanges(d,x)[0].value,null);
});
for(const width of [390,1440]){
 test('keeping ambiguous recheck prose persists across remount without granting clinical confirmation '+width,async t=>{
  const d=fixture();d.managementIssues[0].confirmed=false;d.managementIssues[0].basis='';d.followup='[항목 A]\n첫째 재검\n\n[항목 A]\n둘째 재검';
  const p=await open(width,t,d),card=p.locator('[data-management-card]').first();
  await card.locator('[data-management-source-choice][value=keep]').check();await card.locator('[data-management-source-apply]').click();assert.equal(await card.locator('[data-management-source-choice]').count(),0);
  await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues[0].sourcefollowup.includes('둘째'));
  await p.evaluate(async()=>{remountHealthcheck();await view.openRecord('record-1');});await go(p);
  assert.equal(await card.locator('[data-management-source-choice]').count(),0);assert.equal(await card.locator('[data-management-confirm]').isChecked(),false);assert.equal(await card.locator('[data-management-field=timing]').inputValue(),'기존 재검');
  const saved=await p.evaluate(()=>stored.body.healthcheckChart);assert.deepEqual(saved.labs,d.labs);assert.equal(saved.followup,d.followup);assert.equal(H.managementConfirmed(saved).length,0);
  await p.locator('[data-prose=followup]').fill('[항목 A]\n새로 달라진 재검');assert.equal(await card.locator('[data-management-source-choice]').count(),2);
 });
 test('identical copied guidance needs no repeated comparison, including identical duplicates '+width,async t=>{
  const d=fixture();d.managementIssues[0].confirmed=false;d.managementIssues[0].timing='권고 시점: 3개월 후';d.followup='[항목 A]\n권고 시점: 3개월 후\n\n[항목 A]\n권고 시점: 3개월 후';
  const p=await open(width,t,d),card=p.locator('[data-management-card]').first();assert.equal(await card.locator('[data-management-source-choice]').count(),0);assert.equal(await card.locator('[data-management-confirm]').isChecked(),false);
  await p.locator('[data-prose=followup]').fill('[항목 A]\n권고 시점: 실제 변경');assert.equal(await card.locator('[data-management-source-choice]').count(),2);
 });
 test('selectively compare changed prose, preserve direct edits and require a fresh clinician confirmation '+width,async t=>{
  const d=fixture(),p=await open(width,t,d),card=p.locator('[data-management-card]').first();
  assert.equal(await card.getAttribute('open'),null);assert.equal(await p.locator('[data-management-candidates]').count(),0);
  await card.locator('summary').first().click();await card.locator('[data-management-field=action]').fill('직접 수정한 계획');
  await p.locator('[data-prose=summary]').fill('[항목 A]\n변경 소견\n변경 두 번째 줄');
  await p.locator('[data-prose=management]').fill('[항목 A]\n새 계획');
  await p.locator('[data-prose=followup]').fill('[항목 A]\n새 재검');
  assert.equal(await p.locator('[data-management-confirm]:checked').count(),0);assert.equal(await card.locator('[data-management-field=finding]').inputValue(),'기존 소견\n두 번째 줄');
  await card.locator('[data-management-confirm]').click();assert.equal(await card.locator('[data-management-confirm]').isChecked(),false);
  await card.locator('[data-management-source-apply]').click();assert.match(await card.locator('[data-management-source-feedback]').innerText(),/각 항목/);
  await card.locator('[data-management-source-choice="0"][value=latest]').check();await card.locator('[data-management-source-choice="1"][value=keep]').check();await card.locator('[data-management-source-choice="2"][value=latest]').check();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.ok(await card.locator('[data-management-source-choice]').evaluateAll(xs=>xs.every(x=>x.getBoundingClientRect().width<=20)));
  await card.screenshot({path:path.resolve(__dirname,'../../management-compare-'+width+'.png')});
  await card.locator('[data-management-source-apply]').click();
  assert.equal(await card.locator('[data-management-field=finding]').inputValue(),'변경 소견\n변경 두 번째 줄');assert.equal(await card.locator('[data-management-field=action]').inputValue(),'직접 수정한 계획');assert.equal(await card.locator('[data-management-field=timing]').inputValue(),'새 재검');
  assert.equal(await card.locator('[data-management-confirm]').isChecked(),false);
  await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues[0].finding.startsWith('변경'));
  assert.equal(H.managementConfirmed(await p.evaluate(()=>stored.body.healthcheckChart)).length,0);
  await card.locator('[data-management-confirm]').click();assert.equal(await card.getAttribute('open'),null);
  await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues[0].confirmed);
  const saved=await p.evaluate(()=>stored.body.healthcheckChart);assert.deepEqual(saved.labs,d.labs);assert.equal(saved.management,'[항목 A]\n새 계획');assert.equal(H.managementConfirmed(saved).length,1);
  const html=H.reportHTML(saved,{name:'가상 환자'},[]);assert.match(html,/class="management-badge management-followup"/);assert.doesNotMatch(html,/기존 소견/);
  await p.evaluate(()=>view.openRecord('record-1'));await go(p);assert.equal(await p.locator('[data-management-confirm]:checked').count(),1);assert.equal(await p.locator('[data-management-card][open]').count(),0);
 });
 test('remaining exam candidates stay available after confirmation, save and reopen '+width,async t=>{
  const d={...H.blank(),veterinarian:'가상 수의사',summary:'일반 소견',exams:{skin:'가상 피부 소견',oral:'가상 구강 소견'}},p=await open(width,t,d);
  assert.equal(await p.locator('[data-management-suggestion]').count(),2);
  await p.locator('[data-management-suggest-status]').first().selectOption('care');await p.locator('[data-management-suggest-confirm]').first().click();
  assert.equal(await p.locator('[data-management-suggestion]').count(),1);assert.equal(await p.locator('[data-management-card][open]').count(),0);
  await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues.length===1);await p.evaluate(()=>view.openRecord('record-1'));await go(p);
  assert.equal(await p.locator('[data-management-suggestion]').count(),1);await p.locator('[data-management-suggest-status]').first().selectOption('followup');await p.locator('[data-management-suggest-confirm]').first().click();
  assert.equal(await p.locator('[data-management-suggestion]').count(),0);await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues.length===2);const saved=await p.evaluate(()=>stored.body.healthcheckChart);assert.deepEqual(saved.exams,d.exams);assert.equal(H.managementConfirmed(saved).length,2);
 });
}
test('keeping a removed source retains its original heading for future changes',async t=>{
 const d=fixture();d.summary='[다른 제목]\n변경 소견';d.managementIssues[0].confirmed=false;
 const p=await open(1440,t,d),card=p.locator('[data-management-card]').first();await card.locator('[data-management-source-choice][value=keep]').check();await card.locator('[data-management-source-apply]').click();
 await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.managementIssues[0].sourcesummary==='[항목 A]');await p.evaluate(async()=>{remountHealthcheck();await view.openRecord('record-1');});await go(p);
 assert.equal(await card.locator('[data-management-source-choice]').count(),0);await p.locator('[data-prose=summary]').fill('[항목 A]\n새로 나타난 소견');assert.equal(await card.locator('[data-management-source-choice]').count(),2);assert.equal(await card.locator('[data-management-field=finding]').inputValue(),'기존 소견\n두 번째 줄');
});
test('new source edits require comparison again; ambiguous sources cannot overwrite and comparison does not grant approval rights',async t=>{
 const p=await open(1440,t,fixture()),card=p.locator('[data-management-card]').first();
 await p.locator('[data-prose=summary]').fill('[항목 A]\n변경 소견');await card.locator('[data-management-source-choice][value=keep]').check();await card.locator('[data-management-source-apply]').click();
 await p.locator('[data-prose=summary]').fill('[항목 A]\n또 변경 소견');await card.locator('[data-management-confirm]').click();assert.equal(await card.locator('[data-management-confirm]').isChecked(),false);
 await p.locator('[data-prose=summary]').fill('[항목 A]\n첫째\n\n[항목 A]\n둘째');assert.equal(await card.locator('[data-management-source-choice][value=latest]').isDisabled(),true);
 await card.locator('[data-management-source-choice][value=keep]').check();await card.locator('[data-management-source-apply]').click();
 await p.evaluate(()=>{window.CarestepClinicalRights={approve:()=>false,ai:()=>true};view.sync();});assert.equal(await card.locator('[data-management-confirm]').isDisabled(),true);
 await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.summary.includes('둘째'));const saved=await p.evaluate(()=>stored.body.healthcheckChart);assert.equal(saved.managementIssues[0].finding,'기존 소견\n두 번째 줄');assert.equal(H.managementConfirmed(saved).length,0);
});
