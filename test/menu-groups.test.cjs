const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..');let browser,server,url;
before(async()=>{server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname+(new URL(req.url,'http://local').pathname==='/'?'index.html':''));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function setup(t,width,hq=false){const p=await browser.newPage({viewport:{width,height:950}}),errors=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.stack));await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url+(hq?'/hq.html':'/'));
 t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
 if(hq)await p.evaluate(()=>{hqSessionToken=()=> 'synthetic';window.writes=[];req=async(p,o={})=>{if(o.method&&o.method!=='GET'){writes.push(p);throw Error('unexpected write');}return {requests:[],cost:{revision:0,body:{}},items:[],rows:[],clinics:[],plans:[],subscriptions:[],payments:[],courses:[],members:[],assignments:[],categories:[],totals:{},summary:{},actor:{capabilities:{}}};};document.getElementById('loginOverlay').classList.add('hidden');});
 else await p.evaluate(()=>{saasMode='auth';saasToken='synthetic';saasSessionMeta={id:'test'};saasMe={role:'owner',clinic:{id:'test'},user:{id:'owner'}};window.writes=[];saasRequest=async(p,o={})=>{if(o.method&&o.method!=='GET')writes.push(p);return {ok:true,items:[],vendors:[],categories:[],claims:[],members:[],courses:[],runs:[],templates:[],patients:[],canManage:true,userId:'owner',manager:true};};localStorage.setItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner']),JSON.stringify(['dental','purchases','view:account:my']));showApp({deferFullRender:true});go('practice',{practiceTab:'dental'});});
 return p;
}
async function menu(p,hq,width){if(width<=(hq?900:760)){const b=p.locator(hq?'#hqMenuToggle':'[data-practice-menu]');if(await b.getAttribute('aria-expanded')!=='true')await b.click();}}
for(const width of [320,1440])test('Clinic global search opens allowed workflows and preserves menu focus '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{saasMe.clinic.plan='ENTERPRISE';go('dashboard');ClinicOrganization.mountCompactSearch();});
 const toggle=p.getByRole('button',{name:'통합 검색',exact:true});
 const input=p.getByRole('searchbox',{name:'통합 검색',exact:true});
 const result=id=>p.locator('[data-care-search-type="menu"][data-care-search-id="'+id+'"]');
 await toggle.press('Enter');
 await input.fill('진료동의서');
 await result('consents').waitFor();
 await input.press('ArrowDown');
 assert.equal(await result('consents').evaluate(e=>e===document.activeElement),true);
 await result('consents').press('Escape');
 assert.equal(await toggle.evaluate(e=>e===document.activeElement),true);
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 await toggle.press('Enter');
 await input.press('Enter');
 await p.waitForFunction(()=>CarestepPractice.route()==='consents'&&document.getElementById('viewTitle')===document.activeElement);

 await p.evaluate(()=>go('dashboard'));
 await toggle.press('Enter');
 await input.fill('HOME 가입현황');
 await result('view:patients:home').press('Enter');
 await p.locator('#clinicHomeDirectoryPanel').waitFor();
 assert.equal(await p.locator('#clinicHomeDirectoryOpen0').getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('[data-patient-section=home]').getAttribute('aria-current'),'page');
 await p.locator('#clinicPatientListView').press('Enter');
 assert.equal(await p.locator('.clinic-navigation [data-view=patients]:not([data-patient-section])').getAttribute('aria-current'),'page');
 await p.evaluate(()=>history.back());
 await p.waitForFunction(()=>document.getElementById('clinicHomeDirectoryOpen0').getAttribute('aria-pressed')==='true');

 await p.evaluate(()=>go('dashboard'));
 await toggle.press('Enter');
 await input.fill('급여명세서');
 assert.match(await result('personnel:payroll').innerText(),/월별 급여·명세서/);
 await input.fill('직원 권한');
 assert.match(await result('view:account:team').innerText(),/직원·권한/);
 await p.evaluate(()=>{saasMe.role='staff';saasMe.permissions={mode:'custom',keys:['clinical.scope','permissions.v2','permissions.v3','permissions.v4']};applySaasPermissions();});
 assert.equal(await result('view:account:team').count(),0);
 await input.fill('입원 보드');
 assert.equal(await result('ward').count(),0);
 await input.fill('HOME 가입 현황');
 assert.equal(await result('view:patients:home').count(),0);
 await input.fill('급여명세서');
 assert.match(await result('personnel:payroll').innerText(),/내 임금명세서/);
 await input.fill('출퇴근');
 assert.match(await result('attendance').innerText(),/내 출퇴근/);
 await input.press('Escape');
 await menu(p,false,width);
 assert.equal(await p.locator('.clinic-navigation [data-tab=attendance] .nav-copy b').textContent(),'내 출퇴근');
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner'])))),['dental','purchases','view:account:my']);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [320,1440])test('Clinic sidebar menu search ranks names, respects permissions and restores focus '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{saasMe.clinic.plan='ENTERPRISE';ClinicNavigation.sync('practice');});
 if(width===1440)await p.locator('.cs-desktop-menu').click();
 await menu(p,false,width);
 const trigger=p.getByRole('button',{name:'메뉴 검색',exact:true});
 const dialog=p.getByRole('dialog',{name:'메뉴 검색',exact:true});
 const input=dialog.getByRole('searchbox',{name:'메뉴 검색어'});
 const result=id=>dialog.locator('[data-menu-search-id="'+id+'"]');
 await trigger.press('Enter');
 assert.equal(await input.evaluate(e=>e===document.activeElement),true);
 for(const [query,id] of [['직원 급여','personnel:payroll'],['급여 직원','personnel:payroll'],['환자 HOME','view:patients:home'],['검사 예약','bookings'],['예약 검사','bookings'],['진료동의서','consents']]){
  await input.fill(query);
  await result(id).waitFor();
 }
 await input.fill('직원 인사 관리');
 assert.equal(await dialog.locator('[data-menu-search-id]').first().getAttribute('data-menu-search-id'),'personnel');
 assert.equal(await result('personnel:payroll').count(),1);
 await input.press('ArrowDown');
 assert.equal(await result('personnel').evaluate(e=>e===document.activeElement),true);
 await result('personnel').press('Escape');
 assert.equal(await dialog.isVisible(),false);
 assert.equal(await trigger.getAttribute('aria-expanded'),'false');
 assert.equal(await trigger.evaluate(e=>e===document.activeElement),true);

 await trigger.press('Enter');
 await input.fill('진료동의서');
 await input.press('Enter');
 await p.waitForFunction(()=>CarestepPractice.route()==='consents'&&document.getElementById('viewTitle')===document.activeElement);
 await menu(p,false,width);
 await trigger.press('Enter');
 await input.fill('HOME 환자');
 await result('view:patients:home').waitFor();
 await p.evaluate(()=>{saasMe.role='staff';saasMe.permissions={mode:'custom',keys:['clinical.scope','permissions.v2','permissions.v3','permissions.v4']};applySaasPermissions();});
 assert.equal(await dialog.isVisible(),false);
 await menu(p,false,width);
 await trigger.press('Enter');
 for(const [query,id] of [['HOME 환자','view:patients:home'],['입원 보드','ward'],['직원 권한','view:account:team']]){
  await input.fill(query);
  assert.equal(await result(id).count(),0);
 }
 await input.fill('급여 직원');
 assert.match(await result('personnel:payroll').innerText(),/내 임금명세서/);
 await input.press('Escape');
 assert.equal(await trigger.evaluate(e=>e===document.activeElement),true);
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner'])))),['dental','purchases','view:account:my']);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [320,1440])test('Clinic browser history restores the selected training submenu '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{
  const request=saasRequest;
  saasRequest=(path,options)=>path==='/saas/training/'?
   Promise.resolve({courses:[],assignments:[],members:[],actor:{userId:'owner',capabilities:{read:true}}}):
   request(path,options);
 });
 const operations=p.locator('[data-nav-group=operations]');
 const select=async section=>{
  await menu(p,false,width);
  if(!await operations.evaluate(e=>e.open))await operations.locator('summary').click();
  await operations.locator('[data-training-section='+section+']').click();
 };
 const check=async section=>{
  await p.waitForFunction(expected=>window.CarestepTraining?.section()===expected&&document.querySelector('[data-training-section='+expected+']').getAttribute('aria-current')==='page',section);
  await p.locator('#staffTrainingRoot [data-tab='+(section==='sop'?'sop':'library')+'][aria-current=page]').waitFor();
  assert.equal(await operations.locator('[aria-current=page]').count(),1);
  assert.equal(await operations.locator('[data-training-section='+section+']').evaluate(el=>el.classList.contains('active')),true);
 };
 await select('sop');
 await check('sop');
 await select('education');
 await check('education');
 await menu(p,false,width);
 await p.getByRole('button',{name:'메뉴 검색',exact:true}).press('Enter');
 const search=p.getByRole('dialog',{name:'메뉴 검색',exact:true});
 await search.waitFor();
 await p.evaluate(()=>history.back());
 await check('sop');
 assert.equal(await search.isVisible(),false);
 await p.evaluate(()=>history.forward());
 await check('education');
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [390,1440])test('Clinic category accordion keeps the current page and draft '+width,async t=>{
 const p=await setup(t,width);
 await p.waitForFunction(()=>CarestepPractice.route()==='dental'&&document.querySelector('[data-nav-group=records]').open);
 await menu(p,false,width);
 const nav=p.locator('.clinic-navigation'),expanded=nav.locator('details[data-nav-group][open]');
 const records=nav.locator('[data-nav-group=records] > summary'),support=nav.locator('[data-nav-group=clinical] > summary');
 const favorites=nav.locator('.cs-nav-favorites details');
 await favorites.locator('summary').click();
 await p.evaluate(()=>{
  const form=document.createElement('form');
  form.innerHTML='<textarea id="nav-test-draft"></textarea>';
  document.querySelector('#practiceRoot').after(form);
  document.getElementById('nav-test-draft').value='작성 중인 합성 진료 기록';
 });
 const draft=p.locator('#nav-test-draft');
 await support.click();
 assert.deepEqual(await expanded.evaluateAll(groups=>groups.map(g=>g.dataset.navGroup)),['clinical']);
 assert.equal(await nav.locator('[data-tab=dental]').getAttribute('aria-current'),'page');
 assert.equal(await p.locator('#viewTitle').innerText(),'치과 기록');
 assert.equal(await draft.inputValue(),'작성 중인 합성 진료 기록');
 assert.equal(await favorites.evaluate(el=>el.open),true);
 await records.press('Enter');
 assert.deepEqual(await expanded.evaluateAll(groups=>groups.map(g=>g.dataset.navGroup)),['records']);
 await records.press('Space');
 assert.equal(await expanded.count(),0);
 await support.click();
 await nav.locator('[data-tab=calc]').click();
 await p.waitForFunction(()=>CarestepPractice.route()==='calc');
 assert.deepEqual(await expanded.evaluateAll(groups=>groups.map(g=>g.dataset.navGroup)),['clinical']);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [320,1440])test('Clinic opens all allowed patient and guardian links together '+width,async t=>{
 const p=await setup(t,width);
 const favorites=['view:patients','intake','view:library','view:followup'];
 await p.evaluate(favorites=>{
  saasMe.clinic.plan='ENTERPRISE';
  localStorage.setItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner']),JSON.stringify(favorites));
  go('dashboard');
  ClinicNavigation.permissions();
 },favorites);
 await menu(p,false,width);
 const group=p.locator('[data-nav-group=patients]');
 const summary=group.locator(':scope>summary');
 assert.match(await summary.innerText(),/^환자·보호자 관리/);
 await summary.press('Enter');
 assert.equal(await group.locator('details').count(),0);
 const patientWork=group.locator('[data-nav-subgroup=patient-work]');
 const guardianWork=group.locator('[data-nav-subgroup=guardian-work]');
 for(const [work,label,links] of [
  [patientWork,'환자 업무',['환자 목록','사전문진','HOME 가입 현황']],
  [guardianWork,'보호자 업무',['상담·후속관리','보호자 안내자료']]
 ]){
  const heading=work.locator('.cs-nav-section-label');
  assert.equal(await heading.innerText(),label);
  assert.deepEqual(await work.locator('.nav-item:visible .nav-copy b').allTextContents(),links);
  assert.equal(await work.evaluate(el=>{
   const heading=getComputedStyle(el.querySelector('.cs-nav-section-label'));
   const link=getComputedStyle(el.querySelector('.nav-item'));
   return parseFloat(heading.borderBlockStartWidth)>0&&parseFloat(link.paddingInlineStart)>parseFloat(heading.paddingInlineStart);
  }),true);
 }
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual((await p.locator('.cs-favorite-links [data-favorite-route]').evaluateAll(links=>links.map(link=>link.dataset.favoriteRoute))).sort(),[...favorites].sort());
 await patientWork.locator('[data-patient-section=home]').click();
 assert.equal(await p.locator('#viewTitle').innerText(),'HOME 가입 현황');
 await menu(p,false,width);
 assert.equal(await group.getAttribute('open'),'');
 await guardianWork.locator('[data-view=followup]').click();
 assert.equal(await p.locator('#viewTitle').innerText(),'상담·후속관리');
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [390,820,1440]){
 test('Clinic work groups preserve existing routes and old favorites '+width,async t=>{
  const p=await setup(t,width);await menu(p,false,width);
  assert.equal(await p.locator('.cs-record-menu').count(),0);assert.deepEqual(await p.locator('[data-nav-group=records] [data-tab]').evaluateAll(items=>items.map(el=>el.dataset.tab)),['visitdraft','healthcheck','dental','neuro','ophthalmic','chronic']);
  assert.deepEqual((await p.locator('.cs-favorite-links button').allTextContents()).sort(),['내 계정','물품 관리','치과 기록'].sort());
  for(const key of ['healthcheck','surgery','dental','neuro','ophthalmic','chronic']){await menu(p,false,width);const group=p.locator(key==='surgery'?'[data-nav-group=clinical]':'[data-nav-group=records]');if(!await group.evaluate(e=>e.open))await group.locator('summary').click();await group.locator('[data-tab='+key+']').click();await p.waitForFunction(k=>CarestepPractice.route()===k,key);assert.equal(await p.locator('[data-tab='+key+'][aria-current=page]').count(),1);}
  await menu(p,false,width);await p.locator('[data-favorite-route=purchases]').click();await p.waitForFunction(()=>CarestepPractice.route()==='purchases');assert.equal(await p.locator('#viewTitle').innerText(),'물품 관리');
  await menu(p,false,width);await p.locator('[data-favorite-route="view:account:my"]').click();assert.equal(await p.locator('#account.active-view').count(),1);
  assert.equal(await p.locator('#clinicMainNavigation [data-nav-account=my]').count(),0);assert.equal(await p.locator('.sidebar-foot [data-nav-account=my]').count(),1);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner'])))),['dental','purchases','view:account:my']);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await menu(p,false,width);await p.locator('[data-nav-group=records]>summary').click();
  if(process.env.MENU_SHOTS)await p.screenshot({path:path.join(process.env.MENU_SHOTS,'clinic-'+width+'.png')});
 });
 test('HQ groups, section shortcuts and history preserve existing screens '+width,async t=>{
  const p=await setup(t,width,true);await menu(p,true,width);
  assert.equal(await p.locator('[data-hq-nav-group=clinic] [data-view=approval]').count(),1);
  assert.equal(await p.locator('[data-hq-nav-group=clinic] [data-view=voice]').count(),1);
  assert.equal(await p.locator('[data-hq-nav-group=today] [data-view=surveys]').count(),1);
  assert.equal(await p.locator('.hq-nav-utilities #returnToClinic').count(),1);
  await p.locator('[data-hq-nav-toggle=billing]').click();
  const billing=p.locator('#nav [data-view=billing]');
  await billing.click();
  await p.waitForFunction(()=>location.hash==='#billing/subscriptions');
  const payments=p.locator('[data-billing-pane=payments]');
  await payments.click();
  assert.equal(await p.evaluate(()=>location.hash),'#billing/payments');
  assert.equal(await payments.getAttribute('aria-selected'),'true');
  assert.equal(await p.locator('#hqBillingpayments').isVisible(),true);
  assert.equal(await billing.getAttribute('aria-current'),'page');
  for(const [key,group,view] of [['cost','billing','aiCost'],['storage','system','storage']]){
   await menu(p,true,width);
   const toggle=p.locator('[data-hq-nav-toggle='+group+']');
   if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
   const shortcut=p.locator('[data-hq-shortcut='+key+']');
   await shortcut.click();
   await p.waitForFunction(v=>document.querySelector('.view.active')?.id===v,view);
   assert.equal(await p.evaluate(()=>location.hash),'#'+view);
   assert.equal(await p.locator('#nav [aria-current=page]').count(),1);
   assert.equal(await shortcut.getAttribute('aria-current'),'page');
  }
  await p.goBack();
  await p.waitForFunction(()=>location.hash==='#aiCost'&&document.querySelector('#aiCost')?.classList.contains('active'));
  assert.equal(await p.locator('[data-hq-shortcut=cost]').getAttribute('aria-current'),'page');
  await p.goBack();
  await p.waitForFunction(()=>location.hash==='#billing/payments'&&!document.getElementById('hqBillingpayments').hidden);
  assert.equal(await payments.getAttribute('aria-selected'),'true');
  for(const [oldRoute,currentRoute,key] of [['#usageBilling/cost','#aiCost','cost'],['#production/storage','#storage','storage']]){
   await p.evaluate(hash=>{history.replaceState(null,'',hash);CarestepHqUX.restoreRoute();},oldRoute);
   assert.equal(await p.evaluate(()=>location.hash),currentRoute);
   assert.equal(await p.locator('[data-hq-shortcut='+key+']').getAttribute('aria-current'),'page');
  }
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(await p.evaluate(()=>writes),[]);
  await menu(p,true,width);if(process.env.MENU_SHOTS)await p.screenshot({path:path.join(process.env.MENU_SHOTS,'hq-'+width+'.png')});
 });
}
test('Clinic denied records and favorites remain inaccessible, account switch keeps favorites scoped',async t=>{
 const p=await setup(t,1440);await p.evaluate(()=>{const prior=saasPermission;saasPermission=(key,f)=>key.startsWith('clinical.')||key==='purchases.read'?false:prior(key,f);ClinicNavigation.sync('practice');});
 const support=p.locator('[data-nav-group=clinical]');
 assert.equal(await p.locator('[data-nav-group=records]').isVisible(),false);
 assert.equal(await support.isVisible(),true);
 await support.locator('summary').click();
 assert.equal(await support.locator('[data-tab=consents]').isVisible(),true);
 assert.equal(await support.locator('[data-tab=ward]').isVisible(),false);
 await p.evaluate(()=>{const prior=saasPermission;saasPermission=(key,f)=>['records.read','operations.read'].includes(key)?false:prior(key,f);ClinicNavigation.permissions();});
 assert.equal(await support.isVisible(),false);
 assert.equal(await p.locator('[data-favorite-route=dental]').count(),0);assert.equal(await p.locator('[data-favorite-route=purchases]').count(),0);
 await p.evaluate(()=>{saasMe={role:'staff',clinic:{id:'other'},user:{id:'other'}};ClinicNavigation.sync('dashboard');});assert.equal(await p.locator('.cs-favorite-links button').count(),0);
});
test('HQ shortcuts respect unsaved changes and locked authentication',async t=>{
 const p=await setup(t,1440,true);await p.evaluate(()=>{window.preventLeave=true;window.CarestepResourceDrafts={hasDirty:()=>preventLeave,isSaving:()=>false,discard:()=>{preventLeave=false}};showView('billing');});
 // showView was stopped by the existing guard. Dismiss it without losing input.
 const dialog=p.locator('dialog');await dialog.waitFor();await dialog.locator('[data-hq-confirm-cancel]').count();await dialog.getByRole('button',{name:'취소',exact:true}).click();
 await p.locator('[data-hq-nav-toggle=system]').click();await p.locator('[data-hq-shortcut=storage]').click();await dialog.waitFor();await dialog.getByRole('button',{name:'취소',exact:true}).click();assert.equal(await p.locator('#dashboard.active').count(),1);
 await p.evaluate(()=>{preventLeave=false;document.getElementById('loginOverlay').classList.remove('hidden');document.querySelector('[data-hq-shortcut=storage]').click();});assert.equal(await p.locator('#dashboard.active').count(),1);assert.deepEqual(await p.evaluate(()=>writes),[]);
});

for(const width of [820,1440])test('collapsed Clinic exposes saved favorites and honors permissions '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{saasMe.clinic.plan='ENTERPRISE';ClinicNavigation.sync('practice');});
 await p.locator('.cs-desktop-menu').click();const pins=p.locator('.cs-rail-favorites');
 for(const name of ['수술·검사 일정','상담·후속관리','직원 근태 관리'])assert.equal(await p.locator('.cs-nav-rail').getByRole('button',{name,exact:true}).isVisible(),true);
 assert.equal(await pins.isVisible(),true);assert.deepEqual(await pins.locator('button').allTextContents(),['물품 관리','내 계정']);
 const dental=p.locator('.cs-nav-rail').getByRole('button',{name:'치과 기록',exact:true});
 assert.equal(await dental.count(),1);
 assert.equal(await dental.getAttribute('data-nav-pinned'),'');
 await pins.locator('[data-rail-favorite=purchases]').click();await p.waitForFunction(()=>CarestepPractice.route()==='purchases');if(process.env.MENU_SHOTS)await p.screenshot({path:path.join(process.env.MENU_SHOTS,'rail-'+width+'.png')});assert.equal(await pins.locator('[data-rail-favorite=purchases]').getAttribute('aria-current'),'page');await p.setViewportSize({width,height:550});await p.locator('.cs-nav-rail').getByRole('button',{name:'병원 설정',exact:true}).scrollIntoViewIfNeeded();assert.ok(await p.locator('.cs-nav-rail').evaluate(e=>e.scrollHeight>e.clientHeight));
 await p.evaluate(()=>{const old=saasPermission;saasPermission=(k,d)=>k==='purchases.read'?false:old(k,d);ClinicNavigation.sync('practice');});assert.equal(await pins.locator('[data-rail-favorite=purchases]').count(),0);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner'])))),['dental','purchases','view:account:my']);
 await p.evaluate(()=>{saasMe={role:'staff',clinic:{id:'other'},user:{id:'other'}};ClinicNavigation.sync('dashboard');});assert.equal(await pins.isVisible(),false);
});
for(const hq of [false,true])test('category attention reflects permitted notices without adding counts '+hq,async t=>{
 const p=await setup(t,1440,hq),group=hq?'[data-hq-nav-group=clinic]':'[data-nav-group=patients]',source=hq?'#navApprovalCount':'#navFollowupBadge';
 await p.evaluate(s=>{const e=document.querySelector(s);e.textContent='3';e.hidden=false;e.classList.remove('hidden');if(e.parentElement.classList.contains('nav-followup-status'))e.parentElement.hidden=false;},source);
 await p.waitForFunction(g=>document.querySelector(g+' .nav-group-attention')?.hidden===false,group);assert.equal(await p.locator(group+' .nav-group-attention').isVisible(),true);
 await p.locator(group+(hq?' [data-hq-nav-toggle]':'>summary')).click();assert.equal(await p.locator(group+' .nav-group-attention').isVisible(),false);
 await p.locator(group+(hq?' [data-hq-nav-toggle]':'>summary')).click();
 // HQ category buttons keep the chosen group open; close through another category.
 if(hq)await p.locator('[data-hq-nav-toggle=system]').click();
 await p.evaluate(s=>document.querySelector(s).closest('button').hidden=true,source);await p.waitForFunction(g=>document.querySelector(g+' .nav-group-attention').hidden,group);
 await p.evaluate(s=>{const e=document.querySelector(s);e.closest('button').hidden=false;e.textContent='0';},source);assert.equal(await p.locator(group+' .nav-group-attention').isVisible(),false);
 await p.evaluate(s=>{const e=document.querySelector(s);e.textContent='5';e.classList.add('hidden');},source);assert.equal(await p.locator(group+' .nav-group-attention').isVisible(),false);
});
for(const width of [390,1440])test('HQ dashboard opens directly from any group '+width,async t=>{
 const p=await setup(t,width,true);await p.evaluate(()=>showView('billing'));await menu(p,true,width);assert.equal(await p.locator('.hq-nav-main>[data-view=dashboard]').count(),1);if(process.env.MENU_SHOTS)await p.screenshot({path:path.join(process.env.MENU_SHOTS,'dashboard-menu-'+width+'.png')});await p.locator('.hq-nav-home').click();await p.waitForFunction(()=>document.querySelector('#dashboard').classList.contains('active'));assert.equal(await p.locator('.hq-nav-home').getAttribute('aria-current'),'page');assert.equal(await p.locator('[data-hq-nav-group].open').count(),0);if(width===390)assert.equal(await p.locator('#hqMenuToggle').getAttribute('aria-expanded'),'false');
});

