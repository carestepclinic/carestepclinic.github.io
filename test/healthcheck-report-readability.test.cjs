const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright'),h=require('../healthcheck-record.js'),{routeReportAssets}=require('./report-assets.cjs');
const out=path.resolve(__dirname,'../../healthcheck-readability-20261117');fs.mkdirSync(out,{recursive:true});let browser;
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});after(()=>browser?.close());
const finding='의료진이 확인한 가상 관찰 내용입니다. 추가 확인 사항은 진료 계획을 따릅니다.';
function fixture(){const d={...h.blank(),date:'2026-11-17',veterinarian:'가상 수의사',summary:'[기존 종합소견]\n'+finding+'\n\n고유 안내 문장은 계속 보존합니다.',exams:{cardiac:'확인한 가상 청진 소견입니다.'},labs:[h.row({id:'lab-1',name:'CREA',value:'2.4',reference:'0.5–1.8',unit:'mg/dL',confirmed:true})],reviewed:true,clinicalStatus:'complete'};d.managementIssues=[{id:'issue-one',title:'가상 관찰 관리',sourcesummary:'[기존 종합소견]\n'+finding,finding,status:'followup',meaning:'판단한 내용의 의미를 설명하는 합성 문장입니다.',action:'안내받은 내용을 기록합니다.',timing:'2026-12-01',tests:'예약 검사',links:['exam:cardiac','lab:lab-1'],confirmed:true,basis:h.managementBasis(d)}];return d;}
async function ready(p){await p.waitForFunction(()=>document.body.dataset.reportReady==='true'||!document.querySelector('[data-rebuild]').hidden);assert.equal(await p.locator('body').getAttribute('data-report-ready'),'true',await p.locator('.print-state').innerText());}
async function open(d=fixture(),width=1200,height=1000){const p=await browser.newPage({viewport:{width,height}});await routeReportAssets(p.context());await p.setContent(h.reportHTML(d,{name:'가상 환자',species:'cat',guardianName:'가상 보호자'},[],{name:'가상 동물병원'}));await ready(p);return p;}
async function boundaries(p){assert.ok(await p.locator('#report-pages .report-part').evaluateAll(parts=>{const seen=new Set();return parts.every(part=>{const key=part.dataset.reportPart;if(seen.has(key))return true;seen.add(key);return part.dataset.newPage!=='true'||part.closest('.pagedjs_page').querySelector('.report-part')===part;});}));assert.ok(await p.locator('#report-pages .toc-link').evaluateAll(links=>{const pages=[...document.querySelectorAll('.pagedjs_page')];return links.every(a=>Number(a.querySelector('.toc-page').textContent)===pages.indexOf(document.querySelector(a.getAttribute('href')).closest('.pagedjs_page'))+1);}));}
for(const width of [390,1200])test('preview summary edits are isolated, reversible and do not cut long clinical sentences '+width,async()=>{const d=fixture();d.managementIssues[0].finding='안내 조건을 확인하는 긴 가상 문장입니다. '.repeat(12)+'원문 마지막 보존';d.summary='[기존 종합소견]\n'+d.managementIssues[0].finding;d.managementIssues[0].meaning='';d.managementIssues[0].basis=h.managementBasis(d);const original=JSON.stringify(d),p=await open(d,width);const printed=p.locator('#report-pages [data-management-summary="issue-one|finding"]');assert.equal(await printed.innerText(),h.managementBrief(d.managementIssues[0].finding));assert.match(await p.locator('#report-pages').innerText(),/원문 마지막 보존/);await p.locator('.report-review-options>summary').click();await p.locator('.report-summary-review>summary').click();const input=p.locator('[data-summary-edit="issue-one|finding"]');await input.fill('확인할 핵심 내용');await input.blur();await ready(p);assert.equal(await printed.innerText(),'확인할 핵심 내용');assert.match(await p.locator('#report-pages').innerText(),/원문 마지막 보존/);assert.equal(JSON.stringify(d),original);await p.locator('[data-summary-reset="issue-one|finding"]').click();await ready(p);assert.equal(await printed.innerText(),h.managementBrief(d.managementIssues[0].finding));await input.fill('잠시 편집');await input.fill(h.managementBrief(d.managementIssues[0].finding));await input.blur();await ready(p);assert.equal(await printed.innerText(),h.managementBrief(d.managementIssues[0].finding));await boundaries(p);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.close();});

