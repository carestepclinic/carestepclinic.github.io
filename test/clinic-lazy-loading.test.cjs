const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const root=path.resolve(__dirname,'..');let browser,server,url;
before(async()=>{server=http.createServer((req,res)=>{const name=new URL(req.url,'http://local').pathname.slice(1),file=path.join(root,name||'index.html');if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function fixture(t,width=1440){
 const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(7000);const errors=[],requests=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push(new URL(r.url()).pathname));
 await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 await p.goto(url);await p.evaluate(()=>{
  saasMode='auth';saasToken='synthetic';saasSessionMeta={id:'local'};saasMe={role:'owner',clinic:{id:'local'},user:{id:'owner'}};
  saasRequest=async()=>({ok:true,items:[],members:[],courses:[],runs:[],templates:[],patients:[],canManage:true,canRecord:true,userId:'owner',manager:true,next:null});showApp({deferFullRender:true});
 });t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});return {p,requests};
}
async function goTab(p,key){await p.evaluate(key=>go('practice',{practiceTab:key}),key);}
test('today omits route assets and personnel opens before the contract and payroll tools',async t=>{
 const {p,requests}=await fixture(t,390);
 assert.ok(!requests.includes('/clinic-personnel.css'));
 assert.ok(!requests.includes('/clinical-workspace.js'));
 await p.evaluate(()=>{
  saasMe.clinic.plan='ENTERPRISE';
  const fallback=saasRequest;
  saasRequest=(url,options)=>url==='/saas/personnel'?Promise.resolve({manager:true,revision:0,items:[],members:[]}):fallback(url,options);
 });
 await goTab(p,'personnel');
 await p.getByRole('heading',{name:'직원 명단'}).waitFor();
 assert.ok(requests.includes('/clinic-personnel.css'));
 for(const url of ['/clinic-employment-contract.js','/clinic-personnel-payroll.js','/clinic-payroll-estimate.js'])assert.ok(!requests.includes(url),url);
 await p.getByRole('button',{name:'직원 등록',exact:true}).click();
 await p.locator('[data-tab=salary]').click();
 await p.waitForFunction(()=>!!window.ClinicPersonnelPayroll&&!!document.querySelector('[data-card-body]'));
 assert.ok(requests.includes('/clinic-personnel-payroll.js'));
 assert.ok(!requests.includes('/clinic-employment-contract.js'));
});
test('authorized ward and attendance styles download after the shell and activate only on entry',async t=>{
 const {p,requests}=await fixture(t,390);
 await p.evaluate(()=>{saasMe.clinic.plan='ENTERPRISE';showApp({deferFullRender:true});});
 await p.waitForFunction(()=>[...document.querySelectorAll('link[data-clinic-style="clinical"],link[data-clinic-style="attendance"]')].every(link=>link.sheet&&link.media==='not all'));
 assert.ok(!requests.includes('/clinical-workspace.js'));
 assert.ok(!requests.includes('/clinic-attendance.js'));
 assert.ok(!requests.includes('/practice-calculator-simple.js'));
 assert.ok(!requests.includes('/practice-prescription-ui.js'));
 await goTab(p,'ward');
 await p.locator('.cl-ward-overview').waitFor();
 assert.equal(await p.locator('link[data-clinic-style="clinical"][media="not all"]').count(),0);
 assert.equal(await p.locator('link[data-clinic-style="attendance"][media="not all"]').count(),1);
 await goTab(p,'attendance');
 await p.locator('[data-clock-pane]').waitFor();
 assert.equal(await p.locator('link[data-clinic-style="attendance"][media="not all"]').count(),0);
 assert.equal(requests.filter(x=>x==='/clinical-workspace.css').length,1);
 assert.equal(requests.filter(x=>x==='/clinic-attendance.css').length,1);
});
for(const allowed of [true,false])test('direct ward restore '+(allowed?'starts reads and board files after verification and loads editors on demand':'does not fetch ward files without read permission'),async t=>{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(10000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 let finishStartup;
 const startup=new Promise(resolve=>finishStartup=resolve);
 let finishAnesthesia;
 const anesthesia=new Promise(resolve=>finishAnesthesia=resolve);
 t.after(async()=>{finishStartup();finishAnesthesia();await p.close();});
 const requests=[];
 p.on('request',r=>requests.push(new URL(r.url()).pathname));
 await p.route('**/*',async r=>{
  const target=new URL(r.request().url());
  if(target.origin!==url)return r.abort();
  if(target.pathname==='/practice-clinic.js')await startup;
  if(target.pathname==='/anesthesia-record.js')await anesthesia;
  return r.continue();
 });
 await p.addInitScript(allowed=>{
  sessionStorage.setItem('carestep_saas_session_v63','synthetic-ward-restore');
  sessionStorage.setItem('carestep_last_view_v902','practice');
  sessionStorage.setItem('carestep.navigation.route:'+JSON.stringify(['clinic','staff']),JSON.stringify({view:'practice',route:{practiceTab:'ward'}}));
  const fetch=window.fetch,reads=window.wardRestoreReads=[];
  window.fetch=async (input,options)=>{
   const target=new URL(input,location.href),path=target.pathname;
   if(!path.startsWith('/saas/'))return fetch(input,options);
   reads.push(path);
   if(path==='/saas/me'){
    await new Promise(resolve=>window.finishWardAuth=resolve);
    const me={clinic:{id:'clinic',name:'합성 병원',plan:'ENTERPRISE'},user:{id:'staff'},role:'staff',permissions:allowed?{mode:'all'}:{mode:'custom',keys:['clinical.scope','operations.read']}};
    return Response.json({me,session:{id:'test'}});
   }
   if(path==='/saas/practice/clinical/members')await new Promise(resolve=>{
   if(window.holdSurgeryRoster)window.finishSurgeryMembers=resolve;
   else window.finishWardMembers=resolve;
  });
   const item={id:'cc_first',kind:'admission',status:'active',revision:1,room_id:'room',patient:{name:'가상 입원 환자',sex:'male',neutered:'yes'},body:{species:'dog',weight:5,tasks:[],orders:[]}};
   const surgery={...item,id:'cc_surgery',kind:'surgery',created_at:'2026-12-20T01:00:00Z',patient:{name:'가상 마취 기록'},body:{...item.body,anesthesiaSheet:{date:'2026-12-20'}}};
   if(path.endsWith('/clinical/cases'))return Response.json({items:[target.searchParams.has('closed')?surgery:item],canManage:true});
   if(path.endsWith('/clinical/cases/cc_surgery')){
    await new Promise(resolve=>window.finishSurgeryDetail=resolve);
    return Response.json({item:{...surgery,revision:5},events:[],canRecord:true,canManage:true});
   }
   if(path.endsWith('/clinical/cases/cc_surgery/anesthesia')){
    const after=target.searchParams.get('after'),through=target.searchParams.get('through');
    (window.surgeryHistoryRequests||=[]).push([after,through]);
    await new Promise(resolve=>(window.finishSurgeryHistory||={})[after]=resolve);
    return Response.json({events:[],hasMore:after==='0',next:3});
   }
   if(path.endsWith('/clinical/rooms'))return Response.json({items:[{id:'room',kind:'dog',name:'가상 입원실',patientCase:item}]});
   if(path.endsWith('/clinical/cases/cc_first'))return Response.json({item,events:[],canRecord:true,canManage:true});
   return Response.json({ok:true,items:[],members:[],patients:[],runs:[]});
  };
 },allowed);
 await p.goto(url,{waitUntil:'commit'});
 await p.waitForFunction(()=>!!window.finishWardAuth);
 const wardFiles=()=>requests.filter(x=>/^\/(?:clinical-workspace|ward-fluid-care)\.(?:js|css)$/.test(x));
 assert.deepEqual(wardFiles(),[]);
 assert.equal(await p.locator('#appView').isVisible(),false);
 assert.deepEqual(await p.evaluate(()=>wardRestoreReads),['/saas/me']);
 await p.evaluate(()=>finishWardAuth());
 if(allowed){
  await p.waitForFunction(()=>document.querySelector('link[rel=preload][as=script][fetchpriority=high][href^="clinical-workspace.js?"]'));
  await p.waitForFunction(()=>document.querySelector('link[rel=preload][as=style][fetchpriority=high][href^="clinical-workspace.css?"]'));
  await p.waitForFunction(()=>document.querySelector('link[data-href^="clinical-workspace.css?"]')?.sheet);
  assert.ok(wardFiles().includes('/clinical-workspace.js'));
  assert.equal(await p.evaluate(()=>document.readyState),'loading');
  assert.equal(await p.locator('#appView').isVisible(),false);
  await p.waitForFunction(()=>!!window.ClinicalWorkspace?.mount);
  assert.equal(await p.locator('script[src^="clinical-workspace.js?"]').count(),1);
  assert.equal(await p.locator('.cl-ward-overview').count(),0);
  await p.waitForFunction(()=>wardRestoreReads.includes('/saas/practice/clinical/rooms'));
  assert.deepEqual(await p.evaluate(()=>wardRestoreReads.filter(path=>path.startsWith('/saas/practice/clinical/')).sort()),['/saas/practice/clinical/cases','/saas/practice/clinical/rooms']);
 }
 finishStartup();
 await p.locator('#appView').waitFor();
 if(allowed){
  await p.locator('.cl-ward-overview').waitFor();
  await p.waitForFunction(()=>!!window.finishWardMembers);
  assert.equal(wardFiles().filter(x=>x==='/clinical-workspace.js').length,1);
  assert.equal(wardFiles().filter(x=>x==='/clinical-workspace.css').length,1);
  const reads=await p.evaluate(()=>wardRestoreReads);
  assert.equal(reads.filter(path=>path.endsWith('/clinical/cases')).length,1);
  assert.equal(reads.filter(path=>path.endsWith('/clinical/rooms')).length,1);
  assert.match(await p.locator('.cl-ward-overview').innerText(),/가상 입원 환자.*중성화 수컷/s);
  for(const file of ['/anesthesia-record.js','/anesthesia-record.css','/clinical-efficiency.js','/ward-fluid-care.js'])assert.ok(!requests.includes(file),file);
  await p.locator('.cl-room.occupied').click();
  await p.locator('.cl-ward-patient').waitFor();
  assert.equal(await p.locator('[data-cl-action=ward-medication]').count(),0);
  await p.evaluate(()=>finishWardMembers());
  await p.locator('[data-cl-action=ward-medication]').waitFor();
  await p.waitForFunction(()=>!!window.ClinicalEfficiency?.create);
  assert.equal(requests.filter(path=>path==='/clinical-efficiency.js').length,1);
  assert.ok(!requests.includes('/ward-fluid-care.js'));
  await p.locator('[data-cl-action=ward-tab][data-id=fluids]').click();
  await p.locator('[data-wf-host]').waitFor();
  assert.equal(requests.filter(path=>path==='/ward-fluid-care.js').length,1);
  assert.ok(!requests.includes('/anesthesia-record.js'));
  await p.evaluate(()=>{window.holdSurgeryRoster=true;});
  await goTab(p,'surgery');
  await p.locator('[data-cl-case=cc_surgery]').waitFor();
  assert.ok(!requests.includes('/anesthesia-record.js'));
  await p.locator('[data-cl-case=cc_surgery]').click();
  await p.waitForFunction(()=>!!window.finishSurgeryDetail);
  assert.deepEqual(await p.evaluate(()=>window.surgeryHistoryRequests||[]),[]);
  await p.evaluate(()=>finishSurgeryDetail());
  await p.waitForFunction(()=>!!window.finishSurgeryHistory?.['0']);
  assert.deepEqual(await p.evaluate(()=>surgeryHistoryRequests),[['0','5']]);
  assert.equal(await p.evaluate(()=>!!window.AnesthesiaRecord),false);
  finishAnesthesia();
  await p.locator('[data-anesthesia-record]').waitFor();
  assert.equal(await p.locator('[data-ar-tube]').count(),0);
  await p.waitForFunction(()=>!!window.finishSurgeryMembers);
  await p.evaluate(()=>finishSurgeryMembers());
  await p.waitForFunction(()=>document.querySelector('[data-ar=sheet]')?.disabled===true);
  await p.evaluate(()=>finishSurgeryHistory['0']());
  await p.waitForFunction(()=>!!window.finishSurgeryHistory?.['3']);
  assert.equal(await p.locator('[data-ar=sheet]').isDisabled(),true);
  await p.evaluate(()=>finishSurgeryHistory['3']());
  await p.waitForFunction(()=>document.querySelector('[data-ar=sheet]')?.disabled===false);
  assert.equal(await p.locator('[data-ar-tube]').count(),1);
  assert.deepEqual(await p.evaluate(()=>surgeryHistoryRequests),[['0','5'],['3','5']]);
  assert.equal(requests.filter(path=>path==='/anesthesia-record.js').length,1);
 }else{
  assert.deepEqual(wardFiles(),[]);
  assert.equal(await p.locator('.cl-ward-overview').count(),0);
  assert.deepEqual(await p.evaluate(()=>wardRestoreReads.filter(path=>path.startsWith('/saas/practice/clinical/'))),[]);
 }
 assert.deepEqual(errors,[]);
});
test('ZIP is fetched on export, retries safely and leaves the current draft intact',async t=>{
 const {p,requests}=await fixture(t,390);
 assert.equal(await p.evaluate(()=>typeof window.JSZip),'undefined');
 assert.ok(!requests.includes('/jszip-3.10.1.min.js'));
 let failOnce=true;
 await p.route('**/jszip-3.10.1.min.js?*',route=>{
  if(failOnce){failOnce=false;return route.abort();}
  return route.continue();
 });
 await p.evaluate(()=>{document.getElementById('caseExtra').value='합성 작성 중 메모';});
 await p.evaluate(()=>exportPilotReport());
 assert.equal(requests.filter(url=>url==='/jszip-3.10.1.min.js').length,1);
 assert.equal(await p.locator('#caseExtra').inputValue(),'합성 작성 중 메모');
 assert.equal(await p.evaluate(()=>typeof window.JSZip),'undefined');
 const [download]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>Promise.all([exportPilotReport(),exportPilotReport()]))]);
 assert.match(download.suggestedFilename(),/CARESTEP_Pilot_Report\.zip$/);
 const Zip=require('../jszip-3.10.1.min.js');
 const archive=await Zip.loadAsync(fs.readFileSync(await download.path()));
 assert.ok(archive.file('00_PILOT_SUMMARY.txt'));
 assert.equal(requests.filter(url=>url==='/jszip-3.10.1.min.js').length,2);
 assert.equal(await p.locator('#caseExtra').inputValue(),'합성 작성 중 메모');
});
test('education and medication preview load only for their own views and preserve a draft',async t=>{
 const {p,requests}=await fixture(t,390);
 for(const file of ['/staff-training.js','/staff-training-clinic.js','/staff-training.css','/builder-flow-medication-preview.js','/builder-flow-medication-preview.css'])assert.ok(!requests.includes(file),file);
 let release;
 const loading=new Promise(resolve=>release=resolve);
 await p.route('**/staff-training.js?*',async route=>{await loading;await route.continue();});
 try{
  await p.evaluate(()=>go('training',{trainingSection:'sop'}));
  await p.locator('#training [data-clinic-view-loading]').waitFor();
  await p.evaluate(()=>go('dashboard'));
  release();
  await p.waitForFunction(()=>!!window.CarestepTraining);
  assert.equal(await p.evaluate(()=>carestepActiveView()),'dashboard');
  await p.evaluate(()=>go('training',{trainingSection:'sop'}));
  await p.waitForFunction(()=>CarestepTraining.section()==='sop');
  assert.equal(requests.filter(path=>path==='/staff-training.js').length,1);
  assert.ok(!requests.includes('/builder-flow-medication-preview.js'));
  await p.evaluate(()=>{
   document.getElementById('caseExtra').value='합성 작성 중 문장';
   const original=window.confirm;
   try{
    window.confirm=()=>false;
    const alternative=templates.find(t=>t.id!==currentTemplateId);
    if(!alternative||switchCaseTemplate(alternative.id)!==false)throw Error('미리보기 로딩 전에도 작성 내용 변경 확인이 필요합니다.');
   }finally{window.confirm=original;}
  });
  await p.evaluate(()=>{
   const field=document.getElementById('caseExtra');field.value='합성 작성 중 문장';field.dispatchEvent(new Event('input',{bubbles:true}));go('builder');
  });
  await p.locator('#builderFlowBar').waitFor();
  assert.equal(await p.locator('#caseExtra').inputValue(),'합성 작성 중 문장');
  assert.equal(requests.filter(path=>path==='/builder-flow-medication-preview.js').length,1);
 }finally{release();}
});
test('own clock is ready while the month is pending and annual leave tools load only for a grant',async t=>{
 const {p,requests}=await fixture(t,390);
 await p.evaluate(()=>{
  saasMe.clinic.plan='ENTERPRISE';
  const fallback=saasRequest;
  const members=[{id:'owner',name:'가상 직원',status:'active'}];
  saasRequest=async(path,options)=>{
   const url=new URL(path,location.origin);
   if(url.pathname!=='/saas/attendance')return fallback(path,options);
   const settings=url.searchParams.get('settings');
   if(settings==='allowance')return {accounts:[],unallocated:[],profiles:[],members,manager:true,userId:'owner',revision:0};
   const result={month:url.searchParams.get('month'),serverNow:new Date().toISOString(),items:[],plans:[],requests:[],stats:[],members,userId:'owner',manager:true,open:null,allowanceEnabled:true};
   if(settings==='clock')return result;
   const encoder=new TextEncoder();
   const stream=new ReadableStream({
    start(controller){
     const send=(type,data)=>controller.enqueue(encoder.encode(JSON.stringify({type,data})+'\n'));
     send('calendar',{...result,calendarOnly:true});
     window.finishAuditMonth=()=>{send('detail',result);controller.close();};
    }
   });
   return options.readResponse(new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}}));
  };
 });
 await goTab(p,'attendance');
 await p.waitForFunction(()=>window.finishAuditMonth&&document.querySelector('[data-clock]')?.disabled===false);
 await p.locator('[data-month-preview="fresh"] .att-calendar').waitFor();
 assert.equal(await p.locator('[data-month-preview] [data-day]').first().isDisabled(),true);
 assert.ok(!requests.includes('/clinic-staff-essentials.js'));
 await p.evaluate(()=>finishAuditMonth());
 await p.locator('.att-summary').waitFor();
 await p.locator('[data-allowance]').click();
 await p.locator('[data-allowance-new]').click();
 await p.getByText('연차 부여 예정과 산정 근거',{exact:true}).click();
 await p.locator('[name=estimateWorker]').selectOption('owner');
 assert.equal(requests.filter(x=>x==='/clinic-staff-essentials.js').length,1);
 assert.equal(await p.locator('[data-estimate-use]').isDisabled(),true);
});
test('first booking list shows a confirmed reservation before the facility list and retains a new draft',async t=>{
 const {p,requests}=await fixture(t,390);
 await p.evaluate(()=>{
  const fallback=saasRequest;
  saasRequest=(url,options)=>{
   if(url.endsWith('/support/resources'))return new Promise(resolve=>{window.releaseBookingCatalog=()=>resolve({items:[{id:'room',name:'가상 수술실',kind:'surgery',active:true}]});});
   if(url.includes('/support/bookings?')){
    const day=new URLSearchParams(url.split('?')[1]).get('from')?.slice(0,10)||new Date(Date.now()+32400000).toISOString().slice(0,10);
    return Promise.resolve({items:[{id:'booking',revision:1,status:'scheduled',startAt:day+'T10:00:00+09:00',endAt:day+'T11:00:00+09:00',body:{title:'가상 예약',patientName:'가상 환자',resourceIds:['room'],resources:[{id:'room',name:'가상 수술실'}]}}]});
   }
   return fallback(url,options);
  };
 });
 await goTab(p,'bookings');
 await p.locator('[data-booking=booking]').first().waitFor();
 assert.match(await p.locator('[data-sync-message]').innerText(),/시설·장비 목록을 확인 중/);
 assert.ok(!requests.includes('/surgery-consent-form.js'));
 await p.locator('[data-act=new]').click();
 await p.locator('[data-booking-form] [name=title]').fill('작성 중인 예약');
 await p.evaluate(()=>releaseBookingCatalog());
 await p.waitForFunction(()=>!document.querySelector('[data-sync-message]')?.textContent.includes('목록을 확인 중'));
 assert.equal(await p.locator('[data-booking-form] [name=title]').inputValue(),'작성 중인 예약');
 await p.locator('[data-resource-summary]').click();
 assert.ok(await p.locator('[data-booking-form]').getByRole('checkbox',{name:'가상 수술실',exact:true}).isVisible());
 assert.ok(await p.locator('[data-booking=booking]').first().isVisible());
});
for(const width of [390,1440])test('support modules load on demand and scaling stays in surgery through save and reload '+width,async t=>{
 const {p,requests}=await fixture(t,width);
 for(const file of ['clinic-support.js','surgery-ledger.js','clinic-purchases.js','surgery-consent-form.js','consent-pagination.js'])assert.ok(!requests.includes('/'+file));
 await p.evaluate(()=>{
  window.syntheticConsents=[];
  window.scalingExplanationReads=0;
  const source={id:'synthetic-source',variantId:'v1',kind:'other',disease:'치석·치은염·치주질환',title:'스케일링 시술 전 설명',procedure:'스케일링',species:'both',status:'published',sourceCurrent:true};
  const original=saasRequest;saasRequest=async(path,opt={})=>{
   if(path==='/saas/practice/consent-explanations?view=catalog')return {items:[source]};
   if(path==='/saas/practice/consent-explanations/synthetic-source'){scalingExplanationReads++;return {document:{...source,revision:2,reviewedBy:'합성 검토자',variants:[{id:'v1',kind:'other',title:source.title,procedure:source.procedure,fields:{diagnosis:{text:'합성 치주 소견'},necessity:{text:'합성 시술 필요성'},method:{text:'합성 스케일링 시술 설명'},risks:{text:'합성 시술 위험'},precautions:{text:'합성 시술 후 관리'}},patientChecks:['실제 시술 범위']}]}};}
   if(path.endsWith('/consents/preferences'))return {doctors:[],templates:[],revision:1,canManage:true};
   if(path.includes('/support/consents')){
    if(opt.method==='POST'){const body=JSON.parse(opt.body).body,document={id:'synthetic-draft',status:'draft',revision:1,body};syntheticConsents=[document];return {document};}
    if(path.includes('/consents?'))return {items:syntheticConsents.map(x=>({...x,patientName:x.body.patientName,title:x.body.title})),next:''};
    return {document:structuredClone(syntheticConsents[0])};
   }
   return original(path,opt);
  };
 });
 await goTab(p,'consents');await p.locator('[data-act=new]').click();
 await p.locator('[name=patientName]').fill('합성 환자');await p.locator('[name=species]').fill('개');
 await p.evaluate(()=>{for(const [key,value] of [['risks','직접 작성한 환자별 주의사항'],['cost','보존할 비용']]){const e=document.querySelector('[name='+key+']');e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}});
 const anesthesia=await p.locator('[name=generalAnesthesia]').isChecked();
 const originalMethod=await p.locator('[name=method]').inputValue();
 if(await p.locator('[data-surgery-loader] > button').getAttribute('aria-expanded')!=='true')await p.locator('[data-surgery-loader] > button').click();await p.locator('[data-consent-auto-query]').fill('스케일링');await p.locator('[data-act=auto-consent-fill]').click();await p.locator('[data-consent-auto-choice]').first().click();
 const preview=p.locator('[data-consent-kind-preview] .su-source-preview');
 await preview.getByRole('heading',{name:/스케일링.*미리보기/}).waitFor();
 assert.equal(await p.locator('[data-consent-dialog][open]').count(),0);
 assert.equal(await p.locator('[name=kind]').inputValue(),'surgery');
 await preview.getByRole('button',{name:'현재 동의서에 설명 불러오기',exact:true}).click();

 const comparison=p.locator('[data-consent-replacement]');
 const apply=comparison.getByRole('button',{name:'선택 항목 적용',exact:true});
 await apply.waitFor();
 assert.equal(await p.locator('[name=method]').inputValue(),originalMethod);
 const risk=comparison.locator('[data-replace-field=risks]');
 await risk.waitFor();
 assert.equal(await risk.isChecked(),false);
 assert.equal(await comparison.locator('.su-replace-row:has([data-replace-field=risks]) [data-replace-current]').innerText(),'직접 작성한 환자별 주의사항');

 const defaults=await comparison.locator('[data-replace-field]:checked').all();
 for(const field of defaults.reverse())await field.uncheck();
 assert.equal(await apply.isDisabled(),true);
 const readsBeforeApply=await p.evaluate(()=>scalingExplanationReads);
 await comparison.locator('[data-replace-field=method]').check();
 await apply.click();
 await p.locator('[data-consent-auto-status]').filter({hasText:'1개 항목 적용'}).waitFor();
 assert.ok(await p.evaluate(before=>scalingExplanationReads>before,readsBeforeApply));
 assert.equal(await p.evaluate(()=>syntheticConsents.length),0);
 assert.equal(await p.locator('[name=risks]').inputValue(),'직접 작성한 환자별 주의사항');assert.equal(await p.locator('[name=cost]').inputValue(),'보존할 비용');assert.equal(await p.locator('[name=generalAnesthesia]').isChecked(),anesthesia);
 assert.match(await p.locator('[name=method]').inputValue(),/합성 스케일링 시술 설명/);
 await p.locator('[data-act=save-consent-draft]').click();await p.waitForFunction(()=>syntheticConsents.length===1);
 await p.locator('[data-act=back]').click();await p.locator('[data-consent=synthetic-draft]').click();assert.equal(await p.locator('[name=kind]').inputValue(),'surgery');assert.equal(await p.locator('[name=risks]').inputValue(),'직접 작성한 환자별 주의사항');assert.match(await p.locator('[name=method]').inputValue(),/합성 스케일링/);
 // A slow common-content refresh must not replace this editor or its current values.
 await p.evaluate(async()=>{const old=saasRequest;saasRequest=async(path,opt)=>path==='/saas/content/published'?{documents:[],syncToken:'synthetic'}:old(path,opt);saasHasFeature=()=>true;await saasLoadCentralContent(true);});
 assert.equal(await p.locator('[name=cost]').inputValue(),'보존할 비용');
 await p.locator('[data-act=back]').click();await goTab(p,'ledger');await p.waitForFunction(()=>window.SurgeryLedger&&document.querySelector('[data-body]')?.textContent.includes('수술'));await goTab(p,'purchases');await p.waitForFunction(()=>window.ClinicPurchases);await goTab(p,'consents');await p.locator('[data-act=new]').waitFor();assert.equal(requests.filter(x=>x==='/clinic-support.js').length,1);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});
