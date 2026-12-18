
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const {parseTable,compare,reuseSelections}=require('../clinic-pro-payroll.js');
const root=path.resolve(__dirname,'..');
const clinicHTML=fs.readFileSync(path.join(root,'index.html'),'utf8');
const crmDialogs=['crmGuardianDialog','crmPatientDialog'].map(id=>clinicHTML.match(new RegExp('<dialog id="'+id+'"[\\s\\S]*?<\\/dialog>'))[0]).join('');
const registrationStyles=['patient-crm.css','carestep-ui.css','clinic-calm.css'];
let browser,server,base;
test.before(async()=>{
 browser=await chromium.launch({headless:true,args:['--no-proxy-server'],executablePath:process.env.HQ_TEST_BROWSER});
 server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://local'),resource=url.pathname;
  if(resource==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   const registration=url.searchParams.has('registration');
   const styles=['clinic-pro-workflows.css',...(registration?registrationStyles:[])];
   res.end('<!DOCTYPE html><html lang="ko"><head><meta name="viewport" content="width=device-width">'+styles.map(file=>'<link rel="stylesheet" href="/'+file+'">').join('')+
    '<script src="/clinic-capabilities.js"></script><script src="/clinic-pro-payroll.js"></script><script src="/clinic-note-dictation.js"></script><script src="/clinic-pro-workflows.js"></script></head><body class="clinic-calm"><main id="work"></main>'+
    (registration?crmDialogs+'<script>window.CarestepStabilization={asset:()=>true};window.saasMode="auth";window.saasMe={clinic:{id:"fixture-clinic"},user:{id:"fixture-user"}};window.toast=()=>{};</script><script src="/patient-crm.js"></script>':'')+'</body></html>');return;
  }
  if(resource==='/patient-crm.js'||registrationStyles.includes(resource.slice(1))||resource==='/pretendard-variable-1.3.9.woff2'||resource.startsWith('/clinic-pro-')||['/clinic-capabilities.js','/clinic-note-dictation.js','/clinic-note-capture.js'].includes(resource)||resource.startsWith('/vendor/pdfjs-5.6.205/')){
   const file=path.resolve(root,'.'+resource);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
   if(resource.endsWith('.mjs')||resource.endsWith('.js'))res.setHeader('Content-Type','application/javascript');
   if(resource.endsWith('.css'))res.setHeader('Content-Type','text/css');
   if(resource.endsWith('.woff2'))res.setHeader('Content-Type','font/woff2');
   fs.createReadStream(file).pipe(res);return;
  }
  res.writeHead(404).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 base='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{await browser?.close();await new Promise(resolve=>server?.close(resolve));});
async function screen(t,tab,width,review=false,registration=false,visitStorageTest=false){
 const page=await browser.newPage({viewport:{width,height:900}});
 const errors=[],outside=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin===base)return route.continue();outside.push(route.request().url());return route.abort();});
 await page.goto(base+(registration?'/?registration=1':''));page.setDefaultTimeout(8000);
 const fixture=({tab,review,registration,visitStorageTest,resuming=false})=>{
  window.quoteStore=null;window.failNext=false;window.calls=[];window.payrollFailure=0;window.extraPayroll=[];window.canGenerateNotes=false;window.visitPilot=null;window.noteGeneration=[];
  window.payrollEdits={};window.reviewVisits=[];window.voicePolicy={available:false};window.cloudVoicePosts=[];
  const patient={id:'synthetic-case',name:'가상 환자'};
  const savedNotes=visitStorageTest?JSON.parse(sessionStorage.getItem('fixture-visit-server')||'{}'):{};
  const syncNotes=()=>{if(visitStorageTest)sessionStorage.setItem('fixture-visit-server',JSON.stringify(savedNotes));};
  window.failNoteSave=false;window.noteIntakeLookupError=0;window.testNoteIntakes=null;
  const oldGuardian={id:'fixture-guardian',name:'기존 가상 보호자',phone:'010-0000-0000'};
  const registered=[{...patient,guardianId:oldGuardian.id,guardianName:oldGuardian.name,species:'cat',active:true}];
  const guardians=[oldGuardian];
  window.crmCalls=[];window.patientEdit=true;window.holdNewHistory=false;window.failNewHistory=false;
  window.guardianResumeFailure=0;window.extraPatientMatches=[];
  window.saasPermission=key=>key!=='patients.edit'||patientEdit;
  window.saasRequest=async(path,opts={})=>{
   const method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null;
   crmCalls.push({path,method,body});
   if(path.startsWith('/saas/patient-directory?')){
    const q=new URL('http://localhost'+path).searchParams.get('q');
    return {guardians:guardians.filter(g=>g.name.includes(q)||g.phone?.includes(q)),patients:[]};
   }
   if(path==='/saas/data-quality/check'){
    const existing=body.kind==='patient'&&registered.find(p=>p.guardianId===body.guardianId&&p.name===body.name);
    return {candidates:existing?[{exactPatient:true,name:existing.name,patientId:existing.id,guardianId:existing.guardianId}]:[]};
   }
   if(path==='/saas/guardians'&&method==='POST'){
    const guardian={...body,id:'new-guardian'};guardians.push(guardian);return {guardian};
   }
   if(path==='/saas/patients'&&method==='POST'){
    const patient={...body,id:'new-patient-'+registered.length,active:true};registered.push(patient);return {patient};
   }
   if(path.startsWith('/saas/guardians/')&&method==='GET'){
    const id=path.split('/').at(-1);
    if(id==='new-guardian'&&guardianResumeFailure)throw Object.assign(Error('가상 보호자 조회 실패'),{status:guardianResumeFailure});
    return {guardian:guardians.find(g=>g.id===id),patients:registered.filter(p=>p.guardianId===id)};
   }
   throw Error('예상 밖 CRM 요청 '+path);
  };
  const request=async(path,opts={})=>{
   calls.push([path,opts.method||'GET']);
   if(path==='/clinic-pro/access')return {available:true,estimates:true,editEstimates:true,manageRates:true,notes:true,aiNotes:true,payroll:true};
   if(path==='/clinic-pro/notes/voice')return voicePolicy;
   if(path.startsWith('/clinic-pro/notes/voice?')){
    const confirmed=new URL('http://localhost'+path).searchParams.get('confirmed');
    window.cloudVoicePosts.push({confirmed,type:opts.headers['Content-Type'],size:opts.body.size});
    if(window.failCloudVoice){window.failCloudVoice=false;throw Error('가상 AI 연결 끊김');}
    return {text:'우안 안압 18 mmHg, 좌안 15 mmHg. 구토 없음.'};
   }
   if(path==='/clinic-pro/rates')return {revision:1,lines:[{name:'가상 처치',unitPrice:45000}]};
   if(path.startsWith('/clinic-pro/estimates/cases?'))return {items:[{id:'demo-admission',label:'입원 · 가상 인계'}]};
   if(path.includes('/clinic-pro/estimates?patientId=new-patient')&&holdNewHistory){
    holdNewHistory=false;
    await new Promise(resolve=>{window.releaseNewHistory=resolve;});
    if(failNewHistory){failNewHistory=false;throw Error('가상 견적 목록 조회 실패');}
   }
   if(path.startsWith('/clinic-pro/estimates?patientId'))return {items:quoteStore?[{id:quoteStore.id,title:quoteStore.versions.at(-1).title,version:quoteStore.versions.length,total:quoteStore.versions.at(-1).total,confirmed:quoteStore.confirmations.length>0}]:[],after:null};
   if(path.startsWith('/clinic-pro/estimates?id'))return quoteStore;
   if(path==='/clinic-pro/estimates'){
    const d=JSON.parse(opts.body);
    if(quoteStore?.lastKey===d.requestKey)return quoteStore;
    const stored=quoteStore||{id:d.id,revision:0,versions:[],confirmations:[],reconciliations:[],patientId:patient.id,patientName:patient.name};
    if(d.action==='confirm'){
     stored.confirmations.push({version:d.version,checkedOn:d.checkedOn,method:d.method,evidence:d.evidence});
    }else{
     const lines=d.lines.map(l=>({...l,amount:l.quantity*l.unitPrice}));
     stored.versions.push({version:stored.versions.length+1,title:d.title,note:d.note,reason:d.reason,lines,
      total:lines.reduce((sum,line)=>sum+line.amount,0),createdAt:'2026-12-15T00:00:00Z'});
    }
    stored.revision++;if(d.caseId)stored.linkedCase={id:d.caseId,label:'입원 · 가상 인계'};stored.lastKey=d.requestKey;window.quoteStore=stored;
    if(window.failNext){window.failNext=false;throw Error('연결이 끊겼습니다.');}
    return stored;
   }
   if(path.startsWith('/clinic-pro/notes/workspace')||path.startsWith('/clinic-pro/notes/records')){
    const url=new URL('http://localhost'+path),body=opts.body?JSON.parse(opts.body):null;
    const id=url.searchParams.get('patientId')||body?.patientId;
    const store=savedNotes[id]||=( {draft:null,records:[]} );
    const history=()=>({items:store.records.map(({id,savedAt})=>({id,savedAt})),next:null});
    if(url.pathname.endsWith('/workspace')&&opts.method==='PUT'){
     if(failNoteSave){window.failNoteSave=false;throw Error('가상 일시적 연결 실패');}
     const revision=(store.draft?.revision||0)+1;
     const updatedAt='2026-12-15T02:00:00Z';
     store.draft={notes:body.notes,output:body.output,intakeIds:body.intakeIds,intakeAddendumIds:body.intakeAddendumIds,
      outputSourceChangedAt:body.outputSourceChangedAt,outputSourceReviewed:body.outputSourceReviewed,revision,updatedAt};syncNotes();
     return {revision,updatedAt};
    }
    if(url.pathname.endsWith('/workspace')){
     if(noteIntakeLookupError){
      const status=window.noteIntakeLookupError;window.noteIntakeLookupError=0;
      throw Object.assign(Error('가상 문진 조회 실패'),{status});
     }
     const intakes=window.testNoteIntakes??(visitStorageTest?[
      {id:'in-current',date:'2026-12-15',current:true,text:'오늘의 가상 문진'},
      {id:'in-before',date:'2026-12-14',current:false,text:'어제의 가상 문진'}
     ]:[]);
     return {patient:{...patient,id},draft:store.draft,history:history(),
      savedId:store.records.find(x=>x.revision===store.draft?.revision)?.id||null,intakes};
    }
    if(opts.method==='POST'){
     const date='2026-12-15T02:02:00Z',record={...store.draft,id:'saved-'+store.draft.revision,savedAt:date};
     if(!store.records.some(x=>x.id===record.id))store.records.unshift(record);
     syncNotes();return {id:record.id,savedAt:date};
    }
    if(url.searchParams.has('id'))return {record:store.records.find(x=>x.id===url.searchParams.get('id'))};
    return history();
   }
   if(path.startsWith('/clinic-pro/notes/sources'))return {items:[{id:'e1',label:'안과 기록',date:'2026-12-14',state:'기록 완료',notes:{assessment:'가상 원본 소견',plan:'가상 원본 계획'}}]};
   if(path==='/clinic-pro/notes/preview')return {source:JSON.parse(opts.body).notes,canGenerate:canGenerateNotes,publicationDigest:'mock',payloadDigest:'mock',pilot:visitPilot};
   if(path==='/clinic-pro/notes'){
    noteGeneration.push(JSON.parse(opts.body));
    return {draft:{subjective:'',objective:'',assessment:'가상 AI 소견',plan:'',guardian:'가상 AI 안내'}};
   }
   if(registration&&path.startsWith('/patient-directory?')){
    const input=new URL('http://localhost'+path).searchParams;
    return input.get('active')==='all'?{guardians:[oldGuardian],patients:[]}:{patients:[...registered,...extraPatientMatches].filter(p=>p.name.includes(input.get('q')))};
   }
   if(path.startsWith('/clinic-pro/payroll?')){
    if(payrollFailure){const status=payrollFailure;window.payrollFailure=0;throw Object.assign(Error('가상 급여 조회 실패'),{status});}
    const employees=[{id:'one',name:'가상 직원',stage:'초안',earnings:[{name:'기본급',amount:2000000}],deductions:[{name:'건강보험',amount:50000}]},...extraPayroll];
    return {month:new URL('http://localhost'+path).searchParams.get('month'),items:employees.map(person=>({...person,earnings:payrollEdits[person.id]||person.earnings}))};
   }
   throw Error('예상 밖 요청 '+path);
  };
  const adapter={request,identity:()=>1,ready:()=>true,patient:()=>resuming?null:patient,clinicName:()=> '가상 병원',hospital:()=>window.visitPrintHospital,can:key=>registration&&window.saasPermission(key)};
  if(review){
   let editing=null;
   adapter.openComparedPayroll=async(id,month)=>{editing={id,month};return {opened:true};};
   adapter.closeComparedPayroll=()=>{if(window.proView.leave())reviewVisits.push(editing);};
  }
  window.proView=ClinicProWorkflows.mount(document.getElementById('work'),adapter,tab);
  return window.proView.open();
 };
 const options={tab,review,registration,visitStorageTest};
 await page.evaluate(fixture,options);
 page.reloadVisit=async()=>{await page.reload();await page.evaluate(fixture,{...options,resuming:true});};
 t.after(async()=>{assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await page.close();});
 return page;
}
test('CSV and TSV compare values and require manual identity for duplicate names',()=>{
 const {rows:input}=parseTable('성명,기본급,건강보험료,공제합계\n가상 직원,"2,040,000","50,000","50,000"');
 const local=[{id:'first',name:'가상 직원',stage:'확정',earnings:[{name:'기본급',amount:2000000}],deductions:[{name:'건강보험',amount:50000}]}];
 const [row]=compare(input,local).matches;
 assert.equal(row.mismatch.find(x=>x.label==='기본급').accountant,2040000);
 assert.equal(row.mismatch.some(x=>x.label==='건강보험'),false);
 assert.equal(compare(input,[...local,{...local[0],id:'same'}]).matches[0].selected,null);
 assert.equal(compare(input,local,{0:null}).matches[0].selected,null);
 assert.equal(parseTable('성명\t기본급\t공제합계\n가상 직원\t2000000\t0').rows[0].needsReview,false);
});
test('estimate opens immediately after registration and history retry reports its result and restores the edited field',async t=>{
 const p=await screen(t,'estimate',390,false,true);
 await p.evaluate(()=>{window.holdNewHistory=true;window.failNewHistory=true;});
 await p.getByRole('button',{name:'새 환자 등록',exact:true}).click();
 await p.getByLabel('보호자명·전화번호 또는 연결된 환자명').fill('가상 보호자');
 await p.getByRole('button',{name:'보호자 검색',exact:true}).click();
 await p.getByRole('button',{name:/기존 가상 보호자에게 환자 등록/}).click();
 const form=p.locator('#crmPatientDialog');
 await form.waitFor();
 assert.equal(await form.locator('#crmPatientGuardian').inputValue(),'fixture-guardian');
 await form.locator('#crmPatientName').fill('견적용 가상 환자');
 await form.locator('#crmPatientSpecies').selectOption('cat');
 await form.getByRole('button',{name:'저장',exact:true}).click();
 await form.waitFor({state:'hidden'});
 await p.waitForFunction(()=>typeof releaseNewHistory==='function');
 await p.getByRole('heading',{name:'최초 견적 · 견적용 가상 환자'}).waitFor();
 const title=p.getByLabel('견적 이름');
 assert.equal(await title.isEnabled(),true);
 assert.equal(await title.evaluate(el=>el===document.activeElement),true);
 await p.getByText('보호자 기존 가상 보호자 · 동물종 고양이',{exact:true}).waitFor();
 await title.fill('신규 환자 작성 중');
 const note=p.getByLabel('안내·비고');
 await note.fill('작성 중인 비고');
 await note.evaluate(el=>el.setSelectionRange(2,4));
 await p.evaluate(()=>releaseNewHistory());
 const error=p.getByRole('alert').filter({hasText:'견적 목록을 불러오지 못했습니다.'});
 await error.waitFor();
 assert.equal(await p.getByText('이 환자에게 저장된 견적이 없습니다.',{exact:true}).count(),0);
 await p.evaluate(()=>{window.holdNewHistory=true;window.failNewHistory=true;window.releaseNewHistory=null;});
 const retry=p.getByRole('button',{name:'견적 목록 다시 조회'});
 await retry.click();
 await p.waitForFunction(()=>typeof releaseNewHistory==='function');
 await title.focus();
 await p.evaluate(()=>releaseNewHistory());
 await error.waitFor();
 assert.equal(await title.evaluate(el=>el===document.activeElement),true);
 await note.focus();
 await note.evaluate(el=>el.setSelectionRange(2,4));
 await retry.click();
 await p.getByRole('status').filter({hasText:'견적 목록 조회 완료 · 0건'}).waitFor();
 assert.equal(await note.evaluate(el=>el===document.activeElement),true);
 assert.deepEqual(await note.evaluate(el=>[el.selectionStart,el.selectionEnd]),[2,4]);
 assert.equal(await note.inputValue(),'작성 중인 비고');
 assert.equal(await title.inputValue(),'신규 환자 작성 중');
 const requests=await p.evaluate(()=>({crm:crmCalls,pro:calls}));
 assert.equal(requests.crm.filter(x=>x.method==='POST'&&x.path==='/saas/patients').length,1);
 assert.equal(requests.crm.some(x=>x.path==='/saas/guardians'),false);
 assert.equal(requests.pro.filter(([path])=>path==='/clinic-pro/estimates?patientId=new-patient-1').length,3);
 assert.equal(requests.pro.some(([,method])=>method!=='GET'),false);
});
test('visit drafts keep existing text through guardian and patient registration and respect edit permissions',async t=>{
 const p=await screen(t,'visitdraft',1280,false,true);
 const note=p.getByLabel('진료 내용',{exact:true});
 await note.fill('기존 환자의 작성 중 소견');
 await p.getByRole('button',{name:'새 환자 등록',exact:true}).click();
 await p.getByRole('button',{name:'새 보호자와 환자 등록'}).click();
 const guardian=p.locator('#crmGuardianDialog');
 await guardian.locator('#crmGuardianName').fill('새 가상 보호자');
 await guardian.getByRole('button',{name:'저장',exact:true}).click();
 await guardian.getByText(/개인정보 저장 안내/).waitFor();
 assert.equal(await p.evaluate(()=>crmCalls.length),0);
 await guardian.locator('#crmGuardianConsent').check();
 await guardian.getByRole('button',{name:'저장',exact:true}).click();
 const patient=p.locator('#crmPatientDialog');
 await patient.waitFor();
 assert.equal(await patient.locator('#crmPatientGuardian').inputValue(),'new-guardian');
 await patient.getByRole('button',{name:'취소',exact:true}).click();
 await p.getByRole('status').filter({hasText:'보호자를 저장했습니다. 이 보호자로 환자 등록을 이어서 할 수 있습니다.'}).waitFor();
 assert.equal(await note.inputValue(),'기존 환자의 작성 중 소견');
 const resume=p.getByRole('button',{name:'이 보호자에게 환자 등록 이어가기'});
 await resume.click();
 await patient.waitFor();
 assert.equal(await patient.locator('#crmPatientGuardian').inputValue(),'new-guardian');
 await patient.getByRole('button',{name:'취소',exact:true}).click();
 await resume.click();
 await patient.waitFor();
 await patient.locator('#crmPatientName').fill('설명용 가상 환자');
 await patient.locator('#crmPatientSpecies').selectOption('dog');
 await patient.getByRole('button',{name:'저장',exact:true}).click();
 await patient.waitFor({state:'hidden'});
 await p.getByText('설명용 가상 환자',{exact:true}).waitFor();
 await p.locator('[data-pro-patient-context]').getByText(/보호자 새 가상 보호자 · 동물종 개/).waitFor();
 assert.equal(await note.inputValue(),'');
 await p.getByLabel('환자명 또는 차트번호').fill('가상 환자');
 await p.getByRole('button',{name:'환자 검색'}).click();
 await p.getByRole('button',{name:'가상 환자 · 보호자 기존 가상 보호자 · 동물종 고양이',exact:true}).click();
 assert.equal(await note.inputValue(),'기존 환자의 작성 중 소견');
 assert.equal(await p.evaluate(()=>calls.some(([path,method])=>method!=='GET'&&path!=='/clinic-pro/notes/workspace')),false);
 assert.deepEqual(await p.evaluate(()=>crmCalls.filter(x=>['/saas/patients','/saas/guardians'].includes(x.path)).map(x=>x.path)),['/saas/guardians','/saas/patients']);
 assert.equal(await p.evaluate(()=>crmCalls.filter(x=>x.path==='/saas/guardians/new-guardian'&&x.method==='GET').length),2);
 assert.equal(await resume.count(),0);
 await p.evaluate(()=>{window.patientEdit=false;return proView.open();});
 assert.equal(await p.getByRole('button',{name:'새 환자 등록',exact:true}).count(),0);
 assert.equal(await p.evaluate(()=>crmRegisterPatient().catch(error=>error.status)),403);
 assert.equal(await note.inputValue(),'기존 환자의 작성 중 소견');
});
test('patient results distinguish identical names by guardian and show species and available chart numbers',async t=>{
 for(const tab of ['estimate','visitdraft']){
  const p=await screen(t,tab,1280,false,true);
  await p.evaluate(()=>{window.extraPatientMatches=[
   {id:'second-patient',name:'가상 환자',guardianName:'두 번째 가상 보호자',species:'cat',chartNumber:'DEMO-002'},
   {id:'third-patient',name:'가상 환자',guardianName:'세 번째 가상 보호자',species:'dog'}
  ];});
  await p.getByLabel('환자명 또는 차트번호').fill('가상 환자');
  await p.getByRole('button',{name:'환자 검색',exact:true}).click();
  await p.getByRole('button',{name:'가상 환자 · 보호자 기존 가상 보호자 · 동물종 고양이',exact:true}).waitFor();
  await p.getByRole('button',{name:'가상 환자 · 보호자 세 번째 가상 보호자 · 동물종 개',exact:true}).waitFor();
  await p.getByRole('button',{name:'가상 환자 · 보호자 두 번째 가상 보호자 · 동물종 고양이 · 차트번호 DEMO-002',exact:true}).click();
  await p.locator('[data-pro-patient-context]').getByText(/보호자 두 번째 가상 보호자 · 동물종 고양이 · 차트번호 DEMO-002/).waitFor();
  assert.equal(await p.evaluate(()=>crmCalls.length),0);
 }
});
test('resuming patient registration retries a temporary guardian lookup failure and returns to search when the guardian is missing',async t=>{
 const p=await screen(t,'visitdraft',390,false,true);
 const note=p.getByLabel('진료 내용',{exact:true});
 await note.fill('작성 중인 설명');
 await p.getByRole('button',{name:'새 환자 등록',exact:true}).click();
 await p.getByRole('button',{name:'새 보호자와 환자 등록'}).click();
 const guardian=p.locator('#crmGuardianDialog');
 await guardian.locator('#crmGuardianName').fill('저장한 가상 보호자');
 await guardian.locator('#crmGuardianConsent').check();
 await guardian.getByRole('button',{name:'저장',exact:true}).click();
 const patient=p.locator('#crmPatientDialog');
 await patient.getByRole('button',{name:'취소',exact:true}).click();
 const resume=p.getByRole('button',{name:'이 보호자에게 환자 등록 이어가기'});
 await p.evaluate(()=>{window.guardianResumeFailure=503;});
 await resume.click();
 await p.getByRole('status').filter({hasText:'같은 보호자로 다시 시도할 수 있습니다.'}).waitFor();
 assert.equal(await resume.evaluate(el=>el===document.activeElement),true);
 assert.equal(await note.inputValue(),'작성 중인 설명');
 await p.evaluate(()=>{window.guardianResumeFailure=0;});
 await resume.click();
 assert.equal(await patient.locator('#crmPatientGuardian').inputValue(),'new-guardian');
 await patient.getByRole('button',{name:'취소',exact:true}).click();
 await p.evaluate(()=>{window.guardianResumeFailure=403;});
 await resume.click();
 await p.getByRole('button',{name:'이용 권한 다시 확인'}).waitFor();
 assert.equal(await resume.count(),0);
 assert.equal(await patient.isVisible(),false);
 await p.getByRole('button',{name:'이용 권한 다시 확인'}).click();
 await resume.waitFor();
 assert.equal(await note.inputValue(),'작성 중인 설명');
 await p.evaluate(()=>{window.guardianResumeFailure=404;});
 await resume.click();
 await p.getByRole('status').filter({hasText:'저장한 보호자를 찾을 수 없습니다. 보호자를 다시 검색해주세요.'}).waitFor();
 assert.equal(await resume.count(),0);
 const search=p.getByLabel('보호자명·전화번호 또는 연결된 환자명');
 assert.equal(await search.inputValue(),'저장한 가상 보호자');
 assert.equal(await search.evaluate(el=>el===document.activeElement),true);
 assert.equal(await note.inputValue(),'작성 중인 설명');
 await search.fill('기존 가상 보호자');
 await p.getByRole('button',{name:'보호자 검색',exact:true}).click();
 await p.getByRole('button',{name:/기존 가상 보호자에게 환자 등록/}).click();
 assert.equal(await patient.locator('#crmPatientGuardian').inputValue(),'fixture-guardian');
 await patient.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await note.inputValue(),'작성 중인 설명');
 assert.deepEqual(await p.evaluate(()=>crmCalls.filter(x=>x.method==='POST'&&['/saas/patients','/saas/guardians'].includes(x.path)).map(x=>x.path)),['/saas/guardians']);
});
test('an exact patient match can be selected without another registration',async t=>{
 const p=await screen(t,'estimate',1280,false,true);
 p.on('dialog',dialog=>dialog.accept());
 await p.getByRole('button',{name:'새 환자 등록',exact:true}).click();
 await p.getByLabel('보호자명·전화번호 또는 연결된 환자명').fill('가상 보호자');
 await p.getByRole('button',{name:'보호자 검색',exact:true}).click();
 await p.getByRole('button',{name:/기존 가상 보호자에게 환자 등록/}).click();
 await p.locator('#crmPatientName').fill('가상 환자');
 await p.locator('#crmPatientSave').click();
 await p.getByRole('status').filter({hasText:'기존 환자를 선택했습니다.'}).waitFor();
 assert.equal(await p.getByRole('heading',{name:/최초 견적 ·/}).count(),0);
 assert.deepEqual(await p.evaluate(()=>crmCalls.map(({path})=>path)),['/saas/data-quality/check','/saas/guardians/fixture-guardian']);
});
test('entry registration searches for the guardian and carries entered patient details into one directory save',async t=>{
 const p=await screen(t,'estimate',390,false,true);
 await p.evaluate(()=>{
  window.entryOwner={};
  window.entryResult=crmRegisterPatientFromEntry(entryOwner,{name:'새 가상 고양이',species:'cat',guardianName:'기존 가상 보호자',weight:4.2,birthDate:'2020-05-01',sex:'female:yes'},{clinicalSpecies:true});
 });
 await p.getByRole('button',{name:'기존 가상 보호자 · 010-0000-0000',exact:true}).click();
 const form=p.locator('#crmPatientDialog');await form.waitFor();
 for(const [id,value] of Object.entries({Name:'새 가상 고양이',Species:'cat',Weight:'4.2',BirthDate:'2020-05-01',Sex:'female',Neutered:'yes',Guardian:'fixture-guardian'})){
  assert.equal(await form.locator('#crmPatient'+id).inputValue(),value);
 }
 assert.equal(await form.locator('#crmPatientSpecies option[value="other"]').isDisabled(),true);
 await form.getByRole('button',{name:'저장',exact:true}).click();
 const result=await p.evaluate(()=>entryResult);
 assert.equal(result.id,'new-patient-1');
 assert.equal(result.guardianName,'기존 가상 보호자');
 const writes=await p.evaluate(()=>crmCalls.filter(c=>c.method==='POST'&&['/saas/guardians','/saas/patients'].includes(c.path)));
 assert.deepEqual(writes.map(c=>c.path),['/saas/patients']);
 assert.equal(writes[0].body.latestWeightKg,'4.2');
 assert.equal(await p.evaluate(()=>calls.some(([,method])=>method!=='GET')),false);
});
for(const width of [390,1280])test('guardian and patient registration share Clinic controls and keep actions visible at '+width+'px',async t=>{
 const p=await screen(t,'estimate',width,false,true);
 await p.setViewportSize({width,height:width===390?560:850});
 async function checkDialog(dialog){
  await dialog.waitFor();
  const style=await dialog.evaluate(el=>{
   const primary=el.querySelector('.btn-primary'),body=el.querySelector('.cs-registration-body');
   const frame=el.getBoundingClientRect(),footer=el.querySelector('footer').getBoundingClientRect();
   return {
    action:getComputedStyle(primary).backgroundColor,
    radius:getComputedStyle(el).borderRadius,
    actionHeight:primary.getBoundingClientRect().height,
    room:body.scrollWidth<=body.clientWidth&&frame.left>=0&&frame.right<=innerWidth,
    footerFits:footer.bottom<=frame.bottom&&footer.bottom<=innerHeight,
    title:getComputedStyle(el.querySelector('h2')).fontSize,
    label:getComputedStyle(el.querySelector('.field-label')).fontSize
   };
  });
  assert.equal(style.action,'rgb(25, 118, 110)');
  assert.equal(style.radius,'10px');
  assert.equal(style.label,'14px');
  assert.equal(style.title,width===390?'18px':'20px');
  assert.ok(style.actionHeight>=44);
  assert.ok(style.room);
  assert.ok(style.footerFits);
 }
 async function capture(dialog,step){
  if(process.env.CLINIC_REGISTRATION_SCREENSHOTS)await dialog.screenshot({path:path.join(process.env.CLINIC_REGISTRATION_SCREENSHOTS,step+'-'+width+'.png')});
 }
 await p.evaluate(()=>{window.entryResult=crmRegisterPatientFromEntry({},{});});
 const picker=p.locator('#crmEntryGuardianDialog');
 await checkDialog(picker);
 assert.equal(await picker.locator('#crmEntryGuardianQuery').evaluate(el=>el===document.activeElement),true);
 assert.equal(await picker.getByRole('status').isVisible(),false);
 await picker.getByRole('button',{name:'보호자 검색',exact:true}).click();
 await picker.getByRole('status').getByText('검색어를 입력해주세요.',{exact:true}).waitFor();
 assert.equal(await picker.getByRole('status').evaluate(el=>getComputedStyle(el).color),'rgb(161, 48, 34)');
 await picker.locator('#crmEntryGuardianQuery').fill('기존 가상 보호자');
 await picker.getByRole('button',{name:'보호자 검색',exact:true}).click();
 const row=picker.getByRole('button',{name:'기존 가상 보호자 · 010-0000-0000',exact:true});
 await row.waitFor();
 await capture(picker,'guardian-picker');
 await row.click();
 const patient=p.locator('#crmPatientDialog');
 await checkDialog(patient);
  assert.equal(await patient.locator('#crmBreedClear').evaluate(control=>{
   const input=document.getElementById('crmPatientBreed');
   const field=input.getBoundingClientRect(),clear=control.getBoundingClientRect();
   return getComputedStyle(input).borderStyle==='solid'&&clear.top>=field.top&&clear.bottom<=field.bottom&&clear.right<=field.right;
  }),true);
 await capture(patient,'patient-form');
 if(width===390){
  const body=patient.locator('.cs-registration-body');
  assert.equal(await body.evaluate(el=>el.scrollHeight>el.clientHeight),true);
  const footer=patient.locator('footer');
  const before=await footer.boundingBox();
  await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  assert.deepEqual(await footer.boundingBox(),before);
  assert.equal(await patient.locator('#crmPatientNotes').isVisible(),true);
 }
 await patient.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await p.evaluate(()=>entryResult),null);
 await p.evaluate(()=>{window.entryResult=crmRegisterPatientFromEntry({},{});});
 await picker.getByRole('button',{name:'새 보호자 등록',exact:true}).click();
 const guardian=p.locator('#crmGuardianDialog');
 await checkDialog(guardian);
 assert.equal(await guardian.locator('#crmGuardianConsent').evaluate(el=>getComputedStyle(el).accentColor),'rgb(25, 118, 110)');
 await capture(guardian,'guardian-form');
 await guardian.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal(await p.evaluate(()=>entryResult),null);
 assert.equal(await p.evaluate(()=>crmCalls.some(call=>call.method!=='GET')),false);
});
test('entry guardian cancellation and retry keep permission checks and the saved guardian',async t=>{
 const p=await screen(t,'visitdraft',1280,false,true);
 await p.evaluate(()=>{window.entryOwner={};window.entryResult=crmRegisterPatientFromEntry(entryOwner,{name:'가상 신규 환자',guardianName:'가상 신규 보호자',guardianPhone:'010-0000-1234'});});
 await p.getByRole('button',{name:'새 보호자 등록',exact:true}).click();
 const guardian=p.locator('#crmGuardianDialog');await guardian.waitFor();
 assert.equal(await guardian.locator('#crmGuardianName').inputValue(),'가상 신규 보호자');
 assert.equal(await guardian.locator('#crmGuardianPhone').inputValue(),'010-0000-1234');
 assert.equal(await guardian.locator('#crmGuardianConsent').isChecked(),false);
 await guardian.locator('#crmGuardianConsent').check();
 await guardian.getByRole('button',{name:'저장',exact:true}).click();
 const form=p.locator('#crmPatientDialog');await form.waitFor();
 assert.equal(await form.locator('#crmPatientSpecies').inputValue(),'');
 assert.equal(await form.locator('#crmPatientSpecies').evaluate(el=>el.required),true);
 await form.getByRole('button',{name:'취소',exact:true}).click();
 assert.equal((await p.evaluate(()=>entryResult)).resumeGuardian.id,'new-guardian');
 await p.evaluate(()=>{window.guardianResumeFailure=503;});
 assert.match(await p.evaluate(()=>crmRegisterPatientFromEntry(entryOwner).catch(e=>e.message)),/같은 보호자로 다시 시도/);
 await p.evaluate(()=>{window.guardianResumeFailure=0;window.entryResult=crmRegisterPatientFromEntry(entryOwner,{name:'가상 신규 환자',species:'dog'});});
 await form.waitFor();
 assert.equal(await form.locator('#crmPatientGuardian').inputValue(),'new-guardian');
 await form.getByRole('button',{name:'저장',exact:true}).click();
 assert.equal((await p.evaluate(()=>entryResult)).id,'new-patient-1');
 assert.deepEqual(await p.evaluate(()=>crmCalls.filter(c=>c.method==='POST'&&['/saas/guardians','/saas/patients'].includes(c.path)).map(c=>c.path)),['/saas/guardians','/saas/patients']);
 await p.evaluate(()=>{window.patientEdit=false;});
 assert.equal(await p.evaluate(()=>crmRegisterPatientFromEntry({}).catch(e=>e.status)),403);
});
test('explicit payroll periods work in headers and columns without treating pay dates as payroll periods',()=>{
 const table=parseTable('2026년 11월분 근로소득 급여대장\n귀속연월,202611\n성명,급여 대상 월,지급일,기본급\n가상 직원,11월,2026-12-10,100');
 assert.deepEqual(table.periods,['2026-11']);
 assert.deepEqual(table.rows[0].earnings,[{name:'기본급',amount:100}]);
 assert.deepEqual(parseTable('11월분 급여대장\n성명,기본급\n가상 직원,100').periods,['--11']);
 assert.deepEqual(parseTable('성명,귀속 연월,기본급\n가상 직원,2026-11,100\n다른 직원,2026-12,200').periods,['2026-11','2026-12']);
 assert.deepEqual(parseTable('지급일,2026-11-10\n성명,입사일,기본급\n가상 직원,2025-06-11,100').periods,[]);
});
test('revised ledgers reuse verified links across changed amounts and row order only with clear identity',()=>{
 const old=parseTable('성명,사원번호,기본급\n가상 직원,A01,100\n가상 직원,A02,200\n기타 직원,,300\n다른 직원,,400').rows;
 const next=parseTable('성명,사원번호,기본급\n다른 직원,,410\n가상 직원,A02,220\n기타 직원,,300\n가상 직원,A01,120\n새 직원,A03,500').rows;
 assert.deepEqual(reuseSelections(old,next,{0:'one',1:'two',2:'three',3:'four'}),{choices:{0:null,1:'two',2:'three',3:'one'},retained:3});
 assert.deepEqual(reuseSelections(old,next,{0:'one',1:'one'}),{choices:{1:null,3:null},retained:0});
});
test('reordered earnings, deductions and totals keep clear matches without discarding item differences',()=>{
 const first=parseTable('성명,기본급,식대,건강보험,소득세,지급합계,공제합계\n가상 직원,100,30,20,5,130,25').rows;
 const reordered=parseTable('성명,공제합계,소득세,식대,지급합계,건강보험,기본급\n가상 직원,25,5,30,130,20,100').rows;
 const different=parseTable('성명,공제합계,소득세,식대,지급합계,건강보험,기본급\n가상 직원,25,5,25,130,20,105').rows;
 assert.deepEqual(reuseSelections(first,reordered,{0:'one'}),{choices:{0:'one'},retained:1});
 assert.deepEqual(reuseSelections(first,different,{0:'one'}),{choices:{0:null},retained:0});
 assert.deepEqual(reuseSelections(first,[...reordered,...reordered],{0:'one'}),{choices:{0:null,1:null},retained:0});
});
for(const width of [390,1280])test('estimate preserves originals and resumes an ambiguous save '+width,async t=>{
 const p=await screen(t,'estimate',width);
 await p.getByRole('button',{name:'최초 견적 작성'}).click();
 await p.getByLabel('견적 이름').fill('가상 첫 견적');
 await p.getByRole('button',{name:'마취·입원 기록 불러오기'}).click();
 await p.getByLabel('연결할 기존 기록').selectOption('demo-admission');
 await p.getByLabel('병원 단가표').selectOption('0');
 assert.equal(await p.getByLabel('항목',{exact:true}).inputValue(),'가상 처치');
 await p.evaluate(()=>window.failNext=true);
 await p.getByRole('button',{name:'최초 견적 저장'}).click();
 await p.getByText('연결이 끊겼습니다.').waitFor();
 assert.equal(await p.getByLabel('견적 이름').inputValue(),'가상 첫 견적');
 await p.getByRole('button',{name:'최초 견적 저장'}).click();
 await p.getByText('보호자 확인 전',{exact:false}).waitFor();
 await p.getByText('연결한 기록 입원 · 가상 인계').waitFor();
 await p.getByRole('button',{name:'보호자 확인 기록'}).click();
 await p.getByLabel('확인한 경위 또는 서면 확인 자료').fill('가상 대면 확인');
 await p.getByLabel(/보호자가 위 견적을 확인/).check();
 await p.getByRole('button',{name:'확인 이력 저장'}).click();
 await p.getByText('보호자 확인 기록 있음',{exact:false}).waitFor();
 await p.getByRole('button',{name:'변경 견적 작성'}).click();
 await p.getByLabel('단가 (원)').fill('62000');
 await p.getByLabel('변경 사유').fill('가상 변경 근거');
 await p.getByRole('button',{name:'변경 견적 추가'}).click();
 await p.getByText(/최초 45,000원 · 현재 62,000원/).waitFor();
 const original=p.locator('summary').filter({hasText:'최초 견적'});
 await original.click();
 assert.equal(await p.getByText(/가상 대면 확인/).isVisible(),true);
 assert.equal(await p.evaluate(()=>quoteStore.versions.length),2);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});