test('linked saved sections print once and preserve separately written notes',async()=>{
 const d=fixture(),issue=d.managementIssues[0],originalTitle='기존 종합소견';
 issue.meaning='';
 issue.action='실천 방법: 가상 실천 안내를 따릅니다.';
 issue.timing='목적: 가상 일정 확인\n권고 시점: 추후 결정\n조기 상담 기준: 가상 기준이 있는 경우 연락합니다.';
 issue.tests='';
 issue.sourcemanagement='['+originalTitle+']';issue.sourcefollowup='['+originalTitle+']';
 d.management='['+originalTitle+']\n'+issue.action;
 d.followup='['+originalTitle+']\n'+issue.timing+'\n\n[별도 일정]\n직접 작성한 별도 일정';
 issue.basis=h.managementBasis(d);
 const snapshot=JSON.stringify(d),p=await open(d),report=p.locator('#report-pages');
 const body=report.locator('[data-report-title="소견·계획 · 가상 관찰 관리"]');
 assert.equal(await p.locator('[data-comparison-choice]').count(),0);
 assert.equal(await body.locator('.report-problem').count(),3);
 assert.equal(await body.getByText(finding,{exact:true}).count(),1);
 assert.equal(await body.getByText('가상 실천 안내를 따릅니다.',{exact:true}).count(),1);
 assert.equal(await body.getByText('가상 기준이 있는 경우 연락합니다.',{exact:true}).count(),1);
 assert.match(await report.innerText(),/고유 안내 문장.*보존|직접 작성한 별도 일정/s);
 assert.doesNotMatch(await body.innerText(),/추가 소견·계획|확인한 소견/);
 await boundaries(p);
 const screen=await report.locator('.pagedjs_page').allTextContents();
 await p.emulateMedia({media:'print'});
 assert.deepEqual(await report.locator('.pagedjs_page').allTextContents(),screen);
 assert.equal(JSON.stringify(d),snapshot);
 await p.close();
});

test('a card-only detail is compared first, selected content opens its actual detail page',async()=>{
 const d=fixture(),issue=d.managementIssues[0],title=issue.title;
 d.summary='';issue.meaning='';issue.action='';issue.timing='';issue.tests='';
 issue.basis=h.managementBasis(d);
 const snapshot=JSON.stringify(d),p=await open(d),report=p.locator('#report-pages');
 const card=report.locator('.management-wide-table');
 assert.equal(await card.locator('.management-page-link').getAttribute('href'),null);
 assert.equal(await report.locator('.toc-link').filter({hasText:title}).count(),0);
 assert.equal(await report.locator('#management-issue-issue-one').count(),0);
 await p.locator('.report-review-options>summary').click();
 const candidate=p.locator('.report-comparison-group fieldset');
 assert.match(await candidate.innerText(),/관리 항목에만 있음.*연결된 문단이 없습니다/s);
 await candidate.getByRole('checkbox').check();await ready(p);
 assert.equal(await report.locator('#report-plan-issue-one-summary [data-comparison-included]').innerText(),finding);
 const link=card.locator('.management-page-link');
 assert.equal(await link.getAttribute('href'),'#management-issue-issue-one');
 assert.equal(Number((await link.innerText()).trim().replace('쪽','')),await report.locator('#management-issue-issue-one').evaluate(node=>Number(node.closest('.pagedjs_page').dataset.pageNumber)));
 await candidate.getByRole('checkbox').uncheck();await ready(p);
 assert.equal(await report.locator('#management-issue-issue-one').count(),0);
 assert.equal(JSON.stringify(d),snapshot);
 await p.close();
});

