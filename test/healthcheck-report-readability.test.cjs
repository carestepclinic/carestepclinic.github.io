const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright'),h=require('../healthcheck-record.js'),{routeReportAssets}=require('./report-assets.cjs');
const out=path.resolve(__dirname,'../../healthcheck-readability-20261117');fs.mkdirSync(out,{recursive:true});let browser;
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});after(()=>browser?.close());
const finding='의료진이 확인한 가상 관찰 내용입니다. 추가 확인 사항은 진료 계획을 따릅니다.';
function fixture(){const d={...h.blank(),date:'2026-11-17',veterinarian:'가상 수의사',summary:'[기존 종합소견]\n'+finding+'\n\n고유 안내 문장은 계속 보존합니다.',exams:{cardiac:'확인한 가상 청진 소견입니다.'},labs:[h.row({id:'lab-1',name:'CREA',value:'2.4',reference:'0.5–1.8',unit:'mg/dL',confirmed:true})],reviewed:true,clinicalStatus:'complete'};d.managementIssues=[{id:'issue-one',title:'가상 관찰 관리',sourcesummary:'[기존 종합소견]\n'+finding,finding,status:'followup',meaning:'판단한 내용의 의미를 설명하는 합성 문장입니다.',action:'안내받은 내용을 기록합니다.',timing:'2026-12-01',tests:'예약 검사',links:['exam:cardiac','lab:lab-1'],confirmed:true,basis:h.managementBasis(d)}];return d;}
async function ready(p){await p.waitForFunction(()=>document.body.dataset.reportReady==='true'||!document.querySelector('[data-rebuild]').hidden);assert.equal(await p.locator('body').getAttribute('data-report-ready'),'true',await p.locator('.print-state').innerText());}
async function open(d=fixture(),width=1200,height=1000){const p=await browser.newPage({viewport:{width,height}});await routeReportAssets(p.context());await p.setContent(h.reportHTML(d,{name:'가상 환자',species:'cat',guardianName:'가상 보호자'},[],{name:'가상 동물병원'}));await ready(p);return p;}
async function boundaries(p){assert.ok(await p.locator('#report-pages .report-part').evaluateAll(parts=>{const seen=new Set();return parts.every(part=>{const key=part.dataset.reportPart;if(seen.has(key))return true;seen.add(key);return part.dataset.newPage!=='true'||part.closest('.pagedjs_page').querySelector('.report-part')===part;});}));assert.ok(await p.locator('#report-pages .toc-link').evaluateAll(links=>{const pages=[...document.querySelectorAll('.pagedjs_page')];return links.every(a=>Number(a.querySelector('.toc-page').textContent)===pages.indexOf(document.querySelector(a.getAttribute('href')).closest('.pagedjs_page'))+1);}));}
for(const width of [390,1200])test('preview summary edits are isolated, reversible and do not cut long clinical sentences '+width,async()=>{const d=fixture();d.managementIssues[0].finding='안내 조건을 확인하는 긴 가상 문장입니다. '.repeat(12)+'원문 마지막 보존';const original=JSON.stringify(d),p=await open(d,width);const printed=p.locator('#report-pages [data-management-summary="issue-one|finding"]');assert.equal(await printed.innerText(),h.managementBrief(d.managementIssues[0].finding));assert.match(await p.locator('#report-pages').innerText(),/원문 마지막 보존/);await p.locator('.report-review-options>summary').click();await p.locator('.report-summary-review>summary').click();const input=p.locator('[data-summary-edit="issue-one|finding"]');await input.fill('확인할 핵심 내용');await input.blur();await ready(p);assert.equal(await printed.innerText(),'확인할 핵심 내용');assert.match(await p.locator('#report-pages').innerText(),/원문 마지막 보존/);assert.equal(JSON.stringify(d),original);await p.locator('[data-summary-reset="issue-one|finding"]').click();await ready(p);assert.equal(await printed.innerText(),h.managementBrief(d.managementIssues[0].finding));await input.fill('잠시 편집');await input.fill(h.managementBrief(d.managementIssues[0].finding));await input.blur();await ready(p);assert.equal(await printed.innerText(),h.managementBrief(d.managementIssues[0].finding));await boundaries(p);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.close();});
test('duplicate paragraphs require explicit choice; unique content and original template survive rebuild',async()=>{const p=await open();await p.locator('.report-review-options>summary').click();assert.equal(await p.locator('[data-duplicate-choice]').count(),1);assert.equal(await p.locator('[data-duplicate-choice]').isChecked(),false);const prose=p.locator('#report-pages .report-linked-prose');assert.match(await prose.innerText(),/추가 확인 사항/);await p.locator('[data-duplicate-choice]').check();await ready(p);assert.doesNotMatch(await prose.innerText(),/추가 확인 사항/);assert.match(await prose.innerText(),/고유 안내 문장은 계속 보존/);assert.match(await p.locator('#report-pages .management-detail').first().innerText(),/추가 확인 사항/);await boundaries(p);await p.locator('[data-duplicate-choice]').uncheck();await ready(p);assert.match(await prose.innerText(),/추가 확인 사항/);await p.close();});
test('320px preview size changes preserve the reading position, omission and A4 output',async()=>{
 const chart=fixture(),original=JSON.stringify(chart),page=await open(chart,320,820);
 const fit=page.getByRole('button',{name:'페이지 맞춤'}),enlarge=page.getByRole('button',{name:'확대',exact:true});
 const viewport=page.locator('#report-viewport'),hint=page.locator('[data-report-pan-hint]');
 const summary=page.locator('#report-pages .management-wide-table');
 const prose=page.locator('#report-pages .report-linked-prose');
 assert.equal(await page.evaluate(()=>window.scrollY),0);
 await enlarge.click();
 assert.equal(await enlarge.getAttribute('aria-pressed'),'true');
 await fit.click();
 assert.equal(await fit.getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>window.scrollY),0);
 await page.locator('.report-review-options>summary').click();
 const duplicate=page.locator('[data-duplicate-choice]');
 await duplicate.check();await ready(page);
 await page.locator('.report-review-options>summary').click();
 await summary.scrollIntoViewIfNeeded();
 const sizes=()=>viewport.evaluate(node=>({view:node.clientWidth,content:node.scrollWidth,left:node.scrollLeft,body:document.documentElement.scrollWidth,sheet:node.querySelector('.pagedjs_page').getBoundingClientRect().width}));
 const readingPage=()=>page.evaluate(()=>{
  const toolbar=document.querySelector('.print-tools');
  return [...document.querySelectorAll('#report-pages .pagedjs_page')].find(sheet=>sheet.getBoundingClientRect().bottom>toolbar.getBoundingClientRect().bottom+10)?.dataset.pageNumber;
 });
 const cardLocation=()=>summary.locator('.management-page-link').evaluate(link=>{
  const target=document.querySelector(link.getAttribute('href'));
  return [Number(link.querySelector('[data-management-page]').textContent),Number(target.closest('.pagedjs_page').dataset.pageNumber)];
 });
 const before=await sizes(),position=await readingPage(),originalLocation=await cardLocation();
 const layout=await page.evaluate(()=>window.reportLayout);
 assert.equal(await fit.getAttribute('aria-pressed'),'true');
 assert.equal(before.body,320);assert.ok(before.sheet<=321&&before.content<=321);
 assert.equal(await hint.isVisible(),false);
 await enlarge.evaluate(button=>button.focus({preventScroll:true}));
 await page.keyboard.press('Enter');
 assert.equal(await enlarge.getAttribute('aria-pressed'),'true');
 assert.equal(await hint.isVisible(),true);
 const larger=await sizes();
 assert.ok(larger.sheet>before.sheet*2&&larger.content>larger.view);
 assert.equal(larger.body,320);assert.equal(await readingPage(),position);
 assert.equal(await viewport.getAttribute('tabindex'),'0');
 await viewport.evaluate(node=>{node.scrollLeft=150;});
 assert.ok((await sizes()).left>0);
 assert.deepEqual(await cardLocation(),originalLocation);
 assert.equal(originalLocation[0],originalLocation[1]);
 assert.equal(await duplicate.isChecked(),true);
 assert.doesNotMatch(await prose.innerText(),/추가 확인 사항/);
 assert.match(await prose.innerText(),/고유 안내 문장/);
 assert.match(await page.locator('#report-pages .management-detail').first().innerText(),/추가 확인 사항/);
 const printLayout=async()=>{
  await page.emulateMedia({media:'print'});
  assert.equal(await enlarge.isVisible(),false);
  await boundaries(page);
  const result=await viewport.evaluate(node=>[...node.querySelectorAll('.pagedjs_page')].map(sheet=>{
   const {width,height}=sheet.getBoundingClientRect();
   return {width,height,text:sheet.textContent};
  }));
  await page.emulateMedia({media:'screen'});
  return result;
 };
 const enlargedPrint=await printLayout();
 await fit.click();
 assert.equal(await fit.getAttribute('aria-pressed'),'true');
 assert.equal((await sizes()).left,0);
 assert.equal(await readingPage(),position);
 assert.deepEqual(await page.evaluate(()=>window.reportLayout),layout);
 assert.deepEqual(await printLayout(),enlargedPrint);
 assert.equal(JSON.stringify(chart),original);
 await page.close();
});
test('removing the only duplicate paragraph removes the empty additional section and keeps its main topic',async()=>{
 const d=fixture();d.summary='[기존 종합소견]\n'+finding;d.managementIssues[0].basis=h.managementBasis(d);
 const p=await open(d),report=p.locator('#report-pages');
 await p.locator('.report-review-options>summary').click();
 await p.locator('[data-duplicate-choice]').check();await ready(p);
 assert.equal(await report.locator('.report-linked-prose').count(),0);
 assert.equal(await report.locator('.toc-link').filter({hasText:'소견·계획 · 가상 관찰 관리'}).count(),1);
 assert.match(await report.locator('#management-detail-issue-one-finding').innerText(),/추가 확인 사항/);
 await boundaries(p);await p.close();
});
test('cover omits optional missing fields; grouped one-column contents, legible linked badges and A4 pages remain',async()=>{const p=await open();assert.doesNotMatch(await p.locator('#report-pages .report-cover-page').innerText(),/나이 미입력|품종 미입력|성별 미입력|체중 미입력/);assert.deepEqual(await p.locator('#report-pages .toc-group').allTextContents(),['관리 요약·계획','상세 검사 결과']);assert.ok(await p.locator('#report-pages .report-toc tr').evaluateAll(rows=>rows.every(r=>r.children.length===1)));const evidence=p.locator('#report-pages .finding-row .management-evidence');assert.equal(await evidence.count(),1);assert.ok(await evidence.evaluate(e=>e.parentElement.getAttribute('role')==='cell'&&parseFloat(getComputedStyle(e.querySelector('.management-badge')).fontSize)>=12.6));assert.ok(await p.locator('#report-pages [data-management-ref]').evaluateAll(links=>links.every(a=>/^관리 계획 \d+쪽$/.test(a.textContent))));await boundaries(p);await p.pdf({path:path.join(out,'readability.pdf'),preferCSSPageSize:true,printBackground:true});await p.pdf({path:path.join(out,'readability-no-background.pdf'),preferCSSPageSize:true,printBackground:false});await p.locator('.print-tools').evaluate(e=>e.style.display='none');for(const [title,name] of [['표지','cover'],['목차','contents'],['검진 결과 요약','summary'],['신체검사·진료 소견','findings'],['혈액검사 · 생화학','labs']])await p.locator('.pagedjs_page').filter({has:p.locator('[data-report-title="'+title+'"]')}).first().screenshot({path:path.join(out,name+'.png')});await p.close();});
test('missing required report identity is announced before printing and does not fabricate data',async()=>{const d=fixture();d.veterinarian='';const p=await open(d);await p.locator('.report-review-options>summary').click();assert.match(await p.locator('[data-report-missing]').innerText(),/담당 수의사/);assert.match(await p.locator('.report-review-options>summary').innerText(),/정보 확인 1개/);assert.match(await p.locator('#report-pages .draft').innerText(),/확정 전/);await p.close();});

