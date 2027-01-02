const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');const H=require('../healthcheck-record.js');
let browser;const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});const create=browser.newPage.bind(browser);browser.newPage=async o=>{const p=await create(o);await require('./report-assets.cjs').routeReportAssets(p.context());return p;};});
after(async()=>browser?.close());
async function fixture(t,width=1440){const f=await setup(width);t.after(async()=>{assert.deepEqual(f.errors,[]);await f.p.close();});await start(f.p);return f.p;}
async function read(p){await go(p,'labs');await p.locator('[data-action=import]').click();await p.locator('[data-lab-file]').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 synthetic')});await p.locator('[data-action=read-file]').click();await p.locator('[data-import-preview]').waitFor();}
async function lab(p){
 await go(p,'labs');
 await p.getByRole('button',{name:'직접 입력',exact:true}).click();
 await p.getByRole('button',{name:'검사 추가',exact:true}).click();
 for(const [key,value] of Object.entries({name:'CREA',value:'2.4',unit:'mg/dL',reference:'0.5–1.8'})){
  const input=p.locator('[data-lab='+key+']');
  await input.fill(value);
  await input.blur();
 }
 await p.locator('[data-lab=confirmed]').check();
}
const long='입력 검사에 근거한 가상 소견입니다. 현재 결과와 과거력을 함께 확인하고 필요한 항목을 검토합니다.\n\n';
test('import review preserves edits, exclusions, consent and mode through tabs and return without another AI call',async t=>{
 const p=await fixture(t);await p.evaluate(()=>importFixture={results:[{name:'CREA',value:'2.4',unit:'mg/dL',reference:'0.5–1.8'},{name:'BUN',value:'20',unit:'mg/dL',reference:'10–30'}]});await read(p);
 await p.locator('[data-import-key=reference]').first().fill('0.7–2.0');await p.locator('[data-import-pick="1"]').uncheck();await p.locator('[data-import-mode]').selectOption('replace');await p.locator('[data-import-checked]').check();
 await go(p,'urine');await p.locator('[data-action=resume-import]').click();assert.equal(await p.locator('[data-import-key=reference]').first().inputValue(),'0.7–2.0');assert.equal(await p.locator('[data-import-pick="1"]').isChecked(),false);assert.equal(await p.locator('[data-file-consent]').count(),0);assert.equal(await p.locator('[data-import-checked]').isChecked(),true);assert.equal(await p.locator('[data-import-mode]').inputValue(),'replace');
 await p.locator('[data-action=cancel-import]').click();await p.locator('[data-action=resume-import]').click();assert.equal(await p.locator('[data-import-pick="1"]').isChecked(),false);assert.equal(await p.evaluate(()=>calls.filter(c=>c.url.endsWith('/lab-import')).length),1);
 await p.locator('[data-action=apply-import]').click();await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.revision===2);assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.labs.map(r=>[r.name,r.reference])),[['CREA','0.7–2.0']]);
});
test('unapplied files block report omission and need explicit discard; tenant changes clear all queued data',async t=>{
 const p=await fixture(t);await read(p);let pops=0;p.on('popup',()=>pops++);await p.locator('[data-action=print]').click();assert.match(await p.locator('[data-hc-status]').innerText(),/미반영 검사 파일/);assert.equal(pops,0);
 p.once('dialog',d=>d.dismiss());await p.locator('[data-action=discard-import]').click();assert.equal(await p.locator('[data-import-pick]').count(),1);
 p.once('dialog',d=>d.accept());await p.locator('[data-action=discard-import]').click();assert.equal(await p.locator('[data-action=resume-import]').count(),0);
 await read(p);await p.evaluate(()=>{identity='other:staff';view.sync();});assert.equal(await p.locator('[data-import-pick]').count(),0);assert.equal(await p.locator('[data-hc-editor]').count(),0);
});
test('save while reviewing imported files retains the review and retry feedback',async t=>{
 const p=await fixture(t);await p.locator('[data-field=veterinarian]').fill('가상 담당자');await read(p);await p.locator('[data-import-key=value]').fill('3.4');await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.revision===2);assert.equal(await p.locator('[data-import-key=value]').inputValue(),'3.4');await go(p,'urine');await p.locator('[data-action=resume-import]').click();assert.equal(await p.locator('[data-import-key=value]').inputValue(),'3.4');assert.equal(await p.locator('[data-file-consent]').count(),0);assert.equal(await p.evaluate(()=>calls.filter(c=>c.url.endsWith('/lab-import')).length),1);
});
test('save failure is visible from the bottom and retry saves the retained prose exactly once',async t=>{
 const p=await fixture(t);
 await p.locator('[data-field=veterinarian]').fill('시험 수의사');
 await go(p,'summary');
 const summary=long.repeat(40),management=long.repeat(30);
 await p.locator('[data-prose=summary]').fill(summary);
 await p.locator('[data-optional-field=management] > summary').click();
 await p.locator('[data-prose=management]').fill(management);
 await p.evaluate(()=>failure=1);
 await p.locator('[data-review]').check();
 await p.locator('[data-action=complete]').click();
 await p.waitForFunction(()=>document.querySelector('[data-save-state]').textContent.includes('저장 실패'));
 assert.ok(await p.locator('[data-hc-status]').evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}));
 assert.equal(await p.locator('[data-save-retry]').isVisible(),true);
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),summary);
 assert.equal(await p.locator('[data-prose=management]').inputValue(),management);
 assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.clinicalStatus),'inProgress');
 await p.locator('[data-save-retry]').click();
 await p.waitForFunction(()=>stored.revision===2);
 const saved=await p.evaluate(()=>stored.body.healthcheckChart);
 assert.equal(saved.summary,summary);
 assert.equal(saved.management,management);
 assert.equal(saved.clinicalStatus,'inProgress');
 assert.equal(await p.evaluate(()=>calls.filter(c=>c.url.endsWith('/events')).length),2);
 assert.equal(await p.locator('[data-review]').isChecked(),true);
 await p.locator('[data-action=complete]').click();
 await p.waitForFunction(()=>stored.body.healthcheckChart.clinicalStatus==='complete');
});
test('report saves the current revision first and retains its automatic contents and long text',async t=>{
 const p=await fixture(t);await go(p,'summary');await p.locator('[data-prose=summary]').fill(long.repeat(8));const pop=p.waitForEvent('popup');await p.locator('[data-action=print]').click();const report=await pop;t.after(()=>report.close());await report.waitForFunction(()=>document.body.dataset.reportReady==='true');assert.equal(await p.evaluate(()=>stored.revision),2);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.summary),long.repeat(8));assert.match(await report.locator('#report-pages').innerText(),/입력 검사에 근거한 가상 소견/);assert.ok(await report.locator('[data-toc-rows] tr').count()>0);
});
test('failed save prevents report output and preserves retryable edits',async t=>{
 const p=await fixture(t);await go(p,'summary');await p.locator('[data-prose=summary]').fill('저장 실패 검증');await p.evaluate(()=>failure=1);const pop=p.waitForEvent('popup');await p.locator('[data-action=print]').click();const report=await pop;await p.waitForFunction(()=>document.querySelector('[data-hc-status]').textContent.includes('저장 실패'));assert.equal(report.isClosed(),true);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.summary),'');assert.equal(await p.locator('[data-prose=summary]').inputValue(),'저장 실패 검증');await p.locator('[data-save-retry]').click();await p.waitForFunction(()=>stored.revision===2);
});
for(const width of [1440,768,390,320])test('wide prose expands, remains editable and fits the viewport '+width,async t=>{
 const p=await fixture(t,width);await go(p,'summary');await p.locator('[data-prose=summary]').fill(long.repeat(20));const box=await p.locator('[data-prose=summary]').boundingBox(),panel=await p.locator('.hc-summary-grid').boundingBox();assert.ok(box.width>panel.width*.85);assert.ok(box.height>250);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.locator('[data-expand-prose=summary]').click();const dialog=p.locator('.hc-prose-dialog');assert.equal(await dialog.locator('textarea').inputValue(),long.repeat(20));await dialog.locator('textarea').fill('확대 편집 반영');await p.keyboard.press('Escape');assert.equal(await p.locator('[data-prose=summary]').inputValue(),'확대 편집 반영');assert.equal(await p.evaluate(()=>calls.filter(c=>c.url.endsWith('/events')).length),0);assert.match(await p.locator('[data-save-state]').innerText(),/변경 있음 · 자동 저장 대기/);await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.revision===2);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.summary),'확대 편집 반영');
 await p.screenshot({path:'/tmp/hc-improved-summary-'+width+'.png',fullPage:true});
});
test('AI review keeps selection between tabs, highlights changes, and protects handwritten edits',async t=>{
 const p=await fixture(t);await go(p,'summary');await p.locator('[data-prose=summary]').fill('유지 문장 기존 소견 끝');await p.evaluate(()=>aiFixture={overview:'요약',summary:'유지 문장 새 소견 끝',management:'가상 관리계획',followup:'가상 재검',questions:'내부 검토',source:'a'.repeat(64)});await p.locator('.hc-ai-tools>summary').click();await p.locator('[data-action=ai]').click();await p.locator('[data-action=undo-ai]').waitFor();await p.locator('[data-action=undo-ai]').click();await p.locator('[data-action=apply-ai]').waitFor();assert.ok(await p.locator('.hc-proposal').evaluate(e=>e.getBoundingClientRect().height<750));await p.locator('.hc-ai-item').evaluateAll(xs=>xs.forEach(x=>x.open=true));await p.locator('[data-ai-pick="management:0"]').uncheck();await p.locator('[data-ai-pick=summary]').check();await go(p,'exams');await go(p,'summary');assert.equal(await p.locator('[data-ai-pick="management:0"]').isChecked(),false);assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),true);assert.equal(await p.locator('[data-ai-proposed=summary] mark').textContent(),'새');await p.locator('[data-prose=summary]').fill('직접 새로 작성');assert.equal(await p.locator('[data-ai-pick=summary]').isChecked(),false);await p.locator('[data-action=apply-ai]').click();assert.equal(await p.locator('[data-prose=summary]').inputValue(),'직접 새로 작성');assert.equal(await p.locator('[data-prose=management]').inputValue(),'');
});
for(const width of [390,320])test('compact mobile lab rows preserve ranges and show bulk controls only after selection '+width,async t=>{
 const p=await fixture(t,width);await lab(p);assert.equal(await p.locator('[data-lab-bulk]').isVisible(),false);assert.ok((await p.locator('[data-row]').boundingBox()).height<210);assert.equal(await p.locator('[data-lab=reference]').inputValue(),'0.5–1.8');assert.match(await p.locator('[data-range]').innerText(),/높음/);await p.locator('[data-lab-pick]').check();assert.equal(await p.locator('[data-lab-bulk]').isVisible(),true);await p.locator('[data-clear-selection]').click();assert.equal(await p.locator('[data-lab-bulk]').isVisible(),false);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:'/tmp/hc-improved-labs-'+width+'.png',fullPage:true});
});
test('same-row comparison updates and never computes a delta for incompatible source units',async t=>{
 const p=await fixture(t);await lab(p);await p.locator('[data-lab-settings]').click();await p.locator('[data-lab=source]').fill('LAB');await p.locator('[data-lab=source]').blur();await p.locator('[data-lab=confirmed]').check();await p.evaluate(()=>{previous=structuredClone(stored);previous.id='previous';previous.body.healthcheckChart.date='2025-01-01';previous.body.healthcheckChart.labs=[HealthcheckRecord.row({name:'CREA',value:'1.1',unit:'mg/dL',reference:'0.5–1.8',source:'LAB',confirmed:true})];});await labTools(p);await p.locator('[data-previous]').click();await p.locator('[data-prior-id]').selectOption('previous');await p.locator('[data-row-comparison]').waitFor();assert.match(await p.locator('[data-row-comparison]').innerText(),/이전.*1.1.*이번.*2.4.*변화 \+1.3/s);assert.equal(await p.locator('.hc-compare-table').isVisible(),false);await p.locator('[data-lab=unit]').fill('µmol/L');await p.locator('[data-lab=unit]').blur();assert.match(await p.locator('[data-row-comparison]').innerText(),/조건·원본 대조 필요/);assert.doesNotMatch(await p.locator('[data-row-comparison]').innerText(),/변화 \+/);
});
test('configured next task skips unused tabs while preserving access and full status descriptions',async t=>{
 const p=await fixture(t);
 await p.evaluate(async()=>{
  stored.body.healthcheckChart.labs=[HealthcheckRecord.row({name:'USG',group:'요검사'})];
  stored.body.healthcheckChart.examSelection=['ultrasound'];
  await view.openRecord('record-1');
 });
 const tabs=p.getByRole('navigation',{name:'검진 구역'});
 assert.deepEqual(await tabs.getByRole('button').evaluateAll(buttons=>buttons.map(button=>button.dataset.step)),[
  'exams','cbc','labs','urine','additional','radiograph','ultrasound','eyes','oral','summary'
 ]);
 const next=p.locator('[data-next-step]');
 assert.match(await next.innerText(),/요검사/);
 await next.click();
 const urine=p.getByRole('button',{name:'요검사',exact:true});
 assert.equal(await urine.getAttribute('aria-pressed'),'true');
 assert.match(await next.innerText(),/초음파/);
 assert.ok((await p.locator('[data-step-badge=urine]').innerText()).length<10);
 assert.equal(await urine.getAttribute('title'),await p.locator('[data-step-status=urine]').textContent());
 await next.click();
 assert.equal(await p.locator('[data-step=ultrasound]').getAttribute('aria-pressed'),'true');
});
test('shared Korean font remains explicit under the Clinic theme',async t=>{
 const p=await fixture(t);await p.addStyleTag({path:path.resolve(__dirname,'../clinic-calm.css')});await p.evaluate(()=>document.body.classList.add('clinic-calm'));await p.evaluate(()=>document.fonts.ready);assert.match(await p.locator('.hc-record').evaluate(e=>getComputedStyle(e).fontFamily),/Carestep Pretendard/);
});
test('diff output escapes markup and respects unicode boundaries',()=>{assert.equal(H.proseDiff('그대로','그대로'),'그대로');assert.match(H.proseDiff('앞 🐈 뒤','앞 🐕 뒤'),/<mark>🐕<\/mark>/);assert.doesNotMatch(H.proseDiff('','<img onerror=x>'),/<img/);const d=H.blank();assert.equal(H.nextWorkStep(d,'exams'),'summary');d.labs.push(H.row({name:'USG',group:'요검사'}));assert.equal(H.nextWorkStep(d,'exams'),'urine');});

