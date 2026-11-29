const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let browser,server,origin;
before(async()=>{server=http.createServer((req,res)=>{const n=new URL(req.url,'http://local').pathname.slice(1);if(!/^[-\w.]+\.(html|js|css|woff2|png)$/.test(n)||!fs.existsSync(path.join(root,n))){res.writeHead(404);return res.end();}res.setHeader('Content-Type',n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(path.join(root,n)));});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
async function open(t,kind='hq',width=1440){const ctx=await browser.newContext({viewport:{width,height:900}});await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));t.after(async()=>{await ctx.close();assert.deepEqual(errors,[]);});await p.goto(origin+'/'+kind+'.html');return p;}
async function pdfFixture(p,{paginate=false}={}){await p.evaluate(({paginate})=>{
  hospital.name='가상 병원';readCaseInfoFromForm=()=>{};if(!paginate)paginateGuardianDocument=()=>{};
  window.syntheticPatient={patientId:'synthetic-a',guardianId:'synthetic-owner'};window.crmCurrentPatient=()=>syntheticPatient;
  window.pdfCaptured=[];window.pdfSaved=[];window.pdfCounted=0;window.captureGate=false;window.seedGate=false;
  setGeneratedCount=()=>pdfCounted++;renderHospitalMeta=()=>{};
  CarestepOutputLibraries.ensure=()=>new Promise(r=>window.releaseLibrary=r);
  $('pdfDocument').innerHTML='<section class="pdf-page">가상 A 첫 장</section><section class="pdf-page">가상 A 둘째 장</section>';
  window.html2pdf=()=>{let node,pages=1;const w={set:()=>w,from:n=>(node=n,w),toPdf:()=>w,toCanvas:()=>w,get:async kind=>{
    if(kind==='pdf'){if(seedGate)await new Promise(r=>window.releaseSeed=r);return {internal:{pageSize:{getWidth:()=>595,getHeight:()=>842}},addImage(){},addPage(){pages++;},getNumberOfPages:()=>pages,deletePage(){pages--;},save:n=>pdfSaved.push(n),output:()=>new Blob(['synthetic PDF'],{type:'application/pdf'})};}
    pdfCaptured.push(node.textContent);if(captureGate)await new Promise(r=>window.releaseCanvas=r);
    const c=document.createElement('canvas');c.width=c.height=2;return c;
  }};return w;};
}, {paginate});}
async function startPdf(p,save=false){await p.evaluate(save=>{window.pdfJob=exportPdfElement('가상-A.pdf',{save,silent:true}).then(v=>({ok:true,size:v?.size||0}),e=>({ok:false,code:e.code,message:e.message}));},save);}
for(const width of [1440,390])test('PDF freezes every page before library loading and preserves live edits '+width,async t=>{
  const p=await open(t,'index',width);await pdfFixture(p);await startPdf(p);
  await p.evaluate(()=>{$('pdfDocument').innerHTML='<section class="pdf-page">수정한 현재 화면</section>';$('caseExtra').value='작성 중인 내용 유지';releaseLibrary();});
  assert.equal((await p.evaluate(()=>pdfJob)).ok,true);
  assert.deepEqual(await p.evaluate(()=>pdfCaptured),['가상 A 첫 장','가상 A 둘째 장']);
  assert.equal(await p.locator('#caseExtra').inputValue(),'작성 중인 내용 유지');assert.match(await p.locator('#pdfDocument').textContent(),/수정한 현재 화면/);
});
for(const change of ['patient','session','case','unlink'])test('changed '+change+' cancels PDF before any save or counting',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await startPdf(p,true);
  await p.evaluate(change=>{if(change==='patient')syntheticPatient={patientId:'synthetic-b',guardianId:'synthetic-owner'};if(change==='session')saasToken='different-synthetic-session';if(change==='case')invalidatePatientOutputs();if(change==='unlink')syntheticPatient=null;releaseLibrary();},change);
  const result=await p.evaluate(()=>pdfJob);assert.equal(result.code,'OUTPUT_PATIENT_CHANGED');
  assert.deepEqual(await p.evaluate(()=>[pdfSaved.length,pdfCaptured.length,pdfCounted]),[0,0,0]);
});
for(const stage of ['seed','canvas'])test('patient change during '+stage+' stops remaining pages and removes temporary hosts',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await p.evaluate(stage=>{seedGate=stage==='seed';captureGate=stage==='canvas';window.bodyCount=document.body.children.length;},stage);await startPdf(p,true);await p.evaluate(()=>releaseLibrary());
  await p.waitForFunction(stage=>typeof window[stage==='seed'?'releaseSeed':'releaseCanvas']==='function',stage);
  await p.evaluate(stage=>{syntheticPatient={patientId:'synthetic-b'};window[stage==='seed'?'releaseSeed':'releaseCanvas']();},stage);
  assert.equal((await p.evaluate(()=>pdfJob)).code,'OUTPUT_PATIENT_CHANGED');assert.deepEqual(await p.evaluate(()=>[pdfSaved.length,pdfCounted,document.body.children.length-bodyCount]),[0,0,0]);assert.ok((await p.evaluate(()=>pdfCaptured.length))<=1);
});
test('switching away and back through CRM invalidates the original output',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await startPdf(p);
  await p.evaluate(()=>{crmUsePatient({id:'synthetic-b',name:'가상 B'},{id:'synthetic-owner',name:'가상 보호자'},{silent:true});crmUsePatient({id:'synthetic-a',name:'가상 A'},{id:'synthetic-owner',name:'가상 보호자'},{silent:true});releaseLibrary();});
  assert.equal((await p.evaluate(()=>pdfJob)).code,'OUTPUT_PATIENT_CHANGED');
});
test('cancellation keeps the new output view and permits a fresh job',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await p.evaluate(()=>{currentOutput='advanced';renderCurrentOutput=()=>{};updateSelectedOutputUi=()=>{};generateSelectedOutputsOnce=async()=>{await exportPdfElement('가상.pdf',{save:true,silent:true});};window.builderJob=generateSelectedOutputs();});
  await p.evaluate(()=>{syntheticPatient={patientId:'synthetic-b'};currentOutput='staff';releaseLibrary();});assert.equal(await p.evaluate(()=>builderJob),false);
  assert.deepEqual(await p.evaluate(()=>[currentOutput,builderOutputBusy]),['staff',false]);assert.match(await p.locator('#builderExportError').textContent(),/출력을 중단/);
  await startPdf(p,true);await p.evaluate(()=>releaseLibrary());assert.equal((await p.evaluate(()=>pdfJob)).ok,true);assert.equal(await p.evaluate(()=>pdfSaved.length),1);
});
test('real pagination works on a frozen clone without altering the preview',async t=>{
  const p=await open(t,'index');await pdfFixture(p,{paginate:true});await p.evaluate(()=>{$('pdfDocument').innerHTML='<section class="pdf-page"><header class="pdf-head"><h1>가상 안내</h1></header>'+Array.from({length:40},(_,i)=>'<p>가상 안내 문장 '+i+'</p>').join('')+'<footer class="pdf-footer">끝</footer></section>';window.originalMarkup=$('pdfDocument').innerHTML;});await startPdf(p);await p.evaluate(()=>releaseLibrary());
  assert.equal((await p.evaluate(()=>pdfJob)).ok,true);assert.equal(await p.evaluate(()=>$('pdfDocument').innerHTML===originalMarkup),true);assert.match(await p.evaluate(()=>pdfCaptured.join('')),/가상 안내 문장 39/);
});
async function qrFixture(p){await p.evaluate(()=>{delete window.QRCode;qrLoadPending=false;window.qrLoads=0;window.qrRenderCount=0;renderCurrentOutput=()=>qrRenderCount++;CarestepOutputLibraries.ensure=()=>{qrLoads++;return new Promise((r,j)=>{window.resolveQr=r;window.rejectQr=j;});};workflowSettings.qr={enabled:true,mode:'custom',customUrl:'https://synthetic.invalid/a'};$('caseExtra').value='가상 작성 내용';});}
for(const width of [1440,390])test('QR changed URL failure offers a current-URL retry without duplicate loading '+width,async t=>{
  const p=await open(t,'index',width);await qrFixture(p);
  await p.evaluate(()=>{refreshQrData();workflowSettings.qr.customUrl='https://synthetic.invalid/b';refreshQrData();rejectQr(Error('synthetic load failure'));});
  assert.match(await p.locator('#qrPreviewBox').textContent(),/불러오지 못했습니다/);assert.equal(await p.locator('#qrPreviewBox button').count(),1);
  await p.locator('#qrPreviewBox button').evaluate(b=>b.click());await p.evaluate(()=>refreshQrData());assert.equal(await p.evaluate(()=>qrLoads),2);
  await p.evaluate(()=>{window.QRCode=function(host,o){window.lastQrUrl=o.text;host.append(document.createElement('canvas'));};QRCode.CorrectLevel={M:0};resolveQr();});
  await p.waitForFunction(()=>window.lastQrUrl==='https://synthetic.invalid/b');assert.equal(await p.locator('#qrPreviewBox img').count(),1);assert.equal(await p.locator('#caseExtra').inputValue(),'가상 작성 내용');
});
for(const change of ['disabled','logout'])test('late QR failure does not populate '+change+' screen',async t=>{
  const p=await open(t,'index');await qrFixture(p);await p.evaluate(change=>{refreshQrData();if(change==='disabled'){workflowSettings.qr.enabled=false;refreshQrData();}else{saasToken='another-synthetic-session';$('qrPreviewBox').textContent='새 화면';}rejectQr(Error('synthetic failure'));},change);
  assert.equal(await p.locator('#qrPreviewBox button').count(),0);assert.equal(await p.evaluate(()=>qrLoadPending),false);
});
test('QR rendering errors also offer a retry',async t=>{
  const p=await open(t,'index');await qrFixture(p);await p.evaluate(()=>{window.QRCode=function(){throw Error('synthetic rendering failure');};QRCode.CorrectLevel={M:0};refreshQrData();});assert.equal(await p.locator('#qrPreviewBox button').count(),1);
});
test('mobile PDF freezes its card before loading and does not modify the current card',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await p.evaluate(()=>{renderMobileCard=()=>{let c=$('activePhoneCard');if(!c){c=document.createElement('div');c.id='activePhoneCard';document.body.append(c);}c.textContent='가상 A 카드';};window.mobileJob=mobileCardPdfBlob(1);$('activePhoneCard').textContent='수정한 현재 카드';releaseLibrary();});
  assert.ok(await p.evaluate(async()=>(await mobileJob).size>0));assert.deepEqual(await p.evaluate(()=>pdfCaptured),['가상 A 카드']);assert.equal(await p.locator('#activePhoneCard').textContent(),'수정한 현재 카드');
});
test('a patient change while mobile PDF is loading prevents its result',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await p.evaluate(()=>{renderMobileCard=()=>{const c=document.createElement('div');c.id='activePhoneCard';c.textContent='가상 A 카드';document.body.append(c);};window.mobileJob=mobileCardPdfBlob(1).then(()=>null,e=>e.code);syntheticPatient={patientId:'synthetic-b'};releaseLibrary();});assert.equal(await p.evaluate(()=>mobileJob),'OUTPUT_PATIENT_CHANGED');assert.equal(await p.evaluate(()=>pdfCaptured.length),0);
});
test('individual batch cancellation publishes no stale downloads or restored old view',async t=>{
  const p=await open(t,'index');await pdfFixture(p);await p.evaluate(()=>{currentOutput='advanced';selectedOutputFileFormat=()=> 'pdf';renderCurrentOutput=()=>{};updateSelectedOutputUi=()=>{};documentOutputDescriptor=()=>({label:'가상 자료',render(){}});window.batchJob=generateIndividualSelectedOutputs(['advanced','staff']);syntheticPatient={patientId:'synthetic-b'};currentOutput='staff';releaseLibrary();});assert.equal(await p.evaluate(()=>batchJob),false);assert.deepEqual(await p.evaluate(()=>[preparedIndividualArtifacts.length,currentOutput,pdfCounted]),[0,'staff',0]);
});
