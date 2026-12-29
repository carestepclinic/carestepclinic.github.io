const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let browser,server,origin;
before(async()=>{
 server=http.createServer((req,res)=>{const name=new URL(req.url,'http://localhost').pathname.slice(1);if(name.includes('/')||!/^[-\w.]+\.(html|js|css|woff2|png)$/.test(name)||!fs.existsSync(path.join(root,name))){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.png':'image/png'})[path.extname(name)]);res.end(fs.readFileSync(path.join(root,name)));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.HQ_TEST_BROWSER?{executablePath:process.env.HQ_TEST_BROWSER}:{})});
});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
async function fixture(t,width=1440,lateOperations=false){

 const context=await browser.newContext({viewport:{width,height:1000}});await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 if(lateOperations)await context.route('**/hq-operations.js?*',r=>r.fulfill({contentType:'text/javascript',body:''}));
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));t.after(async()=>{assert.deepEqual(errors,[]);await context.close();});await p.goto(origin+'/hq.html');
 await p.evaluate(()=>{
  window.reads=[];window.writes=[];window.identity='synthetic';hqSessionToken=()=>identity;window.holdSources=false;
  window.partner={id:'partner1',name:'합성 제휴사',code:'TEST',status:'active',partnershipModel:'referral',billingOwner:'carestep',partnerSharePercent:30,settlementMethod:'revenue_share',settlementDay:10};
  const doc={id:'doc1',variantId:'1',disease:'합성 질환',species:'dog',title:'시험 설명',procedure:'시험 진료',status:'published',revision:2,sourceCurrent:null,reviewProgress:{pending:0},gaps:0};
  req=async(path,o)=>{if(o?.method&&o.method!=='GET'){writes.push(path);throw Error('No production mutations');}reads.push(path);
   if(path==='/hq/partners')return {partners:[{...partner,clinicCount:0,activeKeyCount:0}]};
   if(path==='/hq/partners/partner1')return {partner:{...partner},clinics:[],apiKeys:[],settlements:[]};
   if(path==='/hq/clinical-storage')return {measuredAt:'2020-01-01',photosComplete:true,clinicsComplete:true,clinics:[],photos:2,photoBytes:1000,clinicalDbBytes:1000};
   if(path==='/hq/clinical-storage/maintenance')return {backup:{status:'complete',objects:2,completedAt:'2026-11-27T00:00:00Z'},external:{status:'complete'},database:{status:'complete'},configured:true,externalConfigured:true,databaseConfigured:true};
   if(path.includes('/healthcheck-usage?'))return {totals:{records:1,calls:2,estimatedUsd:.01},fullyPricedRecords:{n:1,averageUsd:.01},clinics:[],records:[],operations:[]};
   if(path.includes('consent-explanations?view=catalog'))return {items:[doc],queue:{counts:{completed:1},items:[]},backfill:{total:1,registered:1}};
   if(path.includes('consent-explanations?view=source-status')){if(holdSources)await new Promise(r=>window.releaseSources=r);return {items:[{...doc,sourceCurrent:false}]};}
   if(path.startsWith('/hq/incidents?')){const q=new URL(path,'https://test.invalid').searchParams;return {incidents:[{id:q.get('cursor')?'old2':'old1',clinicName:'합성 병원',message:'시험 이력',area:'test',status:'open',createdAt:'2020-01-01'}],asOf:'2026-11-27T00:00:00Z',nextCursor:q.get('cursor')?'':'cursor2'};}
   return {ok:true,items:[],clinics:[],contents:[],requests:[],incidents:[]};
  };
  document.querySelector('#loginOverlay').classList.add('hidden');
 });return p;
}

async function setup(t,width=1440,lateOperations=false){const p=await fixture(t,width,lateOperations);await p.evaluate(()=>{
 window.checklist={};window.failDelete=false;window.failSave=false;window.failMaterial=false;
 const baseReq=req;req=async(path,opt)=>{
  if(path==='/hq/production-launch'){if(opt?.method==='PUT'){writes.push(JSON.parse(opt.body));if(failSave)throw Error('synthetic save failure');Object.assign(checklist,JSON.parse(opt.body));}return {checklist:{state:{...checklist},done:0,total:9},security:{checks:[]},operations:{}};}
  if(path==='/hq/deletion-requests'){reads.push(path);if(failDelete)throw Error('synthetic deletion failure');if(window.holdDelete)await new Promise(r=>window.releaseDelete=r);return {requests:[]};}
  if(path.startsWith('/hq/audit?')){reads.push(path);const q=new URL(path,'https://test.invalid').searchParams;if(window.holdAudit)await new Promise(r=>window.releaseAudit=r);return {events:[{id:q.get('cursor')?'old':'recent',action:'test',createdAt:'2020-01-01',detail:{}}],actions:['test','old_action'],asOf:'2026-11-27T00:00:00Z',nextCursor:q.get('cursor')?'':'["2020-01-01","old"]'};}
  if(path.startsWith('/hq/material-work?')){reads.push(path);const kind=new URL(path,'https://test.invalid').searchParams.get('kind');if(kind==='content'&&failMaterial)throw Error('synthetic material failure');return {items:kind==='training'?[{id:'draft1',title:'합성 작성 중',status:'writing'}]:[],writing:kind==='training'?1:0,review:0};}
  return baseReq(path,opt);
 };
 });if(lateOperations)await p.addScriptTag({content:fs.readFileSync(path.join(root,'hq-operations.js'),'utf8')});else await p.evaluate(()=>CarestepHqOperations.loadMaterials(true));return p;}
for(const width of [1440,390])test('checklist survives requery and navigation; changed fields only save '+width,async t=>{const p=await setup(t,width);await p.evaluate(()=>showView('production'));await p.locator('[data-launch-key]').first().waitFor();const key=await p.locator('[data-launch-key]').first().getAttribute('data-launch-key');await p.locator('[data-launch-key]').first().check();await p.evaluate(()=>loadProductionLaunch());assert.equal(await p.locator('[data-launch-key]').first().isChecked(),true);assert.match(await p.locator('#hqChecklistDraft').innerText(),/저장하지 않은 변경 1개/);await p.evaluate(()=>showView('dashboard'));await p.evaluate(()=>showView('production'));await p.locator('[data-launch-key]').first().waitFor();assert.equal(await p.locator('[data-launch-key]').first().isChecked(),true);await p.locator('#saveProductionChecklist').click();await p.waitForFunction(()=>!CarestepHqOperations.isSaving());assert.deepEqual(await p.evaluate(()=>writes),[{[key]:true}]);assert.equal(await p.locator('#hqChecklistDraft').innerText(),'');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));});
test('partial production failure retries only failed panel and retains checklist',async t=>{const p=await setup(t);await p.evaluate(()=>{failDelete=true;showView('production');});await p.locator('[data-hq-panel-state=deletions] button').waitFor();await p.locator('[data-launch-key]').first().check();await p.evaluate(()=>{reads=[];failDelete=false;});await p.locator('[data-hq-panel-state=deletions] button').click();await p.waitForFunction(()=>document.querySelector('[data-hq-panel-state=deletions]').textContent==='');assert.deepEqual(await p.evaluate(()=>reads),['/hq/deletion-requests']);assert.equal(await p.locator('[data-launch-key]').first().isChecked(),true);});
test('checklist save failure keeps local edits; lock clears drafts and late response',async t=>{const p=await setup(t);await p.evaluate(()=>showView('production'));await p.locator('[data-launch-key]').first().check();await p.evaluate(()=>failSave=true);await p.locator('#saveProductionChecklist').click();await p.waitForFunction(()=>!CarestepHqOperations.isSaving());assert.equal(await p.locator('[data-launch-key]').first().isChecked(),true);await p.evaluate(()=>{holdDelete=true;void loadProductionLaunch();});await p.waitForFunction(()=>typeof releaseDelete==='function');await p.evaluate(()=>{document.querySelector('#loginOverlay').classList.remove('hidden');identity='another';releaseDelete();});await p.waitForFunction(()=>!CarestepHqOperations.hasDirty());assert.equal(await p.locator('[data-launch-key]').count(),0);});
test('audit server filters and snapshot pagination; delayed results cannot replace new search',async t=>{const p=await setup(t);await p.evaluate(()=>showView('audit'));await p.locator('[data-audit-next]:enabled').waitFor();await p.locator('[data-audit-next]').click();await p.waitForFunction(()=>document.querySelector('[data-audit-page]').textContent==='2페이지');assert.ok((await p.evaluate(()=>reads)).some(x=>x.includes('cursor=')&&x.includes('asOf=')));await p.locator('#hqAuditClinic').fill('합성');await p.waitForFunction(()=>reads.some(x=>x.includes('clinic=%ED%95%A9%EC%84%B1')));await p.waitForFunction(()=>document.querySelector('[data-audit-page]').textContent==='1페이지');assert.match(await p.locator('#hqAuditSummary').innerText(),/전체 이력 검색/);assert.equal(await p.locator('#hqAuditAction option[value=old_action]').count(),1);assert.deepEqual(await p.evaluate(()=>writes),[]);});
test('material queue retries a source only and opens existing draft without generation',async t=>{const p=await setup(t);await p.evaluate(()=>{failMaterial=true;void CarestepHqOperations.loadMaterials(true);});await p.locator('[data-work-kind=training] .hq-work-item').waitFor();await p.locator('[data-work-kind=content]').getByRole('button',{name:'다시 조회',exact:true}).waitFor();await p.evaluate(()=>{reads=[];failMaterial=false;});await p.locator('[data-work-kind=content]').getByRole('button',{name:'다시 조회',exact:true}).click();await p.waitForFunction(()=>document.querySelector('[data-work-kind=content]').textContent.includes('해당 자료 없음'));assert.deepEqual(await p.evaluate(()=>reads),['/hq/material-work?kind=content']);await p.evaluate(()=>{CarestepTraining.openVersion=id=>window.opened=id;});await p.locator('[data-work-kind=training] .hq-work-item').click();assert.equal(await p.evaluate(()=>opened),'draft1');assert.deepEqual(await p.evaluate(()=>writes),[]);});
test('paused and expired-trial hospitals are distinct from current action counts; portfolios keep all records',async t=>{const p=await setup(t);await p.evaluate(()=>{
 const base=req;window.testHospitals=[{clinicId:'active',clinicName:'사용 병원',status:'risk',steps:[],subscription:{status:'active'}},{clinicId:'paused',clinicName:'중지 병원',status:'risk',steps:[],subscription:{status:'paused'}},{clinicId:'expired',clinicName:'종료 병원',status:'risk',steps:[],subscription:{status:'trialing',trialDaysLeft:-1}}];req=async(path,o)=>['/hq/onboarding','/hq/customer-success'].includes(path)?{clinics:testHospitals,summary:{risk:3}}:base(path,o);return loadHqActionCenter();
 });assert.equal(await p.locator('#acOnboardingAttention').innerText(),'1');assert.equal(await p.locator('#acCustomerRisk').innerText(),'1');assert.match(await p.locator('#hqDeferredHospitals summary').innerText(),/2곳/);await p.evaluate(()=>{customerSuccessPortfolio={clinics:testHospitals};renderCustomerSuccess();});assert.equal(await p.locator('#customerSuccessRows tr.hq-row-priority').count(),3);await p.evaluate(()=>{document.querySelector('#hqScope-customerSuccess').value='active';renderCustomerSuccess();});assert.equal(await p.locator('#customerSuccessRows tr.hq-row-priority').count(),1);assert.deepEqual(await p.evaluate(()=>writes),[]);});