test('visit notes reuse source only on selection and require review before copying',async t=>{
 const p=await screen(t,'visitdraft',1280);
 const content=p.getByLabel('진료 내용',{exact:true});
 const structured=p.locator('[data-pro-note-structured] summary');
 await content.waitFor();
 assert.equal(await p.getByLabel('수의사 평가',{exact:true}).isVisible(),false);
 await content.fill('한 번에 작성한 진료 내용');
 await structured.click();
 await p.getByRole('button',{name:'수의사 평가 음성 입력',exact:true}).waitFor();
 await p.getByLabel('수의사 평가',{exact:true}).fill('현재 작성 중인 내용');
 await structured.click();
 assert.equal(await content.inputValue(),'한 번에 작성한 진료 내용');
 await structured.click();
 await p.getByRole('button',{name:'치과·안과·퇴원 기록 불러오기'}).click();
 await p.getByText(/2026-12-14 · 안과 기록/).click();
 assert.equal(await p.getByLabel('수의사 평가',{exact:true}).inputValue(),'현재 작성 중인 내용');
 await p.getByRole('button',{name:'이 기록의 문장 추가'}).click();
 assert.match(await p.getByLabel('수의사 평가',{exact:true}).inputValue(),/현재 작성 중인 내용[\s\S]*가상 원본 소견/);
 assert.equal(await content.inputValue(),'한 번에 작성한 진료 내용');
 await p.getByRole('button',{name:'입력 내용을 초안으로 정리'}).click();
 assert.equal(await p.evaluate(()=>calls.some(([path])=>/^\/clinic-pro\/notes(?:\/preview)?$/.test(path))),false);
 assert.equal(await p.getByLabel('미분류 진료 메모',{exact:true}).inputValue(),'한 번에 작성한 진료 내용');
 assert.doesNotMatch(await p.getByLabel('보호자 설명서',{exact:true}).inputValue(),/한 번에 작성한 진료 내용/);
 const copy=p.getByRole('button',{name:'기존 차트용 복사'});
 assert.equal(await copy.isDisabled(),true);
 await p.getByLabel(/수의사가 진료 기록/).check();
 assert.equal(await copy.isEnabled(),true);
 await p.getByLabel('보호자 설명서',{exact:true}).fill('직접 고친 안내');
 assert.equal(await copy.isDisabled(),true);
 await p.getByRole('button',{name:'AI 전송 내용 미리보기'}).click();
 await p.getByText(/병원의 AI 전송 조건/).waitFor();
 const generate=p.getByRole('button',{name:'AI로 초안 만들기',exact:true});
 assert.equal(await generate.count(),0);
 await p.evaluate(()=>{window.canGenerateNotes=true;});
 await p.getByRole('button',{name:'AI 전송 내용 미리보기'}).click();
 await generate.waitFor();
 assert.equal(await generate.isDisabled(),true);
 await p.getByLabel(/전송할 내용을 확인했습니다/).check();
 assert.equal(await generate.isEnabled(),true);
});
for(const width of [390,1280])test('visit draft pilot shows reviewed content and requires a fresh confirmation after an edit at '+width,async t=>{
 const p=await screen(t,'visitdraft',width);
 const review=p.getByRole('checkbox',{name:/시범 AI에 전송할 내용을 확인했습니다/});
 const generate=p.getByRole('button',{name:'AI로 초안 만들기',exact:true});
 const preview=p.getByRole('button',{name:'AI 전송 내용 미리보기'});
 const content=p.getByLabel('진료 내용',{exact:true});
 await content.fill('한 번에 입력한 가상 소견과 계획');
 await p.evaluate(()=>{
  window.canGenerateNotes=true;
  window.visitPilot={recipient:'OpenAI API',purpose:'가상 시범 목적',restriction:'개인을 알아볼 수 있는 정보는 전송할 수 없습니다.',processing:'가상 처리 안내',version:'pilot-v1',digest:'pilot-digest'};
 });
 await preview.click();
 await p.getByText('진료요약 AI 시범 사용 · OpenAI API',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-pro-ai-preview] dd').innerText(),'한 번에 입력한 가상 소견과 계획');
 assert.equal(await generate.isDisabled(),true);
 await review.check();
 assert.equal(await generate.isEnabled(),true);
 await content.fill('수정한 가상 소견과 계획');
 assert.equal(await review.count(),0);
 assert.equal(await p.evaluate(()=>noteGeneration.length),0);
 await preview.click();
 await review.waitFor();
 assert.equal(await review.isChecked(),false);
 assert.equal(await generate.isDisabled(),true);
 await review.check();
 await generate.click();
 await p.getByText('작성 초안 확인',{exact:true}).waitFor();
 assert.equal(await p.getByLabel('보호자 설명서',{exact:true}).inputValue(),'가상 AI 안내');
 assert.equal(await p.getByRole('button',{name:'보호자 설명 복사'}).isDisabled(),true);
 const [request]=await p.evaluate(()=>noteGeneration);
 assert.equal(request.notes.freeText,'수정한 가상 소견과 계획');
 assert.equal(request.notes.assessment,'');
 assert.deepEqual(request.privacyReview,{reviewed:true,payloadDigest:'mock',nonPersonalEvidence:true,pilotVersion:'pilot-v1',pilotDigest:'pilot-digest'});
});