test('exact duplicates must have the same management topic and plan field, with the original shown at its current page',async()=>{
 const d=fixture(),issue=d.managementIssues[0];
 const action='합성 행동 A를 기록합니다.',timing='합성 일정 B를 확인합니다.',warning='가상 조건 C에 해당하면 먼저 연락합니다.';
 const partial='합성 조건부 문장을 확인합니다.',different='별도 가상 안내도 유지합니다.';
 d.overview='직접 작성한 독립적인 요약입니다.';
 d.summary='[가상 관찰 관리]\n'+finding+'\n\n'+partial+'\n\n[다른 관리 항목]\n'+finding;
 issue.sourcesummary='';
 d.management='[가상 관찰 관리]\n실천 방법: '+action+'\n\n[별도 계획]\n'+different;
 d.followup='[가상 관찰 관리]\n권고 시점: '+timing+'\n조기 상담 기준: '+warning;
 issue.meaning='조건 D에서만 '+partial+' 다른 조건에는 적용하지 않습니다.';
 issue.action=action;
 issue.timing='권고 시점: '+timing+'\n조기 상담 기준: '+warning;
 issue.basis=h.managementBasis(d);
 const original=JSON.stringify(d),p=await open(d);
 const report=p.locator('#report-pages'),review=p.locator('.report-review-options');
 const title='소견·계획 · '+issue.title;
 assert.equal(await report.locator('.part-title').getByText(title,{exact:true}).count(),1);
 assert.equal(await report.locator('.toc-link').filter({hasText:title}).count(),1);
 assert.match((await report.locator('[data-report-title="'+title+'"] .report-linked-prose').allTextContents()).join(' '),new RegExp(warning));
 await review.locator(':scope>summary').click();
 const choices=review.locator('fieldset').filter({has:p.locator('[data-duplicate-choice]')});
 assert.deepEqual(await choices.locator('pre').allTextContents(),[finding,'실천 방법: '+action,'권고 시점: '+timing,'조기 상담 기준: '+warning]);
 assert.equal(await review.locator('[data-duplicate-choice]:checked').count(),0);
 const choice=choices.filter({hasText:'실천 방법: '+action});
 const link=choice.getByRole('link');
 assert.match(await link.textContent(),/소견·계획 · 가상 관찰 관리 · 집에서 실천할 일 · \d+쪽/);
 const pageNumber=await p.locator('#report-pages #management-detail-issue-one-action').evaluate(node=>node.closest('.pagedjs_page').dataset.pageNumber);
 assert.ok((await link.textContent()).endsWith(pageNumber+'쪽'));
 assert.equal(await link.getAttribute('href'),'#management-detail-issue-one-action');
 await choice.locator('[data-duplicate-choice]').check();
 await ready(p);
 const legacy=report.locator('.report-problem');
 assert.doesNotMatch((await legacy.allTextContents()).join(' '),new RegExp(action));
 assert.match((await legacy.allTextContents()).join(' '),new RegExp(warning));
 assert.match((await legacy.allTextContents()).join(' '),new RegExp(different));
 assert.match((await legacy.allTextContents()).join(' '),new RegExp(partial));
 assert.equal(await report.locator('#management-detail-issue-one-action p').textContent(),action);
 assert.equal(await report.locator('#management-detail-issue-one-timing p').textContent(),issue.timing);
 assert.equal(await report.locator('[data-report-title="검진 결과 요약"] .management-table').count(),1);
 assert.equal(await report.locator('[data-report-title="소견·계획 · 가상 관찰 관리"] .report-legacy-block .plan-section-title').getByText('관리 계획',{exact:true}).count(),0);
 assert.equal(await report.locator('.toc-link').filter({hasText:title}).count(),1);
 await boundaries(p);
 await p.evaluate(()=>{window.printCalls=0;window.print=()=>window.printCalls++;});
 await p.locator('[data-print]').click();
 assert.equal(await p.evaluate(()=>window.printCalls),1);
 const preview=await p.evaluate(()=>{
  const pages=[...document.querySelectorAll('#report-pages .pagedjs_page')];
  const summary=pages.findIndex(page=>page.querySelector('[data-report-title="검진 결과 요약"] .management-table'));
  const detail=pages.findIndex(page=>page.querySelector('#management-detail-issue-one-action'));
  return {pages:pages.length,summaryPage:summary+1,detailPage:detail+1};
 });
 await p.emulateMedia({media:'print'});
 assert.equal(await p.locator('.print-tools').isVisible(),false);
 assert.equal(await report.locator('.pagedjs_page').count(),preview.pages);
 assert.equal(await report.locator('#management-detail-issue-one-timing p').textContent(),issue.timing);
 const pdf=process.env.HC_REPORT_REVIEW_TEST_PDF;
 if(pdf){
  await p.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});
  fs.writeFileSync(pdf+'.json',JSON.stringify(preview));
 }
 assert.equal(JSON.stringify(d),original);
 await p.close();
});