test('slow deletion lookup does not block checklist or incident rendering; dashboard fits mobile',async t=>{const p=await setup(t,390);await p.evaluate(()=>{holdDelete=true;showView('production');});await p.locator('[data-launch-key]').first().waitFor();await p.locator('[data-inc-position]').waitFor();assert.ok(await p.locator('[data-launch-key]').count()>0);await p.waitForFunction(()=>typeof releaseDelete==='function');await p.evaluate(()=>{releaseDelete();showView('dashboard');});await p.locator('[data-work-kind=training] .hq-work-item').waitFor();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:path.resolve(root,'../hq-operations-mobile.png'),fullPage:true});});
test('changing audit query invalidates an older in-flight reply immediately',async t=>{const p=await setup(t);await p.evaluate(()=>showView('audit'));await p.locator('.hq-audit-table').waitFor();await p.evaluate(()=>{holdAudit=true;window.waitingAudit=loadAudit();});await p.waitForFunction(()=>typeof releaseAudit==='function');await p.locator('#hqAuditClinic').fill('다른 조건');await p.evaluate(()=>{holdAudit=false;releaseAudit();});await p.waitForFunction(()=>document.querySelector('#hqAuditSummary').textContent.includes('전체 이력 검색'));assert.ok((await p.evaluate(()=>reads)).some(x=>x.includes('clinic=%EB%8B%A4%EB%A5%B8')));});

