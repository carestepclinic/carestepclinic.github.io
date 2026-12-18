const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync,mkdirSync}=require('node:fs'),{resolve,extname}=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const root=resolve(__dirname,'..');let browser,server,origin;
before(async()=>{server=http.createServer((req,res)=>{try{const path=new URL(req.url,'http://local').pathname.slice(1)||'index.html';res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2'})[extname(path)]||'application/octet-stream');res.end(readFileSync(resolve(root,path)));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
async function page(t,width=1440){const p=await browser.newPage({viewport:{width,height:960}});p.setDefaultTimeout(8000);t.after(()=>p.close());const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin);await p.evaluate(()=>{document.getElementById('loginView').classList.add('hidden');document.getElementById('appView').classList.remove('hidden');document.querySelectorAll('.view').forEach(n=>n.classList.remove('active-view'));document.getElementById('builder').classList.add('active-view');document.getElementById('viewTitle').textContent='안내자료 작성';hospital.name='검증 병원';clinicSetEducationChoice(currentTemplateId);document.getElementById('patientName').value='검증 환자';document.getElementById('guardianName').value='검증 보호자';readCaseInfoFromForm();renderBuilder();renderBuilderContext();setWizardStep(1);document.getElementById('builderMaterialSearch').open=false;});await p.waitForFunction(()=>document.body.classList.contains('builder-guide-active'));return {p,errors};}
for(const width of [390,768,1440])test('all steps readable without horizontal overflow '+width,async t=>{const {p,errors}=await page(t,width);for(let step=1;step<=5;step++){await p.evaluate(s=>setWizardStep(s),step);await p.waitForTimeout(80);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'page step '+step);assert.equal(await p.locator('.builder-controls').evaluate(n=>n.scrollWidth>n.clientWidth+1),false,'controls step '+step);assert.equal(await p.locator('#wizardNext').isVisible(),step<5,JSON.stringify(await p.evaluate(()=>({step:currentWizardStep,inline:document.getElementById('wizardNext').style.cssText,visibility:getComputedStyle(document.getElementById('wizardNext')).visibility}))))}assert.deepEqual(errors,[]);await p.evaluate(()=>setWizardStep(1));mkdirSync(resolve(root,'../builder-flow-review'),{recursive:true});await p.screenshot({path:resolve(root,'../builder-flow-review/step1-'+width+'.png'),fullPage:true});});
test('single patient selection reuses CRM and manual names remain editable',async t=>{const {p}=await page(t);await p.evaluate(()=>{window.patientPick=0;document.getElementById('openPatientCrmPicker').onclick=()=>patientPick++;});assert.equal(await p.locator('.crm-builder-picker').isVisible(),false);await p.locator('#builderPatientChoose').click();assert.equal(await p.evaluate(()=>patientPick),1);await p.evaluate(()=>{document.querySelectorAll('.view').forEach(n=>n.classList.remove('active-view'));document.getElementById('builder').classList.add('active-view');});await p.locator('#builderManualNames summary').click();await p.locator('#patientName').fill('수정 이름');await p.evaluate(()=>readCaseInfoFromForm());await p.locator('#guardianName').fill('보호자 수정');await p.waitForTimeout(100);assert.match(await p.locator('#builderPatientSummary').innerText(),/수정 이름.*보호자 수정/);});
test('builder discharge save captures the full current guide and only writes the selected admission link',async t=>{
 const {p,errors}=await page(t,390);
 await p.evaluate(()=>{
  const patient={id:'p',name:'검증 환자',species:'dog'},record={id:'ward',kind:'admission',patient_id:'p',patient,revision:1,status:'active',body:{title:'합성 입원',careLinks:{}}};
  window.wardDocsFixture={record,writes:[],materials:[],patientId:'p'};
  window.crmCurrentPatient=window.crmMaterialContext=()=>({patientId:wardDocsFixture.patientId,guardianId:'g',patient});
  ClinicConnections.config({ready:()=>true,identity:()=> 'ward-scope',can:()=>true,access:()=>({allowed:true}),request:async(path,options)=>{
   const t=wardDocsFixture;
   if(options?.method==='POST'){
    const data=JSON.parse(options.body);t.writes.push({path,data});
    if(path==='/r61/materials'){t.materials.push({...data,id:'new-discharge',revision:1});return {ok:true,id:'new-discharge'};}
    if(path==='/practice/clinical/cases/ward/events'){
     if(data.revision!==t.record.revision||data.kind!=='connection.links'||data.data.action!=='document')throw Error('Unexpected event');
     t.record.body.careLinks.documents={instructions:{id:data.data.materialId,revision:data.data.materialRevision}};
     t.record.revision++;return {ok:true,id:'ward',revision:t.record.revision};
    }
   }
   if(path.endsWith('/care-materials'))return {patientId:'p',materials:structuredClone(t.materials)};
   if(path==='/practice/clinical/cases/ward')return {item:structuredClone(t.record)};
   throw Error('Unexpected request '+path);
  }});
  const c=ClinicConnections.context('ward',record);
  c.dischargeReturn={identity:'ward-scope',ref:{kind:'ward',id:'ward',patientId:'p'}};
  ClinicConnections.showMaterialReference(c);
  document.getElementById('caseExtra').value='개별 안내의 전체 내용을 입원기록에 저장합니다.';
  setWizardStep(5);
  const rendered=document.getElementById('pdfDocument').innerHTML,output=currentOutput;
  const capture=wardBuilderDischargeDraft();
  wardDocsFixture.snapshotIntact=rendered===document.getElementById('pdfDocument').innerHTML&&output===currentOutput;
  wardDocsFixture.containsPlan=capture.text.includes('개별 안내의 전체 내용을 입원기록에 저장합니다.');
 });
 assert.deepEqual(await p.evaluate(()=>[wardDocsFixture.snapshotIntact,wardDocsFixture.containsPlan]),[true,true]);
 const trigger=p.locator('[data-ward-save-from-builder] button');
 await p.evaluate(()=>wardDocsFixture.patientId='other');
 await trigger.click();
 await p.locator('[data-ward-save-from-builder]').getByText(/작성 중인 환자와 입원기록의 환자를 확인/).waitFor();
 assert.equal(await p.evaluate(()=>wardDocsFixture.writes.length),0);
 await p.evaluate(()=>wardDocsFixture.patientId='p');
 await trigger.click();
 const dialog=p.getByRole('dialog',{name:'퇴원 안내문 저장·연결'});
 await dialog.locator('[data-discharge-review]').check();
 assert.match(await dialog.getByLabel('본문',{exact:true}).inputValue(),/개별 안내의 전체 내용을 입원기록에 저장합니다/);
 await dialog.getByRole('button',{name:'입원기록에 저장·연결'}).click();
 await dialog.getByText(/안내문을 저장하고 입원기록에 연결했습니다/).waitFor();
 const persisted=await p.evaluate(()=>({writes:wardDocsFixture.writes,record:wardDocsFixture.record}));
 assert.deepEqual(persisted.writes.map(x=>x.path),['/r61/materials','/practice/clinical/cases/ward/events']);
 assert.equal(persisted.writes[0].data.patientId,'p');assert.equal(persisted.writes[0].data.finalPublicReview,true);
 assert.deepEqual(persisted.record.body.careLinks.documents.instructions,{id:'new-discharge',revision:1});
 assert.equal(persisted.record.status,'active');
 assert.deepEqual(errors,[]);
});
test('step previews follow inputs without changing selected delivery documents',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(2));await p.locator('#caseFeeding').fill('검증 식사 지시');await p.evaluate(()=>{readCaseInfoFromForm();setWizardStep(3);});assert.equal(await p.evaluate(()=>currentOutput),'meds');await p.evaluate(()=>setWizardStep(4));assert.equal(await p.evaluate(()=>currentOutput),'summary');await p.evaluate(()=>setWizardStep(2));assert.equal(await p.locator('#caseFeeding').inputValue(),'검증 식사 지시');assert.deepEqual(await p.evaluate(()=>selectedOutputTypes()),['pdf']);});
test('material replacement cancel preserves draft and accept clears disease-specific values only',async t=>{const {p}=await page(t);await p.evaluate(()=>{window.beforeTemplate=currentTemplateId;window.otherTemplate=templates.find(t=>t.id!==currentTemplateId).id;document.getElementById('caseFeeding').value='남겨야 할 식사';readCaseInfoFromForm();});await p.evaluate(()=>document.getElementById('builderMaterialSearch').open=true);p.once('dialog',d=>d.dismiss());assert.equal(await p.evaluate(()=>switchCaseTemplate(otherTemplate,{preserveIdentity:true,notify:false})),false);assert.equal(await p.evaluate(()=>currentTemplateId===beforeTemplate),true);assert.equal(await p.locator('#builderMaterialSearch').getAttribute('open'),'');assert.equal(await p.locator('#caseFeeding').inputValue(),'남겨야 할 식사');p.once('dialog',d=>d.accept());assert.equal(await p.evaluate(()=>switchCaseTemplate(otherTemplate,{preserveIdentity:true,notify:false})),true);assert.equal(await p.locator('#caseFeeding').inputValue(),'');assert.equal(await p.locator('#patientName').inputValue(),'검증 환자');});
test('search opens on request and unknown example cannot bypass selection',async t=>{const {p}=await page(t);await p.locator('#builderMaterialSearch summary').click();await p.locator('#templateSearch').fill('췌장염');await p.waitForTimeout(200);assert.ok(await p.locator('[data-template-search-id]').count()>0);await p.evaluate(()=>{clinicEducationChoice='';setWizardStep(3);});assert.equal(await p.evaluate(()=>currentWizardStep),1);assert.equal(await p.locator('#builderMaterialSearch').getAttribute('open'),'');});
test('HOME and file modes expose only usable actions and preserve selections',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(5));assert.equal(await p.locator('#builderSendNow').isVisible(),true);assert.equal(await p.locator('#generateOutputBtn').isVisible(),false);assert.equal(await p.locator('.output-option[data-output="meds"]').isVisible(),false);await p.screenshot({path:resolve(root,'../builder-flow-review/step5-home.png'),fullPage:true});await p.locator('[data-builder-delivery=file]').click();await p.locator('#builderExtraOutputs summary').click();await p.locator('.output-select[value=sms]').check();await p.locator('[data-preview-output=summary]').click();assert.deepEqual(await p.evaluate(()=>selectedOutputTypes()),['pdf','sms']);await p.locator('[data-builder-delivery=home]').click();assert.match(await p.locator('#selectedOutputSummary').innerText(),/HOME 게시 대상 1종/);assert.match(await p.locator('#builderDeliveryNote').innerText(),/파일 전용 1종/);await p.locator('[data-builder-delivery=file]').click();assert.equal(await p.locator('.output-select[value=sms]').isChecked(),true);await p.screenshot({path:resolve(root,'../builder-flow-review/step5-file.png'),fullPage:true});});
test('preview paging retains every export page at full document size',async t=>{const {p}=await page(t);await p.evaluate(()=>{currentOutput='pdf';renderCurrentOutput();});assert.equal(await p.locator('#pdfDocument>.pdf-page').count(),8);assert.equal(await p.locator('#pdfDocument>.pdf-page:visible').count(),1);await p.locator('#builderPreviewNext').click();assert.match(await p.locator('#builderPreviewPage').innerText(),/2 \/ 8/);const clone=await p.evaluate(()=>{const n=document.getElementById('pdfDocument').cloneNode(true);n.style.zoom='';n.id='exportCheck';document.body.append(n);const result=[...n.children].map(p=>({display:getComputedStyle(p).display,width:p.getBoundingClientRect().width}));n.remove();return result;});assert.equal(clone.length,8);assert.ok(clone.every(p=>p.display!=='none'&&p.width===794));});
async function openMedicationChecklist(p){
 await p.evaluate(async()=>{
  await document.fonts.load('10px "Carestep Pretendard"','투약');
  $('dischargeDate').value='2026-12-18';
  $('caseExtra').value='유지할 작성 중 안내';
  medications=Array.from({length:8},(_,i)=>({
   name:'가상 검증용 긴 이름을 가진 약품 '+(i+1),
   dose:'가상 용량 · 약품 안내와 긴 설명의 줄바꿈 확인 '.repeat(5).trim(),
   frequency:'하루 4회 · 긴 설명 확인',times:'06:00, 12:00, 18:00, 23:00',duration:String(i===7?14:28),meal:'식사와 무관'
  }));
  caseInfo.medicationCheckStart={date:'2026-12-18',time:'12:35'};
  renderMedicationRows();setWizardStep(5);currentOutput='medcheck';renderCurrentOutput();
 });
}
test('checklist page picker shows dates and table parts and jumps without editing the draft',async t=>{
 const {p,errors}=await page(t);
 await openMedicationChecklist(p);
 const draft=await p.evaluate(()=>({medications,extra:$('caseExtra').value}));
 const jump=p.locator('#builderPreviewPageJump');
 await jump.click();
 const dialog=p.getByRole('dialog',{name:'쪽 이동'});
 const rows=dialog.locator('[data-preview-page]');
 const count=await rows.count();
 assert.ok(count>2);
 assert.match(await rows.first().innerText(),/1쪽[\s\S]*2026\.12\.18[\s\S]*1-7일차 · 표 1\//);
 assert.match(await rows.nth(1).innerText(),/1-7일차 · 표 2\//);
 assert.equal(await rows.first().getAttribute('aria-current'),'page');
 await p.keyboard.press('Escape');
 assert.equal(await dialog.isVisible(),false);
 assert.equal(await p.evaluate(()=>document.activeElement.id),'builderPreviewPageJump');
 await jump.click();
 await rows.last().click();
 assert.equal(await dialog.isVisible(),false);
 assert.match(await jump.innerText(),new RegExp('^'+count+' / '+count+'쪽$'));
 await p.locator('#builderPreviewPrev').click();
 assert.match(await jump.innerText(),new RegExp('^'+(count-1)+' / '+count+'쪽$'));
 assert.equal(await p.locator('#builderPreviewZoom').isVisible(),false);
 assert.equal(await p.locator('#builderPreviewPagesBottom').isVisible(),false);
 assert.deepEqual(await p.evaluate(()=>({medications,extra:$('caseExtra').value})),draft);
 assert.deepEqual(errors,[]);
});

test('mobile checklist enlargement scrolls within the preview and keeps the chosen page and draft',async t=>{
 const {p,errors}=await page(t,390);
 await openMedicationChecklist(p);
 await p.locator('[data-builder-panel=preview]').click();
 const zoom=p.locator('#builderPreviewEnlarge'),fit=p.locator('#builderPreviewFit');
 const viewport=p.locator('#builderPreviewViewport'),jump=p.locator('#builderPreviewPageJump');
 const measure=()=>({paper:$('pdfDocument').getBoundingClientRect().width,
  pageWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth});
 await p.waitForFunction(()=>document.getElementById('pdfDocument').getBoundingClientRect().width<innerWidth);
 const wide=await p.evaluate(measure);
 assert.equal(await fit.getAttribute('aria-pressed'),'true');
 await zoom.click();
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 assert.ok((await p.evaluate(measure)).paper>wide.paper);
 assert.equal(await viewport.evaluate(el=>el.scrollWidth>el.clientWidth),true);
 assert.ok(await viewport.evaluate(el=>{el.scrollLeft=400;return el.scrollLeft>0;}));
 const expanded=await p.evaluate(measure);
 assert.ok(expanded.pageWidth<=expanded.viewportWidth+1);
 const sticky=await viewport.evaluate(el=>{
  const table=el.querySelector('.med-check-page:not(.builder-page-hidden) .med-check-table');
  const header=table.querySelector('thead th:last-child'),corner=table.querySelector('thead th');
  const med=table.querySelector('tbody tr:nth-child(2) .med-check-med'),frame=el.getBoundingClientRect();
  el.scrollLeft=el.scrollWidth;
  el.scrollTop=table.getBoundingClientRect().top-frame.top+100;
  return {
   left:el.scrollLeft,top:el.scrollTop,
   headerTop:header.getBoundingClientRect().top-frame.top,
   nameLeft:med.getBoundingClientRect().left-frame.left,
   cornerLeft:corner.getBoundingClientRect().left-frame.left,
   weekText:getComputedStyle(corner,'::after').content
  };
 });
 assert.ok(sticky.left>300&&sticky.top>100,JSON.stringify(sticky));
 assert.match(sticky.weekText,/1-7일차 · 표 1\//);
 assert.ok(Math.abs(sticky.headerTop)<2&&Math.abs(sticky.nameLeft)<2&&Math.abs(sticky.cornerLeft)<2,JSON.stringify(sticky));
 const bottom=p.getByRole('group',{name:'표 하단 쪽 이동'});
 const bottomJump=bottom.getByRole('button',{name:/쪽 이동/});
 const previous=bottom.getByRole('button',{name:'이전 쪽'}),next=bottom.getByRole('button',{name:'다음 쪽'});
 assert.equal(await previous.isDisabled(),true);
 await next.click();
 assert.match(await jump.innerText(),/^2 \/ /);
 assert.match(await bottomJump.innerText(),/^2 \/ /);
 assert.equal(await viewport.evaluate(el=>el.scrollTop),0);
 assert.equal(await viewport.evaluate(el=>el.scrollLeft),sticky.left);
 const secondHeading=p.locator('#pdfDocument .med-check-page:visible .med-check-table thead th:first-child').first();
 assert.match(await secondHeading.evaluate(el=>getComputedStyle(el,'::after').content),/1-7일차 · 표 2\//);
 await previous.click();
 assert.match(await bottomJump.innerText(),/^1 \/ /);
 assert.equal(await viewport.evaluate(el=>el.scrollLeft),sticky.left);
 await bottomJump.click();
 const picker=p.getByRole('dialog',{name:'쪽 이동'});
 await p.keyboard.press('Escape');
 assert.equal(await picker.isVisible(),false);
 assert.equal(await p.evaluate(()=>document.activeElement.id),'builderPreviewPageJumpBottom');
 const differentWeekPage=await p.locator('#pdfDocument .med-check-page').evaluateAll(pages=>
  pages.findIndex(page=>!page.querySelector('.med-check-week[data-start-day="1"]')));
 assert.ok(differentWeekPage>1);
 await bottomJump.click();
 await p.locator('#builderPreviewPageChoices button').nth(differentWeekPage).click();
 assert.equal(await viewport.evaluate(el=>el.scrollLeft),0);
 assert.equal(await viewport.evaluate(el=>el.scrollTop),0);
 await bottomJump.click();
 await p.locator('#builderPreviewPageChoices [data-preview-page="1"]').click();
 assert.match(await jump.innerText(),/^2 \/ /);
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 await fit.click();
 assert.equal(await fit.getAttribute('aria-pressed'),'true');
 assert.match(await jump.innerText(),/^2 \/ /);
 assert.ok((await p.evaluate(measure)).paper<=wide.paper+1);
 await p.locator('[data-builder-panel=write]').click();
 const values=await p.evaluate(()=>({extra:$('caseExtra').value,first:medications[0],
  fields:[...$('medicationRows').querySelector('.med-row').querySelectorAll('[data-med-field]')].slice(0,4).map(el=>el.value)}));
 assert.equal(values.extra,'유지할 작성 중 안내');
 assert.deepEqual(values.fields,[values.first.name,values.first.dose,values.first.frequency,values.first.times]);
 assert.deepEqual(errors,[]);
});

test('mobile checklist reopens at the saved position only while navigating the same week in page fit',async t=>{
 const {p,errors}=await page(t,390);
 await openMedicationChecklist(p);
 await p.locator('[data-builder-panel=preview]').click();
 const zoom=p.locator('#builderPreviewEnlarge'),fit=p.locator('#builderPreviewFit');
 const viewport=p.locator('#builderPreviewViewport'),jump=p.locator('#builderPreviewPageJump');
 const position=()=>viewport.evaluate(el=>({left:el.scrollLeft,top:el.scrollTop}));
 const selectPage=async(index)=>{
  await jump.click();
  await p.locator('#builderPreviewPageChoices button').nth(index).click();
 };
 await zoom.click();
 await viewport.evaluate(el=>{el.scrollLeft=el.scrollWidth;el.scrollTop=205;});
 const saved=await position();
 assert.ok(saved.left>300&&saved.top>100);
 await fit.click();
 await zoom.click();
 assert.deepEqual(await position(),saved);
 await fit.click();
 await selectPage(1);
 await zoom.click();
 assert.match(await jump.innerText(),/^2 \/ /);
 assert.deepEqual(await position(),{left:saved.left,top:0});
 await viewport.evaluate(el=>{el.scrollTop=200;});
 await fit.click();
 const differentWeek=await p.locator('#pdfDocument .med-check-page').evaluateAll(pages=>
  pages.findIndex(page=>!page.querySelector('.med-check-week[data-start-day="1"]')));
 assert.ok(differentWeek>1);
 await selectPage(differentWeek);
 await zoom.click();
 assert.deepEqual(await position(),{left:0,top:0});
 await selectPage(0);
 await viewport.evaluate(el=>{el.scrollLeft=el.scrollWidth;el.scrollTop=205;});
 await fit.click();
 await selectPage(differentWeek);
 await selectPage(0);
 await zoom.click();
 assert.deepEqual(await position(),{left:0,top:0});
 await p.locator('[data-builder-panel=write]').click();
 assert.equal(await p.locator('#caseExtra').inputValue(),'유지할 작성 중 안내');
 assert.deepEqual(errors,[]);
});

test('narrow checklist aligns date columns after a pan and preserves week navigation',async t=>{
 const {p,errors}=await page(t,320);
 await openMedicationChecklist(p);
 const draft=await p.evaluate(()=>({medications,extra:$('caseExtra').value}));
 await p.locator('[data-builder-panel=preview]').click();
 const zoom=p.locator('#builderPreviewEnlarge'),fit=p.locator('#builderPreviewFit');
 const viewport=p.locator('#builderPreviewViewport'),jump=p.locator('#builderPreviewPageJump');
 await zoom.click();
 const scrollLeft=()=>viewport.evaluate(el=>el.scrollLeft);
 const dateGeometry=day=>viewport.evaluate((el,column)=>{
  const table=el.querySelector('.med-check-page:not(.builder-page-hidden) .med-check-table');
  const corner=table.querySelector('thead th').getBoundingClientRect();
  const head=table.querySelectorAll('thead th')[column].getBoundingClientRect();
  const frame=el.getBoundingClientRect();
  const cell=table.querySelectorAll('tbody tr:first-child td')[column];
  const slots=[...cell.querySelectorAll('.med-check-time-label,.med-check-box')].map(node=>node.getBoundingClientRect());
  return {offset:head.left-corner.right,space:el.clientWidth-corner.width,
   fits:slots.length>0&&slots.every(slot=>slot.left>=corner.right-1&&slot.right<=frame.right+1)};
 },day);
 await viewport.evaluate(el=>{
  el.dispatchEvent(new TouchEvent('touchstart'));
  el.scrollLeft=75;
 });
 await p.waitForTimeout(240);
 assert.equal(await scrollLeft(),75);
 assert.equal((await dateGeometry(2)).fits,false);
 await viewport.evaluate(el=>el.dispatchEvent(new TouchEvent('touchend')));
 await p.waitForFunction(()=>document.getElementById('builderPreviewViewport').scrollLeft!==75);
 const aligned=await scrollLeft();
 const second=await dateGeometry(2);
 assert.ok(Math.abs(second.offset)<1.5&&second.fits,JSON.stringify(second));
 await viewport.evaluate(el=>{el.scrollTop=140;});
 await p.waitForTimeout(200);
 assert.equal(await scrollLeft(),aligned);

 await viewport.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
 await p.waitForFunction(()=>{
  const el=document.getElementById('builderPreviewViewport');
  const table=el.querySelector('.med-check-page:not(.builder-page-hidden) .med-check-table');
  const headers=table.querySelectorAll('thead th');
  return Math.abs(headers[headers.length-1].getBoundingClientRect().left-headers[0].getBoundingClientRect().right)<1.5;
 });
 assert.equal((await dateGeometry(7)).fits,true);
 const last=await scrollLeft();
 await fit.click();
 await p.locator('#builderPreviewNext').click();
 await zoom.click();
 assert.equal(await scrollLeft(),last);
 const newWeek=await p.locator('#pdfDocument .med-check-page').evaluateAll(pages=>
  pages.findIndex(page=>!page.querySelector('.med-check-week[data-start-day="1"]')));
 assert.ok(newWeek>1);
 await fit.click();
 await jump.click();
 await p.locator('#builderPreviewPageChoices button').nth(newWeek).click();
 await zoom.click();
 await p.waitForTimeout(200);
 assert.equal(await scrollLeft(),0);
 await jump.click();
 await p.locator('#builderPreviewPageChoices button').last().click();
 await viewport.evaluate(el=>{el.scrollLeft=210;});
 await p.waitForFunction(()=>document.getElementById('builderPreviewViewport').scrollLeft!==210);
 assert.equal((await dateGeometry(1)).fits,true);
 assert.deepEqual(await p.evaluate(()=>({medications,extra:$('caseExtra').value})),draft);
 assert.deepEqual(errors,[]);
});
test('narrow checklist aligns the touched table when a short week shares a page',async t=>{
 const {p}=await page(t,320);
 await openMedicationChecklist(p);
 await p.evaluate(()=>{
  medications=[5,14,21].map((duration,i)=>({name:'가상약 '+i,dose:'가상 1단위',frequency:'하루 '+(i+1)+'회',times:['08:00','08:00, 20:00','06:00, 14:00, 22:00'][i],duration:String(duration),meal:'식사와 무관'}));
  renderMedicationRows();renderCurrentOutput();
 });
 await p.locator('[data-builder-panel=preview]').click();
 await p.locator('#builderPreviewEnlarge').click();
 const viewport=p.locator('#builderPreviewViewport');
 const initial=await viewport.evaluate(el=>{
  const week=el.querySelector('.med-check-week[data-start-day="22"][data-end-day="22"]');
  const td=week.querySelector('tbody td[data-day]');
  const frame=el.getBoundingClientRect();
  el.scrollTop=Math.max(0,Math.ceil(td.getBoundingClientRect().bottom-frame.bottom+6));
  const bounds=td.getBoundingClientRect();
  const visible=bounds.top>=frame.top&&bounds.bottom<=frame.bottom;
  const firstVisible=[...el.querySelectorAll('.med-check-week')].find(item=>item.getBoundingClientRect().bottom>frame.top);
  td.dispatchEvent(new TouchEvent('touchstart',{bubbles:true}));
  el.scrollLeft=175;
  td.dispatchEvent(new TouchEvent('touchend',{bubbles:true}));
  return {visible,firstWeek:firstVisible.dataset.startDay,top:el.scrollTop,frame:[frame.top,frame.bottom],bounds:[bounds.top,bounds.bottom],pages:[...el.querySelectorAll('.med-check-page')].map(page=>[...page.querySelectorAll('.med-check-week')].map(week=>week.dataset.startDay))};
 });
 assert.ok(initial.visible&&initial.firstWeek==='1',JSON.stringify(initial));
 await p.waitForFunction(()=>document.getElementById('builderPreviewViewport').scrollLeft!==175);
 const aligned=await viewport.evaluate(el=>{
  const week=el.querySelector('.med-check-week[data-start-day="22"]');
  const frame=el.getBoundingClientRect(),name=week.querySelector('thead th').getBoundingClientRect();
  const slots=[...week.querySelectorAll('.med-check-time-label,.med-check-box')];
  return slots.length>0&&slots.every(node=>{
   const slot=node.getBoundingClientRect();
   return slot.left>=name.right-1&&slot.right<=frame.right+1;
  });
 });
 assert.equal(aligned,true);
});
test('recheck date stays visible and can override the calculated date',async t=>{const {p}=await page(t);await p.evaluate(()=>{document.getElementById('dischargeDate').value='2028-02-28';readCaseInfoFromForm();setWizardStep(4);});assert.equal(await p.locator('#recheckManual').isVisible(),true);await p.locator('#recheckMode').selectOption('3');assert.equal(await p.locator('#recheckManual').inputValue(),'2028-03-02');await p.locator('#recheckManual').fill('2027-01-15');assert.equal(await p.locator('#recheckMode').inputValue(),'custom');assert.equal(await p.evaluate(()=>recheckIsoDate()),'2027-01-15');await p.locator('#recheckManual').fill('');assert.equal(await p.locator('#recheckMode').inputValue(),'');assert.equal(await p.locator('#downloadCalendarBtn').isDisabled(),true);});
test('draft status remains explicit and toggles existing tab-only storage',async t=>{const {p}=await page(t);assert.match(await p.locator('#builderDraftSummary').innerText(),/꺼짐/);await p.locator('#builderDraftSummary').click();await p.locator('#clinicDraftTools input').check();await p.waitForTimeout(100);assert.match(await p.locator('#builderDraftSummary').innerText(),/켜짐/);assert.match(await p.locator('.builder-storage-help').innerText(),/보관·게시 안내/);assert.equal(await p.locator('#clinicDraftTools input').count(),1);});
test('mobile preview switches back without losing inputs',async t=>{const {p}=await page(t,390);await p.evaluate(()=>setWizardStep(2));await p.locator('#caseActivity').fill('검증 활동 지시');await p.locator('[data-builder-panel=preview]').click();assert.equal(await p.locator('.builder-controls').isVisible(),false);assert.equal(await p.locator('.preview-wrap').isVisible(),true);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await p.locator('[data-builder-panel=write]').click();assert.equal(await p.locator('#caseActivity').inputValue(),'검증 활동 지시');});


test('optional items do not count as required and missing date jumps to input',async t=>{const {p}=await page(t);await p.evaluate(()=>{document.getElementById('caseProcedure').value='';document.getElementById('recheckMode').value='';readCaseInfoFromForm();setWizardStep(5);});assert.match(await p.locator('.readiness-score').innerText(),/필수 입력 확인됨/);assert.match(await p.locator('.builder-optional-note').innerText(),/진단·수술명.*재진 일정 미정/);await p.evaluate(()=>{document.getElementById('dischargeDate').value='';readCaseInfoFromForm();updateReadiness();});assert.match(await p.locator('.readiness-score').innerText(),/확인 필요 1개/);await p.locator('[data-builder-field=dischargeDate]').click();assert.equal(await p.evaluate(()=>currentWizardStep),1);assert.equal(await p.evaluate(()=>document.activeElement.id),'dischargeDate');assert.equal(await p.locator('#builderQuickReturn').isVisible(),true);await p.locator('#builderQuickReturn').click();assert.equal(await p.evaluate(()=>currentWizardStep),5);});

test('visited steps are not treated as complete and input status updates',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(5));await p.waitForTimeout(80);assert.equal(await p.locator('.wizard-step.done').count(),0);assert.match(await p.locator('[data-wizard-step="2"] .builder-step-state').innerText(),/선택 입력/);await p.evaluate(()=>setWizardStep(2));await p.locator('#caseActivity').fill('활동 제한');await p.waitForTimeout(80);assert.match(await p.locator('[data-wizard-step="2"] .builder-step-state').innerText(),/입력됨/);});

test('desktop typing debounces preview and retains the visible document page',async t=>{const {p}=await page(t);await p.evaluate(()=>{currentOutput='pdf';renderCurrentOutput();});await p.locator('#builderPreviewNext').click();await p.evaluate(()=>{window.renderCount=0;addEventListener('carestep:output-rendered',()=>renderCount++);const n=document.getElementById('guardianName');for(const v of ['가','가나','가나다']){n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}));}});await p.waitForTimeout(400);assert.equal(await p.evaluate(()=>renderCount),1);assert.match(await p.locator('#builderPreviewPage').innerText(),/2 \/ 8/);assert.equal(await p.evaluate(()=>caseInfo.guardianName),'가나다');});