test('an untitled or ambiguous plan keeps identical prose outside the duplicate choices',async()=>{
 const d=fixture();
 d.summary=finding+'\n\n[가상 관찰 관리]\n'+finding;
 d.managementIssues[0].sourcesummary='';
 d.managementIssues[0].basis=h.managementBasis(d);
 d.managementIssues.push({...d.managementIssues[0],id:'second-card',confirmed:false});
 const p=await open(d);
 assert.equal(await p.locator('[data-duplicate-choice]').count(),0);
 assert.equal(await p.locator('#report-pages [data-report-legacy=true] .report-problem p').count(),2);
 assert.equal(await p.locator('#report-pages [data-management-detail=finding] p').count(),1);
 await p.close();
});

test('an explicit source topic takes precedence over a different topic with the current card name',async()=>{
 const d=fixture(),issue=d.managementIssues[0];
 d.summary='[기존 종합소견]\n'+finding+'\n\n[가상 관찰 관리]\n'+finding;
 issue.basis=h.managementBasis(d);
 const p=await open(d);
 assert.equal(await p.locator('[data-duplicate-choice]').count(),1);
 assert.equal(await p.locator('#report-pages [data-duplicate-key]').evaluate(node=>node.closest('.report-problem').querySelector('h3').textContent),'기존 종합소견');
 await p.close();
});

