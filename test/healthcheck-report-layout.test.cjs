const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),h=require('../healthcheck-record.js'),{routeReportAssets}=require('./report-assets.cjs');
const {PDFDocument,PDFName}=require('../pdf-lib-1.17.1.min.js');
const out=process.env.HEALTHCHECK_REPORT_OUT||'/tmp/healthcheck-report-layout';fs.mkdirSync(out,{recursive:true});
let browser;before(async()=>{browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});after(async()=>{await browser?.close();});
const patient={name:'가상 환자',species:'cat',guardianName:'가상 보호자',chartNumber:'DESIGN-TEST'};
const brand={name:'메디스동물병원',address:'서식 검증용 가상 자료',phone:'실제 진료자료가 아닙니다.'};
function fixture(){const d={...h.blank(),date:'2026-11-13',patient:{breed:'가상 품종',birthDate:'2020-01-01',sex:'female',neutered:'yes'},weight:4.5,veterinarian:'가상 수의사',clinicalStatus:'complete',reviewed:true};d.overview='확인된 관찰 내용과 검사 결과를 함께 정리합니다.\n이전 검사는 동일한 조건의 항목에 한해 비교합니다.\n일상 관리와 재검 안내는 아래 계획을 확인해 주세요.';d.summary=['검사 결과의 해석','신체검사 소견','경과 확인'].map(t=>'['+t+']\n'+('입력된 관찰 내용과 확인된 검사 결과를 함께 검토합니다. 검사기관의 참고범위와 당시 검사 조건을 고려하고, 개별 수치만으로 특정 상태를 단정하지 않습니다. ').repeat(2)).join('\n\n');d.management='[일상 관찰]\n목표: 평소와 달라지는 상태를 확인합니다.\n실천 방법: 안내받은 관찰 내용을 날짜와 함께 기록합니다.\n관찰 항목: 식사량과 활동 등의 변화를 기록합니다.';d.followup='[추적 검사]\n목적: 기록된 변화와 추가 확인 사항을 검토합니다.\n권고 시점: 수의사 확인 후 결정\n조기 상담 기준: 담당 수의사가 설명한 변화가 있으면 병원에 문의합니다.';d.exams={physical:'가상 신체검사 소견',skin:'가상 피부 소견',oral:'가상 구강 소견'};d.labs=['WBC','RBC','HGB','HCT','PLT','BUN','CREA','SDMA','ALT','AST','ALP','TP','ALB','GLOB','GLU','CHOL','TG','Ca','P','Na','K','Cl'].map((name,i)=>h.row({name,value:String(i+12),unit:'U',reference:'1–30',source:'가상 검사실',confirmed:true}));d.questions='PRIVATE_REVIEW_NOT_FOR_PRINT';return d;}
async function ready(p){await p.waitForFunction(()=>document.body.dataset.reportReady==='true'||!document.querySelector('[data-rebuild]').hidden,null,{timeout:45000});assert.equal(await p.locator('body').getAttribute('data-report-ready'),'true',(await p.locator('.print-state').innerText()));}
async function open(d,options={},width=1100){const p=await browser.newPage({viewport:{width,height:1100}});await routeReportAssets(p.context());const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.setContent(h.reportHTML(d,patient,d.images||[],brand,{...options,issuedDate:'2026-11-13'}));await ready(p);return {p,errors};}
async function assertToc(p){const data=await p.evaluate(()=>{const pages=[...document.querySelectorAll('.pagedjs_page')];return {pages:pages.length,toc:[...document.querySelectorAll('.toc-link')].map(a=>({label:a.querySelector('.toc-label').textContent,shown:Number(a.querySelector('.toc-page').textContent),actual:pages.indexOf(document.querySelector(a.getAttribute('href')).closest('.pagedjs_page'))+1})),layout:window.reportLayout};});assert.equal(data.pages,data.layout.pages);for(const x of data.toc)assert.equal(x.shown,x.actual,x.label);return data;}

