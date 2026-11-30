const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
let browser;
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>browser?.close());

async function setup(t,width,options={}){
 const p=await browser.newPage({viewport:{width,height:900}}),errors=[];
 p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));
 t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 await p.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>'}):r.abort());
 await p.goto('http://localhost/');
 for(const name of ['clinic-connections.css','healthcheck-record.css'])await p.addStyleTag({path:path.resolve(__dirname,'..',name)});
 for(const name of ['clinic-record-start.js','record-handoff.js','clinic-connections.js','healthcheck-record.js','test/healthcheck-editing-browser.js'])await p.addScriptTag({path:path.resolve(__dirname,'..',name)});
 await p.evaluate(async options=>{
  window.f=await HealthcheckEditingChecks.fixture();const item=f.records['record-1'],chart=item.body.healthcheckChart;
  chart.exams.oral=options.conflict?'기존 구강 메모':'';chart.summary='작성 중인 종합소견';chart.history='기존 과거력';
  chart.labs=[HealthcheckRecord.row({name:'CREA',value:'1.2',unit:'mg/dL',reference:'수정한 참고범위',confirmed:true})];
  chart.images=[{id:'existing-photo',kind:'radiograph',caption:'기존 사진',imageRevision:1,includeInPrint:false}];
  const canvas=document.createElement('canvas');canvas.width=20;canvas.height=20;window.imageBytes=canvas.toDataURL('image/png');
  window.source={id:'dental-bulk-fixture',patient_id:item.patient_id,patient:item.patient,body:{dentalChart:{date:options.old?'2020-01-01':chart.date,teeth:{'101':{gi:1,pi:1,ci:1,pd:0},'102':{missing:true}},images:options.photo?[{id:'source-photo',kind:'oral',caption:'가상 치과 사진'}]:[]}}};
  window.imageReads=0;
  ClinicConnections.config({ready:()=>true,identity:()=>f.identity,access:()=>({allowed:true}),notice:()=>{},request:async url=>{
   if(url.includes('patient-summary'))return {patient:{id:item.patient_id},items:[{id:source.id,category:'dental',date:source.body.dentalChart.date,title:'가상 치과기록'}]};
   if(url.includes('/dental-images?')){imageReads++;return {dataUrl:imageBytes};}
   return {item:structuredClone(source)};
  }});
  window.beforeChart=structuredClone(chart);await f.view.openRecord('record-1');
 },options);
 await p.locator('[data-step=oral]').click();await openImport(p);return p;
}
async function openImport(p){await p.locator('[data-dental-import]').click();await p.locator('[data-import-source]').selectOption('0');await p.locator('[data-dental-import-all]').waitFor();}
async function apply(p){await p.locator('[data-import-confirm]').check();await p.locator('[data-import-apply]').click();await p.locator('dialog.cs-connections').waitFor({state:'detached'});}
async function save(p){await p.locator('[data-action=save]').click();await p.waitForFunction(()=>document.querySelector('[data-save-state]').textContent.includes('저장 완료'));}
async function current(p){return p.evaluate(()=>f.records['record-1'].body.healthcheckChart);}