test('a continued condition is part of the detailed instruction and prevents a partial match',async()=>{
 const d=fixture(),issue=d.managementIssues[0];
 d.followup='[가상 관찰 관리]\n권고 시점: 가상 일정 E를 확인합니다.';
 issue.timing='권고 시점: 가상 일정 E를 확인합니다.\n보호자 일정이 확인된 경우에만 적용합니다.';
 issue.basis=h.managementBasis(d);
 const p=await open(d);
 assert.ok((await p.locator('[data-duplicate-options] pre').allTextContents()).every(text=>!text.includes('가상 일정 E')));
 assert.match(await p.locator('#report-pages [data-management-detail=timing] p').innerText(),/확인된 경우에만 적용합니다/);
 assert.match((await p.locator('#report-pages .report-linked-prose').allTextContents()).join(' '),/가상 일정 E를 확인합니다/);
 await p.close();
});

test('a followup with a continuation in the saved prose stays together in the same report topic',async()=>{
 const d=fixture(),issue=d.managementIssues[0],timing='가상 일정 F를 확인합니다.';
 const condition='보호자 일정이 확인된 경우에만 적용합니다.';
 d.followup='['+issue.title+']\n권고 시점: '+timing+'\n'+condition;
 issue.timing=timing;issue.basis=h.managementBasis(d);
 const p=await open(d),report=p.locator('#report-pages');
 assert.ok((await p.locator('[data-duplicate-options] pre').allTextContents()).every(text=>!text.includes(timing)));
 const linked=(await report.locator('[data-report-prose-field="followup"]').allTextContents()).join(' ');
 assert.ok(linked.includes(timing)&&linked.includes(condition));
 assert.equal(await report.locator('.toc-link').filter({hasText:issue.title}).count(),1);
 await boundaries(p);await p.close();
});

for(const label of ['','관찰 항목'])test('separate preceding conditions must match before a plan paragraph can be omitted '+(label||'plain text'),async()=>{
 const d=fixture();
 const condition='가상 조건 알파에서만 적용합니다.';
 const other='가상 조건 베타에서만 적용합니다.';
 const sentence='합성 관찰 결과를 기록표에 입력합니다.';
 const rows=[
  {title:'같은 앞줄',legacy:condition,detail:condition},
  {title:'다른 앞줄',legacy:condition,detail:other},
  {title:'상세에만 앞줄',legacy:'',detail:condition},
  {title:'기존에만 앞줄',legacy:condition,detail:''}
 ];
 const fieldText=prefix=>[prefix&&label?label+': '+prefix:prefix,'실천 방법: '+sentence].filter(Boolean).join('\n');
 d.summary='';
 d.management=rows.map(row=>'['+row.title+']\n'+fieldText(row.legacy)).join('\n\n');
 const basis=h.managementBasis(d);
 d.managementIssues=rows.map((row,index)=>({
  id:'condition-'+index,title:row.title,status:'care',confirmed:true,basis,
  finding:'가상의 확인 소견',action:fieldText(row.detail),links:[]
 }));
 const original=JSON.stringify(d),p=await open(d);
 await p.locator('.report-review-options>summary').click();
 const selection=p.locator('[data-duplicate-choice]');
 assert.equal(await selection.count(),1);
 assert.match(await p.locator('[data-duplicate-options] a').textContent(),/같은 앞줄/);
 await selection.check();
 await ready(p);
 const plan=title=>p.locator('#report-pages [data-report-title="소견·계획 · '+title+'"] .report-problem');
 assert.equal(await plan('같은 앞줄').getByText(sentence,{exact:true}).count(),0);
 assert.match((await plan('같은 앞줄').allTextContents()).join(' '),new RegExp(condition));
 for(const row of rows.slice(1))assert.equal(await plan(row.title).getByText(sentence,{exact:true}).count(),1);
 for(const [index,row] of rows.entries()){
  assert.equal(await p.locator('#report-pages #management-detail-condition-'+index+'-action p').textContent(),fieldText(row.detail));
 }
 assert.equal(JSON.stringify(d),original);
 await boundaries(p);
 await p.close();
});