test('hidden mobile preview waits until requested and then contains latest input',async t=>{const {p}=await page(t,390);await p.evaluate(()=>{setWizardStep(2);window.renderCount=0;addEventListener('carestep:output-rendered',()=>renderCount++);});await p.locator('#caseActivity').fill('모바일 최종 활동 안내');await p.waitForTimeout(300);assert.equal(await p.evaluate(()=>renderCount),0);await p.locator('[data-builder-panel=preview]').click();assert.equal(await p.evaluate(()=>renderCount),1);assert.match(await p.locator('#pdfDocument').innerText(),/모바일 최종 활동 안내/);});

test('viewed document is distinct from delivery selection and print target is named',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(5));await p.locator('[data-builder-delivery=file]').click();await p.locator('[data-preview-output=summary]').click();await p.waitForTimeout(80);assert.deepEqual(await p.evaluate(()=>selectedOutputTypes()),['pdf']);assert.match(await p.locator('#previewTargetSummary').innerText(),/핵심 요약.*전달 대상에 포함되지 않음/);assert.match(await p.locator('#secondaryOutputBtn').innerText(),/핵심 요약.*인쇄/);assert.equal(await p.locator('.output-option[data-output=summary] .builder-viewing-label').isVisible(),false);assert.equal(await p.locator('.output-option[data-output=pdf] .builder-viewing-label').isVisible(),false);});