test('real training direct-open waits for first list and actor before opening existing document',async t=>{
 const p=await setup(t);await p.evaluate(()=>{
  const previous=req;req=async(path,opt)=>{if(path==='/hq/training/'){reads.push(path);await new Promise(r=>window.finishTrainingList=r);return {actor:{common:true,capabilities:{edit:true,review:true}},courses:[],assignments:[],members:[],categories:[]};}
  if(path==='/hq/training/versions/draft1'){reads.push(path);return {document:{id:'draft1',title:'실제 연결 시험 초안',kind:'education',status:'draft',editable:true,common:true,version:1,revision:1,sources:[],body:{sections:[{key:'clinical',items:[{text:'가상 자료'}]}],gaps:[],quiz:[]}}};}
  return previous(path,opt);};return CarestepHqOperations.loadMaterials(true);
 });await p.locator('[data-work-kind=training] .hq-work-item').click();await p.waitForFunction(()=>typeof finishTrainingList==='function');assert.equal(await p.locator('dialog[open]').count(),0);assert.ok(!(await p.evaluate(()=>reads)).includes('/hq/training/versions/draft1'));await p.evaluate(()=>finishTrainingList());await p.getByRole('heading',{name:'실제 연결 시험 초안',exact:true}).waitFor();assert.equal(await p.locator('dialog[open]').count(),1);assert.deepEqual(await p.evaluate(()=>writes),[]);
});
test('training direct-open is cancelled when operator leaves during first list load',async t=>{
 const p=await setup(t);await p.evaluate(()=>{const previous=req;req=async(path,opt)=>{if(path==='/hq/training/'){await new Promise(r=>window.finishTrainingList=r);return {actor:{capabilities:{}},courses:[],assignments:[],members:[],categories:[]};}return previous(path,opt);};return CarestepHqOperations.loadMaterials(true);});await p.locator('[data-work-kind=training] .hq-work-item').click();await p.waitForFunction(()=>typeof finishTrainingList==='function');await p.evaluate(()=>{showView('dashboard');finishTrainingList();});assert.equal(await p.locator('dialog[open]').count(),0);assert.deepEqual(await p.evaluate(()=>writes),[]);
});

