const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{resolve,extname}=require('node:path'),{pathToFileURL}=require('node:url'),http=require('node:http'),{chromium}=require('playwright');
const root=resolve(__dirname,'..'),cases=new Map();let browser,server,origin,ref;
before(async()=>{ref=await import(pathToFileURL(resolve(process.env.TRAINING_WORKER_ROOT,'test/helpers/reference-fixture.mjs')).href);browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://local');if(url.pathname==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/practice-tools.css"><main id="root"></main>'+['practice-reference','practice-reference-ui','practice-calculators','practice-acid-base','practice-calculator-workspace','practice-calculator-simple','practice-library-dose','practice-library','practice-tools'].map(x=>'<script src="/'+x+'.js"></script>').join('')+`<script>var identity='a';var app=PracticeTools.mount(document.getElementById('root'),{ready:()=>true,identity:()=>identity,can:()=>true,navigate:()=>app.open(),patient:()=>null,request:async(path,o={})=>{var r=await fetch('/api'+path+(path.includes('?')?'&':'?')+'case='+new URLSearchParams(location.search).get('case')+'&actor='+identity,o);var d=await r.json();if(!r.ok)throw Error(d.error);return d;}});app.calculator();</script></html>`);}if(url.pathname.startsWith('/api/practice/')){const f=cases.get(url.searchParams.get('case'));let body='';for await(const c of req)body+=c;try{const r=await f.extras(url.pathname.slice('/api/practice'.length)+url.search,req.method,body?JSON.parse(body):null,url.searchParams.get('actor')==='b'?f.other:f.owner);res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(r));}catch(e){res.writeHead(e.statusCode||500,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:e.message}));}}try{if(!/^\/[a-zA-Z0-9.-]+$/.test(url.pathname))throw Error();res.setHeader('Content-Type',extname(url.pathname)==='.css'?'text/css':'text/javascript');res.end(readFileSync(resolve(root,url.pathname.slice(1))));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function page(t,n=2,width=1280,custom=null){const f=ref.referencesFixture(t),doc=custom||ref.bundle(n),id=await ref.install(f,doc),key=crypto.randomUUID();cases.set(key,f);const p=await browser.newPage({viewport:{width,height:960}});const errors=[];p.on('pageerror',e=>errors.push(e.message));t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin+'/fixture?case='+key);await p.getByRole('button',{name:'Plumb’s 약물 찾기',exact:true}).click();await p.locator('[data-library-item]').count();await p.locator('[data-library-results] button').first().waitFor();return {p,f,doc,id};}
for(const width of [390,1280])test('complete library search, topical filter and responsive reading '+width,async t=>{const {p}=await page(t,737,width);assert.match(await p.locator('[data-library-status]').innerText(),/737개/);await p.locator('[data-library-query]').fill('Synthetic medicine 736');await p.locator('[data-library-results] button').click();await p.locator('[data-library-detail] h3').waitFor();assert.equal(await p.locator('[data-library-detail] h3').innerText(),'Synthetic medicine 736');assert.match(await p.locator('[data-library-reading]').innerText(),/SYNTHETIC TEST ONLY/);await p.locator('[data-library-query]').fill('');await p.locator('[data-library-group]').selectOption('ophthalmic');await p.locator('[data-library-results] button').click();await p.getByText('Synthetic medicine 1',{exact:true}).last().waitFor();assert.equal(await p.locator('[data-library-prepare]').count(),0);assert.ok(await p.locator('body').evaluate(e=>e.scrollWidth<=innerWidth+1));await p.screenshot({path:resolve(root,'../plumb-library-'+width+'.png'),fullPage:true});});
test('reference prepares blank values, requires review, supports U and preserves source on protocol save',async t=>{
 const {p,f}=await page(t);
 await p.locator('[data-ref-species]').selectOption('dog');
 await p.locator('[data-common-weight]').fill('10');
 await p.locator('[data-library-results] button').first().click();
 await p.locator('[data-library-prepare]').click();
 assert.match(await p.locator('[data-library-action-status]').innerText(),/확인/);
 await p.locator('[data-library-reviewed]').check();
 await p.locator('[data-library-prepare]').click();

 const form=p.locator('[data-calc=dose]'),calculate=form.getByRole('button',{name:'계산',exact:true});
 assert.equal(await form.locator('[name=dose]').inputValue(),'');
 await form.locator('[name=doseBasis]').selectOption('fixed');
 await form.locator('[name=doseUnit]').selectOption('U');
 await form.locator('[name=strengthUnit]').selectOption('U');
 await form.locator('[name=courseMode]').selectOption('days');
 for(const [name,value] of Object.entries({dose:'2',concentration:'100',times:'1',days:'1'})){
  await form.locator('[name='+name+']').fill(value);
 }
 await calculate.click();
 assert.equal(await form.locator('output').innerText(),'');
 await form.locator('[data-private-confirm]').check();
 await calculate.click();
 assert.match(await form.locator('output').innerText(),/1회 총량 2 U/);
 assert.match(await form.locator('output').innerText(),/0.02 mL/);
 await form.locator('[name=dose]').fill('3');
 assert.equal(await form.locator('[data-private-confirm]').isChecked(),false);
 assert.equal(await form.locator('output').innerText(),'');

 await form.locator('[data-protocol-manage] summary').click();
 await form.getByRole('button',{name:'현재 설정 새로 저장',exact:true}).click();
 const dialog=p.getByRole('dialog'),save=dialog.getByRole('button',{name:'확인 후 병원 계산 설정 저장',exact:true});
 assert.equal(await dialog.locator('[name=title]').inputValue(),'Synthetic medicine 0');
 assert.match(await dialog.locator('[name=source]').inputValue(),/책 1쪽/);
 await dialog.locator('[name=indication]').fill('Synthetic only');
 await dialog.locator('[name=route]').selectOption('SC');
 await save.click();
 assert.equal(await dialog.isVisible(),true);
 assert.equal((await f.extras('/presets?protocols=1')).items.length,0);
 await dialog.locator('[name=confirm]').check();
 await save.click();
 await dialog.waitFor({state:'detached'});
 const saved=(await f.extras('/presets?protocols=1')).items[0];
 assert.equal(saved.body.defaults.doseUnit,'U');
 assert.match(saved.body.source,/책 1쪽/);
 await p.locator('[data-ref-species]').selectOption('cat');
 assert.equal(await form.locator('[name=dose]').inputValue(),'');
 assert.equal(await form.locator('[data-private-context]').count(),0);
});
test('manual m2 calculation and basis changes clear old dose; clinic switch clears source',async t=>{
 const {p}=await page(t);
 await p.locator('[data-ref-species]').selectOption('dog');
 await p.locator('[data-common-weight]').fill('10');
 await p.locator('[data-kind=med]').click();
 const form=p.locator('[data-calc=dose]'),settings=form.locator('[data-settings=dose]');
 if(!await settings.evaluate(el=>el.open))await settings.locator('summary').click();
 await form.locator('[name=doseBasis]').selectOption('bsa');
 await form.locator('[name=bsa]').fill('0.4');
 await form.locator('[name=dose]').fill('2');
 await form.locator('[name=concentration]').fill('10');
 await form.locator('[name=courseMode]').selectOption('days');
 await form.locator('[name=times]').fill('1');
 await form.locator('[name=days]').fill('1');
 await form.getByRole('button',{name:'계산',exact:true}).click();
 assert.match(await form.locator('output').innerText(),/1회 총량 0.8 mg/);
 await form.locator('[name=doseBasis]').selectOption('fixed');
 assert.equal(await form.locator('[name=dose]').inputValue(),'');
 assert.equal(await form.locator('output').innerText(),'');

 await p.locator('[data-library-results] button').first().click();
 await p.locator('[data-library-reviewed]').check();
 await p.locator('[data-library-prepare]').click();
 await form.locator('[data-private-context]').waitFor();
 await p.evaluate(()=>{identity='b';app.clear();app.calculator();});
 await p.getByRole('button',{name:'Plumb’s 약물 찾기',exact:true}).click();
 await p.getByText('등록된 병원 전용 약물 자료가 없습니다.',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-library-results]').count(),0);
 assert.equal(await form.locator('[data-private-context]').count(),0);
});
test('bulk import UI accepts a private package and never approves dosing automatically',async t=>{const {p,f}=await page(t);await p.locator('[data-library-import]').click();const doc=ref.bundle(4);delete doc.index;delete doc.confirmInternalUse;doc.sourceHash='b'.repeat(64);await p.locator('[data-library-file]').setInputFiles({name:'synthetic.carestep-reference.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByRole('button',{name:'병원 내부 자료로 등록',exact:true}).click();await p.locator('dialog').waitFor({state:'detached'});await p.getByText(/4개 항목 · 병원 내부 전용/).waitFor();assert.equal((await f.extras('/presets?protocols=1')).items.length,0);});
function syntheticDoses(){const doc=ref.bundle(2);doc.items[0].errata=false;doc.items[0].sections=[{heading:'Dosages',text:'DOGS:\nMass test (extra-label): 3–8 mg/kg PO every 12 hours.\nArea test (extra-label): 0.3–0.8 mg/m² IV every 24 hours.\nActivity test (extra-label): 0.2–0.4 units/kg SC every 12 hours.\nInfusion test (extra-label): 2–4 mcg/kg/minute IV CRI.\nConditional test (extra-label): 1 mg/kg PO followed by 2 mg/kg PO every 12 hours.\nCATS:\nFixed test (extra-label): 2–6 mg/cat PO once.'},{heading:'Contraindications/Precautions/Warnings',text:'SYNTHETIC TEST ONLY. No real-world dosing.'}];doc.index=doc.items.map(e=>({...e,sections:undefined,segments:undefined,hash:require('node:crypto').createHash('sha256').update(JSON.stringify(e)).digest('hex')}));return doc;}
async function dosePage(t,width=1280){const out=await page(t,2,width,syntheticDoses());await out.p.locator('[data-ref-species]').selectOption('dog');await out.p.locator('[data-common-weight]').fill('10');await out.p.locator('[data-library-results] button').first().click();await out.p.locator('[data-dose-candidate]').first().waitFor();return out;}
async function chooseDose(p,title){const card=p.locator('[data-dose-candidate]').filter({has:p.getByRole('heading',{name:new RegExp(title)})});assert.equal(await card.locator('[data-dose-load]').isEnabled(),true);const choice=card.locator('[data-dose-choice]');if(!(await choice.inputValue()))await choice.fill((await choice.getAttribute('placeholder')).split('–')[0]);await card.locator('[data-dose-load]').click();}
for(const width of [390,1280])test('search → explicitly chosen regimen amount → calculation, privacy and responsive UI '+width,async t=>{
 const {p,f}=await dosePage(t,width);assert.equal(await p.locator('[data-dose-candidate]').count(),4);assert.match(await p.locator('[data-library-profiles]').innerText(),/직접 확인할 원문 용법 1개/);
 await chooseDose(p,'Mass test');const form=p.locator('[data-calc=dose]');assert.equal(await form.locator('[name=dose]').inputValue(),'3');assert.equal(await form.locator('[name=times]').inputValue(),'2');assert.equal(await form.locator('[name=days]').inputValue(),'');assert.equal(await form.locator('[name=concentration]').inputValue(),'');assert.equal(await form.locator('[data-private-confirm]').isChecked(),false);
 await form.locator('[name=concentration]').fill('10');await form.locator('[name=days]').fill('2');await form.locator('[data-private-confirm]').check();await form.getByRole('button',{name:'계산',exact:true}).click();assert.match(await form.locator('output').innerText(),/1회 총량 30 mg/);assert.match(await form.locator('output').innerText(),/전체 필요량 12 mL/);assert.match(await form.locator('[data-private-context]').innerText(),/Mass test/);
 assert.equal((await f.extras('/presets?protocols=1')).items.length,0);assert.ok(await p.locator('body').evaluate(e=>e.scrollWidth<=innerWidth+1));await p.screenshot({path:resolve(root,'../plumb-dose-'+width+'.png'),fullPage:true});
 await form.locator('[name=dose]').fill('4');assert.equal(await form.locator('[data-private-confirm]').isChecked(),false);assert.equal(await form.locator('output').innerText(),'');
 await p.locator('[data-library-query]').fill('Synthetic medicine 1');assert.equal(await form.locator('[name=dose]').inputValue(),'');assert.equal(await form.locator('[data-private-context]').count(),0);
});
test('fixed cat dose does not multiply by body weight and exact single course is populated',async t=>{
 const {p}=await dosePage(t);await chooseDose(p,'Mass test');await p.locator('[data-ref-species]').selectOption('cat');const form=p.locator('[data-calc=dose]');assert.equal(await form.locator('[name=dose]').inputValue(),'');assert.equal(await p.locator('[data-dose-candidate]').count(),1);await chooseDose(p,'Fixed test');assert.equal(await form.locator('[name=doseBasis]').inputValue(),'fixed');assert.equal(await form.locator('[name=dose]').inputValue(),'2');assert.equal(await form.locator('[name=courseMode]').inputValue(),'total');assert.equal(await form.locator('[name=totalDoses]').inputValue(),'1');await form.locator('[name=concentration]').fill('10');await form.locator('[data-private-confirm]').check();await form.getByRole('button',{name:'계산',exact:true}).click();assert.match(await form.locator('output').innerText(),/1회 총량 2 mg/);assert.match(await form.locator('output').innerText(),/0.2 mL/);
});
test('BSA, U and CRI keep independent dimensions and clear old values',async t=>{
 const {p}=await dosePage(t);await chooseDose(p,'Area test');const f=p.locator('[data-calc=dose]');assert.equal(await f.locator('[name=doseBasis]').inputValue(),'bsa');assert.equal(await f.locator('[name=bsa]').inputValue(),'');assert.equal(await f.locator('[name=dose]').inputValue(),'0.3');await f.locator('[name=bsa]').fill('0.5');await chooseDose(p,'Activity test');assert.equal(await f.locator('[name=bsa]').inputValue(),'');assert.equal(await f.locator('[name=doseUnit]').inputValue(),'U');assert.equal(await f.locator('[name=strengthUnit]').inputValue(),'U');assert.equal(await f.locator('[name=dose]').inputValue(),'0.2');await chooseDose(p,'Infusion test');const cri=p.locator('[data-calc=cri]');assert.equal(await cri.locator('[name=dose]').inputValue(),'2');assert.equal(await cri.locator('[name=doseUnit]').inputValue(),'mcg/kg/min');assert.equal(await cri.locator('[name=stockUnit]').inputValue(),'mcg');assert.equal(await cri.locator('[name=stock]').inputValue(),'');assert.equal(await f.locator('[data-private-context]').count(),0);await cri.locator('[data-private-release]').click();assert.equal(await cri.locator('[name=dose]').inputValue(),'');
});
test('errata or unresolved species have no clickable dose candidates',async t=>{const {p}=await page(t);await p.locator('[data-library-results] button').first().click();await p.locator('[data-library-species-pick]').waitFor();assert.equal(await p.locator('[data-dose-load]').count(),0);await p.locator('[data-ref-species]').selectOption('dog');assert.equal(await p.locator('[data-dose-load]').count(),0);assert.match(await p.locator('[data-library-detail]').innerText(),/공식 정오표의 수정 대상/);});
test('late source response cannot restore a previously searched drug',async t=>{const {p}=await page(t,2,1280,syntheticDoses());await p.locator('[data-ref-species]').selectOption('dog');let release;const hold=new Promise(r=>release=r);await p.route('**/entries/synthetic-0?*',async r=>{await hold;await r.continue();});await p.locator('[data-library-results] button').first().click();await p.locator('[data-library-query]').fill('Synthetic medicine 1');release();await p.locator('[data-library-results] button').click();await p.locator('[data-library-detail] h3').waitFor();assert.equal(await p.locator('[data-library-detail] h3').innerText(),'Synthetic medicine 1');assert.equal(await p.locator('[data-dose-candidate]').count(),0);});
test('extracted candidate needs final patient review and release removes its values',async t=>{const {p}=await dosePage(t);await chooseDose(p,'Mass test');const f=p.locator('[data-calc=dose]');await f.locator('[name=concentration]').fill('10');await f.locator('[name=days]').fill('1');await f.getByRole('button',{name:'계산',exact:true}).click();assert.equal(await f.locator('output').innerText(),'');assert.match(await f.locator('[data-private-error]').innerText(),/확인/);await f.locator('[data-private-release]').click();assert.equal(await f.locator('[name=dose]').inputValue(),'');assert.match(await f.locator('[data-setting-values]').innerText(),/미설정/);});

test('range does not silently choose a lower bound and rejects values outside its source',async t=>{const {p}=await dosePage(t);const card=p.locator('[data-dose-candidate]').filter({has:p.getByRole('heading',{name:/Mass test/})});assert.equal(await card.locator('[data-dose-choice]').inputValue(),'');await card.locator('[data-dose-load]').click();assert.match(await card.locator('[data-dose-status]').innerText(),/입력/);await card.locator('[data-dose-choice]').fill('9');await card.locator('[data-dose-load]').click();assert.match(await card.locator('[data-dose-status]').innerText(),/원문 범위/);await card.locator('[data-dose-choice]').fill('5');await card.locator('[data-dose-load]').click();assert.equal(await p.locator('[data-calc=dose] [name=dose]').inputValue(),'5');});