test('additional outputs stay collapsed and file settings default to PDF',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(5));await p.locator('[data-builder-delivery=file]').click();assert.equal(await p.evaluate(()=>selectedOutputFileFormat()),'pdf');assert.equal(await p.locator('#builderFileOptions').getAttribute('open'),null);await p.locator('#builderExtraOutputs summary').click();await p.locator('.output-select[value=sms]').check();await p.locator('#builderExtraOutputs summary').click();await p.locator('[data-preview-output=summary]').click();await p.locator('[data-builder-delivery=home]').click();await p.locator('[data-builder-delivery=file]').click();assert.equal(await p.locator('#builderExtraOutputs').getAttribute('open'),null);assert.equal(await p.locator('.output-select[value=sms]').isChecked(),true);assert.match(await p.locator('#builderExtraOutputs summary').innerText(),/1종 선택/);});

test('recheck selector uses available width and template management is folded',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(4));const ratio=await p.locator('#recheckMode').evaluate(n=>n.getBoundingClientRect().width/n.closest('.recheck-big').getBoundingClientRect().width);assert.ok(ratio>.4&&ratio<.55);await p.evaluate(()=>setWizardStep(2));assert.equal(await p.locator('#saveClinicPreset').isVisible(),false);await p.locator('#builderManageOptions summary').click();assert.equal(await p.locator('#saveClinicPreset').isVisible(),true);assert.equal(await p.locator('#deleteClinicPreset').isVisible(),true);assert.equal(await p.locator('#builderManageOptions [data-go=settings]').count(),1);assert.ok(!(await p.locator('#builderManageOptions').innerText()).includes('null'));});