test('Clinic work labels and 320px shortcuts keep the menu closed and reflect route, focus and permissions',async t=>{
 const p=await setup(t,320);
 await p.evaluate(()=>{saasMe.clinic.plan='ENTERPRISE';ClinicNavigation.sync('practice');});
 const nav=p.locator('.clinic-navigation'),quick=p.getByRole('navigation',{name:'빠른 이동',exact:true});
 const surgery=nav.locator('[data-nav-subgroup=surgery-work]'),operations=nav.locator('[data-nav-group=operations]');
 assert.deepEqual(await surgery.locator('[data-tab]').evaluateAll(items=>items.map(el=>el.dataset.tab)),['bookings','surgery','ledger']);
 assert.equal(await surgery.getAttribute('aria-labelledby'),'clinic-nav-surgery-work');
 for(const [kind,labels] of [['daily-work',['업무 체크리스트','물품 관리','업무지침(SOP)']],['staff-work',['직원 인사 관리','직원 근태 관리','직원 교육']]]){
  assert.deepEqual(await operations.locator('[data-nav-subgroup='+kind+'] .nav-copy b').allTextContents(),labels);
 }
 assert.equal(await nav.isVisible(),false);
 assert.equal(await quick.isVisible(),true);
 const workLinks=['수술·검사 일정','상담·후속관리','직원 근태 관리'];
 assert.deepEqual(await quick.locator('button').evaluateAll(items=>items.filter(e=>!e.hidden).slice(0,3).map(e=>e.getAttribute('aria-label'))),workLinks);
 assert.ok(await quick.getByRole('button',{name:'직원 근태 관리',exact:true}).evaluate(e=>e.getBoundingClientRect().right<=e.parentElement.getBoundingClientRect().right));
 // Keyboard focus must be visible while still letting the page pick its usual focus after navigation.
 await p.locator('[data-practice-menu]').focus();
 await p.keyboard.press('Tab');
 const first=quick.getByRole('button',{name:'수술·검사 일정',exact:true});
 assert.equal(await quick.getByRole('button',{name:'치과 기록',exact:true}).getAttribute('aria-current'),'page');
 assert.equal(await first.evaluate(e=>document.activeElement===e&&getComputedStyle(e).outlineWidth==='3px'),true);
 const schedule=quick.getByRole('button',{name:'수술·검사 일정',exact:true});
 assert.ok(await schedule.evaluate(e=>e.getBoundingClientRect().height)>=44);
 await schedule.press('Enter');
 await p.waitForFunction(()=>CarestepPractice.route()==='bookings');
 assert.equal(await schedule.getAttribute('aria-current'),'page');
 assert.equal(await p.locator('#viewTitle').innerText(),'수술·검사 일정');
 assert.equal(await p.locator('[data-practice-menu]').getAttribute('aria-expanded'),'false');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const typography=await p.evaluate(async()=>{
  const heading=document.querySelector('[data-nav-group=clinical]>summary'),label=document.querySelector('[data-tab=bookings] b');
  const font=await document.fonts.load('600 15px "Carestep Menu"','수술·검사 일정');
  return [getComputedStyle(heading).fontSize,getComputedStyle(label).fontSize,getComputedStyle(label).fontFamily.includes('Carestep Menu'),font.length>0];
 });
 assert.deepEqual(typography,['15px','14px',true,true]);
 await p.evaluate(()=>{
  const prior=saasPermission;
  saasPermission=(key,f)=>['operations.read','records.read'].includes(key)||key==='clinical.anesthesia.read'?false:prior(key,f);
  ClinicNavigation.permissions();
 });
 assert.equal(await schedule.count(),0);
 await p.evaluate(()=>{saasMe.clinic.plan='BASIC';ClinicNavigation.sync('practice');});
 const attendance=quick.getByRole('button',{name:'직원 근태 관리',exact:true});
 assert.equal(await attendance.getAttribute('aria-haspopup'),'dialog');
 assert.equal(await attendance.locator('.cs-nav-plan').evaluate(e=>getComputedStyle(e).fontSize),'11px');
 assert.equal(await surgery.getAttribute('hidden'),'');
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
for(const width of [320,1440])test('Clinic compact favorites open, filter and preserve navigation and focus '+width,async t=>{
 const p=await setup(t,width);
 const favoriteKey='carestep.navigation.favorites:'+JSON.stringify(['test','owner']);
 await p.evaluate(key=>{
  saasMe.clinic.plan='ENTERPRISE';
  localStorage.setItem(key,JSON.stringify(['dental','purchases','view:account:my','bookings','ward','healthcheck']));
  ClinicNavigation.sync('practice');
 },favoriteKey);
 const nav=p.locator('.clinic-navigation');
 if(width>760)await p.getByRole('button',{name:'메뉴 접기',exact:true}).click();
 assert.equal(await nav.isVisible(),false);
 const compact=p.getByRole('button',{name:'즐겨찾기',exact:true});
 const shortcuts=width===320?p.locator('.cs-mobile-shortcuts'):p.locator('.cs-nav-rail');
 const schedule=shortcuts.getByRole('button',{name:'수술·검사 일정',exact:true});
 assert.equal(await schedule.count(),1);
 assert.equal(await schedule.getAttribute('data-nav-pinned'),'');
 if(width===320)assert.ok(await compact.evaluate(b=>{
  const quick=b.previousElementSibling,items=[...quick.querySelectorAll('[data-nav-source]:not([hidden])')];
  return b.getBoundingClientRect().right<=document.documentElement.clientWidth&&items.every(e=>e.getBoundingClientRect().right<=quick.getBoundingClientRect().right+1);
 }));
 await compact.press('Enter');
 const dialog=p.getByRole('dialog',{name:'즐겨찾기',exact:true});
 const saved=dialog.locator('.cs-favorite-links');
 const title=dialog.getByRole('heading',{name:'즐겨찾기',exact:true});
 const settings=dialog.locator('summary');
 assert.equal(await title.evaluate(e=>document.activeElement===e),true);
 assert.equal(await saved.getByRole('button',{name:'치과 기록',exact:true}).getAttribute('aria-current'),'page');
 assert.equal(await saved.getByRole('button',{name:'수술·검사 일정',exact:true}).count(),1);
 assert.equal(await compact.getAttribute('aria-expanded'),'true');
 if(!await settings.evaluate(e=>e.parentElement.open))await settings.press('Enter');
 const query=dialog.getByRole('searchbox',{name:'메뉴 검색',exact:true});
 const selectedOnly=dialog.getByRole('checkbox',{name:'선택한 항목만 보기',exact:true});
 await query.fill('수술검사');
 assert.deepEqual(await dialog.locator('.cs-favorite-options label:visible').allTextContents(),['수술·검사 일정']);
 await query.fill('근태');
 await selectedOnly.check();
 assert.equal(await dialog.getByRole('status').innerText(),'조건에 맞는 메뉴가 없습니다.');
 await selectedOnly.uncheck();
 const attendance=dialog.getByRole('checkbox',{name:'직원 근태 관리',exact:true});
 await attendance.press('Space');
 assert.equal(await attendance.isChecked(),true);
 assert.equal(await attendance.evaluate(e=>document.activeElement===e),true);
 assert.equal(await query.inputValue(),'근태');
 await selectedOnly.check();
 assert.deepEqual(await dialog.locator('.cs-favorite-options label:visible').allTextContents(),['직원 근태 관리']);
 await attendance.press('Space');
 assert.equal(await selectedOnly.evaluate(e=>document.activeElement===e),true);
 await query.press('Escape');
 assert.equal(await dialog.isVisible(),false);
 assert.equal(await compact.evaluate(e=>document.activeElement===e&&e.matches(':focus-visible')),true);
 assert.equal(await compact.getAttribute('aria-expanded'),'false');
 await compact.press('Enter');
 if(!await settings.evaluate(e=>e.parentElement.open))await settings.press('Enter');
 assert.equal(await query.inputValue(),'근태');
 assert.equal(await selectedOnly.isChecked(),true);
 await saved.getByRole('button',{name:'물품 관리',exact:true}).press('Enter');
 await p.waitForFunction(()=>CarestepPractice.route()==='purchases');
 assert.equal(await dialog.isVisible(),false);
 assert.equal(await shortcuts.getByRole('button',{name:'물품 관리',exact:true}).getAttribute('aria-current'),'page');
 await compact.press('Enter');
 await p.evaluate(()=>{const prior=saasPermission;saasPermission=(key,f)=>key==='purchases.read'?false:prior(key,f);ClinicNavigation.permissions();});
 assert.equal(await saved.getByRole('button',{name:'물품 관리',exact:true}).count(),0);
 assert.deepEqual(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),favoriteKey),['dental','purchases','view:account:my','bookings','ward','healthcheck']);
 await dialog.getByRole('button',{name:'즐겨찾기 닫기',exact:true}).click();
 assert.equal(await compact.evaluate(e=>document.activeElement===e),true);
 if(width>760)await p.getByRole('button',{name:'메뉴 열기',exact:true}).click();
 else await p.locator('[data-practice-menu]').press('Enter');
 const operations=nav.locator('[data-nav-group=operations]');
 if(!await operations.evaluate(e=>e.open))await operations.locator('summary').click();
 const hierarchy=await operations.locator('[data-nav-subgroup=daily-work]').evaluate(g=>{
  const heading=g.querySelector('p'),item=g.querySelector('button:not([hidden]) b');
  return [getComputedStyle(heading).borderTopWidth,item.getBoundingClientRect().left-heading.getBoundingClientRect().left];
 });
 assert.equal(hierarchy[0],'1px');
 assert.ok(hierarchy[1]>=10);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});