test('shared findings stay once, unlinked, unrelated and conditioned paragraphs remain distinct',async()=>{
 const d=fixture(),issue=d.managementIssues[0],title=issue.title;
 issue.action='관찰 항목: 처방 당일에만 적용합니다.\n실천 방법: 가상 활동을 확인합니다.';
 issue.timing='목적: 다음 방문에 대조합니다.\n권고 시점: 3개월 후';issue.tests='';
 issue.sourcemanagement='[기존 종합소견]';issue.sourcefollowup='[기존 종합소견]';
 d.management='[기존 종합소견]\n관찰 항목: 상태가 변할 때만 적용합니다.\n실천 방법: 가상 활동을 확인합니다.';
 d.followup='[기존 종합소견]\n목적: 다음 방문에 대조합니다.\n권고 시점: 2개월 후\n\n[다른 주제]\n권고 시점: 3개월 후';
 issue.basis=h.managementBasis(d);
 const snapshot=JSON.stringify(d),p=await open(d),report=p.locator('#report-pages');
 const body=report.locator('[data-report-title="소견·계획 · '+title+'"]');
 await p.locator('.report-review-options>summary').click();
 const choices=p.locator('.report-comparison-group fieldset');
 assert.equal(await choices.count(),3);
 assert.match(await choices.nth(0).locator('pre').last().innerText(),/소견의 의미/);
 assert.doesNotMatch(await choices.nth(0).locator('pre').last().innerText(),/추가 확인 사항/);
 assert.match(await choices.nth(1).locator('pre').first().innerText(),/상태가 변할 때만/);
 assert.match(await choices.nth(1).locator('pre').last().innerText(),/처방 당일에만/);
 assert.doesNotMatch(await body.innerText(),/처방 당일에만|3개월 후/);
 await choices.nth(1).getByRole('checkbox').check();await ready(p);
 assert.match(await body.innerText(),/상태가 변할 때만/);
 assert.match(await body.innerText(),/처방 당일에만/);
 assert.doesNotMatch(await body.innerText(),/3개월 후|판단한 내용의 의미/);
 assert.match(await report.innerText(),/다른 주제[\s\S]*3개월 후/);
 assert.equal(await report.locator('[data-comparison-included]').count(),1);
 assert.equal(JSON.stringify(d),snapshot);
 await boundaries(p);await p.close();
});

test('matching plan prefixes remain once and a continuation retains its condition',async()=>{
 const d=fixture(),issue=d.managementIssues[0];
 issue.meaning='';issue.action='';issue.tests='';issue.sourcefollowup='[기존 종합소견]';
 issue.timing='목적: 선행 확인\n권고 시점: 추후 결정\n조기 상담 기준: 가상 변화가 있을 때';
 d.followup='[기존 종합소견]\n목적: 선행 확인\n권고 시점: 추후 결정';
 issue.basis=h.managementBasis(d);
 const p=await open(d);
 await p.locator('.report-review-options>summary').click();
 const choice=p.locator('.report-comparison-group fieldset');
 assert.equal(await choice.count(),1);
 assert.equal(await choice.locator('pre').last().innerText(),'조기 상담 기준: 가상 변화가 있을 때');
 await choice.getByRole('checkbox').check();await ready(p);
 const text=await p.locator('#report-pages #report-plan-issue-one-followup').innerText();
 assert.equal((text.match(/추후 결정/g)||[]).length,1);
 assert.match(text,/가상 변화가 있을 때/);
 await p.close();
});

test('ambiguous and untitled saved prose stays separate from comparison',async()=>{
 const d=fixture(),issue=d.managementIssues[0];
 d.summary='이름 없는 별도 소견입니다.\n\n[가상 관찰 관리]\n첫 기록\n\n[가상 관찰 관리]\n둘째 기록';
 issue.sourcesummary='';issue.meaning='';issue.action='';issue.timing='';issue.tests='';issue.basis=h.managementBasis(d);
 const p=await open(d),report=p.locator('#report-pages');
 assert.match(await report.innerText(),/이름 없는 별도 소견입니다/);
 assert.match(await report.innerText(),/첫 기록/);
 assert.match(await report.innerText(),/둘째 기록/);
 assert.equal(await report.locator('#management-issue-issue-one').count(),0);
 await p.locator('.report-review-options>summary').click();
 assert.match(await p.locator('.report-comparison-group').innerText(),/연결된 문단이 없습니다/);
 assert.equal(await p.locator('[data-comparison-choice]').count(),1);
 await p.close();
});