test('single default PDF exports directly once with latest input',async t=>{const {p}=await page(t);await p.evaluate(()=>{setWizardStep(5);CarestepBuilderFlow.selectDelivery('file');window.exportsSeen=[];window.exportPdfElement=async name=>exportsSeen.push({name,text:document.getElementById('pdfDocument').innerText});window.recordPilotUsage=()=>{};const n=document.getElementById('guardianName');n.value='최종 보호자';n.dispatchEvent(new Event('input',{bubbles:true}));});await p.locator('#generateOutputBtn').click();await p.waitForFunction(()=>exportsSeen.length===1);assert.match(await p.evaluate(()=>exportsSeen[0].name),/\.pdf$/);assert.match(await p.evaluate(()=>exportsSeen[0].text),/최종 보호자/);assert.equal(await p.locator('#individualDownloadPanel').isVisible(),false);});


for(const width of [390,1440])test('navigation remains reachable and step transition returns to fields '+width,async t=>{const {p}=await page(t,width);await p.evaluate(()=>setWizardStep(2));await p.locator('#caseExtra').scrollIntoViewIfNeeded();const nav=await p.locator('.wizard-nav').boundingBox();assert.ok(nav.y>=0&&nav.y+nav.height<=961);await p.locator('#wizardNext').click();await p.waitForTimeout(150);assert.equal(await p.evaluate(()=>currentWizardStep),3);const steps=await p.locator('.wizard-steps').boundingBox();assert.ok(steps.y>=-1&&steps.y<480);await p.screenshot({path:resolve(root,'../builder-flow-review/navigation-'+width+'.png'),fullPage:true});});