for(const width of [390,1440]){
 test('dental select all/clear counts and confirmation preserve comparison choices '+width,async t=>{
  const p=await setup(t,width,{conflict:true});
  assert.equal(await p.locator('[data-dental-import-count]').innerText(),'선택 0 / 2개');
  assert.equal(await p.locator('[data-dental-import-clear]').isDisabled(),true);
  await p.locator('[data-import-mode]').first().selectOption('append');
  await p.locator('[data-dental-import-all]').click();
  assert.deepEqual(await p.locator('[data-import-mode]').evaluateAll(es=>es.map(e=>e.value)),['append','keep']);
  assert.equal(await p.locator('[data-import-pick]:checked').count(),2);
  assert.match(await p.locator('[data-dental-import-count]').innerText(),/선택 2 \/ 2개 · 반영 1개/);
  assert.equal(await p.locator('[data-dental-import-all]').isDisabled(),true);
  assert.equal(await p.locator('[data-import-apply]').isDisabled(),true);
  await p.locator('[data-import-confirm]').check();await p.locator('[data-dental-import-clear]').click();
  assert.equal(await p.locator('[data-import-confirm]').isChecked(),false);
  assert.equal(await p.locator('[data-import-pick]:checked').count(),0);
  assert.equal(await p.locator('[data-import-mode]').first().inputValue(),'append');
  await p.locator('[data-import-pick]').first().check();
  assert.match(await p.locator('[data-dental-import-count]').innerText(),/선택 1 \/ 2개/);
  await p.locator('[data-import-confirm]').check();await p.locator('[data-dental-import-all]').click();
  assert.equal(await p.locator('[data-import-confirm]').isChecked(),false);
  assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await p.screenshot({path:path.resolve(__dirname,'../../healthcheck-dental-bulk-'+width+'.png')});
  await apply(p);await save(p);const chart=await current(p);
  assert.match(chart.exams.oral,/기존 구강 메모/);assert.match(chart.exams.oral,/101번 치아/);assert.doesNotMatch(chart.exams.oral,/102번 치아/);
  assert.deepEqual(chart.labs,await p.evaluate(()=>beforeChart.labs));assert.equal(chart.summary,'작성 중인 종합소견');
 });
 test('bulk dental teeth/photos persist and duplicate selections are disabled '+width,async t=>{
  const p=await setup(t,width,{photo:true});await p.locator('[data-dental-import-all]').click();
  assert.equal(await p.locator('[data-import-pick]:checked').count(),3);assert.equal(await p.evaluate(()=>imageReads),0);
  await apply(p);assert.equal(await p.evaluate(()=>imageReads),1);await save(p);
  const chart=await current(p);assert.match(chart.exams.oral,/101번 치아.*GI 1.*PI 1.*CI 1.*PD 0/);assert.match(chart.exams.oral,/102번 치아: 결손/);
  assert.deepEqual(chart.images[0],await p.evaluate(()=>beforeChart.images[0]));assert.equal(chart.images.length,2);assert.match(chart.images[1].caption,/가상 치과 사진/);
  assert.deepEqual(chart.labs,await p.evaluate(()=>beforeChart.labs));assert.equal(chart.summary,'작성 중인 종합소견');
  await p.evaluate(()=>f.view.openRecord('record-1'));await p.locator('[data-step=oral]').click();await openImport(p);
  assert.equal(await p.locator('[data-import-pick]:disabled').count(),3);assert.equal(await p.locator('[data-dental-import-all]').isDisabled(),true);
  assert.equal(await p.locator('[data-dental-import-count]').innerText(),'선택 0 / 0개');assert.equal(await p.evaluate(()=>imageReads),1);
 });
 test('bulk past dental records remain references without replacing current findings '+width,async t=>{
  const p=await setup(t,width,{old:true,conflict:true});await p.locator('[data-dental-import-all]').click();
  assert.deepEqual(await p.locator('[data-import-mode]').evaluateAll(es=>es.map(e=>e.value)),['reference','reference']);
  await apply(p);await save(p);const chart=await current(p);
  assert.equal(chart.exams.oral,'기존 구강 메모');assert.match(chart.history,/2020-01-01/);assert.match(chart.history,/101번 치아/);assert.match(chart.history,/102번 치아/);
  assert.deepEqual(chart.labs,await p.evaluate(()=>beforeChart.labs));assert.deepEqual(chart.images,await p.evaluate(()=>beforeChart.images));
 });
}
test('changing dental source resets bulk selection and empty records cannot apply',async t=>{
 const p=await setup(t,390);await p.locator('[data-dental-import-all]').click();await p.locator('[data-import-confirm]').check();
 await p.locator('[data-import-source]').selectOption('');assert.equal(await p.locator('[data-dental-import-all]').count(),0);
 await p.locator('[data-import-source]').selectOption('0');assert.equal(await p.locator('[data-import-pick]:checked').count(),0);assert.equal(await p.locator('[data-import-confirm]').isChecked(),false);
 await p.locator('[data-import-source]').selectOption('');await p.evaluate(()=>{source.body.dentalChart.teeth={};});await p.locator('[data-import-source]').selectOption('0');
 assert.equal(await p.locator('[data-dental-import-all]').isDisabled(),true);assert.equal(await p.locator('[data-dental-import-clear]').isDisabled(),true);assert.equal(await p.locator('[data-import-apply]').isDisabled(),true);
 assert.deepEqual(await current(p),await p.evaluate(()=>beforeChart));
});