for(const width of [1200,320])test('report titles match across cover, contents, linked topics and print '+width,async t=>{
 const cover='건강검진 결과 및 관리 안내';
 const confirmed='가상 경과 관찰';
 const older='가상 검사 결과와 생활 습관 변화에 관한 장기 관리 및 추적 기록을 함께 살펴보는 방문 요약 항목';
 const finding='저장된 검진 소견입니다.';
 const followup='권고 시점: 가상 재검 일정';
 const action='실천 방법: 보존할 가상 관리 계획';
 const d={...h.blank(),date:'2026-11-13',veterinarian:'가상 수의사',reviewed:true,clinicalStatus:'complete',
  overview:'표지와 목차를 확인할 가상 기록입니다.',
  summary:'['+confirmed+']\n'+finding+'\n\n['+older+']\n기존 입력의 소견을 유지합니다.',
  management:'공통으로 확인할 가상 관리 안내입니다.\n\n['+confirmed+']\n'+action+'\n\n['+older+']\n실천 방법: 이전 입력의 관리 내용을 유지합니다.',
  followup:'공통으로 확인할 가상 재검 안내입니다.\n\n['+confirmed+']\n'+followup+'\n\n['+older+']\n권고 시점: 이전 입력의 재검 시점을 유지합니다.',
  exams:{physical:'유지할 가상 신체검사 소견'}};
 d.managementIssues=[{id:'renamed',title:confirmed,finding,action,timing:followup,meaning:'선택할 가상 추가 설명입니다.',
  status:'followup',confirmed:true,basis:h.managementBasis(d),links:['exam:physical']}];
 const baseline=JSON.stringify(d),{p,errors}=await open(d,{},width);
 t.after(()=>p.close());
 const report=p.locator('#report-pages');
 const expected=['검진 결과 요약',confirmed,older,'공통 관리 및 재검 계획','신체검사·진료 소견'];
 assert.equal(await p.title(),cover);
 assert.equal(await report.locator('#report-cover').innerText(),cover);
 assert.equal(await report.locator('.draft').count(),0);
 assert.equal(await report.locator('.management-wide-table').count(),1);
 assert.deepEqual(await report.locator('.toc-group').allTextContents(),['검진 소견 및 관리 계획','상세 검사 결과']);
 assert.equal(await report.locator('.toc-subgroup').innerText(),'항목별 소견 및 관리 계획');
 assert.deepEqual(await report.locator('.toc-topic .toc-label').allTextContents(),[confirmed,older]);
 for(const title of [confirmed,older]){
  const topic=report.locator('[data-report-topic][data-report-title="'+title+'"]');
  assert.equal(await topic.locator('.part-title').innerText(),title);
  assert.deepEqual(await topic.locator('.plan-section-title').allTextContents(),['검진 소견','관리 계획','재검 계획']);
 }
 const original=await assertToc(p);
 assert.deepEqual(original.toc.map(record=>record.label),expected);
 assert.equal(await report.locator('.management-page-link').innerText(),original.toc[1].actual+'쪽');
 assert.doesNotMatch(await report.innerText(),/선택할 가상 추가 설명/);
 await p.locator('.report-review-options > summary').click();
 const comparison=p.locator('.report-comparison-group');
 assert.equal(await comparison.locator('h3').innerText(),confirmed);
 await comparison.getByRole('checkbox').check();
 await ready(p);
 assert.match(await report.locator('#report-plan-renamed-summary').innerText(),/선택할 가상 추가 설명/);
 assert.deepEqual((await assertToc(p)).toc.map(item=>item.label),expected);
 await p.locator('.report-review-options > summary').click();
 const sectionTitle=report.locator('[data-report-topic][data-report-title="'+confirmed+'"] .part-title');
 const cardTitle=report.getByRole('button',{name:confirmed+' 상세 보기',exact:true});
 const cardPage=report.locator('.management-page-link[href]');
 const tocLink=report.locator('.toc-topic .toc-link').filter({hasText:confirmed});
 const back=p.locator('[data-report-navigation-return]');
 const headingIsVisible=el=>el===document.activeElement
  &&el.getBoundingClientRect().top>=document.querySelector('.print-tools').getBoundingClientRect().bottom
  &&el.getBoundingClientRect().bottom<innerHeight;
 await tocLink.evaluate(link=>link.scrollIntoView({block:'center'}));
 await tocLink.press('Enter');
 assert.equal(await sectionTitle.evaluate(headingIsVisible),true);
 assert.equal(await back.innerText(),'보던 목차로 돌아가기');
 await back.click();
 await p.waitForFunction(()=>document.activeElement.matches('.toc-link')&&!location.hash);
 await cardPage.click();
 assert.equal(await sectionTitle.evaluate(headingIsVisible),true);
 assert.equal(await back.innerText(),'보던 카드로 돌아가기');
 await p.keyboard.press('Escape');
 await p.waitForFunction(()=>document.activeElement.matches('.management-page-link')&&!location.hash);
 if(width===320){
  await p.getByRole('button',{name:'확대',exact:true}).click();
  await cardTitle.evaluate(control=>{
   const pane=document.querySelector('.report-viewport');
   pane.scrollLeft=0;
   const toolbar=document.querySelector('.print-tools');
   scrollBy({top:control.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-20,behavior:'instant'});
  });
  assert.equal(await cardTitle.evaluate(control=>{
   const link=control.closest('thead').querySelector('.management-page-link');
   return control.getBoundingClientRect().left<innerWidth&&link.getBoundingClientRect().left>innerWidth;
  }),true);
  await cardTitle.click({position:{x:25,y:6}});
  assert.equal(await sectionTitle.evaluate(headingIsVisible),true);
  await back.click();
  await p.waitForFunction(()=>document.activeElement.matches('[data-report-card-title]')&&!location.hash);
  assert.equal(await p.locator('.report-viewport').evaluate(pane=>pane.scrollLeft),0);
  await p.getByRole('button',{name:'페이지 맞춤',exact:true}).click();
 }
 assert.equal(await report.locator('[data-comparison-included]').count(),1);
 const preview=await report.locator('.pagedjs_page').allTextContents();
 await p.evaluate(()=>{window.printCount=0;window.print=()=>window.printCount++;});
 if(width===320)await p.getByRole('button',{name:'확대',exact:true}).click();
 const pdfButton=p.getByRole('button',{name:'PDF 다운로드',exact:true});
 const expectedTargets=await p.evaluate(()=>{
  const pages=[...document.querySelectorAll('.pagedjs_page')];
  return pages.map(sheet=>[...sheet.querySelectorAll('a[href^="#"]')].flatMap(link=>{
   const target=document.getElementById(link.hash.slice(1));
   const index=pages.indexOf(target?.closest('.pagedjs_page'));
   return index<0?[]:Array.from(link.getClientRects(),()=>index);
  }));
 });
 const downloadEvent=p.waitForEvent('download',{timeout:40000});
 const [download]=await Promise.all([downloadEvent,(async()=>{
  await pdfButton.click();
  const pdfStatus=p.locator('[data-report-pdf-status]');
  await p.waitForFunction(()=>/다운로드를 시작|^PDF[^\n]*못했습니다|^PDF[^\n]*없습니다/.test(document.querySelector('[data-report-pdf-status]').textContent));
  assert.match(await pdfStatus.innerText(),/PDF 다운로드를 시작했습니다/);
 })()]);
 assert.equal(await p.evaluate(()=>window.printCount),0);
 assert.equal(download.suggestedFilename(),'가상 환자-건강검진-2026-11-13.pdf');
 const saved=path.join(out,'report-download-'+width+'.pdf');
 await download.saveAs(saved);
 const pdf=await PDFDocument.load(fs.readFileSync(saved));
 const pdfPages=pdf.getPages();
 assert.equal(pdfPages.length,preview.length);
 for(const [index,page] of pdfPages.entries()){
  const dimensions=page.getSize();
  assert.ok(Math.abs(dimensions.width-210*72/25.4)<.01);
  assert.ok(Math.abs(dimensions.height-297*72/25.4)<.01);
  const links=page.node.Annots()?.asArray()||[];
  const destinations=links.map(link=>pdf.context.lookup(link).get(PDFName.of('Dest')).get(0).toString());
  assert.deepEqual(destinations,expectedTargets[index].map(target=>pdfPages[target].ref.toString()));
 }
 assert.ok(expectedTargets.flat().length>expected.length,'card link included in the PDF');
 await p.getByRole('button',{name:'인쇄·PDF 저장',exact:true}).click();
 assert.equal(await p.evaluate(()=>window.printCount),1);
 await p.emulateMedia({media:'print'});
 assert.equal(await p.locator('.print-tools').isVisible(),false);
 assert.equal(await cardTitle.isVisible(),false);
 assert.deepEqual(await report.locator('.pagedjs_page').allTextContents(),preview);
 await p.pdf({path:path.join(out,'report-titles-'+width+'.pdf'),preferCSSPageSize:true,printBackground:true});
 assert.equal(JSON.stringify(d),baseline);
 assert.deepEqual(errors,[]);
});