test('desktop additional outputs form two columns',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(5));await p.locator('[data-builder-delivery=file]').click();await p.locator('#builderExtraOutputs summary').click();const cards=p.locator('.builder-extra-grid>.output-option');const a=await cards.nth(0).boundingBox(),b=await cards.nth(1).boundingBox();assert.ok(Math.abs(a.y-b.y)<2&&b.x>a.x);});

test('medication starts empty, add opens one editor and collapse preserves dose and schedule',async t=>{
 const {p,errors}=await page(t);await p.evaluate(()=>{renderMedicationRows();setWizardStep(3);});
 assert.equal(await p.locator('.med-row').count(),0);assert.match(await p.locator('.builder-med-empty').innerText(),/복약 없음/);
 await p.locator('#addMedication').click();await p.locator('[data-med-field=name]').fill('검증 약 A');await p.locator('[data-med-field=dose]').fill('0.5mL');await p.locator('[data-row-med-preset=bid]').click();await p.locator('[data-med-field=duration]').fill('7');
 await p.locator('#addMedication').click();assert.equal(await p.locator('.med-row').count(),2);assert.equal(await p.locator('.med-card-grid:visible').count(),1);
 await p.locator('.med-row').nth(1).locator('[data-med-field=name]').fill('검증 약 B');
 await p.locator('.med-row').first().locator('[data-med-toggle]').click();assert.equal(await p.locator('.med-card-grid:visible').count(),1);
 assert.equal(await p.locator('.med-row').first().locator('[data-med-field=dose]').inputValue(),'0.5mL');assert.match(await p.locator('.builder-med-summary').first().innerText(),/0.5mL.*하루 2회.*08:00.*20:00.*7일/);
 await p.locator('[data-med-remove="1"]').click();await p.locator('[data-med-remove="0"]').click();assert.equal(await p.locator('.med-row').count(),0);assert.equal(await p.evaluate(()=>validMedications().length),0);assert.deepEqual(errors,[]);
});

