const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const backend=path.resolve(process.env.CARESTEP_CLINICAL_SUPPORT_FIXTURE||path.join(root,'../clinical-support-worker-20261117'));
let browser,server,url,f,fixture;
const harness='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/clinic-support.css"><style>body{margin:0;padding:12px;background:#f6f5f1;font-family:Arial,sans-serif}#root{max-width:1200px;margin:auto}</style></head><body><div id="root"></div><script src="/clinic-support.js"></script><script>window.actor="owner";window.mode=new URLSearchParams(location.search).get("mode")||"consents";window.calls=[];window.adapter={identity:()=>actor,ready:()=>true,can:k=>actor!=="reader"||["records.read","operations.read","patients.read"].includes(k),hospital:()=>({name:"검증 동물병원",address:"검증용 주소",phone:"031-000-0000"}),request:async(p,o={})=>{calls.push({p,o});const r=await fetch("/api"+p,{...o,headers:{"Content-Type":"application/json","X-Actor":actor}});const d=await r.json();if(!r.ok)throw Error(d.error);return d;}};window.view=ClinicSupport.mount(document.getElementById("root"),adapter,mode);view.open();</script></body></html>';
before(async()=>{({fixture}=await import(pathToFileURL(path.join(backend,'test/helpers/practice-fixture.mjs'))));server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://local');try{if(u.pathname.startsWith('/api')){let raw='';for await(const ch of req)raw+=ch;const p=u.pathname.slice(4)+u.search;let data;if(p.startsWith('/patient-directory'))data={patients:[{id:'p',name:'합성 환자',species:'dog',sex:'male',guardianName:'합성 보호자',chartNumber:'TEST001'}]};else if(p==='/members')data={members:[{userId:'vet',displayName:'시험 수의사',status:'active'}]};else data=await f.extras(p.replace('/practice',''),req.method,raw?JSON.parse(raw):undefined,req.headers['x-actor']==='reader'?{...f.staff,permissions:{mode:'custom',keys:['records.read','operations.read']}}:f.owner);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;}if(u.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(harness);return;}if(!['/clinic-support.js','/clinic-support.css'].includes(u.pathname)){res.writeHead(404).end();return;}res.setHeader('Content-Type',u.pathname.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(path.join(root,u.pathname)));}catch(e){res.writeHead(e.statusCode||500,{'Content-Type':'application/json'}).end(JSON.stringify({error:e.message}));}});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
async function page(t,mode='consents',width=1280){f=fixture(t);f.sqlite.exec(fs.readFileSync(path.join(backend,'migrations/20261117_clinical_support.sql'),'utf8'));const p=await browser.newPage({viewport:{width,height:960}});p.setDefaultTimeout(5000);p.on('pageerror',e=>{throw e;});t.after(()=>p.close());await p.goto(url+'/?mode='+mode);await p.waitForFunction(()=>document.querySelector('.su')?.getAttribute('aria-busy')!=='true');return p;}
async function fillConsent(p,kind){await p.locator('[data-act=new]').click();if(kind)await p.locator('[name=kind]').selectOption(kind);const values={patientName:'합성 환자',species:'개',sex:'수컷',guardianName:'합성 보호자',guardianPhone:'01000000000',guardianAddress:'합성 주소',doctorName:'시험 수의사',licenseNumber:'TEST123',diagnosis:'시험 진단',necessity:'시험 필요성',method:'시험 수술 내용',risks:'시험 부작용',precautions:'시험 전후 주의사항',cost:'시험 예상비용 100원',plannedAt:'2099-01-01T10:00'};for(const [k,v] of Object.entries(values))await p.locator('[name='+k+']').fill(v);await p.getByRole('button',{name:'검토·서명으로'}).click();await p.locator('[data-act=sign]').waitFor();}
async function draw(p,key){const b=await p.locator('[data-sign='+key+']').boundingBox();await p.mouse.move(b.x+20,b.y+30);await p.mouse.down();await p.mouse.move(b.x+b.width*.6,b.y+b.height*.7,{steps:8});await p.mouse.move(b.x+b.width*.8,b.y+30,{steps:6});await p.mouse.up();}
for(const width of [390,1280])test('consent entry/review fits and retains manual inputs '+width,async t=>{const p=await page(t,'consents',width);await fillConsent(p);assert.match(await p.locator('.su-document').innerText(),/합성 보호자/);const reviewDir=path.join(process.env.TEMP||root,'carestep-support-review');fs.mkdirSync(reviewDir,{recursive:true});await p.screenshot({path:path.join(reviewDir,'consent-'+width+'.png'),fullPage:true});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.locator('[data-act=edit]').click();assert.equal(await p.locator('[name=risks]').inputValue(),'시험 부작용');assert.equal(await p.locator('[name=hospitalName]').inputValue(),'검증 동물병원');});
test('patient search fills draft without changing source patient',async t=>{const p=await page(t);await p.locator('[data-act=new]').click();await p.locator('[data-patient-query]').fill('합성');await p.locator('[data-act=patient-search]').click();await p.locator('[data-patient="0"]').click();assert.equal(await p.locator('[name=patientName]').inputValue(),'합성 환자');assert.equal(await p.locator('[name=guardianName]').inputValue(),'합성 보호자');assert.equal(f.sqlite.prepare("SELECT name_cipher FROM care_patients WHERE id='p'").get().name_cipher,'enc:시험 환자');});
test('both drawn signatures finalize immutable document, print portrait, copy and void retain original',async t=>{const p=await page(t);await fillConsent(p);for(const k of ['oralExplained','costExplained','ownerConsented'])await p.locator('[name='+k+']').check();await draw(p,'doctor');await draw(p,'guardian');await p.locator('[data-act=sign]').click();await p.locator('[data-act=copy]').waitFor();assert.equal(await p.locator('[data-act=edit]').count(),0);assert.equal(await p.locator('.su-signatures polyline').count(),2);const row=f.sqlite.prepare('SELECT * FROM care_support_consents').get();assert.equal(row.status,'signed');await p.locator('[data-act=print]').click();await p.waitForTimeout(300);const frame=p.frames().find(x=>x!==p.mainFrame());assert.ok(frame);assert.match(await frame.locator('style').innerText(),/A4 portrait/);assert.match(await frame.locator('body').innerText(),/시험 부작용/);const html=await frame.content(),printPage=await browser.newPage();t.after(()=>printPage.close());await printPage.setContent(html);await printPage.emulateMedia({media:'print'});const pdf=await printPage.pdf({preferCSSPageSize:true,printBackground:true});assert.ok(pdf.length>10000);const dir=path.join(process.env.TEMP||root,'carestep-support-review');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'consent.pdf'),pdf);await p.locator('[data-act=copy]').click();assert.equal(await p.locator('[name=plannedAt]').inputValue(),'');assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_support_consents').get().n,1);});
test('pre-sign validation preserves signatures and shows actionable message',async t=>{const p=await page(t);await fillConsent(p);await p.locator('[data-act=sign]').click();await p.waitForFunction(()=>document.querySelector('[data-consent-issues]').textContent.includes('구두'));assert.equal(await p.locator('[data-sign]').count(),2);assert.equal(f.sqlite.prepare('SELECT status FROM care_support_consents').get().status,'draft');});
async function seedResource(){return (await f.extras('/support/resources','POST',{name:'수술실 A',kind:'surgery',beforeMinutes:10,afterMinutes:20,active:true})).resource;}
for(const width of [390,1280])test('resource setup and booking conflict/cancellation work '+width,async t=>{
 const p=await page(t,'bookings',width);
 const button=name=>p.getByRole('button',{name,exact:true});
 const addFacility=button('시설·장비 추가'), returnToSchedule=button('예약표로');
 await button('시설·장비 등록').click();
 await addFacility.waitFor();
 await returnToSchedule.click();
 await button('시설 설정').click();
 await addFacility.click();
 const facilityForm=p.locator('[data-resource-settings]');
 await facilityForm.getByRole('textbox',{name:'이름',exact:true}).fill('초음파실');
 await facilityForm.locator('[name=kind]').selectOption('ultrasound');
 await button('설정 저장').click();
 await p.locator('.su-resource-row').filter({hasText:'초음파실'}).waitFor();
 await returnToSchedule.click();

 const form=p.locator('[data-booking-form]');
 const openBooking=async title=>{
  await p.locator('[data-act=new]').click();
  await form.getByLabel('수술·검사명',{exact:true}).fill(title);
  await form.locator('[data-time-start]').fill('14:00');
  await form.locator('[data-resource-summary]').click();
  await form.getByRole('checkbox',{name:'초음파실',exact:true}).check();
 };
 await openBooking('복부 초음파');
 await form.locator('[data-staff-summary]').click();
 await form.getByRole('checkbox',{name:'시험 수의사',exact:true}).check();
 await button('예약 저장').click();
 const saved=p.locator('.su-time-booking').filter({hasText:'복부 초음파'});
 await saved.waitFor();
 const savedId=await saved.getAttribute('data-booking');
 const reviewDir=path.join(process.env.TEMP||root,'carestep-support-review');
 fs.mkdirSync(reviewDir,{recursive:true});
 await p.screenshot({path:path.join(reviewDir,'booking-'+width+'.png'),fullPage:true});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

 await openBooking('시간 겹침');
 await button('예약 저장').click();
 await p.locator('[data-su-message]').filter({hasText:'시간 겹침'}).waitFor();
 assert.equal(await form.locator('[name=title]').inputValue(),'시간 겹침');
 assert.equal(await form.locator('[data-time-start]').inputValue(),'14:00');
 assert.equal(await saved.getAttribute('data-booking'),savedId);
 assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_support_bookings').get().n,1);
 const discard=p.waitForEvent('dialog').then(dialog=>dialog.accept());
 await Promise.all([discard,button('닫기').click()]);

 await saved.click();
 await form.locator('[data-booking-more] summary').click();
 await button('예약 취소').click();
 await form.locator('[data-cancel-reason]').selectOption('other');
 await form.getByRole('textbox',{name:'기타 취소 사유',exact:true}).fill('검증 취소');
 await button('취소 확정').click();
 const cancelled=p.locator('.su-cancelled-list');
 await cancelled.locator('summary').click();
 const cancelledBooking=cancelled.locator('.su-cancelled').filter({hasText:'복부 초음파'});
 await cancelledBooking.waitFor();
 assert.equal(await cancelledBooking.getAttribute('data-booking'),savedId);
 assert.equal(await saved.count(),0);
 assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_support_allocations').get().n,0);
});
test('read-only mode hides mutations',async t=>{const p=await page(t,'bookings');await p.evaluate(()=>{view.dispose();actor='reader';view=ClinicSupport.mount(document.getElementById('root'),adapter,'bookings');view.open();});await p.waitForFunction(()=>!document.querySelector('.su').hasAttribute('aria-busy'));assert.equal(await p.locator('[data-act=new]').count(),0);assert.equal(await p.locator('[data-act=resources]').count(),0);});

for(const width of [390,1280])for(const [kind,title,clause] of [['admission','입원 동의서','입원 중 검사·치료·관찰 계획'],['discharge','퇴원 동의서','퇴원약·급여·상처·활동 관리'],['euthanasia','안락사 동의서','진행 과정·고통 최소화 계획']])test('new consent type saves, signs, reloads and prints '+kind+' '+width,async t=>{
 const p=await page(t,'consents',width);await fillConsent(p,kind);
 assert.equal(await p.locator('.su-document h1').innerText(),title);assert.match(await p.locator('.su-document').innerText(),new RegExp(clause));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 for(const k of ['oralExplained','costExplained','ownerConsented'])await p.locator('[name='+k+']').check();
 await draw(p,'doctor');await draw(p,'guardian');
 if(kind==='euthanasia'){
  await p.locator('[data-act=sign]').click();await p.waitForFunction(()=>document.querySelector('[data-consent-issues]').textContent.includes('최종 의사'));
  assert.equal(f.sqlite.prepare('SELECT status FROM care_support_consents').get().status,'draft');
  for(const k of ['authorityConfirmed','irreversibleConsented'])await p.locator('[name='+k+']').check();
 }
 await p.locator('[data-act=sign]').click();await p.locator('[data-act=copy]').waitFor();await p.locator('[data-act=back]').click();await p.locator('[data-consent]').click();await p.locator('[data-act=copy]').waitFor();
 assert.equal(await p.locator('.su-document h1').innerText(),title);assert.equal(await p.locator('.su-signatures polyline').count(),2);
 const row=f.sqlite.prepare('SELECT * FROM care_support_consents').get();const doc=JSON.parse(row.body_cipher.slice(4));assert.equal(doc.kind,kind);assert.equal(doc.generalAnesthesia,false);
 await p.locator('[data-act=print]').click();await p.waitForFunction(()=>!!document.querySelector('.su-print-frame')?.contentDocument?.querySelector('.su-document'));
 const frame=p.frames().find(x=>x!==p.mainFrame());assert.equal(await frame.locator('h1').innerText(),title);assert.match(await frame.locator('body').innerText(),new RegExp(clause));
 if(kind==='euthanasia'){assert.equal(doc.confirmations.irreversibleConsented,true);assert.match(await frame.locator('body').innerText(),/最終|최종 동의 확인 완료/);}
 if(width===1280){const dir=path.join(process.env.TEMP||root,'carestep-support-review');fs.mkdirSync(dir,{recursive:true});const printPage=await browser.newPage();t.after(()=>printPage.close());await printPage.setContent(await frame.content());await printPage.emulateMedia({media:'print'});await printPage.pdf({path:path.join(dir,kind+'.pdf'),preferCSSPageSize:true,printBackground:true});await p.screenshot({path:path.join(dir,kind+'.png'),fullPage:true});}
});
test('switching consent kind preserves entered content and custom title',async t=>{
 const p=await page(t);await p.locator('[data-act=new]').click();await p.locator('[name=patientName]').fill('유지할 환자');await p.locator('[name=method]').fill('직접 작성한 설명');await p.locator('[name=kind]').selectOption('admission');
 assert.equal(await p.locator('[name=title]').inputValue(),'입원 동의서');assert.equal(await p.locator('[name=method]').inputValue(),'직접 작성한 설명');assert.equal(await p.locator('[name=patientName]').inputValue(),'유지할 환자');
 await p.locator('[name=title]').fill('환자별 입퇴원 안내');await p.locator('[name=kind]').selectOption('discharge');assert.equal(await p.locator('[name=title]').inputValue(),'환자별 입퇴원 안내');
});