for(const width of [390,1440])test('healthcheck integrated menu, lazy loading and retained draft '+width,async t=>{
 const {p,requests}=await fixture(t,width);await goTab(p,'healthcheck');await p.locator('[data-action=new]').waitFor();
 await p.locator('[data-action=new]').click();await p.locator('[data-start-mode=quick]').click();await p.locator('[data-start-field=name]').fill('가상 검진 환자');
 await goTab(p,'dental');await p.locator('[data-dn=new]').waitFor();await goTab(p,'healthcheck');
 assert.equal(await p.locator('[data-start-field=name]').inputValue(),'가상 검진 환자');
 assert.equal(requests.filter(x=>x==='/healthcheck-record.js').length,1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await p.screenshot({path:path.join(root,'../healthcheck-integrated-'+width+'.png'),fullPage:true});
});
for(const width of [390,1440])test('initial load omits optional modules, first record loads once '+width,async t=>{
 const {p,requests}=await fixture(t,width);assert.equal(requests.some(x=>/\/(dental-record|chronic-record|practice-emergency)\.js/.test(x)),false);
 await goTab(p,'dental');await p.locator('[data-dn=new]').waitFor();assert.equal(requests.filter(x=>x==='/dental-record.js').length,1);assert.equal(requests.includes('/chronic-record.js'),false);
 await goTab(p,'neuro');await p.locator('[data-nr=new]').waitFor();await goTab(p,'dental');await p.locator('[data-dn=new]').waitFor();assert.equal(requests.filter(x=>x==='/dental-record.js').length,1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(process.env.REVIEW_SHOTS)await p.screenshot({path:path.join(process.env.REVIEW_SHOTS,'clinic-lazy-'+width+'.png')});
});
test('late module response cannot replace a newer record tab',async t=>{
 const {p}=await fixture(t);let release;const gate=new Promise(r=>release=r);await p.route('**/dental-record.js?*',async r=>{await gate;await r.continue();});
 await goTab(p,'dental');await p.locator('[data-notice]').filter({hasText:'화면을 불러오는 중'}).waitFor();await goTab(p,'neuro');await p.locator('[data-nr=new]').waitFor();release();await p.waitForFunction(()=>!!window.DentalRecord);
 assert.equal(await p.evaluate(()=>CarestepPractice.route()),'neuro');assert.equal(await p.locator('[data-nr=new]').count(),1);assert.equal(await p.locator('[data-dn=new]').count(),0);
});
test('failed optional file is retryable without duplicate handlers',async t=>{
 const {p,requests}=await fixture(t);let fail=true;await p.route('**/dental-record.js?*',r=>fail?r.abort():r.continue());
 await goTab(p,'dental');await p.locator('[data-notice] button').waitFor();fail=false;await p.locator('[data-notice] button').click();await p.locator('[data-dn=new]').waitFor();assert.equal(requests.filter(x=>x==='/dental-record.js').length,2);assert.equal(await p.locator('[data-dn=new]').count(),1);
});
test('identity removal during loading does not restore the prior workspace',async t=>{
 const {p}=await fixture(t);let release;const gate=new Promise(r=>release=r);await p.route('**/dental-record.js?*',async r=>{await gate;await r.continue();});await goTab(p,'dental');await p.locator('[data-notice]').filter({hasText:'화면을 불러오는 중'}).waitFor();await p.evaluate(()=>{saasMe=null;saasToken='';CarestepPractice.clear();});release();await p.waitForFunction(()=>!!window.DentalRecord);assert.equal(await p.locator('[data-dn=new]').count(),0);
});
test('calculator opens the prescription workspace first and retains inputs across specialist tools',async t=>{
 const {p,requests}=await fixture(t,390);await goTab(p,'calc');await p.locator('[data-rx-text]').waitFor();
 const specialist=['practice-emergency.js','practice-anesthesia-cri.js','practice-cardiac.js'];
 assert.ok(!specialist.some(file=>requests.includes('/'+file)));
 await p.locator('[data-common-weight]').fill('4.5');
 await p.locator('[data-rx-text]').fill('가상 약물 입력 유지');
 const menu=p.locator('[data-calc-jump]');
 for(const [i,kind] of ['emergency','anesthesia','cardiac'].entries()){
  await menu.selectOption(kind);
  await p.locator('[data-kind-panel="'+kind+'"]').waitFor();
  assert.equal(requests.filter(x=>x==='/'+specialist[i]).length,1);
  assert.ok(!specialist.slice(i+1).some(file=>requests.includes('/'+file)));
  assert.equal(await p.locator('[data-common-weight]').inputValue(),'4.5');
 }
 await menu.selectOption('batch');
 await p.locator('[data-rx-text]').waitFor();
 assert.equal(await p.locator('[data-rx-text]').inputValue(),'가상 약물 입력 유지');
 await menu.selectOption('emergency');
 await p.locator('[data-kind-panel=emergency]').waitFor();
 assert.equal(requests.filter(x=>x==='/practice-emergency.js').length,1);
});

test('calculator keeps the draft across menus only for the same account, patient and permissions',async t=>{
 const {p,requests}=await fixture(t,390);
 const selectPatient=id=>p.evaluate(id=>{window.crmMaterialContext=()=>({patientId:id,patient:{name:'가상 환자',species:'dog'},guardian:{name:'가상 보호자'}});},id);
 assert.ok(!requests.includes('/practice-calculator-simple.js'));
 const weight=p.locator('[data-common-weight]');
 const open=async()=>{await goTab(p,'calc');await weight.waitFor();};
 await selectPatient('patient-1');
 await open();
 assert.ok(requests.includes('/practice-calculator-simple.js'));
 await weight.fill('4.5');
 await goTab(p,'ops');
 await open();
 assert.equal(await weight.inputValue(),'4.5');

 await goTab(p,'ops');
 await selectPatient('patient-2');
 await open();
 assert.equal(await weight.inputValue(),'');
 await weight.fill('7.2');
 await goTab(p,'ops');
 await p.evaluate(()=>{saasMe.user.id='second-owner';CarestepPractice.sync();});
 await open();
 assert.equal(await weight.inputValue(),'');
 await weight.fill('6.3');
 await goTab(p,'ops');
 await p.evaluate(()=>{saasMe.role='staff';saasMe.permissions={mode:'custom',keys:['operations.read']};CarestepPractice.sync();});
 assert.equal(await p.evaluate(()=>saasPermission('clinical.calculate')),false);
 assert.equal(await weight.count(),0);
 await p.evaluate(()=>{saasMe.role='owner';delete saasMe.permissions;CarestepPractice.sync();});
 await open();
 assert.equal(await weight.inputValue(),'');
});

test('chronic choices module loads in dependency order and survives navigation reuse',async t=>{const {p,requests}=await fixture(t);await goTab(p,'chronic');await p.locator('[data-act=new]').waitFor();assert.equal(await p.evaluate(()=>typeof ChronicChoices.setup),'function');assert.equal(requests.filter(x=>x==='/chronic-choices.js').length,1);assert.ok(requests.indexOf('/chronic-choices.js')<requests.indexOf('/chronic-record.js'));await goTab(p,'neuro');await p.locator('[data-nr=new]').waitFor();await goTab(p,'chronic');await p.locator('[data-act=new]').waitFor();assert.equal(requests.filter(x=>x==='/chronic-choices.js').length,1);});

test('healthcheck refresh loads the current versioned script and stylesheet again',async t=>{
 const {p}=await fixture(t),seen=[];p.on('request',r=>{if(/healthcheck-record\.(js|css)/.test(r.url()))seen.push(new URL(r.url()).pathname+new URL(r.url()).search);});
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),manifest=JSON.parse(html.match(/<script id="clinic-module-manifest"[^>]*>([^<]+)<\/script>/)[1]);
 const script='/'+manifest.healthcheck[0],style='/'+html.match(/href="(healthcheck-record\.css\?[^"]+)"/)[1];
 await goTab(p,'healthcheck');await p.locator('[data-action=new]').waitFor();assert.ok(seen.includes(script));
 await p.reload();await p.evaluate(()=>{saasMode='auth';saasToken='synthetic';saasSessionMeta={id:'local'};saasMe={role:'owner',clinic:{id:'local'},user:{id:'owner'}};saasRequest=async()=>({ok:true,items:[],members:[],courses:[],runs:[],templates:[],patients:[],canManage:true,canRecord:true,userId:'owner',manager:true,next:null});showApp({deferFullRender:true});});
 await goTab(p,'healthcheck');await p.locator('[data-action=new]').waitFor();assert.equal(seen.filter(x=>x===script).length,2);assert.ok(seen.includes(style));assert.equal(await p.evaluate(()=>typeof HealthcheckRecord.nextWorkStep),'function');
});
test('catalogue preloading does not block patient entry and first search reuses the completed request',async t=>{const {p}=await fixture(t,390);await p.evaluate(()=>{window.catalogueReads=0;const original=saasRequest;saasRequest=(path,opt)=>{if(path.endsWith('/consents/preferences'))return Promise.resolve({doctors:[],templates:[],revision:1,canManage:true});if(path==='/saas/practice/consent-explanations?view=catalog'){catalogueReads++;return new Promise(resolve=>window.finishCatalogue=()=>resolve({items:[]}));}return original(path,opt);};});await goTab(p,'consents');await p.locator('[data-act=new]').waitFor();await p.waitForFunction(()=>document.querySelector('.su')&&!document.querySelector('.su').hasAttribute('aria-busy'));await p.locator('[data-act=new]').click();await p.locator('[name=patientName]').fill('합성 입력 유지');assert.equal(await p.evaluate(()=>catalogueReads),1);await p.evaluate(()=>finishCatalogue());await p.locator('[data-consent-auto-query]').fill('스케일링');await p.locator('[data-act=auto-consent-fill]').click();await p.waitForFunction(()=>!document.querySelector('.su').hasAttribute('aria-busy'));assert.equal(await p.evaluate(()=>catalogueReads),1);assert.equal(await p.locator('[name=patientName]').inputValue(),'합성 입력 유지');});