test('new case recheck is unset while explicitly loaded date survives navigation',async t=>{
 const {p}=await page(t);assert.equal(await p.locator('#recheckMode').inputValue(),'');assert.equal(await p.evaluate(()=>recheckIsoDate()),'');
 await p.evaluate(()=>setWizardStep(4));await p.locator('#recheckMode').selectOption('14');const date=await p.evaluate(()=>recheckIsoDate());assert.ok(date);
 await p.evaluate(()=>{setWizardStep(2);setWizardStep(4);});assert.equal(await p.evaluate(()=>recheckIsoDate()),date);
 await p.evaluate(()=>clearCaseInfo());assert.equal(await p.locator('#recheckMode').inputValue(),'');
});

for(const width of [390,768,1440])test('final delivery actions and one summary stay in view '+width,async t=>{
 const {p}=await page(t,width);await p.evaluate(()=>setWizardStep(5));await p.locator('#builderSendNow').scrollIntoViewIfNeeded();
 let box=await p.locator('#builderSendNow').boundingBox();assert.ok(box.y>=0&&box.y+box.height<=961);assert.match(await p.locator('#builderSendNow').innerText(),/1종 HOME 게시/);
 await p.evaluate(()=>{window.publishClick=0;document.getElementById('sendBuilderMaterialsBtn').onclick=e=>{e.stopImmediatePropagation();publishClick++;};});
 // Confirm this is a trigger of the existing publication flow, not a server write.
 await p.evaluate(()=>{document.getElementById('sendBuilderMaterialsBtn').click=()=>publishClick++;});await p.locator('#builderSendNow').click();assert.equal(await p.evaluate(()=>publishClick),1);
 await p.locator('[data-builder-delivery=file]').click();await p.locator('#generateOutputBtn').scrollIntoViewIfNeeded();box=await p.locator('#generateOutputBtn').boundingBox();assert.ok(box.y>=0&&box.y+box.height<=961);
 assert.equal(await p.locator('#downloadTargetSummary').isVisible(),false);assert.equal(await p.locator('#builderDeliveryNote').isVisible(),false);assert.equal(await p.locator('#selectedOutputSummary:visible').count(),1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
 await p.screenshot({path:resolve(root,'../builder-flow-review/flow3-delivery-'+width+'.png'),fullPage:false});
});

test('phone bundle print button names only the actually printed day',async t=>{
 const {p}=await page(t);await p.evaluate(()=>{setWizardStep(5);CarestepBuilderFlow.selectDelivery('file');document.getElementById('builderExtraOutputs').open=true;});await p.locator('[data-preview-output=mobile4]').click();await p.waitForTimeout(80);
 assert.match(await p.locator('#secondaryOutputBtn').innerText(),/D\+1.*인쇄/);assert.doesNotMatch(await p.locator('#secondaryOutputBtn').innerText(),/4종|4일/);
 const printed=await p.evaluate(()=>{let text='';window.open=()=>({document:{write:s=>text=s,close(){}},focus(){},print(){}});printCurrent();return text;});assert.match(printed,/<title>CARESTEP D\+1/);assert.equal((printed.match(/id="activePhoneCard"/g)||[]).length,1);
});

test('single PDF is locked through rendering and failure allows retry without losing input',async t=>{
 const {p}=await page(t);await p.evaluate(()=>{setWizardStep(5);CarestepBuilderFlow.selectDelivery('file');currentOutput='summary';renderCurrentOutput();window.calls=0;window.exportPdfElement=()=>{calls++;return new Promise((resolve,reject)=>{window.completeExport=resolve;window.failExport=reject;});};window.recordPilotUsage=()=>{};});
 await p.locator('#generateOutputBtn').click();await p.waitForFunction(()=>calls===1);await p.evaluate(()=>generateSelectedOutputs());assert.equal(await p.evaluate(()=>calls),1);assert.equal(await p.locator('#generateOutputBtn').isDisabled(),true);
 await p.evaluate(()=>{updateSelectedOutputUi();failExport(Error('synthetic failure'));});await p.waitForFunction(()=>!builderOutputBusy);assert.equal(await p.evaluate(()=>currentOutput),'summary');assert.equal(await p.locator('#generateOutputBtn').isEnabled(),true);assert.match(await p.locator('#builderExportError').innerText(),/다시 시도/);
 await p.locator('#generateOutputBtn').click();await p.waitForFunction(()=>calls===2);assert.equal(await p.locator('#builderExportError').isVisible(),false);await p.evaluate(()=>completeExport());await p.waitForFunction(()=>!builderOutputBusy);assert.equal(await p.locator('#patientName').inputValue(),'검증 환자');
});

test('mobile lower preview button returns to the same field and scroll position',async t=>{
 const {p}=await page(t,390);await p.evaluate(()=>setWizardStep(2));await p.locator('#caseExtra').fill('유지할 추가 안내');await p.locator('#caseExtra').focus();const top=await p.evaluate(()=>scrollY);
 await p.locator('#builderMobilePreview').click();await p.waitForTimeout(100);assert.equal(await p.locator('.preview-wrap').isVisible(),true);await p.locator('#builderMobileReturn').click();await p.waitForTimeout(100);
 assert.equal(await p.locator('#caseExtra').inputValue(),'유지할 추가 안내');assert.equal(await p.evaluate(()=>document.activeElement.id),'caseExtra');assert.ok(Math.abs(await p.evaluate(()=>scrollY)-top)<4);
});

 test('PDF library loading failure keeps input and does not report a generated document',async t=>{const {p,errors}=await page(t);await p.evaluate(()=>{setWizardStep(5);CarestepBuilderFlow.selectDelivery('file');window.html2pdf=undefined;window.generatedMarks=0;window.markBuilderOutputGenerated=()=>generatedMarks++;window.printCalls=0;window.printCurrent=()=>printCalls++;});await p.locator('#generateOutputBtn').click();await p.waitForFunction(()=>!document.getElementById('builderExportError').hidden);assert.equal(await p.evaluate(()=>generatedMarks),0);assert.equal(await p.evaluate(()=>printCalls),0);assert.equal(await p.locator('#patientName').inputValue(),'검증 환자');assert.equal(await p.locator('#generateOutputBtn').isEnabled(),true);assert.deepEqual(errors,[]);});

for(const width of [390,1440])test('checklist start time stays visible and editable in medication step '+width,async t=>{
 const {p,errors}=await page(t,width);
 await p.clock.install({time:new Date('2026-11-07T07:00:00Z')});
 await p.evaluate(()=>{document.getElementById('dischargeDate').value='2026-11-07';readCaseInfoFromForm();medications=[{name:'검증약',dose:'1정',frequency:'하루 2회',times:'08:00, 20:00',duration:'7'}];renderMedicationRows();updateMedicationPreview();setWizardStep(3);});
 const input=p.locator('#medicationCheckStartTime');await input.scrollIntoViewIfNeeded();assert.equal(await input.isVisible(),true);assert.equal(await input.inputValue(),'16:00');
 const bounds=await input.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width);
 await input.fill('18:00');await input.press('Tab');assert.equal(await p.evaluate(()=>caseInfo.medicationCheckStart.time),'18:00');
 await p.evaluate(()=>{setWizardStep(4);setWizardStep(3);});assert.equal(await input.inputValue(),'18:00');assert.deepEqual(errors,[]);
});

