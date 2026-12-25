const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const{chromium}=require('playwright'),H=require('../healthcheck-record.js');let browser;const{setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});after(async()=>browser?.close());
async function fixture(t,width=1440){const{p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});await start(p);return p;}
async function clock(p){await p.clock.install();}
async function tick(p,ms=16000){await p.clock.runFor(ms);}
async function seed(p){await p.evaluate(()=>{stored.body.healthcheckChart.labs=[HealthcheckRecord.row({name:'CREA',value:'2',unit:'mg/dL',reference:'0.5–1.8',confirmed:true}),HealthcheckRecord.row({name:'BUN',value:'20'})];});await p.evaluate(()=>view.openRecord('record-1'));}
async function addCbcTemplate(p){
 await p.getByRole('button',{name:'직접 입력',exact:true}).click();
 await p.locator('[data-template]').selectOption({label:'CBC'});
}
function chart(){return H.blank();}
test('three-way merge retains unrelated fields and requires an explicit choice for competing edits',()=>{const b=chart();b.summary='before';const l=structuredClone(b),r=structuredClone(b);l.summary='mine';l.management='local plan';r.summary='latest';r.followup='remote followup';const m=H.mergeHealthcheck(b,l,r);assert.deepEqual(m.conflicts.map(x=>x.key),['summary']);assert.equal(m.chart.management,'local plan');assert.equal(m.chart.followup,'remote followup');assert.equal(H.mergeHealthcheck(b,l,r,{summary:'remote'}).chart.summary,'latest');assert.equal(m.chart.reviewed,false);});
test('row merge handles deletion versus edits, distinct added rows and duplicate names by stable id',()=>{const b=chart();b.labs=[H.row({id:'one',name:'CREA',value:'1'}),H.row({id:'two',name:'CREA',value:'2'})];const l=structuredClone(b),r=structuredClone(b);l.labs.shift();r.labs[0].value='3';l.labs[0].value='4';r.labs.push(H.row({id:'three',name:'BUN',value:'20'}));const m=H.mergeHealthcheck(b,l,r,{'labs.one':'remote'});assert.deepEqual(m.conflicts.map(x=>x.key),['labs.one']);assert.deepEqual(m.chart.labs.map(x=>[x.id,x.value]),[['one','3'],['two','4'],['three','20']]);});
test('completion missing fields is blocked before server and leads to the relevant input',async t=>{const p=await fixture(t);await p.locator('[data-step=summary]').click();assert.match(await p.locator('[data-completion-check]').innerText(),/담당 수의사.*종합소견.*최종 검토/s);await p.locator('[data-action=complete]').click();assert.equal(await p.locator('[data-field=veterinarian]').evaluate(e=>e===document.activeElement),true);assert.equal(await p.evaluate(()=>calls.filter(x=>x.url.endsWith('/events')).length),0);await p.locator('[data-field=veterinarian]').fill('시험 수의사');await p.locator('[data-step=summary]').click();await p.locator('[data-prose=summary]').fill('가상 소견');await p.locator('[data-review]').check();assert.match(await p.locator('[data-completion-check]').innerText(),/필수 확인 완료/);await p.locator('[data-action=complete]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.clinicalStatus==='complete');});
test('deleted row can be restored after saving without dropping later edits',async t=>{const p=await fixture(t);await seed(p);await p.locator('[data-step=labs]').click();await p.locator('[data-lab-settings]').first().click();await p.locator('[data-remove-row]').first().click();await p.locator('[data-lab=value]').fill('30');await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.revision===2);await p.locator('[data-undo-remove]').click();assert.deepEqual(await p.locator('[data-lab=value]').evaluateAll(es=>es.map(x=>x.value)),['2','30']);await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.revision===3);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.labs.length),2);});
test('bulk photo removal is immediate and undo restores metadata and historical references',async t=>{
 const p=await fixture(t);
 const originals=await p.evaluate(()=>{
  const images=[
   {id:'im-1',kind:'radiograph',caption:'가상 사진',imageRevision:1,includeInPrint:true},
   {id:'im-2',kind:'radiograph',caption:'가상 사진 2',imageRevision:1,includeInPrint:false},
   {id:'im-3',kind:'ultrasound',caption:'선택하지 않은 사진',imageRevision:1,includeInPrint:true}
  ];
  stored.body.healthcheckChart.images=images;
  const dataUrl=document.createElement('canvas').toDataURL();
  for(const image of images)photoBytes[image.id]=dataUrl;
  window.photoConfirmations=[];
  window.confirm=message=>{photoConfirmations.push(message);return false;};
  return images;
 });
 await p.evaluate(()=>view.openRecord('record-1'));
 await p.locator('[data-step=radiograph]').click();
 await p.locator('[data-photo-all]').check();
 await p.locator('[data-photo-bulk=delete]').click();
 assert.equal(await p.locator('[data-photo-card]').count(),0);
 assert.match(await p.locator('.hc-undo-banner').innerText(),/삭제한 사진 2개/);
 assert.deepEqual(await p.evaluate(()=>photoConfirmations),[]);
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.images),originals);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.revision===2);
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.images),[originals[2]]);
 await p.locator('[data-undo-remove]').click();
 assert.equal(await p.locator('[data-photo-card]').count(),2);
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>stored.revision===3);
 assert.deepEqual(await p.evaluate(()=>stored.body.healthcheckChart.images),originals);
});
test('idle edits automatically save to server as an unfinished record and reopen after disposal',async t=>{const p=await fixture(t);await clock(p);await p.locator('[data-step=summary]').click();await p.locator('[data-prose=summary]').fill('서버 초안 가상 소견');await tick(p,14000);assert.equal(await p.evaluate(()=>stored.revision),1);await tick(p,2000);await p.waitForFunction(()=>stored.revision===2);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.clinicalStatus),'inProgress');await p.evaluate(()=>{remountHealthcheck();view.open();});await p.locator('[data-open=record-1]').click();await p.locator('[data-step=summary]').click();assert.equal(await p.locator('[data-prose=summary]').inputValue(),'서버 초안 가상 소견');assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);});
test('autosave resets its idle period while typing and saves a focused lab result before blur',async t=>{const p=await fixture(t);await seed(p);await clock(p);await p.locator('[data-step=labs]').click();await p.locator('[data-lab=value]').first().fill('4');await tick(p,10000);await p.locator('[data-lab=value]').first().fill('4.5');await tick(p,10000);assert.equal(await p.evaluate(()=>stored.revision),1);await tick(p,6000);await p.waitForFunction(()=>stored.revision===2);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.labs[0].value),'4.5');assert.equal(await p.locator('[data-lab=value]').first().evaluate(e=>e===document.activeElement),true);});
test('failed automatic save pauses retries and keeps input for manual retry',async t=>{const p=await fixture(t);await clock(p);await p.locator('[data-step=summary]').click();await p.evaluate(()=>failure=1);await p.locator('[data-prose=summary]').fill('자동 저장 실패 가상 입력');await tick(p);await p.locator('[data-save-retry]').waitFor();await tick(p,60000);assert.equal(await p.evaluate(()=>calls.filter(x=>x.url.endsWith('/events')).length),1);assert.equal(await p.locator('[data-prose=summary]').inputValue(),'자동 저장 실패 가상 입력');await p.locator('[data-save-retry]').click();await p.waitForFunction(()=>stored.revision===2);});
test('tenant change cancels autosave and erases undo state',async t=>{const p=await fixture(t);await seed(p);await clock(p);await p.locator('[data-step=labs]').click();await p.locator('[data-lab-settings]').first().click();await p.locator('[data-remove-row]').first().click();await p.evaluate(()=>{identity='different:user';view.sync();});await tick(p,30000);assert.equal(await p.evaluate(()=>calls.filter(x=>x.url.endsWith('/events')).length),0);assert.equal(await p.locator('[data-undo-remove]').count(),0);});
test('revision conflict preserves local changes, stops automatic retries and merges only chosen values',async t=>{
 const p=await fixture(t);
 await p.evaluate(()=>{
  view.dispose();
  window.conflictCalls=[];
  window.server=structuredClone(stored);
  server.body.healthcheckChart.summary='기존';
  server.body.healthcheckChart.labs=[HealthcheckRecord.row({name:'CREA',value:'1',unit:'mg/dL'})];
  let first=true;
  view=HealthcheckRecord.mount(document.querySelector('#root'),{
   identity:()=>identity,ready:()=>true,can:()=>editable,
   request:async(url,o={})=>{
    const body=o.body?JSON.parse(o.body):null;
    conflictCalls.push({url,body});
    if(url.includes('/cases/record-1?')){
     const result=structuredClone(server);
     if(first){
      first=false;
      server.revision=2;
      server.body.healthcheckChart.summary='서버 소견';
      server.body.healthcheckChart.labs[0].value='3';
      server.body.healthcheckChart.management='서버 계획';
     }
     return {item:result};
    }
    if(url.endsWith('/events')){
     if(body.revision!==server.revision){const e=Error('REVISION_CONFLICT');e.status=409;throw e;}
     server.body.healthcheckChart=structuredClone(body.data);
     server.revision++;
     return {id:'record-1',revision:server.revision,healthcheckChart:structuredClone(body.data)};
    }
    return {items:[]};
   }
  });
 });
 await p.evaluate(()=>view.openRecord('record-1'));
 await clock(p);
 await p.locator('[data-step=labs]').click();
 await p.locator('[data-lab=value]').fill('2');
 await p.locator('[data-step=summary]').click();
 await p.locator('[data-prose=summary]').fill('내 소견');
 await p.locator('[data-prose-jump=followup]').click();
 await p.locator('[data-prose=followup]').fill('내 재검');
 await p.locator('[data-action=save]').click();
 await p.locator('[data-conflict-load]').waitFor();
 assert.equal(await p.locator('[data-save-retry]').isVisible(),false);
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),'내 소견');
 assert.equal(await p.locator('[data-prose=followup]').inputValue(),'내 재검');
 await tick(p,30000);
 assert.equal(await p.evaluate(()=>conflictCalls.filter(x=>x.body).length),1);
 await p.locator('[data-conflict-load]').click();
 const compare=p.locator('.hc-conflict-dialog');
 const fields=compare.locator('fieldset');
 const lab=fields.filter({hasText:'검사명: CREA'});
 assert.equal(await fields.count(),2);
 assert.equal(await lab.count(),1);
 await p.locator('[data-conflict-apply]').click();
 assert.match(await p.locator('[data-conflict-message]').innerText(),/선택/);
 assert.doesNotMatch(await compare.innerText(),/imageRevision|dataUrl|"id"/);
 await lab.locator('input[value=remote]').check();
 await fields.filter({hasText:'내 소견'}).locator('input[value=local]').check();
 await p.locator('[data-conflict-apply]').click();
 assert.equal(await p.locator('[data-prose=summary]').inputValue(),'내 소견');
 assert.equal(await p.locator('[data-prose=management]').inputValue(),'서버 계획');
 assert.equal(await p.locator('[data-prose=followup]').inputValue(),'내 재검');
 await p.locator('[data-action=save]').click();
 await p.waitForFunction(()=>server.revision===3);
 const saved=await p.evaluate(()=>({revisions:conflictCalls.filter(x=>x.body).map(x=>x.body.revision),chart:server.body.healthcheckChart}));
 assert.deepEqual(saved.revisions,[1,2]);
 assert.equal(saved.chart.labs[0].value,'3');
 assert.equal(saved.chart.summary,'내 소견');
 assert.equal(saved.chart.management,'서버 계획');
 assert.equal(saved.chart.followup,'내 재검');
});
test('unconfigured tests remain accessible and keyboard focus follows navigation and added rows',async t=>{
 const p=await fixture(t);
 const cbc=p.locator('[data-step=cbc]');
 assert.equal(await p.locator('[data-step-badge=cbc]').innerText(),'미구성');
 await cbc.press('Enter');
 assert.equal(await cbc.getAttribute('aria-pressed'),'true');
 await p.waitForFunction(()=>document.activeElement.matches('[data-step=cbc]'));
 assert.equal(await p.locator('[data-template]').isVisible(),false);
 await addCbcTemplate(p);
 await p.waitForFunction(()=>document.activeElement===document.querySelector('[data-row] [data-lab=value]'));
});
for(const width of [320,390,768,1440])test('compact tools, sticky header, prose navigation and type fit viewport '+width,async t=>{
 const p=await fixture(t,width);
 await p.setViewportSize({width,height:width===320?640:844});
 await p.locator('[data-step=cbc]').click();
 assert.equal(await p.locator('[data-template]').isVisible(),false);
 await addCbcTemplate(p);
 if(width<=650)assert.equal(await p.locator('.hc-lab-more').getAttribute('open'),null);
 await p.evaluate(()=>scrollTo(0,500));
 await p.locator('.hc-record.hc-scrolled').waitFor();
 const header=await p.locator('.hc-sticky').boundingBox();
 assert.ok(Math.abs(header.y)<=1,header.y);
 const actions=await p.locator('.hc-main-actions').boundingBox();
 if(width<=650){
  assert.ok(header.height<130,header.height);
  assert.ok(actions.height<70,actions.height);
 }
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(width<=800)await p.locator('[data-compact-nav]').selectOption('summary');
 else await p.locator('[data-step=summary]').click();
 const management=p.locator('[data-prose=management]');
 await p.locator('[data-prose-jump=management]').click();
 assert.equal(await management.evaluate(e=>e===document.activeElement),true);
 await management.fill('계획 유지');
 await p.locator('[data-prose-jump=overview]').click();
 assert.equal(await p.locator('[data-prose=overview]').evaluate(e=>e===document.activeElement),true);
 assert.equal(await management.inputValue(),'계획 유지');
});
test('autosave preserves prose cursor and never writes after permission is revoked',async t=>{const p=await fixture(t);await clock(p);await p.locator('[data-step=summary]').click();await p.locator('[data-prose=summary]').fill('가상 내용 앞 문장 뒤 문장');await p.locator('[data-prose=summary]').evaluate(e=>e.setSelectionRange(4,7));await tick(p);await p.waitForFunction(()=>stored.revision===2);assert.deepEqual(await p.locator('[data-prose=summary]').evaluate(e=>[e.selectionStart,e.selectionEnd]),[4,7]);await p.locator('[data-prose=summary]').fill('권한 변경 전 입력');await p.evaluate(()=>{editable=false;view.sync();});await tick(p);assert.equal(await p.evaluate(()=>stored.revision),2);assert.equal(await p.locator('[data-prose=summary]').inputValue(),'권한 변경 전 입력');});
test('autosave retains an unfinished file review while saving already entered chart text',async t=>{const p=await fixture(t);await clock(p);await p.locator('[data-field=history]').fill('저장할 문진');await p.locator('[data-step=labs]').click();await p.locator('[data-action=import]').click();await p.locator('[data-lab-file]').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 synthetic')});await p.locator('[data-action=read-file]').click();await p.locator('[data-import-preview]').waitFor();await p.locator('[data-import-key=value]').fill('4.8');await tick(p);await p.waitForFunction(()=>stored.revision===2);assert.match(await p.evaluate(()=>stored.body.healthcheckChart.history),/저장할 문진/);assert.equal(await p.evaluate(()=>stored.body.healthcheckChart.labs.length),0);assert.equal(await p.locator('[data-import-key=value]').inputValue(),'4.8');assert.equal(await p.evaluate(()=>calls.filter(x=>x.url.endsWith('/lab-import')).length),1);});