for(const width of [1200,320])test('linked report sections keep both list positions through stepping and zoom changes '+width,async t=>{
 const titles=['가상 경과 확인','가상 식사 관찰','가상 재검 안내'];
 const issues=titles.map((title,index)=>({id:'sequence-'+index,title,
  finding:'저장된 가상 소견 '+index,action:'실천 방법: 가상 관찰 '+index,
  timing:'권고 시점: 가상 재검 '+index,status:'followup',confirmed:true,links:[]}));
 const d=fixture();
 for(const [field,key] of [['summary','finding'],['management','action'],['followup','timing']]){
  d[field]=issues.map(issue=>'['+issue.title+']\n'+issue[key]).join('\n\n');
 }
 const basis=h.managementBasis(d);
 d.managementIssues=issues.map((issue,index)=>({...issue,basis,meaning:index===0?'출력에 선택할 가상 소견':''}));
 const record=JSON.stringify(d),{p,errors}=await open(d,{},width);
 t.after(()=>p.close());
 const report=p.locator('#report-pages'),toolbar=p.locator('.print-tools');
 const review=p.locator('.report-review-options > summary');
 await review.click();
 await p.locator('[data-comparison-choice]').check();
 await ready(p);await review.click();
 const output=await report.locator('.pagedjs_page').allTextContents();
 const previous=toolbar.getByRole('button',{name:'이전 항목',exact:true});
 const next=toolbar.getByRole('button',{name:'다음 항목',exact:true});
 const toCard=toolbar.getByRole('button',{name:'보던 카드로 돌아가기',exact:true});
 const toToc=toolbar.getByRole('button',{name:'보던 목차로 돌아가기',exact:true});
 const zoom=toolbar.getByRole('button',{name:'확대',exact:true});
 const fit=toolbar.getByRole('button',{name:'페이지 맞춤',exact:true});
 const toc=title=>report.locator('.toc-link').filter({hasText:title});
 const heading=title=>report.locator('.part-title').filter({hasText:title});

 async function place(control,left,gap){
  await control.evaluate((node,{left,gap})=>{
   const pane=document.querySelector('.report-viewport'),toolbar=document.querySelector('.print-tools');
   pane.scrollLeft=left===-1?pane.scrollWidth:left;
   scrollBy({top:node.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-gap,behavior:'instant'});
   node.focus({preventScroll:true});
  },{left,gap});
 }
 async function position(){
  return await p.evaluate(()=>({
   mode:document.querySelector('[data-report-view=enlarged]').getAttribute('aria-pressed'),
   x:document.querySelector('.report-viewport').scrollLeft,y:window.scrollY
  }));
 }
 async function assertHeading(title){
  assert.equal(await heading(title).evaluate(node=>node===document.activeElement&&
   node.getBoundingClientRect().top>=document.querySelector('.print-tools').getBoundingClientRect().bottom),true);
 }
 async function assertReturn(control,origin){
  const focused=await control.elementHandle();
  await p.waitForFunction(node=>node===document.activeElement,focused);
  const returned=await position();
  assert.equal(returned.mode,origin.mode);
  assert.ok(Math.abs(returned.x-origin.x)<=1,JSON.stringify({origin,returned}));
  assert.ok(Math.abs(returned.y-origin.y)<=2,JSON.stringify({origin,returned}));
 }

 const middleToc=toc(titles[1]);
 await place(middleToc,0,125);
 const topicOrigin=await position();
 await p.keyboard.press('Enter');
 await assertHeading(titles[1]);
 const historyLength=await p.evaluate(()=>history.length);
 await next.click();
 await assertHeading(titles[2]);
 assert.equal(await next.isDisabled(),true);
 await previous.click();
 await previous.click();
 await assertHeading(titles[0]);
 assert.equal(await previous.isDisabled(),true);
 assert.equal(await p.evaluate(()=>history.length),historyLength);
 await toToc.click();
 await assertReturn(middleToc,topicOrigin);

 await zoom.click();
 const summaryToc=toc('검진 결과 요약');
 await place(summaryToc,width===320?90:0,145);
 const summaryOrigin=await position();
 await p.keyboard.press('Enter');
 await assertHeading('검진 결과 요약');
 const pageLink=report.locator('.management-wide-table').filter({hasText:titles[1]}).locator('.management-page-link[href]');
 await place(pageLink,width===320?-1:0,165);
 const cardOrigin=await position();
 if(width===320)assert.ok(cardOrigin.x>summaryOrigin.x&&summaryOrigin.x>0);
 await p.keyboard.press('Enter');
 await assertHeading(titles[1]);
 assert.equal(await toCard.isVisible(),true);
 assert.equal(await toToc.isVisible(),true);
 await next.click();
 await assertHeading(titles[2]);
 await fit.click();
 await toCard.click();
 await assertReturn(pageLink,cardOrigin);
 assert.equal(await toToc.isVisible(),true);
 await p.keyboard.press('Enter');
 await assertHeading(titles[1]);
 await fit.click();
 await toToc.click();
 await assertReturn(summaryToc,summaryOrigin);
 assert.equal(await toToc.isVisible(),false);

 await place(middleToc,width===320?85:0,120);
 const browserOrigin=await position();
 await p.keyboard.press('Enter');
 await assertHeading(titles[1]);
 await fit.click();await p.goBack();
 await assertReturn(middleToc,browserOrigin);
 assert.match(await report.locator('[data-comparison-included]').innerText(),/출력에 선택할 가상 소견/);
 await p.emulateMedia({media:'print'});
 assert.equal(await toolbar.isVisible(),false);
 assert.deepEqual(await report.locator('.pagedjs_page').allTextContents(),output);
 assert.equal(JSON.stringify(d),record);
 assert.deepEqual(errors,[]);
});

