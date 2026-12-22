import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import path from 'node:path';
import http from 'node:http';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('..',import.meta.url));
let browser,origin,server;
before(async()=>{
 server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname);
  if(!file.startsWith(root.endsWith(path.sep)?root:root+path.sep)){res.writeHead(404).end();return;}
  try{
   const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'};
   res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
   res.end(readFileSync(file));
  }catch{res.writeHead(404).end();}
 }).listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});
});
after(async()=>{await browser?.close();await new Promise(resolve=>server.close(resolve));});

async function fixture(t,width=1440){
 const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
 await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
 await page.goto(origin+'/index.html');
 await page.evaluate(()=>{
  saasMode='auth';saasToken='fixture-directory-token';
  saasSessionMeta={id:'fixture-session'};
  saasMe={role:'owner',clinic:{id:'clinic-a'},user:{id:'owner'}};
  window.homeTest={name:'합성 HOME 보호자',mode:'ok',calls:[],guardianId:'g1'};
  const p={id:'p1',guardianId:'g1',name:'합성 환자',species:'dog',active:true};
  saasRequest=async(path,options={})=>{
   const state=homeTest;state.calls.push({path,method:options.method||'GET'});
   if(path==='/saas/home-access/summary'){
    if(state.failPending)throw Error('synthetic pending offline');
    return {ok:true,pending:2};
   }
   if(path.startsWith('/saas/home-access/directory?')){
    if(state.mode==='pending'||state.mode==='late')await new Promise(resolve=>{state.finish=resolve;});
    if(state.mode==='offline')throw Error('synthetic offline');
    if(state.mode==='forbidden')throw Object.assign(Error('synthetic forbidden'),{status:403});
    const params=new URL(path,'https://fixture.invalid').searchParams, name=state.name;
    const connection={id:'connection-1',patientId:'p1',guardianId:'g1',name,phoneHint:'***1234',role:'family',linkedAt:'2026-12-21T00:00:00Z',guardianName:'합성 등록 보호자',patientName:'합성 환자'};
    const requestedPage=Number(params.get('page')),grouped=params.get('view')==='patient-grouped',role=params.get('role'),query=params.get('q');
    if(state.failPage===requestedPage)throw Error('synthetic page offline');
    const second={...connection,id:'connection-2',name:'두 번째 HOME 보호자',phoneHint:'***4321',role:'primary'};
    const links=(grouped?[connection,second]:[connection]).filter(row=>(role==='all'||role===row.role)&&
     (!query||[row.name,row.patientName,row.guardianName,row.phoneHint].some(value=>value.includes(query))));
    const matched=links.length>0&&!state.noMatches,totalPages=matched&&state.paginated?2:1;
    const members=grouped?[{id:'p1',patientName:p.name,guardians:links}]:[{name,phoneHint:'***1234',patients:links}];
    return {ok:true,members:matched?members:[],
     pagination:{page:Math.min(requestedPage,totalPages),total:matched?(state.paginated?21:1):0,totalPages,connections:matched?(state.paginated?22:links.length):0},
     summary:{guardians:3,patients:2,connections:4}};
   }
   if(path==='/saas/patients/p1/workspace')return {ok:true,patient:p,guardian:{id:state.guardianId,name:'합성 등록 보호자',patients:[p]},timeline:[],home:{status:'linked'},preventive:[],followups:[],journeys:[],consultations:[]};
   if(path.startsWith('/saas/patient-directory')){
    if(state.delayPatients)await new Promise(resolve=>{state.finishPatients=resolve;});
    return {ok:true,patients:[p],guardians:[],metrics:{guardians:1,patients:1,homeLinked:1},pagination:{page:1,total:1,totalPages:1}};
   }
   return {ok:true,items:[],members:[],templates:[],runs:[]};
  };
  showApp();go('patients');window.dispatchEvent(new Event('r61-auth-ready'));
 });
 await page.locator('#clinicHomeDirectoryOpen0').waitFor();
 return page;
}
const panel=page=>page.locator('#clinicHomeDirectoryPanel');
const results=page=>panel(page).locator('[data-directory-results]');
const status=page=>panel(page).locator('[data-directory-status]');
async function enter(page){
 await page.locator('#clinicHomeDirectoryOpen0').click();
 await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).waitFor();
}
const untilMode=page=>page.waitForFunction(()=>typeof homeTest.finish==='function');