for(const width of [320,1200])test('preview sizing and selecting between sixty comparisons preserve controls and output '+width,async t=>{
 const d=fixture(),titles=Array.from({length:20},(_,i)=>'가상 관리 항목 '+(i+1)+(i===3?' 보호자 상담과 장기 기록 정리':''));
 d.summary=titles.map(title=>'['+title+']\n저장한 가상 소견.').join('\n\n');
 d.management=titles.map(title=>'['+title+']\n실천 방법: 저장한 가상 관리 안내.').join('\n\n');
 d.followup=titles.map(title=>'['+title+']\n권고 시점: 저장한 가상 재검 안내.').join('\n\n');
 const basis=h.managementBasis(d);
 d.managementIssues=titles.map((title,i)=>({id:'topic-'+(i+1),title,finding:'추가 가상 소견 '+(i+1)+'.',action:'실천 방법: 추가 가상 관리 '+(i+1)+'.',timing:'권고 시점: 추가 가상 재검 '+(i+1)+'.',status:'care',confirmed:true,basis,links:[]}));
 const snapshot=JSON.stringify(d),p=await open(d,width,820),report=p.locator('#report-pages');
 t.after(()=>p.close());
 const review=p.locator('.report-review-options'),search=p.locator('[data-comparison-search]');
 const fit=p.getByRole('button',{name:'페이지 맞춤'}),zoom=p.getByRole('button',{name:'확대',exact:true});
 await zoom.click();assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 await fit.click();assert.equal(await fit.getAttribute('aria-pressed'),'true');
 await review.locator(':scope>summary').click();
 assert.equal(await p.locator('[data-comparison-choice]').count(),60);
 await search.fill('가상 관리 항목 4 보호자 관리계획');
 const choice=review.locator('fieldset:visible');
 assert.equal(await choice.count(),1);
 const link=choice.getByRole('link');
 const target=await link.getAttribute('href');
 const pageNumber=await report.locator(target).evaluate(node=>Number(node.closest('.pagedjs_page').dataset.pageNumber));
 assert.match(await link.textContent(),new RegExp(' · '+pageNumber+'쪽$'));
 await link.click();assert.equal(await p.locator('[data-original-view]').count(),1);
 await p.locator('[data-comparison-return]').click();
 assert.equal(await search.inputValue(),'가상 관리 항목 4 보호자 관리계획');
 assert.equal(await link.evaluate(node=>node===document.activeElement),true);
 await choice.getByRole('checkbox').check();await ready(p);
 assert.equal(await report.locator('[data-comparison-included]').count(),1);
 assert.match(await p.locator('.print-state').innerText(),/추가 반영 1건 · 미반영 59건/);
 await search.fill('가상 관리 항목 20 재검 계획');
 await review.locator('fieldset:visible').getByRole('checkbox').check();await ready(p);
 await review.locator(':scope>summary').click();
 const toggle=p.locator('[data-selected-comparisons]'),panel=p.locator('[data-selected-comparison-panel]');
 await toggle.click();
 assert.equal(await panel.locator('li').count(),2);
 assert.ok(await panel.locator('li').evaluateAll(items=>items.every(item=>item.getBoundingClientRect().right<=innerWidth)));
 await panel.getByRole('button',{name:/반영 취소 · 가상 관리 항목 4/}).click();await ready(p);
 assert.equal(await panel.locator('li').count(),1);
 assert.doesNotMatch(await report.locator('#report-plan-topic-4-management').innerText(),/추가 가상 관리 4/);
 assert.match(await report.locator('#report-plan-topic-20-followup').innerText(),/추가 가상 재검 20/);
 await p.keyboard.press('Escape');
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 await zoom.click();assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 await fit.click();assert.equal(await fit.getAttribute('aria-pressed'),'true');
 assert.match(await p.locator('.print-state').innerText(),/추가 반영 1건/);
 const beforePrint=await report.locator('.pagedjs_page').allTextContents();
 await p.emulateMedia({media:'print'});
 assert.deepEqual(await report.locator('.pagedjs_page').allTextContents(),beforePrint);
 assert.equal(await toggle.isVisible(),false);
 await boundaries(p);assert.equal(JSON.stringify(d),snapshot);
});

