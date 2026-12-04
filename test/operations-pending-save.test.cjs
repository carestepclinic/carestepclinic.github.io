const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve,extname}=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const root=resolve(__dirname,'..');let browser,server,origin;
function bootstrap(){
 window.calls=[];window.actor='review';window.delay=0;window.fail=false;window.pageFail=false;window.pageDelay=0;
 const today=new Date(Date.now()+32400000).toISOString().slice(0,10);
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
 if(path.startsWith('/operations/runs/')&&o.method==='PATCH'){const body=JSON.parse(o.body),r=runs.find(x=>path.endsWith(x.id));if(window.failIndex===body.index)throw Error('시험 연결 실패');if(body.revision!==r.revision)throw Error('다른 직원이 변경했습니다.');r.revision++;r.body.items[body.index]={...r.body.items[body.index],state:body.state,note:body.note};return {ok:true,run:structuredClone(r)};}
 if(path==='/operations/sources')return {sources:[{id:'v3',title:'교육 3',version:1,items:['준비 확인','마감 확인']}]};
 if(path.startsWith('/operations/'))return structuredClone({runs,manager:true,userId:'owner',members:training.members,templates:[{id:'t1',revision:1,source_status:'published',source_version_id:'v3',current_version_id:'v3',body:{title:'시험 서식',items:['확인']}}]});
 if(path.startsWith('/intakes/')){const before=new URL('http://local'+path).searchParams.get('before');if(before&&pageDelay)await new Promise(r=>setTimeout(r,pageDelay));if(before&&pageFail)throw Error('이전 기록 조회 실패');const n=before?Number(before):0;return {items:[intake(n)],next:n===3?'':String(n+1),canEdit:true};}return {ok:true,items:[],libraries:[]};};
 window.app=new URLSearchParams(location.search).get('mode')==='training'?StaffTraining.mount(document.getElementById('root'),{identity:()=>actor,request,common:new URLSearchParams(location.search).has('hq'),separateSop:new URLSearchParams(location.search).has('separate'),canChecklist:()=>!!training.actor.capabilities.manage,checklist:id=>window.checklistSource=id}):PracticeTools.mount(document.getElementById('root'),{identity:()=>actor,ready:()=>true,can:()=>true,patient:()=>null,navigate:()=>app.open(),request});app.open();
}
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local');if(u.pathname==='/fixture'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/clinic-organization.css"><link rel="stylesheet" href="/practice-tools.css"><link rel="stylesheet" href="/staff-training.css"><link rel="stylesheet" href="/hospital-operations.css"><style>body{margin:0;font-family:Arial,sans-serif;background:#f4f7fb}main{max-width:1200px;padding:14px;margin:auto}</style><div id="appView"><section id="training"><main id="root"></main></section></div>'+['clinic-tab-position','staff-training','practice-tools'].map(n=>'<script src="/'+n+'.js"></script>').join('')+'<script>('+bootstrap.toString()+')()</script>');}try{res.setHeader('Content-Type',extname(u.pathname)==='.js'?'text/javascript':extname(u.pathname)==='.html'?'text/html':'text/css');res.end(readFileSync(resolve(root,u.pathname.slice(1))));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});

async function page(t,mode='training',width=390){const p=await browser.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7000);t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin+'/fixture?mode='+mode);await p.locator(mode==='training'?'.st-card':'[data-run]').first().waitFor();return p;}
async function template(p){await p.locator('.pt-work-settings > summary').click();await p.locator('[data-templates]').click();await p.locator('[data-edit=t1]').click();await p.locator('[name=title]').waitFor();}
async function sop(p){await p.evaluate(()=>app.openVersion('v3'));await p.locator('[data-st=edit]').click();await p.locator('[data-editor]').waitFor();}