test('device voice input appends to the single visit note and preview waits for recording to end',async t=>{
 const p=await screen(t,'visitdraft',390);
 const content=p.getByLabel('진료 내용',{exact:true});
 await content.fill('기존 가상 내용');
 await p.evaluate(()=>{
  window.SpeechRecognition=class {
   static async available(options){window.voiceOptions=options;return 'available';}
   get processLocally(){return this.local;}
   set processLocally(value){this.local=value;}
   start(){window.visitVoice=this;}
   stop(){this.onend();}
  };
 });
 await p.getByRole('button',{name:'진료 내용 음성 입력',exact:true}).click();
 const preview=p.getByRole('button',{name:'AI 전송 내용 미리보기'});
 assert.equal(await preview.isDisabled(),true);
 await p.evaluate(()=>{
  const segment=Object.assign([{transcript:'추가 가상 음성'}],{isFinal:true});
  visitVoice.onresult({resultIndex:0,results:[segment]});
 });
 assert.equal(await content.inputValue(),'기존 가상 내용 추가 가상 음성');
 assert.deepEqual(await p.evaluate(()=>voiceOptions),{langs:['ko-KR'],processLocally:true});
 await p.getByRole('button',{name:'음성 입력 종료'}).click();
 assert.equal(await preview.isEnabled(),true);
 assert.equal(await content.inputValue(),'기존 가상 내용 추가 가상 음성');
 assert.equal(await p.evaluate(()=>calls.some(([path])=>/^\/clinic-pro\/notes(?:\/preview)?$/.test(path))),false);
});

