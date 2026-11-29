const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');let browser;
const {setup,start}=require('./helpers/healthcheck-ui.cjs')(()=>browser);
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(()=>browser?.close());
async function go(p){if(await p.locator('[data-step=additional]').isVisible())await p.locator('[data-step=additional]').click();else await p.locator('[data-compact-nav]').selectOption('additional');}
async function fixture(width,t){const {p,errors}=await setup(width);t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});await p.route('**/*',r=>r.abort());await p.addStyleTag({path:path.resolve(__dirname,'../clinic-calm.css')});await p.evaluate(()=>document.body.classList.add('clinic-calm'));await start(p);return p;}
for(const width of [390,1440]){
 test('visible cardiac shortcuts, aliases and preview preserve existing values through add/save/reopen '+width,async t=>{
  const p=await fixture(width,t);await p.evaluate(()=>{stored.body.healthcheckChart.labs=[HealthcheckRecord.row({name:'NT-proBNP',group:'심장표지자',value:'123',unit:'pmol/L',reference:'직접 수정 범위',confirmed:true,date:'2025-01-02',source:'기존 검사실'})];return view.openRecord('record-1');});
  await p.locator('[data-field=history]').fill('작성 중 문진 유지');await go(p);
  assert.equal(await p.locator('[data-extra-kind]').count(),3);assert.ok(await p.locator('[data-extra-kind="심장표지자"]').isVisible());assert.equal(await p.locator('.hc-manual-entry').isVisible(),false);
  const callsBefore=await p.evaluate(()=>calls.length);await p.locator('[data-extra-search]').fill('  nt pro-bnp  ');assert.equal(await p.locator('[data-extra-kind]').count(),1);assert.equal(await p.evaluate(()=>calls.length),callsBefore);
  await p.locator('[data-extra-search]').fill('트로포닌');await p.locator('[data-extra-kind="심장표지자"]').click();
  assert.ok(await p.locator('[data-manual-extra-preview] table').isVisible());assert.equal(await p.locator('[data-manual-extra]').inputValue(),'심장표지자');assert.equal(await p.locator('[data-row]').count(),1);
  await p.locator('[data-manual-extra-add]').click();assert.equal(await p.locator('[data-row]').count(),2);
  const old=p.locator('[data-row]').filter({has:p.locator('[data-lab=name][value="NT-proBNP"]')});assert.equal(await old.locator('[data-lab=value]').inputValue(),'123');assert.equal(await old.locator('[data-lab=reference]').inputValue(),'직접 수정 범위');
  await p.locator('[data-extra-kind="심장표지자"]').click();await p.locator('[data-manual-extra-add]').click();assert.equal(await p.locator('[data-row]').count(),2);
  await p.locator('[data-action=save]').click();await p.waitForFunction(()=>stored.body.healthcheckChart.labs.length===2);await p.evaluate(()=>view.openRecord('record-1'));await go(p);
  const saved=await p.evaluate(()=>stored.body.healthcheckChart);assert.equal(saved.history,'작성 중 문진 유지');assert.equal(saved.labs[0].value,'123');assert.equal(saved.labs[0].reference,'직접 수정 범위');assert.equal(saved.labs[0].confirmed,true);assert.equal(saved.labs[0].date,'2025-01-02');assert.equal(saved.labs[1].value,'');
  assert.equal(await p.evaluate(()=>calls.filter(c=>/lab-import|healthcheck-summary/.test(c.url)).length),0);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.screenshot({path:path.resolve(__dirname,'../../extra-finder-'+width+'.png'),fullPage:true});
 });
 test('all bundles, keyboard choice, no results, custom entry and permissions '+width,async t=>{
  const p=await fixture(width,t);await startExtra();
  async function startExtra(){await go(p);}
  await p.locator('[data-extra-all]').click();assert.equal(await p.locator('[data-extra-kind]').count(),7);await p.locator('[data-extra-search]').fill('코르티솔');assert.equal(await p.locator('[data-extra-kind]').count(),3);
  await p.locator('[data-extra-search]').fill('사상충');await p.locator('[data-extra-kind="감염성 검사"]').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('[data-manual-extra]').inputValue(),'감염성 검사');assert.ok(await p.locator('[data-manual-extra-preview] table').isVisible());
  await p.locator('[data-extra-search]').fill('일치하지않는검사');assert.equal(await p.locator('[data-extra-kind]').count(),0);assert.match(await p.locator('[data-extra-results]').innerText(),/일치하는 검사 묶음이 없습니다/);
  await p.locator('[data-extra-custom]').click();assert.equal(await p.locator('[data-row]').count(),1);await p.locator('[data-lab=name]').fill('사용자 검사');await p.locator('[data-lab=name]').blur();
  await p.locator('[data-extra-search]').fill('BNP');await p.evaluate(()=>{editable=false;view.sync();});assert.ok(await p.locator('[data-extra-kind="심장표지자"]').isDisabled());await p.locator('[data-extra-kind="심장표지자"]').evaluate(b=>b.click());assert.equal(await p.locator('[data-row]').count(),1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 });
}
