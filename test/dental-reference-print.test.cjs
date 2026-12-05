const {test,before,after}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),D=require('../dental-record.js');
const root=path.resolve(__dirname,'..'),output=process.env.DENTAL_REFERENCE_OUTPUT||path.resolve(root,'../dental-reference-qa-20261205');
let browser,context,page;
before(async()=>{
 fs.mkdirSync(output,{recursive:true});
 browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 context=await browser.newContext({viewport:{width:1500,height:1100}});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(!['carestep.test','carestepclinic.github.io'].includes(u.hostname))return r.abort();const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.abort();return r.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});});
 page=await context.newPage();await page.goto('http://carestep.test/test/clinical-print-browser.html');
});
after(async()=>browser?.close());
test('reference explains all ranges without mutating stored scores or treating blanks as normal',()=>{
 const d=D.empty();d.teeth={'108':{gi:0,pi:1,ci:2,pd:3,pocketMm:4},'109':{note:'원문 보존'}};d.guardianDraft='보호자 안내 원문';
 const before=JSON.stringify(d),item={patient:{name:'합성 환자'},body:{species:'dog'}};
 for(const options of [{},{mode:'summary'},{target:'guardian'}]){
  const html=D.printHtml(item,d,'시험 병원',options);
  assert.equal((html.match(/aria-label="치과 지수 참고자료"/g)||[]).length,1);
  for(const value of ['GI · 치은염','PI · 치태','CI · 치석','PD 0','PD 1','PD 2','PD 3','PD 4','25% 미만','25–50%','50%를 초과','치주낭 깊이(mm)와 다릅니다','미입력·미검사·평가 불가','평가법이 다르면'])assert.ok(html.includes(value),value);
  if(options.target!=='guardian')assert.ok(html.includes('GI 0')&&html.includes('PI 1')&&html.includes('CI 2')&&html.includes('PD 3')&&html.includes('4 mm')&&html.includes('원문 보존'));
 }
 assert.equal(JSON.stringify(d),before);
});
async function inspect(fn){return page.locator('#output').evaluate((frame,source)=>(new Function('d','w','return ('+source+')(d,w)'))(frame.contentDocument,frame.contentWindow),String(fn));}
for(const [name,length,scenario,mode] of [['full','short','','full'],['long','long','tooth-note','full'],['summary','short','','summary'],['guardian','short','','guardian']])test(name+' app preview and PDF retain a single final reference page',{timeout:120000},async()=>{
 await page.evaluate(async({length,scenario,mode})=>{await loadScenario(scenario,length);await show('dental');if(mode!=='full'){const select=out.contentDocument.querySelector('[data-cp-mode]');select.value=mode;select.dispatchEvent(new Event('change',{bubbles:true}));await ready();}},{length,scenario,mode});
 const state=await inspect(d=>{const pages=[...d.querySelectorAll('.pagedjs_page')],refs=[...d.querySelectorAll('.cp-pages .dn-index-reference')];return {ready:d.body.dataset.printReady,count:refs.length,last:refs[0]?.closest('.pagedjs_page')===pages.at(-1),text:refs.map(x=>x.textContent).join(''),long:d.querySelector('.cp-pages').textContent.includes('LONG_NOTE_END'),pages:pages.length,headings:d.querySelectorAll('.cp-pages .dn-index-reference h2').length};});
 assert.equal(state.ready,'true');assert.equal(state.count,1);assert.equal(state.headings,1);assert.equal(state.last,true);assert.ok(state.text.includes('PD 4')&&state.text.includes('2025 FelineVMA'));if(name==='long')assert.equal(state.long,true);if(name==='full')assert.equal(state.pages,2);
 const html=await inspect(d=>{const doc=d.cloneNode(true);doc.querySelectorAll('script').forEach(s=>s.remove());return '<!doctype html>'+doc.documentElement.outerHTML;});
 const p=await context.newPage();try{
  await p.goto('http://carestep.test/test/clinical-print-fixture.html');await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  await p.locator('.pagedjs_page').last().screenshot({path:path.join(output,name+'-reference.png')});
  await p.emulateMedia({media:'print'});await p.pdf({path:path.join(output,name+'.pdf'),preferCSSPageSize:true,printBackground:true});
 }finally{await p.close();}
 // Repeated output changes must not duplicate the appendix or remove the stored reference.
 await page.evaluate(async()=>{const d=out.contentDocument,t=d.querySelector('[data-cp-photos]');t.checked=!t.checked;t.dispatchEvent(new Event('change',{bubbles:true}));await ready();});
 assert.equal(await inspect(d=>d.querySelectorAll('.cp-pages .dn-index-reference').length),1);
});
test('mobile preview keeps reference and output controls within viewport',async()=>{
 await page.setViewportSize({width:390,height:844});await page.evaluate(async()=>{out.style.width='390px';await loadScenario('','short');await show('dental');});
 await page.waitForFunction(()=>{const d=out.contentDocument;return d.documentElement.clientWidth<=390&&d.documentElement.scrollWidth<=out.contentWindow.innerWidth+1;},{},{timeout:5000});
 const value=await inspect((d,w)=>({ready:d.body.dataset.printReady,overflow:d.documentElement.scrollWidth>w.innerWidth+1,reference:d.querySelectorAll('.cp-pages .dn-index-reference').length}));assert.deepEqual(value,{ready:'true',overflow:false,reference:1});
});
