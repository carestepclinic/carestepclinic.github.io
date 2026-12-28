const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),apiRoot=process.env.TRAINING_WORKER_ROOT;let browser,server,url,base,serial=0;const sessions=new Map();
before(async()=>{({fixture:base}=await import(pathToFileURL(path.join(apiRoot,'test/helpers/personnel-fixture.mjs')).href));server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://local');try{const m=u.pathname.match(/^\/test\/(\d+)\/(personnel|attendance)$/);if(m){const f=sessions.get(m[1]);let text='';for await(const c of req)text+=c;const b=text?JSON.parse(text):null,r=m[2]==='personnel'?await f.api(req.method,b,f.actor,u.search.slice(1)):await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance'+u.search,{method:req.method,...(b?{body:JSON.stringify(b)}:{})}),f.env,f.actor);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(r));return;}if(u.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:16px;font-family:Arial}*{box-sizing:border-box}</style><link rel="stylesheet" href="/clinic-personnel.css"><div id="root"></div><script src="/clinic-dialog.js"></script><script src="/clinic-payroll-estimate.js"></script><script src="/clinic-staff-essentials.js"></script><script src="/clinic-personnel-payroll.js"></script><script src="/clinic-employment-contract.js"></script><script src="/clinic-personnel.js"></script><script src="/practice-tools.js"></script><script>let identity='a',failPost=false,failGet=false;let nav=null;const calls=[];const adapter={ready:()=>true,identity:()=>identity,can:()=>false,patient:()=>null,clinicName:()=> '가상 병원',hospital:()=>({name:'가상 동물병원',address:'가상 사업장 주소',director:'가상 대표자',phone:'000-000-0000'}),navigate:(...v)=>{nav=v},request:async(p,o={})=>{calls.push([p,o.method]);if(failPost&&o.method==='POST'){failPost=false;throw Error('시험 저장 실패')}if(failGet&&(!o.method||o.method==='GET')){failGet=false;throw Error('시험 조회 실패')}const r=await fetch('/test/${u.searchParams.get('id')}'+p,o),d=await r.json();if(!r.ok)throw Object.assign(Error(d.error),{status:r.status});return d;}};const view=${u.searchParams.has('shell')?'PracticeTools':'ClinicPersonnel'}.mount(document.getElementById('root'),adapter);${u.searchParams.has('shell')?"view.prepareTab('personnel');":''}view.open();</script></html>`);return;}const f=path.join(root,u.pathname.slice(1));if(!f.startsWith(root)||!fs.existsSync(f)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(f));}catch(e){res.writeHead(e.statusCode||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
async function fixture(t,width=1440,role='owner',shell=false){const f=base(t),id=String(++serial);f.actor=f[role];sessions.set(id,f);t.after(()=>sessions.delete(id));const p=await browser.newPage({viewport:{width,height:960}});p.setDefaultTimeout(6500);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());await p.goto(url+'/?id='+id+(shell?'&shell=1':''));await p.locator('[data-people]').waitFor();t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});return {...f,p};}
async function card(p,id='account:staff'){await p.locator('[data-person="'+id+'"]').click();await p.locator('[name=name]').waitFor();}
test('manager payroll entry selects employee and month and preserves an existing card draft',async t=>{
 const {p,post}=await fixture(t,1440,'owner',true);
 await post({action:'save',id:'account:staff',person:{name:'가상 급여 직원'}});
 await p.evaluate(()=>view.open({personnelPayroll:true}));
 const entry=p.locator('[data-payroll-entry]');
 await entry.getByLabel('직원 선택').selectOption('account:staff');
 await entry.getByLabel('급여 월').fill('2026-12');
 await entry.getByRole('button',{name:'급여 열기'}).click();
 await p.locator('.personnel-tabs [data-tab=payroll][aria-pressed=true]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-12');
 await p.locator('.personnel-tabs [data-tab=basic]').click();
 await p.locator('[name=phone]').fill('저장 전 연락처');
 await p.evaluate(()=>view.open({personnelPayroll:true}));
 await p.locator('.personnel-tabs [data-tab=payroll][aria-pressed=true]').waitFor();
 await p.locator('.personnel-tabs [data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'저장 전 연락처');
 assert.equal(await p.evaluate(()=>calls.some(([,method])=>method==='POST')),false);
});
test('self-only payroll entry opens only the signed-in employee statement at 320px',async t=>{
 const {p}=await fixture(t,320,'staff',true);
 await p.evaluate(()=>view.open({personnelPayroll:true}));
 const payroll=p.locator('.personnel-tabs [data-tab=payroll][aria-pressed=true]');
 await payroll.waitFor();
 assert.equal(await payroll.innerText(),'내 임금명세서');
 assert.equal(await p.locator('[data-payroll-entry] [name=employee]').count(),0);
 const requests=await p.evaluate(()=>calls.map(([path])=>path));
 assert.deepEqual(requests.filter(path=>/^\/personnel\?id=/.test(path)),['/personnel?id=account%3Astaff']);
});
for(const width of [390,1440])test('standard employment contract uses saved wage lines and the same print sheet '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',address:'가상 직원 주소',phone:'000-111-2222',job:'외래 진료 지원',contractStart:'2027-01-05'}});
 for(const [effective,amount] of [['2026-11-01',2000000],['2027-01-01',2300000],['2027-02-01',2600000]]){
  await f.post({action:'salary.term.save',id,term:{effective,reason:'가상 급여 기준',lines:[
   {name:'기본급',amount,calculation:'월 정액'},{name:'식대',amount:200000,calculation:'월 식대'}
  ]}});
 }
 await p.reload();
 await card(p);
 await p.locator('[name=phone]').fill('저장 전 직원 연락처');
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 await dialog.waitFor();
 assert.equal(await field('employer').inputValue(),'가상 동물병원');
 assert.equal(await field('representative').inputValue(),'가상 대표자');
 assert.equal(await field('workerPhone').inputValue(),'000-111-2222');
 assert.equal(await field('start').inputValue(),'2027-01-05');
 assert.match(await dialog.locator('[data-contract-source]').innerText(),/2027-01-01/);
 assert.deepEqual(await dialog.locator('[data-pay-field=amount]').evaluateAll(rows=>rows.map(row=>row.value)),['2300000','200000']);
 await field('size').selectOption(width===390?'small':'standard');
 await field('type').selectOption(width===390?'part':'fixed');
 if(width===390){
  assert.equal(await field('end').isVisible(),false);
  assert.equal(await field('partTerm').evaluate(e=>e.validity.valueMissing),true);
  await field('partTerm').selectOption('fixed');
  assert.equal(await field('end').evaluate(e=>e.validity.valueMissing),true);
 }
 assert.equal(await field('end').isVisible(),true);
 await field('end').fill('2027-06-30');
 if(width===390){
  await field('partTerm').selectOption('indefinite');
  assert.equal(await field('end').isVisible(),false);
  await field('partTerm').selectOption('fixed');
  assert.equal(await field('end').inputValue(),'2027-06-30');
 }
 await field('payDay').fill('매월 25일');
 await field('method').fill('근로자 본인 계좌 이체');
 await field('extra').fill('가상 추가 약정 <원문>');
 await field('extraLeave').fill('병원 개원기념일은 별도 유급휴일');
 const monday=dialog.locator('[data-contract-shift="0"]');
 await monday.getByRole('checkbox').check();
 await monday.locator('[data-shift=start]').fill('22:00');
 await monday.locator('[data-shift=end]').fill('05:00');
 await monday.locator('[data-shift=restStart]').fill('02:00');
 await monday.locator('[data-shift=restEnd]').fill('02:30');
 await dialog.locator('[data-contract-shift="1"]').getByRole('checkbox').check();
 await dialog.locator('[data-contract-copy-hours]').click();
 await field('weeklyHoliday').selectOption('agreement');
 await dialog.getByRole('button',{name:'미리보기',exact:true}).click();
 assert.equal(await field('weeklyHolidayRule').evaluate(e=>e.validity.valueMissing),true);
 assert.equal(await dialog.locator('[data-contract-sheet]').count(),0);
 await field('weeklyHolidayRule').fill('주휴일은 확정한 주간 근무표에 표시한다.');
 await field('weeklyHoliday').selectOption('0');
 assert.equal(await field('weeklyHolidayRule').isVisible(),false);
 await field('weeklyHoliday').selectOption('agreement');
 assert.equal(await field('weeklyHolidayRule').inputValue(),'주휴일은 확정한 주간 근무표에 표시한다.');
 await dialog.getByRole('button',{name:'미리보기',exact:true}).click();
 const paper=dialog.locator('[data-contract-sheet]');
 await paper.waitFor();
 assert.match(await paper.innerText(),/기본급[\s\S]*2,300,000원[\s\S]*식대[\s\S]*200,000원/);
 assert.match(await paper.innerText(),/다음 날 05:00[\s\S]*다음 날 02:00/);
 assert.match(await paper.innerText(),/주 소정근로시간 13시간/);
 assert.match(await paper.innerText(),/가상 추가 약정 <원문>/);
 assert.match(await paper.innerText(),width===390?/상시 5인 미만[\s\S]*단시간|단시간[\s\S]*상시 5인 미만/:/기간제[\s\S]*상시 5인 이상/);
 const statutory=paper.getByRole('row',{name:/법정 휴일·휴가/});
 assert.match(await statutory.innerText(),/5월 1일 노동절/);
 assert.match(await statutory.innerText(),/평균 주 소정근로시간이 15시간 미만/);
 assert.match(await statutory.innerText(),/교대 주휴일 지정 기준 · 주휴일은 확정한 주간 근무표에 표시한다/);
 assert.doesNotMatch(await statutory.innerText(),/개원기념일/);
 const agreement=paper.getByRole('row',{name:/별도 약정 휴일·휴가/});
 assert.match(await agreement.innerText(),/개원기념일/);
 assert.doesNotMatch(await agreement.innerText(),/확정한 주간 근무표/);
 assert.equal((await statutory.innerText()).includes('법정 적용 요건을 충족하면 소정근로일과 겹치는'),width===1440);
 assert.match(await paper.innerText(),/2027-01-05 ~ 2027-06-30/);
 assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
 await p.evaluate(()=>{
  const append=document.body.append.bind(document.body);
  document.body.append=(...nodes)=>{
   append(...nodes);
   for(const node of nodes)if(node.matches?.('iframe.personnel-contract-print')){
    node.contentWindow.print=()=>{window.printedContract=node.contentDocument.querySelector('[data-contract-sheet]').innerText;};
   }
  };
 });
 await dialog.getByRole('button',{name:'인쇄 · PDF 저장'}).click();
 await p.waitForFunction(()=>!!window.printedContract);
 assert.equal(await p.evaluate(()=>window.printedContract),await paper.innerText());
 const printHtml=await p.locator('iframe.personnel-contract-print').contentFrame().locator('html').evaluate(node=>node.outerHTML);
 const printPage=await browser.newPage({viewport:{width:960,height:1100}});
 try{
  await printPage.setContent('<!doctype html>'+printHtml);
  const pdf=await printPage.pdf({preferCSSPageSize:true,printBackground:true});
  assert.match(pdf.toString('latin1'),/^%PDF-/);
  assert.match(pdf.toString('latin1'),/\/MediaBox\s*\[0 0 59[45](?:\.\d+)? 84[12](?:\.\d+)?\]/);
 }finally{await printPage.close();}
 await dialog.getByRole('button',{name:'작성으로 돌아가기'}).click();
 await field('type').selectOption('indefinite');
 assert.equal(await field('end').isVisible(),false);
 await field('start').fill('2027-02-01');
 const offer=dialog.locator('[data-contract-offer]');
 await offer.waitFor();
 assert.match(await offer.innerText(),/2027-01-01[\s\S]*2027-02-01/);
 assert.match(await offer.getByRole('row',{name:/기본급/}).innerText(),/2,300,000원[\s\S]*2,600,000원/);
 assert.equal(await dialog.locator('[data-pay-field=amount]').first().inputValue(),'2300000');
 assert.equal(await offer.getByRole('button',{name:'선택한 항목 반영'}).isDisabled(),true);
 await offer.getByRole('checkbox',{name:'기본급 반영'}).check();
 await offer.getByRole('button',{name:'선택한 항목 반영'}).click();
 await offer.waitFor({state:'hidden'});
 assert.equal(await dialog.locator('[data-pay-field=amount]').first().inputValue(),'2600000');
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.locator('[data-open-employment-contract]').click();
 await dialog.waitFor();
 assert.equal(await field('extra').inputValue(),'가상 추가 약정 <원문>');
 assert.equal(await field('weeklyHolidayRule').inputValue(),'주휴일은 확정한 주간 근무표에 표시한다.');
 assert.equal(await field('extraLeave').inputValue(),'병원 개원기념일은 별도 유급휴일');
 assert.equal(await field('start').inputValue(),'2027-02-01');
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'저장 전 직원 연락처');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const width of [390,1440])test('standard employment contract continues to dates, signed upload and manual delivery '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',filename='가상 서명본.pdf';
 const date='2026-12-02',start='2027-01-03',end='2027-12-31';
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await f.post({action:'save',id,person:{name:'가상 직원',job:'진료 보조',contractStart:'2026-01-01',contractEnd:'2026-12-31'}});
 await f.post({action:'document.add',id,name:filename,employeeAccess:true,
  dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 legacy signed file').toString('base64')});
 const old=(await read()).card.documents[0];
 await f.post({action:'contract.record',id,contract:{signedOn:'2026-01-01',start:'2026-01-01',end:'2026-12-31',documentId:old.id}});
 const priorContract=(await read()).card.staffRecords.contracts[0];
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 const registration=name=>panel.locator('[data-staff-field="'+name+'"]');
 if(width===390){
  await panel.locator(':scope > summary').click();
  await registration('signedOn').fill('2026-12-03');
  await registration('end').fill('');
 }
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 await field('size').selectOption('standard');
 await field('type').selectOption('fixed');
 await field('signed').fill(date);
 await field('start').fill(start);
 await field('end').fill(end);
 await field('extra').fill('보존할 가상 근로계약 약정');
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.getByRole('button',{name:'작성한 계약으로 등록 이어가기',exact:true}).click();
 await registration('signedOn').waitFor();
 assert.equal(await registration('signedOn').inputValue(),width===390?'2026-12-03':date);
 assert.equal(await registration('start').inputValue(),start);
 assert.equal(await registration('end').inputValue(),width===390?'':end);

 if(width===390)await p.evaluate(()=>failGet=true);
 const chooser=p.waitForEvent('filechooser');
 await panel.getByRole('button',{name:'서명본 올리기',exact:true}).click();
 await (await chooser).setFiles({name:filename,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 new synthetic signed file')});
 if(width===390){
  const retry=panel.getByRole('button',{name:'문서 목록 다시 불러오기',exact:true});
  await retry.waitFor();
  assert.equal(await panel.getByRole('button',{name:'계약 이력 등록',exact:true}).isDisabled(),true);
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);
  await retry.click();
 }
 await p.locator('[data-personnel-status]').filter({hasText:'서명본을 선택했습니다'}).waitFor();
 const attached=(await read()).card.documents.find(doc=>doc.id!==old.id);
 assert.equal(attached.name,filename);
 assert.equal(attached.employeeAccess,false);
 assert.equal((await read()).card.documents.find(doc=>doc.id===old.id).employeeAccess,true);
 assert.equal(await registration('documentId').inputValue(),attached.id);
 assert.equal(await registration('signedOn').inputValue(),width===390?'2026-12-03':date);
 assert.equal(await registration('start').inputValue(),start);
 assert.equal(await registration('end').inputValue(),width===390?'':end);
 assert.equal(await p.locator('[data-tab=employment]').getAttribute('aria-pressed'),'true');
 assert.equal((await read()).card.staffRecords.contracts.length,1);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);

 await panel.getByRole('button',{name:'계약 이력 등록',exact:true}).click();
 const deliveryLink=panel.getByRole('button',{name:'교부 기록 열기',exact:true});
 await deliveryLink.waitFor();
 const contract=(await read()).card.staffRecords.contracts.find(row=>row.id!==priorContract.id);
 assert.equal(contract.documentId,attached.id);
 assert.equal(contract.deliveries.length,0);
 await deliveryLink.click();
 const current=panel.locator('[data-contract-record="'+contract.id+'"]');
 const deliveryDate=current.locator('[data-staff-field^=delivery-]');
 const method=current.locator('[data-staff-field^=method-]');
 const save=current.getByRole('button',{name:'교부 기록 저장',exact:true});
 assert.equal(await current.locator('details').evaluate(el=>el.open),true);
 assert.equal(await panel.locator('[data-contract-record="'+priorContract.id+'"] details').evaluate(el=>el.open),false);
 assert.equal(await deliveryDate.inputValue(),'');
 assert.equal(await method.inputValue(),'');
 assert.equal(await save.isDisabled(),true);
 await deliveryDate.fill('2026-12-04');await method.selectOption('paper');await save.click();
 await current.locator('[data-delivery-result]').filter({hasText:'교부 기록을 저장했습니다.'}).waitFor();
 const records=(await read()).card.staffRecords.contracts;
 assert.equal(records.find(row=>row.id===priorContract.id).deliveries.length,0);
 assert.equal(records.find(row=>row.id===contract.id).deliveries[0].date,'2026-12-04');
 assert.equal(records.find(row=>row.id===contract.id).deliveries[0].method,'paper');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),3);
 await p.locator('[data-open-employment-contract]').click();
 assert.equal(await field('extra').inputValue(),'보존할 가상 근로계약 약정');
 assert.equal(await field('signed').inputValue(),date);
 assert.equal(await field('end').inputValue(),end);
});

test('standard employment contract refreshes imported dates while retaining direct edits and cleared dates',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'가상 진료 보조'}});
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const open=p.locator('[data-open-employment-contract]');
 const resume=p.getByRole('button',{name:'작성한 계약으로 등록 이어가기',exact:true});
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 const panel=p.locator('[data-staff-person=contracts]');
 const dates=name=>panel.locator('[data-staff-field="'+name+'"]');
 const close=async()=>{await dialog.getByRole('button',{name:'닫기',exact:true}).click();await dialog.waitFor({state:'hidden'});};
 await open.click();
 await field('size').selectOption('standard');
 await field('type').selectOption('fixed');
 await field('signed').fill('2026-12-01');
 await field('start').fill('2027-01-03');
 await field('end').fill('2027-12-31');
 await field('extra').fill('작성 중인 가상 특약');
 await close();
 await resume.click();
 assert.equal(await dates('signedOn').inputValue(),'2026-12-01');
 assert.equal(await dates('start').inputValue(),'2027-01-03');
 assert.equal(await dates('end').inputValue(),'2027-12-31');
 await dates('signedOn').fill('2026-12-02');
 await dates('end').fill('');
 await open.click();
 await field('signed').fill('2026-12-04');
 await field('start').fill('2027-02-01');
 await field('end').fill('2027-11-30');
 await close();
 await resume.click();
 assert.equal(await dates('signedOn').inputValue(),'2026-12-02');
 assert.equal(await dates('start').inputValue(),'2027-02-01');
 assert.equal(await dates('end').inputValue(),'');
 await open.click();
 assert.equal(await field('extra').inputValue(),'작성 중인 가상 특약');
 assert.equal(await field('end').inputValue(),'2027-11-30');
 await close();
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

test('standard employment contract opens current delivery history and preserves manually entered delivery drafts',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',phone:'010-0000-0000'}});
 await f.post({action:'document.add',id,name:'가상 서명 계약.pdf',
  dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic staff contract').toString('base64')});
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 const document=(await read()).card.documents[0];
 await p.reload();await card(p);
 await p.locator('[name=phone]').fill('작성 중인 연락처');
 await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const field=name=>panel.locator('[data-staff-field="'+name+'"]');
 await field('signedOn').fill('2026-12-02');
 await field('start').fill('2027-01-01');
 await field('documentId').selectOption(document.id);
 await panel.getByRole('button',{name:'계약 이력 등록',exact:true}).click();
 const shortcut=panel.getByRole('button',{name:'교부 기록 열기',exact:true});
 await shortcut.waitFor();
 const contract=(await read()).card.staffRecords.contracts[0];
 const current=panel.locator('[data-contract-record="'+contract.id+'"]');
 const details=current.locator('details');
 const date=details.locator('input[type=date]');
 const method=details.locator('select');
 const save=details.getByRole('button',{name:'교부 기록 저장',exact:true});
 await field('start').fill('2028-01-01');
 const addDelivery=(date,method)=>f.post({action:'contract.deliver',id,contractId:contract.id,date,method});
 await addDelivery('2026-12-04','paper');

 await p.evaluate(()=>failGet=true);
 await shortcut.click();
 const retry=details.getByRole('button',{name:'교부 기록 다시 불러오기',exact:true});
 await retry.waitFor();
 assert.equal(await save.isDisabled(),true);
 await retry.click();
 await current.getByText('2026-12-04 · 종이 교부',{exact:true}).waitFor();
 assert.equal(await date.inputValue(),'');
 assert.equal(await method.inputValue(),'');
 assert.equal(await save.isDisabled(),true);
 await date.fill('2026-12-06');
 await method.selectOption('electronic');

 await details.locator('summary').click();
 await addDelivery('2026-12-05','paper');
 await details.locator('summary').click();
 await current.getByText('2026-12-05 · 종이 교부',{exact:true}).waitFor();
 assert.equal(await date.inputValue(),'2026-12-06');
 assert.equal(await method.inputValue(),'electronic');
 assert.equal(await field('start').inputValue(),'2028-01-01');
 await save.click();
 await current.getByText('2026-12-06 · 전자문서 교부',{exact:true}).waitFor();
 const saved=(await read()).card.staffRecords.contracts[0];
 assert.equal(saved.deliveries.length,3);
 assert.equal(saved.documentId,document.id);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),2);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 연락처');
 await p.locator('[data-tab=employment]').click();
 if(await details.evaluate(el=>el.open))await details.locator('summary').click();
 sessions.get(new URL(p.url()).searchParams.get('id')).actor=f.staff;
 await details.locator('summary').click();
 await p.locator('[data-personnel-status]').filter({hasText:'교부 기록의 조회 권한을 확인해주세요'}).waitFor();
 assert.equal(await panel.count(),0);
});

test('standard employment contract compares a newer wage before printing and applies selected items only',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',date='2027-01-01';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'가상 직무',contractStart:date}});
 const term=(base,meal)=>({effective:date,reason:'가상 급여 기준',lines:[
  {name:'기본급',amount:base,calculation:'월 정액'},{name:'식대',amount:meal,calculation:'월 식대'}
 ]});
 await f.post({action:'salary.term.save',id,term:term(2500000,200000)});
 const updateWage=async (base,meal)=>{
  const state=await f.api('GET',null,f.owner,'id='+id),old=state.card.salaryTerms[0];
  await f.post({action:'salary.term.save',id,termId:old.id,expectedTerm:old,term:term(base,meal)});
 };
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 const button=name=>dialog.getByRole('button',{name,exact:true});
 const offer=dialog.locator('[data-contract-offer]');
 const paper=dialog.locator('[data-contract-sheet]');
 await field('size').selectOption('standard');
 await field('type').selectOption('part');
 await field('partTerm').selectOption('indefinite');
 await field('payDay').fill('매월 25일');
 await field('method').fill('계좌이체');
 await field('extraLeave').fill('가상 휴일 약정');
 await dialog.locator('[data-pay-field=amount]').nth(1).fill('240000');
 const row=dialog.locator('[data-contract-shift="0"]');
 await row.getByRole('checkbox').check();
 await row.locator('[data-shift=start]').fill('09:00');
 await row.locator('[data-shift=end]').fill('12:00');
 await button('미리보기').click();
 await paper.waitFor();
 assert.match(await paper.innerText(),/기간의 정함 없음/);
 await p.evaluate(()=>{
  const append=document.body.append.bind(document.body);
  window.contractPrints=[];
  document.body.append=(...nodes)=>{
   append(...nodes);
   for(const node of nodes)if(node.matches?.('iframe.personnel-contract-print')){
    node.contentWindow.print=()=>window.contractPrints.push(node.contentDocument.querySelector('[data-contract-sheet]').innerText);
   }
  };
 });
 const print=button('인쇄 · PDF 저장');
 await updateWage(2700000,210000);
 await print.click();
 await offer.waitFor();
 assert.equal(await print.isDisabled(),true);
 assert.equal(await p.evaluate(()=>window.contractPrints.length),0);
 assert.equal(await offer.locator('h3').evaluate(el=>el===document.activeElement),true);
 assert.match(await offer.getByRole('row',{name:/기본급/}).innerText(),/2,500,000원[\s\S]*2,700,000원/);
 assert.match(await offer.getByRole('row',{name:/식대/}).innerText(),/240,000원[\s\S]*210,000원/);
 assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
 await offer.getByRole('checkbox',{name:'기본급 반영'}).check();
 await button('선택한 항목 반영').click();
 await offer.waitFor({state:'hidden'});
 assert.match(await paper.innerText(),/기본급\s+2,700,000원[\s\S]*식대\s+240,000원/);
 await updateWage(2800000,210000);
 await print.click();
 await offer.waitFor();
 assert.match(await offer.getByRole('row',{name:/기본급/}).innerText(),/2,700,000원[\s\S]*2,800,000원/);
 assert.match(await offer.getByRole('row',{name:/기본급/}).innerText(),/최신 기준 변경/);
 assert.doesNotMatch(await offer.getByRole('row',{name:/식대/}).innerText(),/최신 기준 변경/);
 assert.equal(await offer.getByRole('checkbox',{name:'식대 반영'}).count(),0);
 assert.equal(await p.evaluate(()=>window.contractPrints.length),0);
 await button('작성한 급여 유지').click();
 await print.click();
 await p.waitForFunction(()=>window.contractPrints.length===1);
 assert.equal(await p.evaluate(()=>window.contractPrints[0]),await paper.innerText());
 assert.match(await paper.innerText(),/가상 휴일 약정/);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

test('standard employment contract preserves comparison choices across preview and resets only the updated wage line',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',next='2027-02-01';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'진료 보조',contractStart:'2027-01-01'}});
 const term=(date,base,meal)=>({effective:date,reason:'가상 급여 기준',lines:[
  {name:'기본급',amount:base,calculation:'월 정액'},{name:'식대',amount:meal,calculation:'월 식대'}
 ]});
 await f.post({action:'salary.term.save',id,term:term('2027-01-01',2200000,200000)});
 await f.post({action:'salary.term.save',id,term:term(next,2400000,230000)});
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 const button=name=>dialog.getByRole('button',{name,exact:true});
 await field('size').selectOption('standard');
 await field('type').selectOption('indefinite');
 await field('payDay').fill('매월 25일');
 await field('method').fill('계좌이체');
 const monday=dialog.locator('[data-contract-shift="0"]');
 await monday.getByRole('checkbox').check();
 await monday.locator('[data-shift=start]').fill('09:00');
 await monday.locator('[data-shift=end]').fill('12:00');
 await field('start').fill(next);
 const offer=dialog.locator('[data-contract-offer]');
 const paper=dialog.locator('[data-contract-sheet]');
 const base=offer.getByRole('checkbox',{name:'기본급 반영'});
 const meal=offer.getByRole('checkbox',{name:'식대 반영'});
 await base.check();
 await meal.check();
 await button('미리보기').click();
 await dialog.locator('[data-contract-preview-offer] [data-contract-offer]').waitFor();
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),true);
 assert.match(await paper.innerText(),/기본급\s+2,200,000원[\s\S]*식대\s+200,000원/);
 await button('작성으로 돌아가기').click();
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),true);
 const state=await f.api('GET',null,f.owner,'id='+id),old=state.card.salaryTerms.find(x=>x.effective===next);
 await f.post({action:'salary.term.save',id,termId:old.id,expectedTerm:old,term:term(next,2500000,230000)});
 await button('선택한 항목 반영').click();
 const changed=offer.getByRole('row',{name:/기본급/});
 await changed.getByText('최신 기준 변경',{exact:true}).waitFor();
 assert.match(await changed.innerText(),/2,500,000원/);
 assert.equal(await base.isChecked(),false);
 assert.equal(await meal.isChecked(),true);
 assert.equal(await offer.getByRole('row',{name:/식대/}).getByText('최신 기준 변경').count(),0);
 assert.equal(await dialog.locator('[data-pay-field=amount]').first().inputValue(),'2200000');
 await button('미리보기').click();
 await dialog.locator('[data-contract-preview-offer] [data-contract-offer]').waitFor();
 assert.equal(await base.isChecked(),false);
 assert.equal(await meal.isChecked(),true);
 await button('선택한 항목 반영').click();
 await offer.waitFor({state:'hidden'});
 assert.match(await paper.innerText(),/기본급\s+2,200,000원[\s\S]*식대\s+230,000원/);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

test('standard employment contract explains removed allowances and shows only current wage changes',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',next='2027-02-01';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'진료 보조',contractStart:'2027-01-01'}});
 const term=(effective,base,meal,{role=false,shift=false}={})=>({effective,reason:'가상 급여 기준',lines:[
  {name:'기본급',amount:base,calculation:'월 정액'},{name:'식대',amount:meal,calculation:'월 식대'},
  ...(role?[{name:'직책수당',amount:50000,calculation:'월 수당'}]:[]),
  ...(shift?[{name:'교대지원수당',amount:100000,calculation:'월 지원수당'}]:[])
 ]});
 await f.post({action:'salary.term.save',id,term:term('2027-01-01',2100000,200000,{role:true})});
 await f.post({action:'salary.term.save',id,term:term(next,2200000,220000,{role:true,shift:true})});
 const update=async (base,meal,options)=>{
  const state=await f.api('GET',null,f.owner,'id='+id),old=state.card.salaryTerms.find(x=>x.effective===next);
  await f.post({action:'salary.term.save',id,termId:old.id,expectedTerm:old,term:term(next,base,meal,options)});
 };
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 const button=name=>dialog.getByRole('button',{name,exact:true});
 await field('size').selectOption('standard');
 await field('type').selectOption('indefinite');
 await field('payDay').fill('매월 25일');
 await field('method').fill('계좌이체');
 await field('extra').fill('작성 중인 기타 약정');
 const monday=dialog.locator('[data-contract-shift="0"]');
 await monday.getByRole('checkbox').check();
 await monday.locator('[data-shift=start]').fill('09:00');
 await monday.locator('[data-shift=end]').fill('12:00');
 await field('start').fill(next);
 const offer=dialog.locator('[data-contract-offer]');
 const excluded=offer.locator('[data-contract-wage-excluded]');
 const base=offer.getByRole('checkbox',{name:'기본급 반영'});
 const meal=offer.getByRole('checkbox',{name:'식대 반영'});
 const allowance=offer.getByRole('checkbox',{name:'교대지원수당 반영'});
 const apply=button('선택한 항목 반영');
 await base.check();
 await meal.check();
 await allowance.check();

 await update(2200000,220000);
 await apply.click();
 await excluded.getByText('교대지원수당',{exact:true}).waitFor();
 assert.match(await excluded.innerText(),/최신 급여 기준에서 빠져 반영 대상에서 제외됐습니다/);
 assert.equal(await allowance.count(),0);
 const role=offer.getByRole('row',{name:/직책수당/});
 assert.match(await role.innerText(),/50,000원[\s\S]*최신 급여 기준에서 빠짐/);
 assert.equal(await role.getByRole('checkbox',{name:'직책수당 제외'}).isChecked(),false);
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),true);
 assert.equal(await offer.locator('[data-contract-wage-change]').count(),0);

 await update(2300000,220000);
 await apply.click();
 const baseRow=offer.getByRole('row',{name:/기본급/});
 const mealRow=offer.getByRole('row',{name:/식대/});
 await baseRow.getByText('2,300,000원 · 월 정액',{exact:true}).waitFor();
 assert.equal(await base.isChecked(),false);
 assert.equal(await meal.isChecked(),true);
 assert.equal(await offer.locator('[data-contract-wage-change]').count(),1);
 assert.match(await baseRow.innerText(),/최신 기준 변경/);
 await base.check();
 assert.equal(await offer.locator('[data-contract-wage-change]').count(),0);

 await update(2300000,240000,{shift:true});
 await apply.click();
 await mealRow.getByText('240,000원 · 월 식대',{exact:true}).waitFor();
 await excluded.waitFor({state:'hidden'});
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),false);
 assert.equal(await allowance.isChecked(),false);
 assert.doesNotMatch(await baseRow.innerText(),/최신 기준 변경/);
 assert.match(await mealRow.innerText(),/최신 기준 변경/);
 assert.match(await offer.getByRole('row',{name:/교대지원수당/}).innerText(),/최신 기준 변경/);
 await update(2300000,240000);
 await apply.click();
 await excluded.getByText('교대지원수당',{exact:true}).waitFor();
 assert.equal(await offer.locator('[data-contract-wage-change]').count(),0);
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),false);
 await meal.check();
 await button('미리보기').click();
 await dialog.locator('[data-contract-preview-offer] [data-contract-offer]').waitFor();
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),true);
 assert.match(await excluded.innerText(),/교대지원수당/);
 await apply.click();
 await offer.waitFor({state:'hidden'});
 const paper=await dialog.locator('[data-contract-sheet]').innerText();
 assert.match(paper,/기본급\s+2,300,000원[\s\S]*식대\s+240,000원[\s\S]*직책수당\s+50,000원/);
 assert.match(paper,/작성 중인 기타 약정/);
 assert.doesNotMatch(paper,/교대지원수당|반영 대상에서 제외/);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

test('standard employment contract resumes an unfinished wage comparison with the latest basis',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',next='2027-02-01';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'진료 보조',contractStart:'2027-01-01'}});
 const term=(effective,base,meal,allowance=false)=>({effective,reason:'가상 급여 기준',lines:[
  {name:'기본급',amount:base,calculation:'월 정액'},{name:'식대',amount:meal,calculation:'월 식대'},
  ...(allowance?[{name:'교대지원수당',amount:100000,calculation:'월 수당'}]:[])
 ]});
 await f.post({action:'salary.term.save',id,term:term('2027-01-01',2100000,200000)});
 await f.post({action:'salary.term.save',id,term:term(next,2200000,220000,true)});
 const update=async (base,allowance)=>{
  const state=await f.api('GET',null,f.owner,'id='+id),old=state.card.salaryTerms.find(x=>x.effective===next);
  await f.post({action:'salary.term.save',id,termId:old.id,expectedTerm:old,term:term(next,base,220000,allowance)});
 };
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 const open=p.locator('[data-open-employment-contract]');
 await open.click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const field=name=>dialog.locator('[name="'+name+'"]');
 const button=name=>dialog.getByRole('button',{name,exact:true});
 const close=async()=>{
  await button('닫기').click();
  await dialog.waitFor({state:'hidden'});
 };
 await field('size').selectOption('standard');
 await field('type').selectOption('indefinite');
 await field('payDay').fill('매월 25일');
 await field('method').fill('계좌이체');
 await field('extra').fill('작성 중인 기타 약정');
 const monday=dialog.locator('[data-contract-shift="0"]');
 await monday.getByRole('checkbox').check();
 await monday.locator('[data-shift=start]').fill('09:00');
 await monday.locator('[data-shift=end]').fill('12:00');
 await field('start').fill(next);
 const offer=dialog.locator('[data-contract-offer]');
 const excluded=offer.locator('[data-contract-wage-excluded]');
 const base=offer.getByRole('checkbox',{name:'기본급 반영'});
 const meal=offer.getByRole('checkbox',{name:'식대 반영'});
 const allowance=offer.getByRole('checkbox',{name:'교대지원수당 반영'});
 const apply=button('선택한 항목 반영');
 await base.check();await meal.check();await allowance.check();
 await update(2200000,false);
 await apply.click();
 await excluded.getByText('교대지원수당',{exact:true}).waitFor();
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),true);
 await close();

 await update(2300000,false);
 await p.evaluate(()=>failGet=true);
 await open.click();
 await p.locator('[data-contract-entry-status]').filter({hasText:'최신 인사카드를 조회하지 못했습니다'}).waitFor();
 assert.equal(await dialog.count(),0);
 await open.click();
 await offer.waitFor();
 assert.equal(await field('extra').inputValue(),'작성 중인 기타 약정');
 assert.equal(await field('start').inputValue(),next);
 assert.equal(await monday.locator('[data-shift=start]').inputValue(),'09:00');
 assert.equal(await dialog.locator('[data-pay-field=amount]').first().inputValue(),'2100000');
 assert.match(await excluded.innerText(),/교대지원수당[\s\S]*최신 급여 기준에서 빠져 반영 대상에서 제외됐습니다/);
 assert.equal(await meal.isChecked(),true);
 assert.equal(await base.isChecked(),false);
 const baseRow=offer.getByRole('row',{name:/기본급/});
 assert.match(await baseRow.innerText(),/2,300,000원/);
 assert.match(await baseRow.innerText(),/최신 기준 변경/);
 assert.equal(await offer.locator('[data-contract-wage-change]').count(),1);
 assert.equal(await offer.locator('h3').evaluate(el=>el===document.activeElement),true);
 await base.check();
 await close();

 await update(2300000,true);
 await open.click();
 await offer.waitFor();
 assert.equal(await excluded.isVisible(),false);
 assert.equal(await allowance.isChecked(),false);
 assert.equal(await base.isChecked(),true);
 assert.equal(await meal.isChecked(),true);
 assert.equal(await offer.locator('[data-contract-wage-change]').count(),1);
 assert.match(await offer.getByRole('row',{name:/교대지원수당/}).innerText(),/최신 기준 변경/);
 await button('미리보기').click();
 await dialog.locator('[data-contract-preview-offer] [data-contract-offer]').waitFor();
 await apply.click();
 await offer.waitFor({state:'hidden'});
 const paper=await dialog.locator('[data-contract-sheet]').innerText();
 assert.match(paper,/기본급\s+2,300,000원[\s\S]*식대\s+220,000원[\s\S]*작성 중인 기타 약정/);
 assert.doesNotMatch(paper,/교대지원수당/);
 await close();
 await open.click();
 await dialog.waitFor();
 assert.equal(await offer.isVisible(),false);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

test('standard employment contract compares only the latest start date after a slow lookup',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'가상 직무'}});
 await f.post({action:'salary.term.save',id,term:{
  effective:'2027-02-01',reason:'가상 급여 기준',lines:[{name:'기본급',amount:2200000,calculation:'월 정액'}]
 }});
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 const start=dialog.locator('[name=start]');
 await dialog.waitFor();
 await dialog.locator('[data-pay-field=name]').fill('수기 기본급');
 await dialog.locator('[data-pay-field=amount]').fill('2050000');
 let release, lookups=0;
 const held=new Promise(resolve=>{release=resolve;});
 await p.route('**/personnel?id=*',async route=>{
  if(++lookups===1)await held;
  await route.continue();
 });
 const requested=p.waitForRequest(request=>new URL(request.url()).searchParams.get('id')===id);
 try{
  await start.fill('2027-02-01');
  await requested;
  await start.fill('2027-03-01');
  await start.fill('2027-01-15');
 }finally{release();}
 const offer=dialog.locator('[data-contract-offer]');
 await offer.waitFor();
 assert.equal(lookups,2);
 assert.match(await offer.innerText(),/근로 시작일 2027-01-15[\s\S]*해당 시작일에 적용할 기준 없음/);
 assert.match(await offer.innerText(),/수기 기본급[\s\S]*2,050,000원/);
 assert.equal(await offer.getByRole('checkbox').count(),0);
 await offer.getByRole('button',{name:'작성한 급여 유지'}).click();
 assert.equal(await dialog.locator('[data-pay-field=amount]').inputValue(),'2050000');
});

test('standard employment contract preserves staff access limits and hides the form on revoked authorization',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',job:'진료 보조'}});
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-open-employment-contract]').click();
 const dialog=p.getByRole('dialog',{name:'근로계약서 작성'});
 await dialog.waitFor();
 sessions.get(new URL(p.url()).searchParams.get('id')).actor=f.staff;
 await dialog.locator('[name=start]').fill('2027-01-01');
 await dialog.locator('[data-contract-status]').filter({hasText:'권한을 확인할 수 없습니다'}).waitFor();
 assert.equal(await dialog.locator('form').count(),0);
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 assert.equal(await p.locator('[data-open-employment-contract]').count(),0);
});
for(const width of [390,1440])test('document upload receipt previews the saved file with the current search and other drafts intact '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',filename='가상 보험증빙.pdf',content='%PDF-1.4 synthetic new evidence';
 await f.post({action:'save',id,person:{name:'가상 직원',phone:'저장된 연락처'}});
 await f.post({action:'document.add',id,name:'가상 계약서.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64')});
 await f.post({action:'document.add',id,name:filename,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 previous same name').toString('base64')});
 await p.reload();await card(p);await p.locator('[name=phone]').fill('작성 중인 가상 연락처');
 await p.locator('[data-tab=documents]').click();
 const search=p.getByRole('searchbox',{name:'파일명 검색'}),receipt=p.locator('[data-doc-match]');
 await search.fill('계약서');
 if(width===1440)await p.evaluate(()=>{
  const original=adapter.request;
  adapter.request=async(path,options={})=>{
   const result=await original(path,options);
   if(options.method==='POST'&&JSON.parse(options.body).action==='document.add')failGet=true;
   return result;
  };
 });
 await p.locator('[data-file]').setInputFiles({name:filename,mimeType:'application/pdf',buffer:Buffer.from(content)});
 await p.locator('[data-upload]').click();
 if(width===1440){
  const retry=p.locator('[data-doc-retry]');
  await retry.waitFor();
  assert.match(await receipt.innerText(),/가상 보험증빙/);
  assert.equal(await receipt.getByRole('button',{name:'미리보기',exact:true}).count(),0);
  await retry.click();
 }
 const preview=receipt.getByRole('button',{name:'미리보기',exact:true});
 await preview.waitFor();
 assert.match(await receipt.innerText(),/가상 보험증빙/);
 assert.equal(await search.inputValue(),'계약서');
 assert.equal(await p.locator('[data-docs]').getByText(filename,{exact:true}).count(),0);
 await preview.click();
 const dialog=p.getByRole('dialog',{name:'선택 파일 미리보기'});
 const link=dialog.getByRole('link',{name:'다운로드'});
 await link.waitFor();
 assert.equal(await link.evaluate(async el=>await (await fetch(el.href)).text()),content);
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 assert.equal(await search.inputValue(),'계약서');
 assert.equal(await preview.evaluate(el=>el===document.activeElement),true);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 가상 연락처');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),1);
});
for(const width of [390,1440])test('document preview retries connection errors and refreshes permissions without clearing the search '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p,id='account:staff',name='가상 계약서.pdf';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const attach=(name,content)=>f.post({action:'document.add',id,name,employeeAccess:true,
  dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 '+content).toString('base64')});
 await attach(name,'synthetic shared contract');
 const doc=(await f.api('GET',null,f.owner,'id='+id)).card.documents[0];
 await p.reload();await card(p);await p.locator('[data-tab=documents]').click();
 const search=p.getByRole('searchbox',{name:'파일명 검색'});
 await search.fill('계약서');
 const preview=p.locator('[data-document-preview]'),dialog=p.getByRole('dialog',{name:'선택 파일 미리보기'});
 const retry=dialog.getByRole('button',{name:'다시 불러오기'}),latest=dialog.getByRole('button',{name:'최신 문서 목록 열기'});
 const download=dialog.getByRole('link',{name:'다운로드'}),close=dialog.getByRole('button',{name:'닫기',exact:true});
 await p.evaluate(()=>failGet=true);
 await preview.click();
 await retry.waitFor();
 assert.equal(await latest.count(),0);
 await retry.click();
 await download.waitFor();
 await close.click();
 await f.post({action:'document.update',id,documentId:doc.id,employeeAccess:false,archived:false});
 if(width===1440)await attach('가상 새 계약서.pdf','synthetic new shared contract');
 await preview.click();
 await latest.waitFor();
 assert.match(await dialog.getByRole('status').innerText(),/문서 조회 권한이 변경되었습니다/);
 assert.equal(await retry.count(),0);
 assert.equal(await download.count(),0);
 assert.equal(await dialog.locator('iframe,img').count(),0);
 await p.evaluate(()=>failGet=true);
 await latest.click();
 await dialog.getByRole('status').filter({hasText:'최신 문서 목록을 불러오지 못했습니다.'}).waitFor();
 await latest.click();
 await dialog.waitFor({state:'detached'});
 await p.waitForFunction(()=>document.querySelector('[data-doc-query]')===document.activeElement);
 assert.equal(await search.inputValue(),'계약서');
 assert.equal(await p.locator('[data-docs]').getByText(name,{exact:true}).count(),0);
 if(width===1440)assert.match(await p.locator('[data-docs]').innerText(),/가상 새 계약서.pdf/);
 else assert.match(await p.locator('[data-docs]').innerText(),/등록된 문서가 없습니다/);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});
for(const width of [390,1440])test('account relinking preserves the other employee draft parked via the wage ledger '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',other='account:vet',month='2026-11';
 const draftPhone='돌아올 때 유지할 가상 연락처';
 await f.post({action:'save',id,person:{name:'가상 직원 A',phone:'저장된 연락처'}});
 await f.post({action:'save',id:other,person:{name:'가상 직원 B'}});
 await p.reload();await card(p);
 await p.locator('[name=phone]').fill(draftPhone);
 await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();
 const ledger=p.locator('[data-staff-export=ledger]');
 await ledger.locator('summary').click();
 await ledger.locator('[data-staff-field=ledgerMonth]').fill(month);
 await ledger.locator('[data-ledger-payroll="account:vet"]').click();
 await p.locator('[data-pay-start]').waitFor();
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=name]').inputValue(),'가상 직원 B');
 await p.getByText('계정 연결·권한 관리',{exact:true}).click();
 await p.locator('[data-link]').click();
 await p.locator('dialog [data-user]').selectOption('');
 await p.locator('dialog [data-reason]').fill('가상 계정 연결 변경 사유');
 await p.locator('[data-link-save]').click();
 await p.locator('[data-personnel-status]').filter({hasText:'계정 연결을 해제했습니다.'}).waitFor();
 await p.getByRole('button',{name:'임금대장으로 돌아가기',exact:true}).click();
 await ledger.locator('[data-ledger-payroll="account:staff"]').waitFor();
 assert.equal(await ledger.locator('[data-staff-field=ledgerMonth]').inputValue(),month);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=name]').inputValue(),'가상 직원 A');
 assert.equal(await p.locator('[name=phone]').inputValue(),draftPhone);
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.phone,'저장된 연락처');
 assert.equal((await f.api('GET',null,f.owner,'id='+other)).card.userId,'');
});
for(const width of [390,1440])test('personnel card read retry stays in the employee row with search and filter '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 const info=(await f.api('GET',null,f.owner,'id='+id)).card;
 const search=p.locator('[data-query]'),filter=p.locator('[data-filter]');
 await search.fill(info.name);
 await filter.selectOption('all');
 const entry=p.locator('[data-person="'+id+'"]'),row=p.locator('tr').filter({has:entry});
 await p.evaluate(()=>failGet=true);
 await entry.click();
 await row.getByRole('status').filter({hasText:'인사카드를 불러오지 못했습니다.'}).waitFor();
 assert.equal(await p.locator('[data-personnel-status]').innerText(),'');
 await search.fill('해당 없는 직원');
 await search.fill(info.name);
 await row.getByRole('button',{name:'다시 열기',exact:true}).click();
 await p.locator('[name=name]').waitFor();
 assert.equal(await p.locator('[name=name]').inputValue(),info.name);
 await p.locator('[data-back]').click();
 assert.equal(await search.inputValue(),info.name);
 assert.equal(await filter.inputValue(),'all');
 assert.equal(await entry.innerText(),'열기');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});
test('personnel card read permission denial keeps the employee card closed and disables inline retry',async t=>{
 const {p}=await fixture(t,390,'staff');
 await p.evaluate(()=>{
  const request=adapter.request;
  adapter.request=(path,options)=>{
   if(path.startsWith('/personnel?id='))throw Object.assign(Error('권한 없음'),{status:403});
   return request(path,options);
  };
 });
 const entry=p.locator('[data-person="account:staff"]'),row=p.locator('tr').filter({has:entry});
 await entry.click();
 await row.getByRole('status').filter({hasText:'조회 권한을 확인해주세요.'}).waitFor();
 assert.equal(await entry.getAttribute('aria-disabled'),'true');
 assert.equal(await row.getByRole('button',{name:'다시 열기',exact:true}).count(),0);
 assert.equal(await p.locator('[name=name]').count(),0);
});
for(const width of [390,1440])for(const role of ['owner','staff'])test('personnel document tab searches and previews only files the viewer can read '+role+' '+width,async t=>{
 const f=await fixture(t,width,role),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const shared='열람 허용 계약서.pdf',privateFile='관리자 증빙.pdf',archived='보관 계약서.pdf';
 for(const [name,employeeAccess] of [[shared,true],[privateFile,false],[archived,true]]){
  await f.post({action:'document.add',id,name,employeeAccess,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 '+name).toString('base64')});
 }
 const read=()=>f.api('GET',null,f.owner,'id='+id),docs=(await read()).card.documents;
 await f.post({action:'document.update',id,documentId:docs.find(doc=>doc.name===archived).id,employeeAccess:true,archived:true});
 const before=(await read()).revision;
 await p.reload();await card(p);
 if(role==='owner')await p.locator('[name=phone]').fill('작성 중 연락처');
 await p.locator('[data-tab=documents]').click();
 const search=p.getByRole('searchbox',{name:'파일명 검색'});
 if(role==='staff'){
  assert.equal(await p.getByText(privateFile,{exact:true}).count(),0);
  assert.equal(await p.locator('[data-doc-archive]').count(),0);
  await search.fill('증빙');
  assert.equal(await p.locator('[data-doc-query-empty]').isVisible(),true);
 }else{
  await search.fill('보관 계약서');
  const archive=p.locator('[data-doc-archive]');
  assert.equal(await archive.evaluate(el=>el.open),true);
  await archive.getByRole('button',{name:'미리보기',exact:true}).click();
  await p.locator('dialog [data-preview-name]').filter({hasText:archived}).waitFor();
  await p.locator('dialog iframe').waitFor();
  await p.locator('[data-preview-close]').click();
  assert.equal(await search.inputValue(),'보관 계약서');
  await search.clear();
  assert.equal(await archive.evaluate(el=>el.open),false);
 }
 await search.fill('허용 계약서.PDF');
 const docsPanel=p.locator('[data-docs]'),previewButton=docsPanel.getByRole('button',{name:'미리보기',exact:true});
 assert.equal(await docsPanel.locator('article').count(),1);
 await previewButton.click();
 await p.locator('dialog [data-preview-name]').filter({hasText:shared}).waitFor();
 await p.locator('dialog iframe').waitFor();
 await p.locator('[data-preview-close]').click();
 assert.equal(await previewButton.evaluate(el=>el===document.activeElement),true);
 assert.equal(await search.inputValue(),'허용 계약서.PDF');
 assert.equal(await p.locator('[data-use-document]').count(),0);
 await p.locator('[data-tab=basic]').click();
 if(role==='owner')assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 연락처');
 await p.locator('[data-tab=documents]').click();
 assert.equal(await search.inputValue(),'허용 계약서.PDF');
 assert.equal((await read()).revision,before);
});
for(const width of [390,1440])test('personnel departure keeps separate drafts by operation and insurer and clears only the saved draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]'),field=name=>panel.locator('[data-staff-field="'+name+'"]');
 await panel.locator('summary').click();
 await field('eventOn').fill('2026-10-02');
 await field('status').selectOption('completed');
 await field('submittedOn').fill('2026-10-03');
 await field('completedOn').fill('2026-10-04');
 await field('reference').fill('가상 취득 증빙');
 await field('type').selectOption('health');
 assert.equal(await field('reference').inputValue(),'');
 await field('reference').fill('가상 건강보험 초안');
 await field('kind').selectOption('withdraw');
 assert.equal(await field('status').inputValue(),'pending');
 assert.equal(await field('completedOn').inputValue(),'');
 assert.equal(await field('reference').inputValue(),'');
 await field('eventOn').fill('2026-11-02');
 await field('reference').fill('가상 상실 증빙');
 await field('kind').selectOption('retirement');
 assert.equal(await field('reference').inputValue(),'');
 await field('amount').fill('100000');
 await field('kind').selectOption('enroll');
 assert.equal(await field('type').inputValue(),'health');
 assert.equal(await field('reference').inputValue(),'가상 건강보험 초안');
 await field('type').selectOption('pension');
 assert.equal(await field('eventOn').inputValue(),'2026-10-02');
 assert.equal(await field('completedOn').inputValue(),'2026-10-04');
 assert.equal(await field('reference').inputValue(),'가상 취득 증빙');
 await panel.getByRole('button',{name:'처리 기록 저장',exact:true}).click();
 const rows=panel.locator('tbody tr');
 await rows.getByText('가상 취득 증빙',{exact:true}).waitFor();
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.staffRecords.departure.length,1);
 assert.equal(await field('reference').inputValue(),'');
 await field('kind').selectOption('withdraw');
 assert.equal(await field('eventOn').inputValue(),'2026-11-02');
 assert.equal(await field('reference').inputValue(),'가상 상실 증빙');
 await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=hr]').click();
 assert.equal(await field('reference').inputValue(),'가상 상실 증빙');
 await field('kind').selectOption('retirement');
 assert.equal(await field('amount').inputValue(),'100000');
});
for(const width of [390,1440])test('personnel departure returns to the same draft with new evidence selected '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',name='가상 건강보험 증빙.pdf';
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await card(p);await saved(p);await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]'),field=key=>panel.locator('[data-staff-field="'+key+'"]');
 await panel.locator('summary').click();
 await field('reference').fill('보존할 다른 초안');
 await field('kind').selectOption('withdraw');
 await field('type').selectOption('health');
 await field('eventOn').fill('2026-11-02');
 await field('status').selectOption('completed');
 await field('submittedOn').fill('2026-11-03');
 await field('completedOn').fill('2026-11-04');
 await field('reference').fill('보존할 상실 신고 메모');
 await panel.getByRole('button',{name:'문서 탭 열기',exact:true}).click();
 const back=p.locator('[data-departure-return]');
 await back.waitFor();
 if(width===390)await p.evaluate(()=>failGet=true);
 await p.locator('[data-file]').setInputFiles({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 new evidence')});
 await p.locator('[data-upload]').click();
 if(width===390){
  const retry=p.locator('[data-doc-retry]');
  await retry.waitFor();assert.equal(await back.isDisabled(),true);await retry.click();
 }
 await field('evidenceId').waitFor();
 const stored=await read(),doc=stored.card.documents.find(x=>x.name===name);
 assert.ok(doc);
 assert.equal(stored.card.documents.filter(x=>x.name===name).length,1);
 assert.equal(stored.card.staffRecords.departure?.length||0,0);
 assert.equal(await field('evidenceId').inputValue(),doc.id);
 assert.equal(await field('kind').inputValue(),'withdraw');
 assert.equal(await field('type').inputValue(),'health');
 assert.equal(await field('eventOn').inputValue(),'2026-11-02');
 assert.equal(await field('status').inputValue(),'completed');
 assert.equal(await field('submittedOn').inputValue(),'2026-11-03');
 assert.equal(await field('completedOn').inputValue(),'2026-11-04');
 assert.equal(await field('reference').inputValue(),'보존할 상실 신고 메모');
 await field('kind').selectOption('enroll');
 assert.equal(await field('reference').inputValue(),'보존할 다른 초안');
 await field('kind').selectOption('withdraw');
 assert.equal(await field('evidenceId').inputValue(),doc.id);
 await panel.getByRole('button',{name:'처리 기록 저장',exact:true}).click();
 await panel.locator('tbody').getByText(/보존할 상실 신고 메모/).waitFor();
 assert.equal((await read()).card.staffRecords.departure[0].evidenceId,doc.id);
});
for(const width of [390,1440])test('personnel blank qualification rows do not block saving or overwrite updated qualifications '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 const original={name:'기존 자격',number:'가상-1',issued:'2024-01-02',expires:'2027-01-02'};
 await f.post({action:'save',id,person:{name:'가상 직원',qualifications:[original]}});
 await p.reload();await card(p);
 await p.locator('[data-tab=qualifications]').click();
 const add=p.locator('[data-add-qualification]');
 await add.click();
 await p.locator('[data-q="1"][data-field=name]').fill('   ');
 assert.equal(await p.locator('[data-save]').isDisabled(),true);
 assert.equal(await p.locator('[data-dirty]').innerText(),'');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 await p.locator('[data-tab=basic]').click();
 await p.locator('[name=phone]').fill('010-0000-1234');
 const prior=await f.api('GET',null,f.owner,'id='+id),updated={...original,number:'가상-2'};
 await f.post({action:'save',id,person:{...prior.card,qualifications:[updated]}});
 await saved(p);
 assert.equal(await p.locator('dialog').count(),0);
 const persisted=(await f.api('GET',null,f.owner,'id='+id)).card;
 assert.equal(persisted.phone,'010-0000-1234');
 assert.deepEqual(JSON.parse(JSON.stringify(persisted.qualifications)),[updated]);
 await p.locator('[data-tab=qualifications]').click();
 assert.equal(await p.locator('[data-q="1"]').count(),0);
 await add.click();
 await p.locator('[data-q="1"][data-field=number]').fill('가상-3');
 await p.locator('[data-tab=basic]').click();
 const count=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 await p.locator('[data-save]').click();
 const requiredName=p.locator('[data-q="1"][data-field=name]');
 await requiredName.waitFor();
 assert.equal(await requiredName.getAttribute('aria-invalid'),'true');
 assert.equal(await requiredName.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.locator('[data-q="1"][data-field=number]').inputValue(),'가상-3');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),count);
 await requiredName.fill('추가 자격');
 await saved(p);
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.qualifications[1].number,'가상-3');
 for(const field of ['name','number','issued','expires'])await p.locator('[data-q="0"][data-field="'+field+'"]').fill('');
 await p.locator('[data-save]').click();
 assert.equal(await p.locator('[data-q="0"][data-field=name]').getAttribute('aria-invalid'),'true');
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.qualifications[0].number,updated.number);
});
for(const width of [390,1440])test('personnel restores only the selected qualification and preserves other edits '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 const originals=[
  {name:'가상 면허 A',number:'A',issued:'2024-01-02',expires:'2027-01-02'},
  {name:'가상 면허 B',number:'B',issued:'2024-02-02',expires:'2027-02-02'},
  {name:'가상 자격 C',number:'C',issued:'',expires:''}
 ];
 const persisted=async()=> (await f.api('GET',null,f.owner,'id='+id)).card;
 await f.post({action:'save',id,person:{name:'가상 직원',qualifications:originals}});
 await p.reload();await card(p);
 await p.locator('[name=phone]').fill('010-0000-1234');
 const qualifications=p.locator('[data-tab=qualifications]');
 await qualifications.click();
 const firstName=p.locator('[data-q="0"][data-field=name]');
 const firstNumber=p.locator('[data-q="0"][data-field=number]');
 const second=p.locator('[data-q="1"][data-field=number]');
 await firstNumber.fill('A-EDIT');
 await second.fill('B-EDIT');
 for(const index of [0,2])await p.locator('[data-remove-q="'+index+'"]').click();
 assert.equal(await p.locator('[data-restore-q="2"]').evaluate(el=>el===document.activeElement),true);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'010-0000-1234');
 await qualifications.click();
 assert.equal(await firstName.count(),0);
 assert.deepEqual(JSON.parse(JSON.stringify((await persisted()).qualifications)),originals);
 await p.getByRole('button',{name:'가상 면허 A 삭제 되돌리기'}).click();
 assert.equal(await firstName.evaluate(el=>el===document.activeElement),true);
 assert.equal(await firstNumber.inputValue(),'A-EDIT');
 assert.equal(await second.inputValue(),'B-EDIT');
 assert.equal(await p.locator('[data-q="0"][data-field=expires]').inputValue(),originals[0].expires);
 assert.equal(await p.locator('[data-restore-q="2"]').count(),1);
 await saved(p);
 const result=await persisted();
 assert.deepEqual(JSON.parse(JSON.stringify(result.qualifications)),[
  {...originals[0],number:'A-EDIT'},{...originals[1],number:'B-EDIT'}
 ]);
 assert.equal(result.phone,'010-0000-1234');
 assert.equal(await p.locator('[data-restore-q]').count(),0);
});
for(const width of [390,1440])test('personnel leave period links to the recorded start day and preserves the open card panel '+width,async t=>{
 const f=await fixture(t,width,'owner',true),p=f.p,id='account:staff',date='2026-10-13';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01'});
 const period={userId:'staff',from:date,returnOn:'2026-11-01',category:'other',paid:'paid'};
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),action:'leave.period.save',revision:1,period,reason:'가상 장기 유급휴직'})}),f.env,f.owner);
 await p.reload();await card(p);await p.addScriptTag({url:url+'/clinic-attendance.js'});
 await p.evaluate(()=>{adapter.navigate=(name,opts)=>{if(name==='practice'&&view.prepareTab(opts.practiceTab))void view.open(opts);};});
 await p.locator('[name=phone]').fill('작성 중 연락처');
 await p.locator('[data-tab=employment]').click();
 const section=p.getByText('장기 휴직·복귀 · 1건',{exact:true});
 await section.click();
 const link=p.getByRole('button',{name:date+' 휴직 시작일의 근태 보기',exact:true});
 await link.click();
 await p.locator('[data-day="'+date+'"][aria-pressed=true]').waitFor();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-10');
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 await p.getByRole('button',{name:'인사카드로 돌아가기',exact:true}).click();
 await link.waitFor();
 assert.equal(await section.evaluate(el=>el.parentElement.open),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 연락처');
});
async function saved(p){await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.waitForFunction(()=>!document.querySelector('[data-back]').disabled);}
async function salary(p){await p.locator('[data-tab=salary]').click();if(!await p.locator('[data-salary-box]').isVisible())await p.getByText('이전 연도별 총액 · 보관자료',{exact:true}).click();}
const payrollNames=(p,kind)=>p.locator('[data-lines="'+kind+'"] input[data-extra*="Name"]').evaluateAll(es=>es.map(e=>e.value));
test('personnel payroll round trip opens one employee settlement in the chosen month and keeps unsaved draft',async t=>{
 const {p}=await fixture(t,390,'owner',true);await card(p);await saved(p);await p.locator('[data-card-body]').waitFor();await p.addScriptTag({url:url+'/clinic-attendance.js'});await p.evaluate(()=>{adapter.navigate=(name,opts)=>{if(name==='practice'&&view.prepareTab(opts.practiceTab))void view.open(opts);};});await p.locator('.personnel [data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill('2027-01');await p.locator('[data-pay-start]').click();await p.locator('[data-extra=note]').fill('작성 중인 안내');assert.equal(await p.locator('[data-pay-month],[data-extra-reload]').count(),1);const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 await p.locator('[data-attendance]').click();await p.locator('[data-ops-profiles]').waitFor({state:'attached'});assert.equal(await p.locator('[data-month]').inputValue(),'2027-01');assert.equal(await p.locator('[data-user]').inputValue(),'staff');assert.equal(await p.locator('[data-ops-close],[data-ops-export]').count(),0);assert.equal(await p.locator('[data-ops-profile]').count(),1);assert.equal(await p.locator('[data-ops-profile]').getAttribute('data-ops-profile'),'staff');await p.locator('[data-linked-return]').click();await p.waitForFunction(()=>document.querySelector('[data-extra=note]')&&!document.querySelector('[data-extra=note]').disabled);assert.equal(await p.locator('[data-extra=month]').inputValue(),'2027-01');assert.equal(await p.locator('[data-extra=note]').inputValue(),'작성 중인 안내');assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
});
test('HR checklist ignores equivalent edits and keeps exit list and other notes after saving one row',async t=>{const {p}=await fixture(t);await card(p);await saved(p);await p.locator('[data-tab=hr]').click();await p.getByText('퇴사 확인',{exact:true}).click();const box=p.locator('[data-check="exit.handover"]'),save=p.locator('[data-check-save="exit.handover"]');assert.ok(await save.isDisabled());await box.check();await box.uncheck();assert.ok(await save.isDisabled());await p.locator('[data-extra="check-exit.documents"]').fill('아직 작성 중');await box.check();await save.click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.ok(await save.isVisible());assert.ok(await save.isDisabled());assert.ok(await box.isChecked());assert.equal(await p.locator('[data-extra="check-exit.documents"]').inputValue(),'아직 작성 중');assert.ok(await p.locator('[data-check-save="exit.documents"]').isEnabled());});
test('overdue HR event remains pending until explicitly applied',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.evaluate(()=>{const original=adapter.request;adapter.request=async(path,opts)=>{const res=await original(path,opts);if(res.card)res.card.hrChanges=[{id:'example',effective:'2020-01-01',kind:'job',value:'예시',reason:'예시'}];return res;};});await p.locator('[data-back]').click();await card(p);await p.locator('[data-tab=hr]').click();assert.match(await p.locator('[data-changes]').innerText(),/반영 대기/);assert.ok(await p.locator('[data-hr-apply]').isEnabled());});

for(const width of [390,1440])test('training card keeps results after connection failure but clears them after denied access '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await card(p);
 let status=200,score=97;
 await p.route(u=>u.searchParams.get('training')==='1',route=>route.fulfill(status===200?
  {status,json:{items:[{title:'가상 교육 결과',due_date:'2026-12-06',completed_at:'2026-12-05',score}]}}:
  {status,json:{error:'가상 교육 조회 실패'}}));
 const tab=p.locator('[data-tab=training]'),training=p.locator('[data-training]'),refresh=p.locator('[data-training-retry]');
 await tab.click();await training.getByText('97',{exact:true}).waitFor();
 status=503;await refresh.click();
 await training.getByText('교육 이수를 불러오지 못했습니다. 이전 조회 결과입니다.',{exact:true}).waitFor();
 assert.equal(await training.getByText('97',{exact:true}).count(),1);
 await p.locator('[data-tab=basic]').click();await tab.click();
 assert.equal(await training.getByText('이전 조회 결과입니다.',{exact:false}).count(),1);
 assert.equal(await refresh.innerText(),'교육 이수 다시 불러오기');
 status=200;score=100;await refresh.click();
 await training.getByText('100',{exact:true}).waitFor();
 assert.equal(await training.getByText('이전 조회 결과입니다.',{exact:false}).count(),0);
 status=width===390?401:403;await refresh.click();
 await training.getByText('교육 이수 결과를 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await training.locator('table').count(),0);
 await p.locator('[data-tab=basic]').click();await tab.click();
 assert.equal(await training.locator('table').count(),0);
 assert.match(await training.innerText(),/권한이 없습니다/);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 status=200;score=90;await refresh.click();
 await training.getByText('90',{exact:true}).waitFor();
 assert.equal(await training.getByText('권한이 없습니다.',{exact:false}).count(),0);
});

test('training card reuses recent reads, can refresh, and links only with education access',async t=>{const {p}=await fixture(t);await card(p);await p.locator('[data-tab=training]').click();await p.waitForFunction(()=>!document.querySelector('[data-training-retry]').disabled);const reads=()=>p.evaluate(()=>calls.filter(x=>x[0].includes('training=1')).length);assert.equal(await p.locator('[data-training-open]').count(),0);const n=await reads();await p.evaluate(()=>adapter.can=k=>k==='training.manage');await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=training]').click();assert.equal(await reads(),n);await p.locator('[data-training-retry]').click();await p.waitForFunction(()=>!document.querySelector('[data-training-retry]').disabled);assert.equal(await reads(),n+1);await p.locator('[data-training-open]').click();assert.equal(await p.evaluate(()=>nav[1].trainingPerson.id),'staff');});
test('payroll source explains missing salary method and reason without accepting an incomplete basis',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=salary]').click();await p.locator('[data-extra=termAmount0]').fill('2600000');assert.equal(await p.locator('[data-term-save]').isDisabled(),true);assert.match(await p.locator('[data-term-status]').innerText(),/계산방법/);await p.locator('[data-extra=termCalculation0]').fill('월 고정액');assert.match(await p.locator('[data-term-status]').innerText(),/변경 사유/);await p.locator('[data-extra=reason]').fill('최초 등록');assert.equal(await p.locator('[data-term-save]').isEnabled(),true);assert.match(await p.locator('[data-term-status]').innerText(),/아직 저장되지/);await p.locator('[data-term-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.salaryTerms.length,1);
});
for(const width of [390,1440]){
 test('payroll source unsaved future criteria save inline before January draft and print split amounts '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff';await f.post({action:'save',id,person:{name:'가상 직원',salaries:{'2027':2800000}}});await p.reload();await card(p);await p.locator('[data-tab=salary]').click();assert.equal(await p.locator('[data-save-bar]').isVisible(),false);assert.equal(await p.getByText('이전 연도별 총액 · 보관자료',{exact:true}).isVisible(),true);await p.locator('[data-extra=effective]').fill('2027-01-01');await p.locator('[data-extra=termAmount0]').fill('2600000');await p.locator('[data-extra=termCalculation0]').fill('월 고정액');await p.locator('[data-extra=termAmount1]').fill('200000');await p.locator('[data-extra=termCalculation1]').fill('월 식대');await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill('2027-01');await p.locator('[data-pending-term]').waitFor();assert.equal(await p.locator('[data-pay-start]').isDisabled(),true);assert.equal(await p.locator('[data-pending-term-save]').isDisabled(),true);await p.locator('[data-term-continue]').click();assert.equal(await p.locator('[data-extra=termAmount0]').inputValue(),'2600000');await p.locator('[data-extra=reason]').fill('새해 급여 약정');await p.locator('[data-tab=payroll]').click();await p.locator('[data-pending-term-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.equal(await p.locator('[data-pending-term]').count(),0);await p.locator('[data-pay-start]').click();assert.deepEqual(await payrollNames(p,'earn'),['기본급','식대']);assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2600000');assert.equal(await p.locator('[data-extra=earnAmount1]').inputValue(),'200000');await p.locator('[data-extra=payDate]').fill('2027-01-25');await p.locator('[data-extra=deductAmount2]').fill('0');await p.locator('[data-extra=deductCalculation2]').fill('가상 미가입 확인');await p.locator('[data-pay-confirm]').check();await p.locator('[data-extra=confirmReason]').fill('가상 정산 확인');await p.locator('[data-pay-finalize]').click();await p.locator('[data-slip-print]').click();const printed=await p.evaluate(()=>{const frame=document.querySelector('iframe');frame.contentWindow.print=()=>{};return frame.contentDocument.body.innerText;});assert.match(printed,/기본급/);assert.match(printed,/식대/);assert.doesNotMatch(printed,/구성 확인 필요/);assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.salaries['2027'],2800000);
 });
 test('payroll source legacy draft converts atomically without doubling or losing custom items '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',month='2027-01';await card(p);await saved(p);await f.post({action:'salary.term.save',id,term:{effective:month+'-01',reason:'가상 기준',lines:[{name:'기본급',amount:2600000,calculation:'월 고정액'},{name:'식대',amount:200000,calculation:'월 식대'}]}});const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);await f.post({action:'payroll.save',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'세전 월급 · 구성 확인 필요',amount:2800000,calculation:'이전 총액'},{name:'특별수당',amount:30000,calculation:'별도 약정'}],deductions:[{name:'건강보험',amount:12000,calculation:'확인 금액'}],note:'보존할 안내'}});await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-basis-review]').waitFor();assert.equal(await p.locator('[data-basis-choice]').count(),1);assert.equal(await p.locator('[data-basis-apply]').isDisabled(),true);await p.locator('[data-basis-choice]').check();await p.locator('[data-basis-apply]').click();assert.deepEqual(await payrollNames(p,'earn'),['기본급','식대','특별수당']);assert.equal(await p.locator('[data-extra=deductAmount0]').inputValue(),'12000');assert.equal(await p.locator('[data-extra=note]').inputValue(),'보존할 안내');assert.match(await p.locator('[data-pay-total]').innerText(),/2,830,000원/);await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();const result=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);assert.equal(result.draft.gross,2830000);assert.equal(result.draft.payDate,month+'-25');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 });
}

for(const width of [390,1440])test('salary editor returns to the originating payroll month without losing either draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2027-01';
 await card(p);await saved(p);
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-pay-start]').waitFor();
 await p.locator('[data-extra=month]').fill(month);
 await p.locator('[data-pay-start]').click();
 await p.locator('[data-extra=earnAmount0]').fill('2412300');
 await p.locator('[data-extra=note]').fill('유지할 급여 비고');
 await p.locator('[data-tab=salary]').click();
 const back=p.locator('[data-term-payroll-return]');
 assert.equal(await back.count(),0);
 await p.locator('[data-extra=effective]').fill(month+'-01');
 await p.locator('[data-extra=termAmount0]').fill('2600000');
 await p.locator('[data-extra=termCalculation0]').fill('가상 계산 근거');
 await p.locator('[data-tab=payroll]').click();
 const continueTerm=p.locator('[data-term-continue]');
 await continueTerm.click();
 assert.equal(await back.innerText(),month+' 급여로 돌아가기');
 assert.equal(await p.locator('[data-extra=termAmount0]').inputValue(),'2600000');
 if(width===390){
  await back.click();
  await continueTerm.waitFor();
  assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
  assert.equal(await p.locator('[data-extra=note]').inputValue(),'유지할 급여 비고');
  await continueTerm.click();
  assert.equal(await p.locator('[data-extra=termAmount0]').inputValue(),'2600000');
 }
 await p.locator('[data-extra=reason]').fill('가상 약정 기록');
 await p.locator('[data-term-save]').click();
 await p.locator('[data-extra-status]').getByText('저장했습니다.',{exact:true}).waitFor();
 await back.click();
 await p.locator('[data-basis-review]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2412300');
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'유지할 급여 비고');
 assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),2);
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms.length,1);
 assert.equal((await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month)).versions.length,0);
});

async function changeSalaryBasis(f,lines){const state=await f.api('GET',null,f.owner,'id=account:staff'),term=state.card.salaryTerms.find(x=>!x.withdrawn);await f.post({action:'salary.term.save',id:'account:staff',termId:term?.id||'',expectedTerm:term||null,term:{effective:'2020-01-01',reason:'가상 기준 변경',lines}});}
test('payroll comparison protects edits made after selection and supports explicit removal addition and keep',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await changeSalaryBasis(f,[{name:'기본급',amount:2500000,calculation:'약정'},{name:'식대',amount:100000,calculation:'기존 식대'}]);await openMonthlyDraft(p);await changeSalaryBasis(f,[{name:'기본급',amount:2700000,calculation:'인상'},{name:'교통비',amount:50000,calculation:'신설'}]);await p.locator('[data-pay-month]').click();await p.locator('[data-basis-review]').waitFor();await p.locator('[data-basis-choice="0"]').check();await p.locator('[data-extra=earnAmount0]').fill('2600000');await p.locator('[data-basis-apply]').click();await p.locator('[data-extra-status]').filter({hasText:'작성 내용이 변경되었습니다.'}).waitFor();assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2600000');assert.equal(await p.locator('[data-basis-apply]').isDisabled(),true);await p.locator('[data-basis-choice="1"]').check();await p.locator('[data-basis-choice="2"]').check();await p.locator('[data-basis-apply]').click();assert.deepEqual(await payrollNames(p,'earn'),['기본급','교통비']);assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2600000');assert.equal(await p.locator('[data-extra=earnAmount1]').inputValue(),'50000');await changeSalaryBasis(f,[{name:'기본급',amount:2800000,calculation:'재인상'}]);await p.locator('[data-pay-month]').click();await p.locator('[data-basis-keep]').click();assert.equal(await p.locator('[data-basis-review]').count(),0);assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2600000');assert.deepEqual(await payrollNames(p,'earn'),['기본급','교통비']);await p.locator('[data-pay-month]').click();await p.waitForFunction(()=>!document.querySelector('[data-extra-reload]').disabled);assert.equal(await p.locator('[data-basis-review]').count(),0);
});
test('payroll unchanged confirmation survives empty presets but actual calculation changes require review',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await openMonthlyDraft(p);await p.locator('[data-extra=earnAmount0]').fill('2500000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.locator('[data-pay-confirm]').check();await p.locator('[data-settlement]').selectOption('연말정산소득세');assert.equal(await p.locator('[data-pay-confirm]').isChecked(),true);await p.locator('[data-extra=earnCalculation0]').fill('실제 변경된 계산 근거');assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);await p.locator('[data-pay-confirm]').check();await p.locator('[data-extra=deductAmount0]').fill('0');assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);
});
for(const width of [390,1440]){
 test('payroll flow refreshes salary basis before starting new draft '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await changeSalaryBasis(f,[{name:'기본급',amount:2500000,calculation:'월 고정액'}]);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-tab=salary]').click();await p.locator('[data-term-edit]').click();assert.equal(await p.locator('[data-term-save]').isDisabled(),true);await p.locator('[data-extra=termAmount0]').fill('2700000');await p.locator('[data-extra=reason]').fill('가상 인상');await p.locator('[data-term-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').click();assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2700000');await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);
 });
 test('payroll flow compares only changed basis and preserves unselected manual amounts '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await changeSalaryBasis(f,[{name:'기본급',amount:2500000,calculation:'월 고정액'},{name:'식대',amount:100000,calculation:'기존 식대'}]);await openMonthlyDraft(p);await p.locator('[data-extra=earnAmount0]').fill('2550000');await p.locator('[data-extra=deductAmount0]').fill('12345');await p.locator('[data-extra=note]').fill('작성 중인 안내');await p.locator('[data-pay-confirm]').check();await changeSalaryBasis(f,[{name:'기본급',amount:2700000,calculation:'변경 월급'},{name:'식대',amount:150000,calculation:'변경 식대'}]);await p.locator('[data-pay-month]').click();await p.locator('[data-basis-review]').waitFor();assert.equal(await p.locator('[data-basis-apply]').isDisabled(),true);assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2550000');await p.locator('[data-basis-choice="1"]').check();await p.locator('[data-basis-apply]').click();assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2550000');assert.equal(await p.locator('[data-extra=earnAmount1]').inputValue(),'150000');assert.equal(await p.locator('[data-extra=deductAmount0]').inputValue(),'12345');assert.equal(await p.locator('[data-extra=note]').inputValue(),'작성 중인 안내');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-save]').waitFor();assert.equal(await p.locator('[data-basis-review]').count(),0);assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2550000');
 });
 test('payroll flow untouched drafts navigate and unchanged saved drafts cannot resave '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await openMonthlyDraft(p);assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);await p.locator('[data-extra=month]').fill('2026-10');await p.locator('[data-pay-start]').click();assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-10');await p.locator('[data-extra=earnAmount0]').fill('2500000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.locator('[data-extra=month]').fill('2026-09');assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-10');await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);await p.locator('[data-extra=earnAmount0]').fill('2500001');assert.equal(await p.locator('[data-pay-save]').isEnabled(),true);await p.locator('[data-extra=earnAmount0]').fill('2500000');assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);
 });
 test('payroll flow retains final confirmation on failure tabs refresh and save but clears actual edits '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await openMonthlyDraft(p);await p.locator('[data-extra=payDate]').fill('2026-11-20');await p.locator('[data-extra=earnAmount0]').fill('2500000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.locator('[data-extra=confirmReason]').fill('근태 확인');await p.locator('[data-pay-confirm]').check();await p.evaluate(()=>failPost=true);await p.locator('[data-pay-finalize]').click();await p.locator('[data-extra-status]').filter({hasText:'시험 저장 실패'}).waitFor();assert.equal(await p.locator('[data-pay-confirm]').isChecked(),true);await p.locator('[data-tab=salary]').click();await p.locator('[data-tab=payroll]').click();assert.equal(await p.locator('[data-pay-confirm]').isChecked(),true);await p.locator('[data-pay-month]').click();await p.waitForFunction(()=>!document.querySelector('[data-extra-reload]').disabled);assert.equal(await p.locator('[data-pay-confirm]').isChecked(),true);await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();assert.equal(await p.locator('[data-pay-confirm]').isChecked(),true);assert.equal(await p.locator('[data-extra=confirmReason]').inputValue(),'근태 확인');await p.locator('[data-extra=note]').fill('실제 안내 변경');assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
 });
}
async function openMonthlyDraft(p){await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-pay-start]').click();}
for(const width of [390,1440]){
 test('manual payroll defaults start blank and settlement refunds print without unused lines '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await openMonthlyDraft(p);
  assert.deepEqual(await payrollNames(p,'earn'),['기본급','식대']);assert.deepEqual(await payrollNames(p,'deduct'),['국민연금','건강보험','고용보험','장기요양보험료','소득세','지방소득세']);
  assert.equal(await p.locator('[data-lines] input[type=number]').evaluateAll(es=>es.every(e=>e.value==='')),true);assert.equal(await p.locator('[data-default-lines=deduct]').isDisabled(),true);
  await p.locator('[data-deduction-panel] summary').click();await p.locator('[data-estimate-stop]').click();
  await p.locator('[data-extra=earnAmount0]').fill('2500000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.locator('[data-extra=deductAmount0]').fill('0');await p.locator('[data-extra=deductCalculation0]').fill('대상 확인');
  await p.locator('[data-extra=note]').fill('작성한 안내');await p.locator('[data-settlement]').selectOption('연말정산소득세');assert.equal(await p.locator('[data-extra=note]').inputValue(),'작성한 안내');assert.equal(await p.locator('[data-settlement] option').filter({hasText:'연말정산소득세'}).count(),0);
  await p.locator('[data-extra=deductAmount6]').fill('-20000');await p.locator('[data-extra=deductCalculation6]').fill('세무 확인 환급액');assert.match(await p.locator('[data-pay-total]').innerText(),/2,520,000원/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.PAYROLL_ARTIFACT_DIR)await p.locator('[data-pay-content]').screenshot({path:path.join(process.env.PAYROLL_ARTIFACT_DIR,'payroll-defaults-'+width+'.png')});
  await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();const month=await p.locator('[data-extra=month]').inputValue();let result=await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month='+month);assert.equal(result.draft.earnings.length,1);assert.deepEqual(Array.from(result.draft.deductions,x=>x.amount),[0,-20000]);
  await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-save]').waitFor();assert.deepEqual(await payrollNames(p,'deduct'),['국민연금','연말정산소득세']);await p.locator('[data-extra=payDate]').fill(month+'-15');await p.locator('[data-pay-confirm]').check();await p.locator('[data-extra=confirmReason]').fill('금액 및 근태 확인');await p.locator('[data-pay-finalize]').click();await p.locator('[data-slip-print]').click();const printed=await p.evaluate(()=>{const frame=document.querySelector('iframe');frame.contentWindow.print=()=>{};return frame.contentDocument.body.innerText;});assert.match(printed,/-20,000원/);assert.match(printed,/2,520,000원/);assert.doesNotMatch(printed,/식대|장기요양보험료/);assert.match(printed,/국민연금/);
 });
 test('payroll missing defaults preserve existing aliases amounts and unsaved personnel '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff';await card(p);await saved(p);const month=new Date(Date.now()+32400000).toISOString().slice(0,7),state=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month),original={employer:'가상 병원',earnings:[{name:'맞춤 급여',amount:2600000,calculation:'기존 약정'}],deductions:[{name:'건강 보험료',amount:12300,calculation:'기존 확인액'},{name:'임의 공제',amount:1000,calculation:'직접 입력'}],payDate:'',note:'기존 안내'};
  await f.post({action:'payroll.save',id,month,payrollRevision:state.revision,sourceToken:state.preparation.token,draft:original});await p.locator('[name=phone]').fill('다른 탭 작성 중');await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-save]').waitFor();assert.deepEqual(await payrollNames(p,'deduct'),['건강 보험료','임의 공제']);
  await p.locator('[data-extra=deductAmount0]').fill('15000');await p.locator('[data-extra=note]').fill('수정한 안내');await p.locator('[data-default-lines=deduct]').click();assert.equal((await payrollNames(p,'deduct')).length,7);assert.equal((await payrollNames(p,'deduct')).includes('건강보험'),false);assert.equal(await p.locator('[data-extra=deductAmount0]').inputValue(),'15000');assert.equal(await p.locator('[data-extra=deductCalculation0]').inputValue(),'기존 확인액');assert.equal(await p.locator('[data-extra=note]').inputValue(),'수정한 안내');assert.equal(await p.locator('[data-default-lines=deduct]').isDisabled(),true);
  await p.locator('[data-extra=deductName0]').fill('추가 보험');assert.equal(await p.locator('[data-default-lines=deduct]').isEnabled(),true);await p.locator('[data-default-lines=deduct]').click();assert.equal((await payrollNames(p,'deduct')).filter(x=>x==='건강보험').length,1);await p.locator('[data-default-lines=earn]').click();assert.deepEqual(await payrollNames(p,'earn'),['맞춤 급여','기본급','식대']);assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2600000');
  await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'다른 탭 작성 중');await p.locator('[data-tab=payroll]').click();assert.equal(await p.locator('[data-extra=deductAmount0]').inputValue(),'15000');await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();const stored=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);assert.deepEqual(JSON.parse(JSON.stringify(stored.draft.earnings)),original.earnings);assert.equal(stored.draft.deductions.length,2);assert.equal(stored.draft.deductions[0].amount,15000);
 });
 test('payroll defaults keep effective salary composition and legacy totals authoritative '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff';await card(p);await saved(p);await p.locator('[data-tab=salary]').click();assert.deepEqual(await payrollNames(p,'term'),['기본급','식대']);await p.locator('[data-extra=termName1]').fill('교통비');await p.locator('[data-extra=termAmount1]').fill('80000');await p.locator('[data-default-lines=term]').click();assert.deepEqual(await payrollNames(p,'term'),['기본급','교통비','식대']);assert.equal(await p.locator('[data-extra=termAmount1]').inputValue(),'80000');
  const seeded=await fixture(t,width),sp=seeded.p,lines=[{name:'직책급',amount:3200000,calculation:'기존 약정'}];await card(sp);await saved(sp);await seeded.post({action:'salary.term.save',id,term:{effective:'2020-01-01',reason:'시험 약정',lines}});await openMonthlyDraft(sp);assert.deepEqual(await payrollNames(sp,'earn'),['직책급']);assert.equal(await sp.locator('[data-extra=earnAmount0]').inputValue(),'3200000');assert.equal((await payrollNames(sp,'deduct')).length,6);assert.equal(await p.locator('[data-extra=termAmount1]').inputValue(),'80000');
  const legacy=await fixture(t,width),q=legacy.p;await legacy.post({action:'save',id,person:{name:'가상 직원',salaries:{[new Date(Date.now()+32400000).getUTCFullYear()]:3100000}}});await q.reload();await card(q);await openMonthlyDraft(q);assert.deepEqual(await payrollNames(q,'earn'),['세전 월급 · 구성 확인 필요']);assert.equal(await q.locator('[data-extra=earnAmount0]').inputValue(),'3100000');assert.equal((await payrollNames(q,'deduct')).length,6);
 });
}
for(const width of [390,1440])test('personnel joined date and contract start save together and remain distinct '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=joined]').fill('2024-03-01');assert.equal(await p.locator('[data-save]').isEnabled(),true);assert.equal(await p.locator('[data-profile-save]').count(),0);await p.getByText('현재 근로계약 · 선택 입력',{exact:true}).click();await p.locator('[name=contractStart]').fill('2026-01-01');await saved(p);let r=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(r.card.contractStart,'2026-01-01');assert.equal(r.card.profile.joined,'2024-03-01');const history=await f.api('GET',null,f.owner,'id=account:staff&history=1');assert.ok(history.items.some(h=>h.action==='profile.save'&&h.reason==='최초 등록'));await p.reload();await card(p);await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-profile=joined]').inputValue(),'2024-03-01');assert.equal(await p.locator('[name=contractStart]').inputValue(),'2026-01-01');await p.locator('[data-profile=joined]').fill('2024-04-01');await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'변경한 사유'}).waitFor();assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.joined,'2024-03-01');});
for(const width of [390,1440]){
 test('personnel annual salary edits persist across tabs and years without changing employment '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('기존 작성 중');await salary(p);
  const year=await p.locator('[data-salary-year]').inputValue();assert.equal(year,new Date(Date.now()+32400000).toISOString().slice(0,4));assert.equal(await p.locator('[data-salary-amount]').inputValue(),'');
  await p.locator('[data-salary-amount]').fill('3,500,000');await p.locator('[data-salary-year]').selectOption(String(Number(year)-1));assert.equal(await p.locator('[data-salary-amount]').inputValue(),'');await p.locator('[data-salary-amount]').fill('3200000');
  await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('미저장 기준');await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'기존 작성 중');await salary(p);assert.equal(await p.locator('[data-salary-amount]').inputValue(),'3,200,000');
  await saved(p);await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'');await salary(p);const r=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(r.card.salaries[year],3500000);assert.equal(r.card.salaries[Number(year)-1],3200000);assert.equal(r.card.profile.weeklyHours,35);
  await p.locator('[data-salary-year]').selectOption(year);assert.equal(await p.locator('[data-save]').isEnabled(),false);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.PERSONNEL_ARTIFACTS){fs.mkdirSync(process.env.PERSONNEL_ARTIFACTS,{recursive:true});await p.screenshot({path:path.join(process.env.PERSONNEL_ARTIFACTS,'salary-'+width+'.png'),fullPage:true});}
 });
 test('personnel salary failed save retains amounts and print omits salary '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await salary(p);await p.locator('[data-salary-amount]').fill('4567890');await p.evaluate(()=>failPost=true);await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'시험 저장 실패'}).waitFor();assert.equal(await p.locator('[data-salary-amount]').inputValue(),'4,567,890');await saved(p);await p.locator('[data-print]').click();const printed=await p.evaluate(()=>{const f=document.querySelector('iframe');f.contentWindow.print=()=>{};return f.contentDocument.body.innerText;});assert.doesNotMatch(printed,/4,567,890|4567890|세전 월급/);
  await p.reload();await card(p);await salary(p);assert.equal(await p.locator('[data-salary-amount]').inputValue(),'4,567,890');assert.equal(await p.locator('[data-save]').isEnabled(),false);
 });
 test('personnel invalid salary cannot save from another tab; zero is explicit '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await salary(p);await p.locator('[data-salary-amount]').fill('-1');await p.locator('[data-tab=basic]').click();await p.locator('[data-save]').click();await p.locator('[data-salary-amount]').waitFor();assert.equal((await f.api()).revision,1);await p.locator('[data-salary-amount]').fill('0');await saved(p);const r=await f.api('GET',null,f.owner,'id=account:staff');assert.deepEqual(Object.values(r.card.salaries),[0]);await p.locator('[data-salary-amount]').fill('');await saved(p);assert.equal(JSON.stringify((await f.api('GET',null,f.owner,'id=account:staff')).card.salaries),'{}');
 });
}
test('personnel employee own card never renders salary editor',async t=>{const f=await fixture(t,390,'staff'),p=f.p;await f.post({action:'save',id:'account:staff',person:{name:'시험 직원',salaries:{2026:3987654}}});await card(p);await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-salary-box]').count(),0);assert.doesNotMatch(await p.locator('#root').innerText(),/3987654|3,987,654|세전 월급/);});
test('personnel concurrent salary changes require comparison and retain unrelated drafts',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await salary(p);const year=await p.locator('[data-salary-year]').inputValue();await p.locator('[data-salary-amount]').fill('3500000');await f.post({action:'save',id:'account:staff',person:{name:'시험 직원',phone:'최신 연락처',salaries:{[year]:3600000}}});await p.locator('[data-save]').click();await p.locator('dialog [data-merge]').waitFor();assert.match(await p.locator('dialog').innerText(),/3,500,000원.*세전/s);await p.locator('[data-merge]').click();await saved(p);const r=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(r.card.phone,'최신 연락처');assert.equal(r.card.salaries[year],3500000);});
for(const width of [390,1440]){
 test('personnel creates offline card, edits across tabs and persists '+width,async t=>{const f=await fixture(t,width),p=f.p;await p.locator('[data-new]').click();await p.locator('[name=name]').fill('가상 새 직원');await p.locator('[name=phone]').fill('010-0000-0000');await p.locator('[data-tab=qualifications]').click();await p.locator('[data-add-qualification]').click();await p.locator('[data-field=name]').fill('동물보건사');await p.locator('[data-field=number]').fill('TEST-123');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=joined]').fill('2026-12-01');await p.locator('[data-profile=weeklyHours]').fill('32');await saved(p);const list=await f.api(),r=list.items.find(x=>x.name==='가상 새 직원'),c=await f.api('GET',null,f.owner,'id='+r.id);assert.equal(c.card.phone,'010-0000-0000');assert.equal(c.card.qualifications[0].number,'TEST-123');assert.equal(c.card.profile.weeklyHours,32);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);});
 test('personnel reused account card saves then unchanged disabled '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);assert.equal(await p.locator('[data-save]').isEnabled(),true);await saved(p);assert.equal(await p.locator('[data-save]').isEnabled(),false);await p.locator('[name=job]').fill('진료 보조');await saved(p);assert.equal((await f.api()).items.length,3);});
 test('personnel failed save preserves draft and repeated submit is safe '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await p.locator('[name=phone]').fill('010-1111-2222');await p.evaluate(()=>failPost=true);await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'시험 저장 실패'}).waitFor();assert.equal(await p.locator('[name=phone]').inputValue(),'010-1111-2222');await saved(p);assert.equal((await f.api()).revision,1);});
 test('personnel documents preserve unsaved basics and enforce private downloads '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('미저장 전화');await p.locator('[data-tab=documents]').click();await p.locator('[data-file]').setInputFiles({name:'가상계약.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.locator('[data-upload]').click();await p.locator('[data-download]').waitFor();assert.equal((await f.api('GET',null,f.staff,'id=account:staff')).card.documents.length,0);await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'미저장 전화');assert.equal(await p.locator('[data-save]').isEnabled(),true);});
}
test('personnel own card readonly and colleagues public only',async t=>{const f=await fixture(t,390,'staff'),p=f.p;assert.equal(await p.locator('[data-new]').count(),0);assert.equal(await p.locator('[data-person]').count(),1);await card(p);assert.equal(await p.locator('[name=name]').getAttribute('readonly'),'');assert.equal(await p.locator('[data-save]').isVisible(),false);assert.equal(await p.locator('[name=managerNote]').count(),0);});
test('personnel conflict compares local values and preserves latest unchanged fields',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('작성한 전화');await f.post({action:'save',id:'account:staff',person:{name:'시험 직원',phone:'최신 전화',job:'최신 직무'}});await p.locator('[data-save]').click();await p.locator('dialog [data-merge]').waitFor();await p.locator('[data-merge]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'작성한 전화');assert.equal(await p.locator('[name=job]').inputValue(),'최신 직무');await saved(p);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.phone,'작성한 전화');});
test('personnel links offline record without losing local basic draft',async t=>{const f=await fixture(t),p=f.p;await p.locator('[data-new]').click();await p.locator('[name=name]').fill('등록 직원');await saved(p);await p.locator('[name=phone]').fill('작성 중');await p.locator('details summary').click();await p.locator('[data-link]').click();await p.locator('[data-user]').selectOption('staff');await p.locator('[data-reason]').fill('입사 계정 연결');await p.locator('[data-link-save]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중');await p.locator('[data-tab=attendance]').click();await p.locator('[data-summary]').filter({hasText:'연차'}).waitFor();await p.locator('[data-attendance]').click();assert.deepEqual(await p.evaluate(()=>nav),['practice',{practiceTab:'attendance',attendanceUser:'staff',attendanceMonth:await p.locator('[data-month]').inputValue(),personnelReturn:'attendance'}]);});
test('personnel shared employment criteria updates existing attendance source only',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=joined]').fill('2026-12-01');await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('입사 기준 등록');await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다.'}).waitFor();const c=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(c.card.profile.weeklyHours,35);assert.equal(c.profileLinked,true);});
test('personnel route uses dedicated module and protects unsaved edits',async t=>{const f=await fixture(t,1440,'owner',true),p=f.p;await card(p);await p.locator('[name=name]').fill('작성 중 이름');assert.equal(await p.evaluate(()=>view.prepareTab('attendance')),false);await p.getByRole('button',{name:'취소',exact:true}).click();assert.equal(await p.locator('[name=name]').inputValue(),'작성 중 이름');});
test('personnel demo blocks all personnel requests',async t=>{const f=await fixture(t),p=f.p;const before=await p.evaluate(()=>calls.length);await p.evaluate(async()=>{window.ClinicDemo={active:()=>true};await view.open();});assert.equal(await p.evaluate(()=>calls.length),before);assert.match(await p.locator('#root').innerText(),/체험 화면/);});
test('personnel employment conflict retains reason and basic draft',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('미저장 연락처');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('계약시간 수정');await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance',{method:'POST',body:JSON.stringify({action:'profile.save',revision:0,profile:{userId:'staff',kind:'employee',joined:'',left:'',reviewOn:'',weeklyHours:30,weeklyHoliday:-1,note:''},reason:'동시 수정',requestKey:'concurrent-profile'})}),f.env,f.owner);await p.locator('[data-save]').click();await p.locator('dialog [data-keep]').click();assert.equal(await p.locator('[data-profile-reason]').inputValue(),'계약시간 수정');assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다.'}).waitFor();await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'미저장 연락처');await p.locator('[data-tab=history]').click();await p.locator('[data-history]').filter({hasText:'재직·근무 기준 변경'}).waitFor();});
test('personnel print uses saved card, omits manager memo and identifiers',async t=>{const f=await fixture(t),p=f.p;await card(p);await p.locator('[name=managerNote]').fill('PRIVATE_MANAGER_MEMO');await p.locator('[name=phone]').fill('010-0000-0000');await saved(p);await p.locator('[name=phone]').fill('미저장 번호');await p.locator('[data-print]').click();const text=await p.evaluate(()=>{const frame=document.querySelector('iframe');frame.contentWindow.print=()=>{};return frame.contentDocument.body.innerText;});assert.match(text,/010-0000-0000/);assert.doesNotMatch(text,/미저장 번호|PRIVATE_MANAGER_MEMO|account:staff/);});
for(const width of [390,1440])test('personnel visual review '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await p.locator('[name=job]').fill('동물보건사');await p.locator('[name=position]').fill('진료팀');await p.locator('[name=phone]').fill('010-0000-0000');await saved(p);if(process.env.PERSONNEL_ARTIFACTS){fs.mkdirSync(process.env.PERSONNEL_ARTIFACTS,{recursive:true});await p.screenshot({path:path.join(process.env.PERSONNEL_ARTIFACTS,'card-'+width+'.png'),fullPage:true});await p.locator('[data-back]').click();await p.locator('[data-people]').waitFor();await p.screenshot({path:path.join(process.env.PERSONNEL_ARTIFACTS,'list-'+width+'.png'),fullPage:true});}});

for(const width of [390,1440]){
 test('personnel single save persists employment and clears saved reason '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('010-1234-0000');
  await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('가상 계약 변경');
  await saved(p);assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'');
  assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.weeklyHours,35);assert.equal(await p.locator('[data-save]').isEnabled(),false);
  await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'010-1234-0000');await p.locator('[data-tab=employment]').click();
  assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.weeklyHours,35);assert.equal(await p.locator('[data-profile-reason]').inputValue(),'');
 });
 test('personnel selected document survives tabs and failed upload, clears on success '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=documents]').click();
  await p.locator('[data-file]').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.locator('[data-employee-access]').check();
  await p.locator('[data-tab=basic]').click();await p.locator('[name=phone]').fill('작성 중');await saved(p);await p.locator('[data-tab=documents]').click();
  assert.equal(await p.locator('[data-file]').evaluate(e=>e.files[0]?.name),'synthetic.pdf');assert.equal(await p.locator('[data-employee-access]').isChecked(),true);
  await p.evaluate(()=>failPost=true);await p.locator('[data-upload]').click();await p.locator('[data-personnel-status]').filter({hasText:'시험 저장 실패'}).waitFor();assert.equal(await p.locator('[data-upload]').isEnabled(),true);
  await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=documents]').click();assert.equal(await p.locator('[data-employee-access]').isChecked(),true);
  await p.locator('[data-upload]').click();await p.locator('[data-download]').waitFor();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files.length),0);assert.equal(await p.locator('[data-upload]').isEnabled(),false);assert.equal(await p.locator('[data-employee-access]').isChecked(),false);
  assert.equal((await f.api('GET',null,f.staff,'id=account:staff')).card.documents.length,1);assert.equal(await p.locator('dialog').count(),0);
 });
 test('personnel remembers month across tabs without redundant reads and refresh works '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await p.locator('[data-tab=attendance]').click();await p.locator('[data-summary]').filter({hasText:'연차 부여'}).waitFor();
  await p.locator('[data-month]').fill('2026-10');await p.locator('[data-summary]').filter({hasText:'2026-10 근태'}).waitFor();const count=await p.evaluate(()=>calls.filter(x=>x[0].startsWith('/attendance?')).length);
  await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=attendance]').click();assert.equal(await p.locator('[data-month]').inputValue(),'2026-10');assert.equal(await p.evaluate(()=>calls.filter(x=>x[0].startsWith('/attendance?')).length),count);
  await p.locator('[data-summary-refresh]').click();await p.locator('[data-summary]').filter({hasText:'2026-10 근태'}).waitFor();assert.equal(await p.evaluate(()=>calls.filter(x=>x[0].startsWith('/attendance?')).length),count+2);
 });
}
test('personnel save does not bypass concurrent employment comparison',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('가상 수정');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('내 변경');
 await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance',{method:'POST',body:JSON.stringify({action:'profile.save',revision:0,profile:{userId:'staff',kind:'employee',joined:'',left:'',reviewOn:'',weeklyHours:30,weeklyHoliday:-1,note:''},reason:'동시 수정',requestKey:'concurrent-profile-preserve'})}),f.env,f.owner);
 await p.locator('[data-save]').click();await p.locator('dialog [data-keep]').waitFor();assert.match(await p.locator('dialog').innerText(),/30/);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.weeklyHours,30);await p.locator('[data-cancel]').click();assert.equal(await p.locator('[data-profile-reason]').inputValue(),'내 변경');
});
test('personnel document and month are isolated per employee and cleared on identity change',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=documents]').click();await p.locator('[data-file]').setInputFiles({name:'staff-only.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.locator('[data-employee-access]').check();await p.locator('[data-tab=attendance]').click();await p.locator('[data-month]').fill('2026-10');
 await p.locator('[data-back]').click();await p.locator('[data-people]').waitFor();await card(p,'account:owner');await p.locator('[data-tab=documents]').click();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files.length),0);assert.equal(await p.locator('[data-employee-access]').isChecked(),false);await p.locator('[data-tab=attendance]').click();assert.notEqual(await p.locator('[data-month]').inputValue(),'2026-10');
 await p.locator('[data-back]').click();await p.locator('[data-people]').waitFor();await card(p);await p.locator('[data-tab=documents]').click();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files[0]?.name),'staff-only.pdf');await p.locator('[data-tab=attendance]').click();assert.equal(await p.locator('[data-month]').inputValue(),'2026-10');
 await p.evaluate(async()=>{identity='new-session';await view.open();});await card(p);await p.locator('[data-tab=documents]').click();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files.length),0);await p.locator('[data-tab=attendance]').click();assert.notEqual(await p.locator('[data-month]').inputValue(),'2026-10');
});
test('personnel document cancel clears only selection without confirmation',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('미저장 연락처');await p.locator('[data-tab=documents]').click();await p.locator('[data-file]').setInputFiles({name:'cancel.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.locator('[data-clear-file]').click();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files.length),0);assert.equal(await p.locator('dialog').count(),0);await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'미저장 연락처');
});
test('personnel old month response cannot replace newer selected cached month',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await p.locator('[data-tab=attendance]').click();await p.locator('[data-month]').fill('2026-10');await p.locator('[data-summary]').filter({hasText:'2026-10 근태'}).waitFor();
 await p.evaluate(()=>{const original=adapter.request;window.releasePersonnelRead=null;adapter.request=async(p,o)=>{const r=await original(p,o);if(p.includes('month=2026-09'))await new Promise(resolve=>window.releasePersonnelRead=resolve);return r;};});
 await p.locator('[data-month]').fill('2026-09');await p.waitForFunction(()=>!!window.releasePersonnelRead);await p.locator('[data-month]').fill('2026-10');assert.equal(await p.locator('[data-summary-refresh]').isEnabled(),true);await p.evaluate(()=>window.releasePersonnelRead());await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=attendance]').click();assert.match(await p.locator('[data-summary]').innerText(),/2026-10 근태/);assert.doesNotMatch(await p.locator('[data-summary]').innerText(),/2026-09 근태/);
});
test('personnel stale summary retains visible data on refresh failure then retries',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await p.locator('[data-tab=attendance]').click();await p.locator('[data-month]').fill('2026-10');await p.locator('[data-summary]').filter({hasText:'2026-10 근태'}).waitFor();
 await p.evaluate(()=>{const original=Date.now;Date.now=()=>original()+31000;failGet=true;});await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=attendance]').click();await p.locator('[data-summary]').filter({hasText:'이전 조회 결과'}).waitFor();assert.match(await p.locator('[data-summary]').innerText(),/2026-10 근태/);
 await p.locator('[data-summary-refresh]').click();await p.waitForFunction(()=>!document.querySelector('[data-summary-refresh]').disabled);assert.doesNotMatch(await p.locator('[data-summary]').innerText(),/실패|이전 조회 결과/);assert.equal(await p.locator('[data-month]').inputValue(),'2026-10');
});
test('personnel returning during refresh shares pending read and shows its latest result',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await p.locator('[data-tab=attendance]').click();await p.locator('[data-month]').fill('2026-10');await p.locator('[data-summary]').filter({hasText:'2026-10 근태'}).waitFor();
 await p.evaluate(()=>{const original=adapter.request;window.releasePersonnelRead=null;adapter.request=async(p,o)=>{const r=await original(p,o);if(p.includes('month=2026-10')){await new Promise(resolve=>window.releasePersonnelRead=resolve);r.items=[{}];}return r;};});
 await p.locator('[data-summary-refresh]').click();await p.waitForFunction(()=>!!window.releasePersonnelRead);const count=await p.evaluate(()=>calls.length);await p.locator('[data-tab=basic]').click();await p.locator('[data-tab=attendance]').click();assert.equal(await p.evaluate(()=>calls.length),count);assert.equal(await p.locator('[data-summary-refresh]').isEnabled(),false);await p.evaluate(()=>window.releasePersonnelRead());await p.locator('[data-summary]').filter({hasText:'출퇴근 기록 1건'}).waitFor();assert.equal(await p.locator('[data-summary-refresh]').isEnabled(),true);
});

for(const width of [390,1440])test('personnel annual leave shares same-year reads and refreshes independently of the month '+width,async t=>{
 const {p}=await fixture(t,width);await card(p);
 await p.evaluate(()=>{
  const request=adapter.request;
  window.annualReads=[];window.releaseAnnual=null;window.annualRemaining=5;
  adapter.request=async(path,options)=>{
   if(!path.startsWith('/attendance?settings=allowance'))return request(path,options);
   const year=new URLSearchParams(path.slice(path.indexOf('?')+1)).get('year');
   annualReads.push(year);
   if(annualReads.length===1)await new Promise(resolve=>window.releaseAnnual=resolve);
   return {accounts:[{from:year+'-01-01',to:year+'-12-31',total:15,used:15-annualRemaining,remaining:annualRemaining,pending:0}]};
  };
 });
 await p.locator('[data-tab=attendance]').click();
 await p.waitForFunction(()=>!!window.releaseAnnual);
 const month=p.locator('[data-month]'),allowance=p.locator('[data-summary-allowance]'),attendance=p.locator('[data-summary-attendance]');
 await month.fill('2026-10');
 await attendance.getByRole('heading',{name:'2026-10 근태'}).waitFor();
 await p.evaluate(()=>window.releaseAnnual());
 await allowance.getByRole('cell',{name:'5일',exact:true}).waitFor();
 await month.fill('2026-11');
 await attendance.getByRole('heading',{name:'2026-11 근태'}).waitFor();
 assert.equal(await allowance.getByRole('cell',{name:'5일',exact:true}).isVisible(),true);
 assert.deepEqual(await p.evaluate(()=>annualReads),['2026']);
 await p.evaluate(()=>window.annualRemaining=4);
 await p.getByRole('button',{name:'새로고침',exact:true}).click();
 await allowance.getByRole('cell',{name:'4일',exact:true}).waitFor();
 await p.evaluate(()=>window.annualRemaining=6);
 await month.fill('2027-01');
 await allowance.getByRole('cell',{name:'6일',exact:true}).waitFor();
 assert.match(await allowance.innerText(),/2027-01-01/);
 assert.deepEqual(await p.evaluate(()=>annualReads),['2026','2026','2027']);
});

for(const width of [390,1440])test('personnel opens the selected employee allowance and year directly '+width,async t=>{
 const f=await fixture(t,width,'owner',true),p=f.p,id='account:staff',month='2027-02',year='2027';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'allowance.save',requestKey:crypto.randomUUID(),revision:0,accounts:[
  {userId:'staff',year,from:year+'-01-01',to:year+'-12-31',base:15,carry:0,adjustment:0,reason:'가상 연차 부여'},
  {userId:'vet',year,from:year+'-02-01',to:year+'-12-31',base:10,carry:0,adjustment:0,reason:'가상 다른 직원 연차'}
 ]})}),f.env,f.owner);
 await p.reload();await card(p);await p.addScriptTag({url:url+'/clinic-attendance.js'});
 await p.evaluate(()=>{adapter.navigate=(name,opts)=>{if(name==='practice'&&view.prepareTab(opts.practiceTab))void view.open(opts);};});
 await p.locator('[name=phone]').fill('가상 연락처 초안');
 await p.locator('.personnel [data-tab=attendance]').click();
 await p.locator('.personnel [data-month]').fill(month);
 const summary=p.locator('[data-summary-allowance]');
 await summary.getByRole('row',{name:/2027-01-01 ~ 2027-12-31/}).waitFor();
 await summary.getByRole('button',{name:'연차 부여·잔여 열기',exact:true}).click();
 const dialog=p.locator('dialog.att-allowance-dialog');
 await dialog.getByText(/2027-01-01 ~ 2027-12-31/).first().waitFor();
 assert.equal(await dialog.locator('[name=allowanceYear]').inputValue(),year);
 assert.equal(await dialog.locator('[data-allowance-user]').inputValue(),'staff');
 assert.doesNotMatch(await dialog.locator('[data-allowance-content]').innerText(),/2027-02-01 ~ 2027-12-31/);
 await dialog.getByRole('button',{name:'인사카드로 돌아가기',exact:true}).click();
 await p.locator('.personnel [data-summary-allowance]').waitFor();
 assert.equal(await p.locator('.personnel [data-month]').inputValue(),month);
 await p.locator('.personnel [data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 연락처 초안');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const [width,failed] of [[390,'attendance'],[1440,'allowance']])test('personnel summary refresh keeps the successful result and retries only '+failed,async t=>{
 const {p}=await fixture(t,width);
 await card(p);
 await p.evaluate(failed=>{
  const request=adapter.request;
  window.summaryScenario={failed,updated:false,reject:null,calls:[]};
  adapter.request=(path,options)=>{
   const state=window.summaryScenario;
   const section=path.startsWith('/attendance?month=')?'attendance':path.startsWith('/attendance?settings=allowance')?'allowance':null;
   if(!section)return request(path,options);
   state.calls.push(section);
   if(state.updated&&state.failed===section)return new Promise((_,reject)=>{state.reject=reject;});
   const count=state.updated?2:1;
   return Promise.resolve(section==='attendance'?{items:Array(count).fill({}),plans:[]}:{accounts:[{from:'2026-01-01',to:'2026-12-31',total:10,used:10-count,remaining:count,pending:0}]});
  };
 },failed);
 const attendance=p.locator('[data-summary-attendance]'),allowance=p.locator('[data-summary-allowance]');
 const refresh=p.locator('[data-summary-refresh]');
 await p.locator('[data-tab=attendance]').click();
 await attendance.getByText(/출퇴근 기록 1건/).waitFor();
 await allowance.getByRole('cell',{name:'1일',exact:true}).waitFor();
 await p.evaluate(()=>{window.summaryScenario.updated=true;});
 await refresh.click();
 const [healthy,unavailable,newValue]=failed==='attendance'?[allowance,attendance,/2일/]:[attendance,allowance,/출퇴근 기록 2건/];
 await healthy.getByText(newValue).waitFor();
 assert.equal(await refresh.isDisabled(),true);
 await p.evaluate(()=>window.summaryScenario.reject(new Error('가상 조회 실패')));
 await unavailable.getByText(/이전 조회 결과입니다/).waitFor();
 assert.equal(await healthy.getByText(/이전 조회 결과입니다/).count(),0);
 await p.evaluate(()=>{window.summaryScenario.failed=null;});
 await unavailable.getByRole('button',{name:/다시 불러오기/}).click();
 await unavailable.getByRole('button',{name:/다시 불러오기/}).waitFor({state:'detached'});
 await (failed==='attendance'?attendance.getByText(/출퇴근 기록 2건/):allowance.getByRole('cell',{name:'2일',exact:true})).waitFor();
 assert.deepEqual(await p.evaluate(()=>window.summaryScenario.calls),['attendance','allowance','attendance','allowance',failed]);
});

for(const width of [390,1440]){
 test('personnel unrelated employee revision saves without comparison '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('MY-PHONE');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('KEEP-REASON');
  await f.post({action:'save',id:'account:owner',person:{name:'가상 원장',phone:'OTHER-PHONE'}});await saved(p);
  assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.phone,'MY-PHONE');assert.equal((await f.api('GET',null,f.owner,'id=account:owner')).card.phone,'OTHER-PHONE');assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'');assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.weeklyHours,35);
 });
 test('personnel different fields merge without comparison and preserve both '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('MY-PHONE');const prior=await f.api('GET',null,f.owner,'id=account:staff');await f.post({action:'save',id:'account:staff',person:{...prior.card,job:'NEW-JOB'}});await saved(p);assert.equal(await p.locator('dialog').count(),0);assert.equal(await p.locator('[name=phone]').inputValue(),'MY-PHONE');assert.equal(await p.locator('[name=job]').inputValue(),'NEW-JOB');
 });
 test('personnel hides denied document metadata and retries only the list with draft and search intact '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',filename='가상 근로계약.pdf';
  await f.post({action:'save',id,person:{name:'가상 직원'}});
  await f.post({action:'document.add',id,name:filename,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic').toString('base64')});
  await p.reload();await card(p);await p.locator('[name=phone]').fill('가상 작성 중 연락처');
  await p.locator('[data-tab=documents]').click();
  const search=p.getByRole('searchbox',{name:'파일명 검색'});await search.fill('가상 근로');
  await p.locator('[data-file]').setInputFiles({name:'작성 중 가상 문서.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 pending')});
  await p.locator('[data-employee-access]').check();
  await p.evaluate(()=>{
   const original=adapter.request;
   window.documentReadStatus=0;
   adapter.request=async (path,options={})=>{
    if(window.documentReadStatus&&path.startsWith('/personnel?id=')&&options.method!=='POST')throw Object.assign(Error('가상 목록 조회 실패'),{status:window.documentReadStatus});
    const result=await original(path,options);
    if(options.method==='POST'&&JSON.parse(options.body).action==='document.update')window.documentReadStatus=403;
    return result;
   };
  });
  await p.locator('[data-docs] [data-archive]').click();
  const retry=p.locator('[data-doc-retry]'),status=p.locator('[data-personnel-status]');
  await status.filter({hasText:'문서 목록 조회 권한을 확인해주세요.'}).waitFor();
  await retry.waitFor();
  assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.documents[0].archived,true);
  const hidden=p.locator('[data-docs],[data-doc-archive],[data-document-preview],[data-download],[data-access],[data-archive],[data-upload]');
  assert.equal(await hidden.count(),0);
  assert.equal(await search.inputValue(),'가상 근로');
  await search.fill('근로계약');
  await p.evaluate(()=>{window.documentReadStatus=500;});
  await retry.click();
  await status.filter({hasText:'문서 목록 조회에 실패했습니다.'}).waitFor();
  assert.equal(await hidden.count(),0);
  assert.equal(await search.inputValue(),'근로계약');
  await p.evaluate(()=>{window.documentReadStatus=0;});
  await retry.click();
  await p.locator('[data-archived-docs]').getByText(filename,{exact:true}).waitFor();
  assert.equal(await search.inputValue(),'근로계약');
  assert.equal(await p.locator('[data-file]').evaluate(element=>element.files[0].name),'작성 중 가상 문서.pdf');
  assert.equal(await p.locator('[data-employee-access]').isChecked(),true);
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);
  await p.locator('[data-tab=basic]').click();
  assert.equal(await p.locator('[name=phone]').inputValue(),'가상 작성 중 연락처');
 });

 test('personnel confirmed document upload retries GET only preserving drafts and selected next file '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('DRAFT-PHONE');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('DRAFT-REASON');await p.locator('[data-tab=documents]').click();
  await p.locator('[data-file]').setInputFiles({name:'saved.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.evaluate(()=>{const original=adapter.request;adapter.request=async(path,options={})=>{const r=await original(path,options);if(options.method==='POST'&&JSON.parse(options.body).action==='document.add')failGet=true;return r;};});
  await p.locator('[data-upload]').click();await p.locator('[data-doc-retry]').waitFor();assert.match(await p.locator('[data-doc-refresh]').innerText(),/문서를 등록했습니다/);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.documents.length,1);assert.equal(await p.locator('[data-file]').evaluate(e=>e.files.length),0);
  await p.locator('[data-file]').setInputFiles({name:'next.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nnext\n%%EOF')});await p.locator('[data-employee-access]').check();const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);await p.evaluate(()=>failGet=true);await p.locator('[data-doc-retry]').click();await p.locator('[data-doc-retry]').waitFor();await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'DRAFT-PHONE');await p.locator('[data-tab=documents]').click();await p.locator('[data-doc-retry]').click();await p.locator('[data-download]').waitFor();
  assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);assert.equal(await p.locator('[data-doc-retry]').count(),0);assert.equal(await p.locator('[data-file]').evaluate(e=>e.files[0].name),'next.pdf');assert.equal(await p.locator('[data-employee-access]').isChecked(),true);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.documents.length,1);await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'DRAFT-REASON');
 });
}
test('personnel comparison shows only true conflicting fields and preserves other drafts',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('LOCAL-PHONE');await p.locator('[name=position]').fill('LOCAL-POSITION');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('REASON');const before=await f.api('GET',null,f.owner,'id=account:staff');await f.post({action:'save',id:'account:staff',person:{...before.card,phone:'REMOTE-PHONE',job:'REMOTE-JOB'}});await p.locator('[data-save]').click();await p.locator('dialog [data-merge]').waitFor();assert.equal(await p.locator('[data-keep]').count(),1);assert.equal(await p.locator('[data-keep]').getAttribute('data-keep'),'phone');await p.locator('[data-keep=phone]').uncheck();await p.locator('[data-merge]').click();await saved(p);await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'REMOTE-PHONE');assert.equal(await p.locator('[name=position]').inputValue(),'LOCAL-POSITION');assert.equal(await p.locator('[name=job]').inputValue(),'REMOTE-JOB');await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'');
});
test('personnel identical concurrent value needs no comparison',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('SAME');const old=await f.api('GET',null,f.owner,'id=account:staff');await f.post({action:'save',id:'account:staff',person:{...old.card,phone:'SAME'}});await saved(p);assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api()).revision,2);
});
test('personnel repeated unrelated revisions stop safely with draft intact',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('KEEP');await p.evaluate(()=>{const original=adapter.request;window.conflictAttempts=0;adapter.request=async(path,o={})=>{if(o.method==='POST'){window.conflictAttempts++;throw Object.assign(Error('시험 동시 수정'),{status:409});}return original(path,o);};});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'다른 변경이 이어지고'}).waitFor();assert.equal(await p.evaluate(()=>window.conflictAttempts),3);assert.equal(await p.locator('[name=phone]').inputValue(),'KEEP');assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.phone,'');
});
test('personnel document refresh does not hide concurrent personnel or employment conflict',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('LOCAL-PHONE');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('LOCAL-REASON');await p.locator('[data-tab=documents]').click();await p.locator('[data-file]').setInputFiles({name:'saved.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.evaluate(()=>{const original=adapter.request;adapter.request=async(path,o={})=>{const r=await original(path,o);if(o.method==='POST'&&JSON.parse(o.body).action==='document.add')failGet=true;return r;};});await p.locator('[data-upload]').click();await p.locator('[data-doc-retry]').waitFor();const prior=await f.api('GET',null,f.owner,'id=account:staff');await f.post({action:'save',id:'account:staff',person:{...prior.card,phone:'REMOTE-PHONE'}});
 await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance',{method:'POST',body:JSON.stringify({action:'profile.save',revision:0,profile:{userId:'staff',kind:'employee',joined:'',left:'',reviewOn:'',weeklyHours:30,weeklyHoliday:-1,note:''},reason:'동시 수정',requestKey:'doc-concurrent-profile'})}),f.env,f.owner);
 await p.locator('[data-doc-retry]').click();await p.locator('[data-download]').waitFor();await p.locator('[data-tab=basic]').click();await p.locator('[data-save]').click();await p.locator('dialog [data-merge]').waitFor();assert.match(await p.locator('dialog').innerText(),/REMOTE-PHONE/);await p.locator('[data-merge]').click();await p.locator('[data-tab=employment]').click();await p.locator('[data-save]').click();await p.locator('dialog [data-keep]').waitFor();assert.match(await p.locator('dialog').innerText(),/30/);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.weeklyHours,30);
});


async function remoteProfile(f,userId,patch={},revision=0){return f.c.staffAttendance(new Request('https://test.invalid/saas/attendance',{method:'POST',body:JSON.stringify({action:'profile.save',revision,profile:{userId,kind:'employee',joined:'',left:'',reviewOn:'',weeklyHours:0,weeklyHoliday:-1,note:'',...patch},reason:'synthetic concurrent edit',requestKey:crypto.randomUUID()})}),f.env,f.owner);}
async function failReadAfterSave(p){await p.evaluate(()=>{const original=adapter.request;let once=true;adapter.request=async(path,o={})=>{const r=await original(path,o);if(once&&o.method==='POST'&&JSON.parse(o.body).action==='save'){once=false;failGet=true;}return r;};});}
for(const width of [390,1440]){
 test('personnel new card confirmed save survives read failure and edited retry '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await p.locator('[data-new]').click();await p.locator('[name=name]').fill('SYNTHETIC NEW');await failReadAfterSave(p);await p.locator('[data-save]').click();await p.locator('[data-card-retry]').waitFor();
  const first=(await f.api()).items.find(x=>x.name==='SYNTHETIC NEW');assert.ok(first);assert.equal(await p.locator('[data-save]').isEnabled(),false);
  await p.locator('[name=phone]').fill('NEW PHONE');await saved(p);const matches=(await f.api()).items.filter(x=>x.name==='SYNTHETIC NEW');assert.equal(matches.length,1);assert.equal(matches[0].id,first.id);assert.equal((await f.api('GET',null,f.owner,'id='+first.id)).card.phone,'NEW PHONE');assert.equal(await p.locator('[data-card-retry]').count(),0);
 });
 test('personnel saved card GET retry preserves subsequent edits employment reason and file '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('SAVED PHONE');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('KEEP REASON');await failReadAfterSave(p);await p.locator('[data-save]').click();await p.locator('[data-card-retry]').waitFor();
  await p.locator('[data-tab=documents]').click();await p.locator('[data-file]').setInputFiles({name:'pending.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')});await p.locator('[data-employee-access]').check();await p.locator('[data-tab=basic]').click();await p.locator('[name=phone]').fill('LATER PHONE');const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
  await p.evaluate(()=>failGet=true);await p.locator('[data-card-retry]').click();await p.locator('[data-personnel-status]').filter({hasText:'저장은 완료'}).waitFor();await p.waitForFunction(()=>!document.querySelector('[data-back]').disabled);assert.equal(await p.locator('[name=phone]').inputValue(),'LATER PHONE');await p.locator('[data-card-retry]').click();await p.waitForFunction(()=>!document.querySelector('[data-card-retry]'));
  assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);assert.equal(await p.locator('[name=phone]').inputValue(),'LATER PHONE');assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.phone,'SAVED PHONE');await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'KEEP REASON');await p.locator('[data-tab=documents]').click();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files[0]?.name),'pending.pdf');assert.equal(await p.locator('[data-employee-access]').isChecked(),true);
 });
 test('personnel unrelated employment revision saves without comparison '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('UNSAVED PHONE');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('MY REASON');await remoteProfile(f,'owner',{weeklyHours:40});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다'}).waitFor();assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.weeklyHours,35);assert.equal((await f.api('GET',null,f.owner,'id=account:owner')).card.profile.weeklyHours,40);await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'UNSAVED PHONE');assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.phone,'UNSAVED PHONE');
 });
 test('personnel employment different fields merge automatically '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('MY REASON');await remoteProfile(f,'staff',{note:'REMOTE NOTE'});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다'}).waitFor();assert.equal(await p.locator('dialog').count(),0);const c=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(c.card.profile.weeklyHours,35);assert.equal(c.card.profile.note,'REMOTE NOTE');assert.equal(await p.locator('[data-profile=note]').inputValue(),'REMOTE NOTE');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'');
 });
}
test('personnel employment true collision keeps non-conflicting local and remote fields',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile=joined]').fill('2026-12-01');await p.locator('[data-profile-reason]').fill('KEEP REASON');await remoteProfile(f,'staff',{weeklyHours:30,note:'REMOTE NOTE'});await p.locator('[data-save]').click();await p.locator('dialog [data-current]').waitFor();assert.match(await p.locator('dialog').innerText(),/35/);assert.doesNotMatch(await p.locator('dialog').innerText(),/REMOTE NOTE|2026-12-01/);await p.locator('[data-current]').click();assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'30');assert.equal(await p.locator('[data-profile=joined]').inputValue(),'2026-12-01');assert.equal(await p.locator('[data-profile=note]').inputValue(),'REMOTE NOTE');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'KEEP REASON');await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다'}).waitFor();assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.joined,'2026-12-01');
});
test('personnel employment identical concurrent values need no comparison',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('MY REASON');await remoteProfile(f,'staff',{weeklyHours:35});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다'}).waitFor();assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).profileRevision,1);
});
test('personnel employment repeated unrelated conflicts stop without losing draft',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('KEEP');await p.evaluate(()=>{const original=adapter.request;window.attempts=0;adapter.request=async(path,o={})=>{if(path==='/attendance'&&o.method==='POST'){window.attempts++;throw Object.assign(Error('Synthetic conflict'),{status:409});}return original(path,o);};});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'다른 변경이 이어지고'}).waitFor();assert.equal(await p.evaluate(()=>window.attempts),3);assert.equal(await p.locator('dialog').count(),0);assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'KEEP');
});
test('personnel saved card read retry does not mask subsequent real conflict',async t=>{
 const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('SAVED');await failReadAfterSave(p);await p.locator('[data-save]').click();await p.locator('[data-card-retry]').waitFor();await p.locator('[name=phone]').fill('LATER');const c=await f.api('GET',null,f.owner,'id=account:staff');await f.post({action:'save',id:'account:staff',person:{...c.card,phone:'REMOTE'}});await p.locator('[data-card-retry]').click();await p.locator('dialog [data-merge]').waitFor();assert.match(await p.locator('dialog').innerText(),/REMOTE/);assert.match(await p.locator('dialog').innerText(),/LATER/);await p.locator('[data-cancel]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'LATER');assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.phone,'REMOTE');
});

for(const width of [390,1440]){
 test('payroll effective terms preserve unrelated personnel/profile/document drafts '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('인사 미저장');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('30');await p.locator('[data-profile-reason]').fill('근무 기준 미저장');await p.locator('[data-tab=documents]').click();await p.locator('[data-file]').setInputFiles({name:'가상서류.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nsynthetic')});await p.locator('[data-tab=salary]').click();await p.locator('[data-extra=effective]').fill('2026-01-01');await p.locator('[data-extra=reason]').fill('약정');await p.locator('[data-extra=termAmount0]').fill('3000000');await p.locator('[data-extra=termCalculation0]').fill('월 고정액');await p.locator('[data-term-save]').click();await p.locator('[data-term-edit]').waitFor();assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.salaryTerms[0].total,3000000);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'인사 미저장');await p.locator('[data-tab=employment]').click();assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'30');assert.equal(await p.locator('[data-profile-reason]').inputValue(),'근무 기준 미저장');await p.locator('[data-tab=documents]').click();assert.equal(await p.locator('[data-file]').evaluate(e=>e.files[0].name),'가상서류.pdf');});
 test('payroll HR checks and current changes update status with history '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-check="join.contract"]').check();await p.locator('[data-extra="check-join.contract"]').fill('가상 확인');await p.locator('[data-check-save="join.contract"]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.locator('[data-extra=kind]').selectOption('leave');await p.locator('[data-extra=value]').fill('휴직 예정');await p.locator('[data-extra=reason]').fill('직원 협의');await p.locator('[data-hr-save]').click();await p.locator('[data-changes]').filter({hasText:'휴직 예정'}).waitFor();const c=(await f.api('GET',null,f.owner,'id=account:staff')).card;assert.equal(c.hrChecklist['join.contract'].done,true);assert.equal(c.hrChanges.length,1);assert.equal(c.status,'leave');assert.ok(c.hrChanges[0].appliedAt);if(process.env.PERSONNEL_ARTIFACTS){fs.mkdirSync(process.env.PERSONNEL_ARTIFACTS,{recursive:true});await p.screenshot({path:path.join(process.env.PERSONNEL_ARTIFACTS,'hr-'+width+'.png'),fullPage:true});}assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);});
 test('payroll draft finalize publish and correction keeps immutable history '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill('2026-11');await p.locator('[data-extra=month]').dispatchEvent('change');await p.locator('[data-pay-start]').waitFor();await p.locator('[data-pay-start]').click();await p.locator('[data-extra=payDate]').fill('2026-11-30');await p.locator('[data-extra=earnAmount0]').fill('3000000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.locator('[data-pay-confirm]').check();await p.locator('[data-extra=confirmReason]').fill('급여·근태 확인');await p.locator('[data-pay-finalize]').click();await p.locator('[data-pay-publish]').waitFor();await p.locator('[data-pay-publish]').click();await p.locator('[data-pay-unpublish]').waitFor();const own=await f.api('GET',null,f.staff,'id=account:staff&payroll=1&month=2026-11');assert.equal(own.statement.gross,3000000);await p.locator('[data-slip-print]').click();const text=await p.evaluate(()=>{const el=document.querySelector('iframe');el.contentWindow.print=()=>{};return el.contentDocument.body.innerText;});assert.match(text,/3,000,000원/);assert.match(text,/월 고정액/);await p.locator('[data-extra=correctionReason]').fill('수당 정정');await p.locator('[data-pay-correct]').click();await p.locator('[data-pay-save]').waitFor();assert.equal((await f.api('GET',null,f.staff,'id=account:staff&payroll=1&month=2026-11')).statement.version,1);assert.equal(await p.locator('[data-extra=confirmReason]').inputValue(),'');assert.ok(await p.locator('[data-pay-unpublish]').isEnabled());assert.equal((await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month=2026-11')).versions.length,1);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);});
}
test('payroll successful write failed refresh retries GET only and retains other drafts',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('보존할 연락처');await p.locator('[data-tab=hr]').click();await p.locator('[data-check="join.contract"]').check();await p.evaluate(()=>failGet=true);await p.locator('[data-check-save="join.contract"]').click();await p.locator('[data-extra-status]').filter({hasText:'저장은 완료됐습니다.'}).waitFor();const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);assert.equal(await p.locator('[data-check-save="join.contract"]').isDisabled(),true);await p.locator('[data-extra-reload]').click();await p.locator('[data-extra-status]').filter({hasText:'최신 자료를 확인했습니다.'}).waitFor();assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'보존할 연락처');});
test('payroll failed save keeps draft and nonoverlapping changes merge',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-pay-start]').click();await p.locator('[data-extra=earnAmount0]').fill('3000000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.evaluate(()=>failPost=true);await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'시험 저장 실패'}).waitFor();assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'3000000');await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.locator('[data-extra=earnAmount0]').fill('3100000');const month=await p.locator('[data-extra=month]').inputValue(),r=await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month='+month);await f.post({action:'payroll.save',id:'account:staff',month,payrollRevision:r.revision,sourceToken:r.preparation.token,draft:{...r.draft,note:'다른 관리자 수정'}});await p.locator('[data-extra-reload]').click();await p.locator('[data-extra=note]').filter({visible:true}).waitFor();await p.waitForFunction(()=>document.querySelector('[data-extra=note]')?.value==='다른 관리자 수정');assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'3100000');assert.equal(await p.locator('[data-pay-draft-conflict]').count(),0);assert.equal(await p.locator('[data-pay-save]').isEnabled(),true);});


for(const width of [390,1440])test('personnel change recovery uses a receipt and retires only the submitted draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 await p.locator('[name=phone]').fill('작성 중인 가상 연락처');
 await p.locator('[data-tab=hr]').click();
 const value=p.locator('[data-extra=value]'),reason=p.locator('[data-extra=reason]');
 await value.fill('가상 담당 변경');await reason.fill('가상 협의');
 await p.evaluate(()=>{const original=window.fetch;let drop=true;window.hrWrites=[];window.fetch=async(path,opts={})=>{
  const isChange=opts.method==='POST'&&JSON.parse(opts.body).action==='hr.change.save';
  if(isChange)window.hrWrites.push(opts.body);
  const r=await original(path,opts);
  if(isChange&&drop){drop=false;throw Error('가상 응답 연결 끊김');}
  return r;
 };});
 await p.locator('[data-hr-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'가상 응답 연결 끊김'}).waitFor();
 if(width===1440){await value.fill('새로 작성 중인 가상 내용');await reason.fill('새로 작성 중인 가상 사유');}
 await p.locator('[data-extra-reload]').click();
 await p.locator('[data-extra-status]').filter({hasText:'인사 변동 저장을 확인했습니다.'}).waitFor();
 await p.locator('[data-changes]').filter({hasText:'가상 담당 변경'}).waitFor();
 assert.equal(await value.inputValue(),width===1440?'새로 작성 중인 가상 내용':'');
 assert.equal(await reason.inputValue(),width===1440?'새로 작성 중인 가상 사유':'');
 assert.equal(await p.evaluate(()=>window.hrWrites.length),1);
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.hrChanges.length,1);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 가상 연락처');
});

test('uncertain personnel change retains the same request on lookup and retry',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await card(p);await saved(p);await p.locator('[data-tab=hr]').click();
 const value=p.locator('[data-extra=value]'),reason=p.locator('[data-extra=reason]');
 await value.fill('가상 직무 변경');await reason.fill('가상 변경 사유');
 await p.evaluate(()=>{const original=window.fetch;let drop=true;window.hrWrites=[];window.fetch=(path,opts={})=>{
  if(opts.method==='POST'&&JSON.parse(opts.body).action==='hr.change.save'){
   window.hrWrites.push(opts.body);
   if(drop){drop=false;return Promise.reject(Error('가상 연결 실패'));}
  }
  return original(path,opts);
 };});
 await p.locator('[data-hr-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'가상 연결 실패'}).waitFor();
 await value.fill('나중에 작성한 가상 직무');await reason.fill('나중에 작성한 가상 사유');
 await p.locator('[data-extra-reload]').click();
 await p.locator('[data-extra-status]').filter({hasText:'저장 여부는 확인되지 않았습니다.'}).waitFor();
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.hrChanges.length,0);
 await p.getByRole('button',{name:'이전 저장 요청 다시 시도',exact:true}).click();
 await p.locator('[data-extra-status]').filter({hasText:'이전 인사 변동을 저장했습니다.'}).waitFor();
 assert.equal(await p.evaluate(()=>window.hrWrites.length===2&&window.hrWrites[0]===window.hrWrites[1]),true);
 assert.equal(await value.inputValue(),'나중에 작성한 가상 직무');
 assert.equal(await reason.inputValue(),'나중에 작성한 가상 사유');
 const rows=(await f.api('GET',null,f.owner,'id='+id)).card.hrChanges;
 assert.equal(rows.length,1);assert.equal(rows[0].value,'가상 직무 변경');
});
for(const width of [390,1440])test('payroll term concurrent change compares without discarding local edits '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await card(p);await saved(p);
 const id='account:staff',term={effective:'2026-01-01',reason:'약정',lines:[
  {name:'기본급',amount:3000000,calculation:'월 고정액'},{name:'식대',amount:200000,calculation:'월 정액'}
 ]};
 await f.post({action:'salary.term.save',id,term});
 await p.locator('[data-tab=salary]').click();
 await p.locator('[data-extra-reload]').click();
 await p.locator('[data-term-edit]').click();
 await p.locator('[data-extra=termAmount0]').fill('3100000');
 await p.locator('[data-extra=reason]').fill('인상');
 const current=(await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms[0];
 await f.post({action:'salary.term.save',id,termId:current.id,expectedTerm:current,term:{...term,lines:[
  {...term.lines[0],amount:3200000},term.lines[1],{name:'성과급',amount:100000,calculation:'성과 기준'}
 ]}});
 await p.locator('[data-extra-reload]').click();
 await p.locator('[data-term-local]').waitFor();
 const save=p.locator('[data-term-save]'),compare=p.locator('[data-term-conflict]');
 const amount=compare.getByRole('row',{name:/기본급 · 금액/}).getByRole('cell');
 const bonus=compare.getByRole('row',{name:/성과급/}).getByRole('cell');
 assert.deepEqual(await compare.getByRole('columnheader').allTextContents(),['항목','기존 값','최신 값','내 입력']);
 assert.deepEqual(await amount.allTextContents(),['3,000,000원','3,200,000원','3,100,000원']);
 assert.deepEqual(await bonus.allTextContents(),['없음','성과급 · 100,000원 · 성과 기준','없음']);
 assert.doesNotMatch(await compare.innerText(),/식대|월 고정액|월 정액/);
 assert.equal(await save.isDisabled(),true);
 assert.equal(await p.locator('[data-extra=termAmount0]').inputValue(),'3100000');
 await p.locator('[data-extra=termAmount0]').fill('3150000');
 assert.equal(await amount.last().textContent(),'3,150,000원');
 assert.equal(await save.isDisabled(),true);
 await p.locator('[data-term-local]').click();
 assert.equal(await p.locator('[data-extra=reason]').inputValue(),'인상');
 const beforeSave=(await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms[0];
 assert.equal(beforeSave.total,3500000);
 await save.click();
 await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();
 const savedTerm=(await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms[0];
 assert.equal(savedTerm.total,3350000);
 assert.equal(savedTerm.reason,'인상');
});


for(const width of [390,1440]){
 test('unified personnel save reports partial failure and retries only remaining profile '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[name=phone]').fill('SAVED-PHONE');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=joined]').fill('2024-01-01');await p.evaluate(()=>{const original=adapter.request;let once=true;adapter.request=(path,o={})=>{if(once&&path==='/attendance'&&o.method==='POST'){once=false;throw Error('근태 연결 시험 실패');}return original(path,o);};});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준은 저장되지 않았습니다.'}).waitFor();let c=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(c.card.phone,'SAVED-PHONE');assert.equal(c.card.profile.joined,'');const writes=await p.evaluate(()=>calls.filter(x=>x[0]==='/personnel'&&x[1]==='POST').length);await saved(p);c=await f.api('GET',null,f.owner,'id=account:staff');assert.equal(c.card.profile.joined,'2024-01-01');assert.equal(await p.evaluate(()=>calls.filter(x=>x[0]==='/personnel'&&x[1]==='POST').length),writes);});
 test('payroll month auto loads and preserves unsaved draft; one click finalization '+width,async t=>{const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill('2026-10');await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · 2026-10'}).waitFor();await p.locator('[data-pay-start]').click();await p.locator('[data-extra=payDate]').fill('2026-10-31');await p.locator('[data-extra=earnAmount0]').fill('3000000');await p.locator('[data-extra=earnCalculation0]').fill('월 고정액');await p.locator('[data-extra=month]').fill('2026-11');await p.locator('[data-extra-status]').filter({hasText:'현재 월과 작성 내용은 유지됩니다.'}).waitFor();assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-10');assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'3000000');await p.locator('[data-pay-confirm]').check();await p.locator('[data-extra=confirmReason]').fill('확인 완료');await p.locator('[data-pay-finalize]').click();await p.locator('[data-pay-publish]').waitFor();const r=await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month=2026-10');assert.equal(r.versions[0].gross,3000000);assert.equal(r.draft,null);assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),2);});
}
test('profile acknowledged save read failure does not submit twice',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=joined]').fill('2024-01-01');await p.evaluate(()=>{const original=adapter.request;adapter.request=async(path,o={})=>{const r=await original(path,o);if(o.method==='POST'&&path==='/attendance')failGet=true;return r;};});await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준은 저장됐습니다.'}).waitFor();assert.equal(await p.locator('[data-save]').isDisabled(),true);await p.locator('[data-work-profile-retry]').click();await p.getByText('최신 근무 기준을 불러왔습니다.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>calls.filter(([url,method])=>url==='/attendance'&&method==='POST').length),1);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.profile.joined,'2024-01-01');});
test('HR current field update preserves conflicting local draft for later comparison',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[name=position]').fill('작성 중 직책');await p.locator('[data-tab=hr]').click();await p.locator('[data-extra=kind]').selectOption('position');await p.locator('[data-extra=value]').fill('확정 직책');await p.locator('[data-extra=reason]').fill('발령');await p.locator('[data-hr-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=position]').inputValue(),'작성 중 직책');await p.locator('[data-save]').click();await p.locator('dialog [data-merge]').waitFor();assert.match(await p.locator('dialog').innerText(),/확정 직책/);assert.equal((await f.api('GET',null,f.owner,'id=account:staff')).card.position,'확정 직책');});


test('unified save ignores completed response after clinic identity changes',async t=>{const f=await fixture(t),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=joined]').fill('2024-01-01');await p.evaluate(()=>{const original=adapter.request;window.waitingProfile=false;adapter.request=async(path,o={})=>{const r=await original(path,o);if(path==='/attendance'&&o.method==='POST'){window.waitingProfile=true;await new Promise(resolve=>window.releaseProfile=resolve);}return r;};});await p.locator('[data-save]').click();await p.waitForFunction(()=>window.waitingProfile);await p.evaluate(async()=>{identity='other-clinic';await view.open();window.releaseProfile();});await p.locator('[data-people]').waitFor();assert.equal(await p.locator('[data-card-form]').count(),0);});

for(const width of [390,1440])test('employee deduction estimates preserve supported and adjusted amounts on save and reload '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await card(p);await saved(p);
 await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();await p.locator('[data-extra=month]').fill('2026-11');await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · 2026-11'}).waitFor();await p.locator('[data-pay-start]').click();
 const fld=k=>p.locator('[data-extra='+k+']'),ded=i=>fld('deductAmount'+i);
 await fld('earnAmount0').fill('2500000');await fld('earnAmount1').fill('200000');await fld('earnCalculation0').fill('기본급');await fld('earnCalculation1').fill('식대');
 assert.equal(await ded(4).inputValue(),'35600');assert.equal(await ded(3).inputValue(),'11800');
 await p.locator('[data-deduction-panel] summary').click();await p.locator('[data-estimate=mealExempt]').selectOption('0');assert.match(await p.locator('[data-estimate-status]').innerText(),/2,700,000원/);await p.locator('[data-estimate=mealExempt]').selectOption('1');await p.locator('[data-estimate=percent]').selectOption('80');assert.equal(await ded(4).inputValue(),'28480');
 await ded(0).fill('0');await fld('deductCalculation0').fill('지원 후 고지액');await fld('payDate').fill('2026-11-25');await fld('earnAmount0').fill('2600000');assert.equal(await ded(0).inputValue(),'0');assert.equal(await fld('deductCalculation0').inputValue(),'지원 후 고지액');
 await p.locator('[data-pay-save]').click();await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();const before=await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month=2026-11');assert.equal(before.draft.deductions.find(x=>x.name==='국민연금').amount,0);
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-month]').waitFor();await fld('month').fill('2026-11');await p.locator('[data-deduction-enable]').filter({hasText:'예상 공제 다시 계산'}).waitFor();assert.equal(await p.locator('[data-pay-save]').isDisabled(),true);
 await fld('earnAmount0').fill('2500000');await p.locator('[data-estimate-status]').waitFor();assert.equal(await ded(0).inputValue(),'0');assert.equal(await ded(4).inputValue(),'28480');await ded(4).fill('20000');assert.equal(await ded(5).inputValue(),'2000');await fld('earnAmount0').fill('2700000');assert.equal(await ded(4).inputValue(),'20000');assert.equal(await ded(5).inputValue(),'2000');assert.equal(await ded(0).inputValue(),'0');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});

require('./helpers/personnel-payroll-reconciliation-cases.cjs')({test,assert,fixture,card,saved,changeSalaryBasis,payrollNames});

for(const width of [390,1440]){
 test('personnel calendar deadlines reach the correct card field and preserve the list '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',date=new Date(Date.now()+32400000+86400000).toISOString().slice(0,10);
  await card(p);await saved(p);
  const record=(await f.api('GET',null,f.owner,'id='+id)).card;
  await f.post({action:'save',id,person:{...record,contractEnd:date,probationEnd:date,qualifications:[{name:'가상 면허',number:'',issued:'',expires:date}]}});
  await remoteProfile(f,'staff',{reviewOn:date});
  await p.locator('[data-back]').click();await p.locator('[data-deadline=contractEnd]').waitFor();
  await p.locator('[data-query]').fill(record.name);
  for(const [key,tab,selector] of [['contractEnd','employment','[name=contractEnd]'],['probationEnd','employment','[name=probationEnd]'],['reviewOn','employment','[data-profile=reviewOn]'],['expires','qualifications','[data-field=expires]']]){
   await p.locator('[data-deadline="'+key+'"]').first().click();await p.locator('[data-tab="'+tab+'"][aria-pressed=true]').waitFor();assert.equal(await p.locator(selector).evaluate(e=>e===document.activeElement),true);assert.equal(await p.locator(selector).inputValue(),date);await p.locator('[data-back]').click();await p.locator('[data-deadline=contractEnd]').waitFor();assert.equal(await p.locator('[data-query]').inputValue(),record.name);
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 });
 test('personnel deadline return focuses the same alert after refresh or falls back to the employee row '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',date=new Date(Date.now()+32400000+86400000).toISOString().slice(0,10),name='가상 인사 일정 직원';
  const read=()=>f.api('GET',null,f.owner,'id='+id);
  await f.post({action:'save',id,person:{name,probationEnd:date}});
  await p.reload();
  const reminder=p.locator('[data-deadline="probationEnd"][data-employee="'+id+'"]');
  const search=p.locator('[data-query]'),filter=p.locator('[data-filter]');
  await search.fill(name);await filter.selectOption('all');
  await reminder.click();
  const dateInput=p.locator('[name=probationEnd]');
  await dateInput.waitFor();
  assert.equal(await dateInput.evaluate(el=>document.activeElement===el),true);
  const draft=p.locator('[data-profile="note"]');
  await draft.fill('가상 근무 기준 작성 메모');
  let release,start;
  const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>start=resolve);
  t.after(release);
  await p.route(u=>u.pathname.endsWith('/personnel')&&!u.search,async route=>{start();await gate;await route.fallback();},{times:1});
  await p.locator('[data-back]').click();
  await started;
  assert.equal(await reminder.evaluate(el=>document.activeElement===el),true);
  if(width===1440)await f.post({action:'save',id,person:{...(await read()).card,probationEnd:''}});
  release();
  await p.waitForFunction(()=>!document.querySelector('[data-personnel-status]').textContent.trim());
  const employee=p.locator('[data-person="'+id+'"]');
  if(width===1440){
   assert.equal(await reminder.count(),0);
   assert.equal(await employee.evaluate(el=>document.activeElement===el),true);
   await employee.click();
  }else{
   assert.equal(await reminder.evaluate(el=>document.activeElement===el),true);
   await reminder.click();
  }
  assert.equal(await draft.inputValue(),'가상 근무 기준 작성 메모');
  await p.locator('[data-back]').click();
  assert.equal(await search.inputValue(),name);
  assert.equal(await filter.inputValue(),'all');
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
 });
 test('personnel agreement start and renewal expiry open the matching signed contract '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff';
  const date=n=>new Date(Date.now()+32400000+n*86400000).toISOString().slice(0,10);
  const name='가상 갱신 계약서.pdf',read=()=>f.api('GET',null,f.owner,'id='+id);
  await card(p);await saved(p);
  await f.post({action:'document.add',id,name,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic renewal').toString('base64')});
  const doc=(await read()).card.documents[0];
  const add=(start,end)=>f.post({action:'contract.record',id,contract:{signedOn:date(0),start:date(start),end:date(end),documentId:doc.id}});
  await add(1,20);await add(3,20);
  const target=(await read()).card.staffRecords.contracts[0].id;
  await p.locator('[data-back]').click();
  const deadline=p.locator('[data-deadline=contractEnd]'),history=p.locator('[data-staff-person=contracts]'),record=history.locator('[data-contract-record="'+target+'"]');
  const checkTarget=async label=>{
   await deadline.filter({hasText:label+' '+(label==='계약 시작'?date(1):date(20))}).click();
   await record.waitFor();
   assert.equal(await record.evaluate(el=>el===document.activeElement),true);
   assert.match(await record.innerText(),/가상 갱신 계약서/);
   assert.equal(await p.locator('[name=contractEnd]').isVisible(),false);
  };
  await checkTarget('계약 시작');
  await add(-10,0);
  const before=(await read()).card.staffRecords.contracts;
  await p.locator('[data-back]').click();
  await checkTarget('계약 종료');
  assert.deepEqual((await read()).card.staffRecords.contracts,before);
 });
 test('human readable HR checks and payroll month history preserve edits '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-09';await card(p);await saved(p);
  async function hr(task,done,note){await f.post({id,action:'hr.check.save',task,done,note});}
  await hr('join.account',true,'유지할 확인');await hr('join.contract',true,'서류 검토');await hr('join.contract',true,'보완 완료');
  const q=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);await f.post({id,action:'payroll.save',month,payrollRevision:q.revision,sourceToken:q.preparation.token,draft:{employer:'시험 병원',earnings:[{name:'기본급',amount:2000000,calculation:'테스트'}],deductions:[],payDate:'',note:'저장한 급여'}});
  await p.locator('[name=phone]').fill('작성 중 연락처');await p.locator('[data-tab=history]').click();const changes=p.locator('[data-history] details').filter({has:p.locator('summary',{hasText:'입퇴사 확인'})}).filter({hasText:'보완 완료'});await changes.locator('summary').click();assert.equal(await changes.locator('tbody tr').count(),1);assert.equal(await changes.locator('tbody th').innerText(),'입사 · 근로계약서 등록');assert.deepEqual(await changes.locator('td pre').allTextContents(),['완료 · 서류 검토','완료 · 보완 완료']);assert.doesNotMatch(await changes.innerText(),/object Object|join\.contract|유지할 확인/);
  const pay=p.locator('[data-history] details').filter({has:p.locator('[data-history-pay="'+month+'"]')});
  await pay.locator('summary').click();
  assert.match(await pay.locator('summary').innerText(),/2026년 9월 급여/);
  const openSaved=pay.locator('[data-history-pay]');
  const result=pay.locator('[data-history-pay-result]');
  const postCount=async()=>p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
  const writes=await postCount();
  await openSaved.click();
  await result.getByText('저장한 급여',{exact:true}).waitFor();
  assert.equal(await p.locator('[data-tab=history]').getAttribute('aria-pressed'),'true');
  assert.equal(await openSaved.getAttribute('aria-expanded'),'true');
  assert.equal(await p.locator('[data-extra=note]').count(),0);
  assert.equal(await postCount(),writes);
  await p.locator('[data-tab=payroll]').click();
  await p.locator('[data-extra=month]').fill('2026-10');
  await p.locator('[data-pay-start]').click();
  await p.locator('[data-extra=note]').fill('다른 달 미저장 급여');
  await p.locator('[data-tab=history]').click();
  assert.equal(await pay.evaluate(el=>el.open),true);
  await openSaved.click();
  assert.equal(await result.count(),0);
  await p.route(url=>url.searchParams.get('payroll')==='1'&&url.searchParams.get('month')===month,
   route=>route.fulfill({status:503,json:{error:'가상 조회 실패'}}),{times:1});
  await openSaved.click();
  await pay.getByText('급여 자료를 불러오지 못했습니다.',{exact:true}).waitFor();
  await pay.locator('[data-history-pay-retry]').click();
  await result.getByText('저장한 급여',{exact:true}).waitFor();
  await p.locator('[data-tab=payroll]').click();
  assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-10');
  assert.equal(await p.locator('[data-extra=note]').inputValue(),'다른 달 미저장 급여');
  assert.equal(await postCount(),writes);
  assert.equal((await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month=2026-10')).draft,null);
  await p.locator('[data-tab=basic]').click();
  assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 연락처');
 });
}

for(const width of [390,1440]){
 test('personnel account link keeps only locally edited fields and retries a failed post-save read once '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await p.locator('[data-new]').click();await p.locator('[name=name]').fill('가상 인사');await saved(p);
  await remoteProfile(f,'staff',{joined:'2023-04-01',weeklyHoliday:2,note:'계정 근무 기준'});
  await p.locator('[name=phone]').fill('작성한 연락처');await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile-reason]').fill('작성한 근무 기준 사유');await p.locator('[data-tab=attendance]').click();
  await p.locator('[data-context-link]').click();await p.locator('[data-user]').selectOption('staff');await p.locator('[data-reason]').fill('연결 사유');await p.evaluate(()=>{calls.length=0;failGet=true;});await p.locator('[data-link-save]').click();await p.locator('[data-link-retry]').waitFor();assert.match(await p.locator('[data-personnel-status]').innerText(),/연결이 저장/);assert.equal(await p.locator('[data-link-save]').count(),0);
  await p.locator('[data-link-retry]').click();await p.locator('[data-attendance]').waitFor();assert.deepEqual(await p.evaluate(()=>calls.filter(x=>x[0].startsWith('/personnel')).map(x=>x[1]||'GET')),['POST','GET','GET']);assert.equal(await p.locator('[data-link-merge]').count(),0);
  await p.locator('[data-tab=employment]').click();for(const [k,v] of [['joined','2023-04-01'],['weeklyHours','35'],['weeklyHoliday','2'],['note','계정 근무 기준']])assert.equal(await p.locator('[data-profile='+k+']').inputValue(),v);assert.equal(await p.locator('[data-profile-reason]').inputValue(),'작성한 근무 기준 사유');await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'작성한 연락처');await p.locator('[data-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다'}).waitFor();
  await p.locator('details summary').click();await p.locator('[data-link]').click();await p.locator('[data-user]').selectOption('');await p.locator('[data-reason]').fill('연결 정리');await p.locator('[data-link-save]').click();await p.locator('[data-personnel-status]').filter({hasText:'연결을 해제했습니다.'}).waitFor();await p.locator('[data-tab=training]').click();await p.locator('[data-context-link]').waitFor();
 });
 test('personnel account link compares only overlapping changes and retains the current tab '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await p.locator('[data-new]').click();await p.locator('[name=name]').fill('가상 직원');await saved(p);await remoteProfile(f,'staff',{weeklyHours:40,note:'서버 근무 메모',joined:'2024-01-02'});
  await p.locator('[data-tab=employment]').click();await p.locator('[data-profile=weeklyHours]').fill('35');await p.locator('[data-profile=weeklyHoliday]').selectOption('3');await p.locator('[data-profile=note]').fill('작성 근무 메모');await p.locator('[data-tab=training]').click();await p.locator('[data-context-link]').click();await p.locator('[data-user]').selectOption('staff');await p.locator('[data-reason]').fill('가상 계정');await p.locator('[data-link-save]').click();
  const choices=p.locator('[data-link-keep]');await choices.first().waitFor();assert.deepEqual((await choices.evaluateAll(xs=>xs.map(x=>x.dataset.linkKeep))).sort(),['profile.note','profile.weeklyHours']);await p.locator('[data-link-keep="profile.weeklyHours"]').check();await p.locator('[data-link-merge]').click();await p.locator('[data-training]').waitFor();await p.locator('[data-tab=employment]').click();for(const [k,v] of [['weeklyHours','35'],['note','서버 근무 메모'],['weeklyHoliday','3'],['joined','2024-01-02']])assert.equal(await p.locator('[data-profile='+k+']').inputValue(),v);
 });
}
test('personnel links team account by user and returns to card preserving local input',async t=>{
 const {p}=await fixture(t);await card(p);await saved(p);await p.locator('[name=phone]').fill('unsaved contact');await p.evaluate(()=>{adapter.navigate=(name,opts)=>{window.relatedAllowed=view.leave();nav=[name,opts];};});await p.locator('details summary').click();await p.locator('[data-account]').click();const route=await p.evaluate(()=>nav);assert.equal(route[0],'account');assert.equal(route[1].accountTab,'team');assert.equal(route[1].personnelAccount.userId,'staff');assert.equal(await p.evaluate(()=>relatedAllowed),true);assert.equal(await p.locator('dialog').count(),0);await p.evaluate(()=>view.open());assert.equal(await p.locator('[name=phone]').inputValue(),'unsaved contact');
});
test('team account link shows selected employee by ID only and checks identity on return',async t=>{
 const {p}=await fixture(t),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),part=html.slice(html.indexOf('let personnelTeamOrigin='),html.indexOf('async function saasLoadMembers()'));
 await p.setContent('<section data-account-pane="team"><div id="personnelTeamReturn" hidden><span data-team-origin></span></div><div id="saasMemberList"><article data-member-id="x">동명이인</article><article data-member-id="y">동명이인</article></div></section>');
 await p.evaluate(()=>{window.$=id=>document.getElementById(id);window.currentTeamScope='scopeA';window.clinicReadScope=()=>currentTeamScope;window.carestepActiveView=()=>'account';window.ClinicNavigation={accountAllowed:()=>true};window.go=(v,o)=>window.jump=[v,o];});
 await p.addScriptTag({content:part+";personnelTeamOrigin={scope:'scopeA',userId:'staff',name:'동명이인'};personnelTeamRowsScope='scopeA';const rs=document.querySelectorAll('[data-member-id]');rs[0]._member={userId:'another',displayName:'동명이인'};rs[1]._member={userId:'staff',displayName:'동명이인'};syncPersonnelTeam(true);"});
 assert.equal(await p.locator('[data-from-personnel]').getAttribute('data-member-id'),'y');await p.evaluate(()=>returnFromPersonnelTeam());assert.deepEqual(await p.evaluate(()=>jump),['practice',{practiceTab:'personnel'}]);await p.evaluate(()=>{window.jump=null;currentTeamScope='scopeB';syncPersonnelTeam(true);returnFromPersonnelTeam();});assert.equal(await p.locator('[data-from-personnel]').count(),0);assert.equal(await p.locator('#personnelTeamReturn').isHidden(),true);assert.equal(await p.evaluate(()=>jump),null);
});

for(const width of [390,1440])test('payroll delivery marks are single and redelivery is explicit '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();const m='2026-10';await p.locator('[data-extra=month]').fill(m);await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+m}).waitFor();await p.locator('[data-pay-start]').click();await p.locator('[data-extra=payDate]').fill(m+'-20');await p.locator('[data-extra=earnAmount0]').fill('2400000');await p.locator('[data-extra=earnCalculation0]').fill('가상 계약 월 급여');await p.locator('[data-pay-confirm]').check();await p.locator('[data-extra=confirmReason]').fill('시험 근태 확인');await p.locator('[data-pay-finalize]').click();
 await p.locator('[data-pay-paid]').waitFor();await p.locator('[data-extra=paidDate]').fill(m+'-20');await p.locator('[data-pay-paid]').click();await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();assert.equal(await p.locator('[data-pay-paid]').count(),0);assert.equal(await p.locator('[data-extra=deliveredDate]').inputValue(),'');await p.locator('[data-extra=deliveredDate]').fill(m+'-21');await p.locator('[data-extra=deliveredMethod]').selectOption('paper');await p.locator('[data-pay-delivered]').click();await p.getByText('명세서 교부 완료 · 2026-10-21 · 종이',{exact:true}).waitFor();assert.equal(await p.locator('[data-pay-delivered]').count(),0);await p.locator('[data-redeliver-panel] summary').click();assert.equal(await p.locator('[data-pay-redeliver]').isDisabled(),true);await p.locator('[data-extra=redeliveredDate]').fill(m+'-22');await p.locator('[data-extra=redeliveredMethod]').selectOption('electronic');await p.locator('[data-extra=redeliveryReason]').fill('가상 재교부 요청');const read=()=>f.api('GET',null,f.owner,'id=account:staff&payroll=1&month='+m);
 const before=await read();
 await p.evaluate(()=>failPost=true);
 await p.locator('[data-pay-redeliver]').click();
 await p.locator('[data-extra-status]').filter({hasText:'시험 저장 실패'}).waitFor();
 assert.equal(await p.locator('[data-redeliver-panel]').evaluate(el=>el.open),true);
 assert.equal(await p.locator('[data-extra=redeliveredDate]').inputValue(),m+'-22');
 assert.equal(await p.locator('[data-extra=redeliveredMethod]').inputValue(),'electronic');
 assert.equal(await p.locator('[data-extra=redeliveryReason]').inputValue(),'가상 재교부 요청');
 assert.deepEqual((await read()).events,before.events);
 await p.locator('[data-pay-redeliver]').click();
 await p.getByText('지급·교부 이력',{exact:true}).click();
 await p.getByText('2026-10-22 · 명세서 재교부 · 전자문서 · 1차 · 가상 재교부 요청',{exact:true}).waitFor();const result=await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month='+m);assert.equal(result.events.length,3);assert.equal(result.versions.length,1);assert.equal(result.publishedVersion,0);
});

for(const width of [390,1440]){
 test('payroll identifies missing inputs before submitting or asking for final confirmation '+width,async t=>{
  const f=await fixture(t,width),p=f.p;
  await card(p);await saved(p);await openMonthlyDraft(p);
  await p.locator('[data-extra=earnAmount0]').fill('2400000');
  await p.locator('[data-pay-confirm]').check();
  assert.ok(await p.locator('[data-pay-finalize]').isDisabled());
  assert.equal(await p.locator('[data-extra=payDate]').getAttribute('aria-invalid'),'true');
  assert.equal(await p.locator('[data-extra=earnCalculation0]').getAttribute('aria-invalid'),'true');
  await p.locator('[data-extra=payDate]').fill('2026-11-20');
  await p.locator('[data-extra=earnCalculation0]').fill('가상 기본급');
  await p.locator('[data-pay-confirm]').check();
  assert.ok(await p.locator('[data-pay-finalize]').isDisabled());
  await p.locator('[data-extra=confirmReason]').fill('근태 확인');
  assert.ok(await p.locator('[data-pay-finalize]').isEnabled());
  assert.equal(await p.locator('[data-pay-field-error]').count(),0);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),1);
 });
 test('directory filters due employment changes and focuses just the applicable entry '+width,async t=>{
  const f=await fixture(t,width),p=f.p;
  await card(p);await saved(p);
  for(const effective of ['2020-01-01','2099-01-01']){
   await f.post({action:'hr.change.save',id:'account:staff',change:{kind:'return',effective,value:'가상 복직'},reason:'가상 사유'});
  }
  await p.locator('[data-back]').click();await p.locator('[data-filter]').selectOption('pending');
  const row=p.locator('[data-deadline=hrChange]');
  assert.equal(await row.count(),1);
  const id=await row.getAttribute('data-qualification-name');
  await row.click();await p.locator('[data-tab=hr][aria-pressed=true]').waitFor();
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.hrChange),id);
  assert.equal(await p.getByRole('button',{name:'교육 이수 열기',exact:true}).count(),1);
  await p.locator('[data-hr-apply="'+id+'"]').click();
  await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();
  await p.locator('[data-back]').click();await p.getByText('조건에 맞는 직원이 없습니다.',{exact:true}).waitFor();
 });
}
test('payroll actual dates are independent by month and retained only in their own entry',async t=>{
 const f=await fixture(t,390),p=f.p;
 await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();
 async function finish(month){
  await p.locator('[data-extra=month]').fill(month);
  await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+month}).waitFor();
  await p.locator('[data-pay-start]').click();
  await p.locator('[data-extra=payDate]').fill(month+'-20');
  await p.locator('[data-extra=earnAmount0]').fill('2400000');
  await p.locator('[data-extra=earnCalculation0]').fill('가상 기본급');
  await p.locator('[data-extra=confirmReason]').fill('가상 정산 확인');
  await p.locator('[data-pay-confirm]').check();
  await p.locator('[data-pay-finalize]').click();await p.locator('[data-extra=paidDate]').waitFor();
 }
 await finish('2026-09');await p.locator('[data-extra=paidDate]').fill('2026-09-21');
 assert.equal(await p.locator('[data-extra=deliveredDate]').inputValue(),'');
 await finish('2026-10');
 assert.equal(await p.locator('[data-extra=paidDate]').inputValue(),'');
 assert.ok(await p.locator('[data-pay-paid]').isDisabled());
 await p.locator('[data-extra=month]').fill('2026-09');
 await p.locator('[data-extra=paidDate]').waitFor();
 assert.equal(await p.locator('[data-extra=paidDate]').inputValue(),'2026-09-21');
});

async function draftForCycle(p,month='2026-10'){
 await card(p);await saved(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();
 await p.locator('[data-extra=month]').fill(month);
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+month}).waitFor();
 await p.locator('[data-pay-start]').click();
 await p.locator('[data-extra=payDate]').fill(month+'-20');
 await p.locator('[data-extra=earnAmount0]').fill('2400000');
 await p.locator('[data-extra=earnCalculation0]').fill('가상 기본급');
}
async function finalizeCycle(p){
 await p.locator('[data-extra=confirmReason]').fill('가상 근태 확인');
 await p.locator('[data-pay-confirm]').check();await p.locator('[data-pay-finalize]').click();
}
test('payroll compares only the edited row when amounts collide, retaining both independent changes',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',m='2026-10',q='id='+id+'&payroll=1&month='+m;
 await draftForCycle(p,m);await p.locator('[data-pay-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();
 await p.locator('[data-extra=earnAmount0]').fill('2500000');
 await p.locator('[data-extra=note]').fill('로컬 메모');
 const old=await f.api('GET',null,f.owner,q);
 await f.post({action:'payroll.save',id,month:m,payrollRevision:old.revision,sourceToken:old.preparation.token,draft:{...old.draft,payDate:m+'-25',earnings:old.draft.earnings.map(row=>({...row,amount:2450000}))}});
 await p.locator('[data-pay-month]').click();
 const comparison=p.locator('[data-pay-draft-conflict]');
 await comparison.waitFor();
 assert.equal(await comparison.locator('fieldset').count(),1);
 assert.match(await comparison.locator('legend').innerText(),/기본급/);
 assert.ok(await comparison.locator('[data-pay-resolve]').isDisabled());
 await comparison.locator('[value=local]').check();await comparison.locator('[data-pay-resolve]').click();
 assert.equal(await p.locator('[data-extra=payDate]').inputValue(),m+'-25');
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'로컬 메모');
 assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2500000');
 await p.locator('[data-pay-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();
 assert.equal((await f.api('GET',null,f.owner,q)).draft.payDate,m+'-25');
});
test('payroll correction keeps existing payment and presents only the adjustment for a new amount',async t=>{
 const f=await fixture(t,1440),p=f.p,m='2026-10';
 await draftForCycle(p,m);await finalizeCycle(p);
 await p.locator('[data-extra=paidDate]').fill(m+'-20');await p.locator('[data-pay-paid]').click();
 await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();
 await p.locator('[data-extra=correctionReason]').fill('가상 문구 수정');await p.locator('[data-pay-correct]').click();
 await p.locator('[data-extra=note]').fill('가상 작성');
 await finalizeCycle(p);await p.getByText('확정 명세서 · 2차',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-pay-paid]').count(),0);
 assert.equal(await p.locator('[data-pay-adjusted]').count(),0);
 assert.ok(await p.locator('[data-pay-delivered]').isVisible());
 await p.locator('[data-extra=correctionReason]').fill('가상 추가 지급');await p.locator('[data-pay-correct]').click();
 await p.locator('[data-extra=earnAmount0]').fill('2450000');await finalizeCycle(p);
 await p.locator('[data-pay-adjusted]').waitFor();
 const pay=await f.api('GET',null,f.owner,'id=account:staff&payroll=1&month='+m);
 assert.equal(pay.settlement.remaining,pay.versions[2].net-pay.versions[0].net);
 assert.ok(pay.settlement.remaining>0);
 assert.ok(await p.getByText('남은 차액 · 추가 지급 '+pay.settlement.remaining.toLocaleString('ko-KR')+'원',{exact:true}).isVisible());
 await p.locator('[data-extra=adjustedDate]').fill(m+'-21');await p.locator('[data-extra=adjustedReason]').fill('가상 실제 차액 지급');await p.locator('[data-pay-adjusted]').click();
 await p.getByText('지급 완료',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-pay-adjusted]').count(),0);
});
test('manager opens another employee for the same month and can return to both unsaved drafts',async t=>{
 const f=await fixture(t,390),p=f.p,m='2026-10';await draftForCycle(p,m);
 await p.locator('[data-tab=basic]').click();await p.locator('[name=phone]').fill('가상 연락처 작성');
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=note]').fill('가상 급여 비고 작성');
 await f.post({action:'save',id:'account:vet',person:{name:'가상 둘째 직원'}});
 await p.locator('[data-payroll-roster] summary').click();
 const selector=p.locator('[data-payroll-employee]');
 await selector.selectOption('account:vet');await p.getByRole('heading',{name:'가상 둘째 직원',exact:true}).waitFor();
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+m}).waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),m);
 await selector.selectOption('account:staff');
 await p.locator('[data-extra=note]').waitFor();
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'가상 급여 비고 작성');
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 연락처 작성');
});

for(const width of [390,1440])test('personnel deadline can be retried inline after failure without losing roster filters '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',date=new Date(Date.now()+32400000+86400000).toISOString().slice(0,10);
 await card(p);await saved(p);
 const info=(await f.api('GET',null,f.owner,'id='+id)).card;
 await f.post({action:'save',id,person:{...info,contractEnd:date,probationEnd:date}});
 await p.locator('[data-back]').click();
 const deadline=p.locator('[data-deadline=contractEnd]').first(),probation=p.locator('[data-deadline=probationEnd]').first();
 await deadline.waitFor();
 await p.locator('[data-filter]').selectOption('all');
 await p.locator('[data-query]').fill(info.name);
 await p.evaluate(()=>{const original=adapter.request;let once=true;adapter.request=async(path,options)=>{if(once&&path==='/personnel?id=account%3Astaff'){once=false;throw new Error('가상 연결 실패');}return original(path,options);};});
 await deadline.click();
 const retry=deadline.filter({hasText:'다시 열기'});
 await retry.waitFor();
 assert.match(await retry.evaluate(e=>e.nextElementSibling.textContent),/조회에 실패/);
 assert.doesNotMatch(await probation.innerText(),/다시 열기/);
 await p.locator('[data-query]').fill('검색 대상 없음');
 await p.locator('[data-query]').fill(info.name);
 await retry.click();
 await p.locator('[data-tab=employment][aria-pressed=true]').waitFor();
 assert.equal(await p.locator('[name=contractEnd]').inputValue(),date);
 assert.equal(await p.locator('[name=contractEnd]').evaluate(e=>e===document.activeElement),true);
 await p.locator('[data-back]').click();
 await deadline.waitFor();
 assert.equal(await p.locator('[data-query]').inputValue(),info.name);
 assert.equal(await p.locator('[data-filter]').inputValue(),'all');
 assert.equal(await retry.count(),0);
});
test('personnel deadline permission denial does not offer retry or open a card',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff',date=new Date(Date.now()+32400000+86400000).toISOString().slice(0,10);
 await card(p);await saved(p);
 const info=(await f.api('GET',null,f.owner,'id='+id)).card;
 await f.post({action:'save',id,person:{...info,contractEnd:date}});
 await p.locator('[data-back]').click();
 const deadline=p.locator('[data-deadline=contractEnd]').first();
 await deadline.waitFor();
 await p.evaluate(()=>{const original=adapter.request;adapter.request=(path,options)=>{if(path==='/personnel?id=account%3Astaff')throw Object.assign(Error('가상 권한 변경'),{status:403});return original(path,options);};});
 await deadline.click();
 await p.getByText('조회 권한을 확인해주세요.',{exact:true}).waitFor();
 assert.equal(await deadline.getAttribute('aria-disabled'),'true');
 assert.doesNotMatch(await deadline.innerText(),/다시 열기/);
 assert.equal(await p.locator('[name=contractEnd]').count(),0);
});

test('history skips pages with no matching employee and retries from the latest successful cursor',async t=>{
 const f=await fixture(t,390),p=f.p;await card(p);await saved(p);
 const insert=f.sqlite.prepare("INSERT INTO care_calc_presets(id,clinic_id,body_cipher,approved_by,revision,active,created_at,updated_at) VALUES(?,?,?,?,1,0,?,?)");
 for(let i=0;i<101;i++){
  const d='2030-03-01T00:00:00.000Z',key='rx_personnel_audit_synthetic_'+String(i).padStart(4,'0');
  insert.run(key,f.owner.clinic_id,'enc:'+JSON.stringify({personId:'other-employee',at:d,key}),f.owner.user_id,d,d);
 }
 await p.evaluate(()=>{
  const fetch=adapter.request;let fail=true;
  adapter.request=(path,opts)=>{
   if(fail&&path.includes('history=1&cursor=')&&!path.endsWith('cursor=')){fail=false;throw Error('가상 조회 실패');}
   return fetch(path,opts);
  };
 });
 await p.locator('[data-tab=history]').click();
 await p.getByRole('button',{name:'이력 조회 다시 시도'}).waitFor();
 assert.equal(await p.getByText('변경 이력이 없습니다.',{exact:true}).count(),0);
 await p.getByRole('button',{name:'이력 조회 다시 시도'}).click();
 await p.locator('[data-history] details').first().waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[0].endsWith('history=1&cursor=')).length),1);
});

for(const width of [390,1440])test('payroll employee switch retries the same employee and month without losing the source draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-10',current='account:staff',other='account:vet';
 await f.post({action:'save',id:other,person:{name:'가상 둘째 직원'}});
 await draftForCycle(p,month);
 await p.locator('[data-extra=note]').fill('보존할 가상 급여 초안');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 const panel=p.locator('[data-payroll-roster]'),select=panel.locator('[data-payroll-employee]');
 await panel.locator('summary').click();
 await select.locator('option[value="'+other+'"]').waitFor({state:'attached'});
 await panel.locator('[data-payroll-roster-filter]').selectOption('unfinished');
 await p.route(u=>u.pathname.endsWith('/personnel')&&u.searchParams.get('id')===other&&!u.searchParams.has('payroll'),
  route=>route.fulfill({status:503,json:{error:'가상 인사카드 조회 실패'}}),{times:1});
 await select.selectOption(other);
 const status=panel.locator('[data-roster-switch-status]'),retry=panel.locator('[data-roster-switch-retry]');
 await retry.waitFor();
 assert.match(await status.innerText(),/가상 둘째 직원 · 2026-10 급여 자료를 불러오지 못했습니다/);
 assert.equal(await select.inputValue(),other);
 assert.equal(await panel.locator('[data-payroll-roster-filter]').inputValue(),'unfinished');
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'보존할 가상 급여 초안');
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 await retry.click();
 await p.getByRole('heading',{name:'가상 둘째 직원',exact:true}).waitFor();
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+month}).waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 await select.selectOption(current);
 await p.locator('[data-extra=note]').waitFor();
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'보존할 가상 급여 초안');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
});

test('roster offers the other employee’s unfinished month without replacing their draft',async t=>{
 const f=await fixture(t,390),p=f.p;
 await f.post({action:'save',id:'account:vet',person:{name:'가상 둘째 직원'}});
 await draftForCycle(p,'2026-10');await p.locator('[data-extra=note]').fill('가상 10월 비고');
 await p.locator('[data-payroll-roster] summary').click();
 const selector=p.locator('[data-payroll-employee]');
 await selector.selectOption('account:vet');await p.getByRole('heading',{name:'가상 둘째 직원',exact:true}).waitFor();
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · 2026-10'}).waitFor();
 await p.locator('[data-extra=month]').fill('2026-11');
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · 2026-11'}).waitFor();
 await selector.selectOption('account:staff');
 const resume=p.getByRole('button',{name:'작성 중인 2026-10 급여 열기'});
 await resume.click();
 await p.locator('[data-extra=note]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-10');
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'가상 10월 비고');
});

const recordMonth='2026-10',recordEmployee='account:staff';
const recordQuery='id='+recordEmployee+'&payroll=1&month='+recordMonth;
const fileRefund={employer:'가상 병원',payDate:recordMonth+'-20',earnings:[{name:'기본급',amount:2400000,calculation:'가상 월 고정액'}],deductions:[{name:'연말정산소득세',amount:-22000,calculation:'가상 환급'}],note:''};
async function payrollRecordWrite(f,action,data={}){
 const model=await f.api('GET',null,f.owner,recordQuery);
 return f.post({action,id:recordEmployee,month:recordMonth,payrollRevision:model.revision,sourceToken:model.preparation.token,...data});
}
test('actual payment amount correction preserves issued wage statement and shows remaining balance',async t=>{
 const f=await fixture(t,390),p=f.p;await prepareRecordedStatement(f,p);
 await p.locator('[data-extra=paidDate]').fill('2026-10-20');await p.locator('[data-pay-paid]').click();
 await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();
 const before=await f.api('GET',null,f.owner,recordQuery);
 await p.getByText('지급·교부 이력',{exact:true}).click();
 await p.locator('[data-pay-amount-edit="0"]').click();
 await p.locator('[data-extra=eventCorrectionAmount]').fill('2000000');
 assert.ok(await p.locator('[data-amount-save]').isDisabled());
 await p.locator('[data-extra=eventCorrectionReason]').fill('가상 이체 기록 대조');
 await p.evaluate(()=>failPost=true);
 await p.locator('[data-amount-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'시험 저장 실패'}).waitFor();
 assert.equal(await p.locator('[data-extra=eventCorrectionAmount]').inputValue(),'2000000');
 await p.locator('[data-amount-save]').click();
 const original=before.settlement.actual;
 const expected=original.toLocaleString('ko-KR')+'원 → 2,000,000원';
 await p.locator('[data-payment-history] p').filter({hasText:expected}).waitFor();
 const state=await f.api('GET',null,f.owner,recordQuery);
 assert.equal(state.settlement.remaining,before.versions.at(-1).net-2000000);
 assert.deepEqual(state.versions,before.versions);
 assert.match(await p.locator('[data-payment-history]').innerText(),/가상 이체 기록 대조/);
 assert.ok(await p.locator('[data-pay-adjusted]').isVisible());
});
test('new payroll statement shows stable employee number in preview and print',async t=>{
 const f=await fixture(t,390),p=f.p;await prepareRecordedStatement(f,p);
 const result=await f.api('GET',null,f.owner,recordQuery),number=result.versions[0].employeeNumber;
 assert.match(number,/^CS-[A-F0-9]{12}$/);
 await p.getByText('사번 '+number,{exact:false}).waitFor();
 await p.evaluate(()=>{
  const create=Document.prototype.createElement;
  Document.prototype.createElement=function(tag,...args){
   const element=create.call(this,tag,...args);
   if(tag==='iframe')queueMicrotask(()=>{element.contentWindow.print=()=>{window.staffSlipPrint=element.contentDocument.body.innerText;};});
   return element;
  };
 });
 await p.locator('[data-slip-print]').click();
 await p.waitForFunction(number=>window.staffSlipPrint?.includes('사번 '+number),number);
});

test('employee list shows a signed contract gap and removes the old expiry after continuous renewal',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',today=new Date(Date.now()+32400000).toISOString().slice(0,10);
 const day=(base,n)=>new Date(Date.parse(base+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 await f.post({action:'save',id,person:{name:'가상 직원',contractStart:day(today,-30),contractEnd:day(today,3)}});
 const dataUrl='data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64');
 await f.post({action:'document.add',id,dataUrl,name:'가상 계약서.pdf'});
 const doc=(await f.api('GET',null,f.owner,'id='+id)).card.documents[0];
 const renew=offset=>f.post({action:'contract.record',id,contract:{signedOn:day(today,-1),start:day(today,offset),end:day(today,365),documentId:doc.id}});
 await renew(6);
 await p.reload();await p.locator('[data-deadline=contractEnd]').filter({hasText:'공백 '+day(today,4)}).waitFor();
 await renew(4);
 await p.reload();await p.locator('[data-query]').waitFor();
 assert.equal(await p.locator('[data-deadline=contractEnd]').count(),0);
});

async function prepareRecordedStatement(f,p){
 await draftForCycle(p,recordMonth);
 await finalizeCycle(p);
 await p.locator('[data-pay-paid]').waitFor();
}
test('employee switch refreshes the selected month before re-enabling payment actions',async t=>{
 const f=await fixture(t,390),p=f.p;
 await f.post({action:'save',id:'account:vet',person:{name:'가상 두 번째 직원'}});
 await prepareRecordedStatement(f,p);
 const roster=p.locator('[data-payroll-roster]');
 await roster.locator('summary').click();
 const selector=p.locator('[data-payroll-employee]');
 await selector.selectOption('account:vet');
 await p.getByRole('heading',{name:'가상 두 번째 직원',exact:true}).waitFor();
 await payrollRecordWrite(f,'payroll.paid',{date:'2026-10-20'});
 await selector.selectOption(recordEmployee);
 await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-pay-paid]').count(),0);
});
test('opening payroll with stale data keeps the draft and compares only truly conflicting input',async t=>{
 const f=await fixture(t,1440),p=f.p;
 await draftForCycle(p,recordMonth);
 await p.locator('[data-pay-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();
 await p.locator('[data-extra=note]').fill('가상 작성 중 비고');
 await p.locator('[data-tab=basic]').click();
 const prev=await f.api('GET',null,f.owner,recordQuery);
 await payrollRecordWrite(f,'payroll.save',{draft:{...prev.draft,payDate:'2026-10-25'}});
 await p.locator('[data-tab=payroll]').click();
 await p.waitForFunction(()=>document.querySelector('[data-extra=payDate]')?.value==='2026-10-25');
 assert.equal(await p.locator('[data-pay-draft-conflict]').count(),0);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'가상 작성 중 비고');
});
test('payment date correction shows the changed date, original date, and reason without a new payment',async t=>{
 const f=await fixture(t,390),p=f.p;await prepareRecordedStatement(f,p);
 await p.locator('[data-extra=paidDate]').fill('2026-10-20');await p.locator('[data-pay-paid]').click();
 await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();
 await p.getByText('지급·교부 이력',{exact:true}).click();
 await p.locator('[data-pay-date-edit="0"]').click();
 await p.locator('[data-extra=eventCorrectionDate]').fill('2026-10-21');
 assert.ok(await p.locator('[data-date-save]').isDisabled());
 await p.locator('[data-extra=eventCorrectionReason]').fill('가상 이체 내역 확인');
 await p.evaluate(()=>failPost=true);
 await p.locator('[data-date-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'시험 저장 실패'}).waitFor();
 assert.equal(await p.locator('[data-extra=eventCorrectionReason]').inputValue(),'가상 이체 내역 확인');
 await p.locator('[data-date-save]').click();
 await p.getByText('지급 완료 · 2026-10-21',{exact:true}).waitFor();
 assert.match(await p.locator('[data-payment-history]').innerText(),/2026-10-20 → 2026-10-21/);
 const state=await f.api('GET',null,f.owner,recordQuery);
 assert.equal(state.events.filter(x=>x.type==='payroll.paid').length,1);
 assert.equal(state.events[0].originalDate,'2026-10-20');
});
test('CSV emits a negative refund as a numeric field and names the employee and month',async t=>{
 const f=await fixture(t,390),p=f.p;await draftForCycle(p,recordMonth);
 await payrollRecordWrite(f,'payroll.save',{draft:fileRefund});
 // Open the remote draft to use the complete saved rows for export.
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').waitFor();
 await p.locator('[data-extra=month]').fill(recordMonth);
 await p.locator('[data-pay-save]').waitFor();
 const who=await p.locator('h2').first().innerText();
 const pending=p.waitForEvent('download');await p.getByRole('button',{name:'준비 자료 CSV'}).click();
 const download=await pending,csv=fs.readFileSync(await download.path(),'utf8');
 const row=csv.split(/\r?\n/).find(line=>line.includes('연말정산소득세'));
 assert.match(row,/"연말정산소득세",-22000,"가상 환급"/);
 assert.equal(download.suggestedFilename(),'급여준비-2026-10-'+who+'.csv');
});
test('duplicate document shows the original permission and downloads the existing file',async t=>{
 const f=await fixture(t,390),p=f.p;await card(p);await saved(p);await p.locator('[data-tab=documents]').click();
 const data=Buffer.from('%PDF-1.4 synthetic fixture file');
 const upload=async name=>{
  await p.locator('[data-file]').setInputFiles({name,mimeType:'application/pdf',buffer:data});
  await p.locator('[data-upload]').click();
 };
 await upload('등록한 가상 문서.pdf');
 await p.locator('[data-docs]').getByText('등록한 가상 문서.pdf',{exact:true}).waitFor();
 await p.locator('[data-employee-access]').check();
 await upload('다른 이름.pdf');
 const found=p.locator('[data-doc-match]');
 await found.getByText('이미 등록된 문서',{exact:true}).waitFor();
 assert.match(await found.innerText(),/등록한 가상 문서\.pdf · \d{4}-\d{2}-\d{2} · 관리자만 조회/);
 assert.equal(await p.locator('[data-download]').count(),1);
 const ready=p.waitForEvent('download');await found.getByRole('button',{name:'기존 문서 다운로드'}).click();
 assert.equal((await ready).suggestedFilename(),'등록한 가상 문서.pdf');
 assert.equal(f.objects.size,1);
});

test('manager register exports the saved roster with missing fields and never exposes it to an employee',async t=>{
 const f=await fixture(t,390),p=f.p;await card(p);await saved(p);
 await p.locator('[data-back]').click();
 const details=p.locator('[data-staff-export=register]');
 await details.locator('summary').click();
 await details.getByRole('columnheader',{name:'확인 필요'}).waitFor();
 const event=p.waitForEvent('download');await details.getByRole('button',{name:'CSV 다운로드'}).click();
 assert.match((await event).suggestedFilename(),/^근로자 명부-/);
 const {p:staff}=await fixture(t,390,'staff');
 assert.equal(await staff.locator('[data-staff-export]').count(),0);
});

for(const width of [390,1440])test('contract delivery keeps other drafts and shows its result on the saved contract '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 await f.post({action:'document.add',id,name:'가상 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic file').toString('base64'),employeeAccess:false});
 const doc=(await f.api('GET',null,f.owner,'id='+id)).card.documents[0];
 const oldContract=(signedOn,end)=>f.post({action:'contract.record',id,contract:{signedOn,start:signedOn,end,documentId:doc.id}});
 await oldContract('2026-09-01','2026-09-30');await oldContract('2026-10-05','2026-12-31');
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const contracts=p.locator('[data-staff-person=contracts]');
 await contracts.locator(':scope > summary').click();
 const field=name=>contracts.locator('[data-staff-field='+name+']');
 await field('signedOn').fill('2026-11-25');await field('start').fill('2027-01-01');await field('end').fill('2027-12-31');await field('documentId').selectOption(doc.id);
 const rows=contracts.locator('[data-contract-record]');
 const current=rows.filter({hasText:'2026-10-05 체결'}),other=rows.filter({hasText:'2026-09-01 체결'});
 for(const row of [other,current])await row.getByText('실제 교부 기록',{exact:true}).click();
 await other.locator('[data-staff-field^=delivery-]').fill('2026-09-03');
 await other.locator('[data-staff-field^=method-]').selectOption('electronic');
 await current.locator('[data-staff-field^=delivery-]').fill('2026-10-06');
 await current.locator('[data-staff-field^=method-]').selectOption('paper');
 if(width===1440)await p.evaluate(()=>{
  const original=adapter.request;
  adapter.request=async(path,options={})=>{
   const response=await original(path,options);
   if(options.method==='POST'&&JSON.parse(options.body).action==='contract.deliver')failGet=true;
   return response;
  };
 });
 const saveDelivery=current.getByRole('button',{name:'교부 기록 저장',exact:true});
 const receipt=current.locator('[data-delivery-result]');
 await saveDelivery.click();
 if(width===1440){
  await receipt.filter({hasText:'저장은 완료됐습니다.'}).waitFor();
  assert.equal(await saveDelivery.isDisabled(),true);
  assert.equal(await field('signedOn').inputValue(),'2026-11-25');
  await current.getByRole('button',{name:'저장된 내역 다시 불러오기',exact:true}).click();
 }
 await receipt.filter({hasText:'교부 기록을 저장했습니다.'}).waitFor();
 assert.equal(await current.evaluate(el=>el===document.activeElement),true);
 assert.equal(await current.locator('details').evaluate(el=>el.open),true);
 assert.equal(await other.locator('details').evaluate(el=>el.open),true);
 assert.equal(await other.locator('[data-delivery-result]').count(),0);
 assert.equal(await current.locator('[data-staff-field^=delivery-]').inputValue(),'');
 assert.equal(await current.locator('[data-staff-field^=method-]').inputValue(),'');
 assert.equal(await other.locator('[data-staff-field^=delivery-]').inputValue(),'2026-09-03');
 assert.equal(await other.locator('[data-staff-field^=method-]').inputValue(),'electronic');
 assert.equal(await field('signedOn').inputValue(),'2026-11-25');
 assert.equal(await field('start').inputValue(),'2027-01-01');
 assert.equal(await field('end').inputValue(),'2027-12-31');
 assert.equal(await field('documentId').inputValue(),doc.id);
 assert.match(await current.innerText(),/2026-10-06 · 종이 교부/);
 const {card:{staffRecords}}=await f.api('GET',null,f.owner,'id='+id);
 assert.equal(staffRecords.contracts.length,2);
 assert.equal(staffRecords.contracts.find(c=>c.start==='2026-09-01').deliveries.length,0);
 assert.equal(staffRecords.contracts.find(c=>c.start==='2026-10-05').deliveries.length,1);
 assert.equal(await p.evaluate(()=>calls.filter(c=>c[1]==='POST').length),1);
});

for(const width of [390,1440])test('contract delivery conflict refreshes only its row and retains the submitted fields '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',same=width===390;
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await f.post({action:'document.add',id,name:'가상 서명 계약서.pdf',employeeAccess:false,
  dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64')});
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 const document=(await read()).card.documents[0];
 for(const start of ['2026-10-01','2026-11-01']){
  await f.post({action:'contract.record',id,contract:{signedOn:start,start,end:'',documentId:document.id}});
 }
 const [older,newer]=(await read()).card.staffRecords.contracts;
 const recordDelivery=(contractId,date,method)=>f.post({action:'contract.deliver',id,contractId,date,method});
 await p.reload();
 await card(p);
 await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const draftStart=panel.locator('[data-staff-field=start]');
 await draftStart.fill('2027-03-01');
 const other=panel.locator('[data-contract-record="'+older.id+'"]');
 const target=panel.locator('[data-contract-record="'+newer.id+'"]');
 const dateField=row=>row.locator('[data-staff-field^=delivery-]');
 const methodField=row=>row.locator('[data-staff-field^=method-]');
 const history=row=>row.locator('[data-contract-delivery-history]');
 await other.getByText('실제 교부 기록',{exact:true}).click();
 await dateField(other).fill('2026-10-22');await methodField(other).selectOption('electronic');
 await target.getByText('실제 교부 기록',{exact:true}).click();
 const date=dateField(target),method=methodField(target);
 const save=target.getByRole('button',{name:'교부 기록 저장',exact:true});
 await date.fill('2026-12-04');await method.selectOption('paper');
 await recordDelivery(older.id,'2026-10-24','paper');
 const latestDate=same?'2026-12-04':'2026-12-05';
 await recordDelivery(newer.id,latestDate,'paper');
 if(!same)await p.evaluate(()=>failGet=true);
 await save.click();
 const issue=target.locator('[data-delivery-conflict-result]');
 if(!same){
  await issue.filter({hasText:'최신 교부 기록을 확인하지 못했습니다'}).waitFor();
  assert.equal(await save.isDisabled(),true);
  assert.equal(await date.inputValue(),'2026-12-04');
  assert.equal(await method.inputValue(),'paper');
  await target.getByRole('button',{name:'교부 기록 다시 불러오기',exact:true}).click();
 }
 await issue.filter({hasText:same?'이미 기록된 교부':'교부 이력이 변경되었습니다'}).waitFor();
 assert.match(await history(target).innerText(),new RegExp(latestDate+' · 종이 교부'));
 assert.equal(await history(other).innerText(),'');
 assert.equal(await dateField(other).inputValue(),'2026-10-22');
 assert.equal(await methodField(other).inputValue(),'electronic');
 assert.equal(await draftStart.inputValue(),'2027-03-01');
 assert.equal(await date.inputValue(),'2026-12-04');
 assert.equal(await method.inputValue(),'paper');
 assert.equal(await p.getByRole('button',{name:'최신 내용과 비교',exact:true}).count(),0);
 assert.equal(await save.isDisabled(),same);
 const before=(await read()).card.staffRecords.contracts;
 assert.equal(before.find(row=>row.id===newer.id).deliveries.length,1);
 assert.equal(before.find(row=>row.id===older.id).deliveries.length,1);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);
 const finalDate=same?'2026-12-06':'2026-12-04';
 if(same)await date.fill(finalDate);
 await save.click();
 await target.locator('[data-delivery-result]').filter({hasText:'교부 기록을 저장했습니다.'}).waitFor();
 const after=(await read()).card.staffRecords.contracts;
 const deliveries=after.find(row=>row.id===newer.id).deliveries;
 assert.equal(deliveries.length,2);
 assert.ok(deliveries.some(entry=>entry.date===finalDate&&entry.method==='paper'));
 assert.equal(after.find(row=>row.id===older.id).deliveries.length,1);
 assert.equal(await dateField(other).inputValue(),'2026-10-22');
 assert.equal(await draftStart.inputValue(),'2027-03-01');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),2);
});

for(const width of [390,1440])test('contract delivery hides protected records when saving is denied and restores the draft after rechecking access '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await f.post({action:'document.add',id,name:'가상 서명 계약서.pdf',employeeAccess:false,
  dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64')});
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 const signed=(await read()).card.documents[0];
 await f.post({action:'contract.record',id,contract:{signedOn:'2026-11-02',start:'2026-11-03',end:'',documentId:signed.id}});
 const record=(await read()).card.staffRecords.contracts[0];
 const deliver=(date,method)=>f.post({action:'contract.deliver',id,contractId:record.id,date,method});
 await deliver('2026-11-04','paper');
 const saved=(await read()).card;
 await p.reload();await card(p);
 await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const start=panel.locator('[data-staff-field=start]');
 await start.fill('2027-02-01');
 const row=panel.locator('[data-contract-record="'+record.id+'"]');
 await row.getByText('실제 교부 기록',{exact:true}).click();
 const date=row.locator('[data-staff-field^=delivery-]'),method=row.locator('[data-staff-field^=method-]');
 const submit=row.getByRole('button',{name:'교부 기록 저장',exact:true});
 const preview=p.getByRole('button',{name:'계약서 미리보기',exact:true});
 const retry=p.getByRole('button',{name:'교부 기록 조회 권한 다시 확인',exact:true});
 await date.fill('2026-11-05');await method.selectOption('electronic');
 assert.equal(await preview.isVisible(),true);
 assert.match(await row.locator('[data-contract-delivery-history]').innerText(),/2026-11-04 · 종이 교부/);
 const session=sessions.get(new URL(p.url()).searchParams.get('id'));
 await p.evaluate(()=>calls.length=0);
 session.actor=f.staff;
 const response=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/personnel'));
 await submit.click();
 assert.equal((await response).status(),403);
 await retry.waitFor();
 assert.deepEqual(await p.evaluate(()=>calls.map(([,method])=>method)),['POST']);
 assert.equal(await p.locator('[data-contract-delivery-history]').count(),0);
 assert.equal(await preview.count(),0);
 assert.match(await p.locator('[data-personnel-status]').innerText(),/입력한 날짜와 방법은 유지됩니다/);
 const denied=(await read()).card;
 assert.deepEqual(denied.staffRecords.contracts,saved.staffRecords.contracts);
 assert.deepEqual(denied.documents,saved.documents);
 await assert.rejects(f.api('GET',null,f.staff,'id='+id+'&document='+signed.id),error=>error.statusCode===403);
 const previousRetry=await retry.elementHandle();
 await retry.click();
 await p.waitForFunction(button=>!button.isConnected,previousRetry);
 assert.equal(await row.count(),0);
 await deliver('2026-11-05','electronic');
 session.actor=f.owner;
 await retry.click();
 await date.waitFor();
 assert.equal(await date.inputValue(),'2026-11-05');
 assert.equal(await method.inputValue(),'electronic');
 assert.equal(await start.inputValue(),'2027-02-01');
 assert.equal(await preview.isVisible(),true);
 assert.match(await row.locator('[data-contract-delivery-history]').innerText(),/2026-11-04 · 종이 교부/);
 assert.match(await row.locator('[data-contract-delivery-history]').innerText(),/2026-11-05 · 전자문서 교부/);
 assert.equal(await submit.isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);
 assert.equal((await read()).card.staffRecords.contracts[0].deliveries.length,2);
});

test('personnel adds contract delivery, wage ledger and exit document controls without replacing pending edits',async t=>{
 const f=await fixture(t,1440),p=f.p,id='account:staff';await card(p);await saved(p);
 await f.post({action:'document.add',id,name:'가상 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic file').toString('base64'),employeeAccess:false});
 await p.locator('[data-back]').click();await card(p);await p.locator('[name=phone]').fill('작성 중인 정보');
 await p.locator('[data-tab=employment]').click();
 const contract=p.locator('[data-staff-person=contracts]');await contract.locator('summary').click();
 await contract.locator('[data-staff-field=signedOn]').fill('2026-10-05');
 await contract.locator('[data-staff-field=start]').fill('2026-10-05');
 const option=(await f.api('GET',null,f.owner,'id='+id)).card.documents[0].id;
 await contract.locator('[data-staff-field=documentId]').selectOption(option);
 await contract.getByRole('button',{name:'계약 이력 등록'}).click();
 await contract.getByText('2026-10-05 체결 · 2026-10-05 ~ 종료일 미정',{exact:true}).waitFor();
 await contract.getByText('실제 교부 기록',{exact:true}).click();
 await contract.locator('[data-staff-field^=delivery-]').fill('2026-10-06');
 await contract.locator('[data-staff-field^=method-]').selectOption('paper');
 await contract.getByRole('button',{name:'교부 기록 저장'}).click();
 await contract.getByText('2026-10-06 · 종이 교부',{exact:true}).waitFor();
 await p.locator('[data-tab=hr]').click();
 await p.locator('[data-staff-person=exit] summary').click();
 await p.getByText('재직·계약에 실제 퇴사일을 저장하면 이 날짜를 기준으로 마감 업무를 확인할 수 있습니다.',{exact:true}).waitFor();
 await p.locator('[data-staff-person=certificate] summary').click();
 assert.ok(await p.getByRole('button',{name:'증명서 인쇄·PDF'}).isVisible());
 await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();
 const ledger=p.locator('[data-staff-export=ledger]');
 await ledger.locator('summary').click();
 await ledger.getByRole('columnheader',{name:'명세서 실지급액'}).waitFor();
 await p.locator('[data-tab=basic]').click();assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 정보');
});
test('rehire keeps other personnel drafts and opens the former retirement review',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',status:'retired'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-09-30'});
 await f.post({action:'exit.review',id,left:'2026-09-30',review:{checkedOn:'2026-10-01',leave:true}});
 await p.reload();await p.locator('[data-filter]').selectOption('all');await card(p);
 await p.locator('[name=phone]').fill('작성 중인 가상 연락처');
 await p.locator('[data-tab=employment]').click();
 const rehire=p.locator('[data-staff-person=rehire]');
 await rehire.locator('summary').click();
 await rehire.locator('[data-staff-field=rehireOn]').fill('2026-11-01');
 await rehire.locator('[data-staff-field=rehireReason]').fill('가상 재입사');
 await rehire.getByRole('button',{name:'재입사 등록',exact:true}).click();
 await rehire.getByText('2026-11-01 ~ 재직 중',{exact:true}).waitFor();
 await p.locator('[data-tab=hr]').click();
 const exit=p.locator('[data-staff-person=exit]');await exit.locator('summary').click();
 await exit.getByText('이전 재직 기간의 퇴직 마감입니다.',{exact:true}).waitFor();
 await exit.getByText('당시 확인 완료 · 연차·미사용분 확인',{exact:true}).waitFor();
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 가상 연락처');
});

test('personnel stores a dated work basis and shows the prior hours in historical payroll',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:20,weeklyHoliday:0});
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 await p.locator('[data-profile-effective]').fill('2027-01-06');await p.locator('[data-profile-effective]').dispatchEvent('change');
 await p.locator('[data-profile=weeklyHours]').fill('40');
 await p.locator('[data-profile=weeklyHoliday]').selectOption('3');
 await p.locator('[data-profile-reason]').fill('다음 계약 근무시간');
 await p.locator('[data-save]').click();
 await p.getByText('변경사항과 근태 근무 기준을 저장했습니다.',{exact:true}).waitFor();
 await p.getByText('적용일별 근무 기준',{exact:true}).click();
 await p.getByText(/2027-01-06 · 주 40시간/).waitFor();
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill('2026-11');await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.locator('[data-pay-work-basis]').getByText(/2026-11-01 ~ 2026-11-30 · 직원 · 주 20시간/).waitFor();
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.profile.weeklyHours,20);
});
test('rehire payroll offers an explicit copy of old terms and opens a blank current draft',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-09-30'});
 await f.post({action:'salary.term.save',id,term:{effective:'2026-11-01',reason:'가상 이전 급여',lines:[{name:'기본급',amount:2000000,calculation:'이전 계약'}]}});
 const latest=await f.api('GET',null,f.owner,'id='+id);
 const source=latest.card.salaryTerms[0];
 await f.post({action:'employment.rehire',id,joined:'2026-11-01',previousLeft:'2026-09-30',profileRevision:latest.profileRevision,reason:'가상 재입사'});
 await p.reload();await card(p);await p.locator('[data-tab=salary]').click();
 await p.getByText('이전 기준 · 재확인 필요',{exact:false}).waitFor();
 await p.getByRole('button',{name:'재입사 기준으로 복사',exact:true}).click();
 assert.equal(await p.locator('[data-extra=effective]').inputValue(),'2026-11-01');
 assert.ok(await p.locator('[data-term-save]').isDisabled());
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill('2026-11');await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.locator('[data-rehire-pay-notice]').waitFor();
 assert.equal((await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month=2026-11')).preparation.basis.at,null);
 await p.locator('[data-tab=salary]').click();
 await p.locator('[data-extra=reason]').fill('재입사 급여 확인');
 await p.locator('[data-term-save]').click();
 await p.getByText('현재 적용',{exact:false}).waitFor();
 const confirmed=(await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month=2026-11')).preparation.basis.at;
 assert.equal(confirmed.total,2000000);assert.notEqual(confirmed.id,source.id);
 assert.deepEqual((await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms.find(x=>x.id===source.id),source);
});

test('retirement close lists excluded work without editing the schedule',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',date='2026-10-12';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01'});
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:'seed-retirement-staff-work',action:'schedule.save',userId:'staff',date,revision:0,kind:'work',startAt:date+'T00:00:00.000Z',endAt:date+'T09:00:00.000Z',breakMinutes:60})}),f.env,f.owner);
 const raw=f.sqlite.prepare('SELECT * FROM care_staff_schedules').all();
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-09-30'},1);
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
 const exit=p.locator('[data-staff-person=exit]');await exit.locator('summary').click();
 await exit.getByText('퇴사 후 배정 제외 · 1건',{exact:true}).click();
 await exit.getByText('2026-10-12 09:00 ~ 2026-10-12 18:00',{exact:true}).waitFor();
 assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_schedules').all(),raw);
});

test('workforce close shows the live account state and opens the retirement month',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-11-30'});
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
 const exit=p.locator('[data-staff-person=exit]');await exit.locator('summary').click();
 await exit.getByText('계정 상태 · 이용 중 · 중지 필요',{exact:true}).waitFor();
 assert.equal(await exit.locator('[data-staff-field=account]').count(),0);
 f.sqlite.prepare("UPDATE clinic_members SET status='suspended' WHERE user_id='staff'").run();
 await exit.getByRole('button',{name:'퇴직 자료 새로 확인'}).click();
 await exit.getByText('계정 상태 · 이용 중지 확인됨',{exact:true}).waitFor();
 await exit.getByRole('button',{name:'근태·연차 열기'}).click();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-11');
});

test('pending approved leave asks for a reason inside the existing payroll confirmation',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',month='2026-11',date='2026-11-20';
 const attend=(action,query='')=>f.c.staffAttendance(new Request('https://test.invalid/attendance?'+query,{method:action?'POST':'GET',...(action?{body:JSON.stringify({requestKey:crypto.randomUUID(),...action})}:{})}),f.env,f.owner);
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await attend({action:'schedule.save',userId:'staff',date,kind:'work',startAt:date+'T00:00:00.000Z',endAt:date+'T09:00:00.000Z',breakMinutes:60,revision:0});
 await attend({action:'leave.submit',userId:'staff',type:'other',category:'parental',paid:'review',part:'full',days:[{date,scheduleRevision:1}]});
 const ops=await attend(null,'settings=operations&month='+month);
 await attend({action:'month.close',month,revision:ops.revision,token:ops.token,reason:'가상 마감'});
 const get=()=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month),before=await get();
 await f.post({action:'payroll.save',id,month,payrollRevision:before.revision,sourceToken:before.preparation.token,draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:1200000,calculation:'가상 계산 근거'}],deductions:[]}});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.getByText('급여 반영을 확인할 승인 휴가',{exact:true}).waitFor();
 assert.match(await p.locator('[data-pay-pending-absence]').innerText(),/2026-11-20 · 육아휴직/);
 await p.locator('[data-pay-confirm]').check();
 assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
 await p.locator('[data-extra=confirmReason]').fill('가상 휴가 정산 근거');
 await p.locator('[data-pay-finalize]').click();await p.locator('[data-slip-print]').waitFor();
 assert.equal((await get()).versions[0].confirmationReason,'가상 휴가 정산 근거');
});
test('payroll outside employment opens a blank exception draft with a reason',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',month='2026-11';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-10-31'});
 await f.post({action:'salary.term.save',id,term:{effective:'2026-01-01',reason:'가상 기준',lines:[{name:'기본급',amount:1200000,calculation:'고정'}]}});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.locator('[data-pay-outside-employment]').filter({hasText:'퇴직 후'}).waitFor();await p.getByRole('button',{name:'예외 지급 초안 작성'}).click();
 assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'');
 assert.ok(await p.getByLabel('재직 기간 밖 지급 근거').isVisible());
});

test('workforce close payroll shows pending dates, comparison and prepared CSV',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',month='2026-11',date='2026-11-20',q='id='+id+'&payroll=1&month='+month;
 const attend=(action,query='')=>f.c.staffAttendance(new Request('https://test.invalid/attendance?'+query,{method:action?'POST':'GET',...(action?{body:JSON.stringify({requestKey:crypto.randomUUID(),...action})}:{})}),f.env,f.owner);
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await attend({action:'schedule.save',userId:'staff',date,kind:'work',startAt:date+'T00:00:00.000Z',endAt:date+'T09:00:00.000Z',breakMinutes:60,revision:0});
 const absence={action:'absence.save',userId:'staff',date,month,revision:0,scheduleRevision:1,reason:'PRIVATE_SYNTHETIC_ABSENCE',kind:'excused',payTreatment:'review'};
 await attend(absence);
 const get=()=>f.api('GET',null,f.owner,q),before=await get();
 const draft={employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:1200000,calculation:'가상 기준'}],deductions:[]};
 await f.post({action:'payroll.save',id,month,payrollRevision:before.revision,sourceToken:before.preparation.token,draft});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 const preview=p.locator('[data-pay-pending-absence]');
 await preview.getByText(date+' · 기타 미근무 승인',{exact:false}).waitFor();
 const downloadPromise=p.waitForEvent('download');await p.locator('[data-prep-csv]').click();
 const download=await downloadPromise,stream=await download.createReadStream(),chunks=[];for await(const x of stream)chunks.push(x);
 const csv=Buffer.concat(chunks).toString('utf8');assert.match(csv,/2026-11-20","기타 미근무 승인","급여 정산에서 확인/);assert.doesNotMatch(csv,/PRIVATE_SYNTHETIC_ABSENCE/);
 const final=await get();
 await f.post({action:'payroll.finalize',id,month,payrollRevision:final.revision,sourceToken:final.preparation.token,confirmed:true,reason:'검토 완료',draft});
 await attend({...absence,revision:1,kind:'absent',payTreatment:'unpaid'});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 const row=p.locator('[data-pay-attendance-review] tr').filter({hasText:date});await row.waitFor();
 assert.match(await row.innerText(),/기타 미근무 승인 · 급여 정산에서 확인[\s\S]*결근 · 무급/);
 assert.equal((await get()).versions[0].net,1200000);
});

for(const width of [390,1440])test('wage ledger row opens the correct employee and returns to the loaded month with drafts preserved '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11';
 const name='가상 동명 직원';
 for(const id of ['account:staff','account:vet'])await f.post({action:'save',id,person:{name}});
 const prep=await f.api('GET',null,f.owner,'id=account:vet&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id:'account:vet',month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'장부 연결 검증',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'가상 전문 수당',amount:3100000,calculation:'가상 금액'}],deductions:[]}});
 await p.reload();await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator('summary').click();await field.fill(month);
 const vet=panel.locator('[data-ledger-payroll="account:vet"]'),staff=panel.locator('[data-ledger-payroll="account:staff"]');
 await vet.waitFor();
 assert.equal(await vet.count(),1);
 await p.evaluate(()=>failGet=true);
 await vet.click();
 await panel.getByRole('status').filter({hasText:'급여 자료를 불러오지 못했습니다.'}).waitFor();
 assert.equal(await field.inputValue(),month);
 await vet.click();
 await p.locator('[data-slip-print]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 const back=p.getByRole('button',{name:'임금대장으로 돌아가기',exact:true});
 await back.click();
 await staff.waitFor();
 assert.equal(await field.inputValue(),month);
 await staff.click();
 await p.locator('[data-pay-start]').click();
 await p.locator('[data-extra=note]').fill('유지할 가상 급여 내용');
 await back.click();
 await staff.waitFor();
 assert.equal(await field.inputValue(),month);
 await staff.click();
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'유지할 가상 급여 내용');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});
test('wage ledger inside payroll keeps the source editor and opens another saved month when a draft is in progress',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff',draftMonth='2026-10',ledgerMonth='2026-11';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await f.post({action:'save',id:'account:vet',person:{name:'가상 동료'}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+ledgerMonth);
 await f.post({action:'payroll.finalize',id,month:ledgerMonth,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'장부 연결 검증',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'가상 기본급',amount:3100000,calculation:'가상 금액'}],deductions:[]}});
 await p.reload();await card(p);
 await p.locator('[data-tab=payroll]').click();await p.locator('[data-pay-start]').waitFor();
 await p.locator('[data-extra=month]').fill(draftMonth);
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+draftMonth}).waitFor();
 await p.locator('[data-pay-start]').click();
 await p.locator('[data-extra=note]').fill('보호할 다른 달 급여 초안');
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator('summary').click();await field.fill(ledgerMonth);
 await panel.locator('[data-ledger-payroll="account:staff"]').click();
 const ref=p.locator('[data-pay-reference]');
 await ref.getByText('확정 명세서 · 1차',{exact:true}).waitFor();
 assert.equal(await ref.locator('[data-pay-reference-month]').inputValue(),ledgerMonth);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),draftMonth);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'보호할 다른 달 급여 초안');
 await p.getByRole('button',{name:'임금대장으로 돌아가기',exact:true}).click();
 await panel.locator('[data-ledger-payroll="account:staff"]').waitFor();
 assert.equal(await field.inputValue(),ledgerMonth);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),draftMonth);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'보호할 다른 달 급여 초안');
 await panel.locator('[data-ledger-payroll="account:vet"]').click();
 await p.locator('[data-pay-start]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),ledgerMonth);
 await field.fill('2026-12');
 await panel.locator('[data-staff-export-state]').filter({hasText:'2026-12 확정본'}).waitFor();
 await p.getByRole('button',{name:'임금대장으로 돌아가기',exact:true}).click();
 await panel.locator('[data-staff-export-state]').filter({hasText:ledgerMonth+' 확정본'}).waitFor();
 assert.equal(await field.inputValue(),ledgerMonth);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),draftMonth);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'보호할 다른 달 급여 초안');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});
for(const width of [320,390,1440])test('wage ledger shows one readable row per employee with expandable detail '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',id='account:staff',draftId='account:vet';
 const payDate=month+'-25',transferDate=month+'-26';
 for(const [employee,name] of [[id,'가상 확인 직원'],[draftId,'가상 초안 직원']]){
  await f.post({action:'save',id:employee,person:{name,job:'입원 진료 지원'}});
  const prep=await f.api('GET',null,f.owner,'id='+employee+'&payroll=1&month='+month);
  const draft={employer:'가상 병원',payDate,earnings:[{name:'기본급',amount:employee===id?2400000:1234567,calculation:'월급 산출 근거'}],deductions:[{name:'건강보험',amount:80000,calculation:'가상 공제 근거'}]};
  await f.post({action:employee===id?'payroll.finalize':'payroll.save',id:employee,month,payrollRevision:prep.revision,
   sourceToken:prep.preparation.token,confirmed:true,reason:'가상 확인',draft});
 }
 const query='id='+id+'&payroll=1&month='+month;
 for(const [action,data] of [['payroll.publish',{publish:true}],['payroll.paid',{date:transferDate,amount:2320000}]]){
  const state=await f.api('GET',null,f.owner,query);
  await f.post({action,id,month,payrollRevision:state.revision,...data});
 }
 await p.reload();
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator(':scope > summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);
 const report=panel.locator('[data-staff-report]'),summary=report.locator('table.personnel-ledger-summary');
 const row=summary.locator('[data-ledger-row]').filter({hasText:'가상 확인 직원'});
 const draft=summary.locator('[data-ledger-row]').filter({hasText:'가상 초안 직원'});
 await row.waitFor();
 const ledger=await f.api('GET',null,f.owner,'wageLedger=1&month='+month);
 const employees=await summary.locator('[data-ledger-row] [data-ledger-payroll]').evaluateAll(buttons=>buttons.map(button=>button.dataset.ledgerPayroll));
 assert.deepEqual(employees,Array.from(ledger.items,item=>item.id));
 assert.equal(await summary.locator('thead th').count(),5);
 assert.match(await row.innerText(),/가상 확인 직원[\s\S]*지급 완료[\s\S]*2,320,000원[\s\S]*2026-11-25/);
 assert.match(await draft.innerText(),/초안 작성 중/);
 assert.equal(await draft.locator('.personnel-ledger-net').textContent().then(s=>s.trim().at(-1)),'—');
 assert.doesNotMatch(await report.innerText(),/1,234,567|월급 산출 근거/);
 const button=row.locator('[data-ledger-details-toggle]');
 assert.equal(await button.getAttribute('aria-label'),'가상 확인 직원 상세 보기');
 const detail=report.locator('#'+await button.getAttribute('aria-controls'));
 await button.press('Enter');
 assert.equal(await button.getAttribute('aria-expanded'),'true');
 assert.match(await detail.innerText(),/직원 정보[\s\S]*근태[\s\S]*지급 항목[\s\S]*월급 산출 근거[\s\S]*공제 항목[\s\S]*실제 지급·환급 기록[\s\S]*2026-11-26/);
 assert.equal(await summary.locator('.personnel-ledger-detail-row:visible').count(),1);
 assert.equal(await detail.locator('thead').first().evaluate(el=>getComputedStyle(el).clipPath),'none');
 assert.ok(await report.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 for(const locator of [row.locator('.personnel-ledger-net strong'),row.locator('time'),row.getByText('월별 급여 열기',{exact:true}),
  detail.getByText('2,400,000원',{exact:true}),detail.getByText(transferDate,{exact:true})]){
  assert.equal(await locator.evaluate(el=>{
   const range=document.createRange();
   range.selectNodeContents(el);
   return [...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0).length;
  }),1);
 }
 await button.press('Enter');
 assert.equal(await button.getAttribute('aria-expanded'),'false');
 assert.equal(await detail.isVisible(),false);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

for(const width of [390,1440])test('wage ledger preserves the open employee detail after an authorized staff list refresh '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 새로고침 확인 직원'}});
 await p.reload();
 await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator(':scope > summary').click();
 await field.fill(month);
 const row=panel.locator('[data-ledger-employee="'+id+'"]'),detail=row.locator('[data-ledger-details-toggle]');
 await detail.press('Enter');
 const footer=panel.locator('[data-ledger-detail-payroll="'+id+'"]');
 await footer.waitFor();
 const query=url=>url.pathname.endsWith('/personnel')&&url.searchParams.get('wageLedger')==='1'&&url.searchParams.get('month')===month;
 let started,release;
 const requested=new Promise(resolve=>{started=resolve;}),pending=new Promise(resolve=>{release=resolve;});
 t.after(release);
 await p.route(query,async route=>{started();await pending;await route.continue();},{times:1});
 await p.locator('[data-refresh]').press('Enter');
 await requested;
 assert.equal(await detail.getAttribute('aria-expanded'),'true');
 assert.equal(await footer.isDisabled(),true);
 release();
 await panel.locator('[data-staff-export-state]').filter({hasText:month+' 확정본'}).waitFor();
 assert.equal(await field.inputValue(),month);
 assert.equal(await detail.getAttribute('aria-expanded'),'true');
 assert.equal(await footer.isEnabled(),true);
 await p.route(query,route=>route.fulfill({status:403,json:{error:'가상 임금대장 권한 거부'}}),{times:1});
 await p.locator('[data-refresh]').press('Enter');
 await panel.getByText('임금대장 조회 권한을 확인해주세요.',{exact:true}).waitFor();
 assert.equal(await row.count(),0);
 assert.equal(await footer.count(),0);
 assert.equal(await panel.locator('[data-staff-action=print]').isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [320,390,1440])test('wage ledger detail footer opens the same employee month and restores the draft and shortcut focus '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',draftMonth='2026-10',id='account:vet';
 await f.post({action:'save',id,person:{name:'가상 상세 직원'}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,
  confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'기본급',amount:3100000,calculation:'가상 금액 근거'}],deductions:[]}});
 await p.reload();
 await p.locator('[data-people]').waitFor();
 await draftForCycle(p,draftMonth);
 await p.locator('[data-extra=note]').fill('유지할 가상 초안');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator(':scope > summary').click();
 await field.fill(month);
 const summary=panel.locator('[data-ledger-payroll="'+id+'"]');
 const toggle=summary.locator('xpath=ancestor::tr').locator('[data-ledger-details-toggle]');
 await toggle.press('Enter');
 const footer=panel.locator('[data-ledger-detail-payroll="'+id+'"]');
 assert.equal(await footer.getAttribute('aria-label'),await summary.getAttribute('aria-label'));
 await p.evaluate(()=>failGet=true);
 await footer.press('Enter');
 const details=panel.locator('#'+await toggle.getAttribute('aria-controls'));
 await details.getByText('급여 자료를 불러오지 못했습니다.',{exact:true}).waitFor();
 assert.equal(await summary.isEnabled(),true);
 assert.equal(await footer.evaluate(el=>el===document.activeElement),true);
 let started,release;
 const requested=new Promise(resolve=>{started=resolve;}),pending=new Promise(resolve=>{release=resolve;});
 t.after(release);
 await p.route(url=>url.pathname.endsWith('/personnel')&&url.searchParams.get('id')===id,async route=>{
  started();
  await pending;
  await route.fulfill({status:503,json:{error:'가상 급여 조회 연결 오류'}});
 },{times:1});
 await p.keyboard.press('Enter');
 await requested;
 assert.equal(await footer.isDisabled(),true);
 await toggle.focus();
 release();
 await details.getByText('급여 자료를 불러오지 못했습니다.',{exact:true}).waitFor();
 assert.equal(await toggle.evaluate(el=>el===document.activeElement),true);
 await footer.press('Enter');
 await p.locator('[data-slip-print]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 const back=p.getByRole('button',{name:'임금대장으로 돌아가기',exact:true});
 await back.press('Enter');
 await back.waitFor({state:'hidden'});
 await footer.waitFor();
 await p.waitForFunction(id=>document.activeElement.dataset.ledgerDetailPayroll===id,id);
 assert.equal(await field.inputValue(),month);
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 assert.equal(await p.locator('[data-extra=month]').inputValue(),draftMonth);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'유지할 가상 초안');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
});

for(const width of [320,390,1440])test('wage ledger print locks duplicate requests from preparation until the dialog closes '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11';
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator(':scope > summary').click();
 await field.fill(month);
 await panel.locator('caption strong').filter({hasText:month}).waitFor();
 const print=panel.locator('[data-staff-action=print]'),csv=panel.locator('[data-staff-action=download]');
 const frames=p.locator('iframe[title="사업장 임금대장 · '+month+'"]');
 await p.clock.install();
 await p.evaluate(()=>{
  window.ledgerPrintCount=0;
  const create=document.createElement.bind(document);
  document.createElement=(tag,...args)=>{
   const el=create(tag,...args);
   if(tag==='iframe')queueMicrotask(()=>{el.contentWindow.print=()=>{window.ledgerPrintCount++;};});
   return el;
  };
 });
 await print.press('Enter');
 await print.evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 assert.equal(await print.innerText(),'인쇄 준비 중…');
 assert.equal(await print.isDisabled(),true);
 assert.equal(await csv.isEnabled(),true);
 assert.equal(await frames.count(),1);
 await p.clock.runFor(200);
 assert.equal(await p.evaluate(()=>window.ledgerPrintCount),1);
 assert.equal(await print.innerText(),'인쇄 중…');
 await print.evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 assert.equal(await frames.count(),1);
 await frames.evaluate(el=>el.contentWindow.dispatchEvent(new Event('afterprint')));
 assert.equal(await frames.count(),0);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await print.innerText(),'인쇄·PDF');
 assert.equal(await print.evaluate(el=>el===document.activeElement),true);
 await p.keyboard.press('Enter');
 await p.clock.runFor(200);
 assert.equal(await p.evaluate(()=>window.ledgerPrintCount),2);
 await csv.focus();
 await frames.evaluate(el=>el.contentWindow.dispatchEvent(new Event('afterprint')));
 assert.equal(await print.isEnabled(),true);
 assert.equal(await csv.evaluate(el=>el===document.activeElement),true);
 await print.press('Enter');
 await p.clock.runFor(200);
 await csv.focus();
 await csv.blur();
 await frames.evaluate(el=>el.contentWindow.dispatchEvent(new Event('afterprint')));
 assert.equal(await print.isEnabled(),true);
 assert.equal(await p.evaluate(()=>document.activeElement===document.body),true);
});

for(const width of [320,390,1440])test('wage ledger restores the print retry focus when the dialog fails to open '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11';
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator(':scope > summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);
 await panel.locator('caption strong').filter({hasText:month}).waitFor();
 const print=panel.locator('[data-staff-action=print]'),csv=panel.locator('[data-staff-action=download]');
 const frames=p.locator('iframe[title="사업장 임금대장 · '+month+'"]');
 const reportNotice=panel.locator('[data-staff-export-state]'),printError=panel.locator('[data-ledger-print-error]');
 const loadedNotice=await reportNotice.innerText(),failureText='인쇄 창을 열지 못했습니다. 다시 시도해주세요.';
 assert.match(loadedNotice,/확정본과 실제 처리 기록/);
 await p.clock.install();
 await p.clock.pauseAt(new Date(Date.now()+1000));
 await p.evaluate(()=>{
  window.ledgerPrintCount=0;
  const create=document.createElement.bind(document);
  document.createElement=(tag,...args)=>{
   const el=create(tag,...args);
   if(tag==='iframe')queueMicrotask(()=>{el.contentWindow.print=()=>{
    window.ledgerPrintCount++;
    if(window.ledgerPrintCount<4)throw Error('가상 인쇄 창 열기 오류');
   };});
   return el;
  };
 });
 await print.press('Enter');
 await p.clock.runFor(70);
 assert.equal(await print.isDisabled(),true);
 // Model the loss of button focus when the browser starts preparing its dialog.
 await print.evaluate(el=>el.blur());
 assert.equal(await p.evaluate(()=>document.activeElement===document.body),true);
 await print.evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 assert.equal(await frames.count(),1);
 await p.clock.runFor(150);
 assert.equal(await printError.innerText(),failureText);
 assert.equal(await reportNotice.innerText(),loadedNotice);
 assert.equal(await p.evaluate(()=>window.ledgerPrintCount),1);
 assert.equal(await frames.count(),0);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await print.evaluate(el=>el===document.activeElement),true);
 await p.keyboard.press('Enter');
 await csv.focus();
 await p.clock.runFor(200);
 assert.equal(await p.evaluate(()=>window.ledgerPrintCount),2);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await csv.evaluate(el=>el===document.activeElement),true);
 await print.press('Enter');
 await csv.focus();
 await csv.blur();
 await p.clock.runFor(200);
 assert.equal(await p.evaluate(()=>window.ledgerPrintCount),3);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await p.evaluate(()=>document.activeElement===document.body),true);
 await print.press('Enter');
 await p.clock.runFor(200);
 assert.equal(await p.evaluate(()=>window.ledgerPrintCount),4);
 assert.equal(await printError.innerText(),failureText);
 await frames.evaluate(el=>el.contentWindow.dispatchEvent(new Event('afterprint')));
 assert.equal(await printError.textContent(),'');
 assert.equal(await reportNotice.innerText(),loadedNotice);
 assert.equal(await print.evaluate(el=>el===document.activeElement),true);
 await p.keyboard.press('Enter');
 await p.clock.runFor(200);
 await p.route(url=>url.pathname.endsWith('/personnel')&&url.searchParams.get('wageLedger')==='1',
  route=>route.fulfill({status:403,json:{error:'가상 임금대장 조회 권한 거부'}}),{times:1});
 const read=panel.locator('[data-staff-action=read]');
 await read.press('Enter');
 await reportNotice.filter({hasText:'임금대장 조회 권한을 확인해주세요.'}).waitFor();
 await frames.evaluate(el=>el.contentWindow.dispatchEvent(new Event('afterprint')));
 assert.equal(await reportNotice.innerText(),'임금대장 조회 권한을 확인해주세요.');
 assert.equal(await print.isDisabled(),true);
 assert.equal(await read.evaluate(el=>el===document.activeElement),true);
});

test('business wage ledger prints separate A4 staff sections with item amounts and payment information',async t=>{
 const f=await fixture(t),p=f.p,month='2026-11';
 for(const [id,name,amount] of [['account:staff','가상 직원 가',2400000],['account:vet','가상 직원 나',3100000]]){
  await f.post({action:'save',id,person:{name}});
  const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
  await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'인쇄 검증',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount,calculation:'가상 월급 기준'},{name:'식대',amount:200000,calculation:'고정 식대'}],deductions:[{name:'건강보험',amount:80000,calculation:'가상 공제 기준'}]}});
 }
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();
 const panel=p.locator('[data-staff-export=ledger]');await panel.locator('summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);await panel.locator('[data-staff-field=ledgerMonth]').dispatchEvent('change');
 const print=panel.locator('[data-staff-action=print]');await panel.getByText('가상 직원 가',{exact:true}).first().waitFor();
 await p.evaluate(()=>{
  const create=document.createElement.bind(document);
  document.createElement=(tag,...args)=>{
   const elem=create(tag,...args);
   if(tag==='iframe')queueMicrotask(()=>{elem.contentWindow.print=()=>{window.ledgerPrinted=elem.contentDocument.documentElement.outerHTML;};});
   return elem;
  };
 });
 await print.click();await p.waitForFunction(()=>!!window.ledgerPrinted);
 const html=await p.evaluate(()=>window.ledgerPrinted),printed=await browser.newPage();t.after(()=>printed.close());
 await printed.setContent(html);
 const section=printed.locator('.ledger-person').filter({hasText:'가상 직원 가'});
 assert.match(await section.innerText(),/지급 항목[\s\S]*2,400,000원[\s\S]*공제 항목[\s\S]*80,000원[\s\S]*실지급액 2,520,000원/);
 assert.equal(await section.locator('.ledger-total').count(),2);
 assert.equal(await printed.locator('.ledger-person').filter({hasText:'가상 직원 나'}).evaluate(el=>getComputedStyle(el).breakBefore),'page');
 assert.match(await printed.locator('.ledger-person').filter({hasText:'가상 직원 나'}).innerText(),/3,100,000원/);
 const pdf=await printed.pdf({preferCSSPageSize:true});
 assert.ok((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length>=2);
});

for(const width of [390,1440])test('wage ledger clears output during an incomplete month and exports only the loaded month '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',next='2026-10';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'가상 장부 확인',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:2400000,calculation:'월급 기준'}],deductions:[]}});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator('summary').click();
 const field=panel.locator('[data-staff-field=ledgerMonth]'),table=panel.locator('[data-staff-report] table');
 const print=panel.locator('[data-staff-action=print]'),csv=panel.locator('[data-staff-action=download]');
 const footer=panel.locator('[data-staff-action=downloadMonth]'),search=panel.locator('[data-staff-field=ledgerSearch]');
 await field.fill(month);await table.getByText(month,{exact:true}).first().waitFor();
 assert.equal(await csv.isEnabled(),true);
 assert.equal(await footer.isEnabled(),true);
 let signalHeld,release;
 const held=new Promise(resolve=>{signalHeld=resolve;}),waiting=new Promise(resolve=>{release=resolve;});
 t.after(release);
 await p.route(/\/personnel\?wageLedger=1&month=2026-10$/,async route=>{
  signalHeld();
  await waiting;
  await route.continue();
 });
 await field.fill(next);await held;
 assert.equal(await print.isDisabled(),true);
 assert.equal(await csv.isDisabled(),true);
 assert.equal(await footer.isVisible(),false);
 assert.equal(await footer.isDisabled(),true);
 assert.equal(await search.isDisabled(),true);
 assert.equal(await table.count(),0);
 await field.fill('');
 release();
 await panel.getByText('급여 월을 선택해주세요.',{exact:true}).waitFor();
 assert.equal(await print.isDisabled(),true);
 assert.equal(await csv.isDisabled(),true);
 assert.equal(await table.count(),0);
 await field.fill(month);
 await table.getByText(month,{exact:true}).first().waitFor();
 const [download]=await Promise.all([p.waitForEvent('download'),footer.click()]);
 assert.equal(download.suggestedFilename(),'사업장 임금대장-'+month+'.csv');
 assert.match(fs.readFileSync(await download.path(),'utf8'),/"2026-11","가상 직원"/);
 assert.equal(await print.isEnabled(),true);
});

for(const width of [390,1440])test('wage ledger keeps its selected month across payroll draft redraws '+width,async t=>{
 const f=await fixture(t,width),p=f.p,editMonth='2026-10',ledgerMonth='2026-09',id='account:staff';
 await draftForCycle(p,editMonth);
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+ledgerMonth);
 await f.post({action:'payroll.finalize',id,month:ledgerMonth,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'가상 장부 확인',
  draft:{employer:'가상 병원',payDate:ledgerMonth+'-25',earnings:[{name:'기본급',amount:2400000,calculation:'월 고정액'}],deductions:[]}});
 await p.locator('[data-extra=note]').fill('유지할 가상 초안');
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 const output=panel.locator('[data-staff-report] table');
 const outputMonth=output.getByText(ledgerMonth,{exact:true}).first();
 const print=panel.locator('[data-staff-action=print]'),csv=panel.locator('[data-staff-action=download]');
 await panel.locator('summary').click();
 await field.fill(ledgerMonth);
 await outputMonth.waitFor();
 assert.equal(await csv.isEnabled(),true);
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 let signalHeld,release;
 const held=new Promise(resolve=>{signalHeld=resolve;}),waiting=new Promise(resolve=>{release=resolve;});
 t.after(release);
 await p.route(u=>u.searchParams.get('wageLedger')==='1'&&u.searchParams.get('month')===ledgerMonth,async route=>{
  signalHeld();
  await waiting;
  await route.continue();
 },{times:1});
 await p.locator('[data-add=earn]').click();
 assert.equal(await field.inputValue(),ledgerMonth);
 await held;
 assert.equal(await print.isDisabled(),true);
 assert.equal(await csv.isDisabled(),true);
 assert.equal(await output.count(),0);
 release();
 await outputMonth.waitFor();
 assert.equal(await print.isEnabled(),true);
 const [download]=await Promise.all([p.waitForEvent('download'),csv.click()]);
 assert.equal(download.suggestedFilename(),'사업장 임금대장-'+ledgerMonth+'.csv');
 assert.equal(await p.locator('[data-extra=month]').inputValue(),editMonth);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'유지할 가상 초안');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
});

test('payroll compares changed salary and work terms and records confirmation without replacing the statement',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',month='2026-11',q='id='+id+'&payroll=1&month='+month;
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:20,weeklyHoliday:0,effectiveOn:'2026-01-01'});
 const term=(effective,amount)=>f.post({action:'salary.term.save',id,term:{effective,reason:'가상 월급 기준',lines:[{name:'기본급',amount,calculation:'월액'}]}});
 await term('2026-01-01',2000000);
 const before=await f.api('GET',null,f.owner,q);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:before.revision,sourceToken:before.preparation.token,confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:2000000,calculation:'월액'}],deductions:[]}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:40,weeklyHoliday:3,effectiveOn:'2026-11-01'},1);
 await term('2026-11-01',2300000);
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.getByText('급여 기준 재확인 필요',{exact:true}).waitFor();
 const publish=p.locator('[data-pay-publish]');
 assert.equal(await publish.isDisabled(),true);
 await p.locator('#pay-publication-review').filter({hasText:'급여에 영향을 주는 근태·급여 기준 변경을 위에서 비교·재확인한 뒤 공개할 수 있습니다.'}).waitFor();
 assert.equal((await f.api('GET',null,f.staff,q)).statement,null);
 const panel=p.locator('[data-pay-attendance-review]');
 assert.match(await panel.locator('[data-pay-criteria=pay]').innerText(),/2,000,000원[\s\S]*2,300,000원/);
 assert.match(await panel.locator('[data-pay-criteria=work]').innerText(),/주 20시간[\s\S]*주 40시간/);
 await panel.locator('[data-extra=attendanceReviewReason]').fill('지급한 급여 확인 후 기존 유지');
 await panel.locator('[data-pay-attendance-ack]').click();
 await p.getByText('변경된 급여 기준 확인 완료',{exact:true}).waitFor();
 const confirmed=await f.api('GET',null,f.owner,q);
 assert.equal(confirmed.versions.length,1);assert.equal(confirmed.versions[0].net,2000000);
 assert.equal(await publish.isEnabled(),true);
 await publish.click();
 await p.getByText(/명세서 공개 중/).waitFor();
 assert.equal((await f.api('GET',null,f.staff,q)).statement.net,2000000);
});
test('workforce shows finalized attendance differences and acknowledges them without remaking the statement',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',month='2026-11',q='id='+id+'&payroll=1&month='+month;
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const before=await f.api('GET',null,f.owner,q);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:before.revision,sourceToken:before.preparation.token,confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:2400000,calculation:'가상 기준'}],deductions:[]}});
 await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance',{method:'POST',body:JSON.stringify({action:'record.save',requestKey:'ui-synthetic-time-correction',userId:f.staff.user_id,date:'2026-11-20',revision:0,inAt:'2026-11-20T00:00:00.000Z',outAt:'2026-11-20T09:00:00.000Z',breakMinutes:60,reason:'가상 근태 보완'})}),f.env,f.owner);
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.getByText('근태 재확인 필요',{exact:true}).waitFor();
 const summary=p.locator('[data-pay-attendance-review]');
 assert.match(await summary.getByRole('row',{name:/실제 근로/}).innerText(),/0\s+480/);
 await summary.locator('[data-extra=attendanceReviewReason]').fill('산출 금액 유지');
 await summary.locator('[data-pay-attendance-ack]').click();
 await p.getByText('변경된 근태 확인 완료',{exact:true}).waitFor();
 assert.equal((await f.api('GET',null,f.owner,q)).versions.length,1);
});

for(const width of [390,1440])test('payroll shows timed-break night minutes before and after with the issued statement intact '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',date='2026-11-20',q='id='+id+'&payroll=1&month='+month;
 const stamp=hh=>date+'T'+hh+':00.000Z';
 const read=()=>f.api('GET',null,f.owner,q);
 const action=async(action,details)=>f.post({action,id,month,payrollRevision:(await read()).revision,...details});
 const record=(revision,start,end)=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'record.save',requestKey:crypto.randomUUID(),userId:'staff',date,revision,inAt:stamp('12:00'),outAt:stamp('20:00'),breakMinutes:60,breaks:[{start:stamp(start),end:stamp(end)}],reason:'가상 휴게 시각'})}),f.env,f.owner);
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await record(0,'12:00','13:00');
 await action('payroll.finalize',{sourceToken:(await read()).preparation.token,confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:2000000,calculation:'월액'}],deductions:[]}});
 await action('payroll.publish',{publish:true});
 await action('payroll.paid',{date:'2026-11-25'});
 await action('payroll.delivered',{date:'2026-11-25',method:'portal'});
 const before=await read();
 await record(1,'15:00','16:00');
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 const panel=p.locator('[data-pay-attendance-review]');
 await panel.getByText('야간근무 시간 재확인 필요',{exact:true}).waitFor();
 assert.match(await panel.locator('[data-pay-night-change]').innerText(),/2026-11-20[\s\S]*420분[\s\S]*360분/);
 assert.equal(await panel.locator('[data-pay-attendance-ack]').isDisabled(),true);
 await panel.locator('[data-extra=attendanceReviewReason]').fill('가상 지급 내역 재확인');
 await panel.locator('[data-pay-attendance-ack]').click();
 await panel.getByText('변경된 야간근무 시간 확인 완료',{exact:true}).waitFor();
 const after=await read();
 assert.deepEqual(after.versions,before.versions);
 assert.deepEqual(after.events.slice(0,-1),before.events);
});

test('payroll shows late work against finalized absence while keeping settlement and delivery',async t=>{
 const f=await fixture(t,390),p=f.p,id='account:staff',month='2026-11',date='2026-11-30',next='2026-12-01',q='id='+id+'&payroll=1&month='+month;
 const attend=(body,path='')=>f.c.staffAttendance(new Request('https://test.invalid/attendance?'+path,{method:body?'POST':'GET',...(body?{body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}:{})}),f.env,f.owner);
 const read=()=>f.api('GET',null,f.owner,q);
 const action=async(action,details)=>f.post({action,id,month,payrollRevision:(await read()).revision,...details});
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await attend({action:'schedule.save',date,kind:'work',startAt:date+'T14:00:00.000Z',endAt:next+'T04:00:00.000Z',breakMinutes:0,revision:0});
 const state=await attend(null,'settings=operations&month='+month);
 await attend({action:'absence.save',month,date,revision:state.revision,scheduleRevision:1,kind:'absent',payTreatment:'unpaid',reason:'가상 미출근'});
 const closing=await attend(null,'settings=operations&month='+month);
 await attend({action:'month.close',month,revision:closing.revision,token:closing.token,reason:'가상 월 마감'});
 await action('payroll.finalize',{sourceToken:(await read()).preparation.token,confirmed:true,draft:{employer:'가상 병원',payDate:date,earnings:[{name:'기본급',amount:1500000,calculation:'월액'}],deductions:[]}});
 await action('payroll.paid',{date});
 await action('payroll.delivered',{date,method:'paper'});
 const before=await read();
 await attend({action:'record.save',date:next,inAt:date+'T23:00:00.000Z',outAt:next+'T01:00:00.000Z',breakMinutes:0,revision:0,reason:'가상 늦은 출퇴근 정정'});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);await p.locator('[data-extra=month]').dispatchEvent('change');
 const panel=p.locator('[data-pay-attendance-review]');
 await panel.getByText('근태 재확인 필요',{exact:true}).waitFor();
 assert.match(await panel.locator('[data-pay-absence-overlap]').innerText(),/2026-11-30[\s\S]*2026-12-01[\s\S]*겹침 120분/);
 assert.notEqual((await read()).preparation.token,before.preparation.token);
 await panel.locator('[data-extra=attendanceReviewReason]').fill('가상 지급 내역 확인');
 await panel.locator('[data-pay-attendance-ack]').click();
 await panel.getByText('변경된 근태 확인 완료',{exact:true}).waitFor();
 const after=await read();
 assert.deepEqual(after.versions,before.versions);
 assert.deepEqual(after.events.slice(0,-1),before.events);
});

for(const width of [390,1440])test('retirement pending payroll rows open the matching prior month statement '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',nov='2026-11',oct='2026-10',dec='2026-12',september='2026-09';
 const get=month=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 const action=async(month,action,details)=>f.post({action,id,month,payrollRevision:(await get(month)).revision,...details});
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-12-01'});
 for(const month of [september,oct,nov,dec]){
  await action(month,'payroll.finalize',{sourceToken:(await get(month)).preparation.token,confirmed:true,reason:'가상 급여 확인',draft:{employer:'가상 병원',payDate:'2026-12-05',earnings:[{name:'기본급',amount:1500000,calculation:'월액'}],deductions:[]}});
 }
 for(const month of [september,oct,dec])await action(month,'payroll.paid',{date:'2026-12-05'});
 for(const month of [september,dec])await action(month,'payroll.delivered',{date:'2026-12-05',method:'paper'});
 const paid=await get(dec);
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-staff-person=exit] summary').click();
 const prior=p.locator('[data-exit-prior-payroll]');
 await prior.getByRole('heading',{name:'이전 달 급여 확인'}).waitFor();
 assert.match(await prior.getByRole('row').filter({hasText:nov}).innerText(),/미지급 · 미교부/);
 assert.match(await prior.getByRole('row').filter({hasText:oct}).innerText(),/지급 완료 · 미교부/);
 assert.equal(await prior.getByRole('row').filter({hasText:september}).count(),0);
 assert.ok(await p.locator('#root').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 const note=p.locator('[data-staff-person=exit] [data-staff-field=agreementReason]');
 await note.fill('작성 중인 퇴직 마감 사유');
 const priorMonth=prior.getByRole('button',{name:nov+' 명세서 열기'});
 await priorMonth.click();
 await p.getByRole('heading',{name:'확정 명세서 · 1차'}).waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),nov);
 await p.getByRole('button',{name:'퇴직 마감으로 돌아가기'}).click();
 await priorMonth.waitFor();
 assert.equal(await priorMonth.evaluate(button=>button===document.activeElement),true);
 assert.equal(await note.inputValue(),'작성 중인 퇴직 마감 사유');
 assert.equal(await p.evaluate(()=>calls.some(([path])=>path.endsWith('&staffExitLeft=2026-12-01'))),true);
 await prior.getByRole('button',{name:oct+' 명세서 열기'}).click();
 await p.getByRole('heading',{name:'확정 명세서 · 1차'}).waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),oct);
 assert.deepEqual((await get(dec)).events,paid.events);
});

for(const width of [390,1440])test('payroll actual transfers preserve entry on failure and show partial balances '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-10',id='account:staff';
 await card(p);await saved(p);
 const q='id='+id+'&payroll=1&month='+month;
 const seed=await f.api('GET',null,f.owner,q);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:seed.revision,sourceToken:seed.preparation.token,confirmed:true,reason:'가상 확인',
  draft:{payDate:month+'-20',employer:'가상 병원',earnings:[{name:'기본급',amount:1000000,calculation:'가상 월급'}],deductions:[]}});
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(month);
 const paidDate=p.locator('[data-extra=paidDate]'),paidAmount=p.locator('[data-extra=paidAmount]'),paid=p.locator('[data-pay-paid]');
 await paidDate.fill(month+'-20');
 await paidAmount.fill('0');
 assert.equal(await paid.isDisabled(),true);
 await paidAmount.fill('600000');
 await p.evaluate(()=>failPost=true);
 await paid.click();
 await p.getByText('시험 저장 실패',{exact:true}).waitFor();
 assert.equal(await paidDate.inputValue(),month+'-20');
 assert.equal(await paidAmount.inputValue(),'600000');
 await paid.click();
 await p.getByText('남은 차액 · 추가 지급 400,000원',{exact:true}).waitFor();
 const extraDate=p.locator('[data-extra=adjustedDate]'),extraAmount=p.locator('[data-extra=adjustedAmount]'),extraReason=p.locator('[data-extra=adjustedReason]');
 assert.equal(await extraAmount.inputValue(),'400000');
 await extraDate.fill(month+'-21');
 await extraAmount.fill('150000');
 await extraReason.fill('가상 분할 이체');
 await p.locator('[data-pay-adjusted]').click();
 await p.getByText('남은 차액 · 추가 지급 250,000원',{exact:true}).waitFor();
 assert.equal(await extraAmount.inputValue(),'250000');
 const payroll=await f.api('GET',null,f.owner,q);
 assert.equal(payroll.settlement.actual,750000);
 assert.equal(payroll.versions[0].net,1000000);
 assert.deepEqual(Array.from(payroll.events,e=>[e.date,e.amount]),[[month+'-20',600000],[month+'-21',150000]]);
});

for(const width of [390,1440])test('completed payroll accepts extra bank transactions and leaves an open correction draft intact '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-10',id='account:staff';
 await card(p);await saved(p);
 const get=()=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 const action=async(action,fields)=>f.post({action,id,month,payrollRevision:(await get()).revision,...fields});
 await action('payroll.finalize',{sourceToken:(await get()).preparation.token,confirmed:true,reason:'가상 확인',
  draft:{payDate:month+'-20',employer:'가상 병원',earnings:[{name:'기본급',amount:1000000,calculation:'월액'}],deductions:[]}});
 await action('payroll.paid',{date:month+'-20'});
 await action('payroll.delivered',{date:month+'-20',method:'paper'});
 await action('payroll.correct',{reason:'가상 금액 조정'});
 const before=await get();
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(month);
 await p.locator('[data-extra=month]').dispatchEvent('change');
 await p.locator('[data-pay-transfer-panel] summary').click();
 const draft=p.locator('[data-extra=earnAmount0]'),direction=p.locator('[data-extra=adjustedDirection]');
 const date=p.locator('[data-extra=adjustedDate]'),amount=p.locator('[data-extra=adjustedAmount]'),reason=p.locator('[data-extra=adjustedReason]');
 const save=p.locator('[data-pay-transfer]');
 await draft.fill('1100000');
 await date.fill(month+'-21');await amount.fill('100000');await reason.fill('가상 추가 이체');
 assert.equal(await save.isDisabled(),true);
 await direction.selectOption('payment');
 await p.evaluate(()=>failPost=true);
 await save.click();
 await p.getByText('시험 저장 실패',{exact:true}).waitFor();
 assert.equal(await amount.inputValue(),'100000');
 assert.equal(await direction.inputValue(),'payment');
 assert.equal(await draft.inputValue(),'1100000');
 await save.click();
 await p.getByText('남은 차액 · 환급 100,000원',{exact:true}).waitFor();
 assert.equal(await draft.inputValue(),'1100000');
 assert.equal(await direction.inputValue(),'refund');
 assert.equal(await amount.inputValue(),'100000');
 await date.fill(month+'-22');await reason.fill('가상 환급 입금');
 await p.locator('[data-pay-adjusted]').click();
 await p.getByText('남은 차액 0원',{exact:true}).waitFor();
 assert.equal(await draft.inputValue(),'1100000');
 const after=await get();
 assert.deepEqual(after.versions,before.versions);
 assert.deepEqual(after.events.slice(0,before.events.length),before.events);
 assert.deepEqual(Array.from(after.events.slice(-2),e=>[e.date,e.amount]),[[month+'-21',100000],[month+'-22',-100000]]);
});

for(const width of [390,1440])test('retirement opens a previous correction draft even after payment and delivery '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-12-01'});
 const get=()=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 const action=async(action,fields)=>f.post({action,id,month,payrollRevision:(await get()).revision,...fields});
 await action('payroll.finalize',{sourceToken:(await get()).preparation.token,confirmed:true,reason:'가상 확인',
  draft:{payDate:'2026-12-05',employer:'가상 병원',earnings:[{name:'기본급',amount:1000000,calculation:'월액'}],deductions:[]}});
 await action('payroll.paid',{date:'2026-12-05'});
 await action('payroll.delivered',{date:'2026-12-05',method:'paper'});
 await action('payroll.correct',{reason:'가상 정정'});
 const before=await get();
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-staff-person=exit] summary').click();
 const row=p.locator('[data-exit-prior-payroll]').getByRole('row').filter({hasText:month});
 await row.getByText('지급 완료 · 교부 완료 · 정정 초안 있음',{exact:true}).waitFor();
 await row.getByRole('button',{name:month+' 정정 초안 열기'}).click();
 await p.getByRole('heading',{name:'월별 급여 초안',exact:true}).waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'1000000');
 const after=await get();
 assert.deepEqual(after.events,before.events);
 assert.deepEqual(after.versions,before.versions);
});

for(const width of [390,1440])test('attendance change blocks publishing a new statement until an administrator compares it '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',date=month+'-20';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const attendance=(body)=>f.c.staffAttendance(new Request('https://test.invalid/attendance?month='+month,{
  method:body?'POST':'GET',...(body?{body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}:{})
 }),f.env,f.owner);
 await attendance({action:'record.save',date,inAt:date+'T00:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:60,reason:'가상 출퇴근',revision:0});
 const q='id='+id+'&payroll=1&month='+month;
 const get=(who=f.owner)=>f.api('GET',null,who,q);
 const act=async(action,fields)=>f.post({action,id,month,payrollRevision:(await get()).revision,...fields});
 const finalize=async(amount)=>act('payroll.finalize',{sourceToken:(await get()).preparation.token,confirmed:true,reason:'가상 확인',
  draft:{payDate:date,employer:'가상 병원',earnings:[{name:'기본급',amount,calculation:'월액'}],deductions:[]}});
 await finalize(1000000);
 await act('payroll.publish',{publish:true});
 await act('payroll.paid',{date});
 await act('payroll.delivered',{date,method:'portal'});
 await act('payroll.correct',{reason:'가상 급여 정정'});
 await finalize(1200000);
 const before=await get(),r=(await attendance()).items[0];
 await attendance({action:'record.void',id:r.id,revision:r.revision,reason:'가상 오등록'});
 await p.reload();await card(p);await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(month);
 await p.locator('[data-extra=month]').dispatchEvent('change');
 const publish=p.locator('[data-pay-publish]');
 await p.locator('#pay-publication-review').waitFor();
 assert.equal(await publish.isDisabled(),true);
 const panel=p.locator('[data-pay-attendance-review]');
 const changed=panel.locator('[data-pay-day-change]').filter({hasText:'출퇴근'});
 assert.match(await changed.innerText(),/09:00[\s\S]*출퇴근 기록 없음/);
 assert.equal((await get(f.staff)).statement.version,1);
 await panel.locator('[data-extra=attendanceReviewReason]').fill('가상 비교 확인');
 await panel.locator('[data-pay-attendance-ack]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-pay-publish]')?.disabled);
 await publish.click();
 await p.getByText('직원 공개 상태 · 2차 명세서 공개 중',{exact:true}).waitFor();
 const after=await get();
 assert.deepEqual(after.versions,before.versions);
 assert.deepEqual(after.events.slice(0,before.events.length),before.events);
});

for(const width of [390,1440])test('retirement links directly to a worked month with no payroll draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',date=month+'-20';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-12-01'});
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({
  requestKey:crypto.randomUUID(),action:'record.save',userId:'staff',date,inAt:date+'T00:00:00.000Z',outAt:date+'T08:00:00.000Z',
  breakMinutes:0,revision:0,reason:'가상 근무'
 })}),f.env,f.owner);
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-staff-person=exit] summary').click();
 const row=p.locator('[data-exit-prior-payroll]').getByRole('row').filter({hasText:month});
 await row.getByText('급여 미작성 · 근무 기록 있음',{exact:true}).waitFor();
 await row.getByRole('button',{name:month+' 급여 열기',exact:true}).click();
 await p.locator('[data-pay-start]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 const state=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 assert.equal(state.preparation.days,1);
 assert.equal(state.draft,null);
 assert.equal(state.versions.length,0);
});

for(const width of [390,1440])test('retirement opens the comparison for a paid delivered month with a later attendance change '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',date=month+'-20';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-12-01'});
 const att=(body)=>f.c.staffAttendance(new Request('https://test.invalid/attendance?month='+month,{
  method:body?'POST':'GET',...(body?{body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}:{})
 }),f.env,f.owner);
 await att({action:'record.save',date,inAt:date+'T00:00:00.000Z',outAt:date+'T08:00:00.000Z',breakMinutes:0,revision:0,reason:'가상 근무'});
 const read=()=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 const action=async(action,fields)=>f.post({action,id,month,payrollRevision:(await read()).revision,...fields});
 await action('payroll.finalize',{sourceToken:(await read()).preparation.token,confirmed:true,reason:'가상 확인',
  draft:{payDate:date,employer:'가상 병원',earnings:[{name:'기본급',amount:1000000,calculation:'월액'}],deductions:[]}});
 await action('payroll.publish',{publish:true});
 await action('payroll.paid',{date});
 await action('payroll.delivered',{date,method:'portal'});
 const before=await read(),r=(await att()).items[0];
 await att({action:'record.void',id:r.id,revision:r.revision,reason:'가상 오등록'});
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-staff-person=exit] summary').click();
 const row=p.locator('[data-exit-prior-payroll]').getByRole('row').filter({hasText:month});
 await row.getByText('지급 완료 · 교부 완료 · 근태 변경으로 급여 재확인 필요',{exact:true}).waitFor();
 await row.getByRole('button',{name:month+' 급여 비교 열기',exact:true}).click();
 const comparison=p.locator('[data-pay-attendance-review]');
 await comparison.locator('[data-pay-day-change]').first().waitFor();
 await p.waitForFunction(()=>document.activeElement===document.querySelector('[data-pay-attendance-review] summary'));
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.match(await comparison.innerText(),/가상 근무|출퇴근 기록 없음/);
 const latest=await read();
 assert.deepEqual(latest.events,before.events);
 assert.deepEqual(latest.versions,before.versions);
 assert.equal(latest.publishedVersion,before.publishedVersion);
});

for(const width of [390,1440])test('retirement opens an unstarted payroll month with paid leave and no punches '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',date=month+'-20';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-12-01'});
 const att=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}),f.env,f.owner);
 await att({action:'schedule.save',date,kind:'work',startAt:date+'T00:00:00.000Z',endAt:date+'T08:00:00.000Z',breakMinutes:0,revision:0});
 await att({action:'leave.submit',type:'other',category:'maternity',paid:'paid',part:'full',days:[{date,scheduleRevision:1}],reason:'가상 유급휴가'});
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-staff-person=exit] summary').click();
 const row=p.locator('[data-exit-prior-payroll]').getByRole('row').filter({hasText:month});
 await row.getByText('급여 미작성 · 유급휴가 있음',{exact:true}).waitFor();
 await row.getByRole('button',{name:month+' 급여 열기',exact:true}).click();
 await p.locator('[data-pay-start]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 const pay=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 assert.equal(pay.preparation.days,0);
 assert.equal(pay.preparation.leaves[0].paid,'paid');
 assert.equal(pay.draft,null);
});

for(const [width,kind] of [[390,'absence'],[1440,'longLeave']])test('retirement directly opens a month with paid nonworking time '+kind,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-10',date=month+'-20';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-12-01'});
 const att=(body,query='')=>f.c.staffAttendance(new Request('https://test.invalid/attendance?'+query,{method:body?'POST':'GET',...(body?{body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}:{})}),f.env,f.owner);
 if(kind==='absence'){
  await att({action:'schedule.save',date,kind:'work',startAt:date+'T00:00:00.000Z',endAt:date+'T08:00:00.000Z',breakMinutes:0,revision:0});
  const ops=await att(null,'settings=operations&month='+month);
  await att({action:'absence.save',month,date,revision:ops.revision,scheduleRevision:1,kind:'excused',payTreatment:'paid',reason:'가상 유급 미출근'});
 }else{
  await att({action:'leave.period.save',revision:1,period:{userId:'staff',from:'2026-10-01',returnOn:'2026-12-01',category:'other',paid:'paid'},reason:'가상 장기 유급휴직'});
 }
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();await p.locator('[data-staff-person=exit] summary').click();
 const row=p.locator('[data-exit-prior-payroll]').getByRole('row').filter({hasText:month});
 await row.getByText('급여 미작성 · '+(kind==='absence'?'유급 미출근':'장기 유급휴직')+' 있음',{exact:true}).waitFor();
 await row.getByRole('button',{name:month+' 급여 열기',exact:true}).click();
 await p.locator('[data-pay-start]').waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 const pay=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 assert.equal(pay.preparation.days,0);
 assert.equal(pay.draft,null);
 assert.equal(pay.versions.length,0);
});

for(const width of [390,1440])test('payroll denial removes old content and a fresh retry restores unsaved amounts and confirmation '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await p.reload();await card(p);await openMonthlyDraft(p);
 const note=p.locator('[data-extra=note]'),earn=p.locator('[data-extra=earnAmount0]'),status=p.locator('[data-extra-status]');
 const month=await p.locator('[data-extra=month]').inputValue();
 await p.locator('[data-extra=payDate]').fill(month+'-20');
 await earn.fill('2876123');await note.fill('작성 중 가상 급여 메모');
 await p.locator('[data-pay-confirm]').check();
 let code=width===390?401:403,releaseRead;
 await p.route(/\/personnel\?.*&payroll=1&month=/,async route=>{
  if(code)return route.fulfill({status:code,contentType:'application/json',body:JSON.stringify({error:'가상 급여 연결 또는 권한 오류'})});
  await new Promise(resolve=>{releaseRead=resolve;});
  return route.continue();
 });
 await p.locator('[data-pay-month]').click();
 await status.filter({hasText:'급여 자료를 조회할 권한이 없습니다.'}).waitFor();
 assert.equal(await p.locator('[data-pay-denied]').isVisible(),true);
 assert.equal(await p.locator('[data-pay-content],[data-pay-reference],[data-pay-save],[data-pay-finalize],[data-slip-print]').count(),0);
 assert.equal(await earn.count(),0);assert.equal(await note.count(),0);
 code=500;
 await p.locator('[data-pay-month]').click();
 await status.filter({hasText:'가상 급여 연결 또는 권한 오류'}).waitFor();
 assert.equal(await p.locator('[data-pay-denied]').isVisible(),true);
 assert.equal(await p.locator('[data-pay-month]').isEnabled(),true);
 assert.equal(await earn.count(),0);
 code=0;
 await p.locator('[data-pay-month]').click();
 await p.waitForFunction(()=>document.querySelector('[data-pay-month]')?.disabled===true);
 for(let i=0;!releaseRead&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(typeof releaseRead,'function');
 assert.equal(await note.count(),0);
 releaseRead();
 await status.filter({hasText:'최신 자료를 확인했습니다.'}).waitFor();
 assert.equal(await earn.inputValue(),'2876123');
 assert.equal(await note.inputValue(),'작성 중 가상 급여 메모');
 assert.equal(await p.locator('[data-pay-confirm]').isChecked(),true);
 await note.fill('변경된 가상 급여 메모');
 assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);
 assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
 assert.equal((await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month)).draft,null);
});

for(const width of [390,1440])test('monthly payroll query errors stay in that tab and keep salary terms and the in-progress draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await changeSalaryBasis(f,[{name:'기본급',amount:2500000,calculation:'월 고정액'}]);
 const readTerms=async()=>(await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms;
 const original=await readTerms();
 await p.reload();await card(p);
 await openMonthlyDraft(p);
 const note=p.locator('[data-extra=note]'),status=p.locator('[data-extra-status]');
 await note.fill('작성 중인 급여 안내');
 let fail=true;
 await p.route(/\/personnel\?.*&payroll=1&month=/,route=>fail?route.fulfill({
  status:500,contentType:'application/json',body:JSON.stringify({error:'D1_ERROR: too many terms in compound SELECT: SQLITE_ERROR'})
 }):route.continue());
 await p.locator('[data-pay-month]').click();
 await status.filter({hasText:'월별 급여 자료를 불러오지 못했습니다.'}).waitFor();
 assert.doesNotMatch(await status.textContent(),/D1_ERROR|SQLITE_ERROR/);
 await p.locator('[data-tab=salary]').click();
 await p.getByText('급여 기준·변경 이력',{exact:true}).waitFor();
 assert.doesNotMatch(await status.textContent(),/월별 급여 자료를 불러오지 못했습니다/);
 assert.match(await p.locator('[data-term-list]').innerText(),/기본급/);
 await p.locator('[data-tab=payroll]').click();
 await status.filter({hasText:'월별 급여 자료를 불러오지 못했습니다.'}).waitFor();
 fail=false;
 await p.locator('[data-pay-month]').click();
 await status.filter({hasText:'최신 자료를 확인했습니다.'}).waitFor();
 assert.equal(await note.inputValue(),'작성 중인 급여 안내');
 assert.deepEqual(await readTerms(),original);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

for(const width of [390,1440])test('personnel back immediately restores the filtered roster and retries a failed refresh '+width,async t=>{
 const {p}=await fixture(t,width);
 const entry=p.locator('[data-person="account:staff"]'),query=p.locator('[data-query]'),filter=p.locator('[data-filter]');
 const staffName=await entry.locator('xpath=ancestor::tr/th').innerText();
 await query.fill(staffName);await filter.selectOption('all');await card(p);
 let finishRefresh,refreshStarted;
 const paused=new Promise(resolve=>{finishRefresh=resolve;});
 const started=new Promise(resolve=>{refreshStarted=resolve;});
 let requests=0;
 await p.route(/\/personnel$/,async route=>{
  if(++requests===1){refreshStarted();await paused;await route.fulfill({status:503,json:{ok:false,error:'명단 조회 실패'}});}
  else await route.continue();
 });
 await p.locator('[data-back]').click();await started;
 try{
  await p.getByRole('heading',{name:'직원 명단',exact:true}).waitFor();
  assert.equal(await query.inputValue(),staffName);
  assert.equal(await filter.inputValue(),'all');
  assert.equal(await entry.count(),1);
 }finally{finishRefresh();}
 const retry=p.getByRole('button',{name:'다시 불러오기',exact:true});
 await retry.waitFor();
 assert.match(await p.locator('[data-personnel-status]').innerText(),/마지막으로 불러온 명단/);
 await retry.click();
 await p.getByRole('button',{name:'새로고침',exact:true}).waitFor();
 assert.equal(await query.inputValue(),staffName);
 assert.equal(await filter.inputValue(),'all');
 assert.equal(requests,2);
});

  for (const width of [390,1440]) test('salary withdrawal uses its own reason and preserves salary drafts and conflicts '+width,async t=>{
   const f=await fixture(t,width),p=f.p,id='account:staff';
   const termFor=amount=>({effective:'2027-01-01',reason:'가상 기준 변경',lines:[{name:'기본급',amount,calculation:'월 고정액'}]});
   await card(p);await saved(p);
   await f.post({action:'salary.term.save',id,term:termFor(2500000)});
   await p.locator('[data-tab=salary]').click();
   await p.locator('[data-extra-reload]').click();
   const list=p.locator('[data-term-list]'),start=list.getByRole('button',{name:'기준 철회',exact:true});
   await start.waitFor();
   const editReason=p.locator('[data-extra=reason]'),editAmount=p.locator('[data-extra=termAmount0]');
   await editReason.fill('다른 급여 기준 작성 중');
   await editAmount.fill('3100000');
   const termState=()=>f.api('GET',null,f.owner,'id='+id);
   const existing=(await termState()).card.salaryTerms[0];
   await start.click();
   const inline=list.locator('[data-term-withdraw-form]'),reason=inline.getByLabel('철회 사유');
   const confirm=inline.getByRole('button',{name:'철회 확정'});
   assert.ok(await confirm.isDisabled());
   assert.equal(await reason.inputValue(),'');
   assert.match(await inline.locator('xpath=ancestor::article').innerText(),/2027-01-01.*2,500,000/);
   assert.equal((await termState()).card.salaryTerms[0].withdrawn,existing.withdrawn);
   await reason.fill('가상 철회 사유');
   await inline.getByRole('button',{name:'취소',exact:true}).click();
   assert.equal(await inline.count(),0);
   await start.click();
   assert.equal(await reason.inputValue(),'');
   await reason.fill('올바른 철회 사유');
   await p.evaluate(()=>failPost=true);
   await confirm.click();
   await inline.getByRole('status').filter({hasText:'시험 저장 실패'}).waitFor();
   assert.equal(await reason.inputValue(),'올바른 철회 사유');
   assert.equal(await editReason.inputValue(),'다른 급여 기준 작성 중');
   await f.post({action:'salary.term.save',id,termId:existing.id,expectedTerm:existing,term:termFor(2800000)});
   await confirm.click();
   await inline.getByRole('button',{name:'최신 기준 조회'}).click();
   await inline.getByRole('button',{name:'최신 기준으로 확인'}).waitFor();
   assert.match(await inline.locator('xpath=ancestor::article').innerText(),/2,800,000/);
   assert.equal(await reason.inputValue(),'올바른 철회 사유');
   assert.equal(await confirm.count(),0);
   await inline.getByRole('button',{name:'최신 기준으로 확인'}).click();
   await p.evaluate(()=>failGet=true);
   await confirm.click();
   await p.locator('[data-extra-status]').filter({hasText:'저장은 완료됐습니다.'}).waitFor();
   assert.equal(await inline.count(),0);
   await p.getByRole('button',{name:'저장된 자료 다시 불러오기'}).click();
   await list.getByText(/철회 사유 · 올바른 철회 사유/).waitFor();
   const after=(await termState()).card.salaryTerms[0];
   assert.equal(after.withdrawReason,'올바른 철회 사유');
   assert.equal(after.total,2800000);
   assert.equal(await inline.count(),0);
   assert.equal(await editReason.inputValue(),'다른 급여 기준 작성 중');
   assert.equal(await editAmount.inputValue(),'3100000');
  });

 for(const width of [390,1440])test('staff register sends each missing field group to the correct card and returns to the open register '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',name='명부 가상 직원';
  await f.post({action:'save',id,person:{name,birthDate:'1995-01-01',address:'가상 주소',job:'가상 업무',career:'가상 경력',phone:'010-0000-0000'}});
  await p.reload();
  await p.locator('[data-query]').fill(name);
  const report=p.locator('[data-staff-export=register]'),row=report.locator('tbody tr').filter({hasText:name});
  await report.locator('summary').click();
  await row.getByRole('button',{name:/기본정보 보완/}).click();
  assert.equal(await p.locator('[data-tab=basic]').getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>document.activeElement.name),'sex');
  assert.equal(await p.locator('[name=phone]').inputValue(),'010-0000-0000');
  await p.locator('[name=sex]').selectOption('female');
  await saved(p);
  const back=p.getByRole('button',{name:'근로자 명부로 돌아가기'});
  await back.click();
  await row.getByText('여',{exact:true}).waitFor();
  assert.equal(await report.evaluate(el=>el.open),true);
  assert.equal(await row.evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.locator('[data-query]').inputValue(),name);
  assert.equal(await row.getByRole('button',{name:/기본정보 보완/}).count(),0);
  await row.getByRole('button',{name:/인사카드에서 보완/}).click();
  assert.equal(await p.locator('[data-tab=employment]').getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.profile),'joined');
  await p.locator('[data-profile=joined]').fill('2024-03-01');
  const reason=p.locator('[data-profile-reason]');
  if(await reason.isVisible())await reason.fill('가상 입사일 보완');
  await saved(p);
  await back.click();
  await row.getByText('2024-03-01',{exact:true}).waitFor();
  assert.equal(await row.getByRole('button').count(),0);
  assert.equal(await row.evaluate(el=>el===document.activeElement),true);
  assert.equal(await report.evaluate(el=>el.open),true);
  assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.phone,'010-0000-0000');
 });

 for(const width of [390,1440])test('payroll reference reads another month without changing the active editor or writing data '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',editing='2026-10',prior='2026-09',finalMonth='2026-11';
  await card(p);await saved(p);
  const load=month=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
  for(const [month,action,amount,note] of [[prior,'payroll.save',2400000,'저장된 가상 초안'],[finalMonth,'payroll.finalize',2800000,'확정된 가상 명세서']]){
   const basis=await load(month);
   await f.post({action,id,month,payrollRevision:basis.revision,sourceToken:basis.preparation.token,confirmed:true,reason:'가상 확인',
    draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'기본급',amount,calculation:'월 고정액'}],deductions:[],note}});
  }
  await p.locator('[data-tab=payroll]').click();
  const month=p.locator('[data-extra=month]');
  await month.fill(editing);
  await p.locator('[data-pay-content]').getByText(/급여 준비 자료 · 2026-10/).waitFor();
  await p.locator('[data-pay-start]').click();
  const note=p.locator('[data-extra=note]'),amount=p.locator('[data-extra=earnAmount0]');
  await note.fill('작성 중인 비고');
  await amount.fill('3200000');
  const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
  await month.fill(prior);
  const reference=p.locator('[data-pay-reference]'),result=reference.locator('[data-pay-reference-result]');
  await result.getByText('저장된 초안',{exact:true}).waitFor();
  assert.match(await result.innerText(),/2,400,000원/);
  assert.equal(await month.inputValue(),editing);
  assert.equal(await note.inputValue(),'작성 중인 비고');
  const rejectReference=route=>route.fulfill({status:503,json:{error:'가상 참조 조회 실패'}});
  const finalQuery=url=>url.searchParams.get('payroll')==='1'&&url.searchParams.get('month')===finalMonth;
  await p.route(finalQuery,rejectReference,{times:1});
  await reference.getByLabel('조회 월').fill(finalMonth);
  await reference.getByRole('status').filter({hasText:'급여 자료를 불러오지 못했습니다. 다시 조회해주세요.'}).waitFor();
  await reference.getByRole('button',{name:'다시 조회',exact:true}).click();
  await result.getByText(/확정 명세서/).waitFor();
  assert.match(await result.innerText(),/2,800,000원/);
  assert.equal(await result.getByRole('button').count(),0);
  assert.equal(await month.inputValue(),editing);
  assert.equal(await note.inputValue(),'작성 중인 비고');
  assert.equal(await amount.inputValue(),'3200000');
  assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
  assert.equal((await load(editing)).draft,null);
 });

 test('retirement payroll return restores the same historical employment period',async t=>{
  const f=await fixture(t,390),p=f.p,id='account:staff',firstExit='2026-09-30',month='2026-08';
  await f.post({action:'save',id,person:{name:'가상 직원',status:'retired'}});
  await remoteProfile(f,'staff',{joined:'2026-01-01',left:firstExit});
  const before=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
  await f.post({action:'payroll.finalize',id,month,payrollRevision:before.revision,sourceToken:before.preparation.token,confirmed:true,reason:'가상 확인',
   draft:{payDate:'2026-09-05',employer:'가상 병원',earnings:[{name:'기본급',amount:1000000,calculation:'월액'}],deductions:[]}});
  await p.reload();await p.locator('[data-filter]').selectOption('all');await card(p);
  await p.locator('[data-tab=employment]').click();
  const rehire=p.locator('[data-staff-person=rehire]');
  await rehire.locator('summary').click();
  await rehire.locator('[data-staff-field=rehireOn]').fill('2026-11-01');
  await rehire.locator('[data-staff-field=rehireReason]').fill('가상 재입사');
  await rehire.getByRole('button',{name:'재입사 등록',exact:true}).click();
  await rehire.getByText('2026-11-01 ~ 재직 중',{exact:true}).waitFor();
  const current=await f.api('GET',null,f.owner,'id='+id);
  await remoteProfile(f,'staff',{joined:'2026-11-01',left:'2026-12-01'},current.profileRevision);
  await p.locator('[data-tab=hr]').click();
  const exit=p.locator('[data-staff-person=exit]'),period=exit.locator('[data-exit-period]');
  await exit.locator('summary').click();
  await period.selectOption(firstExit);
  const prior=exit.getByRole('button',{name:month+' 명세서 열기'});
  await prior.click();
  await p.getByRole('heading',{name:/확정 명세서/}).waitFor();
  await p.getByRole('button',{name:'퇴직 마감으로 돌아가기'}).click();
  await prior.waitFor();
  assert.equal(await period.inputValue(),firstExit);
  assert.equal(await prior.evaluate(b=>document.activeElement===b),true);
 });

 for(const width of [390,1440])test('HR history refreshes the expanded payroll with permissions and drafts intact '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-09',query='id='+id+'&payroll=1&month='+month;
  await f.post({action:'save',id,person:{name:'가상 직원'}});
  async function save(note,amount){
   const q=await f.api('GET',null,f.owner,query);
   await f.post({id,action:'payroll.save',month,payrollRevision:q.revision,sourceToken:q.preparation.token,
    draft:{employer:'가상 병원',earnings:[{name:'기본급',amount,calculation:'산출 근거'}],deductions:[],payDate:'',note}});
  }
  await save('가상 이전에 저장한 급여',2000000);
  await p.reload();await card(p);
  await p.locator('[name=phone]').fill('인사 작성 중 연락처');
  await p.locator('[data-tab=history]').click();
  const oldRow=p.locator('[data-history] details').filter({has:p.locator('[data-history-pay="'+month+'"]')}).last();
  await oldRow.locator('summary').click();
  const opened=oldRow.locator('[data-history-pay]'),result=oldRow.locator('[data-history-pay-result]');
  await opened.click();
  await result.getByText('가상 이전에 저장한 급여',{exact:true}).waitFor();
  await p.locator('[data-tab=payroll]').click();
  await p.locator('[data-extra=month]').fill('2026-10');
  await p.locator('[data-pay-start]').click();
  await p.locator('[data-extra=earnAmount0]').fill('2200000');
  await p.locator('[data-extra=note]').fill('다른 달 미저장 급여');
  await save('가상 새로 저장한 급여',2100000);
  const routeMonth=url=>url.searchParams.get('payroll')==='1'&&url.searchParams.get('month')===month;
  if(width===390)await p.route(routeMonth,route=>route.fulfill({status:503,json:{error:'가상 연결 오류'}}),{times:1});
  await p.locator('[data-tab=history]').click();
  if(width===390){
   await oldRow.getByText(/이전 조회 결과를 읽기 전용으로 표시합니다/).waitFor();
   await result.getByText('가상 이전에 저장한 급여',{exact:true}).waitFor();
   await oldRow.locator('[data-history-pay-retry]').click();
  }
  await result.getByText('가상 새로 저장한 급여',{exact:true}).waitFor();
  assert.equal(await opened.getAttribute('aria-expanded'),'true');
  assert.equal(await oldRow.evaluate(el=>el.open),true);
  assert.equal(await p.locator('[data-extra=note]').count(),0);
  await p.locator('[data-tab=basic]').click();
  assert.equal(await p.locator('[name=phone]').inputValue(),'인사 작성 중 연락처');
  await p.route(routeMonth,route=>route.fulfill({status:403,json:{error:'가상 조회 권한 거부'}}),{times:1});
  await p.locator('[data-tab=history]').click();
  await oldRow.getByText('급여 자료 조회 권한을 확인해주세요.',{exact:true}).waitFor();
  assert.equal(await result.isVisible(),false);
  assert.equal(await result.innerHTML(),'');
  assert.equal(await oldRow.locator('[data-history-pay-retry]').isVisible(),false);
  await p.locator('[data-tab=payroll]').click();
  assert.equal(await p.locator('[data-extra=month]').inputValue(),'2026-10');
  assert.equal(await p.locator('[data-extra=earnAmount0]').inputValue(),'2200000');
  assert.equal(await p.locator('[data-extra=note]').inputValue(),'다른 달 미저장 급여');
  assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 });

 for(const width of [390,1440])test('history keeps open rows, loaded pages and scroll across navigation '+width,async t=>{
  const {p}=await fixture(t,width);await card(p);
  let olderReads=0;
  await p.route(url=>url.searchParams.get('history')==='1',route=>{
   const older=!!new URL(route.request().url()).searchParams.get('cursor');
   if(older)olderReads++;
   const items=Array.from({length:24},(_,i)=>({
    key:(older?'older-':'recent-')+i,action:'save',at:'2026-'+(older?'11':'12')+'-'+String(24-i).padStart(2,'0')+'T01:00:00Z',
    reason:(older?'가상 이전 사유 ':'가상 최신 사유 ')+i
   }));
   return route.fulfill({json:{ok:true,items,next:older?'':'synthetic-older'}});
  });
  await p.locator('[data-tab=history]').click();
  const history=p.locator('[data-history]'),item=history.locator('details').filter({hasText:/가상 최신 사유 0$/});
  await item.locator('summary').click();
  assert.equal(await item.evaluate(el=>el.open),true);
  await p.getByRole('button',{name:'이전 변경 이력 더 불러오기'}).click();
  const older=history.locator('details').filter({hasText:/가상 이전 사유 0$/});
  await older.waitFor();
  assert.equal(await item.evaluate(el=>el.open),true);
  await older.locator('summary').click();
  const oldScroll=await p.evaluate(()=>scrollY);
  assert.ok(oldScroll>0);
  await p.locator('[data-tab=basic]').evaluate(el=>el.click());
  await p.locator('[data-tab=history]').evaluate(el=>el.click());
  await older.waitFor();
  assert.equal(await older.evaluate(el=>el.open),true);
  assert.equal(await item.evaluate(el=>el.open),true);
  assert.ok(Math.abs(await p.evaluate(()=>scrollY)-oldScroll)<5);
  assert.equal(olderReads,1);
  await p.route(url=>url.searchParams.get('history')==='1',route=>route.fulfill({status:403,json:{error:'이력 조회 권한 없음'}}),{times:1});
  await p.locator('[data-tab=basic]').click();
  await p.locator('[data-tab=history]').click();
  await p.locator('[data-history-status]').filter({hasText:'조회할 권한을 확인해주세요.'}).waitFor();
  assert.equal(await history.locator('details').count(),0);
 });

 for(const width of [390,1440])test('archived documents display restoration access and keep both saved permissions '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff';
  await card(p);await saved(p);
  const current='가상 현재 서류.pdf',privateName='가상 관리자 보관.pdf',sharedName='가상 직원 공유 보관.pdf';
  for(const [name,employeeAccess] of [[current,false],[privateName,false],[sharedName,true]]){
   await f.post({action:'document.add',id,name,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 '+name).toString('base64'),employeeAccess});
  }
  const read=actor=>f.api('GET',null,actor,'id='+id);
  const docs=(await read(f.owner)).card.documents;
  for(const doc of docs.filter(doc=>doc.name!==current)){
   await f.post({action:'document.update',id,documentId:doc.id,employeeAccess:doc.employeeAccess,archived:true});
  }
  await p.reload();await card(p);await p.locator('[data-tab=documents]').click();
  const active=p.locator('[data-docs]'),archive=p.locator('[data-doc-archive]');
  assert.equal(await active.locator('article').count(),1);
  assert.equal(await archive.evaluate(d=>d.open),false);
  assert.equal((await read(f.staff)).card.documents.length,0);
  await p.locator('[data-file]').setInputFiles({name:'작성 중 서류.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 draft')});
  await p.locator('[data-employee-access]').check();
  await archive.locator('summary').click();
  const row=name=>archive.locator('article').filter({hasText:name});
  assert.match(await row(privateName).innerText(),/복원 후 관리자만 조회/);
  assert.match(await row(sharedName).innerText(),/복원 후 관리자·본인 조회/);
  assert.equal(await archive.locator('[data-access]').count(),0);
  await row(privateName).getByRole('button',{name:'복원',exact:true}).click();
  await active.getByText(privateName,{exact:true}).waitFor();
  assert.equal(await archive.evaluate(d=>d.open),true);
  assert.equal((await read(f.staff)).card.documents.length,0);
  await row(sharedName).getByRole('button',{name:'복원',exact:true}).click();
  await active.getByText(sharedName,{exact:true}).waitFor();
  assert.equal(await archive.count(),0);
  assert.deepEqual(Array.from((await read(f.staff)).card.documents,doc=>doc.name),[sharedName]);
  assert.equal(await p.locator('[data-file]').evaluate(input=>input.files[0]?.name),'작성 중 서류.pdf');
  assert.equal(await p.locator('[data-employee-access]').isChecked(),true);
 });

 for(const width of [390,1440])for(const completedElsewhere of [false,true])test('insurance follow-up compares only changed fields and '+(completedElsewhere?'shows the completed result ':'retains eligible inputs ')+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',eventOn='2026-10-02',completedOn='2026-10-05';
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const entry={kind:'enroll',type:'health',status:'submitted',eventOn,submittedOn:'2026-10-03',reference:'가상 기존 접수번호',evidenceId:''};
 await f.post({action:'staff.departure',id,entry});
 await p.reload();await card(p);await p.locator('[name=phone]').fill('가상 다른 작성 값');
 await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]');
 await panel.locator(':scope > summary').click();
 await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).click();
 const status=panel.getByLabel('새 처리 상태'),date=panel.getByLabel('접수 완료일');
 await status.selectOption('completed');await date.fill(completedOn);
 const updated=completedElsewhere?{...entry,status:'completed',completedOn:'2026-10-06'}:{...entry,reference:'가상 최신 접수번호'};
 await f.post({action:'staff.departure',id,entry:updated});
 const save=panel.getByRole('button',{name:'후속 기록 저장',exact:true});
 await save.click();
 const comparison=panel.locator('[data-followup-comparison]');
 await comparison.waitFor();
 const comparisonFields=await comparison.locator('tbody tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells,cell=>cell.textContent)));
 assert.equal((await read()).card.staffRecords.departure.length,2);
 assert.equal(await p.locator('dialog').count(),0);
 if(completedElsewhere){
  assert.deepEqual(comparisonFields,[['처리 상태','전달·신고함','완료'],['접수 완료일','미입력','2026-10-06']]);
  assert.match(await panel.locator('[data-followup-result]').innerText(),/이미 완료된 신고.*2026-10-06/);
  assert.equal(await save.count(),0);
  await panel.getByRole('button',{name:'신고 기록 목록으로',exact:true}).click();
  assert.equal(await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).count(),0);
  assert.equal((await read()).card.staffRecords.departure.length,2);
 }else{
  assert.deepEqual(comparisonFields,[['접수번호·증빙 설명','가상 기존 접수번호','가상 최신 접수번호']]);
  assert.equal(await status.inputValue(),'completed');assert.equal(await date.inputValue(),completedOn);
  await save.click();
  await panel.getByRole('cell',{name:completedOn,exact:true}).waitFor();
  const records=(await read()).card.staffRecords.departure;
  assert.equal(records.length,3);
  assert.equal(records.at(-1).completedOn,completedOn);
  assert.equal(records.at(-1).reference,'가상 최신 접수번호');
 }
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 다른 작성 값');
});

for(const width of [390,1440])test('certificate print uses the selected actual issue date and does not store an issue record '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',issuedOn='2026-10-02';
  await f.post({action:'save',id,person:{name:'가상 직원',job:'가상 업무'}});
  await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
  const certificate=p.locator('[data-staff-person=certificate]');
  await certificate.locator(':scope > summary').click();
  const date=certificate.locator('[data-staff-field=issuedOn]'),job=certificate.locator('[data-staff-field=job]');
  const original=await date.inputValue(),print=certificate.locator('[data-staff-action=certificate-print]');
  assert.notEqual(original,issuedOn);
  await p.evaluate(()=>{
   const create=document.createElement.bind(document);
   document.createElement=(tag,...args)=>{
    const element=create(tag,...args);
    if(tag==='iframe')queueMicrotask(()=>{element.contentWindow.print=()=>{
     window.printedCertificate=element.contentDocument.body.innerText;element.contentWindow.onafterprint?.();
    };});
    return element;
   };
  });
  const wageSelected=certificate.locator('[data-staff-field=salary]'),wageText=certificate.locator('[data-staff-field=salaryText]');
  const save=certificate.locator('[data-staff-action=certificate]');
  assert.equal(await print.isDisabled(),true);
  assert.equal(await wageText.isVisible(),false);
  await wageSelected.check();
  assert.equal(await wageText.isVisible(),true);
  await certificate.getByText('요청받은 임금 기재 내용을 입력해주세요.',{exact:true}).waitFor();
  assert.equal(await wageText.getAttribute('aria-invalid'),'true');
  await wageText.fill('가상 작성 중 임금');
  await wageSelected.uncheck();
  assert.equal(await wageText.isVisible(),false);
  await wageSelected.check();
  assert.equal(await wageText.inputValue(),'가상 작성 중 임금');
  await wageSelected.uncheck();
  await job.check();await date.fill('');
  await certificate.getByText('실제 발급일을 확인해주세요.',{exact:true}).waitFor();
  assert.equal(await print.isDisabled(),true);
  assert.equal(await save.isDisabled(),true);
  assert.equal(await date.getAttribute('aria-invalid'),'true');
  assert.equal(await job.isChecked(),true);
  assert.equal(await p.locator('iframe[title=사용증명서]').count(),0);
  await date.fill(issuedOn);
  await print.click();
  await p.waitForFunction(()=>!!window.printedCertificate);
  const printed=await p.evaluate(()=>window.printedCertificate);
  assert.ok(printed.includes('발급일 '+issuedOn));assert.ok(!printed.includes(original));
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
  assert.equal(await date.inputValue(),issuedOn);
  await certificate.locator('[data-staff-action=certificate]').click();
  await certificate.locator('[data-certificate-history] summary').filter({hasText:issuedOn}).waitFor();
  const record=(await f.api('GET',null,f.owner,'id='+id)).card.staffRecords.certificates[0];
  assert.equal(record.issuedOn,issuedOn);
  assert.equal(Object.hasOwn(record.facts,'salary'),false);
  await wageSelected.check();
  assert.equal(await wageText.inputValue(),'가상 작성 중 임금');
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);
 });

 for(const width of [390,1440])test('certificate receipt opens just the saved issue and offers printing separately after a list retry '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',issuedOn='2026-10-02';
  const read=()=>f.api('GET',null,f.owner,'id='+id);
  await f.post({action:'save',id,person:{name:'가상 직원',job:'가상 업무',position:'가상 직책'}});
  await f.post({action:'staff.certificate',id,certificate:{fields:['position'],issuedOn}});
  const prior=(await read()).card.staffRecords.certificates[0];
  await p.reload();await card(p);
  await p.locator('[name=phone]').fill('가상 작성 중 연락처');
  await p.locator('[data-tab=hr]').click();
  const certificate=p.locator('[data-staff-person=certificate]'),history=certificate.locator('[data-certificate-history]');
  await certificate.locator(':scope > summary').click();
  await certificate.locator('[data-staff-field=job]').check();
  await certificate.locator('[data-staff-field=issuedOn]').fill(issuedOn);
  await p.evaluate(failRefresh=>{
   const create=document.createElement.bind(document),request=adapter.request;
   document.createElement=(tag,...args)=>{
    const node=create(tag,...args);
    if(tag==='iframe')queueMicrotask(()=>{node.contentWindow.print=()=>{
     window.printedSavedCertificate=node.contentDocument.body.innerText;node.contentWindow.onafterprint?.();
    };});
    return node;
   };
   adapter.request=async(url,options={})=>{
    const response=await request(url,options);
    if(failRefresh&&options.method==='POST'&&JSON.parse(options.body).action==='staff.certificate')failGet=true;
    return response;
   };
  },width===390);
  await certificate.locator('[data-staff-action=certificate]').click();
  if(width===390){
   const retry=certificate.getByRole('button',{name:'저장된 내역 다시 불러오기',exact:true});
   await retry.waitFor();
   assert.equal(await certificate.locator('[data-staff-action=certificate]').isDisabled(),true);
   assert.equal(await history.locator(':scope[open]').count(),0);
   await retry.click();
  }
  const open=certificate.locator('[data-certificate-history][open]');
  const print=open.getByRole('button',{name:'사본 인쇄·PDF',exact:true});
  await print.waitFor();
  const stored=(await read()).card.staffRecords.certificates;
  assert.equal(stored.length,2);
  assert.equal(await history.count(),2);
  assert.equal(await open.count(),1);
  assert.equal(await open.getAttribute('data-certificate-history'),stored[1].id);
  assert.notEqual(stored[1].id,prior.id);
  assert.equal(await print.evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.evaluate(()=>!!window.printedSavedCertificate),false);
  await print.click();
  await p.waitForFunction(()=>!!window.printedSavedCertificate);
  const printed=await p.evaluate(()=>window.printedSavedCertificate);
  assert.ok(printed.includes(issuedOn)&&printed.includes('가상 업무'));
  assert.doesNotMatch(printed,/가상 직책/);
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),1);
  assert.deepEqual((await read()).card.staffRecords.certificates,stored);
  await p.locator('[data-tab=basic]').click();
  assert.equal(await p.locator('[name=phone]').inputValue(),'가상 작성 중 연락처');
 });

 for(const width of [390,1440])test('certificate history prints a copy of the issued values without changing drafts or access '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',date='2026-10-02';
  await card(p);await saved(p);
  const read=()=>f.api('GET',null,f.owner,'id='+id);
  const originalName='가상 발급 당시 이름',job='가상 발급 당시 업무 <접수>',salary='발급 당시 가상 임금';
  await f.post({action:'save',id,person:{...(await read()).card,name:originalName,job,position:'표시하지 않을 가상 직책'}});
  await f.post({action:'staff.certificate',id,certificate:{fields:['job','salary'],salary,issuedOn:date}});
  await f.post({action:'save',id,person:{...(await read()).card,name:'가상 현재 이름',job:'가상 현재 업무'}});
  const stored=await read();
  assert.equal((await f.api('GET',null,f.staff,'id='+id)).card.staffRecords,undefined);
  await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
  const certificate=p.locator('[data-staff-person=certificate]');
  await certificate.locator(':scope > summary').click();
  const history=certificate.locator('[data-certificate-history]');
  assert.equal(await history.evaluate(el=>el.open),false);
  assert.equal(await history.locator('summary').innerText(),date+' · 업무 · 임금');
  await history.locator('summary').click();
  assert.deepEqual(await history.locator('tbody tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells,cell=>cell.textContent))),[
   ['성명',originalName],['업무',job],['임금',salary]
  ]);
  assert.equal(await history.getByText('가상 현재 업무',{exact:true}).count(),0);
  const jobSelection=certificate.locator('[data-staff-field=job]');
  const salaryDraft=certificate.locator('[data-staff-field=salaryText]');
  assert.equal(await jobSelection.isChecked(),false);
  await certificate.locator('[data-staff-field=salary]').check();
  await salaryDraft.fill('가상 작성 중 임금');
  await certificate.locator('[data-staff-field=salary]').uncheck();
  const writes=await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length);
  await p.evaluate(()=>{
   const create=document.createElement.bind(document);
   document.createElement=(tag,...args)=>{
    const element=create(tag,...args);
    if(tag==='iframe')queueMicrotask(()=>{element.contentWindow.print=()=>{
     window.certificateCopy={title:element.contentDocument.title,content:element.contentDocument.body.innerText};
     element.contentWindow.onafterprint?.();
    };});
    return element;
   };
  });
  await history.getByRole('button',{name:'사본 인쇄·PDF',exact:true}).click();
  await p.waitForFunction(()=>!!window.certificateCopy);
  const copy=await p.evaluate(()=>window.certificateCopy);
  assert.equal(copy.title,'사용증명서 사본');
  for(const value of [date,originalName,job,salary])assert.ok(copy.content.includes(value));
  assert.doesNotMatch(copy.content,/가상 현재|가상 작성 중 임금|표시하지 않을 가상 직책/);
  assert.equal(await salaryDraft.inputValue(),'가상 작성 중 임금');
  assert.equal(await jobSelection.isChecked(),false);
  assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),writes);
  assert.deepEqual((await read()).card.staffRecords.certificates,stored.card.staffRecords.certificates);
 });

 for(const width of [390,1440])test('missing document source recovery refreshes the list and preserves search, drafts and saved links '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',original='가상 공통 원본.pdf',other='가상 공통 최신 문서.pdf';
  const read=()=>f.api('GET',null,f.owner,'id='+id);
  const upload=name=>f.post({action:'document.add',id,name,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 '+name).toString('base64')});
  await f.post({action:'save',id,person:{name:'가상 직원'}});
  await upload(original);
  const doc=(await read()).card.documents[0],[storedFile]=f.objects.keys();
  await f.post({action:'contract.record',id,contract:{signedOn:'2026-10-01',start:'2026-10-02',end:'',documentId:doc.id}});
  await p.reload();await card(p);
  const departure=width===390,documentTab=p.locator('[data-tab=documents]'),workTab=p.locator(departure?'[data-tab=hr]':'[data-tab=employment]');
  const pane=p.locator(departure?'[data-staff-person=departure]':'[data-staff-person=contracts]');
  const field=key=>pane.locator('[data-staff-field="'+key+'"]'),date=field(departure?'eventOn':'signedOn'),selection=field(departure?'evidenceId':'documentId'),memo=field(departure?'reference':'start');
  const input='2026-11-26',otherInput=departure?'가상 신고 메모 유지':'2026-11-27';
  const search=p.getByRole('searchbox',{name:'파일명 검색'}),preview=p.getByRole('dialog',{name:'선택 파일 미리보기'});
  const refresh=preview.getByRole('button',{name:'최신 문서 목록 열기',exact:true});
  if(departure){await documentTab.click();await search.fill('가상 공통');}
  await workTab.click();await pane.locator(':scope > summary').click();
  await date.fill(input);await memo.fill(otherInput);await selection.selectOption(doc.id);
  await upload(other);
  const before=await read();
  assert.equal(f.objects.delete(storedFile),true);
  if(departure){
   await pane.getByRole('button',{name:'선택 파일 열기',exact:true}).click();
  }else{
   await pane.getByRole('button',{name:'문서 탭 열기',exact:true}).click();
   await search.fill('가상 공통');
   await p.locator('[data-pick-preview="'+doc.id+'"]').click();
  }
  await preview.getByRole('status').getByText(/파일 원본을 찾지 못했습니다/).waitFor();
  assert.equal(await preview.getByRole('link',{name:'다운로드'}).count(),0);
  await p.route(u=>u.pathname.endsWith('/personnel')&&u.searchParams.get('id')===id&&!u.searchParams.has('document'),
   route=>route.fulfill({status:503,json:{error:'가상 문서 목록 연결 실패'}}),{times:1});
  await refresh.click();
  await preview.getByRole('status').getByText(/최신 문서 목록을 불러오지 못했습니다/).waitFor();
  await refresh.click();
  await preview.waitFor({state:'detached'});
  assert.equal(await documentTab.getAttribute('aria-pressed'),'true');
  assert.equal(await search.inputValue(),'가상 공통');
  await p.locator('[data-docs]').getByText(other,{exact:true}).waitFor();
  await p.getByRole('button',{name:departure?'작성 화면으로 돌아가기':'계약 이력으로 돌아가기',exact:true}).click();
  assert.equal(await date.inputValue(),input);
  assert.equal(await memo.inputValue(),otherInput);
  assert.equal(await selection.inputValue(),doc.id);
  if(!departure){
   await pane.getByRole('button',{name:'계약서 다운로드',exact:true}).click();
   await preview.getByRole('status').getByText(/파일 원본을 찾지 못했습니다/).waitFor();
   await refresh.click();
   await p.getByRole('button',{name:'작성 화면으로 돌아가기',exact:true}).click();
   assert.equal(await date.inputValue(),input);
   assert.equal(await selection.inputValue(),doc.id);
  }
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
  const after=await read();
  assert.deepEqual(after.card.staffRecords,before.card.staffRecords);
  assert.deepEqual(after.card.documents,before.card.documents);
 });

 for(const width of [390,1440])test('contract history previews and downloads the linked file even when documents share a name '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',name='가상 계약서.pdf';
  const read=()=>f.api('GET',null,f.owner,'id='+id);
  const original=Buffer.from('%PDF-1.4 synthetic signed contract');
  const other=Buffer.from('%PDF-1.4 synthetic same-name file');
  const upload=buffer=>f.post({action:'document.add',id,name,dataUrl:'data:application/pdf;base64,'+buffer.toString('base64')});
  await card(p);await saved(p);
  await upload(original);
  const linked=(await read()).card.documents[0];
  await upload(other);
  await f.post({action:'contract.record',id,contract:{signedOn:'2026-10-01',start:'2026-10-02',end:'',documentId:linked.id}});
  if(width===390)await f.post({action:'document.update',id,documentId:linked.id,archived:true,employeeAccess:false});
  const before=await read();
  await assert.rejects(f.api('GET',null,f.staff,'id='+id+'&document='+linked.id),e=>e.statusCode===403);
  await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
  const contracts=p.locator('[data-staff-person=contracts]');
  await contracts.locator(':scope > summary').click();
  const start=contracts.locator('[data-staff-field=start]');
  await start.fill('2026-11-01');
  const actions=contracts.locator('[data-contract-record]'),button=actions.getByRole('button',{name:'계약서 다운로드',exact:true});
  const showPreview=actions.getByRole('button',{name:'계약서 미리보기',exact:true});
  await showPreview.click();
  const preview=p.getByRole('dialog',{name:'선택 파일 미리보기'}),link=preview.getByRole('link',{name:'다운로드'});
  await preview.locator('iframe').waitFor();
  assert.equal(await link.evaluate(async el=>await (await fetch(el.href)).text()),original.toString());
  assert.equal(await preview.getByRole('button',{name:'이 문서 사용',exact:true}).count(),0);
  await preview.getByRole('button',{name:'닫기',exact:true}).click();
  assert.equal(await showPreview.evaluate(el=>el===document.activeElement),true);
  assert.equal(await start.inputValue(),'2026-11-01');
  assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
  const [download]=await Promise.all([p.waitForEvent('download'),button.click()]);
  assert.equal(download.suggestedFilename(),name);
  assert.deepEqual(fs.readFileSync(await download.path()),original);
  assert.equal(await start.inputValue(),'2026-11-01');
  assert.equal(await p.locator('[data-tab=employment]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(await read(),before);
 });

 for(const width of [390,1440])test('contract document upload returns to the editor with the uploaded document and dates '+width,async t=>{
  const f=await fixture(t,width),p=f.p,id='account:staff',name='가상 같은 이름 계약서.pdf';
  await card(p);await saved(p);
  const read=()=>f.api('GET',null,f.owner,'id='+id);
  await f.post({action:'document.add',id,name,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 existing contract').toString('base64')});
  const old=(await read()).card.documents.find(d=>d.name===name);
  await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
  const contracts=p.locator('[data-staff-person=contracts]');
  await contracts.locator('summary').click();
  const signed=contracts.locator('[data-staff-field=signedOn]'),start=contracts.locator('[data-staff-field=start]');
  await signed.fill('2026-10-01');await start.fill('2026-10-02');
  await contracts.locator('[data-staff-field=documentId]').selectOption(old.id);
  await contracts.getByRole('button',{name:'문서 탭 열기',exact:true}).click();
  const back=p.getByRole('button',{name:'계약 이력으로 돌아가기',exact:true});
  await back.waitFor();
  if(width===390)await p.evaluate(()=>failGet=true);
  await p.locator('[data-file]').setInputFiles({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 new contract file')});
  await p.locator('[data-upload]').click();
  if(width===390){
   const retry=p.getByRole('button',{name:'문서 목록 다시 불러오기'});
   await retry.waitFor();assert.equal(await back.isDisabled(),true);await retry.click();
  }
  await contracts.locator('[data-staff-field=documentId]').waitFor();
  assert.equal(await back.count(),0);
  const fresh=(await read()).card.documents.find(d=>d.id!==old.id);
  const selected=contracts.locator('[data-staff-field=documentId]');
  assert.equal(await selected.inputValue(),fresh.id);
  assert.equal(await signed.inputValue(),'2026-10-01');
  assert.equal(await start.inputValue(),'2026-10-02');
  assert.equal((await read()).card.staffRecords.contracts?.length||0,0);
  await contracts.getByRole('button',{name:'계약 이력 등록',exact:true}).click();
  await contracts.getByText('2026-10-01 체결 · 2026-10-02 ~ 종료일 미정',{exact:true}).waitFor();
  assert.equal((await read()).card.staffRecords.contracts[0].documentId,fresh.id);
 });


for(const width of [390,1440])test('document selectors distinguish same names and preview the selected file without saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',name='가상 문서.pdf';
 const pdf=Buffer.from('%PDF-1.4 synthetic contract');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4XcAAAAASUVORK5CYII=','base64');
 await card(p);await saved(p);
 for(const [mime,bytes] of [['application/pdf',pdf],['image/png',png]]){
  await f.post({action:'document.add',id,name,dataUrl:'data:'+mime+';base64,'+bytes.toString('base64')});
 }
 await f.post({action:'document.add',id,name:'다른 보험 증빙.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 other evidence').toString('base64')});
 const before=await f.api('GET',null,f.owner,'id='+id);
 const docs=before.card.documents.filter(doc=>doc.name===name);
 assert.equal(docs.length,2);
 const pdfId=docs.find(doc=>doc.bytes===pdf.length).id,pngId=docs.find(doc=>doc.bytes===png.length).id;
 await p.reload();await card(p);
 await p.locator('[data-tab=employment]').click();
 const contracts=p.locator('[data-staff-person=contracts]');
 await contracts.locator(':scope > summary').click();
 await contracts.locator('[data-staff-field=signedOn]').fill('2026-11-25');
 const contractField=contracts.locator('[data-staff-field=documentId]');
 const openContract=contracts.getByRole('button',{name:'선택 파일 열기',exact:true});
 assert.equal(await openContract.isDisabled(),true);
 const labels=await contractField.locator('option').allTextContents();
 assert.notEqual(labels[1],labels[2]);
 assert.match(labels[1],/ · \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} · \d+ B$/);
 await contractField.selectOption(pdfId);
 await p.evaluate(()=>failGet=true);
 await openContract.click();
 const preview=p.getByRole('dialog',{name:'선택 파일 미리보기'});
 await preview.getByRole('status').filter({hasText:'시험 조회 실패'}).waitFor();
 await preview.getByRole('button',{name:'다시 불러오기'}).click();
 const download=preview.getByRole('link',{name:'다운로드'});
 await download.waitFor();
 await preview.locator('iframe').waitFor();
 assert.equal(await download.evaluate(async link=>await (await fetch(link.href)).text()),pdf.toString());
 await preview.getByRole('button',{name:'닫기',exact:true}).click();
 await preview.waitFor({state:'detached'});
 assert.equal(await openContract.evaluate(el=>el===document.activeElement),true);
 assert.equal(await contractField.inputValue(),pdfId);
 const signed=contracts.locator('[data-staff-field=signedOn]');
 assert.equal(await signed.inputValue(),'2026-11-25');
 const start=contracts.locator('[data-staff-field=start]');
 await start.fill('2026-11-26');
 const openDocs=contracts.getByRole('button',{name:'문서 탭 열기',exact:true});
 await openDocs.click();
 const search=p.getByRole('searchbox',{name:'파일명 검색'}),files=p.locator('[data-docs] article');
 assert.equal(await files.count(),3);
 await search.fill('일치하지 않는 문서');
 assert.equal(await files.count(),0);
 assert.equal(await p.locator('[data-doc-query-empty]').isVisible(),true);
 await search.fill('문서.PDF');
 assert.equal(await files.count(),2);
 assert.equal(await p.locator('[data-doc-query-empty]').isVisible(),false);
 const candidate=p.locator('[data-pick-preview="'+pngId+'"]');
 await candidate.click();
 await preview.getByRole('img',{name}).waitFor();
 const movedToSearch=await search.evaluate(el=>{
  document.querySelector('[data-preview-close]').click();
  el.focus();
  return el===document.activeElement;
 });
 assert.equal(movedToSearch,true);
 await preview.waitFor({state:'detached'});
 assert.equal(await search.evaluate(el=>el===document.activeElement),true);
 assert.equal(await search.inputValue(),'문서.PDF');
 assert.equal(await files.count(),2);
 await search.clear();
 assert.equal(await files.count(),3);
 await p.locator('[data-contract-return]').click();
 assert.equal(await contractField.inputValue(),pdfId);
 assert.equal(await signed.inputValue(),'2026-11-25');
 assert.equal(await start.inputValue(),'2026-11-26');
 await openDocs.click();
 if(width===390)await p.evaluate(()=>failGet=true);
 await candidate.click();
 const use=preview.getByRole('button',{name:'이 문서 사용',exact:true});
 if(width===390){
  await preview.getByRole('status').filter({hasText:'시험 조회 실패'}).waitFor();
  assert.equal(await use.isVisible(),false);
  await preview.getByRole('button',{name:'다시 불러오기'}).click();
 }
 await preview.getByRole('img',{name}).waitFor();
 await use.click();
 await preview.waitFor({state:'detached'});
 assert.equal(await contractField.inputValue(),pngId);
 assert.equal(await contractField.evaluate(el=>el===document.activeElement),true);
 assert.equal(await signed.inputValue(),'2026-11-25');
 assert.equal(await start.inputValue(),'2026-11-26');
 await p.locator('[data-tab=hr]').click();
 const departure=p.locator('[data-staff-person=departure]');
 await departure.locator(':scope > summary').click();
 await departure.locator('[data-staff-field=reference]').fill('입력 유지');
 const evidence=departure.locator('[data-staff-field=evidenceId]');
 await evidence.selectOption(pngId);
 await departure.getByRole('button',{name:'선택 파일 열기',exact:true}).click();
 await preview.getByRole('img',{name}).waitFor();
 assert.equal(await preview.locator('[data-preview-download]').evaluate(async link=>{
  const bytes=new Uint8Array(await (await fetch(link.href)).arrayBuffer());
  return btoa(String.fromCharCode(...bytes));
 }),png.toString('base64'));
 assert.ok(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await p.keyboard.press('Escape');
 await preview.waitFor({state:'detached'});
 assert.equal(await evidence.inputValue(),pngId);
 const description=departure.locator('[data-staff-field=reference]');
 const eventOn=departure.locator('[data-staff-field=eventOn]');
 assert.equal(await description.inputValue(),'입력 유지');
 await eventOn.fill('2026-11-27');
 await departure.getByRole('button',{name:'문서 탭 열기',exact:true}).click();
 await search.fill('가상 문서');
 assert.equal(await files.count(),2);
 await p.locator('[data-pick-preview="'+pdfId+'"]').click();
 await preview.locator('iframe').waitFor();
 assert.equal(await download.evaluate(async link=>await (await fetch(link.href)).text()),pdf.toString());
 assert.equal(await search.inputValue(),'가상 문서');
 assert.equal(await files.count(),2);
 await use.click();
 await preview.waitFor({state:'detached'});
 assert.equal(await evidence.inputValue(),pdfId);
 assert.equal(await evidence.evaluate(el=>el===document.activeElement),true);
 assert.equal(await description.inputValue(),'입력 유지');
 assert.equal(await eventOn.inputValue(),'2026-11-27');
 await p.locator('[data-tab=documents]').click();
 assert.equal(await p.locator('[data-use-document]').count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
 const after=await f.api('GET',null,f.owner,'id='+id);
 assert.deepEqual(after.card.staffRecords,before.card.staffRecords);
 assert.deepEqual(after.card.documents,before.card.documents);
});


for(const width of [390,1440])test('payroll roster filters status in place and keeps the month and draft across employees '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-10',current='account:staff',other='account:vet';
 await draftForCycle(p,month);
 await p.locator('[data-extra=note]').fill('월별 급여 작성 중');
 await f.post({action:'save',id:other,person:{name:'가상 급여 확인 직원'}});
 await p.route(/\/personnel\?payrollRoster=1&month=2026-10$/,route=>route.fulfill({json:{month,items:[
    {id:current,name:'가상 첫 직원',stage:'draft',payment:null},
    {id:other,name:'가상 급여 확인 직원',stage:'finalized',payment:'unpaid',delivered:false},
    {id:'balance',name:'가상 정산 차액',stage:'draft',payment:'balance',delivered:false},
    {id:'check',name:'가상 근태 재확인',stage:'finalized',payment:'paid',delivered:true,attendanceRecheck:true},
    {id:'pay-check',name:'가상 지급 재확인',stage:'finalized',payment:'review',delivered:true},
    {id:'done',name:'가상 처리 완료',stage:'finalized',payment:'paid',delivered:true}
 ]}}));
 const panel=p.locator('[data-payroll-roster]');
 await panel.locator('summary').click();
 const filter=panel.getByRole('combobox',{name:'처리 상태'});
 const select=panel.getByRole('combobox',{name:'직원 선택'});
 await filter.waitFor();
 const values=()=>select.locator('option:not([value=""])').evaluateAll(options=>options.map(x=>x.value).sort());
 const before=await p.evaluate(()=>calls.length);
 for(const [value,expected] of [
  ['unfinished',[current,'balance']],['payment',[other,'balance']],['delivery',[other,'balance']],['recheck',['check','pay-check']],
  ['all',[current,other,'balance','check','pay-check','done']]
 ]){
  await filter.selectOption(value);
  assert.deepEqual(await values(),expected.sort());
 }
 assert.equal(await p.evaluate(()=>calls.length),before);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'월별 급여 작성 중');
 await filter.selectOption('payment');
 await select.selectOption(other);
 await p.getByRole('heading',{name:'가상 급여 확인 직원',exact:true}).waitFor();
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+month}).waitFor();
 assert.equal(await filter.inputValue(),'payment');
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 await filter.selectOption('all');
 await select.selectOption(current);
 await p.locator('[data-extra=note]').waitFor();
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'월별 급여 작성 중');
 assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.equal(await p.evaluate(start=>calls.slice(start).filter(call=>call[1]==='POST').length,before),0);
});


for(const width of [390,1440])test('onboarding contract shortcut and document upload return to the original checklist drafts '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 await p.locator('[data-tab=hr]').click();
 const joinMemo=p.locator('[data-extra="check-join.contract"]');
 const exitMemo=p.locator('[data-extra="check-exit.documents"]');
 const exitSection=p.locator('[data-checks] details').filter({has:exitMemo});
 await exitSection.locator('summary').click();
 await joinMemo.fill('가상 입사 확인 메모');await exitMemo.fill('가상 퇴사 확인 메모');
 const checked=p.locator('[data-check="join.contract"]');
 await checked.check();
 const shortcut=p.getByRole('button',{name:'계약 이력 작성 열기',exact:true});
 await shortcut.click();
 const contracts=p.locator('[data-staff-person=contracts]');
 assert.equal(await contracts.evaluate(el=>el.open),true);
 const signed=contracts.locator('[data-staff-field=signedOn]');
 assert.equal(await signed.evaluate(el=>el===document.activeElement),true);
 await signed.fill('2026-11-25');
 await contracts.locator('[data-staff-field=start]').fill('2026-11-26');
 await contracts.getByRole('button',{name:'문서 탭 열기',exact:true}).click();
 await p.locator('[data-file]').setInputFiles({name:'가상 근로계약서.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 onboarding draft')});
 await p.locator('[data-upload]').click();
 const back=p.getByRole('button',{name:'입사 확인으로 돌아가기',exact:true});
 await back.waitFor();
 assert.equal(await signed.inputValue(),'2026-11-25');
 assert.match(await contracts.locator('[data-staff-field=documentId] option:checked').textContent(),/가상 근로계약서/);
 await back.click();
 assert.equal(await joinMemo.inputValue(),'가상 입사 확인 메모');
 assert.equal(await exitMemo.inputValue(),'가상 퇴사 확인 메모');
 assert.equal(await exitSection.evaluate(el=>el.open),true);
 assert.equal(await checked.isChecked(),true);
 assert.equal(await shortcut.evaluate(el=>el===document.activeElement),true);
 const record=await f.api('GET',null,f.owner,'id='+id);
 assert.equal(record.card.hrChecklist?.['join.contract'],undefined);
 assert.equal(record.card.staffRecords?.contracts?.length??0,0);
});


for(const width of [390,1440])test('checklist shortcuts return from documents training and payroll to the exact draft row '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 await p.locator('[data-tab=hr]').click();
 const task=key=>p.locator('[data-check-task="'+key+'"]');
 const draft=key=>p.locator('[data-extra="check-'+key+'"]');
 const checked=key=>p.locator('[data-check="'+key+'"]');
 const exit=p.locator('[data-checks] details').filter({has:draft('exit.documents')});
 await exit.locator('summary').click();
 const written={'exit.documents':'가상 퇴사 서류 메모','exit.handover':'가상 업무 인계 메모','join.education':'가상 교육 확인 메모','exit.settlement':'가상 정산 메모'};
 for(const [key,text] of Object.entries(written)){await draft(key).fill(text);await checked(key).check();}
 const before=await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length);
 const returnFrom=async(key,tab,name)=>{
  const action=task(key);
  await action.click();
  assert.equal(await p.locator('[data-tab='+tab+']').getAttribute('aria-pressed'),'true');
  await p.getByRole('button',{name,exact:true}).click();
  assert.equal(await p.locator('[data-tab=hr]').getAttribute('aria-pressed'),'true');
  assert.equal(await action.evaluate(el=>el===document.activeElement),true);
  for(const [key,text] of Object.entries(written)){assert.equal(await draft(key).inputValue(),text);assert.equal(await checked(key).isChecked(),true);}
 };
 await returnFrom('exit.documents','documents','퇴사 확인으로 돌아가기');
 await returnFrom('exit.handover','documents','퇴사 확인으로 돌아가기');
 await returnFrom('join.education','training','입사 확인으로 돌아가기');
 await task('exit.settlement').click();
 await p.locator('[data-pay-start]').click();
 const note=p.locator('[data-extra=note]');
 await note.fill('가상 작성 중인 월별 급여');
 await p.getByRole('button',{name:'퇴사 확인으로 돌아가기',exact:true}).click();
 assert.equal(await task('exit.settlement').evaluate(el=>el===document.activeElement),true);
 assert.equal(await draft('exit.settlement').inputValue(),written['exit.settlement']);
 await task('exit.settlement').click();
 assert.equal(await note.inputValue(),'가상 작성 중인 월별 급여');
 await p.locator('[data-tab=hr]').click();
 assert.equal(await task('exit.settlement').evaluate(el=>el===document.activeElement),true);
 assert.equal(await exit.evaluate(el=>el.open),true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),before);
 const after=await f.api('GET',null,f.owner,'id='+id);
 for(const key of Object.keys(written))assert.equal(after.card.hrChecklist?.[key],undefined);
});

for(const width of [390,1440])test('retirement period retry keeps selected scope and draft without exposing stale actions '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',first='2026-09-30',second='2026-12-01';
 await f.post({action:'save',id,person:{name:'가상 두 퇴직 기간',status:'retired'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:first});
 const finalize=async month=>{
  const data=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
  await f.post({action:'payroll.finalize',id,month,payrollRevision:data.revision,sourceToken:data.preparation.token,confirmed:true,reason:'가상 확인',
   draft:{payDate:month+'-05',employer:'가상 병원',earnings:[{name:'기본급',amount:1000000,calculation:'월액'}],deductions:[]}});
 };
 await finalize('2026-09');
 const latest=await f.api('GET',null,f.owner,'id='+id);
 await f.post({action:'employment.rehire',id,joined:'2026-11-01',previousLeft:first,profileRevision:latest.profileRevision,reason:'가상 재입사'});
 const current=await f.api('GET',null,f.owner,'id='+id);
 await remoteProfile(f,'staff',{joined:'2026-11-01',left:second},current.profileRevision);
 await finalize('2026-12');
 await p.reload();await p.locator('[data-filter]').selectOption('all');await card(p);
 await p.locator('[data-tab=hr]').click();
 const exit=p.locator('[data-staff-person=exit]'),picker=exit.locator('[data-exit-period]');
 await exit.locator('summary').click();
 await picker.waitFor();assert.equal(await picker.inputValue(),second);
 const actions=exit.locator('[data-staff-action=exit-payroll],[data-staff-action=exit-print],[data-staff-action=exit]');
 assert.equal(await actions.count(),3);
 await exit.locator('[data-staff-field=agreedDue]').fill('2026-12-14');
 await exit.locator('[data-staff-field=agreementReason]').fill('가상 합의 사유');
 let release;
 const blocked=new Promise(resolve=>{release=resolve;});
 let attempts=0;
 await p.route(/staffExitLeft=2026-09-30$/,async route=>{
  if(++attempts!==1){await route.continue();return;}
  await blocked;
  await route.fulfill({status:503,json:{error:'가상 퇴직 자료 조회 실패'}});
 });
 try{
  await picker.selectOption(first);
  await exit.getByRole('status').filter({hasText:'불러오고 있습니다'}).waitFor();
  assert.equal(await picker.inputValue(),first);
  assert.equal(await actions.count(),0);
 }finally{release();}
 await exit.getByRole('status').filter({hasText:'가상 퇴직 자료 조회 실패'}).waitFor();
 assert.equal(await picker.inputValue(),first);
 assert.equal(await actions.count(),0);
 await exit.getByRole('button',{name:'퇴직 자료 다시 불러오기',exact:true}).click();
 await exit.getByText(/2026-09 급여/).waitFor();
 assert.equal(await picker.inputValue(),first);
 assert.equal(await actions.count(),2);
 assert.equal(attempts,2);
 await picker.selectOption(second);
 await exit.getByText(/2026-12 급여/).waitFor();
 assert.equal(await actions.count(),3);
 assert.equal(await exit.locator('[data-staff-field=agreedDue]').inputValue(),'2026-12-14');
 assert.equal(await exit.locator('[data-staff-field=agreementReason]').inputValue(),'가상 합의 사유');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});



for(const width of [390,1440])test('insurance follow-up opens its archived evidence and returns with the draft after restoration '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',filename='가상 건강보험 접수증.pdf';
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await card(p);await saved(p);
 for(const copy of ['original','other'])await f.post({action:'document.add',id,name:filename,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic '+copy).toString('base64'),employeeAccess:false});
 const [doc,other]=(await read()).card.documents;
 const entry={kind:'enroll',type:'health',status:'submitted',eventOn:'2026-10-02',submittedOn:'2026-10-03',reference:'가상 접수번호',evidenceId:doc.id};
 await f.post({action:'staff.departure',id,entry});
 for(const evidence of [doc,other])await f.post({action:'document.update',id,documentId:evidence.id,employeeAccess:false,archived:true});
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]');
 await panel.locator(':scope > summary').click();
 await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).click();
 const status=panel.locator('[data-followup-status]'),date=panel.locator('[data-followup-completed]'),save=panel.getByRole('button',{name:'후속 기록 저장',exact:true});
 await status.selectOption('completed');await date.fill('2026-10-04');
 assert.equal(await save.isDisabled(),true);
 const open=panel.getByRole('button',{name:'보관 증빙 보기',exact:true});
 const archive=p.locator('[data-doc-archive]'),restore=archive.locator('[data-archive="'+doc.id+'"]');
 if(width===390){
  await open.click();
  await p.getByRole('button',{name:'후속 기록으로 돌아가기',exact:true}).click();
  assert.equal(await status.inputValue(),'completed');assert.equal(await date.inputValue(),'2026-10-04');
  assert.equal(await save.isDisabled(),true);
 }
 await open.click();
 await restore.waitFor();
 assert.equal(await archive.evaluate(el=>el.open),true);
 assert.equal(await restore.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.locator('[data-use-document]').count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 if(width===1440)await p.evaluate(()=>{
  const original=adapter.request;
  adapter.request=async(path,options={})=>{
   const r=await original(path,options);
   if(options.method==='POST'&&JSON.parse(options.body).action==='document.update')failGet=true;
   return r;
  };
 });
 await restore.click();
 if(width===1440){
  await p.locator('[data-doc-retry]').waitFor();
  assert.equal(await restore.isDisabled(),true);
  await p.locator('[data-doc-retry]').click();
 }
 await status.waitFor();
 assert.equal(await status.inputValue(),'completed');
 assert.equal(await date.inputValue(),'2026-10-04');
 assert.equal(await status.evaluate(el=>el===document.activeElement),true);
 assert.equal(await save.isEnabled(),true);
 assert.match(await p.locator('[data-personnel-status]').innerText(),/증빙을 복원했습니다/);
 const fresh=(await read()).card;
 assert.equal(fresh.documents.find(x=>x.id===doc.id).archived,false);
 assert.equal(fresh.documents.find(x=>x.id===doc.id).employeeAccess,false);
 assert.equal(fresh.documents.find(x=>x.id===other.id).archived,true);
 assert.equal(fresh.staffRecords.departure.length,1);
 assert.equal(fresh.staffRecords.departure[0].evidenceId,doc.id);
 assert.equal(fresh.staffRecords.departure[0].status,'submitted');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),1);
 await save.click();
 await panel.getByRole('cell',{name:'2026-10-04',exact:true}).waitFor();
 const entries=(await read()).card.staffRecords.departure;
 assert.equal(entries.length,2);
 assert.equal(entries.find(x=>x.status==='completed').evidenceId,doc.id);
});

for(const width of [390,1440])test('insurance follow-up copies saved evidence and keeps history and other drafts '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',filename='가상 건강보험 신고 접수증.pdf';
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await card(p);await saved(p);
 await f.post({action:'document.add',id,name:filename,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic insurance').toString('base64')});
 const evidenceId=(await read()).card.documents.find(doc=>doc.name===filename).id;
 const entry={kind:'enroll',type:'health',status:'submitted',eventOn:'2026-10-02',submittedOn:'2026-10-03',reference:'가상 접수번호 4567',evidenceId};
 await f.post({action:'staff.departure',id,entry});
 const original=(await read()).card.staffRecords.departure[0];
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]'),field=name=>panel.locator('[data-staff-field="'+name+'"]');
 await panel.locator(':scope > summary').click();
 await field('type').selectOption('health');await field('reference').fill('유지할 별도 작성 내용');
 await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).click();
 const status=panel.getByLabel('새 처리 상태'),date=panel.getByLabel('접수 완료일'),save=panel.getByRole('button',{name:'후속 기록 저장',exact:true});
 assert.equal(await panel.locator('input,select,textarea').count(),2);
 assert.match(await panel.innerText(),/가상 접수번호 4567/);
 assert.equal(await panel.getByText(filename,{exact:true}).count(),1);
 assert.equal(await save.isDisabled(),true);
 await status.selectOption('completed');
 assert.equal(await save.isDisabled(),true);
 await date.fill('2026-10-02');
 assert.equal(await save.isDisabled(),true);
 await date.fill('2026-10-04');
 await panel.getByRole('button',{name:'신고 기록 목록으로'}).click();
 assert.equal(await field('reference').inputValue(),'유지할 별도 작성 내용');
 await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).click();
 assert.equal(await status.inputValue(),'completed');assert.equal(await date.inputValue(),'2026-10-04');
 await p.evaluate(()=>failPost=true);
 await save.click();
 await p.locator('[data-personnel-status]').filter({hasText:'시험 저장 실패'}).waitFor();
 assert.equal(await status.inputValue(),'completed');assert.equal(await date.inputValue(),'2026-10-04');
 assert.equal(JSON.stringify((await read()).card.staffRecords.departure),JSON.stringify([original]));
 await save.click();
 await panel.getByRole('cell',{name:'2026-10-04',exact:true}).waitFor();
 assert.equal(await field('reference').inputValue(),'유지할 별도 작성 내용');
 assert.equal(await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).count(),0);
 const completedRow=panel.locator('[data-departure-history] tbody tr').filter({hasText:'2026-10-04'});
 const evidence=field('evidenceId');
 await evidence.selectOption('');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 await completedRow.getByRole('button',{name:'증빙 열기',exact:true}).click();
 const preview=p.getByRole('dialog',{name:'선택 파일 미리보기'});
 await preview.locator('iframe').waitFor();
 const download=preview.getByRole('link',{name:'다운로드'});
 assert.equal(await download.evaluate(async link=>await (await fetch(link.href)).text()),'%PDF-1.4 synthetic insurance');
 await preview.getByRole('button',{name:'닫기',exact:true}).click();
 assert.equal(await evidence.inputValue(),'');
 assert.equal(await field('reference').inputValue(),'유지할 별도 작성 내용');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
 const stored=(await read()).card.staffRecords.departure;
 assert.equal(stored.length,2);assert.equal(JSON.stringify(stored[0]),JSON.stringify(original));
 for(const key of ['kind','type','eventOn','submittedOn','reference','evidenceId'])assert.equal(stored[1][key],entry[key]);
 assert.equal(stored[1].status,'completed');assert.equal(stored[1].completedOn,'2026-10-04');
});

for(const width of [390,1440])test('personnel directory opens the latest chosen employee while an earlier read is pending '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await p.evaluate(()=>{
  const original=adapter.request;
  window.releaseFirstCard=null;window.selectedCardReads=[];
  adapter.request=async(path,options)=>{
   if(path.startsWith('/personnel?id='))selectedCardReads.push(path);
   if(path==='/personnel?id=account%3Astaff'){
    // Even an adapter which ignores cancellation may deliver the earlier response.
    window.firstCardSignal=options.signal;
    const result=await original(path);
    await new Promise(resolve=>window.releaseFirstCard=resolve);
    return result;
   }
   return original(path,options);
  };
 });
 await p.locator('[data-person="account:staff"]').click();
 await p.waitForFunction(()=>!!window.releaseFirstCard);
 await p.locator('[data-person="account:owner"]').click();
 await p.locator('[name=name]').waitFor();
 assert.equal(await p.locator('[name=name]').inputValue(),(await f.api('GET',null,f.owner,'id=account%3Aowner')).card.name);
 await p.locator('[name=phone]').fill('가상 작성 중인 연락처');
 assert.equal(await p.evaluate(()=>firstCardSignal.aborted),true);
 await p.evaluate(async()=>{releaseFirstCard();await new Promise(requestAnimationFrame);});
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 작성 중인 연락처');
 assert.deepEqual(await p.evaluate(()=>selectedCardReads),['/personnel?id=account%3Astaff','/personnel?id=account%3Aowner']);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});
for(const width of [390,1440])test('personnel latest deadline opens its employee and field while a card read is pending '+width,async t=>{
 const f=await fixture(t,width),p=f.p,first='account:staff',last='account:vet';
 const date=new Date(Date.now()+32400000+86400000).toISOString().slice(0,10);
 await f.post({action:'save',id:first,person:{name:'가상 인사 직원',probationEnd:date}});
 await f.post({action:'save',id:last,person:{name:'가상 인사 수의사',qualifications:[{name:'가상 면허',expires:date}]}});
 await p.reload();await card(p,last);
 await p.locator('[name=phone]').fill('저장하지 않은 연락처');
 await p.locator('[data-back]').click();
 await p.locator('[data-query]').fill('가상 인사');
 await p.locator('[data-filter]').selectOption('all');
 await p.evaluate(()=>{
  const original=adapter.request;
  window.selectedCards=[];
  adapter.request=async(path,options)=>{
   if(path.startsWith('/personnel?id='))selectedCards.push(path);
   if(path==='/personnel?id=account%3Astaff'){
    window.earlierSignal=options?.signal;
    const result=await original(path);
    // Simulate a response already in flight, even after cancelling its selection.
    await new Promise(resolve=>window.releaseEarlier=resolve);
    return result;
   }
   return original(path,options);
  };
 });
 const firstControl=p.locator(width===390?'[data-person="'+first+'"]':'[data-deadline=probationEnd][data-employee="'+first+'"]');
 const lastControl=p.locator('[data-deadline=expires][data-employee="'+last+'"]');
 await firstControl.click();
 await p.waitForFunction(()=>!!window.releaseEarlier);
 await lastControl.click();
 await p.locator('[data-tab=qualifications][aria-pressed=true]').waitFor();
 const expires=p.locator('[data-field=expires]');
 assert.equal(await expires.inputValue(),date);
 assert.equal(await expires.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.evaluate(()=>earlierSignal.aborted),true);
 await p.evaluate(async()=>{releaseEarlier();await new Promise(requestAnimationFrame);});
 assert.equal(await p.locator('[data-tab=qualifications][aria-pressed=true]').count(),1);
 assert.deepEqual(await p.evaluate(()=>selectedCards),['/personnel?id=account%3Astaff','/personnel?id=account%3Avet']);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=name]').inputValue(),'가상 인사 수의사');
 assert.equal(await p.locator('[name=phone]').inputValue(),'저장하지 않은 연락처');
 await p.locator('[data-back]').click();
 await p.waitForFunction(()=>document.activeElement.matches('[data-deadline=expires][data-employee="account:vet"]'));
 assert.equal(await p.locator('[data-filter]').inputValue(),'all');
 assert.equal(await p.locator('[data-query]').inputValue(),'가상 인사');
 assert.equal(await firstControl.getAttribute('aria-disabled'),'false');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});
for(const width of [390,1440])test('personnel directory resumes each stored staff draft over fresh records '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',other='account:vet';
 const latest=async personId=>(await f.api('GET',null,f.owner,'id='+personId)).card;
 await f.post({action:'save',id,person:{name:'가상 직원 A',phone:'저장 연락처'}});
 await f.post({action:'save',id:other,person:{name:'가상 직원 B'}});
 if(width===390)await f.post({action:'document.add',id,name:'가상 계약서.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64')});
 await p.reload();await card(p,id);
 await p.locator('[name=phone]').fill('작성 중 A 연락처');
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-profile=note]').fill('작성 중 근무 메모');
 await p.locator('[data-profile-reason]').fill('작성 중 근무 사유');
 const contract=p.locator('[data-staff-person=contracts]');
 await contract.locator('summary').first().click();
 await contract.locator('[data-staff-field=signedOn]').fill('2026-12-01');
 if(width===390){
  await contract.getByRole('button',{name:'문서 탭 열기',exact:true}).click();
  await p.getByRole('searchbox',{name:'파일명 검색'}).fill('계약서');
 }
 await p.locator('[data-back]').click();
 await p.locator('[data-person="'+id+'"]').locator('..').getByText('작성 중인 내용 있음').waitFor();
 assert.equal(await p.locator('.cs-action-dialog').count(),0);
 await card(p,other);
 await p.locator('[name=phone]').fill('작성 중 B 연락처');
 await p.locator('[data-back]').click();
 await p.locator('[data-new]').click();
 await p.locator('[name=name]').fill('저장하지 않을 새 직원');
 await p.locator('[data-back]').click();
 await p.getByRole('button',{name:'입력 버리고 이동',exact:true}).click();
 await p.locator('[data-person="'+id+'"]').waitFor();
 await f.post({action:'save',id,person:{...await latest(id),job:'다른 관리자 최신 직무'}});
 await p.route(u=>u.searchParams.get('id')===id&&u.pathname.endsWith('/personnel'),route=>route.fulfill({status:503,json:{error:'시험 조회 실패'}}),{times:1});
 const row=p.locator('[data-person="'+id+'"]');
 await row.click();
 await row.getByText('다시 열기',{exact:true}).waitFor();
 await row.click();
 if(width===390){
  await p.locator('[data-tab=documents][aria-pressed=true]').waitFor();
  assert.equal(await p.getByRole('searchbox',{name:'파일명 검색'}).inputValue(),'계약서');
  await p.locator('[data-contract-return]').click();
 }
 await p.locator('[data-tab=employment][aria-pressed=true]').waitFor();
 assert.equal(await p.locator('[data-profile=note]').inputValue(),'작성 중 근무 메모');
 assert.equal(await p.locator('[data-profile-reason]').inputValue(),'작성 중 근무 사유');
 assert.equal(await contract.locator('[data-staff-field=signedOn]').inputValue(),'2026-12-01');
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 A 연락처');
 assert.equal(await p.locator('[name=job]').inputValue(),'다른 관리자 최신 직무');
 await p.locator('[data-back]').click();
 await card(p,other);
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 B 연락처');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
 assert.equal((await latest(id)).phone,'저장 연락처');
});

test('resumed personnel edits compare only the remote conflict before saving',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 const latest=async()=>(await f.api('GET',null,f.owner,'id='+id)).card;
 await f.post({action:'save',id,person:{name:'가상 직원',phone:'저장 연락처'}});
 await p.reload();await card(p);
 await p.locator('[name=phone]').fill('작성 중 연락처');
 await p.locator('[name=position]').fill('작성 중 직책');
 await p.locator('[data-back]').click();
 await f.post({action:'save',id,person:{...await latest(),phone:'최신 연락처',job:'최신 직무'}});
 await card(p);
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 연락처');
 assert.equal(await p.locator('[name=job]').inputValue(),'최신 직무');
 await p.locator('[data-save]').click();
 const compare=p.getByRole('dialog').filter({hasText:'최신 인사정보와 비교'});
 await compare.waitFor();
 assert.deepEqual(await compare.locator('[data-keep]').evaluateAll(fields=>fields.map(field=>field.dataset.keep)),['phone']);
 assert.equal((await latest()).phone,'최신 연락처');
 await compare.locator('[data-keep=phone]').uncheck();
 await compare.locator('[data-merge]').click();
 await compare.waitFor({state:'detached'});
 await saved(p);
 const result=await latest();
 assert.equal(result.phone,'최신 연락처');
 assert.equal(result.job,'최신 직무');
 assert.equal(result.position,'작성 중 직책');
});

test('a fresh personnel access denial keeps the parked draft hidden until authorized retry',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',managerNote:'가상 관리자 기록'}});
 await p.reload();await card(p);
 await p.locator('[name=managerNote]').fill('가상 미저장 관리자 메모');
 await p.locator('[data-back]').click();
 await p.route(u=>u.searchParams.get('id')===id&&u.pathname.endsWith('/personnel'),route=>route.fulfill({status:403,json:{error:'조회 권한 없음'}}),{times:1});
 const row=p.locator('[data-person="'+id+'"]');
 await row.click();
 await row.locator('..').getByText('조회 권한을 확인해주세요.').waitFor();
 assert.equal(await p.locator('[name=managerNote]').count(),0);
 assert.doesNotMatch(await p.locator('#root').innerText(),/가상 미저장 관리자 메모/);
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>document.querySelector('[data-person="account:staff"]')?.getAttribute('aria-disabled')==='false');
 await card(p);
 assert.equal(await p.locator('[name=managerNote]').inputValue(),'가상 미저장 관리자 메모');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

test('reopening a personnel draft after an access downgrade shows the fresh read-only card',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',phone:'저장 연락처',managerNote:'관리자 전용 기존 기록'}});
 await p.reload();await card(p);
 await p.locator('[name=phone]').fill('임시 연락처');
 await p.locator('[name=managerNote]').fill('관리자 전용 초안');
 await p.locator('[data-back]').click();
 const session=[...sessions.values()].find(state=>state.sqlite===f.sqlite);
 session.actor=f.staff;
 await card(p);
 assert.equal(await p.locator('[name=phone]').inputValue(),'저장 연락처');
 assert.equal(await p.locator('[name=phone]').getAttribute('readonly'),'');
 assert.equal(await p.locator('[name=managerNote],[data-tab=salary]').count(),0);
 assert.equal(await p.locator('[data-save]').isHidden(),true);
 await p.locator('[data-back]').click();
 session.actor=f.owner;
 await p.locator('[data-refresh]').click();
 await p.locator('[data-new]').waitFor();
 await card(p);
 assert.equal(await p.locator('[name=managerNote]').inputValue(),'관리자 전용 초안');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

test('a resumed work-basis draft preserves the reason and compares the changed basis before saving',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{weeklyHours:30});
 await p.reload();await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-profile=weeklyHours]').fill('35');
 await p.locator('[data-profile-reason]').fill('작성한 변경 사유');
 await p.locator('[data-back]').click();
 await remoteProfile(f,'staff',{weeklyHours:32,note:'최신 근무 메모'},1);
 await p.locator('[data-person="'+id+'"]').click();
 await p.locator('[data-tab=employment][aria-pressed=true]').waitFor();
 const reason=p.locator('[data-profile-reason]'),hours=p.locator('[data-profile=weeklyHours]');
 assert.equal(await hours.inputValue(),'35');
 assert.equal(await reason.inputValue(),'작성한 변경 사유');
 assert.equal(await p.locator('[data-profile=note]').inputValue(),'최신 근무 메모');
 await p.locator('[data-save]').click();
 const compare=p.getByRole('dialog').filter({hasText:'변경된 근무 기준 비교'});
 await compare.waitFor();
 assert.match(await compare.innerText(),/32/);
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.profile.weeklyHours,32);
 await compare.getByRole('button',{name:'충돌 항목은 작성한 기준 유지'}).click();
 await compare.waitFor({state:'detached'});
 assert.equal(await reason.inputValue(),'작성한 변경 사유');
 await p.locator('[data-save]').click();
 await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다.'}).waitFor();
 const fresh=(await f.api('GET',null,f.owner,'id='+id)).card.profile;
 assert.equal(fresh.weeklyHours,35);
 assert.equal(fresh.note,'최신 근무 메모');
});

for(const width of [390,1440])test('reference payroll keeps only the same month on a temporary failure and clears it on denial '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',editing='2026-10',reference='2026-11';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const query='id='+id+'&payroll=1&month='+reference;
 const prepared=await f.api('GET',null,f.owner,query);
 await f.post({action:'payroll.finalize',id,month:reference,payrollRevision:prepared.revision,sourceToken:prepared.preparation.token,confirmed:true,reason:'가상 검증',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'가상 기본급',amount:3100000,calculation:'가상 금액'}],deductions:[]}});
 await p.reload();await card(p);
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(editing);
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+editing}).waitFor();
 await p.locator('[data-pay-start]').click();
 const draft=p.locator('[data-extra=note]');
 await draft.fill('가상 급여 메모 유지');
 const panel=p.locator('[data-pay-reference]'),result=panel.locator('[data-pay-reference-result]'),status=panel.locator('[data-pay-reference-status]'),month=panel.locator('[data-pay-reference-month]');
 await panel.locator('summary').click();
 await status.filter({hasText:'2026-09에 저장된 급여 자료가 없습니다.'}).waitFor();
 await month.fill(reference);
 const statement=result.getByText('확정 명세서 · 1차',{exact:true});
 await statement.waitFor();
 const retry=panel.getByRole('button',{name:'다시 조회',exact:true}),match=m=>url=>url.searchParams.get('payroll')==='1'&&url.searchParams.get('month')===m;
 const fail=(m,code)=>p.route(match(m),route=>route.fulfill({status:code,json:{error:'가상 조회 오류'}}),{times:1});
 await fail(reference,503);
 await retry.click();
 await status.filter({hasText:reference+' 이전 조회 결과를 읽기 전용으로 표시합니다.'}).waitFor();
 assert.match(await result.innerText(),/3,100,000원/);
 assert.equal(await result.getByRole('button').count(),0);
 await retry.click();
 await status.getByText(reference+' 저장 자료',{exact:true}).waitFor();
 await fail('2026-12',503);
 await month.fill('2026-12');
 await status.getByText('급여 자료를 불러오지 못했습니다. 다시 조회해주세요.',{exact:true}).waitFor();
 assert.equal(await result.innerText(),'');
 await month.fill(reference);await statement.waitFor();
 await fail(reference,403);
 await retry.click();
 await status.getByText('급여 자료를 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await result.innerText(),'');
 await month.fill('2026-12');await status.getByText('2026-12에 저장된 급여 자료가 없습니다.',{exact:true}).waitFor();
 await fail(reference,503);
 await month.fill(reference);
 await status.getByText('급여 자료를 불러오지 못했습니다. 다시 조회해주세요.',{exact:true}).waitFor();
 assert.equal(await result.innerText(),'');
 assert.equal(await draft.inputValue(),'가상 급여 메모 유지');
 assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);
 assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const width of [390,1440])test('reference payroll automatically loads the selected month, retries and preserves the edited payroll '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',editing='2026-10',reference='2026-11';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const query='id='+id+'&payroll=1&month='+reference;
 const prepared=await f.api('GET',null,f.owner,query);
 await f.post({action:'payroll.finalize',id,month:reference,payrollRevision:prepared.revision,sourceToken:prepared.preparation.token,confirmed:true,reason:'가상 검증',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'가상 기본급',amount:3100000,calculation:'가상 금액'}],deductions:[]}});
 await p.reload();await card(p);
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(editing);
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+editing}).waitFor();
 await p.locator('[data-pay-start]').click();
 const draft=p.locator('[data-extra=note]');
 await draft.fill('작성 중인 가상 급여 메모');
 const panel=p.locator('[data-pay-reference]'),result=panel.locator('[data-pay-reference-result]'),status=panel.locator('[data-pay-reference-status]'),month=panel.locator('[data-pay-reference-month]');
 const retry=panel.getByRole('button',{name:'다시 조회',exact:true});
 const matches=u=>u.pathname.endsWith('/personnel')&&u.searchParams.get('payroll')==='1';
 await panel.locator('summary').click();
 await status.filter({hasText:'2026-09에 저장된 급여 자료가 없습니다.'}).waitFor();
 await p.route(u=>matches(u)&&u.searchParams.get('month')===reference,route=>route.fulfill({status:503,json:{error:'가상 조회 실패'}}),{times:1});
 await month.fill(reference);
 await status.filter({hasText:'다시 조회해주세요.'}).waitFor();
 assert.equal(await result.innerText(),'');
 await retry.click();
 await result.getByText('확정 명세서 · 1차',{exact:true}).waitFor();
 assert.equal(await month.inputValue(),reference);
 const matchesPrevious=url=>matches(url)&&url.searchParams.get('month')===reference;
 let releasePrevious;
 const held=new Promise(resolve=>releasePrevious=resolve);
 t.after(releasePrevious);
 await p.route(matchesPrevious,async route=>{await held;await route.fallback();},{times:1});
 const previousRequest=p.waitForRequest(request=>matchesPrevious(new URL(request.url())));
 await retry.click();
 await previousRequest;
 const next='2026-12';
 if(width===1440)await p.route(u=>matches(u)&&u.searchParams.get('month')===next,route=>route.fulfill({status:403,json:{error:'가상 조회 권한 없음'}}),{times:1});
 await month.fill(next);
 const expected=width===1440?'급여 자료를 조회할 권한이 없습니다.':next+'에 저장된 급여 자료가 없습니다.';
 await status.filter({hasText:expected}).waitFor();
 const previousResponse=p.waitForResponse(response=>matchesPrevious(new URL(response.url())));
 releasePrevious();
 await (await previousResponse).finished();
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await status.innerText(),expected);
 assert.equal(await result.innerText(),'');
 assert.equal(await retry.isHidden(),width===1440);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),editing);
 assert.equal(await draft.inputValue(),'작성 중인 가상 급여 메모');
 assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);
 assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const width of [390,1440])test('retirement confirmation displays its date and saves only real changes '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원',status:'retired',phone:'저장된 가상 연락처'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',left:'2026-11-30'});
 await p.reload();await p.locator('[data-filter]').selectOption('all');await card(p);
 await p.locator('[name=phone]').fill('작성 중인 가상 연락처');
 await p.locator('[data-tab=hr]').click();
 const exit=p.locator('[data-staff-person=exit]');
 await exit.locator(':scope > summary').click();
 const last=exit.locator('[data-exit-last-review]'),save=exit.getByRole('button',{name:'확인 기록 저장',exact:true});
 const field=name=>exit.locator('[data-staff-field='+name+']');
 await last.filter({hasText:'저장된 확인 기록 없음'}).waitFor();
 assert.equal(await save.isEnabled(),true);
 await field('checkedOn').fill('2026-12-01');
 await field('leave').check();
 await field('agreedDue').fill('2026-12-16');
 await field('agreementReason').fill('가상 합의');
 await save.click();
 await last.filter({hasText:'마지막 확인일 2026-12-01'}).waitFor();
 assert.equal(await save.isDisabled(),true);
 await field('agreementReason').fill('  가상 합의  ');
 assert.equal(await save.isDisabled(),true);
 await field('documents').check();
 assert.equal(await save.isEnabled(),true);
 await field('documents').uncheck();
 assert.equal(await save.isDisabled(),true);
 await field('documents').check();
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 가상 연락처');
 await p.locator('[data-tab=hr]').click();
 await last.filter({hasText:'마지막 확인일 2026-12-01'}).waitFor();
 assert.equal(await field('documents').isChecked(),true);
 await field('checkedOn').fill('2026-12-02');
 await save.click();
 await last.filter({hasText:'마지막 확인일 2026-12-02'}).waitFor();
 assert.equal(await save.isDisabled(),true);
 assert.equal(await field('leave').isChecked(),true);
 assert.equal(await field('documents').isChecked(),true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),2);
 const current=await f.api('GET',null,f.owner,'id='+id);
 assert.equal(current.card.phone,'저장된 가상 연락처');
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중인 가상 연락처');
});

for(const width of [390,1440])test('salary term discard returns to its source row and preserves other drafts and stored standards '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 for(const [effective,amount] of [['2026-10-01',2000000],['2026-11-01',2500000]]){
  await f.post({action:'salary.term.save',id,term:{effective,reason:'가상 급여 기준',lines:[{name:'기본급',amount,calculation:'월 정액'}]}});
 }
 const stored=(await read()).card.salaryTerms;
 const writes=await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length);
 await p.locator('[name=phone]').fill('가상 작성 중 연락처');
 await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-pay-start]').click();
 const note=p.locator('[data-extra=note]');
 await note.fill('가상 작성 중 급여 비고');
 await p.locator('[data-tab=salary]').click();
 const previous=p.locator('[data-term-row]').filter({hasText:'2026-10-01부터'}),source=p.locator('[data-term-row]').filter({hasText:'2026-11-01부터'});
 const formAmount=p.locator('[data-extra=termAmount0]'),reason=p.locator('[data-extra=reason]'),discard=p.getByRole('button',{name:'작성 취소',exact:true}),confirmation=p.locator('dialog');
 await previous.locator('[data-term-edit]').click();
 await source.locator('[data-term-copy]').click();
 assert.equal(await discard.isVisible(),false);
 await formAmount.fill('2700000');
 await reason.fill('가상 작성 중 변경 사유');
 await discard.click();
 await confirmation.getByText('작성 중인 이 급여 기준을 버릴까요?',{exact:true}).waitFor();
 await confirmation.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await formAmount.inputValue(),'2700000');
 assert.equal(await reason.inputValue(),'가상 작성 중 변경 사유');
 await discard.click();
 await confirmation.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await p.locator('[data-extra-status]').getByText('작성 중인 급여 기준을 취소했습니다.',{exact:true}).waitFor();
 assert.equal(await source.locator('[data-term-copy]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await formAmount.inputValue(),'2000000');
 assert.equal(await p.locator('[data-extra=effective]').inputValue(),'2026-10-01');
 assert.equal(await reason.inputValue(),'');

 await formAmount.fill('2100000');
 await discard.click();
 await confirmation.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 assert.equal(await previous.locator('[data-term-edit]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await formAmount.inputValue(),'');
 await reason.fill('가상 새 기준 사유');
 await discard.click();
 await confirmation.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 assert.equal(await p.locator('[data-term-new]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await reason.inputValue(),'');
 await p.locator('[data-tab=payroll]').click();
 await note.waitFor();
 assert.equal(await note.inputValue(),'가상 작성 중 급여 비고');
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 작성 중 연락처');
 assert.deepEqual((await read()).card.salaryTerms,stored);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),writes);
});

for(const width of [390,1440])test('unchanged salary term copy cancels to source while edited values are retained '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 for(const [effective,amount] of [['2026-10-01',2000000],['2026-11-01',2500000]]){
  await f.post({action:'salary.term.save',id,term:{effective,reason:'가상 기준 '+effective,lines:[{name:'기본급',amount,calculation:'월 정액'}]}});
 }
 await p.locator('[data-tab=salary]').click();await p.locator('[data-extra-reload]').click();
 const previous=p.locator('[data-term-row]').filter({hasText:'2026-10-01부터'});
 const source=p.locator('[data-term-row]').filter({hasText:'2026-11-01부터'});
 const amount=p.locator('[data-extra=termAmount0]'),reason=p.locator('[data-extra=reason]');
 const cancel=p.locator('[data-term-copy-cancel]');
 await previous.locator('[data-term-edit]').click();
 assert.equal(await amount.inputValue(),'2000000');
 const writes=await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length);
 await source.locator('[data-term-copy]').click();
 await cancel.waitFor();
 assert.equal(await amount.inputValue(),'2500000');
 assert.equal(await p.locator('[data-term-save]').isDisabled(),true);
 await cancel.click();
 assert.equal(await source.locator('[data-term-copy]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await amount.inputValue(),'2000000');
 assert.equal(await p.locator('[data-extra=effective]').inputValue(),'2026-10-01');
 assert.equal(await cancel.isVisible(),false);
 await source.locator('[data-term-copy]').click();
 await amount.fill('2700000');await reason.fill('직접 작성한 가상 변경 사유');
 assert.equal(await cancel.isVisible(),false);
 await previous.locator('[data-term-copy]').click();
 assert.equal(await amount.inputValue(),'2700000');
 assert.equal(await reason.inputValue(),'직접 작성한 가상 변경 사유');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),writes);
 const stored=(await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms;
 assert.deepEqual(Array.from(stored,term=>term.lines[0].amount).sort(),[2000000,2500000]);
});

for(const width of [390,1440])test('saved salary calculation details open inline without changing the current draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await card(p);await saved(p);
 const term={effective:'2026-01-01',reason:'가상 최초 기준',lines:[
  {name:'기본급',amount:3100000,calculation:'가상 월 고정 산출 근거'},
  {name:'식대',amount:200000,calculation:'가상 기준 <월 정액>'}
 ]};
 await f.post({action:'salary.term.save',id,term});
 await p.locator('[data-tab=salary]').click();await p.locator('[data-extra-reload]').click();
 const details=p.locator('[data-term-list] [data-term-calculations]'),toggle=details.getByText('산출 근거 보기',{exact:true});
 await toggle.waitFor();
 const amount=p.locator('[data-extra=termAmount0]'),reason=p.locator('[data-extra=reason]'),evidence=details.getByText('가상 월 고정 산출 근거',{exact:true});
 await amount.fill('3200000');await reason.fill('작성 중인 가상 변경 사유');
 assert.equal(await evidence.isVisible(),false);
 const requests=await p.evaluate(()=>calls.length);
 await toggle.focus();await toggle.press('Enter');
 await evidence.waitFor();
 assert.equal(await details.getByText('가상 기준 <월 정액>',{exact:true}).isVisible(),true);
 assert.equal(await amount.inputValue(),'3200000');
 assert.equal(await reason.inputValue(),'작성 중인 가상 변경 사유');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await toggle.press('Enter');
 assert.equal(await evidence.isVisible(),false);
 assert.equal(await p.evaluate(()=>calls.length),requests);
 assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.salaryTerms[0].lines[0].amount,3100000);
});

for(const width of [390,1440])test('payroll preparation opens the employee date and restores the open list and unsaved amounts '+width,async t=>{
 const f=await fixture(t,width,'owner',true),p=f.p,id='account:staff',month='2026-11',date='2026-11-20',query='id='+id+'&payroll=1&month='+month;
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const attend=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}),f.env,f.owner);
 await attend({action:'schedule.save',date,kind:'work',revision:0,startAt:date+'T00:00:00.000Z',endAt:date+'T09:00:00.000Z',breakMinutes:60});
 await attend({action:'leave.submit',type:'sick',part:'full',reason:'가상 휴가',days:[{date,scheduleRevision:1}]});
 await p.reload();await card(p);await p.addScriptTag({url:url+'/clinic-attendance.js'});
 await p.evaluate(()=>{adapter.navigate=(name,opts)=>{if(name==='practice'&&view.prepareTab(opts.practiceTab))void view.open(opts);};});
 await p.locator('.personnel [data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(month);
 const payroll=p.locator('[data-pay-content]'),note=payroll.locator('[data-extra=note]'),amount=payroll.locator('[data-extra=earnAmount0]');
 await payroll.getByRole('heading',{name:'급여 준비 자료 · '+month,exact:true}).waitFor();
 await payroll.locator('[data-pay-start]').click();
 await amount.fill('2700000');
 await note.fill('가상 작성 중 급여 비고');
 const preparation=payroll.locator('[data-pay-prep-attendance]');
 await preparation.locator('summary').click();
 const link=preparation.getByRole('button',{name:date+' 병가 근태 열기',exact:true});
 await link.click();
 await p.locator('[data-day="'+date+'"][aria-pressed=true]').waitFor();
 const day=p.locator('[data-day-details]');
 await day.getByText('근무표: 병가',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('.att-ops-dialog').count(),0);
 await p.getByRole('button',{name:'월별 급여로 돌아가기',exact:true}).click();
 await p.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')===name,date+' 병가 근태 열기');
 assert.equal(await preparation.evaluate(el=>el.open),true);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.equal(await amount.inputValue(),'2700000');
 assert.equal(await note.inputValue(),'가상 작성 중 급여 비고');
 assert.equal(await payroll.locator('[data-pay-confirm]').isChecked(),false);
 assert.equal(await payroll.locator('[data-pay-finalize]').isDisabled(),true);
 assert.equal((await f.api('GET',null,f.owner,query)).draft,null);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const width of [390,1440])test('payroll preparation opens the recorded overnight work across months '+width,async t=>{
 const f=await fixture(t,width,'owner',true),p=f.p,id='account:staff',month='2026-12',date='2026-12-01',recordDate='2026-11-30';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const attend=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),userId:'staff',...body})}),f.env,f.owner);
 await attend({action:'schedule.save',date,kind:'work',revision:0,startAt:recordDate+'T20:00:00.000Z',endAt:date+'T03:00:00.000Z',breakMinutes:0});
 await attend({action:'leave.submit',type:'annual',part:'full',days:[{date,scheduleRevision:1}]});
 await attend({action:'record.save',date:recordDate,inAt:recordDate+'T12:00:00.000Z',outAt:recordDate+'T22:00:00.000Z',breakMinutes:0,note:'가상 월경계 출퇴근 기록',reason:'누락 보완',revision:0});
 await p.reload();await card(p);await p.addScriptTag({url:url+'/clinic-attendance.js'});
 await p.evaluate(()=>{adapter.navigate=(name,opts)=>{if(name==='practice'&&view.prepareTab(opts.practiceTab))void view.open(opts);};});
 let failsOnce=width===390,denyAttendance=false;
 await p.route(request=>request.pathname.endsWith('/attendance')&&request.searchParams.get('month')===month&&request.searchParams.get('userId')==='staff',route=>{
  if(route.request().method()!=='GET')return route.fallback();
  if(denyAttendance)return route.fulfill({status:403,json:{error:'가상 조회 권한 오류'}});
  if(!failsOnce)return route.fallback();
  failsOnce=false;
  return route.fulfill({status:503,json:{error:'가상 연결 오류'}});
 });
 await p.locator('.personnel [data-tab=payroll]').click();
 const payroll=p.locator('[data-pay-content]'),note=payroll.locator('[data-extra=note]'),amount=payroll.locator('[data-extra=earnAmount0]');
 await payroll.getByRole('heading',{name:'급여 준비 자료 · '+month,exact:true}).waitFor();
 const preparation=payroll.locator('[data-pay-prep-attendance]');
 await preparation.locator('summary').click();
 const slot=preparation.locator('[data-pay-prep-overlap="leave_overlap|'+date+'"]');
 if(width===390){
  await slot.getByText('연결된 근태 기록을 불러오지 못했습니다.').waitFor();
  await slot.getByRole('button',{name:'근태 다시 조회',exact:true}).click();
 }
 await slot.getByText('출퇴근 기록일 '+recordDate,{exact:true}).waitFor();
 await payroll.locator('[data-pay-start]').click();
 await amount.fill('2750000');
 await note.fill('가상 작성 중 급여 비고');
 const confirmation=payroll.locator('[data-pay-pending-absence] [data-pay-prep-overlap="leave_overlap|'+date+'"]');
 await confirmation.getByText('출퇴근 기록일 '+recordDate,{exact:true}).waitFor();
 const source=width===390?slot:confirmation;
 await source.getByRole('button',{name:recordDate+' 휴가 '+date+' 출퇴근 기록 열기',exact:true}).click();
 await p.locator('[data-day="'+recordDate+'"][aria-pressed=true]').waitFor();
 await p.locator('[data-day-details]').getByText('가상 월경계 출퇴근 기록',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-11');
 denyAttendance=width===1440;
 await p.getByRole('button',{name:'월별 급여로 돌아가기',exact:true}).click();
 await p.waitForFunction(date=>document.activeElement?.dataset.payPrepOverlap==='leave_overlap|'+date,date);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.equal(await amount.inputValue(),'2750000');
 assert.equal(await note.inputValue(),'가상 작성 중 급여 비고');
 assert.equal(await preparation.evaluate(el=>el.open),true);
 assert.equal(await payroll.locator('[data-pay-finalize]').isDisabled(),true);
 if(width===1440){
  await confirmation.getByText('근태 조회 권한을 확인해주세요.').waitFor();
  assert.equal(await confirmation.getByRole('button').count(),0);
  assert.equal(await slot.getByRole('button').count(),0);
 }
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
 assert.equal((await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month)).draft,null);
});

for(const width of [390,1440])test('payroll attendance comparison opens a specific workday and returns with review reason '+width,async t=>{
 const f=await fixture(t,width,'owner',true),p=f.p,id='account:staff',month='2026-11',date='2026-11-20',query='id='+id+'&payroll=1&month='+month;
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const before=await f.api('GET',null,f.owner,query);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:before.revision,sourceToken:before.preparation.token,confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:'2026-11-25',earnings:[{name:'기본급',amount:2400000,calculation:'가상 기준'}],deductions:[]}});
 const finalized=await f.api('GET',null,f.owner,query);
 await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance',{method:'POST',body:JSON.stringify({action:'record.save',requestKey:'ui-synthetic-attendance-day-review',userId:f.staff.user_id,date,revision:0,inAt:date+'T00:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:60,reason:'가상 근태 보완'})}),f.env,f.owner);
 await p.reload();await card(p);await p.addScriptTag({url:url+'/clinic-attendance.js'});
 await p.evaluate(()=>{adapter.navigate=(name,opts)=>{if(name==='practice'&&view.prepareTab(opts.practiceTab))void view.open(opts);};});
 await p.locator('[name=phone]').fill('작성 중 가상 연락처');
 await p.locator('.personnel [data-tab=payroll]').click();await p.locator('[data-extra=month]').fill(month);
 const comparison=p.locator('[data-pay-attendance-review]'),row=comparison.locator('[data-pay-day-change]').filter({hasText:date});
 await row.waitFor();
 const reason=comparison.locator('[data-extra=attendanceReviewReason]');
 await reason.fill('작성 중 가상 급여 재확인 사유');
 await row.getByRole('button',{name:date+' 출퇴근 근태 열기',exact:true}).click();
 await p.locator('[data-day="'+date+'"][aria-pressed=true]').waitFor();
 await p.locator('[data-day-details]').getByText(/퇴근 2026-11-20 18:00/).waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('.att-ops-dialog').count(),0);
 await p.getByRole('button',{name:'월별 급여로 돌아가기',exact:true}).click();
 await p.waitForFunction(()=>document.activeElement===document.querySelector('[data-pay-attendance-review] > summary'));
 assert.equal(await comparison.evaluate(el=>el.open),true);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.equal(await reason.inputValue(),'작성 중 가상 급여 재확인 사유');
 assert.equal(await comparison.locator('[data-pay-attendance-ack]').isEnabled(),true);
 const result=await f.api('GET',null,f.owner,query);
 assert.deepEqual(result.versions,finalized.versions);
 assert.equal(result.attendanceReview.required,true);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
 await p.locator('.personnel [data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'작성 중 가상 연락처');
});

for(const width of [390,1440])test('saved work basis lookup retries in place without writing again and retains later edits '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',date='2027-01-06';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:20,weeklyHoliday:0});
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const effective=p.locator('[data-profile-effective]'),hours=p.locator('[data-profile=weeklyHours]'),reason=p.locator('[data-profile-reason]');
 await effective.fill(date);await hours.fill('40');await reason.fill('가상 근무 기준 최초 저장');
 await p.evaluate(()=>{const original=adapter.request;let failures=0;adapter.request=async(path,o={})=>{
  if(failures&&path==='/personnel?id=account%3Astaff'&&o.method!=='POST'){failures--;throw Error('가상 저장 후 조회 실패');}
  const result=await original(path,o);
  if(path==='/attendance'&&o.method==='POST'&&JSON.parse(o.body).action==='profile.save')failures=2;
  return result;
 };});
 await p.locator('[data-save]').click();
 const retry=p.getByRole('button',{name:'최신 근무 기준 다시 불러오기',exact:true});
 await retry.waitFor();
 await hours.fill('42');await reason.fill('이어서 작성 중인 가상 사유');
 await retry.click();
 await p.waitForFunction(()=>!document.querySelector('[data-work-profile-retry]').disabled);
 assert.equal(await hours.inputValue(),'42');assert.equal(await reason.inputValue(),'이어서 작성 중인 가상 사유');
 const remoteHours=width===1440?44:40;
 if(width===1440){
  const latest=await f.api('GET',null,f.owner,'id='+id);
  await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:remoteHours,weeklyHoliday:0,effectiveOn:date},latest.profileRevision);
 }
 await retry.click();await p.getByText('최신 근무 기준을 불러왔습니다. 작성 내용은 유지됩니다.',{exact:true}).waitFor();
 assert.equal(await retry.count(),0);
 assert.equal(await effective.inputValue(),date);assert.equal(await hours.inputValue(),'42');
 assert.equal(await reason.inputValue(),'이어서 작성 중인 가상 사유');
 await p.getByText('적용일별 근무 기준',{exact:true}).click();
 await p.getByText(date+' · 주 '+remoteHours+'시간 · 주휴일 일',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(([path,method])=>path==='/attendance'&&method==='POST').length),1);
 const persisted=(await f.api('GET',null,f.owner,'id='+id)).card.profile.workTerms.find(item=>item.effectiveOn===date);
 assert.equal(persisted.weeklyHours,remoteHours);
 if(width===1440){
  await p.locator('[data-save]').click();
  await p.getByRole('heading',{name:'변경된 근무 기준 비교',exact:true}).waitFor();
  assert.equal(await hours.inputValue(),'42');
  assert.equal(await reason.inputValue(),'이어서 작성 중인 가상 사유');
  assert.equal((await f.api('GET',null,f.owner,'id='+id)).card.profile.workTerms.find(item=>item.effectiveOn===date).weeklyHours,remoteHours);
 }
});

for(const width of [390,1440])test('contract document picker preserves its search separately from the document tab '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 for(const name of ['가상 예방 교육.pdf','2027 서명한 근로계약서.pdf']){
  await f.post({action:'document.add',id,name,dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 '+name).toString('base64')});
 }
 const before=await f.api('GET',null,f.owner,'id='+id),chosen=before.card.documents.find(d=>d.name.startsWith('2027'));
 await card(p);await p.locator('[data-tab=employment]').click();
 const contracts=p.locator('[data-staff-person=contracts]'),open=contracts.getByRole('button',{name:'문서 탭 열기',exact:true});
 await contracts.locator(':scope > summary').click();
 const signed=contracts.locator('[data-staff-field=signedOn]'),start=contracts.locator('[data-staff-field=start]'),documentField=contracts.locator('[data-staff-field=documentId]');
 await signed.fill('2026-11-25');await start.fill('2027-01-01');await documentField.selectOption(chosen.id);
 await open.click();const search=p.getByRole('searchbox',{name:'파일명 검색'});
 await search.fill('2027');assert.equal(await p.locator('[data-docs] article:visible').count(),1);
 await p.getByRole('button',{name:'계약 이력으로 돌아가기',exact:true}).click();
 assert.equal(await signed.inputValue(),'2026-11-25');assert.equal(await start.inputValue(),'2027-01-01');
 assert.equal(await documentField.inputValue(),chosen.id);
 await open.click();
 const actual={query:await search.inputValue(),visible:await p.locator('[data-docs] article:visible').count()};
 const after=await f.api('GET',null,f.owner,'id='+id);
 assert.deepEqual(after.card.staffRecords,before.card.staffRecords);
 assert.deepEqual(actual,{query:'2027',visible:1});
 await p.getByRole('button',{name:'계약 이력으로 돌아가기',exact:true}).click();
 await p.locator('[data-tab=documents]').click();
 assert.equal(await search.inputValue(),'');
 assert.equal(await p.locator('[data-docs] article:visible').count(),2);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

for(const width of [390,1440])test('contract register validates missing fields and dates before saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await f.post({action:'document.add',id,name:'서명한 가상 계약서.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64')});
 const document=(await read()).card.documents[0];
 await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const field=name=>panel.locator('[data-staff-field="'+name+'"]'),status=panel.locator('[data-contract-validation]');
 const register=panel.getByRole('button',{name:'계약 이력 등록',exact:true});
 assert.equal(await register.isDisabled(),true);
 assert.match(await status.innerText(),/체결일.*적용 시작일.*계약서/);
 await field('signedOn').fill('2026-11-25');await field('start').fill('2027-01-01');
 assert.equal(await register.isDisabled(),true);
 assert.match(await status.innerText(),/계약서/);
 await register.dispatchEvent('click');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 await field('documentId').selectOption(document.id);
 await field('end').fill('2026-12-31');
 assert.equal(await register.isDisabled(),true);
 assert.match(await status.innerText(),/종료일.*시작일/);
 await field('end').fill('');
 assert.equal(await register.isEnabled(),true);
 await register.click();
 await panel.locator('[data-contract-record]').getByText(/2027-01-01 ~ 종료일 미정/).waitFor();
 const contracts=(await read()).card.staffRecords.contracts;
 assert.equal(contracts.length,1);
 assert.equal(contracts[0].signedOn,'2026-11-25');
 assert.equal(contracts[0].start,'2027-01-01');
 assert.equal(contracts[0].end,'');
 assert.equal(contracts[0].documentId,document.id);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),1);
});

for(const width of [390,1440])test('payroll term edit and copy move focus to the loaded editor '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 for(const effective of ['2026-01-01','2026-02-01','2026-03-01','2026-04-01']){
  await f.post({action:'salary.term.save',id,term:{effective,reason:'가상 급여 기준',lines:[{name:'기본급',amount:2400000,calculation:'월 고정액'}]}});
 }
 const read=()=>f.api('GET',null,f.owner,'id='+id),before=await read();
 await card(p);await p.locator('[data-tab=salary]').click();
 const effective=p.locator('[data-extra=effective]'),list=p.locator('[data-term-list]');
 await p.locator('[data-tab=basic]').click();
 await p.locator('[name=phone]').fill('가상 작성 중인 연락처');
 await p.locator('[data-tab=salary]').click();
 for(const action of ['edit','copy']){
  await list.locator('[data-term-'+action+']').last().press('Enter');
  assert.equal(await p.locator('[data-extra=termAmount0]').inputValue(),'2400000');
  assert.equal(await effective.evaluate(el=>el===document.activeElement),true);
  assert.equal(await effective.evaluate(el=>el.getBoundingClientRect().top>=0&&el.getBoundingClientRect().bottom<=innerHeight),true);
 }
 assert.deepEqual((await read()).card.salaryTerms,before.card.salaryTerms);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 await p.locator('[data-extra=reason]').fill('가상 작성 중인 기준 사유');
 await list.locator('[data-term-edit]').first().click();
 assert.equal(await p.locator('[data-extra=reason]').inputValue(),'가상 작성 중인 기준 사유');
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 작성 중인 연락처');
});

for(const width of [390,1440])for(const fromPayroll of [false,true])test('wage ledger return restores all expanded employees, search, and focus in the same month '+width+' '+fromPayroll,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',name='가상 동명 직원',id='account:vet';
 for(const who of ['account:staff',id])await f.post({action:'save',id:who,person:{name}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'가상 장부 연결',draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'가상 월급',amount:3100000,calculation:'가상 기준'}],deductions:[]}});
 await p.reload();await p.locator('[data-people]').waitFor();
 const draftMonth='2026-10';
 if(fromPayroll){
  await card(p);await p.locator('[data-tab=payroll]').click();
  await p.locator('[data-pay-start]').waitFor();
  await p.locator('[data-extra=month]').fill(draftMonth);
  await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+draftMonth}).waitFor();
  await p.locator('[data-pay-start]').click();
  await p.locator('[data-extra=note]').fill('가상 작성 중인 급여 초안');
 }
 const ledger=p.locator('[data-staff-export=ledger]'),field=ledger.locator('[data-staff-field=ledgerMonth]');
 await ledger.locator('summary').click();await field.fill(month);
 const control=ledger.locator('[data-ledger-payroll="'+id+'"]');
 const detail=control.locator('xpath=ancestor::tr').locator('[data-ledger-details-toggle]');
 const otherDetail=ledger.locator('[data-ledger-payroll="account:staff"]').locator('xpath=ancestor::tr').locator('[data-ledger-details-toggle]');
 const search=ledger.locator('[data-staff-field=ledgerSearch]');
 await search.fill(id);
 await search.press('Enter');
 assert.equal(await detail.evaluate(el=>el===document.activeElement),true);
 await otherDetail.press('Enter');
 await detail.press('Enter');
 await ledger.getByText('가상 기준',{exact:true}).waitFor();
 await control.press('Enter');
 await p.locator('[data-slip-print]').waitFor();
 const back=p.getByRole('button',{name:'임금대장으로 돌아가기',exact:true});
 await back.press('Enter');
 await back.waitFor({state:'hidden'});
 await control.waitFor();
 assert.equal(await field.inputValue(),month);
 assert.equal(await detail.getAttribute('aria-expanded'),'true');
 await ledger.getByText('가상 기준',{exact:true}).waitFor();
 assert.equal(await otherDetail.getAttribute('aria-expanded'),'true');
 assert.equal(await search.inputValue(),id);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
 await p.waitForFunction(id=>document.activeElement.dataset.ledgerPayroll===id,id);
 if(fromPayroll){
  assert.equal(await p.locator('[data-extra=month]').inputValue(),draftMonth);
  assert.equal(await p.locator('[data-extra=note]').inputValue(),'가상 작성 중인 급여 초안');
 }
 await detail.press('Enter');
 await control.press('Enter');
 await p.locator('[data-slip-print]').waitFor();
 await back.press('Enter');
 await back.waitFor({state:'hidden'});
 await control.waitFor();
 assert.equal(await detail.getAttribute('aria-expanded'),'false');
 assert.equal(await otherDetail.getAttribute('aria-expanded'),'true');
 assert.equal(await ledger.getByText('가상 기준',{exact:true}).count(),0);
});

for(const width of [320,390,1440])test('wage ledger finds rows by name or employee number and downloads the same full month from the footer '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',name='가상 동명 검색 직원';
 await f.post({action:'save',id:'account:staff',person:{name,job:'진료 보조'}});
 await f.post({action:'save',id:'account:vet',person:{name,job:'수의사'}});
 await f.post({action:'save',person:{name:'가상 단독 검색 직원',job:'원무'}});
 await p.reload();
 await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator(':scope > summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);
 await panel.locator('caption strong').filter({hasText:month}).waitFor();
 const search=panel.locator('[data-staff-field=ledgerSearch]'),find=panel.locator('[data-staff-action=find]');
 const results=panel.locator('[data-ledger-find-results]'),rows=panel.locator('[data-ledger-row]');
 const count=await rows.count();
 await search.fill('가상단독검색직원');
 await search.press('Enter');
 assert.match(await p.evaluate(()=>document.activeElement.getAttribute('aria-label')),/가상 단독 검색 직원 상세 보기/);
 await search.fill(name);
 await find.click();
 assert.equal(await results.getByRole('button').count(),2);
 await results.getByRole('button',{name:/진료 보조/}).click();
 const focusedEmployee=()=>p.evaluate(()=>document.activeElement.closest('[data-ledger-employee]')?.dataset.ledgerEmployee);
 assert.equal(await focusedEmployee(),'account:staff');
 await search.fill(name);
 await search.press('Enter');
 assert.equal(await results.getByRole('button').count(),2);
 await search.fill(' ACCOUNT:VET ');
 assert.equal(await results.isVisible(),false);
 await search.press('Enter');
 assert.equal(await focusedEmployee(),'account:vet');
 await search.fill('가상 없는 직원');
 await search.press('Enter');
 await panel.getByText('일치하는 직원이 없습니다.',{exact:true}).waitFor();
 assert.equal(await rows.count(),count);
 const top=panel.locator('[data-staff-action=download]'),bottom=panel.locator('[data-staff-action=downloadMonth]');
 const [topFile]=await Promise.all([p.waitForEvent('download'),top.click()]);
 await bottom.scrollIntoViewIfNeeded();
 assert.equal(await bottom.evaluate(el=>el.getBoundingClientRect().right<=document.documentElement.clientWidth+1),true);
 const [bottomFile]=await Promise.all([p.waitForEvent('download'),bottom.click()]);
 assert.equal(bottomFile.suggestedFilename(),'사업장 임금대장-'+month+'.csv');
 assert.equal(topFile.suggestedFilename(),bottomFile.suggestedFilename());
 const content=fs.readFileSync(await bottomFile.path(),'utf8');
 assert.equal(content,fs.readFileSync(await topFile.path(),'utf8'));
 assert.match(content,/가상 단독 검색 직원/);
 assert.match(content,/가상 동명 검색 직원/);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [320,390,1440])test('wage ledger search labels a corrected name and keeps the confirmed name in outputs '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',id='account:vet';
 const oldName='가상 정정 전 이름',currentName='가상 정정 후 이름';
 await f.post({action:'save',id,person:{name:oldName,job:'수의사'}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,
  confirmed:true,reason:'가상 이름 표시 검증',draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'기본급',amount:3100000,calculation:'가상 급여 기준'}],deductions:[]}});
 await f.post({action:'save',id,person:{name:currentName,job:'수의사'}});
 await f.post({action:'save',id:'account:staff',person:{name:currentName,job:'진료 보조'}});
 await p.reload();
 await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator(':scope > summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);
 await panel.locator('caption strong').filter({hasText:month}).waitFor();
 const search=panel.locator('[data-staff-field=ledgerSearch]'),row=panel.locator('[data-ledger-employee="'+id+'"]');
 const details=row.locator('[data-ledger-details-toggle]'),note=row.locator('[data-ledger-find-name]');
 const names='현재 이름 '+currentName+' · 급여 확정 당시 이름 '+oldName;
 await search.fill(currentName);
 await search.press('Enter');
 const choices=panel.locator('[data-ledger-find-results] button');
 assert.equal(await choices.count(),2);
 assert.doesNotMatch(await choices.filter({hasText:'account:staff'}).innerText(),/급여 확정 당시 이름/);
 const renamed=choices.filter({hasText:'account:vet'});
 assert.ok((await renamed.innerText()).startsWith(names));
 await renamed.click();
 assert.equal(await details.evaluate(el=>el===document.activeElement),true);
 assert.equal(await note.innerText(),'검색 결과 · '+names);
 assert.equal(await details.getAttribute('aria-describedby'),await note.getAttribute('id'));
 assert.equal(await row.locator('strong').first().innerText(),oldName);
 await search.fill(id);
 assert.equal(await note.count(),0);
 assert.equal(await details.getAttribute('aria-describedby'),null);
 await search.press('Enter');
 assert.equal(await choices.count(),0);
 assert.equal(await details.evaluate(el=>el===document.activeElement),true);
 assert.equal(await note.innerText(),'검색 결과 · '+names);
 const [file]=await Promise.all([p.waitForEvent('download'),panel.locator('[data-staff-action=downloadMonth]').click()]);
 const csv=fs.readFileSync(await file.path(),'utf8');
 assert.ok(csv.includes('"'+month+'","'+oldName+'"'));
 assert.doesNotMatch(csv,/현재 이름|급여 확정 당시 이름/);
 await p.evaluate(id=>{
  const create=document.createElement.bind(document);
  document.createElement=(tag,...args)=>{
   const el=create(tag,...args);
   if(tag==='iframe')queueMicrotask(()=>{el.contentWindow.print=()=>{
    const employee=[...el.contentDocument.querySelectorAll('.ledger-person')].find(section=>section.textContent.includes('식별번호 '+id));
    window.printedLedgerName=employee?.querySelector('h2')?.textContent;
    el.contentWindow.dispatchEvent(new Event('afterprint'));
   };});
   return el;
  };
 },id);
 await panel.locator('[data-staff-action=print]').click();
 await p.waitForFunction(name=>window.printedLedgerName===name,oldName);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [390,1440])for(const matchingDates of [false,true])test('wage ledger distinguishes same-name employees in the summary and button labels '+width+' '+matchingDates,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',name='가상 동명 직원';
 const first='2024-02-10',second=matchingDates?first:'2025-06-20';
 for(const [userId,date] of [['staff',first],['vet',second]]){
  const id='account:'+userId;
  await f.post({action:'save',id,person:{name,job:'진료 지원'}});
  const current=await f.api('GET',null,f.owner,'id='+id);
  await remoteProfile(f,userId,{joined:date},current.profileRevision);
 }
 await p.reload();
 await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator(':scope > summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);
 const roster=await f.api('GET',null,f.owner,'wageLedger=1&month='+month);
 for(const [userId,date] of [['staff',first],['vet',second]]){
  const id='account:'+userId,number=roster.items.find(item=>item.id===id).employeeNumber;
  const distinction=matchingDates?'직원번호 '+number:'현재 입사일 '+date;
  const payroll=panel.locator('[data-ledger-payroll="'+id+'"]');
  const row=payroll.locator('xpath=ancestor::tr');
  await row.getByText(distinction,{exact:true}).waitFor();
  const detail=row.locator('[data-ledger-details-toggle]');
  assert.equal(await payroll.getAttribute('aria-label'),name+' · '+distinction+' · '+month+' 월별 급여 열기');
  assert.equal(await detail.getAttribute('aria-label'),name+' · '+distinction+' 상세 보기');
  await detail.press('Enter');
  assert.equal(await detail.getAttribute('aria-label'),name+' · '+distinction+' 상세 닫기');
  await detail.press('Enter');
 }
 assert.equal(await panel.locator('[data-ledger-distinction]').count(),2);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [390,1440])test('wage ledger same-month refresh preserves the latest expanded details and detail focus '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11';
 await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]'),monthField=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator(':scope > summary').click();
 await monthField.fill(month);
 await panel.locator('caption strong').filter({hasText:month}).waitFor();
 const csv=panel.locator('[data-staff-action=download]');
 const read=panel.locator('[data-staff-action=read]');
 const toggle=id=>panel.locator('[data-ledger-employee="account:'+id+'"] [data-ledger-details-toggle]');
 const staff=toggle('staff'),vet=toggle('vet');
 const byMonth=url=>url.pathname.endsWith('/personnel')&&url.searchParams.get('wageLedger')==='1'&&url.searchParams.get('month')===month;
 async function pauseRefresh(){
  let started,release;
  const request=new Promise(resolve=>{started=resolve;}),pending=new Promise(resolve=>{release=resolve;});
  t.after(release);
  await p.route(byMonth,async route=>{started();await pending;await route.continue();},{times:1});
  await read.press('Enter');
  await request;
  assert.equal(await csv.isDisabled(),true);
  return release;
 }
 await staff.press('Enter');
 let release=await pauseRefresh();
 assert.equal(await staff.getAttribute('aria-expanded'),'true');
 await vet.press('Enter');
 release();
 await p.waitForFunction(()=>!document.querySelector('[data-staff-export=ledger] [data-staff-action=download]').disabled);
 assert.equal(await staff.getAttribute('aria-expanded'),'true');
 assert.equal(await vet.getAttribute('aria-expanded'),'true');
 assert.equal(await vet.evaluate(el=>el===document.activeElement),true);
 release=await pauseRefresh();
 await staff.press('Enter');
 await monthField.focus();
 release();
 await p.waitForFunction(()=>!document.querySelector('[data-staff-export=ledger] [data-staff-action=download]').disabled);
 assert.equal(await staff.getAttribute('aria-expanded'),'false');
 assert.equal(await vet.getAttribute('aria-expanded'),'true');
 assert.equal(await monthField.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [320,390,1440])test('wage ledger separates current and finalized hire dates without splitting the date '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',name='가상 동명 직원';
 const staff='account:staff',vet='account:vet';
 const oldDate='2023-02-10',staffDate='2024-04-12',vetDate='2025-06-20';
 const read=id=>f.api('GET',null,f.owner,'id='+id);
 const readPay=id=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 async function setHireDate(id,date){
  const current=await read(id);
  await remoteProfile(f,id.split(':')[1],{joined:date},current.profileRevision);
 }
 async function finalize(id){
  const prep=await readPay(id);
  await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'가상 확인',
   draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'기본급',amount:2400000,calculation:'가상 산출 근거'}],deductions:[]}});
 }
 for(const id of [staff,vet])await f.post({action:'save',id,person:{name,job:'진료 지원'}});
 await setHireDate(staff,oldDate);
 await finalize(staff);
 await finalize(vet);
 await setHireDate(staff,staffDate);
 await setHireDate(vet,vetDate);
 await p.reload();
 await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]');
 await panel.locator(':scope > summary').click();
 await panel.locator('[data-staff-field=ledgerMonth]').fill(month);
 await panel.locator('caption strong').filter({hasText:month}).waitFor();
 for(const [id,date,original] of [[staff,staffDate,oldDate],[vet,vetDate,'—']]){
  const row=panel.locator('[data-ledger-employee="'+id+'"]');
  await row.getByText('현재 입사일 '+date,{exact:true}).waitFor();
  const dateValue=row.locator('[data-ledger-distinction] time');
  assert.equal(await dateValue.getAttribute('datetime'),date);
  assert.equal(await dateValue.evaluate(el=>{
   const range=document.createRange();
   range.selectNodeContents(el);
   return new Set([...range.getClientRects()].map(rect=>rect.top)).size;
  }),1);
  assert.match(await row.locator('[data-ledger-payroll]').getAttribute('aria-label'),new RegExp('현재 입사일 '+date));
  const details=row.locator('[data-ledger-details-toggle]');
  await details.press('Enter');
  const section=panel.locator('#'+await details.getAttribute('aria-controls'));
  const hireDate=section.locator('dl div').filter({has:p.getByText('확정 당시 입사일',{exact:true})});
  assert.equal(await hireDate.locator('dd').innerText(),original);
 }
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [390,1440])test('payment correction preserves independent drafts on close and confirms only when discarding '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await prepareRecordedStatement(f,p);
 await p.locator('[data-extra=paidDate]').fill('2026-10-20');
 await p.locator('[data-pay-paid]').click();
 await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();
 await p.getByText('지급·교부 이력',{exact:true}).click();
 const dateEdit=p.locator('[data-pay-date-edit="0"]'),amountEdit=p.locator('[data-pay-amount-edit="0"]');
 const date=p.locator('[data-extra=eventCorrectionDate]'),amount=p.locator('[data-extra=eventCorrectionAmount]'),reason=p.locator('[data-extra=eventCorrectionReason]');
 const close=p.locator('[data-date-close]'),discard=p.locator('[data-date-discard]');
 const before=await f.api('GET',null,f.owner,recordQuery),posts=await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length);
 await dateEdit.click();
 await date.fill('2026-10-21');await reason.fill('가상 이체 날짜 확인');
 await close.click();
 assert.equal(await p.locator('dialog').count(),0);
 assert.equal(await dateEdit.evaluate(el=>document.activeElement===el),true);
 await amountEdit.click();
 const originalAmount=await amount.inputValue();
 const changedAmount=String(Number(originalAmount)-1000);
 await amount.fill(changedAmount);await reason.fill('가상 이체 금액 확인');
 await close.click();assert.equal(await p.locator('dialog').count(),0);
 await amountEdit.click();
 assert.equal(await amount.inputValue(),changedAmount);assert.equal(await reason.inputValue(),'가상 이체 금액 확인');
 await discard.click();
 const prompt=p.locator('dialog');
 await prompt.getByText('이 지급 정정의 작성 내용을 버릴까요?',{exact:true}).waitFor();
 await prompt.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await amount.inputValue(),changedAmount);assert.equal(await reason.inputValue(),'가상 이체 금액 확인');
 await discard.click();
 await prompt.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await amount.waitFor({state:'detached'});
 await amountEdit.click();
 assert.equal(await amount.inputValue(),originalAmount);assert.equal(await reason.inputValue(),'');
 assert.equal(await discard.isVisible(),false);
 await close.click();await dateEdit.click();
 assert.equal(await date.inputValue(),'2026-10-21');assert.equal(await reason.inputValue(),'가상 이체 날짜 확인');
 assert.deepEqual((await f.api('GET',null,f.owner,recordQuery)).events,before.events);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),posts);
});

for(const width of [390,1440])test('payment correction keeps date and amount drafts separate through saves '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await prepareRecordedStatement(f,p);
 await p.locator('[data-extra=paidDate]').fill('2026-10-20');await p.locator('[data-pay-paid]').click();
 await p.getByText('지급 완료 · 2026-10-20',{exact:true}).waitFor();
 await p.getByText('지급·교부 이력',{exact:true}).click();
 const date=p.locator('[data-extra=eventCorrectionDate]'),reason=p.locator('[data-extra=eventCorrectionReason]');
 const dateEdit=p.locator('[data-pay-date-edit="0"]'),amountEdit=p.locator('[data-pay-amount-edit="0"]');
 const before=await f.api('GET',null,f.owner,recordQuery),posts=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 await dateEdit.click();await date.fill('2026-10-21');await reason.fill('가상 이체 날짜 확인');
 await amountEdit.click();await p.locator('[data-extra=eventCorrectionAmount]').fill('1000000');await reason.fill('가상 이체 금액 확인');
 await dateEdit.click();
 const actual={date:await date.inputValue(),reason:await reason.inputValue()};
 assert.deepEqual((await f.api('GET',null,f.owner,recordQuery)).events,before.events);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),posts);
 assert.deepEqual(actual,{date:'2026-10-21',reason:'가상 이체 날짜 확인'});
 await p.locator('[data-date-save]').click();
 await p.getByText('지급 완료 · 2026-10-21',{exact:true}).waitFor();
 await amountEdit.click();
 assert.equal(await p.locator('[data-extra=eventCorrectionAmount]').inputValue(),'1000000');
 assert.equal(await reason.inputValue(),'가상 이체 금액 확인');
 await p.locator('[data-amount-save]').click();
 await p.locator('[data-payment-history]').getByText(/실제 금액 정정.*가상 이체 금액 확인/).waitFor();
 const after=await f.api('GET',null,f.owner,recordQuery);
 assert.deepEqual(after.versions,before.versions);
 assert.equal(after.events.filter(x=>x.type==='payroll.paid').length,1);
 assert.equal(after.events.find(x=>x.type==='payroll.paid').date,'2026-10-21');
 assert.equal(after.events.find(x=>x.type==='payroll.paid').amount,1000000);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),posts+2);
});

for(const width of [390,1440])test('staff register retries an employee from the row and distinguishes denied access '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',name='명부 가상 직원';
 await f.post({action:'save',id,person:{name,birthDate:'1995-01-01',address:'가상 주소',job:'가상 업무',career:'가상 경력'}});
 await p.reload();await p.locator('[data-query]').fill(name);
 const report=p.locator('[data-staff-export=register]'),row=report.locator('tbody tr').filter({hasText:name});
 await report.locator('summary').click();
 const open=row.getByRole('button',{name:/기본정보 보완/});
 await open.waitFor();
 await p.evaluate(()=>{
  const request=adapter.request;let failure=503;
  window.denyRegisterRead=()=>{failure=403;};
  adapter.request=async(path,options)=>{
   if(path==='/personnel?id=account%3Astaff'&&failure){
    const status=failure;failure=0;throw Object.assign(Error('가상 인사카드 조회 오류'),{status});
   }
   return request(path,options);
  };
 });
 await open.click();
 await row.getByRole('status').getByText('인사카드를 불러오지 못했습니다.',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-card-form]').count(),0);
 await row.getByRole('button',{name:/기본정보 보완 다시 시도/}).click();
 await p.locator('[data-tab=basic][aria-pressed=true]').waitFor();
 assert.equal(await p.evaluate(()=>document.activeElement.name),'sex');
 await p.getByRole('button',{name:'근로자 명부로 돌아가기',exact:true}).click();
 assert.equal(await p.locator('[data-query]').inputValue(),name);
 await open.waitFor();await p.evaluate(()=>window.denyRegisterRead());
 await open.click();
 await row.getByRole('status').getByText('인사카드 조회 권한을 확인해주세요.',{exact:true}).waitFor();
 assert.equal(await open.getAttribute('aria-disabled'),'true');
 assert.equal(await row.getByRole('button',{name:/다시 시도/}).count(),0);
 assert.equal(await p.locator('[data-card-form]').count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});

for(const width of [390,1440])test('payroll roster can view the selected month without replacing either employee draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:vet',month='2026-10',draftMonth='2026-11';
 await f.post({action:'save',id,person:{name:'가상 급여 직원'}});
 const query='id='+id+'&payroll=1&month='+month,prep=await f.api('GET',null,f.owner,query);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'기본급',amount:3100000,calculation:'가상 기준'}],deductions:[]}});
 assert.equal((await f.api('GET',null,f.owner,query)).versions.length,1);
 await card(p,id);await p.locator('[data-tab=payroll]').click();await p.locator('[data-extra=month]').waitFor();
 await p.locator('[data-extra=month]').fill(draftMonth);
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+draftMonth}).waitFor();
 await p.locator('[data-pay-start]').click();await p.locator('[data-extra=note]').fill('가상 다른 달 초안');
 await p.locator('[data-back]').click();
 await draftForCycle(p,month);
 await p.locator('[data-extra=note]').fill('가상 현재 직원 초안');
 const before=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 const panel=p.locator('[data-payroll-roster]');
 await panel.locator('summary').click();
 await panel.locator('[data-payroll-employee]').selectOption(id);
 await panel.getByRole('button',{name:'작성 중인 '+draftMonth+' 급여 열기',exact:true}).waitFor();
 const direct=panel.getByRole('button',{name:month+' 저장본 보기',exact:true}),reference=panel.locator('[data-roster-reference]');
 await p.evaluate(()=>failGet=true);
 await direct.click();
 await reference.getByText('급여 자료를 불러오지 못했습니다. 다시 조회해주세요.',{exact:true}).waitFor();
 await panel.getByRole('button',{name:month+' 저장본 다시 조회',exact:true}).click();
 await reference.getByText('확정 명세서 · 1차',{exact:true}).waitFor();
 assert.match(await reference.innerText(),/3,100,000/);
 assert.equal(await p.locator('[data-extra=month]').inputValue(),month);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'가상 현재 직원 초안');
 const savedQuery=url=>url.searchParams.get('id')===id&&url.searchParams.get('payroll')==='1'&&url.searchParams.get('month')===month;
 await p.route(savedQuery,route=>route.fulfill({status:403,json:{error:'가상 권한 거부'}}),{times:1});
 await direct.click();
 await reference.getByText('급여 자료를 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.doesNotMatch(await reference.innerText(),/3,100,000/);
 await panel.getByRole('button',{name:'작성 중인 '+draftMonth+' 급여 열기',exact:true}).click();
 await p.getByRole('heading',{name:'가상 급여 직원',exact:true}).waitFor();
 assert.equal(await p.locator('[data-extra=month]').inputValue(),draftMonth);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'가상 다른 달 초안');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),before);
});

for(const [width,denial] of [[390,401],[1440,403]])test('denied roster refresh clears cached results and authorized retry restores filters and draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 const query=p.locator('[data-query]'),filter=p.locator('[data-filter]'),entry=p.locator('[data-person="account:staff"]');
 const staffName=await entry.locator('xpath=ancestor::tr/th').innerText();
 await query.fill(staffName);
 await filter.selectOption('all');
 await card(p);
 await saved(p);
 await p.locator('[name=phone]').fill('010-0000-9999');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 let requested=0;
 await p.route(/\/personnel$/,route=>{
  const status=[denial,503][requested++];
  return status?route.fulfill({status,json:{error:status===503?'가상 연결 오류':'가상 권한 오류'}}):route.continue();
 });
 await p.locator('[data-back]').click();
 const status=p.locator('[data-personnel-status]'),retry=p.locator('[data-retry]');
 await status.filter({hasText:'직원 명단 조회 권한을 확인해주세요.'}).waitFor();
 assert.equal(await p.locator('[data-people],[data-staff-export],[data-new]').count(),0);
 assert.equal(await p.getByText(staffName,{exact:true}).count(),0);
 assert.equal(await retry.evaluate(node=>node===document.activeElement),true);
 await retry.click();
 await status.filter({hasText:'가상 연결 오류'}).waitFor();
 assert.equal(await entry.count(),0);
 await retry.click();
 await entry.waitFor();
 assert.equal(await query.inputValue(),staffName);
 assert.equal(await filter.inputValue(),'all');
 assert.equal(requested,3);
 await entry.click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'010-0000-9999');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
});
test('a stale card response cannot reopen after a roster denial and successful retry',async t=>{
 const f=await fixture(t),p=f.p;
 const entry=p.locator('[data-person="account:staff"]'),refresh=p.locator('[data-refresh]');
 // Simulate a transport that can still deliver a response after cancellation.
 await p.evaluate(()=>{
  const original=adapter.request;
  adapter.request=(path,options)=>original(path,path==='/personnel?id=account%3Astaff'?{...options,signal:undefined}:options);
 });
 let denyRoster,releaseCard,markCardStarted;
 const rosterWait=new Promise(resolve=>denyRoster=resolve),cardWait=new Promise(resolve=>releaseCard=resolve);
 const cardStarted=new Promise(resolve=>markCardStarted=resolve);
 await p.route(/\/personnel$/,async route=>{
  await rosterWait;
  await route.fulfill({status:403,json:{error:'가상 권한 변경'}});
 },{times:1});
 await p.route(url=>url.searchParams.get('id')==='account:staff',async route=>{
  const response=await route.fetch();
  markCardStarted();
  await cardWait;
  await route.fulfill({response});
 },{times:1});
 await refresh.click();
 await entry.click();
 await cardStarted;
 try{
  denyRoster();
  await p.locator('[data-retry]').click();
  await entry.waitFor();
  const arrived=p.waitForResponse(url=>new URL(url.url()).searchParams.get('id')==='account:staff');
  releaseCard();
  await arrived;
  await p.waitForFunction(()=>document.querySelector('[data-person="account:staff"]')?.getAttribute('aria-disabled')!=='true');
  assert.equal(await p.locator('[data-card-form]').count(),0);
  await entry.click();
  await p.locator('[data-card-form]').waitFor();
 }finally{denyRoster();releaseCard();}
});

for(const width of [390,1440])test('delivery date suggestion uses the single recorded payment without saving or overwriting '+width,async t=>{
 const f=await fixture(t,width),p=f.p,actual='2026-10-21';
 await prepareRecordedStatement(f,p);
 await p.locator('[data-extra=paidDate]').fill(actual);
 await p.locator('[data-pay-paid]').click();
 await p.getByText('지급 완료 · '+actual,{exact:true}).waitFor();
 const read=()=>f.api('GET',null,f.owner,recordQuery),before=await read();
 const writes=await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length);
 const date=p.locator('[data-extra=deliveredDate]'),method=p.locator('[data-extra=deliveredMethod]'),save=p.locator('[data-pay-delivered]');
 const use=p.getByRole('button',{name:'기록된 지급일 넣기 · '+actual,exact:true});
 await use.waitFor();
 assert.equal(await date.inputValue(),'');
 await date.fill('2026-10-22');
 assert.equal(await use.count(),0);
 assert.equal(await date.inputValue(),'2026-10-22');
 await date.fill('');
 await use.click();
 assert.equal(await date.inputValue(),actual);
 assert.equal(await save.isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),writes);
 assert.deepEqual((await read()).events,before.events);
 await method.selectOption('paper');
 await p.locator('[data-tab=basic]').click();
 await p.locator('[data-tab=payroll]').click();
 await date.waitFor();
 assert.equal(await date.inputValue(),actual);
 assert.equal(await method.inputValue(),'paper');
 await save.click();
 await p.getByText('명세서 교부 완료 · '+actual+' · 종이',{exact:true}).waitFor();
 const after=await read();
 assert.deepEqual(after.versions,before.versions);
 assert.equal(after.publishedVersion,before.publishedVersion);
 assert.equal(after.events.filter(entry=>entry.type==='payroll.delivered').length,1);
});
test('delivery date suggestion stays unavailable after multiple actual transfers',async t=>{
 const f=await fixture(t),p=f.p;
 await prepareRecordedStatement(f,p);
 const before=await f.api('GET',null,f.owner,recordQuery),amount=100000;
 await payrollRecordWrite(f,'payroll.paid',{date:'2026-10-20',amount:before.versions.at(-1).net-amount});
 await p.locator('[data-tab=basic]').click();
 await p.locator('[data-tab=payroll]').click();
 await p.getByRole('button',{name:'기록된 지급일 넣기 · 2026-10-20',exact:true}).waitFor();
 await payrollRecordWrite(f,'payroll.adjusted',{date:'2026-10-22',amount,transferKind:'payment',expectedRemaining:amount,reason:'가상 나머지 이체'});
 await p.locator('[data-tab=basic]').click();
 await p.locator('[data-tab=payroll]').click();
 await p.getByText('남은 차액 0원',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-extra=deliveredDate]').inputValue(),'');
 assert.equal(await p.locator('[data-use-payment-date]').count(),0);
 assert.equal(await p.locator('[data-pay-delivered]').isDisabled(),true);
});

for(const width of [390,1440])test('contract delivery validates in its row before submitting '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 계약 확인 직원'}});
 await f.post({action:'document.add',id,name:'가상 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic file').toString('base64'),employeeAccess:false});
 const read=()=>f.api('GET',null,f.owner,'id='+id),doc=(await read()).card.documents[0];
 await f.post({action:'contract.record',id,contract:{signedOn:'2026-10-05',start:'2026-10-05',end:'2026-12-31',documentId:doc.id}});
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const newStart=panel.locator('[data-staff-field=start]');
 await newStart.fill('2027-01-01');
 const row=panel.locator('[data-contract-record]');
 await row.getByText('실제 교부 기록',{exact:true}).click();
 const date=row.locator('[data-staff-field^=delivery-]'),method=row.locator('[data-staff-field^=method-]'),save=row.getByRole('button',{name:'교부 기록 저장',exact:true});
 const notice=row.locator('[data-delivery-validation]');
 const writes=()=>p.evaluate(()=>calls.filter(([_,method])=>method==='POST').length),n=await writes();
 assert.equal(await save.isDisabled(),true);
 assert.match(await notice.innerText(),/실제 교부일을 입력/);
 await date.fill('2026-10-04');
 await method.selectOption('paper');
 assert.equal(await save.isDisabled(),true);
 assert.match(await notice.innerText(),/체결일과 같거나 이후/);
 await date.fill('2099-12-31');
 assert.equal(await save.isDisabled(),true);
 assert.match(await notice.innerText(),/오늘까지/);
 await date.fill('2026-10-05');
 await method.selectOption('');
 assert.equal(await save.isDisabled(),true);
 assert.match(await notice.innerText(),/교부 방법을 선택/);
 await method.selectOption('paper');
 assert.equal(await save.isEnabled(),true);
 assert.equal(await writes(),n);
 await save.click();
 await row.locator('[data-delivery-result]').filter({hasText:'교부 기록을 저장했습니다.'}).waitFor();
 assert.equal(await newStart.inputValue(),'2027-01-01');
 await date.fill('2026-10-05');
 await method.selectOption('paper');
 assert.equal(await save.isDisabled(),true);
 assert.match(await notice.innerText(),/교부 기록이 이미 있습니다/);
 assert.equal(await writes(),n+1);
 assert.equal((await read()).card.staffRecords.contracts[0].deliveries.length,1);
});

for(const width of [390,1440])test('insurance history filter keeps drafts and only shows the chosen operation and insurer '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 신고 기록 직원'}});
 for(const [kind,type,eventOn,reference] of [
  ['enroll','pension','2026-10-02','가상 국민연금 취득'],
  ['enroll','health','2026-10-02','가상 건강보험 취득'],
  ['withdraw','health','2026-10-20','가상 건강보험 상실']
 ]){
  await f.post({action:'staff.departure',id,entry:{kind,type,status:'submitted',eventOn,submittedOn:eventOn,reference}});
 }
 const read=()=>f.api('GET',null,f.owner,'id='+id),before=(await read()).card.staffRecords.departure;
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]');
 await panel.locator(':scope > summary').click();
 const history=panel.locator('[data-departure-history]'),rows=history.locator('tbody tr:visible');
 const filter=history.locator('[data-departure-history-filter]');
 const field=key=>panel.locator('[data-staff-field="'+key+'"]');
 assert.equal(await rows.count(),3);
 await field('type').selectOption('health');
 await field('reference').fill('가상 건강보험 취득 초안');
 await filter.check();
 assert.equal(await filter.evaluate(el=>el===document.activeElement),true);
 assert.equal(await rows.count(),1);
 assert.match(await rows.innerText(),/가상 건강보험 취득/);
 assert.equal(await field('reference').inputValue(),'가상 건강보험 취득 초안');
 await panel.getByRole('button',{name:'후속 기록 작성',exact:true}).click();
 await panel.getByText('가상 건강보험 취득',{exact:true}).waitFor();
 await panel.getByRole('button',{name:'신고 기록 목록으로',exact:true}).click();
 assert.equal(await filter.isChecked(),true);
 assert.equal(await field('reference').inputValue(),'가상 건강보험 취득 초안');
 await field('type').selectOption('pension');
 assert.match(await rows.innerText(),/가상 국민연금 취득/);
 await field('kind').selectOption('withdraw');
 await history.locator('[data-departure-history-empty]').waitFor();
 await field('type').selectOption('health');
 assert.match(await rows.innerText(),/가상 건강보험 상실/);
 await field('kind').selectOption('enroll');
 await field('type').selectOption('health');
 assert.equal(await field('reference').inputValue(),'가상 건강보험 취득 초안');
 await filter.uncheck();
 assert.equal(await rows.count(),3);
 assert.deepEqual((await read()).card.staffRecords.departure,before);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

for(const width of [390,1440])test('wage ledger keeps same-month rows read-only on temporary errors and clears them on denial '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11',name='가상 임금대장 확인 직원';
 await f.post({action:'save',id,person:{name}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,
  confirmed:true,reason:'가상 장부 확인',draft:{employer:'가상 병원',payDate:month+'-25',earnings:[{name:'기본급',amount:2400000,calculation:'월급 기준'}],deductions:[]}});
 await p.reload();await p.locator('[data-people]').waitFor();
 const panel=p.locator('[data-staff-export=ledger]'),field=panel.locator('[data-staff-field=ledgerMonth]');
 await panel.locator(':scope > summary').click();await field.fill(month);
 const rows=panel.locator('[data-staff-report] table'),csv=panel.locator('[data-staff-action=download]'),print=panel.locator('[data-staff-action=print]');
 const footer=panel.locator('[data-staff-action=downloadMonth]'),search=panel.locator('[data-staff-field=ledgerSearch]');
 const resultStatus=panel.locator('[data-staff-export-state]'),read=panel.locator('[data-staff-action=read]');
 const row=panel.locator('[data-ledger-payroll="account:staff"]');
 await rows.getByText(name,{exact:true}).waitFor();
 const details=row.locator('xpath=ancestor::tr').locator('[data-ledger-details-toggle]');
 await details.press('Enter');
 await panel.getByText('월급 기준',{exact:true}).waitFor();
 const query=url=>url.pathname.endsWith('/personnel')&&url.searchParams.get('wageLedger')==='1'&&url.searchParams.get('month')===month;
 for(const fail of [503,429]){
  await p.route(query,route=>route.fulfill({status:fail,json:{error:'가상 임금대장 연결 오류'}}),{times:1});
  await read.click();
  await resultStatus.filter({hasText:/가상 임금대장 연결 오류.*읽기 전용/}).waitFor();
  assert.equal(await field.inputValue(),month);
  assert.equal(await rows.getByText(name,{exact:true}).isVisible(),true);
  assert.equal(await csv.isDisabled(),true);
  assert.equal(await print.isDisabled(),true);
  assert.equal(await row.isDisabled(),true);
  assert.equal(await details.getAttribute('aria-expanded'),'true');
 }
 async function denyWithFocus(status,moveFocusTo){
  let started,release;
  const request=new Promise(resolve=>{started=resolve;}),pending=new Promise(resolve=>{release=resolve;});
  t.after(release);
  await p.route(query,async route=>{started();await pending;await route.fulfill({status,json:{error:'가상 권한 변경'}});},{times:1});
  await read.press('Enter');
  await request;
  await details.focus();
  if(moveFocusTo)await moveFocusTo.focus();
  release();
  await resultStatus.filter({hasText:'임금대장 조회 권한을 확인해주세요.'}).waitFor();
 }
 await denyWithFocus(403);
 assert.equal(await rows.count(),0);
 assert.equal(await csv.isDisabled(),true);
 assert.equal(await print.isDisabled(),true);
 assert.equal(await footer.isVisible(),false);
 assert.equal(await search.isDisabled(),true);
 assert.equal(await resultStatus.evaluate(el=>el===document.activeElement),true);
 await p.keyboard.press('Tab');
 assert.equal(await read.evaluate(el=>el===document.activeElement),true);
 await p.route(query,route=>route.fulfill({status:503,json:{error:'가상 임금대장 연결 오류'}}),{times:1});
 await read.click();
 await resultStatus.filter({hasText:'가상 임금대장 연결 오류'}).waitFor();
 assert.equal(await rows.count(),0);
 await read.click();
 await rows.getByText(name,{exact:true}).waitFor();
 assert.equal(await csv.isEnabled(),true);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await row.isEnabled(),true);
 assert.equal(await details.getAttribute('aria-expanded'),'false');
 assert.equal(await panel.getByText('월급 기준',{exact:true}).count(),0);
 await denyWithFocus(401,field);
 assert.equal(await rows.count(),0);
 assert.equal(await field.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
});

for(const width of [390,1440])test('initial insurance registration validates only the fields required by the current status '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 신고 입력 확인 직원'}});
 await p.reload();await card(p);await p.locator('[data-tab=hr]').click();
 const panel=p.locator('[data-staff-person=departure]');
 await panel.locator(':scope > summary').click();
 const field=key=>panel.locator('[data-staff-field="'+key+'"]');
 const check=panel.locator('[data-departure-validation]'),save=panel.getByRole('button',{name:'처리 기록 저장',exact:true});
 await field('type').selectOption('health');
 assert.equal(await save.isDisabled(),true);
 assert.match(await check.innerText(),/자격 변동일/);
 await field('eventOn').fill('2026-10-02');
 assert.equal(await save.isEnabled(),true);
 await field('status').selectOption('submitted');
 assert.equal(await save.isDisabled(),true);
 assert.match(await check.innerText(),/전달·신고일을 입력/);
 await field('submittedOn').fill('2026-10-04');
 assert.equal(await save.isEnabled(),true);
 await field('status').selectOption('completed');
 assert.equal(await save.isDisabled(),true);
 assert.match(await check.innerText(),/접수 완료일을 입력/);
 await field('completedOn').fill('2026-10-03');
 assert.equal(await save.isDisabled(),true);
 assert.match(await check.innerText(),/전달·신고일과 같거나 이후/);
 await field('completedOn').fill('2026-10-05');
 assert.equal(await save.isDisabled(),true);
 assert.match(await check.innerText(),/접수번호·증빙 설명/);
 await field('status').selectOption('notApplicable');
 assert.equal(await save.isDisabled(),true);
 assert.match(await check.innerText(),/해당 없음 사유/);
 await field('reference').fill('가상 접수 내용');
 assert.equal(await save.isEnabled(),true);
 await field('type').selectOption('pension');
 await field('reference').fill('별도 국민연금 초안');
 await field('type').selectOption('health');
 assert.equal(await field('completedOn').inputValue(),'2026-10-05');
 assert.equal(await field('reference').inputValue(),'가상 접수 내용');
 await field('status').selectOption('completed');
 assert.equal(await save.isEnabled(),true);
 const writes=()=>p.evaluate(()=>calls.filter(call=>call[1]==='POST').length);
 assert.equal(await writes(),0);
 await save.click();
 await panel.locator('[data-departure-history]').getByText('가상 접수 내용',{exact:true}).waitFor();
 await field('type').selectOption('pension');
 assert.equal(await field('reference').inputValue(),'별도 국민연금 초안');
 assert.equal(await writes(),1);
 const stored=(await f.api('GET',null,f.owner,'id='+id)).card.staffRecords.departure;
 assert.equal(stored.length,1);
 assert.equal(stored[0].status,'completed');
 assert.equal(stored[0].completedOn,'2026-10-05');
});

for(const width of [390,1440])test('matching contract opens the saved row and keeps both the form and delivery draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 계약 이력 직원'}});
 await f.post({action:'document.add',id,name:'가상 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic file').toString('base64'),employeeAccess:false});
 const read=()=>f.api('GET',null,f.owner,'id='+id),doc=(await read()).card.documents[0];
 const original={signedOn:'2026-10-05',start:'2026-10-05',end:'2026-12-31',documentId:doc.id};
 await f.post({action:'contract.record',id,contract:original});
 await f.post({action:'contract.record',id,contract:{...original,signedOn:'2026-10-06'}});
 const [first,second]=(await read()).card.staffRecords.contracts;
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const field=key=>panel.locator('[data-staff-field="'+key+'"]');
 const other=panel.locator('[data-contract-record="'+second.id+'"]');
 await other.getByText('실제 교부 기록',{exact:true}).click();
 const otherDate=other.locator('[data-staff-field^=delivery-]');
 await otherDate.fill('2026-10-09');
 for(const [key,value] of Object.entries(original)){
  if(key==='documentId')await field(key).selectOption(value);
  else await field(key).fill(value);
 }
 const save=panel.getByRole('button',{name:'계약 이력 등록',exact:true});
 const already=panel.getByRole('button',{name:'등록된 계약 보기',exact:true});
 assert.equal(await save.isDisabled(),true);
 await panel.locator('[data-contract-validation]').filter({hasText:'이미 등록된 계약입니다.'}).waitFor();
 await already.press('Enter');
 assert.equal(await panel.locator('[data-contract-record="'+first.id+'"]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await otherDate.inputValue(),'2026-10-09');
 assert.equal(await field('signedOn').inputValue(),original.signedOn);
 assert.equal(await field('documentId').inputValue(),doc.id);
 await field('end').fill('2027-01-31');
 assert.equal(await save.isEnabled(),true);
 assert.equal(await already.count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
 assert.equal((await read()).card.staffRecords.contracts.length,2);
});
test('a concurrent identical contract opens the newly saved row without discarding the form',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 중복 계약 직원'}});
 await f.post({action:'document.add',id,name:'가상 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 same concurrent file').toString('base64')});
 const read=()=>f.api('GET',null,f.owner,'id='+id),doc=(await read()).card.documents[0];
 await p.reload();await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const field=key=>panel.locator('[data-staff-field="'+key+'"]');
 const same={signedOn:'2026-10-05',start:'2026-10-06',end:'',documentId:doc.id};
 await field('signedOn').fill(same.signedOn);await field('start').fill(same.start);await field('documentId').selectOption(doc.id);
 const save=panel.getByRole('button',{name:'계약 이력 등록',exact:true});
 assert.equal(await save.isEnabled(),true);
 await f.post({action:'contract.record',id,contract:same});
 await save.click();
 const matching=panel.locator('[data-contract-record]');
 await matching.waitFor();
 assert.equal(await matching.evaluate(el=>el===document.activeElement),true);
 assert.equal(await field('documentId').inputValue(),doc.id);
 assert.equal(await field('signedOn').inputValue(),same.signedOn);
 assert.equal(await save.isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),1);
 assert.equal((await read()).card.staffRecords.contracts.length,1);
});

for(const width of [390,1440])test('planned HR maintenance compares stale rows and preserves the registration draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 const change={effective:'2099-01-15',kind:'position',value:'가상 직책'};
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await f.post({action:'hr.change.save',id,change,reason:'가상 등록'});
 const get=()=>f.api('GET',null,f.owner,'id='+id);
 const changeId=(await get()).card.hrChanges[0].id;
 await card(p);
 await p.locator('[data-tab=hr]').click();
 await p.locator('[data-hr-form] [data-extra=value]').fill('별도로 작성 중인 가상 변동');
 const row=p.locator('[data-hr-change="'+changeId+'"]');
 await row.getByRole('button',{name:'수정',exact:true}).click();
 const editor=row.locator('[data-hr-change-editor]'),save=editor.locator('[data-hr-edit-save]');
 await editor.locator('[data-extra=reason]').fill('가상 수정 사유');
 assert.equal(await save.isDisabled(),true);
 await editor.locator('[data-extra=value]').fill('변경할 가상 직책');
 await f.post({action:'hr.change.update',id,changeId,changeVersion:0,change:{...change,effective:'2099-02-01'},reason:'다른 관리자의 가상 변경'});
 await save.click();
 await editor.locator('[data-hr-edit-error]').filter({hasText:/최신.*(확인|비교)/}).waitFor();
 await editor.getByRole('button',{name:'최신 인사 변동 다시 조회'}).click();
 await editor.getByText(/최신 저장 내용.*2099-02-01/).waitFor();
 assert.equal(await editor.locator('[data-extra=reason]').inputValue(),'가상 수정 사유');
 assert.ok(await save.isDisabled());
 await editor.getByRole('button',{name:'최신 내용 확인'}).click();
 assert.equal(await editor.locator('[data-extra=effective]').inputValue(),'2099-02-01');
 assert.equal(await editor.locator('[data-extra=value]').inputValue(),'변경할 가상 직책');
 await save.click();
 await row.getByText('변경할 가상 직책',{exact:true}).waitFor();
 await row.getByRole('button',{name:'철회',exact:true}).click();
 assert.ok(await save.isDisabled());
 await editor.locator('[data-extra=reason]').fill('가상 철회 사유');
 await save.click();
 await row.getByText('철회 사유 · 가상 철회 사유',{exact:true}).waitFor();
 assert.equal(await row.locator('[data-hr-apply],[data-hr-edit],[data-hr-withdraw]').count(),0);
 assert.equal(await p.locator('[data-hr-form] [data-extra=value]').inputValue(),'별도로 작성 중인 가상 변동');
 assert.ok(!(await get()).card.hrChanges[0].appliedAt);
});

for(const width of [390,1440])test('HR change row loads only its audit and keeps the editor and authorization boundaries '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const original={effective:'2099-01-15',kind:'position',value:'가상 기존 직책'};
 await f.post({action:'hr.change.save',id,change:original,reason:'가상 첫 등록'});
 await f.post({action:'hr.change.save',id,change:{effective:'2099-02-01',kind:'job',value:'별도의 가상 직무'},reason:'가상 두 번째 등록'});
 const query='id='+id,changeId=(await f.api('GET',null,f.owner,query)).card.hrChanges[0].id;
 await f.post({action:'hr.change.update',id,changeId,changeVersion:0,change:{...original,value:'가상 최신 직책'},reason:'가상 수정 사유'});
 await card(p);
 await p.locator('[data-tab=hr]').click();
 const row=p.locator('[data-hr-change="'+changeId+'"]'),history=row.locator('[data-hr-change-history]');
 await row.getByRole('button',{name:'수정',exact:true}).click();
 const input=row.locator('[data-hr-change-editor] [data-extra=value]');
 await input.fill('작성 중 가상 직책');
 const matchHistory=url=>url.searchParams.get('history')==='1';
 const actual=await f.api('GET',null,f.owner,query+'&history=1');
 const first='2099-12-31T00:00:00.000Z|rx_personnel_audit_first',second='2099-12-30T00:00:00.000Z|rx_personnel_audit_second',last='2099-12-29T00:00:00.000Z|rx_personnel_audit_last';
 const requests=[];
 const pageHistory=route=>{
  const cursor=new URL(route.request().url()).searchParams.get('cursor');
  requests.push(cursor);
  if(!cursor){const unrelated=actual.items.find(row=>row.reason==='가상 두 번째 등록');return route.fulfill({json:{items:[unrelated],next:first}});}
  if(cursor===first&&requests.filter(x=>x===first).length===1)return route.fulfill({status:503,json:{error:'가상 연결 오류'}});
  if(cursor===first)return route.fulfill({json:{items:[],next:second}});
  if(cursor===second)return route.fulfill({json:{...actual,next:last}});
  throw Error('등록 시점 이전의 이력을 요청했습니다.');
 };
 await p.route(matchHistory,pageHistory);
 await history.locator('summary').click();
 await history.getByText('변경 이력을 불러오지 못했습니다.',{exact:true}).waitFor();
 assert.deepEqual(requests,['',first]);
 await history.getByRole('button',{name:'이력 조회 다시 시도'}).click();
 const entry=history.locator('[data-hr-history-entry]').filter({hasText:'가상 수정 사유'});
 await entry.waitFor();
 assert.match(await entry.innerText(),/시험 원장[\s\S]*가상 기존 직책[\s\S]*가상 최신 직책/);
 assert.doesNotMatch(await entry.innerText(),/별도의 가상 직무|2099-01-15/);
 assert.equal(await history.locator('[data-hr-history-entry]').count(),2);
 assert.deepEqual(requests,['',first,first,second]);
 assert.equal(await history.locator('[data-hr-history-more]').isVisible(),false);
 await p.unroute(matchHistory,pageHistory);
 assert.equal(await input.inputValue(),'작성 중 가상 직책');
 await p.locator('[data-tab=history]').click();
 const global=p.locator('[data-history] details').filter({has:p.getByText(/예정 인사 변동 수정$/)});
 await global.locator('summary').click();
 assert.doesNotMatch(await global.innerText(),/별도의 가상 직무/);
 await p.locator('[data-tab=hr]').click();
 await entry.waitFor();
 assert.equal(await input.inputValue(),'작성 중 가상 직책');
 await history.locator('summary').click();
 await p.evaluate(()=>{const fetcher=window.fetch;window.fetch=(url,options)=>String(url).includes('history=1')?
  Promise.resolve(new Response(JSON.stringify({error:'가상 권한 거부'}),{status:403})):fetcher(url,options);});
 await history.locator('summary').click();
 await history.getByText('이 인사 변동의 변경 이력을 조회할 권한을 확인해주세요.',{exact:true}).waitFor();
 assert.equal(await history.locator('[data-hr-history-entry]').count(),0);
 assert.equal(await input.inputValue(),'작성 중 가상 직책');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
 await assert.rejects(f.api('GET',null,f.staff,query+'&history=1'),error=>error.statusCode===403);
});

for(const width of [390,1440])test('saved contract periods open exact history and leave manually entered values intact '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await p.clock.setFixedTime(new Date('2026-12-14T02:00:00Z'));
 await f.post({action:'save',id,person:{name:'가상 직원',contractStart:'2025-01-01',contractEnd:'2025-12-31'}});
 await f.post({action:'document.add',id,name:'가상 계약서.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic contract').toString('base64')});
 const read=async ()=>(await f.api('GET',null,f.owner,'id='+id)).card;
 const documentId=(await read()).documents[0].id;
 for(const row of [{start:'2026-01-01',end:'2026-12-13'},{start:'2026-12-14',end:'2026-12-31'},
  {start:'2027-01-01',end:'2027-12-31'},{start:'2028-01-01',end:''}]){
  await f.post({action:'contract.record',id,contract:{...row,signedOn:'2025-12-01',documentId}});
 }
 await card(p,id);
 await p.locator('[data-tab=employment]').click();
 const periods=p.locator('[data-contract-periods]'),panel=p.locator('[data-staff-person=contracts]');
 const current=periods.getByRole('button',{name:/현재 적용 계약 2026-12-14/});
 const next=periods.getByRole('button',{name:/다음 적용 예정 계약 2027-01-01/});
 assert.equal(await periods.getByRole('button').count(),2);
 assert.equal(await p.locator('[name=contractStart]').inputValue(),'2025-01-01');
 await p.locator('[name=contractEnd]').fill('2025-12-30');
 await p.locator('[data-profile-reason]').fill('작성 중 가상 사유');
 await current.click();
 const contractId=await current.getAttribute('data-open-contract-period'),row=key=>panel.locator('[data-contract-record="'+key+'"]');
 assert.equal(await row(contractId).evaluate(el=>document.activeElement===el),true);
 await panel.locator('[data-staff-field=signedOn]').fill('2026-12-12');
 await next.click();
 assert.equal(await row(await next.getAttribute('data-open-contract-period')).evaluate(el=>document.activeElement===el),true);
 assert.equal(await panel.locator('[data-staff-field=signedOn]').inputValue(),'2026-12-12');
 assert.equal(await p.locator('[data-profile-reason]').inputValue(),'작성 중 가상 사유');
 assert.equal(await p.locator('[name=contractEnd]').inputValue(),'2025-12-30');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call[1]==='POST').length),0);
 assert.equal((await read()).contractEnd,'2025-12-31');
 assert.equal((await read()).staffRecords.contracts.every(row=>!row.deliveries.length),true);
 const own=await f.api('GET',null,f.staff,'id='+id);
 assert.equal(own.card.staffRecords,undefined);
});

for(const width of [390,1440])test('contract renewal shows the previous term, preserves a new draft, and validates before saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',start='2026-10-05',end='2026-12-31';
 await f.post({action:'save',id,person:{name:'가상 갱신 직원',contractStart:start,contractEnd:end}});
 for(const type of ['기존','갱신']){
  await f.post({action:'document.add',id,name:'가상 '+type+' 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic '+type).toString('base64')});
 }
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 const docs=(await read()).card.documents,prev=docs.find(doc=>doc.name.includes('기존')).id,next=docs.find(doc=>doc.name.includes('갱신')).id;
 await f.post({action:'contract.record',id,contract:{signedOn:start,start,end,documentId:prev}});
 await f.post({action:'contract.record',id,contract:{signedOn:'2026-09-01',start:'2026-09-01',end:'2026-09-30',documentId:prev}});
 await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]'),reference=panel.locator('[data-contract-renewal-reference]');
 await panel.locator(':scope > summary').click();
 const fresh=panel.locator('[data-contract-record]').filter({hasText:end});
 const other=panel.locator('[data-contract-record]').filter({hasText:'2026-09-30'});
 const field=key=>panel.locator('[data-staff-field="'+key+'"]');
 const save=panel.getByRole('button',{name:'계약 이력 등록',exact:true});
 await fresh.getByRole('button',{name:'갱신 작성',exact:true}).click();
 await reference.getByText(/이전 계약.*2026-12-31/).waitFor();
 for(const key of ['signedOn','start','end','documentId'])assert.equal(await field(key).inputValue(),'');
 assert.equal(await save.isDisabled(),true);
 assert.ok(await field('signedOn').evaluate(input=>input===document.activeElement));
 await field('signedOn').fill('2026-12-10');
 await field('start').fill('2027-01-01');
 await field('end').fill('2027-12-31');
 await field('documentId').selectOption(next);
 await other.getByRole('button',{name:'갱신 작성',exact:true}).click();
 await reference.getByText(/2026-09-30.*작성 중인 새 계약/).waitFor();
 assert.deepEqual(await Promise.all(['signedOn','start','end','documentId'].map(key=>field(key).inputValue())),['2026-12-10','2027-01-01','2027-12-31',next]);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
 await save.click();
 await panel.locator('[data-contract-record]').filter({hasText:'2027-12-31'}).waitFor();
 const current=(await read()).card;
 assert.equal(current.staffRecords.contracts.length,3);
 assert.equal(current.staffRecords.contracts.find(c=>c.start===start).documentId,prev);
 assert.equal(current.contractStart,start);
 assert.equal(current.contractEnd,end);
});

for(const width of [390,1440])test('renewed contract opens the correct delivery entry only after the saved contract is confirmed '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 갱신 직원',contractStart:'2026-10-05',contractEnd:'2026-12-31'}});
 for(const type of ['기존','갱신'])await f.post({action:'document.add',id,name:'가상 '+type+' 계약.pdf',dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic '+type).toString('base64')});
 const read=()=>f.api('GET',null,f.owner,'id='+id),docs=(await read()).card.documents;
 const earlier=docs.find(x=>x.name.includes('기존')).id,later=docs.find(x=>x.name.includes('갱신')).id;
 await f.post({action:'contract.record',id,contract:{signedOn:'2026-10-05',start:'2026-10-05',end:'2026-12-31',documentId:earlier}});
 await card(p);await p.locator('[data-tab=employment]').click();
 const panel=p.locator('[data-staff-person=contracts]');
 await panel.locator(':scope > summary').click();
 const old=panel.locator('[data-contract-record]').filter({hasText:'2026-12-31'}),oldDelivery=old.locator('details');
 await oldDelivery.locator('summary').click();
 await oldDelivery.locator('input[type=date]').fill('2026-10-09');
 await oldDelivery.locator('select').selectOption('paper');
 await old.getByRole('button',{name:'갱신 작성',exact:true}).click();
 const field=key=>panel.locator('[data-staff-field="'+key+'"]');
 await field('signedOn').fill('2026-12-10');
 await field('start').fill('2027-01-01');
 await field('documentId').selectOption(later);
 await p.evaluate(()=>{
  const original=window.fetch;
  window.fetch=async(url,options)=>{
   const registering=options?.method==='POST'&&JSON.parse(options.body).action==='contract.record';
   const response=await original(url,options);
   if(registering&&response.ok)failGet=true;
   return response;
  };
 });
 const open=panel.getByRole('button',{name:'교부 기록 열기',exact:true});
 await panel.getByRole('button',{name:'계약 이력 등록',exact:true}).click();
 const retry=panel.getByRole('button',{name:'저장된 내역 다시 불러오기',exact:true});
 await retry.waitFor();
 assert.equal(await open.count(),0);
 assert.equal(await (await read()).card.staffRecords.contracts.length,2);
 await retry.click();await open.waitFor();
 await panel.getByText('계약 갱신 저장 완료 · 2027-01-01 ~ 종료일 미정',{exact:true}).waitFor();
 const replacement=panel.locator('[data-contract-record]').filter({hasText:'2027-01-01'}),delivery=replacement.locator('details');
 assert.equal(await delivery.evaluate(el=>el.open),false);
 await open.click();
 const date=delivery.locator('input[type=date]'),method=delivery.locator('select'),save=delivery.getByRole('button',{name:'교부 기록 저장',exact:true});
 await delivery.locator('input[type=date]:enabled').waitFor();
 assert.ok(await date.evaluate(el=>el===document.activeElement));
 assert.equal(await date.inputValue(),'');
 assert.equal(await method.inputValue(),'');
 assert.equal(await oldDelivery.locator('input[type=date]').inputValue(),'2026-10-09');
 assert.equal(await oldDelivery.locator('select').inputValue(),'paper');
 const postCount=()=>p.evaluate(()=>calls.filter(([,method])=>method==='POST').length);
 assert.equal(await postCount(),1);
 assert.equal(await save.isDisabled(),true);
 await date.fill('2026-12-12');await method.selectOption('electronic');await save.click();
 await replacement.getByText('교부 기록을 저장했습니다.',{exact:true}).waitFor();
 const after=(await read()).card.staffRecords.contracts;
 assert.equal(after.find(c=>c.start==='2026-10-05').deliveries.length,0);
 assert.equal(after.find(c=>c.start==='2027-01-01').deliveries[0].date,'2026-12-12');
 assert.equal(after.find(c=>c.start==='2027-01-01').deliveries[0].method,'electronic');
 assert.equal(await postCount(),2);
 assert.equal(await oldDelivery.locator('input[type=date]').inputValue(),'2026-10-09');
});

for(const width of [390,1440])test('another month shows authoritative payment and delivery status read-only and hides it on denial '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',editing='2026-11',savedMonth='2026-10';
 await card(p);await saved(p);
 const read=month=>f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await payrollRecordWrite(f,'payroll.finalize',{confirmed:true,reason:'가상 확인',draft:{employer:'가상 병원',payDate:'2026-10-25',earnings:[{name:'기본급',amount:2400000,calculation:'월 고정액'}],deductions:[]}});
 await payrollRecordWrite(f,'payroll.paid',{date:'2026-10-21',amount:2000000});
 await payrollRecordWrite(f,'payroll.delivered',{date:'2026-10-22',method:'electronic'});
 await p.locator('[data-tab=payroll]').click();
 const month=p.locator('[data-extra=month]');
 await month.fill(editing);
 await p.locator('[data-pay-content]').getByText(/급여 준비 자료 · 2026-11/).waitFor();
 await p.locator('[data-pay-start]').click();
 const note=p.locator('[data-extra=note]');await note.fill('작성 중인 가상 급여 메모');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 await month.fill(savedMonth);
 const reference=p.locator('[data-pay-reference]'),result=reference.locator('[data-pay-reference-result]'),status=result.locator('[data-saved-payroll-status]');
 await status.getByText('누적 실제 지급액 2,000,000원 · 남은 차액 추가 지급 400,000원',{exact:true}).waitFor();
 await status.getByText('명세서 교부 · 2026-10-22 · 전자문서',{exact:true}).waitFor();
 assert.equal(await status.getByRole('button').count(),0);
 assert.equal(await status.locator('input,select').count(),0);
 assert.equal(await month.inputValue(),editing);
 assert.equal(await note.inputValue(),'작성 중인 가상 급여 메모');
 const target=url=>url.searchParams.get('payroll')==='1'&&url.searchParams.get('month')===savedMonth;
 await p.route(target,route=>route.fulfill({status:403,json:{error:'가상 조회 권한 변경'}}),{times:1});
 await reference.getByRole('button',{name:'다시 조회',exact:true}).click();
 await reference.getByText('급여 자료를 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await status.count(),0);
 assert.equal(await note.inputValue(),'작성 중인 가상 급여 메모');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
 assert.equal((await read(editing)).draft,null);
});

for(const width of [390,1440])test('training card filters incomplete assignments by due date without changing access or the card draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await card(p);
 await p.locator('[name=phone]').fill('가상 작성 중 연락처');
 const items=[
  {title:'기한 없는 가상 교육',due_date:'',completed_at:'',score:null},
  {title:'완료한 가상 교육',due_date:'2026-12-06',completed_at:'2026-12-05',score:98},
  {title:'다음 달 가상 교육',due_date:'2027-01-03',completed_at:null,score:null},
  {title:'기한 임박 가상 교육',due_date:'2026-12-16',completed_at:null,score:null}
 ];
 let status=200,reads=0;
 await p.route(u=>u.searchParams.get('training')==='1',route=>{
  reads++;
  return route.fulfill(status===200?{status,json:{items}}:{status,json:{error:'가상 교육 조회 오류'}});
 });
 const tab=p.locator('[data-tab=training]'),panel=p.locator('[data-training]');
 const filter=p.getByRole('checkbox',{name:/미이수만 보기/}),refresh=p.locator('[data-training-retry]');
 const titles=()=>panel.locator('tbody tr td:first-child').allTextContents();
 await tab.click();await panel.getByText('완료한 가상 교육',{exact:true}).waitFor();
 assert.equal(await filter.isChecked(),false);
 await filter.check();
 const filtered=['기한 임박 가상 교육','다음 달 가상 교육','기한 없는 가상 교육'];
 assert.deepEqual(await titles(),filtered);
 assert.equal(reads,1);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 작성 중 연락처');
 await tab.click();
 assert.ok(await filter.isChecked());
 status=503;await refresh.click();
 await panel.getByText(/이전 조회 결과입니다/).waitFor();
 assert.deepEqual(await titles(),filtered);
 status=403;await refresh.click();
 await panel.getByText('교육 이수 결과를 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.deepEqual(await titles(),[]);
 assert.equal(await filter.isVisible(),false);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const width of [390,1440])test('own personnel training opens the exact published assignment and retains incomplete filtering '+width,async t=>{
 const {p}=await fixture(t,width,'owner');
 const items=[
  {title:'이름이 같은 교육',kind:'education',due_date:'2026-12-18',completed_at:null,score:null},
  {title:'이름이 같은 교육',kind:'education',due_date:'2026-12-28',completed_at:null,score:null},
  {title:'공개 중단 교육',kind:'education',due_date:'2026-12-29',completed_at:null,score:null},
  {title:'이수 완료 교육',kind:'education',due_date:'2026-12-12',completed_at:'2026-12-11',score:90}
 ];
 await p.route(u=>u.searchParams.get('training')==='1',route=>route.fulfill({json:{items}}));
 await p.evaluate(items=>{
  const request=adapter.request;
  adapter.can=key=>['training.read','training.manage'].includes(key);
  adapter.request=async(path,options)=>{
   if(path==='/training/')return {actor:{userId:'owner',capabilities:{read:true}},assignments:[
    {...items[1],id:'own-later',version:3,user_id:'owner',status:'published'},
    {...items[0],id:'own-soon',version:2,user_id:'owner',status:'published'},
    {...items[2],id:'own-hidden',version:1,user_id:'owner',status:'withdrawn'},
    {...items[0],id:'other-private',version:9,user_id:'staff',status:'published'}
   ]};
   return request(path,options);
  };
 },items);
 await card(p,'account:owner');
 await p.locator('[name=phone]').fill('가상 인사카드 초안');
 await p.locator('[data-tab=training]').click();
 const filter=p.getByRole('checkbox',{name:/미이수만 보기/});
 await filter.check();
 const link=p.getByRole('button',{name:'이름이 같은 교육 · 2판 교육 열기'});
 await link.click();
 assert.deepEqual(await p.evaluate(()=>[nav[0],nav[1].trainingPerson.id,nav[1].trainingAssignment]),['training','owner','own-soon']);
 await p.evaluate(()=>view.open());
 await link.waitFor();
 assert.equal(await filter.isChecked(),true);
 assert.equal(await p.getByRole('button',{name:/공개 중단 교육.*열기/}).count(),0);
 assert.equal(await p.getByRole('button',{name:/9판 교육 열기/}).count(),0);
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 인사카드 초안');
 await p.locator('[data-back]').click();
 await p.locator('[data-dialog-confirm]').click();
 await card(p,'account:staff');
 await p.locator('[data-tab=training]').click();
 await p.getByText('공개 중단 교육',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-training-assignment]').count(),0);
});

for(const width of [390,1440])test('stored work basis dates open in the existing editor and preserve typed values and reason '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 const earlier='2027-01-06',later='2027-02-06';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:20,weeklyHoliday:0});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:32,weeklyHoliday:3,effectiveOn:earlier},(await read()).profileRevision);
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:36,weeklyHoliday:5,effectiveOn:later},(await read()).profileRevision);
 const old=(await read()).card.profile;
 await p.reload();await card(p);
 await p.locator('[name=phone]').fill('가상 미저장 연락처');
 await p.locator('[data-tab=employment]').click();
 const effective=p.locator('[data-profile-effective]'),hours=p.locator('[data-profile=weeklyHours]'),holiday=p.locator('[data-profile=weeklyHoliday]');
 const reason=p.locator('[data-profile-reason]'),link=date=>p.locator('[data-work-history-date="'+date+'"]');
 await p.getByText('적용일별 근무 기준',{exact:true}).click();
 await link(earlier).click();
 assert.equal(await effective.inputValue(),earlier);
 assert.equal(await effective.evaluate(el=>el===document.activeElement),true);
 assert.equal(await hours.inputValue(),'32');
 assert.equal(await holiday.inputValue(),'3');
 await hours.fill('36');
 await reason.fill('가상 작성 중 근무 변경 사유');
 await link(later).click();
 assert.equal(await hours.inputValue(),'36');
 assert.equal(await holiday.inputValue(),'5');
 await link(earlier).click();
 assert.equal(await hours.inputValue(),'36');
 assert.equal(await holiday.inputValue(),'3');
 assert.equal(await reason.inputValue(),'가상 작성 중 근무 변경 사유');
 await p.locator('[data-tab=basic]').click();
 assert.equal(await p.locator('[name=phone]').inputValue(),'가상 미저장 연락처');
 assert.deepEqual((await read()).card.profile,old);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

for(const width of [390,1440])test('work basis conflicts can choose a separate source for each field before the existing save '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{weeklyHours:30,weeklyHoliday:1});
 await p.reload();await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-profile=weeklyHours]').fill('35');
 await p.locator('[data-profile=weeklyHoliday]').selectOption('3');
 await p.locator('[data-profile=note]').fill('유지할 가상 초안');
 await p.locator('[data-profile-reason]').fill('가상 변경 사유 유지');
 await remoteProfile(f,'staff',{weeklyHours:32,weeklyHoliday:5},1);
 await p.locator('[data-save]').click();
 const d=p.getByRole('dialog',{name:'변경된 근무 기준 비교'});
 const read=()=>f.api('GET',null,f.owner,'id='+id);
 const hours=d.locator('[data-profile-conflict=weeklyHours]'),holiday=d.locator('[data-profile-conflict=weeklyHoliday]');
 await hours.waitFor();
 assert.deepEqual((await hours.getByRole('cell').allTextContents()).slice(0,3),['30','32','35']);
 assert.deepEqual((await holiday.getByRole('cell').allTextContents()).slice(0,3),['월','금','수']);
 assert.equal(await d.locator('[data-profile-conflict]').count(),2);
 assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 const apply=d.getByRole('button',{name:'선택 반영'});
 assert.equal(await apply.isDisabled(),true);
 await hours.getByRole('combobox').selectOption('mine');
 assert.equal(await apply.isDisabled(),true);
 await holiday.getByRole('combobox').selectOption('latest');
 await apply.click();
 await d.waitFor({state:'detached'});
 assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'35');
 assert.equal(await p.locator('[data-profile=weeklyHoliday]').inputValue(),'5');
 assert.equal(await p.locator('[data-profile=note]').inputValue(),'유지할 가상 초안');
 assert.equal(await p.locator('[data-profile-reason]').inputValue(),'가상 변경 사유 유지');
 assert.equal((await read()).card.profile.weeklyHours,32);
 await p.locator('[data-save]').click();
 await p.locator('[data-personnel-status]').filter({hasText:'근무 기준을 저장했습니다.'}).waitFor();
 const result=(await read()).card.profile;
 assert.equal(result.weeklyHours,35);
 assert.equal(result.weeklyHoliday,5);
 assert.equal(result.note,'유지할 가상 초안');
});

for(const width of [390,1440])test('payroll opens a selected work basis period and returns with both drafts and access checks intact '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2027-01',change='2027-01-16';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:24,weeklyHoliday:0});
 await remoteProfile(f,'staff',{joined:'2026-01-01',weeklyHours:36,weeklyHoliday:3,effectiveOn:change},1);
 await p.reload();await card(p);
 await p.locator('[data-tab=employment]').click();
 await p.locator('[data-profile=weeklyHours]').fill('25');
 await p.locator('[data-profile-reason]').fill('가상 근무 기준 초안');
 await p.locator('[data-tab=payroll]').click();
 const monthInput=p.locator('[data-extra=month]');
 await monthInput.fill(month);await monthInput.dispatchEvent('change');
 const open=p.getByRole('button',{name:change+' ~ 2027-01-31 근무 기준 열기',exact:true});
 await open.waitFor();
 await p.locator('[data-pay-start]').click();
 const amount=p.locator('[data-extra=earnAmount0]'),note=p.locator('[data-extra=note]');
 await amount.fill('2731000');await note.fill('가상 급여 메모');
 const lookup=url=>url.searchParams.get('id')===id&&[...url.searchParams.keys()].length===1;
 await p.route(lookup,route=>route.fulfill({status:403,json:{error:'가상 조회 거부'}}),{times:1});
 await open.click();
 await p.getByText('근무 기준을 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-payroll-work-basis]').count(),0);
 assert.equal(await amount.inputValue(),'2731000');
 await p.route(lookup,route=>route.fulfill({status:503,json:{error:'가상 연결 실패'}}),{times:1});
 await open.click();
 await p.getByText('근무 기준을 불러오지 못했습니다. 같은 버튼으로 다시 시도해주세요.',{exact:true}).waitFor();
 assert.equal(await note.inputValue(),'가상 급여 메모');
 await open.click();
 const reference=p.locator('[data-payroll-work-basis]');
 await reference.getByRole('heading',{name:month+' 급여에 적용된 근무 기준'}).waitFor();
 assert.match(await reference.innerText(),/2027-01-16 ~ 2027-01-31[\s\S]*주 36시간 · 주휴일 수/);
 assert.equal(await p.locator('[data-profile=weeklyHours]').inputValue(),'25');
 assert.equal(await p.locator('[data-profile-reason]').inputValue(),'가상 근무 기준 초안');
 await reference.getByRole('button',{name:month+' 급여로 돌아가기'}).click();
 await amount.waitFor();
 assert.equal(await monthInput.inputValue(),month);
 assert.equal(await amount.inputValue(),'2731000');
 assert.equal(await note.inputValue(),'가상 급여 메모');
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method==='POST').length),0);
});

async function enableLazyPayrollLedger(p){
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const {paycompare}=JSON.parse(html.match(/<script id="clinic-module-manifest"[^>]*>([^<]+)<\/script>/)[1]);
 await p.addScriptTag({url:url+'/clinic-capabilities.js'});
 await p.evaluate(paycompare=>{
  const manifest=document.createElement('script');manifest.type='application/json';manifest.id='clinic-module-manifest';
  manifest.textContent=JSON.stringify({paycompare});document.head.append(manifest);
 },paycompare);
 await p.addScriptTag({url:url+'/clinic-lazy-modules.js'});
 await p.evaluate(()=>{
  window.saasMode='auth';
  window.saasMe={role:'owner',clinic:{plan:'PRO'}};
  window.clinicPermissionKeys=()=>['personnel.manage'];
 });
}

for(const width of [390,1440])test('payroll ledger comparison opens inside personnel with the current month and preserves drafts '+width,async t=>{
 const {p}=await fixture(t,width,'owner',true);
 await enableLazyPayrollLedger(p);
 await p.route('**/clinic-pro/access',r=>r.fulfill({json:{ok:true,payroll:true}}));
 await p.route('**/clinic-pro/payroll?*',r=>r.fulfill({json:{ok:true,month:'2027-01',items:[{id:'account:staff',name:'가상 직원',stage:'초안',earnings:[{name:'기본급',amount:2500000}],deductions:[]}]}}));
 await card(p);await saved(p);
 await p.locator('.personnel [data-tab=payroll]').click();
 const month=p.locator('[data-extra=month]');
 await month.fill('2027-01');
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · 2027-01'}).waitFor();
 await p.locator('[data-pay-start]').click();
 await p.locator('[data-extra=note]').fill('편집 중인 급여 메모');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 const open=p.getByRole('button',{name:'세무사 급여대장 불러오기',exact:true}),dialog=p.getByRole('dialog',{name:'세무사 급여대장 불러오기'});
 await open.click();
 await dialog.locator('[data-pro=pay-month]').waitFor();
 assert.equal(await dialog.locator('[data-pro=pay-month]').inputValue(),'2027-01');
 const text=dialog.getByLabel('또는 성명 열이 있는 표 붙여넣기');
 await text.fill('성명,기본급\n가상 직원,2400000');
 await dialog.getByRole('button',{name:'붙여넣은 표 불러오기'}).click();
 await dialog.getByRole('row',{name:/기본급/}).getByText('2,400,000원').waitFor();
 await p.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden'});
 assert.equal(await open.evaluate(e=>e===document.activeElement),true);
 assert.equal(await month.inputValue(),'2027-01');
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'편집 중인 급여 메모');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
 await open.click();
 await text.waitFor();
 assert.equal(await text.inputValue(),'성명,기본급\n가상 직원,2400000');
 await dialog.getByRole('row',{name:/기본급/}).getByText('2,400,000원').waitFor();
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.evaluate(()=>{window.saasMe.clinic.plan='BASIC';});
 await p.locator('.personnel [data-tab=salary]').click();
 await p.locator('.personnel [data-tab=payroll]').click();
 await p.locator('[data-extra=note]').waitFor();
 assert.equal(await open.count(),0);
 assert.equal(await p.locator('[data-extra=note]').inputValue(),'편집 중인 급여 메모');
});

test('accountant ledger saves through the manager draft endpoint without confirming or publishing',async t=>{
 const f=await fixture(t),p=f.p,id='account:staff',month='2027-01',query='id='+id+'&payroll=1&month='+month;
 const worker=fs.readFileSync(path.join(apiRoot,'worker.js'),'utf8');
 require('node:vm').runInContext(worker.slice(worker.indexOf('/* CLINIC_PRO_WORKFLOWS_START */'),worker.indexOf('/* CLINIC_PRO_WORKFLOWS_END */')),f.c);
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 await enableLazyPayrollLedger(p);
 await p.route('**/clinic-pro/access',r=>r.fulfill({json:{ok:true,payroll:true}}));
 await p.route('**/clinic-pro/payroll?*',async route=>{
  const data=await f.api('GET',null,f.owner,query);
  return route.fulfill({json:{ok:true,month,items:[{id,name:'가상 직원',stage:data.draft?'초안':'미작성',earnings:data.draft?.earnings||[],deductions:data.draft?.deductions||[]}]}});
 });
 await card(p);
 await p.locator('.personnel [data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(month);
 await p.locator('[data-pay-content]').filter({hasText:'급여 준비 자료 · '+month}).waitFor();
 await p.getByRole('button',{name:'세무사 급여대장 불러오기',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'세무사 급여대장 불러오기'});
 const source='귀속연월,2027-01\n성명,기본급,식대,국민연금,지급합계,공제합계,차인지급액\n가상 직원,2200000,200000,90000,2400000,90000,2310000';
 const upload=async()=>dialog.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(source)});
 await upload();
 await dialog.getByRole('button',{name:'이 직원 확인',exact:true}).click();
 await dialog.getByText('명세서 초안에 저장했습니다.').waitFor();
 const written=await f.api('GET',null,f.owner,query);
 assert.deepEqual(Array.from(written.draft.earnings,({name,amount})=>[name,amount]),[['기본급',2200000],['식대',200000]]);
 assert.equal(written.draft.deductions[0].amount,90000);
 assert.equal(written.draft.net,2310000);
 assert.equal(written.versions.length,0);
 assert.equal(written.events.some(event=>event.type==='payroll.paid'||event.type==='payroll.delivered'),false);
 const staffView=await f.api('GET',null,f.staff,query);
 assert.equal(staffView.statement,null);
 await upload();
 await dialog.getByText('현재 초안과 금액이 일치합니다.').waitFor();
 assert.equal((await f.api('GET',null,f.owner,query)).revision,written.revision);
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.locator('[data-extra=earnName0]').waitFor();
 assert.equal(await p.locator('[data-pay-confirm]').isChecked(),false);
 assert.equal(await p.locator('[data-pay-finalize]').isDisabled(),true);
});

for(const width of [390,1440])test('payroll statement aligns print and separates publishing, payment and delivery '+width,async t=>{
 const f=await fixture(t,width),p=f.p,id='account:staff',month='2026-11';
 await f.post({action:'save',id,person:{name:'가상 직원'}});
 const prep=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
 await f.post({action:'payroll.finalize',id,month,payrollRevision:prep.revision,sourceToken:prep.preparation.token,confirmed:true,reason:'가상 검토',
  draft:{employer:'가상 사업장',payDate:'2026-11-25',earnings:[{name:'기본급',amount:2200000,calculation:'가상 산출 근거 '.repeat(12)}],
   deductions:[{name:'건강보험',amount:50000,calculation:'가상 고지액'}],note:'가상 안내 문구'}});
 await card(p);await p.locator('[data-tab=payroll]').click();
 await p.locator('[data-extra=month]').fill(month);
 const panel=p.locator('.personnel-statement-panel');
 await panel.getByRole('heading',{name:'확정 명세서 · 1차'}).waitFor();
 const header=panel.locator('.personnel-statement-header');
 const print=header.getByRole('button',{name:'명세서 인쇄·PDF'});
 await print.waitFor();
 assert.equal(await panel.locator('.personnel-statement-actions [data-pay-publish]').count(),1);
 assert.equal(await panel.locator('.personnel-statement-records>div').count(),2);
 assert.match(await panel.getByRole('table',{name:'지급 항목'}).innerText(),/산출 근거/);
 assert.match(await panel.locator('.personnel-statement-totals').innerText(),/2,150,000원/);
 assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.equal(await panel.getByRole('table',{name:'지급 항목'}).locator('tbody td').first().evaluate(el=>getComputedStyle(el).textAlign),'right');
 await p.evaluate(()=>{
  const create=document.createElement.bind(document);
  document.createElement=(tag,...args)=>{
   const node=create(tag,...args);
   if(tag==='iframe')queueMicrotask(()=>{node.contentWindow.print=()=>{window.slipPrinted=node.contentDocument.documentElement.outerHTML;};});
   return node;
  };
 });
 await print.click();
 await p.waitForFunction(()=>!!window.slipPrinted);
 const printable=await browser.newPage();t.after(()=>printable.close());
 await printable.setContent(await p.evaluate(()=>window.slipPrinted));
 await printable.getByRole('heading',{name:'임금명세서'}).waitFor();
 assert.match(await printable.locator('.personnel-statement-meta').innerText(),/2026-11-25/);
 assert.match(await printable.locator('.personnel-statement-totals').innerText(),/2,150,000원/);
 assert.equal(await printable.getByRole('button').count(),0);
 const pdf=await printable.pdf({preferCSSPageSize:true});
 assert.ok(pdf.subarray(0,4).equals(Buffer.from('%PDF')));
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),0);
});
for(const width of [390,1440])test('payroll ledger comparison returns from edits with resolved and remaining differences '+width,async t=>{
 const f=await fixture(t,width,'owner',true),p=f.p,id='account:staff',editingMonth='2027-01',compareMonth='2027-02';
 await enableLazyPayrollLedger(p);
 await p.route('**/clinic-pro/access',r=>r.fulfill({json:{ok:true,payroll:true}}));
 let denyReadback=false;
 await p.route('**/clinic-pro/payroll?*',async route=>{
  if(denyReadback){denyReadback=false;await route.fulfill({status:503,json:{error:'테스트 조회 실패'}});return;}
  const month=new URL(route.request().url()).searchParams.get('month');
  const data=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+month);
  await route.fulfill({json:{ok:true,month,items:[{id,name:'가상 직원',stage:data.draft?'초안':'미작성',earnings:data.draft?.earnings||[],deductions:data.draft?.deductions||[]}]}});
 });
 await card(p);await saved(p);
 const seeded=await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+compareMonth);
 await f.post({action:'payroll.save',id,month:compareMonth,payrollRevision:seeded.revision,sourceToken:seeded.preparation.token,
  draft:{employer:'가상 병원',earnings:[{name:'기본급',amount:2500000,calculation:'월 고정액'},{name:'식대',amount:100000,calculation:'월 고정액'}],deductions:[],payDate:'',note:'기존 메모'}});
 await p.locator('[data-tab=payroll]').click();
 const month=p.locator('[data-extra=month]'),note=p.locator('[data-extra=note]'),basePay=p.locator('[data-extra=earnAmount0]');
 await month.fill(editingMonth);
 await p.locator('[data-pay-start]').click();
 await note.fill('다른 월 작성 중');
 await basePay.fill('2150000');
 const writes=await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length);
 await p.getByRole('button',{name:'세무사 급여대장 불러오기',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'세무사 급여대장 불러오기'});
 await dialog.getByLabel('급여 대상 월').fill(compareMonth);
 await dialog.getByLabel('또는 성명 열이 있는 표 붙여넣기').fill('귀속월,2027-02\n성명,기본급,식대\n가상 직원,2400000,150000');
 await dialog.getByRole('button',{name:'붙여넣은 표 불러오기'}).click();
 await dialog.getByRole('button',{name:'가상 직원 월별 급여 열기'}).click();
 await dialog.waitFor({state:'hidden'});
 assert.equal(await month.inputValue(),compareMonth);
 assert.equal(await basePay.inputValue(),'2500000');
 assert.equal(await note.inputValue(),'기존 메모');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes);
 await basePay.fill('2400000');
 await note.fill('저장할 메모');
 await p.locator('[data-pay-save]').click();
 await p.locator('[data-extra-status]').filter({hasText:'저장했습니다.'}).waitFor();
 await note.fill('저장 이후 작성 중');
 denyReadback=true;
 await p.getByRole('button',{name:'불러온 급여대장으로 돌아가기'}).click();
 const retry=dialog.getByRole('button',{name:'CLINIC 급여 조회 다시 시도'});
 await retry.waitFor();
 assert.equal(await dialog.getByRole('region',{name:'수정 후 재대조'}).count(),0);
 await retry.click();
 const review=dialog.getByRole('region',{name:'수정 후 재대조'});
 await review.getByRole('heading',{name:'해결된 차이 1건'}).waitFor();
 assert.match(await review.innerText(),/해결된 차이 1건[\s\S]*기본급[\s\S]*남은 차이 3건[\s\S]*식대/);
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 assert.equal(await note.inputValue(),'저장 이후 작성 중');
 await month.fill(editingMonth);
 await note.waitFor();
 assert.equal(await note.inputValue(),'다른 월 작성 중');
 assert.equal(await basePay.inputValue(),'2150000');
 await month.fill(compareMonth);
 await note.waitFor();
 assert.equal(await note.inputValue(),'저장 이후 작성 중');
 assert.equal((await f.api('GET',null,f.owner,'id='+id+'&payroll=1&month='+compareMonth)).draft.note,'저장할 메모');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x[1]==='POST').length),writes+1);
});