test('contents and reading note stay together across cover overflow boundaries',async()=>{
 for(const lines of Array.from({length:20},(_,i)=>i+1)){
  const d=fixture();d.overview=Array.from({length:lines},(_,i)=>'관찰 '+(i+1)+': 입력한 검사 결과와 관찰 내용을 함께 검토합니다.').join('\n');
  d.exams.radiograph='가상 방사선 소견';d.exams.ultrasound='가상 초음파 소견';
  const {p}=await open(d);await assertToc(p);
  const placement=await p.evaluate(()=>({toc:document.querySelector('.report-toc').closest('.pagedjs_page').dataset.pageNumber,note:document.querySelector('.report-guide').closest('.pagedjs_page').dataset.pageNumber}));
  if(placement.toc!==placement.note)await p.pdf({path:path.join(out,'orphan-before.pdf'),preferCSSPageSize:true,printBackground:true});
  assert.equal(Number(placement.toc),2);assert.equal(await p.locator('.report-cover-page').count(),1);assert.ok((await p.locator('#report-pages').innerText()).includes('관찰 '+lines+':')); assert.equal(placement.toc,placement.note,'cover with '+lines+' summary lines');
  if(lines===10)await p.pdf({path:path.join(out,'contents-fixed.pdf'),preferCSSPageSize:true,printBackground:true});
  await p.close();
 }
});
test('A4 report has matching automatic contents, bundled fonts and one comparison table',async()=>{const d=fixture(),previous={...d,date:'2025-11-13',labs:d.labs.map(r=>({...r,value:'10'}))};const {p,errors}=await open(d,{previous});const data=await assertToc(p);assert.ok(data.toc.some(x=>x.label==='관리 및 재검 계획'));assert.equal(await p.locator('.lab-guide').count(),0);assert.doesNotMatch(await p.locator('#report-pages').innerText(),/PRIVATE_REVIEW_NOT_FOR_PRINT|의료진 검토 완료|의료진 종합소견|대조 상태/);assert.equal(await p.locator('.lab-table .lab-result').count(),d.labs.length);for(const value of Object.values(d.exams))assert.ok((await p.locator('#report-pages').innerText()).includes(value));assert.equal(await p.locator('.lab-table').evaluateAll(ts=>ts.every(t=>!!t.querySelector('thead'))),true);assert.ok(await p.evaluate(()=>document.fonts.check('600 11pt CarestepReport')));await p.pdf({path:path.join(out,'standard.pdf'),preferCSSPageSize:true,printBackground:true});await p.pdf({path:path.join(out,'no-background.pdf'),preferCSSPageSize:true,printBackground:false});fs.writeFileSync(path.join(out,'standard.json'),JSON.stringify(data));await p.locator('.pagedjs_page').first().screenshot({path:path.join(out,'cover.png')});assert.deepEqual(errors,[]);await p.close();});
test('guide selection and representative image changes rebuild contents without losing photos',async()=>{const d=fixture();const data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDasAAAAASUVORK5CYII=';d.images=Array.from({length:5},(_,i)=>({id:'image-'+i,kind:'ultrasound',caption:'가상 영상 '+i,dataUrl:data,includeInPrint:true}));const {p,errors}=await open(d);assert.equal(await p.locator('.photo-row.featured figure').getAttribute('data-photo-id'),'image-0');await p.locator('details').first().evaluate(e=>e.open=true);await p.locator('[data-featured-kind=ultrasound]').selectOption('image-3');await ready(p);assert.equal(await p.locator('.photo-row.featured figure').getAttribute('data-photo-id'),'image-3');assert.equal(await p.locator('.photo-row figure').count(),5);await p.locator('[data-include-guides]').check();await ready(p);assert.ok(await p.locator('.lab-guide').count()>0);await assertToc(p);await p.pdf({path:path.join(out,'guides-photos.pdf'),preferCSSPageSize:true,printBackground:true});const choice=p.locator('[data-guide-choice]').first();const label=await choice.evaluate(e=>e.parentElement.textContent.trim());await choice.uncheck();await ready(p);assert.ok(!(await p.locator('[data-guide-key] h3').allTextContents()).includes(label));await p.locator('[data-photo-layout]').selectOption('paired');await ready(p);assert.equal(await p.locator('.photo-row.featured').count(),0);assert.equal(await p.locator('.photo-row figure').count(),5);await p.locator('[data-include-guides]').uncheck();await ready(p);assert.equal(await p.locator('[data-report-appendix=true]').count(),0);await assertToc(p);assert.deepEqual(errors,[]);await p.close();});
test('long prose and 160 laboratory values retain every end marker and correct contents',async()=>{const d=fixture();d.overview='검증용 핵심 요약입니다. '.repeat(95);d.summary='[긴 종합소견]\n'+('가상 소견과 검사 조건을 확인합니다. '.repeat(230))+' SUMMARY_END_MARKER';d.management='[긴 관리계획]\n실천 방법: '+('관찰 내용을 날짜와 함께 기록합니다. '.repeat(225))+' MANAGEMENT_END_MARKER';d.followup='[긴 재검계획]\n목적: '+('기록된 변화를 담당 수의사와 확인합니다. '.repeat(215))+' FOLLOWUP_END_MARKER';d.labs=Array.from({length:160},(_,i)=>h.row({name:'LAB_'+String(i+1).padStart(3,'0'),value:String(i+1),unit:'U',reference:'1–100',source:'가상 검사실',confirmed:true}));const {p,errors}=await open(d);const data=await assertToc(p),text=await p.locator('#report-pages').innerText();assert.equal(await p.locator('.report-cover-page').count(),1);assert.equal(await p.locator('.report-contents-page').first().evaluate(e=>e.closest('.pagedjs_page').dataset.pageNumber),'2');assert.ok(await p.locator('[data-report-title="검진 결과 요약"]').count()>0);assert.equal((await p.locator('#report-pages .report-highlights').innerText()).replace(/\s/g,''),d.overview.replace(/\s/g,''));assert.ok(await p.locator('#report-pages .plan-topic').evaluateAll(nodes=>nodes.every(n=>!!n.nextElementSibling?.textContent.trim())),'subheading and first content share a page');for(const m of ['SUMMARY_END_MARKER','MANAGEMENT_END_MARKER','FOLLOWUP_END_MARKER'])assert.ok(text.includes(m),m);assert.equal(await p.locator('.lab-table .lab-result').count(),160);await p.pdf({path:path.join(out,'long.pdf'),preferCSSPageSize:true,printBackground:true});fs.writeFileSync(path.join(out,'long.json'),JSON.stringify(data));assert.deepEqual(errors,[]);await p.close();});
test('short report keeps cover, contents and summary separate at all preview widths',async()=>{const d={...h.blank(),date:'2026-11-13',summary:'짧은 가상 종합소견',reviewed:true,clinicalStatus:'complete',veterinarian:'가상 수의사'};const {p}=await open(d,{},390);const original=await assertToc(p);assert.ok(original.pages===3);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.setViewportSize({width:1200,height:1000});assert.equal((await assertToc(p)).pages,original.pages);await p.close();});
test('stylesheet failure blocks printing and can retry with the same report',async()=>{const p=await browser.newPage();await routeReportAssets(p.context());await p.route('**/healthcheck-report-layout.css?*',r=>r.fulfill({status:503,body:'Unavailable'}));await p.setContent(h.reportHTML(fixture(),patient,[],brand));await p.locator('[data-rebuild]').waitFor({state:'visible'});assert.equal(await p.locator('[data-print]').isDisabled(),true);assert.equal(await p.locator('body').getAttribute('data-report-ready'),'false');await p.unroute('**/healthcheck-report-layout.css?*');await p.locator('[data-rebuild]').click();await ready(p);await assertToc(p);await p.close();});

test('each examination section starts on its own page while biochemistry keeps one table',async()=>{
 const d=fixture();d.labs.push(h.row({name:'USG',value:'1.03',group:'요검사',confirmed:true}),h.row({name:'Total T4',value:'2',group:'호르몬검사',confirmed:true}));d.exams.radiograph='가상 방사선 소견';d.exams.ultrasound='가상 초음파 소견';
 const {p,errors}=await open(d),toc=await assertToc(p);
 const sections=await p.locator('.report-part[data-new-page=true]:not([data-report-appendix=true])').evaluateAll(parts=>parts.map(part=>({title:part.dataset.reportTitle,page:part.closest('.pagedjs_page').dataset.pageNumber,first:part.closest('.pagedjs_page').querySelector('.report-part')===part})));
 assert.deepEqual(sections.map(s=>s.title),['목차','검진 결과 요약','종합소견','관리 및 재검 계획','신체검사·진료 소견','혈액검사 · CBC','혈액검사 · 생화학','요검사','추가 검사','방사선 검사','초음파 검사','구강·치아 검사']);assert.equal(new Set(sections.map(s=>s.page)).size,sections.length);assert.ok(sections.every(s=>s.first));
 const bio=p.locator('[data-report-title="혈액검사 · 생화학"]');assert.equal(await bio.locator('table').count(),1);assert.equal(await bio.locator('.lab-source').count(),1);assert.equal(await bio.locator('thead').count(),1);assert.ok(await bio.locator('.lab-group-row').count()>3);
 assert.ok(await bio.locator('.lab-abnormal').count()>0);assert.ok(toc.pages>=8);assert.deepEqual(errors,[]);
 await p.pdf({path:path.join(out,'all-sections.pdf'),preferCSSPageSize:true,printBackground:true});await p.close();
});

test('report modes preserve all results and allow selected explanations without renumbering errors',async()=>{
 const d=fixture(),{p}=await open(d);const results=await p.locator('.lab-result').allTextContents();
 assert.equal(await p.locator('[data-report-mode]').inputValue(),'concise');
 await p.locator('[data-report-mode]').selectOption('detailed');await ready(p);assert.ok(await p.locator('.lab-guide').count()>5);assert.deepEqual(await p.locator('.lab-result').allTextContents(),results);await assertToc(p);
 await p.locator('details').first().evaluate(e=>e.open=true);await p.locator('[data-guide-choice]').first().uncheck();await ready(p);assert.equal(await p.locator('[data-report-mode]').inputValue(),'custom');
 await p.locator('[data-report-mode]').selectOption('concise');await ready(p);assert.equal(await p.locator('.lab-guide').count(),0);assert.deepEqual(await p.locator('.lab-result').allTextContents(),results);await assertToc(p);await p.close();
});

test('long tables and 24 photos have continuation labels, repeated headers and sequential captions',async()=>{
 const d=fixture();d.labs=Array.from({length:100},(_,i)=>h.row({name:'TEST '+i,group:'기타 혈액검사',value:String(i),unit:'U',reference:'1–30',source:'가상 검사실',confirmed:true}));
 const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDasAAAAASUVORK5CYII=';
 d.images=Array.from({length:24},(_,i)=>({id:'review-'+i,kind:'ultrasound',caption:'가상 영상 소견 '+i,dataUrl:src,includeInPrint:true}));
 const {p,errors}=await open(d);await p.locator('details').first().evaluate(e=>e.open=true);await p.locator('[data-featured-kind=ultrasound]').selectOption('review-12');await ready(p);
 assert.equal(await p.locator('.photo-row.featured figcaption b').innerText(),'초음파 · 대표 영상');
 assert.deepEqual(await p.locator('.photo-row:not(.featured) figcaption b').allTextContents(),Array.from({length:23},(_,i)=>'초음파 '+(i+1)));
 assert.equal(await p.locator('.photo-caption').count(),24);assert.equal(await p.locator('.lab-result').count(),100);const fragments=await p.locator('.lab-table').evaluateAll(ts=>ts.map(t=>t.querySelectorAll('.lab-result').length));assert.ok(fragments.at(-1)>=3,'last table page is not a lone row: '+fragments);assert.equal(fragments.reduce((a,b)=>a+b,0),100);
 assert.ok(await p.locator('[data-continuation]').count()>0);
 assert.ok(await p.locator('.lab-table').evaluateAll(t=>t.length>1&&t.every(x=>x.querySelector('thead'))));await assertToc(p);assert.deepEqual(errors,[]);
 await p.pdf({path:path.join(out,'long-photos.pdf'),preferCSSPageSize:true,printBackground:true});await p.close();
});


test('first page is a dedicated identity-only cover with clinical content after contents',async()=>{
 const {p,errors}=await open(fixture());
 const first=p.locator('.pagedjs_page').first();
 const text=await first.innerText();
 for(const expected of ['건강검진 결과 및 관리 안내',brand.name,brand.address,brand.phone,patient.name,patient.guardianName,patient.chartNumber,'건강검진일','2026-11-13'])assert.ok(text.includes(expected),expected);
 assert.equal(await first.locator('.report-toc,.part-title').count(),0);assert.equal(await first.locator('.cover-summary,.cover-actions,.report-coverage,.report-prior').count(),0);assert.doesNotMatch(text,/이번 검진의 핵심 소견|집에서 할 일|다음 재검/);
 assert.equal(await p.locator('.report-cover-page').count(),1);
 assert.equal(await p.locator('[data-report-title="검진 결과 요약"]').count(),1);assert.equal(await p.locator('[data-report-title="검진 결과 요약"]').evaluate(e=>e.closest('.pagedjs_page').dataset.pageNumber),'3');
 const contents=p.locator('.pagedjs_page').nth(1);
 assert.equal(await contents.locator('.report-toc').count(),1);
 assert.equal(await contents.locator('.cover-summary').count(),0);assert.equal(await contents.locator('.part-title').count(),0,'contents remain on an independent sheet');
 assert.equal(await p.locator('.report-contents-page').count(),1);
 assert.ok(await contents.locator('.report-toc tr').evaluateAll(rows=>rows.length>0&&rows.every(r=>r.children.length===1)));
 await assertToc(p);assert.deepEqual(errors,[]);
 await first.screenshot({path:path.join(out,'dedicated-cover.png')});
 await p.pdf({path:path.join(out,'dedicated-cover.pdf'),preferCSSPageSize:true,printBackground:true});await p.close();
});


test('table tail balancing preserves ordered results, comparison columns and readable type across lengths',async()=>{
 for(const count of [23,24,25,99,100,101]){
  const d=fixture();d.labs=Array.from({length:count},(_,i)=>h.row({name:'TAIL_'+String(i).padStart(3,'0'),group:'기타 혈액검사',value:String(i+1),unit:'U',reference:'1–30',confirmed:true}));
  const previous={...d,date:'2025-11-13',labs:d.labs.map(r=>({...r,value:'10'}))};const {p,errors}=await open(d,{previous},count%2?390:1200);
  const fragments=await p.locator('.lab-table').evaluateAll(ts=>ts.map(t=>t.querySelectorAll('.lab-result').length));
  assert.equal(fragments.reduce((a,b)=>a+b,0),count);if(fragments.length>1&&fragments.at(-2)>=6)assert.ok(fragments.at(-1)>2,'unbalanced '+count+': '+fragments);
  assert.deepEqual(await p.locator('.lab-result td:first-child').allTextContents(),d.labs.map(r=>r.name));
  assert.ok(await p.locator('.lab-result').evaluateAll(rs=>rs.every(r=>r.cells.length===6&&parseFloat(getComputedStyle(r.cells[1]).fontSize)>=14.6)));
  assert.ok(await p.locator('.lab-table').evaluateAll(ts=>ts.every(t=>!!t.querySelector('thead'))));await assertToc(p);assert.deepEqual(errors,[]);await p.close();
 }
});


test('dedicated cover keeps logo and identity only across desktop, mobile and output modes',async()=>{
 for(const width of [390,1200]){
  const d=fixture(),p=await browser.newPage({viewport:{width,height:1000}});await routeReportAssets(p.context());
  const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDasAAAAASUVORK5CYII=';
  const original=JSON.stringify(d);await p.setContent(h.reportHTML(d,patient,[],{...brand,logo}));await ready(p);
  for(const mode of ['concise','summary','detailed']){
   await p.locator('[data-report-mode]').selectOption(mode);await ready(p);
   const cover=p.locator('.pagedjs_page').first();assert.equal(await p.locator('.report-cover-page').count(),1);
   assert.equal(await cover.locator('.hospital-cover img').count(),1);assert.ok(await cover.locator('.hospital-cover img').evaluate(e=>e.complete&&e.naturalWidth>0));
   assert.equal(await cover.locator('.cover-summary,.cover-actions,.report-toc,.part-title').count(),0);assert.ok(await cover.evaluate(page=>{const area=page.querySelector('.pagedjs_page_content').getBoundingClientRect(),title=page.querySelector('.cover-heading').getBoundingClientRect(),patient=page.querySelector('.patient-block').getBoundingClientRect(),meta=page.querySelector('.cover-meta').getBoundingClientRect(),hospital=page.querySelector('.hospital-cover').getBoundingClientRect();return title.top-area.top<30&&title.bottom<=patient.top&&patient.bottom<=meta.top&&meta.bottom<hospital.top&&hospital.top>area.top+area.height*.75&&hospital.bottom<=area.bottom;}),'title and identity at top, hospital at bottom without overlap');
   assert.ok((await cover.innerText()).includes(patient.guardianName));assert.ok((await cover.innerText()).includes(brand.phone));
   assert.ok((await p.locator('#report-pages').innerText()).includes(d.overview.split('\n')[0]));
   assert.ok(await p.locator('[data-report-title="검진 결과 요약"]').evaluate(e=>Number(e.closest('.pagedjs_page').dataset.pageNumber)>1));
   await assertToc(p);
  }
  assert.equal(JSON.stringify(d),original);await p.close();
 }
});
