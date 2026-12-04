const {test,before,after}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let server,browser,url;
before(async()=>{server=http.createServer((req,res)=>{const f=path.join(root,new URL(req.url,'http://local').pathname.slice(1)||'index.html');try{res.setHeader('Content-Type',f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(f));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function fixture(t,width){const p=await browser.newPage({viewport:{width,height:900}});t.after(()=>p.close());await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url);await p.evaluate(()=>{
  saasPermission=()=>true;window.calls=[];window.confirmations=[];window.accept=false;window.confirm=m=>{confirmations.push(m);return accept;};
  saasRequest=async(u,o)=>{calls.push({u,...o});return {journey:{id:'synthetic-plan'}};};loadPatientJourneys=async()=>{};renderPatientJourneyBuilder=()=>{};
  window.reviewPlan={id:'synthetic-plan',name:'검증용 계획',category:'기타',species:'dog,cat',description:'가상 자료',stages:[{day:1,title:'상태 확인',focus:'',redFlag:'',checks:['확인'],calendar:true,message:true,survey:false}]};
  window.setReviewValue=(id,value)=>{const el=$(id);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};
  window.caseBefore=JSON.stringify(caseInfo);window.planBefore=JSON.stringify(reviewPlan);openPatientJourneyEditor(reviewPlan);
});return p;}
for(const width of [390,1440]){
test('name validation fits the visible editor and stage selections restore cleanly '+width,async t=>{const p=await fixture(t,width);await p.evaluate(()=>{
  $('loginView').classList.add('hidden');$('appView').classList.remove('hidden');document.querySelectorAll('.view').forEach(el=>el.classList.remove('active-view'));
  for(let el=$('patientJourneyEditor');el&&el!==document.body;el=el.parentElement){el.classList.remove('hidden');if(el.classList.contains('view'))el.classList.add('active-view');if(el.tagName==='DETAILS')el.open=true;}
  setReviewValue('journeyEditName','');
  $('followupGuideStep2Body').classList.add('active','show-plan-browser');$('patientJourneyPanel').classList.add('guide-show-advanced');
});assert.equal(await p.locator('#journeyEditNameHint').isVisible(),true);const box=await p.locator('#journeyEditName').boundingBox();assert.ok(box.width>100&&box.x>=0&&box.x+box.width<=width+1);const r=await p.evaluate(()=>{setReviewValue('journeyEditName','검증용 계획');const box=$('patientJourneyEditor').querySelector('.journey-stage-message');box.click();const enabled=!$('saveJourneyEditor').disabled;box.click();return {enabled,restored:$('saveJourneyEditor').disabled};});assert.deepEqual(r,{enabled:true,restored:true});});
test('unchanged and restored plan never writes or asks to close '+width,async t=>{const p=await fixture(t,width);const r=await p.evaluate(async()=>{
  const initial=$('saveJourneyEditor').disabled;await savePatientJourneyEditor();setReviewValue('journeyEditDescription','수정');const changed=!$('saveJourneyEditor').disabled;setReviewValue('journeyEditDescription','가상 자료');const restored=$('saveJourneyEditor').disabled;await savePatientJourneyEditor();$('closeJourneyEditor').click();return {initial,changed,restored,calls:calls.length,confirmations:confirmations.length,closed:patientJourneyEditorDraft===null};
});assert.deepEqual(r,{initial:true,changed:true,restored:true,calls:0,confirmations:0,closed:true});});
test('cancel close retains every edit; explicit discard leaves stored plan and patient unchanged '+width,async t=>{const p=await fixture(t,width);const r=await p.evaluate(()=>{
  setReviewValue('journeyEditName','수정 계획');setReviewValue('journeyEditDescription','미저장 설명');$('addJourneyStage').click();$('closeJourneyEditor').click();const retained={name:$('journeyEditName').value,description:$('journeyEditDescription').value,count:patientJourneyEditorDraft.stages.length};accept=true;$('closeJourneyEditor').click();return {retained,closed:patientJourneyEditorDraft===null,confirmations:confirmations.length,calls:calls.length,stored:JSON.stringify(reviewPlan)===planBefore,patient:JSON.stringify(caseInfo)===caseBefore};
});assert.deepEqual(r,{retained:{name:'수정 계획',description:'미저장 설명',count:2},closed:true,confirmations:2,calls:0,stored:true,patient:true});});
test('empty and whitespace names cannot save or fall back to the old name '+width,async t=>{const p=await fixture(t,width);for(const value of ['','   ']){const r=await p.evaluate(async value=>{
  setReviewValue('journeyEditName',value);await savePatientJourneyEditor();return {disabled:$('saveJourneyEditor').disabled,name:patientJourneyEditorDraft.name,hint:!$('journeyEditNameHint').classList.contains('hidden'),calls:calls.length,focused:document.activeElement===$('journeyEditName')};
},value);assert.equal(r.disabled,true);assert.equal(r.name,value);assert.equal(r.hint,true);assert.equal(r.calls,0);}
const r=await p.evaluate(()=>{setReviewValue('journeyEditName','검증용 계획');return {disabled:$('saveJourneyEditor').disabled,hint:$('journeyEditNameHint').classList.contains('hidden')};});assert.deepEqual(r,{disabled:true,hint:true});});
test('adding then removing a stage restores unchanged state '+width,async t=>{const p=await fixture(t,width);const r=await p.evaluate(()=>{
  $('addJourneyStage').click();const added=!$('saveJourneyEditor').disabled;$('patientJourneyEditor').querySelector('[data-remove-journey-stage="1"]').click();const restored=$('saveJourneyEditor').disabled;$('closeJourneyEditor').click();return {added,restored,confirmations:confirmations.length};
});assert.deepEqual(r,{added:true,restored:true,confirmations:0});});
test('actual save writes once and preserves unrelated stored and patient data '+width,async t=>{const p=await fixture(t,width);const r=await p.evaluate(async()=>{
  setReviewValue('journeyEditDescription','새 설명');await savePatientJourneyEditor();return {calls:calls.map(x=>({method:x.method,body:JSON.parse(x.body)})),closed:patientJourneyEditorDraft===null,stored:JSON.stringify(reviewPlan)===planBefore,patient:JSON.stringify(caseInfo)===caseBefore};
});assert.equal(r.calls.length,1);assert.equal(r.calls[0].method,'PUT');assert.equal(r.calls[0].body.description,'새 설명');assert.equal(r.calls[0].body.name,'검증용 계획');assert.equal(r.calls[0].body.stages[0].checks[0],'확인');assert.equal(r.closed,true);assert.equal(r.stored,true);assert.equal(r.patient,true);});
test('save failure preserves editable draft and no delayed reactivation after restoration '+width,async t=>{const p=await fixture(t,width);await p.evaluate(async()=>{saasRequest=async()=>{throw Error('synthetic failure');};setReviewValue('journeyEditDescription','재시도 설명');await savePatientJourneyEditor();});assert.equal(await p.evaluate(()=>$('journeyEditDescription').value),'재시도 설명');assert.equal(await p.evaluate(()=>$('saveJourneyEditor').disabled),false);await p.evaluate(()=>setReviewValue('journeyEditDescription','가상 자료'));await p.waitForTimeout(1600);assert.equal(await p.evaluate(()=>$('saveJourneyEditor').disabled),true);});
test('pending save prevents duplicate writes and closing '+width,async t=>{const p=await fixture(t,width);const r=await p.evaluate(async()=>{
  saasRequest=async(u,o)=>{calls.push({u,...o});await new Promise(r=>window.finishSave=r);return {journey:{id:'synthetic-plan'}};};setReviewValue('journeyEditDescription','저장할 설명');const pending=savePatientJourneyEditor();await savePatientJourneyEditor();const blocked=!closePatientJourneyEditor(),locked=$('journeyEditDescription').disabled;finishSave();await pending;return {blocked,locked,calls:calls.length,closed:patientJourneyEditorDraft===null};
});assert.deepEqual(r,{blocked:true,locked:true,calls:1,closed:true});});
test('new plan remains creatable and unedited close needs no confirmation '+width,async t=>{const p=await fixture(t,width);const r=await p.evaluate(async()=>{
  closePatientJourneyEditor();openPatientJourneyEditor();const enabled=!$('saveJourneyEditor').disabled;closePatientJourneyEditor();openPatientJourneyEditor();await savePatientJourneyEditor();return {enabled,confirmations:confirmations.length,methods:calls.map(x=>x.method)};
});assert.deepEqual(r,{enabled:true,confirmations:0,methods:['POST']});});
}