test('mobile dictation takes one button to start, preserves the draft, and adds only reviewed text',async t=>{
 const p=await screen(t,'visitdraft',390);
 const input=p.getByLabel('진료 내용',{exact:true});
 await input.fill('기존 가상 진료 내용');
 await p.getByText(/임시저장 완료/).waitFor();
 await p.evaluate(()=>{
  window.SpeechRecognition=window.webkitSpeechRecognition=undefined;
  window.micStops=0;window.voiceJobs=0;window.denyTestMic=true;
  const wave=()=>{
   const sampleCount=12000;
   const data=new ArrayBuffer(44+sampleCount*2),view=new DataView(data);
   function tag(offset,text){for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));}
   tag(0,'RIFF');view.setUint32(4,data.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');
   view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);
   view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,'data');
   view.setUint32(40,sampleCount*2,true);
   for(let i=0;i<sampleCount;i++)view.setInt16(44+i*2,Math.sin(i/12)*3000,true);
   return new Blob([data],{type:'audio/wav'});
  };
  navigator.mediaDevices.getUserMedia=async()=>{
   if(window.denyTestMic){window.denyTestMic=false;throw new DOMException('test mic','NotAllowedError');}
   return {getTracks:()=>[{stop:()=>{window.micStops++;}}]};
  };
  window.MediaRecorder=class {
   state='inactive';mimeType='audio/wav';
   start(){this.state='recording';}
   stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:wave()});this.onstop?.();});}
  };
  window.Worker=class {
   postMessage(message){
    window.voiceJobs++;
    if(message.type!=='transcribe'||!(message.samples instanceof Float32Array))throw new Error('Local samples required');
    queueMicrotask(()=>this.onmessage?.({data:{type:'result',text:'변환한 가상 문장'}}));
   }
   terminate(){}
  };
 });
 const mic=p.getByRole('button',{name:'진료 내용 음성 입력',exact:true});
 await mic.click();
 await p.getByText(/마이크 권한을 허용한 뒤/).waitFor();
 await mic.click();
 await p.getByRole('button',{name:'녹음 끝내기',exact:true}).waitFor();
 await p.getByRole('button',{name:'음성 입력 취소',exact:true}).click();
 assert.equal(await input.inputValue(),'기존 가상 진료 내용');
 assert.equal(await p.evaluate(()=>voiceJobs),0);
 await mic.click();
 await p.getByRole('button',{name:'녹음 끝내기',exact:true}).click();
 const preview=p.getByLabel('변환한 문장',{exact:true});
 await preview.waitFor();
 assert.equal(await input.inputValue(),'기존 가상 진료 내용');
 await preview.fill('확인한 가상 문장');
 await p.getByRole('button',{name:'기존 진료 내용에 추가',exact:true}).click();
 assert.equal(await input.inputValue(),'기존 가상 진료 내용\n확인한 가상 문장');
 await p.getByText(/임시저장 완료/).waitFor();
 assert.ok(await p.evaluate(()=>micStops>=2&&voiceJobs===1));
 assert.equal(await p.evaluate(()=>calls.some(([route])=>route==='/clinic-pro/notes/preview'||route==='/clinic-pro/notes')),false);
});

test('AI voice waits for clip confirmation and retries without replacing existing text',async t=>{
 const p=await screen(t,'visitdraft',390);
 const input=p.getByLabel('진료 내용',{exact:true});
 const begin=p.getByRole('button',{name:'AI 음성 입력',exact:true});
 const review=p.getByLabel(/녹음에 식별정보가 없고/);
 const transmit=p.getByRole('button',{name:'OpenAI로 보내고 변환',exact:true});
 await input.fill('기존 가상 입력');
 await p.getByText(/임시저장 완료/).waitFor();
 await p.evaluate(()=>{
  window.testVoiceMics=0;
  navigator.mediaDevices.getUserMedia=async()=>{
   window.testVoiceMics++;
   return {getTracks:()=>[{stop(){},addEventListener(){}}]};
  };
  window.MediaRecorder=class{
   static isTypeSupported(type){return type==='audio/webm;codecs=opus';}
   mimeType='audio/webm';state='inactive';
   start(){this.state='recording';}
   stop(){
    this.state='inactive';
    queueMicrotask(()=>{
     this.ondataavailable?.({data:new Blob([new Uint8Array([26,69,223,163,...Array(8).fill(0)])],{type:this.mimeType})});
     this.onstop?.();
    });
   }
  };
  window.voicePolicy={available:false,reason:'녹음 처리 안내가 먼저 필요합니다.'};
 });
 await begin.click();
 const voiceStatus=p.locator('#clinic-note-ai-voice-status');
 await voiceStatus.waitFor();
 assert.equal(await voiceStatus.textContent(),'녹음 처리 안내가 먼저 필요합니다.');
 assert.equal(await begin.getAttribute('aria-describedby'),'clinic-note-ai-voice-status');
 assert.equal(await voiceStatus.evaluate(node=>node===document.activeElement),true);
 assert.equal(await p.locator('[data-pro-status]').textContent(),'');
 assert.equal(await p.evaluate(()=>window.testVoiceMics),0);
 await p.evaluate(()=>{window.voicePolicy={available:true,publicationDigest:'test-audio-review'};window.failCloudVoice=true;});
 await begin.click();
 await p.getByRole('button',{name:'녹음 끝내기',exact:true}).click();
 await review.waitFor();
 assert.equal(await voiceStatus.isVisible(),false);
 assert.equal(await transmit.isDisabled(),true);
 assert.equal(await p.evaluate(()=>window.cloudVoicePosts.length),0);
 assert.equal(await input.inputValue(),'기존 가상 입력');
 await review.check();
 await transmit.click();
 await p.getByText('가상 AI 연결 끊김').waitFor();
 assert.equal(await input.inputValue(),'기존 가상 입력');
 await p.getByRole('button',{name:'같은 녹음으로 다시 시도',exact:true}).click();
 const preview=p.getByLabel('변환한 문장',{exact:true});
 assert.equal(await preview.inputValue(),'우안 안압 18 mmHg, 좌안 15 mmHg. 구토 없음.');
 assert.equal(await input.inputValue(),'기존 가상 입력');
 await p.getByRole('button',{name:'기존 진료 내용에 추가',exact:true}).click();
 assert.equal(await input.inputValue(),'기존 가상 입력\n우안 안압 18 mmHg, 좌안 15 mmHg. 구토 없음.');
 const {posts,mics}=await p.evaluate(()=>({posts:window.cloudVoicePosts,mics:window.testVoiceMics}));
 assert.equal(mics,1);
 assert.deepEqual(posts,Array(2).fill({confirmed:'test-audio-review',type:'audio/webm',size:12}));
});

test('continuous capture parts preserve every sample past one minute and overlap only at forced cuts',()=>{
 const vm=require('node:vm');
 const posted=[];
 let Processor;
 class Worklet {
  constructor(){this.port={postMessage:value=>posted.push(value)};}
 }
 const context={AudioWorkletProcessor:Worklet,sampleRate:1000,registerProcessor:(name,Class)=>{Processor=Class;}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'clinic-note-capture.js'),'utf8'),context);
 const processor=new Processor();
 const input=Float32Array.from({length:61000},(_,i)=>.2+(i%90)/1000);
 for(let i=0;i<input.length;i+=997)assert.equal(processor.process([[input.subarray(i,i+997)]]),true);
 assert.equal(posted.length,2);
 assert.ok(posted.every(x=>!x.done));
 processor.port.onmessage({data:'stop'});
 assert.equal(posted.length,3);
 assert.equal(posted.at(-1).done,true);
 assert.equal(processor.process([[new Float32Array(100)]]),false);
 assert.deepEqual(posted.map(x=>x.samples.length),[24000,24000,15400]);
 const recovered=posted.flatMap(x=>Array.from(x.samples.subarray(x.overlap?1200:0)));
 assert.deepEqual(recovered,Array.from(input));

 const quietCapture=new Processor();
 quietCapture.process([[Float32Array.from({length:19000},(_,i)=>i<17000?.3:0)]]);
 quietCapture.port.onmessage({data:'stop'});
 assert.deepEqual(posted.slice(3).map(x=>[x.samples.length,x.overlap]),[[17300,false],[1700,false]]);
});