for(const width of [390,1440])test('revisit care memo survives navigation and appears in outputs '+width,async t=>{
 const {p,errors}=await page(t,width);await p.evaluate(()=>setWizardStep(4));await p.locator('#recheckManual').fill('2027-01-15');await p.locator('#recheckNote').fill('혈액검사, 내복약 처방; <추가 확인>');
 await p.evaluate(()=>{readCaseInfoFromForm();setWizardStep(2);setWizardStep(4);});assert.equal(await p.locator('#recheckNote').inputValue(),'혈액검사, 내복약 처방; <추가 확인>');
 const data=await p.evaluate(()=>({ics:makeRecheckIcs(),rows:customPlanEntries(),iso:recheckIsoDate()}));assert.equal(data.iso,'2027-01-15');assert.match(data.ics,/DTSTART;VALUE=DATE:20270115/);assert.match(data.ics,/혈액검사/);assert.ok(data.rows.some(([k,v])=>k==='재진'&&v.includes('내복약 처방')));
 await p.evaluate(()=>renderAdvancedPdf());assert.match(await p.locator('#pdfDocument').innerText(),/혈액검사, 내복약 처방; <추가 확인>/);
 await p.evaluate(()=>renderDischargeSummary());assert.match(await p.locator('#pdfDocument').innerText(),/혈액검사/);await p.evaluate(()=>renderStaffSheet());assert.match(await p.locator('#pdfDocument').innerText(),/내복약 처방/);await p.evaluate(()=>renderMobileCard(1));assert.match(await p.locator('#phonePreview').innerText(),/혈액검사/);
 assert.equal(await p.locator('.builder-controls').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);await p.screenshot({path:resolve(root,'../builder-flow-review/revisit-'+width+'.png'),fullPage:true});
 await p.evaluate(()=>clearCaseInfo());assert.equal(await p.locator('#recheckNote').inputValue(),'');assert.equal(await p.evaluate(()=>makeRecheckIcs()),'');assert.deepEqual(errors,[]);
});
test('undated revisit memo is delivered without creating a calendar event',async t=>{const {p}=await page(t);await p.evaluate(()=>setWizardStep(4));await p.locator('#recheckNote').fill('상태 확인 후 혈액검사 일정 안내');await p.evaluate(()=>{readCaseInfoFromForm();renderDischargeSummary();});assert.match(await p.locator('#pdfDocument').innerText(),/상태 확인 후 혈액검사/);assert.equal(await p.evaluate(()=>makeRecheckIcs()),'');assert.equal(await p.locator('#downloadCalendarBtn').isDisabled(),true);});
