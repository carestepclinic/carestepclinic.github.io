const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..');let browser,server,url;
before(async()=>{server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname+(new URL(req.url,'http://local').pathname==='/'?'index.html':''));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function setup(t,width,hq=false){const p=await browser.newPage({viewport:{width,height:950}}),errors=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.stack));await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url+(hq?'/hq.html':'/'));
 t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
 if(hq)await p.evaluate(()=>{hqSessionToken=()=> 'synthetic';window.writes=[];req=async(p,o={})=>{if(o.method&&o.method!=='GET'){writes.push(p);throw Error('unexpected write');}return {requests:[],cost:{revision:0,body:{}},items:[],rows:[],clinics:[],plans:[],subscriptions:[],payments:[],courses:[],members:[],assignments:[],categories:[],totals:{},summary:{},actor:{capabilities:{}}};};document.getElementById('loginOverlay').classList.add('hidden');});
 else await p.evaluate(()=>{saasMode='auth';saasToken='synthetic';saasSessionMeta={id:'test'};saasMe={role:'owner',clinic:{id:'test'},user:{id:'owner'}};window.writes=[];saasRequest=async(p,o={})=>{if(o.method&&o.method!=='GET')writes.push(p);return {ok:true,items:[],vendors:[],categories:[],claims:[],members:[],courses:[],runs:[],templates:[],patients:[],canManage:true,userId:'owner',manager:true};};localStorage.setItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner']),JSON.stringify(['dental','purchases','view:account:my']));showApp({deferFullRender:true});go('practice',{practiceTab:'dental'});});
 return p;
}

async function seedSupplies(p){await p.evaluate(()=>{window.supplyReads=0;window.supplyFail=false;window.supplyData={items:[{id:'a',name:'합성 일반 물품',quantity:2,unit:'개',status:'needed'},{id:'b',name:'합성 긴급 물품',quantity:1,unit:'상자',status:'needed',urgent:true},{id:'c',name:'합성 입고 물품',quantity:3,unit:'개',status:'partial'},{id:'d',name:'완료 물품',quantity:1,status:'received'}],claims:[{id:'claim',status:'sent'},{id:'done',status:'completed'}],categories:[],vendors:[],manager:true};supplyData.items=supplyData.items.map(x=>({createdAt:'2026-11-17',updatedAt:'2026-11-17',events:[],requester:'시험 직원',received:0,...x}));const old=saasRequest;saasRequest=async(path,o)=>{if(path==='/saas/operations/purchases'||path==='/saas/operations/purchases/summary'){supplyReads++;if(supplyFail)throw Error('synthetic failure');if(path.endsWith('/summary'))return {counts:{needed:supplyData.items.filter(x=>x.status==='needed').length,urgent:supplyData.items.filter(x=>x.status==='needed'&&x.urgent).length,incoming:supplyData.items.filter(x=>['ordered','partial'].includes(x.status)).length,claims:supplyData.claims.filter(x=>['requested','sent'].includes(x.status)).length}};return structuredClone(supplyData);}return old(path,o);};CarestepTodayPurchases.clear();go('dashboard');});await p.waitForFunction(()=>document.querySelector('.cs-supply-counts'))}
for(const width of [320,1440])test('followup summary opens each pending category without changing records '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(async()=>{
  const dispatch=saasRequest;
  const task={caseKey:'case',stageDay:1,patientName:'검증 환자',dueAt:'2026-01-02T01:00:00Z',dueDate:'2026-01-02',status:'scheduled'};
  window.pendingMessages=[
   {id:'failed',status:'failed',channel:'sms',sendAt:'2026-01-02T02:00:00Z',lastError:'번호 오류'},
   {id:'failed',status:'failed',channel:'sms'},
   {id:'acknowledged',status:'failed',failureAcknowledgedAt:'2026-01-03'}
  ];
  window.pendingSurveys=[{id:'watch',status:'responded',alertLevel:'watch'},{id:'acknowledged',status:'responded',alertLevel:'urgent',acknowledgedAt:'2026-01-03'}];
  saasRequest=async(path,options)=>{
   if(path==='/saas/followup/tasks')return {items:[
    {...task,id:'next',title:'예정 업무',operationalStatus:'scheduled'},
    {...task,id:'late',title:'지연된 검증 업무',operationalStatus:'overdue'},
    {...task,id:'done',title:'완료된 검증 업무',status:'completed',operationalStatus:'overdue'}
   ]};
   if(path.startsWith('/saas/followup/messages?'))return {jobs:pendingMessages};
   if(path.startsWith('/saas/surveys?'))return {surveys:pendingSurveys};
   return dispatch(path,options);
  };
  saasMe.clinic.plan='ENTERPRISE';
  go('followup');
  setFollowupGuideMode('operation');
  await Promise.all([loadMessagingJobs(false),loadGuardianSurveys(false)]);
 });
 assert.equal(await p.locator('#internalFollowupBoard .internal-followup-row').first().locator('b').innerText(),'검증 환자 · 지연된 검증 업무');
 assert.equal(await p.locator('#followupPriority [data-message-failure-id]').count(),1);
 assert.match(await p.locator('#followupPriority [data-message-failure-id]').innerText(),/후속관리 알림[\s\S]*번호 오류/);
 assert.equal(await p.locator('#guardianSurveyList [data-survey-ack]').count(),1);
 await p.locator('#followupOverviewDetails summary').click();
 assert.equal(await p.locator('#guideOpAttention').innerText(),'3');
 for(const [label,heading] of [['지연 업무 1건','후속관리 업무'],['문자 발송 실패 1건','발송 확인 필요'],['주의 보호자 응답 1건','보호자 회복응답']]){
  await p.getByRole('button',{name:label,exact:true}).press('Enter');
  assert.equal(await p.evaluate(()=>document.activeElement.textContent),heading);
 }
 await p.evaluate(async()=>{pendingSurveys=[];await loadGuardianSurveys(false);});
 assert.equal(await p.locator('#guideOpAttention').innerText(),'2');
 assert.equal(await p.locator('#guideOpAttentionLinks [data-attention-count=surveyCount]').isVisible(),false);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [390,1440])test('followup attention and scheduled counts stay separate '+width,async t=>{
 const p=await setup(t,width);await p.evaluate(async()=>{followupAllowed=()=>true;const old=saasRequest;saasRequest=async(path,o)=>path==='/saas/followup/tasks'?{items:[{id:'late',status:'scheduled',operationalStatus:'overdue'},{id:'next',status:'scheduled',operationalStatus:'scheduled'},{id:'next2',status:'scheduled',operationalStatus:'scheduled'},{id:'done',status:'completed',operationalStatus:'overdue'},{id:'cancel',status:'cancelled'}]}:old(path,o);await ClinicFollowupTasks.load();messagingJobs=[{id:'failed',status:'failed'},{id:'failed',status:'failed'},{id:'read',status:'failed',failureAcknowledgedAt:'done'}];guardianSurveys=[{id:'watch',status:'responded',alertLevel:'watch'},{id:'old',status:'responded',alertLevel:'urgent',acknowledgedAt:'done'}];updateDailyWorkflowIndicators();});
 assert.equal(await p.locator('#navFollowupBadge').textContent(),'확인 필요 3');assert.equal(await p.locator('#navFollowupScheduled').textContent(),'예정 2');assert.equal(await p.locator('[data-nav-group=patients] .nav-group-attention').getAttribute('hidden'),null);
 if(width===390)await p.locator('[data-practice-menu]').click();await p.locator('[data-nav-group=patients]>summary').click();await p.locator('#navFollowupBadge').scrollIntoViewIfNeeded();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.MENU_SHOTS)await p.screenshot({path:path.join(process.env.MENU_SHOTS,'followup-split-'+width+'.png')});
 await p.evaluate(async()=>{messagingJobs=[];guardianSurveys=[];saasRequest=async()=>({items:[{id:'next',status:'scheduled',operationalStatus:'scheduled'}],members:[]});await ClinicFollowupTasks.load();});assert.equal(await p.locator('#navFollowupBadge').isVisible(),false);assert.equal(await p.locator('#navFollowupScheduled').textContent(),'예정 1');assert.equal(await p.locator('[data-nav-group=patients] .nav-group-attention').getAttribute('hidden'),'');
 await p.evaluate(()=>{saasMe={...saasMe,clinic:{id:'other'}};updateDailyWorkflowIndicators();});assert.equal(await p.locator('.nav-followup-status').getAttribute('hidden'),'');
});
for(const width of [390,1440])test('today supply overview has compact counts and authorized navigation '+width,async t=>{
 const p=await setup(t,width);await seedSupplies(p);const card=p.locator('#purchasesTodayRoot');assert.match(await card.innerText(),/주문 필요.*2건/s);assert.match(await card.innerText(),/긴급 1건/);assert.match(await card.innerText(),/입고 대기.*1건/s);assert.match(await card.innerText(),/교환·반품.*1건/s);assert.equal(await card.locator('li,.cs-supply-preview').count(),0);assert.doesNotMatch(await card.innerText(),/합성 일반 물품|합성 긴급 물품|완료 물품|외 1건/);
 const titleBox=await card.locator('h3').boundingBox(),timeBox=await card.locator('.cs-supply-heading .cs-supply-status').boundingBox();assert.ok(timeBox.x>titleBox.x+titleBox.width);assert.ok(Math.abs((timeBox.y+timeBox.height/2)-(titleBox.y+titleBox.height/2))<3);const reads=await p.evaluate(()=>supplyReads);await p.evaluate(()=>CarestepTodayPurchases.refresh());assert.equal(await p.evaluate(()=>supplyReads),reads);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.MENU_SHOTS)await p.screenshot({path:path.join(process.env.MENU_SHOTS,'today-supplies-'+width+'.png'),fullPage:true});await card.getByRole('button',{name:'물품 관리 열기'}).click();await p.waitForFunction(()=>CarestepPractice.route()==='purchases');assert.deepEqual(await p.evaluate(()=>writes),[]);
});
test('supplies refresh failure is not shown as zero and retry recovers',async t=>{
 const p=await setup(t,1440);await seedSupplies(p);await p.evaluate(async()=>{supplyFail=true;await CarestepTodayPurchases.refresh(true);});assert.match(await p.locator('#purchasesTodayRoot').innerText(),/갱신 실패.*마지막 조회/s);assert.match(await p.locator('.cs-supply-counts').innerText(),/2건/);await p.evaluate(async()=>{CarestepTodayPurchases.clear();await CarestepTodayPurchases.refresh(true);});assert.equal(await p.locator('.cs-supply-counts').count(),0);assert.match(await p.locator('#purchasesTodayRoot').innerText(),/불러오지 못했습니다/);await p.evaluate(()=>supplyFail=false);await p.locator('#purchasesTodayRoot').getByRole('button',{name:'새로고침',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.cs-supply-counts'));
});
test('supplies denied permission and switched hospital discard pending data',async t=>{
 const p=await setup(t,1440);await seedSupplies(p);await p.evaluate(()=>{const old=saasPermission;saasPermission=(key,f)=>key==='purchases.read'?false:old(key,f);});const reads=await p.evaluate(()=>supplyReads);await p.evaluate(()=>CarestepTodayPurchases.refresh(true));assert.equal(await p.locator('#purchasesTodayRoot').isVisible(),false);assert.equal(await p.evaluate(()=>supplyReads),reads);
 await p.evaluate(()=>{saasPermission=()=>true;window.releaseSupplies=null;saasRequest=()=>new Promise(r=>releaseSupplies=r);void CarestepTodayPurchases.refresh(true);});await p.waitForFunction(()=>!!releaseSupplies);await p.evaluate(()=>{saasMe={...saasMe,clinic:{id:'different'}};CarestepTodayPurchases.clear();releaseSupplies({items:[{name:'이전 병원 자료',status:'needed',quantity:1}],claims:[]});});assert.equal(await p.locator('#purchasesTodayRoot').isVisible(),false);assert.doesNotMatch(await p.locator('#purchasesTodayRoot').innerText(),/이전 병원/);
});
test('purchase refresh updates dashboard summary without another request',async t=>{
 const p=await setup(t,1440);await seedSupplies(p);await p.locator('#purchasesTodayRoot').getByRole('button',{name:'물품 관리 열기'}).click();await p.waitForFunction(()=>!!document.querySelector('[data-mode=needed]')?.textContent.includes('2'));await p.evaluate(()=>{supplyData.items=[];supplyData.claims=[];});await p.locator('[data-refresh]').click();await p.waitForFunction(()=>document.querySelector('[data-mode=needed]')?.textContent==='주문 필요 0');const reads=await p.evaluate(()=>supplyReads);await p.evaluate(()=>go('dashboard'));await p.waitForFunction(()=>document.querySelector('#purchasesTodayRoot .cs-supply-counts b')?.textContent==='0건');assert.equal(await p.evaluate(()=>supplyReads),reads);assert.match(await p.locator('.cs-supply-counts').innerText(),/0건/);
});

test('urgent count appears only inside needed orders and disappears when none remain',async t=>{const p=await setup(t,1440);await seedSupplies(p);const cells=p.locator('.cs-supply-counts>div');assert.match(await cells.nth(0).innerText(),/긴급 1건/);assert.doesNotMatch(await cells.nth(1).innerText(),/긴급/);await p.evaluate(async()=>{supplyData.items.forEach(x=>x.urgent=false);await CarestepTodayPurchases.refresh(true);});assert.equal(await p.locator('.cs-supply-urgent').count(),0);assert.equal(await cells.count(),3);assert.doesNotMatch(await p.locator('#purchasesTodayRoot').innerText(),/합성|현재 주문이 필요한/);});