for(const width of [390,1200])test('duplicate points to the actual sentence on a continued page '+width,async()=>{
 const d=fixture(),issue=d.managementIssues[0];
 const warning='가상 상황 후반부의 조기 상담 기준입니다.';
 const long=Array.from({length:115},(_,index)=>'합성 '+(index+1)+'번째 관찰에서 기록한 내용과 확인한 조건을 원문에 남깁니다.').join(' ');
 issue.finding='장문 소견 첫 문장입니다. '+long+' 장문 소견의 마지막 문장입니다.';
 issue.timing='목적: '+warning+' '+long+'\n권고 시점: 가상 예정일입니다.\n조기 상담 기준: '+warning;
 d.summary='';
 d.followup='[가상 관찰 관리]\n조기 상담 기준: '+warning+'\n\n[별도 일정]\n고유한 재검 안내는 남겨 둡니다.';
 issue.basis=h.managementBasis(d);
 const original=JSON.stringify(d),p=await open(d,width),report=p.locator('#report-pages');
 await p.locator('.report-review-options>summary').click();
 const option=p.locator('[data-duplicate-options] fieldset').filter({hasText:warning});
 assert.equal(await option.count(),1);
 const actual=()=>p.evaluate(warning=>{
  const sheets=[...document.querySelectorAll('#report-pages .pagedjs_page')],num=element=>sheets.indexOf(element.closest('.pagedjs_page'))+1;
  const start=num(document.querySelector('#report-pages #management-detail-issue-one-timing'));
  const normalize=text=>text.replace(/\s+/g,'');
  const fragment=[...document.querySelectorAll('#report-pages .management-detail[data-management-detail=timing] p')].find(node=>normalize(node.textContent).includes(normalize('조기 상담 기준: '+warning)));
  return {pages:sheets.length,start,warningPage:num(fragment)};
 },warning);
 const first=await actual();
 assert.ok(first.warningPage>first.start);
 const link=option.getByRole('link');
 assert.ok((await link.textContent()).endsWith(' · '+first.warningPage+'쪽'));
 assert.equal(await p.locator('#report-pages '+await link.getAttribute('href')).evaluate(node=>Number(node.closest('.pagedjs_page').dataset.pageNumber)),first.warningPage);
 if(width===1200){
  await p.locator('.report-summary-review>summary').click();
  const edit=p.locator('[data-summary-edit="issue-one|finding"]');
  await edit.fill('인쇄용 가상 요약 문장을 확인하고 원문과 함께 보관합니다. '.repeat(170));
  await edit.blur();
  await ready(p);
  const shifted=await actual();
  assert.ok(shifted.warningPage>first.warningPage);
  assert.ok((await link.textContent()).endsWith(' · '+shifted.warningPage+'쪽'));
  await p.locator('[data-summary-reset="issue-one|finding"]').click();
  await ready(p);
  assert.deepEqual(await actual(),first);
 }
 await option.locator('[data-duplicate-choice]').check();
 await ready(p);
 const selected=await actual();
 assert.ok((await link.textContent()).endsWith(' · '+selected.warningPage+'쪽'));
 assert.doesNotMatch((await report.locator('.report-problem').allTextContents()).join(''),new RegExp(warning));
 assert.match((await report.locator('[data-report-legacy=true]').allTextContents()).join(''),/고유한 재검 안내/);
 assert.match((await report.locator('.management-detail[data-management-detail=finding] p').allTextContents()).join(''),/장문 소견의 마지막 문장/);
 await boundaries(p);
 await p.evaluate(()=>{window.printCalls=0;window.print=()=>window.printCalls++;});
 await p.locator('[data-print]').click();
 assert.equal(await p.evaluate(()=>window.printCalls),1);
 await p.emulateMedia({media:'print'});
 assert.equal(await p.locator('.print-tools').isVisible(),false);
 assert.deepEqual(await actual(),selected);
 const output=process.env.HC_CONTEXT_REPORT_OUT;
 if(output){
  const pdf=path.join(output,'continued-condition-'+width+'.pdf');
  await p.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});
  fs.writeFileSync(pdf+'.json',JSON.stringify({...selected,warning}));
 }
 assert.equal(JSON.stringify(d),original);
 await p.close();
});

function manyDuplicates(fourthTitle='가상 관리 항목 4'){
 const d=fixture(),unique='별도로 작성한 가상 재검 메모입니다.',anotherCondition='별도로 지정한 관찰 조건에서만 확인합니다.';
 const rows=Array.from({length:9},(_,index)=>{
  const n=index+1,title=n===4?fourthTitle:'가상 관리 항목 '+n;
  const finding='가상 소견 '+n+'번을 기록합니다.';
  const action=['목표: 가상 기록 '+n+'번을 확인합니다.','실천 방법: 가상 방법 '+n+'번을 확인합니다.'];
  const observation='관찰 항목: 가상 관찰 '+n+'번을 확인합니다.';
  const earlyConsultation='가상 상담 '+n+'번을 확인합니다.'+
   (n===9?' 초기에 확인할 가상 상담 내용을 기록합니다.'.repeat(26):'');
  const timing=['목적: 가상 재검 '+n+'번을 확인합니다.','권고 시점: 가상 일정 '+n+'번을 확인합니다.','조기 상담 기준: '+earlyConsultation].join('\n');
  return {
   id:'topic-'+n,title,finding,action:[...action,observation].join('\n'),timing,
   savedAction:[...action,index<3?'관찰 항목: '+anotherCondition:observation].join('\n')
  };
 });
 d.summary=rows.map(row=>'['+row.title+']\n'+row.finding).join('\n\n');
 d.management=rows.map(row=>'['+row.title+']\n'+row.savedAction).join('\n\n');
 d.followup=rows.map(row=>'['+row.title+']\n'+row.timing).join('\n\n')+'\n\n[별도 일정]\n'+unique;
 const basis=h.managementBasis(d);
 d.managementIssues=rows.map(({savedAction,...row})=>({...row,status:'care',confirmed:true,basis,links:[]}));
 return {d,unique,anotherCondition};
}

