module.exports=function({test,assert,fixture,card,saved,changeSalaryBasis,payrollNames}){
 const fixed=amount=>[{name:'기본급',amount,calculation:'월 기본급'},{name:'식대',amount:200000,calculation:'월 식대'}];
 async function setup(t,width,month){
  const f=await fixture(t,width),p=f.p,id='account:staff';await card(p);await saved(p);await changeSalaryBasis(f,fixed(2500000));
  const field=k=>p.locator('[data-extra='+k+']'),monthView=async m=>{await field('month').fill(m);await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+m}).waitFor();};
  await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await monthView(month);await p.locator('[data-pay-start]').click();await field('payDate').fill(month+'-25');
  const save=async()=>{await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();};
  const reopen=async()=>{await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-month]').waitFor();await monthView(month);await p.locator('[data-pay-save]').waitFor();};
  const amount=async name=>{const i=(await payrollNames(p,'deduct')).indexOf(name);assert.notEqual(i,-1,name);return field('deductAmount'+i);};
  const read=()=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
  return {f,p,field,monthView,amount,save,reopen,read};
 }
 test('payroll reconciliation leaves an empty automatic draft and a new manual draft free of pending defaults',async t=>{
  const f=await fixture(t,820),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill('2026-11');await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · 2026-11'}).waitFor();await p.locator('[data-pay-start]').click();
  const pending=p.locator('[data-pending-deductions]');assert.equal(await pending.isVisible(),false);assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);
  await p.locator('[data-deduction-panel] summary').click();await p.locator('[data-estimate-stop]').click();await p.locator('[data-extra=earnAmount0]').fill('2500000');await p.locator('[data-extra=earnCalculation0]').fill('월 급여');assert.equal(await pending.isVisible(),false);await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();const x=await f.api('GET',null,f.owner,'id=account:staff&month=2026-11&payroll=1');assert.deepEqual(Array.from(x.draft.pendingDeductions),[]);assert.equal(x.draft.estimateActive,false);
 });
 test('payroll reconciliation recognizes a pre-upgrade automatic draft; loading makes no write',async t=>{
  const {p,field,amount,save,monthView}=await setup(t,820,'2027-01');await save();
  await p.route('**/personnel?**',async route=>{const resp=await route.fetch(),data=await resp.json();if(data.draft)delete data.draft.pendingDeductions;await route.fulfill({response:resp,json:data});});
  await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-month]').waitFor();await monthView('2027-01');assert.match(await p.locator('[data-pending-deductions]').innerText(),/고용보험/);assert.equal(await (await amount('고용보험')).inputValue(),'');assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 });
 for(const width of [390,1440]){
  test('payroll reconciliation prevents missing net deductions after an unsupported allowance, even if estimates are paused '+width,async t=>{
   const {p,field,amount,save,reopen,read}=await setup(t,width,'2026-11');const pending=p.locator('[data-pending-deductions]');
   assert.equal(await pending.isVisible(),false);await (await amount('국민연금')).fill('0');await field('deductCalculation0').fill('이번 달 미가입 확인');
   await p.locator('[data-add=earn]').click();await field('earnName2').fill('연장수당');await field('earnCalculation2').fill('가상 근무수당');await field('earnAmount2').fill('100000');
   const missing=['건강보험','고용보험','장기요양보험료','소득세','지방소득세'];for(const name of missing)assert.ok((await pending.innerText()).includes(name));
   assert.equal(await (await amount('국민연금')).inputValue(),'0');assert.equal(await (await amount('건강보험')).inputValue(),'');assert.equal(await p.locator('[data-pay-confirm]').isDisabled(),true);
   await save();let state=(await read()).draft;assert.deepEqual(Array.from(state.pendingDeductions).sort(),missing.slice().sort());assert.equal(state.estimateActive,true);
   await reopen();assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);await p.locator('[data-deduction-enable]').click();await p.locator('[data-deduction-panel] summary').click();await p.locator('[data-estimate-stop]').click();
   assert.equal(await pending.isVisible(),true);await save();assert.equal((await read()).draft.estimateActive,false);await reopen();assert.equal(await pending.isVisible(),true);assert.equal(await p.locator('[data-pay-confirm]').isDisabled(),true);
   for(const name of missing){assert.equal(await (await amount(name)).inputValue(),'');}assert.equal(await (await amount('국민연금')).inputValue(),'0');for(const name of missing){await (await amount(name)).fill('0');}assert.equal(await pending.isVisible(),false);assert.equal(await p.locator('[data-pay-confirm]').isEnabled(),true);
  });
  test('payroll reconciliation recalculates dependent tax on saved direct edit and preserves manual zero '+width,async t=>{
   const {p,field,amount,save,reopen,read}=await setup(t,width,'2026-11');await (await amount('국민연금')).fill('0');await save();await reopen();
   assert.equal(await (await amount('지방소득세')).inputValue(),'3560');await (await amount('소득세')).fill('20000');assert.equal(await (await amount('지방소득세')).inputValue(),'2000');assert.equal(await (await amount('국민연금')).inputValue(),'0');await save();await reopen();
   await (await amount('지방소득세')).fill('0');await (await amount('소득세')).fill('10000');assert.equal(await (await amount('지방소득세')).inputValue(),'0');await save();assert.equal((await read()).draft.deductions.find(x=>x.name==='지방소득세').amount,0);
  });
  test('payroll reconciliation applies selected salary term to saved machine deductions only '+width,async t=>{
   const {p,f,field,amount,save,reopen}=await setup(t,width,'2026-11');await (await amount('소득세')).fill('0');await save();await changeSalaryBasis(f,fixed(3000000));await reopen();
   assert.equal(await p.locator('[data-basis-choice]').count(),1);await p.locator('[data-basis-choice]').check();await p.locator('[data-basis-apply]').click();assert.equal(await field('earnAmount0').inputValue(),'3000000');assert.equal(await (await amount('국민연금')).inputValue(),'142500');assert.equal(await (await amount('소득세')).inputValue(),'0');assert.equal(await (await amount('지방소득세')).inputValue(),'0');
  });
  test('payroll reconciliation keeps outstanding insurance on reopen and explicitly resolves 0 before final '+width,async t=>{
   const {p,field,amount,save,reopen,read}=await setup(t,width,'2027-01');const pending=p.locator('[data-pending-deductions]');assert.match(await pending.innerText(),/고용보험/);assert.equal(await p.locator('[data-pay-confirm]').isDisabled(),true);await save();assert.deepEqual(Array.from((await read()).draft.pendingDeductions),['고용보험']);await reopen();assert.match(await pending.innerText(),/고용보험/);assert.equal(await (await amount('고용보험')).inputValue(),'');assert.match(await p.locator('[data-pay-total]').innerText(),/예상 실지급/);assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);await (await amount('고용보험')).fill('0');assert.equal(await pending.isVisible(),false);await p.locator('[data-pay-confirm]').check();await field('confirmReason').fill('가상 정산 확인');await p.locator('[data-pay-finalize]').click();await p.locator('[data-slip-print]').waitFor();assert.equal((await read()).versions.at(-1).deductions.find(x=>x.name==='고용보험').amount,0);
  });
  test('payroll reconciliation next-month employee preferences are opt-in, with no copied wage or deduction amount '+width,async t=>{
   const {p,field,amount,monthView,save,reopen,read}=await setup(t,width,'2026-10');await p.locator('[data-deduction-panel] summary').click();await p.locator('[data-estimate=mealExempt]').selectOption('0');await p.locator('[data-estimate=family]').fill('3');await p.locator('[data-estimate=children]').fill('1');await p.locator('[data-estimate=percent]').selectOption('80');await (await amount('국민연금')).fill('0');await field('note').fill('이 달만의 안내');assert.equal((await read()).nextDeductionPreference,null);
   await p.locator('[data-preference-apply]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.equal(await (await amount('국민연금')).inputValue(),'0');assert.equal(await field('note').inputValue(),'이 달만의 안내');const state=await read();assert.equal(state.deductionPreference,null);assert.deepEqual(JSON.parse(JSON.stringify(state.nextDeductionPreference)),{mealExempt:false,family:3,children:1,percent:80});
   await save();await monthView('2026-11');await p.locator('[data-pay-start]').click();await p.locator('[data-deduction-panel] summary').click();assert.deepEqual(await Promise.all(['mealExempt','family','children','percent'].map(k=>p.locator('[data-estimate='+k+']').inputValue())),['0','3','1','80']);assert.notEqual(await (await amount('국민연금')).inputValue(),'0');assert.equal(await field('note').inputValue(),'');assert.equal(await p.locator('[data-preference-apply]').isDisabled(),true);
  });
 }
};