test('mobile recording continues past 45 seconds and reviews all successful segments together',async t=>{
 const p=await screen(t,'visitdraft',390);
 const content=p.getByLabel('진료 내용',{exact:true});
 await content.fill('보존할 가상 진료 기록');
 await p.getByText(/임시저장 완료/).waitFor();
 await p.clock.install();
 await p.evaluate(()=>{
  window.SpeechRecognition=window.webkitSpeechRecognition=undefined;
  window.continuousJobs=0;window.continuousStarts=0;window.continuousStops=0;
  navigator.mediaDevices.getUserMedia=async()=>{
   window.continuousStarts++;
   return {getTracks:()=>[{stop(){window.continuousStops++;}}]};
  };
  window.AudioContext=class{
   state='running';
   destination={};
   audioWorklet={addModule:async()=>{}};
   resume(){return Promise.resolve();}
   close(){this.state='closed';return Promise.resolve();}
   createMediaStreamSource(){return {connect(){}};}
  };
  window.AudioWorkletNode=class{
   constructor(){
    window.continuousPort=this.port={postMessage:message=>{
     if(message==='stop')queueMicrotask(()=>this.port.onmessage?.({data:{done:true,rate:16000,samples:new Float32Array(16000).fill(.2),overlap:false}}));
    }};
   }
   connect(){}
   disconnect(){}
  };
  window.Worker=class{
   terminate(){}
   postMessage(){
    const texts=['첫 가상 소견. 경과 확인','경과 확인 두 번째 가상 소견.','', '녹음 끝의 가상 소견.'];
    const index=window.continuousJobs++;
    queueMicrotask(()=>this.onmessage?.({data:index===2?{type:'failed'}:{type:'result',text:texts[index]}}));
   }
  };
  window.emitTwentyFourSeconds=overlap=>continuousPort.onmessage({data:{
   done:false,rate:16000,overlap,samples:new Float32Array(16000*24).fill(.2)
  }});
 });
 await p.getByRole('button',{name:'진료 내용 음성 입력',exact:true}).click();
 const stop=p.getByRole('button',{name:'녹음 끝내기',exact:true});
 await stop.waitFor();
 for(const overlap of [false,true,false]){
  await p.clock.fastForward(24000);
  await p.evaluate(overlap=>window.emitTwentyFourSeconds(overlap),overlap);
 }
 await p.waitForFunction(()=>window.continuousJobs===3);
 assert.equal(await stop.isVisible(),true);
 assert.deepEqual(await p.evaluate(()=>[window.continuousStarts,window.continuousStops]),[1,0]);
 assert.equal(await p.locator('[data-pro-voice-preview]').count(),0);
 assert.equal(await content.inputValue(),'보존할 가상 진료 기록');
 await stop.click();
 const preview=p.getByLabel('변환한 문장',{exact:true});
 await preview.waitFor();
 assert.match(await preview.inputValue(),/첫 가상 소견[\s\S]*두 번째 가상 소견[\s\S]*녹음 끝의 가상 소견/);
 assert.equal((await preview.inputValue()).match(/경과 확인/g).length,1);
 await p.getByText('1개 구간을 변환하지 못했습니다. 변환된 문장을 확인해주세요.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'기존 진료 내용에 추가',exact:true}).click();
 assert.match(await content.inputValue(),/^보존할 가상 진료 기록[\s\S]*녹음 끝의 가상 소견/);
 await p.clock.fastForward(650);
 await p.getByText(/임시저장 완료/).waitFor();
});

test('CARESTEP NOTE restores an editable draft after reload and reopens reviewed records by patient',async t=>{
 const p=await screen(t,'visitdraft',390,false,false,true);
 const content=p.getByLabel('진료 내용',{exact:true});
 assert.match(await content.inputValue(),/오늘의 가상 문진/);
 assert.doesNotMatch(await content.inputValue(),/어제의 가상 문진/);
 let draft=await content.inputValue();
 await content.fill(draft+'\n현재 작성 중인 메모');
 await p.evaluate(()=>{window.canGenerateNotes=true;});
 await p.getByRole('button',{name:'AI 전송 내용 미리보기'}).click();
 await p.getByLabel(/전송할 내용을 확인했습니다/).check();
 await p.getByRole('button',{name:'AI로 초안 만들기',exact:true}).click();
 await p.getByLabel('보호자 설명서',{exact:true}).waitFor();
 assert.equal(await p.getByLabel('보호자 설명서',{exact:true}).inputValue(),'가상 AI 안내');
 await p.getByText(/임시저장 완료/).waitFor();

 await p.reloadVisit();
 draft=await content.inputValue();
 assert.match(draft,/오늘의 가상 문진[\s\S]*현재 작성 중인 메모/);
 assert.equal(draft.match(/오늘의 가상 문진/g).length,1);
 assert.equal(await p.getByLabel('보호자 설명서',{exact:true}).inputValue(),'가상 AI 안내');
 assert.equal(await p.getByRole('button',{name:'수의사 확인 기록 저장',exact:true}).isDisabled(),true);
 await p.getByLabel(/수의사가 진료 기록/).check();
 await p.getByRole('button',{name:'수의사 확인 기록 저장',exact:true}).click();
 await p.getByText('수의사 확인 기록을 저장했습니다.',{exact:true}).waitFor();
 await content.fill(draft+'\n저장 이후 메모');
 await p.getByText(/임시저장 완료/).waitFor();
 await p.getByRole('button',{name:/기록 열기/}).click();
 await p.getByRole('heading',{name:'저장한 진료노트',exact:true}).waitFor();
 await p.getByText('저장 당시 입력 내용',{exact:true}).click();
 assert.equal(await p.locator('dd').filter({hasText:'현재 작성 중인 메모'}).innerText(),draft);
 assert.equal(await p.getByText('저장 이후 메모',{exact:true}).count(),0);
 await p.getByRole('button',{name:'작성 중인 초안으로 돌아가기'}).click();
 assert.match(await content.inputValue(),/저장 이후 메모/);

 await p.getByRole('button',{name:'사전문진 불러오기',exact:true}).click();
 await p.getByText(/2026-12-14 · 다른 날짜/).click();
 await p.getByRole('button',{name:'진료 내용에 추가'}).click();
 assert.match(await content.inputValue(),/저장 이후 메모[\s\S]*어제의 가상 문진/);
 await p.getByText(/임시저장 완료/).waitFor();

 await p.evaluate(()=>{window.failNoteSave=true;});
 await content.fill(draft+'\n연결이 끊겨도 남는 내용');
 await p.getByText(/임시저장에 실패했습니다/).waitFor();
 assert.match(await content.inputValue(),/연결이 끊겨도 남는 내용/);
 await p.getByRole('button',{name:'임시저장 다시 시도'}).click();
 await p.getByText(/임시저장 완료/).waitFor();
});

for(const width of [390,1280])test('CARESTEP NOTE always offers intake lookup and preserves the draft during a retry at '+width,async t=>{
 const p=await screen(t,'visitdraft',width);
 const content=p.getByLabel('진료 내용',{exact:true});
 const button=p.getByRole('button',{name:'사전문진 불러오기',exact:true});
 const panel=p.getByRole('region',{name:'환자 사전문진'});
 await content.fill('이미 작성한 가상 진료 내용');
 assert.equal(await button.getAttribute('aria-expanded'),'false');
 await button.click();
 await panel.getByText(/이 환자에게 연결된 사전문진이 없습니다/).waitFor();
 assert.equal(await button.getAttribute('aria-expanded'),'true');
 const retry=panel.getByRole('button',{name:'사전문진 다시 조회'});
 await p.evaluate(()=>{window.noteIntakeLookupError=503;});
 await retry.click();
 await panel.getByText(/사전문진을 불러오지 못했습니다/).waitFor();
 assert.equal(await content.inputValue(),'이미 작성한 가상 진료 내용');
 await p.evaluate(()=>{window.testNoteIntakes=[{id:'in-just-linked',date:'2026-12-15',current:true,text:'최근에 연결한 가상 사전문진'}];});
 await retry.click();
 await panel.getByText('최근에 연결한 가상 사전문진',{exact:true}).waitFor();
 assert.equal(await content.inputValue(),'이미 작성한 가상 진료 내용');
 await panel.getByRole('button',{name:'진료 내용에 추가'}).click();
 assert.match(await content.inputValue(),/^이미 작성한 가상 진료 내용[\s\S]*최근에 연결한 가상 사전문진$/);
 assert.equal(await panel.getByRole('button',{name:'가져온 문진'}).isDisabled(),true);
 await button.click();
 assert.equal(await button.getAttribute('aria-expanded'),'false');
 assert.equal(await panel.isVisible(),false);
});

test('CARESTEP NOTE prints the reviewed guardian guide with the selected clinic profile and logo',async t=>{
 const p=await screen(t,'visitdraft',390);
 await p.getByRole('heading',{name:'CARESTEP NOTE',exact:true}).waitFor();
 await p.getByLabel('진료 내용',{exact:true}).fill('작성 중인 가상 진료 원문');
 await p.getByRole('button',{name:'입력 내용을 초안으로 정리'}).click();
 const guide='가상 검사 결과 <안내> & 확인\n가상 재검 안내';
 await p.getByLabel('보호자 설명서',{exact:true}).fill(guide);
 const open=p.getByRole('button',{name:'보호자 설명 인쇄·PDF'});
 assert.equal(await open.isDisabled(),true);
 await p.getByLabel(/수의사가 진료 기록/).check();
 await p.evaluate(()=>{
  window.visitPrintHospital={name:'가상 동물병원 <본원>',phone:'02-0000-0000',address:'가상시 동물로 10',
   logo:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDasAAAAASUVORK5CYII='};
 });
 const newWindow=()=>Promise.all([p.waitForEvent('popup'),open.click()]).then(([popup])=>popup);
 const branded=await newWindow();
 t.after(()=>branded.close());
 await branded.setViewportSize({width:390,height:760});
 assert.equal(await branded.title(),'보호자 진료 안내');
 assert.equal(await branded.locator('.visit-print-clinic strong').innerText(),'가상 동물병원 <본원>');
 assert.match(await branded.locator('.visit-print-clinic').innerText(),/02-0000-0000[\s\S]*가상시 동물로 10/);
 const logo=branded.locator('.visit-print-logo');
 await logo.waitFor();
 const printButton=branded.getByRole('button',{name:'인쇄·PDF',exact:true});
 await printButton.waitFor();
 await branded.waitForFunction(()=>document.querySelector('button')?.disabled===false);
 assert.ok(await logo.evaluate(img=>img.complete&&img.naturalWidth>0));
 assert.equal(await branded.locator('.visit-print-patient').innerText(),'환자 가상 환자');
 assert.equal(await branded.locator('.visit-print-body').innerText(),guide);
 assert.equal(await branded.getByText('작성 중인 가상 진료 원문').count(),0);
 assert.equal(await branded.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await branded.evaluate(()=>{window.print=()=>{window.printedTest=true;};});
 await printButton.click();
 assert.equal(await branded.evaluate(()=>window.printedTest),true);
 await branded.emulateMedia({media:'print'});
 assert.equal(await printButton.isVisible(),false);
 assert.equal(await logo.isVisible(),true);
 const printed=await branded.pdf({format:'A4'});
 assert.equal(printed.subarray(0,5).toString(),'%PDF-');
 assert.match(printed.toString('latin1'),/\/Subtype\s+\/Image/);

 await p.evaluate(()=>{window.visitPrintHospital={name:'',logo:'https://synthetic.invalid/logo.png'};});
 const fallback=await newWindow();
 t.after(()=>fallback.close());
 assert.equal(await fallback.locator('.visit-print-clinic').innerText(),'가상 병원');
 assert.equal(await fallback.locator('.visit-print-logo').count(),0);
 assert.equal(await fallback.locator('.visit-print-body').innerText(),guide);
 assert.equal(await branded.locator('.visit-print-clinic strong').innerText(),'가상 동물병원 <본원>');
});

test('payroll compares a locally loaded CSV against only the selected month',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.getByLabel('급여 대상 월').fill('2026-11');
 await p.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',
  buffer:Buffer.from('성명,기본급,건강보험료\n가상 직원,2010000,50000')});
 await p.getByText('2026-11 CLINIC 급여 1명 조회 완료').waitFor();
 await p.getByRole('table').waitFor();
 assert.match(await p.getByRole('table').innerText(),/기본급[\s\S]*2,010,000원[\s\S]*2,000,000원/);
 assert.doesNotMatch(await p.getByRole('table').innerText(),/건강보험/);
 await p.getByLabel('급여 대상 월').fill('2026-12');
 assert.equal(await p.getByRole('table').count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method!=='GET').length),0);
 assert.deepEqual(await p.evaluate(()=>calls.map(([path])=>path).filter(path=>path.includes('/payroll?'))),['/clinic-pro/payroll?month=2026-11']);
 const rights=await p.evaluate(()=>['BASIC','PILOT','PRO','ENTERPRISE'].map(plan=>ClinicProWorkflows.allowed('paycompare',{authenticated:true,plan,can:()=>true})));
 assert.deepEqual(rights,[false,false,true,true]);
});

test('accountant ledger creates safe drafts and compares changed amounts before saving',async t=>{
 const p=await screen(t,'paycompare',1280);
 await p.evaluate(async()=>{
  proView.dispose();
  const people=[
   {id:'new',name:'가상 첫 직원'},
   {id:'review',name:'가상 검토 직원'},
   {id:'confirmed',name:'가상 확정 직원'},
   {id:'wrong',name:'가상 합계 오류'},
   {id:'editing',name:'가상 작성 중'}
  ];
  const basis={earnings:[{name:'기본급',amount:2000000,calculation:'기존 계약 기준'}],
   deductions:[{name:'건강보험',amount:50000,calculation:'기존 고지서'}],note:'기존 메모',payDate:'2026-12-01',employer:'가상 병원'};
  window.importRecords={
   new:{revision:0,draft:null,versions:[]},review:{revision:1,draft:structuredClone(basis),versions:[]},
   confirmed:{revision:1,draft:null,versions:[{...basis,version:1}]},
   wrong:{revision:0,draft:null,versions:[]},editing:{revision:0,draft:null,versions:[]}
  };
  window.importWrites=[];
  window.unknownImport=true;
  window.failChosenImport=false;
  const adapter={identity:()=>1,ready:()=>true,clinicName:()=> '가상 병원',canImportPayroll:id=>id!=='editing',
   request:async (route,opts={})=>{
    const url=new URL(route,'http://localhost'),month=url.searchParams.get('month'),id=url.searchParams.get('id');
    if(url.pathname==='/clinic-pro/access')return {available:true,payroll:true};
    if(url.pathname==='/clinic-pro/payroll')return {month,linkRevision:1,links:people.map((person,i)=>({number:'S'+(i+1),sourceName:person.name.replace(/\s/g,''),personId:person.id,personName:person.name})),items:people.map(person=>{
     const item=importRecords[person.id],saved=item.draft||item.versions.at(-1);
     return {...person,stage:item.draft?'초안':saved?'확정':'미작성',earnings:saved?.earnings||[],deductions:saved?.deductions||[]};
    })};
    if(opts.method==='POST'){
     const data=JSON.parse(opts.body),item=importRecords[data.id];
     if(data.id==='review'&&failChosenImport){failChosenImport=false;throw Error('가상 연결 오류');}
     if(item.revision!==data.payrollRevision)throw Object.assign(Error('최신 기록과 다릅니다.'),{status:409});
     importWrites.push(data);item.draft=data.draft;item.revision++;
     if(data.id==='new'&&unknownImport){unknownImport=false;throw Error('저장 응답 단절');}
     return {ok:true};
    }
    if(url.searchParams.has('payroll'))return {manager:true,month,...structuredClone(importRecords[id]),preparation:{token:'synthetic-source'}};
    return {manager:true,stored:true,revision:2,card:{id}};
   }};
  window.proView=ClinicProWorkflows.mount(document.querySelector('#work'),adapter,'paycompare');
  await proView.open('2026-11');
 });
 const body='성명,사원번호,기본급,건강보험,지급합계,공제합계,차인지급액\n가상 첫 직원,S1,2200000,50000,2200000,50000,2150000\n가상 검토 직원,S2,2200000,55000,2200000,55000,2145000\n가상 확정 직원,S3,2200000,50000,2200000,50000,2150000\n가상 합계 오류,S4,2200000,50000,2300000,50000,2150000\n가상 작성 중,S5,2200000,50000,2200000,50000,2150000';
 const upload=async month=>p.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(month+'\n'+body)});
 const confirm=p.getByRole('button',{name:'2026-11 자료로 확인하고 초안 채우기'});
 await upload('11월분 근로소득 급여대장');
 await confirm.waitFor();
 assert.equal(await p.evaluate(()=>importWrites.length),0);
 await confirm.click();
 await p.getByText('초안 반영 결과를 확인하지 못했습니다.',{exact:false}).waitFor();
 await p.getByText('확정 명세서가 있습니다.',{exact:false}).waitFor();
 await p.getByText(/원본 4행.*원본의 지급·공제·실지급 합계를 확인해주세요/).waitFor();
 await p.getByText('지급합계 · 원본 2,300,000원 · 항목 합계 2,200,000원 · 차이 100,000원',{exact:true}).waitFor();
 await p.getByText('편집 중인 급여 또는 급여 기준을 저장하거나 닫은 뒤 다시 확인해주세요.').waitFor();
 const writes=()=>p.evaluate(()=>importWrites.map(({id,month,action})=>({id,month,action})));
 assert.deepEqual(await writes(),[{id:'new',month:'2026-11',action:'payroll.save'}]);
 await p.getByRole('button',{name:'확인된 직원 초안 다시 확인'}).click();
 await p.getByText('현재 초안과 금액이 일치합니다.').waitFor();
 assert.equal((await writes()).length,1);
 const comparison=p.locator('[data-pay-import-review]');
 const apply=comparison.getByRole('button',{name:'선택한 항목 초안에 반영'});
 assert.equal(await apply.isDisabled(),true);
 await comparison.getByRole('checkbox',{name:/기본급/}).check();
 await comparison.getByRole('checkbox',{name:/건강보험/}).check();
 await p.locator('[data-pro-action=pay-toggle-matches]').click();
 assert.equal(await comparison.getByRole('checkbox',{name:/기본급/}).isChecked(),true);
 await p.evaluate(()=>{importRecords.review.draft.earnings[0].amount=2100000;importRecords.review.revision++;});
 await apply.click();
 const changedPay=comparison.getByRole('checkbox',{name:/기본급.*2,100,000원/});
 await changedPay.waitFor();
 assert.equal(await changedPay.isChecked(),false);
 const insurance=comparison.getByRole('checkbox',{name:/건강보험/});
 assert.equal(await insurance.isChecked(),true);
 await insurance.uncheck();
 assert.equal((await writes()).length,1);
 await changedPay.check();
 await p.evaluate(()=>{window.failChosenImport=true;});
 await apply.click();
 await comparison.getByText(/초안 반영 결과를 확인하지 못했습니다/).waitFor();
 assert.equal(await changedPay.isChecked(),true);
 assert.equal(await apply.isEnabled(),true);
 await apply.click();
 await p.getByText('명세서 초안에 저장했습니다.').waitFor();
 const records=await p.evaluate(()=>importRecords);
 assert.equal(records.review.draft.earnings[0].amount,2200000);
 assert.equal(records.review.draft.deductions[0].amount,50000);
 assert.equal(records.review.draft.note,'기존 메모');
 assert.equal(records.review.draft.payDate,'2026-12-01');
 assert.equal(records.confirmed.versions[0].earnings[0].amount,2000000);
 await p.evaluate(()=>{
  importRecords.new.draft.deductions=[];
  importRecords.new.draft.note='재업로드 전에 직접 수정';
  importRecords.new.revision++;
 });
 await upload('11월분 근로소득 급여대장');
 const reimport=p.locator('[data-pay-import-review="0"]');
 await reimport.getByRole('checkbox',{name:/건강보험.*기존 없음.*50,000원/}).waitFor();
 assert.equal(await confirm.count(),0);
 assert.equal(await reimport.getByRole('button',{name:'선택한 항목 초안에 반영'}).isDisabled(),true);
 assert.deepEqual(await p.evaluate(()=>importRecords.new.draft.deductions),[]);
 assert.equal(await p.evaluate(()=>importRecords.new.draft.note),'재업로드 전에 직접 수정');
 assert.equal((await writes()).length,2);
});

