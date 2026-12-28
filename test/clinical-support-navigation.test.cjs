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
  if(p.endsWith('/consents/preferences')&&o.method==='GET')return {doctors:[],templates:[],revision:1,operations:{},canManage:true};
  const id=p.split('/cases/')[1]?.split(/[/?]/)[0],r=records.find(r=>r.id===id);
  if(r){if(o.method==='POST'){if(saveFail)throw Error('합성 저장 실패');if(b.revision!==r.revision)throw Object.assign(Error('합성 충돌'),{status:409});const category=r.body.category;r.body[category+'Chart']=structuredClone(b.data);r.revision++;return {id:r.id,revision:r.revision,[category+'Chart']:structuredClone(b.data)};}return {...fallback,item:structuredClone(r),events:[],revision:r.revision};}
  if(p.includes('/cases?')||p.endsWith('/cases'))return {...fallback,items:structuredClone(records)};
  for(const category of Object.keys(charts))if(p.includes('/'+category+'?'))return {...fallback,items:records.filter(r=>r.body.category===category).map(r=>({...r,date:r.body[category+'Chart'].date,clinicalStatus:'inProgress',conditions:category==='chronic'?['ckd']:[],diagnosis:''}))};
  return fallback;
 };showApp({deferFullRender:true});go('practice');
 });return {p,errors};}

for(const width of [390,1440])test('support routes live in clinical support and keep existing routes '+width,async t=>{const {p,errors}=await page(width);t.after(()=>p.close());for(const key of ['consents','bookings']){assert.equal(await p.locator('[data-nav-group="clinical"] [data-tab="'+key+'"]').count(),1);await p.evaluate(key=>go('practice',{practiceTab:key}),key);await p.waitForFunction(key=>CarestepPractice.route()===key,key);if(key==='bookings'){await p.locator('#practiceRoot .su-bookings[aria-label="수술·검사 일정"]').waitFor();assert.equal(await p.locator('#viewTitle').innerText(),'수술·검사 일정');assert.equal(await p.getByRole('heading',{name:'수술·검사 일정',exact:true}).count(),1);}else await p.locator('#practiceRoot .su-consents[aria-label="진료 동의서"]').waitFor();assert.ok(await p.locator('#practiceRoot [data-act=new]').isVisible());}await p.evaluate(()=>go('practice',{practiceTab:'purchases'}));assert.equal(await p.evaluate(()=>CarestepPractice.route()),'purchases');assert.deepEqual(errors,[]);});
async function openConsentDraft(p,name){
 const support=p.locator('[data-nav-group=clinical]');
 if(!await support.evaluate(g=>g.open))await support.locator('summary').click();
 await support.locator('[data-tab=consents]').click();
 const root=p.locator('#practiceRoot');
 await root.locator('.su-consents [data-act=new]').click();
 const editor=root.locator('[data-consent-form]');
 const patientDetails=editor.locator('[data-consent-patient]');
 if(!await patientDetails.evaluate(details=>details.open))await patientDetails.locator('summary').click();
 const patient=patientDetails.locator('[name=patientName]');
 await patient.fill(name);
 return {root,support,patient};
}

test('unsaved consent prevents navigation until user discards',async t=>{
 const {p,errors}=await page();t.after(()=>p.close());
 const {root,support,patient}=await openConsentDraft(p,'합성 입력');
 const schedule=support.locator('[data-tab=bookings]');
 await schedule.click();
 const confirmation=root.getByRole('dialog',{name:'작성 중인 동의서',exact:true});
 await confirmation.getByRole('button',{name:'계속 작성',exact:true}).click();
 assert.equal(await p.evaluate(()=>CarestepPractice.route()),'consents');
 assert.equal(await patient.inputValue(),'합성 입력');
 assert.equal(await support.locator('[data-tab=consents]').getAttribute('aria-current'),'page');
 await schedule.click();
 await confirmation.getByRole('button',{name:'변경 취소하고 이동',exact:true}).click();
 await root.locator('.su-bookings').waitFor();
 assert.equal(await p.evaluate(()=>CarestepPractice.route()),'bookings');
 assert.equal(await schedule.getAttribute('aria-current'),'page');
 assert.equal(await p.evaluate(()=>testRequests.some(({p,o})=>p.includes('/consents')&&o.method&&o.method!=='GET')),false);
 assert.deepEqual(errors,[]);
});