test('patient management shows clinic totals, filters approved connections and returns from the verified record',async t=>{
 const page=await fixture(t);
 assert.equal(await page.evaluate(()=>homeTest.calls.filter(x=>x.path.includes('/home-access/directory')).length),0);
 await page.evaluate(()=>{homeTest.delayPatients=true;});
 await page.locator('#patientCrmSearch').fill('환자 목록 검색 유지');
 await page.waitForFunction(()=>typeof homeTest.finishPatients==='function');
 await enter(page);
 const cards=panel(page).locator('[data-directory-summary]');
 await cards.getByText('2건',{exact:true}).waitFor();
 assert.match(await cards.innerText(),/연결 보호자\s*3명/);
 assert.match(await cards.innerText(),/연결 환자\s*2마리/);
 assert.match(await results(page).innerText(),/\*\*\*1234/);
 const view=panel(page).getByRole('button',{name:'환자별',exact:true});
 await view.click();
 await results(page).getByRole('heading',{name:'합성 환자',exact:true}).waitFor();
 assert.equal(await results(page).locator('article').count(),1);
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).count(),1);
 assert.match(await results(page).innerText(),/두 번째 HOME 보호자/);
 assert.match(await panel(page).locator('[data-directory-result-count]').innerText(),/1마리 · 연결 2건/);
 const role=panel(page).getByLabel('보호자 구분');
 await results(page).getByText(/보호자 연결 2건/).waitFor();
 await role.selectOption('primary');
 await results(page).getByText(/조건에 맞는 보호자 1명/).waitFor();
 assert.equal(await results(page).getByText('합성 HOME 보호자',{exact:true}).count(),0);
 await role.selectOption('family');
 const search=panel(page).getByLabel('환자·보호자 검색');
 await search.fill('합성');
 await panel(page).getByRole('button',{name:'검색',exact:true}).click();
 await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).click();
 await page.locator('#patientCrmPanel').waitFor();
 await page.locator('#crmPatientWorkspace').getByRole('heading',{name:'합성 환자',exact:true}).waitFor();
 await page.waitForFunction(()=>document.activeElement?.id==='patientCrmDetail');
 await page.evaluate(()=>{homeTest.delayPatients=false;homeTest.finishPatients();});
 await page.waitForFunction(()=>document.getElementById('patientCrmList').getAttribute('aria-busy')==='false');
 assert.equal(await page.locator('#crmPatientWorkspace').getByRole('heading',{name:'합성 환자',exact:true}).isVisible(),true);
 assert.equal(await page.locator('#patientCrmSearch').inputValue(),'환자 목록 검색 유지');
 await enter(page);
 assert.equal(await view.getAttribute('aria-pressed'),'true');
 assert.equal(await role.inputValue(),'family');
 assert.equal(await search.inputValue(),'합성');
 await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-directory-patient'));
 assert.ok(await page.evaluate(()=>homeTest.calls.every(x=>x.method==='GET')));
});

test('mobile refresh labels old results, restores fresh navigation and clears data on permission denial',async t=>{
 const page=await fixture(t,390);await enter(page);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.evaluate(()=>{homeTest.mode='pending';});
 const refresh=panel(page).getByRole('button',{name:'목록 새로고침'});
 await refresh.click();await untilMode(page);
 assert.match(await results(page).innerText(),/합성 HOME 보호자/);
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isDisabled(),true);
 assert.match(await status(page).innerText(),/이전 목록/);
 await page.evaluate(()=>{homeTest.mode='offline';homeTest.finish();delete homeTest.finish;});
 await status(page).getByText(/1쪽을 불러오지 못했습니다/).waitFor();
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isDisabled(),true);
 await page.evaluate(()=>{homeTest.mode='ok';homeTest.name='새 보호자';});
 await refresh.click();await results(page).getByRole('heading',{name:'새 보호자'}).waitFor();
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isEnabled(),true);
 await page.evaluate(()=>{homeTest.mode='forbidden';});
 await refresh.click();await status(page).getByText(/조회할 수 없습니다/).waitFor();
 assert.equal(await results(page).locator('article').count(),0);
 assert.equal(await panel(page).locator('[data-home-count=guardians]').innerText(),'—');
 assert.equal(await panel(page).locator('[data-home-count=pending]').innerText(),'—');
});