test('a mismatched original blocks comparison and can be moved to its explicit month',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.getByLabel('급여 대상 월').fill('2026-12');
 const input=p.getByLabel('또는 성명 열이 있는 표 붙여넣기');
 const imported='귀속연월,2026-11\n성명,기본급,건강보험료\n가상 직원,2010000,50000';
 await input.fill(imported);
 await p.getByRole('button',{name:'붙여넣은 표 불러오기'}).click();
 await p.getByRole('alert').filter({hasText:'원본 대상 월(2026-11)이 선택한 월(2026-12)과 다릅니다'}).waitFor();
 assert.equal(await p.getByRole('table').count(),0);
 assert.equal(await p.getByRole('button',{name:'CLINIC 급여 조회',exact:true}).isDisabled(),true);
 assert.equal(await p.evaluate(()=>calls.some(([path])=>path.includes('/payroll?'))),false);
 await p.getByRole('button',{name:'2026-11 급여로 대조'}).click();
 await p.getByRole('table').waitFor();
 assert.equal(await p.getByLabel('급여 대상 월').inputValue(),'2026-11');
 assert.equal(await p.evaluate(()=>calls.some(([path])=>path.includes('2026-12'))),false);
 await p.getByLabel('급여 대상 월').fill('2026-12');
 assert.equal(await input.inputValue(),imported);
 await p.getByRole('alert').waitFor();
 assert.equal(await p.getByRole('table').count(),0);
});

test('a month-only title and a multi-month ledger cannot silently compare against an unrelated month',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.getByLabel('급여 대상 월').fill('2026-12');
 const input=p.getByLabel('또는 성명 열이 있는 표 붙여넣기'),load=p.getByRole('button',{name:'붙여넣은 표 불러오기'});
 await input.fill('11월분 급여대장\n성명,기본급\n가상 직원,2010000');
 await load.click();
 await p.getByRole('alert').filter({hasText:'11월 (연도 미표기)'}).waitFor();
 await input.fill('성명,귀속월,기본급\n가상 직원,2026-11,2010000\n다른 직원,2026-12,2100000');
 await load.click();
 await p.getByRole('alert').filter({hasText:'원본에 여러 급여 대상 월이 있습니다'}).waitFor();
 assert.equal(await p.evaluate(()=>calls.some(([path])=>path.includes('/payroll?'))),false);
});

test('a failed payroll lookup can be retried without importing again and denial hides results',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.getByLabel('급여 대상 월').fill('2026-11');
 await p.evaluate(()=>{window.payrollFailure=503;});
 await p.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',
  buffer:Buffer.from('성명,기본급,건강보험료\n가상 직원,2010000,50000')});
 await p.getByRole('status').filter({hasText:'가상 급여 조회 실패'}).waitFor();
 await p.getByText(/synthetic\.csv · 1명/).waitFor();
 await p.getByRole('button',{name:'CLINIC 급여 조회 다시 시도'}).click();
 await p.getByRole('table').waitFor();
 await p.evaluate(()=>{window.payrollFailure=403;});
 await p.getByRole('button',{name:'CLINIC 급여 새로고침'}).click();
 await p.getByRole('button',{name:'이용 권한 다시 확인'}).waitFor();
 assert.equal(await p.getByRole('table').count(),0);
 assert.equal(await p.getByText(/synthetic\.csv/).count(),0);
});

test('differences, duplicate links and unlinked saved payroll appear before exact matches',async t=>{
 const p=await screen(t,'paycompare',1280);
 await p.getByLabel('급여 대상 월').fill('2026-11');
 await p.evaluate(()=>{
  window.extraPayroll=[
   {id:'two',name:'일치 직원',stage:'확정',earnings:[{name:'기본급',amount:120}],deductions:[]},
   {id:'three',name:'원본 누락 직원',stage:'초안',earnings:[{name:'기본급',amount:100}],deductions:[]},
   {id:'four',name:'급여 미작성 직원',stage:'미작성',earnings:[],deductions:[]},
   {id:'five',name:'다른 일치 직원',stage:'확정',earnings:[{name:'기본급',amount:150}],deductions:[]}
  ];
 });
 await p.getByLabel('또는 성명 열이 있는 표 붙여넣기').fill('성명,사원번호,기본급,건강보험료\n일치 직원,A-01,120,\n가상 직원,A-02,2100000,50000\n급여 미작성 직원,A-03,200,\n연결할 직원,A-04,200,\n다른 일치 직원,A-05,150,');
 await p.getByRole('button',{name:'붙여넣은 표 불러오기'}).click();
 const summary=p.getByRole('region',{name:'급여대장 대조 결과'}),counts=summary.locator('.cpro-pay-counts');
 await summary.waitFor();
 assert.match(await counts.innerText(),/금액 차이 1건[\s\S]*직원 연결 필요 1건[\s\S]*CLINIC 급여 미작성 1건[\s\S]*원본 연결 없음 1건[\s\S]*일치 2건/);
 await summary.getByRole('listitem').filter({hasText:'원본 누락 직원 · 초안'}).waitFor();
 assert.equal(await summary.getByRole('heading',{name:'일치 직원',exact:true}).count(),0);
 const otherOption=p.locator('[data-pro=pay-match-3] option[value=one]');
 assert.match(await otherOption.textContent(),/원본 2행에 연결됨/);
 await summary.getByText('이미 연결된 원본 행',{exact:true}).click();
 const sourceLink=summary.getByRole('button',{name:'원본 1행 보기',exact:true});
 await sourceLink.click();
 await summary.getByRole('heading',{name:'일치 직원',exact:true}).waitFor();
 assert.equal(await summary.getByRole('heading',{name:'다른 일치 직원',exact:true}).count(),0);
 assert.equal(await p.locator('[data-pro=pay-match-0]').evaluate(el=>el===document.activeElement),true);
 await summary.getByRole('button',{name:'이전 위치로 돌아가기',exact:true}).click();
 assert.equal(await summary.getByRole('heading',{name:'일치 직원',exact:true}).count(),0);
 assert.equal(await sourceLink.evaluate(el=>el===document.activeElement),true);
 await p.locator('[data-pro=pay-match-3]').selectOption('one');
 assert.match(await counts.innerText(),/금액 차이 0건[\s\S]*중복 연결 2건/);
 const duplicate=summary.getByRole('region',{name:'중복 연결 정리'});
 assert.match(await duplicate.innerText(),/급여 행 2 · 사원번호 A-02 · 지급합계 2,100,000원[\s\S]*급여 행 4 · 사원번호 A-04 · 지급합계 200원/);
 await duplicate.getByRole('button',{name:'원본 2행 보기',exact:true}).click();
 assert.equal(await p.locator('[data-pro=pay-match-1]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await summary.getByText(/같은 CLINIC 직원에 원본 행이 여러 개/).count(),2);
 assert.equal(await summary.getByRole('table').count(),0);
 await p.locator('[data-pro=pay-match-3]').selectOption('three');
 assert.match(await counts.innerText(),/금액 차이 2건[\s\S]*중복 연결 0건[\s\S]*원본 연결 없음 0건/);
 const upload=p.getByLabel('세무사 급여대장 PDF·CSV');
 await upload.setInputFiles({name:'revised.csv',mimeType:'text/csv',buffer:Buffer.from('성명,사원번호,기본급,건강보험료\n연결할 직원,A-04,250,\n가상 직원,A-02,2100000,50000')});
 await p.getByText('이전에 확인한 직원 연결 1건을 유지했습니다.').waitFor();
 await p.locator('[data-pro=pay-match-0]').waitFor();
 assert.equal(await p.locator('[data-pro=pay-match-0]').inputValue(),'three');
});

for(const width of [390,1280])test('resolved differences accumulate across saved edits and reappear if reverted '+width,async t=>{
 const p=await screen(t,'paycompare',width,true),month='2026-11';
 await p.getByLabel('급여 대상 월').fill(month);
 const monthlyPay=(base,meal)=>[{name:'기본급',amount:base},{name:'식대',amount:meal}];
 await p.evaluate(lines=>{window.payrollEdits.one=lines;},monthlyPay(2000000,100000));
 await p.getByLabel('또는 성명 열이 있는 표 붙여넣기').fill('귀속월,2026-11\n성명,기본급,식대,건강보험\n가상 직원,2010000,120000,50000');
 await p.getByRole('button',{name:'붙여넣은 표 불러오기'}).click();
 const review=p.getByRole('region',{name:'수정 후 재대조'});
 const open=p.getByRole('button',{name:'가상 직원 월별 급여 열기',exact:true});
 for(const [visit,meal,count] of [[1,100000,1],[2,120000,4]]){
  await open.click();
  await p.waitForFunction(expected=>reviewVisits.length===expected,visit);
  await p.evaluate(lines=>{window.payrollEdits.one=lines;},monthlyPay(2010000,meal));
  await p.evaluate(month=>proView.open(month,{returning:true}),month);
  await review.getByRole('heading',{name:'해결된 차이 '+count+'건'}).waitFor();
 }
 assert.match(await review.innerText(),/해결된 차이 4건[\s\S]*기본급[\s\S]*식대[\s\S]*남은 차이 0건/);
 await p.evaluate(lines=>{window.payrollEdits.one=lines;},monthlyPay(2000000,120000));
 await p.getByRole('button',{name:'CLINIC 급여 새로고침'}).click();
 await review.getByRole('heading',{name:'해결된 차이 1건'}).waitFor();
 assert.match(await review.innerText(),/해결된 차이 1건[\s\S]*식대[\s\S]*남은 차이 3건[\s\S]*기본급/);
  await p.evaluate(lines=>{window.payrollEdits.one=lines;},[...monthlyPay(2010000,120000),{name:'가상 수당',amount:3000}]);
  await p.getByRole('button',{name:'CLINIC 급여 새로고침'}).click();
  await review.getByText(/가상수당 · 세무사/).waitFor();
  await p.evaluate(lines=>{window.payrollEdits.one=lines;},monthlyPay(2010000,120000));
  await p.getByRole('button',{name:'CLINIC 급여 새로고침'}).click();
  await review.getByRole('heading',{name:'해결된 차이 5건'}).waitFor();
  await review.getByText('가상수당',{exact:true}).waitFor();
});

test('after resolving a duplicate the return control opens and focuses only the original row',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.getByLabel('급여 대상 월').fill('2026-11');
 await p.evaluate(()=>{
  window.extraPayroll=[
   {id:'two',name:'원본 선택 대상',stage:'초안',earnings:[{name:'기본급',amount:800}],deductions:[]},
   {id:'three',name:'별도 일치 직원',stage:'초안',earnings:[{name:'기본급',amount:150}],deductions:[]}
  ];
 });
 await p.getByLabel('또는 성명 열이 있는 표 붙여넣기').fill('성명,기본급,건강보험\n가상 직원,2000000,50000\n다른 원본,800,\n별도 일치 직원,150,');
 await p.getByRole('button',{name:'붙여넣은 표 불러오기'}).click();
 await p.locator('[data-pro=pay-match-1]').selectOption('one');
 await p.locator('[data-pay-source-row="0"]').getByRole('button',{name:'원본 2행 보기'}).click();
 await p.locator('[data-pro=pay-match-1]').selectOption('two');
 await p.getByRole('button',{name:'이전 위치로 돌아가기'}).click();
 assert.equal(await p.locator('[data-pay-source-row]').count(),1);
 assert.equal(await p.locator('[data-pro=pay-match-0]').evaluate(el=>document.activeElement===el),true);
});

test('a wrong-month import leaves the comparison intact and replacing the right month can be undone',async t=>{
 const p=await screen(t,'paycompare',390,true),month='2026-11';
 await p.getByLabel('급여 대상 월').fill(month);
 const upload=p.getByLabel('세무사 급여대장 PDF·CSV');
 const file=(name,text)=>({name,mimeType:'text/csv',buffer:Buffer.from(text)});
 await upload.setInputFiles(file('first.csv','귀속월,2026-11\n성명,기본급,건강보험\n가상 원본 직원,2010000,50000'));
 await p.locator('[data-pro=pay-match-0]').selectOption('one');
 await p.getByRole('button',{name:'가상 직원 월별 급여 열기',exact:true}).click();
 await p.waitForFunction(()=>reviewVisits.length===1);
 await p.evaluate(()=>{window.payrollEdits.one=[{name:'기본급',amount:2010000}];});
 await p.evaluate(month=>proView.open(month,{returning:true}),month);
 const review=p.getByRole('region',{name:'수정 후 재대조'});
 await review.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 const reads=await p.evaluate(()=>calls.filter(([path])=>path.includes('/payroll?')).length);
 await upload.setInputFiles(file('other-month.csv','귀속월,2026-12\n성명,기본급\n가상 직원,1200000'));
 await p.getByRole('alert').filter({hasText:'원본 대상 월(2026-12)이 선택한 월(2026-11)과 다릅니다'}).waitFor();
 await p.getByText(/불러온 자료 first\.csv/).waitFor();
 await review.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(([path])=>path.includes('/payroll?')).length),reads);
 await upload.setInputFiles(file('replacement.csv','귀속월,2026-11\n성명,기본급,건강보험\n다른 원본 직원,2050000,50000'));
 await p.getByText(/불러온 자료 replacement\.csv/).waitFor();
 await p.locator('[data-pro=pay-match-0]').selectOption('one');
 await review.getByText(/원본 또는 직원 연결이 바뀌었습니다/).waitFor();
 assert.equal(await p.getByRole('alert').count(),0);
 await p.getByLabel('급여 대상 월').fill('2026-12');
 assert.equal(await p.getByRole('button',{name:'이전 자료로 되돌리기'}).count(),0);
 await p.getByLabel('급여 대상 월').fill(month);
 await review.getByText(/원본 또는 직원 연결이 바뀌었습니다/).waitFor();
 await p.evaluate(()=>{window.payrollFailure=503;});
 await p.getByRole('button',{name:'이전 자료로 되돌리기'}).click();
 await p.getByText(/불러온 자료 first\.csv/).waitFor();
 await p.getByRole('status').filter({hasText:'이전 자료와 직원 연결을 복원했습니다. 최신 급여 조회에 실패했으니 같은 화면에서 다시 시도해주세요.'}).waitFor();
 const retry=p.getByRole('button',{name:'CLINIC 급여 조회 다시 시도'});
 assert.equal(await retry.evaluate(el=>document.activeElement===el),true);
 await retry.click();
 await review.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 await p.getByRole('button',{name:'일치 항목 보기 (1건)'}).click();
 assert.equal(await p.locator('[data-pro=pay-match-0]').inputValue(),'one');
 assert.equal(await p.getByRole('button',{name:'이전 자료로 되돌리기'}).count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method!=='GET').length),0);
});

