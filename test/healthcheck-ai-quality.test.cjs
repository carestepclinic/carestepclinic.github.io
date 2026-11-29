const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),H=require('../healthcheck-record.js');
let browser;const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(()=>browser?.close());
for(const width of [390,1440])for(const status of ['completed','incomplete'])test('AI review comparison, preservation, report boundary '+status+' '+width,async t=>{
 const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});await start(p);
 const d={...H.blank(),veterinarian:'가상 수의사',exams:{physical:'가상 관찰'},summary:'기존 소견',management:'기존 관리',followup:'기존 재검',labs:[H.row({name:'CREA',value:'1.4',unit:'직접 단위',reference:'직접 참고범위',confirmed:true})]};
 await p.evaluate(async({d,status})=>{stored.body.healthcheckChart=d;window.aiFixture={overview:'새 요약',summary:'검사 결과상 추가 확인이 필요합니다.',management:'새 관리',followup:'새 재검',questions:'내부 확인 메모',source:'b'.repeat(64),review:{status,elapsedMs:41200,notes:[{field:'summary',note:'검사값 재확인',evidenceQuote:'1.4'}],references:[{title:'IRIS 참고 지침',url:'https://www.iris-kidney.com/iris-staging-system'},{title:'잘못된 주소',url:'javascript:alert(1)'}]}};await view.openRecord('record-1');},{d,status});
 if(await p.locator('[data-step=summary]').isVisible())await p.locator('[data-step=summary]').click();else await p.locator('[data-compact-nav]').selectOption('summary');
 await p.locator('.hc-ai-tools summary').click();await p.locator('[data-action=ai]').click();await p.locator('.hc-ai-review').waitFor();
 assert.match(await p.locator('.hc-ai-review').innerText(),/42초/);assert.equal(await p.locator('.hc-ai-review a').count(),1);assert.equal(await p.locator('[data-prose=summary]').inputValue(),'기존 소견');assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),false);
 await p.locator('[data-ai-pick]').evaluateAll(xs=>xs.forEach(x=>{x.checked=false;x.dispatchEvent(new Event('change',{bubbles:true}));}));await p.locator('[data-ai-pick=summary]').check();
 if(status==='incomplete'){await p.locator('[data-action=apply-ai]').click();assert.equal(await p.locator('[data-prose=summary]').inputValue(),'기존 소견');assert.match(await p.locator('[data-hc-status]').innerText(),/미완료/);await p.locator('[data-ai-manual-review]').check();}
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.locator('.hc-proposal').screenshot({path:path.resolve(__dirname,'../../hc-ai-review-'+status+'-'+width+'.png')});
 await p.locator('[data-action=apply-ai]').click();assert.equal(await p.locator('[data-prose=summary]').inputValue(),'검사 결과상 추가 확인이 필요합니다.');assert.equal(await p.locator('[data-prose=management]').inputValue(),'기존 관리');assert.equal(await p.locator('[data-management-confirm]:checked').count(),0);
 await p.locator('[data-action=save]').click();assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.labs),d.labs);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.reviewed),false);
 const html=await p.evaluate(()=>HealthcheckRecord.reportHTML(stored.body.healthcheckChart,stored.patient,[]));assert.doesNotMatch(html,/AI 근거 대조|IRIS 참고 지침|검사값 재확인|내부 확인 메모/);
 await p.locator('[data-action=undo-ai]').click();assert.equal(await p.locator('[data-prose=summary]').inputValue(),'기존 소견');
});
