const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');let browser;const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(()=>browser?.close());
async function summary(p){if(await p.locator('[data-step=summary]').isVisible())await p.locator('[data-step=summary]').click();else await p.locator('[data-compact-nav]').selectOption('summary');}
async function fixture(width,t){
 const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 await p.addStyleTag({path:path.resolve(__dirname,'../clinic-calm.css')});await p.evaluate(()=>{document.body.classList.add('clinic-calm');const shell=document.createElement('div');shell.id='practiceRoot';document.querySelector('#root').before(shell);shell.append(document.querySelector('#root'));});await start(p);
 await p.evaluate(()=>{
  const d=stored.body.healthcheckChart;d.date='2026-11-30';d.summary='기존 종합소견';d.management='기존 관리계획';d.exams={physical:'기존 신체검사'};
  d.labs=[HealthcheckRecord.row({name:'CREA',value:'1.4',unit:'mg/dL',reference:'수정한 참고범위',confirmed:true})];
  d.managementIssues=[{id:'heart',title:'심장·호흡기 평가 필요',status:'followup',finding:'기존 소견',timing:'목적: 임상 진찰과 혈압 평가를 통합합니다.\n권고 시점: 3개월 단위 추적관찰 추천드립니다.\n조기 상담 기준: 호흡이 힘들면 조기에 상담이 필요합니다.',tests:'',links:[],confirmed:false},
   {id:'bp',title:'혈압 상승 추적',status:'followup',finding:'기존 소견',timing:'목적: 안정된 환경에서 혈압을 반복 측정합니다.\n권고 시점: 3개월 단위 심장과 함께 추적검사 추천드립니다.',tests:'',links:[],confirmed:false},
   ...Array.from({length:6},(_,i)=>({id:'other-'+i,title:'선택하지 않은 관리 '+i,timing:'증상 변화 시 재검 안내\n추가 관찰사항\n재검 권고사항',tests:'',links:[],confirmed:false}))];
  workflows=[{id:'shared',body:{kind:'healthcheck-template',title:'보존할 병원 공통 서식',species:'cat',examSelection:['physical'],labs:[]}}];
  return view.openRecord('record-1');
 });await summary(p);return p;
}
async function pick(p){const box=p.locator('.hc-followup-import');if(!await box.evaluate(e=>e.open))await box.locator('summary').click();for(const id of ['heart','bp'])await p.locator('[data-followup-import-pick='+id+']').check();await p.locator('[data-followup-import-apply]').click();}
async function save(p){await p.locator('[data-action=save]').click();await p.waitForFunction(()=>document.querySelector('[data-save-state]').textContent.includes('저장 완료'));}
for(const width of [390,1440]){
 test('selected source replaces the old same-title guidance in place without duplicate sections '+width,async t=>{
  const p=await fixture(width,t);await p.evaluate(()=>{
   const d=stored.body.healthcheckChart;
   d.followup='재검 날짜: 2027-01-05\n예정 검사: 직접 입력한 검사\n기존 공통 안내\n\n[선택하지 않은 질환]\n권고 시점: 기존 직접 작성 시점\n\n[심장·호흡기 평가 필요]\n목적: 임상 진찰과 혈압 평가를 통합합니다.\n권고 시점: 추후 결정\n조기 상담 기준: 호흡이 힘들면 조기에 상담이 필요합니다.\n\n[혈압 상승 추적]\n목적: 안정된 환경에서 혈압을 반복 측정합니다.\n권고 시점: 추후 결정\n\n[다른 안내]\n보존할 내용';
   d.followup+='\n\n[심장·호흡기 평가 필요]\n'+d.managementIssues[0].timing;
   return view.openRecord('record-1');
  });await summary(p);await pick(p);
  const memo=await p.locator('[data-prose=followup]').inputValue();assert.doesNotMatch(memo,/추후 결정/);assert.match(memo,/권고 시점: 3개월 단위 추적관찰 추천드립니다/);assert.match(memo,/권고 시점: 3개월 단위 심장과 함께 추적검사 추천드립니다/);
  assert.equal(memo.split('[심장·호흡기 평가 필요]').length,2);assert.equal(memo.split('[혈압 상승 추적]').length,2);assert.ok(memo.indexOf('[심장·호흡기 평가 필요]')<memo.indexOf('[다른 안내]'));assert.match(memo,/기존 공통 안내/);assert.match(memo,/\[선택하지 않은 질환\]\n권고 시점: 기존 직접 작성 시점/);assert.match(memo,/\[다른 안내\]\n보존할 내용/);
  assert.equal(await p.locator('[data-followup-date]').inputValue(),'2027-01-05');assert.equal(await p.locator('[data-followup-tests]').inputValue(),'직접 입력한 검사');assert.equal(await p.locator('[data-prose=followup]').evaluate(e=>document.activeElement===e),true);
  await save(p);await p.evaluate(()=>view.openRecord('record-1'));await summary(p);assert.equal(await p.locator('[data-prose=followup]').inputValue(),memo);await pick(p);assert.equal(await p.locator('[data-prose=followup]').inputValue(),memo);
 });
 test('narrative rechecks update guidance, reveal results and persist without invented dates '+width,async t=>{
  const p=await fixture(width,t);await pick(p);
  assert.equal(await p.locator('[data-followup-tests]').inputValue(),'');assert.equal(await p.locator('[data-followup-date]').inputValue(),'');
  const memo=await p.locator('[data-prose=followup]').inputValue();assert.match(memo,/\[심장·호흡기 평가 필요\]\n목적:/);assert.match(memo,/3개월 단위/);assert.match(memo,/\[혈압 상승 추적\]/);assert.doesNotMatch(memo,/재검 시점: 목적:|선택하지 않은 관리/);
  assert.equal(await p.locator('[data-prose=followup]').isVisible(),true);assert.match(await p.locator('[data-followup-import-status]').innerText(),/구체적인 날짜는 지정하지 않았습니다/);
  assert.equal(await p.locator('[data-prose=followup]').evaluate(e=>{const r=e.getBoundingClientRect();return document.activeElement===e&&r.top>=0&&r.bottom<=innerHeight;}),true);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if(process.env.HC_REVIEW_DIR)await p.screenshot({path:path.join(process.env.HC_REVIEW_DIR,'followup-import-'+width+'.png')});
  await pick(p);assert.equal(await p.locator('[data-prose=followup]').inputValue(),memo);assert.match(await p.locator('[data-followup-import-status]').innerText(),/이미 반영/);
  await save(p);await p.evaluate(()=>view.openRecord('record-1'));await summary(p);assert.equal(await p.locator('[data-prose=followup]').inputValue(),memo);assert.equal(await p.locator('[data-followup-tests]').inputValue(),'');
 });
 test('existing date, notes, source prose, labs and shared forms survive narrative import '+width,async t=>{
  const p=await fixture(width,t);await p.evaluate(()=>{const d=stored.body.healthcheckChart;d.followup='재검 날짜: 2027-01-05\n예정 검사: 요검사\n직접 입력한 안내\n\n[심장·호흡기 평가 필요]\n'+d.managementIssues[0].timing;return view.openRecord('record-1');});await summary(p);
  const before=await p.evaluate(()=>structuredClone({chart:stored.body.healthcheckChart,workflows}));await p.locator('[data-prose=summary]').fill('저장 전 작성 중 소견');await pick(p);
  assert.equal(await p.locator('[data-followup-date]').inputValue(),'2027-01-05');assert.equal(await p.locator('[data-followup-tests]').inputValue(),'요검사');
  const memo=await p.locator('[data-prose=followup]').inputValue();assert.ok(memo.startsWith('직접 입력한 안내'));assert.equal(memo.split('[심장·호흡기 평가 필요]').length,2);assert.match(await p.locator('[data-followup-import-status]').innerText(),/기존 재검 날짜는 유지/);
  await save(p);const after=await p.evaluate(()=>({chart:stored.body.healthcheckChart,workflows,calls}));
  for(const k of ['management','managementIssues','exams','labs'])assert.deepEqual(after.chart[k],before.chart[k]);assert.equal(after.chart.summary,'저장 전 작성 중 소견');assert.deepEqual(after.workflows,before.workflows);
  assert.deepEqual(after.calls.filter(x=>/healthcheck-summary|lab-import|workflows/.test(x.url)&&x.b),[]);
 });
}
