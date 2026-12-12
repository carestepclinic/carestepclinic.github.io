const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const root=path.resolve(__dirname,'..');let server,browser,url;
before(async()=>{server=http.createServer((req,res)=>{const name=new URL(req.url,'http://local').pathname.slice(1),file=path.join(root,name||'index.html');if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function page(tab,width=1440){const p=await browser.newPage({viewport:{width,height:950}});p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url);await p.evaluate(()=>{window.testRequests=[];saasMode='auth';saasToken='synthetic-local-token';saasSessionMeta={id:'test'};saasMe={role:'owner',clinic:{id:'test'},user:{id:'owner'}};saasRequest=async(p,o)=>{testRequests.push({p,o});return {ok:true,items:[],members:[],courses:[],runs:[],templates:[],patients:[],canManage:true,userId:'owner',manager:true,next:null};};showApp({deferFullRender:true});go('practice');});await p.evaluate(tab=>go('practice',{practiceTab:tab}),tab);await p.locator('form[data-list-layout],form.er-filters').waitFor();await p.waitForTimeout(120);return {p,errors};}
for(const tab of ['surgery','dental','neuro','ophthalmic','chronic'])for(const width of [390,1440])test('common record actions '+tab+' '+width,async()=>{
 const {p,errors}=await page(tab,width);try{
  const actions=p.locator('.cs-list-actionbar,.er-list-actions').filter({has:p.getByRole('button',{name:/새 .*기록/})}).first();
  const box=await actions.boundingBox();const buttons=await actions.locator(':scope>button').evaluateAll(es=>es.map(e=>({text:e.textContent,x:e.getBoundingClientRect().x,right:e.getBoundingClientRect().right,y:e.getBoundingClientRect().y})));
  assert.ok(buttons.length>=2,JSON.stringify(buttons));assert.ok(Math.abs(buttons[0].y-buttons[1].y)<2);assert.ok(Math.abs(buttons[1].right-(box.x+box.width))<3,JSON.stringify({box,buttons}));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
  if(tab==='chronic'){assert.equal(await p.getByRole('button',{name:'전체 해제',exact:true}).count(),0);assert.ok(await p.getByRole('button',{name:'전체',exact:true}).isVisible());}
 }finally{await p.close();}
});

test('update opens new version and keeps unsaved input in original tab',async()=>{
 const {p}=await page('chronic');try{
  await p.locator('input[name=q]').fill('유지할 검색');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/clinic-calm\.css\?v=[^"]+/, 'clinic-calm.css?v=test-next-version');
  const respond=r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',headers:{etag:'"new"'},body:html});await p.route(u=>u.pathname==='/index.html',respond);await p.context().route(u=>u.pathname==='/index.html',respond);
  await p.evaluate(()=>ClinicUpdateNotice.check());assert.ok(await p.locator('.cs-update-notice').isVisible());
  const [popup]=await Promise.all([p.waitForEvent('popup'),p.locator('.cs-update-open').click()]);await popup.waitForLoadState('domcontentloaded');
  assert.equal(await p.locator('input[name=q]').inputValue(),'유지할 검색');assert.ok(popup.url().includes('updated='));await popup.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await popup.locator('.cs-update-notice').count(),0);await popup.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await popup.locator('.cs-update-notice').count(),0);await popup.close();
  await p.locator('.cs-update-notice button').click();await p.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await p.locator('.cs-update-notice').count(),0);
 }finally{await p.close();}
});
test('unchanged version and failed update lookup leave workspace alone',async()=>{
 const {p}=await page('dental');try{await p.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await p.locator('.cs-update-notice').count(),0);await p.route(url+'/index.html',r=>r.fulfill({status:503,body:'temporarily unavailable'}));await p.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await p.locator('.cs-update-notice').count(),0);assert.ok(await p.locator('form[data-list-layout]').isVisible());}finally{await p.close();}
});
test('dashboard keeps normal status collapsed and only displays the selected filter heading when needed',async()=>{
 const {p}=await page('dental');try{
  await p.evaluate(()=>{go('dashboard');});await p.locator('.r61-normal-status').waitFor({state:'attached'});
  assert.equal(await p.locator('.r61-normal-status').getAttribute('open'),null);
  assert.equal(await p.locator('.r61-normal-status .r61-overview-grid').count(),0);
  assert.equal(await p.locator('.r61-normal-status .r61-status-chips').count(),1);
  await p.locator('#clinicToday-tab-clinical').click();
  const all=p.locator('[data-work-filter=all]'),care=p.locator('[data-work-filter=care]'),title=p.locator('#workFirstListTitle');
  assert.equal(await all.isVisible(),true);
  assert.equal(await title.isVisible(),false);
  assert.equal(await care.isVisible(),false);
  await p.waitForFunction(()=>!followupScheduleLoading);
  await p.evaluate(()=>{
   followupScheduleRows=[{sourceType:'visit',id:'test-visit',patientName:'가상 환자',title:'가상 진료 일정',dueDate:CarestepStabilization.today(),status:'scheduled'}];
   renderWorkFirstDashboard();
  });
  const visit=p.locator('#workFirstList').getByText('가상 환자 · 가상 진료 일정',{exact:true});
  await visit.waitFor();
  await care.click();
  assert.equal(await title.isVisible(),true);
  assert.equal(await title.innerText(),'진료');
  assert.equal(await p.locator('#workFirstListMeta').innerText(),'1건');
  await all.click();
  assert.equal(await title.isVisible(),false);
  assert.equal(await visit.isVisible(),true);
 }finally{await p.close();}
});
for(const width of [390,1179,1180,1280,1281,1440])test('calculator compact input and type layout '+width,async()=>{
 const {p,errors}=await page('dental',width);try{
  await p.evaluate(()=>go('practice',{practiceTab:'calc'}));
  const header=p.locator('.pt-organized .pt-calc-common'),picker=header.locator('[data-calc-jump]'),side=p.locator('.pt-calc-nav');
  await header.waitFor();
  assert.equal(await picker.isVisible(),width<=1280);
  assert.equal(await side.isVisible(),width>1280);
  if(width<=1280){
   const boxes=await header.evaluate(e=>Object.fromEntries(Object.entries({input:'[data-common-inputs]',picker:'.pt-mobile-calc-select',tools:'.pt-calc-view-tools'}).map(([key,selector])=>{
    const {left,right,top,bottom}=e.querySelector(selector).getBoundingClientRect();
    return [key,{left,right,top,bottom}];
   })));
   if(width>=1180){
    assert.ok(boxes.picker.left>=boxes.input.right&&boxes.tools.left>=boxes.picker.right,JSON.stringify(boxes));
    assert.ok(Math.abs(boxes.input.bottom-boxes.picker.bottom)<=1,JSON.stringify(boxes));
   }else assert.ok(boxes.picker.top>=boxes.input.bottom,JSON.stringify(boxes));
  }
  const weight=header.locator('[data-common-weight]'),species=header.locator('[data-ref-species]');
  await species.selectOption('dog');await weight.fill('5.25');
  if(width<=1280)await picker.selectOption('fluid');
  else await side.locator('[data-kind=fluid]').click();
  await p.locator('[data-kind-panel=fluid]').waitFor();
  assert.equal(await weight.inputValue(),'5.25');
  assert.equal(await species.inputValue(),'dog');
  await header.locator('.pt-patient-options > summary').click();
  assert.equal(await header.locator('.pt-patient-options').evaluate(e=>e.open),true);
  assert.ok(await header.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 }finally{await p.close();}
});

 test('update version capture waits for trailing assets and ignores inserted optional definitions',async()=>{
  const p=await browser.newPage();try{const shell='<html><head><meta charset="utf-8"><script id="clinic-module-manifest" type="application/json">{"dental":["optional.js?v=1"]}</script></head><body><input id="draft" value="작성 중"><script src="clinic-update-notice.js"></script><script>const s=document.createElement("script");s.src="optional.js?v=1";document.head.append(s);</script><script src="tail.js?v=1"></script></body></html>';
   await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/fixture.html'||u.pathname==='/index.html')return r.fulfill({status:200,contentType:'text/html',body:shell});if(u.pathname==='/clinic-update-notice.js')return r.fulfill({status:200,contentType:'application/javascript',body:fs.readFileSync(path.join(root,'clinic-update-notice.js'),'utf8')});return r.fulfill({status:200,contentType:'application/javascript',body:''});});
   await p.goto(url+'/fixture.html');await p.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await p.locator('.cs-update-notice').count(),0);await p.evaluate(()=>{const s=document.createElement('script');s.src='later-runtime.js';document.head.append(s);});await p.evaluate(()=>ClinicUpdateNotice.check());assert.equal(await p.locator('.cs-update-notice').count(),0);assert.equal(await p.locator('#draft').inputValue(),'작성 중');
  }finally{await p.close();}
 });

test('navigation update checks use the shared notice without a duplicate banner',async()=>{const {p}=await page('dental');try{await p.evaluate(()=>{window.sharedUpdateChecks=0;window.ClinicUpdateNotice={check:async()=>{window.sharedUpdateChecks++;}};});await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));assert.equal(await p.evaluate(()=>window.sharedUpdateChecks),1);assert.equal(await p.locator('#clinicUIUpdate').count(),0);}finally{await p.close();}});