for(const width of [390,1280])test('payroll reviews stay with each employee across edits, link changes and safe file reordering '+width,async t=>{
 const p=await screen(t,'paycompare',width,true),month='2026-11';
 await p.getByLabel('급여 대상 월').fill(month);
 await p.evaluate(()=>{
  window.extraPayroll=[
   {id:'two',name:'가상 직원 B',stage:'초안',earnings:[{name:'기본급',amount:200}],deductions:[]},
   {id:'three',name:'가상 직원 C',stage:'초안',earnings:[{name:'기본급',amount:700}],deductions:[]}
  ];
 });
 const input=p.getByLabel('또는 성명 열이 있는 표 붙여넣기'),load=p.getByRole('button',{name:'붙여넣은 표 불러오기'});
 await input.fill('성명,기본급,건강보험\n가상 원본 A,2010000,50000\n가상 직원 B,250,\n가상 직원 C,700,');
 await load.click();
 const pick=index=>p.locator('[data-pro="pay-match-'+index+'"]');
 await pick(0).selectOption('one');
 const reviews=p.getByRole('region',{name:'수정 후 재대조'});
 const reviewOf=name=>reviews.locator('.cpro-card').filter({has:p.getByRole('heading',{name:name+' · '+month+' 재대조'})});
 const first=reviewOf('가상 직원'),second=reviewOf('가상 직원 B');
 for(const [name,id,amount,count] of [['가상 직원','one',2010000,1],['가상 직원 B','two',250,2]]){
  await p.getByRole('button',{name:name+' 월별 급여 열기',exact:true}).click();
  await p.waitForFunction(expected=>reviewVisits.length===expected,count);
  await p.evaluate(({id,amount})=>{window.payrollEdits[id]=[{name:'기본급',amount}];},{id,amount});
  await p.evaluate(month=>proView.open(month,{returning:true}),month);
  await reviewOf(name).getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 }
 await first.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 await p.getByRole('button',{name:'일치 항목 보기 (3건)'}).click();
 await pick(2).selectOption('two');
 await second.getByText('원본 또는 직원 연결이 바뀌었습니다.',{exact:false}).waitFor();
 await first.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 assert.equal(await second.getByRole('heading',{name:/해결된 차이/}).count(),0);
 await pick(2).selectOption('three');
 await second.getByRole('button',{name:'현재 연결로 재대조'}).click();
 await second.getByRole('heading',{name:'남은 차이 0건'}).waitFor();
 await input.fill('성명,건강보험,기본급\n가상 직원 B,,250\n가상 원본 A,50000,2010000\n가상 직원 C,,700');
 await load.click();
 await p.getByText('이전에 확인한 직원 연결 2건을 유지했습니다.').waitFor();
 await first.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 await second.getByRole('heading',{name:'남은 차이 0건'}).waitFor();
 await p.getByLabel('급여 대상 월').fill('2026-12');
 assert.equal(await reviews.count(),0);
 await p.getByLabel('급여 대상 월').fill(month);
 await first.getByRole('heading',{name:'해결된 차이 3건'}).waitFor();
 await second.getByRole('heading',{name:'남은 차이 0건'}).waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method!=='GET').length),0);
});

test('supported PDF is parsed locally with no payroll-file network upload',async t=>{
 const p=await screen(t,'paycompare',1280),render=await browser.newPage();
 try{
  await render.setContent('<style>body{font-family:"Malgun Gothic",sans-serif}.grid{display:grid;grid-template-columns:70px 80px 110px 110px 110px 110px 110px 110px;width:830px;font-size:12px}span{padding:2px}</style>'+
   '<p>2026년 11월분 근로소득 급여대장</p><div class="grid"><span>사원번호</span><span>성명</span><span>기본급</span><span>식대</span><span>국민연금</span><span>건강보험</span><span>고용보험</span><span>소득세</span>'+
   '<span>입사일</span><span>직급</span><span></span><span></span><span></span><span></span><span></span><span>공제합계</span>'+
   '<span>퇴사일</span><span>부서</span><span></span><span>지급합계</span><span></span><span></span><span></span><span>차인지급액</span>'+
   '<span>1</span><span>가상 직원</span><span>2,000,000</span><span>150,000</span><span>2,000</span><span>1,000</span><span>3,000</span><span>4,000</span>'+
   '<span>2025-01-01</span><span></span><span></span><span></span><span></span><span></span><span></span><span>10,000</span>'+
   '<span></span><span></span><span></span><span>2,150,000</span><span></span><span></span><span></span><span>2,140,000</span></div>');
  const pdf=await render.pdf({landscape:true,format:'A4'});
  await p.getByLabel('급여 대상 월').fill('2026-11');
  await p.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:pdf});
  await p.getByText(/synthetic\.pdf · 1명/).waitFor();
  await p.getByText('원본 대상 월 2026-11',{exact:true}).waitFor();
  await p.getByRole('table').waitFor();
  await p.locator('[data-pro=pay-match-0]').selectOption('');
  await p.getByText(/원본 1쪽 · 급여 행 1 · 사원번호 1 · 지급합계 2,150,000원/).waitFor();
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method!=='GET').length),0);
 }finally{await render.close();}
});

