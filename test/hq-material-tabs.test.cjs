const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let browser,server,origin;
before(async()=>{
 server=http.createServer((req,res)=>{const name=new URL(req.url,'http://localhost').pathname.slice(1);if(name.includes('/')||!/^[-\w.]+\.(html|js|css|woff2)$/.test(name)||!fs.existsSync(path.join(root,name))){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2'})[path.extname(name)]);res.end(fs.readFileSync(path.join(root,name)));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.HQ_TEST_BROWSER?{executablePath:process.env.HQ_TEST_BROWSER}:{})});
});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
async function fixture(t,width=1280,hash=''){
 const context=await browser.newContext({viewport:{width,height:900}});await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));t.after(async()=>{assert.deepEqual(errors,[]);await context.close();});await p.goto(origin+'/hq.html'+hash);
 await p.evaluate(()=>{
  window.reads=[];window.writes=[];window.owner='synthetic';hqSessionToken=()=>owner;window.failList=false;
  const docs=[{id:'p1',title:'시험 질환 A',status:'draft',species:'dog',sourceCurrent:true},{id:'p2',title:'시험 질환 B',status:'published',species:'cat',sourceCurrent:true}];
  req=async(p,o)=>{if(o?.method&&o.method!=='GET'){writes.push(p);throw Error('unexpected write');}reads.push(p);
   if(p==='/hq/training/knowledge-protocols'){if(failList)throw Error('시험 조회 실패');return {items:docs,queue:{counts:{completed:2,queued:1,failed:1},items:[]}};}
   if(p==='/hq/training/knowledge-protocols/preview')return {targets:[]};
   if(p==='/hq/training/knowledge-protocols/p1')return {document:{id:'p1',status:'draft',revision:1,sourceCurrent:false,body:{title:'시험 질환 A',disease:'시험',species:'dog',summary:'시험 요약',steps:[]},sources:[],gaps:[],gapResolutions:[]}};
   if(p==='/hq/training/')return {actor:{capabilities:{}},courses:[],assignments:[],members:[],categories:[]};
   if(p==='/hq/guardian-studio/drafts')return {drafts:[],limit:200};
   return {contents:[],categories:[],drafts:[],items:[]};
  };
  document.getElementById('loginOverlay').classList.add('hidden');
 });return p;
}
for(const width of [390,768,1440])test('three independent material tabs and mobile layout '+width,async t=>{
 const p=await fixture(t,width);await p.evaluate(()=>showView('protocols'));
 await p.locator('.hq-protocol-card').first().waitFor();assert.equal(await p.locator('.hq-protocol-card').count(),2);
 for(const [view,label] of [['training','직원 교육자료'],['content','보호자 안내자료'],['protocols','진료 프로토콜']]){
  await p.locator('.view.active [data-material-view="'+view+'"]').click();
  assert.equal(await p.locator('.view.active').getAttribute('id'),view);
  assert.equal(await p.locator('.view.active [data-material-view][aria-current=page]').innerText(),label);
  assert.equal(await p.locator('#hqCurrentView').innerText(),label);
  assert.equal(await p.locator('#nav [data-view="'+view+'"]').getAttribute('aria-current'),'page');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 }
 assert.equal(await p.locator('#training').getByRole('button',{name:'진료 프로토콜 · 일괄 준비·승인'}).count(),0);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
 if(process.env.HQ_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HQ_SCREENSHOTS,'hq-materials-'+width+'.png'),fullPage:true});
});
test('protocol filters, document review and queue are retained without automatic generation',async t=>{
 const p=await fixture(t);await p.evaluate(()=>showView('protocols'));await p.locator('.hq-protocol-card').first().waitFor();
 await p.locator('#protocols .hq-secondary-filters>summary').click();
 await p.locator('[data-protocol-filter]').selectOption('published');assert.equal(await p.locator('.hq-protocol-card').count(),1);
 await p.locator('[data-protocol-search]').fill('없음');assert.match(await p.locator('[data-protocol-list]').innerText(),/검색 조건/);
 await p.locator('[data-protocol-search]').fill('시험 질환 A');await p.locator('[data-protocol-filter]').selectOption('all');
 await p.getByRole('button',{name:'초안 검토',exact:true}).click();await p.locator('[data-ck-editor]').waitFor();
 assert.equal(await p.locator('[name=title]').inputValue(),'시험 질환 A');
 await p.getByText('최신 원본과 일치하지 않습니다. 승인 전에 원본을 확인해주세요.',{exact:true}).waitFor();
 await p.locator('[data-ck=back]').click();await p.locator('.hq-protocol-card').first().waitFor();
 await p.locator('[data-protocol-queue]').click();await p.locator('[data-ck=process]').waitFor();
 assert.equal(await p.locator('[data-ck=process]').isEnabled(),true);assert.deepEqual(await p.evaluate(()=>writes),[]);
});
test('protocol deep link restores after connection and browser history tracks material tabs',async t=>{
 const p=await fixture(t,1280,'#protocols');await p.evaluate(()=>CarestepHqUX.restoreRoute());await p.locator('.hq-protocol-card').first().waitFor();
 assert.equal(await p.locator('.view.active').getAttribute('id'),'protocols');
 await p.locator('#protocols [data-material-view=training]').click();await p.goBack();
 await p.waitForFunction(()=>document.querySelector('.view.active').id==='protocols');
 assert.equal(await p.locator('#protocols [data-material-view=protocols]').getAttribute('aria-current'),'page');
});
test('protocol reads retry, share a pending refresh and ignore a previous account response',async t=>{
 const p=await fixture(t);
 await p.evaluate(()=>{failList=true;showView('protocols');});
 const retry=p.locator('#protocols').getByRole('button',{name:'다시 시도',exact:true});
 await retry.waitFor();
 assert.match(await p.locator('[data-protocol-status]').innerText(),/불러오지 못했습니다/);
 await p.evaluate(()=>{failList=false;});
 await retry.click();
 const list=p.locator('[data-protocol-list]');
 await list.getByRole('heading',{name:'시험 질환 A'}).waitFor();

 await p.evaluate(()=>{
  const request=req;
  window.protocolReads=[];
  req=(path,options)=>path==='/hq/training/knowledge-protocols'
   ? new Promise(resolve=>protocolReads.push({owner,resolve}))
   : request(path,options);
  window.firstRefresh=CarestepHqProtocols.open();
  window.joinedRefresh=CarestepHqProtocols.open();
 });
 assert.deepEqual(await p.evaluate(()=>protocolReads.map(read=>read.owner)),['synthetic']);
 assert.equal(await list.getByRole('heading',{name:'시험 질환 A'}).isVisible(),true);
 assert.equal(await p.locator('#protocols').getAttribute('aria-busy'),'true');

 await p.evaluate(()=>{owner='synthetic-second';window.newAccountRefresh=CarestepHqProtocols.open();});
 assert.deepEqual(await p.evaluate(()=>protocolReads.map(read=>read.owner)),['synthetic','synthetic-second']);
 assert.equal(await list.getByRole('heading',{name:'시험 질환 A'}).count(),0);
 await p.evaluate(async()=>{
  protocolReads[1].resolve({items:[{id:'new',title:'최신 결과',status:'draft'}]});
  await newAccountRefresh;
  protocolReads[0].resolve({items:[{id:'old',title:'오래된 결과',status:'draft'}]});
  await Promise.all([firstRefresh,joinedRefresh]);
 });
 assert.equal(await list.getByRole('heading',{name:'최신 결과'}).isVisible(),true);
 assert.equal(await list.getByRole('heading',{name:'오래된 결과'}).count(),0);
 assert.equal(await p.locator('#protocols').getAttribute('aria-busy'),'false');
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
test('disconnect clears protocol content and rejects in-flight response',async t=>{
 const p=await fixture(t);await p.evaluate(()=>showView('protocols'));await p.locator('.hq-protocol-card').first().waitFor();
 await p.evaluate(()=>{req=path=>path==='/hq/content'?Promise.resolve({contents:[]}):new Promise(resolve=>window.finish=resolve);CarestepHqProtocols.open();owner='';document.getElementById('loginOverlay').classList.remove('hidden');});
 await p.evaluate(()=>finish({items:[{id:'late',title:'늦은 응답',status:'draft'}]}));
 assert.equal(await p.locator('.hq-protocol-card').count(),0);assert.match(await p.locator('[data-protocol-status]').innerText(),/HQ 연결 후/);
});

test('HQ specialty labels stay distinct and material navigation works during a pending refresh',async t=>{
 const p=await fixture(t);assert.deepEqual(await p.evaluate(()=>['내과','안과','피부과','치과','응급','기타'].map(hqCategoryLabel)),['내과','안과','피부과','치과','응급','기타']);
 await p.evaluate(()=>{const original=req;req=(path,o)=>path==='/hq/content'?new Promise(resolve=>window.finishContent=resolve):original(path,o);showView('content');});
 await p.locator('#content [data-material-view=protocols]').click();await p.locator('.hq-protocol-card').first().waitFor();
 assert.equal(await p.locator('.view.active').getAttribute('id'),'protocols');
 await p.evaluate(()=>finishContent({contents:[]}));assert.equal(await p.locator('.view.active').getAttribute('id'),'protocols');assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('protocol animal, field and sort filters use saved metadata and preserve selection on refresh',async t=>{
 const p=await fixture(t);await p.evaluate(()=>{const original=req;req=(path,o)=>path==='/hq/training/knowledge-protocols'?Promise.resolve({items:[{id:'a',title:'가 자료',status:'draft',species:'dog',category:'내과',revision:2,updatedAt:'2026-11-01',sourceCurrent:true},{id:'b',title:'나 자료',status:'published',species:'cat',sourceContentId:'source-eye',revision:3,updatedAt:'2026-11-02',sourceCurrent:false}]}):path==='/hq/content'?Promise.resolve({contents:[{contentId:'source-eye',category:'안과'}]}):original(path,o);showView('protocols');});
 await p.locator('.hq-protocol-card').first().waitFor();assert.match(await p.locator('.hq-protocol-card').first().innerText(),/나 자료/);
 await p.locator('#protocols .hq-secondary-filters').evaluate(e=>e.open=true);await p.locator('[data-protocol-species]').selectOption('cat');await p.locator('[data-protocol-field]').selectOption('안과');assert.equal(await p.locator('.hq-protocol-card').count(),1);assert.match(await p.locator('.hq-protocol-card').innerText(),/수정 3판/);
 await p.locator('[data-protocol-refresh]').click();await p.waitForFunction(()=>document.getElementById('protocols').getAttribute('aria-busy')==='false');assert.equal(await p.locator('[data-protocol-field]').inputValue(),'안과');assert.equal(await p.locator('.hq-protocol-card').count(),1);
});

test('HQ training groups published and draft versions without merging unrelated courses',async t=>{
 const p=await fixture(t);await p.evaluate(()=>{const original=req;req=(path,o)=>path==='/hq/training/'?Promise.resolve({actor:{common:true,capabilities:{edit:true,review:true}},courses:[{id:'v1',course_id:'courseA',title:'동일 제목',version:1,status:'published',current_version_id:'v1',owned:true,common:true,kind:'education',updated_at:'2026-11-01'},{id:'v2',course_id:'courseA',title:'동일 제목',version:2,status:'draft',current_version_id:'v1',owned:true,common:true,kind:'education',updated_at:'2026-11-02'},{id:'v3',course_id:'courseB',title:'동일 제목',version:1,status:'draft',owned:true,common:true,kind:'education'}],assignments:[],members:[],categories:[]}):original(path,o);showView('training');});
 await p.locator('#training .st-card').first().waitFor();assert.equal(await p.locator('#training .st-card').count(),2);assert.match(await p.locator('#training .st-card').first().innerText(),/버전 관리 · 2개/);assert.equal(await p.locator('[data-st=edit-course][data-id=v2]').count(),1);assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('guardian category filtering keeps drafts visible and same content drafts together',async t=>{
 const p=await fixture(t);await p.evaluate(()=>{const original=req;req=(path,o)=>path.split('?')[0].endsWith('/drafts')?Promise.resolve({drafts:[{id:'d1',contentId:'c1',title:'안과 자료',status:'draft',version:'0.1',category:'안과',updatedAt:'2026-11-01'},{id:'d2',contentId:'c1',title:'안과 자료',status:'draft',version:'0.2',category:'안과',updatedAt:'2026-11-02'},{id:'d3',contentId:'c2',title:'안과 자료',status:'draft',version:'0.1',category:'안과',updatedAt:'2026-11-01'}],limit:200}):original(path,o);showView('content');});
 await p.locator('[data-content-row]').first().waitFor();await p.locator('#content .hq-secondary-filters').evaluate(e=>e.open=true);await p.locator('#contentCategory').selectOption('안과');assert.equal(await p.locator('[data-content-row]').count(),2);assert.equal(await p.locator('[data-guardian-draft=d2]').isVisible(),true);assert.equal(await p.locator('[data-guardian-draft=d1]').isVisible(),false);await p.locator('[data-content-row=c1] details summary').click();assert.equal(await p.locator('[data-guardian-draft=d1]').isVisible(),true);
});

function protocolOperationsData(){
 window.owner='synthetic';hqSessionToken=()=>owner;window.operationWrites=[];
 window.operationDocs=[{id:'dog',title:'가 강아지 자료',species:'dog',status:'published',category:'내과',sourceCurrent:true},{id:'common',title:'나 공통 자료',species:'both',status:'draft',sourceContentId:'source-common',sourceCurrent:false},{id:'cat',title:'다 고양이 자료',species:'cat',status:'draft',category:'안과',sourceCurrent:true}];
 req=async(path,options={})=>{if(options.method&&!['GET','HEAD'].includes(options.method)){operationWrites.push(path);throw Error('unexpected write');}
  if(path==='/hq/content')return {contents:[{contentId:'source-common',category:'내과'}]};
  if(path.endsWith('/knowledge-protocols'))return {items:operationDocs,queue:{counts:{queued:1,running:0,failed:1},items:[{id:'failed-one',title:'라 실패 자료',status:'failed',error:'합성 근거 부족'},{id:'queued-one',title:'대기 자료',status:'queued'}]}};
  if(path.endsWith('/preview'))return {targets:[]};return {};
 };document.getElementById('loginOverlay').classList.add('hidden');
}
for(const width of [390,1440])test('common species, triage actions and reset show the intended records without writes '+width,async t=>{
 const p=await fixture(t,width);await p.evaluate(protocolOperationsData);await p.evaluate(()=>showView('protocols'));await p.locator('.hq-protocol-card').first().waitFor();
 await p.locator('#protocols .hq-secondary-filters').evaluate(e=>e.open=true);await p.locator('[data-protocol-species]').selectOption('dog');assert.deepEqual(await p.locator('.hq-protocol-card h2').allTextContents(),['가 강아지 자료','나 공통 자료']);
 await p.locator('#protocols .hq-secondary-filters').evaluate(e=>e.open=true);await p.locator('[data-protocol-species]').selectOption('cat');assert.deepEqual(await p.locator('.hq-protocol-card h2').allTextContents(),['나 공통 자료','다 고양이 자료']);
 await p.locator('[data-protocol-search]').fill('일치 없음');await p.locator('[data-protocol-quick=changed]').click();assert.equal(await p.locator('.hq-protocol-card').count(),0);assert.equal(await p.locator('[data-protocol-search]').inputValue(),'일치 없음');assert.equal(await p.locator('[data-protocol-species]').inputValue(),'cat');
 await p.locator('[data-protocol-search]').fill('');assert.deepEqual(await p.locator('.hq-protocol-card h2').allTextContents(),['나 공통 자료']);assert.match(await p.locator('.hq-protocol-card').innerText(),/변경된 원본/);
 await p.locator('[data-protocol-quick=review]').click();assert.equal(await p.locator('.hq-protocol-card').count(),2);
 await p.locator('[data-protocol-species]').selectOption('all');await p.locator('[data-protocol-quick=failed]').click();assert.match(await p.locator('.hq-protocol-card').innerText(),/합성 근거 부족/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(process.env.HQ_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HQ_SCREENSHOTS,'hq-operations-protocols-'+width+'.png'),fullPage:true});
 await p.getByRole('button',{name:'실패 원인·재시도 열기',exact:true}).click();await p.locator('[data-ck-job-status]').waitFor();assert.equal(await p.locator('[data-ck-job-status]').inputValue(),'failed');assert.equal(await p.locator('[data-ck-job-details]').evaluate(el=>el.open),true);assert.equal(await p.locator('[data-ck-job]').count(),1);assert.equal(await p.locator('[data-ck="retry:failed-one"]').isVisible(),true);
 await p.locator('[data-ck-close]').click();await p.locator('[data-protocol-reset]').click();assert.equal(await p.locator('.hq-protocol-card').count(),3);assert.equal(await p.locator('[data-protocol-species]').inputValue(),'all');assert.deepEqual(await p.evaluate(()=>operationWrites),[]);
});
test('protocol conditions survive a real browser reload including fields resolved from the source catalog',async t=>{
 const p=await fixture(t);await p.evaluate(protocolOperationsData);await p.evaluate(()=>showView('protocols'));await p.locator('.hq-protocol-card').first().waitFor();
 await p.locator('[data-protocol-search]').fill('공통');await p.locator('#protocols .hq-secondary-filters>summary').click();await p.locator('[data-protocol-filter]').selectOption('draft');await p.locator('[data-protocol-species]').selectOption('dog');await p.locator('[data-protocol-field]').selectOption('내과');await p.locator('[data-protocol-sort]').selectOption('title');
 await p.reload();await p.evaluate(protocolOperationsData);await p.evaluate(()=>CarestepHqUX.restoreRoute());await p.locator('.hq-protocol-card').first().waitFor();
 assert.equal(await p.locator('[data-protocol-search]').inputValue(),'공통');assert.equal(await p.locator('[data-protocol-species]').inputValue(),'dog');assert.equal(await p.locator('[data-protocol-field]').inputValue(),'내과');assert.equal(await p.locator('[data-protocol-sort]').inputValue(),'title');assert.equal(await p.locator('[data-protocol-filter]').inputValue(),'draft');assert.deepEqual(await p.locator('.hq-protocol-card h2').allTextContents(),['나 공통 자료']);assert.deepEqual(await p.evaluate(()=>operationWrites),[]);
});
test('a queue opened under an old HQ identity cannot send a retry after identity replacement',async t=>{
 const p=await fixture(t);await p.evaluate(protocolOperationsData);await p.evaluate(()=>showView('protocols'));await p.locator('.hq-protocol-card').first().waitFor();await p.locator('[data-protocol-quick=failed]').click();await p.getByRole('button',{name:'실패 원인·재시도 열기',exact:true}).click();await p.locator('[data-ck-job-status]').waitFor();await p.evaluate(()=>owner='other-session');await p.locator('[data-ck="retry:failed-one"]').click();await p.locator('[data-ck="confirm-retry:failed-one"]').click();assert.deepEqual(await p.evaluate(()=>operationWrites),[]);
});

for(const width of [390,1440])test('HQ display semantics and compact protocol range '+width,async t=>{
 const p=await fixture(t,width);await p.evaluate(()=>{
 const old=req;req=async(path,o)=>path==='/hq/training/knowledge-protocols'?{items:Array.from({length:30},(_,i)=>({id:'p'+i,title:i===0?'슬개골 탈구 초안':'자료 '+i,status:'published',category:'예방',species:'dog',sourceCurrent:true})),queue:{counts:{},items:[]}}:old(path,o);
 });await p.evaluate(()=>showView('protocols'));await p.locator('.hq-protocol-card').first().waitFor();
 assert.equal(await p.locator('.hq-protocol-card').count(),24);assert.equal(await p.locator('#protocols .hq-pagination-top [role=status]').innerText(),'1–24 / 30개');assert.equal(await p.locator('[data-protocol-count]').innerText(),'');
 assert.equal(await p.locator('#protocols .hq-secondary-filters').evaluate(e=>e.open),false);
 await p.locator('#protocols .hq-pagination').first().getByRole('button',{name:'다음',exact:true}).click();assert.equal(await p.locator('#protocols .hq-pagination-top [role=status]').innerText(),'25–30 / 30개');assert.equal(await p.locator('.hq-protocol-card').count(),6);
 assert.deepEqual(await p.evaluate(()=>({title:CarestepHqWorkspace.materialTitle({title:'슬개골 탈구 초안',status:'published'}),draft:CarestepHqWorkspace.materialTitle({title:'슬개골 탈구 초안',status:'draft'}),category:CarestepHqWorkspace.category({title:'슬개골 탈구',category:'예방'}),noGuess:CarestepHqWorkspace.category({title:'specific test',category:'기타'}),next:CarestepHqWorkspace.adoptionAction({nextAction:'첫 퇴원자료 생성'})})),{title:'슬개골 탈구',draft:'슬개골 탈구 초안',category:'정형외과',noGuess:'기타',next:'최근 30일 보호자 안내자료 사용 현황을 확인해주세요.'});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(process.env.HQ_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HQ_SCREENSHOTS,'hq-refine-'+width+'.png'),fullPage:true});
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
test('integration false, unknown and failed states remain distinct',async t=>{
 const p=await fixture(t);await p.evaluate(async()=>{req=async()=>({platform:{apiConfigured:false},privacy:{carestepStoresGuardianPhone:false,carestepStoresMessageBody:true},jobs:{failed:17,unackFailed:0}});await loadMessagingIntegration();});
 assert.equal(await p.locator('#msgApiStatus').textContent(),'미설정');assert.equal(await p.locator('#msgSchedulingMode').textContent(),'서버 정보 없음');assert.equal(await p.locator('#msgPhoneStorage').textContent(),'저장 안 함');assert.equal(await p.locator('#msgBodyStorage').textContent(),'저장함');assert.equal(await p.locator('#msgFailed').textContent(),'17');assert.equal(await p.locator('#msgUnackFailed').textContent(),'0');
 await p.evaluate(async()=>{req=async()=>({});await loadMessagingIntegration();});assert.equal(await p.locator('#msgApiStatus').textContent(),'상태 정보 없음');assert.equal(await p.locator('#msgPhoneStorage').textContent(),'서버 정보 없음');
 await p.evaluate(async()=>{req=async()=>{throw Error('synthetic error')};await loadMessagingIntegration();});assert.equal(await p.locator('#msgApiStatus').textContent(),'조회 실패');assert.equal(await p.locator('#msgPhoneStorage').textContent(),'조회 실패');
});

test('training hides redundant topic for disease and preserves practice classification',async t=>{
 const p=await fixture(t);await p.evaluate(()=>{const old=req;req=(path,o)=>path==='/hq/training/'?Promise.resolve({actor:{common:true,capabilities:{edit:true,review:true}},courses:[{id:'a',course_id:'a',title:'질환 자료',kind:'education',category:'질환·수술',version:1,status:'published',common:true,owned:true,current_version_id:'a'},{id:'b',course_id:'b',title:'실무 자료',kind:'education',format:'practice',category:'접수·응대',version:1,status:'published',common:true,owned:true,current_version_id:'b'}],members:[],assignments:[]}):old(path,o);showView('training');});await p.locator('#training .st-card').first().waitFor();
 assert.equal(await p.locator('#training [data-category]').isVisible(),false);
 assert.equal(await p.locator('#training .st-filter-options').evaluate(e=>e.open),false);
 const options=await p.locator('#training [data-course-type] option').evaluateAll(es=>es.map(e=>e.value));assert.ok(options.includes('practice'));await p.locator('#training [data-course-type]').selectOption('practice');assert.equal(await p.locator('#training [data-category]').isVisible(),true);
 await p.locator('#training [data-course-type]').selectOption('');assert.equal(await p.locator('#training [data-category]').isVisible(),false);assert.equal(await p.locator('#training .st-card').count(),2);
});