for(const width of [320,1200])test('selected omissions can be checked and removed beside print '+width,async t=>{
 const longTitle='가상 관리 항목 4 보호자 상담과 장기 기록 정리';
 const {d,unique,anotherCondition}=manyDuplicates(longTitle),saved=JSON.stringify(d),p=await open(d,width,width===320?640:1000);
 t.after(()=>p.close());
 const review=p.locator('.report-review-options'),search=review.locator('[data-duplicate-search]');
 const print=p.locator('[data-print]'),status=p.locator('.print-state'),toggle=p.locator('[data-selected-duplicates]');
 const panel=p.locator('[data-selected-duplicate-panel]'),items=panel.locator('li'),pages=p.locator('#report-pages');
 const choose=async query=>{
  await search.fill(query);
  const input=review.locator('fieldset:visible input[data-duplicate-choice]');
  assert.equal(await input.count(),1);
  const key=await input.getAttribute('data-duplicate-choice');
  await input.check();
  await ready(p);
  return key;
 };
 await review.locator(':scope>summary').click();
 const first=await choose('가상 관리 항목 4 관찰');
 const second=await choose('가상 관리 항목 9 상담');
 await search.fill('보이는 후보 없음');
 assert.equal(await review.locator('fieldset:visible').count(),0);
 await toggle.click();
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 assert.equal(await items.count(),2);
 assert.match(await items.nth(0).innerText(),/가상 관리 항목 4 보호자 상담과 장기 기록 정리 · 관찰 항목\s+가상 관찰 4번/);
 assert.match(await items.nth(1).innerText(),/가상 관리 항목 9 · 조기 상담 기준\s+가상 상담 9번/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(width===320){
  const layout=await items.evaluateAll(rows=>rows.map(row=>{
   const title=row.querySelector('strong'),excerpt=row.querySelector('p'),button=row.querySelector('button');
   const box=row.closest('[data-selected-duplicate-panel]').getBoundingClientRect();
   const range=document.createRange(),node=title.firstChild;
   const wordIntact=[...node.textContent.matchAll(/\S+/g)].every(word=>{
    range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
    return new Set([...range.getClientRects()].map(rect=>rect.top)).size===1;
   });
   const excerptRect=excerpt.getBoundingClientRect(),buttonRect=button.getBoundingClientRect();
   const withinPanel=rect=>rect.top>=box.top&&rect.bottom<=box.bottom&&rect.left>=box.left&&rect.right<=box.right;
   return {wordIntact,excerptVisible:withinPanel(excerptRect),buttonVisible:withinPanel(buttonRect),excerptFullWidth:excerptRect.right>=buttonRect.right-1};
  }));
  assert.deepEqual(layout,Array.from({length:2},()=>({wordIntact:true,excerptVisible:true,buttonVisible:true,excerptFullWidth:true})));
 }
 assert.equal(await pages.locator('[data-duplicate-key]').count(),58);
 const pending=await p.evaluate(key=>{
  const status=document.querySelector('.print-state'),print=document.querySelector('[data-print]');
  window.printCalls=0;window.print=()=>window.printCalls++;
  window.omissionStatuses=[];
  new MutationObserver(()=>window.omissionStatuses.push(status.textContent)).observe(status,{childList:true});
  const button=document.querySelector('[data-remove-duplicate="'+key+'"]');
  button.focus();button.click();print.click();
  return {disabled:print.disabled,printed:window.printCalls,text:status.textContent,choice:document.activeElement.dataset.removeDuplicate};
 },first);
 assert.deepEqual(pending,{disabled:true,printed:0,text:'중복 문단 1개 생략 · 미리보기에 반영 중',choice:second});
 assert.equal(await items.count(),1);
 assert.match(await toggle.innerText(),/생략 선택 1개/);
 assert.equal(await search.inputValue(),'보이는 후보 없음');
 await ready(p);
 assert.ok((await p.evaluate(()=>window.omissionStatuses)).every(text=>/중복 문단 1개 생략/.test(text)));
 assert.match(await status.innerText(),/출력 준비 완료 · \d+쪽 · 중복 문단 1개 생략/);
 assert.equal(await pages.locator('[data-duplicate-key="'+first+'"]').count(),1);
 assert.equal(await pages.locator('[data-duplicate-key="'+second+'"]').count(),0);
 assert.ok((await pages.innerText()).includes(unique)&&(await pages.innerText()).includes(anotherCondition));
 await print.click();
 assert.equal(await p.evaluate(()=>window.printCalls),1);
 await items.getByRole('button').press('Enter');
 assert.equal(await items.count(),0);
 assert.match(await panel.innerText(),/생략할 문단을 선택하지 않았습니다/);
 assert.ok(await toggle.evaluate(button=>button===document.activeElement));
 await ready(p);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await pages.locator('[data-duplicate-key]').count(),60);
 assert.equal(await search.inputValue(),'보이는 후보 없음');
 assert.equal(JSON.stringify(d),saved);
});