for(const view of ['onboarding','customerSuccess'])test('scope survives route restoration and all reset paths clear it '+view,async t=>{
 const p=await setup(t);await p.evaluate(view=>{showView(view);const rows=[{clinicId:'a',clinicName:'이용 병원',status:'risk',steps:[],subscription:{status:'active'}},{clinicId:'b',clinicName:'중지 병원',status:'risk',steps:[],subscription:{status:'paused'}}];if(view==='onboarding'){onboardingPortfolio={clinics:rows};renderOnboardingPortfolio();}else{customerSuccessPortfolio={clinics:rows};renderCustomerSuccess();}},view);
 await p.locator('#hqScope-'+view).selectOption('deferred');await p.locator('#'+view+'Search').fill('없음');
 await p.evaluate(()=>{const saved=JSON.parse(sessionStorage.getItem('carestep_hq_ui_v20261020'));window.savedFilters=saved.filters;});
 assert.equal(await p.evaluate(v=>savedFilters['hqScope-'+v],view),'deferred');
 await p.evaluate(view=>{document.getElementById('hqScope-'+view).value='all';CarestepHqUX.restoreRoute();},view);
 assert.equal(await p.locator('#hqScope-'+view).inputValue(),'deferred');
 const reset=view==='onboarding'?'onboarding_reset':'cs_reset';
 await p.locator('[data-hq-empty-action='+reset+']').click();
 assert.equal(await p.locator('#hqScope-'+view).inputValue(),'all');assert.equal(await p.locator('#'+view+'Search').inputValue(),'');
 if(view==='customerSuccess'){await p.locator('#hqScope-'+view).selectOption('deferred');await p.locator('#hqAdoptionReset').click();assert.equal(await p.locator('#hqScope-'+view).inputValue(),'all');}
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('material short revisit reuses cache, refresh preserves rows/count and one failed source keeps prior result',async t=>{
 const p=await setup(t);await p.evaluate(()=>{reads=[];showView('billing');showView('dashboard');});
 await p.waitForTimeout(80);assert.equal((await p.evaluate(()=>reads)).filter(x=>x.startsWith('/hq/material-work?')).length,0);
 await p.evaluate(()=>{const previous=req;req=async(path,opt)=>{if(path.includes('material-work?kind=training')){await new Promise(r=>window.finishMaterial=r);throw Error('합성 연결 실패');}return previous(path,opt);};void CarestepHqOperations.loadMaterials(true);});
 await p.waitForFunction(()=>typeof finishMaterial==='function');assert.equal(await p.locator('[data-work-kind=training] .hq-work-item').count(),1);assert.equal(await p.locator('[data-work-tab=writing]').innerText(),'작성 중 1');
 await p.evaluate(()=>finishMaterial());await p.locator('[data-work-kind=training]').getByRole('button',{name:'다시 조회',exact:true}).waitFor();
 assert.equal(await p.locator('[data-work-kind=training] .hq-work-item').count(),1);assert.match(await p.locator('[data-work-kind=training]').innerText(),/이전 결과 유지/);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});

for(const width of [1440,390])test('empty sources stay compact and review tab retains access '+width,async t=>{
 const p=await setup(t,width);await p.evaluate(()=>showView('dashboard'));await p.locator('[data-work-kind=training] .hq-work-item').waitFor();
 assert.equal(await p.locator('.hq-work-sources [data-work-kind]').count(),1);assert.equal(await p.locator('.hq-work-empty [data-work-kind]').count(),3);
 await p.locator('[data-work-tab=review]').click();assert.equal(await p.locator('.hq-work-empty [data-work-kind]').count(),4);assert.ok(await p.locator('.hq-work-sources').isHidden());assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.locator('[data-work-kind=protocols] button').click();assert.equal(await p.evaluate(()=>location.hash),'#protocols');assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('audit loading, failed and empty results have distinct messages and readable known events',async t=>{
 const p=await setup(t);await p.evaluate(()=>{const previous=req;req=async(path,opt)=>{if(path.startsWith('/hq/audit?')){if(window.auditScenario==='wait'){await new Promise(r=>window.finishAudit=r);throw Error('합성 실패');}if(window.auditScenario==='empty')return {events:[],actions:[]};return {events:[{action:'hq.individual_login',targetType:'hq_session',detail:{expiresAt:'2026-12-01T00:00:00Z'}},{action:'guardian.publish',targetType:'content',detail:{reviewerName:'가상 검토자',version:3}},{action:'incident.status',detail:{status:'resolved'}}],actions:['hq.individual_login','guardian.publish']};}return previous(path,opt);};auditScenario='wait';showView('audit');});
 await p.waitForFunction(()=>typeof finishAudit==='function');assert.match(await p.locator('#auditList').innerText(),/불러오고/);assert.doesNotMatch(await p.locator('#auditList').innerText(),/없습니다/);
 await p.evaluate(()=>finishAudit());await p.locator('[data-audit-retry]:visible').waitFor();assert.match(await p.locator('#auditList').innerText(),/확인하지 못/);assert.doesNotMatch(await p.locator('#auditList').innerText(),/없습니다/);
 await p.evaluate(()=>{auditScenario='empty';return loadAudit();});assert.match(await p.locator('#auditList').innerText(),/조건에 맞는.*없습니다/);
 await p.evaluate(()=>{auditScenario='ready';return loadAudit();});const text=await p.locator('#auditList').innerText();assert.match(text,/운영자 개인 인증 로그인/);assert.match(text,/보호자 안내자료 게시/);assert.match(text,/해결 완료/);assert.match(text,/로그인 만료 시각/);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('successful saved changes invalidate material cache through the request wrapper',async t=>{
 const p=await setup(t,1440,true);await p.evaluate(()=>CarestepHqOperations.loadMaterials(true));await p.evaluate(()=>{reads=[];});
 await p.evaluate(()=>req('/hq/production-launch',{method:'PUT',body:'{}'}));
 await p.evaluate(()=>CarestepHqOperations.loadMaterials());
 const workReads=(await p.evaluate(()=>reads)).filter(x=>x.startsWith('/hq/material-work?')||x.includes('consent-explanations?view=catalog'));
 assert.equal(workReads.length,4);
});

test('previous consent drafts enter history only when their own source has a current published explanation',async t=>{
 const p=await setup(t);
 await p.evaluate(async()=>{
  const counts=[2,2,2,3,2,3,2,3],catalog=[];
  const row=(id,sourceContentId,status,sourceCurrent,disease=id)=>({
   id,sourceContentId,status,sourceCurrent,disease,variantId:'one',species:'cat',title:disease,procedure:'합성 처치',
   revision:2,reviewProgress:{pending:status==='draft'?1:0},gaps:1,createdAt:'2026-12-19T00:00:00Z'
  });
  counts.forEach((count,i)=>{
   for(let j=0;j<count;j++)catalog.push(row('old-'+i+'-'+j,'source-'+i,'draft',false));
   catalog.push(row('published-'+i,'source-'+i,'published',true));
  });
  catalog.push({...catalog[0],variantId:'two'});
  catalog.push(row('pending-other-source','another-source','draft',false,'published-0'));
  catalog.push(row('pending-withdrawn','withdrawn-source','draft',false));
  catalog.push(row('withdrawn','withdrawn-source','retired',true));
  catalog.push(row('pending-current','source-0','draft',true));
  catalog.push(row('pending-older-publication','stale-source','draft',false));
  catalog.push(row('older-publication','stale-source','published',false));
  window.consentRows=catalog;window.consentStatusReads=0;
  const original=req;
  req=async(path,opt)=>{
   if(path==='/hq/material-work?kind=consentLibrary'){
    if(window.consentStatusFails)throw Error('합성 근거 조회 실패');
    const current=new Set(consentRows.filter(x=>x.status==='published'&&x.sourceCurrent).map(x=>x.sourceContentId));
    const active=new Map(consentRows.filter(x=>x.status==='draft'&&(x.sourceCurrent||!current.has(x.sourceContentId))).map(x=>[x.id,{id:x.id,title:x.disease,status:'review'}]));
    return {writing:0,review:active.size,items:[...active.values()]};
   }
   if(path.endsWith('consent-explanations?view=catalog'))return {items:consentRows,sourceStatusComplete:true};
   if(path.endsWith('consent-explanations?view=source-status')){consentStatusReads++;throw Error('요약 응답에는 별도 원본 조회가 필요 없습니다.');}
   if(path.endsWith('consent-explanations/old-0-0')){
    const fields=Object.fromEntries(['diagnosis','necessity','method','risks','precautions'].map(key=>[key,{text:'당시 저장된 설명',evidence:[]}]));
    return {document:{...consentRows[0],sources:[],variants:[{id:'one',title:'당시 처치',procedure:'처치',fields,patientChecks:[],gaps:[],gapResolutions:[]}]}};
   }
   return original(path,opt);
  };
  await CarestepHqOperations.loadMaterials(true);
 });
 await p.locator('[data-work-tab=review]').click();
 assert.equal(await p.locator('[data-work-tab=review]').innerText(),'검토 대기 4');
 assert.equal(await p.locator('[data-work-kind=consentLibrary] .hq-work-item').count(),4);
 await p.evaluate(async()=>{consentStatusFails=true;await CarestepHqOperations.loadMaterials(true);});
 assert.equal(await p.locator('[data-work-tab=review]').innerText(),'검토 대기 4');
 assert.match(await p.locator('[data-work-kind=consentLibrary]').innerText(),/이전 결과 유지/);
 await p.evaluate(()=>{consentStatusFails=false;showView('consentLibrary');});
 await p.waitForFunction(()=>document.querySelector('option[value=history]').textContent.includes('19건'));
 const status=p.locator('[data-ce-filter]'),entries=p.locator('[data-ce-list] [data-ce-open]');
 await status.selectOption('draft');
 assert.deepEqual((await entries.evaluateAll(rows=>rows.map(b=>b.dataset.ceOpen))).sort(),[
  'pending-current','pending-older-publication','pending-other-source','pending-withdrawn'
 ]);
 await status.selectOption('remaining');
 assert.equal(await entries.count(),4);
 await status.selectOption('history');
 assert.equal(await entries.count(),19);
 assert.equal(await p.getByRole('button',{name:'이력 보기',exact:true}).count(),19);
 await p.locator('[data-ce-open=old-0-0]').click();
 await p.getByText('이전 초안 이력입니다. 동일한 원본의 최신 설명이 공개 중입니다.').waitFor();
 await p.getByText('당시 저장된 설명').first().waitFor();
 assert.equal(await p.locator('[data-ce-save],[data-ce-publish]').count(),0);
 await p.getByRole('button',{name:'목록으로',exact:true}).click();
 await p.evaluate(()=>{consentRows.find(x=>x.id==='published-0').sourceCurrent=false;return CarestepConsentLibrary.open();});
 await p.waitForFunction(()=>document.querySelector('option[value=history]').textContent.includes('17건'));
 await status.selectOption('draft');
 assert.equal(await entries.count(),6);
 await p.evaluate(async()=>{showView('dashboard');await CarestepHqOperations.loadMaterials(true);});
 await p.waitForFunction(()=>document.querySelector('[data-work-tab=review]').textContent==='검토 대기 6');
 assert.equal(await p.evaluate(()=>consentStatusReads),0);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('lock during material refresh clears cached data and ignores late responses',async t=>{
 const p=await setup(t);await p.evaluate(()=>{const prior=req;req=async(path,opt)=>{if(path.includes('material-work?kind=training'))await new Promise(r=>window.finishMaterial=r);return prior(path,opt);};void CarestepHqOperations.loadMaterials(true);});
 await p.waitForFunction(()=>typeof finishMaterial==='function');await p.evaluate(()=>{document.querySelector('#loginOverlay').classList.remove('hidden');identity='other';finishMaterial();});await p.waitForFunction(()=>document.querySelectorAll('.hq-work-item').length===0);assert.equal(await p.locator('.hq-work-item').count(),0);
});

for(const width of [1440,390])test('adoption metrics follow scope, search and quick filters without changing source records '+width,async t=>{
 const p=await setup(t,width);await p.evaluate(()=>{
  window.originalPortfolio={generatedAt:'2026-11-27T00:00:00Z',summary:{total:99,risk:99},clinics:[
   {clinicId:'a',clinicName:'정상 병원',status:'healthy',planCode:'BASIC',adoptionScore:80,riskScore:10,subscription:{status:'active'}},
   {clinicId:'b',clinicName:'확인 병원',status:'risk',planCode:'PRO',adoptionScore:20,riskScore:90,inactive14:true,trialEnding:true,subscription:{status:'active'}},
   {clinicId:'c',clinicName:'중지 병원',status:'risk',planCode:'PRO',adoptionScore:0,riskScore:100,inactive14:true,subscription:{status:'paused'}}]};
  window.portfolioBefore=JSON.stringify(originalPortfolio);const prior=req;req=(path,opt)=>path==='/hq/customer-success'?Promise.resolve(originalPortfolio):prior(path,opt);showView('customerSuccess');
 });
 await p.waitForFunction(()=>!document.getElementById('customerSuccessRefresh').disabled);
 assert.equal(await p.locator('#csTotal').innerText(),'3');assert.equal(await p.locator('#csRisk').innerText(),'2');
 await p.locator('#hqScope-customerSuccess').selectOption('active');
 assert.equal(await p.locator('#csTotal').innerText(),'2');assert.equal(await p.locator('#csRisk').innerText(),'1');assert.equal(await p.locator('#csTrialEnding').innerText(),'1');assert.match(await p.locator('#hqAdoptionResults').innerText(),/선택 범위 2곳 · 현재 표시 2곳/);
 await p.locator('#customerSuccessSearch').fill('정상');assert.equal(await p.locator('#csTotal').innerText(),'1');assert.equal(await p.locator('#csRisk').innerText(),'0');assert.equal(await p.locator('#csTrialEnding').innerText(),'0');
 await p.locator('#customerSuccessSearch').fill('없는 병원');assert.equal(await p.locator('#csTotal').innerText(),'0');assert.equal(await p.locator('#csRisk').innerText(),'0');
 await p.locator('#hqAdoptionReset').click();await p.locator('[data-cs-quick=risk]').click();assert.equal(await p.locator('#csTotal').innerText(),'2');assert.equal(await p.locator('#csRisk').innerText(),'2');
 await p.locator('#hqAdoptionReset').click();assert.equal(await p.locator('#csTotal').innerText(),'3');
 assert.equal(await p.evaluate(()=>JSON.stringify(customerSuccessPortfolio)),await p.evaluate(()=>portfolioBefore));assert.deepEqual(await p.evaluate(()=>writes),[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('review-ready guardian material is in review tab and direct-open preserves its identity',async t=>{
 const p=await setup(t);await p.evaluate(()=>{const previous=req;req=async(path,opt)=>path==='/hq/material-work?kind=content'?{writing:1,review:1,items:[{id:'review-doc',title:'합성 검토 자료',status:'review'},{id:'failed-doc',title:'합성 재작성 자료',status:'writing'}]}:previous(path,opt);GuardianStudio.open=id=>window.openedGuardian=id;return CarestepHqOperations.loadMaterials(true);});
 await p.evaluate(()=>showView('dashboard'));assert.equal(await p.locator('[data-work-tab=writing]').innerText(),'작성 중 2');assert.equal(await p.locator('[data-work-tab=review]').innerText(),'검토 대기 1');
 await p.locator('[data-work-tab=review]').click();assert.equal(await p.locator('[data-work-kind=content] .hq-work-item').innerText(),'합성 검토 자료');await p.locator('[data-work-kind=content] .hq-work-item').click();assert.equal(await p.evaluate(()=>openedGuardian),'review-doc');assert.deepEqual(await p.evaluate(()=>writes),[]);
});

for(const width of [1440,390])test('signup overview counts and recent reasons remain compact '+width,async t=>{
 const p=await fixture(t,width);await p.evaluate(()=>{
  const before=req;req=async(path,opt)=>path.startsWith('/hq/signup-monitor?')?{ok:true,asOf:'2026-11-27T10:00:00Z',accepted:2,failed:3,cancelled:1,reasons:[{label:'필수 입력·형식 확인',count:3}],recent:[{at:'2026-11-27T10:00:00Z',label:'필수 입력·형식 확인',source:'server'},{at:'2026-11-27T10:00:00Z',label:'통신 실패·응답 확인 불가',source:'browser'}]}:before(path,opt);
  showView('approval');
 });await p.locator('#hqSignupMonitor .storage-kpis').waitFor();assert.deepEqual(await p.locator('#hqSignupMonitor strong').allTextContents(),['2건','3건','1건']);await p.locator('#hqSignupMonitor summary').click();assert.match(await p.locator('#hqSignupMonitor').innerText(),/서버 확인/);assert.match(await p.locator('#hqSignupMonitor').innerText(),/접수 여부 확인 필요/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(await p.evaluate(()=>writes),[]);
});
test('signup overview failure preserves approval list and retry never reports false zero',async t=>{
 const p=await fixture(t);await p.evaluate(()=>{
  window.failSignupMonitor=true;const before=req;req=async(path,opt)=>{if(path.startsWith('/hq/clinics?'))return {clinics:[{id:'pending',name:'합성 신청 병원',createdAt:'2026-11-27',plan:'PILOT',members:1}]};if(path.startsWith('/hq/signup-monitor?')){if(failSignupMonitor)throw Error('synthetic failure');return {ok:true,asOf:new Date().toISOString(),accepted:1,failed:0,cancelled:0};}return before(path,opt);};showView('approval');
 });await p.getByRole('button',{name:'현황 다시 조회'}).waitFor();assert.match(await p.locator('#approvalList').innerText(),/합성 신청 병원/);assert.equal(await p.locator('#hqSignupMonitor strong').count(),0);await p.evaluate(()=>failSignupMonitor=false);await p.getByRole('button',{name:'현황 다시 조회'}).click();await p.locator('#hqSignupMonitor strong').first().waitFor();assert.equal(await p.locator('#hqSignupMonitor strong').first().innerText(),'1건');
});
test('signup period and operator switches reject stale overview results',async t=>{
 const p=await fixture(t);await p.evaluate(()=>{
  const before=req;req=async(path,opt)=>{if(path.startsWith('/hq/signup-monitor?')){const days=new URL(path,'https://synthetic.invalid').searchParams.get('days');if(days==='7')await new Promise(r=>window.releaseSignup=r);return {ok:true,asOf:new Date().toISOString(),accepted:Number(days),failed:0,cancelled:0};}return before(path,opt);};showView('approval');
 });await p.waitForFunction(()=>!!window.releaseSignup);await p.locator('#hqSignupMonitor select').selectOption('30');await p.waitForFunction(()=>document.querySelector('#hqSignupMonitor strong')?.textContent==='30건');await p.evaluate(()=>releaseSignup());assert.equal(await p.locator('#hqSignupMonitor strong').first().innerText(),'30건');
 await p.evaluate(()=>{document.getElementById('loginOverlay').classList.remove('hidden');});await p.waitForFunction(()=>document.querySelectorAll('#hqSignupMonitor strong').length===0);
});

for(const width of [1440,320])test('preventive recall receipt recovers a lost response with only result reads '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{
  const previous=req;window.recallCalls=[];window.recallLookupCount=0;window.failDeploymentRead=false;window.recallAuditReads=[];
  req=async(path,opt)=>{
   if(path==='/hq/deployment-status'){
    if(failDeploymentRead)throw Error('Synthetic deployment status failure');
    return {ok:true,automation:[{jobName:'preventive_push_daily',healthy:true,status:'ok'}]};
   }
   if(path.startsWith('/hq/audit?recallRunId=')){
    const runId=new URL(path,'https://test.invalid').searchParams.get('recallRunId');
    recallAuditReads.push(runId);
    if(recallAuditReads.length===1)throw Error('Synthetic audit lookup failure');
    return {events:[{action:'automation.manual_run',detail:{runId,status:'completed'}},{action:'automation.manual_start',detail:{runId,status:'running'}}]};
   }
   if(path.startsWith('/hq/automation/preventive_push_daily/runs/')){
    const method=opt?.method||'GET',runId=path.split('/').pop();
    recallCalls.push({method,runId});
    if(method==='POST')throw Error('Synthetic execution response loss');
    recallLookupCount++;
    if(recallLookupCount===1)throw Error('Synthetic result lookup failure');
    const startedAt='2026-12-28T11:00:00Z';
    if(recallLookupCount===2)return {ok:true,run:{runId,status:'running',startedAt}};
    return {ok:true,run:{runId,status:'completed',startedAt,auditAvailable:true,finishedAt:'2026-12-28T11:00:02Z',result:{accepted:1,duplicate:2,unconfirmed:1}}};
   }
   return previous(path,opt);
  };
  document.querySelector('#hqDashboardDiagnostics').open=true;
  return loadHqDeploymentStatus();
 });
 const start=p.locator('[data-hq-automation=preventive_push_daily]');
 const result=p.getByRole('region',{name:'예방 리콜 실행 결과'});
 const status=result.locator('#hqRecallRunStatus');
 const lookup=result.getByRole('button',{name:'실행 결과 조회'});
 assert.equal(await start.innerText(),'예방 리콜 수동 실행');
 assert.match(await p.locator('#hqRecallAutomationStatus').innerText(),/상태 · 정상/);
 await start.click();
 await p.getByRole('button',{name:'확인 후 진행',exact:true}).click();
 await p.getByText('실행 결과를 조회하지 못했습니다.',{exact:false}).waitFor();
 const number=await result.locator('code').innerText();
 assert.match(number,/^[a-f0-9-]{36}$/);
 assert.ok(await start.isDisabled());
 assert.deepEqual(await p.evaluate(()=>recallCalls),['POST','GET'].map(method=>({method,runId:number})));
 await lookup.click();
 assert.match(await status.innerText(),/같은 번호로 조회/);
 assert.ok(await start.isDisabled());
 await lookup.click();
 assert.match(await status.innerText(),/실행 결과를 확인했습니다/);
 assert.deepEqual(await result.locator('#hqRecallRunCounts > div').allTextContents(),['새 발송 접수1건','중복으로 건너뜀2건','결과 미확정1건']);
 await result.getByText('이 실행의 감사 기록 보기',{exact:true}).click();
 await result.getByRole('button',{name:'감사 기록 다시 조회'}).click();
 const audit=result.locator('#hqRecallAuditEvents');
 await audit.getByText('실행 결과 기록',{exact:true}).waitFor();
 assert.deepEqual(await audit.locator('strong').allTextContents(),['실행 요청 접수','실행 결과 기록']);
 await audit.getByText('원본 상세',{exact:true}).last().click();
 assert.equal(JSON.parse(await audit.locator('pre').last().innerText()).runId,number);
 assert.deepEqual(await p.evaluate(()=>recallAuditReads),[number,number]);
 await p.evaluate(()=>{failDeploymentRead=true;return loadHqDeploymentStatus();});
 assert.equal(await result.locator('code').innerText(),number);
 assert.match(await status.innerText(),/실행 결과를 확인했습니다/);
 assert.ok((await audit.locator('pre').last().innerText()).includes(number));
 assert.deepEqual(await p.evaluate(()=>recallCalls),['POST','GET','GET','GET'].map(method=>({method,runId:number})));
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [1440,320])test('HQ restores the receipt after reload and retries the same result lookup '+width,async t=>{
 const context=await browser.newContext({viewport:{width,height:950}});
 const endpoint='https://hq-recall-test.invalid',session='synthetic-hq-recall-session';
 const prefix='/hq/automation/preventive_push_daily/runs/';
 const calls=[],errors=[];
 let failLookup=true,failLatest=false,healthBlocked=false,allowHealth,receiptNumber=null;
 const automation={jobName:'preventive_push_daily',healthy:true,status:'ok'};
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method();
  if(url.origin===origin&&method==='GET')return route.continue();
  if(url.origin!==endpoint)return route.abort();
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(method==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.pathname==='/hq/health'&&healthBlocked)await new Promise(resolve=>allowHealth=resolve);
  if(url.pathname===prefix+'latest'){
   if(failLatest){failLatest=false;return route.abort('failed');}
   const actor=request.headers()['x-carestep-hq-session'];
   return route.fulfill({headers,json:{ok:true,runId:actor===session||actor==='returning-hq-session'?receiptNumber:null}});
  }
  if(url.pathname.startsWith(prefix)){
   const runId=url.pathname.slice(prefix.length);
   calls.push({method,runId});
   assert.ok([session,'returning-hq-session'].includes(request.headers()['x-carestep-hq-session']));
   if(method==='POST'){receiptNumber=runId;return route.abort('failed');}
   if(failLookup){failLookup=false;return route.abort('failed');}
   return route.fulfill({headers,json:{ok:true,run:{runId,status:'completed',result:{accepted:1,duplicate:2,unconfirmed:1}}}});
  }
  if(method!=='GET'){errors.push('Unexpected write '+url.pathname);return route.abort();}
  return route.fulfill({headers,json:{ok:true,automation:[automation],clinics:[],contents:[],items:[],requests:[],incidents:[]}});
 });
 const p=await context.newPage();
 p.on('pageerror',error=>errors.push(error.message));
 t.after(async()=>{await context.close();assert.deepEqual(errors,[]);});
 await p.goto(origin+'/hq.html');
 await p.evaluate(({endpoint,session})=>{
  localStorage.setItem('carestep_hq_endpoint_v20261020',endpoint);
  localStorage.setItem('carestep_hq_session_v1013',session);
  localStorage.setItem('carestep_hq_session_exp_v1013','2099-01-01T00:00:00Z');
 },{endpoint,session});
 await p.reload();
 await p.locator('#loginOverlay').waitFor({state:'hidden'});
 await p.locator('#hqDashboardDiagnostics summary').first().click();
 const start=p.locator('[data-hq-automation=preventive_push_daily]');
 const panel=p.getByRole('region',{name:'예방 리콜 실행 결과'});
 const lookup=panel.getByRole('button',{name:'실행 결과 조회'});
 await start.click();
 await p.getByRole('button',{name:'확인 후 진행',exact:true}).click();
 await p.getByText('실행 결과를 조회하지 못했습니다.',{exact:false}).waitFor();
 const id=await panel.locator('code').innerText();
 assert.match(id,/^[a-f0-9-]{36}$/);
 const stored=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('carestep_hq_preventive_run_v1')));
 assert.deepEqual(Object.keys(stored).sort(),['id','scope']);
 assert.equal(stored.id,id);
 assert.match(stored.scope,/^[a-f0-9]{64}$/);
 failLookup=true;
 healthBlocked=true;
 await p.reload();
 try{
  assert.equal(await panel.isVisible(),false);
  assert.deepEqual(calls,['POST','GET'].map(method=>({method,runId:id})));
 }finally{
  healthBlocked=false;
  allowHealth?.();
 }
 await lookup.waitFor();
 assert.equal(await panel.locator('code').innerText(),id);
 await start.waitFor();
 assert.ok(await start.isDisabled());
 await p.getByText('실행 결과를 조회하지 못했습니다.',{exact:false}).waitFor();
 assert.deepEqual(calls,['POST','GET','GET'].map(method=>({method,runId:id})));
 assert.equal(await panel.locator('code').innerText(),id);
 assert.ok(await start.isDisabled());
 await lookup.click();
 await p.getByText('실행 결과를 확인했습니다.',{exact:false}).waitFor();
 assert.deepEqual(await panel.locator('#hqRecallRunCounts > div').allTextContents(),['새 발송 접수1건','중복으로 건너뜀2건','결과 미확정1건']);
 failLatest=true;
 const fresh=await context.newPage();
 fresh.on('pageerror',error=>errors.push(error.message));
 await fresh.goto(origin+'/hq.html');
 await fresh.getByRole('button',{name:'이전 실행 다시 조회'}).click();
 await fresh.getByText('실행 결과를 확인했습니다.',{exact:false}).waitFor();
 assert.equal(await fresh.locator('#hqRecallRunNumber').innerText(),id);
 await fresh.close();
 await p.evaluate(()=>localStorage.setItem('carestep_hq_session_v1013','returning-hq-session'));
 await p.reload();
 await p.getByText('실행 결과를 확인했습니다.',{exact:false}).waitFor();
 assert.equal(await panel.locator('code').innerText(),id);
 await p.evaluate(()=>localStorage.setItem('carestep_hq_session_v1013','different-hq-session'));
 await p.reload();
 await p.locator('#loginOverlay').waitFor({state:'hidden'});
 assert.equal(await panel.isVisible(),false);
 assert.deepEqual(calls,['POST','GET','GET','GET','GET','GET'].map(method=>({method,runId:id})));
});

for(const width of [1440,320])test('cross-tab HQ session changes clear open audit details and discard in-flight results '+width,async t=>{
 const p=await setup(t,width);
 const controller=await p.context().newPage();
 await controller.route('**/cross-tab-session',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>HQ test tab</title>'}));
 await controller.goto(origin+'/cross-tab-session');
 const sessionKey='carestep_hq_session_v1013';
 const oldRun='a1111111-1111-4111-8111-111111111111';
 await p.evaluate(({sessionKey,oldRun})=>{
  localStorage.setItem(sessionKey,'old-account');
  hqSessionToken=()=>localStorage.getItem(sessionKey)||'';
  const previous=req;
  req=async(path,options)=>{
   if(!path.startsWith('/hq/audit?'))return previous(path,options);
   if(window.holdCrossTabAudit)await new Promise(resolve=>{window.finishCrossTabAudit=resolve;});
   return {events:[{id:'synthetic-recall-audit',action:'automation.manual_run',targetType:'automation',detail:{runId:oldRun}}]};
  };
  showView('audit');
 },{sessionKey,oldRun});
 await p.getByText('원본 상세',{exact:true}).click();
 assert.match(await p.locator('#auditList pre').innerText(),new RegExp(oldRun));
 await controller.evaluate(key=>localStorage.setItem(key,'new-account'),sessionKey);
 const retry=p.locator('[data-audit-retry]');
 await retry.waitFor();
 assert.equal(await p.locator('#auditList pre').count(),0);

 await p.evaluate(()=>{window.holdCrossTabAudit=true;window.crossTabAudit=loadAudit();});
 await p.waitForFunction(()=>typeof finishCrossTabAudit==='function');
 await controller.evaluate(key=>localStorage.removeItem(key),sessionKey);
 await p.getByText('HQ 연결 후 기록을 확인할 수 있습니다.',{exact:true}).waitFor();
 assert.equal(await retry.isVisible(),false);
 await controller.evaluate(key=>localStorage.setItem(key,'new-account'),sessionKey);
 await retry.waitFor();
 await p.evaluate(()=>{finishCrossTabAudit();return crossTabAudit;});
 assert.equal(await p.locator('#auditList pre').count(),0);
 assert.ok(await retry.isVisible());
});

for(const width of [1440,320])test('audit Enter retry moves focus on success or failure only when focus stayed put '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{
  const previous=req;
  window.auditLookups=0;
  req=async(path,options)=>{
   if(!path.startsWith('/hq/audit?'))return previous(path,options);
   auditLookups++;
   if(auditLookups===1||auditLookups===5)throw Error('Initial lookup failed');
   await new Promise(resolve=>{window.releaseAuditRetry=resolve;});
   if(auditLookups<=3)throw Error('Retry connection failed');
   return {events:[{id:'audit-result',action:'automation.manual_run',targetType:'automation',detail:{status:'completed'}}]};
  };
  showView('audit');
 });
 const retry=p.locator('[data-audit-retry]');
 await retry.waitFor();
 await retry.focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>auditLookups===2&&typeof releaseAuditRetry==='function');
 await p.evaluate(()=>{releaseAuditRetry();delete window.releaseAuditRetry;});
 await p.waitForFunction(()=>document.activeElement===document.querySelector('[data-audit-retry]'));
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>auditLookups===3&&typeof releaseAuditRetry==='function');
 const filter=p.locator('#hqAuditClinic');
 await filter.focus();
 await p.evaluate(()=>{releaseAuditRetry();delete window.releaseAuditRetry;});
 await retry.waitFor();
 assert.equal(await filter.evaluate(element=>document.activeElement===element),true);
 await retry.focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>auditLookups===4&&typeof releaseAuditRetry==='function');
 await p.evaluate(()=>{releaseAuditRetry();delete window.releaseAuditRetry;});
 await p.waitForFunction(()=>document.activeElement===document.getElementById('hqAuditSummary'));

 await p.evaluate(()=>loadAudit());
 await retry.waitFor();
 await retry.focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>auditLookups===6&&typeof releaseAuditRetry==='function');
 await filter.focus();
 await p.evaluate(()=>{releaseAuditRetry();delete window.releaseAuditRetry;});
 await p.locator('#auditList').getByText('자동화 작업 직접 실행',{exact:true}).waitFor();
 assert.equal(await filter.evaluate(element=>document.activeElement===element),true);
});