test('old responses are discarded when a filter or clinic changes',async t=>{
 const page=await fixture(t,390);await enter(page);
 await page.evaluate(()=>{homeTest.mode='late';});
 await panel(page).getByRole('button',{name:'목록 새로고침'}).click();await untilMode(page);
 const search=panel(page).getByLabel('환자·보호자 검색');
 await search.fill('결과 없는 검색');
 assert.equal(await results(page).locator('article').count(),1);
 await page.evaluate(()=>{homeTest.mode='ok';});
 await panel(page).getByRole('button',{name:'검색',exact:true}).click();
 await page.evaluate(()=>{const end=homeTest.finish;delete homeTest.finish;end();});
 await results(page).getByText('검색 조건에 맞는 연결이 없습니다.').waitFor();
 await page.evaluate(()=>{homeTest.mode='late';});
 await panel(page).getByRole('button',{name:'목록 새로고침'}).click();await untilMode(page);
 await page.evaluate(()=>{
  saasToken='other-fixture-token';saasMe={...saasMe,role:'staff',clinic:{id:'clinic-b'},permissions:{mode:'custom',keys:[]}};
  window.dispatchEvent(new Event('r61-auth-ready'));
  homeTest.name='이전 병원 응답';homeTest.finish();
 });
 await page.locator('#clinicHomeDirectoryPanel').waitFor({state:'hidden'});
 assert.equal(await page.locator('#clinicHomeDirectoryOpen0').isVisible(),false);
 assert.equal(await search.inputValue(),'');
 assert.equal(await results(page).locator('article').count(),0);
});

test('a patient link that fails verification keeps the HOME view open',async t=>{
 const page=await fixture(t);
 await enter(page);
 await page.evaluate(()=>{homeTest.guardianId='different';});
 await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).click();
 await status(page).getByText(/환자 기록을 열지 못했습니다/).waitFor();
 assert.equal(await panel(page).isVisible(),true);
 assert.equal(await page.locator('#patientCrmPanel').isVisible(),false);
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isEnabled(),true);
});

test('explicit search retains the previous query across view changes and clears filters without switching views',async t=>{
 const page=await fixture(t,390);await enter(page);
 const search=panel(page).getByLabel('환자·보호자 검색'),role=panel(page).getByLabel('보호자 구분');
 await search.fill('결과 없는 검색');
 assert.equal(await results(page).locator('article').count(),1);
 await panel(page).locator('[data-directory-draft]').waitFor();
 await panel(page).getByRole('button',{name:'환자별',exact:true}).click();
 await results(page).getByRole('heading',{name:'합성 환자',exact:true}).waitFor();
 assert.equal(await search.inputValue(),'결과 없는 검색');
 assert.match(await panel(page).locator('[data-directory-result-count]').innerText(),/1마리/);
 await role.selectOption('family');
 await page.waitForFunction(()=>document.querySelector('[data-directory-results]').getAttribute('aria-busy')!=='true');
 await search.press('Enter');
 await results(page).getByText('검색 조건에 맞는 연결이 없습니다.').waitFor();
 const counts=panel(page).locator('[data-directory-summary]');
 assert.match(await counts.innerText(),/연결 보호자\s*3명/);
 await panel(page).getByRole('button',{name:'조건 지우기'}).click();
 await results(page).getByRole('heading',{name:'합성 환자',exact:true}).waitFor();
 assert.equal(await search.inputValue(),'');
 assert.equal(await role.inputValue(),'all');
 assert.equal(await panel(page).getByRole('button',{name:'환자별',exact:true}).getAttribute('aria-pressed'),'true');
});