for(const width of [320,1200])test('comparison types, cards and exact printed locations follow the same choices '+width,async t=>{
 const d=fixture(),issue=d.managementIssues[0];
 const linked='[기존 종합소견]';
 const condition='관찰 항목: REVIEW_SAME_SCOPE 같은 조건';
 const action='실천 방법: REVIEW_SAME_ACTION 기존 안내';
 d.management=linked+'\n'+condition+'\n'+action;
 d.followup=linked+'\n권고 시점: REVIEW_ORIGINAL_DATE 기존 일정\n예정 검사·진료: REVIEW_ORIGINAL_TEST 기존 검사';
 // A second topic has an explicit, different condition. A third only exists in the management cards.
 const changedTitle='조건을 비교할 가상 소견';
 d.summary+='\n\n['+changedTitle+']\n가상 진료 기록입니다.';
 d.management+='\n\n['+changedTitle+']\n적용 조건: REVIEW_PRIOR_SCOPE 기존 적용 조건\n실천 방법: REVIEW_SHARED_STEP 같은 행동';
 issue.meaning='';
 issue.action=condition+'\n목표: REVIEW_ADDED_GOAL 새 목표\n'+action;
 issue.sourcemanagement=linked;
 issue.timing='권고 시점: REVIEW_ORIGINAL_DATE 기존 일정';
 issue.tests='REVIEW_PENDING_TEST 추가 검사';
 issue.sourcefollowup=linked;
 const basis=h.managementBasis(d);
 issue.basis=basis;
 d.managementIssues.push(
  {id:'changed-scope',title:changedTitle,status:'care',confirmed:true,basis,links:[],finding:'가상 진료 기록입니다.',
   action:'적용 조건: REVIEW_NEW_SCOPE 별도 적용 조건\n실천 방법: REVIEW_SHARED_STEP 같은 행동'},
  {id:'only-card',title:'연결되지 않은 가상 소견',status:'care',confirmed:true,basis,links:[],finding:'REVIEW_CARD_ONLY 가상 안내'}
 );
 const before=JSON.stringify(d),p=await open(d,width,760);
 t.after(()=>p.close());
 const report=p.locator('#report-pages'),review=p.locator('.report-review-options');
 const toggle=review.locator(':scope>summary'),group=review.locator('fieldset');
 const filter=review.getByLabel('비교 유형'),search=review.locator('[data-comparison-search]');
 const care=report.locator('#report-plan-issue-one-management'),scope=report.locator('#report-plan-changed-scope-management');
 const originalCard=report.locator('[data-management-summary="issue-one|timing"]');
 const onlyCard=report.locator('[data-management-summary="only-card|finding"]');
 const print=p.getByRole('button',{name:'인쇄·PDF 저장'});
 assert.equal(await report.locator('.management-wide-table').count(),3);
 assert.match(await originalCard.innerText(),/REVIEW_ORIGINAL_TEST/);
 assert.doesNotMatch(await report.innerText(),/REVIEW_PENDING_TEST|REVIEW_ADDED_GOAL|REVIEW_NEW_SCOPE|REVIEW_CARD_ONLY/);
 await toggle.click();
 assert.equal(await group.count(),4);
 const extra=group.filter({hasText:'REVIEW_ADDED_GOAL'});
 const alternate=group.filter({hasText:'REVIEW_NEW_SCOPE'});
 const withheld=group.filter({hasText:'REVIEW_PENDING_TEST'});
 const unlinked=group.filter({hasText:'REVIEW_CARD_ONLY'});
 assert.match(await extra.locator('legend').innerText(),/관리 항목에만 있음/);
 assert.equal(await extra.locator('pre').last().innerText(),'목표: REVIEW_ADDED_GOAL 새 목표');
 assert.match(await alternate.locator('legend').innerText(),/적용 조건 다름/);
 assert.match(await alternate.locator('pre').last().innerText(),/REVIEW_NEW_SCOPE[\s\S]*REVIEW_SHARED_STEP/);
 await filter.selectOption('condition');
 assert.equal(await group.filter({visible:true}).count(),1);
 await alternate.getByRole('checkbox').check();
 assert.equal(await print.isDisabled(),true);
 await ready(p);
 await filter.selectOption('only');
 assert.equal(await group.filter({visible:true}).count(),2);
 await extra.getByRole('checkbox').check();
 await ready(p);
 await unlinked.getByRole('checkbox').check();
 await ready(p);
 await filter.selectOption('');
 assert.equal(await alternate.getByRole('checkbox').isChecked(),true);
 assert.equal(await withheld.getByRole('checkbox').isChecked(),false);
 assert.equal((await care.innerText()).match(/REVIEW_SAME_SCOPE/g).length,1);
 assert.equal((await care.innerText()).match(/REVIEW_SAME_ACTION/g).length,1);
 assert.match(await care.innerText(),/REVIEW_ADDED_GOAL/);
 assert.match(await scope.innerText(),/REVIEW_PRIOR_SCOPE[\s\S]*REVIEW_NEW_SCOPE/);
 assert.match(await onlyCard.innerText(),/REVIEW_CARD_ONLY/);
 assert.doesNotMatch(await report.innerText(),/REVIEW_PENDING_TEST/);
 await search.fill('연결되지 않은 가상 소견');
 await toggle.click();
 const selected=p.locator('[data-selected-comparison-panel]');
 await p.locator('[data-selected-comparisons]').click();
 const links=selected.getByRole('link');
 assert.equal(await links.count(),3);
 for(const link of await links.all()){
  const selector=await link.getAttribute('href');
  const body=report.locator(selector);
  const number=await body.evaluate(node=>Number(node.closest('.pagedjs_page').dataset.pageNumber));
  assert.match(await link.innerText(),new RegExp(' · '+number+'쪽$'));
  assert.ok(await body.getAttribute('data-comparison-included'));
 }
 const unlinkedLink=links.filter({hasText:/본문에서 보기/}).and(selected.getByRole('link',{name:/연결되지 않은 가상 소견/}));
 await unlinkedLink.click();
 assert.equal(await report.locator('[data-original-view]').innerText(),'REVIEW_CARD_ONLY 가상 안내');
 await p.getByRole('button',{name:/선택 목록으로 돌아가기/}).click();
 assert.equal(await unlinkedLink.evaluate(node=>document.activeElement===node),true);
 assert.equal(await search.inputValue(),'연결되지 않은 가상 소견');
 await selected.getByRole('button',{name:/반영 취소 · 연결되지 않은/}).click();
 await ready(p);
 assert.doesNotMatch(await report.innerText(),/REVIEW_CARD_ONLY/);
 assert.match(await originalCard.innerText(),/REVIEW_ORIGINAL_TEST/);
 const preview=await report.locator('.pagedjs_page').allTextContents();
 await p.evaluate(()=>{window.printChecks=0;window.print=()=>window.printChecks++;});
 await print.click();
 assert.equal(await p.evaluate(()=>window.printChecks),1);
 await p.emulateMedia({media:'print'});
 assert.equal(await selected.isVisible(),false);
 assert.deepEqual(await report.locator('.pagedjs_page').allTextContents(),preview);
 await boundaries(p);
 await p.pdf({path:path.join(out,'comparison-selection-'+width+'.pdf'),preferCSSPageSize:true,printBackground:true});
 assert.equal(JSON.stringify(d),before);
});

