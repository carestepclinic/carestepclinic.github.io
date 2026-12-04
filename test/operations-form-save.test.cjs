const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve,extname}=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const root=resolve(__dirname,'..');let browser,server,origin;
function bootstrap(){
 window.calls=[];window.actor='review';window.delay=0;window.fail=false;window.pageFail=false;window.pageDelay=0;
 const today=new Date(Date.now()+32400000).toISOString().slice(0,10);window.scheduleRows=[{id:'s1',revision:1,template_id:'t1',active:true,body:{occurrence:'오전 오픈',assigneeId:'owner',frequency:'daily',start:today,weekdays:[],skipDates:[],templateRevision:1}}];
 window.courses=Array.from({length:4},(_,i)=>({id:'v'+i,course_id:'c'+i,current_version_id:'v'+i,title:'교육 '+i,category:'간호',kind:i===3?'sop':'education',version:1,status:'published',common:i!==3,owned:i===3,updated_at:today}));
 window.assignments=[{id:'a1',version_id:'v0',user_id:'owner',display_name:'김직원',title:'완료 교육',version:1,status:'published',completed_at:today,score:100},{id:'a2',version_id:'v1',user_id:'owner',display_name:'김직원',title:'기한 지난 교육',version:1,status:'published',due_date:'2020-01-01'},{id:'a3',version_id:'v2',user_id:'owner',display_name:'김직원',title:'학습 중 교육',version:1,status:'published',opened_at:today,due_date:'2099-01-01'}];
 window.training={actor:{userId:'owner',capabilities:{edit:true,review:true,manage:true}},courses,assignments,members:[{id:'owner',display_name:'김직원'},{id:'two',display_name:'박직원'},{id:'three',display_name:'이직원'}]};
 window.runs=Array.from({length:8},(_,i)=>({id:'r'+i,revision:1,status:'open',work_date:today,updated_at:today,assignee_name:'김직원',body:{title:'업무 '+i,occurrence:'오후',items:Array.from({length:15},(_,j)=>({text:'확인 항목 '+j,state:'pending',note:''})),handover:[]}}));
 const intake=(i)=>({id:'i'+i,created_at:'2026-10-'+(25-i)+'T01:00:00Z',patient_id:'p'+i,status:'new',body:{patientName:i===3?'이전 환자':'최근 환자 '+i,guardianName:'시험 보호자',purpose:'상담',symptoms:'시험 내용'},addenda:[]});
 const request=async(path,o={})=>{calls.push({path,method:o.method||'GET',body:o.body});const wait=delay;if(wait)await new Promise(r=>setTimeout(r,wait));if(fail)throw Error('시험 연결 실패');
 if(path==='/')return structuredClone(training);
 if(path.endsWith('/assign')&&o.method==='POST'){window.assignedBody=JSON.parse(o.body);return {ok:true,count:1};}
 if(path.startsWith('/versions/')&&o.method==='PUT'){window.savedSop=JSON.parse(o.body);return {ok:true};}if(path.startsWith('/versions/')){const c=courses.find(c=>path.endsWith(c.id));return {document:{...c,body:{sections:['clinical','nursing','counseling'].map(key=>({key,items:[{text:'교육 내용',sourceIds:[]}]})),quiz:[],gaps:[]},sources:[],editable:true,status:'draft',revision:1}};}
 if(path==='/assignments'&&o.method==='POST'){window.assignedBody=JSON.parse(o.body);return {ok:true};}
 if(path.startsWith('/operations/runs/')&&o.method==='PATCH'){const body=JSON.parse(o.body),r=runs.find(x=>path.endsWith(x.id));if(body.action==='check'&&window.failIndex===body.index)throw Error('시험 연결 실패');if(body.revision!==r.revision)throw Error('다른 직원이 변경했습니다.');r.revision++;if(body.action==='handover'){r.assignee_id=body.assigneeId;r.body.handover.push({note:body.note});}else r.body.items[body.index]={...r.body.items[body.index],state:body.state,note:body.note};return {ok:true,run:structuredClone(r)};}
 if(path==='/operations/sources')return {sources:[{id:'v3',title:'교육 3',version:1,items:['준비 확인','마감 확인']}]};
 if(path==='/operations/schedules'&&!o.method)return {items:structuredClone(scheduleRows)};
 if(path.startsWith('/operations/schedules/')&&o.method==='PUT'){const b=JSON.parse(o.body),row=scheduleRows.find(x=>path.endsWith(x.id));row.body={...b};row.active=true;row.issue='';row.revision++;return {ok:true,id:row.id};}
 if(path.startsWith('/operations/'))return structuredClone({runs,manager:true,userId:'owner',members:training.members,templates:[{id:'t1',revision:1,source_status:'published',source_version_id:'v3',current_version_id:'v3',body:{title:'시험 서식',items:['확인']}}]});
 if(path.startsWith('/intakes/')){const before=new URL('http://local'+path).searchParams.get('before');if(before&&pageDelay)await new Promise(r=>setTimeout(r,pageDelay));if(before&&pageFail)throw Error('이전 기록 조회 실패');const n=before?Number(before):0;return {items:[intake(n)],next:n===3?'':String(n+1),canEdit:true};}return {ok:true,items:[],libraries:[]};};
 window.app=new URLSearchParams(location.search).get('mode')==='training'?StaffTraining.mount(document.getElementById('root'),{identity:()=>actor,request,common:new URLSearchParams(location.search).has('hq'),separateSop:new URLSearchParams(location.search).has('separate'),canChecklist:()=>!!training.actor.capabilities.manage,checklist:id=>window.checklistSource=id}):PracticeTools.mount(document.getElementById('root'),{identity:()=>actor,ready:()=>true,can:()=>true,patient:()=>null,navigate:()=>app.open(),request});app.open();
}
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local');if(u.pathname==='/fixture'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/clinic-organization.css"><link rel="stylesheet" href="/practice-tools.css"><link rel="stylesheet" href="/staff-training.css"><link rel="stylesheet" href="/hospital-operations.css"><style>body{margin:0;font-family:Arial,sans-serif;background:#f4f7fb}main{max-width:1200px;padding:14px;margin:auto}</style><div id="appView"><section id="training"><main id="root"></main></section></div>'+['clinic-tab-position','staff-training','practice-tools'].map(n=>'<script src="/'+n+'.js"></script>').join('')+'<script>('+bootstrap.toString()+')()</script>');}try{res.setHeader('Content-Type',extname(u.pathname)==='.js'?'text/javascript':extname(u.pathname)==='.html'?'text/html':'text/css');res.end(readFileSync(resolve(root,u.pathname.slice(1))));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});