for(const width of [320,390,1200])test('reviewing 60 duplicate candidates keeps search, returns to the candidate and batches printing '+width,async t=>{
 const {d,unique,anotherCondition}=manyDuplicates(),snapshot=JSON.stringify(d),p=await open(d,width,width<=390?640:1000);
 t.after(()=>p.close());
 const review=p.locator('.report-review-options'),report=p.locator('#report-pages');
 const groups=review.locator('.report-duplicate-group'),search=review.locator('[data-duplicate-search]');
 const state=p.locator('.print-state'),print=p.locator('[data-print]'),back=p.locator('[data-duplicate-return]');
 await review.locator(':scope>summary').click();
 assert.equal(await groups.count(),9);
 assert.equal(await review.locator('[data-duplicate-choice]').count(),60);
 assert.equal(await review.locator('[data-duplicate-choice]:checked').count(),0);
 assert.equal(await review.locator('[data-summary-edit]').first().isVisible(),false);
 await search.fill('결과 없음');
 assert.equal(await groups.filter({visible:true}).count(),0);
 assert.match(await review.locator('[data-duplicate-search-status]').innerText(),/맞는 중복 문단이 없습니다/);
 await search.fill('가상 관리 항목 9 상담');
 const visible=review.locator('fieldset:visible'),original=visible.getByRole('link');
 assert.equal(await visible.count(),1);
 assert.match(await groups.filter({visible:true}).locator('h3').textContent(),/항목 9$/);
 const href=await original.getAttribute('href');
 await original.press('Enter');
 const target=report.locator(href);
 assert.equal(await review.getAttribute('open'),null);
 assert.equal(await back.isVisible(),true);
 assert.ok(await target.evaluate(element=>{
  const rect=element.getBoundingClientRect(),toolbar=document.querySelector('.print-tools').getBoundingClientRect();
  return document.activeElement===element&&rect.top>=toolbar.bottom+1&&rect.top<innerHeight;
 }));
 if(width===390)await back.click();else await target.press('Escape');
 assert.equal(await back.isVisible(),false);
 assert.equal(await search.inputValue(),'가상 관리 항목 9 상담');
 assert.ok(await original.evaluate(link=>link===document.activeElement));
 const candidateVisibility=()=>visible.evaluate(field=>{
  const pane=field.closest('.report-options').getBoundingClientRect();
  const search=field.closest('.report-options').querySelector('[data-duplicate-tools]').getBoundingClientRect();
  const title=field.querySelector('legend').getBoundingClientRect();
  const paragraph=field.querySelector('pre');
  const range=document.createRange();
  range.setStart(paragraph.firstChild,0);range.setEnd(paragraph.firstChild,1);
  const firstLine=range.getBoundingClientRect(),link=field.querySelector('a').getBoundingClientRect();
  const top=Math.max(pane.top,search.bottom),bottom=Math.min(pane.bottom,innerHeight);
  return {
   title:title.top>=top&&title.bottom<=bottom,
   firstLine:firstLine.top>=Math.max(top,paragraph.getBoundingClientRect().top)&&firstLine.bottom<=bottom,
   focusedLink:link.top>=top&&link.bottom<=bottom
  };
 });
 assert.deepEqual(await candidateVisibility(),{title:true,firstLine:true,focusedLink:true});
 await p.keyboard.press('Tab');
 const choice=visible.locator('[data-duplicate-choice]');
 assert.ok(await choice.evaluate(input=>input===document.activeElement));
 await p.keyboard.press('Space');await ready(p);
 assert.equal(await choice.isChecked(),true);
 await visible.locator('pre').evaluate(paragraph=>{paragraph.scrollTop=paragraph.scrollHeight;});
 await original.press('Enter');
 await target.press('Escape');
 assert.equal(await search.inputValue(),'가상 관리 항목 9 상담');
 assert.equal(await choice.isChecked(),true);
 assert.ok(await original.evaluate(link=>link===document.activeElement));
 assert.deepEqual(await candidateVisibility(),{title:true,firstLine:true,focusedLink:true});
 await search.fill('가상 관리 항목 8');
 const revision=await p.evaluate(()=>window.reportLayout.revision);
 const pending=await p.evaluate(()=>{
  window.printCalls=0;window.print=()=>window.printCalls++;
  const inputs=[...document.querySelectorAll('[data-duplicate-choice]')].filter(input=>input.getClientRects().length);
  inputs[0].click();inputs[1].click();document.querySelector('[data-print]').click();
  return {disabled:document.querySelector('[data-print]').disabled,printed:window.printCalls};
 });
 assert.deepEqual(pending,{disabled:true,printed:0});
 await ready(p);
 const output=await p.evaluate(()=>({revision:window.reportLayout.revision,pages:window.reportLayout.pages}));
 assert.equal(output.revision,revision+1);
 assert.match(await state.innerText(),new RegExp(output.pages+'쪽 · 중복 문단 3개 생략'));
 assert.equal(await review.locator('[data-duplicate-choice]:checked').count(),3);
 assert.equal(await report.locator('[data-duplicate-key]').count(),57);
 const content=await report.innerText();
 assert.ok(content.includes(unique)&&content.includes(anotherCondition)&&content.includes('2.4'));
 assert.equal(JSON.stringify(d),snapshot);
 await boundaries(p);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await print.click();
 assert.equal(await p.evaluate(()=>window.printCalls),1);
 await p.emulateMedia({media:'print'});
 assert.equal(await p.locator('.print-tools').isVisible(),false);
 assert.equal(await report.locator('.pagedjs_page').count(),output.pages);
 assert.equal(await report.locator('[data-duplicate-key]').count(),57);
 if(process.env.HC_CANDIDATE_PDF_OUT){
  const file=path.join(process.env.HC_CANDIDATE_PDF_OUT,'candidate-review-'+width+'.pdf');
  await p.pdf({path:file,preferCSSPageSize:true,printBackground:true});
  fs.writeFileSync(file+'.json',JSON.stringify(output));
 }
});