test('CARESTEP NOTE starts the next visit using an offered intake and keeps previous records and drafts',async t=>{
 const p=await screen(t,'visitdraft',390,false,false,true);
 const input=p.getByLabel('진료 내용',{exact:true});
 const continued=p.getByRole('button',{name:'작성 중인 진료노트 이어쓰기'});
 await input.fill('이전 가상 진료 내용');
 await continued.click();
 assert.equal(await input.inputValue(),'이전 가상 진료 내용');
 await p.getByRole('button',{name:'입력 내용을 초안으로 정리'}).click();
 await p.getByLabel(/수의사가 진료 기록/).check();
 await p.getByRole('button',{name:'수의사 확인 기록 저장',exact:true}).click();
 await p.getByText('수의사 확인 기록을 저장했습니다.',{exact:true}).waitFor();
 await p.evaluate(()=>{
  window.noteIntakeLookupError=503;
  window.testNoteIntakes=[
   {id:'second-visit',date:'2026-12-17',submittedAt:'2026-12-17T01:00:00Z',current:true,text:'새 방문 문진',addenda:[
    {id:'ia-first',submittedAt:'2026-12-17T02:00:00Z',text:'선택할 가상 답변'},
    {id:'ia-second',submittedAt:'2026-12-17T03:00:00Z',text:'선택하지 않을 가상 답변'}
   ]},
   {id:'previous-visit',date:'2026-12-16',current:false,text:'이전 방문 문진'}
  ];
 });
 await p.getByRole('button',{name:'오늘 진료노트 시작'}).click();
 assert.equal(await input.inputValue(),'');
 await p.getByText(/사전문진을 불러오지 못했습니다/).waitFor();
 await p.getByRole('button',{name:'사전문진 다시 조회',exact:true}).click();
 const intake=p.getByText('새 방문 문진',{exact:true});
 await intake.waitFor();
 assert.equal(await p.getByText('이전 방문 문진',{exact:true}).isVisible(),false);
 assert.equal(await input.inputValue(),'');
 await p.getByRole('button',{name:'진료 내용에 추가',exact:true}).click();
 assert.match(await input.inputValue(),/새 방문 문진/);
 const apply=p.getByRole('button',{name:'선택한 추가 답변 넣기',exact:true});
 assert.equal(await apply.isDisabled(),true);
 const first=p.locator('[data-intake-addendum="ia-first"]');
 assert.match(await first.locator('..').innerText(),/11:00/);
 await first.check();
 await apply.click();
 assert.match(await input.inputValue(),/새 방문 문진[\s\S]*선택할 가상 답변/);
 assert.doesNotMatch(await input.inputValue(),/선택하지 않을 가상 답변/);
 const undo=p.getByRole('button',{name:'이 답변 가져오기 되돌리기',exact:true});
 await input.fill((await input.inputValue())+'\n\n직접 작성해 보존할 문장');
 await undo.click();
 assert.match(await input.inputValue(),/새 방문 문진[\s\S]*직접 작성해 보존할 문장/);
 assert.doesNotMatch(await input.inputValue(),/선택할 가상 답변/);
 await first.check();await apply.click();
 const amended='직접 입력한 앞쪽 문단\n\n'.repeat(26)+(await input.inputValue()).replace('선택할 가상 답변','수의사가 직접 다듬은 답변');
 await input.fill(amended);
 await input.evaluate(el=>el.setSelectionRange(0,0));
 await undo.click();
 const comparison=p.getByRole('region',{name:'가져온 답변 비교',exact:true});
 assert.match(await comparison.innerText(),/선택할 가상 답변/);
 assert.match(await comparison.getByRole('region',{name:'현재 진료 내용',exact:true}).innerText(),/수의사가 직접 다듬은 답변/);
 const editAnswer=comparison.getByRole('button',{name:'진료 내용 직접 수정',exact:true});
 await editAnswer.click();
 assert.equal(await input.evaluate(el=>el.selectionStart),amended.indexOf('수의사가 직접 다듬은 답변'));
 assert.ok(await input.evaluate(el=>el.scrollTop)>0);
 assert.equal(await input.inputValue(),amended);
 const heading=amended.split('\n').find(line=>line.startsWith('[사전문진 추가 답변'));
 await input.fill(amended+'\n\n'+heading+'\n제목이 같은 다른 문단');
 await input.evaluate(el=>el.setSelectionRange(0,0));
 await editAnswer.click();
 assert.equal(await input.evaluate(el=>el.selectionStart),0);
 await input.fill(amended);
 const prior=await input.inputValue();
 await comparison.getByRole('button',{name:'문장은 유지하고 가져옴 표시만 해제',exact:true}).click();
 assert.equal(await input.inputValue(),prior);
 await first.check();await apply.click();
 await p.getByText(/임시저장 완료/).waitFor();
 assert.deepEqual(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('fixture-visit-server'))['synthetic-case'].draft.intakeAddendumIds),['ia-first']);
 await p.getByRole('button',{name:/기록 열기/}).click();
 await p.getByRole('heading',{name:'저장한 진료노트',exact:true}).waitFor();
 assert.equal(await p.locator('dd').filter({hasText:'이전 가상 진료 내용'}).count(),2);
 await p.getByRole('button',{name:'작성 중인 초안으로 돌아가기'}).click();
 assert.match(await input.inputValue(),/새 방문 문진/);
});
for(const width of [390,1280])test('CARESTEP NOTE compares the current source and draft and preserves final review at '+width,async t=>{
 const p=await screen(t,'visitdraft',width,false,false,true);
 const input=p.getByLabel('진료 내용',{exact:true}),output=p.getByLabel('미분류 진료 메모',{exact:true});
 const approval=p.getByLabel(/수의사가 진료 기록/),seal=p.getByRole('button',{name:'수의사 확인 기록 저장'});
 await input.fill('이전 가상 원문');
 await p.getByRole('button',{name:'입력 내용을 초안으로 정리'}).click();
 await input.fill('고친 가상 원문');
 assert.equal(await output.inputValue(),'이전 가상 원문');
 await p.getByText('원문 변경됨',{exact:true}).waitFor();
 assert.equal(await approval.isDisabled(),true);
 await p.getByText(/임시저장 완료/).waitFor();
 await p.reloadVisit();
 await p.getByText('원문 변경됨',{exact:true}).waitFor();
 assert.equal(await output.inputValue(),'이전 가상 원문');
 const sourcePane=p.getByRole('region',{name:'현재 원문',exact:true});
 const draftPane=p.getByRole('region',{name:'현재 초안',exact:true});
 assert.match(await sourcePane.innerText(),/고친 가상 원문/);
 assert.match(await draftPane.innerText(),/이전 가상 원문/);
 const [sourceRect,draftRect]=await Promise.all([sourcePane.boundingBox(),draftPane.boundingBox()]);
 if(width===390)assert.ok(draftRect.y>sourceRect.y);
 else assert.ok(draftRect.x>sourceRect.x);
 await output.fill('의료진이 고친 초안');
 assert.match(await draftPane.innerText(),/의료진이 고친 초안/);
 assert.equal(await output.evaluate(el=>document.activeElement===el),true);
 assert.equal(await seal.isDisabled(),true);
 await p.getByRole('button',{name:'현재 원문과 초안 대조 완료'}).click();
 assert.equal(await seal.isDisabled(),true);
 await p.getByText(/임시저장 완료/).waitFor();
 await p.reloadVisit();
 await p.getByText('원문과 초안 비교 다시 보기',{exact:true}).click();
 assert.match(await sourcePane.innerText(),/고친 가상 원문/);
 assert.match(await draftPane.innerText(),/의료진이 고친 초안/);
 assert.equal(await seal.isDisabled(),true);
 await approval.check();
 assert.equal(await seal.isEnabled(),true);
});
test('ledger waits for manager confirmation and resumes an eligible draft after a subsequent month lookup retry',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.evaluate(async()=>{
  proView.dispose();
  window.probeWrites=[];window.probeLinks=[];window.probeRevision=0;window.probeReadFail=false;window.probePauses=[];
  const id='person-1',name='가상 직원',drafts={};
  const linksFor=month=>{
   const latest=probeLinks.filter(link=>link.month<=month).at(-1);
   return {linkRevision:probeRevision,links:latest&&!latest.pausedMonth?[latest]:[],pausedLinks:latest?.pausedMonth?[latest]:[]};
  };
  const adapter={identity:()=>1,ready:()=>true,clinicName:()=> '가상 병원',canImportPayroll:()=>true,
   request:async (route,opts={})=>{
    const url=new URL(route,'http://localhost'),month=url.searchParams.get('month');
    if(url.pathname==='/clinic-pro/access')return {available:true,payroll:true};
    if(url.pathname==='/clinic-pro/payroll'){
     if(opts.method==='PUT'){
      const b=JSON.parse(opts.body);
      if(b.confirmed!==true)throw Error('Explicit confirmation required');
      if(b.action==='pause'){
       probePauses.push({month,revision:b.revision});
       if(window.probePauseConflict){
        window.probePauseConflict=false;window.probeRevision++;
        throw Object.assign(Error('다른 관리자가 가상 직원 연결을 바꿨습니다.'),{status:409});
       }
      }
      probeLinks.push({sourceName:b.sourceName.replace(/\s/g,''),number:b.number,month,
       ...(b.action==='pause'?{pausedMonth:month}:{personId:b.personId,
        personName:b.personId===id?name:window.probeOtherEmployee.name,confirmedMonth:month})});
      window.probeRevision++;
      return linksFor(month);
     }
     if(window.probeReadFail){window.probeReadFail=false;throw Object.assign(Error('가상 최초 조회 오류'),{status:503});}
     if(window.probeTargetFail===month){
      window.probeTargetFail='';
      throw Object.assign(Error('가상 중지 시작 월 조회 실패'),{status:503});
     }
     const draft=drafts[month]||window.probePriorDrafts?.[month];
     return {month,...linksFor(month),items:[{id,name,job:'가상 원무팀',stored:true,stage:draft?'초안':'미작성',earnings:draft?.earnings||[],deductions:draft?.deductions||[]},
      ...(window.probeOtherEmployee?[window.probeOtherEmployee]:[])]};
    }
    if(opts.method==='POST'){
     const body=JSON.parse(opts.body),source=body.accountantSource;
     const {links,pausedLinks}=linksFor(body.month);
     const same=link=>link.number===source.number&&link.sourceName===source.sourceName;
     const active=links.find(same),currentName=body.id===id?name:window.probeOtherEmployee.name;
     if(pausedLinks.some(same)||(active?.personId||'')!==source.expectedPersonId||(active?.personName||'')!==source.expectedPersonName||
      (active?.personId===body.id&&active.personName!==currentName))
      throw Object.assign(Error('직원 연결 변경'),{status:409,details:{code:'PAYROLL_EMPLOYEE_LINK_CHANGED'}});
     drafts[body.month]=body.draft;probeWrites.push({id:body.id,month:body.month});return {ok:true};
    }
    if(url.pathname==='/personnel'){
     const draft=drafts[month]||window.probePriorDrafts?.[month]||null;
     if(month)return {manager:true,month,revision:Number(Boolean(draft)),draft,versions:[],preparation:{token:'fixture'}};
     return {manager:true,stored:true,revision:1,card:{id:url.searchParams.get('id')}};
    }
    throw Error('Unexpected synthetic route: '+route);
   }
  };
  window.proView=ClinicProWorkflows.mount(document.getElementById('work'),adapter,'paycompare');
  await window.proView.open('2026-11');
 });
 const upload=p.getByLabel('세무사 급여대장 PDF·CSV'),month=p.getByLabel('급여 대상 월');
 const importLedger=(period,number='S01')=>upload.setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(
  '귀속연월,'+period+'\n성명,사원번호,기본급,건강보험료,지급합계,공제합계,차인지급액\n가상 직원,'+number+',2000000,50000,2000000,50000,1950000')});
 await importLedger('2026-11');
 const confirm=p.getByRole('button',{name:'연결 확인 · 다음 달에도 사용',exact:true});
 await confirm.waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),0);
 assert.equal(await p.evaluate(()=>probeLinks.length),0);
 await confirm.click();
 await p.getByText('명세서 초안에 저장했습니다.',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>probeLinks.length),1);
 await month.fill('2026-12');
 await p.evaluate(()=>{window.probeReadFail=true;});
 await importLedger('2026-12');
 await p.getByText('가상 최초 조회 오류',{exact:true}).waitFor();
 await p.getByRole('button',{name:'CLINIC 급여 조회 다시 시도',exact:true}).click();
 await p.getByText('명세서 초안에 저장했습니다.',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>probeWrites),[{id:'person-1',month:'2026-11'},{id:'person-1',month:'2026-12'}]);
 assert.match(await p.locator('[data-pay-draft-progress]').innerText(),/반영 완료\s+1건/);
 await month.fill('2027-01');
 await importLedger('2027-01','S02');
 await confirm.waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),2);
 await month.fill('2027-02');
 await p.evaluate(()=>{window.probeReadFail=true;});
 await importLedger('2027-02');
 await p.getByText('가상 최초 조회 오류',{exact:true}).waitFor();
 await month.fill('2027-03');
 await month.fill('2027-02');
 await p.getByText('명세서 초안에 저장했습니다.',{exact:true}).waitFor();
 assert.match(await p.locator('[data-pay-draft-progress]').innerText(),/반영 완료\s+1건/);
 assert.deepEqual(await p.evaluate(()=>probeWrites.map(write=>write.month)),['2026-11','2026-12','2027-02']);
 await p.getByRole('button',{name:'CLINIC 급여 새로고침',exact:true}).click();
 await p.getByText('2027-02 CLINIC 급여 1명 조회 완료',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),3);
 await month.fill('2027-03');
 await p.evaluate(()=>{window.probeReadFail=true;});
 await importLedger('2027-03');
 await p.getByText('가상 최초 조회 오류',{exact:true}).waitFor();
 await importLedger('2027-04');
 const dismiss=p.getByRole('button',{name:'다른 월 자료 닫기',exact:true});
 await dismiss.waitFor();
 await p.getByRole('button',{name:'CLINIC 급여 조회 다시 시도',exact:true}).click();
 await p.getByText('2027-03 CLINIC 급여 1명 조회 완료',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),3);
 await dismiss.click();
 await p.getByText('명세서 초안에 저장했습니다.',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>probeWrites.map(r=>r.month)),['2026-11','2026-12','2027-02','2027-03']);
 await p.getByRole('button',{name:/일치 항목 보기/}).click();
 await p.getByText('자동 연결 재사용 중지',{exact:true}).click();
 const startMonth=p.getByLabel('중지 시작 월',{exact:true}),pause=p.getByRole('button',{name:'지정한 월부터 재사용 중지',exact:true});
 await p.getByText(/2027-03의 최신 상태/).waitFor();
 await p.evaluate(()=>{window.probeTargetFail='2027-05';});
 await startMonth.focus();
 await startMonth.fill('2027-05');
 await p.getByText(/2027-05의 최신 연결을 조회하지 못했습니다/).waitFor();
 await p.waitForFunction(()=>document.activeElement?.matches('[data-pay-pause-month]'));
 assert.equal(await startMonth.inputValue(),'2027-05');
 assert.equal(await pause.isDisabled(),true);
 await startMonth.fill('2027-04');
 await p.getByText(/2027-04의 최신 상태/).waitFor();
 await p.waitForFunction(()=>document.activeElement?.matches('[data-pay-pause-month]'));
 assert.equal(await startMonth.inputValue(),'2027-04');
 await p.evaluate(()=>{window.probePauseConflict=true;window.probeTargetFail='2027-04';});
 await pause.click();
 await p.getByText('2027-04의 최신 연결을 조회하지 못했습니다. 같은 화면에서 다시 조회해주세요.',{exact:true}).waitFor();
 assert.equal(await startMonth.inputValue(),'2027-04');
 assert.equal(await startMonth.isVisible(),true);
 assert.equal(await pause.isDisabled(),true);
 assert.equal(await p.evaluate(()=>probePauses.length),1);
 const retryPause=p.getByRole('button',{name:'중지 시작 월 다시 조회',exact:true});
 await p.evaluate(()=>{window.probeTargetFail='2027-04';});
 await retryPause.focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>window.probeTargetFail===''&&document.activeElement?.matches('[data-pro-action="pay-check-pause"]:enabled'));
 assert.equal(await startMonth.inputValue(),'2027-04');
 assert.equal(await pause.isDisabled(),true);
 await p.keyboard.press('Enter');
 const result=p.getByText(/2027-04의 최신 상태/);
 await result.waitFor();
 await p.waitForFunction(()=>document.activeElement?.matches('[data-pay-pause-notice]'));
 assert.equal(await startMonth.inputValue(),'2027-04');
 assert.equal(await pause.isEnabled(),true);
 await pause.click();
 await p.getByText('2027-04부터 직원 연결 재사용을 중지했습니다.',{exact:true}).waitFor();
 const attempts=await p.evaluate(()=>probePauses);
 assert.deepEqual(attempts.map(attempt=>attempt.month),['2027-04','2027-04']);
 assert.equal(attempts[1].revision,attempts[0].revision+1);
 await month.fill('2027-04');
 await importLedger('2027-04');
 await p.getByText(/2027-04부터 자동 연결 재사용 중지/).waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),4);
 await p.getByRole('button',{name:'관리자 재확인 · 연결 다시 사용',exact:true}).click();
 await p.getByText('명세서 초안에 저장했습니다.',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>probeWrites.map(r=>r.month)),['2026-11','2026-12','2027-02','2027-03','2027-04']);
 await month.fill('2027-05');
 await p.evaluate(()=>{window.probeReadFail=true;});
 await importLedger('2027-05');
 await p.getByText('가상 최초 조회 오류',{exact:true}).waitFor();
 await importLedger('2027-06');
 await dismiss.waitFor();
 await p.getByRole('button',{name:'CLINIC 급여 조회 다시 시도',exact:true}).click();
 await p.getByText('2027-05 CLINIC 급여 1명 조회 완료',{exact:true}).waitFor();
 await p.evaluate(()=>{
  window.probeLinks.push({sourceName:'가상직원',number:'S01',month:'2027-05',pausedMonth:'2027-05'});
  window.probeRevision++;
 });
 await dismiss.click();
 await p.getByText('직원 연결이 변경되어 이 행의 급여 반영을 보류했습니다.',{exact:true}).waitFor();
 await p.getByText(/2027-05부터 자동 연결 재사용 중지/).waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),5);
 await month.fill('2027-06');
 await p.evaluate(()=>{
  window.probeLinks.push({sourceName:'가상직원',number:'S01',month:'2027-06',confirmedMonth:'2027-06',personId:'person-1',personName:'가상 직원'});
  window.probeRevision++;window.probeReadFail=true;
 });
 await importLedger('2027-06');
 await p.getByText('가상 최초 조회 오류',{exact:true}).waitFor();
 await importLedger('2027-07');
 await dismiss.waitFor();
 await p.getByRole('button',{name:'CLINIC 급여 조회 다시 시도',exact:true}).click();
 await p.getByText('2027-06 CLINIC 급여 1명 조회 완료',{exact:true}).waitFor();
 await p.evaluate(()=>{
  window.probeOtherEmployee={id:'person-2',name:'가상 직원',job:'가상 진료팀',stored:true,stage:'미작성',earnings:[],deductions:[]};
  window.probeLinks.push({sourceName:'가상직원',number:'S01',month:'2027-06',confirmedMonth:'2027-06',personId:'person-2',personName:'가상 직원'});
  window.probeRevision++;
 });
 await dismiss.click();
 const held=p.getByRole('region',{name:'변경된 직원 연결 비교',exact:true});
 await held.getByText('가상 직원 · 가상 진료팀 · person-2 · 2027-06 확인',{exact:true}).waitFor();
 assert.equal(await held.getByText('가상 직원 · 가상 원무팀 · person-1',{exact:true}).isVisible(),true);
 assert.equal(await held.getByText('2027-06',{exact:true}).isVisible(),true);
 await p.evaluate(()=>{window.probeOtherEmployee.name='정정한 가상 직원';});
 await p.getByRole('button',{name:'CLINIC 급여 새로고침',exact:true}).click();
 await held.getByText('현재 인사카드 이름',{exact:true}).waitFor();
 assert.equal(await held.getByText('연결 확인 당시 직원',{exact:true}).isVisible(),true);
 assert.equal(await held.getByText('가상 직원 · 가상 진료팀 · person-2 · 2027-06 확인',{exact:true}).isVisible(),true);
 assert.equal(await held.getByText('정정한 가상 직원 · 가상 진료팀',{exact:true}).isVisible(),true);
 assert.equal(await held.getByText('2027-06',{exact:true}).isVisible(),true);
 assert.equal(await p.evaluate(()=>probeWrites.length),5);

 // The newer file still uses the old name, now shared by a different employee.
 await p.evaluate(()=>{
  window.probePriorDrafts={'2027-07':{note:'기존 급여 메모',earnings:[{name:'기본급',amount:1800000}],deductions:[]}};
 });
 await month.fill('2027-07');
 await importLedger('2027-07');
 const row=p.locator('[data-pay-source-row="0"]');
 const renamed=row.getByRole('region',{name:'직원 이름 정정 비교',exact:true});
 await renamed.getByText('가상 직원 · 가상 진료팀 · person-2 · 2027-06 확인',{exact:true}).waitFor();
 assert.equal(await renamed.getByText('정정한 가상 직원 · 가상 진료팀',{exact:true}).isVisible(),true);
 const person=row.getByLabel('CLINIC 직원');
 assert.equal(await person.inputValue(),'');
 const reconfirm=row.getByRole('button',{name:'정정된 직원 연결 확인 · 다음 달에도 사용',exact:true});
 assert.equal(await reconfirm.count(),0);
 await person.selectOption('person-2');
 await p.getByRole('button',{name:'확인된 직원 초안 다시 확인',exact:true}).click();
 assert.equal(await p.evaluate(()=>probeWrites.length),5);
 await reconfirm.click();
 await p.getByText('기존 초안과 다른 항목입니다.',{exact:false}).waitFor();
 assert.equal(await p.evaluate(()=>probeWrites.length),5);
 assert.equal(await p.getByRole('checkbox',{name:/기본급/}).isChecked(),false);
 assert.deepEqual(await p.evaluate(()=>probeLinks.filter(link=>link.number==='S01'&&link.personId==='person-2').map(({month,personName})=>[month,personName])),
  [['2027-06','가상 직원'],['2027-07','정정한 가상 직원']]);
});