test('a failed next page stays retryable with the displayed list and pending totals recover independently',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{homeTest.paginated=true;homeTest.failPage=2;homeTest.failPending=true;});
 await enter(page);
 const pending=panel(page).locator('[data-home-count=pending]');
 await pending.getByText('조회 실패',{exact:true}).waitFor();
 const next=panel(page).getByRole('button',{name:'다음',exact:true});
 await next.focus();await next.press('Enter');
 await status(page).getByText(/2쪽을 불러오지 못했습니다/).waitFor();
 assert.match(await results(page).innerText(),/합성 HOME 보호자/);
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isDisabled(),true);
 assert.equal(await next.isDisabled(),true);
 const cdp=await page.context().newCDPSession(page);
 const tree=await cdp.send('Accessibility.getFullAXTree');
 assert.ok(tree.nodes.some(node=>!node.ignored&&node.role?.value==='heading'&&node.name?.value==='합성 HOME 보호자'));
 assert.ok(tree.nodes.some(node=>!node.ignored&&node.name?.value==='합성 환자'));
 await cdp.detach();
 const retry=panel(page).getByRole('button',{name:'2쪽 다시 불러오기'});
 await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-directory-retry'));
 await page.evaluate(()=>{homeTest.failPage=0;});
 await retry.press('Enter');
 await panel(page).locator('[data-directory-pages]').getByText('2 / 2쪽').waitFor();
 assert.equal(await retry.isVisible(),false);
 const before=await page.evaluate(()=>homeTest.calls.filter(x=>x.path.includes('/directory?')).length);
 await page.evaluate(()=>{homeTest.failPending=false;});
 await panel(page).getByRole('button',{name:'승인 대기 다시 조회'}).click();
 await pending.getByText('2건',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>homeTest.calls.filter(x=>x.path.includes('/directory?')).length),before);
});

test('patient cards label only the guardians matched by the applied search',async t=>{
 const page=await fixture(t,390);await enter(page);
 await panel(page).getByRole('button',{name:'환자별',exact:true}).click();
 await results(page).getByText(/보호자 연결 2건/).waitFor();
 const search=panel(page).getByLabel('환자·보호자 검색');
 await search.fill('두 번째');
 assert.equal(await results(page).getByText(/보호자 연결 2건/).isVisible(),true);
 await search.press('Enter');
 await results(page).getByText(/조건에 맞는 보호자 1명/).waitFor();
 assert.equal(await results(page).getByText('두 번째 HOME 보호자',{exact:true}).isVisible(),true);
 assert.match(await panel(page).locator('[data-directory-summary]').innerText(),/연결 보호자\s*3명/);
 await panel(page).getByRole('button',{name:'조건 지우기'}).click();
 await results(page).getByText(/보호자 연결 2건/).waitFor();
});

test('retry announces where the list moved when the requested page no longer exists',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{homeTest.paginated=true;homeTest.failPage=2;});
 await enter(page);
 await panel(page).getByRole('button',{name:'다음',exact:true}).press('Enter');
 const retry=panel(page).getByRole('button',{name:'2쪽 다시 불러오기'});
 await retry.waitFor();
 await page.evaluate(()=>{homeTest.paginated=false;homeTest.failPage=0;});
 await retry.press('Enter');
 await status(page).getByText('2쪽에 표시할 항목이 없어 1쪽을 열었습니다.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-directory-status')),true);
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isEnabled(),true);
 assert.equal(await retry.isVisible(),false);
});

test('refresh restores the visible page while a different failed page keeps its retry button',async t=>{
 const page=await fixture(t,390);
 await page.evaluate(()=>{homeTest.paginated=true;homeTest.failPage=2;});
 await enter(page);
 const next=panel(page).getByRole('button',{name:'다음',exact:true});
 const retry=panel(page).getByRole('button',{name:'2쪽 다시 불러오기'});
 const record=results(page).getByRole('button',{name:'합성 환자 기록 열기'});
 await next.click();await retry.waitFor();
 assert.equal(await record.isDisabled(),true);

 const requestedPages=()=>page.evaluate(()=>homeTest.calls.filter(x=>x.path.includes('/home-access/directory?'))
  .map(x=>new URL(x.path,'https://fixture.invalid').searchParams.get('page')));
 const refresh=panel(page).getByRole('button',{name:'목록 새로고침',exact:true});
 await refresh.press('Enter');
 await page.waitForFunction(()=>!document.querySelector('[data-directory-patient]')?.disabled);
 assert.equal(await refresh.evaluate(el=>document.activeElement===el),true);
 assert.deepEqual(await requestedPages(),['1','2','1']);
 assert.equal(await retry.isEnabled(),true);
 await panel(page).locator('[data-directory-pages]').getByText('1 / 2쪽').waitFor();

 await retry.click();
 await status(page).getByText(/2쪽을 불러오지 못했습니다/).waitFor();
 assert.deepEqual(await requestedPages(),['1','2','1','2']);

 await page.evaluate(()=>{homeTest.failPage=0;});
 await retry.click();
 await panel(page).locator('[data-directory-pages]').getByText('2 / 2쪽').waitFor();
 assert.equal(await record.isEnabled(),true);
 assert.equal(await retry.isVisible(),false);
});