test('lab default-fill audit is hidden only in reports, including shared source and prior results',async()=>{
 for(const shared of [true,false]){
  const d=fixture();d.labs=[h.row({id:'urine-color',group:'요검사',name:'요색',value:'yellow',unit:'정성',reference:'색·농축도 함께 해석',source:'가상 요검사실\n[기본값 보완: 공개 기본값 요검사 해석 기준 · 고양이; 단위·참고범위]',confirmed:true}),h.row({id:'urine-blood',group:'요검사',name:'요잠혈',value:'음성',unit:'정성',reference:'음성',source:(shared?'가상 요검사실':'다른 검사실')+'\n[기본값 수정: 공개 기본값 요검사 해석 기준 · 고양이; 단위]',confirmed:true})];
  const before=JSON.stringify(d),p=await open(d);const text=await p.locator('#report-pages .lab-table').allTextContents();assert.doesNotMatch(text.join(' '),/기본값 보완|기본값 수정|공개 기본값/);assert.match(text.join(' '),/yellow/);assert.match(text.join(' '),/색·농축도 함께 해석/);assert.match(await p.locator('#report-pages').innerText(),/가상 요검사실/);assert.equal(JSON.stringify(d),before);if(shared)assert.equal(await p.locator('#report-pages .lab-source').count(),1);await boundaries(p);await p.close();
  const previous={date:'2026-10-01',labs:[{...d.labs[0],source:'이전 검사실\n[기본값 보완: 과거 기준; 참고범위]'}]};const original=JSON.stringify(previous);const html=h.reportHTML(d,{name:'가상 환자',species:'cat'},[],{name:'가상 병원'},{previous});assert.doesNotMatch(html,/기본값 보완|기본값 수정/);assert.match(html,/이전 검사실/);assert.match(html,/조건·원본 대조 필요/);assert.equal(JSON.stringify(previous),original);assert.equal(JSON.stringify(d),before);
 }
});

for(const width of [390,1200])test('a 5400-character detailed finding stays within A4 continuations '+width,async()=>{
 const d=fixture(),issue=d.managementIssues[0],title=issue.title;
 const start='장문 검토 원문 시작 표지어입니다.',end='장문 검토 원문 종료 표지어입니다.';
 const long=[start,...Array.from({length:112},(_,i)=>'가상 '+(i+1)+'번째 기록은 사례를 검증하는 데 사용하며 복사 과정에서도 원문을 유지합니다.'),end].join(' ');
 assert.ok(long.length>=5400&&long.length<=8000);
 d.summary='['+title+']\n'+long+'\n\n따로 작성한 가상 종합소견을 유지합니다.';
 issue.sourcesummary='['+title+']\n'+long;
 issue.finding=long;
 issue.basis=h.managementBasis(d);
 const original=JSON.stringify(d),p=await open(d,width),report=p.locator('#report-pages');
 const marker='[data-duplicate-original="management-detail-issue-one-finding"]';
 const fragments=report.locator(marker);
 const locate=()=>p.evaluate(({marker,start,end})=>{
  const sheets=[...document.querySelectorAll('#report-pages .pagedjs_page')];
  const parts=[...document.querySelectorAll('#report-pages '+marker)];
  const pageOf=fragment=>sheets.indexOf(fragment.closest('.pagedjs_page'))+1;
  return {pages:sheets.length,first:pageOf(parts.find(p=>p.textContent.includes(start))),last:pageOf(parts.find(p=>p.textContent.includes(end)))};
 },{marker,start,end});
 assert.equal((await fragments.allTextContents()).join(''),long);
 await p.locator('.report-review-options>summary').click();
 const duplicate=p.locator('[data-duplicate-options] fieldset').filter({hasText:start});
 const link=duplicate.getByRole('link'),preview=await locate();
 assert.ok(preview.last>preview.first);
 assert.ok((await link.textContent()).endsWith(' · '+preview.first+'~'+preview.last+'쪽'));
 await duplicate.locator('[data-duplicate-choice]').check();
 await ready(p);
 const selected=await locate();
 assert.equal(selected.first,preview.first);
 assert.equal(selected.last,preview.last);
 assert.equal((await fragments.allTextContents()).join(''),long);
 const legacy=report.locator('.report-linked-prose');
 assert.doesNotMatch((await legacy.allTextContents()).join(''),new RegExp(start));
 assert.match((await legacy.allTextContents()).join(''),/따로 작성한 가상 종합소견/);
 await boundaries(p);
 await p.emulateMedia({media:'print'});
 assert.equal(await p.locator('.print-tools').isVisible(),false);
 assert.deepEqual(await locate(),selected);
 if(process.env.HC_LONG_DETAIL_PDF_OUT){
  const file=path.join(process.env.HC_LONG_DETAIL_PDF_OUT,'long-detail-'+width+'.pdf');
  await p.pdf({path:file,preferCSSPageSize:true,printBackground:true});
  fs.writeFileSync(file+'.json',JSON.stringify({...selected,start,end}));
 }
 assert.equal(JSON.stringify(d),original);
 await p.close();
});
