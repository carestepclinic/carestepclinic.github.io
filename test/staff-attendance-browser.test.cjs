const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),http=require('node:http'),{Readable}=require('node:stream'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),apiRoot=process.env.TRAINING_WORKER_ROOT;let browser,server,url,base;const sessions=new Map();let serial=0;
test('leave preview retry preserves reason and unselected unchanged dates; refreshed changed schedules require reselection',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule('2026-12-10'));await f.post(schedule('2026-12-11'));await refreshDay(p,'2026-12-10');await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=to]').fill('2026-12-11');await p.locator('[name=to]').dispatchEvent('change');await p.locator('[data-leave-day="2026-12-11"]').waitFor();await p.locator('[data-leave-day="2026-12-11"]').uncheck();await p.locator('[name=leaveReason]').fill('입력 유지');await f.post({...schedule('2026-12-10'),revision:1,breakMinutes:30});await p.locator('dialog [type=submit]').click();await p.locator('[data-leave-load-error]').filter({hasText:'최신 상태'}).waitFor();assert.equal(await p.locator('[name=leaveReason]').inputValue(),'입력 유지');assert.equal(await p.locator('[data-leave-day]:checked').count(),0);assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[data-leave-day="2026-12-10"]').check();await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).leaves[0].minutes,510);
});
for(const width of [390,1440])test('leave close confirmation tracks real edits through failed reads and restores choices on retry '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p,date='2026-12-10';
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:'pristine-leave-retry',...schedule(date)})}),f.env,f.owner);
 await refreshDay(p,date);
 const d=p.locator('dialog.att-dialog'),retry=d.locator('[data-leave-refresh]'),day=d.locator('[data-leave-day="'+date+'"]'),reason=d.locator('[name=leaveReason]');
 await p.evaluate(()=>{
  const original=adapter.request;window.leaveReadFailure=false;
  adapter.request=(path,options)=>{
   if(window.leaveReadFailure&&path.includes('leavePreview=1'))throw Object.assign(Error('가상 근무표 연결 실패'),{status:503});
   return original(path,options);
  };
 });
 const open=async()=>{
  await p.locator('[data-leave-new]').click();
  await d.locator('[data-leave-day="'+date+'"]:checked').waitFor();
  assert.equal(await d.getAttribute('data-dirty'),'false');
 };
 const failRead=async()=>{
  await p.evaluate(()=>window.leaveReadFailure=true);
  await retry.click();
  await d.locator('[data-leave-load-error]').getByText('가상 근무표 연결 실패',{exact:true}).waitFor();
  await p.evaluate(()=>window.leaveReadFailure=false);
  assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 };
 await open();await failRead();
 assert.equal(await d.getAttribute('data-dirty'),'false');
 await d.locator('[data-close]').click();
 assert.equal(await p.locator('dialog').count(),0);

 await open();
 await day.uncheck();
 assert.equal(await d.getAttribute('data-dirty'),'true');
 await failRead();
 assert.equal(await d.getAttribute('data-dirty'),'true');
 await d.locator('[data-close]').click();
 await p.getByText('작성한 내용을 닫을까요?',{exact:true}).waitFor();
 await p.locator('[data-dialog-cancel]').click();
 await reason.fill('가상 작성 중 휴가 사유');
 await retry.click();
 await day.waitFor();
 assert.equal(await day.isChecked(),false);
 assert.equal(await reason.inputValue(),'가상 작성 중 휴가 사유');
 await day.check();
 await reason.clear();
 assert.equal(await d.getAttribute('data-dirty'),'false');
 await d.locator('[data-close]').click();
 assert.equal(await p.locator('dialog').count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.equal((await f.api()).leaves.length,0);
});

for(const width of [390,1440])test('leave colleague roster shares only availability and keeps leave filter and stats readable '+width,async t=>{
 const f=await fixture(t,width,'vet'),p=f.p;const post=b=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:'shared-leave-'+crypto.randomUUID(),...b})}),f.env,f.owner);await post(schedule('2026-12-10'));await post({action:'leave.submit',userId:'staff',type:'sick',part:'full',reason:'PRIVATE_REASON',days:[{date:'2026-12-10',scheduleRevision:1}]});await refreshDay(p,'2026-12-10');await p.locator('[data-roster-filter]').selectOption('leave');const txt=await p.locator('[data-roster]').innerText();assert.match(txt,/시험 직원/);assert.match(txt,/휴가/);assert.doesNotMatch(await p.locator('#root').innerText(),/PRIVATE_REASON|병가 ·|시험 직원 · 병가/);assert.equal(await p.locator('[data-leave-group]').count(),0);assert.ok(await p.locator('#root').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
});
for(const width of [390,1440])test('leave manager selects workdays, applies without extra approval and cancels restoring original schedule '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule('2026-12-10'));await f.post(schedule('2026-12-11'));await f.post({...schedule('2026-12-12'),kind:'holiday'});await refreshDay(p,'2026-12-10');const before=f.sqlite.prepare('SELECT * FROM care_staff_schedules ORDER BY work_date').all();await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=to]').fill('2026-12-12');await p.locator('[name=to]').dispatchEvent('change');await p.locator('[data-leave-day="2026-12-12"]:disabled').waitFor();assert.equal(await p.locator('[data-leave-day]:checked').count(),2);await p.locator('[data-leave-day="2026-12-11"]').uncheck();await p.locator('[name=leaveReason]').fill('개인 일정');assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));let r=await f.api();assert.equal(r.leaves.length,1);assert.equal(r.leaves[0].status,'approved');assert.equal(r.plans.find(x=>x.work_date==='2026-12-10').kind,'leave');assert.deepEqual(f.sqlite.prepare("SELECT * FROM care_staff_schedules WHERE work_date='2026-12-11'").get(),before[1]);await p.locator('.att-leave-panel summary').click();await p.locator('[data-leave-group]').click();await p.locator('[name=leaveAction] option[value="leave.cancel"]').waitFor({state:'attached'});assert.match(await p.locator('[data-leave-detail]').innerText(),/원래 근무표/);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));r=await f.api();assert.equal(r.leaves[0].status,'cancelled');assert.equal(r.plans.find(x=>x.work_date==='2026-12-10').start_at,before[0].start_at);assert.equal(r.items.length,0);
});
for(const width of [390,1440])test('leave staff half day proposal retains reason on failure and remains pending until manager approves '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p;await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({...schedule('2026-12-10'),requestKey:'seed-staff-plan'})}),f.env,f.owner);await refreshDay(p,'2026-12-10');await p.locator('[data-leave-new]').click();await p.locator('[data-leave-day]').waitFor();await p.locator('[name=leaveKind]').selectOption('am');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[name=remainStart]').fill('14:00');await p.locator('[data-leave-all]').click();await p.locator('[name=leaveReason]').fill('개인 휴가 사유');await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[name=remainStart]').inputValue(),'14:00');assert.equal(await p.locator('[name=leaveReason]').inputValue(),'개인 휴가 사유');assert.equal(await p.locator('[data-leave-day]:checked').count(),1);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const r=await f.api();assert.equal(r.leaves[0].status,'pending');assert.equal(r.plans[0].start_at,'2026-12-10T00:00:00.000Z');await p.locator('[data-leave-group]').click();await p.locator('[name=leaveAction] option[value="leave.withdraw"]').waitFor({state:'attached'});assert.equal(await p.locator('[name=leaveAction] option[value="leave.approve"]').count(),0);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).leaves[0].status,'withdrawn');
});
test('leave approval shows latest plan, rejects only with reason, and keeps reviewer draft on reload error',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule('2026-12-10'));const request=await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'leave.submit',userId:'staff',type:'annual',part:'full',days:[{date:'2026-12-10',scheduleRevision:1}],reason:'신청 이유',requestKey:'staff-leave-request'})}),f.env,f.staff);await refreshDay(p,'2026-12-10');await p.locator('[data-leave-group]').click();await p.locator('[name=leaveAction] option[value="leave.approve"]').waitFor({state:'attached'});await p.locator('[name=leaveAction]').selectOption('leave.reject');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[name=decisionReason]').fill('시간 확인 필요');await p.locator('[name=leaveAction]').selectOption('leave.approve');assert.equal(await p.locator('[name=decisionReason]').isVisible(),true);assert.equal(await p.locator('[name=decisionReason]').getAttribute('readonly'),'');await p.locator('[name=leaveAction]').selectOption('leave.reject');assert.equal(await p.locator('[name=decisionReason]').inputValue(),'시간 확인 필요');await p.evaluate(()=>{const real=adapter.request;let fail=true;adapter.request=async(path,o)=>{if(fail&&path.includes('leaveGroup=')){fail=false;throw Error('휴가 조회 시험 실패');}return real(path,o);};});await p.locator('[data-leave-review-retry]').click();await p.locator('[data-leave-review-error]').filter({hasText:'휴가 조회 시험 실패'}).waitFor();assert.equal(await p.locator('[name=decisionReason]').inputValue(),'시간 확인 필요');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[data-leave-review-retry]').click();await p.waitForFunction(()=>!document.querySelector('dialog [type=submit]').disabled);assert.equal(await p.locator('[name=leaveAction]').inputValue(),'leave.reject');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).leaves[0].status,'rejected');assert.equal((await f.api()).plans[0].revision,1);
});
for(const width of [390,1440])test('correction decision requires rejection reason and preserves draft through toggle and retry '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(record());await f.post({...record(),action:'request.submit',revision:1,outAt:'2026-12-07T11:00:00.000Z',reason:'누락 시간'});await refreshDay(p);const original=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();await p.locator('[data-request]').click();
 const decision=p.locator('dialog [name=decision]'),reason=p.locator('dialog [name=reason]'),save=p.locator('dialog [type=submit]');assert.equal(await reason.isVisible(),false);assert.equal(await save.isEnabled(),true);
 await decision.selectOption('reject');assert.equal(await reason.isVisible(),true);assert.equal(await reason.evaluate(e=>e.required),true);assert.equal(await save.isDisabled(),true);await reason.fill('   ');assert.equal(await save.isDisabled(),true);
 const posts=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);await p.locator('dialog form').dispatchEvent('submit');assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),posts);
 await reason.fill('퇴근 시간 재확인 필요');assert.equal(await save.isEnabled(),true);await decision.selectOption('approve');assert.equal(await reason.isVisible(),false);assert.equal(await reason.evaluate(e=>e.required),false);await decision.selectOption('reject');assert.equal(await reason.inputValue(),'퇴근 시간 재확인 필요');assert.equal(await save.isEnabled(),true);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
 await p.evaluate(()=>failPost=true);await save.click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await decision.inputValue(),'reject');assert.equal(await reason.inputValue(),'퇴근 시간 재확인 필요');assert.equal(await save.isEnabled(),true);assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),original);assert.equal(f.sqlite.prepare('SELECT status FROM care_staff_attendance_requests').get().status,'pending');
 await save.click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare('SELECT status FROM care_staff_attendance_requests').get().status,'rejected');assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),original);
});
before(async()=>{({fixture:base}=await import(pathToFileURL(path.join(apiRoot,'test/helpers/training-fixture.mjs')).href));server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://local');try{const match=u.pathname.match(/^\/test\/(\d+)\/attendance$/);if(match){const f=sessions.get(match[1]);if(!f)throw Error('session');let body='';for await(const chunk of req)body+=chunk;const result=await f.api(req.method,body?JSON.parse(body):null,u.search.slice(1),req.headers.accept);if(result instanceof Response){res.writeHead(result.status,Object.fromEntries(result.headers));Readable.fromWeb(result.body).pipe(res);return;}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return;}if(u.pathname==='/'){const id=u.searchParams.get('id');res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:8px;font-family:Arial,sans-serif}*{box-sizing:border-box}</style><link rel="stylesheet" href="/clinic-attendance.css"><div id="root"></div><script src="/clinic-dialog.js"></script><script src="/clinic-staff-essentials.js"></script><script src="/clinic-attendance.js"></script><script src="/practice-tools.js"></script><script>let identity='test',failPost=false,delayPost=0;const calls=[];const adapter={ready:()=>true,identity:()=>identity,can:()=>false,patient:()=>null,request:async(p,o={})=>{calls.push({p,o});if(o.method==='POST'){if(delayPost)await new Promise(r=>setTimeout(r,delayPost));if(failPost){failPost=false;throw Error('시험 연결 실패')}}const r=await fetch('/test/${id}'+p,o),d=r.ok&&o.readResponse?await o.readResponse(r):await r.json();if(!r.ok)throw Object.assign(Error(d.error),{status:r.status});return d;}};const view=${u.searchParams.has('shell')?'PracticeTools':'ClinicAttendance'}.mount(document.getElementById('root'),adapter);view.open();</script></html>`);return;}const file=path.join(root,u.pathname.slice(1));if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html; charset=utf-8':'text/plain');res.end(fs.readFileSync(file));}catch(e){res.writeHead(e.statusCode||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
async function fixture(t,width=1440,role='owner',shell=false){const f=base(t),source=fs.readFileSync(path.join(apiRoot,'worker.js'),'utf8');f.sqlite.exec(fs.readFileSync(path.join(apiRoot,'migrations/20261208_staff_attendance.sql'),'utf8'));f.sqlite.exec(fs.readFileSync(path.join(apiRoot,'migrations/20261208_staff_leave.sql'),'utf8'));f.sqlite.exec(fs.readFileSync(path.join(apiRoot,'migrations/20261022_practice_upgrade.sql'),'utf8'));f.clock='2026-12-08T00:00:00.000Z';class Clock extends Date{constructor(...a){super(...(a.length?a:[f.clock]));}static now(){return Date.parse(f.clock);}}Object.assign(f.c,{Date:Clock,Response,ReadableStream,json:()=>new Response(),patientDataEncrypt:async(_,s)=>'enc:'+s,patientDataDecrypt:async(_,s)=>s.slice(4),patientDataDecryptSafe:async(_,s)=>s?s.slice(4):'',shaHex:async s=>createHash('sha256').update(s).digest('hex')});vm.runInContext(source.slice(source.indexOf('/* STAFF_ATTENDANCE_START */'),source.indexOf('/* STAFF_ATTENDANCE_END */')),f.c);f.actor=f[role];f.api=(method='GET',body,query='month=2026-12',accept='application/json')=>f.c.staffAttendance(new Request('https://test.invalid/saas/attendance?'+query,{method,headers:{Accept:accept},...(method==='POST'?{body:JSON.stringify(body)}:{})}),f.env,f.actor);f.post=body=>f.api('POST',{requestKey:'fixture-'+(++serial),...body});const id=String(++serial);sessions.set(id,f);t.after(()=>sessions.delete(id));const p=await browser.newPage({viewport:{width,height:960}});p.setDefaultTimeout(6000);await p.route('**/*',route=>new URL(route.request().url()).origin===url?route.continue():route.abort());await p.goto(url+'/?id='+id+(shell?'&shell=1':''));await p.locator('.att-calendar').waitFor();await p.locator('[data-month]').fill('2026-12');await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);t.after(()=>p.close());return {...f,p,setClock:clock=>f.clock=clock};}
const schedule=(date='2026-12-07')=>({action:'schedule.save',userId:'staff',date,kind:'work',startAt:date+'T00:00:00.000Z',endAt:date+'T09:00:00.000Z',breakMinutes:60,revision:0});
async function holdPlanHours(p,failFirst=false){await p.evaluate(failFirst=>{const original=adapter.request;window.heldHoursCalls=0;adapter.request=async(path,o={})=>{if(path==='/attendance?settings=hours'){window.heldHoursCalls++;if(failFirst&&window.heldHoursCalls===1)throw Error('시험 진료시간 조회 실패');await new Promise(resolve=>window.releasePlanHours=resolve);}return original(path,o);};},failFirst);}
for(const width of [390,1440])test('plan hours delay permits manual editing and late result preserves draft and selected dates '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await putHours(f,hospitalHours());await f.post(schedule());await f.post(record());await refreshDay(p,'2026-12-08');const oldPlans=scheduleRows(f),oldRecords=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();await holdPlanHours(p);await p.locator('[data-plan]').click();
 assert.equal(await p.locator('[name=employee]').isEnabled(),true);assert.equal(await p.locator('[name=start]').isEnabled(),true);assert.equal(await p.locator('[name=method]').isEnabled(),true);assert.match(await p.locator('[data-targets]').innerText(),/불러오는 중.*직접 입력/);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
 await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=to]').fill('2026-12-10');await p.locator('[name=start]').fill('10:30');await planReady(p);await p.locator('[data-row="1"]').uncheck();assert.equal(await p.locator('[data-row]:checked').count(),2);assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.evaluate(()=>releasePlanHours());await p.waitForFunction(()=>!document.querySelector('[name=timeSource] [value=hospital]').disabled);
 assert.equal(await p.locator('[name=timeSource]').inputValue(),'manual');assert.equal(await p.locator('[name=start]').inputValue(),'10:30');assert.equal(await p.locator('[name=employee]').inputValue(),'staff');assert.equal(await p.locator('[data-row]:checked').count(),2);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'true');await p.locator('[data-close]').click();await p.getByRole('button',{name:'취소',exact:true}).click();assert.equal(await p.locator('[name=start]').inputValue(),'10:30');await savePlan(p);
 for(const old of oldPlans)assert.deepEqual(scheduleRows(f).find(x=>x.user_id===old.user_id&&x.work_date===old.work_date),old);assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),oldRecords);const added=scheduleRows(f).filter(x=>x.work_date>='2026-12-08');assert.deepEqual(added.map(x=>x.work_date),['2026-12-08','2026-12-10']);assert.ok(added.every(x=>x.start_at.endsWith('T01:30:00.000Z')));
});
test('plan hours untouched default waits safely and uses hospital settings when ready',async t=>{
 const f=await fixture(t),p=f.p,h=hospitalHours();h.week[2].start='11:00';await putHours(f,h);await refreshDay(p,'2026-12-08');await holdPlanHours(p);await p.locator('[data-plan]').click();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.evaluate(()=>releasePlanHours());await planReady(p);assert.equal(await p.locator('[name=timeSource]').inputValue(),'hospital');assert.match(await p.locator('[data-plan-preview]').innerText(),/11:00/);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal(scheduleRows(f).length,0);
});
test('plan manual save completes before hours response and closed dialog cannot affect next editor',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await refreshDay(p,'2026-12-08');await holdPlanHours(p);await p.locator('[data-plan]').click();await p.locator('[name=start]').fill('10:45');await savePlan(p);assert.equal(scheduleRows(f)[0].start_at,'2026-12-08T01:45:00.000Z');await p.locator('[data-plan-edit="owner"]').click();await p.locator('[name=rest]').fill('45');await p.evaluate(()=>releasePlanHours());await p.waitForFunction(()=>calls.some(x=>x.p==='/attendance?settings=hours'));assert.equal(await p.locator('[name=start]').inputValue(),'10:45');assert.equal(await p.locator('[name=rest]').inputValue(),'45');assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'true');assert.equal(scheduleRows(f).length,1);
});
test('plan hours retry does not block manual draft or duplicate pending requests',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await refreshDay(p,'2026-12-08');await holdPlanHours(p,true);await p.locator('[data-plan]').click();await p.locator('[data-hours-retry]').waitFor();await p.locator('[name=start]').fill('10:15');await planReady(p);await p.locator('[data-hours-retry]').click();await p.locator('[data-hours-retry]').click();assert.equal(await p.evaluate(()=>heldHoursCalls),2);assert.equal(await p.locator('[name=start]').isEnabled(),true);assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.evaluate(()=>releasePlanHours());await p.locator('[data-hours-retry]').waitFor({state:'detached'});assert.equal(await p.locator('[name=start]').inputValue(),'10:15');assert.equal(await p.locator('[name=timeSource]').inputValue(),'manual');assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'true');await savePlan(p);assert.equal(scheduleRows(f)[0].start_at,'2026-12-08T01:15:00.000Z');
});
for(const width of [390,1440])test('roster detail filters match work holiday and unregistered without changing monthly totals '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await seedRoster(f);await refreshDay(p,'2026-12-07');const original=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),stats=await p.locator('.att-stats').innerText(),summary=await p.locator('.att-summary').innerText(),callsBefore=await p.evaluate(()=>calls.length);
 for(const [kind,label] of [['work','시험 원장'],['holiday','시험 수의사'],['unregistered','시험 직원']]){await p.locator('[data-roster-filter]').selectOption(kind);assert.equal(await p.locator('[data-day-details] article').count(),1);assert.match(await p.locator('[data-day-details] article').innerText(),new RegExp(label));assert.equal(await p.locator('.att-stats').innerText(),stats);assert.equal(await p.locator('.att-summary').innerText(),summary);}
 assert.equal(await p.evaluate(()=>calls.length),callsBefore);await p.locator('[data-day="2026-12-08"]').click();await p.locator('[data-roster-filter]').selectOption('work');assert.equal(await p.locator('[data-day-details] article').count(),0);assert.match(await p.locator('[data-day-details]').innerText(),/이 조건에 해당하는 직원이 없습니다/);assert.match(stats,/근무·휴무 필터와 관계없이/);assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),original);
});
const record=(date='2026-12-07')=>({action:'record.save',userId:'staff',date,inAt:date+'T00:00:00.000Z',outAt:date+'T10:00:00.000Z',breakMinutes:60,note:'시험 메모',reason:'누락 등록',revision:0});
for(const width of [390,1440])test('fill selection summarizes exact months and selects only empty dates by month '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post({...schedule('2026-10-01'),kind:'holiday'});await f.post(record());await f.post({...record('2026-12-08'),inAt:'2026-12-07T15:00:00.000Z',outAt:'2026-12-08T00:00:00.000Z',breakMinutes:0});const before=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),oldPlans=scheduleRows(f),oldRecords=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();await refreshDay(p);await p.locator('[data-fill-holidays]').click();await planReady(p);
 assert.equal(await p.locator('[data-fill-summary]').innerText(),'2026년 10월, 2026년 12월 · 2개월 · 직원 3명');assert.equal(await p.locator('[data-prefill]').isVisible(),false);assert.equal(await p.locator('[data-fill-select=""]').isDisabled(),true);await p.locator('[data-fill-clear=""]').click();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.match(await p.locator('[data-targets]').innerText(),/선택한 날짜가 없습니다/);assert.equal(await p.locator('[data-fill-clear=""]').isDisabled(),true);await p.locator('[data-fill-select="2026-10"]').click();assert.equal(await p.locator('[data-row]:checked').count(),92);assert.match(await p.locator('[data-fill-count="2026-12"]').innerText(),/^0 \/ 91/);assert.equal(await p.locator('[data-fill-select="2026-10"]').isDisabled(),true);
 const row=p.locator('[data-row]:checked').first();await row.uncheck();assert.equal(await p.locator('[data-fill-select="2026-10"]').isDisabled(),false);await p.locator('[data-fill-select="2026-10"]').click();assert.equal(await p.locator('[data-row]:checked').count(),92);assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),before);assert.equal(await p.locator('dialog').count(),1);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS){await p.locator('[data-fill-summary]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'fill-selection-'+width+'.png')});}await savePlan(p);
 for(const old of oldPlans)assert.deepEqual(scheduleRows(f).find(x=>x.user_id===old.user_id&&x.work_date===old.work_date),old);assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),oldRecords);assert.equal(scheduleRows(f).filter(x=>x.work_date.startsWith('2026-10')).length,93);assert.equal(scheduleRows(f).filter(x=>x.work_date.startsWith('2026-12')).length,1);await p.locator('[data-fill-holidays]').click();await planReady(p);assert.equal(await p.locator('[data-fill-select="2026-10"]').count(),0);assert.equal(await p.locator('[data-row]:checked').count(),91);
});
test('fill completion distinguishes no registered month, complete range, deselection and selection restored',async t=>{
 const f=await fixture(t),p=f.p;await p.locator('[data-fill-holidays]').click();await planReady(p);assert.match(await p.locator('[data-targets]').innerText(),/등록된 근무표가 없습니다/);assert.equal(await p.locator('[data-fill-selection]').isVisible(),false);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('2026-12-01');await p.locator('[name=to]').fill('2026-12-02');await planReady(p);assert.match(await p.locator('[data-fill-summary]').innerText(),/2026-12-01 ~ 2026-12-02 · 직원 3명/);await savePlan(p);await p.locator('[data-fill-holidays]').click();await planReady(p);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');await p.locator('[data-fill-clear=""]').click();await p.locator('[data-fill-select=""]').click();assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);
 await p.locator('[data-fill-holidays]').click();await planReady(p);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('2026-12-01');await p.locator('[name=to]').fill('2026-12-02');await planReady(p);assert.match(await p.locator('[data-targets]').innerText(),/채울 빈 날짜가 없습니다.*기존 6건/);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[data-fill-selection]').isVisible(),false);
});
test('fill bulk selection cannot select records protected after a conflict',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await p.locator('[data-user]').selectOption('staff');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-fill-holidays]').click();await planReady(p);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('2026-12-07');await p.locator('[name=to]').fill('2026-12-09');await planReady(p);await f.post({...record('2026-12-08'),inAt:'2026-12-07T15:00:00.000Z',outAt:'2026-12-08T00:00:00.000Z',breakMinutes:0});const oldRecords=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();await p.locator('dialog [type=submit]').click();await p.locator('[data-keep-plan]').waitFor();assert.equal(await p.locator('[data-fill-clear=""]').isDisabled(),true);await p.locator('[data-keep-plan]').click();assert.equal(await p.locator('[data-plan-preview] input[aria-label*="2026-12-08"]').count(),0);await p.locator('[data-fill-clear=""]').click();await p.locator('[data-fill-select=""]').click();assert.equal(await p.locator('[data-row]:checked').count(),1);await savePlan(p);assert.ok(!scheduleRows(f).some(x=>x.work_date==='2026-12-08'));assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),oldRecords);
});
test('fill controls stay disabled while saving and partial retry preserves completed rows',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await p.locator('[data-user]').selectOption('staff');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-fill-holidays]').click();await planReady(p);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('2026-12-08');await p.locator('[name=to]').fill('2026-12-10');await planReady(p);await p.evaluate(()=>{delayPost=200;const original=adapter.request;let n=0;adapter.request=async(path,o={})=>{if(o.method==='POST'&&++n===2)throw Error('일부 저장 실패');return original(path,o);};});await p.locator('dialog [type=submit]').click();assert.equal(await p.locator('[data-fill-clear=""]').isDisabled(),true);await p.locator('[data-error]').filter({hasText:'일부 저장 실패'}).waitFor();await p.locator('[data-fill-clear=""]').click();await p.locator('[data-fill-select=""]').click();assert.equal(await p.locator('[data-row]:checked').count(),2);await savePlan(p);assert.equal(scheduleRows(f).length,4);assert.equal(f.sqlite.prepare("SELECT count(*) n FROM care_staff_attendance_audit WHERE action='schedule.save'").get().n,4);
});
test('fill exceeding 500 can select one month without changing date inputs or guards',async t=>{
 const f=await fixture(t),p=f.p;for(const m of ['01','02','03','04','05','06','07'])await f.post(schedule('2026-'+m+'-01'));await refreshDay(p);await p.locator('[data-fill-holidays]').click();await planReady(p);assert.match(await p.locator('[data-targets]').innerText(),/500건.*월별 선택/);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-fill-clear=""]').click();await p.locator('[data-fill-select="2026-01"]').click();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),false);assert.equal(await p.locator('[name=fillScope]').inputValue(),'registered');assert.equal(await p.locator('[data-row]:checked').count(),92);assert.equal(scheduleRows(f).length,7);
});
for(const width of [390,1440])test('calendar, scheduled overtime approval and month stats '+width,async t=>{const f=await fixture(t,width);await f.post(schedule());await f.post(record());const p=f.p;await p.locator('[data-refresh]').click();await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-review]').waitFor();assert.match(await p.locator('[data-day-details]').innerText(),/계획 초과 1시간 0분/);await p.locator('[data-review]').click();await p.locator('.att-dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));await p.locator('.att-chip.confirmed').first().waitFor({state:'attached'});assert.match(await p.locator('.att-stats').innerText(),/1시간 0분/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-'+width+'.png'),fullPage:true});});
test('self clock records server timestamps, double clicks do not duplicate',async t=>{const f=await fixture(t,390,'staff'),p=f.p;assert.equal(await p.locator('[data-plan]').count(),0);await p.evaluate(()=>delayPost=80);await p.locator('[data-clock]').click();await p.getByRole('button',{name:'퇴근 기록',exact:true}).waitFor();assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,1);await p.locator('[data-clock]').click();await p.locator('[name=breakMinutes]').fill('0');await p.locator('dialog [type=submit]').click();await p.getByRole('button',{name:'내 기록 보기',exact:true}).waitFor();assert.equal(f.sqlite.prepare('SELECT original_in FROM care_staff_attendance').get().original_in,'2026-12-08T00:00:00.000Z');});
test('schedule range registers weekdays, keeps existing schedules and supports explicit holidays',async t=>{const f=await fixture(t),p=f.p;await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=from]').fill('2026-12-07');await p.locator('[name=to]').fill('2026-12-09');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_schedules').get().n,3);await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=from]').fill('2026-12-10');await p.locator('[name=to]').fill('2026-12-10');await p.locator('[name=kind]').selectOption('holiday');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT kind FROM care_staff_schedules WHERE work_date='2026-12-10'").get().kind,'holiday');});
test('failed manual save keeps inputs, retry saves once and navigation protects draft',async t=>{const f=await fixture(t),p=f.p;await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-manual]').click();await p.locator('[data-manual-employee]').selectOption('owner');await p.locator('[name=reason]').fill('누락된 기록 보완');await p.locator('[name=note]').fill('보존할 내용');await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[name=note]').inputValue(),'보존할 내용');assert.equal(await p.evaluate(()=>view.leave(()=>{})),false);await p.locator('[data-dialog-cancel]').click();assert.equal(await p.locator('[name=note]').inputValue(),'보존할 내용');await p.locator('.att-dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,1);});
test('employee correction stays pending and manager sees the request',async t=>{const f=await fixture(t,390,'staff'),p=f.p;await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-edit]').click();await p.locator('[name=reason]').fill('출근 누락');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);assert.match(await p.locator('[data-day-details]').innerText(),/승인 대기/);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,0);});
test('staff without clinical permissions can open attendance through practice shell',async t=>{const f=await fixture(t,390,'staff',true);assert.equal(await f.p.locator('[data-tab=attendance]').count(),1);assert.equal(await f.p.locator('.att-calendar').count(),1);});
test('scope change discards modal and stale request cannot show previous account data',async t=>{const f=await fixture(t),p=f.p;await p.locator('[data-manual]').click();await p.locator('[data-manual-employee]').selectOption('owner');await p.locator('[name=note]').fill('이전 계정 메모');await p.evaluate(()=>{identity='changed';view.open();});await p.waitForFunction(()=>!document.querySelector('dialog'));assert.doesNotMatch(await p.locator('body').innerText(),/이전 계정 메모/);});

test('partially saved schedule retry tracks employee and preserves completed dates',async t=>{const f=await fixture(t),p=f.p;await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=from]').fill('2026-12-07');await p.locator('[name=to]').fill('2026-12-08');await p.evaluate(()=>{const original=adapter.request;let n=0;adapter.request=async(path,o={})=>{if(o.method==='POST'&&++n===2)throw Error('일부 저장 실패');return original(path,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'일부 저장 실패'}).waitFor();assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_schedules').get().n,1);await p.locator('[name=employee]').selectOption('vet');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT count(*) n FROM care_staff_schedules WHERE user_id='vet'").get().n,2);});
test('history shows before and after in readable labels without internal identifiers',async t=>{const f=await fixture(t),p=f.p;await f.post(record());await f.post({...record(),revision:1,outAt:'2026-12-07T11:00:00.000Z',reason:'퇴근 정정'});await p.locator('[data-refresh]').click();await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-history]').click();await p.locator('[data-history-body]').filter({hasText:'변경 전'}).waitFor();const text=await p.locator('[data-history-body]').innerText();assert.match(text,/2026-12-07 19:00/);assert.match(text,/2026-12-07 20:00/);assert.doesNotMatch(text,/note_cipher|enc:|operation_id/);});

for(const [width,role] of [[390,'staff'],[1440,'owner'],[780,'vet']])test('calendar day links only authorized leave details and keeps closed dates read only '+width,async t=>{
 const f=await fixture(t,width,role),p=f.p,month='2026-11',date=month+'-20';
 const owner=(body,query='')=>f.c.staffAttendance(new Request('https://test.invalid/attendance?'+query,body?{method:'POST',body:JSON.stringify({...body,requestKey:crypto.randomUUID()})}:undefined),f.env,f.owner);
 await owner(schedule(date));
 await owner({action:'leave.submit',userId:'staff',type:'sick',part:'full',days:[{date,scheduleRevision:1}],reason:'가상 승인 휴가 사유'});
 const group=(await owner(null,'month='+month)).leaves[0].groupId;
 const read=()=>owner(null,'settings=operations&month='+month),open=await read();
 await owner({action:'month.close',month,revision:open.revision,token:open.token,reason:'가상 마감',ackIssues:true});
 const before=await read();
 await p.locator('[data-month]').fill(month);await p.locator('[data-month]').dispatchEvent('change');
 await p.locator('[data-day="'+date+'"]').click();
 if(role==='owner')await p.locator('[data-user]').selectOption('staff');
 const day=p.locator('[data-day-details]'),link=day.locator('[data-day-leave-group="'+group+'"]');
 if(role==='vet'){
  await p.locator('[data-roster]').getByText('시험 직원',{exact:true}).waitFor();
  assert.equal(await link.count(),0);
  assert.doesNotMatch(await p.locator('#root').innerText(),/가상 승인 휴가 사유/);
 }else{
  await day.getByText('근무표: 병가',{exact:true}).waitFor();
  assert.equal(await p.locator('.att-leave-panel details').evaluate(el=>el.open),false);
  await link.click();
  const dialog=p.locator('dialog.att-dialog');
  await dialog.getByRole('heading',{name:'휴가 상세',exact:true}).waitFor();
  await dialog.getByText('신청 사유: 가상 승인 휴가 사유',{exact:true}).waitFor();
  assert.match(await dialog.locator('[data-leave-review-error]').innerText(),/읽기 전용/);
  assert.equal(await dialog.locator('[name=leaveAction]').isVisible(),false);
  assert.equal(await dialog.locator('[type=submit]').isVisible(),false);
  await dialog.locator('[data-close]').click();
  assert.equal(await link.evaluate(el=>document.activeElement===el),true);
 }
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.deepEqual((await read()).snapshot,before.snapshot);
});

for(const width of [390,1440])test('calendar leave detail identifies the chosen date and the scope of a multi-day action '+width,async t=>{
 const f=await fixture(t,width),p=f.p,first='2026-12-10',date='2026-12-11';
 await f.post(schedule(first));await f.post(schedule(date));
 await f.post({action:'leave.submit',userId:'staff',type:'sick',part:'full',days:[{date:first,scheduleRevision:1},{date,scheduleRevision:1}],reason:'가상 이틀 병가'});
 await refreshDay(p,date);
 await p.locator('[data-user]').selectOption('staff');
 const day=p.locator('[data-day-details]'),monthly=p.locator('.att-leave-panel details'),link=day.locator('[data-day-leave-group]');
 assert.equal(await monthly.evaluate(el=>el.open),false);
 await link.click();
 const dialog=p.locator('dialog.att-dialog'),table=dialog.locator('[data-leave-detail] table'),action=dialog.locator('[name=leaveAction]'),scope=dialog.locator('[data-leave-scope]');
 await table.waitFor();
 await dialog.getByText('달력에서 선택한 날짜 · '+date,{exact:true}).waitFor();
 const row=table.locator('tr[aria-current=date]');
 assert.equal(await row.count(),1);
 assert.match(await row.innerText(),new RegExp(date));
 assert.match(await row.innerText(),/선택한 날짜/);
 await action.selectOption('leave.adjust');
 assert.equal(await scope.innerText(),'정정할 날짜를 선택해주세요.');
 await dialog.locator('[data-adjust-date]').last().check();
 assert.equal(await scope.innerText(),'선택한 1일만 정정합니다.');
 assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
 await action.selectOption('leave.cancel');
 assert.equal(await scope.innerText(),'이 처리는 휴가 신청 전체 2일에 적용됩니다.');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 await dialog.locator('[type=submit]').click();
 await day.getByRole('button',{name:/휴가 취소 휴가 상세/}).waitFor();
 assert.equal(await monthly.evaluate(el=>el.open),false);
 assert.equal(await p.locator('[data-day="'+date+'"][aria-pressed=true]').count(),1);
 const saved=(await f.api()).leaves;
 assert.equal(saved.length,2);
 assert.ok(saved.every(row=>row.status==='cancelled'));
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

for(const [width,role] of [[390,'staff'],[1440,'owner']])test('closed month permits authorized leave detail as read-only '+width,async t=>{
 const f=await fixture(t,width,role),p=f.p,month='2026-11',date=month+'-20';
 const owner=(body,query='')=>f.c.staffAttendance(new Request('https://test.invalid/attendance?'+query,body?{method:'POST',body:JSON.stringify({...body,requestKey:crypto.randomUUID()})}:undefined),f.env,f.owner);
 await owner(schedule(date));
 await owner({action:'leave.submit',userId:'staff',type:'sick',part:'full',days:[{date,scheduleRevision:1}],reason:'가상 승인 휴가 사유'});
 const group=(await owner(null,'month='+month)).leaves[0].groupId;
 const op=()=>owner(null,'settings=operations&month='+month),open=await op();
 await owner({action:'month.close',month,revision:open.revision,token:open.token,reason:'가상 마감',ackIssues:true});
 const before=await op();
 await assert.rejects(f.c.staffAttendance(new Request('https://test.invalid/attendance?leaveGroup='+encodeURIComponent(group)),f.env,f.vet),e=>e.statusCode===403);
 await p.locator('[data-month]').fill(month);await p.locator('[data-month]').dispatchEvent('change');
 const panel=p.locator('.att-leave-panel details');await panel.locator('summary').click();
 const posts=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);
 await panel.getByRole('button',{name:'상세',exact:true}).click();
 const d=p.locator('dialog');
 await d.getByRole('heading',{name:'휴가 상세',exact:true}).waitFor();
 assert.match(await d.locator('[data-leave-detail]').innerText(),/가상 승인 휴가 사유/);
 assert.match(await d.locator('[data-leave-detail]').innerText(),/2026-11-20 · 마감/);
 assert.match(await d.locator('[data-leave-review-error]').innerText(),/읽기 전용/);
 assert.equal(await d.locator('[name=leaveAction]').isVisible(),false);
 assert.equal(await d.locator('[type=submit]').isVisible(),false);
 await d.locator('form').dispatchEvent('submit');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),posts);
 await d.locator('[data-close]').click();await d.waitFor({state:'detached'});
 assert.deepEqual((await op()).snapshot,before.snapshot);
});

for(const width of [390,1440])test('leave list stays open after the final approval and respects manual folding on refresh '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-10';
 await f.post(schedule(date));
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'leave.submit',userId:'staff',type:'sick',part:'full',days:[{date,scheduleRevision:1}],reason:'가상 승인 요청',requestKey:crypto.randomUUID()})}),f.env,f.staff);
 await refreshDay(p,date);
 const panel=p.locator('.att-leave-panel details'),state=panel.locator('.att-leave-state');
 assert.equal(await panel.evaluate(x=>x.open),true);
 assert.equal(await state.innerText(),'승인 대기');
 await panel.getByRole('button',{name:'검토',exact:true}).click();
 const dialog=p.locator('dialog');
 await dialog.locator('[name=leaveAction] option[value="leave.approve"]').waitFor({state:'attached'});
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 await panel.getByText('승인 완료',{exact:true}).waitFor();
 assert.equal(await panel.evaluate(x=>x.open),true);
 assert.equal(await panel.getByRole('button',{name:'상세',exact:true}).evaluate(x=>x===document.activeElement),true);
 const approved=(await f.api()).leaves;
 assert.equal(approved[0].status,'approved');
 const refresh=async()=>{
  await p.locator('[data-refresh]').click();
  await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 };
 await refresh();assert.equal(await panel.evaluate(x=>x.open),true);
 await panel.locator('summary').click();
 await refresh();assert.equal(await panel.evaluate(x=>x.open),false);
 await panel.locator('summary').click();
 await refresh();await panel.getByText('승인 완료',{exact:true}).waitFor();
 assert.deepEqual((await f.api()).leaves,approved);
});

test('mixed-month leave permits only open dates to be corrected from the open month',async t=>{
 const f=await fixture(t),p=f.p,month='2026-11',closedDate=month+'-30',openDate='2026-12-01';
 await f.post(schedule(closedDate));await f.post(schedule(openDate));
 await f.post({action:'leave.submit',userId:'staff',type:'sick',part:'full',days:[closedDate,openDate].map(date=>({date,scheduleRevision:1}))});
 const readClosed=()=>f.api('GET',null,'settings=operations&month='+month),closing=await readClosed();
 await f.post({action:'month.close',month,revision:closing.revision,token:closing.token,reason:'가상 마감',ackIssues:true});
 const before=(await readClosed()).snapshot;
 await refreshDay(p,openDate);
 const panel=p.locator('.att-leave-panel details');await panel.locator('summary').click();
 await panel.getByRole('button',{name:'상세',exact:true}).click();
 const d=p.locator('dialog'),options=d.locator('[name=leaveAction] option');
 await options.waitFor({state:'attached'});
 assert.deepEqual(await options.evaluateAll(xs=>xs.map(x=>x.value)),['leave.adjust']);
 assert.equal(await d.locator('[data-adjust-date]').count(),1);
 assert.match(await d.locator('[data-adjust-dates]').innerText(),/2026-12-01/);
 await d.locator('[data-adjust-date]').check();
 await d.locator('[name=leaveDisposition]').selectOption('cancel');
 await d.locator('[name=decisionReason]').fill('미마감 날짜만 정정');
 await d.locator('[type=submit]').click();
 await d.waitFor({state:'detached'});
 assert.equal((await f.api()).leaves.find(x=>x.date===openDate).status,'cancelled');
 assert.deepEqual((await readClosed()).snapshot,before);
});

test('closed attendance rounds display and download their own frozen values on mobile',async t=>{
 const f=await fixture(t,390),p=f.p,month='2026-11',date=month+'-20';
 const read=()=>f.api('GET',null,'month='+month+'&settings=operations');
 const closeMonth=async()=>{const o=await read();await f.post({action:'month.close',month,revision:o.revision,token:o.token,reason:'가상 마감',ackIssues:true});};
 await f.post(schedule(date));
 await f.post({action:'leave.submit',userId:'staff',type:'annual',part:'am',days:[{date,scheduleRevision:1,startAt:date+'T04:00:00.000Z',endAt:date+'T09:00:00.000Z',breakMinutes:0}]});
 await f.post({...record(date),inAt:date+'T02:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:0});
 await p.locator('[data-month]').fill(month);await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('.att-work-inbox summary').click();
 const issue=p.locator('.att-issue-list > div').filter({hasText:'휴가와 실제 근무 겹침 · 120분'});
 await issue.getByRole('button',{name:'확인',exact:true}).click();
 await p.getByRole('heading',{name:'휴가와 실제 근무 확인',exact:true}).waitFor();
 assert.equal(await p.locator('dialog [type=submit]').isVisible(),false);
 await p.locator('[data-overlap-day]').click();
 await closeMonth();const closed=await read();
 await f.post({action:'month.reopen',month,revision:closed.revision,reason:'가상 마감 해제'});
 await f.post({...record(date),inAt:date+'T04:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:0,revision:1});
 await closeMonth();
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-operations]').click();
 await p.getByText('월 마감본 · 2차',{exact:true}).click();
 const cases=[{i:0,hours:7,mins:420},{i:1,hours:5,mins:300}];
 for(const {i,hours,mins} of cases){
  const button=p.locator('[data-ops-archive="'+i+'"]'),archive=button.locator('xpath=..');
  await archive.locator(':scope > summary').click();
  await archive.getByRole('cell',{name:hours+'시간 0분',exact:true}).waitFor();
  const received=p.waitForEvent('download');await button.click();const download=await received;
  assert.equal(download.suggestedFilename(),'근태-마감 '+(i+1)+'차-'+month+'.csv');
  const chunks=[];for await(const part of await download.createReadStream())chunks.push(part);
  const csv=Buffer.concat(chunks).toString('utf8');
  assert.ok(csv.includes(',"'+mins+'",'));
  assert.equal(csv.includes('휴가와 실제 근무 겹침 · 120분'),i===0);
 }
});

for(const width of [390,1440])test('long leave registration uses the selected date and protects existing shifts '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-10';
 await f.post(schedule(date));await refreshDay(p,date);
 const saved=f.sqlite.prepare('SELECT * FROM care_staff_schedules').all();
 await p.locator('[data-long-leave]').click();
 await p.locator('[name=periodUser]').selectOption('staff');
 await p.locator('[data-period-new]').click();
 const from=p.locator('[name=periodFrom]');
 assert.equal(await from.inputValue(),date);
 assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);
 await from.fill('2026-12-09');
 assert.equal(await from.inputValue(),'2026-12-09');
 await from.fill(date);
 await p.locator('[name=periodReturn]').fill('2027-03-01');
 await p.locator('[name=periodReason]').fill('가상 장기 휴직 승인');
 await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();
 await p.locator('dialog [data-error]').filter({hasText:'시험 연결 실패'}).waitFor();
 assert.equal(await p.locator('[name=periodReason]').inputValue(),'가상 장기 휴직 승인');
 await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
 assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_schedules').all(),saved);
 await p.locator('.att-work-inbox summary').click();
 await p.getByText(/장기 휴직 기간의 근무표·출퇴근 확인/).waitFor();
 await p.locator('[data-plan]').click();
 await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=from]').fill('2026-12-11');
 await p.locator('[name=to]').fill('2026-12-11');
 await p.locator('[data-plan-excluded] summary').click();
 await p.locator('[data-plan-preview]').getByText('장기 휴직 기간',{exact:true}).waitFor();
 assert.ok(await p.locator('dialog [type=submit]').isDisabled());
});
test('approved leave can change pay and cancel for the selected date inside its existing dialog',async t=>{
 const f=await fixture(t,390),p=f.p,dates=['2026-12-10','2026-12-11'];
 for(const d of dates)await f.post(schedule(d));
 await f.post({action:'leave.submit',userId:'staff',type:'other',category:'parental',paid:'review',part:'full',days:dates.map(date=>({date,scheduleRevision:1}))});
 await refreshDay(p,dates[0]);
 const open=async()=>{const list=p.locator('.att-leave-panel details');if(!await list.evaluate(el=>el.open))await list.locator('summary').click();await p.locator('[data-leave-group]').click();await p.locator('[name=leaveAction]').selectOption('leave.adjust');};
 await open();
 const d=p.locator('dialog');
 assert.equal(await d.locator('[data-adjust-date]:checked').count(),0);
 await d.getByRole('checkbox',{name:/2026-12-10/}).check();
 await d.locator('[name=leaveDisposition]').selectOption('pay');
 await d.locator('[name=leavePay]').selectOption('paid');
 await d.locator('[name=decisionReason]').fill('가상 유급 확인');
 await d.locator('[type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
 const period=await f.api();assert.equal(period.leaves[0].paid,'paid');assert.equal(period.leaves[1].paid,'review');
 await open();await d.getByRole('checkbox',{name:/2026-12-10/}).check();
 await d.locator('[name=leaveDisposition]').selectOption('cancel');
 await d.locator('[name=decisionReason]').fill('가상 휴가일 정정');
 await d.locator('[type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog'));
 const final=await f.api();assert.equal(final.leaves[0].status,'cancelled');assert.equal(final.leaves[1].status,'approved');
});

test('long leave evidence displays credited periods without writing annual allowances',async t=>{
 const f=await fixture(t,390),p=f.p;
 await f.post({action:'profile.save',revision:0,reason:'가상 가입',profile:{userId:'staff',kind:'employee',joined:'2026-04-01',left:'',reviewOn:'',weeklyHours:40,weeklyHoliday:0,note:''}});
 await f.post({action:'leave.period.save',revision:1,period:{userId:'staff',from:'2026-10-01',returnOn:'2027-02-01',category:'parental',paid:'review'},reason:'가상 휴직'});
 await allowanceOpen(p);await p.locator('[data-allowance-new]').click();
 await p.getByText('연차 부여 예정과 산정 근거',{exact:true}).click();
 await p.locator('[name=estimateWorker]').selectOption('staff');
 await p.locator('[name=estimateDay]').fill('2027-04-01');
 await p.locator('[data-estimate-evidence]').click();
 await p.locator('[data-estimate-evidence-result]').getByText('육아휴직 · 2026-10-01 ~ 2027-01-31 · 출근으로 보는 기간',{exact:true}).waitFor();
 assert.equal((await f.api('GET',null,'settings=allowance&year=2026')).accounts.length,0);
});
test('month-end schedule preview blocks a shift crossing into next month leave',async t=>{
 const f=await fixture(t,390),p=f.p;
 await f.post({action:'leave.period.save',revision:0,period:{userId:'staff',from:'2027-01-01',returnOn:'2027-02-01',category:'parental',paid:'review'},reason:'가상 새해 휴직'});
 await refreshDay(p,'2026-12-31');await p.locator('[data-plan]').click();
 await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=from]').fill('2026-12-31');await p.locator('[name=to]').fill('2026-12-31');
 await p.locator('[name=start]').fill('22:00');await p.locator('[name=end]').fill('06:00');await p.locator('[name=overnight]').check();
 await p.locator('[data-plan-excluded] summary').click();
 await p.locator('[data-plan-preview]').getByText('장기 휴직 기간',{exact:true}).waitFor();
 assert.ok(await p.locator('dialog [type=submit]').isDisabled());
});

test('rehire grant requires the selected previous balance and manager confirmation on mobile',async t=>{
 const f=await fixture(t,390),p=f.p,vault='settings=allowance&year=2026&userId=staff';
 await f.post({action:'profile.save',revision:0,reason:'가상 가입',profile:{userId:'staff',kind:'employee',joined:'2026-01-01',left:'2026-09-30',reviewOn:'',weeklyHours:40,weeklyHoliday:0,note:''}});
 await f.post({action:'allowance.save',revision:0,accounts:[{userId:'staff',year:'2026',from:'2026-01-01',to:'2026-12-31',base:5,carry:0,adjustment:0,reason:'가상 부여'}]});
 const old=(await f.api('GET',null,vault)).accounts[0];
 const store=await f.c.attendanceOpsStore(f.env,f.owner);
 const model=store.body.profiles[0];
 model.priorEmployments=[{joined:model.joined,left:model.left}];model.joined='2026-11-01';model.left='';model.employmentId='emp_synthetic';
 f.sqlite.prepare('UPDATE care_calc_presets SET body_cipher=?,revision=revision+1 WHERE id=?').run('enc:'+JSON.stringify(store.body),store.id);
 await allowanceOpen(p);await p.locator('[data-allowance-new]').click();
 await p.locator('[name=grantFrom]').fill('2026-11-01');
 await p.locator('[name=grantTo]').fill('2027-10-31');
 const staff=p.locator('[data-allowance-row=staff]');
 await p.locator('[data-allowance-none]').click();await staff.locator('[data-allowance-chosen]').check();
 await staff.locator('[data-base]').fill('2');await staff.locator('[data-carry]').fill('3');
 await p.locator('[name=grantReason]').fill('가상 승계 확인');
 await staff.locator('[data-carry-source]').selectOption(old.id);
 const submit=p.locator('dialog [type=submit]');
 assert.ok(await submit.isDisabled());
 await staff.locator('[data-carry-confirm]').check();assert.ok(await submit.isEnabled());
 await submit.click();
 await p.getByText(/승계한 일수 3일/).waitFor();
 const saved=(await f.api('GET',null,vault)).accounts;
 assert.equal(saved.find(x=>x.id===old.id).remaining,2);
 assert.equal(saved.find(x=>x.id!==old.id).carrySourceId,old.id);
});

async function refreshDay(p,date='2026-12-07'){await p.locator('[data-refresh]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-day="'+date+'"]').click();}
for(const width of [390,1440])test('monthly attendance removes denied employee results and opens own attendance on the selected date '+width,async t=>{
 const f=await fixture(t,width),p=f.p,note='가상 동료만 보는 근태 메모',date='2026-12-07';
 await f.post({...record(),userId:'vet',note});await f.post({...record(),userId:'owner'});
 await refreshDay(p,date);
 await p.locator('[data-user]').selectOption('vet');
 await p.locator('[data-day-details]').getByText(note,{exact:true}).waitFor();
 for(const session of sessions.values())if(session.sqlite===f.sqlite)session.actor={...session.staff,user_id:session.owner.user_id};
 await p.locator('[data-refresh]').click();
 const own=p.getByRole('button',{name:'내 근태 보기',exact:true});
 await own.waitFor();
 assert.equal(await p.getByText(note,{exact:true}).count(),0);
 assert.equal(await p.locator('[data-day-details]').count(),0);
 assert.doesNotMatch(await p.locator('.att-status').innerText(),/이전 조회 결과/);
 await own.click();
 await p.locator('[data-day-details] h4').filter({hasText:date+' · 내 출퇴근 상세'}).waitFor();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-12');
 assert.equal(await p.locator('[data-user]').count(),0);
 assert.equal(await p.getByText(note,{exact:true}).count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});
test('monthly attendance retains previously authorized results on a temporary connection failure',async t=>{
 const f=await fixture(t),p=f.p,note='가상 근태 메모';
 await f.post({...record(),userId:'vet',note});await refreshDay(p);
 await p.locator('[data-user]').selectOption('vet');
 await p.locator('[data-day-details]').getByText(note,{exact:true}).waitFor();
 await p.evaluate(()=>{
  const request=adapter.request;
  adapter.request=(path,options)=>path.includes('&userId=vet')?Promise.reject(Error('가상 연결 실패')):request(path,options);
 });
 await p.locator('[data-refresh]').click();
 await p.locator('.att-status').filter({hasText:'이전 조회 결과입니다.'}).waitFor();
 assert.equal(await p.locator('[data-day-details]').getByText(note,{exact:true}).isVisible(),true);
 assert.equal(await p.locator('[data-month-retry]').isVisible(),true);
 assert.equal(await p.locator('[data-own-after-denial]').count(),0);
});
for(const width of [390,1440])test('work time review refreshes changed times in the same dialog and waits for manager confirmation '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await f.post(schedule());await f.post(record());await refreshDay(p);
 await p.locator('[data-review]').click();
 const d=p.locator('dialog'),submit=d.locator('[type=submit]'),values=d.locator('[data-review-values]');
 assert.match(await values.innerText(),/계획 초과 1시간 0분/);
 await f.post({...schedule(),revision:1,endAt:'2026-12-07T10:00:00.000Z'});
 await p.evaluate(()=>{
  const request=adapter.request;
  let fail=true;
  adapter.request=async(path,options={})=>{
   if(fail&&path==='/attendance?month=2026-12&userId=staff'){fail=false;throw Error('최신 기록 조회 실패');}
   return request(path,options);
  };
 });
 await submit.click();
 const retry=d.getByRole('button',{name:'최신 기록 다시 불러오기'});
 await retry.waitFor();
 assert.equal(await submit.isDisabled(),true);
 await retry.click();
 const comparison=d.locator('[data-conflict] table');
 await comparison.getByText('최신 기록',{exact:true}).waitFor();
 assert.match(await comparison.getByRole('row').filter({hasText:'예정 퇴근'}).innerText(),/18:00.*19:00/s);
 assert.match(await comparison.getByRole('row').filter({hasText:'계획 초과'}).innerText(),/1시간 0분.*0분/s);
 assert.doesNotMatch(await comparison.innerText(),/실제 출근|예정 휴게/);
 assert.match(await values.innerText(),/계획 초과 0시간 0분/);
 assert.equal((await f.api()).items[0].calculation.confirmed,false);
 await d.getByRole('button',{name:'최신 근무시간 확인',exact:true}).click();
 await d.waitFor({state:'detached'});
 const saved=(await f.api()).items[0];
 assert.equal(saved.calculation.confirmed,true);
 assert.deepEqual([saved.in_at,saved.out_at,saved.break_minutes],[record().inAt,record().outAt,60]);
});
test('work time review does not approve again when the latest record is already confirmed',async t=>{
 const f=await fixture(t),p=f.p;
 await f.post(schedule());await f.post(record());await refreshDay(p);
 await p.locator('[data-review]').click();
 await f.post({action:'record.review',userId:'staff',date:'2026-12-07',revision:1,scheduleRevision:1});
 const d=p.locator('dialog');
 await d.locator('[type=submit]').click();
 await d.getByRole('status').filter({hasText:'이미 근무시간을 확인한 기록입니다.'}).waitFor();
 assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 assert.equal((await f.api()).items[0].revision,2);
});
test('work time review shows corrected punch and break times before confirming',async t=>{
 const f=await fixture(t),p=f.p,corrected={...record(),outAt:'2026-12-07T08:30:00.000Z',breakMinutes:30,revision:1};
 await f.post(schedule());await f.post(record());await refreshDay(p);
 await p.locator('[data-review]').click();
 await f.post(corrected);
 const d=p.locator('dialog');
 await d.locator('[type=submit]').click();
 const changes=d.locator('[data-conflict] table');
 await changes.getByText('최신 기록',{exact:true}).waitFor();
 assert.match(await changes.getByRole('row').filter({hasText:'실제 퇴근'}).innerText(),/19:00.*17:30/s);
 assert.match(await changes.getByRole('row').filter({hasText:'실제 휴게'}).innerText(),/1시간 0분.*0시간 30분/s);
 assert.equal((await f.api()).items[0].calculation.confirmed,false);
 await d.getByRole('button',{name:'최신 근무시간 확인',exact:true}).click();
 await d.waitFor({state:'detached'});
 const result=(await f.api()).items[0];
 assert.equal(result.calculation.confirmed,true);
 assert.equal(result.out_at,corrected.outAt);
 assert.equal(result.break_minutes,corrected.breakMinutes);
});
for(const width of [390,1440])for(const role of ['owner','staff'])test('attendance keyboard date selection moves focus to the selected day details '+role+' '+width,async t=>{
 const {p}=await fixture(t,width,role);
 const heading=p.locator('[data-day-details] h4'),history=p.locator('[data-day-details] [data-history]');
 for(const [key,date] of [['Enter','2026-12-07'],['Space','2026-12-09']]){
  const day=p.locator('[data-day="'+date+'"]');
  await day.focus();
  await p.keyboard.press(key);
  assert.equal(await day.getAttribute('aria-pressed'),'true');
  assert.ok((await heading.innerText()).startsWith(date));
  assert.equal(await heading.evaluate(el=>el===document.activeElement),true);
  await p.keyboard.press('Tab');
  assert.equal(await history.evaluate(el=>el===document.activeElement),true);
 }
 await p.locator('[data-day="2026-12-11"]').click();
 assert.ok((await heading.innerText()).startsWith('2026-12-11'));
 assert.equal(await heading.evaluate(el=>el===document.activeElement),false);
});
for(const width of [390,1440])test('named calendar includes scheduled staff beside actual attendance and distinguishes holidays '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post({...schedule(),userId:'vet'});await f.post({...schedule(),userId:'owner',kind:'holiday',startAt:'',endAt:'',breakMinutes:0});await f.post(record());await refreshDay(p);
 const day=p.locator('[data-day="2026-12-07"]'),text=await day.locator('.att-day-people').textContent();assert.match(text,/시험 직원/);assert.match(text,/시험 수의사/);assert.match(text,/시험 원장/);assert.match(text,/예정 09:00/);assert.match(text,/퇴근 19:00/);assert.match(text,/휴무/);assert.doesNotMatch(text,/근무표 3/);assert.equal(await p.locator('.att h3').innerText(),'직원 근태 관리');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-names-'+width+'.png'),fullPage:true});
});
test('existing overnight schedule prefills, identical save stays disabled and preserves reviewed hours',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule(),startAt:'2026-12-07T11:00:00.000Z',endAt:'2026-12-07T23:00:00.000Z',breakMinutes:90});await f.post({...record(),inAt:'2026-12-07T11:00:00.000Z',outAt:'2026-12-07T23:00:00.000Z',breakMinutes:90});await f.post({action:'record.review',userId:'staff',date:'2026-12-07',revision:1,scheduleRevision:1});await refreshDay(p);await p.locator('[data-user]').selectOption('staff');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-plan]').click();
 assert.equal(await p.locator('[name=start]').inputValue(),'20:00');assert.equal(await p.locator('[name=end]').inputValue(),'08:00');assert.equal(await p.locator('[name=rest]').inputValue(),'90');assert.equal(await p.locator('[name=overnight]').isChecked(),true);assert.equal(await p.locator('[name=replace]').isChecked(),true);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
 await p.locator('[name=rest]').fill('30');await planReady(p);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-row="0"]').check();await p.locator('dialog [type=submit]:enabled').waitFor();await p.locator('[name=rest]').fill('90');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.evaluate(()=>document.querySelector('.att-dialog form').requestSubmit());assert.equal(f.sqlite.prepare('SELECT revision FROM care_staff_schedules').get().revision,1);await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api()).items[0].calculation.confirmed,true);
});
test('record edit restored to original has no save or close confirmation and no audit changes',async t=>{
 const f=await fixture(t),p=f.p;await f.post(record());await refreshDay(p);await p.locator('[data-edit=staff]').click();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[name=note]').fill('수정');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('[name=note]').fill('시험 메모');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal(f.sqlite.prepare('SELECT revision FROM care_staff_attendance').get().revision,1);
});
test('schedule target change keeps edited hours and identical dates are not rewritten in a range',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await refreshDay(p);await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=to]').fill('2026-12-08');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT revision FROM care_staff_schedules WHERE work_date='2026-12-07'").get().revision,1);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_schedules').get().n,2);
 await p.locator('[data-plan]').click();await p.locator('[name=start]').fill('11:00');await p.locator('[name=employee]').selectOption('staff');assert.equal(await p.locator('[name=start]').inputValue(),'11:00');assert.match(await p.locator('[data-prefill]').innerText(),/직접 입력한/);
});
for(const [width,role] of [[1440,'owner'],[390,'staff']])test('record conflict merges disjoint edits without a comparison '+role,async t=>{
 const f=await fixture(t,width,role),p=f.p,date='2026-12-07';
 const seed={...record(date),inAt:date+'T00:00:27.000Z'};
 const write=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 await write(seed);await refreshDay(p);await p.locator('[data-edit=staff]').click();
 const d=p.locator('dialog');
 await d.locator('[name=outAt]').fill(date+'T20:00');
 await d.locator('[name=reason]').fill('퇴근 수정 사유');
 await write({...seed,revision:1,note:'다른 관리자의 최신 메모'});
 await d.locator('[type=submit]').click();await d.waitFor({state:'detached'});
 const result=await f.api(),row=result.items[0];
 assert.equal(row.in_at,seed.inAt);assert.equal(row.note,'다른 관리자의 최신 메모');
 if(role==='owner'){
  assert.equal(row.revision,3);
  assert.equal(row.out_at,date+'T11:00:00.000Z');
  const {history}=await f.api('GET',null,'month=2026-12&date='+date);
  assert.ok(history.some(entry=>entry.after?.reason==='퇴근 수정 사유'));
  assert.ok(history.some(entry=>entry.after?.reason===seed.reason));
 }else{
  assert.equal(row.out_at,seed.outAt);
  assert.equal(result.requests[0].status,'pending');
  assert.equal(result.requests[0].proposal.inAt,seed.inAt);
  assert.equal(result.requests[0].proposal.outAt,date+'T11:00:00.000Z');
  assert.equal(result.requests[0].proposal.note,'다른 관리자의 최신 메모');
 }
});
test('conflict latest-load failure can retry in place without losing the draft',async t=>{
 const f=await fixture(t),p=f.p;await f.post(record());await refreshDay(p);await p.locator('[data-edit=staff]').click();await p.locator('[name=note]').fill('내 작성 메모');await p.locator('[name=reason]').fill('메모 수정');await f.post({...record(),revision:1,note:'서버 메모'});await p.evaluate(()=>{const original=adapter.request;let fail=true;adapter.request=async(path,o={})=>{if(o.method!=='POST'&&fail){fail=false;throw Error('최신 조회 연결 실패');}return original(path,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-reload]').waitFor();assert.equal(await p.locator('[name=note]').inputValue(),'내 작성 메모');await p.locator('[data-reload]').click();await p.locator('[data-rebase]').waitFor();assert.equal(await p.locator('[data-rebase]').isDisabled(),true);await p.locator('[data-choice=note]').selectOption('draft');await p.locator('[data-rebase]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).items[0].note,'내 작성 메모');
});
test('another concurrent edit after comparison is not overwritten without a new comparison',async t=>{
 const f=await fixture(t),p=f.p;await f.post(record());await refreshDay(p);await p.locator('[data-edit=staff]').click();await p.locator('[name=note]').fill('내 메모');await p.locator('[name=reason]').fill('메모 보완');await f.post({...record(),revision:1,note:'서버 2'});await p.locator('dialog [type=submit]').click();await p.locator('[data-rebase]').waitFor();await f.post({...record(),revision:2,note:'서버 3'});await p.locator('[data-choice=note]').selectOption('draft');await p.locator('[data-rebase]').click();await p.locator('[data-conflict]').filter({hasText:'서버 3'}).waitFor();assert.equal((await f.api()).items[0].note,'서버 3');await p.locator('[data-choice=note]').selectOption('latest');await p.locator('[data-rebase]').click();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal((await f.api()).items[0].revision,3);
});
test('schedule conflict shows latest versus draft and resumes unsaved dates only',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await refreshDay(p);await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=rest]').fill('30');await p.locator('[name=to]').fill('2026-12-08');await planReady(p);await p.locator('[name=replace]').check();await f.post({...schedule(),revision:1,breakMinutes:90});await p.locator('dialog [type=submit]').click();await p.locator('[data-retry-plan]').waitFor();assert.match(await p.locator('[data-conflict]').innerText(),/휴게 90분/);assert.match(await p.locator('[data-conflict]').innerText(),/휴게 30분/);await p.locator('[data-keep-plan]').click();await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT break_minutes FROM care_staff_schedules WHERE work_date='2026-12-07'").get().break_minutes,90);assert.equal(f.sqlite.prepare("SELECT break_minutes FROM care_staff_schedules WHERE work_date='2026-12-08'").get().break_minutes,30);
});
test('schedule conflict explicit retry updates changed values and revision once',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await refreshDay(p);await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=rest]').fill('30');await f.post({...schedule(),revision:1,breakMinutes:90});await p.locator('dialog [type=submit]').click();await p.locator('[data-retry-plan]').waitFor();await p.locator('[data-retry-plan]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const row=f.sqlite.prepare('SELECT * FROM care_staff_schedules').get();assert.equal(row.break_minutes,30);assert.equal(row.revision,3);
});
for(const width of [390,1440])test('correction review shows old and new hours, breaks and notes before approval '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(record());await f.post({...record(),action:'request.submit',revision:1,outAt:'2026-12-07T11:00:00.000Z',breakMinutes:30,note:'정정 후 메모',reason:'누락 시간'});await refreshDay(p);await p.locator('[data-request]').click();const text=await p.locator('[data-request-comparison] > .att-compare').innerText();assert.match(text,/19:00/);assert.match(text,/20:00/);assert.match(text,/60/);assert.match(text,/30/);assert.match(text,/시험 메모/);assert.match(text,/정정 후 메모/);assert.ok(await p.locator('.att-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-compare-'+width+'.png')});await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).items[0].note,'정정 후 메모');
});


for(const width of [390,1440])test('split shift correction links each break error without a checkout shortcut '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post({...record(date),segments:[
  {id:'first',inAt:date+'T00:00:00.000Z',outAt:date+'T03:00:00.000Z',breakMinutes:0,breaks:[]},
  {id:'second',inAt:date+'T05:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:0,breaks:[]}
 ]});
 await refreshDay(p,date);await p.locator('[data-edit=staff]').click();
 const d=p.locator('dialog'),segments=d.locator('[data-work-segment]');
 assert.equal(await segments.count(),2);
 assert.equal(await d.locator('[data-break-none]').count(),0);
 for(const segment of await segments.all()){
  await segment.locator('.att-break-editor summary').click();
  await segment.locator('[data-break-add]').click();
 }
 const first=segments.nth(0),second=segments.nth(1);
 await first.locator('[data-break-start]').fill(date+'T10:00');
 await first.locator('[data-break-end]').fill(date+'T10:30');
 await second.locator('[data-break-start]').fill(date+'T17:00');
 await second.locator('[data-break-end]').fill(date+'T16:30');
 const result=await second.locator('[data-break-end]').evaluate(input=>{
  const id=input.getAttribute('aria-describedby'),description=document.getElementById(id);
  return {id,count:[...document.querySelectorAll('[id]')].filter(node=>node.id===id).length,
   sameSegment:description?.closest('[data-work-segment]')===input.closest('[data-work-segment]'),
   linked:description?.textContent,inline:input.closest('[data-work-segment]').querySelector('[data-break-error]').textContent};
 });
 assert.equal(result.count,1);assert.equal(result.sameSegment,true);
 assert.match(result.linked,/종료 시각/);assert.equal(result.linked,result.inline);
 assert.equal(await first.locator('[data-break-end]').getAttribute('aria-invalid'),'false');
 assert.equal(await second.locator('[data-break-end]').getAttribute('aria-invalid'),'true');
 assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 await second.locator('[data-break-end]').fill(date+'T17:30');
 assert.equal(await second.locator('[data-break-error]').textContent(),'');
 assert.equal(await second.locator('[name=breakMinutes]').inputValue(),'30');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.deepEqual(Array.from((await f.api()).items[0].segments,segment=>segment.breakMinutes),[0,0]);
});

for(const width of [390,1440])test('checkout offers zero rest beside total until a break interval is entered '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-08';
 await f.post({action:'clock.in'});
 f.setClock(date+'T10:00:00.000Z');await refreshDay(p,date);
 await p.locator('[data-clock]').click();
 const d=p.locator('dialog'),total=d.locator('[name=breakMinutes]');
 const shortcut=d.locator('.att-break-control [data-break-none]'),details=d.locator('.att-break-editor');
 await d.locator('[data-break-end]').waitFor();
 assert.equal(await shortcut.isVisible(),true);
 const [field,button]=await Promise.all([total.boundingBox(),shortcut.boundingBox()]);
 assert.ok(button.x>=field.x+field.width-1&&Math.abs(button.y-field.y)<3);
 await shortcut.click();
 assert.equal(await total.inputValue(),'0');
 assert.equal((await f.api()).items[0].out_at,'');
 await d.getByRole('button',{name:'휴게 구간 추가',exact:true}).click();
 await d.locator('[data-break-end]').fill(date+'T13:30');
 assert.equal(await shortcut.count(),0);
 assert.equal(await details.locator('[data-break-none]').isVisible(),true);
 assert.equal(await total.inputValue(),'30');
 assert.equal(await total.evaluate(e=>e.readOnly),true);
 await d.locator('[type=submit]').click();
 await d.waitFor({state:'detached'});
 const saved=(await f.api()).items[0];
 assert.equal(saved.break_minutes,30);
 assert.equal(saved.breaks[0].end,date+'T04:30:00.000Z');
 assert.equal(saved.reviewed_revision,0);
});

for(const width of [390,1440])test('checkout proposes editable 13 to 14 lunch and saves only the confirmed times '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-08';
 await f.post({action:'clock.in'});
 f.setClock(date+'T10:00:00.000Z');
 await refreshDay(p,date);
 await p.locator('[data-clock]').click();
 const d=p.locator('dialog'),start=d.locator('[data-break-start]'),end=d.locator('[data-break-end]');
 await start.waitFor();
 assert.equal(await start.inputValue(),date+'T13:00');
 assert.equal(await end.inputValue(),date+'T14:00');
 assert.equal(await d.locator('[name=breakMinutes]').inputValue(),'60');
 assert.equal((await f.api()).items[0].out_at,'');
 if(width===390)await end.fill(date+'T13:45');
 else await d.getByRole('button',{name:'휴게 없음(0분)',exact:true}).click();
 await d.locator('[type=submit]').click();
 await d.waitFor({state:'detached'});
 const row=(await f.api()).items[0];
 assert.equal(row.reviewed_revision,0);
 assert.equal(row.break_minutes,width===390?45:0);
 if(width===390)assert.equal(row.breaks[0].end,date+'T04:45:00.000Z');
 else assert.equal(row.breaks?.length||0,0);
});
for(const width of [390,1440])test('checkout distinguishes clearing an edited lunch time from setting zero rest '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-08';
 await f.post({action:'clock.in'});
 f.setClock(date+'T10:00:00.000Z');await refreshDay(p,date);
 await p.locator('[data-clock]').click();
 const d=p.locator('dialog'),rest=d.locator('[name=breakMinutes]'),end=d.locator('[data-break-end]');
 await end.fill(date+'T13:45');
 await d.getByRole('button',{name:'시각만 지우기',exact:true}).click();
 assert.equal(await end.count(),0);
 assert.equal(await rest.inputValue(),'45');
 assert.equal(await rest.evaluate(el=>el===document.activeElement),true);
 if(width===1440)await d.getByRole('button',{name:'휴게 없음(0분)',exact:true}).click();
 const expected=width===390?45:0;
 assert.equal(await rest.inputValue(),String(expected));
 assert.equal((await f.api()).items[0].out_at,'');
 await d.locator('[type=submit]').click();
 await d.waitFor({state:'detached'});
 const saved=(await f.api()).items[0];
 assert.equal(saved.break_minutes,expected);
 assert.equal(saved.breaks?.length||0,0);
 assert.equal(saved.reviewed_revision,0);
});
for(const width of [390,1440])test('checkout keeps an oversized planned rest empty and validates actual rest before saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-08';
 await f.post({...schedule(date),userId:'owner'});
 await f.post({action:'clock.in'});
 f.setClock(date+'T00:30:00.000Z');await refreshDay(p,date);
 await p.locator('[data-clock]').click();
 const d=p.locator('dialog'),rest=d.locator('[name=breakMinutes]'),save=d.locator('[type=submit]');
 await d.locator('[data-rest-guide]').filter({hasText:'근무표의 휴게시간 60분이 현재 근무시간(30분)보다 깁니다.'}).waitFor();
 assert.equal(await rest.inputValue(),'');
 assert.equal(await save.isDisabled(),true);
 assert.equal(await d.locator('[data-break-start]').count(),0);
 await rest.fill('31');
 assert.match(await d.locator('#att-checkout-break-limit').innerText(),/실제 근무시간\(30분\) 이내/);
 assert.equal(await rest.getAttribute('aria-invalid'),'true');
 assert.equal(await save.isDisabled(),true);
 assert.equal((await f.api()).items[0].out_at,'');
 if(width===390){
  await d.locator('.att-break-editor summary').click();
  await d.getByRole('button',{name:'휴게 없음(0분)',exact:true}).click();
 }else await rest.fill('30');
 assert.equal(await d.locator('#att-checkout-break-limit').innerText(),'');
 assert.equal(await save.isEnabled(),true);
 await save.click();await d.waitFor({state:'detached'});
 const saved=(await f.api()).items[0];
 assert.equal(saved.break_minutes,width===390?0:30);
 assert.equal(saved.in_at,date+'T00:00:00.000Z');
 assert.equal(saved.reviewed_revision,0);
});
test('checkout leaves a shorter shift and an explicit zero-minute schedule without a lunch proposal',async t=>{
 const f=await fixture(t),p=f.p,date='2026-12-08';
 await f.post({...schedule(date),userId:'owner',breakMinutes:0});
 await f.post({action:'clock.in'});
 f.setClock(date+'T04:30:00.000Z');await refreshDay(p,date);
 await p.locator('[data-clock]').click();
 await p.waitForFunction(()=>!document.querySelector('[name=breakMinutes]').disabled);
 assert.equal(await p.locator('[data-break-start]').count(),0);
 await p.locator('[data-close]').click();
 f.setClock(date+'T09:00:00.000Z');await refreshDay(p,date);
 await p.locator('[data-clock]').click();
 await p.waitForFunction(()=>!document.querySelector('[name=breakMinutes]').disabled);
 assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'0');
 assert.equal(await p.locator('[data-break-start]').count(),0);
});
for(const width of [390,1440])test('checkout uses own plan despite staff filter and preserves actual rest '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post({...schedule('2026-12-08'),userId:'owner'});await f.post({action:'clock.in'});f.setClock('2026-12-08T10:00:00.000Z');await refreshDay(p,'2026-12-08');await p.locator('[data-user]').selectOption('staff');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-clock]').click();await p.waitForFunction(()=>document.querySelector('[name=breakMinutes]').value==='60');await p.locator('[name=breakMinutes]').fill('45');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));await p.getByRole('button',{name:'내 기록 보기',exact:true}).waitFor();const row=(await f.api()).items[0];assert.equal(row.break_minutes,45);assert.equal(row.reviewed_revision,0);const before=await p.evaluate(()=>calls.filter(c=>c.o.method==='POST').length);await p.locator('[data-clock]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-user]').inputValue(),'owner');assert.match(await p.locator('[data-day-details]').innerText(),/실제 휴게 45분/);assert.equal(await p.evaluate(()=>calls.filter(c=>c.o.method==='POST').length),before);
});
test('historical month still offers own current completed record rather than duplicate clock-in',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...record('2026-12-07'),userId:'owner'});f.setClock('2026-12-07T12:00:00.000Z');await p.locator('[data-month]').fill('2026-11');await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-refresh]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.match(await p.locator('.att-clock').innerText(),/오늘 근무 완료/);await p.locator('[data-clock]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-month]').inputValue(),'2026-12');assert.match(await p.locator('[data-day-details] h4').innerText(),/2026-12-07/);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,1);
});
test('month-boundary open shift uses its original schedule when checking out',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-11-30'),userId:'owner',startAt:'2026-11-30T12:00:00.000Z',endAt:'2026-11-30T23:00:00.000Z',breakMinutes:90});f.setClock('2026-11-30T12:00:00.000Z');await f.post({action:'clock.in'});f.setClock('2026-11-30T23:00:00.000Z');await refreshDay(p);await p.locator('[data-clock]').click();await p.waitForFunction(()=>document.querySelector('[name=breakMinutes]').value==='90');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const rows=await f.api('GET',null,'month=2026-11');assert.equal(rows.items[0].work_date,'2026-11-30');assert.equal(rows.items[0].break_minutes,90);
});
test('checkout plan read failure stays in same dialog and does not default to zero',async t=>{
 const f=await fixture(t),p=f.p,date='2026-12-08';
 await f.post({...schedule(date),userId:'owner'});
 await f.post({action:'clock.in'});
 f.setClock(date+'T10:00:00.000Z');await refreshDay(p,date);
 await p.evaluate(()=>{const original=adapter.request;let once=true;adapter.request=async(path,o={})=>{if(o.method!=='POST'&&once){once=false;throw Error('근무표 조회 실패');}return original(path,o);};});
 await p.locator('[data-clock]').click();
 await p.locator('[data-read-clock]').waitFor();
 assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'');
 assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
 await p.locator('[data-read-clock]').click();
 await p.waitForFunction(()=>document.querySelector('[name=breakMinutes]').value==='60');
 assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);
});
test('checkout save conflict preserves entered rest and updates record revision after latest check',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-08'),userId:'owner'});await f.post({action:'clock.in'});f.setClock('2026-12-08T10:00:00.000Z');await refreshDay(p);await p.locator('[data-clock]').click();await p.waitForFunction(()=>document.querySelector('[name=breakMinutes]').value==='60');await p.locator('[name=breakMinutes]').fill('35');await f.post({...record('2026-12-08'),userId:'owner',revision:1,outAt:'',note:'관리자 메모',breakMinutes:0});await p.locator('dialog [type=submit]').click();await p.locator('[data-rest-guide]').filter({hasText:'직접 입력한'}).waitFor();assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'35');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const row=(await f.api()).items[0];assert.equal(row.break_minutes,35);assert.equal(row.note,'관리자 메모');assert.equal(row.revision,3);
});
test('pending correction preserves the submitted content and allows withdrawal without a duplicate form',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p;await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-edit]').click();await p.locator('[name=reason]').fill('출근 누락 사유');await p.locator('[name=note]').fill('제출할 메모');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));await p.locator('[data-request-view]').waitFor();assert.equal(await p.locator('[data-edit]').count(),0);await p.locator('[data-request-view]').click();assert.match(await p.locator('dialog').innerText(),/제출할 메모/);assert.match(await p.locator('dialog').innerText(),/출근 누락 사유/);assert.equal(await p.getByRole('button',{name:'요청 철회',exact:true}).isEnabled(),true);assert.equal(await p.locator('dialog [name=inAt],dialog [name=note],dialog [data-request-start]:visible').count(),0);assert.equal(await p.locator('[name=decision]').count(),0);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance_requests').get().n,1);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,0);
});
test('correction submitted in another window preserves current unsaved note and reason',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p;await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-edit]').click();await p.locator('[name=reason]').fill('현재 작성 사유');await p.locator('[name=note]').fill('현재 메모');await f.post({...record(),action:'request.submit',outAt:'',breakMinutes:0,note:'이미 제출한 메모',reason:'먼저 제출한 사유'});await p.locator('dialog [type=submit]').click();await p.locator('[data-conflict]').filter({hasText:'승인 대기 중인'}).waitFor();assert.equal(await p.locator('[name=note]').inputValue(),'현재 메모');assert.equal(await p.locator('[name=reason]').inputValue(),'현재 작성 사유');assert.match(await p.locator('[data-conflict]').innerText(),/이미 제출한 메모/);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance_requests').get().n,1);
});
for(const width of [390,1440])test('Wednesday schedule can change to holiday directly without changing other days or attendance '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule('2026-12-02'));await f.post(schedule('2026-12-03'));await f.post(record('2026-12-02'));const original=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await refreshDay(p,'2026-12-02');await p.locator('[data-plan-edit=staff]').click();assert.match(await p.locator('dialog').innerText(),/시험 직원.*2026-12-02/);assert.equal(await p.locator('[name=employee]').isVisible(),false);assert.equal(await p.locator('[name=from]').isVisible(),false);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[name=kind]').selectOption('holiday');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-holiday-'+width+'.png')});await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT kind FROM care_staff_schedules WHERE work_date='2026-12-02'").get().kind,'holiday');assert.equal(f.sqlite.prepare("SELECT kind FROM care_staff_schedules WHERE work_date='2026-12-03'").get().kind,'work');assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),original);await p.locator('[data-plan-edit=staff]').click();assert.equal(await p.locator('[name=kind]').inputValue(),'holiday');
});

test('holiday-first then existing Wednesday keeps the edited kind and enables saving that day',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-09'),userId:'owner'});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=kind]').selectOption('holiday');await p.locator('[name=from]').fill('2026-12-09');await p.locator('[name=from]').dispatchEvent('change');assert.equal(await p.locator('[name=kind]').inputValue(),'holiday');assert.equal(await p.locator('[name=to]').inputValue(),'2026-12-09');assert.equal(await p.locator('[name=replace]').isChecked(),true);await planReady(p);assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT kind FROM care_staff_schedules WHERE work_date='2026-12-09'").get().kind,'holiday');
});
test('bulk existing schedules stay protected until replace is explicitly selected',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-09'),userId:'owner'});await f.post({...schedule('2026-12-10'),userId:'owner'});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-10');await p.locator('[name=kind]').selectOption('holiday');await p.locator('[name=from]').fill('2026-12-09');await p.locator('[name=from]').dispatchEvent('change');assert.equal(await p.locator('[name=replace]').isChecked(),false);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await planReady(p);assert.match(await p.locator('[data-targets]').innerText(),/기존 2건 유지/);await p.locator('[name=replace]').check();assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare("SELECT count(*) n FROM care_staff_schedules WHERE kind='holiday'").get().n,2);
});

async function planReady(p){await p.waitForFunction(()=>document.querySelector('.att-schedule-dialog')?.dataset.planReady==='true');}
test('clearing and restoring range date recovers without losing selected shift',async t=>{
 const f=await fixture(t),p=f.p,errors=[];p.on('pageerror',e=>errors.push(e.message));await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=kind]').selectOption('holiday');await p.locator('[name=from]').fill('');await p.locator('[data-error]').filter({hasText:'시작·종료 날짜'}).waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[name=from]').fill('2026-12-09');await planReady(p);assert.equal(await p.locator('[name=kind]').inputValue(),'holiday');await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>[x.work_date,x.kind]),[['2026-12-09','holiday']]);assert.deepEqual(errors,[]);
});
async function savePlan(p){await planReady(p);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));}
function scheduleRows(f){return f.sqlite.prepare('SELECT user_id,work_date,kind,start_at,end_at,break_minutes,revision FROM care_staff_schedules ORDER BY user_id,work_date').all();}

for(const width of [390,1440])test('fortnight Wednesdays cross month/year boundaries from anchored week '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await refreshDay(p,'2026-12-09');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2027-01-06');await p.locator('[name=interval]').selectOption('2');await p.locator('[name=kind]').selectOption('holiday');for(const x of [0,1,2,4,5,6])await p.locator('[name=weekday][value="'+x+'"]').uncheck();await planReady(p);assert.match(await p.locator('[data-targets]').innerText(),/3건 적용/);assert.deepEqual(await p.locator('[data-plan-preview] tbody th').allTextContents(),['2026-12-09시험 원장','2026-12-23시험 원장','2027-01-06시험 원장']);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS){await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-fortnight-'+width+'.png'),fullPage:true});await p.locator('[data-plan-preview]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-preview-'+width+'.png')});}await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>[x.work_date,x.kind]),[['2026-12-09','holiday'],['2026-12-23','holiday'],['2027-01-06','holiday']]);
});

for(const width of [390,1440])test('irregular selected dates apply to chosen staff only '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(record());const original=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-12');await p.locator('[name=method]').selectOption('dates');await p.locator('[name=fillRest]').uncheck();await p.locator('[data-more-staff] summary').click();await p.locator('[name=extraEmployee][value=staff]').check();await planReady(p);await p.locator('[data-pick-none]').click();await planReady(p);await p.locator('[data-pick="2026-12-09"]').click();await planReady(p);await p.locator('[data-pick="2026-12-12"]').click();await planReady(p);assert.match(await p.locator('[data-targets]').innerText(),/4건 적용/);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'attendance-picked-'+width+'.png'),fullPage:true});await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>x.user_id+'|'+x.work_date),['owner|2026-12-09','owner|2026-12-12','staff|2026-12-09','staff|2026-12-12']);assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),original);
});

test('two-week copy preserves source, gaps, holiday, overnight and existing target by default',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-11-24'),startAt:'2026-11-24T11:00:00.000Z',endAt:'2026-11-24T23:00:00.000Z',breakMinutes:90});await f.post({...schedule('2026-11-25'),kind:'holiday',startAt:'',endAt:'',breakMinutes:0});await f.post({...schedule('2026-12-01'),breakMinutes:45});await f.post({...schedule('2026-12-08'),breakMinutes:20});await refreshDay(p,'2026-12-08');const before=scheduleRows(f);await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=to]').fill('2026-12-29');await p.locator('[name=method]').selectOption('copy');await p.locator('[name=sourceWeeks]').selectOption('2');await planReady(p);assert.equal(await p.locator('[name=sourceFrom]').inputValue(),'2026-11-24');assert.match(await p.locator('[data-targets]').innerText(),/5건 적용 예정.*기존 1건 유지/);await savePlan(p);const after=scheduleRows(f);for(const row of before)assert.deepEqual(after.find(x=>x.user_id===row.user_id&&x.work_date===row.work_date),row);assert.equal(after.find(x=>x.work_date==='2026-12-22').start_at,'2026-12-22T11:00:00.000Z');assert.equal(after.find(x=>x.work_date==='2026-12-22').end_at,'2026-12-22T23:00:00.000Z');assert.equal(after.find(x=>x.work_date==='2026-12-23').kind,'holiday');assert.equal(after.find(x=>x.work_date==='2026-12-29').break_minutes,45);assert.equal(after.some(x=>x.work_date==='2026-12-10'),false);
});

test('copy one staff week to another and reuse stored overnight hours without changing source',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-01'),startAt:'2026-12-01T11:00:00.000Z',endAt:'2026-12-01T23:00:00.000Z',breakMinutes:90});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=method]').selectOption('copy');await p.locator('[name=sourceEmployee]').selectOption('staff');await savePlan(p);let rows=scheduleRows(f);assert.equal(rows.find(x=>x.user_id==='owner').end_at,'2026-12-08T23:00:00.000Z');assert.equal(rows.find(x=>x.user_id==='staff').revision,1);await p.locator('[data-day="2026-12-09"]').click();await p.locator('[data-plan]').click();await planReady(p);await p.locator('[name=savedShift]').selectOption({label:'20:00–08:00 (다음 날) · 휴게 90분'});await planReady(p);await p.locator('[name=employee]').selectOption('vet');await planReady(p);await p.locator('[name=employee]').selectOption('owner');await planReady(p);assert.equal(await p.locator('[name=overnight]').isChecked(),true);assert.equal(await p.locator('[name=rest]').inputValue(),'90');await savePlan(p);rows=scheduleRows(f);assert.equal(rows.find(x=>x.work_date==='2026-12-09').end_at,'2026-12-09T23:00:00.000Z');
});

test('individual overlap selection replaces only chosen date; no-op schedules keep revisions',async t=>{
 const f=await fixture(t),p=f.p;for(const date of ['2026-12-08','2026-12-09','2026-12-10'])await f.post({...schedule(date),userId:'owner'});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-10');await p.locator('[name=kind]').selectOption('holiday');await planReady(p);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-row="1"]').check();await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>[x.work_date,x.kind,x.revision]),[['2026-12-08','work',1],['2026-12-09','holiday',2],['2026-12-10','work',1]]);
});

test('partial save response loss retries same key and never duplicates completed dates',async t=>{
 const f=await fixture(t),p=f.p;await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-10');await planReady(p);await p.evaluate(()=>{const original=adapter.request;let count=0;adapter.request=async(path,o={})=>{const result=await original(path,o);if(o.method==='POST'&&++count===2)throw Error('저장 후 응답 유실');return result;};});await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'응답 유실'}).waitFor();assert.equal(scheduleRows(f).length,2);assert.match(await p.locator('[data-plan-preview]').innerText(),/저장됨/);await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>x.revision),[1,1,1]);const writes=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body)));assert.equal(writes.length,4);assert.equal(writes[1].requestKey,writes[2].requestKey);assert.equal(writes.filter(x=>x.date==='2026-12-08').length,1);
});

test('failed cross-month preview retries in place preserving employee dates and hours',async t=>{
 const f=await fixture(t),p=f.p;await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[name=start]').fill('10:30');await p.evaluate(()=>{const original=adapter.request;let once=true;adapter.request=async(path,o={})=>{if(path.includes('2027-01')&&once){once=false;throw Error('월별 조회 실패');}return original(path,o);};});await p.locator('[name=to]').fill('2027-01-02');await p.locator('[data-error]').filter({hasText:'월별 조회 실패'}).waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-plan-reload]').click();await planReady(p);assert.equal(await p.locator('[name=employee]').inputValue(),'staff');assert.equal(await p.locator('[name=start]').inputValue(),'10:30');assert.equal(await p.locator('[name=to]').inputValue(),'2027-01-02');await savePlan(p);assert.equal(scheduleRows(f).at(-1).work_date,'2027-01-02');
});

test('refresh keeps unchanged row choices but clears choice when latest schedule changed',async t=>{
 const f=await fixture(t),p=f.p;for(const date of ['2026-12-08','2026-12-09'])await f.post({...schedule(date),userId:'owner'});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-09');await p.locator('[name=kind]').selectOption('holiday');await planReady(p);await p.locator('[name=replace]').check();await f.post({...schedule('2026-12-09'),userId:'owner',revision:1,breakMinutes:30});await p.locator('[data-plan-reload]').click();await planReady(p);assert.equal(await p.locator('[data-row="0"]').isChecked(),true);assert.equal(await p.locator('[data-row="1"]').isChecked(),false);await savePlan(p);assert.equal(scheduleRows(f)[0].kind,'holiday');assert.equal(scheduleRows(f)[1].break_minutes,30);
});

test('bulk validation prevents oversized and empty dates; restored selections need no discard prompt',async t=>{
 const f=await fixture(t),p=f.p;await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2027-04-01');await p.locator('[data-error]').filter({hasText:'93일'}).waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[name=to]').fill('2026-12-08');await planReady(p);await p.locator('[data-row="0"]').uncheck();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-row="0"]').check();await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal(scheduleRows(f).length,0);
});

test('account change during batch stops remaining writes',async t=>{
 const f=await fixture(t),p=f.p;
 await refreshDay(p,'2026-12-08');
 await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-10');await planReady(p);await p.evaluate(()=>{const original=adapter.request;adapter.request=async(path,o={})=>{const result=await original(path,o);if(o.method==='POST')identity='changed';return result;};});await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>calls.some(x=>x.o.method==='POST'));await p.waitForTimeout(200);assert.equal(scheduleRows(f).length,1);assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

const hospitalHours=()=>({week:Array.from({length:7},()=>({kind:'work',start:'09:00',end:'18:00',rest:60,overnight:false})),exceptions:[]});
for(const width of [390,1440])test('single day schedule uses dated clinic hours and retains existing shifts '+width,async t=>{
 const f=await fixture(t,width),p=f.p,hours=hospitalHours();
 hours.week[3]={kind:'holiday'};
 hours.exceptions=[
  {date:'2026-12-07',label:'임시 휴진',kind:'holiday'},
  {date:'2026-12-16',label:'오후 진료',kind:'work',start:'13:00',end:'17:00',rest:30,overnight:false},
  {date:'2026-12-11',label:'임시 휴진',kind:'holiday'}
 ];
 await putHours(f,hours);
 await f.post({...schedule(),startAt:'2026-12-07T01:00:00.000Z'});
 await f.post(record());
 const original=scheduleRows(f)[0],punches=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 const dialog=p.locator('dialog'),save=dialog.locator('[type=submit]');
 const openDay=async date=>{
  await p.locator('[data-day="'+date+'"]').click();
  await p.locator('[data-plan-edit="staff"]').click();
 };
 for(const [date,kind,label] of [['2026-12-09','holiday','휴진일'],['2026-12-11','holiday','임시 휴진'],['2026-12-16','work','오후 진료']]){
  await openDay(date);
  await dialog.locator('[data-prefill]').filter({hasText:label}).waitFor();
  assert.equal(await dialog.locator('[name=kind]').inputValue(),kind);
  assert.equal(await dialog.getAttribute('data-dirty'),'false');
  if(kind==='work'){
   assert.equal(await dialog.locator('[name=start]').inputValue(),'13:00');
   assert.equal(await dialog.locator('[name=end]').inputValue(),'17:00');
   assert.equal(await dialog.locator('[name=rest]').inputValue(),'30');
  }
  await save.click();
  await dialog.waitFor({state:'detached'});
  await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 }
 const reads=await p.evaluate(()=>calls.filter(x=>x.p==='/attendance?settings=hours').length);
 await openDay('2026-12-07');
 assert.equal(await dialog.locator('[name=kind]').inputValue(),'work');
 assert.equal(await dialog.locator('[name=start]').inputValue(),'10:00');
 assert.equal(await save.isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.p==='/attendance?settings=hours').length),reads);
 await dialog.getByRole('button',{name:'병원 기준 조회',exact:true}).click();
 await dialog.getByRole('button',{name:'병원 기준 적용',exact:true}).waitFor();
 assert.equal(await dialog.locator('[name=start]').inputValue(),'10:00');
 assert.equal(await save.isDisabled(),true);
 await dialog.getByRole('button',{name:'병원 기준 적용',exact:true}).click();
 assert.equal(await dialog.locator('[name=kind]').inputValue(),'holiday');
 await dialog.getByRole('button',{name:'직전 입력으로 되돌리기',exact:true}).click();
 assert.equal(await dialog.locator('[name=kind]').inputValue(),'work');
 assert.equal(await dialog.locator('[name=start]').inputValue(),'10:00');
 assert.equal(await save.isDisabled(),true);
 const rows=scheduleRows(f);
 assert.deepEqual(rows.find(row=>row.work_date==='2026-12-07'),original);
 assert.equal(rows.find(row=>row.work_date==='2026-12-09').kind,'holiday');
 assert.equal(rows.find(row=>row.work_date==='2026-12-11').kind,'holiday');
 assert.equal(rows.find(row=>row.work_date==='2026-12-16').start_at,'2026-12-16T04:00:00.000Z');
 assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),punches);
});
test('single day schedule hours retry preserves manual entries',async t=>{
 const f=await fixture(t),p=f.p,hours=hospitalHours();
 hours.exceptions=[{date:'2026-12-10',kind:'holiday',label:'임시 휴진'}];
 await putHours(f,hours);
 await refreshDay(p,'2026-12-10');
 await holdPlanHours(p,true);
 await p.locator('[data-plan-edit="owner"]').click();
 const retry=p.locator('[data-day-hours-retry]'),start=p.locator('dialog [name=start]');
 await retry.waitFor();
 await start.fill('10:45');
 await retry.click();
 await p.waitForFunction(()=>typeof releasePlanHours==='function');
 await p.evaluate(()=>releasePlanHours());
 await p.locator('[data-prefill]').filter({hasText:'직접 입력한 근무시간을 유지했습니다.'}).waitFor();
 assert.equal(await p.locator('dialog [name=kind]').inputValue(),'work');
 assert.equal(await start.inputValue(),'10:45');
 assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'true');
 await p.locator('dialog [type=submit]').click();
 await p.locator('dialog').waitFor({state:'detached'});
 assert.equal(scheduleRows(f)[0].start_at,'2026-12-10T01:45:00.000Z');
});
async function putHours(f,hours,revision=0){return f.post({action:'hours.save',revision,hours});}
test('remaining days fill holidays but existing plan and recorded date require individual selection',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-05'),userId:'owner'});await f.post({...record('2026-12-06'),userId:'owner'});const original=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await refreshDay(p,'2026-12-01');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-07');await p.locator('[name=weekday][value="0"]').uncheck();await p.locator('[name=weekday][value="6"]').uncheck();await planReady(p);assert.equal(await p.locator('[data-row="4"]').isChecked(),false);assert.equal(await p.locator('[data-row="5"]').isChecked(),false);await p.locator('[name=replace]').check();assert.equal(await p.locator('[data-row="5"]').isChecked(),false);await savePlan(p);const rows=scheduleRows(f);assert.equal(rows.find(x=>x.work_date==='2026-12-05').kind,'holiday');assert.equal(rows.some(x=>x.work_date==='2026-12-06'),false);assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),original);
});
for(const width of [390,1440])test('hospital weekday hours and date exceptions set correct times in preview and saved plans '+width,async t=>{
 const f=await fixture(t,width),p=f.p,h=hospitalHours();h.week[3]={kind:'holiday'};h.exceptions=[{date:'2026-12-10',label:'오전 휴진·오후 진료',kind:'work',start:'13:00',end:'17:00',rest:30,overnight:false}];await putHours(f,h);await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await planReady(p);assert.equal(await p.locator('[name=timeSource]').inputValue(),'hospital');await p.locator('[name=to]').fill('2026-12-11');await planReady(p);assert.match(await p.locator('[data-plan-preview]').innerText(),/오전 휴진·오후 진료/);assert.match(await p.locator('[data-targets]').innerText(),/근무 3 · 휴무 1/);if(process.env.ATT_SHOTS){await p.locator('[data-plan-preview]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'hours-preview-'+width+'.png')});}await savePlan(p);const rows=scheduleRows(f);assert.equal(rows[0].start_at,'2026-12-08T00:00:00.000Z');assert.equal(rows[1].kind,'holiday');assert.equal(rows[2].start_at,'2026-12-10T04:00:00.000Z');assert.equal(rows[2].break_minutes,30);
});
test('unconfigured weekday blocks hospital default and direct input remains available',async t=>{
 const f=await fixture(t),p=f.p,h=hospitalHours();h.week[2]={kind:'unset'};await putHours(f,h);await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[data-error]').filter({hasText:'미설정'}).waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[name=timeSource]').selectOption('manual');await savePlan(p);assert.equal(scheduleRows(f)[0].start_at,'2026-12-08T00:00:00.000Z');
});
for(const width of [390,1440])test('hospital settings save and reopen preserve weekdays and dated closure '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await p.locator('[data-hours-settings]').click();await p.locator('[name=day3kind]').waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[name=day3kind]').selectOption('holiday');await p.locator('[name=day6kind]').selectOption('work');await p.locator('[name=day6start]').fill('10:00');await p.locator('[name=day6end]').fill('14:00');await p.locator('[name=day6rest]').fill('30');await p.locator('[data-add-hours]').click();await p.locator('[name=ex0date]').fill('2026-12-25');await p.locator('[name=ex0label]').fill('성탄절 휴진');if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'hospital-hours-'+width+'.png')});await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'연결 실패'}).waitFor();assert.equal(await p.locator('[name=ex0date]').inputValue(),'2026-12-25');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);await p.locator('[data-hours-settings]').click();await p.locator('[name=day3kind]').waitFor();assert.equal(await p.locator('[name=day3kind]').inputValue(),'holiday');assert.equal(await p.locator('[name=day6start]').inputValue(),'10:00');assert.equal(await p.locator('[name=ex0label]').inputValue(),'성탄절 휴진');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(scheduleRows(f).length,0);
});
test('hospital settings conflict compares in place and keeps draft until explicit choice',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[name=day3kind]').selectOption('holiday');const newer=hospitalHours();newer.week[3]={kind:'work',start:'10:00',end:'14:00',rest:0,overnight:false};await putHours(f,newer,1);await p.locator('dialog [type=submit]').click();
 const compare=p.locator('[data-conflict]'),apply=p.locator('[data-retry-hours-save]');
 await apply.waitFor();
 assert.equal(await apply.isDisabled(),true);
 assert.equal(await p.locator('[name=day3kind]').inputValue(),'holiday');
 assert.equal(await compare.locator('tbody tr').count(),1);
 assert.match(await compare.innerText(),/10:00–14:00/);
 await compare.locator('[data-hours-choice="day3"]').selectOption('draft');
 await apply.click();await p.waitForFunction(()=>!document.querySelector('dialog'));
 const r=await f.api('GET',null,'settings=hours');assert.equal(r.revision,3);assert.equal(r.hours.week[3].kind,'holiday');
});
for(const width of [390,1440])test('hospital hours automatically merge separate weekdays, exception additions and removals '+width,async t=>{
 const f=await fixture(t,width),p=f.p,base=hospitalHours();
 base.exceptions=[{date:'2026-12-23',kind:'holiday',label:'삭제할 예외'}];
 await putHours(f,base);await f.post(schedule());await f.post(record());
 const records=JSON.stringify({plans:scheduleRows(f),punches:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});
 await p.locator('[data-hours-settings]').click();
 const d=p.locator('dialog');
 await d.locator('[name=day3kind]').selectOption('holiday');
 await d.locator('[data-exception-wrap] summary').click();
 await d.locator('[data-remove-hours]').click();
 await d.locator('[data-holiday-date="2026-12-25"]').check();
 const latest=hospitalHours();
 latest.week[1].start='10:00';latest.weeklyAlertHours=42;
 latest.exceptions=[...base.exceptions,{date:'2026-12-24',kind:'holiday',label:'다른 관리자 예외'}];
 await putHours(f,latest,1);
 await d.locator('[type=submit]').click();
 await d.waitFor({state:'detached'});
 const saved=await f.api('GET',null,'settings=hours');
 assert.equal(saved.revision,3);
 assert.equal(saved.hours.week[1].start,'10:00');
 assert.equal(saved.hours.week[3].kind,'holiday');
 assert.equal(saved.hours.weeklyAlertHours,42);
 assert.deepEqual(Array.from(saved.hours.exceptions,entry=>entry.date),['2026-12-24','2026-12-25']);
 assert.equal(JSON.stringify({plans:scheduleRows(f),punches:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),records);
});
test('reused shift stays selected after preview changes and is marked directly edited only when changed',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-01'),startAt:'2026-12-01T11:00:00.000Z',endAt:'2026-12-01T23:00:00.000Z',breakMinutes:90});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await planReady(p);await p.locator('[name=savedShift]').selectOption({label:'20:00–08:00 (다음 날) · 휴게 90분'});await planReady(p);assert.match(await p.locator('[name=savedShift] option:checked').innerText(),/20:00–08:00/);await p.locator('[name=to]').fill('2026-12-09');await planReady(p);assert.match(await p.locator('[name=savedShift] option:checked').innerText(),/20:00–08:00/);await p.locator('[name=rest]').fill('80');await planReady(p);assert.equal(await p.locator('[name=savedShift] option:checked').innerText(),'직접 수정');await p.locator('[name=rest]').fill('90');await planReady(p);assert.match(await p.locator('[name=savedShift] option:checked').innerText(),/20:00–08:00/);await savePlan(p);
});
test('copy fills missing source dates only when holiday filling is selected',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule('2026-12-01'),userId:'owner'});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-10');await p.locator('[name=method]').selectOption('copy');await planReady(p);assert.equal(await p.locator('[name=fillRest]').isChecked(),false);assert.equal(await p.locator('[data-plan-preview] tbody tr').count(),1);await p.locator('[name=fillRest]').check();await planReady(p);assert.equal(await p.locator('[data-plan-preview] tbody tr').count(),3);await savePlan(p);assert.deepEqual(scheduleRows(f).filter(x=>x.work_date>='2026-12-08').map(x=>x.kind),['work','holiday','holiday']);
});
test('attendance arriving after preview can be kept and remaining dates saved without touching record',async t=>{
 const f=await fixture(t),p=f.p;await refreshDay(p,'2026-12-06');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-07');await p.locator('[name=weekday][value="0"]').uncheck();await planReady(p);await f.post({...record('2026-12-06'),userId:'owner'});await p.locator('dialog [type=submit]').click();await p.locator('[data-keep-plan]').waitFor();assert.match(await p.locator('[data-error]').innerText(),/출퇴근 기록/);await p.locator('[data-keep-plan]').click();await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>x.work_date),['2026-12-07']);assert.equal(f.sqlite.prepare('SELECT revision FROM care_staff_attendance').get().revision,1);
});

test('hospital hours history uses readable weekday labels',async t=>{const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await refreshDay(p,'2026-12-08');await p.locator('[data-history]').click();await p.locator('[data-history-body]').filter({hasText:'병원 진료시간 설정'}).waitFor();const text=await p.locator('[data-history-body]').innerText();assert.match(text,/09:00–18:00/);assert.doesNotMatch(text,/hours.save|attendance-hours|enc:/);});

async function seedRoster(f){await f.post({...schedule(),userId:'owner'});await f.post({...schedule(),userId:'vet',kind:'holiday'});await f.post({...record(),userId:'owner',note:'동료에게 비공개 메모'});}
for(const width of [390,1440])test('unregistered roster employee opens one-day schedule directly with the current date '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await seedRoster(f);
 const hours=hospitalHours();
 hours.exceptions=[{date,kind:'work',label:'가상 예외 운영',start:'12:00',end:'18:00',rest:30,overnight:false}];
 await putHours(f,hours);await refreshDay(p,date);
 const before=scheduleRows(f),punches=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();
 assert.equal(await p.locator('[data-roster-plan]').count(),1);
 const open=p.locator('[data-roster-plan="staff"]');
 await open.click();
 const dialog=p.locator('dialog');
 await dialog.getByText(/가상 예외 운영/).waitFor();
 assert.match(await dialog.innerText(),/시험 직원.*2026-12-07/s);
 assert.equal(await dialog.locator('[name=start]').inputValue(),'12:00');
 assert.equal(await p.locator('[data-user]').inputValue(),'');
 assert.deepEqual(scheduleRows(f),before);
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.equal(await open.count(),0);
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),date);
 assert.deepEqual(scheduleRows(f).filter(row=>row.user_id!=='staff'),before);
 assert.equal(scheduleRows(f).find(row=>row.user_id==='staff').start_at,'2026-12-07T03:00:00.000Z');
 assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),punches);
});
test('unregistered roster actions are unavailable to staff without schedule permissions',async t=>{
 const f=await fixture(t,390),p=f.p;
 await seedRoster(f);
 for(const current of sessions.values())if(current.sqlite===f.sqlite)current.actor=current.staff;
 await refreshDay(p);
 assert.equal(await p.locator('[data-roster-plan]').count(),0);
});
for(const width of [390,1440])test('staff roster shows colleagues and filters without exposing private records '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await seedRoster(f);// Switch the authenticated synthetic session to the employee.
 for(const x of sessions.values())if(x.sqlite===f.sqlite)x.actor=x.staff;
 await refreshDay(p,'2026-12-07');assert.match(await p.locator('[data-roster]').innerText(),/시험 원장/);assert.match(await p.locator('[data-roster]').innerText(),/시험 수의사/);assert.match(await p.locator('[data-roster]').innerText(),/시험 직원/);assert.doesNotMatch(await p.locator('[data-day-details]').innerText(),/시험 원장|동료에게 비공개 메모|시험 수의사/);assert.equal(await p.locator('[data-plan]').count(),0);const before=await p.evaluate(()=>calls.length);const stats=await p.locator('.att-stats').innerText();await p.locator('[data-roster-filter]').selectOption('work');
 assert.equal(await p.locator('[data-roster] .att-roster-person').count(),1);assert.match(await p.locator('[data-roster]').innerText(),/시험 원장/);assert.doesNotMatch(await p.locator('[data-day="2026-12-07"]').innerText(),/시험 수의사/);await p.locator('[data-roster-filter]').selectOption('holiday');assert.match(await p.locator('[data-roster] .att-roster-person').innerText(),/시험 수의사.*휴무/s);await p.locator('[data-roster-filter]').selectOption('unregistered');assert.match(await p.locator('[data-roster] .att-roster-person').innerText(),/시험 직원.*미등록/s);assert.equal(await p.evaluate(()=>calls.length),before);assert.equal(await p.locator('.att-stats').innerText(),stats);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.locator('[data-roster-filter]').selectOption('');if(process.env.ATT_SHOTS){await p.locator('[data-roster]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'staff-roster-'+width+'.png')});}
});
test('roster filter persists through refresh and month navigation without changing stored schedules',async t=>{
 const f=await fixture(t),p=f.p;await seedRoster(f);await refreshDay(p,'2026-12-07');const saved=JSON.stringify(scheduleRows(f));await p.locator('[data-roster-filter]').selectOption('holiday');await p.locator('[data-refresh]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-roster-filter]').inputValue(),'holiday');await p.locator('[data-next]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-roster-filter]').inputValue(),'holiday');assert.match(await p.locator('[data-roster]').innerText(),/이 조건에 해당하는 직원이 없습니다/);await p.locator('[data-prev]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-roster-filter]').inputValue(),'holiday');assert.equal(JSON.stringify(scheduleRows(f)),saved);
});
test('holiday roster explicitly shows actual attendance and manager detail permissions stay separate',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...schedule(),kind:'holiday'});await f.post(record());await refreshDay(p,'2026-12-07');await p.locator('[data-roster-filter]').selectOption('holiday');assert.match(await p.locator('[data-roster] .att-roster-person').innerText(),/시험 직원.*휴무.*출근.*퇴근/s);await p.locator('[data-plan-edit="staff"]').click();await p.locator('[data-close]').click();assert.equal(await p.locator('[data-roster-filter]').inputValue(),'holiday');assert.equal(await p.locator('[data-review]').count(),1);
});

for(const width of [390,1440])test('copy hospital hours previews selected days and preserves other drafts and records '+width,async t=>{
 const f=await fixture(t,width),p=f.p,h=hospitalHours();h.week[1]={kind:'work',start:'20:00',end:'08:00',rest:90,overnight:true};h.week[3]={kind:'holiday'};h.exceptions=[{date:'2026-12-25',kind:'holiday',label:'성탄절'}];await putHours(f,h);await f.post(schedule());await f.post(record());const original=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});await p.locator('[data-hours-settings]').click();await p.locator('[name=day1start]').waitFor();await p.locator('[name=day2start]').fill('10:00');await p.locator('[data-exception-wrap] summary').first().click();await p.locator('[name=ex0label]').fill('성탄절 휴진');await p.locator('[data-hours-copy] summary').click();await p.locator('[data-copy-target="3"]').check();await p.locator('[data-copy-target="5"]').check();assert.match(await p.locator('[data-copy-preview]').innerText(),/수요일: 휴진 → 20:00–08:00 \(다음 날\)/);await p.locator('[data-copy-hours]').click();assert.equal(await p.locator('[name=day3start]').inputValue(),'20:00');assert.equal(await p.locator('[name=day5overnight]').isChecked(),true);assert.equal(await p.locator('[name=day2start]').inputValue(),'10:00');assert.equal(await p.locator('[name=ex0label]').inputValue(),'성탄절 휴진');assert.equal(await p.locator('[data-copy-hours]').isDisabled(),true);assert.equal(await p.locator('dialog').count(),1);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS){await p.locator('[data-hours-copy]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'hours-copy-'+width+'.png')});}await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'연결 실패'}).waitFor();assert.equal(await p.locator('[name=day5start]').inputValue(),'20:00');assert.equal(await p.locator('[name=day2start]').inputValue(),'10:00');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const r=await f.api('GET',null,'settings=hours');assert.equal(r.hours.week[3].start,'20:00');assert.equal(r.hours.week[5].rest,90);assert.equal(r.hours.week[2].start,'10:00');assert.equal(r.hours.week[6].start,'09:00');assert.equal(r.hours.exceptions[0].label,'성탄절 휴진');assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),original);
});
test('normalized or restored hospital settings close immediately while copy selection alone is not a draft',async t=>{
 const f=await fixture(t),p=f.p,h=hospitalHours();h.exceptions=[{date:'2026-12-25',kind:'holiday',label:'성탄절'}];await putHours(f,h);await p.locator('[data-hours-settings]').click();await p.locator('[data-exception-wrap] summary').first().click();await p.locator('[name=ex0label]').fill('성탄절 ');await p.locator('[name=day1start]').fill('10:00');await p.locator('[name=day1start]').fill('09:00');await p.locator('[data-hours-copy] summary').click();await p.locator('[data-copy-target="3"]').check();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,'settings=hours')).revision,1);
});
test('actual copied hours still protect unsaved content on close and cancel preserves target choices',async t=>{
 const f=await fixture(t),p=f.p,h=hospitalHours();h.week[3]={kind:'holiday'};await putHours(f,h);await p.locator('[data-hours-settings]').click();await p.locator('[name=day3kind]').waitFor();await p.locator('[data-hours-copy] summary').click();await p.locator('[data-copy-target="3"]').check();await p.locator('[data-copy-hours]').click();await p.locator('[data-close]').click();await p.locator('[data-dialog-cancel]').click();assert.equal(await p.locator('[name=day3kind]').inputValue(),'work');assert.equal(await p.locator('[data-copy-target="3"]').isChecked(),true);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'true');
});
test('hours copy rejects incomplete and invalid source; source day cannot be a target',async t=>{
 const f=await fixture(t),p=f.p;await p.locator('[data-hours-settings]').click();await p.locator('[name=day1kind]').waitFor();await p.locator('[data-hours-copy] summary').click();await p.locator('[data-copy-target="2"]').check();assert.equal(await p.locator('[data-copy-target="1"]').isDisabled(),true);assert.equal(await p.locator('[data-copy-hours]').isDisabled(),true);await p.locator('[name=day1kind]').selectOption('work');await p.locator('[name=day1start]').fill('09:00');await p.locator('[name=day1end]').fill('08:00');assert.equal(await p.locator('[data-copy-hours]').isDisabled(),true);await p.locator('[name=day1end]').fill('18:00');await p.locator('[name=day1rest]').fill('600');assert.equal(await p.locator('[data-copy-hours]').isDisabled(),true);await p.locator('[name=day1rest]').fill('60');assert.equal(await p.locator('[data-copy-hours]').isDisabled(),false);await p.locator('[data-copy-hours]').click();assert.equal(await p.locator('[name=day2start]').inputValue(),'09:00');assert.equal(await p.locator('[data-copy-hours]').isDisabled(),true);
});

for(const width of [390,1440])test('fill holidays spans only registered months and preserves every existing schedule and attendance '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post({...schedule('2026-10-01'),kind:'holiday'});await f.post(record());await f.post({...record('2026-12-08'),outAt:'2026-12-08T00:00:00.000Z',inAt:'2026-12-07T15:00:00.000Z',breakMinutes:0});
 const oldPlans=scheduleRows(f),oldRecords=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await refreshDay(p);await p.locator('[data-fill-holidays]').click();await planReady(p);assert.equal(await p.locator('[name=fillScope]').inputValue(),'registered');assert.equal(await p.locator('[name=extraEmployee]:checked').count(),2);assert.equal(await p.locator('[data-plan-preview] tbody tr').count(),183);assert.match(await p.locator('[data-targets]').innerText(),/기존 3건 유지/);assert.equal(await p.locator('[name=replace]').isVisible(),false);assert.equal(await p.locator('[data-range]').isVisible(),false);
 const exclude=p.locator('[data-plan-preview] input[aria-label="2026-12-25 시험 직원 적용"]');await exclude.uncheck();assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'holiday-fill-'+width+'.png')});await savePlan(p);
 const after=scheduleRows(f);for(const old of oldPlans)assert.deepEqual(after.find(x=>x.user_id===old.user_id&&x.work_date===old.work_date),old);assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),oldRecords);assert.equal(after.filter(x=>!oldPlans.some(o=>o.user_id===x.user_id&&o.work_date===x.work_date)).length,182);assert.ok(after.filter(x=>x.kind!=='holiday').length===1);assert.ok(!after.some(x=>x.work_date.startsWith('2026-11')));assert.ok(!after.some(x=>x.work_date==='2026-12-25'&&x.user_id==='staff'));await p.locator('[data-day="2026-12-06"]').click();assert.match(await p.locator('[data-roster]').innerText(),/휴무 3명/);
});
test('holiday filling honors selected employee and range; partial retry does not duplicate writes',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await p.locator('[data-user]').selectOption('staff');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-fill-holidays]').click();await planReady(p);assert.equal(await p.locator('[name=extraEmployee]:checked').count(),0);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('2026-12-06');await p.locator('[name=to]').fill('2026-12-09');await planReady(p);assert.equal(await p.locator('[data-plan-preview] tbody tr').count(),3);
 await p.evaluate(()=>{const original=adapter.request;let n=0;adapter.request=async(path,o={})=>{if(o.method==='POST'&&++n===2)throw Error('일부 저장 실패');return original(path,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'일부 저장 실패'}).waitFor();assert.equal(await p.locator('[name=from]').inputValue(),'2026-12-06');await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>[x.user_id,x.work_date,x.kind]),[['staff','2026-12-06','holiday'],['staff','2026-12-07','work'],['staff','2026-12-08','holiday'],['staff','2026-12-09','holiday']]);assert.equal(f.sqlite.prepare("SELECT count(*) n FROM care_staff_attendance_audit WHERE action='schedule.save'").get().n,4);
});
test('holiday filling does not overwrite attendance arriving after preview and supports remaining dates',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await p.locator('[data-user]').selectOption('staff');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-fill-holidays]').click();await planReady(p);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('2026-12-07');await p.locator('[name=to]').fill('2026-12-09');await planReady(p);await f.post({...record('2026-12-08'),inAt:'2026-12-07T15:00:00.000Z',outAt:'2026-12-08T00:00:00.000Z',breakMinutes:0});await p.locator('dialog [type=submit]').click();await p.locator('[data-keep-plan]').waitFor();assert.equal(await p.locator('[data-retry-plan]').count(),0);await p.locator('[data-keep-plan]').click();await savePlan(p);assert.ok(!scheduleRows(f).some(x=>x.work_date==='2026-12-08'));assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,1);assert.equal(scheduleRows(f).find(x=>x.work_date==='2026-12-09').kind,'holiday');
});
test('empty registered months do not create holidays and employee cannot access filling',async t=>{
 const f=await fixture(t),p=f.p;await p.locator('[data-fill-holidays]').click();await planReady(p);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[data-plan-preview] tbody tr').count(),0);assert.equal(scheduleRows(f).length,0);const staff=await fixture(t,390,'staff');assert.equal(await staff.p.locator('[data-fill-holidays]').count(),0);
});
for(const width of [390,1440])test('Korean holidays and substitutes are display-only and visible to employees '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p;assert.match(await p.locator('[data-day="2026-12-25"]').innerText(),/성탄절/);assert.match(await p.locator('[data-day="2026-12-25"]').getAttribute('aria-label'),/성탄절/);assert.equal(await p.locator('[data-day="2026-12-26"] .att-public-holiday').count(),0);assert.equal(await p.locator('[data-day="2026-12-06"] .att-red-date').count(),1);
 await p.locator('[data-month]').fill('2027-02');await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.match(await p.locator('[data-day="2027-02-09"]').innerText(),/대체공휴일\(설날\)/);if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'holiday-calendar-'+width+'.png'),fullPage:true});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.locator('[data-month]').fill('2027-06');await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-day="2027-06-07"] .att-public-holiday').count(),0);
 await p.locator('[data-month]').fill('2028-01');await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.match(await p.locator('.att-holiday-unavailable').innerText(),/아직 제공되지 않습니다/);assert.equal(await p.evaluate(()=>calls.filter(c=>c.o.method==='POST').length),0);assert.equal(scheduleRows(f).length,0);
});
test('holiday names appear in schedule date picker without altering chosen work hours',async t=>{
 const f=await fixture(t),p=f.p;await refreshDay(p,'2026-12-25');await p.locator('[data-plan]').click();await p.locator('[name=method]').selectOption('dates');await planReady(p);assert.match(await p.locator('[data-pick="2026-12-25"]').innerText(),/성탄절/);assert.match(await p.locator('[data-plan-preview]').innerText(),/성탄절/);assert.match(await p.locator('[data-targets]').innerText(),/근무 1/);await savePlan(p);assert.equal(scheduleRows(f)[0].kind,'work');
});

test('opening fill preview is not a draft and cleared manual dates cannot block registered-month filling',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await refreshDay(p);await p.locator('[data-fill-holidays]').click();await planReady(p);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);await p.locator('[data-fill-holidays]').click();await planReady(p);await p.locator('[name=fillScope]').selectOption('range');await p.locator('[name=from]').fill('');await p.locator('[name=fillScope]').selectOption('registered');await planReady(p);assert.equal(await p.locator('[name=from]').isDisabled(),true);assert.equal(await p.locator('dialog form').evaluate(f=>f.checkValidity()),true);
});
test('all official 2026 and 2027 holiday dates match reviewed almanacs without invented substitutes',()=>{
 const source=fs.readFileSync(path.join(root,'clinic-attendance.js'),'utf8'),start=source.indexOf(' const publicHolidays='),end=source.indexOf(' function mount(root,a){');const c=vm.createContext({});vm.runInContext(source.slice(start,end)+';globalThis.calendar=publicHolidays;',c);
 const dates={2026:'01-01 02-16 02-17 02-18 03-01 03-02 05-01 05-05 05-24 05-25 06-03 06-06 07-17 08-15 08-17 09-24 09-25 09-26 10-03 10-05 10-09 12-25',2027:'01-01 02-06 02-07 02-08 02-09 03-01 05-01 05-03 05-05 05-13 06-06 07-17 07-19 08-15 08-16 09-14 09-15 09-16 10-03 10-04 10-09 10-11 12-25 12-27'};
 for(const year of [2026,2027]){assert.deepEqual(Object.keys(c.calendar[year]).sort(),dates[year].split(' ').sort());for(const date of Object.keys(c.calendar[year]))assert.equal(new Date(year+'-'+date+'T00:00:00Z').toISOString().slice(0,10),year+'-'+date);}
 assert.match(c.calendar[2027]['07-19'],/대체공휴일/);assert.match(c.calendar[2026]['06-03'],/선거/);
});


for(const width of [390,1440])test('public holiday hours group and individual selection persists exceptions and preserves schedules '+width,async t=>{
 const f=await fixture(t,width),p=f.p,h=hospitalHours();h.exceptions=[{date:'2026-12-25',label:'기존 성탄절 오후 진료',kind:'work',start:'13:00',end:'17:00',rest:0,overnight:false}];await putHours(f,h);await f.post(schedule());await f.post(record());const before=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-year]').waitFor();assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);await p.locator('[name=day2start]').fill('10:00');await p.locator('[data-exception-wrap] summary').first().click();await p.locator('[name=ex0label]').fill('성탄절 직접 수정');await p.locator('[data-holiday-year]').selectOption('2027');await p.locator('[data-holiday-group=seollal]').check();assert.equal(await p.locator('[data-holiday-date]:checked').count(),3);await p.locator('[data-holiday-date="2027-02-06"]').uncheck();assert.equal(await p.locator('[data-holiday-group=seollal]').evaluate(x=>x.indeterminate),true);await p.locator('[data-holiday-apply]').click();assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);assert.match(await p.locator('[data-holiday-result]').innerText(),/2일/);await p.locator('[data-holiday-group=seollal]').check();await p.locator('[data-holiday-group=seollal]').uncheck();await p.locator('[data-holiday-date="2027-02-06"]').check();await p.locator('[data-holiday-kind]').selectOption('work');await p.locator('[data-holiday-start]').fill('10:00');await p.locator('[data-holiday-end]').fill('14:00');await p.locator('[data-holiday-rest]').fill('30');await p.locator('[data-holiday-apply]').click();assert.equal(await p.locator('[name=day2start]').inputValue(),'10:00');assert.equal(await p.locator('[name=ex0label]').inputValue(),'성탄절 직접 수정');assert.equal(await p.locator('dialog').count(),1);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS){await p.locator('[data-holiday-hours]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'holiday-hours-'+width+'.png')});}await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[data-holiday-date="2027-02-06"]').isChecked(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);const saved=await f.api('GET',null,'settings=hours');assert.equal(saved.hours.exceptions.length,4);assert.equal(saved.hours.exceptions.find(x=>x.date==='2027-02-06').start,'10:00');assert.equal(saved.hours.exceptions.find(x=>x.date==='2027-02-07').kind,'holiday');assert.equal(saved.hours.exceptions[0].label,'성탄절 직접 수정');assert.equal(saved.hours.week[2].start,'10:00');assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),before);
 await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-year]').waitFor();await p.locator('[data-holiday-year]').selectOption('2027');assert.match(await p.locator('[data-holiday-date="2027-02-06"]').locator('..').innerText(),/현재 날짜별 설정: 10:00–14:00/);await p.locator('[data-close]').click();await p.locator('[data-plan]').click();await planReady(p);await p.locator('[name=from]').fill('2027-02-06');await p.locator('[name=to]').fill('2027-02-09');await planReady(p);assert.match(await p.locator('[data-plan-preview]').innerText(),/10:00–14:00/);assert.match(await p.locator('[data-plan-preview]').innerText(),/설날/);assert.match(await p.locator('[data-targets]').innerText(),/근무 2 · 휴무 2/);await savePlan(p);assert.equal(scheduleRows(f).find(x=>x.work_date==='2027-02-06').start_at,'2027-02-06T01:00:00.000Z');assert.equal(scheduleRows(f).find(x=>x.work_date==='2027-02-07').kind,'holiday');assert.equal(scheduleRows(f).find(x=>x.work_date==='2027-02-09').start_at,'2027-02-09T01:00:00.000Z');
});
test('holiday group selection is distinct and reversible without saving or discard prompt',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-year]').waitFor();await p.locator('[data-holiday-year]').selectOption('2027');await p.locator('[data-holiday-group=substitute]').check();const dates=await p.locator('[data-holiday-date]:checked').evaluateAll(xs=>xs.map(x=>x.dataset.holidayDate));assert.ok(dates.includes('2027-02-09'));assert.ok(!dates.includes('2027-02-07'));await p.locator('[data-holiday-group=chuseok]').check();assert.equal(await p.locator('[data-holiday-date="2027-09-15"]').isChecked(),true);await p.locator('[data-holiday-group=all]').check();assert.equal(await p.locator('[data-holiday-date]:checked').count(),await p.locator('[data-holiday-date]').count());await p.locator('[data-holiday-group=all]').uncheck();assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,'settings=hours')).revision,1);
});
test('holiday hours validate time overnight duration and preserve labels and unique dates',async t=>{
 const f=await fixture(t),p=f.p,h=hospitalHours();h.exceptions=[{date:'2026-12-25',label:'보존할 이름',kind:'holiday'}];await putHours(f,h);await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-year]').waitFor();await p.locator('[data-holiday-date="2026-12-25"]').check();assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);await p.locator('[data-holiday-kind]').selectOption('work');assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);await p.locator('[data-holiday-start]').fill('20:00');await p.locator('[data-holiday-end]').fill('08:00');assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);await p.locator('[data-holiday-night]').check();await p.locator('[data-holiday-rest]').fill('720');assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);await p.locator('[data-holiday-rest]').fill('60');await p.locator('[data-holiday-apply]').click();assert.equal(await p.locator('[data-exception]').count(),1);assert.equal(await p.locator('[name=ex0label]').inputValue(),'보존할 이름');assert.equal(await p.locator('[name=ex0overnight]').isChecked(),true);assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const saved=await f.api('GET',null,'settings=hours');assert.equal(saved.hours.exceptions[0].rest,60);assert.equal(saved.hours.exceptions[0].overnight,true);
});
test('holiday hours respects 120 date limit and unknown years without guessing',async t=>{
 const f=await fixture(t),p=f.p,h=hospitalHours();h.exceptions=Array.from({length:120},(_,i)=>({date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),kind:'holiday',label:'기존'}));await putHours(f,h);await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-year]').waitFor();await p.locator('[data-holiday-date="2026-12-25"]').check();assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);assert.match(await p.locator('[data-holiday-status]').innerText(),/120개/);assert.equal(await p.locator('[data-exception]').count(),120);await p.locator('[data-holiday-date="2026-12-25"]').uncheck();await p.locator('[data-close]').click();await p.locator('[data-month]').fill('2028-01');await p.locator('[data-month]').dispatchEvent('change');await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-year]').waitFor();assert.equal(await p.locator('[data-holiday-year]').inputValue(),'2028');assert.match(await p.locator('[data-holiday-dates]').innerText(),/아직 제공되지/);assert.equal(await p.locator('[data-holiday-group=all]').isDisabled(),true);assert.equal(await p.locator('[data-holiday-apply]').isDisabled(),true);
});
test('holiday hours conflict preserves staged dates and choices before explicit resolution',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-date="2026-12-25"]').check();await p.locator('[data-holiday-apply]').click();
 await p.locator('[name=day1start]').fill('11:00');
 const h=hospitalHours();h.week[1].start='10:00';await putHours(f,h,1);
 await p.locator('dialog [type=submit]').click();await p.locator('[data-retry-hours-save]').waitFor();
 assert.equal(await p.locator('[data-holiday-year]').isDisabled(),true);
 assert.equal(await p.locator('[data-holiday-date="2026-12-25"]').isChecked(),true);
 assert.equal(await p.locator('[name=ex0date]').inputValue(),'2026-12-25');
 assert.match(await p.locator('[data-conflict]').innerText(),/10:00–18:00/);
 assert.doesNotMatch(await p.locator('[data-conflict]').innerText(),/2026-12-25/);
 assert.equal((await f.api('GET',null,'settings=hours')).hours.exceptions.length,0);
 await p.locator('[data-hours-choice="day1"]').selectOption('saved');
 await p.locator('[data-retry-hours-save]').click();await p.locator('dialog').waitFor({state:'detached'});
 const saved=await f.api('GET',null,'settings=hours');
 assert.equal(saved.hours.week[1].start,'10:00');
 assert.equal(saved.hours.exceptions[0].date,'2026-12-25');
});


for(const width of [390,1440])test('final hours save includes pending holiday selections and retries without changing existing records '+width,async t=>{
 const f=await fixture(t,width),p=f.p,h=hospitalHours();h.exceptions=[{date:'2026-12-24',kind:'holiday',label:'직접 정한 휴진'}];await putHours(f,h);await f.post(schedule());await f.post(record());const before=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-date="2026-12-25"]').check();await p.locator('[data-holiday-kind]').selectOption('work');await p.locator('[data-holiday-start]').fill('10:00');await p.locator('[data-holiday-end]').fill('14:00');await p.locator('[data-holiday-rest]').fill('30');await p.locator('[name=day1start]').fill('10:00');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);assert.match(await p.locator('[data-holiday-status]').innerText(),/1일 저장에 포함/);assert.equal(await p.locator('[data-exception]').count(),1);await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[data-holiday-date="2026-12-25"]').isChecked(),true);assert.equal(await p.locator('[data-holiday-start]').inputValue(),'10:00');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const saved=await f.api('GET',null,'settings=hours');assert.equal(saved.hours.week[1].start,'10:00');assert.equal(saved.hours.exceptions.length,2);assert.equal(saved.hours.exceptions[1].start,'10:00');assert.equal(saved.hours.exceptions[1].rest,30);assert.equal(saved.hours.exceptions[0].label,'직접 정한 휴진');assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),before);const posted=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body)));assert.equal(posted.length,2);assert.equal(posted[0].requestKey,posted[1].requestKey);
});
test('pending invalid holiday cannot be silently omitted and year switch preserves both years',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[name=day1start]').fill('10:00');await p.locator('[data-holiday-date="2026-12-25"]').check();await p.locator('[data-holiday-kind]').selectOption('work');await p.locator('dialog [type=submit]').click();assert.match(await p.locator('[data-error]').innerText(),/진료 시작/);assert.equal((await f.api('GET',null,'settings=hours')).revision,1);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'true');await p.locator('[data-holiday-year]').selectOption('2027');assert.equal(await p.locator('[data-holiday-year]').inputValue(),'2026');await p.locator('[data-holiday-start]').fill('10:00');await p.locator('[data-holiday-end]').fill('14:00');await p.locator('[data-holiday-year]').selectOption('2027');await p.locator('[data-holiday-date="2027-01-01"]').check();await p.locator('[data-holiday-kind]').selectOption('holiday');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const saved=await f.api('GET',null,'settings=hours');assert.equal(saved.hours.exceptions.find(x=>x.date==='2026-12-25').start,'10:00');assert.equal(saved.hours.exceptions.find(x=>x.date==='2027-01-01').kind,'holiday');
});
test('manual date edits after holiday apply survive final save while changed helper plans remain intentional',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-date="2026-12-25"]').check();await p.locator('[data-holiday-kind]').selectOption('work');await p.locator('[data-holiday-start]').fill('10:00');await p.locator('[data-holiday-end]').fill('14:00');await p.locator('[data-holiday-apply]').click();await p.locator('[name=ex0start]').fill('11:00');await p.locator('[name=ex0label]').fill('직접 수정');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);assert.equal((await f.api('GET',null,'settings=hours')).hours.exceptions[0].start,'11:00');await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-date="2026-12-25"]').check();await p.locator('[data-holiday-kind]').selectOption('work');await p.locator('[data-holiday-start]').fill('12:00');await p.locator('[data-holiday-end]').fill('15:00');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const saved=await f.api('GET',null,'settings=hours');assert.equal(saved.hours.exceptions[0].start,'12:00');assert.equal(saved.hours.exceptions[0].label,'직접 수정');
});
for(const width of [390,1440])test('hours sections keep save visible, collapse saved exceptions and preserve draft during navigation '+width,async t=>{
 const f=await fixture(t,width),p=f.p,h=hospitalHours();h.exceptions=Array.from({length:20},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),kind:'holiday',label:'병원 휴진'}));await putHours(f,h);await p.evaluate(()=>{const h=document.createElement('h2');h.id='viewTitle';h.textContent='직원 근태 관리';document.body.prepend(h);});await refreshDay(p);assert.equal(await p.getByRole('heading',{name:'직원 근태 관리',exact:true}).count(),1);await p.locator('[data-hours-settings]').click();await p.locator('[name=day1start]').fill('10:00');await p.locator('[data-hours-jump=exceptions]').click();assert.equal(await p.locator('[data-exception-wrap][open]').count(),0);await p.locator('[data-exception-wrap] summary').first().click();await p.locator('[name=ex0label]').fill('직접 작성 중');await p.locator('[data-hours-jump=holiday]').click();assert.equal(await p.locator('[name=ex0label]').inputValue(),'직접 작성 중');assert.equal(await p.locator('[name=day1start]').inputValue(),'10:00');const bounds=await p.locator('dialog [type=submit]').boundingBox();assert.ok(bounds.y>=0&&bounds.y+bounds.height<=960);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));assert.ok(await p.locator('[data-hours-body]').evaluate(d=>d.scrollTop>0));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'compact-hours-'+width+'.png')});await p.locator('[data-hours-jump=exceptions]').click();await p.locator('[data-add-hours]').click();assert.equal(await p.locator('[name=ex20date]').evaluate(x=>document.activeElement===x),true);await p.locator('[name=ex20date]').fill('2026-12-30');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api('GET',null,'settings=hours')).hours.exceptions.length,21);
});
test('selected month uses one read, explicit refresh reads own clock in parallel, and registered month reads are bounded to three',async t=>{
 const f=await fixture(t),p=f.p;for(const date of ['2026-10-10','2026-12-10','2027-01-10','2027-02-10'])await f.post(schedule(date));await p.evaluate(()=>{window.readTrace=[];window.inflight=0;window.maxReads=0;const old=adapter.request;adapter.request=async(path,o={})=>{if(o.method==='POST')return old(path,o);const entry={path,start:performance.now()};readTrace.push(entry);maxReads=Math.max(maxReads,++inflight);try{await new Promise(r=>setTimeout(r,150));return await old(path,o);}finally{entry.end=performance.now();inflight--;}};});await p.locator('[data-prev]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);const month=await p.evaluate(()=>({trace:readTrace,max:maxReads}));
 assert.deepEqual(month.trace.map(x=>x.path),['/attendance?month=2026-11']);
 assert.equal(month.max,1);
 await p.evaluate(()=>{readTrace=[];maxReads=0;});
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 const refreshed=await p.evaluate(()=>({trace:readTrace,max:maxReads}));
 assert.deepEqual(refreshed.trace.map(x=>x.path),['/attendance?month=2026-11','/attendance?month=2026-12&userId=owner&settings=clock']);
 assert.equal(refreshed.max,2);
 assert.ok(refreshed.trace[1].start<refreshed.trace[0].end);
 await p.evaluate(()=>{readTrace=[];maxReads=0;});await p.locator('[data-fill-holidays]').click();await planReady(p);const fill=await p.evaluate(()=>({trace:readTrace,max:maxReads}));assert.equal(fill.trace.length,5);assert.equal(fill.max,3);assert.equal(new Set(fill.trace.map(x=>x.path)).size,5);assert.equal(fill.trace[0].path,'/attendance?settings=schedule-months');assert.equal(scheduleRows(f).length,4);
});
test('same pending month and clock reads are shared by path, failed month is retryable and server date controls own record',async t=>{
 const f=await fixture(t),p=f.p,month='/attendance?month=2026-12',clock=month+'&userId=owner&settings=clock';
 await p.evaluate(month=>{
  const original=adapter.request;let rejectMonth=true;
  window.sharedReads=[];
  adapter.request=async(path,options)=>{
   sharedReads.push(path);
   if(path===month&&rejectMonth){rejectMonth=false;throw Error('조회 실패 시험');}
   return original(path,options);
  };
 },month);
 await p.evaluate(()=>Promise.all([view.open('2026-12-08'),view.open('2026-12-08')]));
 assert.deepEqual(await p.evaluate(()=>sharedReads),[month,clock]);
 assert.match(await p.locator('.att-status').innerText(),/조회 실패 시험/);
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.deepEqual(await p.evaluate(()=>sharedReads),[month,clock,month]);
 assert.doesNotMatch(await p.locator('.att-status').innerText(),/실패/);
 f.setClock('2027-01-02T01:00:00.000Z');
 await f.post({...record('2027-01-02'),userId:'owner',inAt:'2027-01-01T15:00:00.000Z',outAt:'2027-01-02T00:00:00.000Z'});
 await p.locator('[data-prev]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.equal(await p.locator('[data-clock]').innerText(),'내 기록 보기');
});

for(const width of [390,1440])test('the selected month appears read-only before details and denial clears cached dates '+width,async t=>{
 const f=await fixture(t,width),p=f.p,november='/attendance?month=2026-11';
 await f.post(schedule('2026-11-26'));
 await p.evaluate(path=>{
  const request=adapter.request;
  window.blockCalendarDetails=true;
  adapter.request=async(p,o)=>{
   if(p!==path||!window.blockCalendarDetails)return request(p,o);
   window.finishCalendarDetails=window.denyCalendarDetails=null;
   return request(p,{...o,readResponse:async response=>{
    const details=await o.readResponse(response);
    await new Promise((resolve,reject)=>{
     window.finishCalendarDetails=resolve;
     window.denyCalendarDetails=()=>reject(Object.assign(Error('근태 조회 권한이 없습니다.'),{status:403}));
    });
    return details;
   }});
  };
 },november);
 const day=p.locator('[data-day="2026-11-26"]');
 await p.locator('[data-prev]').click();
 await p.locator('[data-month-preview="fresh"] [data-day="2026-11-26"]').waitFor();
 assert.equal(await day.isDisabled(),true);
 assert.equal(await p.locator('[data-clock]').isEnabled(),true);
 assert.equal(await p.locator('.att-summary').count(),0);
 assert.equal(await p.evaluate(path=>calls.filter(x=>x.p.startsWith(path)).length,november),1);
 await p.waitForFunction(()=>window.finishCalendarDetails);
 await p.evaluate(()=>finishCalendarDetails());
 await p.locator('.att-summary').waitFor();
 assert.equal(await day.isEnabled(),true);
 await p.locator('[data-next]').click();
 await p.locator('[data-day="2026-12-26"]:not(:disabled)').waitFor();
 await p.locator('[data-prev]').click();
 await p.locator('[data-month-preview="previous"] [data-day="2026-11-26"]').waitFor();
 assert.match(await p.locator('.att-status').innerText(),/이전 조회 결과 · 읽기 전용/);
 assert.equal(await day.isDisabled(),true);
 assert.equal(await p.locator('[data-plan]').isDisabled(),true);
 await p.waitForFunction(()=>window.denyCalendarDetails);
 await p.evaluate(()=>denyCalendarDetails());
 await p.getByText(/근태 조회 권한이 없습니다/).waitFor();
 assert.equal(await p.locator('.att-calendar').count(),0);
 assert.equal(await p.locator('[data-clock]').isEnabled(),true);
 await p.locator('[data-month-retry]').click();
 await p.locator('[data-month-preview="fresh"]').waitFor();
 assert.equal(await p.locator('[data-month-preview="previous"]').count(),0);
 await p.waitForFunction(()=>window.finishCalendarDetails);
 await p.evaluate(()=>finishCalendarDetails());
 await p.locator('.att-summary').waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('unapplied holiday conflicts compare only the same date and keep independent changes '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-date="2026-12-25"]').check();
 await p.locator('[name=day3kind]').selectOption('holiday');
 const other=hospitalHours();other.week[1].start='10:00';
 other.exceptions=[{date:'2026-12-25',label:'성탄절 오후',kind:'work',start:'13:00',end:'17:00',rest:0,overnight:false}];
 await putHours(f,other,1);
 await p.locator('dialog [type=submit]').click();await p.locator('[data-retry-hours-save]').waitFor();
 assert.equal(await p.locator('[data-conflict] tbody tr').count(),1);
 assert.match(await p.locator('[data-conflict]').innerText(),/2026-12-25.*성탄절.*휴진/);
 assert.equal(await p.locator('[data-holiday-date="2026-12-25"]').isChecked(),true);
 const bounds=await p.locator('dialog [data-close]').boundingBox();
 assert.ok(bounds.y>=0&&bounds.y+bounds.height<=960);
 await p.locator('[data-hours-choice="2026-12-25"]').selectOption('saved');
 await p.locator('[data-retry-hours-save]').click();await p.locator('dialog').waitFor({state:'detached'});
 const saved=await f.api('GET',null,'settings=hours');
 assert.equal(saved.hours.week[1].start,'10:00');
 assert.equal(saved.hours.week[3].kind,'holiday');
 assert.equal(saved.hours.exceptions[0].start,'13:00');
});
test('unapplied holiday choice protects close and deselecting restores clean state',async t=>{
 const f=await fixture(t),p=f.p;await putHours(f,hospitalHours());await p.locator('[data-hours-settings]').click();await p.locator('[data-holiday-date="2026-12-25"]').check();await p.locator('[data-close]').click();await p.getByRole('button',{name:'취소',exact:true}).click();assert.equal(await p.locator('[data-holiday-date="2026-12-25"]').isChecked(),true);await p.locator('[data-holiday-date="2026-12-25"]').uncheck();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal((await f.api('GET',null,'settings=hours')).revision,1);
});


async function attendanceTheme(p){await p.evaluate(()=>{const root=document.getElementById('root'),wrapper=document.createElement('div');wrapper.id='practiceRoot';wrapper.className='pt';root.before(wrapper);wrapper.append(root);document.body.classList.add('clinic-calm');});for(const file of ['practice-tools.css','clinic-calm.css'])await p.addStyleTag({path:path.join(root,file)});}
for(const width of [390,1440])test('attendance design maintains ordered staff and readable selected colors with real shared styles '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await seedRoster(f);await f.post({...schedule('2026-12-08'),userId:'vet'});await f.post({...schedule('2026-12-08'),userId:'owner',kind:'holiday'});await attendanceTheme(p);await refreshDay(p,'2026-12-07');const before=JSON.stringify(scheduleRows(f));const order=await p.locator('[data-day="2026-12-07"] .att-chip>span').allTextContents(),next=await p.locator('[data-day="2026-12-08"] .att-chip>span').allTextContents();assert.deepEqual(order,['시험 수의사','시험 원장']);assert.deepEqual(next,order);assert.equal(await p.locator('[data-day="2026-12-07"] .att-chip.holiday').evaluate(e=>getComputedStyle(e.querySelector('span')).color),'rgb(82, 103, 117)');assert.equal(await p.locator('[data-day="2026-12-08"] .att-chip.work').evaluate(e=>getComputedStyle(e.querySelector('span')).color),'rgb(22, 102, 94)');assert.equal(await p.locator('[data-plan]').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(24, 118, 111)');assert.equal(await p.locator('[data-day="2026-12-07"] .att-day-people').isVisible(),width>700);assert.equal(await p.locator('[data-day="2026-12-07"] .att-day-counts').isVisible(),width<=700);if(width<=700){assert.match(await p.locator('[data-day="2026-12-07"]').innerText(),/근무 1.*휴무 1.*미등록 1/s);assert.ok((await p.locator('.att-calendar').boundingBox()).height<750);}assert.equal(JSON.stringify(scheduleRows(f)),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.ATT_SHOTS){await p.locator('[data-refresh]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'design-main-'+width+'.png')});await p.locator('.att-calendar').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'design-calendar-'+width+'.png')});}
});
for(const width of [390,1440])test('month controls align with filters and count labels are explicit '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post(record());await f.post({...record(),userId:'vet'});await attendanceTheme(p);await refreshDay(p);const boxes=await p.locator('.att-filters button,.att-filters input,.att-filters select').evaluateAll(xs=>xs.map(x=>({h:x.getBoundingClientRect().height,b:x.getBoundingClientRect().bottom})));assert.ok(boxes.every(x=>x.h===44));assert.ok(Math.max(...boxes.slice(0,3).map(x=>x.b))-Math.min(...boxes.slice(0,3).map(x=>x.b))<1);if(width>700){assert.ok(Math.max(...boxes.map(x=>x.b))-Math.min(...boxes.map(x=>x.b))<1);const labels=await p.locator('.att-filters>label,.att-month-filter>label').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().top));assert.ok(Math.max(...labels)-Math.min(...labels)<1);}assert.match(await p.locator('.att-summary').innerText(),/근태 기록\s*2건/);assert.match(await p.locator('.att-summary').innerText(),/확인된 휴무일 근무/);assert.match(await p.locator('.att-stats thead').innerText(),/근태 기록\(건\)/);
});
for(const role of ['owner','staff'])test('mobile selected roster shows only authorized times and keeps public status '+role,async t=>{
 const f=await fixture(t,390),p=f.p;await seedRoster(f);if(role==='staff')for(const x of sessions.values())if(x.sqlite===f.sqlite)x.actor=x.staff;await refreshDay(p);assert.match(await p.locator('[data-roster]').innerText(),/시험 수의사.*휴무/s);if(role==='owner')assert.match(await p.locator('[data-roster]').innerText(),/예정 09:00–18:00.*출근 09:00 · 퇴근 19:00/s);else{assert.match(await p.locator('[data-roster]').innerText(),/출퇴근 기록 있음/);assert.doesNotMatch(await p.locator('[data-roster]').innerText(),/09:00|19:00|공개하면/);}await p.locator('[data-roster-filter]').selectOption('holiday');assert.match(await p.locator('[data-day="2026-12-07"]').innerText(),/휴무 1/);assert.doesNotMatch(await p.locator('[data-day="2026-12-07"]').innerText(),/근무 1|미등록 1/);
});
for(const width of [390,1440])test('schedule guidance follows selected mode without resetting entered hours or fortnight anchor '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await putHours(f,hospitalHours());await attendanceTheme(p);await p.locator('[data-plan]').click();await planReady(p);await p.locator('[name=timeSource]').selectOption('manual');await planReady(p);await p.locator('[name=start]').fill('10:30');await planReady(p);assert.equal(await p.locator('[name=anchor]').isVisible(),false);assert.equal(await p.locator('[data-fortnight-help]').isVisible(),false);assert.equal(await p.locator('[data-hours-state]').isVisible(),false);await p.locator('[name=interval]').selectOption('2');await planReady(p);await p.locator('[name=anchor]').fill('2026-12-01');await planReady(p);assert.equal(await p.locator('[data-fortnight-help]').isVisible(),true);await p.locator('[name=interval]').selectOption('1');await planReady(p);await p.locator('[name=interval]').selectOption('2');await planReady(p);assert.equal(await p.locator('[name=anchor]').inputValue(),'2026-12-01');assert.equal(await p.locator('[name=start]').inputValue(),'10:30');await p.locator('[name=timeSource]').selectOption('hospital');await planReady(p);assert.equal(await p.locator('[data-hours-state]').isVisible(),true);await p.locator('[name=timeSource]').selectOption('manual');await planReady(p);assert.equal(await p.locator('[name=start]').inputValue(),'10:30');assert.equal(scheduleRows(f).length,0);
});
for(const width of [390,1440])test('hours section navigation aligns heading below sticky menu without changing saved settings '+width,async t=>{
 const f=await fixture(t,width),p=f.p,h=hospitalHours();h.exceptions=Array.from({length:25},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),kind:'holiday',label:'휴진'}));await putHours(f,h);await attendanceTheme(p);await p.locator('[data-hours-settings]').click();await p.locator('[data-hours-jump=holiday]').click();let gap=await p.evaluate(()=>document.querySelector('[data-hours-section=holiday]').getBoundingClientRect().top-document.querySelector('.att-hours-nav').getBoundingClientRect().bottom);assert.ok(gap>=7&&gap<=10,'heading gap '+gap);await p.locator('[data-hours-jump=exceptions]').click();gap=await p.evaluate(()=>document.querySelector('[data-hours-section=exceptions]').getBoundingClientRect().top-document.querySelector('.att-hours-nav').getBoundingClientRect().bottom);const atEnd=await p.locator('[data-hours-body]').evaluate(e=>Math.abs(e.scrollHeight-e.clientHeight-e.scrollTop)<2);assert.ok(gap>=7&&(gap<=10||atEnd&&gap<40),'exceptions gap '+gap);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'design-hours-'+width+'.png')});await p.locator('[data-close]').click();assert.equal((await f.api('GET',null,'settings=hours')).revision,1);
});

for(const width of [390,1440])test('polish forms share screen font and separated help without changing drafts '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await attendanceTheme(p);await putHours(f,hospitalHours());await p.locator('[data-plan]').click();await planReady(p);const family=await p.locator('#root').evaluate(e=>getComputedStyle(e).fontFamily);assert.equal(await p.locator('dialog').evaluate(e=>getComputedStyle(e).fontFamily),family);assert.equal(await p.locator('dialog h3').evaluate(e=>getComputedStyle(e).fontSize),'18px');const help=await p.locator('[data-fill-help]').evaluate(e=>({display:getComputedStyle(e).display,top:e.getBoundingClientRect().top,previous:e.previousElementSibling.getBoundingClientRect().bottom}));assert.equal(help.display,'block');assert.ok(help.top>=help.previous);await p.locator('[name=timeSource]').selectOption('manual');await planReady(p);await p.locator('[name=start]').fill('10:45');await planReady(p);assert.equal(await p.locator('[name=start]').inputValue(),'10:45');assert.equal(await p.locator('[name=overnight]').evaluate(e=>getComputedStyle(e.closest('label')).flexDirection),'row');assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'polish-form-'+width+'.png')});await p.locator('[data-close]').click();await p.getByRole('button',{name:'취소',exact:true}).click();assert.equal(await p.locator('[name=start]').inputValue(),'10:45');assert.equal(scheduleRows(f).length,0);
});
for(const width of [320,390])test('polish mobile roster uses equal full-width rows and keeps names times readable '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await seedRoster(f);await attendanceTheme(p);await refreshDay(p);const before=JSON.stringify(scheduleRows(f));const boxes=await p.locator('.att-roster-person').evaluateAll(xs=>xs.map(e=>({x:e.getBoundingClientRect().x,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,overflow:e.scrollWidth>e.clientWidth+1})));assert.equal(boxes.length,3);assert.ok(boxes.every(b=>b.x===boxes[0].x&&b.width===boxes[0].width&&!b.overflow));assert.ok(boxes[0].width>240);assert.match(await p.locator('[data-roster]').innerText(),/예정 09:00–18:00/);assert.equal(JSON.stringify(scheduleRows(f)),before);if(process.env.ATT_SHOTS){await p.locator('[data-roster]').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(process.env.ATT_SHOTS,'polish-roster-'+width+'.png')});}
});
const statusSnapshot=f=>JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),audit:f.sqlite.prepare('SELECT * FROM care_staff_attendance_audit').all()});
async function summaryValue(p,label){return p.locator('.att-summary>div').filter({has:p.locator('small').filter({hasText:new RegExp('^'+label+'$')})}).locator('b').innerText();}
for(const width of [390,1440])for(const failed of ['clock','month'])test('attendance independent reads keep the successful section and retry only '+failed+' '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await f.post(record());await f.post(record('2026-12-06'));await f.post(record('2026-11-01'));
 await refreshDay(p);
 assert.equal(await summaryValue(p,'근태 기록'),'2건');
 const baseline=statusSnapshot(f),monthQuery='/attendance?month=2026-11',clockQuery='/attendance?month=2026-12&userId=owner&settings=clock';
 await p.evaluate(({blocked,monthQuery,clockQuery})=>{
  const request=adapter.request;window.partialReads=[];window.rejectAttendanceRead=null;
  adapter.request=(path,options)=>{
   if(path===monthQuery||path===clockQuery)partialReads.push(path);
   if(path===blocked&&!window.rejectAttendanceRead)return new Promise((_,reject)=>{window.rejectAttendanceRead=reject;});
   return request(path,options);
  };
 },{blocked:failed==='clock'?clockQuery:monthQuery,monthQuery,clockQuery});
 await p.evaluate(()=>void view.open('2026-11-01'));
 await p.waitForFunction(()=>!!window.rejectAttendanceRead);
 const clock=p.locator('[data-clock]');
 if(failed==='clock'){
  await p.locator('[data-day="2026-11-01"]').waitFor();
  assert.equal(await summaryValue(p,'근태 기록'),'1건');
  assert.equal(await clock.isDisabled(),true);
  await p.locator('.att-calendar').evaluate(node=>{window.displayedMonth=node;});
 }else{
  await p.waitForFunction(()=>!document.querySelector('[data-clock]').disabled);
  assert.equal(await p.locator('.att-summary').count(),0);
  assert.equal(await p.locator('[data-day="2026-12-07"]').count(),0);
 }
 await p.evaluate(()=>window.rejectAttendanceRead(Error('가상 조회 실패')));
 const retry=p.locator(failed==='clock'?'[data-clock-recheck]':'[data-month-retry]');
 await retry.waitFor();
 assert.equal(await p.locator(failed==='clock'?'[data-month-retry]':'[data-clock-recheck]').count(),0);
 assert.equal(await clock.isDisabled(),failed==='clock');
 if(failed==='clock'){await retry.focus();await p.keyboard.press('Enter');}
 else await retry.click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.equal(await retry.count(),0);
 assert.equal(await summaryValue(p,'근태 기록'),'1건');
 assert.equal(await clock.isEnabled(),true);
 if(failed==='clock'){
  assert.equal(await p.evaluate(()=>document.querySelector('.att-calendar')===window.displayedMonth),true);
  assert.equal(await clock.innerText(),'출근 기록');
  assert.equal(await clock.evaluate(el=>el===document.activeElement),false);
 }
 assert.deepEqual(await p.evaluate(()=>window.partialReads),[monthQuery,clockQuery,failed==='clock'?clockQuery:monthQuery]);
 assert.equal(statusSnapshot(f),baseline);
});
for(const width of [390,1440])test('calendar filters leave the verified clock available; explicit refresh reads compact clock status '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await refreshDay(p);
 const before=statusSnapshot(f);
 await p.evaluate(()=>calls.length=0);
 await p.getByRole('button',{name:'이전 달',exact:true}).click();
 await p.locator('[data-day="2026-11-01"]').waitFor();
 assert.equal(await p.locator('[data-clock]').isEnabled(),true);
 await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-day="2026-11-01"]').waitFor();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.deepEqual(await p.evaluate(()=>calls.map(x=>x.p)),[
  '/attendance?month=2026-11','/attendance?month=2026-11&userId=staff'
 ]);
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.deepEqual(await p.evaluate(()=>calls.slice(2).map(x=>x.p)),[
  '/attendance?month=2026-11&userId=staff','/attendance?month=2026-12&userId=owner&settings=clock'
 ]);
 assert.equal(statusSnapshot(f),before);
});
for(const [width,role] of [[390,'staff'],[1440,'owner']])test('current month clock can open checkout while the calendar waits '+width,async t=>{
 const f=await fixture(t,width,role),p=f.p,workDate='2026-11-30';
 const start='2026-11-30T12:00:00.000Z',end='2026-11-30T23:00:00.000Z';
 if(role==='staff')await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance?month=2026-11',{
  method:'POST',body:JSON.stringify({...schedule(workDate),userId:role,startAt:start,endAt:end,breakMinutes:90,requestKey:'overnight-plan'})
 }),f.env,f.owner);
 else await f.post({...schedule(workDate),userId:role,startAt:start,endAt:end,breakMinutes:90});
 f.setClock(start);await f.post({action:'clock.in'});f.setClock(end);
 const monthQuery='/attendance?month=2026-12',clockQuery=monthQuery+'&userId='+role+'&settings=clock';
 await p.evaluate(({monthQuery,clockQuery})=>{
  const original=adapter.request;
  window.currentMonthReads=[];
  adapter.request=async(path,options)=>{
   if(path.startsWith('/attendance?'))currentMonthReads.push(path);
   if(path===monthQuery&&!window.releaseMonth)await new Promise(resolve=>window.releaseMonth=resolve);
   return original(path,options);
  };
  void view.open('2026-12-01');
 },{monthQuery,clockQuery});
 await p.waitForFunction(()=>!!window.releaseMonth&&!document.querySelector('[data-clock]').disabled);
 assert.deepEqual(await p.evaluate(()=>currentMonthReads),[monthQuery,clockQuery]);
 assert.equal(await p.locator('[data-refresh]').isDisabled(),true);
 const clock=p.getByRole('button',{name:'퇴근 기록',exact:true});
 await clock.click();
 const dialog=p.getByRole('dialog'),rest=dialog.locator('[name=breakMinutes]');
 await p.waitForFunction(()=>document.querySelector('[name=breakMinutes]').value==='90');
 const reads=await p.evaluate(()=>currentMonthReads.slice());
 assert.equal(reads.length,3);
 const checkout=new URL(reads[2],'https://test.invalid').searchParams;
 assert.equal(checkout.get('settings'),'checkout');
 assert.equal(checkout.get('date'),workDate);
 assert.equal(checkout.get('userId'),role);
 assert.equal(checkout.get('recordId'),f.sqlite.prepare('SELECT id FROM care_staff_attendance WHERE user_id=?').get(role).id);
 assert.match(await dialog.locator('[data-clock-context]').innerText(),/2026-11-30 근무표/);
 assert.equal(f.sqlite.prepare('SELECT out_at FROM care_staff_attendance WHERE user_id=?').get(role).out_at||'','');
 await rest.fill('75');
 await p.evaluate(()=>releaseMonth());
 await p.locator('[data-day="2026-12-01"]').waitFor();
 assert.equal(await rest.inputValue(),'75');
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 const {items}=await f.api('GET',null,'month=2026-11'+(role==='staff'?'&userId=staff':''));
 const saved=items.find(row=>row.user_id===role);
 assert.equal(saved.work_date,workDate);
 assert.equal(saved.in_at,start);
 assert.equal(saved.out_at,end);
 assert.equal(saved.break_minutes,75);
});
for(const width of [390,1440])test('saved clock activates the checkout before the calendar refresh completes '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await p.evaluate(()=>{
  const original=adapter.request;
  adapter.request=async(path,options)=>{
   const result=await original(path,options);
   if(path==='/attendance?month=2026-12')await new Promise(resolve=>window.releaseSavedCalendar=resolve);
   return result;
  };
 });
 await p.getByRole('button',{name:'출근 기록',exact:true}).click();
 await p.waitForFunction(()=>!!window.releaseSavedCalendar&&!document.querySelector('[data-clock]').disabled);
 assert.equal(await p.locator('[data-refresh]').isDisabled(),true);
 assert.equal(f.sqlite.prepare('SELECT count(*) AS total FROM care_staff_attendance WHERE user_id=?').get('owner').total,1);
 await p.getByRole('button',{name:'퇴근 기록',exact:true}).click();
 const dialog=p.getByRole('dialog'),rest=dialog.locator('[name=breakMinutes]');
 await p.waitForFunction(()=>!document.querySelector('[name=breakMinutes]').disabled);
 await rest.fill('0');
 await p.evaluate(()=>releaseSavedCalendar());
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.equal(await rest.inputValue(),'0');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});
for(const width of [390,1440])test('polish active versus ended shift status preserves records and approval workflow '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule('2026-12-08'));await f.post({...record('2026-12-08'),outAt:'',breakMinutes:0});await f.post({...schedule('2026-12-08'),userId:'vet',kind:'holiday'});await f.post({...schedule(),userId:'owner'});await f.post({...record(),userId:'owner'});const before=statusSnapshot(f);await refreshDay(p,'2026-12-08');assert.equal(await summaryValue(p,'기록 확인 필요'),'0건');assert.equal(await summaryValue(p,'확인 대기'),'1건');assert.match(await p.locator('.att-summary').innerText(),/근무 중 1건/);const staff=p.locator('[data-day-details] article').filter({hasText:'시험 직원'});assert.match(await staff.innerText(),/근무 중/);assert.doesNotMatch(await staff.innerText(),/퇴근 미기록/);const holiday=p.locator('[data-day-details] article').filter({hasText:'시험 수의사'});assert.match(await holiday.innerText(),/휴무.*등록된 출퇴근 기록 없음/s);assert.doesNotMatch(await holiday.innerText(),/출근 미기록|퇴근 미기록|기록 확인 필요/);assert.equal(await p.locator('[data-review]').count(),0);assert.equal(statusSnapshot(f),before);
 f.setClock('2026-12-08T10:00:00.000Z');await refreshDay(p,'2026-12-08');assert.equal(await summaryValue(p,'기록 확인 필요'),'1건');assert.equal(await summaryValue(p,'확인 대기'),'1건');assert.doesNotMatch(await p.locator('.att-summary').innerText(),/근무 중/);assert.match(await staff.innerText(),/퇴근 기록 확인 필요/);assert.equal(statusSnapshot(f),before);await p.locator('[data-day="2026-12-07"]').click();await p.locator('[data-review]').click();assert.match(await p.locator('dialog').innerText(),/실제|확인/);await p.locator('[data-close]').click();assert.equal(statusSnapshot(f),before);
});
test('polish overnight shift uses scheduled end and server time across month boundary',async t=>{
 const f=await fixture(t),p=f.p;f.setClock('2026-12-01T00:00:00.000Z');await f.post({...schedule('2026-11-30'),startAt:'2026-11-30T11:00:00.000Z',endAt:'2026-12-01T02:00:00.000Z'});await f.post({...record('2026-11-30'),inAt:'2026-11-30T11:00:00.000Z',outAt:'',breakMinutes:0});const before=statusSnapshot(f);await p.locator('[data-month]').fill('2026-11');await p.locator('[data-month]').dispatchEvent('change');await refreshDay(p,'2026-11-30');assert.match(await p.locator('[data-day-details]').innerText(),/근무 중/);assert.equal(await summaryValue(p,'기록 확인 필요'),'0건');f.setClock('2026-12-01T03:00:00.000Z');await refreshDay(p,'2026-11-30');assert.match(await p.locator('[data-day-details]').innerText(),/퇴근 기록 확인 필요/);assert.equal(await summaryValue(p,'기록 확인 필요'),'1건');assert.equal(statusSnapshot(f),before);
});
test('polish unscheduled current shift and past missing workday remain distinct from holiday',async t=>{
 const f=await fixture(t),p=f.p;await f.post({...record('2026-12-08'),outAt:'',breakMinutes:0});await f.post({...schedule(),userId:'vet'});await f.post({...schedule(),userId:'owner',kind:'holiday'});const before=statusSnapshot(f);await refreshDay(p,'2026-12-08');assert.match(await p.locator('.att-summary').innerText(),/근무 중 1건/);assert.equal(await summaryValue(p,'기록 확인 필요'),'1건');await p.locator('[data-day="2026-12-07"]').click();assert.match(await p.locator('[data-day-details] article').filter({hasText:'시험 수의사'}).innerText(),/출근 기록 확인 필요/);assert.doesNotMatch(await p.locator('[data-day-details] article').filter({hasText:'시험 원장'}).innerText(),/기록 확인 필요|미기록/);f.setClock('2026-12-09T00:00:00.000Z');await refreshDay(p,'2026-12-08');assert.equal(await summaryValue(p,'기록 확인 필요'),'2건');assert.equal(statusSnapshot(f),before);
});

for(const width of [390,1440])test('hours settings retry is single flight, preserves edits and stays clean before editing '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await putHours(f,hospitalHours());const before=JSON.stringify(await f.api('GET',null,'settings=hours'));
 await p.evaluate(()=>{const original=adapter.request;window.retryReads=0;window.releaseRetry=null;adapter.request=async(path,o={})=>{if(path==='/attendance?settings=hours'){retryReads++;if(retryReads===1)throw Error('진료시간 시험 조회 실패');const result=await original(path,o);await new Promise(resolve=>releaseRetry=resolve);return result;}return original(path,o);};});
 await p.locator('[data-hours-settings]').click();await p.locator('[data-retry-hours]').waitFor();assert.equal(await p.locator('.att-dialog').getAttribute('data-dirty'),'false');await p.evaluate(()=>window.oldRetry=document.querySelector('[data-retry-hours]').onclick);await p.locator('[data-retry-hours]').click();await p.evaluate(()=>oldRetry());await p.waitForFunction(()=>!!releaseRetry);assert.equal(await p.evaluate(()=>retryReads),2);assert.equal(await p.locator('[data-hours-body]').getAttribute('aria-busy'),'true');assert.match(await p.locator('[data-hours-body]').innerText(),/불러오는 중/);assert.equal(await p.locator('.att-dialog [type=submit]').isDisabled(),true);
 await p.evaluate(()=>releaseRetry());await p.locator('[name=day1start]').waitFor();assert.equal(await p.locator('.att-dialog').getAttribute('data-dirty'),'false');assert.equal(await p.locator('[data-hours-body]').getAttribute('aria-busy'),'false');await p.locator('[name=day1start]').fill('11:30');await p.evaluate(()=>oldRetry());assert.equal(await p.evaluate(()=>retryReads),2);assert.equal(await p.locator('[name=day1start]').inputValue(),'11:30');assert.equal(await p.locator('.att-dialog').getAttribute('data-dirty'),'true');await p.locator('[data-close]').click();await p.locator('[data-dialog-cancel]').click();assert.equal(await p.locator('[name=day1start]').inputValue(),'11:30');assert.equal(JSON.stringify(await f.api('GET',null,'settings=hours')),before);
 await p.locator('.att-dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api('GET',null,'settings=hours')).hours.week[1].start,'11:30');assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_schedules').get().n,0);
});
for(const width of [390,1440])test('history switches the employee in place and ignores an older result '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post({...record(date),outAt:date+'T10:15:00.000Z'});
 await f.post({...record(date),userId:'vet',outAt:date+'T11:35:00.000Z'});
 await refreshDay(p,date);
 const previous=await f.api('GET',null,'month=2026-12&date='+date);
 await p.evaluate(()=>{
  const request=adapter.request;
  window.releaseScopedHistory=null;
  adapter.request=async(path,options)=>{
   const result=await request(path,options);
   if(path.includes('&date=')&&path.endsWith('&userId=staff')&&!window.releaseScopedHistory)
    await new Promise(resolve=>window.releaseScopedHistory=resolve);
   return result;
  };
 });
 await p.locator('[data-history]').click();
 const dialog=p.getByRole('dialog'),target=dialog.getByLabel('대상 직원'),body=dialog.locator('[data-history-body]');
 assert.equal(await dialog.getByLabel('조회 날짜').inputValue(),date);
 assert.equal(await target.inputValue(),'');
 const staffRow=body.locator('article').filter({hasText:'19:15'}),vetRow=body.locator('article').filter({hasText:'20:35'});
 await staffRow.waitFor();await vetRow.waitFor();
 assert.equal(await staffRow.locator('[data-history-employee]').textContent(),'대상 직원 시험 직원');
 assert.equal(await vetRow.locator('[data-history-employee]').textContent(),'대상 직원 시험 수의사');
 assert.equal(await staffRow.locator('[data-history-actor]').textContent(),await vetRow.locator('[data-history-actor]').textContent());
 assert.doesNotMatch(await staffRow.locator('[data-history-actor]').textContent(),/시험 직원|시험 수의사/);
 await target.selectOption('staff');
 await p.waitForFunction(()=>!!window.releaseScopedHistory);
 await target.selectOption('vet');
 await body.getByText(/20:35/).waitFor();
 await p.evaluate(async()=>{window.releaseScopedHistory();await new Promise(resolve=>requestAnimationFrame(resolve));});
 assert.match(await body.innerText(),/20:35/);
 assert.doesNotMatch(await body.innerText(),/19:15/);
 await target.selectOption('staff');
 await body.getByText(/19:15/).waitFor();
 assert.doesNotMatch(await body.innerText(),/20:35/);
 assert.equal(await dialog.getAttribute('data-dirty'),'false');
 await dialog.getByRole('button',{name:'닫기'}).click();
 assert.equal(await dialog.count(),0);
 assert.equal(await p.locator('[data-user]').inputValue(),'');
 assert.deepEqual(await f.api('GET',null,'month=2026-12&date='+date),previous);
});
test('history shows staff only their own target and records',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p,date='2026-12-07';
 for(const [userId,outTime] of [['staff','10:15'],['vet','11:35']]){
  await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',
   body:JSON.stringify({...record(date),userId,outAt:date+'T'+outTime+':00.000Z',requestKey:crypto.randomUUID()})}),f.env,f.owner);
 }
 await refreshDay(p,date);
 await p.locator('[data-history]').click();
 const dialog=p.getByRole('dialog'),body=dialog.locator('[data-history-body]');
 assert.equal(await dialog.getByLabel('조회 날짜').inputValue(),date);
 assert.match(await dialog.locator('[data-history-scope]').innerText(),/대상 직원 · 시험 직원/);
 assert.equal(await dialog.locator('[data-history-user]').count(),0);
 await body.getByText(/19:15/).waitFor();
 assert.doesNotMatch(await body.innerText(),/20:35|시험 수의사/);
});
for(const width of [390,1440])test('history retry stays in same dialog, captures query and does not duplicate or save '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(record());await refreshDay(p);const before=JSON.stringify(await f.api('GET',null,'month=2026-12&date=2026-12-07'));
 await p.evaluate(()=>{const original=adapter.request;window.historyReads=[];window.releaseHistory=null;adapter.request=async(path,o={})=>{if(path.includes('&date=')){historyReads.push(path);if(historyReads.length<=2)throw Error('이력 시험 연결 실패');const result=await original(path,o);await new Promise(resolve=>releaseHistory=resolve);return result;}return original(path,o);};});
 await p.locator('[data-history]').click();await p.locator('[data-retry-history]').waitFor();await p.locator('[data-retry-history]').click();await p.locator('[data-retry-history]').waitFor();assert.match(await p.locator('[data-history-body]').innerText(),/이력 시험 연결 실패/);await p.evaluate(()=>window.oldHistoryRetry=document.querySelector('[data-retry-history]').onclick);await p.locator('[data-retry-history]').click();await p.evaluate(()=>oldHistoryRetry());await p.waitForFunction(()=>!!releaseHistory);assert.equal(await p.locator('[data-history-body]').getAttribute('aria-busy'),'true');assert.match(await p.locator('[data-history-body]').innerText(),/불러오는 중/);assert.equal(await p.evaluate(()=>historyReads.length),3);assert.equal(await p.locator('.att-dialog [type=submit]').isDisabled(),true);
 await p.evaluate(()=>releaseHistory());await p.locator('[data-history-body]').filter({hasText:'기록 보완'}).waitFor();assert.equal(await p.locator('[data-history-body]').getAttribute('aria-busy'),'false');assert.equal(await p.evaluate(()=>new Set(historyReads).size),1);assert.equal(await p.locator('[data-retry-history]').count(),0);assert.equal(await p.locator('.att-dialog').getAttribute('data-dirty'),'false');await p.evaluate(()=>document.querySelector('.att-dialog form').requestSubmit());assert.equal(await p.locator('.att-dialog').count(),1);await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);assert.equal(JSON.stringify(await f.api('GET',null,'month=2026-12&date=2026-12-07')),before);
});
for(const kind of ['hours','history'])for(const reject of [false,true])test('late '+kind+' '+(reject?'failure':'success')+' cannot alter a subsequent editor',async t=>{
 const f=await fixture(t),p=f.p;await p.evaluate(({kind,reject})=>{const original=adapter.request;window.releaseLate=null;adapter.request=async(path,o={})=>{if(kind==='hours'?path==='/attendance?settings=hours':path.includes('&date=')){const result=await original(path,o);await new Promise(resolve=>releaseLate=resolve);if(reject)throw Error('늦게 도착한 오류');return result;}return original(path,o);};},{kind,reject});
 await p.locator(kind==='hours'?'[data-hours-settings]':'[data-history]').click();await p.waitForFunction(()=>!!releaseLate);await p.locator('[data-close]').click();await p.locator('[data-manual]').click();await p.locator('[data-manual-employee]').selectOption('owner');await p.locator('[name=note]').fill('유지할 작성 내용');await p.evaluate(()=>releaseLate());await p.waitForTimeout(100);assert.equal(await p.locator('[name=note]').inputValue(),'유지할 작성 내용');assert.equal(await p.locator('.att-dialog h3').innerText(),'출퇴근 기록 보완');assert.doesNotMatch(await p.locator('.att-dialog').innerText(),/늦게 도착한 오류/);assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,0);
});
for(const width of [1440,1920])test('calendar name and time align inline with compact employee rows '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await seedRoster(f);await f.post({...schedule(),userId:'staff'});await attendanceTheme(p);await refreshDay(p);const before=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});
 const chips=p.locator('[data-day="2026-12-07"] .att-day-people>.att-chip');assert.equal(await chips.count(),3);const text=await chips.allTextContents();assert.ok(text.some(x=>x.includes('예정 09:00')));assert.ok(text.some(x=>x.includes('퇴근 19:00')));assert.ok(text.some(x=>x.includes('휴무')));
 const boxes=await chips.evaluateAll(xs=>xs.map(e=>{const n=e.querySelector('span').getBoundingClientRect(),s=e.querySelector('small').getBoundingClientRect();return {nameY:n.y,statusY:s.y,nameRight:n.right,statusX:s.x,height:e.getBoundingClientRect().height,overflow:e.scrollWidth>e.clientWidth+1};}));assert.ok(boxes.every(x=>Math.abs(x.nameY-x.statusY)<2&&x.statusX>=x.nameRight+5&&!x.overflow&&x.height<=30),JSON.stringify(boxes));
 assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),before);if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'calendar-inline-'+width+'.png'),fullPage:true});
});
for(const width of [390,780])test('compact calendar retains narrow-screen readability and full labels '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await seedRoster(f);await attendanceTheme(p);await refreshDay(p);if(width===390){assert.equal(await p.locator('[data-day="2026-12-07"] .att-day-people').isVisible(),false);assert.equal(await p.locator('[data-day="2026-12-07"] .att-day-counts').isVisible(),true);assert.match(await p.locator('[data-roster]').innerText(),/시험 원장/);}else{await p.locator('[data-day="2026-12-07"] .att-chip>span').first().evaluate(e=>e.textContent='길이가긴직원이름');const boxes=await p.locator('[data-day="2026-12-07"] .att-chip').evaluateAll(xs=>xs.map(e=>({overflow:e.scrollWidth>e.clientWidth+1,status:e.querySelector('small').textContent})));assert.ok(boxes.every(x=>!x.overflow));assert.ok(boxes.some(x=>x.status==='퇴근 19:00'));}assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'calendar-inline-'+width+'.png'),fullPage:true});
});

const allowanceAccount=(patch={})=>({userId:'staff',year:'2026',from:'2026-01-01',to:'2026-12-31',base:15,carry:2,adjustment:0,reason:'확정 부여',...patch});
async function allowanceOpen(p){await p.locator('[data-allowance]').click();await p.locator('[data-allowance-state]').waitFor({state:'attached'});await p.waitForFunction(()=>!document.querySelector('[data-allowance-refresh]').disabled);}
for(const width of [390,1440])test('allowance bulk grants chosen staff only and existing schedules and leave are retained '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule());const before=scheduleRows(f);await allowanceOpen(p);await p.locator('[data-allowance-new]').click();await p.locator('[data-allowance-none]').click();await p.locator('[data-allowance-row="staff"] [data-allowance-chosen]').check();await p.locator('[name=bulkDays]').fill('15');await p.locator('[data-allowance-fill]').click();await p.locator('[data-allowance-row="staff"] [data-carry]').fill('2');await p.locator('[name=grantReason]').fill('연차 확정 부여');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'allowance-'+width+'.png')});await p.locator('dialog [type=submit]').click();await allowanceListReady(p);const r=await f.api('GET',null,'settings=allowance&year=2026');assert.equal(r.accounts.length,1);assert.equal(r.accounts[0].userId,'staff');assert.equal(r.accounts[0].remaining,17);assert.deepEqual(scheduleRows(f),before);assert.match(await p.locator('[data-allowance-content]').innerText(),/17일/);await p.locator('[data-allowance-edit]').click();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-adjustment]').fill('0.5');await p.locator('[name=grantReason]').fill('추가 부여');await p.locator('dialog [type=submit]').click();await allowanceListReady(p);assert.equal((await f.api('GET',null,'settings=allowance&year=2026')).accounts[0].remaining,17.5);
});
for(const width of [390,1440])test('allowance drafts survive the list and compare saved adjustments before another write '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await f.post({action:'allowance.save',revision:0,accounts:[allowanceAccount(),allowanceAccount({userId:'vet',base:11,carry:0})]});
 const read=()=>f.api('GET',null,'settings=allowance&year=2026'),original=await read();
 const id=userId=>original.accounts.find(row=>row.userId===userId).id;
 await allowanceOpen(p);
 const d=p.locator('dialog.att-dialog'),reason=d.locator('[name=grantReason]'),base=d.locator('[data-base]'),back=d.locator('[data-allowance-back]');
 const edit=userId=>d.locator('[data-allowance-edit="'+id(userId)+'"]'),confirm=p.locator('dialog.cs-action-dialog');
 const writes=()=>p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);
 await edit('staff').click();
 await base.fill('20');await reason.fill('가상 직원 조정 사유');
 await back.click();
 assert.equal(await confirm.count(),0);
 await edit('vet').click();
 await base.fill('12');await reason.fill('가상 수의사 조정 사유');
 await back.click();

 await d.locator('[data-allowance-new]').click();
 const vet=d.locator('[data-allowance-row="vet"]');
 await d.locator('[data-allowance-none]').click();
 await vet.locator('[data-allowance-chosen]').check();
 await vet.locator('[data-base]').fill('9');
 await d.locator('[name=grantFrom]').fill('2026-12-20');
 await reason.fill('가상 신규 부여 사유');
 await back.click();
 await d.locator('[data-allowance-new]').click();
 await vet.locator('[data-base]').waitFor();
 assert.equal(await vet.locator('[data-allowance-chosen]').isChecked(),true);
 assert.equal(await vet.locator('[data-base]').inputValue(),'9');
 assert.equal(await d.locator('[name=grantFrom]').inputValue(),'2026-12-20');
 assert.equal(await reason.inputValue(),'가상 신규 부여 사유');
 await back.click();

 await f.post({action:'allowance.save',revision:original.revision,accounts:[allowanceAccount({id:id('staff'),base:18,reason:'가상 다른 관리자 변경'})]});
 await edit('staff').click();
 const compare=d.locator('[data-conflict]'),apply=d.locator('[data-allowance-rebase]');
 await apply.waitFor();
 const cells=await compare.getByRole('cell').allTextContents();
 assert.match(cells[0],/기본 15/);
 assert.match(cells[1],/기본 18/);
 assert.match(cells[2],/기본 20/);
 assert.equal(await reason.inputValue(),'가상 직원 조정 사유');
 assert.equal(await d.locator('button[type=submit]').isDisabled(),true);
 assert.equal(await writes(),0);
 await apply.click();
 await d.locator('button[type=submit]').click();
 await allowanceListReady(p);
 assert.equal((await read()).accounts.find(row=>row.id===id('staff')).base,20);
 await edit('vet').click();
 await reason.waitFor();
 assert.equal(await reason.inputValue(),'가상 수의사 조정 사유');
 assert.equal(await base.inputValue(),'12');
 const discard=d.locator('[data-allowance-discard]');
 await discard.click();await confirm.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await reason.inputValue(),'가상 수의사 조정 사유');
 await discard.click();await confirm.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await edit('vet').click();
 assert.equal(await base.inputValue(),'11');
 assert.equal(await reason.inputValue(),'');
 await back.click();
 await d.locator('[data-allowance-new]').click();
 await reason.waitFor();
 assert.equal(await reason.inputValue(),'가상 신규 부여 사유');
 assert.equal(await writes(),1);
 assert.equal((await read()).accounts.find(row=>row.id===id('vet')).base,11);
});

test('allowance failed save retains checked employees, days and reason and retry grants once',async t=>{const f=await fixture(t),p=f.p;await allowanceOpen(p);await p.locator('[data-allowance-new]').click();await p.locator('[data-allowance-all]').click();await p.locator('[name=bulkDays]').fill('12.5');await p.locator('[data-allowance-fill]').click();await p.locator('[name=grantReason]').fill('모두 부여');await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[data-allowance-chosen]:checked').count(),3);assert.equal(await p.locator('[name=grantReason]').inputValue(),'모두 부여');await p.locator('dialog [type=submit]').click();await allowanceListReady(p);assert.equal((await f.api('GET',null,'settings=allowance&year=2026')).accounts.length,3);});
test('allowance concurrent edit shows latest values without overwriting typed draft',async t=>{const f=await fixture(t),p=f.p;await f.post({action:'allowance.save',revision:0,accounts:[allowanceAccount()]});await allowanceOpen(p);await p.locator('[data-allowance-edit]').click();await p.locator('[data-base]').fill('20');await p.locator('[name=grantReason]').fill('내 추가 부여');const r=await f.api('GET',null,'settings=allowance&year=2026');await f.post({action:'allowance.save',revision:r.revision,accounts:[allowanceAccount({id:r.accounts[0].id,base:18,reason:'다른 관리자 변경'})]});await p.locator('dialog [type=submit]').click();await p.locator('[data-allowance-rebase]').waitFor();assert.equal(await p.locator('[data-base]').inputValue(),'20');assert.equal(await p.locator('[name=grantReason]').inputValue(),'내 추가 부여');assert.match(await p.locator('[data-conflict]').innerText(),/기본 18/);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-allowance-rebase]').click();await p.locator('dialog [type=submit]').click();await allowanceListReady(p);assert.equal((await f.api('GET',null,'settings=allowance&year=2026')).accounts[0].base,20);});
for(const width of [390,1440])test('allowance starts with the calendar employee and can show all without changing records '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await f.post({action:'allowance.save',revision:0,accounts:[allowanceAccount(),allowanceAccount({userId:'vet',base:11,carry:0})]});
 const read=()=>f.api('GET',null,'settings=allowance&year=2026');
 const before=JSON.stringify(await read());
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await allowanceOpen(p);
 const filter=p.locator('[data-allowance-user]'),cards=p.locator('.att-allowance-list article');
 assert.equal(await filter.inputValue(),'staff');
 assert.equal(await cards.count(),1);
 assert.match(await cards.first().innerText(),/시험 직원/);
 assert.doesNotMatch(await cards.first().innerText(),/시험 수의사/);
 const callsBefore=await p.evaluate(()=>calls.length);
 await filter.selectOption('');
 assert.equal(await cards.count(),2);
 await filter.selectOption('vet');
 assert.equal(await cards.count(),1);
 assert.match(await cards.first().innerText(),/시험 수의사/);
 assert.equal(await p.evaluate(()=>calls.length),callsBefore);
 await p.locator('[data-allowance-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-allowance-refresh]').disabled);
 assert.equal(await filter.inputValue(),'vet');
 assert.equal(await cards.count(),1);
 assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');
 await p.locator('[data-allowance-new]').click();
 const defaults=await p.locator('[data-allowance-chosen]:checked').evaluateAll(boxes=>
  boxes.map(box=>box.closest('[data-allowance-row]').dataset.allowanceRow));
 assert.deepEqual(defaults,['vet']);
 assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
 await p.locator('[data-allowance-back]').click();
 assert.equal(await filter.inputValue(),'vet');
 await p.locator('dialog [data-close]').click();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(JSON.stringify(await read()),before);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

test('allowance staff sees only own balances and has no grant controls',async t=>{const f=await fixture(t,390,'staff'),p=f.p;await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'allowance.save',requestKey:'seed-allowance-staff',revision:0,accounts:[allowanceAccount(),allowanceAccount({userId:'vet',base:30,reason:'PRIVATE_VET_REASON'})]})}),f.env,f.owner);await allowanceOpen(p);assert.equal(await p.locator('[data-allowance-new]').count(),0);assert.equal(await p.locator('[data-allowance-user]').count(),0);assert.equal(await p.locator('[data-allowance-edit]').count(),0);assert.equal(await p.locator('dialog [type=submit]').isVisible(),false);assert.match(await p.locator('[data-allowance-content]').innerText(),/17일/);assert.doesNotMatch(await p.locator('[data-allowance-content]').innerText(),/PRIVATE_VET_REASON|시험 수의사/);});
test('allowance empty selection cannot submit and restored original values are not dirty',async t=>{const f=await fixture(t),p=f.p;await f.post({action:'allowance.save',revision:0,accounts:[allowanceAccount()]});await allowanceOpen(p);await p.locator('[data-allowance-new]').click();await p.locator('[data-allowance-none]').click();await p.locator('[name=grantReason]').fill('선택 없음');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);const before=await f.api('GET',null,'settings=allowance&year=2026');await p.locator('dialog form').dispatchEvent('submit');assert.equal((await f.api('GET',null,'settings=allowance&year=2026')).revision,before.revision);});
for(const width of [390,1440])test('operations profile and settlement UI preserve records, use responsive layout and retain failed input '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post(record());await refreshDay(p,'2026-12-07');const before=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await p.locator('[data-operations]').click();await p.locator('dialog summary').filter({hasText:'직원 재직·근무 기준'}).click();await p.locator('[data-ops-profile="staff"]').click();await p.locator('[name=joined]').fill('2026-01-01');await p.locator('[name=weeklyHours]').fill('40');await p.locator('[name=opsReason]').fill('근로 계약 확인');await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[name=weeklyHours]').inputValue(),'40');assert.equal(await p.locator('[name=joined]').inputValue(),'2026-01-01');await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-export]').waitFor();await p.locator('dialog [data-close]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));await p.locator('[data-operations]').click();await p.locator('[data-ops-record]').click();await p.locator('[name=dayType]').selectOption('work');await p.locator('[name=overtime]').fill('0');await p.locator('[name=holiday]').fill('0');await p.locator('[name=opsReason]').fill('정산 기준 확인');assert.equal(await p.locator('[name=night]').inputValue(),'0');const box=await p.locator('dialog').boundingBox();assert.ok(box.width<=width);if(process.env.ATTENDANCE_SCREENSHOT_DIR){fs.mkdirSync(process.env.ATTENDANCE_SCREENSHOT_DIR,{recursive:true});await p.screenshot({path:path.join(process.env.ATTENDANCE_SCREENSHOT_DIR,'operations-'+width+'.png')});}await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-export]').waitFor();await p.locator('dialog [data-close]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),before);await p.locator('[data-operations]').click();await p.locator('[data-ops-export]').waitFor();assert.match(await p.locator('[data-ops-summary]').innerText(),/근무일/);});
test('operations leave selection displays allowance, pending and selection balance without another confirmation',async t=>{const f=await fixture(t),p=f.p;await f.post(schedule('2026-12-10'));await f.post({action:'allowance.save',revision:0,accounts:[{userId:'staff',year:'2026',from:'2026-01-01',to:'2026-12-31',base:2,carry:0,adjustment:0,reason:'확정'}]});await refreshDay(p,'2026-12-10');await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');await p.locator('[data-leave-day]:checked').waitFor();assert.match(await p.locator('[data-leave-balance]').innerText(),/현재 잔여 2일.*선택분 승인 후 1일/);await p.locator('[data-leave-none]').click();assert.match(await p.locator('[data-leave-balance]').innerText(),/날짜를 선택/);assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-leave-all]').click();await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(f.sqlite.prepare('SELECT status FROM care_staff_leave').get().status,'approved');});

for(const width of [390,1440])test('calendar correction badge follows the roster filter while the inbox keeps all requests '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule(date));
 await f.post({...schedule(date),userId:'vet',kind:'holiday',startAt:'',endAt:'',breakMinutes:0});
 await f.post(record(date));
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({...record(date),action:'request.submit',revision:1,outAt:date+'T11:00:00.000Z',reason:'가상 퇴근 정정',requestKey:crypto.randomUUID()})}),f.env,f.staff);
 await refreshDay(p,date);
 const cell=p.locator('[data-day="'+date+'"]'),badge=cell.locator('.att-pending'),filter=p.locator('[data-roster-filter]');
 assert.equal(await badge.innerText(),'정정 요청 1');
 assert.match(await cell.getAttribute('aria-label'),/정정 요청 1건/);
 await filter.selectOption('holiday');
 assert.match(await cell.getAttribute('aria-label'),/시험 수의사/);
 assert.doesNotMatch(await cell.getAttribute('aria-label'),/시험 직원|정정 요청/);
 assert.equal(await badge.count(),0);
 const inbox=p.locator('.att-work-inbox').first();
 await inbox.locator('summary').click();
 const review=inbox.getByRole('button',{name:'정정 요청 검토',exact:true});
 assert.equal(await review.count(),1);
 await review.click();
 await p.locator('dialog').getByText('사유: 가상 퇴근 정정',{exact:true}).waitFor();
 await p.locator('dialog [data-close]').click();
 assert.equal(await filter.inputValue(),'holiday');
 await filter.selectOption('work');
 assert.equal(await badge.innerText(),'정정 요청 1');
 await filter.selectOption('unregistered');
 assert.equal(await badge.count(),0);
 await filter.selectOption('');
 assert.equal(await badge.innerText(),'정정 요청 1');
 assert.equal((await f.api()).requests[0].status,'pending');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('all staff attendance inbox keeps calendar filters and checks latest requests '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07',past='2026-11-30',calendarDate='2026-12-06';
 const submit=async (day,reason)=>{
  await f.post(record(day));
  await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({
   ...record(day),action:'request.submit',revision:1,outAt:day+'T11:00:00.000Z',reason,requestKey:crypto.randomUUID()
  })}),f.env,f.staff);
 };
 await submit(date,'가상 이번 달 정정');
 await submit(past,'가상 이전 달 정정');
 await refreshDay(p,calendarDate);
 const employee=p.locator('[data-user]'),filter=p.locator('[data-roster-filter]');
 await employee.selectOption('vet');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await filter.selectOption('holiday');
 const isOrigin=async()=>{
  assert.equal(await employee.inputValue(),'vet');
  assert.equal(await filter.inputValue(),'holiday');
  assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),calendarDate);
 };
 const inbox=p.locator('.att-work-inbox').first(),panel=p.locator('[data-all-inbox]');
 await inbox.locator('summary').click();
 assert.match(await inbox.locator('summary').innerText(),/시험 수의사.*0건/);
 let fail=503;
 await p.route(u=>u.pathname.endsWith('/attendance')&&u.searchParams.get('month')==='2026-12'&&!u.searchParams.has('userId'),route=>
  route.request().method()==='GET'&&fail?route.fulfill({status:fail,json:{error:'가상 조회 실패'}}):route.continue());
 await inbox.getByRole('button',{name:'전체 직원 업무 보기',exact:true}).click();
 await panel.getByText('전체 직원 업무를 불러오지 못했습니다.',{exact:true}).waitFor();
 await isOrigin();
 fail=403;
 await panel.locator('[data-all-inbox-retry]').click();
 await panel.getByText('전체 직원 업무 조회 권한을 확인해주세요.',{exact:true}).waitFor();
 assert.equal(await panel.locator('[data-all-inbox-item]').count(),0);
 fail=0;
 await panel.locator('[data-all-inbox-retry]').click();
 const item=day=>panel.locator('.att-issue-list > div').filter({hasText:day}).filter({hasText:'정정 요청'}).getByRole('button');
 await item(date).waitFor();
 await item(past).waitFor();
 await isOrigin();
 const d=p.locator('dialog.att-dialog');
 await item(past).click();
 await d.getByText('사유: 가상 이전 달 정정',{exact:true}).waitFor();
 await d.locator('[data-close]').click();
 await item(date).waitFor();
 await isOrigin();
 await item(date).click();
 await d.getByText('사유: 가상 이번 달 정정',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(row=>row.o.method==='POST').length),0);
 assert.equal((await f.api()).requests[0].status,'pending');
 await d.getByRole('button',{name:'정정 반영',exact:true}).click();
 await panel.getByText('처리 결과를 반영했습니다.',{exact:true}).waitFor();
 await item(past).waitFor();
 assert.equal(await item(date).count(),0);
 await isOrigin();
 assert.equal((await f.api()).requests[0].status,'approved');
 const oldRequest=(await f.api('GET',null,'month=2026-11')).requests[0];
 await f.post({action:'request.reject',id:oldRequest.id,revision:oldRequest.revision,reason:'다른 관리자 처리'});
 await item(past).click();
 await panel.getByText(/이미 처리되었거나 상태가 변경된 항목.*반려/).waitFor();
 assert.equal(await item(past).count(),0);
 await isOrigin();
});

test('operations inbox opens the matching correction in one step',async t=>{const f=await fixture(t),p=f.p;await f.post(schedule());await f.post(record());f.actor=f.staff;await f.post({...record(),action:'request.submit',revision:1,reason:'퇴근 정정'});f.actor=f.owner;await refreshDay(p,'2026-12-07');await p.locator('.att-work-inbox summary').click();const row=p.locator('.att-issue-list>div').filter({hasText:'출퇴근 정정 요청'});await row.getByRole('button',{name:'정정 요청 검토',exact:true}).click();assert.match(await p.locator('dialog').innerText(),/퇴근 정정/);assert.equal(f.sqlite.prepare('SELECT status FROM care_staff_attendance_requests').get().status,'pending');});
test('operations monthly close export freezes values, reopen keeps snapshot and reasons',async t=>{const f=await fixture(t),p=f.p;await f.post({...schedule('2026-11-30')});await f.post({...record('2026-11-30')});await p.locator('[data-month]').fill('2026-11');await p.locator('[data-month]').dispatchEvent('change');await refreshDay(p,'2026-11-30');await p.locator('[data-operations]').click();await p.locator('[data-ops-close]').click();await p.locator('[name=ackIssues]').check();await p.locator('[name=opsReason]').fill('월 내역 확인');await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-export]').waitFor();await p.locator('dialog [data-close]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-edit="staff"]').isDisabled(),true);await p.locator('[data-operations]').click();await p.locator('[data-ops-export]').waitFor();assert.match(await p.locator('[data-ops-summary]').innerText(),/마감 완료/);const dl=p.waitForEvent('download');await p.locator('[data-ops-export]').click();const download=await dl,csv=fs.readFileSync(await download.path(),'utf8');assert.match(csv,/미확정/);assert.match(csv,/540/);await p.locator('[data-ops-close]').click();await p.locator('[name=opsReason]').fill('원본 정정');await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-export]').waitFor();await p.locator('dialog [data-close]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('[data-edit="staff"]').isEnabled(),true);});
for(const width of [390,1440])test('monthly close lists blocking work and returns after existing approvals '+width,async t=>{
 const f=await fixture(t,width),p=f.p,openDate='2026-11-27',leaveDate='2026-11-28',requestDate='2026-11-29',month='2026-11';
 await f.post({...record(openDate),userId:'vet',outAt:'',breakMinutes:0,note:'가상 미퇴근 메모'});
 await f.post(schedule(leaveDate));await f.post(record(requestDate));
 const staff=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.staff);
 await staff({action:'request.submit',date:requestDate,revision:1,inAt:requestDate+'T00:00:00.000Z',outAt:requestDate+'T11:00:00.000Z',breakMinutes:60,note:'가상 정정 사항',reason:'가상 정정 사유'});
 await staff({action:'leave.submit',type:'sick',part:'full',reason:'가상 병가',days:[{date:leaveDate,scheduleRevision:1}]});
 await p.locator('[data-month]').fill(month);
 await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,openDate);
 await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog.att-ops-dialog'),blockers=d.locator('[data-close-list-blockers]'),close=d.locator('[data-ops-close]');
 await blockers.getByText('마감 전 처리할 근태 · 3건',{exact:true}).waitFor();
 assert.equal(await close.isDisabled(),true);
 assert.equal(await d.locator('[name=opsReason]').count(),0);
 await blockers.getByRole('button',{name:new RegExp(openDate+' · 시험 수의사 · 퇴근 미기록')}).click();
 let work=p.locator('dialog.att-dialog');
 await work.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 assert.equal(await work.locator('[name=outAt]').inputValue(),'');
 assert.equal(await work.locator('[name=note]').inputValue(),'가상 미퇴근 메모');
 await work.locator('[name=outAt]').fill(openDate+'T19:00');
 await work.locator('[name=reason]').fill('가상 퇴근 보완');
 await work.locator('[type=submit]').click();
 await blockers.getByText('마감 전 처리할 근태 · 2건',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),openDate);
 await blockers.getByRole('button',{name:new RegExp(requestDate+' .* 승인 요청 검토')}).click();
 await work.getByRole('heading',{name:'정정 요청 검토',exact:true}).waitFor();
 assert.equal((await f.api('GET',null,'month='+month)).requests[0].status,'pending');
 await work.getByRole('button',{name:'정정 반영',exact:true}).click();
 await blockers.getByText('마감 전 처리할 근태 · 1건',{exact:true}).waitFor();
 await blockers.getByRole('button',{name:new RegExp(leaveDate+' .* 승인 요청 검토')}).click();
 await work.getByText('신청 사유: 가상 병가',{exact:true}).waitFor();
 assert.equal((await f.api('GET',null,'month='+month)).leaves[0].status,'pending');
 await work.locator('[type=submit]').click();
 await d.locator('[data-ops-close]:enabled').waitFor();
 assert.equal(await blockers.isVisible(),false);
 assert.equal((await f.api('GET',null,'settings=operations&month='+month)).closed,false);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),3);
});

test('monthly close restores the draft when a new blocker appears during submission',async t=>{
 const f=await fixture(t,1440),p=f.p,date='2026-11-29',newDate='2026-11-28',month='2026-11';
 await f.post(record(date));
 await p.locator('[data-month]').fill(month);await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog.att-ops-dialog'),reason=d.locator('[name=opsReason]');
 await d.locator('[data-ops-close]').click();
 await d.locator('[name=ackIssues]').check();
 await reason.fill('작성 중인 가상 마감 사유');
 await f.post({...record(newDate),userId:'vet',outAt:'',breakMinutes:0});
 await d.locator('[type=submit]').click();
 const warning=d.locator('[data-close-conflict-blockers]');
 await warning.getByText('마감 전 처리할 근태 · 1건',{exact:true}).waitFor();
 assert.equal(await reason.inputValue(),'작성 중인 가상 마감 사유');
 assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 await warning.getByRole('button',{name:new RegExp(newDate+' · 시험 수의사 · 퇴근 미기록')}).click();
 const work=p.locator('dialog.att-dialog');
 await work.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 await work.locator('[name=outAt]').fill(newDate+'T19:00');
 await work.locator('[name=reason]').fill('가상 퇴근 보완');
 await work.locator('[type=submit]').click();
 await reason.waitFor();
 assert.equal(await reason.inputValue(),'작성 중인 가상 마감 사유');
 assert.equal(await d.locator('[name=ackIssues]').isChecked(),false);
 assert.equal((await f.api('GET',null,'settings=operations&month='+month)).closed,false);
});

for(const width of [390,1440])test('monthly close requires acknowledgement only when reviewed items are outstanding '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',date=month+'-28',needsAck=width===390;
 await f.post(schedule(date));
 if(needsAck)await f.post(record(date));
 else await f.post({action:'leave.submit',userId:'staff',type:'sick',part:'full',reason:'가상 승인 휴가',days:[{date,scheduleRevision:1}]});
 const read=()=>f.api('GET',null,'settings=operations&month='+month),before=await read();
 assert.equal(before.issues.length>0||before.items.some(row=>!row.review?.current),needsAck);
 await p.locator('[data-month]').fill(month);await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,date);await p.locator('[data-operations]').click();
 const d=p.locator('dialog.att-ops-dialog'),ack=d.locator('[name=ackIssues]'),submit=d.locator('[type=submit]');
 await d.locator('[data-ops-close]').click();
 await d.locator('[name=opsReason]').fill('가상 월 마감 사유');
 assert.equal(await ack.isVisible(),needsAck);
 assert.equal(await submit.isDisabled(),needsAck);
 if(needsAck){
  await d.locator('form').dispatchEvent('submit');
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
  await ack.check();
 }
 assert.equal(await submit.isEnabled(),true);
 await submit.click();
 await d.getByText('마감 완료 · 고정된 자료를 내려받을 수 있습니다.',{exact:true}).waitFor();
 assert.equal((await read()).closed,true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

test('month close lists next-day work before punch-in and becomes available after scheduled end',async t=>{
 const f=await fixture(t,390),p=f.p,date='2026-11-30';
 await f.post({...schedule(date),startAt:date+'T11:00:00.000Z',endAt:date+'T23:00:00.000Z',breakMinutes:0});
 f.setClock(date+'T16:00:00.000Z');
 await p.locator('[data-month]').fill('2026-11');await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,date);await p.locator('[data-operations]').click();
 const note=p.locator('[data-pending-overnight]');
 await note.getByText(/2026-12-01 08:00/).waitFor();
 assert.equal(await p.locator('[data-ops-close]').isDisabled(),true);
 f.setClock('2026-12-01T00:00:00.000Z');
 await p.locator('[data-ops-retry]').click();
 await p.locator('[data-ops-close]:enabled').waitFor();
 assert.equal(await note.count(),0);
});
test('operations employee UI cannot expose manager controls or colleagues',async t=>{const f=await fixture(t,390,'staff'),p=f.p;await p.locator('[data-operations]').click();await p.locator('[data-ops-export]').waitFor();assert.equal(await p.locator('[data-ops-profile]').count(),0);assert.equal(await p.locator('[data-ops-close]').count(),0);assert.doesNotMatch(await p.locator('dialog').innerText(),/시험 원장|시험 수의사/);});
test('operations profile concurrent edits preserve typed input and offer latest comparison',async t=>{const f=await fixture(t),p=f.p;const profile={userId:'staff',kind:'employee',joined:'2026-01-01',left:'',weeklyHours:40,weeklyHoliday:0,reviewOn:'',note:''};await f.post({action:'profile.save',revision:0,reason:'초기',profile});await refreshDay(p);await p.locator('[data-operations]').click();await p.locator('dialog summary').filter({hasText:'직원 재직·근무 기준'}).click();await p.locator('[data-ops-profile="staff"]').click();await p.locator('[name=weeklyHours]').fill('35');await p.locator('[name=opsReason]').fill('변경');await f.post({action:'profile.save',revision:1,reason:'다른 PC',profile:{...profile,weeklyHours:30}});await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-rebase]').waitFor();assert.equal(await p.locator('[name=weeklyHours]').inputValue(),'35');const comparison=p.locator('[data-conflict]');assert.deepEqual(await comparison.getByRole('row').filter({hasText:'주당 계약 근무시간'}).getByRole('cell').allTextContents(),['40시간','30시간','35시간']);assert.equal(await comparison.getByRole('rowheader',{name:'입사일',exact:true}).count(),0);assert.doesNotMatch(await comparison.innerText(),/weeklyHours|recordRevision|userId/);assert.equal(await p.locator('[name=opsReason]').inputValue(),'변경');await p.locator('[data-ops-rebase]').click();await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-export]').waitFor();await p.locator('dialog [data-close]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));});
test('operations bulk plans exclude dates outside employment without erasing existing plans',async t=>{const f=await fixture(t),p=f.p;await f.post({action:'profile.save',revision:0,reason:'재직 확인',profile:{userId:'owner',kind:'owner',joined:'2026-12-09',left:'2026-12-10',weeklyHours:0,weeklyHoliday:-1,reviewOn:'',note:''}});await refreshDay(p,'2026-12-08');await p.locator('[data-plan]').click();await p.locator('[name=to]').fill('2026-12-11');await planReady(p);assert.equal(await p.locator('[data-row]').count(),2);assert.match(await p.locator('[data-plan-preview]').innerText(),/재직 기간 제외/);await savePlan(p);assert.deepEqual(scheduleRows(f).map(x=>x.work_date),['2026-12-09','2026-12-10']);});

for(const width of [390,1440])test('continuity difference acknowledgment is one step, survives reload, and preserves records '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post({...record(),inAt:'2026-12-07T01:00:00.000Z'});await refreshDay(p);const original=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await p.locator('.att-work-inbox summary').click();await p.locator('.att-issue-list>div').filter({hasText:'예정 출퇴근과 차이'}).getByRole('button',{name:'차이 사유 확인',exact:true}).click();await p.locator('[name=differenceReason]').fill('확인한 개인 일정');await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[name=differenceReason]').inputValue(),'확인한 개인 일정');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));await refreshDay(p);assert.equal(await p.locator('.att-issue-list>div').filter({hasText:'예정 출퇴근과 차이'}).count(),0);assert.match(await p.locator('[data-day-details]').innerText(),/근태 차이 확인 완료/);assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),original);});

for(const width of [390,1440])test('weekly return keeps the original range and open list and refreshes completed work '+width,async t=>{
 const f=await fixture(t,width),p=f.p,first='2026-12-07',second='2026-12-08',origin='2026-12-14';
 f.setClock('2026-12-10T00:00:00.000Z');
 await f.post(schedule(first));await f.post(schedule(second));await refreshDay(p,origin);
 await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-roster-filter]').selectOption('work');
 await p.locator('[data-weekly]').click();
 const d=p.locator('dialog.att-dialog'),detail=d.locator('#att-weekly-missing-detail');
 const all=d.getByRole('button',{name:'전체 주',exact:true});
 await all.click();
 const week=d.locator('tbody tr').filter({hasText:'2026-12-07 ~ 2026-12-13'}),day=date=>detail.getByRole('button',{name:date+' 근태 기록 열기',exact:true});
 await week.getByRole('button',{name:/출근 미기록 2건/}).click();
 await day(first).click();
 await d.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 const reason=d.locator('[name=reason]');
 await reason.fill('가상 누락 기록 보완');
 await d.locator('[data-close]').click();
 await p.locator('[data-dialog-cancel]').click();
 assert.equal(await reason.inputValue(),'가상 누락 기록 보완');
 await d.locator('[name=outAt]').fill(first+'T18:00');
 await d.locator('button[type=submit]').click();
 await d.waitFor({state:'detached'});
 const back=p.getByRole('button',{name:'주간 요약으로 돌아가기',exact:true});
 await back.click();
 await day(second).waitFor();
 assert.equal(await all.getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-roster-filter]').inputValue(),'work');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),origin);
 assert.equal(await week.getByRole('button',{name:/출근 미기록 1건/}).getAttribute('aria-expanded'),'true');
 assert.equal(await day(first).count(),0);
 assert.match(await detail.innerText(),/2026-12-07 항목은 현재 미기록 목록에서 제외/);
 await day(second).click();
 await d.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 await d.locator('[data-close]').click();
 await back.click();
 await day(second).waitFor();
 assert.equal(await all.getAttribute('aria-pressed'),'true');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
 assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,1);
});

for(const width of [390,1440])for(const role of ['owner','staff'])test('weekly pending attendance request opens the existing role-specific workflow '+width+' '+role,async t=>{
 const f=await fixture(t,width,role),p=f.p,date='2026-12-07';
 const postAs=(actor,body)=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,actor);
 await postAs(f.owner,schedule(date));
 await postAs(f.staff,{action:'request.submit',date,revision:0,inAt:date+'T00:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:60,reason:'가상 누락 정정 사유'});
 await refreshDay(p,date);
 if(role==='owner')await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-weekly]').click();
 const d=p.locator('dialog.att-dialog'),detail=d.locator('#att-weekly-missing-detail');
 await d.getByRole('button',{name:/출근 미기록 1건/}).click();
 await detail.getByText('정정 요청 승인 대기',{exact:true}).waitFor();
 const action=detail.getByRole('button',{name:date+(role==='owner'?' 정정 요청 검토':' 내 제출 내역 보기'),exact:true});
 await action.click();
 await d.getByRole('heading',{name:role==='owner'?'정정 요청 검토':'제출한 정정 요청',exact:true}).waitFor();
 await d.getByText(/가상 누락 정정 사유/).waitFor();
 assert.equal(await d.locator('[name=inAt]').count(),0);
 assert.equal(await d.getByRole('button',{name:'정정 반영',exact:true}).count(),role==='owner'?1:0);
 assert.equal(await d.getByRole('button',{name:'요청 철회',exact:true}).count(),role==='staff'?1:0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 const pending=f.sqlite.prepare('SELECT id,revision,status FROM care_staff_attendance_requests').get();
 assert.equal(pending.status,'pending');
 if(role==='owner'&&width===1440){
  await d.locator('[data-close]').click();
  await p.locator('[data-weekly-return]').click();
  await action.waitFor();
  await postAs(f.owner,{action:'request.reject',id:pending.id,revision:pending.revision,reason:'가상 재확인 사유'});
  await action.click();
  await p.locator('.att-status').getByText(/정정 요청이 이미 처리됐거나 상태가 변경되었습니다/).waitFor();
  assert.equal(await d.count(),0);
  assert.equal(f.sqlite.prepare('SELECT status FROM care_staff_attendance_requests').get().status,'rejected');
 }
 assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,0);
});

for(const width of [390,1440])test('weekly missing attendance opens the latest record for the selected employee and day '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule(date));await refreshDay(p,'2026-12-14');
 await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-weekly]').click();
 const d=p.locator('dialog.att-dialog'),detail=d.locator('#att-weekly-missing-detail');
 await d.getByRole('button',{name:'전체 주',exact:true}).click();
 const trigger=d.locator('tbody tr').filter({hasText:'2026-12-07 ~ 2026-12-13'}).getByRole('button',{name:/출근 미기록 1건/});
 await p.evaluate(()=>{
  const request=adapter.request;window.missingFailure=403;
  adapter.request=(q,o)=>{
   if(window.missingFailure&&q.includes('month=2026-12')&&q.includes('userId=staff')&&!q.includes('settings='))throw Object.assign(Error('가상 조회 오류'),{status:window.missingFailure});
   return request(q,o);
  };
 });
 await trigger.click();
 await detail.getByText('이 직원의 근태 기록을 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await detail.locator('button').count(),0);
 await p.evaluate(()=>window.missingFailure=503);
 await trigger.click();
 const retry=detail.getByRole('button',{name:'날짜 다시 조회',exact:true});
 await retry.waitFor();
 await p.evaluate(()=>window.missingFailure=0);
 await retry.click();
 const selected=detail.getByRole('button',{name:date+' 근태 기록 열기',exact:true});
 await selected.click();
 await d.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 await d.getByText(/ · 2026-12-07$/).waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),date);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('weekly summary retains results only for retryable refresh failures '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule(date));await f.post(record(date));
 await refreshDay(p,date);
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-weekly]').disabled);
 await p.locator('[data-weekly]').click();
 const dialog=p.locator('dialog'),body=dialog.locator('[data-weekly-body]'),state=dialog.locator('[data-weekly-state]');
 const all=dialog.getByRole('button',{name:'전체 주',exact:true}),retry=dialog.locator('[data-weekly-retry]');
 await body.locator('tbody tr').first().waitFor();
 await all.click();
 const allWeeks=await body.innerText();
 await p.evaluate(()=>{
  const original=adapter.request;window.weeklyFailure=503;
  adapter.request=(path,options)=>{
   if(window.weeklyFailure&&path.includes('settings=weekly'))throw Object.assign(Error('가상 연결 오류'),{status:window.weeklyFailure});
   return original(path,options);
  };
 });
 await retry.click();
 await state.getByText(/이전 조회 결과입니다/).waitFor();
 assert.equal(await body.innerText(),allWeeks);
 assert.equal(await all.getAttribute('aria-pressed'),'true');
 assert.equal(await retry.isEnabled(),true);
 await p.evaluate(()=>window.weeklyFailure=0);
 await retry.click();
 await p.waitForFunction(()=>document.querySelector('[data-weekly-state]').textContent==='');
 assert.equal(await body.innerText(),allWeeks);
 await p.evaluate(status=>window.weeklyFailure=status,width===390?401:403);
 await retry.click();
 await state.getByText('주간 기록을 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await body.locator('table').count(),0);
 await dialog.getByRole('button',{name:'선택한 주',exact:true}).click();
 assert.equal(await body.locator('table').count(),0);
 await p.evaluate(()=>window.weeklyFailure=0);
 await retry.click();
 await body.locator('tbody tr').first().waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('continuity weekly summary retries inline and includes previous month without changing filters '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(record('2026-11-30'));await f.post(schedule());await f.post(schedule('2026-12-17'));await refreshDay(p);await p.evaluate(()=>{const original=adapter.request;let once=true;adapter.request=async(q,o)=>{if(q.includes('settings=weekly')&&once){once=false;throw Error('주간 조회 실패');}return original(q,o);};});await p.locator('[data-weekly]').click();await p.locator('[data-weekly-state]').filter({hasText:'주간 조회 실패'}).waitFor();await p.locator('[data-weekly-retry]').click();await p.locator('[data-weekly-body] tbody tr').first().waitFor();
 const weekly=p.locator('[data-weekly-body]'),selected=p.getByRole('button',{name:'선택한 주',exact:true}),all=p.getByRole('button',{name:'전체 주',exact:true});
 assert.equal(await selected.getAttribute('aria-pressed'),'true');
 assert.match(await weekly.innerText(),/2026-12-07 ~ 2026-12-13/);
 assert.doesNotMatch(await weekly.innerText(),/2026-11-30|2026-12-14/);
 const callsBefore=await p.evaluate(()=>calls.length);
 await all.click();
 assert.equal(await all.getAttribute('aria-pressed'),'true');
 assert.match(await weekly.innerText(),/2026-12-14 ~ 2026-12-20/);
 assert.match(await weekly.innerText(),/2026-11-30 ~ 2026-12-06/);
 await selected.click();
 assert.doesNotMatch(await weekly.innerText(),/2026-11-30|2026-12-14/);
 assert.equal(await p.evaluate(()=>calls.length),callsBefore);
 await all.click();assert.match(await p.locator('[data-weekly-body]').innerText(),/9시간 0분/);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'weekly-'+width+'.png')});await p.locator('[data-close]').click();assert.equal(await p.locator('[data-month]').inputValue(),'2026-12');});
for(const width of [390,1440])test('continuity break intervals total, failed save, reload and correction comparison '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post(record());await refreshDay(p);await p.locator('[data-edit="staff"]').click();await p.locator('.att-break-editor summary').click();await p.locator('[data-break-add]').click();await p.locator('[data-break-start]').fill('2026-12-07T12:00');await p.locator('[data-break-end]').fill('2026-12-07T13:00');assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'60');assert.equal(await p.locator('[name=breakMinutes]').evaluate(x=>x.readOnly),true);await p.locator('[name=reason]').fill('실제 휴게 시각 추가');assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));if(process.env.ATT_SHOTS)await p.screenshot({path:path.join(process.env.ATT_SHOTS,'breaks-'+width+'.png')});await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[data-break-start]').inputValue(),'2026-12-07T12:00');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));await refreshDay(p);await p.locator('[data-edit="staff"]').click();assert.equal(await p.locator('[data-break-start]').inputValue(),'2026-12-07T12:00');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);await p.locator('[data-break-remove]').click();assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'60');assert.equal(await p.locator('[name=breakMinutes]').evaluate(x=>x.readOnly),false);assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);});
test('continuity notices preserve unread on navigation guard or failed save and survive refresh',async t=>{const f=await fixture(t,390,'staff'),p=f.p;f.setClock('2026-12-08T10:00:00.000Z');await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({...schedule(),requestKey:'notice-schedule-new'})}),f.env,f.owner);await p.addScriptTag({url:url+'/clinic-attendance-notices.js'});await p.evaluate(()=>{const box=document.createElement('div');box.id='test-notices';document.body.append(box);window.canNavigate=false;window.noticeVisits=[];window.notices=ClinicAttendanceNotices.mount({identity:()=>identity,request:(q,o)=>adapter.request(q,o),onChange:()=>notices.render(box),navigate:date=>{noticeVisits.push(date);return canNavigate;}});return notices.refresh();});await p.locator('[data-att-notice]').click();assert.equal(await p.evaluate(()=>notices.unread()),1);assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST'&&x.o.body.includes('notice.read')).length),0);await p.evaluate(()=>{canNavigate=true;failPost=true;});await p.locator('[data-att-notice]').click();await p.locator('[data-attendance-notices]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.evaluate(()=>notices.unread()),1);await p.locator('[data-att-notice]').click();await p.waitForFunction(()=>notices.unread()===0);await p.evaluate(()=>notices.refresh());assert.equal(await p.evaluate(()=>notices.unread()),0);assert.equal(await p.evaluate(()=>noticeVisits.at(-1)),'2026-12-07');await p.evaluate(()=>notices.destroy());});
test('continuity notices discard stale account results and skip empty identity',async t=>{const f=await fixture(t),p=f.p;await p.addScriptTag({url:url+'/clinic-attendance-notices.js'});await p.evaluate(()=>{window.noticeScope='old';window.noticeCalls=0;window.notices=ClinicAttendanceNotices.mount({identity:()=>noticeScope,request:async()=>{noticeCalls++;return await new Promise(r=>window.releaseNotices=r);}});void notices.refresh();});await p.waitForFunction(()=>!!window.releaseNotices);await p.evaluate(()=>{noticeScope='';notices.sync();releaseNotices({items:[{id:'private',read:false}]});});await p.waitForTimeout(30);assert.equal(await p.evaluate(()=>notices.unread()),0);await p.evaluate(()=>notices.refresh());assert.equal(await p.evaluate(()=>noticeCalls),1);await p.evaluate(()=>notices.destroy());});

test('continuity delayed notice refresh cannot undo a successful read',async t=>{const f=await fixture(t),p=f.p;await p.addScriptTag({url:url+'/clinic-attendance-notices.js'});await p.evaluate(async()=>{const box=document.createElement('div');document.body.append(box);let first=true;window.notices=ClinicAttendanceNotices.mount({identity:()=>identity,request:async(q,o)=>{if(o?.method==='POST')return {ok:true};if(first){first=false;return {items:[{id:'a',date:'2026-12-07',dates:['2026-12-07'],label:'변경',read:false}]};}return new Promise(r=>window.releaseOldNotice=r);},onChange:()=>notices.render(box),navigate:()=>true});await notices.refresh();void notices.refresh();});await p.waitForFunction(()=>!!window.releaseOldNotice);await p.locator('[data-att-notice]').click();await p.waitForFunction(()=>notices.unread()===0);await p.evaluate(()=>releaseOldNotice({items:[{id:'a',date:'2026-12-07',dates:['2026-12-07'],label:'변경',read:false}]}));await p.waitForTimeout(30);assert.equal(await p.evaluate(()=>notices.unread()),0);await p.evaluate(()=>notices.destroy());});

for(const width of [390,1440])test('usability difference conflict preserves reason and retries with current versions '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post({...record(),inAt:'2026-12-07T01:00:00.000Z'});await refreshDay(p);await p.locator('.att-work-inbox summary').click();await p.locator('.att-issue-list>div').filter({hasText:'예정 출퇴근과 차이'}).getByRole('button',{name:'차이 사유 확인',exact:true}).click();await p.locator('[name=differenceReason]').fill('보존할 확인 사유');await f.post({...schedule(),revision:1,breakMinutes:30});await p.locator('dialog [type=submit]').click();await p.locator('[data-difference-rebase]').waitFor();assert.equal(await p.locator('[name=differenceReason]').inputValue(),'보존할 확인 사유');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[data-difference-rebase]').click();await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const posts=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body)).filter(x=>x.action==='difference.review'));assert.equal(posts.length,2);assert.equal(posts[0].scheduleRevision,1);assert.equal(posts[1].scheduleRevision,2);assert.equal((await f.api()).differenceReviews[0].reason,'보존할 확인 사유');assert.equal((await f.api()).items[0].in_at,'2026-12-07T01:00:00.000Z');});
test('usability difference reload failure retries in same dialog and preserves reason',async t=>{const f=await fixture(t),p=f.p;await f.post(schedule());await f.post({...record(),inAt:'2026-12-07T01:00:00.000Z'});await refreshDay(p);await p.locator('.att-work-inbox summary').click();await p.locator('.att-issue-list>div').filter({hasText:'예정 출퇴근과 차이'}).getByRole('button',{name:'차이 사유 확인',exact:true}).click();await p.locator('[name=differenceReason]').fill('사유 유지');await f.post({...schedule(),revision:1,breakMinutes:30});await p.evaluate(()=>{const real=adapter.request;let fail=true;adapter.request=(q,o)=>{if(fail&&q.includes('/attendance?month=')){fail=false;throw Error('최신 조회 연결 실패');}return real(q,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-reload]').waitFor();assert.equal(await p.locator('[name=differenceReason]').inputValue(),'사유 유지');await p.locator('[data-reload]').click();await p.locator('[data-difference-rebase]').click();await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).differenceReviews.length,1);});
for(const width of [390,1440])test('usability break validation catches overlap and bounds before save and retains values '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(record());await refreshDay(p);await p.locator('[data-edit="staff"]').click();await p.locator('.att-break-editor summary').click();for(let i=0;i<2;i++){await p.locator('[data-break-add]').click();await p.locator('[data-break-start]').nth(i).fill('2026-12-07T12:00');await p.locator('[data-break-end]').nth(i).fill('2026-12-07T13:00');}await p.locator('[name=reason]').fill('휴게 시각 입력');assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'60');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);assert.match(await p.locator('[data-break-error]').first().innerText(),/겹칩니다/);assert.equal(f.sqlite.prepare('SELECT break_minutes FROM care_staff_attendance').get().break_minutes,60);await p.locator('[data-break-start]').nth(1).fill('2026-12-07T13:00');await p.locator('[data-break-end]').nth(1).fill('2026-12-07T13:30');assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'90');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('[name=inAt]').fill('2026-12-07T12:30');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);assert.match(await p.locator('[data-break-error]').first().innerText(),/근무시간/);await p.locator('[name=inAt]').fill('2026-12-07T09:00');await p.locator('[name=outAt]').fill('2026-12-07T13:15');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[name=outAt]').fill('2026-12-07T18:00');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).items[0].break_minutes,90);assert.equal((await f.api()).items[0].breaks.length,2);});
test('usability notice refresh preserves open history focus scroll and new unread notices',async t=>{const f=await fixture(t),p=f.p;await p.addScriptTag({url:url+'/clinic-attendance-notices.js'});await p.evaluate(async()=>{const box=document.createElement('div');box.id='notice-review';box.style='height:160px;overflow:auto';document.body.append(box);window.noticeRows=Array.from({length:15},(_,i)=>({id:'test-notice'+i,date:'2026-12-07',dates:['2026-12-07'],label:'확인한 알림 '+i,read:true}));window.noticeRenders=0;window.notices=ClinicAttendanceNotices.mount({identity:()=>identity,request:async()=>({items:structuredClone(noticeRows)}),onChange:()=>{noticeRenders++;box.replaceChildren();notices.render(box);}});await notices.refresh();});await p.locator('#notice-review summary').click();await p.locator('[data-att-notice="test-notice5"]').focus();const before=await p.evaluate(()=>({scroll:document.querySelector('#notice-review').scrollTop,renders:noticeRenders}));await p.evaluate(()=>notices.refresh());assert.equal(await p.locator('#notice-review details').evaluate(x=>x.open),true);assert.equal(await p.evaluate(()=>noticeRenders),before.renders);assert.equal(await p.evaluate(()=>document.activeElement.dataset.attNotice),'test-notice5');await p.evaluate(()=>{noticeRows.unshift({id:'new',date:'2026-12-08',dates:['2026-12-08'],label:'새 알림',read:false});return notices.refresh();});assert.equal(await p.evaluate(()=>notices.unread()),1);assert.equal(await p.locator('#notice-review details').evaluate(x=>x.open),true);assert.equal(await p.evaluate(()=>document.activeElement.dataset.attNotice),'test-notice5');assert.equal(await p.locator('#notice-review').evaluate(x=>x.scrollTop),before.scroll);await p.locator('#notice-review summary').click();await p.evaluate(()=>notices.refresh());assert.equal(await p.locator('#notice-review details').evaluate(x=>x.open),false);await p.evaluate(()=>notices.destroy());});
test('usability checkout validates breaks against server time and preserves actual rest',async t=>{const f=await fixture(t),p=f.p;f.setClock('2026-12-08T00:00:00.000Z');await f.post({action:'clock.in'});f.setClock('2026-12-08T10:00:00.000Z');await refreshDay(p,'2026-12-08');await p.locator('[data-clock]').click();await p.waitForFunction(()=>!document.querySelector('[name=breakMinutes]').disabled);assert.equal(await p.locator('[data-break-start]').inputValue(),'2026-12-08T13:00');await p.locator('[data-break-start]').fill('2026-12-08T18:00');await p.locator('[data-break-end]').fill('2026-12-08T20:00');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);assert.match(await p.locator('[data-break-error]').innerText(),/근무시간/);await p.locator('[data-break-end]').fill('2026-12-08T19:00');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);assert.equal(await p.locator('[name=breakMinutes]').inputValue(),'60');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const r=(await f.api()).items[0];assert.equal(r.break_minutes,60);assert.equal(r.breaks.length,1);assert.equal(r.reviewed_revision,0);});
for(const width of [390,1440])test('swapflow preserves custom annual period but updates untouched defaults '+width,async t=>{const f=await fixture(t,width),p=f.p;await allowanceOpen(p);await p.locator('[data-allowance-new]').click();await p.locator('[name=grantFrom]').fill('2027-04-01');await p.locator('[name=grantTo]').fill('2028-03-31');await p.locator('[name=grantYear]').fill('2027');await p.locator('[name=grantYear]').dispatchEvent('change');assert.equal(await p.locator('[name=grantFrom]').inputValue(),'2027-04-01');assert.equal(await p.locator('[name=grantTo]').inputValue(),'2028-03-31');await p.locator('[name=grantFrom]').fill('2027-01-01');await p.locator('[name=grantYear]').fill('2028');await p.locator('[name=grantYear]').dispatchEvent('change');assert.equal(await p.locator('[name=grantFrom]').inputValue(),'2028-01-01');assert.equal(await p.locator('[name=grantTo]').inputValue(),'2028-03-31');});
for(const width of [390,1440])test('settlement drafts stay with each record and compare fresh source changes before confirmation '+width,async t=>{
 const f=await fixture(t,width),p=f.p,dates=['2026-12-06','2026-12-07'];
 for(const date of dates){await f.post(schedule(date));await f.post(record(date));}
 await refreshDay(p,dates[0]);await p.locator('[data-operations]').click();
 const d=p.locator('dialog.att-dialog'),field=name=>d.locator('[name="'+name+'"]'),reason=field('opsReason');
 const row=date=>d.locator('[data-ops-settlement-rows] tr').filter({hasText:date});
 const action=date=>row(date).locator('[data-ops-record]');
 const save=d.locator('button[type=submit]'),back=d.locator('[data-ops-back]');
 const confirm=p.locator('dialog.cs-action-dialog');
 await d.locator('[data-ops-employee]').selectOption('staff');
 await d.locator('[data-ops-pending-only]').check();
 async function enter(date,overtime,memo){
  await action(date).click();
  await field('dayType').selectOption('work');
  await field('overtime').fill(overtime);
  await field('holiday').fill('0');
  await reason.fill(memo);
 }
 await enter(dates[0],'15','가상 첫 정산 사유');
 await back.click();
 await row(dates[0]).getByText('작성 중',{exact:true}).waitFor();
 assert.equal(await confirm.count(),0);
 await enter(dates[1],'25','가상 둘째 정산 사유');
 await d.locator('[data-close]').click();
 assert.equal(await p.locator('dialog').count(),0);
 await p.locator('[data-operations]').click();
 await row(dates[1]).getByText('작성 중',{exact:true}).waitFor();
 assert.equal(await d.locator('[data-ops-pending-only]').isChecked(),true);
 assert.equal(await d.locator('[data-ops-employee]').inputValue(),'staff');
 await action(dates[1]).click();
 await reason.waitFor();
 assert.equal(await reason.inputValue(),'가상 둘째 정산 사유');
 assert.equal(await field('overtime').inputValue(),'25');
 assert.equal(await d.locator('[data-ops-rebase]').count(),0);
 await back.click();

 await f.post({...record(dates[0]),revision:1,outAt:dates[0]+'T08:30:00.000Z'});
 await action(dates[0]).click();
 const comparison=d.locator('[data-conflict]');
 await comparison.getByRole('rowheader',{name:'퇴근 시각',exact:true}).waitFor();
 assert.equal(await reason.inputValue(),'가상 첫 정산 사유');
 assert.equal(await field('overtime').inputValue(),'15');
 assert.equal(await save.isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 await d.locator('[data-ops-rebase]').click();
 assert.equal(await save.isEnabled(),true);
 await save.click();
 await row(dates[1]).getByText('작성 중',{exact:true}).waitFor();
 assert.equal(await row(dates[0]).count(),0);
 await action(dates[1]).click();
 await d.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await confirm.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await reason.inputValue(),'가상 둘째 정산 사유');
 await d.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await confirm.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await action(dates[1]).click();
 assert.equal(await reason.inputValue(),'');
 assert.equal(await field('overtime').inputValue(),'');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
 const result=await f.api('GET',null,'settings=operations&month=2026-12');
 assert.equal(result.items.find(r=>r.date===dates[0]).review.overtime,15);
 assert.equal(result.items.find(r=>r.date===dates[1]).review?.current??false,false);
});

for(const width of [390,1440])test('swapflow operations returns to list without confirmation when clean and stays open after save '+width,async t=>{const f=await fixture(t,width),p=f.p;await p.locator('[data-operations]').click();await p.locator('dialog summary').filter({hasText:'직원 재직·근무 기준'}).click();await p.locator('[data-ops-profile="staff"]').click();await p.locator('[data-ops-back]').click();assert.equal(await p.locator('[data-ops-summary]').isVisible(),true);await p.locator('[data-ops-profile="staff"]').click();await p.locator('[name=weeklyHours]').fill('40');await p.locator('[name=opsReason]').fill('확인');await p.locator('dialog [type=submit]').click();await p.locator('[data-ops-profile="vet"]').waitFor();assert.equal(await p.locator('dialog').count(),1);assert.match(await p.locator('[data-ops-summary]').innerText(),/주 40시간/);await p.locator('[data-ops-profile="vet"]').click();assert.equal(await p.locator('[name=weeklyHours]').inputValue(),'0');});
async function prepareSwap(f,p,twoDates=true){
 for(const date of ['2026-12-10','2026-12-12'])for(const userId of ['staff','vet'])await f.post({...schedule(date),userId,kind:(date==='2026-12-10'?userId==='staff':userId==='vet')?'work':'holiday'});
 await refreshDay(p,'2026-12-10');await p.locator('[data-swap]').click();
 await p.locator('[name=swapA]').selectOption('staff');await p.locator('[name=swapB]').selectOption('vet');
 if(twoDates){
  await p.locator('[name=swapExtra]').check();
  await p.locator('[name=swapDateB]').fill('2026-12-12');
  await p.locator('[name=swapDateB]').dispatchEvent('change');
 }
 await p.waitForFunction(()=>!document.querySelector('dialog [type=submit]').disabled);
}
for(const width of [390,1440])test('swapflow starts with one date and saves only that date unless a second is selected '+width,async t=>{
 const f=await fixture(t,width),p=f.p,first='2026-12-10',other='2026-12-12';
 await prepareSwap(f,p,false);
 const secondDate=p.locator('[name=swapDateB]'),extra=p.getByRole('checkbox',{name:'다른 날짜도 교환'});
 const preview=p.locator('[data-swap-preview]'),submit=p.getByRole('button',{name:'근무표 교환',exact:true});
 assert.equal(await secondDate.isVisible(),false);
 assert.equal(await secondDate.isDisabled(),true);
 assert.equal(await preview.locator('tbody tr').count(),2);
 await p.locator('[name=swapDateA]').fill(other);
 await preview.getByText(new RegExp(other)).first().waitFor();
 assert.equal(await preview.locator('tbody tr').count(),2);
 assert.equal(await preview.getByText(new RegExp(first)).count(),0);
 await extra.check();
 assert.equal(await secondDate.isVisible(),true);
 assert.equal(await submit.isDisabled(),true);
 await secondDate.fill(other);
 await p.getByText('두 번째 교환 날짜는 첫 날짜와 다르게 선택해주세요.').waitFor();
 assert.equal(await submit.isDisabled(),true);
 await secondDate.fill(first);
 await preview.getByText(new RegExp(first)).first().waitFor();
 assert.equal(await preview.locator('tbody tr').count(),4);
 await extra.uncheck();
 await preview.getByText(new RegExp(other)).first().waitFor();
 assert.equal(await preview.locator('tbody tr').count(),2);
 assert.equal(await secondDate.isDisabled(),true);
 assert.equal((await f.api()).plans.filter(x=>x.revision===2).length,0);
 await submit.click();
 await p.locator('dialog').waitFor({state:'detached'});
 assert.deepEqual((await f.api()).plans.filter(x=>x.revision===2).map(x=>x.work_date),[other,other]);
});
for(const width of [390,1440])test('swapflow exchanges four cells once and preserves notes through failure '+width,async t=>{const f=await fixture(t,width),p=f.p;await f.post(record());const before=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await prepareSwap(f,p);await p.locator('[name=swapReason]').fill('직원 간 교환');assert.equal(await p.locator('[data-swap-preview] tbody tr').count(),4);assert.ok(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1));await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[name=swapReason]').inputValue(),'직원 간 교환');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const r=await f.api();assert.equal(r.plans.filter(x=>x.revision===2).length,4);assert.equal(r.plans.find(x=>x.user_id==='staff'&&x.work_date==='2026-12-10').kind,'holiday');assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),before);});
test('swapflow conflict refresh preserves selections and blocks newly recorded dates',async t=>{const f=await fixture(t),p=f.p;await prepareSwap(f,p);await p.locator('[name=swapReason]').fill('유지 메모');f.setClock('2026-12-10T12:00:00.000Z');await f.post(record('2026-12-10'));await p.locator('dialog [type=submit]').click();await p.locator('[data-swap-state]').filter({hasText:'교환할 수 없는'}).waitFor();assert.equal(await p.locator('[name=swapReason]').inputValue(),'유지 메모');assert.equal(await p.locator('[name=swapA]').inputValue(),'staff');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);assert.ok((await f.api()).plans.every(x=>x.revision===1));});
test('swapflow employees have no exchange control',async t=>{const f=await fixture(t,390,'staff');assert.equal(await f.p.locator('[data-swap]').count(),0);});

for(const width of [390,1440])test('swapflow blocks an overlap across months and refresh retains both staff and the draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-31',next='2027-01-01';
 await f.post({...schedule(date),userId:'owner',startAt:date+'T14:00:00.000Z',endAt:next+'T00:00:00.000Z'});
 await f.post({...schedule(date),userId:'staff',kind:'holiday',startAt:'',endAt:'',breakMinutes:0});
 await f.post({...schedule(next),userId:'staff',startAt:date+'T22:00:00.000Z',endAt:next+'T07:00:00.000Z'});
 await refreshDay(p,date);await p.locator('[data-swap]').click();
 const d=p.locator('dialog'),first=d.locator('[name=swapA]'),partner=d.locator('[name=swapB]');
 const day=d.locator('[name=swapDateA]'),note=d.locator('[name=swapReason]'),save=d.locator('[type=submit]');
 await partner.selectOption('staff');await note.fill('가상 야간 교환');
 const overlap=d.locator('[data-shift-overlaps]');
 await overlap.waitFor();
 const message=await overlap.innerText();
 assert.ok(message.includes(date)&&message.includes(next));
 assert.equal(await save.isDisabled(),true);
 await d.locator('form').evaluate(form=>form.requestSubmit());
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 const assertInputs=async()=>{
  assert.equal(await first.inputValue(),'owner');assert.equal(await partner.inputValue(),'staff');
  assert.equal(await day.inputValue(),date);assert.equal(await note.inputValue(),'가상 야간 교환');
 };
 await assertInputs();
 await f.post({...schedule(next),userId:'staff',revision:1,startAt:next+'T01:00:00.000Z',endAt:next+'T09:00:00.000Z'});
 await d.locator('[data-swap-retry]').click();
 await save.evaluate(button=>new Promise(resolve=>{
  if(!button.disabled)return resolve();
  const observer=new MutationObserver(()=>{if(!button.disabled){observer.disconnect();resolve();}});
  observer.observe(button,{attributeFilter:['disabled']});
 }));
 assert.equal(await overlap.count(),0);await assertInputs();
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 await save.click();await d.waitFor({state:'detached'});
 assert.equal((await f.api()).plans.find(x=>x.user_id==='staff'&&x.work_date===date).kind,'work');
});

for(const width of [390,1440])test('swapflow partner options show date status and blocks before the comparison '+width,async t=>{
 const f=await fixture(t,width),p=f.p,first='2026-12-10',second='2026-12-12';
 for(const date of [first,second]){
  await f.post(schedule(date));
  await f.post({...schedule(date),userId:'owner',kind:'holiday',startAt:'',endAt:'',breakMinutes:0});
 }
 await f.post({...schedule(second),userId:'vet'});
 await refreshDay(p,first);
 await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-swap]').click();
 const dialog=p.locator('dialog'),partner=dialog.locator('[name=swapB]'),preview=dialog.locator('[data-swap-preview]');
 const option=id=>partner.locator('option[value='+id+']');
 const submit=dialog.locator('[type=submit]');
 await option('vet').filter({hasText:/근무표 미등록/}).waitFor({state:'attached'});
 assert.equal(await partner.inputValue(),'');
 assert.match(await option('owner').textContent(),/휴무/);
 assert.equal(await submit.isDisabled(),true);
 await partner.selectOption('vet');
 assert.equal(await submit.isDisabled(),true);
 await partner.selectOption('owner');
 await preview.getByText('교환 후',{exact:true}).waitFor();
 assert.equal(await submit.isEnabled(),true);
 await dialog.locator('[name=swapReason]').fill('유지할 교환 메모');
 await dialog.locator('[name=swapExtra]').check();
 await dialog.locator('[name=swapDateB]').fill(second);
 await option('vet').filter({hasText:/12\/10 근무표 미등록.*12\/12 근무/}).waitFor({state:'attached'});
 assert.equal(await partner.inputValue(),'owner');
 assert.equal(await dialog.locator('[name=swapReason]').inputValue(),'유지할 교환 메모');
 assert.equal(await preview.locator('tbody tr').count(),4);
 f.setClock('2026-12-10T12:00:00.000Z');
 await f.post(record(first));
 await dialog.locator('[data-swap-retry]').click();
 await option('owner').filter({hasText:/첫 직원 출퇴근 기록 있음/}).waitFor({state:'attached'});
 assert.equal(await submit.isDisabled(),true);
 assert.equal((await f.api()).plans.filter(x=>x.revision>1).length,0);
});

async function allowanceListReady(p){await p.waitForFunction(()=>document.querySelector('[data-allowance-editor]')?.hidden&&!document.querySelector('[data-allowance-refresh]').disabled);await p.locator('[data-allowance-new]').waitFor();}
for(const width of [390,1440])for(const role of ['owner','staff'])test('leaveflow single-day follows start and custom multi-day range stays intact '+role+' '+width,async t=>{
 const f=await fixture(t,width,role),p=f.p;
 const seed=b=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...b})}),f.env,f.owner);
 for(const date of ['2026-12-10','2026-12-11','2026-12-12','2026-12-13'])await seed(schedule(date));
 await refreshDay(p,'2026-12-10');const original=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});
 await p.locator('[data-leave-new]').click();if(role==='owner')await p.locator('[name=employee]').selectOption('staff');await p.locator('[data-leave-day="2026-12-10"]').waitFor();
 await p.locator('[name=leaveReason]').fill('입력 보존');await p.locator('[name=from]').fill('2026-12-11');await p.locator('[name=from]').dispatchEvent('change');await p.locator('[data-leave-day="2026-12-11"]').waitFor();
 assert.equal(await p.locator('[name=to]').inputValue(),'2026-12-11');assert.equal(await p.locator('[data-leave-day]:checked').count(),1);assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);
 await p.locator('[name=to]').fill('2026-12-13');await p.locator('[name=to]').dispatchEvent('change');await p.locator('[data-leave-day="2026-12-13"]').waitFor();
 await p.locator('[name=from]').fill('2026-12-12');await p.locator('[name=from]').dispatchEvent('change');await p.waitForFunction(()=>document.querySelectorAll('[data-leave-day]').length===2);
 assert.equal(await p.locator('[name=to]').inputValue(),'2026-12-13');assert.equal(await p.locator('[name=leaveReason]').inputValue(),'입력 보존');assert.equal(await p.locator('dialog').count(),1);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
 assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),original);
 await p.locator('[name=to]').fill('2026-12-12');await p.locator('[name=to]').dispatchEvent('change');await p.locator('[name=from]').fill('');await p.locator('[name=from]').dispatchEvent('change');assert.equal(await p.locator('[name=to]').inputValue(),'2026-12-12');
 await p.locator('[name=from]').fill('2026-12-13');await p.locator('[name=from]').dispatchEvent('change');await p.locator('[data-leave-day="2026-12-13"]').waitFor();assert.equal(await p.locator('[name=to]').inputValue(),'2026-12-13');
 await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));const row=f.sqlite.prepare('SELECT status,work_date AS date FROM care_staff_leave').get();assert.equal(row.status,role==='owner'?'approved':'pending');assert.equal(row.date,'2026-12-13');
});
for(const width of [390,1440])test('leaveflow allowance saved year stays visible and next employee edits in same dialog '+width,async t=>{
 const f=await fixture(t,width),p=f.p;await f.post(schedule());const original=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});
 await allowanceOpen(p);await p.locator('[data-allowance-new]').click();await p.locator('[data-allowance-none]').click();await p.locator('[data-allowance-row="staff"] [data-allowance-chosen]').check();await p.locator('[name=grantYear]').fill('2027');await p.locator('[name=grantYear]').dispatchEvent('change');await p.locator('[data-base]').filter({visible:true}).fill('15');await p.locator('[name=grantReason]').fill('다음 연도 부여');await p.locator('dialog [type=submit]').click();await allowanceListReady(p);
 assert.equal(await p.locator('[name=allowanceYear]').inputValue(),'2027');assert.match(await p.locator('[data-allowance-content]').innerText(),/15일/);assert.match(await p.locator('[data-allowance-state]').innerText(),/저장했습니다/);assert.equal(await p.locator('dialog').getAttribute('data-dirty'),'false');
 await p.locator('[data-allowance-new]').click();await p.locator('[data-allowance-none]').click();await p.locator('[data-allowance-row="vet"] [data-allowance-chosen]').check();await p.locator('[data-base]').filter({visible:true}).fill('12');await p.locator('[name=grantReason]').fill('다음 직원');await p.locator('dialog [type=submit]').click();await allowanceListReady(p);assert.equal(await p.locator('.att-allowance-list article').count(),2);
 assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),original);await p.locator('[data-close]').click();assert.equal(await p.locator('dialog').count(),0);
});
test('leaveflow successful grant then failed list read retries GET only with no duplicate save',async t=>{
 const f=await fixture(t),p=f.p;await allowanceOpen(p);await p.locator('[data-allowance-new]').click();await p.locator('[data-allowance-none]').click();await p.locator('[data-allowance-row="staff"] [data-allowance-chosen]').check();await p.locator('[data-base]').filter({visible:true}).fill('15');await p.locator('[name=grantReason]').fill('목록 재조회 시험');
 await p.evaluate(()=>{const original=adapter.request;let saved=false,failed=false;adapter.request=async(path,o={})=>{if(saved&&!failed&&path.includes('settings=allowance')){failed=true;throw Error('목록 연결 실패');}const r=await original(path,o);if(o.method==='POST')saved=true;return r;};});
 await p.locator('dialog [type=submit]').click();await p.locator('[data-allowance-state]').filter({hasText:'연차 저장은 완료됐습니다'}).waitFor();assert.equal(await p.locator('[data-allowance-editor]').isVisible(),false);assert.equal(await p.locator('dialog [type=submit]').isVisible(),false);
 const before=await f.api('GET',null,'settings=allowance&year=2026');await p.locator('[data-allowance-refresh]').click();await allowanceListReady(p);assert.match(await p.locator('[data-allowance-content]').innerText(),/15일/);assert.equal((await f.api('GET',null,'settings=allowance&year=2026')).revision,before.revision);assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});
for(const width of [390,1440])test('calendar correction verifies latest status before offering an approval '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(record(date));
 await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'request.submit',requestKey:crypto.randomUUID(),date,revision:1,inAt:date+'T00:00:00.000Z',outAt:date+'T11:00:00.000Z',breakMinutes:60,note:'가상 정정 메모',reason:'가상 퇴근 정정'})}),f.env,f.staff);
 await refreshDay(p,date);
 await p.locator('[data-user]').selectOption('staff');
 const q=(await f.api()).requests[0],review=p.locator('[data-day-details] [data-request="'+q.id+'"]');
 await review.waitFor();
 await f.post({action:width===390?'request.approve':'request.reject',id:q.id,revision:1,reason:'다른 관리자 가상 반려'});
 if(width===390)await p.evaluate(()=>{
  const original=adapter.request;let failed=false;
  adapter.request=(route,options)=>{
   if(!failed&&route==='/attendance?month=2026-12&userId=staff'){
    failed=true;throw Error('최신 상태 가상 연결 오류');
   }
   return original(route,options);
  };
 });
 await review.click();
 const dialog=p.locator('dialog.att-dialog'),submit=dialog.locator('[type=submit]');
 if(width===390){
  await dialog.getByText('최신 상태 가상 연결 오류',{exact:true}).waitFor();
  assert.equal(await submit.isVisible(),false);
  assert.equal(await dialog.locator('[data-request-comparison]').innerHTML(),'');
  await dialog.getByRole('button',{name:'최신 기록 다시 불러오기',exact:true}).click();
 }
 await dialog.getByText(width===390?'이미 반영 완료된 요청입니다.':'이미 반려된 요청입니다.',{exact:true}).waitFor();
 assert.equal(await submit.isVisible(),false);
 assert.equal(await submit.isDisabled(),true);
 assert.equal(await dialog.locator('[name=decision]').isVisible(),false);
 assert.equal(await dialog.getAttribute('data-dirty'),'false');
 if(width===1440)await dialog.getByText('처리 안내: 다른 관리자 가상 반려',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),date);
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

async function correctionStateFixture(t,width=1440){const f=await fixture(t,width),p=f.p;await f.post(record());await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'request.submit',requestKey:crypto.randomUUID(),date:'2026-12-07',revision:1,inAt:'2026-12-07T00:00:00.000Z',outAt:'2026-12-07T11:00:00.000Z',breakMinutes:60,note:'정정 메모',reason:'퇴근 정정'})}),f.env,f.staff);await refreshDay(p);const q=(await f.api()).requests[0];await p.locator('[data-request="'+q.id+'"]').click();await p.locator('[name=decision]').selectOption('reject');await p.locator('[name=reason]').fill('내가 작성한 반려 사유');return {...f,q};}
for(const width of [390,1440])for(const outcome of ['approve','reject'])test('requeststate concurrent '+outcome+' shows completed status and prevents duplicate writes '+width,async t=>{
 const f=await correctionStateFixture(t,width),p=f.p;await f.post({action:'request.'+outcome,id:f.q.id,revision:1,reason:'다른 관리자 처리 사유'});const before=JSON.stringify({records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),requests:f.sqlite.prepare('SELECT * FROM care_staff_attendance_requests').all()});
 await p.locator('dialog [type=submit]').click();await p.locator('[data-conflict]').filter({hasText:outcome==='approve'?'이미 반영 완료':'이미 반려'}).waitFor();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.equal(await p.locator('[name=decision]').inputValue(),'reject');assert.equal(await p.locator('[name=reason]').inputValue(),'내가 작성한 반려 사유');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[name=reason]').getAttribute('readonly'),'');assert.equal(await p.locator('[data-request="'+f.q.id+'"]').count(),0);
 await p.locator('dialog form').dispatchEvent('submit');assert.equal(JSON.stringify({records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),requests:f.sqlite.prepare('SELECT * FROM care_staff_attendance_requests').all()}),before);assert.equal(await p.locator('dialog').count(),1);assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
});
test('requeststate latest read failure retries in place preserving reason and decision',async t=>{
 const f=await correctionStateFixture(t),p=f.p;await f.post({action:'request.approve',id:f.q.id,revision:1});await p.evaluate(()=>{const original=adapter.request;let failed=false;adapter.request=async(path,o={})=>{if(!failed&&o.method!=='POST'&&path.includes('userId=staff')){failed=true;throw Error('최신 조회 연결 실패');}return original(path,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-reload]').waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[name=reason]').inputValue(),'내가 작성한 반려 사유');
 await p.locator('[data-reload]').click();await p.locator('[data-conflict]').filter({hasText:'이미 반영 완료'}).waitFor();assert.equal(await p.locator('[name=decision]').inputValue(),'reject');assert.equal(await p.locator('[name=reason]').inputValue(),'내가 작성한 반려 사유');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});
test('requeststate newer attendance prevents stale approval and allows explicit rejection with preserved reason',async t=>{
 const f=await correctionStateFixture(t),p=f.p;await p.locator('[name=decision]').selectOption('approve');await f.post({...record(),revision:1,note:'최신 기록 보존'});const before=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());await p.locator('dialog [type=submit]').click();await p.locator('[data-conflict]').filter({hasText:'출퇴근 기록이 변경'}).waitFor();
 assert.match(await p.locator('[data-request-comparison]').innerText(),/최신 기록 보존/);assert.equal(await p.locator('[name=decision]').inputValue(),'approve');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[name=reason]').inputValue(),'내가 작성한 반려 사유');await p.locator('[name=decision]').selectOption('reject');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).requests[0].status,'rejected');assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),before);
});
test('requeststate failed lookup keeps close protection and does not affect the next editor',async t=>{
 const f=await correctionStateFixture(t),p=f.p;await f.post({action:'request.approve',id:f.q.id,revision:1});await p.evaluate(()=>{const original=adapter.request;let failed=false;adapter.request=async(path,o={})=>{if(o.method!=='POST'&&path.includes('userId=staff')){if(!failed){failed=true;throw Error('조회 실패');}await new Promise(r=>window.releaseRequestState=r);}return original(path,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-reload]').waitFor();await p.locator('[data-close]').click();await p.getByRole('button',{name:'입력 닫기',exact:true}).click();await p.locator('[data-manual]').click();await p.locator('[data-manual-employee]').selectOption('owner');await p.locator('[name=note]').fill('새 입력 보존');assert.equal(await p.locator('[name=note]').inputValue(),'새 입력 보존');
});

async function leaveStateFixture(t,width=1440){const f=await fixture(t,width),p=f.p;await f.post(schedule('2026-12-10'));await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'leave.submit',userId:'staff',type:'annual',part:'full',days:[{date:'2026-12-10',scheduleRevision:1}],reason:'가상 휴가',requestKey:crypto.randomUUID()})}),f.env,f.staff);await refreshDay(p,'2026-12-10');await p.locator('[data-leave-group]').click();await p.locator('[name=leaveAction] option[value="leave.approve"]').waitFor({state:'attached'});const group=(await f.api()).leaves[0].groupId,detail=await f.api('GET',null,'leaveGroup='+encodeURIComponent(group));return {...f,group,detail,process:action=>f.post({action,groupId:group,versions:detail.leaves.map(l=>({id:l.id,revision:l.revision})),schedules:detail.plans.map(p=>({date:p.work_date,revision:p.revision})),reason:'다른 관리자 처리'})};}
for(const width of [390,1440])for(const decision of ['leave.approve','leave.reject'])test('leavestate concurrent approval requires explicit new action and keeps draft '+decision+' '+width,async t=>{
 const f=await leaveStateFixture(t,width),p=f.p;await p.locator('[name=leaveAction]').selectOption(decision);if(decision==='leave.reject')await p.locator('[name=decisionReason]').fill('작성 사유 유지');await f.process('leave.approve');const before=JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()});
 await p.locator('dialog [type=submit]').click();await p.locator('[data-leave-review-error]').filter({hasText:'휴가 처리 상태가 변경'}).waitFor();assert.equal(await p.locator('[name=leaveAction]').inputValue(),'');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[name=decisionReason]').inputValue(),decision==='leave.reject'?'작성 사유 유지':'');if(decision==='leave.reject'){assert.equal(await p.locator('[name=decisionReason]').isVisible(),true);assert.equal(await p.locator('[name=decisionReason]').getAttribute('readonly'),'');}
 const posts=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);await p.locator('dialog form').dispatchEvent('submit');assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),posts);
 await p.locator('[data-leave-review-retry]').click();await p.waitForFunction(()=>!document.querySelector('[data-leave-review-retry]').disabled);assert.equal(await p.locator('[name=leaveAction]').inputValue(),'');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(JSON.stringify({plans:scheduleRows(f),records:f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()}),before);assert.equal((await f.api()).leaves[0].status,'approved');assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
 await p.locator('[name=leaveAction]').selectOption('leave.cancel');assert.equal(await p.locator('dialog [type=submit]').isEnabled(),true);await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));assert.equal((await f.api()).leaves[0].status,'cancelled');assert.equal(await p.evaluate(()=>JSON.parse(calls.filter(x=>x.o.method==='POST').at(-1).o.body).reason),'');assert.equal((await f.api()).items.length,0);
});
test('leavestate failed automatic refresh retries without losing rejection and blocks stale submit',async t=>{
 const f=await leaveStateFixture(t),p=f.p;await p.locator('[name=leaveAction]').selectOption('leave.reject');await p.locator('[name=decisionReason]').fill('반려 작성 중');await f.process('leave.approve');await p.evaluate(()=>{const original=adapter.request;let fail=true;adapter.request=async(path,o={})=>{if(fail&&path.includes('leaveGroup=')){fail=false;throw Error('최신 휴가 조회 실패');}return original(path,o);};});await p.locator('dialog [type=submit]').click();await p.locator('[data-leave-review-error]').filter({hasText:'최신 휴가 조회 실패'}).waitFor();assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.locator('[name=decisionReason]').inputValue(),'반려 작성 중');await p.locator('[data-leave-review-retry]').click();await p.locator('[data-leave-review-error]').filter({hasText:'휴가 처리 상태가 변경'}).waitFor();assert.equal(await p.locator('[name=leaveAction]').inputValue(),'');assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});
test('leavestate completed rejection has no action and retains typed reason visibly',async t=>{
 const f=await leaveStateFixture(t),p=f.p;await p.locator('[name=leaveAction]').selectOption('leave.reject');await p.locator('[name=decisionReason]').fill('내 반려 사유');await f.process('leave.reject');await p.locator('dialog [type=submit]').click();await p.locator('[data-leave-review-error]').filter({hasText:'이미 처리된 휴가'}).waitFor();assert.equal(await p.locator('dialog [type=submit]').isVisible(),false);assert.equal(await p.locator('[name=decisionReason]').isVisible(),true);assert.equal(await p.locator('[name=decisionReason]').inputValue(),'내 반려 사유');assert.match(await p.locator('[data-leave-detail]').innerText(),/다른 관리자 처리/);assert.equal((await f.api()).plans[0].revision,1);
});

for(const width of [390,1440]){
 test('inbox closed by default and direct review preserves time values '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post(record());await refreshDay(p);const before=(await f.api()).items[0];assert.equal(await p.locator('.att-work-inbox').evaluate(e=>e.open),false);await p.locator('.att-work-inbox summary').click();await p.locator('[data-refresh]').click();await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);assert.equal(await p.locator('.att-work-inbox').evaluate(e=>e.open),true);
  await p.locator('.att-issue-list>div').filter({hasText:'근무시간 확인'}).getByRole('button',{name:'근무시간 확인',exact:true}).click();await p.locator('dialog h3').filter({hasText:'근무시간 확인'}).waitFor();assert.equal((await f.api()).items[0].calculation.confirmed,false);assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);const after=(await f.api()).items[0];for(const k of ['in_at','out_at','break_minutes','note'])assert.equal(after[k],before[k]);assert.equal(after.calculation.confirmed,true);assert.equal(await p.locator('.att-issue-list>div').filter({hasText:'근무시간 확인'}).count(),0);
 });
 test('inbox difference confirm preserves mandatory reason and failed draft '+width,async t=>{
  const f=await fixture(t,width),p=f.p;await f.post(schedule());await f.post({...record(),inAt:'2026-12-07T01:00:00.000Z'});await refreshDay(p);await p.locator('.att-work-inbox summary').click();await p.locator('.att-issue-list>div').filter({hasText:'예정 출퇴근과 차이'}).getByRole('button',{name:'차이 사유 확인',exact:true}).click();await p.locator('[name=differenceReason]').waitFor();assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);await p.locator('[name=differenceReason]').fill('확인 사유');await p.evaluate(()=>failPost=true);await p.locator('dialog [type=submit]').click();await p.locator('[data-error]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await p.locator('[name=differenceReason]').inputValue(),'확인 사유');await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);assert.equal((await f.api()).differenceReviews[0].reason,'확인 사유');assert.equal((await f.api()).items[0].in_at,'2026-12-07T01:00:00.000Z');
 });
 test('inbox navigation leaf font and spacing match '+width,async t=>{
  const f=await fixture(t,width),p=f.p,html=fs.readFileSync(path.join(root,'index.html'),'utf8'),nav=html.match(/<nav class="nav-list clinic-navigation"[\s\S]*?<\/nav>/)[0];await p.setContent('<html class="clinic-calm"><link rel="stylesheet" href="'+url+'/clinic-navigation.css"><link rel="stylesheet" href="'+url+'/clinic-calm.css"><div id="appView"><div class="sidebar">'+nav+'</div></div></html>');await p.locator('[data-nav-group=operations] summary').click();const result=await p.locator('[data-nav-group=operations] .nav-item').evaluateAll(items=>items.map(e=>{const c=getComputedStyle(e.querySelector('b')||e);return [c.fontFamily,c.fontSize,c.fontWeight,c.lineHeight,getComputedStyle(e).padding].join('|');}));assert.equal(new Set(result).size,1);assert.equal(await p.locator('[data-nav-group=operations] [data-tab=personnel]').getAttribute('class'),'nav-item nav-sub');
 });
}
for(const width of [390,1440])test('annual review alert opens the matching work basis without changing calendar or saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,due='2026-11-30';
 await f.post({action:'profile.save',revision:0,reason:'가상 근무 기준',profile:{userId:'staff',kind:'employee',joined:'2026-01-01',left:'',weeklyHours:40,weeklyHoliday:0,reviewOn:due,note:'기존 기준 메모'}});
 await refreshDay(p);
 await p.locator('.att-work-inbox summary').click();
 if(width===390)await p.evaluate(()=>{
  const request=adapter.request;let once=true;
  adapter.request=(path,options)=>{
   if(once&&path.startsWith('/attendance?settings=operations')){once=false;throw Error('가상 근무 기준 조회 실패');}
   return request(path,options);
  };
 });
 await p.getByRole('button',{name:'근무 기준 확인',exact:true}).click();
 const dialog=p.getByRole('dialog'),field=dialog.locator('[name=reviewOn]');
 if(width===390){
  await dialog.getByText('가상 근무 기준 조회 실패',{exact:true}).waitFor();
  assert.equal(await field.count(),0);
  await dialog.locator('[data-ops-retry]').click();
 }
 await field.waitFor();
 assert.equal(await field.inputValue(),due);
 assert.equal(await field.evaluate(el=>el===document.activeElement),true);
 assert.equal(await dialog.locator('[name=profileNote]').inputValue(),'기존 기준 메모');
 assert.match(await dialog.locator('[data-ops-editor] h4').innerText(),/시험 직원/);
 assert.equal(await dialog.locator('[type=submit]').isEnabled(),false);
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-12');
 assert.equal(await p.locator('[data-day="2026-12-07"]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

test('inbox confirmation rechecks completed item without duplicate write',async t=>{
 const f=await fixture(t),p=f.p;await f.post(schedule());await f.post(record());await refreshDay(p);await p.locator('.att-work-inbox summary').click();await f.post({action:'record.review',userId:'staff',date:'2026-12-07',revision:1,scheduleRevision:1});const writes=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);await p.locator('.att-issue-list>div').filter({hasText:'근무시간 확인'}).getByRole('button',{name:'근무시간 확인',exact:true}).click();await p.locator('.att-status').filter({hasText:'이미 처리되었거나'}).waitFor();assert.equal(await p.locator('dialog').count(),0);assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),writes);
});
for(const width of [390,1440])test('inbox read failure resumes the selected review or displays the completed result '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule());await f.post(record());await refreshDay(p);
 await p.locator('.att-work-inbox summary').click();
 await p.evaluate(()=>{
  const original=adapter.request;
  window.failInboxRead=true;
  adapter.request=(path,options)=>{
   if(window.failInboxRead&&path.startsWith('/attendance?month=')){
    window.failInboxRead=false;throw Error('검증 조회 실패');
   }
   return original(path,options);
  };
 });
 const action=p.locator('.att-work-inbox').getByRole('button',{name:'근무시간 확인',exact:true});
 const retry=p.locator('[data-month-retry]'),dialog=p.locator('dialog');
 await action.click();
 await p.locator('.att-status').filter({hasText:'검증 조회 실패'}).waitFor();
 assert.equal(await dialog.count(),0);
 await retry.click();
 await dialog.getByRole('heading',{name:'근무시간 확인',exact:true}).waitFor();
 assert.match(await dialog.innerText(),/시험 직원 · 2026-12-07/);
 assert.equal((await f.api()).items[0].calculation.confirmed,false);
 await dialog.locator('[data-close]').click();
 await p.evaluate(()=>{window.failInboxRead=true;});
 await action.click();
 await retry.waitFor();
 await f.post({action:'record.review',userId:'staff',date,revision:1,scheduleRevision:1});
 await retry.click();
 await p.locator('.att-status').filter({hasText:'근무시간 확인 완료'}).waitFor();
 assert.equal(await dialog.count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 if(width===390){
  const employee=await fixture(t,390,'staff');
  assert.equal(await employee.p.locator('[data-issue-confirm]').count(),0);
 }
});

for(const width of [390,1440])test('inbox checks restore focus to the opened task and update the list after saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,reviewDate='2026-12-07',calendarDate='2026-12-08';
 await f.post(schedule(reviewDate));
 await f.post(record(reviewDate));
 await refreshDay(p,calendarDate);
 const user=p.locator('[data-user]'),roster=p.locator('[data-roster-filter]');
 await user.selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await roster.selectOption('holiday');
 const inbox=p.locator('.att-work-inbox').first(),summary=inbox.locator('summary');
 await summary.click();
 const action=inbox.getByRole('button',{name:'근무시간 확인',exact:true}),dialog=p.locator('dialog');
 const checkCalendar=async()=>{
  assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),calendarDate);
  assert.equal(await user.inputValue(),'staff');
  assert.equal(await roster.inputValue(),'holiday');
  assert.equal(await inbox.evaluate(el=>el.open),true);
 };
 await action.click();
 await dialog.getByRole('heading',{name:'근무시간 확인',exact:true}).waitFor();
 assert.match(await dialog.innerText(),/시험 직원 · 2026-12-07/);
 if(width===390)await p.keyboard.press('Escape');
 else await dialog.locator('[data-close]').click();
 await dialog.waitFor({state:'detached'});
 await checkCalendar();
 assert.equal(await action.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 const before=(await f.api()).items[0];
 if(width===1440)await p.evaluate(()=>{
  const original=adapter.request;
  let fail=false;
  adapter.request=async(path,options={})=>{
   if(fail&&path==='/attendance?month=2026-12&userId=staff'){fail=false;throw Error('가상 저장 후 조회 실패');}
   const result=await original(path,options);
   if(options.method==='POST'&&JSON.parse(options.body).action==='record.review')fail=true;
   return result;
  };
 });
 await action.click();
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 const result=inbox.locator('[data-inbox-result]');
 if(width===1440){
  await result.filter({hasText:'최신 업무 목록만 다시 불러와 주세요.'}).waitFor();
  assert.equal(await action.isDisabled(),true);
  await checkCalendar();
  await p.locator('[data-month-retry]').click();
 }
 await result.filter({hasText:'근무시간 확인 완료'}).waitFor();
 assert.equal(await action.count(),0);
 await checkCalendar();
 const after=(await f.api()).items[0];
 assert.equal(after.calculation.confirmed,true);
 assert.equal(after.in_at,before.in_at);
 assert.equal(after.out_at,before.out_at);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

test('inbox missing schedule routes to schedule input without approving record',async t=>{
 const f=await fixture(t),p=f.p;await f.post(record());await refreshDay(p);await p.locator('.att-work-inbox summary').click();await p.locator('.att-issue-list>div').filter({hasText:'근무시간 확인'}).getByRole('button',{name:'근무시간 확인',exact:true}).click();await p.locator('dialog [name=start]').waitFor();assert.equal(await p.locator('[name=employee]').inputValue(),'staff');assert.equal((await f.api()).items[0].calculation.confirmed,false);
});

test('partial leave after punches shows conflicts and keeps completed work on mobile',async t=>{
 const f=await fixture(t,390),p=f.p;await f.post(schedule());
 await f.post({...record(),outAt:'2026-12-07T04:00:00.000Z',breakMinutes:0});
 const original=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();
 await refreshDay(p);
 await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=leaveKind]').selectOption('pm');
 await p.locator('[name=remainEnd]').fill('12:30');
 const day=p.locator('[data-leave-day="2026-12-07"]'),row=day.locator('..');
 await row.getByText('실제 근무와 휴가 시간이 겹칩니다',{exact:true}).waitFor();
 assert.equal(await day.isDisabled(),true);
 await p.locator('[name=remainEnd]').fill('13:00');
 await row.getByText('저장된 출퇴근 기록 유지',{exact:true}).waitFor();await day.check();
 await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
 const stored=await f.api();
 assert.equal(stored.leaves[0].status,'approved');
 assert.equal(stored.leaves[0].days,.5);
 assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),original);
});


for(const width of [390,1440])test('leave registration for an inactive employee requires choosing a different employee '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-10';
 for(const userId of ['staff','owner','vet'])await f.post({...schedule(date),userId});
 f.sqlite.prepare("UPDATE clinic_members SET status='suspended' WHERE user_id='staff'").run();
 await refreshDay(p,date);
 const filter=p.locator('[data-user]');
 await filter.selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.evaluate(()=>calls.length=0);
 await p.locator('[data-leave-new]').click();
 const dialog=p.locator('dialog'),employee=dialog.locator('[name=employee]'),save=dialog.locator('[type=submit]');
 assert.equal(await employee.inputValue(),'');
 assert.equal(await employee.locator('option[value=staff]').count(),0);
 assert.match(await dialog.locator('[data-leave-employee-limit]').innerText(),/시험 직원.*비활성 직원.*직접 선택/);
 assert.equal(await dialog.locator('[name=from]').inputValue(),date);
 assert.equal(await dialog.locator('[name=to]').inputValue(),date);
 assert.equal(await save.isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.p.includes('leavePreview=1')).length),0);
 await employee.selectOption('vet');
 await dialog.locator('[name=leaveKind]').selectOption('sick');
 await p.waitForFunction(()=>document.querySelector('dialog [type=submit]').disabled===false);
 assert.ok(await p.evaluate(()=>calls.some(x=>x.p.includes('leavePreview=1&userId=vet'))));
 await employee.selectOption('');
 assert.equal(await save.isDisabled(),true);
 assert.equal(await dialog.locator('[data-leave-day]').count(),0);
 await employee.selectOption('vet');
 await dialog.locator('[data-leave-day="'+date+'"]:checked').waitFor();
 await save.click();
 await dialog.waitFor({state:'detached'});
 const leaves=(await f.api()).leaves;
 assert.equal(leaves.length,1);assert.equal(leaves[0].userId,'vet');
 assert.equal(await filter.inputValue(),'staff');
 const posted=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body)));
 assert.equal(posted.length,1);assert.equal(posted[0].userId,'vet');
});

test('workforce close weekly summary separates decided days and inactive employee can be corrected historically',async t=>{
 const f=await fixture(t,390),p=f.p;await f.post(schedule());
 await f.post({action:'profile.save',revision:0,reason:'가상 퇴직일 기록',profile:{userId:'staff',kind:'employee',joined:'2026-01-01',left:'2026-12-08',weeklyHours:40,weeklyHoliday:0}});
 await f.post({action:'absence.save',userId:'staff',date:'2026-12-07',month:'2026-12',revision:0,scheduleRevision:1,kind:'absent',payTreatment:'unpaid',reason:'가상 미출근'});
 f.sqlite.prepare("UPDATE clinic_members SET status='suspended' WHERE user_id='staff'").run();
 await refreshDay(p,'2026-12-07');
 await p.locator('[data-user]').selectOption('staff');
 await p.locator('[data-weekly]').click();
 await p.locator('[data-weekly-body]').getByText('2026-12-07 ~ 2026-12-13',{exact:true}).waitFor();
 const week=p.locator('[data-weekly-body] tbody tr');
 await week.getByText('확정된 미출근 1일',{exact:false}).waitFor();
 assert.match(await week.innerText(),/출근 미기록 0건/);
 await p.locator('[data-close]').click();
 assert.equal(await p.locator('[data-plan-edit="staff"]').count(),0);
 await p.locator('[data-edit="staff"]').click();
 await p.locator('[name=outAt]').fill('2026-12-07T18:00');await p.locator('[name=reason]').fill('가상 출퇴근 보완');
 await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
 const updated=await f.api();
 assert.equal(updated.items[0].user_id,'staff');
 assert.equal(updated.absences[0].needsReview,true);
 assert.equal(updated.issues.find(x=>x.type==='absence_overlap').date,'2026-12-07');
 await p.locator('[data-day-details]').getByText('미출근 재확인 필요',{exact:true}).waitFor();
 await p.locator('[data-day="2026-12-09"]').click();
 assert.equal(await p.locator('[data-manual]').isEnabled(),false);
});

test('workday flow confirms absence separately from a missing punch',async t=>{
 const f=await fixture(t,390),p=f.p;await f.post(schedule());await refreshDay(p);
 await p.locator('.att-work-inbox summary').click();await p.locator('[data-issue-absence]').click();
 await p.locator('dialog [name=kind]').selectOption('absent');await p.locator('[name=payTreatment]').selectOption('unpaid');
 assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);
 await p.locator('[name=reason]').fill('가상 결근 확인');await p.locator('dialog [type=submit]').click();
 await p.locator('[data-absence-edit]').filter({hasText:'수정'}).waitFor();
 assert.match(await p.locator('[data-day-details]').innerText(),/결근 · 무급/);
 const data=await f.api();assert.equal(data.items.length,0);assert.equal(data.issues.length,0);
});
test('partial annual leave can be kept while the remaining shift is confirmed absent',async t=>{
 const f=await fixture(t,390),p=f.p,date='2026-12-07';
 await f.post({...schedule(date),endAt:date+'T08:00:00.000Z',breakMinutes:0});
 await f.post({action:'leave.submit',userId:'staff',type:'annual',part:'am',days:[{date,scheduleRevision:1,startAt:date+'T04:00:00.000Z',endAt:date+'T08:00:00.000Z',breakMinutes:0}]});
 await refreshDay(p,date);await p.locator('.att-work-inbox summary').click();await p.locator('[data-issue-absence]').click();
 assert.match(await p.locator('[data-absence-scope]').innerText(),/휴가 승인 후 남은 근무 13:00–17:00/);
 await p.locator('dialog [name=kind]').selectOption('absent');await p.locator('[name=payTreatment]').selectOption('unpaid');
 await p.locator('[name=reason]').fill('남은 근무 미출근 확인');await p.locator('dialog [type=submit]').click();
 await p.getByText('남은 근무 미출근',{exact:true}).waitFor();
 const r=await f.api();
 assert.equal(r.leaves[0].status,'approved');assert.equal(r.leaves[0].days,.5);assert.equal(r.absences[0].remainingWork.minutes,240);
 assert.ok(!r.issues.some(x=>x.type==='missing'));
});
test('workday flow resumes a closed record and preserves each actual interval',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p;const date='2026-12-08';
 f.setClock(date+'T00:00:00.000Z');await f.post({action:'clock.in'});
 const row=(await f.api()).open;
 f.setClock(date+'T03:00:00.000Z');await f.post({action:'clock.out',id:row.id,revision:row.revision,breakMinutes:0});await refreshDay(p,date);
 f.setClock(date+'T08:00:00.000Z');await p.locator('[data-clock-resume]').click();
 await p.locator('[data-clock]').filter({hasText:'퇴근 기록'}).waitFor();
 f.setClock(date+'T11:00:00.000Z');await p.locator('[data-clock]').click();
 await p.waitForFunction(()=>!document.querySelector('[name=breakMinutes]').disabled);
 assert.match(await p.locator('[data-clock-context]').innerText(),/17:00 다시 출근/);
 await p.locator('[name=breakMinutes]').fill('0');await p.locator('dialog [type=submit]').click();
 await p.locator('[data-clock-resume]').waitFor();const saved=(await f.api()).items[0];
 assert.equal(saved.id,row.id);assert.equal(saved.calculation.net,360);assert.equal(saved.segments.length,2);
 await p.locator('[data-edit="staff"]').click();assert.equal(await p.locator('[data-work-segment]').count(),2);
 assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);
});

test('employee can request and withdraw four-hour rest explicitly and still record attendance',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p;f.setClock('2026-12-10T00:00:00.000Z');
 await p.locator('[data-clock]').click();await p.locator('[data-rest-request]').waitFor();
 await p.locator('[data-rest-request]').click();await p.getByRole('button',{name:'직원 본인 요청 저장'}).click();
 await p.getByText('본인 요청 기록됨 · 실제 근로가 4시간인 경우에만 적용됩니다.',{exact:true}).waitFor();
 await p.locator('[data-rest-request]').click();await p.getByRole('button',{name:'요청 철회',exact:true}).click();
 await p.getByRole('button',{name:'4시간 근무일 휴게 미사용 요청',exact:true}).waitFor();
});
test('verified annual-leave recommendation fills one existing grant form without saving',async t=>{
 const f=await fixture(t,390),p=f.p;
 await f.post({action:'profile.save',revision:0,reason:'가상 가입',profile:{userId:'staff',kind:'employee',joined:'2026-04-01',left:'',reviewOn:'',weeklyHours:40,weeklyHoliday:0,note:''}});
 await allowanceOpen(p);await p.locator('[data-allowance-new]').click();
 await p.getByText('연차 부여 예정과 산정 근거',{exact:true}).click();
 await p.locator('[name=estimateWorker]').selectOption('staff');
 await p.locator('[name=estimateDay]').fill('2026-12-10');
 await p.locator('[name=estimateApplicable]').check();
 await p.locator('[name=estimateMonths]').fill('5');
 await p.locator('[data-estimate-use]').click();
 assert.equal(await p.locator('[data-allowance-row=staff] [data-base]').inputValue(),'5');
 assert.equal(await p.locator('[name=grantFrom]').inputValue(),'2026-04-01');
 assert.equal(await p.locator('[name=grantTo]').inputValue(),'2027-03-31');
 const r=await f.api('GET',null,'settings=allowance&year=2026');
 assert.equal(r.accounts.length,0);
 await p.locator('[name=estimateDay]').fill('2027-04-01');
 await p.locator('[name=estimateMonths]').fill('7');
 await p.locator('[data-estimate-use]').click();
 assert.equal(await p.locator('[data-allowance-row=staff] [data-base]').inputValue(),'7');
 assert.equal(await p.locator('[name=grantFrom]').inputValue(),'2027-04-01');
 await p.locator('[data-estimate-evidence]').click();
 await p.locator('[data-estimate-evidence-result]').getByText('2026-04-01 ~ 2027-03-31',{exact:true}).waitFor();
});
test('workforce hourly leave deducts actual share and protected leave stays private on the shared roster',async t=>{
 const f=await fixture(t,390),p=f.p;
 await f.post(schedule('2026-12-10'));await f.post(schedule('2026-12-11'));await refreshDay(p,'2026-12-10');
 await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=leaveKind]').selectOption('hourAm');await p.locator('[name=remainStart]').fill('11:00');await p.locator('[name=remainRest]').fill('60');
 await p.locator('[data-leave-all]').click();
 assert.equal(await p.locator('dialog [type=submit]').isEnabled(),false);
 await p.locator('[name=hourlyConfirmed]').check();await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog'));
 let r=await f.api();assert.equal(r.leaves[0].label,'시간 연차');assert.equal(r.leaves[0].days,.25);
 await refreshDay(p,'2026-12-11');await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=leaveKind]').selectOption('parental');await p.locator('[name=leavePaid]').selectOption('review');await p.locator('[name=leaveReturnOn]').fill('2026-12-12');
 await p.locator('[data-leave-all]').click();await p.locator('dialog [type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog'));
 r=await f.api();const legal=r.leaves.find(x=>x.category==='parental');assert.ok(legal);assert.equal(legal.returnOn,'2026-12-12');
 const other=await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance?month=2026-12'),f.env,f.vet);
 assert.doesNotMatch(JSON.stringify(other),/parental|육아휴직/);
 const query='settings=leave-evidence&userId=staff&from=2026-01-01&to=2026-12-31';
 const evidence=await f.api('GET',null,query);
 assert.deepEqual(Array.from(evidence.items,x=>x.category),['parental']);
 await assert.rejects(f.c.staffAttendance(new Request('https://test.invalid/saas/attendance?'+query),f.env,f.vet),e=>e.statusCode===403);
});
test('self clock links an after-midnight start to the earlier adjusted work shift',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p,date='2026-12-08',start=date+'T17:00:00.000Z',end=date+'T23:00:00.000Z';
 const seed=b=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...b})}),f.env,f.owner);
 await seed({...schedule(date),startAt:date+'T11:00:00.000Z',endAt:end,breakMinutes:0});
 await seed({action:'leave.submit',userId:'staff',type:'annual',part:'am',days:[{date,scheduleRevision:1,startAt:start,endAt:end,breakMinutes:0}]});
 f.setClock(start);await refreshDay(p,date);
 await p.getByText(date+' 근무표에 연결 · 실제 출근 시각 기록',{exact:true}).waitFor();
 await p.locator('[data-clock]').click();
 await p.getByText('2026-12-08 근무표 · 2026-12-09 02:00 출근 · 퇴근 전',{exact:true}).waitFor();
 f.setClock(end);await p.locator('[data-clock]').click();
 await p.locator('[name=breakMinutes]').fill('0');await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog'));
 const row=f.sqlite.prepare('SELECT * FROM care_staff_attendance').get();
 assert.equal(row.work_date,date);assert.equal(row.original_in,start);assert.equal(row.original_out,end);
});

for(const width of [390,1440])test('overlap correction returns to the original calendar and refreshes the inbox after saving '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-08',next='2026-12-09';
 await f.post({...schedule(date),startAt:date+'T11:00:00.000Z',endAt:date+'T23:00:00.000Z',breakMinutes:0});
 await f.post({...schedule(next),startAt:date+'T23:00:00.000Z',endAt:next+'T07:00:00.000Z',breakMinutes:0});
 f.sqlite.prepare('UPDATE care_staff_schedules SET start_at=? WHERE user_id=? AND work_date=?').run(date+'T22:00:00.000Z','staff',next);
 const before=JSON.stringify(scheduleRows(f));
 await refreshDay(p,date);
 await p.locator('[data-roster-filter]').selectOption('holiday');
 const inbox=p.locator('.att-work-inbox'),compare=inbox.getByRole('button',{name:'근무표 비교',exact:true});
 await inbox.locator('summary').click();
 const d=p.locator('dialog.att-dialog'),start=d.locator('[name=start]'),close=d.locator('[data-close]');
 const open=async()=>{
  await compare.click();
  await d.getByRole('button',{name:next+' 수정',exact:true}).click();
  await start.waitFor();
 };
 const restored=async()=>{
  await p.waitForFunction(day=>document.querySelector('[data-day][aria-pressed=true]')?.dataset.day===day,date);
  assert.equal(await p.locator('[data-user]').inputValue(),'');
  assert.equal(await p.locator('[data-roster-filter]').inputValue(),'holiday');
  assert.equal(await inbox.evaluate(el=>el.open),true);
 };
 await open();await close.click();await restored();
 assert.equal(await p.locator('dialog[open]').count(),0);
 assert.equal(await compare.evaluate(button=>button===document.activeElement),true);
 assert.equal(JSON.stringify(scheduleRows(f)),before);
 await open();
 await start.fill('08:00');await close.click();
 await p.getByText('작성한 내용을 닫을까요?',{exact:true}).waitFor();
 await p.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await start.inputValue(),'08:00');
 await d.locator('[type=submit]').click();
 const result=inbox.locator('[data-inbox-result]');
 await result.filter({hasText:'시간 겹침이 해소되었습니다.'}).waitFor();
 await restored();
 assert.equal(await compare.count(),0);
 assert.equal(await result.evaluate(el=>el===document.activeElement),true);
 assert.equal(scheduleRows(f).find(x=>x.work_date===next).start_at,date+'T23:00:00.000Z');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

test('managers compare stored schedule overlaps and save only a nonoverlapping correction',async t=>{
 const f=await fixture(t,390),p=f.p,d='2026-12-08',next='2026-12-09';
 await f.post({...schedule(d),startAt:d+'T11:00:00.000Z',endAt:d+'T23:00:00.000Z',breakMinutes:0});
 await f.post({...schedule(next),startAt:d+'T23:00:00.000Z',endAt:next+'T07:00:00.000Z',breakMinutes:0});
 f.sqlite.prepare('UPDATE care_staff_schedules SET start_at=? WHERE user_id=? AND work_date=?').run(d+'T22:00:00.000Z','staff',next);
 await refreshDay(p,next);
 await p.locator('.att-work-inbox summary').click();
 await p.getByRole('button',{name:'근무표 비교',exact:true}).click();
 await p.getByText(/2026-12-08 · 20:00–12-09 08:00/).waitFor();
 await p.getByRole('button',{name:next+' 수정',exact:true}).click();
 await p.locator('[name=start]').fill('07:30');
 await p.locator('[data-shift-overlaps]').waitFor();
 assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
 await p.locator('[name=start]').fill('08:00');await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog'));
 assert.equal(scheduleRows(f).find(x=>x.work_date===next).start_at,d+'T23:00:00.000Z');
 assert.equal((await f.api()).issues.some(x=>x.type==='schedule_overlap'),false);
 await p.locator('[data-plan]').click();
 await p.locator('[name=employee]').selectOption('staff');await planReady(p);
 await p.locator('[name=start]').fill('07:00');
 await p.locator('[name=replace]').check();
 await p.locator('[data-shift-overlaps]').waitFor();
 assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
 assert.equal(scheduleRows(f).find(x=>x.work_date===next).start_at,d+'T23:00:00.000Z');
});

test('overnight leave preview infers the following day and still blocks conflicting actual work',async t=>{
 const f=await fixture(t,390),p=f.p;
 f.setClock('2026-12-11T04:00:00.000Z');
 const overnight=date=>({...schedule(date),startAt:date+'T11:00:00.000Z',endAt:date+'T23:00:00.000Z',breakMinutes:0});
 await f.post(overnight('2026-12-08'));await f.post(overnight('2026-12-09'));
 await f.post({...record('2026-12-10'),inAt:'2026-12-09T18:00:00.000Z',outAt:'2026-12-09T20:00:00.000Z',breakMinutes:0});
 await refreshDay(p,'2026-12-08');
 await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=leaveKind]').selectOption('am');await p.locator('[name=remainStart]').fill('02:00');
 await p.getByText('12-09 02:00–12-09 08:00 근무 · 예정 휴게 0분',{exact:true}).waitFor();
 await p.locator('[data-leave-all]').click();await p.locator('dialog [type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog'));
 assert.equal(scheduleRows(f).find(x=>x.work_date==='2026-12-08').start_at,'2026-12-08T17:00:00.000Z');
 await refreshDay(p,'2026-12-09');
 await p.locator('[data-leave-new]').click();await p.locator('[name=employee]').selectOption('staff');
 await p.locator('[name=leaveKind]').selectOption('hourPm');await p.locator('[name=remainEnd]').fill('02:00');
 await p.locator('[name=hourlyConfirmed]').check();
 await p.getByText('실제 근무와 휴가 시간이 겹칩니다',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-leave-day="2026-12-09"]').isDisabled(),true);
 assert.equal(await p.locator('dialog [type=submit]').isDisabled(),true);
});
test('workforce preview includes a prior-month shift in the same week before saving',async t=>{
 const f=await fixture(t,390),p=f.p;
 await putHours(f,{...hospitalHours(),weeklyAlertHours:12});
 await f.post(schedule('2026-11-30'));await refreshDay(p,'2026-12-01');
 await p.locator('[data-plan]').click();await p.locator('[name=employee]').selectOption('staff');
 await planReady(p);
 await p.getByText('변경 후 주간 근무시간 · 병원 기준 확인 1건',{exact:true}).waitFor();
 assert.match(await p.locator('dialog details').filter({hasText:'변경 후 주간 근무시간'}).innerText(),/2026-11-30 ~ 2026-12-06.*8시간.*16시간/);
 assert.equal(scheduleRows(f).length,1);
});

for(const width of [390,1440])test('overnight conflict comparison protects approved leave and absence drafts '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-06',next='2026-12-07';
 const iso=(d,hh)=>d+'T'+hh+':00.000Z';
 await f.post({...schedule(date),startAt:iso(date,'14:00'),endAt:iso(next,'04:00'),breakMinutes:0});
 await f.post({action:'leave.submit',userId:'staff',type:'annual',part:'pm',hourly:true,hoursConfirmed:true,days:[{date,scheduleRevision:1,startAt:iso(date,'14:00'),endAt:iso(next,'02:00'),breakMinutes:0}]});
 await refreshDay(p,date);
 await p.locator('[data-absence-edit="staff"]').click();
 const save=p.locator('dialog [type=submit]'),reason=p.locator('dialog [name=reason]');
 await p.locator('dialog [name=kind]').selectOption('absent');
 await p.locator('dialog [name=payTreatment]').selectOption('unpaid');
 await reason.fill('가상 미출근 확인');
 await p.waitForFunction(()=>!document.querySelector('dialog [type=submit]').disabled);
 await f.post({...record(next),inAt:iso(date,'23:00'),outAt:iso(next,'01:00'),breakMinutes:0});
 await save.click();
 const conflicts=p.locator('[data-absence-collisions]');
 await conflicts.getByText(/실제 출퇴근/).waitFor();
 assert.match(await conflicts.innerText(),/2026-12-06[\s\S]*2026-12-07/);
 assert.equal(await save.isDisabled(),true);
 assert.equal(await reason.inputValue(),'가상 미출근 확인');
 assert.equal((await f.api()).absences.length,0);
 await f.post({...record(next),revision:1,inAt:iso(next,'02:00'),outAt:iso(next,'03:00'),breakMinutes:0});
 await p.locator('[data-absence-check]').click();
 await save.click();
 await p.waitForFunction(()=>!document.querySelector('dialog'));
 const r=await f.api();
 assert.equal(r.absences[0].remainingWork.minutes,720);
 assert.equal(r.leaves[0].status,'approved');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('.att-leave-panel:not([open]) summary').click();
 await p.locator('[data-leave-group]').click();
 const restore=p.locator('[data-leave-collisions]');
 await restore.getByText(/실제 출퇴근/).waitFor();
 assert.match(await restore.innerText(),/2026-12-06[\s\S]*2026-12-07/);
 assert.equal(await save.isDisabled(),true);
 assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
});

test('employee withdraws a stale correction and starts a fresh draft with original history',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p,date='2026-12-07';
 const asOwner=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 await asOwner(record(date));
 await refreshDay(p,date);
 await p.locator('[data-edit="staff"]').click();
 await p.locator('dialog [name=outAt]').fill(date+'T18:00');
 await p.locator('dialog [name=note]').fill('철회 전 메모');
 await p.locator('dialog [name=reason]').fill('첫 정정 사유');
 await p.locator('dialog [type=submit]').click();
 await p.locator('[data-request-view]').waitFor();
 await asOwner({...record(date),revision:1,outAt:date+'T11:00:00.000Z',note:'최신 메모'});
 await refreshDay(p,date);
 await p.locator('[data-request-view]').click();
 const dialog=p.locator('dialog'),save=dialog.getByRole('button',{name:'요청 철회'});
 await p.evaluate(()=>failPost=true);await save.click();
 await dialog.getByText('시험 연결 실패',{exact:true}).waitFor();
 assert.match(await dialog.innerText(),/첫 정정 사유/);
 await save.click();
 await dialog.getByText('요청을 철회했습니다.',{exact:true}).waitFor();
 assert.match(await dialog.locator('[data-own-request-summary]').innerText(),/최초 제출[\s\S]*철회[\s\S]*첫 정정 사유/);
 await dialog.getByRole('button',{name:'최신 기록으로 다시 작성'}).click();
 await dialog.getByRole('heading',{name:'누락·정정 요청'}).waitFor();
 assert.equal(await dialog.locator('[name=outAt]').inputValue(),date+'T20:00');
 const comparison=dialog.locator('[data-withdrawn-comparison]'),apply=comparison.locator('[data-withdrawn-apply]');
 assert.match(await comparison.innerText(),/최신 기록[\s\S]*철회한 요청[\s\S]*20:00[\s\S]*18:00/);
 assert.equal(await apply.isDisabled(),true);
 await dialog.locator('[name=note]').fill('새로 작성한 메모');
 await comparison.getByRole('checkbox',{name:'퇴근 일시'}).check();
 await comparison.getByRole('checkbox',{name:'등록·정정 사유'}).check();
 await apply.click();
 assert.equal(await dialog.locator('[name=outAt]').inputValue(),date+'T18:00');
 assert.equal(await dialog.locator('[name=note]').inputValue(),'새로 작성한 메모');
 assert.equal(await dialog.locator('[name=reason]').inputValue(),'첫 정정 사유');
 assert.equal(await apply.isDisabled(),true);
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS count FROM care_staff_attendance_requests').get().count,1);
 await dialog.locator('[name=reason]').fill('다시 확인한 사유');
 await dialog.locator('[type=submit]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
 const rows=f.sqlite.prepare('SELECT status,record_revision FROM care_staff_attendance_requests ORDER BY rowid').all();
 assert.deepEqual(rows.map(r=>[r.status,r.record_revision]),[['withdrawn',1],['pending',2]]);
 const current=(await f.c.staffAttendance(new Request('https://test.invalid/attendance?month='+date.slice(0,7)),f.env,f.owner)).items.find(x=>x.work_date===date&&x.user_id==='staff');
 assert.equal(current.note,'최신 메모');
 assert.equal(current.out_at,date+'T11:00:00.000Z');
 assert.match(await p.locator('[data-day-details]').innerText(),/철회[\s\S]*첫 정정 사유|첫 정정 사유[\s\S]*철회/);
});

test('employee can copy prior work segments without overwriting the latest note or submitting',async t=>{
 const f=await fixture(t,1440,'staff'),p=f.p,date='2026-12-07';
 const asOwner=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 const segments=[
  {id:'first',inAt:date+'T00:00:00.000Z',outAt:date+'T03:00:00.000Z',breakMinutes:0,breaks:[]},
  {id:'second',inAt:date+'T05:00:00.000Z',outAt:date+'T09:00:00.000Z',breakMinutes:0,breaks:[]}
 ];
 await asOwner({...record(date),segments});
 await refreshDay(p,date);
 await p.locator('[data-edit="staff"]').click();
 const d=p.locator('dialog'),out=d.locator('[data-work-segment=second] [name=outAt]');
 await out.fill(date+'T18:30');
 await d.locator('[name=reason]').fill('가상 구간 정정');
 await d.locator('[type=submit]').click();
 await p.locator('[data-request-view]').waitFor();
 await asOwner({...record(date),revision:1,note:'최신 구간 메모',segments});
 await refreshDay(p,date);
 await p.locator('[data-request-view]').click();
 await d.getByRole('button',{name:'요청 철회'}).click();
 await d.getByRole('button',{name:'최신 기록으로 다시 작성'}).click();
 const choices=d.locator('[data-withdrawn-comparison]');
 await choices.waitFor();
 assert.equal(await out.inputValue(),date+'T18:00');
 await choices.getByRole('checkbox',{name:'근무 구간 전체'}).check();
 await choices.locator('[data-withdrawn-apply]').click();
 assert.equal(await out.inputValue(),date+'T18:30');
 assert.equal(await d.locator('[data-work-segment]').count(),2);
 assert.equal(await d.locator('[name=note]').inputValue(),'최신 구간 메모');
 assert.equal(await d.locator('[name=reason]').inputValue(),'');
 assert.equal(f.sqlite.prepare('SELECT status FROM care_staff_attendance_requests').get().status,'withdrawn');
});

test('attendance flags a previous month confirmed absence after late overnight work',async t=>{
 const f=await fixture(t,390),p=f.p,date='2026-11-30',next='2026-12-01',month='2026-11';
 const read=()=>f.api('GET',null,'settings=operations&month='+month);
 await f.post({...schedule(date),startAt:date+'T14:00:00.000Z',endAt:next+'T03:00:00.000Z',breakMinutes:0});
 const state=await read();
 await f.post({action:'absence.save',date,month,userId:'staff',revision:state.revision,scheduleRevision:1,kind:'absent',payTreatment:'unpaid',reason:'처음 결근 확인'});
 const closing=await read();
 await f.post({action:'month.close',month,revision:closing.revision,token:closing.token,reason:'가상 월 마감'});
 await f.post({...record(next),inAt:date+'T23:00:00.000Z',outAt:next+'T01:00:00.000Z',breakMinutes:0});
 await p.locator('[data-month]').fill(month);
 await p.locator('[data-month]').dispatchEvent('change');
 await p.locator('[data-day="'+date+'"]').click();
 await p.locator('[data-day-details]').getByText('미출근 재확인 필요',{exact:true}).waitFor();
 await p.locator('.att-work-inbox:not([open]) summary').click();
 await p.locator('.att-work-inbox [data-issue]').filter({hasText:'열기'}).first().click();
 const dialog=p.locator('dialog');
 await dialog.getByRole('heading',{name:'미출근 재확인'}).waitFor();
 assert.match(await dialog.innerText(),/2026-11-30[\s\S]*2026-12-01/);
 assert.equal(await dialog.locator('[data-open-absence]').count(),0);
 await dialog.getByRole('button',{name:next+' 출퇴근 보기'}).click();
 await p.locator('[data-day-details]').getByText(/2026-12-01 · 근태 상세/).waitFor();
 assert.match(await p.locator('[data-day-details]').innerText(),/출근 08:00/);
 assert.equal((await read()).snapshot.absences[0].payTreatment,'unpaid');
});

for(const width of [390,1440])test('annual settlement preserves reviewed days and compares new retroactive approvals '+width,async t=>{
 const f=await fixture(t,width),p=f.p,base={userId:'staff',year:'2026',from:'2026-01-01',to:'2026-11-30',base:5,carry:0,adjustment:0};
 const read=()=>f.api('GET',null,'settings=allowance&year=2026&userId=staff');
 const submitLeave=date=>f.post({action:'leave.submit',userId:'staff',type:'annual',part:'full',days:[{date,scheduleRevision:1}],reason:'가상 소급 연차'});
 await f.post({action:'allowance.save',revision:0,accounts:[{...base,reason:'가상 연차 부여'}]});
 for(const date of ['2026-11-26','2026-11-27'])await f.post(schedule(date));
 await allowanceOpen(p);
 const dialog=p.locator('dialog'),save=dialog.locator('[type=submit]');
 await dialog.locator('[data-allowance-edit]').click();
 await dialog.locator('[name=disposition]').selectOption('pay');
 await dialog.locator('[name=dispositionDate]').fill('2026-12-05');
 await dialog.locator('[name=grantReason]').fill('가상 미사용 연차 지급');
 assert.match(await dialog.locator('[data-allowance-settlement-preview]').innerText(),/잔여 5일/);
 await save.click();
 await allowanceListReady(p);
 await dialog.locator('[data-allowance-settlement-status]').filter({hasText:'지급 당시 5일 / 현재 잔여 5일'}).waitFor();
 await submitLeave('2026-11-27');
 await dialog.locator('[data-allowance-refresh]').click();
 await dialog.locator('[data-allowance-settlement-review]').click();
 assert.match(await dialog.locator('[data-allowance-settlement-compare]').innerText(),/지급 당시 5일 \/ 현재 잔여 4일/);
 await dialog.locator('[name=grantReason]').fill('승인 이후 잔여 차이와 지급 장부 대조');
 await submitLeave('2026-11-26');
 await save.click();
 const conflict=dialog.locator('[data-conflict]');
 await conflict.getByText(/지급 당시 5일 \/ 현재 잔여 3일/).waitFor();
 await conflict.getByRole('button',{name:'최신 일수로 비교'}).click();
 assert.equal(await dialog.locator('[name=grantReason]').inputValue(),'승인 이후 잔여 차이와 지급 장부 대조');
 assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
 await save.click();
 await allowanceListReady(p);
 await dialog.locator('[data-allowance-settlement-status]').filter({hasText:'차이 확인 완료'}).waitFor();
 const current=(await read()).accounts[0];
 assert.equal(current.disposition.days,5);assert.equal(current.remaining,3);
 assert.equal(current.history.at(-1).after.dispositionReview.remaining,3);
 assert.equal((await f.api('GET',null,'month=2026-11')).leaves.filter(x=>x.status==='approved').length,2);
});

test('legacy settlement asks for the verified historical days and keeps the previous payout date',async t=>{
 const f=await fixture(t,390),p=f.p,base={userId:'staff',year:'2026',from:'2026-01-01',to:'2026-11-30',base:5,carry:0,adjustment:0};
 await f.post({action:'allowance.save',revision:0,accounts:[{...base,reason:'가상 연차 부여'}]});
 const store=await f.c.attendanceAllowanceStore(f.env,f.owner);
 store.body.accounts[0].disposition={choice:'carry',date:'2026-12-05'};
 f.sqlite.prepare('UPDATE care_calc_presets SET body_cipher=? WHERE id=?').run('enc:'+JSON.stringify(store.body),store.id);
 await allowanceOpen(p);
 const dialog=p.locator('dialog');
 await dialog.getByText('기존 이월 당시 일수 미기록',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'당시 일수 확인'}).click();
 await dialog.locator('[name=grantReason]').fill('가상 원본 대조');
 assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
 await dialog.locator('[name=settledDays]').fill('4.5');
 await dialog.locator('[type=submit]').click();
 await allowanceListReady(p);
 await dialog.getByText(/이월 당시 4.5일 \/ 현재 잔여 5일/).waitFor();
 const a=(await f.api('GET',null,'settings=allowance&year=2026&userId=staff')).accounts[0];
 assert.equal(a.disposition.date,'2026-12-05');assert.equal(a.disposition.days,4.5);assert.equal(a.disposition.daysSource,'verified');
});

for(const width of [390,1440])test('workday reassignment compares both dates and preserves times and a closed snapshot '+width,async t=>{
 const f=await fixture(t,width),p=f.p,source='2026-12-01',target='2026-11-30',nov='2026-11';
 const inAt=target+'T16:00:00.000Z',outAt=target+'T21:00:00.000Z';
 const operations=()=>f.api('GET',null,'settings=operations&month='+nov);
 await f.post({...record(source),inAt,outAt,breakMinutes:0});
 await f.post({...schedule(target),startAt:target+'T12:00:00.000Z',endAt:outAt,breakMinutes:0});
 const closing=await operations();
 await f.post({action:'month.close',month:nov,revision:closing.revision,token:closing.token,ackIssues:true,reason:'가상 마감'});
 const snapshot=(await operations()).snapshot;
 await refreshDay(p,source);
 await p.locator('[data-reassign]').click();
 const dialog=p.locator('dialog'),save=dialog.getByRole('button',{name:'근무일 정정 저장'});
 await dialog.locator('[data-reassign-comparison]').getByText(/마감된 달의 마감을 먼저 해제/).waitFor();
 await dialog.locator('[name=reassignReason]').fill('야간 근무일 확인 후 정정');
 assert.equal(await save.isDisabled(),true);
 assert.match(await dialog.locator('[data-reassign-summary]').innerText(),/출근 2026-12-01 01:00.*퇴근 2026-12-01 06:00/);
 assert.match(await dialog.locator('[data-reassign-comparison]').innerText(),/2026-12-01[\s\S]*2026-11-30/);
 await f.post({action:'month.reopen',month:nov,revision:(await operations()).revision,reason:'가상 마감 재개'});
 await dialog.locator('[data-reassign-retry]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog [type=submit]').disabled);
 assert.equal(await dialog.locator('[name=reassignReason]').inputValue(),'야간 근무일 확인 후 정정');
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await save.click();
 await p.locator('[data-day-details]').getByText(/2026-11-30 · 근태 상세/).waitFor();
 const row=(await f.api('GET',null,'month='+nov)).items[0];
 assert.equal(row.work_date,target);assert.equal(row.in_at,inAt);assert.equal(row.out_at,outAt);
 assert.deepEqual((await operations()).snapshot,snapshot);
 await p.locator('[data-history]').click();
 await dialog.getByText('근무일 정정',{exact:true}).waitFor();
 assert.match(await dialog.innerText(),/연결 근무일 2026-12-01[\s\S]*연결 근무일 2026-11-30/);
});
for(const width of [390,1440])test('void preflight opens pending correction review and keeps any reason on return '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(record(date));
 const request=()=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({action:'request.submit',requestKey:crypto.randomUUID(),date,revision:1,inAt:date+'T00:00:00.000Z',outAt:date+'T11:00:00.000Z',breakMinutes:60,reason:'가상 정정 요청'})}),f.env,f.staff);
 if(width===390)await request();
 await refreshDay(p,date);
 const initial=(await f.api()).items[0],d=p.locator('dialog.att-dialog'),reason=d.locator('[name=attendanceReason]');
 await p.locator('[data-day-details] [data-att-void]').click();
 if(width===1440){
  await reason.fill('작성 중 가상 무효 사유');
  await request();
  await d.getByRole('button',{name:'기록 무효 처리',exact:true}).click();
 }
 const review=d.getByRole('button',{name:'정정 요청 검토 열기',exact:true});
 await review.waitFor();
 assert.equal(await d.locator('[type=submit]').isVisible(),false);
 assert.equal(await reason.isVisible(),width===1440);
 assert.equal(await reason.inputValue(),width===1440?'작성 중 가상 무효 사유':'');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),width===1440?1:0);
 await review.click();
 await d.getByText('사유: 가상 정정 요청',{exact:true}).waitFor();
 assert.equal((await f.api()).requests[0].status,'pending');
 if(width===390){
  await d.locator('[name=decision]').selectOption('reject');
  await d.locator('[name=reason]').fill('가상 정정 반려 사유');
  await d.getByRole('button',{name:'반려 확정',exact:true}).click();
 }else await d.getByRole('button',{name:'정정 반영',exact:true}).click();
 await reason.waitFor({state:'visible'});
 assert.equal(await reason.inputValue(),width===1440?'작성 중 가상 무효 사유':'');
 assert.equal(await d.locator('[type=submit]').isEnabled(),width===1440);
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),date);
 const after=await f.api();
 assert.equal(after.items[0].revision,initial.revision+(width===1440?1:0));
 assert.equal(after.requests[0].status,width===1440?'approved':'rejected');
 if(width===1440){
  const compare=d.locator('[data-conflict]');
  await compare.getByRole('columnheader',{name:'이전 출퇴근 기록',exact:true}).waitFor();
  assert.match(await compare.innerText(),/19:00[\s\S]+20:00/);
 }
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),width===1440?2:1);
});

for(const width of [390,1440])test('attendance void and restore show audit and preserve punches '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await f.post(record());
 await refreshDay(p);
 const active=(await f.api()).items[0];
 await p.locator('[data-att-void]').click();
 const dialog=p.locator('dialog'),reason=dialog.locator('[name=attendanceReason]'),save=dialog.locator('[type=submit]');
 assert.equal(await save.isDisabled(),true);
 await reason.fill('가상 오등록 정정');
 await p.evaluate(()=>failPost=true);
 await save.click();
 await dialog.getByText('시험 연결 실패',{exact:true}).waitFor();
 assert.equal(await reason.inputValue(),'가상 오등록 정정');
 assert.equal((await f.api()).items.length,1);
 await save.click();
 await p.locator('[data-voided-attendance]').getByText('사유 · 가상 오등록 정정').waitFor();
 assert.equal((await f.api()).items.length,0);
 await p.locator('[data-att-restore]').click();
 assert.equal(await save.isDisabled(),true);
 await reason.fill('가상 원본 확인');
 await save.click();
 await p.locator('[data-att-void]').waitFor();
 const restored=(await f.api()).items[0];
 assert.deepEqual([restored.in_at,restored.out_at,restored.break_minutes],[active.in_at,active.out_at,active.break_minutes]);
 await p.locator('[data-history]').click();
 await dialog.getByText('기록 복원',{exact:true}).waitFor();
 assert.match(await dialog.innerText(),/가상 오등록 정정/);
 assert.match(await dialog.innerText(),/가상 원본 확인/);
});

test('employee can open new void and restore alerts on the recorded date',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p,entry=record();
 f.setClock('2026-12-11T04:00:00.000Z');
 const write=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 await write(entry);
 const r=(await f.api()).items[0];
 await write({action:'record.void',id:r.id,revision:r.revision,reason:'가상 처리 사유'});
 const archived=(await f.api()).voided[0];
 await p.addScriptTag({url:url+'/clinic-attendance-notices.js'});
 await p.evaluate(()=>{
  const box=document.createElement('div');box.id='test-attendance-notices';document.body.append(box);
  window.notices=ClinicAttendanceNotices.mount({identity:()=>identity,request:(q,o)=>adapter.request(q,o),
   onChange:()=>notices.render(box),navigate:date=>view.open(date,undefined,{attendanceNotice:true})});
  return notices.refresh();
 });
 const voided=p.locator('[data-att-notice]').filter({hasText:'출퇴근 기록이 무효 처리되었습니다'});
 await voided.waitFor();
 assert.doesNotMatch(await voided.innerText(),/가상 처리 사유/);
 await voided.click();
 await p.locator('[data-voided-attendance]').getByText('사유 · 가상 처리 사유').waitFor();
 await voided.getByText('확인함 · 출퇴근 기록이 무효 처리되었습니다').waitFor();
 await write({action:'record.restore',id:archived.id,reason:'가상 복원 사유'});
 await p.evaluate(()=>notices.refresh());
 const restored=p.locator('[data-att-notice]').filter({hasText:'출퇴근 기록이 복원되었습니다'});
 await restored.click();
 await restored.getByText('확인함 · 출퇴근 기록이 복원되었습니다').waitFor();
 assert.equal(await p.locator('[data-voided-attendance]').count(),0);
 assert.match(await p.locator('[data-day-details]').innerText(),/출근 09:00/);
 await p.evaluate(()=>notices.destroy());
});

for(const width of [390,1440])test('prior-month inbox opens the review or correction dialog for each pending item '+width,async t=>{
 const f=await fixture(t,width),p=f.p,nov='2026-11',dec='2026-12',openDate=nov+'-27',requestDate='2026-10-29',leaveDate=nov+'-30';
 const staffPost=b=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...b})}),f.env,f.staff);
 await f.post({...record(openDate),outAt:'',breakMinutes:0});
 await staffPost({...record(requestDate),action:'request.submit'});
 await f.post(schedule(leaveDate));
 await staffPost({action:'leave.submit',type:'annual',part:'full',days:[{date:leaveDate,scheduleRevision:1}],reason:'가상 휴가 승인 대기'});
 const month=p.locator('[data-month]'),panel=p.locator('[data-prior-issues]');
 await p.locator('[data-refresh]').click();
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-roster-filter]').selectOption('work');
 await panel.locator('summary').click();
 await panel.locator('summary').filter({hasText:'이전 달 미처리 근태 업무 · 3건'}).waitFor();
 assert.deepEqual(await panel.getByRole('heading').allTextContents(),['2026-11 · 2건','2026-10 · 1건']);
 const openTask=label=>panel.getByRole('button',{name:new RegExp(label+' 열기')}).click();
 await p.evaluate(()=>{
  const request=adapter.request;
  window.priorIssueFailure='/attendance?month=2026-10&userId=staff';
  adapter.request=(path,options)=>{
   if(path===window.priorIssueFailure){window.priorIssueFailure='';throw Error('가상 이전 업무 조회 실패');}
   return request(path,options);
  };
 });
 await openTask('정정 요청 검토');
 await p.locator('.att-status').filter({hasText:'가상 이전 업무 조회 실패'}).waitFor();
 const dialog=p.locator('dialog');
 assert.equal(await dialog.count(),0);
 await p.locator('[data-month-retry]').click();
 await dialog.getByRole('heading',{name:'정정 요청 검토',exact:true}).waitFor();
 assert.match(await dialog.innerText(),new RegExp(requestDate));
 assert.equal(await month.inputValue(),'2026-10');
 await dialog.locator('[data-close]').click();
 const back=p.getByRole('button',{name:'미처리 근태 업무로 돌아가기'});
 await back.click();
 await panel.locator('summary').waitFor();
 assert.equal(await month.inputValue(),dec);
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-roster-filter]').inputValue(),'work');
 assert.equal(await panel.evaluate(el=>el.open),true);
 await openTask('휴가 승인 대기');
 await dialog.getByRole('heading',{name:'휴가 상세·처리',exact:true}).waitFor();
 await dialog.locator('[name=leaveAction] option[value="leave.approve"]').waitFor({state:'attached'});
 await dialog.locator('[data-close]').click();
 await back.click();
 await openTask('퇴근 기록 확인');
 await p.locator('[data-day-details] h4').filter({hasText:openDate}).waitFor();
 assert.equal(await month.inputValue(),nov);
 assert.match(await p.locator('[data-day-details]').innerText(),/퇴근 기록 확인 필요/);
 await dialog.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 assert.equal(await dialog.locator('[name=inAt]').inputValue(),openDate+'T09:00');
 assert.equal(await dialog.locator('[name=outAt]').inputValue(),'');
 assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
 assert.equal((await f.api('GET',null,'month='+nov)).items.find(row=>row.work_date===openDate).out_at,'');
 await dialog.locator('[data-close]').click();
 await back.click();
 await panel.locator('summary').waitFor();
 assert.equal(await month.inputValue(),dec);
 assert.equal(await panel.evaluate(el=>el.open),true);
 const writes=await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length);
 await p.evaluate(()=>{window.priorIssueFailure='/attendance?month=2026-11&userId=staff';});
 await openTask('퇴근 기록 확인');
 await p.locator('.att-status').filter({hasText:'가상 이전 업무 조회 실패'}).waitFor();
 await f.post({...record(openDate),revision:1});
 await p.locator('[data-month-retry]').click();
 await p.locator('.att-status').filter({hasText:'퇴근 기록 · '+openDate+' 19:00'}).waitFor();
 assert.equal(await dialog.count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),writes);
});

for(const [width,role] of [[1440,'owner'],[390,'staff']])test('stale editor keeps its draft and compares a replaced attendance record '+role,async t=>{
 const f=await fixture(t,width,role),p=f.p,seed=record();
 const write=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 await write(seed);await refreshDay(p);
 const first=(await f.api()).items[0];
 await p.locator('[data-edit="staff"]').click();
 const d=p.locator('dialog'),note=d.locator('[name=note]'),reason=d.locator('[name=reason]');
 await note.fill('가상 입력 보존');
 await reason.fill('가상 사유 보존');
 await write({action:'record.void',id:first.id,revision:first.revision,reason:'가상 무효'});
 await write({...seed,recordId:null,inAt:'2026-12-07T01:00:00.000Z',note:'가상 새 기록'});
 await d.locator('[type=submit]').click();
 await d.getByRole('heading',{name:'최신 기록과 작성 내용 비교'}).waitFor();
 assert.equal(await note.inputValue(),'가상 입력 보존');
 assert.equal(await reason.inputValue(),'가상 사유 보존');
 assert.match(await d.locator('[data-conflict]').innerText(),/가상 새 기록/);
 const replacement=(await f.api()).items[0];
 assert.notEqual(replacement.id,first.id);
 await d.locator('[data-choice=inAt]').selectOption('latest');
 await d.locator('[data-choice=note]').selectOption('draft');
 await d.locator('[data-rebase]').click();
 await d.waitFor({state:'hidden'});
 const result=await f.api();
 if(role==='owner'){
  assert.equal(result.items[0].id,replacement.id);
  assert.equal(result.items[0].in_at,replacement.in_at);
  assert.equal(result.items[0].note,'가상 입력 보존');
 }else{
  assert.equal(result.items[0].note,'가상 새 기록');
  assert.equal(result.requests[0].status,'pending');
  assert.equal(result.requests[0].reason,'가상 사유 보존');
  assert.equal(result.requests[0].proposal.inAt,replacement.in_at);
 }
});
test('approval refresh compares the current record without losing a reason already drafted',async t=>{
 const f=await fixture(t),p=f.p,seed=record();
 await f.post(seed);
 const r=(await f.api()).items[0];
 await f.post({...seed,action:'request.submit',recordId:r.id,revision:r.revision,reason:'가상 원래 요청'});
 await refreshDay(p);
 await p.locator('[data-request]').click();
 const d=p.locator('dialog'),decision=d.locator('[name=decision]'),reason=d.locator('[name=reason]');
 await decision.selectOption('reject');await reason.fill('가상 반려 입력');await decision.selectOption('approve');
 f.sqlite.prepare('UPDATE care_staff_attendance SET id=?,in_at=? WHERE id=?').run('synthetic-new-id','2026-12-07T01:00:00.000Z',r.id);
 await d.locator('[type=submit]').click();
 await d.locator('[data-conflict]').getByText(/출퇴근 기록이 변경되어/).waitFor();
 assert.equal(await reason.inputValue(),'가상 반려 입력');
 assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 assert.match(await d.locator('[data-request-comparison]').innerText(),/10:00/);
 assert.equal((await f.api()).requests[0].status,'pending');
 assert.equal((await f.api()).items[0].id,'synthetic-new-id');
 await decision.selectOption('reject');
 assert.equal(await reason.inputValue(),'가상 반려 입력');
});

for(const width of [390,1440])test('segmented attendance merges a note change with an independent time correction '+width,async t=>{
 const f=await fixture(t,width),p=f.p,seed=record(),inAt='2026-12-07T00:30:14.000Z';
 await f.post(seed);await refreshDay(p);
 await p.locator('[data-segment-edit="staff"]').click();
 const d=p.locator('dialog');
 await d.locator('[name=note]').fill('가상 근무 구간 메모');
 await d.locator('[name=reason]').fill('가상 메모 보완');
 await f.post({...seed,revision:1,inAt});
 await d.locator('[type=submit]').click();
 await d.waitFor({state:'detached'});
 const result=(await f.api()).items[0];
 assert.equal(result.note,'가상 근무 구간 메모');
 assert.equal(result.in_at,inAt);
 assert.equal(result.out_at,seed.outAt);
});
test('stale segmented attendance keeps the draft and can continue after comparing the latest record',async t=>{
 const f=await fixture(t),p=f.p,seed=record();
 await f.post(seed);await refreshDay(p);
 const first=(await f.api()).items[0];
 await p.locator('[data-segment-edit="staff"]').click();
 const d=p.locator('dialog');
 await d.locator('[name=note]').fill('가상 근무 구간 메모');
 await d.locator('[name=reason]').fill('가상 정정 사유 유지');
 await f.post({action:'record.void',id:first.id,revision:first.revision,reason:'가상 무효'});
 await f.post({...seed,recordId:null,inAt:'2026-12-07T01:00:00.000Z',note:'가상 새 기록'});
 await d.locator('[type=submit]').click();
 const compare=d.locator('[data-conflict]');
 await compare.locator('[data-segment-rebase]').waitFor();
 assert.match(await compare.innerText(),/가상 새 기록/);
 assert.equal(await d.locator('[name=note]').inputValue(),'가상 근무 구간 메모');
 assert.equal(await d.locator('[name=reason]').inputValue(),'가상 정정 사유 유지');
 assert.equal((await f.api()).items[0].note,'가상 새 기록');
 await compare.locator('[data-choice=note]').selectOption('draft');
 await compare.locator('[data-choice="segment:first"]').selectOption('latest');
 await compare.locator('[data-segment-rebase]').click();
 await d.waitFor({state:'hidden'});
 assert.equal((await f.api()).items[0].note,'가상 근무 구간 메모');
});

for(const width of [390,1440])test('inbox provides one action for an active correction or leave request '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07',leaveDate='2026-12-10';
 const submit=b=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...b})}),f.env,f.staff);
 assert.equal((await submit({...record(date),action:'request.submit'})).ok,true);
 await f.post(schedule(leaveDate));
 assert.equal((await submit({action:'leave.submit',type:'annual',part:'full',days:[{date:leaveDate,scheduleRevision:1}],reason:'가상 휴가'})).ok,true);
 await p.locator('[data-refresh]').click();
 const inbox=p.locator('.att-work-inbox').first();
 await inbox.locator('summary').click();
 const writes=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);
 for(const [label,action,title] of [['출퇴근 정정 요청','정정 요청 검토','정정 요청 검토'],['휴가 승인 대기','휴가 승인 검토','휴가 상세·처리']]){
  const row=inbox.locator('.att-issue-list > div').filter({hasText:label});
  assert.equal(await row.getByRole('button').count(),1);
  await row.getByRole('button',{name:action,exact:true}).click();
  const dialog=p.locator('dialog');
  await dialog.getByRole('heading',{name:title,exact:true}).waitFor();
  await dialog.locator('[data-close]').click();
 }
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),writes);
});

 for(const width of [390,1440]) test('correction review prioritizes changed fields and labels the selected decision '+width,async t=>{
  const f=await fixture(t,width),p=f.p,date='2026-12-07',original=record(date);
  await f.post(original);
  const res=await f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({...original,requestKey:crypto.randomUUID(),action:'request.submit',revision:1,outAt:date+'T11:00:00.000Z',reason:'퇴근 시각 한 항목 정정'})}),f.env,f.staff);
  assert.ok(res.ok);
  await refreshDay(p,date);
  const q=(await f.api()).requests[0];
  await p.locator('[data-request="'+q.id+'"]').click();
  const dialog=p.locator('dialog'),compare=dialog.locator('[data-request-comparison]'),expanded=compare.locator('details'),decision=dialog.locator('[name=decision]');
  await compare.waitFor();
  assert.equal(await compare.locator('tbody tr:visible').count(),1);
  assert.match(await compare.locator('tbody tr.att-changed th').textContent(),/퇴근/);
  assert.equal(await expanded.evaluate(el=>el.open),false);
  await expanded.locator('summary').click();
  assert.equal(await compare.locator('tbody tr:visible').count(),5);
  await decision.selectOption('reject');
  const reject=dialog.getByRole('button',{name:'반려 확정'});
  assert.ok(await reject.isDisabled());
  await dialog.getByLabel('반려 사유').fill('작성한 반려 사유');
  assert.ok(await reject.isEnabled());
  await decision.selectOption('approve');
  const approve=dialog.getByRole('button',{name:'정정 반영'});
  assert.equal((await f.api()).requests[0].status,'pending');
  await approve.click();
  await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
  const request=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body)).find(x=>x.action==='request.approve'));
  assert.equal(request.id,q.id);
  assert.equal(request.recordRevision,1);
  assert.equal(request.reason,undefined);
  const adjusted=(await f.api()).items[0];
  assert.equal(adjusted.out_at,date+'T11:00:00.000Z');
  assert.equal(adjusted.in_at,original.inAt);
 });

 for(const [width,role] of [[390,'staff'],[1440,'owner']])test('leave range keeps excluded dates and marks added and changed days '+width,async t=>{
  const f=await fixture(t,width,role),p=f.p,first='2026-12-07',excluded='2026-12-08',changed='2026-12-09',added='2026-12-10';
  const ownerSave=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({...body,requestKey:crypto.randomUUID()})}),f.env,f.owner);
  for(const date of [first,excluded,changed,added])await ownerSave(schedule(date));
  await refreshDay(p,first);
  await p.locator('[data-leave-new]').click();
  const d=p.locator('dialog'),check=date=>d.locator('[data-leave-day="'+date+'"]'),label=date=>check(date).locator('..');
  if(role==='owner')await d.locator('[name=employee]').selectOption('staff');
  const setEnd=async date=>{
   const end=d.locator('[name=to]');await end.fill(date);await end.dispatchEvent('change');
   await check(date).waitFor();
  };
  await setEnd(changed);
  await check(excluded).uncheck();
  await d.locator('[name=leaveReason]').fill('유지할 가상 휴가 사유');
  await ownerSave({...schedule(changed),revision:1,breakMinutes:30});
  const before=scheduleRows(f);
  await setEnd(added);
  assert.equal(await check(first).isChecked(),true);
  assert.equal(await check(excluded).isChecked(),false);
  assert.equal(await check(changed).isChecked(),false);
  assert.equal(await label(changed).locator('[data-leave-date-change=changed]').innerText(),'근무표 변경');
  assert.equal(await check(added).isChecked(),true);
  assert.equal(await label(added).locator('[data-leave-date-change=added]').innerText(),'기간에 추가');
  await check(added).uncheck();
  await setEnd(first);
  await setEnd(added);
  assert.equal(await check(excluded).isChecked(),false);
  assert.equal(await check(changed).isChecked(),false);
  assert.equal(await check(added).isChecked(),false);
  assert.equal(await d.locator('[name=leaveReason]').inputValue(),'유지할 가상 휴가 사유');
  assert.deepEqual(scheduleRows(f),before);
  assert.equal((await f.api()).leaves.length,0);
  await d.locator('[type=submit]').click();
  await d.waitFor({state:'detached'});
  const r=await f.api();
  assert.deepEqual(Array.from(r.leaves,x=>[x.date,x.status]),[[first,role==='staff'?'pending':'approved']]);
  assert.deepEqual(scheduleRows(f).filter(x=>x.work_date!==first),before.filter(x=>x.work_date!==first));
  if(role==='staff')assert.deepEqual(scheduleRows(f),before);
 });

 for(const width of [390,1440])test('leave preview after a failed read preserves exclusions and requires reselection only for changed plans '+width,async t=>{
  const f=await fixture(t,width),p=f.p,unchanged='2026-12-10',changed='2026-12-11',excluded='2026-12-12';
  for(const date of [unchanged,changed,excluded])await f.post(schedule(date));
  await refreshDay(p,unchanged);
  await p.locator('[data-leave-new]').click();
  const d=p.locator('dialog'),check=date=>d.locator('[data-leave-day="'+date+'"]');
  await d.locator('[name=employee]').selectOption('staff');
  await d.locator('[name=to]').fill(excluded);
  await d.locator('[name=to]').dispatchEvent('change');
  await check(excluded).uncheck();
  await d.locator('[name=leaveReason]').fill('가상 휴가 사유');
  await p.evaluate(()=>{
   const original=adapter.request;
   let failures=2;
   adapter.request=(path,o)=>{
    if(failures&&path.includes('leavePreview=1')){failures--;return Promise.reject(Error('가상 근무표 조회 실패'));}
    return original(path,o);
   };
  });
  for(let i=0;i<2;i++){
   await d.locator('[data-leave-refresh]').click();
   await d.locator('[data-leave-load-error]').filter({hasText:'가상 근무표 조회 실패'}).waitFor();
   assert.equal(await d.locator('[type=submit]').isDisabled(),true);
  }
  await f.post({...schedule(changed),revision:1,breakMinutes:30});
  await d.locator('[data-leave-refresh]').click();
  await d.locator('[data-leave-load-error]').filter({hasText:'변경된 날짜는 다시 선택해주세요.'}).waitFor();
  assert.equal(await check(unchanged).isChecked(),true);
  assert.equal(await check(changed).isChecked(),false);
  assert.equal(await check(excluded).isChecked(),false);
  assert.equal(await d.locator('[name=leaveReason]').inputValue(),'가상 휴가 사유');
  assert.equal((await f.api()).leaves.length,0);
 });

 for(const [width,role] of [[390,'staff'],[1440,'owner']])test('leave half day restores unchanged selections after editing times and refreshing '+width,async t=>{
  const f=await fixture(t,width,role),p=f.p,unchanged='2026-12-10',changed='2026-12-11',excluded='2026-12-12';
  const savePlan=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({...body,requestKey:crypto.randomUUID()})}),f.env,f.owner);
  for(const date of [unchanged,changed,excluded])await savePlan(schedule(date));
  await refreshDay(p,unchanged);
  await p.locator('[data-leave-new]').click();
  const d=p.locator('dialog'),check=date=>d.locator('[data-leave-day="'+date+'"]'),save=d.locator('[type=submit]');
  if(role==='owner')await d.locator('[name=employee]').selectOption('staff');
  await d.locator('[name=to]').fill(excluded);
  await d.locator('[name=to]').dispatchEvent('change');
  await check(excluded).uncheck();
  await d.locator('[name=leaveKind]').selectOption('am');
  assert.equal(await check(unchanged).isDisabled(),true);
  assert.equal(await save.isDisabled(),true);
  const start=d.locator('[name=remainStart]');
  await start.fill('14:00');
  assert.equal(await check(unchanged).isChecked(),true);
  assert.equal(await check(changed).isChecked(),true);
  assert.equal(await check(excluded).isChecked(),false);
  await start.fill('');
  assert.equal(await save.isDisabled(),true);
  await savePlan({...schedule(changed),revision:1,breakMinutes:30});
  await d.locator('[data-leave-refresh]').click();
  await d.getByText(/변경된 날짜는 다시 선택해주세요/).waitFor();
  await start.fill('14:00');
  assert.equal(await check(unchanged).isChecked(),true);
  assert.equal(await check(changed).isChecked(),false);
  assert.equal(await check(excluded).isChecked(),false);
  assert.equal(await save.isEnabled(),true);
  const originalPlans=(await f.api()).plans.filter(plan=>plan.work_date!==unchanged);
  await save.click();
  await d.waitFor({state:'detached'});
  const r=await f.api();
  assert.deepEqual(Array.from(r.leaves,x=>[x.date,x.status]),[[unchanged,role==='staff'?'pending':'approved']]);
  assert.deepEqual(r.plans.filter(plan=>plan.work_date!==unchanged),originalPlans);
  assert.equal(r.items.length,0);
 });

 for(const width of [390,1440])test('allowance query year alone closes freely and an edited grant only confirms explicit discard '+width,async t=>{
  const f=await fixture(t,width),p=f.p;
  await allowanceOpen(p);
  const d=p.locator('.att-allowance-dialog'),prompt=p.getByText('작성한 내용을 닫을까요?',{exact:true});
  await p.evaluate(()=>{
   const original=adapter.request;
   adapter.request=(path,o)=>path.includes('settings=allowance&year=2025')?Promise.reject(Error('가상 연차 조회 오류')):original(path,o);
  });
  const year=d.locator('[name=allowanceYear]');
  await year.fill('2025');await year.dispatchEvent('change');
  await d.locator('[data-allowance-state]').filter({hasText:'가상 연차 조회 오류'}).waitFor();
  await d.locator('[data-close]').click();
  await d.waitFor({state:'detached'});
  assert.equal(await prompt.count(),0);
  await allowanceOpen(p);
  await d.locator('[data-allowance-new]').click();
  await d.locator('[name=grantReason]').fill('작성 중인 가상 사유');
  await d.locator('[data-close]').click();
  await d.waitFor({state:'detached'});
  assert.equal(await prompt.count(),0);
  await allowanceOpen(p);
  await d.locator('[data-allowance-new]').click();
  await d.locator('[data-allowance-discard]').waitFor();
  assert.equal(await d.locator('[name=grantReason]').inputValue(),'작성 중인 가상 사유');
  await d.locator('[data-allowance-discard]').click();
  const discard=p.locator('dialog.cs-action-dialog');
  await discard.getByText('이 연차 부여·조정의 작성 내용을 버릴까요?',{exact:true}).waitFor();
  await discard.getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 });

 for(const width of [390,1440])test('long leave concurrent edits compare fields and save only after explicit selection '+width,async t=>{
  const f=await fixture(t,width),p=f.p,month='2026-12';
  const ops=()=>f.api('GET',null,'settings=operations&month='+month);
  const base={userId:'staff',from:'2026-12-10',returnOn:'2027-03-01',category:'parental',paid:'review'};
  const write=async period=>f.post({action:'leave.period.save',revision:(await ops()).profileRevision,period,reason:'가상 관리자 등록'});
  await write(base);
  await refreshDay(p,'2026-12-10');
  await p.locator('[data-long-leave]').click();
  const d=p.locator('dialog'),reason=d.locator('[name=periodReason]'),returnField=d.locator('[name=periodReturn]');
  const save=d.locator('[type=submit]'),conflict=d.locator('[data-conflict]');
  await d.locator('[name=periodUser]').selectOption('staff');
  await d.locator('[data-period-edit]').click();
  await returnField.fill('2027-03-15');
  await reason.fill('작성 중인 복귀일 변경 사유');
  const existing=(await ops()).staffLeavePeriods.find(row=>row.userId==='staff');
  await write({...base,id:existing.id,returnOn:'2027-04-01',paid:'unpaid'});
  await save.click();
  await conflict.getByText('2027-04-01',{exact:true}).waitFor();
  assert.equal(await returnField.inputValue(),'2027-03-15');
  assert.equal(await reason.inputValue(),'작성 중인 복귀일 변경 사유');
  assert.equal(await save.isDisabled(),true);
  const apply=conflict.getByRole('button',{name:'선택 반영'});
  assert.equal(await apply.isDisabled(),true);
  await conflict.getByLabel('복귀 예정일').selectOption(width===390?'mine':'latest');
  await apply.click();
  assert.equal(await reason.inputValue(),'작성 중인 복귀일 변경 사유');
  assert.equal(await returnField.inputValue(),width===390?'2027-03-15':'2027-04-01');
  assert.equal(await d.locator('[name=periodPay]').inputValue(),'unpaid');
  assert.equal((await ops()).staffLeavePeriods.find(row=>row.id===existing.id).returnOn,'2027-04-01');
  if(width===1440)await returnField.fill('2027-04-15');
  await save.click();
  await p.waitForFunction(()=>!document.querySelector('dialog')&&!document.querySelector('[data-refresh]').disabled);
  const final=(await ops()).staffLeavePeriods.find(row=>row.id===existing.id);
  assert.equal(final.returnOn,width===390?'2027-03-15':'2027-04-15');
  assert.equal(final.paid,'unpaid');
 });

 test('long leave cancelled elsewhere cannot be recreated by the stale editor',async t=>{
  const f=await fixture(t,390),p=f.p,month='2026-12';
  const ops=()=>f.api('GET',null,'settings=operations&month='+month);
  const period={userId:'staff',from:'2026-12-10',returnOn:'2027-03-01',category:'parental',paid:'review'};
  const write=async item=>f.post({action:'leave.period.save',revision:(await ops()).profileRevision,period:item,reason:'가상 외부 변경'});
  await write(period);
  await refreshDay(p,'2026-12-10');
  await p.locator('[data-long-leave]').click();
  const d=p.locator('dialog');
  await d.locator('[name=periodUser]').selectOption('staff');
  await d.locator('[data-period-edit]').click();
  await d.locator('[name=periodReturn]').fill('2027-03-12');
  const reason=d.locator('[name=periodReason]');
  await reason.fill('작성 중인 사유');
  const existing=(await ops()).staffLeavePeriods.find(row=>row.userId==='staff');
  await write({...period,id:existing.id,cancel:true});
  await d.locator('[type=submit]').click();
  await d.locator('[data-period-status]').filter({hasText:'이미 취소되어 수정할 수 없습니다.'}).waitFor();
  assert.equal(await reason.inputValue(),'작성 중인 사유');
  assert.equal(await d.locator('[type=submit]').isDisabled(),true);
  assert.equal(await d.locator('[data-period-rebase]').count(),0);
  assert.equal((await ops()).staffLeavePeriods.length,0);
 });

 for(const [width,failRead,loseResponse] of [[390,false,true],[1440,true,true],[390,true,false]])test('clock recovery confirms the saved punch without sending another punch '+width+' response lost '+loseResponse,async t=>{
  const f=await fixture(t,width),p=f.p;
  await refreshDay(p,'2026-12-08');
  await p.evaluate(({failRead,loseResponse})=>{
   const original=adapter.request;let lost=false,readFailed=false;
   adapter.request=async(path,opts={})=>{
    if(lost&&failRead&&!readFailed&&path.includes('settings=clock')){
     readFailed=true;throw Error('가상 출근 상태 조회 실패');
    }
    const value=await original(path,opts);
    if(!lost&&opts.method==='POST'&&JSON.parse(opts.body).action==='clock.in'){lost=true;if(loseResponse)throw Error('가상 출근 응답 끊김');}
    return value;
   };
  },{failRead,loseResponse});
  await p.locator('[data-clock]').click();
  const status=p.locator('[data-clock-status]');
  if(failRead){
   await status.filter({hasText:loseResponse?'출근 상태를 확인하지 못했습니다.':'출근은 저장됐습니다.'}).waitFor();
   assert.equal(await p.locator('[data-clock]').isDisabled(),true);
   await p.getByRole('button',{name:'출근 상태 다시 확인'}).click();
  }
  await status.filter({hasText:'출근 기록이 저장된 것을 확인했습니다.'}).waitFor();
  await p.locator('[data-clock]').filter({hasText:'퇴근 기록'}).waitFor();
  assert.equal(await p.locator('[data-month-retry]').count(),0);
  assert.ok((await f.api()).open);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
 });
 test('clock recovery permits a deliberate retry when no punch was saved and keeps its request key',async t=>{
  const f=await fixture(t,390),p=f.p;
  await refreshDay(p,'2026-12-08');
  await p.evaluate(()=>{
   const original=adapter.request;
   window.clockAttemptKeys=[];
   adapter.request=async(path,opts={})=>{
    if(opts.method==='POST'){
     const payload=JSON.parse(opts.body);
     if(payload.action==='clock.in'){
      clockAttemptKeys.push(payload.requestKey);
      if(clockAttemptKeys.length===1)throw Error('가상 POST 전 연결 실패');
     }
    }
    return original(path,opts);
   };
  });
  await p.locator('[data-clock]').click();
  await p.locator('[data-clock-status]').filter({hasText:'다시 기록할 수 있습니다.'}).waitFor();
  assert.equal((await f.api()).open,null);
  assert.equal(await p.evaluate(()=>clockAttemptKeys.length),1);
  await p.locator('[data-clock]').click();
  await p.locator('[data-clock]').filter({hasText:'퇴근 기록'}).waitFor();
  const keys=await p.evaluate(()=>clockAttemptKeys);
  assert.equal(keys.length,2);
  assert.equal(keys[0],keys[1]);
  assert.ok((await f.api()).open);
 });

 for(const width of [390,1440])test('own attendance returns to the prior day and filters without writing records '+width,async t=>{
  const f=await fixture(t,width),p=f.p,oldDay='2026-11-25';
  await f.post({...record('2026-12-07'),userId:'owner'});
  f.setClock('2026-12-07T12:00:00.000Z');
  const month=p.locator('[data-month]'),user=p.locator('[data-user]'),roster=p.locator('[data-roster-filter]');
  const ready=()=>p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
  const own=p.getByRole('button',{name:'내 기록 보기',exact:true});
  await p.locator('[data-refresh]').click();
  await ready();
  await own.waitFor();
  await month.fill('2026-11');await month.dispatchEvent('change');await ready();
  await user.selectOption('staff');await ready();
  await roster.selectOption('holiday');
  await p.locator('[data-day="'+oldDay+'"]').click();
  await own.click();await ready();
  assert.equal(await month.inputValue(),'2026-12');
  assert.equal(await user.inputValue(),'owner');
  assert.equal(await roster.inputValue(),'');
  assert.match(await p.locator('[data-day-details]').innerText(),/실제 휴게 60분/);
  await own.click();await ready();
  if(width===390)await p.evaluate(()=>{
   const prior=adapter.request;let failed=false;
   adapter.request=(path,o)=>{
    if(!failed&&path.includes('month=2026-11&userId=staff')){failed=true;throw Error('가상 이전 조회 실패');}
    return prior(path,o);
   };
  });
  const back=p.getByRole('button',{name:'이전 조회로 돌아가기',exact:true});
  await back.click();await ready();
  if(width===390){
   await p.locator('.att-status').filter({hasText:'가상 이전 조회 실패'}).waitFor();
   await back.click();await ready();
  }
  assert.equal(await month.inputValue(),'2026-11');
  assert.equal(await user.inputValue(),'staff');
  assert.equal(await roster.inputValue(),'holiday');
  assert.match(await p.locator('[data-day-details] h4').innerText(),new RegExp(oldDay));
  assert.equal(await back.count(),0);
  assert.equal(f.sqlite.prepare('SELECT count(*) n FROM care_staff_attendance').get().n,1);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 });

 for(const [width,failStatus] of [[390,false],[1440,true]])test('checkout recovery confirms saved time before the calendar without writing twice '+width,async t=>{
  const f=await fixture(t,width),p=f.p,workDate=failStatus?'2026-11-30':'2026-12-08';
  const start=workDate+(failStatus?'T12:00:00.000Z':'T00:00:00.000Z');
  const end=workDate+(failStatus?'T23:00:00.000Z':'T10:00:00.000Z');
  await f.post({...schedule(workDate),userId:'owner',startAt:start,endAt:end});
  f.setClock(start);
  await f.post({action:'clock.in'});
  f.setClock(end);
  await refreshDay(p,failStatus?'2026-12-01':workDate);
  await p.evaluate(failStatus=>{
   const original=adapter.request;let lost=false,failed=false;
   adapter.request=async(path,opts={})=>{
    if(lost&&failStatus&&!failed&&path.startsWith('/attendance?settings=checkout&')){failed=true;throw Error('가상 퇴근 조회 실패');}
    const value=await original(path,opts);
    if(!lost&&opts.method==='POST'&&JSON.parse(opts.body).action==='clock.out'){lost=true;throw Error('가상 퇴근 응답 끊김');}
    if(lost&&path==='/attendance?month=2026-12'&&!window.releaseCheckoutCalendar){
     await new Promise((resolve,reject)=>{
      window.releaseCheckoutCalendar=()=>failStatus?reject(Error('가상 달력 조회 실패')):resolve();
     });
    }
    return value;
   };
  },failStatus);
  await p.getByRole('button',{name:'퇴근 기록',exact:true}).click();
  const d=p.locator('dialog'),save=d.locator('[type=submit]'),rest=d.locator('[name=breakMinutes]');
  await rest.fill('25');await save.click();
  if(failStatus){
   await d.getByText(/퇴근 저장 여부를 확인하지 못했습니다/).waitFor();
   assert.equal(await rest.inputValue(),'25');
   assert.equal(await save.isDisabled(),true);
   await d.getByRole('button',{name:'퇴근 상태 다시 확인'}).click();
  }
  const notice=p.locator('[data-clock-status]').filter({hasText:'퇴근 기록이 저장된 것을 확인했습니다.'});
  try{
   await p.waitForFunction(()=>!!window.releaseCheckoutCalendar);
   await notice.waitFor();
   assert.equal(await d.count(),0);
   assert.equal(await p.locator('[data-refresh]').isDisabled(),true);
   await p.waitForFunction(()=>!document.querySelector('[data-clock]').disabled);
   const row=(await f.api('GET',null,'month='+workDate.slice(0,7))).items.find(x=>x.user_id==='owner');
   assert.equal(row.work_date,workDate);
   assert.equal(row.in_at,start);
   assert.equal(row.out_at,end);
   assert.equal(row.break_minutes,25);
  }finally{
   await p.evaluate(()=>window.releaseCheckoutCalendar?.());
  }
  if(failStatus){
   await p.locator('.att-status').filter({hasText:'가상 달력 조회 실패'}).waitFor();
   assert.equal(await notice.isVisible(),true);
   await p.locator('[data-month-retry]').click();
  }
  await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
  assert.equal(await notice.isVisible(),true);
  assert.equal(await p.locator('[data-month-retry]').count(),0);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
 });
 for(const [width,role] of [[390,'staff'],[1440,'owner']])test('checkout clock retry moves keyboard focus to the available record only when focus stayed '+width,async t=>{
  const f=await fixture(t,width,role),p=f.p,workDate='2026-11-30';
  const start=workDate+'T12:00:00.000Z',end=workDate+'T22:00:00.000Z';
  await f.c.staffAttendance(new Request('https://test.invalid/saas/attendance?month=2026-11',{
   method:'POST',body:JSON.stringify({...schedule(workDate),userId:role,startAt:start,endAt:workDate+'T23:00:00.000Z',breakMinutes:90,requestKey:'checkout-notice-plan'})
  }),f.env,f.owner);
  f.setClock(start);await f.post({action:'clock.in'});f.setClock(end);
  await refreshDay(p,'2026-12-01');
  await p.evaluate(()=>{
   const original=adapter.request;
   let lost=false,clockReads=0;
   adapter.request=async(path,opts={})=>{
    if(lost&&path.includes('settings=clock')){
     clockReads++;
     if(clockReads===1)throw Error('가상 내 출퇴근 첫 조회 실패');
     if(clockReads===2)await new Promise((_,reject)=>{
      window.rejectClockRetry=()=>reject(Error('가상 내 출퇴근 재조회 실패'));
     });
     if(clockReads===3)await new Promise((_,reject)=>{
      window.rejectAfterFocusMove=()=>reject(Error('가상 조회 중 초점 이동 후 실패'));
     });
     if(clockReads===5)throw Error('가상 추가 조회 실패');
     if(clockReads===6)await new Promise(resolve=>{window.releaseClockAfterFocusMove=resolve;});
     if(clockReads===7)throw Object.assign(Error('가상 조회 권한 거부'),{status:403});
    }
    const value=await original(path,opts);
    if(!lost&&opts.method==='POST'&&JSON.parse(opts.body).action==='clock.out'){
     lost=true;throw Error('가상 퇴근 응답 끊김');
    }
    return value;
   };
  });
  await p.getByRole('button',{name:'퇴근 기록',exact:true}).click();
  const dialog=p.getByRole('dialog'),rest=dialog.locator('[name=breakMinutes]');
  await p.waitForFunction(()=>document.querySelector('[name=breakMinutes]').value==='90');
  await rest.fill('45');await dialog.locator('[type=submit]').click();
  await dialog.waitFor({state:'detached'});
  const confirmation=p.locator('[data-clock-status]').filter({hasText:'퇴근 기록이 저장된 것을 확인했습니다.'});
  const error=p.locator('[data-clock-error]'),retry=p.getByRole('button',{name:'내 출퇴근 다시 불러오기'});
  await error.filter({hasText:'가상 내 출퇴근 첫 조회 실패'}).waitFor();
  assert.equal(await confirmation.isVisible(),true);
  assert.doesNotMatch(await confirmation.innerText(),/조회 실패/);
  await retry.focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>!!window.rejectClockRetry);
  assert.equal(await confirmation.isVisible(),true);
  await p.evaluate(()=>rejectClockRetry());
  await error.filter({hasText:'가상 내 출퇴근 재조회 실패'}).waitFor();
  assert.equal(await confirmation.isVisible(),true);
  assert.equal(await p.locator('[data-clock]').isDisabled(),true);
  await p.waitForFunction(()=>document.activeElement?.matches('[data-clock-recheck]'));
  await p.keyboard.press('Enter');
  await p.waitForFunction(()=>!!window.rejectAfterFocusMove);
  const month=p.locator('[data-month]');
  await month.focus();
  await p.evaluate(()=>rejectAfterFocusMove());
  await error.filter({hasText:'가상 조회 중 초점 이동 후 실패'}).waitFor();
  assert.equal(await month.evaluate(el=>el===document.activeElement),true);
  assert.equal(await confirmation.isVisible(),true);
  await retry.focus();await p.keyboard.press('Enter');
  await error.waitFor({state:'detached'});
  const ownRecord=p.getByRole('button',{name:'내 기록 보기',exact:true});
  await ownRecord.waitFor();
  await p.waitForFunction(()=>document.activeElement?.matches('[data-clock]'));
  assert.equal(await ownRecord.evaluate(el=>el===document.activeElement),true);
  assert.equal(await confirmation.isVisible(),true);
  assert.equal(await retry.count(),0);
  await p.locator('[data-refresh]').click();
  await error.filter({hasText:'가상 추가 조회 실패'}).waitFor();
  await retry.focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>!!window.releaseClockAfterFocusMove);
  await month.focus();
  if(width===390)await month.evaluate(el=>el.blur());
  await p.evaluate(()=>releaseClockAfterFocusMove());
  await ownRecord.waitFor();
  assert.equal(await ownRecord.isEnabled(),true);
  assert.equal(await ownRecord.evaluate(el=>el===document.activeElement),false);
  assert.equal(await month.evaluate(el=>el===document.activeElement),width===1440);
  assert.equal(await confirmation.isVisible(),true);
  assert.equal(await error.count(),0);
  assert.equal(await retry.count(),0);
  const row=f.sqlite.prepare('SELECT * FROM care_staff_attendance WHERE user_id=?').get(role);
  assert.equal(row.work_date,workDate);
  assert.equal(row.original_in,start);
  assert.equal(row.original_out,end);
  assert.equal(row.break_minutes,45);
  assert.equal(row.reviewed_revision,0);
  assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),1);
  await p.locator('[data-refresh]').click();
  await error.filter({hasText:'가상 조회 권한 거부'}).waitFor();
  assert.equal(await confirmation.count(),0);
  assert.equal(await p.locator('[data-clock]').isDisabled(),true);
 });
 test('checkout recovery keeps entered rest and the request key when the first write never arrived',async t=>{
  const f=await fixture(t,390),p=f.p,workDate='2026-12-08';
  await f.post({...schedule(workDate),userId:'owner'});
  await f.post({action:'clock.in'});
  f.setClock(workDate+'T10:00:00.000Z');
  await refreshDay(p,workDate);
  await p.evaluate(()=>{
   const original=adapter.request;window.checkoutKeys=[];
   adapter.request=(path,opts={})=>{
    if(opts.method==='POST'&&JSON.parse(opts.body).action==='clock.out'){
     checkoutKeys.push(JSON.parse(opts.body).requestKey);
     if(checkoutKeys.length===1)throw Error('가상 퇴근 쓰기 전 연결 실패');
    }
    return original(path,opts);
   };
  });
  await p.getByRole('button',{name:'퇴근 기록',exact:true}).click();
  const dialog=p.locator('dialog'),save=dialog.locator('[type=submit]'),rest=dialog.locator('[name=breakMinutes]');
  await rest.fill('30');await save.click();
  await dialog.getByText(/아직 퇴근 기록이 없습니다/).waitFor();
  assert.ok((await f.api()).open);
  assert.equal(await rest.inputValue(),'30');
  await save.click();
  await p.getByRole('button',{name:'내 기록 보기',exact:true}).waitFor();
  const keys=await p.evaluate(()=>checkoutKeys);
  assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
 });



for(const width of [390,1440])test('monthly attendance CSV names the loaded month and authorized employee scope '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07',previous='2026-11-30';
 await f.post(record(date));await f.post({...record(date),userId:'vet'});await f.post(record(previous));
 await refreshDay(p,date);
 const csv=p.locator('[data-csv]');
 const download=async page=>{
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('[data-csv]').click()]);
  return [file.suggestedFilename(),fs.readFileSync(await file.path(),'utf8')];
 };
 const [allName,allText]=await download(p);
 assert.equal(allName,'직원근태-2026-12-전체직원.csv');
 assert.match(allText,/시험 직원/);assert.match(allText,/시험 수의사/);
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>document.querySelector('[data-csv]')?.disabled===false);
 const [staffName,staffText]=await download(p);
 assert.equal(staffName,'직원근태-2026-12-시험 직원.csv');
 assert.match(staffText,/시험 직원/);assert.doesNotMatch(staffText,/시험 수의사|2026-11-30/);
 await p.locator('[data-month]').fill('2026-11');
 await p.locator('[data-month]').dispatchEvent('change');
 await p.waitForFunction(()=>document.querySelector('[data-csv]')?.disabled===false);
 const [olderName,olderText]=await download(p);
 assert.equal(olderName,'직원근태-2026-11-시험 직원.csv');
 assert.match(olderText,/2026-11-30/);assert.doesNotMatch(olderText,/2026-12-07/);
 assert.equal(await csv.isEnabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 if(width===390){
  for(const session of sessions.values())if(session.sqlite===f.sqlite)session.actor=session.staff;
  await p.reload();await refreshDay(p,date);
  assert.equal(await p.locator('[data-user]').count(),0);
  const [ownName,ownText]=await download(p);
  assert.equal(ownName,'직원근태-2026-12-시험 직원.csv');
  assert.match(ownText,/시험 직원/);assert.doesNotMatch(ownText,/시험 수의사/);
 }
});

for(const width of [390,1440])test('calendar remembers each month and today keeps both filters '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await p.clock.setFixedTime(new Date('2026-12-12T02:00:00Z'));
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-roster-filter]').selectOption('work');
 const selected=date=>p.locator('[data-day="'+date+'"][aria-pressed=true]');
 const month=p.locator('[data-month]'),today=p.locator('[data-calendar-today]');
 await p.locator('[data-day="2026-12-18"]').click();
 await p.locator('[data-prev]').click();
 await selected('2026-11-01').waitFor();
 await p.locator('[data-day="2026-11-24"]').click();
 await p.locator('[data-next]').click();
 await selected('2026-12-18').waitFor();
 await month.fill('2026-11');
 await month.dispatchEvent('change');
 await selected('2026-11-24').waitFor();
 await today.click();
 await selected('2026-12-12').waitFor();
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-roster-filter]').inputValue(),'work');
 await p.locator('[data-day="2026-12-15"]').click();
 const callsBefore=await p.evaluate(()=>calls.length);
 await today.click();
 await selected('2026-12-12').waitFor();
 assert.equal(await p.evaluate(()=>calls.length),callsBefore);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),0);
 assert.ok(await p.locator('.att-month-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});


for(const width of [390,1440])test('leave filter keeps pending and cancellation reviews and preserves the opened panel '+width,async t=>{
 const f=await fixture(t,width),p=f.p,days=['2026-12-10','2026-12-11','2026-12-12'];
 for(const date of days)await f.post(schedule(date));
 const apply=date=>({action:'leave.submit',userId:'staff',type:'sick',part:'full',days:[{date,scheduleRevision:1}]});
 const staffPost=payload=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{
  method:'POST',body:JSON.stringify({...payload,requestKey:crypto.randomUUID()})
 }),f.env,f.staff);
 await f.post(apply(days[0]));
 const cancelled=await f.post(apply(days[1]));
 const entry=(await f.api()).leaves.find(x=>x.groupId===cancelled.groupId);
 await staffPost({action:'leave.cancelRequest',groupId:entry.groupId,versions:[{id:entry.id,revision:entry.revision}]});
 await staffPost(apply(days[2]));
 await refreshDay(p,days[2]);
 const list=p.locator('.att-leave-panel details'),filter=list.getByRole('checkbox',{name:'확인 대기만'});
 const stateLabels=()=>list.locator('.att-leave-state').allTextContents();
 assert.deepEqual(await stateLabels(),['승인 완료','취소 승인 대기','승인 대기']);
 assert.equal(await filter.isChecked(),false);
 const callsBefore=await p.evaluate(()=>calls.length);
 await filter.check();
 assert.deepEqual(await stateLabels(),['취소 승인 대기','승인 대기']);
 assert.equal(await p.evaluate(()=>calls.length),callsBefore);
 await p.locator('[data-refresh]').click();
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 assert.equal(await filter.isChecked(),true);
 await list.getByRole('button',{name:'검토',exact:true}).last().click();
 const dialog=p.locator('dialog'),decision=dialog.locator('[name=leaveAction]');
 await decision.locator('option[value="leave.approve"]').waitFor({state:'attached'});
 await dialog.locator('[type=submit]').click();
 await list.locator('[data-leave-filter-result]').filter({hasText:'처리 결과'}).waitFor();
 assert.deepEqual(await stateLabels(),['취소 승인 대기']);
 assert.equal(await filter.isChecked(),true);
 assert.equal(await filter.evaluate(el=>el===document.activeElement),true);
 await filter.uncheck();
 assert.deepEqual(await stateLabels(),['승인 완료','취소 승인 대기','승인 완료']);
 assert.equal(await list.evaluate(el=>el.open),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});


for(const width of [390,1440])test('settlement list begins on the selected employee and exports filtered rows and preserves whole-month CSV and closing '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',date=month+'-27';
 for(const userId of ['staff','vet']){
  await f.post({...schedule(date),userId});await f.post({...record(date),userId});
 }
 await p.locator('[data-month]').fill(month);
 await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,date);
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-operations]').click();
 const dialog=p.locator('dialog'),employee=dialog.getByRole('combobox',{name:'정산 목록 직원'});
 const pending=dialog.getByRole('checkbox',{name:'미확정·재확인만'});
 const rows=dialog.locator('[data-ops-settlement-rows]'),actions=rows.locator('[data-ops-record]');
 await actions.waitFor();
 const exportList=dialog.getByRole('button',{name:'현재 목록 CSV',exact:true});
 const downloadList=async()=>{
  const [file]=await Promise.all([p.waitForEvent('download'),exportList.click()]);
  assert.equal(file.suggestedFilename(),'근태-정산 목록-'+month+'.csv');
  const csv=fs.readFileSync(await file.path(),'utf8');
  assert.equal(csv.charCodeAt(0),0xfeff);
  assert.equal(csv.split('\r\n').length,2);
  return csv;
 };
 assert.equal(await employee.inputValue(),'staff');
 assert.match(await rows.innerText(),/시험 직원/);
 assert.doesNotMatch(await rows.innerText(),/시험 수의사/);
 const callsBefore=await p.evaluate(()=>calls.length);
 await pending.check();
 assert.equal(await p.evaluate(()=>calls.length),callsBefore);
 const first=await downloadList();
 assert.match(first,/시험 직원/);assert.doesNotMatch(first,/시험 수의사/);
 await actions.click();
 await dialog.locator('[name=dayType]').selectOption('work');
 await dialog.locator('[name=overtime]').fill('0');
 await dialog.locator('[name=holiday]').fill('0');
 await dialog.locator('[name=opsReason]').fill('가상 정산 확인');
 await dialog.locator('[type=submit]').click();
 await rows.getByText('미확정·재확인할 정산 기록이 없습니다.').waitFor();
 assert.equal(await pending.isChecked(),true);
 assert.equal(await employee.inputValue(),'staff');
 assert.equal(await exportList.isDisabled(),true);
 await employee.selectOption('');
 assert.match(await rows.innerText(),/시험 수의사/);
 assert.doesNotMatch(await rows.innerText(),/시험 직원/);
 await employee.selectOption('vet');
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.locator('[data-operations]').click();
 await employee.waitFor();
 assert.equal(await employee.inputValue(),'vet');
 assert.equal(await pending.isChecked(),true);
 const second=await downloadList();
 assert.match(second,/시험 수의사/);assert.doesNotMatch(second,/시험 직원/);
 await employee.selectOption('');
 await pending.uncheck();
 assert.match(await rows.innerText(),/시험 직원/);
 await employee.selectOption('staff');
 const [download]=await Promise.all([p.waitForEvent('download'),dialog.locator('[data-ops-export]').click()]);
 const csv=fs.readFileSync(await download.path(),'utf8');
 assert.match(csv,/시험 직원/);assert.match(csv,/시험 수의사/);
 await dialog.locator('[data-ops-close]').click();
 await dialog.getByText(/근태 2건.*정산 미확정 1건/).waitFor();
 assert.equal(await dialog.locator('[name=ackIssues]').isChecked(),false);
 assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});


for(const width of [390,1440])test('settlement conflict lists changed times and keeps entered figures and reason '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule(date));await f.post(record(date));await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const dialog=p.locator('dialog');
 await dialog.locator('[data-ops-record]').click();
 await dialog.locator('[name=dayType]').selectOption('work');
 await dialog.locator('[name=overtime]').fill('15');
 await dialog.locator('[name=holiday]').fill('0');
 await dialog.locator('[name=opsReason]').fill('가상 근무시간 확인');
 await f.post({...record(date),outAt:date+'T11:00:00.000Z',revision:1});
 await dialog.locator('[type=submit]').click();
 const diff=dialog.locator('[data-conflict]'),review=diff.locator('[data-ops-rebase]');
 await review.waitFor();
 assert.deepEqual(await diff.getByRole('columnheader').allTextContents(),['항목','기존 값','최신 값','내 입력']);
 assert.deepEqual(await diff.getByRole('row').filter({hasText:'퇴근 시각'}).getByRole('cell').allTextContents(),[date+' 19:00',date+' 20:00','—']);
 assert.equal(await diff.getByRole('rowheader',{name:'출근 시각',exact:true}).count(),0);
 assert.doesNotMatch(await diff.innerText(),/recordRevision|scheduleRevision|outAt/);
 assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
 await review.click();
 assert.equal(await dialog.locator('[name=overtime]').inputValue(),'15');
 assert.equal(await dialog.locator('[name=opsReason]').inputValue(),'가상 근무시간 확인');
 assert.equal(await dialog.locator('[type=submit]').isEnabled(),true);
 const writes=await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length);
 assert.equal(writes,1);
 await dialog.locator('[type=submit]').click();
 await dialog.locator('[data-ops-record]').waitFor();
 const state=await f.api('GET',null,'month=2026-12&settings=operations');
 assert.equal(state.items[0].review.overtime,15);
 assert.equal(state.items[0].outAt,date+'T11:00:00.000Z');
});


for(const width of [390,1440])test('history date moves across months and retries in place without changing the calendar filters '+width,async t=>{
 const f=await fixture(t,width),p=f.p,earlier='2026-11-30',later='2026-12-01';
 await f.post({...record(earlier),outAt:earlier+'T11:00:00.000Z'});
 await f.post({...record(later),outAt:later+'T12:00:00.000Z'});
 await refreshDay(p,later);
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-roster-filter]').selectOption('work');
 await p.evaluate(()=>{
  const request=adapter.request;let failOnce=true;
  adapter.request=(path,options)=>{
   if(failOnce&&path.includes('&date=2026-11-30')){
    failOnce=false;throw Error('가상 이력 조회 실패');
   }
   return request(path,options);
  };
 });
 await p.locator('[data-history]').click();
 const dialog=p.getByRole('dialog'),date=dialog.getByLabel('조회 날짜'),employee=dialog.getByLabel('대상 직원');
 const history=dialog.locator('[data-history-body]');
 await history.getByText(/21:00/).waitFor();
 assert.equal(await date.inputValue(),later);
 await dialog.getByRole('button',{name:'전날'}).click();
 await history.getByText('가상 이력 조회 실패',{exact:true}).waitFor();
 assert.equal(await date.inputValue(),earlier);
 assert.equal(await employee.inputValue(),'staff');
 await history.getByRole('button',{name:'다시 불러오기'}).click();
 await history.getByText(/20:00/).waitFor();
 assert.doesNotMatch(await history.innerText(),/21:00/);
 await dialog.getByRole('button',{name:'다음 날'}).click();
 await history.getByText(/21:00/).waitFor();
 await date.fill(earlier);
 await history.getByText(/20:00/).waitFor();
 assert.equal(await employee.inputValue(),'staff');
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.equal(await dialog.getAttribute('data-dirty'),'false');
 await dialog.getByRole('button',{name:'닫기'}).click();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-12');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),later);
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-roster-filter]').inputValue(),'work');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),0);
});


for(const width of [390,1440])test('manual attendance shows the scheduled hours as reference without filling actual times '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07',overnight=width===1440;
 await f.post({...schedule(date),startAt:date+'T05:15:00.000Z',endAt:date+(overnight?'T16:00:00.000Z':'T12:00:00.000Z'),breakMinutes:30});
 await refreshDay(p,date);
 await p.locator('[data-day-details] [data-edit="staff"]').click();
 const dialog=p.locator('dialog'),reference=dialog.locator('[data-attendance-schedule-reference]');
 const period=overnight?'14:15–12-08 01:00':'14:15–21:00';
 assert.equal(await reference.innerText(),'예정 출퇴근 시각 · 참고 '+period);
 assert.equal(await dialog.locator('[name=inAt]').inputValue(),date+'T09:00');
 assert.equal(await dialog.locator('[name=outAt]').inputValue(),'');
 assert.equal(await dialog.locator('[name=reason]').inputValue(),'');
 assert.ok(await dialog.locator('[name=reason]').evaluate(el=>el.required));
 assert.equal((await f.api()).items.length,0);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('manual attendance picks a target in the dialog and opens the filtered employee directly '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await refreshDay(p,date);
 const manual=p.locator('[data-manual]'),dialog=p.getByRole('dialog'),picker=dialog.getByLabel('대상 직원');
 await manual.click();
 assert.equal(await picker.inputValue(),'');
 assert.equal(await dialog.locator('[name=inAt]').count(),0);
 assert.equal(await dialog.locator('[type=submit]').isVisible(),false);
 await picker.selectOption('vet');
 await dialog.getByRole('heading',{name:'출퇴근 기록 보완',exact:true}).waitFor();
 assert.match(await dialog.innerText(),/시험 수의사/);
 await dialog.locator('[name=reason]').fill('가상 누락 보완');
 await dialog.locator('[name=note]').fill('가상 대상 확인');
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 const rows=(await f.api()).items;
 assert.equal(rows.length,1);assert.equal(rows[0].user_id,'vet');
 assert.equal(rows[0].note,'가상 대상 확인');
 assert.equal(await p.locator('[data-user]').inputValue(),'');
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await manual.click();
 assert.equal(await picker.count(),0);
 assert.match(await dialog.innerText(),/시험 직원/);
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});

for(const width of [390,1440])test('closing attendance dialogs restores their launch buttons and keeps the date and employee '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-08';
 await f.post(schedule());await f.post(record());
 await refreshDay(p,date);
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 const plan=p.locator('[data-plan]'),history=p.locator('[data-history]'),dialog=p.locator('.att-dialog');
 await plan.press('Enter');
 await planReady(p);
 await dialog.locator('[name=to]').fill('2026-12-09');
 await p.keyboard.press('Escape');
 const confirm=p.locator('.cs-action-dialog');
 await confirm.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await dialog.locator('[name=to]').inputValue(),'2026-12-09');
 await dialog.locator('[data-close]').click();
 await confirm.getByRole('button',{name:'입력 닫기',exact:true}).click();
 await dialog.waitFor({state:'detached'});
 assert.equal(await plan.evaluate(el=>el===document.activeElement),true);
 await history.press('Enter');
 await dialog.locator('[data-history-body]').waitFor();
 await p.keyboard.press('Escape');
 await dialog.waitFor({state:'detached'});
 assert.equal(await history.evaluate(el=>el===document.activeElement),true);
 await p.locator('.att-work-inbox summary').click();
 const review=p.locator('.att-issue-list').getByRole('button',{name:'근무시간 확인',exact:true});
 await review.press('Enter');
 await dialog.waitFor();
 await p.keyboard.press('Escape');
 await dialog.waitFor({state:'detached'});
 assert.equal(await review.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.match(await p.locator('[data-day-heading]').innerText(),/2026-12-08/);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),0);
});

for(const width of [390,1440])test('range changes preserve explicitly selected and excluded schedule rows '+width,async t=>{
 const f=await fixture(t,width),p=f.p,selected='2026-12-09',excluded='2026-12-10',protectedDate='2026-12-11';
 for(const date of [selected,protectedDate])await f.post({...schedule(date),userId:'owner'});
 await f.post(record());
 const before=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());
 await refreshDay(p,'2026-12-08');
 await p.locator('[data-plan]').click();
 const from=p.locator('[name=from]'),to=p.locator('[name=to]'),row=date=>p.getByRole('checkbox',{name:new RegExp('^'+date+' .* 적용$')});
 await to.fill(protectedDate);
 await p.locator('[name=kind]').selectOption('holiday');
 await planReady(p);
 await row(selected).check();
 await row(excluded).uncheck();
 await from.fill(selected);
 await to.fill('2026-12-12');
 await planReady(p);
 assert.equal(await row(selected).isChecked(),true);
 assert.equal(await row(excluded).isChecked(),false);
 assert.equal(await row(protectedDate).isChecked(),false);
 assert.equal(await row('2026-12-12').isChecked(),true);
 await to.fill(excluded);
 await planReady(p);
 assert.equal(await row(selected).isChecked(),true);
 assert.equal(await row(excluded).isChecked(),false);
 await savePlan(p);
 assert.deepEqual(scheduleRows(f).map(x=>[x.work_date,x.kind,x.revision]),[[selected,'holiday',2],[protectedDate,'work',1]]);
 assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),before);
});

for(const width of [390,1440])test('absence confirmation compares a changed schedule in place and preserves the draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule(date));await refreshDay(p,date);
 await p.locator('[data-absence-edit="staff"]').click();
 const d=p.locator('dialog'),reason=d.locator('[name=reason]'),pay=d.locator('[name=payTreatment]'),save=d.locator('[type=submit]');
 await d.locator('[name=kind]').selectOption('absent');await pay.selectOption('unpaid');await reason.fill('가상 미출근 확인');
 await p.waitForFunction(()=>!document.querySelector('dialog [type=submit]').disabled);
 await f.post({...schedule(date),revision:1,endAt:date+'T10:00:00.000Z',breakMinutes:30});
 await save.click();
 const compare=d.locator('[data-absence-comparison]');
 await compare.getByText('현재 근무표',{exact:true}).waitFor();
 assert.match(await compare.innerText(),/18:00.*60분\s+.*19:00.*30분/s);
 assert.equal(await reason.inputValue(),'가상 미출근 확인');assert.equal(await pay.inputValue(),'unpaid');
 assert.equal((await f.api()).absences.length,0);
 await d.locator('[data-absence-check]').click();
 await p.waitForFunction(()=>!document.querySelector('dialog [type=submit]').disabled);
 assert.equal(await reason.inputValue(),'가상 미출근 확인');
 await save.click();await p.waitForFunction(()=>!document.querySelector('dialog'));
 const result=await f.api();
 assert.equal(result.absences[0].scheduleRevision,2);
 assert.equal(result.absences[0].payTreatment,'unpaid');
 assert.equal(result.absences[0].reason,'가상 미출근 확인');
});

for(const width of [390,1440])test('overnight leave overlap opens the stored record date and employee across months '+width,async t=>{
 const f=await fixture(t,width),p=f.p,leaveDate='2026-12-01',recordDate='2026-11-30';
 await f.post({...schedule(leaveDate),startAt:recordDate+'T20:00:00.000Z',endAt:leaveDate+'T03:00:00.000Z',breakMinutes:0});
 await f.post({action:'leave.submit',userId:'staff',type:'annual',part:'full',days:[{date:leaveDate,scheduleRevision:1}]});
 await f.post({...record(recordDate),inAt:recordDate+'T12:00:00.000Z',outAt:recordDate+'T22:00:00.000Z',breakMinutes:0});
 const before=JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all());
 await refreshDay(p,leaveDate);
 await p.locator('.att-work-inbox summary').click();
 await p.locator('.att-issue-list > div').filter({hasText:'휴가와 실제 근무 겹침 · 120분'}).getByRole('button',{name:'확인',exact:true}).click();
 const dialog=p.getByRole('dialog');
 await dialog.getByText('출퇴근 기록일 '+recordDate,{exact:true}).waitFor();
 assert.match(await dialog.innerText(),/2026-12-01 07:00/);
 assert.equal(await dialog.locator('[type=submit]').isVisible(),false);
 await dialog.getByRole('button',{name:recordDate+' 출퇴근 기록 열기',exact:true}).click();
 await p.locator('[data-day="'+recordDate+'"][aria-pressed=true]').waitFor();
 const details=p.locator('[data-day-details]');
 await details.getByText(/퇴근 2026-12-01 07:00/).waitFor();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-11');
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await details.locator('article').count(),1);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.equal(JSON.stringify(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all()),before);
 assert.equal((await f.api('GET',null,'month=2026-12&userId=staff')).leaves[0].status,'approved');
});

for(const width of [390,1440])test('long leave draft follows its employee and survives saving a different employee '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-10';
 await refreshDay(p,date);await p.locator('[data-long-leave]').click();
 const d=p.locator('.att-dialog'),employee=d.locator('[name=periodUser]'),reason=d.locator('[name=periodReason]'),newPeriod=d.locator('[data-period-new]');
 const from=d.locator('[name=periodFrom]'),end=d.locator('[name=periodReturn]'),pay=d.locator('[name=periodPay]');
 await employee.selectOption('staff');await newPeriod.click();
 await from.fill('2026-12-11');await end.fill('2027-03-01');await pay.selectOption('unpaid');await reason.fill('첫 직원 가상 작성');
 await employee.selectOption('vet');
 assert.equal(await reason.count(),0);
 assert.match(await employee.locator('option[value=staff]').innerText(),/작성 중/);
 await newPeriod.click();await end.fill('2027-01-15');await reason.fill('다른 직원 가상 작성');
 await employee.selectOption('staff');
 assert.equal(await from.inputValue(),'2026-12-11');assert.equal(await end.inputValue(),'2027-03-01');
 assert.equal(await pay.inputValue(),'unpaid');assert.equal(await reason.inputValue(),'첫 직원 가상 작성');
 await employee.selectOption('vet');
 assert.equal(await end.inputValue(),'2027-01-15');assert.equal(await reason.inputValue(),'다른 직원 가상 작성');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 await d.locator('[type=submit]').click();
 await d.getByText(/장기 휴직을 저장했습니다/).waitFor();
 await employee.selectOption('staff');assert.equal(await reason.inputValue(),'첫 직원 가상 작성');
 assert.equal(await end.inputValue(),'2027-03-01');assert.equal(await pay.inputValue(),'unpaid');
 const after=await f.api('GET',null,'settings=operations&month=2026-12');
 assert.deepEqual(Array.from(after.staffLeavePeriods,item=>item.userId),['vet']);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

test('returning to a long leave edit compares changes made while the staff draft was parked',async t=>{
 const f=await fixture(t,390),p=f.p,month='2026-12';
 const ops=()=>f.api('GET',null,'settings=operations&month='+month);
 const period={userId:'staff',from:'2026-12-10',returnOn:'2027-03-01',category:'parental',paid:'review'};
 const write=async period=>f.post({action:'leave.period.save',revision:(await ops()).profileRevision,period,reason:'가상 휴직 등록'});
 await write(period);
 await refreshDay(p,'2026-12-10');await p.locator('[data-long-leave]').click();
 const d=p.locator('.att-dialog'),employee=d.locator('[name=periodUser]');
 await employee.selectOption('staff');await d.locator('[data-period-edit]').click();
 await d.locator('[name=periodReturn]').fill('2027-03-15');
 await d.locator('[name=periodReason]').fill('작성 중인 가상 복귀일 변경 사유');
 await employee.selectOption('vet');
 const [prior]=(await ops()).staffLeavePeriods;
 await write({...period,id:prior.id,returnOn:'2027-04-01'});
 await employee.selectOption('staff');
 const conflict=d.locator('[data-conflict]');
 await conflict.getByText('2027-04-01',{exact:true}).waitFor();
 assert.equal(await d.locator('[name=periodReturn]').inputValue(),'2027-03-15');
 assert.equal(await d.locator('[name=periodReason]').inputValue(),'작성 중인 가상 복귀일 변경 사유');
 assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('attendance history opens the past employee record and restores the calendar and history filters '+width,async t=>{
 const f=await fixture(t,width),p=f.p,earlier='2026-11-30',later='2026-12-01';
 await f.post({...record(earlier),userId:'vet',note:'가상 과거 출퇴근 기록'});
 await f.post(record(later));
 const archived=await f.api('GET',null,'settings=operations&month=2026-11');
 await f.post({action:'month.close',month:'2026-11',revision:archived.revision,token:archived.token,reason:'가상 마감',ackIssues:true});
 await refreshDay(p,later);
 await p.locator('[data-user]').selectOption('staff');
 await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 await p.locator('[data-roster-filter]').selectOption('work');
 await p.locator('[data-history]').click();
 const dialog=p.getByRole('dialog'),date=dialog.getByLabel('조회 날짜'),employee=dialog.getByLabel('대상 직원');
 await date.fill(earlier);await employee.selectOption('vet');
 await dialog.getByRole('button',{name:earlier+' 시험 수의사 근태 기록 열기',exact:true}).click();
 await p.locator('[data-day-details]').getByText('가상 과거 출퇴근 기록',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-11');
 assert.equal(await p.locator('[data-user]').inputValue(),'vet');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),earlier);
 assert.equal(await p.locator('[data-day-details] [data-edit="vet"]').isDisabled(),true);
 await p.getByRole('button',{name:'변경 이력으로 돌아가기',exact:true}).click();
 await dialog.locator('[data-history-employee]').getByText('대상 직원 시험 수의사',{exact:true}).waitFor();
 assert.equal(await date.inputValue(),earlier);
 assert.equal(await employee.inputValue(),'vet');
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 assert.equal(await p.locator('[data-month]').inputValue(),'2026-12');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),later);
 assert.equal(await p.locator('[data-user]').inputValue(),'staff');
 assert.equal(await p.locator('[data-roster-filter]').inputValue(),'work');
 assert.equal(await p.locator('[data-history]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.equal((await f.api('GET',null,'settings=operations&month=2026-11')).closed,true);
});

for(const width of [390,1440])test('attendance history restores its date and employee only for the same calendar context '+width,async t=>{
 const f=await fixture(t,width),p=f.p,initial='2026-12-07',prior='2026-12-06';
 await f.post(record(initial));await f.post({...record(prior),userId:'vet',reason:'가상 수의사 이력'});
 await refreshDay(p,initial);
 const source=p.locator('[data-history]'),dialog=p.getByRole('dialog');
 const date=dialog.getByLabel('조회 날짜'),target=dialog.getByLabel('대상 직원');
 await source.click();
 await date.fill(prior);await target.selectOption('vet');
 await dialog.locator('[data-history-employee]').getByText('대상 직원 시험 수의사',{exact:true}).waitFor();
 const callsBefore=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),initial);
 assert.equal(await p.locator('[data-user]').inputValue(),'');
 await source.click();
 const actual={date:await date.inputValue(),employee:await target.inputValue()};
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),callsBefore);
 assert.deepEqual(actual,{date:prior,employee:'vet'});
 await dialog.locator('[data-history-employee]').getByText('대상 직원 시험 수의사',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'닫기',exact:true}).click();
 await p.locator('[data-day="2026-12-08"]').click();
 await source.click();
 assert.equal(await date.inputValue(),'2026-12-08');
 assert.equal(await target.inputValue(),'');
});

for(const width of [390,1440])for(const drafted of [false,true])test('leave refresh close warning follows local edits '+width+' '+drafted,async t=>{
 const f=await leaveStateFixture(t,width),p=f.p,d=p.locator('dialog.att-dialog');
 await p.waitForFunction(()=>document.querySelector('dialog.att-dialog')?.dataset.dirty==='false'&&!document.querySelector('[data-leave-review-retry]').disabled);
 assert.equal(await d.locator('[name=decisionReason]').inputValue(),'');
 if(drafted){
  await d.locator('[name=leaveAction]').selectOption('leave.reject');
  await d.locator('[name=decisionReason]').fill('가상 작성 중 반려 사유');
 }
 await f.process('leave.reject');
 await d.locator('[data-leave-review-retry]').click();
 await d.locator('[data-leave-review-error]').filter({hasText:'이미 처리된 휴가'}).waitFor();
 assert.equal(await d.locator('[type=submit]').isVisible(),false);
 assert.match(await d.locator('[data-leave-detail]').innerText(),/다른 관리자 처리/);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),0);
 await d.locator('[data-close]').click();
 const confirmation=p.locator('.cs-action-dialog').getByRole('button',{name:'입력 닫기',exact:true});
 if(drafted){
  await confirmation.waitFor();
  await p.locator('.cs-action-dialog').getByRole('button',{name:'취소',exact:true}).click();
  assert.equal(await d.locator('[name=decisionReason]').inputValue(),'가상 작성 중 반려 사유');
  await d.locator('[data-close]').click();
  await confirmation.click();
 }
 await d.waitFor({state:'detached'});
 assert.equal(await confirmation.count(),0);
 assert.equal((await f.api()).leaves[0].status,'rejected');
});

for(const width of [390,1440])for(const closeAfterPreview of [false,true])test('bulk schedule excludes closed dates and preserves open rows '+width+' '+closeAfterPreview,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',closedDate=month+'-30',openDate='2026-12-01';
 await f.post(schedule(month+'-29'));
 const readClose=()=>f.api('GET',null,'settings=operations&month='+month);
 const closeMonth=async()=>{
  const ops=await readClose();
  await f.post({action:'month.close',month,revision:ops.revision,token:ops.token,reason:'가상 월 마감',ackIssues:true});
  return (await readClose()).snapshot;
 };
 let archive=closeAfterPreview?null:await closeMonth();
 await refreshDay(p,openDate);
 await p.locator('[data-plan]').click();
 const d=p.locator('dialog.att-dialog');
 await d.locator('[name=from]').fill(closedDate);
 await d.locator('[name=to]').fill(openDate);
 await d.locator('[name=kind]').selectOption('holiday');
 await planReady(p);
 const rowFor=date=>d.locator('[data-plan-preview] tbody tr').filter({hasText:date});
 if(closeAfterPreview){
  assert.equal(await rowFor(closedDate).locator('input').isChecked(),true);
  archive=await closeMonth();
  await d.locator('[type=submit]').click();
 }
 await planReady(p);
 const excluded=d.locator('[data-plan-excluded]'),summary=excluded.locator('summary'),target=rowFor(openDate).locator('input');
 assert.match(await summary.innerText(),/적용 제외 1건.*마감 · 변경 불가 1건/);
 assert.equal(await excluded.evaluate(details=>details.open),false);
 assert.equal(await rowFor(closedDate).count(),0);
 assert.equal(await target.isChecked(),true);
 await target.uncheck();
 await summary.click();
 await rowFor(closedDate).getByText('마감 · 변경 불가',{exact:true}).waitFor();
 assert.equal(await rowFor(closedDate).locator('input').count(),0);
 assert.equal(await target.isChecked(),false);
 assert.equal(await d.locator('[type=submit]').isDisabled(),true);
 await summary.click();
 assert.equal(await target.isChecked(),false);
 await target.check();
 assert.match(await d.locator('[data-targets]').innerText(),/마감 1일 제외/);
 assert.equal(await d.locator('[name=from]').inputValue(),closedDate);
 assert.equal(await d.locator('[name=to]').inputValue(),openDate);
 if(!closeAfterPreview){
  await d.locator('[name=to]').fill(closedDate);
  await planReady(p);
  assert.equal(await d.locator('[type=submit]').isDisabled(),true);
  await d.locator('[name=to]').fill(openDate);
  await planReady(p);
  assert.equal(await rowFor(openDate).locator('input').isChecked(),true);
 }
 await savePlan(p);
 assert.deepEqual(scheduleRows(f).map(row=>[row.work_date,row.kind]).sort((a,b)=>a[0].localeCompare(b[0])),[[month+'-29','work'],[openDate,'holiday']]);
 assert.deepEqual((await readClose()).snapshot,archive);
 const writes=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body).date));
 assert.deepEqual(writes,closeAfterPreview?[closedDate,openDate]:[openDate]);
});

for(const width of [390,1440])test('allowance temporary refresh shows same-year read-only results and clears denied data '+width,async t=>{
 const f=await fixture(t,width),p=f.p,query='settings=allowance&year=2026';
 await f.post({action:'allowance.save',revision:0,accounts:[allowanceAccount(),allowanceAccount({userId:'vet',base:11,carry:0})]});
 await allowanceOpen(p);
 const d=p.locator('dialog.att-dialog'),filter=d.locator('[data-allowance-user]'),note=d.locator('[data-allowance-state]'),cards=d.locator('.att-allowance-list article');
 await filter.selectOption('staff');
 await cards.getByText('시험 직원',{exact:true}).waitFor();
 await p.evaluate(()=>{
  const request=adapter.request;
  window.allowanceFailure=503;
  adapter.request=(path,options)=>{
   if(window.allowanceFailure&&path.includes('settings=allowance&year=')){
    const status=window.allowanceFailure;window.allowanceFailure=0;
    throw Object.assign(Error(status===403?'가상 연차 조회 권한 거부':'가상 연차 조회 연결 실패'),{status});
   }
   return request(path,options);
  };
 });
 const before=await f.api('GET',null,query);
 await d.locator('[data-allowance-refresh]').click();
 await note.getByText('가상 연차 조회 연결 실패',{exact:false}).waitFor();
 assert.equal(await cards.getByText('시험 직원',{exact:true}).isVisible(),true);
 assert.match(await note.innerText(),/이전 조회 결과.*읽기 전용/);
 assert.equal(await filter.inputValue(),'staff');
 assert.equal(await d.locator('[data-allowance-new]').isDisabled(),true);
 assert.equal(await d.locator('[data-allowance-edit]').isDisabled(),true);
 await d.locator('[data-allowance-edit]').dispatchEvent('click');
 assert.equal(await d.locator('[type=submit]').isVisible(),false);
 await d.locator('[data-allowance-refresh]').click();
 await d.locator('[data-allowance-edit]:enabled').waitFor();
 assert.equal(await filter.inputValue(),'staff');
 assert.equal(await cards.getByText('시험 직원',{exact:true}).isVisible(),true);
 assert.deepEqual((await f.api('GET',null,query)).accounts,before.accounts);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 await p.evaluate(()=>window.allowanceFailure=503);
 const yearField=d.locator('[name=allowanceYear]');
 await yearField.fill('2027');await yearField.dispatchEvent('change');
 await note.getByText('가상 연차 조회 연결 실패',{exact:false}).waitFor();
 assert.equal(await cards.count(),0);
 await yearField.fill('2026');await yearField.dispatchEvent('change');
 await d.locator('[data-allowance-edit]:enabled').waitFor();
 await p.evaluate(()=>window.allowanceFailure=403);
 await d.locator('[data-allowance-refresh]').click();
 await note.getByText('가상 연차 조회 권한 거부',{exact:false}).waitFor();
 assert.equal(await cards.count(),0);
 await p.evaluate(()=>window.allowanceFailure=503);
 await d.locator('[data-allowance-refresh]').click();
 await note.getByText('가상 연차 조회 연결 실패',{exact:false}).waitFor();
 assert.equal(await cards.count(),0);
});

for(const width of [390,1440])test('swap close ignores a deselected second date and protects an actual draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p;
 await refreshDay(p,'2026-12-10');await p.locator('[data-swap]').click();
 const dialog=p.locator('dialog.att-dialog'),extra=dialog.getByRole('checkbox',{name:'다른 날짜도 교환'}),second=dialog.locator('[name=swapDateB]');
 await extra.check();await second.fill('2026-12-12');await extra.uncheck();
 assert.equal(await second.isVisible(),false);
 await extra.check();assert.equal(await second.inputValue(),'2026-12-12');await extra.uncheck();
 await dialog.locator('[data-close]').click();
 await dialog.waitFor({state:'detached'});
 await p.locator('[data-swap]').click();
 await extra.check();assert.equal(await second.inputValue(),'');
 await second.fill('2026-12-12');await dialog.locator('[data-close]').click();
 const confirmation=p.locator('.cs-action-dialog');
 await confirmation.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await second.inputValue(),'2026-12-12');
 await extra.uncheck();
 const memo=dialog.locator('[name=swapReason]');
 await memo.fill('가상 교환 메모');await dialog.locator('[data-close]').click();
 await confirmation.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await memo.inputValue(),'가상 교환 메모');
 await memo.fill('');await dialog.locator('[data-close]').click();
 await dialog.waitFor({state:'detached'});
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('attendance void compares the latest record and keeps the reason before confirmation '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(record(date));await refreshDay(p,date);
 await p.locator('[data-att-void]').click();
 const dialog=p.locator('dialog.att-dialog'),reason=dialog.locator('[name=attendanceReason]'),save=dialog.locator('[type=submit]');
 await reason.fill('가상 오등록 확인');
 await f.post({...record(date),revision:1,outAt:date+'T11:00:00.000Z',reason:'가상 다른 관리자 정정'});
 const expected=(await f.api()).items[0];
 await save.click();
 const compare=dialog.locator('[data-conflict]');
 await compare.getByRole('columnheader',{name:'최신 출퇴근 기록'}).waitFor();
 assert.match(await compare.innerText(),/19:00[\s\S]*20:00/);
 assert.equal(await reason.inputValue(),'가상 오등록 확인');
 assert.equal((await f.api()).items[0].revision,expected.revision);
 assert.equal((await f.api()).items[0].out_at,expected.out_at);
 const writes=()=>p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);
 assert.equal(await writes(),1);
 await dialog.getByRole('button',{name:'최신 기록 무효 처리',exact:true}).click();
 await dialog.waitFor({state:'detached'});
 assert.equal((await f.api()).items.length,0);
 await p.locator('[data-voided-attendance]').getByText('사유 · 가상 오등록 확인').waitFor();
 assert.match(await p.locator('[data-voided-attendance]').innerText(),/20:00/);
 assert.equal(await writes(),2);
});

for(const width of [390,1440])for(const holiday of [true,false])test('single day retry shows clinic hours as a reference without changing manual values '+width+' '+holiday,async t=>{
 const f=await fixture(t,width),p=f.p,hours=hospitalHours(),date='2026-12-10';
 hours.exceptions=[holiday?{date,kind:'holiday',label:'가상 임시 휴진'}:{date,kind:'work',label:'가상 야간 진료',start:'20:00',end:'08:00',rest:45,overnight:true}];
 await putHours(f,hours);await refreshDay(p,date);await holdPlanHours(p,true);
 await p.locator('[data-plan-edit="owner"]').click();
 const retry=p.locator('[data-day-hours-retry]'),start=p.locator('dialog [name=start]');
 await retry.waitFor();await start.fill('10:45');await retry.click();
 await p.waitForFunction(()=>typeof releasePlanHours==='function');
 await p.evaluate(()=>releasePlanHours());
 const notice=p.locator('[data-prefill]');
 await notice.filter({hasText:'직접 입력한 근무시간을 유지했습니다.'}).waitFor();
 assert.equal(await start.inputValue(),'10:45');
 assert.equal(await p.locator('dialog [name=kind]').inputValue(),'work');
 assert.equal(scheduleRows(f).length,0);
 const text=await notice.innerText();
 assert.match(text,holiday?/가상 임시 휴진.*휴진/:/가상 야간 진료.*20:00–08:00.*다음 날.*휴게 45분/);
 const kind=p.locator('dialog [name=kind]'),end=p.locator('dialog [name=end]'),rest=p.locator('dialog [name=rest]'),overnight=p.locator('dialog [name=overnight]');
 const initial={end:await end.inputValue(),rest:await rest.inputValue()};
 assert.equal(await overnight.isChecked(),false);
 await p.getByRole('button',{name:'병원 기준 적용',exact:true}).click();
 assert.equal(await kind.inputValue(),holiday?'holiday':'work');
 if(!holiday){
  assert.equal(await start.inputValue(),'20:00');
  assert.equal(await end.inputValue(),'08:00');
  assert.equal(await rest.inputValue(),'45');
  assert.equal(await overnight.isChecked(),true);
  await rest.fill('30');
 }
 assert.equal(scheduleRows(f).length,0);
 await p.getByRole('button',{name:'직전 입력으로 되돌리기',exact:true}).click();
 assert.equal(await kind.inputValue(),'work');
 assert.equal(await start.inputValue(),'10:45');
 assert.equal(await end.inputValue(),initial.end);
 assert.equal(await rest.inputValue(),holiday?initial.rest:'30');
 assert.equal(await overnight.isChecked(),false);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
});

for(const width of [390,1440])test('leave correction can select and clear only editable dates '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11';
 const dates=[month+'-30','2026-12-01','2026-12-02','2026-12-03'];
 for(const date of dates)await f.post(schedule(date));
 await f.post({action:'leave.submit',userId:'staff',type:'other',category:'parental',paid:'review',part:'full',days:dates.map(date=>({date,scheduleRevision:1}))});
 const readClosed=()=>f.api('GET',null,'settings=operations&month='+month),closing=await readClosed();
 await f.post({action:'month.close',month,revision:closing.revision,token:closing.token,reason:'가상 마감',ackIssues:true});
 const before=(await readClosed()).snapshot;
 await refreshDay(p,dates[1]);
 const panel=p.locator('.att-leave-panel details');
 await panel.locator('summary').click();
 await panel.getByRole('button',{name:'상세',exact:true}).click();
 const d=p.locator('dialog'),inputs=d.locator('[data-adjust-date]');
 const all=d.getByRole('button',{name:'정정 가능한 날짜 모두 선택',exact:true}),none=d.getByRole('button',{name:'선택 해제',exact:true});
 const selected=d.locator('[data-adjust-date]:checked'),save=d.locator('[type=submit]');
 await all.waitFor();
 assert.equal(await inputs.count(),3);
 assert.equal(await d.locator('[data-adjust-dates]').getByText(dates[0],{exact:true}).count(),0);
 assert.equal(await none.isDisabled(),true);
 await all.click();
 await d.locator('[data-adjust-count]').getByText('3일 선택',{exact:true}).waitFor();
 assert.equal(await selected.count(),3);
 assert.equal(await all.isDisabled(),true);
 assert.equal(await save.isDisabled(),true);
 await none.click();
 assert.equal(await selected.count(),0);
 await all.click();
 await d.getByRole('checkbox',{name:new RegExp(dates[2])}).uncheck();
 await d.locator('[name=leaveDisposition]').selectOption('pay');
 await d.locator('[name=leavePay]').selectOption('paid');
 assert.equal(await save.isDisabled(),true);
 const reason=d.locator('[name=decisionReason]');
 await reason.fill('가상 유급 확인');
 await d.locator('[data-leave-review-retry]').click();
 await d.locator('[data-adjust-all]:enabled').waitFor();
 assert.equal(await selected.count(),2);
 assert.equal(await reason.inputValue(),'가상 유급 확인');
 assert.deepEqual(Array.from((await f.api()).leaves,row=>row.paid),['review','review','review']);
 await save.click();
 await d.waitFor({state:'detached'});
 assert.deepEqual(Array.from((await f.api()).leaves,row=>row.paid),['paid','review','paid']);
 assert.deepEqual((await readClosed()).snapshot,before);
});

for(const width of [390,1440])test('settlement reference shows overnight times and updates without replacing entries '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 const startAt=date+'T13:00:00.000Z',endAt=date+'T21:00:00.000Z';
 const inAt=date+'T13:10:00.000Z',outAt=date+'T21:20:00.000Z';
 const breaks=[{start:date+'T17:25:00.000Z',end:date+'T17:55:00.000Z'}];
 await f.post({...schedule(date),startAt,endAt,breakMinutes:30});
 await f.post({...record(date),inAt,outAt,breakMinutes:30,breaks});
 await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog');
 await d.locator('[data-ops-record]').click();
 const details=d.locator('[data-ops-time-details]'),save=d.locator('[type=submit]');
 assert.equal(await details.evaluate(node=>node.open),false);
 await details.locator('summary').click();
 const displayed=await details.innerText();
 assert.match(displayed,/예정 근무 2026-12-07 22:00 ~ 2026-12-08 06:00/);
 assert.match(displayed,/실제 출퇴근 2026-12-07 22:10 ~ 2026-12-08 06:20/);
 assert.match(displayed,/2026-12-08 02:25 ~ 2026-12-08 02:55/);
 assert.equal(await save.isDisabled(),true);
 await d.locator('[name=dayType]').selectOption('work');
 await d.locator('[name=overtime]').fill('15');
 await d.locator('[name=holiday]').fill('0');
 const reason=d.locator('[name=opsReason]');
 await reason.fill('가상 야간 정산 확인');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),0);
 await f.post({...record(date),inAt,outAt:date+'T21:50:00.000Z',breakMinutes:30,breaks,revision:1});
 await save.click();
 await d.locator('[data-ops-rebase]').click();
 assert.equal(await details.evaluate(node=>node.open),true);
 assert.match(await details.innerText(),/2026-12-08 06:50/);
 assert.equal(await d.locator('[name=overtime]').inputValue(),'15');
 assert.equal(await reason.inputValue(),'가상 야간 정산 확인');
 await save.click();
 await d.locator('[data-ops-record]').waitFor();
 const state=await f.api('GET',null,'month=2026-12&settings=operations');
 assert.equal(state.items[0].review.overtime,15);
 assert.equal(state.items[0].breaks[0].start,breaks[0].start);
});

for(const width of [390,1440])test('closed settlement details show only the selected frozen round '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-11',date=month+'-27';
 const read=()=>f.api('GET',null,'settings=operations&month='+month);
 const close=async()=>{
  const state=await read();
  await f.post({action:'month.close',month,revision:state.revision,token:state.token,reason:'가상 마감',ackIssues:true});
  return await read();
 };
 const firstBreak={start:date+'T16:30:00.000Z',end:date+'T17:00:00.000Z'};
 const secondBreak={start:date+'T17:20:00.000Z',end:date+'T17:50:00.000Z'};
 await f.post({...schedule(date),startAt:date+'T13:00:00.000Z',endAt:date+'T21:00:00.000Z',breakMinutes:30});
 const firstRecord={...record(date),inAt:date+'T13:10:00.000Z',outAt:date+'T21:30:00.000Z',breakMinutes:30,breaks:[firstBreak]};
 await f.post(firstRecord);
 const first=await close();
 await f.post({action:'month.reopen',month,revision:first.revision,reason:'가상 마감 해제'});
 await f.post({...firstRecord,outAt:date+'T21:45:00.000Z',breaks:[secondBreak],revision:1});
 const latest=await close();
 await p.locator('[data-month]').fill(month);
 await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog'),live=d.locator('[data-ops-settlement-rows] [data-ops-frozen-detail]');
 assert.equal(await d.locator('[data-ops-record]').count(),0);
 await live.locator('summary').click();
 await live.getByText(/2026-11-28 06:45/).waitFor();
 await live.getByText(/2026-11-28 02:20 ~ 2026-11-28 02:50/).waitFor();
 const archives=d.locator('[data-ops-archives]');
 await archives.locator(':scope > summary').click();
 const older=archives.locator('[data-ops-archive-version="0"]');
 await older.locator(':scope > summary').click();
 const detail=older.locator('[data-ops-frozen-detail]');
 await detail.locator('summary').click();
 await detail.getByText(/예정 근무 2026-11-27 22:00 ~ 2026-11-28 06:00/).waitFor();
 await detail.getByText(/2026-11-28 06:30/).waitFor();
 await detail.getByText(/2026-11-28 01:30 ~ 2026-11-28 02:00/).waitFor();
 assert.doesNotMatch(await detail.innerText(),/06:45|02:50/);
 assert.equal(await d.locator('[type=submit]').isVisible(),false);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),0);
 assert.deepEqual((await read()).snapshot,latest.snapshot);
});
test('employee can read only their own frozen settlement detail',async t=>{
 const f=await fixture(t,390,'staff'),p=f.p,month='2026-11',date=month+'-27';
 const query='https://test.invalid/attendance?settings=operations&month='+month;
 const post=body=>f.c.staffAttendance(new Request(query,{method:'POST',body:JSON.stringify({requestKey:'frozen-seed-'+crypto.randomUUID(),...body})}),f.env,f.owner);
 for(const userId of ['staff','vet']){
  await post({...schedule(date),userId});
  await post({...record(date),userId});
 }
 const state=await f.c.staffAttendance(new Request(query),f.env,f.owner);
 await post({action:'month.close',month,revision:state.revision,token:state.token,reason:'가상 마감',ackIssues:true});
 await p.locator('[data-month]').fill(month);
 await p.locator('[data-month]').dispatchEvent('change');
 await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog'),details=d.locator('[data-ops-frozen-detail]');
 await details.locator('summary').click();
 await details.getByText(/실제 출퇴근/).waitFor();
 assert.equal(await details.count(),1);
 assert.doesNotMatch(await d.innerText(),/시험 수의사/);
 assert.equal(await d.locator('[data-ops-close],[data-ops-archives]').count(),0);
});

for(const width of [390,1440])test('workday reassignment returns to the previous calendar without another write '+width,async t=>{
 const f=await fixture(t,width),p=f.p,source='2026-12-01',target='2026-11-30';
 const inAt=target+'T16:00:00.000Z',outAt=target+'T21:00:00.000Z';
 await f.post({...record(source),inAt,outAt,breakMinutes:0});
 await f.post({...schedule(target),startAt:target+'T12:00:00.000Z',endAt:outAt,breakMinutes:0});
 await refreshDay(p,source);
 const filter=p.locator('[data-roster-filter]'),staff=p.locator('[data-user]'),month=p.locator('[data-month]');
 if(width===1440){
  await staff.selectOption('staff');
  await p.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled);
 }
 const originalStaff=await staff.inputValue();
 await filter.selectOption('unregistered');
 const reopen=p.getByRole('button',{name:'이전 조회로 돌아가기',exact:true});
 assert.equal(await reopen.count(),0);
 await p.locator('[data-reassign]').click();
 const d=p.locator('dialog');
 const save=d.getByRole('button',{name:'근무일 정정 저장',exact:true});
 await d.locator('[name=reassignReason]').fill('가상 야간 근무일 확인 후 정정');
 await save.click();
 await p.locator('[data-day-details]').getByText(/2026-11-30 · 근태 상세/).waitFor();
 assert.equal(await month.inputValue(),'2026-11');
 assert.equal(await staff.inputValue(),'staff');
 assert.equal(await filter.inputValue(),'');
 if(width===390){
  await p.route(url=>url.pathname.endsWith('/attendance')&&url.searchParams.get('month')==='2026-12'&&!url.searchParams.has('userId'),
   route=>route.fulfill({status:503,json:{error:'가상 조회 연결 오류'}}),{times:1});
  await reopen.click();
  await p.locator('.att-status').filter({hasText:'가상 조회 연결 오류'}).waitFor();
  assert.equal(await reopen.isEnabled(),true);
 }
 await reopen.click();
 await p.locator('[data-day-details]').getByText(/2026-12-01 · 근태 상세/).waitFor();
 assert.equal(await month.inputValue(),'2026-12');
 assert.equal(await staff.inputValue(),originalStaff);
 assert.equal(await filter.inputValue(),'unregistered');
 await reopen.waitFor({state:'detached'});
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.day),source);
 const row=(await f.api('GET',null,'month=2026-11')).items[0];
 assert.equal(row.work_date,target);
 assert.equal(row.in_at,inAt);
 assert.equal(row.out_at,outAt);
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),1);
});

for(const width of [390,1440])test('settlement receipt survives a failed list read and retry without a second write '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 for(const userId of ['staff','vet']){
  await f.post({...schedule(date),userId});await f.post({...record(date),userId});
 }
 await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog'),status=d.locator('[data-ops-state]');
 await d.locator('[data-ops-employee]').selectOption('staff');
 await d.locator('[data-ops-pending-only]').check();
 await d.locator('[data-ops-record]').click();
 await d.locator('[name=dayType]').selectOption('work');
 await d.locator('[name=overtime]').fill('15');
 await d.locator('[name=holiday]').fill('0');
 const confirmReason=d.locator('[name=opsReason]'),save=d.locator('[type=submit]');
 assert.equal(await save.isDisabled(),true);
 await confirmReason.fill('가상 정산 확인');
 const isList=url=>url.pathname.endsWith('/attendance')&&url.searchParams.get('settings')==='operations';
 await p.route(isList,route=>route.fulfill({status:503,json:{error:'가상 정산 목록 연결 오류'}}),{times:2});
 await save.click();
 const retry=d.getByRole('button',{name:'목록 다시 불러오기',exact:true});
 const receipt='정산은 저장됐습니다. 목록만 다시 불러와 주세요.';
 await status.filter({hasText:receipt}).waitFor();
 assert.equal(await retry.evaluate(el=>el===document.activeElement),true);
 assert.equal(await save.isVisible(),false);
 const read=()=>f.api('GET',null,'settings=operations&month=2026-12');
 assert.equal((await read()).items.find(row=>row.userId==='staff').review.overtime,15);
 await retry.click();
 await status.filter({hasText:receipt}).waitFor();
 await retry.click();
 await status.filter({hasText:'정산을 저장했습니다. 목록을 갱신했습니다.'}).waitFor();
 assert.equal(await d.locator('[data-ops-employee]').inputValue(),'staff');
 assert.equal(await d.locator('[data-ops-pending-only]').isChecked(),true);
 await d.locator('[data-ops-settlement-rows]').getByText('미확정·재확인할 정산 기록이 없습니다.',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),1);
});

for(const width of [390,1440])test('settlement focus moves to the next pending row without opening it '+width,async t=>{
 const f=await fixture(t,width),p=f.p,dates=['2026-12-06','2026-12-07'];
 for(const date of dates){await f.post(schedule(date));await f.post(record(date));}
 await refreshDay(p,dates[0]);await p.locator('[data-operations]').click();
 const d=p.locator('dialog'),actions=d.locator('[data-ops-record]'),status=d.locator('[data-ops-state]');
 await d.locator('[data-ops-employee]').selectOption('staff');
 await d.locator('[data-ops-pending-only]').check();
 const row=date=>d.locator('[data-ops-settlement-rows] tr').filter({hasText:date});
 const complete=async date=>{
  await row(date).locator('[data-ops-record]').press('Enter');
  await d.locator('[name=dayType]').selectOption('work');
  await d.locator('[name=overtime]').fill('15');
  await d.locator('[name=holiday]').fill('0');
  await d.locator('[name=opsReason]').fill('가상 연속 정산 확인');
  await d.locator('[type=submit]').press('Enter');
 };
 if(width===390)await p.route(url=>url.pathname.endsWith('/attendance')&&url.searchParams.get('settings')==='operations',
  route=>route.fulfill({status:503,json:{error:'가상 목록 연결 오류'}}),{times:1});
 await complete(dates[0]);
 if(width===390)await d.getByRole('button',{name:'목록 다시 불러오기',exact:true}).press('Enter');
 await row(dates[1]).locator('[data-ops-record]').waitFor();
 assert.equal(await actions.count(),1);
 assert.equal(await actions.first().evaluate(el=>document.activeElement===el),true);
 assert.equal(await d.locator('[name=opsReason]').count(),0);
 assert.equal(await d.locator('[data-ops-pending-only]').isChecked(),true);
 assert.equal(await d.locator('[data-ops-employee]').inputValue(),'staff');
 const writes=()=>p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length);
 assert.equal(await writes(),1);
 await complete(dates[1]);
 await d.locator('[data-ops-settlement-rows]').getByText('미확정·재확인할 정산 기록이 없습니다.',{exact:true}).waitFor();
 assert.equal(await status.evaluate(el=>document.activeElement===el),true);
 assert.equal(await writes(),2);
});

for(const width of [390,1440])test('long leave list return keeps drafts and only asks before discarding '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-10',other='2027-01-10';
 const read=()=>f.api('GET',null,'settings=operations&month=2026-12');
 for(const [from,returnOn] of [[date,'2026-12-20'],[other,'2027-01-20']]){
  await f.post({action:'leave.period.save',revision:(await read()).profileRevision,
   period:{userId:'staff',from,returnOn,category:'other',paid:'review'},reason:'가상 초기 기록'});
 }
 await refreshDay(p,date);await p.locator('[data-long-leave]').click();
 const d=p.locator('.att-dialog'),editor=d.locator('[data-period-editor]'),reason=editor.locator('[name=periodReason]');
 const back=editor.locator('[data-period-back]'),discard=editor.locator('[data-period-discard]'),end=editor.locator('[name=periodReturn]');
 const row=day=>d.locator('[data-period-list] p').filter({hasText:day}).locator('[data-period-edit]');
 await d.locator('[name=periodUser]').selectOption('staff');
 await row(date).click();
 assert.equal(await discard.isVisible(),false);
 await back.click();
 assert.equal(await p.locator('dialog[open]').count(),1);
 assert.equal(await row(date).evaluate(el=>el===document.activeElement),true);
 await row(date).click();
 await end.fill('2026-12-21');await reason.fill('가상 첫 기간 사유');
 await back.click();
 await reason.waitFor({state:'detached'});
 assert.equal(await p.locator('dialog[open]').count(),1);
 assert.equal(await row(date).innerText(),'작성 이어서');
 await row(other).click();
 await end.fill('2027-01-22');await reason.fill('가상 두 번째 기간 사유');
 await back.click();
 await row(date).click();
 await back.waitFor();
 await d.getByText('이 휴직 기간의 작성 내용을 이어서 작성합니다.',{exact:true}).waitFor();
 assert.equal(await end.inputValue(),'2026-12-21');
 assert.equal(await reason.inputValue(),'가상 첫 기간 사유');
 await discard.click();
 await p.getByText('이 휴직 기간의 작성 내용을 버릴까요?',{exact:true}).waitFor();
 await p.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await reason.inputValue(),'가상 첫 기간 사유');
 await discard.click();
 await p.locator('dialog').last().getByRole('button',{name:'작성 내용 버리기',exact:true}).click();
 await reason.waitFor({state:'detached'});
 assert.equal(await row(date).innerText(),'수정');
 assert.equal(await row(other).innerText(),'작성 이어서');
 await d.locator('[data-close]').click();
 await p.getByText('작성한 내용을 닫을까요?',{exact:true}).waitFor();
 await p.getByRole('button',{name:'취소',exact:true}).click();
 await row(other).click();
 await d.getByText('이 휴직 기간의 작성 내용을 이어서 작성합니다.',{exact:true}).waitFor();
 assert.equal(await end.inputValue(),'2027-01-22');
 assert.equal(await reason.inputValue(),'가상 두 번째 기간 사유');
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.equal((await read()).staffLeavePeriods.find(row=>row.from===date).returnOn,'2026-12-20');
 assert.equal((await read()).staffLeavePeriods.find(row=>row.from===other).returnOn,'2027-01-20');
});

for(const width of [390,1440])test('long leave keeps separate drafts for periods of the same employee '+width,async t=>{
 const f=await fixture(t,width),p=f.p,month='2026-12';
 const read=()=>f.api('GET',null,'settings=operations&month='+month);
 const write=async period=>f.post({action:'leave.period.save',revision:(await read()).profileRevision,period,reason:'가상 기간 등록'});
 const first={userId:'staff',from:'2026-12-10',returnOn:'2026-12-20',category:'other',paid:'review'};
 const second={...first,from:'2027-01-10',returnOn:'2027-01-20'};
 await write(first);await write(second);
 await refreshDay(p,first.from);await p.locator('[data-long-leave]').click();
 const d=p.locator('dialog'),employee=d.locator('[name=periodUser]'),reason=d.locator('[name=periodReason]'),end=d.locator('[name=periodReturn]');
 const status=d.locator('[data-period-status]');
 await employee.selectOption('staff');
 const edit=period=>d.locator('[data-period-list] p').filter({hasText:period.from}).locator('[data-period-edit]');
 await edit(first).click();await end.fill('2026-12-21');await reason.fill('가상 첫 기간 사유');
 await edit(second).click();await end.fill('2027-01-22');await reason.fill('가상 두 번째 기간 사유');
 assert.match(await edit(first).innerText(),/작성 이어서/);
 await edit(first).click();
 await status.filter({hasText:'이 휴직 기간의 작성 내용을 이어서 작성합니다.'}).waitFor();
 assert.equal(await end.inputValue(),'2026-12-21');
 assert.equal(await reason.inputValue(),'가상 첫 기간 사유');
 const savedSecond=(await read()).staffLeavePeriods.find(row=>row.from===second.from);
 await write({...second,id:savedSecond.id,returnOn:'2027-01-25'});
 await edit(second).click();
 const comparison=d.locator('[data-conflict]');
 await comparison.getByText('2027-01-25',{exact:true}).waitFor();
 assert.equal(await end.inputValue(),'2027-01-22');
 assert.equal(await reason.inputValue(),'가상 두 번째 기간 사유');
 const save=d.locator('[type=submit]');
 assert.equal(await save.isDisabled(),true);
 await comparison.locator('[data-period-choice=returnOn]').selectOption('mine');
 await comparison.locator('[data-period-rebase]').click();
 await save.click();
 await status.filter({hasText:'장기 휴직을 저장했습니다.'}).waitFor();
 await edit(first).click();
 await status.filter({hasText:'작성 내용을 이어서 작성합니다.'}).waitFor();
 assert.equal(await end.inputValue(),'2026-12-21');
 assert.equal(await reason.inputValue(),'가상 첫 기간 사유');
 const final=(await read()).staffLeavePeriods;
 assert.equal(final.find(row=>row.from===first.from).returnOn,first.returnOn);
 assert.equal(final.find(row=>row.from===second.from).returnOn,'2027-01-22');
 assert.equal(await p.evaluate(()=>calls.filter(call=>call.o.method==='POST').length),1);
});

for(const width of [390,1440])test('restoration checks collision before asking for a reason and keeps a draft through comparison '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07',replacement={...record(date),outAt:date+'T11:00:00.000Z',recordId:null};
 await f.post(record(date));
 const original=(await f.api()).items[0];
 await f.post({action:'record.void',id:original.id,revision:original.revision,reason:'가상 무효 사유'});
 await refreshDay(p,date);
 await p.locator('[data-att-restore]').click();
 const dialog=p.locator('dialog.att-dialog'),reason=dialog.locator('[name=attendanceReason]'),submit=dialog.locator('[type=submit]');
 await reason.fill('가상 복원 사유');
 const writes=()=>p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length);
 assert.equal(await writes(),0);
 await f.post(replacement);
 const before=await f.api();
 await submit.click();
 await dialog.getByText('2026-12-07 · 현재 출퇴근 기록',{exact:true}).waitFor();
 assert.match(await dialog.locator('[data-conflict]').innerText(),/20:00/);
 assert.equal(await reason.inputValue(),'가상 복원 사유');
 assert.equal(await submit.isVisible(),false);
 await dialog.getByRole('button',{name:'현재 출퇴근 기록 열기',exact:true}).click();
 await p.locator('[data-day-details]').getByText(/퇴근.*20:00/).waitFor();
 await p.locator('[data-own-return]').click();
 await dialog.getByText('2026-12-07 · 현재 출퇴근 기록',{exact:true}).waitFor();
 assert.equal(await reason.inputValue(),'가상 복원 사유');
 assert.equal(await writes(),1);
 assert.deepEqual((await f.api()).items,before.items);
 assert.deepEqual((await f.api()).voided,before.voided);
});

for(const width of [390,1440])test('rejected correction starts from latest punches and submits only selected changes for approval '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p,date='2026-12-07';
 const asOwner=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 await asOwner(record(date));
 await f.post({...record(date),action:'request.submit',revision:1,outAt:date+'T12:00:00.000Z',note:'가상 기존 요청 메모',reason:'가상 최초 사유'});
 const first=(await f.api()).requests[0];
 await asOwner({action:'request.reject',id:first.id,revision:first.revision,reason:'가상 퇴근 확인 요청'});
 await refreshDay(p,date);
 await p.locator('[data-request-view]').click();
 const dialog=p.getByRole('dialog');
 await dialog.getByText('처리 안내: 가상 퇴근 확인 요청',{exact:true}).waitFor();
 await asOwner({...record(date),revision:1,outAt:date+'T11:00:00.000Z',note:'가상 최신 기록 메모'});
 await p.evaluate(()=>{const fetcher=window.fetch;let once=true;window.fetch=(url,options)=>{
  if(once&&String(url).includes('/attendance?month=')){once=false;return Promise.reject(Error('가상 연결 오류'));}
  return fetcher(url,options);
 };});
 const reuse=dialog.getByRole('button',{name:'최신 기록으로 다시 작성'});
 await reuse.click();
 await dialog.locator('[data-own-request-status]').filter({hasText:'가상 연결 오류'}).waitFor();
 await reuse.click();
 await dialog.getByText('반려된 요청과 최신 기록 비교',{exact:true}).waitFor();
 assert.match(await dialog.locator('[data-withdrawn-comparison]').innerText(),/가상 퇴근 확인 요청/);
 assert.equal(await dialog.locator('[name=outAt]').inputValue(),date+'T20:00');
 assert.equal(await dialog.locator('[name=note]').inputValue(),'가상 최신 기록 메모');
 assert.equal(await dialog.locator('[name=reason]').inputValue(),'');
 const importButton=dialog.getByRole('button',{name:'선택 항목 가져오기'});
 assert.equal(await importButton.isDisabled(),true);
 await dialog.getByRole('checkbox',{name:'퇴근 일시',exact:true}).check();
 await importButton.click();
 assert.equal(await dialog.locator('[name=outAt]').inputValue(),date+'T21:00');
 assert.equal(await dialog.locator('[name=note]').inputValue(),'가상 최신 기록 메모');
 await dialog.locator('[name=reason]').fill('가상 새 요청 사유');
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 const result=await f.api(),next=result.requests.find(request=>request.status==='pending'),prior=result.requests.find(request=>request.id===first.id);
 assert.equal(prior.status,'rejected');
 assert.equal(prior.reason,'가상 최초 사유');
 assert.equal(prior.decision,'가상 퇴근 확인 요청');
 assert.equal(next.reason,'가상 새 요청 사유');
 assert.equal(next.proposal.outAt,date+'T12:00:00.000Z');
 assert.equal(next.proposal.note,'가상 최신 기록 메모');
 assert.equal(result.items[0].out_at,date+'T11:00:00.000Z');
 assert.deepEqual(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body).action)),['request.submit']);
});

for(const width of [390,1440])test('roster receipt keeps the unregistered filter and can open the newly saved schedule '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await seedRoster(f);
 const hours=hospitalHours();
 hours.exceptions=[{date,kind:'work',label:'가상 예외 운영',start:'12:00',end:'18:00',rest:30,overnight:false}];
 await putHours(f,hours);await refreshDay(p,date);
 const roster=p.locator('[data-roster]'),filter=p.locator('[data-roster-filter]'),receipt=roster.locator('[data-roster-receipt]');
 const before=scheduleRows(f),punches=f.sqlite.prepare('SELECT * FROM care_staff_attendance').all();
 await filter.selectOption('unregistered');
 await roster.locator('[data-roster-plan="staff"]').click();
 const dialog=p.getByRole('dialog');
 await dialog.locator('[data-prefill]').filter({hasText:'가상 예외 운영'}).waitFor();
 await dialog.locator('[type=submit]').click();await dialog.waitFor({state:'detached'});
 await receipt.getByText('시험 직원 · 12:00~18:00 근무표 등록 완료',{exact:true}).waitFor();
 assert.equal(await filter.inputValue(),'unregistered');
 assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),date);
 await p.evaluate(()=>{
  const request=adapter.request;let fail=true;
  adapter.request=async(path,options)=>{
   if(fail&&path==='/attendance?month=2026-12'&&!options?.method){fail=false;throw Error('가상 목록 연결 오류');}
   return request(path,options);
  };
 });
 const open=receipt.getByRole('button',{name:'저장한 근무표 열기',exact:true});
 await open.click();await receipt.getByText(/최신 근무표를 불러오지 못했습니다/).waitFor();
 assert.equal(await filter.inputValue(),'unregistered');
 await open.click();
 await dialog.getByRole('heading',{name:'직원 근무표 수정'}).waitFor();
 assert.equal(await dialog.locator('[name=start]').inputValue(),'12:00');
 assert.equal(await dialog.locator('[name=end]').inputValue(),'18:00');
 assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
 await dialog.locator('[data-close]').click();
 assert.equal(await filter.inputValue(),'unregistered');
 assert.ok(await open.evaluate(button=>button===document.activeElement));
 assert.deepEqual(scheduleRows(f).filter(row=>row.user_id!=='staff'),before);
 assert.deepEqual(f.sqlite.prepare('SELECT * FROM care_staff_attendance').all(),punches);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),1);
});

for(const width of [390,1440])test('weekly schedule preview reveals a failed lookup and retries without changing the draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 await f.post(schedule(date));
 await refreshDay(p,date);
 await p.evaluate(()=>{
  const original=adapter.request;window.weeklyAttempts=0;
  adapter.request=async(path,options)=>{
   if(path.includes('settings=weekly&schedulePreview=1')&&++window.weeklyAttempts===1)throw Error('가상 주간 조회 실패');
   return original(path,options);
  };
 });
 await p.locator('[data-plan-edit="staff"]').click();
 const dialog=p.locator('.att-dialog'),end=dialog.locator('[name=end]'),save=dialog.locator('[type=submit]');
 await end.fill('19:30');
 const retry=dialog.getByRole('button',{name:'다시 확인',exact:true});
 await retry.waitFor();
 const heading=dialog.locator('summary').filter({hasText:'변경 후 주간 근무시간'});
 assert.match(await heading.innerText(),/조회 실패/);
 assert.equal(await retry.evaluate(el=>el.closest('details').open),true);
 assert.ok(await save.isEnabled());
 assert.equal(await end.inputValue(),'19:30');
 await retry.click();
 await heading.filter({hasText:/· 1건/}).waitFor();
 assert.equal(await p.evaluate(()=>window.weeklyAttempts),2);
 assert.equal(await end.inputValue(),'19:30');
 assert.equal(await dialog.locator('[name=employee]').inputValue(),'staff');
 assert.equal(await dialog.locator('[name=from]').inputValue(),date);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 assert.equal(scheduleRows(f)[0].end_at,date+'T09:00:00.000Z');
});

for(const width of [390,1440])test('work time review initially compares overnight planned and actual times without changing the approval '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-12-07';
 const original={...record(date),inAt:date+'T11:30:00.000Z',outAt:date+'T21:15:00.000Z',breakMinutes:45};
 await f.post({...schedule(date),startAt:date+'T11:00:00.000Z',endAt:date+'T20:00:00.000Z',breakMinutes:30});
 await f.post(original);
 await refreshDay(p,date);
 await p.locator('[data-review]').click();
 const dialog=p.locator('.att-dialog'),summary=dialog.locator('[data-review-values]');
 const cells=label=>summary.getByRole('row').filter({has:p.getByRole('rowheader',{name:label,exact:true})}).getByRole('cell').allTextContents();
 await summary.getByRole('columnheader',{name:'예정 근무표',exact:true}).waitFor();
 assert.deepEqual(await cells('출근'),['2026-12-07 20:00','2026-12-07 20:30']);
 assert.deepEqual(await cells('퇴근'),['2026-12-08 05:00','2026-12-08 06:15']);
 assert.deepEqual(await cells('휴게'),['30분','45분']);
 assert.equal((await f.api()).items[0].calculation.confirmed,false);
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').length),0);
 await dialog.locator('[type=submit]').click();
 await dialog.waitFor({state:'detached'});
 const stored=(await f.api()).items[0];
 assert.equal(stored.calculation.confirmed,true);
 assert.equal(stored.in_at,original.inAt);
 assert.equal(stored.out_at,original.outAt);
 assert.equal(stored.break_minutes,45);
 assert.deepEqual(await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body).action)),['record.review']);
});

for(const width of [390,1440])test('rejected leave starts a fresh request with no dates selected and uses the current schedule '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p,first='2026-12-10',last='2026-12-12';
 const asOwner=body=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,f.owner);
 for(const date of [first,last])await asOwner(schedule(date));
 await f.post({action:'leave.submit',type:'sick',part:'full',days:[first,last].map(date=>({date,scheduleRevision:1})),reason:'가상 최초 병가 사유'});
 const group=(await f.api()).leaves[0].groupId,details=await f.api('GET',null,'leaveGroup='+encodeURIComponent(group));
 await asOwner({action:'leave.reject',groupId:group,versions:details.leaves.map(l=>({id:l.id,revision:l.revision})),schedules:details.plans.map(plan=>({date:plan.work_date,revision:plan.revision})),reason:'가상 신청일 재확인'});
 await refreshDay(p,first);
 const history=p.locator('.att-leave-panel');
 if(!await history.evaluate(el=>el.open))await history.locator('summary').click();
 await history.locator('[data-leave-group="'+group+'"]').click();
 const dialog=p.locator('dialog.att-dialog');
 await dialog.getByText('처리 안내: 가상 신청일 재확인',{exact:true}).waitFor();
 await asOwner({...schedule(first),revision:1,kind:'holiday',startAt:'',endAt:'',breakMinutes:0});
 await dialog.getByRole('button',{name:'반려된 휴가 다시 작성',exact:true}).click();
 await dialog.locator('[data-leave-day="'+last+'"]').waitFor();
 assert.equal(await dialog.locator('[name=leaveKind]').inputValue(),'sick');
 assert.equal(await dialog.locator('[name=leaveReason]').inputValue(),'가상 최초 병가 사유');
 assert.equal(await dialog.locator('[name=from]').inputValue(),first);
 assert.equal(await dialog.locator('[name=to]').inputValue(),last);
 assert.equal(await dialog.locator('[data-leave-day]:checked').count(),0);
 assert.ok(await dialog.locator('[data-leave-day="'+first+'"]').isDisabled());
 assert.equal(await dialog.locator('[data-leave-preview]').getByText('이전 신청 날짜',{exact:true}).count(),2);
 const save=dialog.locator('[type=submit]');
 assert.ok(await save.isDisabled());
 await dialog.locator('[name=leaveReason]').fill('가상 다시 작성한 병가 사유');
 await dialog.locator('[data-leave-day="'+last+'"]').check();
 await save.click();
 await dialog.waitFor({state:'detached'});
 const data=await f.api(),latest=data.leaves.find(x=>x.status==='pending');
 assert.equal(latest.date,last);
 assert.equal(latest.reason,'가상 다시 작성한 병가 사유');
 assert.notEqual(latest.groupId,group);
 assert.deepEqual(Array.from(data.leaves.filter(x=>x.groupId===group),x=>x.status),['rejected','rejected']);
 assert.equal(data.plans.find(x=>x.work_date===last).kind,'work');
 const writes=await p.evaluate(()=>calls.filter(x=>x.o.method==='POST').map(x=>JSON.parse(x.o.body)));
 assert.equal(writes.length,1);
 assert.equal(writes[0].reapplyGroup,group);
});

for(const width of [390,1440])test('CLINIC notice acknowledges only after its attendance date loads '+width,async t=>{
 const f=await fixture(t,width,'staff'),p=f.p,date='2026-12-07';
 const [payload,calendar,clock]=await Promise.all([
  f.api(),f.api('GET',null,'month=2026-12&view=calendar'),f.api('GET',null,'settings=clock')
 ]);
 const notice={id:'synthetic-change',date,dates:[date],label:'가상 근무표 변경',read:false};
 await p.goto(url+'/index.html');
 await p.evaluate(({payload,calendar,clock,notice})=>{
  saasMode='auth';saasSessionMeta={id:'synthetic-attendance'};
  saasMe={role:'staff',clinic:{id:'synthetic',plan:'PRO'},user:{id:'staff'},permissions:{mode:'custom',keys:[]}};
  window.noticePosts=[];window.noticeMode='fail';
  saasRequest=async(path,options={})=>{
   if(path==='/saas/attendance?settings=notices')return {items:[{...notice,read:noticePosts.length>0}]};
   if(path.startsWith('/saas/attendance?month=')){
    const query=new URL(path,location.origin).searchParams,month=query.get('month');
    if(query.get('settings')==='clock')return clock;
    if(month==='2026-12'&&noticeMode==='fail')throw Object.assign(Error('가상 근태 조회 실패'),{status:503});
    const encoder=new TextEncoder();
    const stream=new ReadableStream({
     async start(controller){
      const send=(type,data)=>controller.enqueue(encoder.encode(JSON.stringify({type,data})+'\n'));
      send('calendar',{...calendar,month});
      if(month==='2026-12'&&noticeMode==='hold')await new Promise(resolve=>window.releaseNoticeDate=resolve);
      send('detail',{...payload,month});
      controller.close();
     }
    });
    return options.readResponse(new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}}));
   }
   if(path==='/saas/attendance'&&options.method==='POST'){noticePosts.push(JSON.parse(options.body));return {ok:true};}
   return {ok:true,items:[],runs:[],members:[],templates:[]};
  };
  showApp();
  toggleCareNotificationPanel(true);
 },{payload,calendar,clock,notice});
 const action=p.locator('[data-att-notice="synthetic-change"]');
 await action.click();
 await p.locator('[data-attendance-notices] [role=status]').getByText(/같은 알림을 눌러 다시 열 수 있습니다/).waitFor();
 assert.equal(await p.evaluate(()=>noticePosts.length),0);
 assert.match(await action.innerText(),/미확인/);
 await p.evaluate(()=>noticeMode='hold');
 await action.click();
 await p.waitForFunction(()=>!!window.releaseNoticeDate);
 await p.locator('#practice [data-month-preview="fresh"] [data-day="'+date+'"][disabled]').waitFor();
 assert.equal(await p.evaluate(()=>noticePosts.length),0);
 await p.evaluate(()=>{noticeMode='ok';releaseNoticeDate();});
 await action.getByText(/확인함 · 가상 근무표 변경/).waitFor();
 assert.match(await p.locator('#practice [data-day-heading]').innerText(),/12-07/);
 assert.deepEqual(await p.evaluate(()=>noticePosts.map(({id,action})=>({id,action}))),[{id:notice.id,action:'notice.read'}]);
});

for(const width of [390,1440])test('settlement refresh keeps same-month results read-only on connection failure and removes them when denied '+width,async t=>{
 const f=await fixture(t,width),p=f.p,date='2026-11-29';
 for(const userId of ['staff','vet']){
  await f.post({...schedule(date),userId});await f.post({...record(date),userId});
 }
 await p.locator('[data-month]').fill(date.slice(0,7));
 await p.locator('[data-month]').dispatchEvent('change');
 await p.locator('[data-day="'+date+'"]').waitFor();
 await refreshDay(p,date);
 await p.locator('[data-operations]').click();
 const d=p.locator('dialog'),employee=d.locator('[data-ops-employee]'),rows=d.locator('[data-ops-settlement-rows]');
 const status=d.locator('[data-ops-state]'),retry=d.locator('[data-ops-retry]');
 await employee.selectOption('staff');
 await d.locator('[data-ops-pending-only]').check();
 const isList=url=>url.pathname.endsWith('/attendance')&&url.searchParams.get('settings')==='operations';
 await p.route(isList,route=>route.fulfill({status:503,json:{error:'가상 연결 실패'}}),{times:1});
 await retry.click();
 await status.getByText(/이전 결과를 읽기 전용으로 표시합니다.*조회 시각/).waitFor();
 assert.match(await rows.innerText(),/시험 직원.*[\s\S]*2026-11-29/);
 assert.doesNotMatch(await rows.innerText(),/시험 수의사/);
 assert.equal(await employee.inputValue(),'staff');
 assert.equal(await d.locator('[data-ops-pending-only]').isChecked(),true);
 for(const action of ['record','close','export','list-export']){
  assert.equal(await d.locator('[data-ops-'+action+']').isDisabled(),true);
 }
 await retry.click();
 await p.waitForFunction(()=>document.querySelector('[data-ops-retry]').textContent==='최신 내용 조회'&&!document.querySelector('[data-ops-record]').disabled);
 assert.equal(await employee.inputValue(),'staff');
 assert.equal(await d.locator('[data-ops-pending-only]').isChecked(),true);
 await p.route(isList,route=>route.fulfill({status:403,json:{error:'가상 조회 권한 거부'}}),{times:1});
 await retry.click();
 await status.getByText('정산 목록을 조회할 권한이 없습니다.',{exact:true}).waitFor();
 assert.equal(await d.locator('[data-ops-settlement-rows],[data-ops-close],[data-ops-export],[data-ops-list-export]').count(),0);
 assert.doesNotMatch(await d.locator('[data-ops-summary]').innerText(),/시험 직원|시험 수의사/);
 assert.equal(await p.evaluate(()=>calls.filter(row=>row.o.method==='POST').length),0);
});

for(const width of [390,1440])test('leave adjustment refresh explains changed and closed selections without discarding the draft '+width,async t=>{
 const f=await fixture(t,width),p=f.p,closedMonth='2026-11';
 const dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03'];
 for(const date of dates)await f.post(schedule(date));
 const leave=await f.post({action:'leave.submit',userId:'staff',type:'other',category:'parental',paid:'review',part:'full',
  days:dates.map(date=>({date,scheduleRevision:1}))});
 const read=()=>f.api('GET',null,'leaveGroup='+encodeURIComponent(leave.groupId));
 const rows=(await read()).leaves;
 await refreshDay(p,dates[1]);
 const panel=p.locator('.att-leave-panel details');
 await panel.locator('summary').click();
 await panel.getByRole('button',{name:'상세',exact:true}).click();
 const d=p.locator('dialog'),changes=d.locator('[data-adjust-changes]'),save=d.locator('[type=submit]');
 const box=date=>d.getByRole('checkbox',{name:new RegExp(date)});
 await d.locator('[name=leaveAction]').selectOption('leave.adjust');
 for(const date of dates.slice(0,3))await box(date).check();
 await d.locator('[name=leaveDisposition]').selectOption('pay');
 await d.locator('[name=leavePay]').selectOption('paid');
 await d.locator('[name=decisionReason]').fill('유지할 가상 정정 사유');
 const changed=rows.find(row=>row.date===dates[1]);
 await f.post({action:'leave.adjust',groupId:leave.groupId,versions:[{id:changed.id,revision:changed.revision}],
  disposition:'pay',paid:'unpaid',reason:'다른 관리자 가상 변경'});
 const ops=await f.api('GET',null,'settings=operations&month='+closedMonth);
 await f.post({action:'month.close',month:closedMonth,revision:ops.revision,token:ops.token,reason:'다른 관리자 가상 마감',ackIssues:true});
 const archive=(await f.api('GET',null,'settings=operations&month='+closedMonth)).snapshot;
 await d.locator('[data-leave-review-retry]').click();
 await changes.getByText(dates[0]+' · 월 마감으로 정정할 수 없습니다.',{exact:true}).waitFor();
 await changes.getByText(new RegExp(dates[1]+' · 저장된 내용이 변경됐습니다')).waitFor();
 assert.equal(await box(dates[0]).count(),0);
 assert.equal(await box(dates[1]).isChecked(),false);
 assert.equal(await box(dates[2]).isChecked(),true);
 assert.equal(await box(dates[3]).isChecked(),false);
 assert.equal(await d.locator('[name=leavePay]').inputValue(),'paid');
 assert.equal(await d.locator('[name=decisionReason]').inputValue(),'유지할 가상 정정 사유');
 await box(dates[1]).check();
 assert.doesNotMatch(await changes.innerText(),new RegExp(dates[1]));
 await box(dates[1]).uncheck();
 await save.click();
 await d.waitFor({state:'detached'});
 const actual=(await read()).leaves;
 assert.deepEqual(Array.from(actual,row=>row.paid),['review','unpaid','paid','review']);
 assert.deepEqual((await f.api('GET',null,'settings=operations&month='+closedMonth)).snapshot,archive);
 assert.equal(await p.evaluate(()=>calls.filter(row=>row.o.method==='POST').length),1);
});

for(const [width,role] of [[390,'staff'],[1440,'owner']])test('attendance history opens the exact rejected or withdrawn request and restores the history filters '+width,async t=>{
 const f=await fixture(t,width,role),p=f.p,date='2026-12-07',origin='2026-12-08';
 const post=(actor,body)=>f.c.staffAttendance(new Request('https://test.invalid/attendance',{method:'POST',
  body:JSON.stringify({requestKey:crypto.randomUUID(),...body})}),f.env,actor);
 await post(f.owner,record(date));
 const times={...record(date),action:'request.submit',revision:1,outAt:date+'T10:30:00.000Z'};
 await post(f.staff,{...times,reason:'가상 철회한 첫 요청'});
 const first=f.sqlite.prepare("SELECT id,revision FROM care_staff_attendance_requests WHERE status='pending'").get();
 await post(f.staff,{action:'request.withdraw',id:first.id,revision:first.revision});
 await post(f.staff,{...times,reason:'가상 반려된 두 번째 요청'});
 const second=f.sqlite.prepare("SELECT id,revision FROM care_staff_attendance_requests WHERE status='pending'").get();
 await post(f.owner,{action:'request.reject',id:second.id,revision:second.revision,reason:'가상 관리자 반려 사유'});
 await refreshDay(p,origin);
 await p.locator('[data-history]').click();
 const history=p.locator('dialog.att-dialog').filter({has:p.getByRole('heading',{name:'출퇴근 변경 이력',exact:true})}),reportDate=history.getByLabel('조회 날짜');
 await reportDate.fill(date);await reportDate.dispatchEvent('change');
 if(role==='owner')await history.getByLabel('대상 직원').selectOption('staff');
 const details=p.locator('dialog.att-dialog').filter({has:p.getByRole('heading',{name:'제출한 정정 요청',exact:true})});
 await history.locator('[data-history-request="'+first.id+'"]').click();
 await details.getByText('사유: 가상 철회한 첫 요청',{exact:true}).waitFor();
 assert.doesNotMatch(await details.innerText(),/가상 반려된 두 번째 요청/);
 await details.getByRole('button',{name:'닫기',exact:true}).click();
 await history.locator('[data-history-request="'+second.id+'"]').waitFor();
 assert.equal(await reportDate.inputValue(),date);
 if(role==='owner')assert.equal(await history.getByLabel('대상 직원').inputValue(),'staff');
 await history.locator('[data-history-request="'+second.id+'"]').click();
 await details.getByText('처리 안내: 가상 관리자 반려 사유',{exact:true}).waitFor();
 assert.doesNotMatch(await details.innerText(),/가상 철회한 첫 요청/);
 assert.equal(await details.getByRole('button',{name:'요청 철회'}).isVisible(),false);
 const reapply=details.getByRole('button',{name:'최신 기록으로 다시 작성'});
 if(role==='staff'){
  await reapply.click();
  const draft=p.locator('dialog.att-dialog').filter({has:p.getByRole('heading',{name:'누락·정정 요청',exact:true})});
  await draft.locator('[data-withdrawn-comparison]').getByText('반려된 요청',{exact:true}).waitFor();
 }else{
  assert.equal(await reapply.isVisible(),false);
  await details.getByRole('button',{name:'닫기',exact:true}).click();
  await history.getByLabel('조회 날짜').waitFor();
  await history.getByRole('button',{name:'닫기',exact:true}).click();
  assert.equal(await p.locator('[data-day][aria-pressed=true]').getAttribute('data-day'),origin);
 }
 assert.equal(await p.evaluate(()=>calls.filter(row=>row.o.method==='POST').length),0);
 assert.deepEqual(f.sqlite.prepare('SELECT status FROM care_staff_attendance_requests ORDER BY rowid').all().map(x=>x.status),['withdrawn','rejected']);
});