test('attendance opens through actual clinic navigation for staff without clinical rights',async t=>{
 const {p,requests}=await fixture(t,390);
 await p.evaluate(()=>{
  saasMe={role:'staff',permissions:{mode:'custom',keys:[]},clinic:{id:'local',plan:'PRO'},user:{id:'staff'}};
  saasRequest=async path=>({ok:true,month:new URL(path,location.origin).searchParams.get('month'),serverNow:new Date().toISOString(),items:[],plans:[],requests:[],stats:[],members:[{id:'staff',name:'시험 직원',status:'active'}],userId:'staff',manager:false,open:null});
  applySaasPermissions();
 });
 await p.locator('[data-nav-group="operations"] summary').click().catch(()=>{});
 await goTab(p,'attendance');
 await p.locator('.att-calendar').waitFor();
 await p.waitForFunction(()=>!document.querySelector('[data-clock]').disabled);
 assert.equal(requests.filter(x=>x==='/clinic-attendance.js').length,1);
 assert.equal(await p.locator('[data-plan]').count(),0);
 assert.equal(await p.evaluate(()=>ClinicNavigation.practiceAllowed('attendance')),true);
 await p.evaluate(()=>{saasMode='demo';saasMe=null;ClinicNavigation.permissions();});
 assert.equal(await p.evaluate(()=>ClinicNavigation.practiceAllowed('attendance')),false);
});