test('cover omits optional missing fields; grouped one-column contents, legible linked badges and A4 pages remain',async()=>{const p=await open();assert.doesNotMatch(await p.locator('#report-pages .report-cover-page').innerText(),/나이 미입력|품종 미입력|성별 미입력|체중 미입력/);assert.deepEqual(await p.locator('#report-pages .toc-group').allTextContents(),['관리 요약·계획','상세 검사 결과']);assert.ok(await p.locator('#report-pages .report-toc tr').evaluateAll(rows=>rows.every(r=>r.children.length===1)));const evidence=p.locator('#report-pages .finding-row .management-evidence');assert.equal(await evidence.count(),1);assert.ok(await evidence.evaluate(e=>e.parentElement.getAttribute('role')==='cell'&&parseFloat(getComputedStyle(e.querySelector('.management-badge')).fontSize)>=12.6));assert.ok(await p.locator('#report-pages [data-management-ref]').evaluateAll(links=>links.every(a=>/^관리 계획 \d+쪽$/.test(a.textContent))));await boundaries(p);await p.pdf({path:path.join(out,'readability.pdf'),preferCSSPageSize:true,printBackground:true});await p.pdf({path:path.join(out,'readability-no-background.pdf'),preferCSSPageSize:true,printBackground:false});await p.locator('.print-tools').evaluate(e=>e.style.display='none');for(const [title,name] of [['표지','cover'],['목차','contents'],['검진 결과 요약','summary'],['신체검사·진료 소견','findings'],['혈액검사 · 생화학','labs']])await p.locator('.pagedjs_page').filter({has:p.locator('[data-report-title="'+title+'"]')}).first().screenshot({path:path.join(out,name+'.png')});await p.close();});
test('missing required report identity is announced before printing and does not fabricate data',async()=>{const d=fixture();d.veterinarian='';const p=await open(d);await p.locator('.report-review-options>summary').click();assert.match(await p.locator('[data-report-missing]').innerText(),/담당 수의사/);assert.match(await p.locator('.report-review-options>summary').innerText(),/정보 확인 1개/);assert.match(await p.locator('#report-pages .draft').innerText(),/확정 전/);await p.close();});