test('sidebar menu search preserves the consent draft and its existing leave confirmation',async t=>{
 const {p,errors}=await page();t.after(()=>p.close());
 const {root,support,patient}=await openConsentDraft(p,'유지할 작성 내용');
 const trigger=p.getByRole('button',{name:'메뉴 검색',exact:true});
 const dialog=p.getByRole('dialog',{name:'메뉴 검색',exact:true});
 const input=dialog.getByRole('searchbox',{name:'메뉴 검색어'});
 const confirmation=root.getByRole('dialog',{name:'작성 중인 동의서',exact:true});
 const searchSchedule=async()=>{
  await trigger.press('Enter');
  await input.fill('검사 예약');
  await dialog.locator('[data-menu-search-id=bookings]').press('Enter');
 };
 await searchSchedule();
 await confirmation.getByRole('button',{name:'계속 작성',exact:true}).click();
 assert.equal(await p.evaluate(()=>CarestepPractice.route()),'consents');
 assert.equal(await patient.inputValue(),'유지할 작성 내용');
 assert.equal(await support.locator('[data-tab=consents]').getAttribute('aria-current'),'page');
 await searchSchedule();
 await confirmation.getByRole('button',{name:'변경 취소하고 이동',exact:true}).click();
 await root.locator('.su-bookings').waitFor();
 assert.equal(await support.locator('[data-tab=bookings]').getAttribute('aria-current'),'page');
 assert.equal(await p.evaluate(()=>testRequests.some(({p,o})=>p.includes('/consents')&&o.method&&o.method!=='GET')),false);
 assert.deepEqual(errors,[]);
});

test('clicking the active consent menu preserves in-progress input',async t=>{
 const {p,errors}=await page();t.after(()=>p.close());
 const {root,support,patient}=await openConsentDraft(p,'유지할 입력');
 const original=await patient.elementHandle();
 await support.locator('[data-tab=consents]').click();
 assert.equal(await p.evaluate(()=>CarestepPractice.route()),'consents');
 assert.equal(await patient.inputValue(),'유지할 입력');
 assert.equal(await patient.evaluate((el,old)=>el===old,original),true);
 assert.equal(await root.locator('[data-consent-dialog]').count(),0);
 assert.deepEqual(errors,[]);
});

for(const width of [390,1440])test('support menu typography and spacing matches existing clinical tools '+width,async t=>{
 const {p}=await page(width);t.after(()=>p.close());await p.evaluate(()=>go('practice',{practiceTab:'intake'}));
 const styles=await p.evaluate(()=>['consents','bookings','calc','ward'].map(key=>{const btn=document.querySelector('.clinic-navigation [data-tab="'+key+'"]'),s=getComputedStyle(btn),text=getComputedStyle(btn.querySelector('b'));return {font:text.fontFamily,size:text.fontSize,weight:text.fontWeight,line:text.lineHeight,paddingLeft:s.paddingLeft,paddingRight:s.paddingRight,paddingBottom:s.paddingBottom,minHeight:s.minHeight};}));
 const [consents,bookings,calc,ward]=styles;
 assert.deepEqual(bookings,calc);
 assert.deepEqual(consents,ward);
 const {paddingLeft:groupIndent,...groupStyle}=calc;
 const {paddingLeft:baseIndent,...baseStyle}=ward;
 assert.deepEqual(groupStyle,baseStyle);
 assert.ok(parseFloat(groupIndent)>parseFloat(baseIndent));
});