test('opening CARESTEP NOTE loads its code once and leaves the payroll parser unloaded',async t=>{
 const {p,requests}=await fixture(t,390);
 assert.ok(!requests.some(name=>name==='/clinic-pro-workflows.js'||name==='/clinic-pro-payroll.js'));
 await p.evaluate(()=>{
  saasMe.clinic.plan='PRO';
  const request=saasRequest;
  saasRequest=(path,options)=>path==='/saas/clinic-pro/access'?Promise.resolve({visitdraft:true,payroll:true}):request(path,options);
  applySaasPermissions();
 });
 await p.evaluate(()=>go('practice',{practiceTab:'visitdraft'}));
 await p.waitForFunction(()=>window.ClinicProWorkflows?.mount&&document.querySelector('#practiceRoot .cpro'));
 assert.equal(requests.filter(name=>name==='/clinic-pro-workflows.js').length,1);
 assert.equal(requests.filter(name=>name==='/clinic-note-dictation.js').length,1);
 assert.ok(!requests.includes('/clinic-pro-payroll.js'));
});

test('today shows inpatients before rooms load and keeps keyboard focus as room names arrive',async t=>{
 const {p}=await fixture(t,390);
 await p.evaluate(()=>{
  const request=saasRequest;
  const rooms=new Promise(resolve=>{window.releaseWardRooms=resolve;});
  saasRequest=(path,options)=>{
   if(path==='/saas/practice/clinical/rooms')return rooms;
   if(path==='/saas/practice/clinical/cases')return Promise.resolve({items:[
    {id:'ward-example',kind:'admission',status:'active',room_id:'ward-1',body:{species:'dog'},patient:{name:'가상 입원 환자'}},
    {id:'unassigned-example',kind:'admission',status:'active',room_id:null,body:{species:'cat'},patient:{name:'가상 미배정 환자'}}
   ]});
   return request(path,options);
  };
  go('dashboard');
 });
 const patient=p.getByRole('button',{name:/가상 입원 환자/});
 await patient.waitFor();
 assert.match(await p.locator('#wardTodayRoot [role=status]').innerText(),/입원 중 2마리.*방 미지정 1마리/);
 await patient.focus();
 await p.evaluate(()=>releaseWardRooms({items:[{id:'ward-1',name:'가상 입원실 A'}]}));
 await patient.getByText('개 · 가상 입원실 A',{exact:true}).waitFor();
 assert.equal(await patient.evaluate(el=>el===document.activeElement),true);
});