test('failed completion locates missing fields without marking the record complete',async t=>{
 const p=await fixture(t);await go(p,'summary');await p.evaluate(()=>failure=1);await p.locator('[data-action=complete]').click();assert.equal(await p.evaluate(()=>calls.filter(x=>x.url.endsWith('/events')).length),0);assert.equal(await p.locator('[data-field=veterinarian]').evaluate(e=>e===document.activeElement),true);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.clinicalStatus),'inProgress');
});
test('file review failure can retry from the sticky controls then still navigate',async t=>{
 const p=await fixture(t);
 await p.locator('[data-field=veterinarian]').fill('가상 담당자');
 await read(p);
 await p.locator('[data-import-key=value]').fill('3.4');
 await p.evaluate(()=>failure=1);
 await p.locator('[data-action=save]').click();
 const retry=p.locator('[data-save-retry]');
 await retry.waitFor();
 assert.equal(await p.locator('[data-import-key=value]').inputValue(),'3.4');
 await retry.click();
 await p.waitForFunction(()=>stored.revision===2);
 await go(p,'additional');
 assert.equal(await p.locator('[data-step=additional]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.getByRole('searchbox',{name:'검사 찾아 추가'}).isVisible(),true);
 assert.equal(await p.getByRole('button',{name:'직접 입력',exact:true}).isVisible(),true);
 assert.equal(await p.locator('[data-additional-category]').isVisible(),false);
 await p.locator('[data-action=resume-import]').click();
 assert.equal(await p.locator('[data-import-pick]').count(),1);
 assert.equal(await p.locator('[data-import-key=value]').inputValue(),'3.4');
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.labs),[]);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.url.endsWith('/lab-import')).length),1);
});

async function labTools(p){const e=p.locator(".hc-lab-more");if(await e.count()&&await e.getAttribute("open")===null)await e.locator(":scope>summary").click();}

async function go(p,key){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const tab=p.locator("[data-step="+key+"]");if(await tab.isVisible())await tab.click();else await p.locator("[data-compact-nav]").selectOption(key);}