test('retry with no remaining matches focuses the empty list without a misleading page notice',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{homeTest.paginated=true;homeTest.failPage=2;});
 await enter(page);
 const search=panel(page).getByLabel('환자·보호자 검색');
 await search.fill('합성');await search.press('Enter');
 await panel(page).getByText('검색 결과 21명 · “합성”',{exact:true}).waitFor();
 await panel(page).getByRole('button',{name:'다음',exact:true}).click();
 const retry=panel(page).getByRole('button',{name:'2쪽 다시 불러오기'});
 await retry.waitFor();
 await page.evaluate(()=>{homeTest.noMatches=true;homeTest.failPage=0;});
 await retry.press('Enter');
 await results(page).getByText('검색 조건에 맞는 연결이 없습니다.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-directory-empty')),true);
 assert.equal(await status(page).innerText(),'');
 assert.equal(await panel(page).locator('[data-directory-pages]').innerText(),'');
 assert.equal(await retry.isVisible(),false);
 assert.equal(await search.inputValue(),'합성');
});

test('current page refresh restores its button on failure and retires a confirmed missing retry page',async t=>{
 const page=await fixture(t,390);
 await page.evaluate(()=>{homeTest.paginated=true;homeTest.failPage=2;});
 await enter(page);
 await panel(page).getByRole('button',{name:'다음',exact:true}).press('Enter');
 const refresh=panel(page).getByRole('button',{name:'목록 새로고침',exact:true});
 const retry=panel(page).getByRole('button',{name:'2쪽 다시 불러오기',exact:true});
 await retry.waitFor();

 await page.evaluate(()=>{homeTest.failPage=1;});
 await refresh.press('Enter');
 await status(page).getByText(/1쪽을 불러오지 못했습니다/).waitFor();
 assert.equal(await refresh.evaluate(el=>document.activeElement===el),true);
 assert.equal(await retry.isEnabled(),true);

 await page.evaluate(()=>{homeTest.failPage=0;homeTest.paginated=false;});
 await refresh.press('Enter');
 await status(page).getByText('2쪽에 표시할 항목이 없어 현재 1쪽을 표시합니다.',{exact:true}).waitFor();
 assert.equal(await retry.isVisible(),false);
 assert.equal(await refresh.evaluate(el=>document.activeElement===el),true);
 assert.equal(await results(page).getByRole('button',{name:'합성 환자 기록 열기'}).isEnabled(),true);
});

test('refresh respects focus moved during the request and prioritizes the empty notice on zero results',async t=>{
 const page=await fixture(t);await enter(page);
 const refresh=panel(page).getByRole('button',{name:'목록 새로고침',exact:true});
 const search=panel(page).getByLabel('환자·보호자 검색');
 await page.evaluate(()=>{homeTest.mode='pending';});
 await refresh.press('Enter');await untilMode(page);
 await search.focus();
 await search.fill('작성 중인 검색어');
 await search.evaluate(el=>el.blur());
 await page.evaluate(()=>{homeTest.mode='ok';homeTest.finish();delete homeTest.finish;});
 await page.waitForFunction(()=>!document.querySelector('[data-directory-refresh]').disabled);
 assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
 assert.equal(await search.inputValue(),'작성 중인 검색어');

 await page.evaluate(()=>{homeTest.noMatches=true;});
 await refresh.press('Enter');
 await results(page).getByText('현재 HOME에 연결된 보호자와 환자가 없습니다.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-directory-empty')),true);
 assert.equal(await search.inputValue(),'작성 중인 검색어');
});