test('Clinic compact favorites allows the first pin and closes when the account changes',async t=>{
 const p=await setup(t,320);
 await p.evaluate(()=>{localStorage.removeItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner']));ClinicNavigation.sync('practice');});
 const compact=p.getByRole('button',{name:'즐겨찾기',exact:true});
 await compact.press('Enter');
 const dialog=p.getByRole('dialog',{name:'즐겨찾기',exact:true});
 assert.equal(await dialog.getByText('등록한 즐겨찾기가 없습니다.',{exact:true}).isVisible(),true);
 const query=dialog.getByRole('searchbox',{name:'메뉴 검색',exact:true});
 assert.equal(await query.isVisible(),true);
 await query.fill('물품');
 await dialog.getByRole('checkbox',{name:'물품 관리',exact:true}).press('Space');
 assert.equal(await dialog.locator('.cs-favorite-links').getByRole('button',{name:'물품 관리',exact:true}).isVisible(),true);
 await p.evaluate(()=>{saasMe={role:'staff',clinic:{id:'different'},user:{id:'different'}};ClinicNavigation.sync('dashboard');});
 assert.equal(await dialog.isVisible(),false);
 await compact.press('Enter');
 assert.equal(await query.inputValue(),'');
 assert.equal(await dialog.getByText('등록한 즐겨찾기가 없습니다.',{exact:true}).isVisible(),true);
});


for(const width of [320,1440])test('Clinic category guidance keeps location, authorized notices and menu search paths '+width,async t=>{
 const p=await setup(t,width);
 await p.evaluate(()=>{saasMe.clinic.plan='ENTERPRISE';ClinicNavigation.sync('practice');});
 const nav=p.locator('.clinic-navigation');
 await menu(p,false,width);
 const clinical=nav.locator('[data-nav-group=clinical]');
 await clinical.locator('summary').press('Enter');
 await clinical.locator('[data-tab=bookings]').press('Enter');
 await p.waitForFunction(()=>CarestepPractice.route()==='bookings');
 await menu(p,false,width);
 const operations=nav.locator('[data-nav-group=operations]>summary');
 await operations.press('Enter');
 assert.equal(await operations.evaluate(e=>document.activeElement===e),true);
 assert.equal(await clinical.evaluate(e=>e.open),false);
 assert.equal(await clinical.getAttribute('data-nav-current'),'');
 assert.equal(await clinical.locator('summary').getAttribute('aria-description'),'현재 화면이 있는 분류');
 assert.notEqual(await clinical.locator('summary').evaluate(e=>getComputedStyle(e).boxShadow),'none');
 assert.equal(await nav.locator('[aria-current=page]').count(),1);
 assert.equal(await clinical.locator('[data-tab=bookings]').getAttribute('aria-current'),'page');
 if(width===320)await operations.press('Escape');
 else await p.getByRole('button',{name:'메뉴 접기',exact:true}).click();

 const shortcut=p.locator(width===320?'.cs-mobile-shortcuts':'.cs-nav-rail').getByRole('button',{name:'상담·후속관리',exact:true});
 await shortcut.focus();
 const showNotice=()=>p.evaluate(()=>{
  const badge=document.getElementById('navFollowupBadge');
  badge.textContent='확인 필요 3';badge.classList.remove('hidden');badge.parentElement.hidden=false;
 });
 await showNotice();
 const notice=shortcut.locator('.cs-shortcut-attention');
 await notice.waitFor();
 assert.equal(await notice.innerText(),'확인 필요');
 assert.equal(await shortcut.getAttribute('aria-description'),'확인 필요');
 assert.equal(await shortcut.evaluate(e=>document.activeElement===e),true);
 if(width===320)assert.ok(await p.locator('.cs-mobile-shortcuts').evaluate(q=>[...q.querySelectorAll('[data-nav-source]:not([hidden])')].every(b=>b.getBoundingClientRect().right<=q.getBoundingClientRect().right+1)));
 await p.evaluate(()=>{document.getElementById('navFollowupBadge').classList.add('hidden');});
 await notice.waitFor({state:'hidden'});
 assert.equal(await shortcut.getAttribute('aria-description'),null);
 assert.equal(await shortcut.evaluate(e=>document.activeElement===e),true);

 const opener=p.getByRole('button',{name:'즐겨찾기',exact:true});
 await opener.press('Enter');
 const dialog=p.getByRole('dialog',{name:'즐겨찾기',exact:true});
 await dialog.locator('summary').press('Enter');
 const search=dialog.getByRole('searchbox',{name:'메뉴 검색',exact:true});
 const path=dialog.locator('[data-favorite-search-path]');
 await search.fill('급여');
 assert.equal(await path.innerText(),'병원 운영 › 직원 인사 관리 › 직원 선택 › 월별 급여·명세서');
 assert.equal(await dialog.getByRole('checkbox',{name:'직원 인사 관리',exact:true}).isVisible(),true);
 await dialog.getByRole('checkbox',{name:'선택한 항목만 보기',exact:true}).check();
 assert.equal(await dialog.getByRole('checkbox',{name:'직원 인사 관리',exact:true}).count(),0);
 assert.equal(await path.isVisible(),true);
 await dialog.getByRole('checkbox',{name:'선택한 항목만 보기',exact:true}).uncheck();
 await search.fill('HOME 가입 현황');
 assert.equal(await path.innerText(),'환자·보호자 관리 › 환자 업무 › HOME 가입 현황');
 assert.equal(await dialog.getByRole('checkbox',{name:'환자 목록',exact:true}).isVisible(),true);
 await p.evaluate(()=>{
  const prior=saasHasFeature;
  saasHasFeature=key=>key==='carestepHome'?false:prior(key);
  ClinicNavigation.permissions();
 });
 assert.equal(await path.isVisible(),false);
 assert.equal(await dialog.getByRole('checkbox',{name:'환자 목록',exact:true}).count(),0);
 assert.equal(await search.inputValue(),'HOME 가입 현황');
 await p.evaluate(()=>{
  saasMe.role='staff';
  saasMe.permissions={mode:'custom',keys:[...clinicPermissionKeys(undefined,'owner').filter(key=>key!=='personnel.manage'),'clinical.scope','permissions.v4']};
  ClinicNavigation.permissions();
 });
 await search.fill('급여');
 assert.equal(await path.innerText(),'병원 운영 › 직원 인사 관리 › 내 임금명세서');
 await search.press('Escape');
 assert.equal(await opener.evaluate(e=>document.activeElement===e&&e.matches(':focus-visible')),true);
 await showNotice();
 await notice.waitFor();
 await p.evaluate(()=>{
  const prior=saasCanView;
  saasCanView=view=>view==='followup'?false:prior(view);
  ClinicNavigation.permissions();
 });
 assert.equal(await shortcut.count(),0);
 await notice.waitFor({state:'hidden'});
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('carestep.navigation.favorites:'+JSON.stringify(['test','owner'])))),['dental','purchases','view:account:my']);
 assert.deepEqual(await p.evaluate(()=>writes),[]);
});
