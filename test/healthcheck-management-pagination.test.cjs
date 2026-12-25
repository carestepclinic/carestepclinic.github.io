const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),H=require('../healthcheck-record.js'),{routeReportAssets}=require('./report-assets.cjs');
const out=path.resolve(__dirname,'../../report-wide-summary-checks-20261201');fs.mkdirSync(out,{recursive:true});
let browser;
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));
after(()=>browser?.close());
function fixture(long=false){
 const d=H.blank();Object.assign(d,{date:'2026-12-01',veterinarian:'가상 수의사',reviewed:true,clinicalStatus:'complete'});
 d.managementIssues=Array.from({length:long?2:8},(_,i)=>({
  id:'flow-'+i,title:'가상 관리 항목 '+(i+1),
  finding:'확인된 결과를 다른 검사와 함께 평가합니다. 한 번의 결과만으로 질환을 확정할 수 없습니다.',
  action:'실천 방법: '+Array.from({length:long?65:9},(_,j)=>(j+1)+'번째 관찰에서는 식사량과 활동의 변화를 기록해 주십시오.').join(' ')+'\n관찰 항목: 변화가 지속되면 병원에 연락해 주십시오.',
  timing:'권고 시점: 3개월 후 확인합니다.\n조기 상담 기준: 평소와 다른 상태가 지속되면 먼저 상담합니다.',
  status:'followup',confirmed:true,links:[],basis:H.managementBasis(d)
 }));
 d.labs=[H.row({group:'생화학',name:'가상 검사',value:'3.5',unit:'mg/dL',reference:'1.0 - 4.0',confirmed:true})];
 d.managementIssues.forEach(x=>x.basis=H.managementBasis(d));
 return d;
}
async function ready(p){await p.waitForFunction(()=>document.body.dataset.reportReady==='true'||!document.querySelector('[data-rebuild]').hidden,null,{timeout:60000});assert.equal(await p.locator('body').getAttribute('data-report-ready'),'true',await p.locator('.print-state').innerText());}
async function open(d,width){const p=await browser.newPage({viewport:{width,height:1100}});await routeReportAssets(p.context());await p.setContent(H.reportHTML(d,{name:'가상 환자',species:'dog'},[],{name:'가상 병원'}));await ready(p);return p;}
async function expandPrintedActions(p,issues){
 await p.locator('.report-review-options>summary').click();
 await p.locator('.report-summary-review>summary').click();
 for(const issue of issues){
  const value=H.managementBrief(issue.action,'action');
  const input=p.locator('[data-summary-edit="'+issue.id+'|action"]');
  await input.fill(value);await input.blur();await ready(p);
  const printed=p.locator('#report-pages [data-management-summary="'+issue.id+'|action"]');
  assert.equal((await printed.allTextContents()).join(''),value);
 }
}
async function inspect(p){
 return p.evaluate(()=>{
  const pages=[...document.querySelectorAll('#report-pages .pagedjs_page')],rows=[...document.querySelectorAll('#report-pages .management-table tbody tr')];
  const expected=[...document.querySelector('#report-source').content.querySelectorAll('[data-management-summary]')].map(x=>({key:x.dataset.managementSummary,value:x.textContent}));
  const seen=new Set();
  return {rows:rows.length,continued:rows.filter(r=>r.classList.contains('management-summary-continuation')).length,
   values:expected.map(x=>({...x,parts:[...document.querySelectorAll('#report-pages [data-management-summary="'+x.key+'"]')].map(y=>y.textContent)})),
   headers:[...document.querySelectorAll('#report-pages .management-table')].every(t=>t.querySelector('thead')&&t.querySelector('tbody tr')),
   cover:document.querySelectorAll('#report-pages .report-cover-page').length,
   starts:[...document.querySelectorAll('#report-pages .report-part')].filter(x=>{if(seen.has(x.dataset.reportPart))return false;seen.add(x.dataset.reportPart);return true;}).every(x=>x.closest('.pagedjs_page').querySelector('.report-part')===x),
   overflow:rows.some(r=>{const a=r.getBoundingClientRect(),b=r.closest('.pagedjs_page_content').getBoundingClientRect();return a.bottom>b.bottom+3||a.right>b.right+3||a.top<b.top-3;}),
   pdf:pages.map((page,i)=>({page:i+1,cells:[...page.querySelectorAll('.management-table td')].map(c=>c.textContent)})).filter(x=>x.cells.length)
  };
 });
}
async function verify(p){const x=await inspect(p);for(const value of x.values)assert.equal(value.parts.join(''),value.value,value.key);assert.equal(x.headers,true);assert.equal(x.cover,1);assert.equal(x.starts,true);assert.equal(x.overflow,false);return x;}
async function artifact(p,name,x){
 await p.pdf({path:path.join(out,name+'.pdf'),preferCSSPageSize:true,printBackground:true});
 fs.writeFileSync(path.join(out,name+'-expected.json'),JSON.stringify(x.pdf));
 await p.locator('.print-tools').evaluate(e=>e.style.display='none');
 await p.locator('.pagedjs_page').filter({has:p.locator('.management-table tbody tr')}).first().screenshot({path:path.join(out,name+'.png')});
}
for(const width of [390,1200]){
 test('ordinary long summaries stay in one row, without comma-only continuations '+width,async()=>{
  const d=fixture(),before=JSON.stringify(d),p=await open(d,width),x=await verify(p);
  assert.equal(x.rows,8);assert.equal(x.continued,0);assert.equal(JSON.stringify(d),before);
  assert.ok((await p.locator('#report-pages').innerText()).includes('3.5'));
  if(width===1200)await artifact(p,'ordinary',x);
  await p.close();
 });
 test('oversized summaries split at complete sentences, preserve all text and page starts '+width,async()=>{
  const d=fixture(true),before=JSON.stringify(d),p=await open(d,width);
  assert.equal(await p.locator('#report-pages [data-management-summary="flow-0|action"]').textContent(),'상세 내용 참조');
  await expandPrintedActions(p,d.managementIssues);
  const x=await inspect(p);
  assert.equal(x.headers,true);assert.equal(x.overflow,false);assert.equal(x.starts,true);
  assert.ok(x.continued>0);
  for(const value of x.values.filter(v=>v.key.endsWith('|action'))){
   for(const part of value.parts.filter(Boolean)){assert.match(part.trim(),/[.!?]$/);assert.doesNotMatch(part.trim(),/^[,.;]/);assert.ok(part.trim().length>100);}
  }
  assert.equal(JSON.stringify(d),before);if(width===1200)await artifact(p,'oversized',x);
  await p.close();
 });
}
test('single extremely long word and decimal text remain complete without invented punctuation',async()=>{
 const d=fixture();d.managementIssues=d.managementIssues.slice(0,1);d.managementIssues[0].action='실천 방법: '+'가상확인'.repeat(480)+' 3.5 mg/dL 마지막 조건 보존.';
 const p=await open(d,1200);
 await expandPrintedActions(p,d.managementIssues);
 const x=await inspect(p);
 assert.ok(x.continued>0);assert.equal(x.overflow,false);
 await artifact(p,'unbroken',x);await p.close();
});
test('a long merged overview can continue before the table without losing an edited summary',async()=>{
 const d=fixture();d.managementIssues=d.managementIssues.slice(0,1);
 d.overview=Array.from({length:60},(_,i)=>'가상 검진 요약 '+(i+1)+'번째 항목의 결과를 확인합니다.').join('\n');
 d.managementIssues[0].basis=H.managementBasis(d);
 const p=await open(d,1200);
 assert.match((await p.locator('#report-pages .cover-summary').allTextContents()).join(''),/60번째 항목/);
 await expandPrintedActions(p,d.managementIssues);
 assert.equal((await p.locator('#report-pages [data-report-title="검진 결과 요약"] .management-table').count()),1);
 const state=await inspect(p);
 assert.equal(state.starts,true);
 assert.equal(state.overflow,false);
 await p.close();
});
test('preview editing, restore and report mode rebuilds use the current full text without changing chart',async()=>{
 const d=fixture(),before=JSON.stringify(d),p=await open(d,1200);
 await p.locator('.report-review-options>summary').click();
 await p.locator('.report-summary-review>summary').click();
 const input=p.locator('[data-summary-edit="flow-0|action"]');
 const replacement='새 설명을 확인한 뒤 기록합니다. '.repeat(100)+'마지막 조건을 보존합니다.';
 await input.fill(replacement);await input.blur();await ready(p);
 assert.equal((await p.locator('#report-pages [data-management-summary="flow-0|action"]').allTextContents()).join(''),replacement);
 for(const mode of ['summary','detailed','concise']){
  await p.locator('[data-report-mode]').selectOption(mode);await ready(p);
  assert.equal((await p.locator('#report-pages [data-management-summary="flow-0|action"]').allTextContents()).join(''),replacement);
 }
 await p.locator('[data-summary-reset="flow-0|action"]').click();await ready(p);await verify(p);
 assert.equal(JSON.stringify(d),before);await p.close();
});
for(const width of [390,1200])test('mixed short tables and wide items retain order, confirmed badges and detail links '+width,async()=>{
 const d=fixture();d.managementIssues=d.managementIssues.slice(0,5);
 for(const i of [0,2,4])d.managementIssues[i].action='실천 방법: 식사와 활동의 변화를 기록해 주십시오.';
 d.managementIssues[1].status='priority';d.managementIssues[3].status='care';
 d.managementIssues.push({...d.managementIssues[0],id:'not-confirmed',title:'확인 전 숨김 항목',confirmed:false});
 const before=JSON.stringify(d),p=await open(d,width);
 await expandPrintedActions(p,[d.managementIssues[1],d.managementIssues[3]]);
 const x=await inspect(p);
 assert.equal(x.headers,true);assert.equal(x.overflow,false);assert.equal(x.starts,true);
 assert.equal(await p.locator('#report-pages .management-wide-table').count(),2);
 const result=await p.evaluate(()=>{
  const tables=[...document.querySelectorAll('#report-pages .management-table')];
  return {order:tables.flatMap(t=>t.classList.contains('management-wide-table')?[t.querySelector('.management-wide-heading>strong').textContent]:[...t.querySelectorAll('tbody tr')].map(r=>r.cells[0].querySelector('strong').textContent)),
   compact:tables.filter(t=>!t.classList.contains('management-wide-table')).every(t=>t.querySelectorAll('thead th').length===5&&[...t.querySelectorAll('tbody tr')].every(r=>r.cells.length===5)),
   wide:tables.filter(t=>t.classList.contains('management-wide-table')).map(t=>({labels:[...t.querySelectorAll('.management-summary-label')].map(e=>e.textContent),ratio:t.querySelector('[data-management-summary]').getBoundingClientRect().width/t.getBoundingClientRect().width,status:t.querySelector('.management-badge').textContent,link:t.querySelector('.management-page-link').getAttribute('href')}))
  };
 });
 assert.deepEqual(result.order,[1,0,2,4,3].map(i=>d.managementIssues[i].title));assert.equal(result.compact,true);
 assert.deepEqual(result.wide.map(x=>x.status),['우선 진료 필요','생활 관리']);
 for(const item of result.wide){assert.deepEqual(item.labels,['핵심 소견','실천할 일','재검·예정 검사']);assert.ok(item.ratio>.9);assert.match(item.link,/^#management-issue-flow-/);}
 assert.doesNotMatch(await p.locator('#report-pages .management-table').allTextContents().then(x=>x.join('')),/확인 전 숨김 항목/);
 assert.equal(JSON.stringify(d),before);if(width===1200)await artifact(p,'mixed',x);await p.close();
});
test('editing a summary between short and long layouts and resetting preserves source text',async()=>{
 const d=fixture();d.managementIssues=d.managementIssues.slice(0,1);d.managementIssues[0].action='실천 방법: 변화를 기록합니다.';
 const before=JSON.stringify(d),p=await open(d,1200);assert.equal(await p.locator('#report-pages .management-wide-table').count(),0);
 await p.locator('.report-review-options>summary').click();
 await p.locator('.report-summary-review>summary').click();
 const input=p.locator('[data-summary-edit="flow-0|action"]');
 const long='식사와 활동 변화를 기록해 주십시오. '.repeat(20);await input.fill(long);await input.blur();await ready(p);
 assert.equal(await p.locator('#report-pages .management-wide-table').count(),1);
 assert.equal((await p.locator('#report-pages [data-management-summary="flow-0|action"]').allTextContents()).join(''),long.trim());
 await p.locator('[data-summary-reset="flow-0|action"]').click();await ready(p);assert.equal(await p.locator('#report-pages .management-wide-table').count(),0);
 await verify(p);assert.equal(JSON.stringify(d),before);await p.close();
});