test('today retains its checklist and ignores an older response that arrives after a newer one',async t=>{
 const {p}=await fixture(t,390);
 await p.evaluate(()=>{
  const request=saasRequest;
  window.checklistRequests=[];
  window.fakeChecklist=name=>({runs:[{id:name,work_date:'2026-12-18',status:'open',body:{title:name}}]});
  saasRequest=(path,options)=>path==='/saas/operations/'?new Promise((resolve,reject)=>checklistRequests.push({resolve,reject})):request(path,options);
  go('dashboard');
 });
 await p.waitForFunction(()=>checklistRequests.length===1);
 await p.evaluate(()=>checklistRequests[0].resolve(fakeChecklist('현재 가상 업무')));
 const checklist=p.locator('#practiceTodayRoot');
 await checklist.getByText('현재 가상 업무',{exact:true}).waitFor();
 await p.evaluate(()=>{go('library');go('dashboard');go('library');go('dashboard');});
 await p.waitForFunction(()=>checklistRequests.length===2);
 assert.equal(await checklist.getByText('현재 가상 업무',{exact:true}).count(),1);
 await p.locator('#refreshWorkFirst').evaluate(button=>button.click());
 await p.waitForFunction(()=>checklistRequests.length===3);
 await p.evaluate(()=>checklistRequests[2].resolve(fakeChecklist('최신 가상 업무')));
 await checklist.getByText('최신 가상 업무',{exact:true}).waitFor();
 await p.evaluate(async()=>{checklistRequests[1].resolve(fakeChecklist('늦게 도착한 가상 업무'));await new Promise(r=>setTimeout(r,50));});
 assert.equal(await checklist.getByText('최신 가상 업무',{exact:true}).count(),1);
 assert.equal(await checklist.getByText('늦게 도착한 가상 업무',{exact:true}).count(),0);
 await p.locator('#refreshWorkFirst').evaluate(button=>button.click());
 await p.waitForFunction(()=>checklistRequests.length===4);
 await p.evaluate(()=>checklistRequests[3].reject(Object.assign(Error('가상 권한 거부'),{status:403})));
 await checklist.getByText('업무 체크리스트를 불러오지 못했습니다.',{exact:false}).waitFor();
 assert.equal(await checklist.getByText('최신 가상 업무',{exact:true}).count(),0);
});

