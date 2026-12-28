const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const root=path.resolve(__dirname,'..');let browser,server,url;
before(async()=>{server=http.createServer((req,res)=>{const name=new URL(req.url,'http://local').pathname.slice(1),file=path.join(root,name||'index.html');if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function page(width=1440){const p=await browser.newPage({viewport:{width,height:950}});p.setDefaultTimeout(8000);const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.dismiss());await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url);await p.evaluate(async()=>{await Promise.all(['dental','neuro','ophthalmic','chronic'].map(k=>ClinicLazyModules.ensure(k)));});await p.evaluate(()=>{
 window.testRequests=[];window.saveFail=false;window.records=[];saasMode='auth';saasToken='synthetic-local-token';saasSessionMeta={id:'test'};saasMe={role:'owner',clinic:{id:'test'},user:{id:'owner'}};
 const charts={dental:DentalRecord.empty(),neuro:NeuroRecord.blank(),ophthalmic:OphthalmicRecord.blank(),chronic:ChronicRecord.blank({},['ckd'])};
 for(const [category,chart] of Object.entries(charts))records.push({id:'cc_'+category,kind:'consult',status:'active',revision:1,patient_id:'p_'+category,patient:{id:'p_'+category,name:'합성 '+category,species:'dog'},body:{category,species:'dog',weight:5,[category+'Chart']:chart}});
 records.push({id:'cc_surgery',kind:'surgery',status:'active',revision:1,patient_id:'p_surgery',patient:{id:'p_surgery',name:'합성 마취',species:'dog'},created_at:new Date().toISOString(),body:{species:'dog',weight:5,title:'합성 수술',tasks:[],observations:[],measurements:[],anesthesia:[],timeline:[],events:[],medications:[],surgeryChecks:{},anesthesiaSheet:{},phase:'anesthesia'}});
 saasRequest=async(p,o={})=>{testRequests.push({p,o});const b=o.body?JSON.parse(o.body):null;const fallback={ok:true,items:[],members:[{id:'owner',display_name:'시험 수의사'}],courses:[],runs:[],templates:[],patients:[],canManage:true,canRecord:true,userId:'owner',manager:true,next:null};
  const id=p.split('/cases/')[1]?.split(/[/?]/)[0],r=records.find(r=>r.id===id);
  if(r){if(o.method==='POST'){if(saveFail)throw Error('합성 저장 실패');if(b.revision!==r.revision)throw Object.assign(Error('합성 충돌'),{status:409});const category=r.body.category;r.body[category+'Chart']=structuredClone(b.data);r.revision++;return {id:r.id,revision:r.revision,[category+'Chart']:structuredClone(b.data)};}return {...fallback,item:structuredClone(r),events:[],revision:r.revision};}
  if(p.endsWith('/clinic-pro/access'))return {available:true,notes:true,aiNotes:true};
  if(p.includes('/cases?')||p.endsWith('/cases'))return {...fallback,items:structuredClone(records)};
  for(const category of Object.keys(charts))if(p.includes('/'+category+'?'))return {...fallback,items:records.filter(r=>r.body.category===category).map(r=>({...r,date:r.body[category+'Chart'].date,clinicalStatus:'inProgress',conditions:category==='chronic'?['ckd']:[],diagnosis:''}))};
  return fallback;
 };showApp({deferFullRender:true});go('practice');
 });return {p,errors};}
async function route(p,key){await p.evaluate(key=>go('practice',{practiceTab:key}),key);await p.waitForFunction(key=>CarestepPractice.route()===key,key);await p.waitForTimeout(60);}
for(const width of [390,1280])test('CARESTEP NOTE separates the screen title and AI navigation label at '+width+'px',async()=>{
 const {p,errors}=await page(width);
 try{
  await p.evaluate(()=>{
   saasMe.clinic.plan='PRO';
   localStorage.setItem('carestep.navigation.favorites:'+JSON.stringify([saasMe.clinic.id,saasMe.user.id]),JSON.stringify(['healthcheck','estimate','visitdraft']));
  });
  await route(p,'visitdraft');
  if(width===390)await p.locator('[data-practice-menu]').click();
  const title='CARESTEP NOTE',nav=p.locator('.clinic-navigation');
  const entry=nav.locator('[data-tab=visitdraft]').and(nav.getByRole('button',{name:'진료노트',exact:true}));
  await entry.waitFor();
  assert.equal(await p.locator('#viewTitle').innerText(),title);
  await p.locator('.cpro').getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await entry.getAttribute('aria-description'),'AI 기능 포함');
  assert.equal(await entry.locator('.cs-nav-ai').innerText(),'AI');
  assert.deepEqual((await nav.locator('[data-tab] .cs-nav-ai:not([hidden])').evaluateAll(nodes=>nodes.map(node=>node.closest('[data-tab]').dataset.tab))).sort(),
   ['calc','chronic','healthcheck','visitdraft']);
  assert.equal(await nav.locator('[data-favorite-route=healthcheck] .cs-nav-ai').innerText(),'AI');
  assert.equal(await nav.locator('[data-favorite-route=visitdraft]').getAttribute('title'),'진료노트');
  assert.equal(await nav.locator('[data-favorite-route=visitdraft] .cs-nav-ai').innerText(),'AI');
  assert.equal(await nav.locator('[data-favorite-route=estimate] .cs-nav-ai').count(),0);
  if(width===1280){
   await p.getByRole('button',{name:'메뉴 접기',exact:true}).click();
   const healthcheck=p.locator('.cs-nav-rail').getByRole('button',{name:'건강검진 기록',exact:true});
   assert.equal(await healthcheck.count(),1);
   assert.equal(await healthcheck.getAttribute('data-nav-pinned'),'');
   assert.equal(await healthcheck.locator('.cs-nav-ai').innerText(),'AI');
   assert.equal(await healthcheck.getAttribute('aria-description'),'AI 기능 포함');
   assert.equal(await p.locator('.cs-nav-rail [data-nav-source=\'[data-tab="calc"]\'] .cs-nav-ai').innerText(),'AI');
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await p.evaluate(()=>{
   const keys=clinicPermissionKeys(saasMe.permissions,saasMe.role).filter(key=>key!=='clinical.ai');
   saasMe.role='vet';
   saasMe.permissions={mode:'custom',keys:[...CLINIC_PERMISSION_INTERNAL,...keys]};
   ClinicNavigation.permissions();
  });
  assert.deepEqual(await nav.locator('[data-tab] .cs-nav-ai:not([hidden])').evaluateAll(nodes=>nodes.map(node=>node.closest('[data-tab]').dataset.tab)),['calc']);
  assert.equal(await nav.locator('[data-favorite-route=healthcheck] .cs-nav-ai').getAttribute('hidden'),'');
  assert.deepEqual(errors,[]);
 }finally{await p.close();}
});
async function load(p,key){await route(p,key);if(key==='surgery')await p.locator('[data-cl-case=cc_surgery]').click();else {const candidates=p.locator('[data-open="cc_'+key+'"],[data-dn-open="cc_'+key+'"],[data-record="cc_'+key+'"],[data-act="open"][data-id="cc_'+key+'"],[data-dn="open"][data-id="cc_'+key+'"]');if(!await candidates.count())throw Error('Missing record selector '+key+' '+await p.locator('[data-body]').innerText());await candidates.first().click();}await p.waitForTimeout(80);}

test('PRO workflow tiers apply to live menu, favorites and direct practice routes',async()=>{
 const {p,errors}=await page();
 try{
  for(const plan of ['BASIC','PILOT','PRO','ENTERPRISE']){
   const current=await p.evaluate(plan=>{
    saasMe.clinic.plan=plan;
    saasMe.entitlements={plan:{planCode:plan}};
    const nav=document.querySelector('.clinic-navigation');
    localStorage.setItem('carestep.navigation.favorites:'+JSON.stringify([saasMe.clinic.id,saasMe.user.id]),JSON.stringify(['personnel','attendance']));
    ClinicNavigation.sync('practice');
    return Object.fromEntries(['visitdraft','personnel','attendance','dental'].map(tab=>[tab,{
     available:ClinicNavigation.practiceAllowed(tab),
     hidden:nav.querySelector('[data-tab="'+tab+'"]').hidden,
     open:CarestepPractice.prepareTab(tab),
     favorite:!!nav.querySelector('[data-favorite-route="'+tab+'"]')
    }]));
   },plan);
   const eligible=['PRO','ENTERPRISE'].includes(plan);
   for(const tab of ['visitdraft','personnel','attendance']){
    assert.equal(current[tab].available,eligible);
    assert.equal(current[tab].hidden,false);
    assert.equal(current[tab].open,eligible);
   }
   for(const tab of ['personnel','attendance'])assert.equal(current[tab].favorite,true);
   assert.equal(current.dental.available,true);
  }
  assert.deepEqual(errors,[]);
 }finally{await p.close();}
});
for(const width of [390,1280])test('plan notice is keyboard accessible and preserves the visible draft at '+width+'px',async()=>{
 const {p,errors}=await page(width);
 try{
  await load(p,'ophthalmic');
  await p.locator('[data-jump=er-plan]').click();
  const draft=p.locator('[data-field=diagnosis]');
  await draft.fill('가상 미저장 소견');
  await p.evaluate(()=>{
   saasMe.entitlements={plan:{planCode:'BASIC'}};
   localStorage.setItem('carestep.navigation.favorites:'+JSON.stringify([saasMe.clinic.id,saasMe.user.id]),JSON.stringify(['personnel']));
   ClinicNavigation.sync('practice');
   window.noticeRequestsStart=testRequests.length;
  });
  const nav=p.locator('.clinic-navigation');
  if(width===390)await p.locator('[data-practice-menu]').click();
  const favorite=nav.locator('[data-favorite-route="personnel"]');
  await favorite.waitFor();
  assert.equal(await favorite.getAttribute('aria-haspopup'),'dialog');
  assert.match(await favorite.innerText(),/PRO 이상/);
  await favorite.press('Enter');
  const notice=p.getByRole('dialog',{name:'직원 인사 관리',exact:true});
  await notice.waitFor();
  assert.match(await notice.innerText(),/현재 요금제 · BASIC/);
  const price=notice.getByRole('link',{name:'요금제 비교',exact:true});
  assert.equal(await price.getAttribute('href'),'https://carestep.kr/#pricing');
  assert.equal(await price.getAttribute('target'),'_blank');
  const close=notice.getByRole('button',{name:'닫기',exact:true});
  assert.ok(await close.evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Shift+Tab');
  assert.ok(await price.evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Escape');
  await notice.waitFor({state:'hidden'});
  assert.ok(await favorite.evaluate(el=>el===document.activeElement));
  assert.equal(await draft.inputValue(),'가상 미저장 소견');
  assert.equal(await p.evaluate(()=>CarestepPractice.route()),'ophthalmic');
  await p.evaluate(()=>{
   const key='carestep.navigation.route:'+JSON.stringify([saasMe.clinic.id,saasMe.user.id]);
   sessionStorage.setItem(key,JSON.stringify({view:'practice',route:{practiceTab:'personnel'}}));
   carestepApplyHistoryView('practice',ClinicNavigation.resume('practice'));
  });
  await notice.waitFor();
  await close.click();
  assert.equal(await draft.inputValue(),'가상 미저장 소견');
  const group=nav.locator('[data-nav-group="operations"] > summary');
  const staffNotice=p.getByRole('dialog',{name:'직원 근태 관리',exact:true});
  const attendance=nav.locator('[data-tab="attendance"]');
  for(const [canManage,label] of [[false,'내 출퇴근'],[true,'직원 근태 관리']]){
   await p.evaluate(canManage=>{
    saasMe.role='staff';
    const keys=clinicDefaultPermissions('staff').filter(key=>key!=='attendance.manage');
    if(canManage)keys.push('attendance.manage');
    saasMe.permissions={mode:'custom',keys};
    ClinicNavigation.sync('practice');
   },canManage);
   if(!await attendance.isVisible())await group.click();
   assert.equal(await attendance.locator('.nav-copy b').innerText(),label);
   assert.match(await attendance.innerText(),/PRO 이상/);
   await attendance.press('Enter');
   await staffNotice.getByText(/병원 관리자에게 문의/).waitFor();
   assert.equal(await staffNotice.getByRole('link',{name:'요금제 비교'}).count(),0);
   await staffNotice.getByRole('button',{name:'닫기'}).press('Escape');
   await staffNotice.waitFor({state:'hidden'});
   assert.equal(await attendance.evaluate(el=>el===document.activeElement),true);
   assert.equal(await draft.inputValue(),'가상 미저장 소견');
   assert.equal(await p.evaluate(()=>CarestepPractice.route()),'ophthalmic');
  }
  assert.equal(await nav.locator('[data-tab="visitdraft"]').getAttribute('hidden'),'');
  assert.equal(await p.evaluate(()=>testRequests.slice(noticeRequestsStart).filter(({p})=>/\/(attendance|personnel|clinic-pro)([/?]|$)/.test(p)).length),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
 }finally{await p.close();}
});
test('clinical support and record groups are distinct and names match page titles',async()=>{const {p,errors}=await page();await route(p,'dental');assert.equal(await p.locator('[data-nav-group=records] > summary').innerText(),'진료 기록');assert.equal(await p.locator('[data-nav-group=clinical] > summary').innerText(),'진료 지원');for(const [key,name] of [['surgery','마취 기록'],['dental','치과 기록'],['neuro','신경검사 기록'],['ophthalmic','안과 기록'],['chronic','만성질환 기록']]){await route(p,key);assert.equal(await p.locator('#viewTitle').innerText(),name);assert.equal(await p.locator('.clinic-navigation').getByRole('button',{name,exact:true}).count(),1);}assert.equal(await p.locator('[data-nav-group=clinical] details').count(),0);assert.deepEqual(errors,[]);await p.close();});
test('permission-restricted groups do not leave orphan headings',async()=>{const {p}=await page();await route(p,'dental');await p.evaluate(()=>{const prior=saasPermission;saasPermission=(key,f)=>key.startsWith('clinical.')&&!key.includes('ward')?false:prior(key,f);ClinicNavigation.permissions();});assert.equal(await p.locator('[data-nav-group=records]').isVisible(),false);assert.equal(await p.locator('[data-nav-group=clinical] > summary').isVisible(),true);assert.equal(await p.locator('[data-nav-group=clinical] [data-tab=protocols]').isVisible(),false);assert.equal(await p.locator('[data-nav-group=clinical] [data-tab=ward]').getAttribute('hidden'),null);await p.close();});
for(const width of [390,820,1440])test('patient-labelled resume controls retain existing record DOM '+width,async()=>{const {p,errors}=await page(width);await load(p,'surgery');await load(p,'dental');await load(p,'chronic');assert.equal(await p.locator('[data-cs-resume]').count(),3);assert.match(await p.locator('[data-cs-resume=surgery]').innerText(),/합성 마취/);await p.evaluate(()=>{window.keptRecord=document.querySelector('#practiceRoot [data-body]');window.beforeResume=testRequests.length;});await p.locator('[data-cs-resume=dental]').click();await p.waitForFunction(()=>CarestepPractice.route()==='dental');await p.locator('[data-cs-resume=chronic]').click();await p.waitForFunction(()=>CarestepPractice.route()==='chronic');assert.equal(await p.evaluate(()=>keptRecord.isConnected),true);const before=await p.evaluate(()=>testRequests.length);await p.locator('[data-cs-resume=chronic]').click();assert.equal(await p.evaluate(()=>testRequests.length),before);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.equal(await p.locator('.cs-open-records').count(),1);if(width===390)assert.ok(await p.locator('.cs-patient-header').evaluate(e=>e.getBoundingClientRect().height)<170);await p.emulateMedia({media:'print'});assert.equal(await p.locator('.cs-open-records').isVisible(),false);await p.emulateMedia({media:'screen'});await p.screenshot({path:require('node:path').resolve(root,'../clinic-redesign-preview/workflow10-'+width+'.png'),fullPage:false});assert.deepEqual(errors,[]);await p.close();});
test('failed save keeps the current patient and input when resume is clicked',async()=>{const {p,errors}=await page();await load(p,'dental');await load(p,'ophthalmic');await p.locator('[data-jump=er-plan]').click();await p.locator('[data-field=diagnosis]').fill('합성 미저장 소견');await p.evaluate(()=>saveFail=true);await p.locator('[data-cs-resume=dental]').click();await p.waitForTimeout(300);assert.equal(await p.evaluate(()=>CarestepPractice.route()),'ophthalmic');assert.equal(await p.locator('[data-field=diagnosis]').inputValue(),'합성 미저장 소견');assert.match(await p.locator('#practiceRoot').innerText(),/저장 실패/);assert.deepEqual(errors,[]);await p.close();});
test('pending administration stays above monitoring and has section jump, without writes',async()=>{const {p,errors}=await page();await p.evaluate(()=>{records.find(r=>r.id==='cc_surgery').body.anesthesiaMedicationPlans=[{id:'synthetic-plan',status:'pending',phase:'induction',weight:5,species:'dog',medication:{drug:'합성 약물',amount:0.5,route:'IV',doseUnit:'mg',strength:10,strengthUnit:'mg'}}];});await load(p,'surgery');assert.equal(await p.locator('[data-ar=plan-give]').isVisible(),true);const places=await p.evaluate(()=>{const b=s=>document.querySelector(s).getBoundingClientRect();return {pending:b('.ar-pending-medications').top,graph:b('.ar-dashboard').top};});assert.ok(places.pending<places.graph);assert.match(await p.locator('[data-cs-section]').innerText(),/투약 대기/);assert.match(await p.locator('[data-cs-section]').innerText(),/측정 입력/);assert.equal(await p.evaluate(()=>testRequests.some(x=>x.o.method==='POST')),false);await p.screenshot({path:require('node:path').resolve(root,'../clinic-redesign-preview/workflow10-anesthesia.png'),fullPage:true});assert.deepEqual(errors,[]);await p.close();});
test('account reset removes the names in the resume strip',async()=>{const {p}=await page();await load(p,'dental');await load(p,'chronic');await p.evaluate(()=>{saasMe={role:'staff',clinic:{id:'another'},user:{id:'another'}};CarestepPractice.clear();});assert.equal(await p.locator('[data-cs-resume]').count(),0);assert.equal(await p.locator('#practiceRoot').innerText(),'');await p.close();});