for(const width of [390,1440]){
test('consecutive checks save serially with latest revisions and ignore duplicate clicks '+width,async t=>{
 const p=await page(t,'ops',width);await p.locator('[data-run]').first().click();await p.evaluate(()=>delay=450);
 await p.locator('[data-fast="0"]').click();await p.locator('[data-fast="0"]').dispatchEvent('click');await p.locator('[data-fast="1"]').click();await p.locator('[data-fast="2"]').click();
 assert.equal(await p.locator('[data-fast="1"]').isDisabled(),true);assert.equal(await p.locator('[data-close]').isDisabled(),true);assert.equal(await p.locator('[data-handover]').isDisabled(),true);assert.equal(await p.locator('[data-check="1"]').isDisabled(),true);
 await p.locator('[data-status]').filter({hasText:'선택한 항목을 저장했습니다.'}).waitFor();
 assert.deepEqual(await p.evaluate(()=>runs[0].body.items.slice(0,3).map(x=>x.state)),['done','done','done']);assert.deepEqual(await p.evaluate(()=>calls.filter(x=>x.method==='PATCH').map(x=>JSON.parse(x.body).revision)),[1,2,3]);
 await p.locator('[data-fast="0"]').click();await p.waitForFunction(()=>runs[0].revision===5);assert.equal(await p.evaluate(()=>runs[0].body.items[0].state),'pending');
 await p.locator('[data-close]').click();await p.locator('[data-run]').first().click();assert.match(await p.locator('[data-run-progress]').textContent(),/완료 2\/15/);
});
test('failed queued check retains prior success and reloads latest before explicit retry '+width,async t=>{
 const p=await page(t,'ops',width);await p.locator('[data-run]').first().click();await p.evaluate(()=>{delay=300;failIndex=1;runs[0].body.items[2].note='보존할 메모';});
 await p.locator('[data-fast="0"]').click();await p.locator('[data-fast="1"]').click();await p.locator('[data-fast="2"]').click();await p.locator('[data-check-reload]').waitFor();
 assert.deepEqual(await p.evaluate(()=>runs[0].body.items.slice(0,3).map(x=>x.state)),['done','pending','pending']);assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PATCH').length),2);assert.equal(await p.locator('[data-fast="2"]').isDisabled(),true);
 await p.evaluate(()=>{failIndex=null;runs[0].revision=8;runs[0].body.items[1].state='done';});await p.locator('[data-check-reload]').click();await p.locator('[data-check-reload]').waitFor({state:'hidden'});
 await p.locator('[data-fast="2"]').click();await p.waitForFunction(()=>runs[0].revision===9);assert.equal(await p.evaluate(()=>runs[0].body.items[2].note),'보존할 메모');assert.equal(await p.evaluate(()=>JSON.parse(calls.filter(x=>x.method==='PATCH').at(-1).body).revision),8);
});
test('identity change stops remaining queued checks and ignores late response '+width,async t=>{
 const p=await page(t,'ops',width);await p.locator('[data-run]').first().click();await p.evaluate(()=>delay=400);await p.locator('[data-fast="0"]').click();await p.locator('[data-fast="1"]').click();await p.evaluate(()=>{actor='other';app.open();});await p.waitForFunction(()=>runs[0].revision===2);await p.locator('[data-run]').first().waitFor();assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PATCH').length),1);assert.equal(await p.locator('dialog[open]').count(),0);
});
test('template save locks fields and source actions and closes without blur error '+width,async t=>{
 const p=await page(t,'ops',width);await template(p);await p.locator('[name=title]').fill('저장할 서식');await p.locator('[name=items]').fill('첫 항목\n둘째 항목');await p.evaluate(()=>delay=350);await p.locator('button[type=submit]').click();
 assert.equal(await p.locator('dialog').evaluate(d=>[...d.querySelectorAll('button,input,select,textarea')].every(el=>el.disabled)),true);await p.locator('button[type=submit]').dispatchEvent('click');await p.locator('dialog[open]').waitFor({state:'hidden'});
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.method==='PUT').length),1);const saved=await p.evaluate(()=>JSON.parse(calls.find(x=>x.method==='PUT').body));assert.equal(saved.title,'저장할 서식');assert.deepEqual(saved.items,['첫 항목','둘째 항목']);assert.equal(saved.sourceVersionId,'v3');
});
test('template failed save restores input and preserves draft for explicit retry '+width,async t=>{
 const p=await page(t,'ops',width);await template(p);await p.locator('[name=title]').fill('실패 후 유지');await p.locator('[name=items]').fill('유지할 항목');await p.evaluate(()=>{delay=300;fail=true;});await p.locator('button[type=submit]').click();await p.locator('[data-status]').filter({hasText:'시험 연결 실패'}).waitFor();
 assert.equal(await p.locator('[name=title]').inputValue(),'실패 후 유지');assert.equal(await p.locator('[name=items]').inputValue(),'유지할 항목');assert.equal(await p.locator('[name=source]').inputValue(),'v3');assert.equal(await p.locator('[name=title]').isEnabled(),true);assert.equal(await p.locator('button[type=submit]').isEnabled(),true);await p.locator('[name=title]').fill('재시도 서식');await p.evaluate(()=>{fail=false;delay=0;});await p.locator('button[type=submit]').click();await p.locator('dialog[open]').waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>JSON.parse(calls.filter(x=>x.method==='PUT').at(-1).body).title),'재시도 서식');
});
test('old dialog input change after closing cannot dirty another form '+width,async t=>{
 const p=await page(t,'ops',width);await template(p);await p.evaluate(()=>window.oldField=document.querySelector('[name=title]'));await p.locator('[data-close]').click();await p.evaluate(()=>oldField.dispatchEvent(new Event('change',{bubbles:true})));await p.locator('[data-templates]').click();await p.locator('[data-edit=t1]').click();await p.locator('[name=title]').waitFor();assert.equal(await p.locator('button[type=submit]').isDisabled(),true);await p.evaluate(()=>oldField.dispatchEvent(new Event('input',{bubbles:true})));assert.equal(await p.locator('button[type=submit]').isDisabled(),true);
});
}