for(const [tab,path] of [['consents','/saas/practice/support/consents?'],['visitdraft','/saas/clinic-pro/access']]){
 test(tab+' allows navigation and ignores the old read after returning',async t=>{
  const {p}=await fixture(t,390);
  await p.evaluate(path=>{
   const request=saasRequest;saasMe.clinic.plan='PRO';
   window.screenReads=[];
   saasRequest=(route,options)=>route.startsWith(path)?new Promise(resolve=>screenReads.push({resolve,signal:options?.signal})):request(route,options);
   applySaasPermissions();
  },path);
  await goTab(p,tab);
  await p.waitForFunction(()=>screenReads.length===1);
  assert.equal(await p.evaluate(()=>go('patients')),true);
  await p.waitForFunction(()=>carestepActiveView()==='patients');
  assert.equal(await p.evaluate(()=>screenReads[0].signal?.aborted),true);
  await goTab(p,tab);
  await p.waitForFunction(()=>screenReads.length===2);
  await p.evaluate(tab=>{
   const current={items:[{id:'new',title:'가상 최신 동의서',patientName:'가상 환자',status:'draft',updatedAt:'2026-12-18T00:00:00Z'}],notes:true,next:null};
   screenReads[1].resolve(current);
   screenReads[0].resolve({notes:false,items:[{id:'old',title:'가상 이전 동의서'}],next:null});
  },tab);
  if(tab==='consents'){
   await p.getByText('가상 최신 동의서',{exact:false}).waitFor();
   assert.equal(await p.getByText('가상 이전 동의서',{exact:false}).count(),0);
  }else await p.locator('[data-pro-action=search]').waitFor();
 });
}