test('lab default-fill audit is hidden only in reports, including shared source and prior results',async()=>{
 for(const shared of [true,false]){
  const d=fixture();d.labs=[h.row({id:'urine-color',group:'요검사',name:'요색',value:'yellow',unit:'정성',reference:'색·농축도 함께 해석',source:'가상 요검사실\n[기본값 보완: 공개 기본값 요검사 해석 기준 · 고양이; 단위·참고범위]',confirmed:true}),h.row({id:'urine-blood',group:'요검사',name:'요잠혈',value:'음성',unit:'정성',reference:'음성',source:(shared?'가상 요검사실':'다른 검사실')+'\n[기본값 수정: 공개 기본값 요검사 해석 기준 · 고양이; 단위]',confirmed:true})];
  const before=JSON.stringify(d),p=await open(d);const text=await p.locator('#report-pages .lab-table').allTextContents();assert.doesNotMatch(text.join(' '),/기본값 보완|기본값 수정|공개 기본값/);assert.match(text.join(' '),/yellow/);assert.match(text.join(' '),/색·농축도 함께 해석/);assert.match(await p.locator('#report-pages').innerText(),/가상 요검사실/);assert.equal(JSON.stringify(d),before);if(shared)assert.equal(await p.locator('#report-pages .lab-source').count(),1);await boundaries(p);await p.close();
  const previous={date:'2026-10-01',labs:[{...d.labs[0],source:'이전 검사실\n[기본값 보완: 과거 기준; 참고범위]'}]};const original=JSON.stringify(previous);const html=h.reportHTML(d,{name:'가상 환자',species:'cat'},[],{name:'가상 병원'},{previous});assert.doesNotMatch(html,/기본값 보완|기본값 수정/);assert.match(html,/이전 검사실/);assert.match(html,/조건·원본 대조 필요/);assert.equal(JSON.stringify(previous),original);assert.equal(JSON.stringify(d),before);
 }
});


for(const width of [320,1200])test('a 5400-character canonical finding continues only once in preview and A4 PDF '+width,async()=>{
 const d=fixture(),issue=d.managementIssues[0],title=issue.title;
 const start='장문 검토 원문 시작 표지어입니다.',end='장문 검토 원문 종료 표지어입니다.';
 const long=[start,...Array.from({length:112},(_,i)=>'가상 '+(i+1)+'번째 기록은 사례를 검증하는 데 사용하며 복사 과정에서도 원문을 유지합니다.'),end].join(' ');
 assert.ok(long.length>=5400&&long.length<=8000);
 d.summary='['+title+']\n'+long+'\n\n따로 작성한 가상 종합소견을 유지합니다.';
 issue.sourcesummary='['+title+']\n'+long;
 issue.finding=long;
 issue.basis=h.managementBasis(d);
 const original=JSON.stringify(d),p=await open(d,width),report=p.locator('#report-pages');
 const marker='[data-report-plan-field="summary"] .report-problem p';
 const fragments=await report.locator(marker).allTextContents();
 assert.ok(fragments.length>2);
 const text=fragments.join('').replace(/\s/g,'');
 assert.ok(text.startsWith(long.replace(/\s/g,'')));
 assert.equal((text.match(/장문검토원문시작표지어입니다/g)||[]).length,1);
 assert.match(text,/따로작성한가상종합소견/);
 await p.locator('.report-review-options>summary').click();
 const choice=p.locator('.report-comparison-group fieldset').filter({hasText:'소견의 의미'});
 assert.ok(!(await choice.locator('pre').last().innerText()).includes(start));
 await choice.getByRole('checkbox').check();await ready(p);
 assert.match((await report.locator(marker).allTextContents()).join(''),/판단한 내용의 의미/);
 await boundaries(p);
 const preview=await report.locator('.pagedjs_page').allTextContents();
 await p.emulateMedia({media:'print'});
 assert.deepEqual(await report.locator('.pagedjs_page').allTextContents(),preview);
 assert.equal((await p.pdf({preferCSSPageSize:true,printBackground:true})).toString('ascii',0,5),'%PDF-');
 assert.equal(JSON.stringify(d),original);await p.close();
});