async function page(t,mode='training',width=390){const p=await browser.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7000);t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin+'/fixture?mode='+mode);await p.locator(mode==='training'?'.st-card':'[data-run]').first().waitFor();return p;}
async function template(p){await p.locator('.pt-work-settings > summary').click();await p.locator('[data-templates]').click();await p.locator('[data-edit=t1]').click();await p.locator('[name=title]').waitFor();}
async function sop(p){await p.evaluate(()=>app.openVersion('v3'));await p.locator('[data-st=edit]').click();await p.locator('[data-editor]').waitFor();}



async function schedule(p){await p.locator('.pt-work-settings > summary').click();await p.locator('[data-schedules]').click();await p.locator('[data-edit=s1]').click();}
async function openForm(p,kind){
 if(kind==='assignment'){await p.locator('[data-start]').click();await p.locator('[name=template]').selectOption('t1');await p.locator('[name=assignee]').selectOption('two');}
 else if(kind==='schedule'){await schedule(p);await p.locator('[name=assignee]').selectOption('two');}
 else{await p.locator('[data-run]').first().click();await p.locator(kind==='note'?'[data-check="0"]':'[data-handover]').click();if(kind==='note')await p.locator('[name=state]').selectOption('held');else await p.locator('[name=assignee]').selectOption('two');}
}
for(const width of [390,1440]){
 for(const kind of ['assignment','schedule','note','handover'])test(kind+' locks pending inputs, preserves failed draft and retries once '+width,async t=>{
  const p=await page(t,'ops',width);await openForm(p,kind);const name=['assignment','schedule'].includes(kind)?'occurrence':'note',field=p.locator('[name='+name+']'),save=p.locator('button[type=submit]');await field.fill('저장할 내용');
  await p.evaluate(()=>{delay=350;fail=true;});await save.click();assert.equal(await p.locator('dialog').evaluate(d=>[...d.querySelectorAll('input,select,textarea,button')].every(x=>x.disabled)),true);await save.dispatchEvent('click');
  await p.locator('[data-status]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await field.inputValue(),'저장할 내용');assert.equal(await field.isEnabled(),true);assert.equal(await save.isEnabled(),true);assert.equal(await p.evaluate(()=>calls.filter(x=>x.method!=='GET').length),1);
  await field.fill('재시도할 내용');await p.evaluate(()=>{fail=false;delay=350;});await save.click();assert.equal(await field.isDisabled(),true);await field.waitFor({state:'hidden'});
  const writes=await p.evaluate(()=>calls.filter(x=>x.method!=='GET').map(x=>({path:x.path,body:JSON.parse(x.body)})));assert.equal(writes.length,2);assert.equal(writes[1].body[name],'재시도할 내용');
  if(kind==='note'){assert.equal(writes[1].body.state,'held');assert.equal(await p.evaluate(()=>runs[0].body.items[0].note),'재시도할 내용');}else assert.equal(writes[1].body.assigneeId,'two');
  if(kind==='assignment')assert.equal(await p.locator('[data-date]').inputValue(),writes[1].body.date);
 });
 test('unchanged and restored active schedule skips save and discard while actual changes stay protected '+width,async t=>{
  const p=await page(t,'ops',width);await schedule(p);const field=p.locator('[name=occurrence]'),save=p.locator('button[type=submit]'),original=await field.inputValue();assert.equal(await save.isDisabled(),true);await save.dispatchEvent('click');assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PUT').length),0);
  await field.fill('수정');assert.equal(await save.isEnabled(),true);let prompts=0;p.on('dialog',d=>{prompts++;d.dismiss();});await p.locator('[data-close]').click();assert.equal(prompts,1);assert.equal(await field.inputValue(),'수정');await field.fill(original);assert.equal(await save.isDisabled(),true);await p.locator('[name=frequency]').selectOption('weekly');await p.locator('[name=frequency]').selectOption('daily');assert.equal(await save.isDisabled(),true);await p.locator('[data-close]').click();assert.equal(prompts,1);assert.equal(await p.locator('dialog[open]').count(),0);
 });
 test('stopped schedule resumes without requiring arbitrary edits '+width,async t=>{
  const p=await page(t,'ops',width);await p.evaluate(()=>scheduleRows[0].active=false);await schedule(p);const save=p.getByRole('button',{name:'반복 업무 재개',exact:true});assert.equal(await save.isEnabled(),true);await save.click();await p.locator('[data-edit=s1]').waitFor();assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PUT').length),1);
 });
 test('schedule with changed source remains reconfirmable without edits '+width,async t=>{
  const p=await page(t,'ops',width);await p.evaluate(()=>{scheduleRows[0].body.templateRevision=0;scheduleRows[0].issue='업무 서식 변경';});await schedule(p);const save=p.getByRole('button',{name:'반복 설정 재확인·저장',exact:true});assert.equal(await save.isEnabled(),true);await save.click();await p.locator('[data-edit=s1]').waitFor();assert.equal(await p.evaluate(()=>JSON.parse(calls.find(x=>x.method==='PUT').body).templateRevision),1);
 });
 test('weekly schedule preserves selected days, dates, deadline and assignee '+width,async t=>{
  const p=await page(t,'ops',width);await schedule(p);await p.locator('[name=frequency]').selectOption('weekly');await p.locator('[name=weekday][value="1"]').check();await p.locator('[name=weekday][value="5"]').check();await p.locator('[name=dueTime]').fill('18:30');await p.locator('[name=skipDates]').fill('2099-01-01\n2099-02-01');await p.locator('[name=assignee]').selectOption('two');await p.locator('button[type=submit]').click();await p.locator('[data-edit=s1]').waitFor();const body=await p.evaluate(()=>JSON.parse(calls.find(x=>x.method==='PUT').body));assert.deepEqual(body.weekdays,[1,5]);assert.deepEqual(body.skipDates,['2099-01-01','2099-02-01']);assert.equal(body.dueTime,'18:30');assert.equal(body.assigneeId,'two');assert.equal(body.frequency,'weekly');assert.equal(body.templateId,'t1');
 });
}

for(const width of [390,1440]){
 for(const mode of ['future','running','stopped-future','stopped-past'])test('schedule date semantics and existing settings survive '+mode+' '+width,async t=>{
  const p=await page(t,'ops',width);const state=await p.evaluate(mode=>{const day=n=>new Date(Date.now()+n*86400000+32400000).toISOString().slice(0,10),future=mode.includes('future'),r=scheduleRows[0];r.active=!mode.startsWith('stopped');Object.assign(r.body,{start:day(future?14:-14),end:day(40),frequency:'weekly',weekdays:[1,3,5],skipDates:[day(20)],assigneeId:'two',dueTime:'09:00'});return {today:day(0),expected:future?day(14):day(0),body:structuredClone(r.body),runs:JSON.stringify(runs)};},mode);
  await schedule(p);const label=mode.startsWith('stopped')?'재개일':mode==='future'?'시작일':'변경 적용일',start=p.getByLabel(label,{exact:true});assert.equal(await start.inputValue(),state.expected);assert.equal(await start.getAttribute('min'),state.today);if(!mode.startsWith('stopped'))assert.equal(await p.locator('button[type=submit]').isDisabled(),true);
  await p.locator('[name=dueTime]').fill('18:30');await p.locator('button[type=submit]').click();await p.locator('[data-edit=s1]').waitFor();const body=await p.evaluate(()=>JSON.parse(calls.find(x=>x.method==='PUT').body));assert.equal(body.start,state.expected);assert.equal(body.end,state.body.end);assert.deepEqual(body.weekdays,state.body.weekdays);assert.deepEqual(body.skipDates,state.body.skipDates);assert.equal(body.assigneeId,'two');assert.equal(body.dueTime,'18:30');assert.equal(body.frequency,'weekly');assert.equal(await p.evaluate(()=>JSON.stringify(runs)),state.runs);
  await p.locator('[data-edit=s1]').click();assert.equal(await p.locator('[name=start]').inputValue(),state.expected);assert.equal(await p.locator('button[type=submit]').isDisabled(),true);
 });
 test('manual future date survives failure and reverting it removes unnecessary confirmation '+width,async t=>{
  const p=await page(t,'ops',width);const dates=await p.evaluate(()=>{const day=n=>new Date(Date.now()+n*86400000+32400000).toISOString().slice(0,10);scheduleRows[0].body.start=day(14);scheduleRows[0].body.frequency='monthly';scheduleRows[0].body.monthDay=23;return [day(14),day(21)];});await schedule(p);const start=p.locator('[name=start]'),save=p.locator('button[type=submit]');await start.fill(dates[1]);assert.equal(await save.isEnabled(),true);await start.fill(dates[0]);assert.equal(await save.isDisabled(),true);let prompts=0;p.on('dialog',d=>{prompts++;d.dismiss();});await p.locator('[data-close]').click();assert.equal(prompts,0);
  await p.locator('[data-schedules]').click();await p.locator('[data-edit=s1]').click();await start.fill(dates[1]);await p.evaluate(()=>{fail=true;delay=250;});await save.click();await p.locator('[data-status]').filter({hasText:'시험 연결 실패'}).waitFor();assert.equal(await start.inputValue(),dates[1]);assert.equal(await p.locator('[name=monthDay]').inputValue(),'23');await p.evaluate(()=>{fail=false;delay=0;});await save.click();await p.locator('[data-edit=s1]').waitFor();const body=await p.evaluate(()=>JSON.parse(calls.filter(x=>x.method==='PUT').at(-1).body));assert.equal(body.start,dates[1]);assert.equal(body.frequency,'monthly');assert.equal(Number(body.monthDay),23);
 });
 test('new recurring schedule starts today and remains creatable '+width,async t=>{
  const p=await page(t,'ops',width);await p.locator('.pt-work-settings > summary').click();await p.locator('[data-schedules]').click();await p.locator('[data-new]').click();const today=await p.evaluate(()=>new Date(Date.now()+32400000).toISOString().slice(0,10));assert.equal(await p.getByLabel('시작일',{exact:true}).inputValue(),today);assert.equal(await p.locator('button[type=submit]').isEnabled(),true);await p.locator('button[type=submit]').click();await p.locator('[data-edit=s1]').waitFor();assert.equal(await p.evaluate(()=>JSON.parse(calls.find(x=>x.path==='/operations/schedules'&&x.method==='POST').body).start),today);
 });
}

for(const width of [390,1440]){
 for(const kind of ['assignment','note','handover'])test('restored '+kind+' closes without confirmation but protects actual changes '+width,async t=>{
  const p=await page(t,'ops',width);if(kind==='assignment')await p.locator('[data-start]').click();else{await p.locator('[data-run]').first().click();await p.locator(kind==='note'?'[data-check="0"]':'[data-handover]').click();}
  const field=p.locator(kind==='assignment'?'[name=occurrence]':'[name=note]'),initial=await field.inputValue();await field.fill('임시 입력');let prompts=0;p.on('dialog',d=>{prompts++;d.dismiss();});await p.locator('[data-close]').click();assert.equal(prompts,1);assert.equal(await field.inputValue(),'임시 입력');await field.fill(initial);
  const select=p.locator(kind==='note'?'[name=state]':'[name=assignee]'),original=await select.inputValue();await select.selectOption(kind==='note'?'done':'two');await select.selectOption(original);
  if(kind==='assignment'){const date=p.locator('[name=date]'),saved=await date.inputValue();await date.fill('2099-01-01');await date.fill(saved);await p.locator('[name=template]').selectOption('t1');await p.locator('[name=template]').selectOption('');}
  await p.locator('[data-close]').click();assert.equal(prompts,1);assert.equal(await p.locator('dialog[open]').count(),0);assert.equal(await p.evaluate(()=>calls.filter(x=>x.method!=='GET').length),0);
 });
 test('unchanged memo cannot write; state-only and note-only edits can save '+width,async t=>{
  const p=await page(t,'ops',width);await p.locator('[data-run]').first().click();await p.locator('[data-check="0"]').click();const save=p.locator('button[type=submit]');assert.equal(await save.isDisabled(),true);await p.locator('dialog form').evaluate(f=>f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PATCH').length),0);
  await p.locator('[name=state]').selectOption('done');assert.equal(await save.isEnabled(),true);await save.click();await p.locator('[data-run-progress]').waitFor();assert.equal(await p.evaluate(()=>runs[0].body.items[0].state),'done');await p.locator('[data-done-checks] > summary').click();await p.locator('[data-check="0"]').click();assert.equal(await save.isDisabled(),true);await p.locator('[name=note]').fill('확인한 업무 메모');assert.equal(await save.isEnabled(),true);await save.click();await p.locator('[data-run-progress]').waitFor();assert.equal(await p.evaluate(()=>runs[0].body.items[0].note),'확인한 업무 메모');assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PATCH').length),2);
 });
}