for(const [tab,endpoint] of [['bookings','/saas/practice/support/bookings?'],['ledger','/saas/practice/support/ledger?']]){
 test(tab+' cancels a slow list read on navigation without applying its late response',async t=>{
  const {p}=await fixture(t,390);
  await p.evaluate(({tab,endpoint})=>{
   const fallback=saasRequest;
   window.listReads=[];
   let resourceRead=0;
   saasRequest=(path,options)=>{
    if(path.startsWith(endpoint))return new Promise(resolve=>listReads.push({resolve,signal:options?.signal}));
    if(tab==='bookings'&&path==='/saas/practice/support/resources'){
     const current=++resourceRead===2;
     return Promise.resolve({items:[{id:'room',kind:'surgery',name:current?'가상 최신 시설':'가상 이전 시설',active:true}]});
    }
    return fallback(path,options);
   };
  },{tab,endpoint});
  await goTab(p,tab);
  await p.waitForFunction(()=>listReads.length===1);
  assert.equal(await p.evaluate(()=>go('dashboard')),true);
  assert.equal(await p.evaluate(()=>listReads[0].signal.aborted),true);
  await goTab(p,tab);
  await p.waitForFunction(()=>listReads.length===2);
  await p.evaluate(tab=>{
   const row=patientName=>({id:patientName,status:'active',body:{record:{patientName,date:'2026-12-18',procedure:'가상 수술'}}});
   window.releasePreviousList=()=>listReads[0].resolve({items:tab==='ledger'?[row('가상 이전 수술 기록')]:[],next:null,counts:{}});
   listReads[1].resolve({items:tab==='ledger'?[row('가상 최신 수술 기록')]:[],next:null,counts:{}});
  },tab);
  await p.getByText(tab==='ledger'?'가상 최신 수술 기록':'가상 최신 시설',{exact:true}).first().waitFor({state:'attached'});
  await p.evaluate(async()=>{releasePreviousList();await new Promise(resolve=>setTimeout(resolve,0));});
  assert.equal(await p.getByText(tab==='ledger'?'가상 이전 수술 기록':'가상 이전 시설',{exact:true}).count(),0);
 });
}

test('CARESTEP NOTE keeps an autosave that finishes before an older return read',async t=>{
 const {p}=await fixture(t,390);
 await p.evaluate(()=>{
  const fallback=saasRequest;
  const patient={id:'note-test',name:'가상 노트 환자',species:'cat'};
  window.crmMaterialContext=()=>({patientId:patient.id,patient,guardian:{name:'가상 보호자'}});
  saasMe.clinic.plan='PRO';
  let draft={notes:{freeText:'저장돼 있던 가상 내용'},revision:1}, reads=0;
  const workspace=()=>({patient,draft:structuredClone(draft),intakes:[],history:{items:[],next:null}});
  saasRequest=async(path,options={})=>{
   if(path==='/saas/clinic-pro/access')return {notes:true};
   if(path==='/saas/clinic-pro/notes/workspace'&&options.method==='PUT'){
    const {notes}=JSON.parse(options.body);
    await new Promise(resolve=>{window.finishNoteSave=resolve;});
    draft={notes,revision:2,updatedAt:'2026-12-18T00:00:00Z'};
    return {revision:draft.revision,updatedAt:draft.updatedAt};
   }
   if(path.startsWith('/saas/clinic-pro/notes/workspace?')){
    const response=workspace();
    if(++reads===2)await new Promise(resolve=>{window.finishOldNoteRead=resolve;});
    return response;
   }
   return fallback(path,options);
  };
  applySaasPermissions();
 });
 await goTab(p,'visitdraft');
 const note=p.locator('[data-pro=note-freeText]');
 await note.fill('메뉴 이동 전에 수정한 가상 내용');
 assert.equal(await p.evaluate(()=>go('dashboard')),true);
 await p.waitForFunction(()=>!!window.finishNoteSave);
 await goTab(p,'visitdraft');
 await p.waitForFunction(()=>!!window.finishOldNoteRead);
 await p.evaluate(()=>finishNoteSave());
 await p.getByText('임시저장 완료',{exact:false}).first().waitFor();
 await p.evaluate(()=>finishOldNoteRead());
 await p.waitForFunction(()=>!document.querySelector('[data-pro-work]')?.disabled);
 assert.equal(await note.inputValue(),'메뉴 이동 전에 수정한 가상 내용');
});

test('follow-up ignores the former patient’s status and safety reads and keeps the open mode',async t=>{
 const {p}=await fixture(t,390);
 await p.evaluate(()=>{
  saasMe.clinic.plan='PRO';applySaasPermissions();
  const fallback=saasRequest;
  window.testCase='old-case';
  window.crmCurrentPatient=()=>({patientId:testCase});
  followupCaseNonce=testCase;
  window.followupTestReads=[];
  saasRequest=(path,options)=>{
   if(/^\/saas\/followup\/cases\/(old|new)-case(?:\/safety)?$/.test(path)){
    return new Promise(resolve=>followupTestReads.push({path,resolve}));
   }
   return fallback(path,options);
  };
  go('followup');
 });
 const summary=p.locator('#followupServerState');
 await p.waitForFunction(()=>followupTestReads.length===1);
 await p.evaluate(()=>followupTestReads[0].resolve({case:{caseKey:'old-case',patientId:'old-case',internalTasks:[{}]}}));
 await p.waitForFunction(()=>followupTestReads.some(read=>read.path.endsWith('old-case/safety')));
 await p.evaluate(()=>{
  void loadServerFollowupState();
  setFollowupGuideMode('operation');
  go('dashboard');
  window.testCase='new-case';followupCaseNonce=testCase;
  go('followup');
 });
 await p.waitForFunction(()=>followupTestReads.some(read=>read.path.endsWith('/new-case')));
 assert.doesNotMatch(await summary.textContent(),/병원 업무 1건/);
 assert.equal(await p.evaluate(()=>followupGuideMode),'operation');
 await p.evaluate(()=>followupTestReads.find(read=>read.path.endsWith('/new-case')).resolve({case:{caseKey:'new-case',patientId:'new-case',internalTasks:[{},{}]}}));
 await p.waitForFunction(()=>followupTestReads.some(read=>read.path.endsWith('new-case/safety')));
 await p.evaluate(async()=>{
  followupTestReads.find(read=>read.path.endsWith('new-case/safety')).resolve({assignment:{assigneeUserId:'new'}});
  for(const read of followupTestReads.filter(value=>value.path.endsWith('/old-case')))read.resolve({case:{caseKey:'old-case',patientId:'old-case',internalTasks:[{}]}});
  followupTestReads.find(read=>read.path.endsWith('old-case/safety')).resolve({assignment:{assigneeUserId:'old'}});
  await new Promise(resolve=>setTimeout(resolve,0));
 });
 assert.match(await summary.textContent(),/병원 업무 2건/);
 assert.equal(await p.evaluate(()=>followupSafetyState.assignment.assigneeUserId),'new');
});

test('the demo file is skipped until the guest opens the demo',async t=>{
 const {p,requests}=await fixture(t,390);
 for(const asset of ['clinic-demo.js','clinic-demo.css'])assert.ok(!requests.includes('/'+asset),asset);
 await p.evaluate(()=>saasCancelRestoreAndLogin());
 await p.locator('#enterDemo').click();
 await p.locator('body.clinic-demo-active').waitFor();
 for(const asset of ['clinic-demo.js','clinic-demo.css'])assert.equal(requests.filter(x=>x==='/'+asset).length,1,asset);
});

test('record guidance loads on first editor and can be retried without losing the active draft',async t=>{
 const {p,requests}=await fixture(t,390);
 let fail=true;
 await p.route('**/record-flow-guidance.js?*',r=>fail?r.abort():r.continue());
 await goTab(p,'healthcheck');
 await p.locator('[data-action=new]').waitFor();
 for(const asset of ['record-flow-guidance.js','record-flow-guidance.css'])assert.ok(!requests.includes('/'+asset),asset);
 await p.locator('[data-action=new]').click();
 await p.getByRole('button',{name:'작성 안내 다시 시도'}).waitFor();
 await p.locator('[data-start-mode=quick]').click();
 const name=p.locator('[data-start-field=name]');
 await name.fill('가상 검진 환자');
 fail=false;
 await p.getByRole('button',{name:'작성 안내 다시 시도'}).click();
 await p.waitForFunction(()=>!!window.RecordFlowGuidance);
 await p.getByRole('button',{name:'작성 안내 다시 시도'}).waitFor({state:'hidden'});
 assert.equal(await name.inputValue(),'가상 검진 환자');
 assert.equal(requests.filter(x=>x==='/record-flow-guidance.js').length,2);
 assert.equal(requests.filter(x=>x==='/record-flow-guidance.css').length,1);
});
test('protocol details load on selection and a late file does not open a departed screen',async t=>{
 const {p,requests}=await fixture(t,390);
 await p.evaluate(()=>{
  const fallback=saasRequest;
  const document={id:'local-protocol',title:'가상 병원 프로토콜',species:'dog',status:'published',revision:1,body:{title:'가상 병원 프로토콜',species:'dog',summary:'검증 전용',steps:[{id:'s',stage:'assessment',title:'가상 단계',detail:'검증 전용'}],sources:[]}};
  saasRequest=(path,options)=>path.endsWith('/clinical/protocols')?Promise.resolve({items:[document]}):fallback(path,options);
 });
 let release;
 const gate=new Promise(resolve=>release=resolve);
 await p.route('**/clinical-knowledge.js?*',async route=>{await gate;await route.continue();});
 await goTab(p,'protocols');
 await p.locator('[data-protocol-source=hospital]').click();
 const card=p.locator('[data-cl-action=hospital-protocol]').first();
 await card.waitFor();
 for(const asset of ['clinical-knowledge.js','clinical-knowledge.css'])assert.ok(!requests.includes('/'+asset),asset);
 await card.click();
 await p.locator('[data-cl-action=hospital-protocol][aria-busy=true]').waitFor();
 try{await goTab(p,'dental');await p.locator('[data-dn=new]').waitFor();}
 finally{release();}
 await p.waitForFunction(()=>!!window.ClinicalKnowledge);
 assert.equal(await p.locator('.ck-protocol-reader').count(),0);
 await goTab(p,'protocols');
 await p.locator('[data-protocol-source=hospital]').click();
 await card.click();
 await p.locator('.ck-protocol-reader').waitFor();
 await p.locator('[data-ck-close]').click();
 assert.equal(await card.evaluate(e=>e===document.activeElement),true);
 for(const asset of ['clinical-knowledge.js','clinical-knowledge.css'])assert.equal(requests.filter(x=>x==='/'+asset).length,1,asset);
});
